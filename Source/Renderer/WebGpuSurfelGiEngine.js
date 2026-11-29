/*====================================================================================================================================
                                                      WEBGPUSURFELGIENGINE.JS
====================================================================================================================================*/
// High-Performance 3D WebGPU Surfel GI + Area-Emissive Shadows Renderer (Zero Radiance Cascades, Zero SDFGI).
//
// Frame Graph:
//   Pass 1 (Hardware Raster) : VisibilityGBuffer -> 32B MRT (PosMat, ShadingNormDepth, GeomNormRough) + Depth32Float
//   Pass 2a (Compute, 64)    : SurfelLodTransfer -> radiance inheritance for surfels streamed in by the adaptive LOD residency
//   Pass 2 (Compute, 64)     : SurfelRadiosityIntegrate -> NEE over all Area/Tube/IES Emitters + BVH4 Multi-Bounce SH1 Radiosity
//   Pass 3 (Compute, 8x8)    : EmissiveDirectShadow -> Per-pixel AreaQuad/LinearTube/IES BVH4 Shadows + PCSS Blocker Ratio
//   Pass 4 (Compute, 8x8)    : BlockerPenumbraFilter -> Motion-reprojected Contact-Hardening Coplanar Penumbra Filter
//   Pass 5 (Compute, 8x8)    : SurfelGiSpecularResolve -> Toroidal-Clipmap Adaptive Surfel SH1 Gather + Contact Ray + BVH4 Reflections
//
// Adaptive surfels: SurfelResidencyHost (Web Worker) walks a Nanite-style surfel LOD forest against a camera-centred
// toroidal clipmap and streams deltas (new/retired pool slots, partial CSR uploads, radiance transfer records).
//   Pass 6 (Fullscreen Draw) : DisplayPresentOverlay -> AgX Studio Neutral Tonemap + Depth-Occluded 3D Dust Motes + Split Wipe

import { StudioMaterialRegister, SrgbHexToLinearRgb } from "../Levels/StudioMaterialPalette.js";
import { loadControlVehicleFromAssets } from "../Geometry/VehicleFacetDecoder.js";
import { buildMeshBlas4, assembleTwoLevelSceneBvh } from "../Geometry/WideBoundingVolumeHierarchy.js";
import { buildPhotometricCatalog } from "../Lighting/PhotometricCatalog.js";
import { packUnifiedMaterialsAndLightsBuffer } from "../Lighting/EmissiveLightHierarchy.js";
import { buildLobbyByIndex, buildVehicleOpticLuminaires } from "../Levels/AutoSpaceLobbyBuilder.js";
import { SurfelResidencyHost } from "../SurfelGI/SurfelResidencyHost.js";
import { SurfelPoolCapacity, ClipmapBaseCellSize, ClipmapLevels, TransferRecordWords } from "../SurfelGI/ToroidalSurfelClipmap.js";

const UniformBufferBytes = 512;

/*------------------------------------------------------------------------------------------------------------------------------------
  COLUMN-MAJOR 4x4 MATRIX MATH (WebGPU Right-Handed Y-Up, [0 .. 1] Z Clip Space)
------------------------------------------------------------------------------------------------------------------------------------*/
export function lookAtRh(eye, target, up = [0, 1, 0]) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let zLen = Math.hypot(zx, zy, zz) || 1.0;
  zx /= zLen; zy /= zLen; zz /= zLen;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  let xLen = Math.hypot(xx, xy, xz);
  if (xLen < 1e-6) {
    xx = 1; xy = 0; xz = 0; xLen = 1;
  }
  xx /= xLen; xy /= xLen; xz /= xLen;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const out = new Float32Array(16);
  out[0] = xx; out[4] = xy; out[8]  = xz; out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[1] = yx; out[5] = yy; out[9]  = yz; out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[2] = zx; out[6] = zy; out[10] = zz; out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[3] = 0;  out[7] = 0;  out[11] = 0;  out[15] = 1;
  return out;
}

export function perspectiveRhZeroToOne(fovYRad, aspect, zNear, zFar) {
  const f = 1.0 / Math.tan(0.5 * fovYRad);
  const rangeInv = 1.0 / (zNear - zFar);
  const out = new Float32Array(16);
  out[0]  = f / Math.max(1e-4, aspect);
  out[5]  = f;
  out[10] = zFar * rangeInv;
  out[11] = -1.0;
  out[14] = zNear * zFar * rangeInv;
  return out;
}

