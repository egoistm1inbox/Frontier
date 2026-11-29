/*====================================================================================================================================
                                                     SURFELSTUDIOCONTROLLER.JS
====================================================================================================================================*/
// Interactive 3D Studio Camera, WASD Hero Vehicle Driver, Lobby Switcher, A/B Diagnostic Mode & Outliner Controller.

import { WebGpuSurfelGiEngine } from "../Renderer/WebGpuSurfelGiEngine.js";

const RenderModes = [
  { id: 0, label: "1 · Full Surfel GI + PBR" },
  { id: 1, label: "2 · Pure Surfel GI (Clay)" },
  { id: 2, label: "3 · Emissive Shadows" },
  { id: 3, label: "4 · Direct Only (GI Off)" },
  { id: 4, label: "5 · 3D Surfel Discs" },
  { id: 5, label: "6 · BVH4 Reflections" },
  { id: 6, label: "7 · Coverage Audit" },
  { id: 7, label: "8 · Split A/B Wipe" },
  { id: 8, label: "9 · Surfel LOD Levels" },
];

// Same hue ramp as SurfelLodLevelColor() in CommonSurfelCloud.wgsl (L0 = red = finest)
function lodLevelCss(level) {
  const h = Math.min(1, Math.max(0, level / 7)) * 0.80 * 360;
  return `hsl(${h.toFixed(0)}, 85%, 58%)`;
}

const HeroPaintSwatches = [
  { name: "Obsidian Gloss", hex: 0x111319, metal: 0.84, rough: 0.12 },
  { name: "Liquid Silver",  hex: 0xc5ccd6, metal: 0.90, rough: 0.14 },
  { name: "Rosso Corsa",    hex: 0xc8191e, metal: 0.35, rough: 0.11 },
  { name: "Signal Orange",  hex: 0xe86512, metal: 0.62, rough: 0.13 },
  { name: "Forest Sage",    hex: 0x7ea689, metal: 0.45, rough: 0.15 },
  { name: "Gulf Blue",      hex: 0x2b7cc4, metal: 0.52, rough: 0.13 },
  { name: "Alpine White",   hex: 0xeceff3, metal: 0.18, rough: 0.15 },
];