export function multiplyMat4(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4], b1 = b[col * 4 + 1], b2 = b[col * 4 + 2], b3 = b[col * 4 + 3];
    out[col * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

export function invertMat4(m) {
  const inv = new Float32Array(16);
  inv[0]  =  m[5]*m[10]*m[15] - m[5]*m[11]*m[14] - m[9]*m[6]*m[15] + m[9]*m[7]*m[14] + m[13]*m[6]*m[11] - m[13]*m[7]*m[10];
  inv[4]  = -m[4]*m[10]*m[15] + m[4]*m[11]*m[14] + m[8]*m[6]*m[15] - m[8]*m[7]*m[14] - m[12]*m[6]*m[11] + m[12]*m[7]*m[10];
  inv[8]  =  m[4]*m[9]*m[15]  - m[4]*m[11]*m[13] - m[8]*m[5]*m[15] + m[8]*m[7]*m[13] + m[12]*m[5]*m[11] - m[12]*m[7]*m[9];
  inv[12] = -m[4]*m[9]*m[14]  + m[4]*m[10]*m[13] + m[8]*m[5]*m[14] - m[8]*m[6]*m[13] - m[12]*m[5]*m[10] + m[12]*m[6]*m[9];
  inv[1]  = -m[1]*m[10]*m[15] + m[1]*m[11]*m[14] + m[9]*m[2]*m[15] - m[9]*m[3]*m[14] - m[13]*m[2]*m[11] + m[13]*m[3]*m[10];
  inv[5]  =  m[0]*m[10]*m[15] - m[0]*m[11]*m[14] - m[8]*m[2]*m[15] + m[8]*m[3]*m[14] + m[12]*m[2]*m[11] - m[12]*m[3]*m[10];
  inv[9]  = -m[0]*m[9]*m[15]  + m[0]*m[11]*m[13] + m[8]*m[1]*m[15] - m[8]*m[3]*m[13] - m[12]*m[1]*m[11] + m[12]*m[3]*m[9];
  inv[13] =  m[0]*m[9]*m[14]  - m[0]*m[10]*m[13] - m[8]*m[1]*m[14] + m[8]*m[2]*m[13] + m[12]*m[1]*m[10] - m[12]*m[2]*m[9];
  inv[2]  =  m[1]*m[6]*m[15]  - m[1]*m[7]*m[14]  - m[5]*m[2]*m[15] + m[5]*m[3]*m[14] + m[13]*m[2]*m[7]  - m[13]*m[3]*m[6];
  inv[6]  = -m[0]*m[6]*m[15]  + m[0]*m[7]*m[14]  + m[4]*m[2]*m[15] - m[4]*m[3]*m[14] - m[12]*m[2]*m[7]  + m[12]*m[3]*m[6];
  inv[10] =  m[0]*m[5]*m[15]  - m[0]*m[7]*m[13]  - m[4]*m[1]*m[15] + m[4]*m[3]*m[13] + m[12]*m[1]*m[7]  - m[12]*m[3]*m[5];
  inv[14] = -m[0]*m[5]*m[14]  + m[0]*m[6]*m[13]  + m[4]*m[1]*m[14] - m[4]*m[2]*m[13] - m[12]*m[1]*m[6]  + m[12]*m[2]*m[5];
  inv[3]  = -m[1]*m[6]*m[11]  + m[1]*m[7]*m[10]  + m[5]*m[2]*m[11] - m[5]*m[3]*m[10] - m[9]*m[2]*m[7]   + m[9]*m[3]*m[6];
  inv[7]  =  m[0]*m[6]*m[11]  - m[0]*m[7]*m[10]  - m[4]*m[2]*m[11] + m[4]*m[3]*m[10] + m[8]*m[2]*m[7]   - m[8]*m[3]*m[6];
  inv[11] = -m[0]*m[5]*m[11]  + m[0]*m[7]*m[9]   + m[4]*m[1]*m[11] - m[4]*m[3]*m[9]  - m[8]*m[1]*m[7]   + m[8]*m[3]*m[5];
  inv[15] =  m[0]*m[5]*m[10]  - m[0]*m[6]*m[9]   - m[4]*m[1]*m[10] + m[4]*m[2]*m[9]  + m[8]*m[1]*m[6]   - m[8]*m[2]*m[5];

  const det = m[0]*inv[0] + m[1]*inv[4] + m[2]*inv[8] + m[3]*inv[12];
  if (Math.abs(det) < 1e-12) {
    const id = new Float32Array(16);
    id[0] = id[5] = id[10] = id[15] = 1;
    return id;
  }
  const invDet = 1.0 / det;
  for (let i = 0; i < 16; i++) inv[i] *= invDet;
  return inv;
}

/*------------------------------------------------------------------------------------------------------------------------------------
  WEBGPU 3D SURFEL GI ENGINE
------------------------------------------------------------------------------------------------------------------------------------*/
export class WebGpuSurfelGiEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.device = null;
    this.context = null;
    this.canvasFormat = "bgra8unorm";
    this.adapterInfo = "WebGPU Adapter";

    this.width = 0;
    this.height = 0;
    this.frameIndex = 0;
    this.pingPong = 0;
    this.historyValid = false;
    this.paused = false;
    this.startTimeMs = performance.now();

    // Shared assets & prebuilt vehicle BLAS4 / Surfel template
    this.vehicleMesh = null;
    this.vehicleBlas = null;
    this.iesCatalog = null;
    this.blueNoiseBuffer = null;

    // Active lobby state
    this.activeLobbyIndex = 0;
    this.lobby = null;
    this.staticBlas = null;
    this.tlasState = null;
    this.lightPack = null;

    // Adaptive surfel LOD residency (worker-streamed) + GPU pool state
    this.surfelHost = new SurfelResidencyHost();
    this.surfelPoolCapacity = SurfelPoolCapacity;
    this.surfelHighWater = 0;
    this.surfelHeaderWordCount = 0;
    this.surfelObjectBreakdown = [];
    this.clipmapOrigins = new Int32Array(ClipmapLevels * 4);
    this.transferRecordCapacity = 0;

    // Interactive lighting, 3D Surfel Density/Baking & GI Trace controls
    this.settings = {
      renderMode: 0,               // 0=Full PBR+SurfelGI, 1=Pure Surfel GI, 2=Emissive Shadows, 3=Direct Only, 4=Surfel Discs, 5=Reflections, 6=Coverage Audit, 7=Split Wipe
      giBounceMultiplier: 1.15,
      emissiveShadowSoftness: 1.0,
      specularMultiplier: 1.0,
      splitScreenX: 0.52,
      exposureBiasEv: 0.0,
      enableReflections: true,
      enableSubSurfelContact: true,
      enableDustMotes: true,
      // Surfel Density & Baking
      globalSurfelDensity: 1.0,
      objectSurfelDensity: {},     // key -> per-object density multiplier (0.25 .. 2.50)
      bakeBounceCount: 7,
      freezeBakedSurfels: false,   // When true, skips real-time Pass 2 compute (0.0ms static baked 3D Surfel GI!)
      // Adaptive (Nanite-style) surfel LOD over the toroidal clipmap
      lodDetail: 1.0,              // runtime error-threshold scale: >1 = finer surfels at every distance (no recompile)
      freezeLod: false,            // lock the clipmap & LOD cut (fly away to inspect the frozen LOD distribution)
      // GI Ray Trace & Solver Knobs
      giRaysPerSurfel: 4,
      giMaxTraceDist: 45.0,
      subSurfelContactRange: 0.62,
      surfelDiffusionStrength: 0.24,
      reflMaxTraceDist: 65.0,
      groupMultipliers: {
        studio: 1.0,
        emissive: 1.0,
        vehicle: 1.0,
      },
    };

    // Camera state
    this.camera = {
      position: [5.75, 1.62, 6.45],
      target: [0.0, 0.88, -0.15],
      fovDeg: 36.0,
    };
    this.prevViewProj = null;

    // Uniform buffer scratch (124 x 4 = 496 bytes incl. clipmap meta + 6 window origins, padded to 512 bytes)
    this.uniformArrayBuffer = new ArrayBuffer(UniformBufferBytes);
    this.uniformF32 = new Float32Array(this.uniformArrayBuffer);
    this.uniformU32 = new Uint32Array(this.uniformArrayBuffer);
    this.uniformI32 = new Int32Array(this.uniformArrayBuffer);

    // Telemetry
    this.metrics = {
      lobbyBuildMs: 0,
      frameCpuMs: 0,
      fps: 60,
      totalTriangles: 0,
      wideNodeCount: 0,
      activeLuminaires: 0,
      totalSurfels: 0,
      csrEntries: 0,
      lod: null,
    };
  }

  async initialize(onProgress = () => {}) {
    if (!navigator.gpu) {
      throw new Error("WebGPU is not enabled in this browser. Launch Chrome/Edge 113+ or Firefox Nightly with WebGPU enabled.");
    }

    onProgress("Requesting high-performance WebGPU adapter & device...");
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) {
      throw new Error("No compatible WebGPU GPU adapter found.");
    }
    if (adapter.info) {
      const inf = adapter.info;
      this.adapterInfo = [inf.vendor, inf.architecture, inf.description].filter(Boolean).join(" · ") || "WebGPU Hardware Adapter";
    }

    this.device = await adapter.requestDevice({
      requiredLimits: {
        maxStorageBufferBindingSize: Math.min(adapter.limits.maxStorageBufferBindingSize, 128 * 1024 * 1024),
        maxBufferSize: Math.min(adapter.limits.maxBufferSize, 128 * 1024 * 1024),
      },
    });

    this.context = this.canvas.getContext("webgpu");
    this.canvasFormat = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({
      device: this.device,
      format: this.canvasFormat,
      alphaMode: "opaque",
    });

    const assetRoot = new URL("../../Assets/", import.meta.url);
    const shaderRoot = new URL("../Shaders/", import.meta.url);

    onProgress("Decoding ControlVehicle FCT1 meshes, BlueNoise & Type-C IES photometry...");
    const [vehicleMesh, iesCatalog, blueNoiseBytes, shaderSources] = await Promise.all([
      loadControlVehicleFromAssets(assetRoot),
      buildPhotometricCatalog(assetRoot),
      fetch(new URL("BlueNoiseRanks.bin", assetRoot)).then((r) => r.arrayBuffer()),
      this._fetchAllShaders(shaderRoot),
    ]);

    this.vehicleMesh = vehicleMesh;
    this.iesCatalog = iesCatalog;

    onProgress("Building shared 64B 4-Wide Vehicle BLAS4...");
    this.baseVehicleMaterialPalette = new StudioMaterialRegister();
    this.vehicleBlas = buildMeshBlas4(this.vehicleMesh, this.baseVehicleMaterialPalette.materials);

    // Upload BlueNoise (padded to at least 16KB)
    const bnU32 = new Uint32Array(Math.max(4096, Math.ceil(blueNoiseBytes.byteLength / 4)));
    bnU32.set(new Uint32Array(blueNoiseBytes, 0, Math.floor(blueNoiseBytes.byteLength / 4)));
    this.blueNoiseBuffer = this._createBufferWithData(bnU32, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, "BlueNoiseLut");

    // Create shared vehicle raster vertex buffer once!
    this.vehicleRasterVb = this._createBufferWithData(
      this.vehicleBlas.rasterVerts,
      GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      "VehicleRasterVB"
    );

    this.uniformBuffer = this.device.createBuffer({
      label: "FrameUniforms",
      size: UniformBufferBytes,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.transferParamsBuffer = this.device.createBuffer({
      label: "SurfelLodTransferParams",
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    onProgress("Compiling WGSL BVH4, Emissive Shadow & 3D Surfel Radiosity pipelines...");
    await this._compilePipelines(shaderSources);

    // Allocate viewport render targets
    this.resize(this.canvas.clientWidth || 1280, this.canvas.clientHeight || 720);

    onProgress("Building Lobby 1: Cyclorama Studio & warming 3D Multi-Bounce Surfel Cloud...");
    await this.loadLobby(0);
    onProgress("Ready");
  }

  async _fetchAllShaders(shaderRoot) {
    const names = [
      "CommonMathBvh4.wgsl",
      "CommonSurfelCloud.wgsl",
      "VisibilityGBuffer.wgsl",
      "SurfelRadiosityIntegrate.wgsl",
      "SurfelLodTransfer.wgsl",
      "EmissiveDirectShadow.wgsl",
      "BlockerPenumbraFilter.wgsl",
      "SurfelGiSpecularResolve.wgsl",
      "DisplayPresentOverlay.wgsl",
    ];
    const texts = await Promise.all(
      names.map((n) => fetch(new URL(n, shaderRoot)).then((r) => {
        if (!r.ok) throw new Error(`Failed to fetch shader ${n}: HTTP ${r.status}`);
        return r.text();
      }))
    );
    const map = {};
    names.forEach((n, i) => { map[n] = texts[i]; });
    return map;
  }

  async _compileShaderChecked(label, code) {
    const mod = this.device.createShaderModule({ label, code });
    const info = await mod.getCompilationInfo();
    const errors = info.messages.filter((m) => m.type === "error");
    if (errors.length > 0) {
      const detail = errors.map((e) => `[${label}:${e.lineNum}:${e.linePos}] ${e.message}`).join("\n");
      throw new Error(`WGSL Compilation Error:\n${detail}`);
    }
    return mod;
  }

  async _compilePipelines(s) {
    const commonRay = s["CommonMathBvh4.wgsl"] + "\n";
    const commonSurfel = commonRay + s["CommonSurfelCloud.wgsl"] + "\n";

    this.device.pushErrorScope("validation");

    const [gbufMod, surfelMod, transferMod, directMod, filterMod, resolveMod, presentMod] = await Promise.all([
      this._compileShaderChecked("VisibilityGBuffer", commonRay + s["VisibilityGBuffer.wgsl"]),
      this._compileShaderChecked("SurfelRadiosityIntegrate", commonSurfel + s["SurfelRadiosityIntegrate.wgsl"]),
      this._compileShaderChecked("SurfelLodTransfer", s["SurfelLodTransfer.wgsl"]),
      this._compileShaderChecked("EmissiveDirectShadow", commonRay + s["EmissiveDirectShadow.wgsl"]),
      this._compileShaderChecked("BlockerPenumbraFilter", commonRay + s["BlockerPenumbraFilter.wgsl"]),
      this._compileShaderChecked("SurfelGiSpecularResolve", commonSurfel + s["SurfelGiSpecularResolve.wgsl"]),
      this._compileShaderChecked("DisplayPresentOverlay", s["DisplayPresentOverlay.wgsl"]),
    ]);

    // 1. Visibility G-Buffer Render Pipeline (exact 32B MRT: rgba32float + rgba16float + rgba16float)
    this.gbufferPipeline = this.device.createRenderPipeline({
      label: "VisibilityGBufferPipeline",
      layout: "auto",
      vertex: {
        module: gbufMod,
        entryPoint: "vsMain",
        buffers: [{
          arrayStride: 32,
          attributes: [
            { shaderLocation: 0, offset: 0, format: "float32x4" },
            { shaderLocation: 1, offset: 16, format: "float32x4" },
          ],
        }],
      },
      fragment: {
        module: gbufMod,
        entryPoint: "fsMain",
        targets: [
          { format: "rgba32float" },
          { format: "rgba16float" },
          { format: "rgba16float" },
        ],
      },
      primitive: {
        topology: "triangle-list",
        cullMode: "none", // Two-sided studio modifiers, V-flags, thin car glass & interior panels
      },
      depthStencil: {
        format: "depth32float",
        depthWriteEnabled: true,
        depthCompare: "less",
      },
    });

    // 2..5. Compute Pipelines
    this.surfelIntegratePipeline = this.device.createComputePipeline({
      label: "SurfelRadiosityIntegratePipeline",
      layout: "auto",
      compute: { module: surfelMod, entryPoint: "csMain" },
    });
    this.surfelTransferPipeline = this.device.createComputePipeline({
      label: "SurfelLodTransferPipeline",
      layout: "auto",
      compute: { module: transferMod, entryPoint: "csMain" },
    });
    this.emissiveShadowPipeline = this.device.createComputePipeline({
      label: "EmissiveDirectShadowPipeline",
      layout: "auto",
      compute: { module: directMod, entryPoint: "csMain" },
    });
    this.penumbraFilterPipeline = this.device.createComputePipeline({
      label: "BlockerPenumbraFilterPipeline",
      layout: "auto",
      compute: { module: filterMod, entryPoint: "csMain" },
    });
    this.surfelResolvePipeline = this.device.createComputePipeline({
      label: "SurfelGiSpecularResolvePipeline",
      layout: "auto",
      compute: { module: resolveMod, entryPoint: "csMain" },
    });

    // 6. Display Present Fullscreen Render Pipeline
    this.presentPipeline = this.device.createRenderPipeline({
      label: "DisplayPresentOverlayPipeline",
      layout: "auto",
      vertex: { module: presentMod, entryPoint: "vsMain" },
      fragment: {
        module: presentMod,
        entryPoint: "fsMain",
        targets: [{ format: this.canvasFormat }],
      },
      primitive: { topology: "triangle-list" },
    });

    const err = await this.device.popErrorScope();
    if (err) {
      throw new Error(`WebGPU Pipeline Validation Error: ${err.message}`);
    }
  }

  _createBufferWithData(typedArray, usage, label) {
    const byteLength = Math.max(16, Math.ceil(typedArray.byteLength / 4) * 4);
    const buf = this.device.createBuffer({ label, size: byteLength, usage });
    this.device.queue.writeBuffer(buf, 0, typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    return buf;
  }

  resize(width, height) {
    const w = Math.max(64, Math.min(2560, Math.floor(width)));
    const h = Math.max(64, Math.min(1440, Math.floor(height)));
    if (w === this.width && h === this.height && this.rt) {
      return;
    }
    this.width = w;
    this.height = h;
    this.canvas.width = w;
    this.canvas.height = h;
    this.historyValid = false;

    if (this.rt) {
      Object.values(this.rt).forEach((t) => {
        if (Array.isArray(t)) t.forEach((x) => x.destroy());
        else if (t && typeof t.destroy === "function") t.destroy();
      });
    }

    const mkTex = (label, format, extraUsage = 0) =>
      this.device.createTexture({
        label,
        size: [w, h, 1],
        format,
        usage: GPUTextureUsage.TEXTURE_BINDING | extraUsage,
      });

    const attachAndSample = GPUTextureUsage.RENDER_ATTACHMENT;
    const storageAndSample = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC;

    this.rt = {
      gbufPosMat: mkTex("GBufPosMat", "rgba32float", attachAndSample),
      gbufNormDep: [
        mkTex("GBufNormDep0", "rgba16float", attachAndSample),
        mkTex("GBufNormDep1", "rgba16float", attachAndSample),
      ],
      gbufGeomNorm: mkTex("GBufGeomNorm", "rgba16float", attachAndSample),
      depth: this.device.createTexture({
        label: "GBufDepth",
        size: [w, h, 1],
        format: "depth32float",
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
      }),
      rawDiff: mkTex("RawDirectDiff", "rgba16float", storageAndSample),
      rawSpec: mkTex("RawDirectSpec", "rgba16float", storageAndSample),
      filtDiff: [
        mkTex("FilteredDiff0", "rgba16float", storageAndSample),
        mkTex("FilteredDiff1", "rgba16float", storageAndSample),
      ],
      filtSpec: [
        mkTex("FilteredSpec0", "rgba16float", storageAndSample),
        mkTex("FilteredSpec1", "rgba16float", storageAndSample),
      ],
      histGi: [
        mkTex("HistGi0", "rgba16float", storageAndSample),
        mkTex("HistGi1", "rgba16float", storageAndSample),
      ],
      histRefl: [
        mkTex("HistRefl0", "rgba16float", storageAndSample),
        mkTex("HistRefl1", "rgba16float", storageAndSample),
      ],
      resolvedHdr: mkTex("ResolvedHdr", "rgba16float", storageAndSample),
    };

    this._rebuildBindGroups();
  }

  async loadLobby(lobbyIndex) {
    this._loadingLobby = true;
    try {
      const t0 = performance.now();
      this.activeLobbyIndex = lobbyIndex;
      this.dynamicSceneFramesRemaining = 0;
      this.lobby = buildLobbyByIndex(lobbyIndex, this.vehicleMesh.lampSockets);

    // Destroy previous lobby GPU buffers cleanly
    for (const key of ["staticRasterVb", "bvhBuffer", "triBuffer", "matLightBuffer", "surfelGeomBuffer", "surfelGridBuffer", "surfelIrrA", "surfelIrrB"]) {
      if (this[key]) {
        this[key].destroy();
        this[key] = null;
      }
    }

    // 1. Static BLAS4 + Unified Triangle Buffer (Static + Shared ControlVehicle)
    this.staticBlas = buildMeshBlas4(this.lobby.staticMesh, this.lobby.materials.materials, this.lobby.staticCastShadows);
    this.staticRasterVb = this._createBufferWithData(
      this.staticBlas.rasterVerts,
      GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      "StaticRasterVB"
    );

    const combinedTris = new Float32Array(this.staticBlas.orderedTris.length + this.vehicleBlas.orderedTris.length);
    combinedTris.set(this.staticBlas.orderedTris, 0);
    combinedTris.set(this.vehicleBlas.orderedTris, this.staticBlas.orderedTris.length);
    this.triBuffer = this._createBufferWithData(combinedTris, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, "SceneTriangles");

    // 2. Two-Level TLAS4 + Canonical Instance Records [0 = Static, 1..N = Vehicles]
    this.lobby.vehicles.forEach((v) => {
      v.prevTranslation = [...v.translation];
      v.prevYawRad = v.yawRad;
    });
    const instances = [
      { isVehicle: false, translation: [0, 0, 0], yawRad: 0.0, scale: 1.0, castShadows: true },
      ...this.lobby.vehicles,
    ];
    this.tlasState = assembleTwoLevelSceneBvh(this.staticBlas, this.vehicleBlas, instances);
    // Pad BVH buffer slightly so dynamic TLAS rebuilds fit in-place
    const bvhCapacityWords = Math.ceil(this.tlasState.bvhWords.length * 1.15);
    this.bvhBuffer = this.device.createBuffer({
      label: "SceneBvh",
      size: bvhCapacityWords * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(this.bvhBuffer, 0, this.tlasState.bvhWords);

    // 3. Unified Materials + Area/Tube/IES Luminaires + LightTree + IES LUTs
    this.lightPack = packUnifiedMaterialsAndLightsBuffer(
      this.lobby.materials,
      this.lobby.luminaires,
      this.iesCatalog,
      this.settings.groupMultipliers
    );
    this.matLightBuffer = this._createBufferWithData(
      this.lightPack.packed,
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      "MaterialsAndLights"
    );

    // Apply hero camera preset first: the adaptive surfel LOD cut is selected around the starting camera
    this.applyCameraPreset(0);

    // 4. Adaptive Surfel LOD Forest + Toroidal Clipmap Residency (built off-thread in the residency worker)
    await this._initAdaptiveSurfels();

    this.historyValid = false;
    this.pingPong = 0;
    this._rebuildBindGroups();

    // 5. Instant Multi-Bounce 8-Ray + Coplanar-Diffused Surfel Radiosity Warmup on Load
    const initBounces = Math.max(4, Math.min(24, this.settings.bakeBounceCount || 7));
    await this._runWarmupSurfelBounces(initBounces, true);

    this.metrics.lobbyBuildMs = performance.now() - t0;
    this.metrics.totalTriangles = this.lobby.staticMesh.triangleCount + this.lobby.vehicles.length * this.vehicleMesh.triangleCount;
    this.metrics.wideNodeCount = this.staticBlas.wideNodeCount + this.vehicleBlas.wideNodeCount;
    this.metrics.activeLuminaires = this.lightPack.activeCount;
    this.metrics.lastBakeBounces = initBounces;
    this.metrics.lastBakeRays = Math.max(8, this.settings.giRaysPerSurfel);
    } finally {
      this._loadingLobby = false;
    }
  }

  async _waitForGpuIdle() {
    try {
      await this.device.queue.onSubmittedWorkDone();
    } catch {
      // Safe fallback on headless Dawn/SwiftShader wire builds when queue work is already retired.
    }
  }

  /**
   * Recompiles the 3D Surfel Lattice using updated Global + Per-Object Surfel Density multipliers
   * and bakes multi-bounce 3D Surfel Radiosity atomically without rebuilding scene geometry/BVH4!
   */
  async recompileAndBakeSurfels({ bounces = this.settings.bakeBounceCount, raysOverride = null } = {}) {
    if (!this.lobby || this._loadingLobby) return null;
    this._loadingLobby = true;
    const t0 = performance.now();
    try {
      await this._waitForGpuIdle();
      const retiredBuffers = ["surfelGeomBuffer", "surfelGridBuffer", "surfelIrrA", "surfelIrrB"]
        .map((k) => this[k])
        .filter(Boolean);
      for (const k of ["surfelGeomBuffer", "surfelGridBuffer", "surfelIrrA", "surfelIrrB"]) this[k] = null;

      await this._initAdaptiveSurfels();

      this.pingPong = 0;
      this._rebuildBindGroups();

      const savedRays = this.settings.giRaysPerSurfel;
      if (raysOverride !== null) {
        this.settings.giRaysPerSurfel = raysOverride;
      }
      const nBounces = Math.max(2, Math.min(32, Math.round(bounces)));
      await this._runWarmupSurfelBounces(nBounces, true);
      const usedRays = Math.max(8, this.settings.giRaysPerSurfel);
      this.settings.giRaysPerSurfel = savedRays;

      for (const oldBuf of retiredBuffers) {
        try { oldBuf.destroy(); } catch {}
      }

      this.metrics.lastBakeBounces = nBounces;
      this.metrics.lastBakeRays = usedRays;
      this.metrics.lastBakeMs = performance.now() - t0;
      return this.surfelObjectBreakdown;
    } finally {
      this._loadingLobby = false;
    }
  }

  /**
   * Runs a dedicated High-Quality Multi-Bounce 3D Surfel Bake (16 hemisphere rays/surfel/bounce)
   * on the current surfel layout and mirrors both ping-pong buffers for 0.00% variance!
   */
  async bakeSurfelsHighQuality(bounces = this.settings.bakeBounceCount, raysPerBounce = 16) {
    if (!this.lobby || this._loadingLobby) return;
    this._loadingLobby = true;
    const t0 = performance.now();
    try {
      await this._waitForGpuIdle();
      const savedRays = this.settings.giRaysPerSurfel;
      this.settings.giRaysPerSurfel = Math.max(8, Math.min(24, raysPerBounce));
      const nBounces = Math.max(2, Math.min(32, Math.round(bounces)));
      await this._runWarmupSurfelBounces(nBounces, true);
      this.settings.giRaysPerSurfel = savedRays;

      this.metrics.lastBakeBounces = nBounces;
      this.metrics.lastBakeRays = raysPerBounce;
      this.metrics.lastBakeMs = performance.now() - t0;
    } finally {
      this._loadingLobby = false;
    }
  }

  /**
   * (Re)builds the adaptive surfel LOD forest for the active lobby + density settings, allocates the fixed-capacity GPU
   * surfel pool and uploads the initial LOD cut selected around the current camera.
   */
  async _initAdaptiveSurfels() {
    const initDelta = await this.surfelHost.init({
      lobby: this.lobby,
      vehicleMesh: this.vehicleMesh,
      vehicleMaterials: this.baseVehicleMaterialPalette.materials,
      density: { globalDensity: this.settings.globalSurfelDensity, objectDensityMap: this.settings.objectSurfelDensity },
      camera: { position: this.camera.position, lodDetail: this.settings.lodDetail },
    });

    const cap = this.surfelPoolCapacity;
    this.surfelGeomBuffer = this.device.createBuffer({
      label: "SurfelGeometryPool",
      size: cap * 48,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.surfelGridBuffer = this.device.createBuffer({
      label: "SurfelClipmapGrid",
      size: Math.ceil(initDelta.gridTotalWords * 1.25) * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    const irrBytes = cap * 4 * 16;
    this.surfelIrrA = this.device.createBuffer({ label: "SurfelIrrA", size: irrBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    this.surfelIrrB = this.device.createBuffer({ label: "SurfelIrrB", size: irrBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    this._ensureTransferRecordCapacity(4096);

    this.surfelObjectBreakdown = initDelta.objectBreakdown || [];
    this.metrics.lodCompileMs = initDelta.compileMs || 0;
    this.metrics.lodForestNodes = initDelta.forestNodes || 0;
    this.pingPong = 0;
    // Pool buffers are zero-initialised, so the initial delta's transfer records (all source-less) are skipped
    this._applyResidencyDelta(initDelta, { skipTransfer: true });
    this._rebuildBindGroups();
  }

  _ensureTransferRecordCapacity(records) {
    if (this.transferRecordBuffer && records <= this.transferRecordCapacity) return false;
    if (this.transferRecordBuffer) this.transferRecordBuffer.destroy();
    this.transferRecordCapacity = Math.max(4096, Math.ceil(records * 1.5));
    this.transferRecordBuffer = this.device.createBuffer({
      label: "SurfelLodTransferRecords",
      size: this.transferRecordCapacity * TransferRecordWords * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    return true;
  }

  /**
   * Applies one residency delta: partial pool geometry + toroidal CSR uploads, clipmap origins, and (in its own submit,
   * strictly ordered) the radiance-inheritance transfer pass for every newly streamed surfel.
   */
  _applyResidencyDelta(delta, { skipTransfer = false } = {}) {
    const q = this.device.queue;
    let rebind = false;

    if (delta.geometry && delta.geometry.data.length) {
      q.writeBuffer(this.surfelGeomBuffer, delta.geometry.minSlot * 48, delta.geometry.data);
    }

    const neededGridBytes = delta.gridTotalWords * 4;
    if (neededGridBytes > this.surfelGridBuffer.size) {
      // Only happens on a CSR relayout, which always ships a full upload
      this.surfelGridBuffer.destroy();
      this.surfelGridBuffer = this.device.createBuffer({
        label: "SurfelClipmapGrid",
        size: Math.ceil(delta.gridTotalWords * 1.25) * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      rebind = true;
    }
    for (const u of delta.gridUploads) {
      if (u.data.length) q.writeBuffer(this.surfelGridBuffer, u.wordOffset * 4, u.data);
    }

    this.surfelHighWater = delta.highWater;
    this.surfelHeaderWordCount = delta.headerWordCount;
    this.clipmapOrigins.set(delta.origins);

    if (!skipTransfer && delta.transferCount > 0) {
      if (this._ensureTransferRecordCapacity(delta.transferCount)) rebind = true;
    }
    if (rebind) this._rebuildBindGroups();

    if (!skipTransfer && delta.transferCount > 0) {
      q.writeBuffer(this.transferRecordBuffer, 0, delta.transferWords);
      // Latest radiance lives in the buffer the next integrate pass reads: A when pingPong == 0, else B
      q.writeBuffer(this.transferParamsBuffer, 0, new Uint32Array([delta.transferCount, this.pingPong === 1 ? 1 : 0, 0, 0]));
      const enc = this.device.createCommandEncoder({ label: "SurfelLodTransfer" });
      const pass = enc.beginComputePass({ label: "SurfelLodTransferPass" });
      pass.setPipeline(this.surfelTransferPipeline);
      pass.setBindGroup(0, this.surfelTransferBg);
      pass.dispatchWorkgroups(Math.ceil(delta.transferCount / 64), 1, 1);
      pass.end();
      q.submit([enc.finish()]);
    }

    const st = delta.stats;
    this.metrics.totalSurfels = st.resident;
    this.metrics.csrEntries = st.gridEntries;
    const perObj = new Map(delta.residentByObject);
    for (const item of this.surfelObjectBreakdown) {
      item.residentCount = perObj.get(item.objIdx) || 0;
    }
    this.metrics.lod = {
      mode: this.surfelHost.mode,
      resident: st.resident,
      capacity: st.capacity,
      added: st.added,
      removed: st.removed,
      refined: st.refined,
      merged: st.merged,
      updateMs: st.updateMs,
      updates: st.updates,
      autoLodScale: st.autoLodScale,
      levelHistogram: st.levelHistogram,
      ringHistogram: st.ringHistogram,
      gridEntries: st.gridEntries,
      totalNodes: this.metrics.lodForestNodes,
      seq: delta.seq,
    };
  }

  /** Posts the camera / vehicles to the residency worker and applies every delta that has arrived (in order). */
  _pumpAdaptiveSurfels() {
    for (const d of this.surfelHost.takeDeltas()) this._applyResidencyDelta(d);
    this.surfelHost.requestUpdate({
      cameraPos: this.camera.position,
      lodDetail: this.settings.lodDetail,
      freezeLod: this.settings.freezeLod,
      vehicles: this.lobby.vehicles,
    });
  }

  /**
   * Synchronises the adaptive surfel LOD cut with the current camera right now (posts the camera, waits for the
   * residency worker and applies every resulting delta). Used by tooling / captures; the interactive loop streams.
   */
  async settleAdaptiveSurfels() {
    if (!this.lobby || !this.surfelGeomBuffer) return;
    for (let pass = 0; pass < 2; pass++) {
      this.surfelHost.requestUpdate({
        cameraPos: this.camera.position,
        lodDetail: this.settings.lodDetail,
        freezeLod: this.settings.freezeLod,
        vehicles: this.lobby.vehicles,
      });
      await this.surfelHost.flush();
      for (const d of this.surfelHost.takeDeltas()) this._applyResidencyDelta(d);
      await this._waitForGpuIdle();
    }
  }

  applyCameraPreset(presetIdx) {
    if (!this.lobby || !this.lobby.cameraPresets.length) return;
    const p = this.lobby.cameraPresets[Math.max(0, Math.min(this.lobby.cameraPresets.length - 1, presetIdx))];
    this.camera.position = [...p.position];
    this.camera.target = [...p.target];
    this.camera.fovDeg = p.fovDeg ?? 38.0;
    this.prevViewProj = null;
    this.historyValid = false;
  }

  /**
   * Updates luminaire enables / group multipliers or hero paint live without rebuilding static geometry!
   */
  refreshMaterialsAndLights(warmBounces = 4) {
    if (!this.lobby) return;
    const nextPack = packUnifiedMaterialsAndLightsBuffer(
      this.lobby.materials,
      this.lobby.luminaires,
      this.iesCatalog,
      this.settings.groupMultipliers
    );
    this.lightPack = nextPack;
    if (nextPack.packed.byteLength > this.matLightBuffer.size) {
      this.matLightBuffer.destroy();
      this.matLightBuffer = this._createBufferWithData(nextPack.packed, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, "MaterialsAndLights");
      this._rebuildBindGroups();
    } else {
      this.device.queue.writeBuffer(this.matLightBuffer, 0, nextPack.packed);
    }
    this.metrics.activeLuminaires = nextPack.activeCount;
    if (warmBounces > 0) {
      this.dynamicSceneFramesRemaining = Math.max(this.dynamicSceneFramesRemaining || 0, 20);
    }
  }

  setHeroVehiclePaint(srgbHex, metalness = 0.82, roughness = 0.13) {
    if (!this.lobby || !this.lobby.vehicles.length) return;
    const hero = this.lobby.vehicles[0];
    const mat = this.lobby.materials.materials[hero.bodyPaintSlot];
    if (mat) {
      mat.albedo = SrgbHexToLinearRgb(srgbHex);
      mat.metalness = metalness;
      mat.roughness = roughness;
      // Sync resident hero-car surfel diffuse reflectance (residency worker re-writes the pool records) + material buffer
      this.surfelHost.setMaterial({ slot: hero.bodyPaintSlot, albedo: mat.albedo, metalness, roughness });
      this.refreshMaterialsAndLights(4);
    }
  }

  /**
   * Drives the Hero Vehicle (`vehicles[0]`) in real time, updating TLAS4 + Vehicle Optical Luminaires + Dynamic 3D Surfels!
   */
  stepHeroVehicleDrive(forwardMeters, steerRad) {
    if (!this.lobby || !this.lobby.vehicles.length) return;
    const hero = this.lobby.vehicles[0];
    hero.prevTranslation = [...hero.translation];
    hero.prevYawRad = hero.yawRad;

    if (Math.abs(forwardMeters) < 1e-5 && Math.abs(steerRad) < 1e-5) {
      return;
    }

    hero.yawRad += steerRad;
    const fwdX = Math.cos(hero.yawRad);
    const fwdZ = -Math.sin(hero.yawRad);
    hero.translation[0] = Math.max(-16.0, Math.min(16.0, hero.translation[0] + fwdX * forwardMeters));
    hero.translation[2] = Math.max(-12.0, Math.min(12.0, hero.translation[2] + fwdZ * forwardMeters));
    this.dynamicSceneFramesRemaining = 12;

    // 1. Rebuild TLAS4 + InstanceRecords in <0.05ms
    const instances = [
      { isVehicle: false, translation: [0, 0, 0], yawRad: 0.0, scale: 1.0, castShadows: true },
      ...this.lobby.vehicles,
    ];
    this.tlasState = assembleTwoLevelSceneBvh(this.staticBlas, this.vehicleBlas, instances);
    this.device.queue.writeBuffer(this.bvhBuffer, 0, this.tlasState.bvhWords);

    // 2. Sync hero vehicle's 6 optical luminaires (ECE Headlamps + DRLs + Ruby Taillights)
    const nonHeroLights = this.lobby.luminaires.filter((l) => !l.id.startsWith("veh_0_"));
    const updatedHeroLights = buildVehicleOpticLuminaires(hero, 0, this.vehicleMesh.lampSockets);
    // Preserve enabled flags
    for (const nl of updatedHeroLights) {
      const old = this.lobby.luminaires.find((o) => o.id === nl.id);
      if (old) nl.enabled = old.enabled;
    }
    this.lobby.luminaires = [...nonHeroLights, ...updatedHeroLights];
    this.refreshMaterialsAndLights(0);

    // 3. Vehicle surfels follow automatically: the residency worker receives the new pose with the next frame request,
    //    re-selects the vehicle's LOD cut and streams the moved records + re-registered clipmap levels.
  }

  _rebuildBindGroups() {
    if (!this.rt || !this.bvhBuffer || !this.surfelGeomBuffer || !this.surfelGridBuffer || !this.transferRecordBuffer) return;

    this.gbufferBindGroup = this.device.createBindGroup({
      label: "GBufferBG",
      layout: this.gbufferPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuffer } },
        { binding: 1, resource: { buffer: this.bvhBuffer } },
        // VisibilityGBuffer only uses uFrame, sSceneBvh, sMaterialsAndLights; bind triBuffer if referenced, auto-layout binds only statically used globals!
        { binding: 3, resource: { buffer: this.matLightBuffer } },
      ],
    });

    const makeSurfelIntegrateBg = (irrRead, irrWrite) =>
      this.device.createBindGroup({
        label: "SurfelIntegrateBG",
        layout: this.surfelIntegratePipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniformBuffer } },
          { binding: 1, resource: { buffer: this.bvhBuffer } },
          { binding: 2, resource: { buffer: this.triBuffer } },
          { binding: 3, resource: { buffer: this.matLightBuffer } },
          { binding: 4, resource: { buffer: this.surfelGeomBuffer } },
          { binding: 5, resource: { buffer: this.surfelGridBuffer } },
          { binding: 6, resource: { buffer: irrRead } },
          { binding: 7, resource: { buffer: irrWrite } },
        ],
      });

    this.surfelIntegrateBg = [
      makeSurfelIntegrateBg(this.surfelIrrA, this.surfelIrrB),
      makeSurfelIntegrateBg(this.surfelIrrB, this.surfelIrrA),
    ];

    this.surfelTransferBg = this.device.createBindGroup({
      label: "SurfelLodTransferBG",
      layout: this.surfelTransferPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.transferParamsBuffer } },
        { binding: 1, resource: { buffer: this.transferRecordBuffer } },
        { binding: 2, resource: { buffer: this.surfelIrrA } },
        { binding: 3, resource: { buffer: this.surfelIrrB } },
      ],
    });

    const posView  = this.rt.gbufPosMat.createView();
    const geomView = this.rt.gbufGeomNorm.createView();
    const ndView   = [this.rt.gbufNormDep[0].createView(), this.rt.gbufNormDep[1].createView()];
    const rawDView = this.rt.rawDiff.createView();
    const rawSView = this.rt.rawSpec.createView();
    const fDiffV   = [this.rt.filtDiff[0].createView(), this.rt.filtDiff[1].createView()];
    const fSpecV   = [this.rt.filtSpec[0].createView(), this.rt.filtSpec[1].createView()];
    const hGiV     = [this.rt.histGi[0].createView(),   this.rt.histGi[1].createView()];
    const hReflV   = [this.rt.histRefl[0].createView(), this.rt.histRefl[1].createView()];
    const hdrView  = this.rt.resolvedHdr.createView();

    this.emissiveShadowBg = [0, 1].map((cur) =>
      this.device.createBindGroup({
        label: `EmissiveShadowBG_${cur}`,
        layout: this.emissiveShadowPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniformBuffer } },
          { binding: 1, resource: { buffer: this.bvhBuffer } },
          { binding: 2, resource: { buffer: this.triBuffer } },
          { binding: 3, resource: { buffer: this.matLightBuffer } },
          { binding: 4, resource: { buffer: this.blueNoiseBuffer } },
          { binding: 5, resource: posView },
          { binding: 6, resource: ndView[cur] },
          { binding: 7, resource: geomView },
          { binding: 8, resource: rawDView },
          { binding: 9, resource: rawSView },
        ],
      })
    );

    this.penumbraFilterBg = [0, 1].map((cur) => {
      const prev = 1 - cur;
      return this.device.createBindGroup({
        label: `PenumbraFilterBG_${cur}`,
        layout: this.penumbraFilterPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniformBuffer } },
          { binding: 1, resource: { buffer: this.bvhBuffer } },
          { binding: 4, resource: posView },
          { binding: 5, resource: ndView[cur] },
          { binding: 6, resource: geomView },
          { binding: 7, resource: ndView[prev] },
          { binding: 8, resource: rawDView },
          { binding: 9, resource: rawSView },
          { binding: 10, resource: fDiffV[prev] },
          { binding: 11, resource: fSpecV[prev] },
          { binding: 12, resource: fDiffV[cur] },
          { binding: 13, resource: fSpecV[cur] },
        ],
      });
    });

    this.surfelResolveBg = [0, 1].map((cur) => {
      const prev = 1 - cur;
      // After SurfelRadiosityIntegrate[cur], updated SH1 lives in surfelIrrB when cur=0, and surfelIrrA when cur=1
      const latestSurfelIrr = cur === 0 ? this.surfelIrrB : this.surfelIrrA;
      return this.device.createBindGroup({
        label: `SurfelResolveBG_${cur}`,
        layout: this.surfelResolvePipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniformBuffer } },
          { binding: 1, resource: { buffer: this.bvhBuffer } },
          { binding: 2, resource: { buffer: this.triBuffer } },
          { binding: 3, resource: { buffer: this.matLightBuffer } },
          { binding: 4, resource: { buffer: this.surfelGeomBuffer } },
          { binding: 5, resource: { buffer: this.surfelGridBuffer } },
          { binding: 6, resource: { buffer: latestSurfelIrr } },
          { binding: 7, resource: { buffer: this.blueNoiseBuffer } },
          { binding: 8, resource: posView },
          { binding: 9, resource: ndView[cur] },
          { binding: 10, resource: geomView },
          { binding: 11, resource: ndView[prev] },
          { binding: 12, resource: fDiffV[cur] },
          { binding: 13, resource: fSpecV[cur] },
          { binding: 14, resource: hGiV[prev] },
          { binding: 15, resource: hReflV[prev] },
          { binding: 16, resource: hdrView },
          { binding: 17, resource: hGiV[cur] },
          { binding: 18, resource: hReflV[cur] },
        ],
      });
    });

    this.presentBg = [0, 1].map((cur) =>
      this.device.createBindGroup({
        label: `PresentBG_${cur}`,
        layout: this.presentPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniformBuffer } },
          { binding: 1, resource: hdrView },
          { binding: 2, resource: ndView[cur] },
        ],
      })
    );
  }

  _writeFrameUniforms(isWarmupPass = false, customFrameIdx = null, historyFlagOverride = null) {
    const f = this.uniformF32;
    const u = this.uniformU32;

    const aspect = this.width / Math.max(1, this.height);
    const view = lookAtRh(this.camera.position, this.camera.target, [0, 1, 0]);
    const proj = perspectiveRhZeroToOne((this.camera.fovDeg * Math.PI) / 180.0, aspect, 0.12, 260.0);
    const viewProj = multiplyMat4(proj, view);
    const invViewProj = invertMat4(viewProj);
    const prevVp = this.prevViewProj || viewProj;

    f.set(viewProj, 0);
    f.set(prevVp, 16);
    f.set(invViewProj, 32);

    // CameraPosAndTime [48..51]
    f[48] = this.camera.position[0];
    f[49] = this.camera.position[1];
    f[50] = this.camera.position[2];
    f[51] = (performance.now() - this.startTimeMs) * 0.001;

    // ViewportAndFrame [52..55]
    u[52] = this.width;
    u[53] = this.height;
    u[54] = customFrameIdx ?? this.frameIndex;
    u[55] = this.settings.renderMode >>> 0;

    // BvhAndLightMeta [56..59]
    u[56] = this.tlasState.tlasRootNode >>> 0;
    u[57] = this.tlasState.instanceTableWordOffset >>> 0;
    u[58] = this.lightPack.activeCount >>> 0;
    u[59] = this.lightPack.luminaireBaseVec4 >>> 0;

    // TreeAndIesMeta [60..63]
    u[60] = this.lightPack.treeBaseVec4 >>> 0;
    u[61] = this.lightPack.treeNodeCount >>> 0;
    u[62] = this.lightPack.iesBaseVec4 >>> 0;
    u[63] = this.surfelHighWater >>> 0;

    // Cascade0Min [64..67]
    f[64] = 0.0;
    f[65] = 0.0;
    f[66] = 0.0;
    f[67] = this.surfelHeaderWordCount;

    // Cascade0InvCell [68..71]
    f[68] = 0.0;
    f[69] = 0.0;
    f[70] = 0.0;
    f[71] = (historyFlagOverride !== null ? historyFlagOverride : this.historyValid) ? 1.0 : 0.0;

    // Cascade1Min [72..75]
    f[72] = 0.0;
    f[73] = 0.0;
    f[74] = 0.0;
    f[75] = this.settings.subSurfelContactRange;

    // Cascade1InvCell [76..79]
    f[76] = 0.0;
    f[77] = 0.0;
    f[78] = 0.0;
    f[79] = isWarmupPass ? 1.0 : ((this.dynamicSceneFramesRemaining > 0) ? -1.0 : 0.0);

    // SkyTopAndExposure [80..83]
    const totalEv = (this.lobby.exposureEv || 0.0) + this.settings.exposureBiasEv;
    f[80] = this.lobby.skyAmbientTop[0];
    f[81] = this.lobby.skyAmbientTop[1];
    f[82] = this.lobby.skyAmbientTop[2];
    f[83] = Math.pow(2.0, totalEv);

    // SkyGroundAndFlags [84..87]
    const flags =
      ((this.lobby.dustMotes && this.settings.enableDustMotes) ? 1 : 0) |
      (this.settings.enableReflections ? 2 : 0) |
      ((this.settings.enableSubSurfelContact && this.settings.subSurfelContactRange > 0.01) ? 4 : 0);
    f[84] = this.lobby.skyAmbientGround[0];
    f[85] = this.lobby.skyAmbientGround[1];
    f[86] = this.lobby.skyAmbientGround[2];
    f[87] = flags;

    // QualityKnobs [88..91]
    f[88] = this.settings.giBounceMultiplier;
    f[89] = this.settings.emissiveShadowSoftness;
    f[90] = this.settings.specularMultiplier;
    f[91] = this.settings.splitScreenX;

    // GiTraceKnobs [92..95]
    f[92] = this.settings.giRaysPerSurfel;
    f[93] = this.settings.giMaxTraceDist;
    f[94] = this.settings.surfelDiffusionStrength;
    f[95] = this.settings.reflMaxTraceDist;

    // ClipmapMeta [96..99] + ClipmapOrigin[6] [100..123] (toroidal window origins in per-level cell units)
    f[96] = ClipmapBaseCellSize;
    f[97] = 1.0 / ClipmapBaseCellSize;
    f[98] = this.settings.lodDetail;
    f[99] = 0.0;
    this.uniformI32.set(this.clipmapOrigins, 100);

    this.device.queue.writeBuffer(this.uniformBuffer, 0, this.uniformArrayBuffer, 0, UniformBufferBytes);
    return viewProj;
  }

  async _runWarmupSurfelBounces(bounceCount = 8, resetFirstBounce = true) {
    const workgroups = Math.max(1, Math.ceil(this.surfelHighWater / 64));
    let pp = this.pingPong;
    const startIdx = resetFirstBounce ? 0 : 2;
    for (let i = 0; i < bounceCount; i++) {
      const b = startIdx + i;
      this._writeFrameUniforms(true, b, b > 0);
      const enc = this.device.createCommandEncoder({ label: `SurfelWarmup_${b}` });
      const pass = enc.beginComputePass();
      pass.setPipeline(this.surfelIntegratePipeline);
      pass.setBindGroup(0, this.surfelIntegrateBg[pp]);
      pass.dispatchWorkgroups(workgroups, 1, 1);
      pass.end();
      this.device.queue.submit([enc.finish()]);
      pp = 1 - pp;
      await this._waitForGpuIdle();
      await new Promise((r) => setTimeout(r, 0));
    }
    // Mirror final converged warmup buffer into both ping-pong slots so 1/4 staggered steady-state starts 100% uniform!
    const latestBuf = pp === 0 ? this.surfelIrrA : this.surfelIrrB;
    const otherBuf  = pp === 0 ? this.surfelIrrB : this.surfelIrrA;
    const copyEnc = this.device.createCommandEncoder({ label: "SurfelWarmupMirror" });
    copyEnc.copyBufferToBuffer(latestBuf, 0, otherBuf, 0, latestBuf.size);
    this.device.queue.submit([copyEnc.finish()]);
    await this._waitForGpuIdle();
    this.pingPong = pp;
  }

  renderFrame() {
    if (!this.device || !this.lobby || this._loadingLobby) return;
    const t0 = performance.now();

    // Stream adaptive surfel LOD deltas (geometry / clipmap CSR / radiance transfer) before this frame's uniforms
    this._pumpAdaptiveSurfels();

    const cur = this.pingPong;
    const viewProj = this._writeFrameUniforms(false);
    if (this.dynamicSceneFramesRemaining > 0) {
      this.dynamicSceneFramesRemaining--;
    }

    const enc = this.device.createCommandEncoder({ label: "SurfelGiFrameEncoder" });

    // Pass 1: Primary Hardware Raster Visibility G-Buffer
    {
      const gpass = enc.beginRenderPass({
        label: "VisibilityGBufferPass",
        colorAttachments: [
          { view: this.rt.gbufPosMat.createView(), clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: "clear", storeOp: "store" },
          { view: this.rt.gbufNormDep[cur].createView(), clearValue: { r: 0, g: 1, b: 0, a: 0 }, loadOp: "clear", storeOp: "store" },
          { view: this.rt.gbufGeomNorm.createView(), clearValue: { r: 0, g: 1, b: 0, a: 1 }, loadOp: "clear", storeOp: "store" },
        ],
        depthStencilAttachment: {
          view: this.rt.depth.createView(),
          depthClearValue: 1.0,
          depthLoadOp: "clear",
          depthStoreOp: "store",
        },
      });
      gpass.setPipeline(this.gbufferPipeline);
      gpass.setBindGroup(0, this.gbufferBindGroup);

      // Instance 0: Static Scene
      gpass.setVertexBuffer(0, this.staticRasterVb);
      gpass.draw(this.lobby.staticMesh.triangleCount * 3, 1, 0, 0);

      // Instances 1..N: Shared ControlVehicle Template
      if (this.lobby.vehicles.length > 0) {
        gpass.setVertexBuffer(0, this.vehicleRasterVb);
        gpass.draw(this.vehicleMesh.triangleCount * 3, this.lobby.vehicles.length, 0, 1);
      }
      gpass.end();
    }

    // Pass 2..5: Compute Passes (Surfel Multi-Bounce Radiosity -> Emissive Shadows -> Penumbra Filter -> Surfel GI + Reflection Resolve)
    const wgX = Math.ceil(this.width / 8);
    const wgY = Math.ceil(this.height / 8);
    const surfelWg = Math.max(1, Math.ceil(this.surfelHighWater / 64));

    {
      const cpass = enc.beginComputePass({ label: "SurfelGiAndShadowComputePass" });

      // 2. Update 3D World Surfel Multi-Bounce SH1 Radiosity (skipped at 0.0ms cost when Baked Surfels are Frozen!)
      if (!this.settings.freezeBakedSurfels) {
        cpass.setPipeline(this.surfelIntegratePipeline);
        cpass.setBindGroup(0, this.surfelIntegrateBg[cur]);
        cpass.dispatchWorkgroups(surfelWg, 1, 1);
      }

      // 3. Per-pixel Unified Area/Tube/IES Emissive BVH4 Shadows
      cpass.setPipeline(this.emissiveShadowPipeline);
      cpass.setBindGroup(0, this.emissiveShadowBg[cur]);
      cpass.dispatchWorkgroups(wgX, wgY, 1);

      // 4. Contact-Hardening Spatiotemporal Blocker Penumbra Filter
      cpass.setPipeline(this.penumbraFilterPipeline);
      cpass.setBindGroup(0, this.penumbraFilterBg[cur]);
      cpass.dispatchWorkgroups(wgX, wgY, 1);

      // 5. Two-Cascade 3D Surfel SH1 Cloud Gather + Sub-Surfel Contact Ray + BVH4 Reflections
      cpass.setPipeline(this.surfelResolvePipeline);
      cpass.setBindGroup(0, this.surfelResolveBg[cur]);
      cpass.dispatchWorkgroups(wgX, wgY, 1);

      cpass.end();
    }

    // Pass 6: Studio AgX Filmic Display Present + Optional 3D Dust Motes
    {
      const swapView = this.context.getCurrentTexture().createView();
      const ppass = enc.beginRenderPass({
        label: "DisplayPresentPass",
        colorAttachments: [{
          view: swapView,
          clearValue: { r: 0.02, g: 0.02, b: 0.025, a: 1.0 },
          loadOp: "clear",
          storeOp: "store",
        }],
      });
      ppass.setPipeline(this.presentPipeline);
      ppass.setBindGroup(0, this.presentBg[cur]);
      ppass.draw(3, 1, 0, 0);
      ppass.end();
    }

    this.device.queue.submit([enc.finish()]);

    this.prevViewProj = viewProj;
    this.historyValid = true;
    this.pingPong = 1 - cur;
    this.frameIndex++;

    const dt = performance.now() - t0;
    this.metrics.frameCpuMs = this.metrics.frameCpuMs * 0.9 + dt * 0.1;
  }

  /**
   * Quantitative GPU readback audit of `resolvedHdr` (float16x4) to verify:
   *   - Zero NaN / Inf pixels
   *   - Non-zero linear radiance & shadow contrast
   *   - Zero magenta missing-surfel pixels in Mode 6 (Surfel Coverage Audit)
   */
  async readbackResolvedHdrStats() {
    await this.device.queue.onSubmittedWorkDone();
    const bytesPerRow = Math.ceil((this.width * 8) / 256) * 256;
    const readBuf = this.device.createBuffer({
      size: bytesPerRow * this.height,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer(
      { texture: this.rt.resolvedHdr },
      { buffer: readBuf, bytesPerRow, rowsPerImage: this.height },
      [this.width, this.height, 1]
    );
    this.device.queue.submit([enc.finish()]);
    await readBuf.mapAsync(GPUMapMode.READ);

    const u16 = new Uint16Array(readBuf.getMappedRange());
    const decodeF16 = (h) => {
      const s = (h & 0x8000) ? -1 : 1;
      const e = (h >> 10) & 0x1f;
      const m = h & 0x03ff;
      if (e === 0) return s * Math.pow(2, -14) * (m / 1024);
      if (e === 31) return m ? NaN : s * Infinity;
      return s * Math.pow(2, e - 15) * (1 + m / 1024);
    };

    let sumR = 0, sumG = 0, sumB = 0, sumLuma = 0, sumVis = 0;
    let minVis = 1.0, maxLuma = 0.0;
    let nanCount = 0;
    let missingSurfelMagentaCount = 0;
    let sampleCount = 0;
    const stride = 2; // Sample every 2nd pixel across full frame for fast exact statistics

    for (let y = 0; y < this.height; y += stride) {
      const rowU16 = (y * bytesPerRow) >> 1;
      for (let x = 0; x < this.width; x += stride) {
        const idx = rowU16 + x * 4;
        const r = decodeF16(u16[idx]);
        const g = decodeF16(u16[idx + 1]);
        const b = decodeF16(u16[idx + 2]);
        const a = decodeF16(u16[idx + 3]);
        if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
          nanCount++;
          continue;
        }
        if (r > 3.5 && g < 0.05 && b > 3.5) {
          missingSurfelMagentaCount++;
        }
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        sumR += r; sumG += g; sumB += b;
        sumLuma += luma;
        sumVis += a;
        if (a < minVis) minVis = a;
        if (luma > maxLuma) maxLuma = luma;
        sampleCount++;
      }
    }

    readBuf.unmap();
    readBuf.destroy();

    return {
      sampleCount,
      nanCount,
      missingSurfelMagentaCount,
      zeroMissCoveragePct: sampleCount > 0 ? 100.0 * (1.0 - missingSurfelMagentaCount / sampleCount) : 100.0,
      meanRgb: sampleCount > 0 ? [sumR / sampleCount, sumG / sampleCount, sumB / sampleCount] : [0, 0, 0],
      meanLuma: sampleCount > 0 ? sumLuma / sampleCount : 0,
      maxLuma,
      meanShadowVis: sampleCount > 0 ? sumVis / sampleCount : 1,
      minShadowVis: minVis,
    };
  }
}