export async function bootSurfelStudioApp() {
  const canvas = document.getElementById("webgpu-canvas");
  const overlay = document.getElementById("boot-overlay");
  const statusEl = document.getElementById("boot-status");

  const engine = new WebGpuSurfelGiEngine(canvas);
  window.__SURFEL_STUDIO__ = { engine };

  try {
    await engine.initialize((msg) => {
      statusEl.textContent = msg;
    });
    overlay.classList.add("hidden");
  } catch (err) {
    console.error(err);
    statusEl.textContent = `WebGPU Initialization Error:\n${err.message || err}`;
    statusEl.classList.add("error");
    window.__SURFEL_STUDIO__.bootError = String(err.stack || err.message || err);
    return;
  }

  // Orbit Camera Spherical State derived from active camera preset
  const orbit = {
    yaw: 0,
    pitch: 0.15,
    distance: 8.5,
    target: [0, 0.88, -0.15],
    dragging: false,
    panning: false,
    lastX: 0,
    lastY: 0,
  };

  function syncOrbitFromEngineCamera() {
    const [cx, cy, cz] = engine.camera.position;
    const [tx, ty, tz] = engine.camera.target;
    orbit.target = [tx, ty, tz];
    const dx = cx - tx, dy = cy - ty, dz = cz - tz;
    orbit.distance = Math.max(1.2, Math.hypot(dx, dy, dz));
    orbit.pitch = Math.asin(Math.max(-0.98, Math.min(0.98, dy / orbit.distance)));
    orbit.yaw = Math.atan2(dx, dz);
  }

  function applyOrbitToEngineCamera() {
    const cosP = Math.cos(orbit.pitch);
    const sinP = Math.sin(orbit.pitch);
    const ex = orbit.target[0] + orbit.distance * cosP * Math.sin(orbit.yaw);
    const ey = Math.max(0.18, orbit.target[1] + orbit.distance * sinP);
    const ez = orbit.target[2] + orbit.distance * cosP * Math.cos(orbit.yaw);
    engine.camera.position = [ex, ey, ez];
    engine.camera.target = [...orbit.target];
  }

  syncOrbitFromEngineCamera();

  // Build UI Controls
  const lobbySubtitleEl    = document.getElementById("lobby-subtitle");
  const presetStripEl      = document.getElementById("preset-strip");
  const modeGridEl         = document.getElementById("mode-grid");
  const swatchRowEl        = document.getElementById("paint-swatches");
  const lumListEl          = document.getElementById("luminaire-list");
  const splitRowEl         = document.getElementById("split-wipe-row");
  const objDensityListEl   = document.getElementById("object-density-list");
  const surfelBudgetPillEl = document.getElementById("surfel-budget-pill");
  const bakeStatusNoteEl   = document.getElementById("bake-status-note");
  const bakeHqBtn          = document.getElementById("bake-hq-btn");
  const resetObjDensityBtn = document.getElementById("reset-obj-density-btn");
  const globalDensityInput = document.getElementById("global-density-slider");
  const globalDensityVal   = document.getElementById("global-density-val");
  const objDensityMetaEls  = [];
  const lodModePillEl      = document.getElementById("lod-mode-pill");
  const lodResidentEl      = document.getElementById("lod-resident");
  const lodStreamEl        = document.getElementById("lod-stream");
  const lodUpdateMsEl      = document.getElementById("lod-update-ms");
  const lodLevelHistEl     = document.getElementById("lod-level-hist");
  const lodRingHistEl      = document.getElementById("lod-ring-hist");

  function renderHistogram(container, values, labelFn, colorFn) {
    const max = Math.max(1, ...values);
    if (container.childElementCount !== values.length) {
      container.innerHTML = "";
      values.forEach((_, i) => {
        const row = document.createElement("div");
        row.className = "lod-hist-row";
        row.innerHTML = `<span>${labelFn(i)}</span><div class="lod-hist-bar"><div class="lod-hist-fill"></div></div><span class="lod-hist-count"></span>`;
        row.querySelector(".lod-hist-fill").style.background = colorFn(i);
        container.appendChild(row);
      });
    }
    values.forEach((v, i) => {
      const row = container.children[i];
      row.querySelector(".lod-hist-fill").style.width = `${(100 * v / max).toFixed(1)}%`;
      row.querySelector(".lod-hist-count").textContent = v.toLocaleString();
    });
  }

  function updateLodTelemetry() {
    const lod = engine.metrics.lod;
    if (!lod) return;
    lodModePillEl.textContent = lod.mode === "worker" ? "Worker · async" : "Main thread";
    const autoNote = lod.autoLodScale < 0.999 ? ` · budget ${lod.autoLodScale.toFixed(2)}x` : "";
    lodResidentEl.textContent = `${lod.resident.toLocaleString()} / ${lod.capacity.toLocaleString()}${autoNote}`;
    lodStreamEl.textContent = `+${lod.added.toLocaleString()} (${lod.refined.toLocaleString()} / ${lod.merged.toLocaleString()}) −${lod.removed.toLocaleString()}`;
    lodUpdateMsEl.textContent = `${lod.updateMs.toFixed(1)} ms · #${lod.updates}`;
    const levels = lod.levelHistogram.slice(0, 7);
    while (levels.length > 1 && levels[levels.length - 1] === 0) levels.pop();
    renderHistogram(lodLevelHistEl, levels, (i) => `L${i}`, lodLevelCss);
    renderHistogram(lodRingHistEl, lod.ringHistogram.slice(0, 6), (i) => `R${i}`, () => "var(--accent-cyan)");
    for (const m of objDensityMetaEls) {
      m.el.innerHTML = `${m.countText()} · <strong>${m.getMult().toFixed(2)}x</strong>`;
    }
    updateBakeAndBudgetIndicators(lastBakeNote);
  }
  let lastBakeNote = null;

  function updateBakeAndBudgetIndicators(customNote = null) {
    const total = engine.metrics.totalSurfels || 0;
    surfelBudgetPillEl.textContent = `${(total / 1000).toFixed(1)}k / ${(engine.surfelPoolCapacity / 1000).toFixed(1)}k`;
    if (customNote) {
      lastBakeNote = customNote;
      bakeStatusNoteEl.textContent = customNote;
    } else if (engine.settings.freezeBakedSurfels) {
      bakeStatusNoteEl.textContent = `Frozen Baked GI · ${total.toLocaleString()} surfels (0.0 ms Pass 2)`;
    } else {
      const b = engine.metrics.lastBakeBounces || 7;
      const r = engine.metrics.lastBakeRays || 8;
      bakeStatusNoteEl.textContent = `Baked ${b} bounces (${r}r) + live progressive SH1 · adaptive LOD`;
    }
  }

  async function triggerSurfelRecompile(reasonLabel = "Recompiled") {
    bakeHqBtn.disabled = true;
    resetObjDensityBtn.disabled = true;
    bakeStatusNoteEl.textContent = "Recompiling 3D Surfel Lattice & Baking SH1...";
    try {
      await engine.recompileAndBakeSurfels({ bounces: engine.settings.bakeBounceCount });
      renderObjectDensityOutliner();
      syncTelemetryLabels();
      const ms = Math.round(engine.metrics.lastBakeMs || 0);
      updateBakeAndBudgetIndicators(
        `${reasonLabel}: ${engine.metrics.totalSurfels.toLocaleString()} surfels · ${engine.metrics.lastBakeBounces}b (${ms} ms)`
      );
    } finally {
      bakeHqBtn.disabled = false;
      resetObjDensityBtn.disabled = false;
    }
  }

  function renderObjectDensityOutliner() {
    if (!objDensityListEl || !engine.surfelObjectBreakdown) return;
    objDensityListEl.innerHTML = "";
    const breakdown = engine.surfelObjectBreakdown || [];
    objDensityMetaEls.length = 0;
    breakdown.forEach((item) => {
      const row = document.createElement("div");
      row.className = "obj-density-item";

      const top = document.createElement("div");
      top.className = "obj-density-top";

      const nameSpan = document.createElement("span");
      nameSpan.className = "obj-density-name";
      nameSpan.title = `${item.name} (${item.category})`;
      nameSpan.textContent = item.name;

      const metaSpan = document.createElement("span");
      metaSpan.className = "obj-density-meta";
      const curMult = Number(engine.settings.objectSurfelDensity[item.key] ?? item.multiplier ?? 1.0);
      const countText = () => `${(item.residentCount || 0).toLocaleString()} / ${item.leafCount.toLocaleString()}`;
      metaSpan.title = "resident surfels (current LOD cut) / finest-LOD surfels";
      metaSpan.innerHTML = `${countText()} · <strong>${curMult.toFixed(2)}x</strong>`;
      objDensityMetaEls.push({ el: metaSpan, countText, getMult: () => Number(engine.settings.objectSurfelDensity[item.key] ?? item.multiplier ?? 1.0) });

      top.append(nameSpan, metaSpan);

      const slider = document.createElement("input");
      slider.type = "range";
      slider.min = "0.25";
      slider.max = "2.50";
      slider.step = "0.05";
      slider.value = curMult.toFixed(2);
      slider.dataset.objectKey = item.key;

      slider.addEventListener("input", () => {
        const v = parseFloat(slider.value);
        metaSpan.innerHTML = `${countText()} · <strong>${v.toFixed(2)}x</strong>`;
      });
      slider.addEventListener("change", async () => {
        const v = parseFloat(slider.value);
        engine.settings.objectSurfelDensity[item.key] = v;
        await triggerSurfelRecompile("Object Density");
      });

      row.append(top, slider);
      objDensityListEl.appendChild(row);
    });
  }

  function refreshLobbyUi() {
    lobbySubtitleEl.textContent = engine.lobby.subtitle;

    document.querySelectorAll(".lobby-tab").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.lobby) === engine.activeLobbyIndex);
    });

    // Camera presets
    presetStripEl.innerHTML = "";
    engine.lobby.cameraPresets.forEach((p, idx) => {
      const b = document.createElement("button");
      b.className = "preset-btn" + (idx === 0 ? " active" : "");
      b.textContent = p.name;
      b.addEventListener("click", () => {
        engine.applyCameraPreset(idx);
        syncOrbitFromEngineCamera();
        presetStripEl.querySelectorAll(".preset-btn").forEach((x, i) => x.classList.toggle("active", i === idx));
      });
      presetStripEl.appendChild(b);
    });

    // Luminaire outliner toggles
    lumListEl.innerHTML = "";
    engine.lobby.luminaires.forEach((lum) => {
      const row = document.createElement("div");
      row.className = "lum-item";
      const lbl = document.createElement("label");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = lum.enabled !== false;
      cb.addEventListener("change", () => {
        lum.enabled = cb.checked;
        engine.refreshMaterialsAndLights(6);
      });
      const txt = document.createElement("span");
      txt.textContent = lum.name;
      lbl.append(cb, txt);
      row.appendChild(lbl);
      lumListEl.appendChild(row);
    });

    renderObjectDensityOutliner();
    lastBakeNote = null;
    updateBakeAndBudgetIndicators();
    updateLodTelemetry();
  }

  // Lobby Tabs
  document.querySelectorAll(".lobby-tab").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.lobby);
      if (idx === engine.activeLobbyIndex) return;
      engine.settings.objectSurfelDensity = {};
      await engine.loadLobby(idx);
      syncOrbitFromEngineCamera();
      refreshLobbyUi();
      syncTelemetryLabels();
    });
  });

  window.__SURFEL_STUDIO__.refreshLobbyUi = refreshLobbyUi;
  window.__SURFEL_STUDIO__.syncOrbitFromEngineCamera = syncOrbitFromEngineCamera;
  window.__SURFEL_STUDIO__.triggerSurfelRecompile = triggerSurfelRecompile;

  // Render / Diagnostic Modes
  function updateModeButtons() {
    modeGridEl.querySelectorAll(".mode-btn").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.mode) === engine.settings.renderMode);
    });
    splitRowEl.style.display = engine.settings.renderMode === 7 ? "flex" : "none";
  }

  RenderModes.forEach((m) => {
    const btn = document.createElement("button");
    btn.className = "mode-btn";
    btn.dataset.mode = String(m.id);
    btn.textContent = m.label;
    btn.addEventListener("click", () => {
      engine.settings.renderMode = m.id;
      updateModeButtons();
    });
    modeGridEl.appendChild(btn);
  });
  updateModeButtons();

  // Hero Paint Swatches
  HeroPaintSwatches.forEach((sw) => {
    const btn = document.createElement("button");
    btn.className = "swatch-btn";
    btn.title = sw.name;
    btn.style.background = `#${sw.hex.toString(16).padStart(6, "0")}`;
    btn.addEventListener("click", () => {
      engine.setHeroVehiclePaint(sw.hex, sw.metal, sw.rough);
    });
    swatchRowEl.appendChild(btn);
  });

  // Sliders & Toggles
  const bindSlider = (id, valId, applyFn, fmt = (v) => v.toFixed(2)) => {
    const input = document.getElementById(id);
    const span  = document.getElementById(valId);
    input.addEventListener("input", () => {
      const v = parseFloat(input.value);
      span.textContent = fmt(v);
      applyFn(v);
    });
  };

  bindSlider("gi-boost-slider", "gi-boost-val", (v) => { engine.settings.giBounceMultiplier = v; });
  bindSlider("shadow-soft-slider", "shadow-soft-val", (v) => { engine.settings.emissiveShadowSoftness = v; });
  bindSlider("exposure-slider", "exposure-val", (v) => { engine.settings.exposureBiasEv = v; }, (v) => `${v >= 0 ? "+" : ""}${v.toFixed(2)} EV`);
  bindSlider("emissive-group-slider", "emissive-group-val", (v) => {
    engine.settings.groupMultipliers.emissive = v;
    engine.refreshMaterialsAndLights(4);
  });
  bindSlider("studio-group-slider", "studio-group-val", (v) => {
    engine.settings.groupMultipliers.studio = v;
    engine.refreshMaterialsAndLights(4);
  });
  bindSlider("vehicle-group-slider", "vehicle-group-val", (v) => {
    engine.settings.groupMultipliers.vehicle = v;
    engine.refreshMaterialsAndLights(4);
  });
  bindSlider("split-wipe-slider", "split-wipe-val", (v) => { engine.settings.splitScreenX = v; }, (v) => `${Math.round(v * 100)}%`);

  document.getElementById("toggle-reflections").addEventListener("change", (e) => {
    engine.settings.enableReflections = e.target.checked;
  });
  document.getElementById("toggle-contact-ray").addEventListener("change", (e) => {
    engine.settings.enableSubSurfelContact = e.target.checked;
  });

  // Global Surfel Density, Multi-Bounce Baking & Freeze Toggle
  globalDensityInput.addEventListener("input", () => {
    const v = parseFloat(globalDensityInput.value);
    globalDensityVal.textContent = `${v.toFixed(2)}x`;
  });
  globalDensityInput.addEventListener("change", async () => {
    engine.settings.globalSurfelDensity = parseFloat(globalDensityInput.value);
    await triggerSurfelRecompile("Global Density");
  });

  bindSlider("bake-bounces-slider", "bake-bounces-val", (v) => {
    engine.settings.bakeBounceCount = Math.round(v);
  }, (v) => `${Math.round(v)} bounces`);

  bakeHqBtn.addEventListener("click", async () => {
    bakeHqBtn.disabled = true;
    bakeStatusNoteEl.textContent = `Baking ${engine.settings.bakeBounceCount} HQ bounces (16 rays/surfel)...`;
    try {
      await engine.bakeSurfelsHighQuality(engine.settings.bakeBounceCount, 16);
      const ms = Math.round(engine.metrics.lastBakeMs || 0);
      updateBakeAndBudgetIndicators(
        `HQ Baked ${engine.metrics.lastBakeBounces} bounces · 16r/surfel (${ms} ms)`
      );
    } finally {
      bakeHqBtn.disabled = false;
    }
  });

  resetObjDensityBtn.addEventListener("click", async () => {
    engine.settings.globalSurfelDensity = 1.0;
    engine.settings.objectSurfelDensity = {};
    globalDensityInput.value = "1.00";
    globalDensityVal.textContent = "1.00x";
    await triggerSurfelRecompile("Reset 1.00x");
  });

  document.getElementById("toggle-freeze-bake").addEventListener("change", (e) => {
    engine.settings.freezeBakedSurfels = e.target.checked;
    lastBakeNote = null;
    updateBakeAndBudgetIndicators();
  });

  // Adaptive Surfel LOD (runtime, no recompile)
  bindSlider("lod-detail-slider", "lod-detail-val", (v) => {
    engine.settings.lodDetail = v;
  }, (v) => `${v.toFixed(2)}x`);
  document.getElementById("toggle-freeze-lod").addEventListener("change", (e) => {
    engine.settings.freezeLod = e.target.checked;
  });

  // GI Ray Trace & Solver Knobs
  bindSlider("gi-rays-slider", "gi-rays-val", (v) => {
    engine.settings.giRaysPerSurfel = Math.round(v);
  }, (v) => `${Math.round(v)} ${Math.round(v) === 1 ? "ray" : "rays"}`);

  bindSlider("gi-dist-slider", "gi-dist-val", (v) => {
    engine.settings.giMaxTraceDist = v;
  }, (v) => `${Math.round(v)} m`);

  bindSlider("contact-range-slider", "contact-range-val", (v) => {
    engine.settings.subSurfelContactRange = v;
  }, (v) => `${v.toFixed(2)} m`);

  bindSlider("surfel-diff-slider", "surfel-diff-val", (v) => {
    engine.settings.surfelDiffusionStrength = v;
  }, (v) => v.toFixed(2));

  bindSlider("refl-dist-slider", "refl-dist-val", (v) => {
    engine.settings.reflMaxTraceDist = v;
  }, (v) => `${Math.round(v)} m`);

  // Pointer Orbit / Pan / Zoom
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    orbit.dragging = true;
    orbit.panning = e.button === 2 || e.shiftKey;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!orbit.dragging) return;
    const dx = e.clientX - orbit.lastX;
    const dy = e.clientY - orbit.lastY;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;

    if (orbit.panning) {
      const panScale = orbit.distance * 0.0014;
      const rx = Math.cos(orbit.yaw), rz = -Math.sin(orbit.yaw);
      orbit.target[0] -= rx * dx * panScale;
      orbit.target[2] -= rz * dx * panScale;
      orbit.target[1] = Math.max(0.1, orbit.target[1] + dy * panScale);
    } else {
      orbit.yaw   -= dx * 0.0045;
      orbit.pitch = Math.max(-0.08, Math.min(1.38, orbit.pitch + dy * 0.0045));
    }
    applyOrbitToEngineCamera();
  });
  canvas.addEventListener("pointerup", (e) => {
    orbit.dragging = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    orbit.distance = Math.max(1.5, Math.min(48.0, orbit.distance * Math.exp(e.deltaY * 0.001)));
    applyOrbitToEngineCamera();
  }, { passive: false });

  // Keyboard WASD Hero Car Driving + 1..8 Render Mode Shortcuts
  const keysDown = new Set();
  window.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT")) return;
    keysDown.add(e.code);
    if (e.code >= "Digit1" && e.code <= "Digit9") {
      engine.settings.renderMode = Number(e.code.slice(5)) - 1;
      updateModeButtons();
    }
  });
  window.addEventListener("keyup", (e) => keysDown.delete(e.code));

  // Responsive Resize
  const handleResize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.floor((canvas.clientWidth || window.innerWidth) * dpr);
    const h = Math.floor((canvas.clientHeight || window.innerHeight) * dpr);
    engine.resize(w, h);
  };
  // Telemetry DOM refs
  const elFps     = document.getElementById("stat-fps");
  const elSurfels = document.getElementById("stat-surfels");
  const elLights  = document.getElementById("stat-lights");
  const elTris    = document.getElementById("stat-tris");
  let lastFrameT  = performance.now();
  let fpsAcc = 0, fpsCount = 0;

  function syncTelemetryLabels(fpsText = null) {
    if (fpsText !== null) {
      elFps.textContent = fpsText;
    } else if (elFps.textContent === "--") {
      elFps.textContent = `60 FPS (${engine.metrics.frameCpuMs.toFixed(1)} ms)`;
    }
    elSurfels.textContent = `${engine.metrics.totalSurfels.toLocaleString()}`;
    elLights.textContent  = `${engine.metrics.activeLuminaires}`;
    elTris.textContent    = `${(engine.metrics.totalTriangles / 1000).toFixed(1)}k`;
  }

  window.addEventListener("resize", handleResize);
  handleResize();
  refreshLobbyUi();
  syncTelemetryLabels();
  window.__SURFEL_STUDIO__.syncTelemetryLabels = syncTelemetryLabels;

  function frameLoop(now) {
    const dtSec = Math.min(0.05, Math.max(0.001, (now - lastFrameT) * 0.001));
    lastFrameT = now;

    if (!engine.paused) {
      // WASD Hero Vehicle Drive
      let fwd = 0, steer = 0;
      if (keysDown.has("KeyW")) fwd += 3.6 * dtSec;
      if (keysDown.has("KeyS")) fwd -= 3.2 * dtSec;
      if (keysDown.has("KeyA")) steer += 1.35 * dtSec;
      if (keysDown.has("KeyD")) steer -= 1.35 * dtSec;
      if (fwd !== 0 || steer !== 0) {
        engine.stepHeroVehicleDrive(fwd, steer);
      }

      engine.renderFrame();
    }

    fpsAcc += 1.0 / dtSec;
    fpsCount++;
    if (fpsCount >= 15) {
      syncTelemetryLabels(`${Math.round(fpsAcc / fpsCount)} FPS (${engine.metrics.frameCpuMs.toFixed(1)} ms)`);
      updateLodTelemetry();
      fpsAcc = 0;
      fpsCount = 0;
    }

    requestAnimationFrame(frameLoop);
  }

  requestAnimationFrame(frameLoop);
}
