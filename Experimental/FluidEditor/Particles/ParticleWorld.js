//============================================================================================================================================
//                                                          PARTICLEWORLD.JS
//          The Particle Editor's particle runtime, hosted inside the Fluid Studio viewport: the WebGPU engine, effects, force fields,
//                         wind lattice and lightning of Experimental/ParticleEditor, driven by the Fluid Studio's scene and camera
//============================================================================================================================================
// 📦 WHY THIS FILE IS A TRANSCRIPTION AND NOT A REWRITE. The particles must behave and look exactly like the Particle Editor's. The
//    engine (Particles/Engine/*.js) is the Particle Editor's own engine, copied file for file. This file is the part of
//    Experimental/ParticleEditor/ParticleEditor.js that is not UI — ConstructEffect, RebuildGpu, ApplyWindLink, ReceiveStrike,
//    BurstAll, ResetAll, ConstructLines, PackFields, PackLens and Advance — kept line for line, with three host differences:
//      1. The camera is the Fluid Studio's orbit camera (same yaw / pitch / distance convention), not Scene.Camera.
//      2. Particle space keeps the Particle Editor's floor at y = 0; it is placed on the gas domain's ground, so the effect origins,
//         wind lattice and force fields read exactly the numbers they read in the Particle Editor.
//      3. The clear colour is replaced by the fluid frame, in one of two equivalent ways (Composite):
//           'overlay' — the WebGPU canvas is transparent (premultiplied) and stacked over the WebGL2 canvas. Additive blends keep
//                       destination alpha at 0 (engine.keepAlpha), so the page compositor adds their light onto the gas, and
//                       alpha blends leave coverage, so the gas shows through as 1 − α: the same sums as blending onto the gas.
//           'blit'    — the WebGL2 frame is copied into the WebGPU canvas first and particles blend onto it. Used whenever a black
//                       hole or heat shimmer is visible, because their lens pass bends the whole frame, gas included. The copy
//                       is a GPU → GPU transfer on desktop drivers but a readback on software adapters, so it is not the default.

import { PE } from './Engine/pe.js';
import './Engine/fibres.js';
import './Engine/presets.js';
import './Engine/shaders.js';
import './Engine/engine.js';
import './Engine/lightning.js';
import './Engine/forcefields.js';
import './Engine/edits.js';

export { PE };

const Dot3 = (A, B) => A[0] * B[0] + A[1] * B[1] + A[2] * B[2];
const Subtract3 = (A, B) => [A[0] - B[0], A[1] - B[1], A[2] - B[2]];
const Cross3 = (A, B) => [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]];
const Normalize3 = A => { const L = Math.hypot(A[0], A[1], A[2]) || 1; return [A[0] / L, A[1] / L, A[2] / L]; };
const Clamp = (V, Lo, Hi) => Math.min(Hi, Math.max(Lo, V));

function MultiplyProjection(A, B)
{
    const Out = new Float32Array(16);
    for (let C = 0; C < 4; C++)
        for (let R = 0; R < 4; R++)
        {
            let Sum = 0;
            for (let I = 0; I < 4; I++) Sum += A[I * 4 + R] * B[C * 4 + I];
            Out[C * 4 + R] = Sum;
        }
    return Out;
}

function ConstructLookAt(Eye, Centre, Up)
{
    const F = Normalize3(Subtract3(Centre, Eye));
    const S = Normalize3(Cross3(F, Up));
    const U = Cross3(S, F);
    return Float32Array.of(S[0], U[0], -F[0], 0, S[1], U[1], -F[1], 0, S[2], U[2], -F[2], 0, -Dot3(S, Eye), -Dot3(U, Eye), Dot3(F, Eye), 1);
}

function ConstructPerspective(Fov, Aspect, Near, Far)
{
    const K = 1 / Math.tan(Fov / 2);
    return Float32Array.of(K / Aspect, 0, 0, 0, 0, K, 0, 0, 0, 0, Far / (Near - Far), -1, 0, 0, (Near * Far) / (Near - Far), 0);
}

export const CategoryLabels = { 0: 'Streak', 1: 'Wind-driven', 3: 'Molecular · LJ', 4: 'Molecular · reactive', 5: 'VFX', 6: 'Swarm · flocking', 7: 'Light fibres' };
export const Domain = { Minimum: PE.WIND.min, Size: PE.WIND.size, Dimensions: PE.WIND.dim };
export const ClearColour = [0.035, 0.037, 0.045];
/** The Particle Editor's own camera, used by particle scene presets so they open on the view the Particle Editor opens on. */
export const ParticleEditorCamera = Object.freeze({ Yaw: 0.62, Pitch: 0.34, Distance: 12.2, Target: [0, 1.5, 0], Fov: 45 });
export const MaximumParticleEffects = 24;
const FlowKinds = ['prevailing', 'gust', 'tornado', 'outflow'];

//------------------------------------------------------------------------------------------------------------------------
//                                                  SCENE DOCUMENT HELPERS
//------------------------------------------------------------------------------------------------------------------------

/** The scene-wide half of the Particle Editor's Scene: force fields, wind display, lightning and the web. */
export function createParticleField(source = {})
{
    const Wind = Object.assign(PE.defaultWind(), { showArrows: false }, source.Wind || {});
    const Lightning = Object.assign({
        Auto: true, IntervalMin: 3, IntervalMax: 9, Distance: 1200, Amp: 2.0, Levels: 6, BranchChance: 0.35,
    }, source.Lightning || {});
    return {
        Forces: source.Forces ? JSON.parse(JSON.stringify(source.Forces)) : PE.Forces.DefaultForces(),
        Wind,
        Lightning,
        Web: Object.assign({ Enabled: false, Interval: 0.6, Links: 2 }, source.Web || {}),
        TimeScale: source.TimeScale ?? 1,
        NextNumber: source.NextNumber || 1,
    };
}

/** ApplyWindLink from ParticleEditor.js: a preset that names a flow field switches it on (or adds it) in the scene's list. */
export function applyWindLink(field, preset)
{
    const Link = preset.windLink;
    if (!Link) return;
    const Kind = FlowKinds[Link.type];
    if (!Kind) return;
    const FlowFields = () => field.Forces.filter(F => (PE.Forces.KindById(F.Kind) || {}).Give === PE.Forces.Contribution.Flow);
    let Field = field.Forces.find(F => F.Kind === Kind);
    if (!Field)
    {
        if (FlowFields().length >= PE.WIND.maxComps) return;
        Field = { ...PE.Forces.BaseField(Kind), Name: Link.name, Enabled: false, Centre: [0, 0, 0], Radius: 2, Strength: 4, Rate: 0, Direction: PE.Forces.Along(0) };
        field.Forces.push(Field);
    }
    const Ch = Link.set || {};
    if (Ch.radius !== undefined) Field.Radius = Ch.radius;
    if (Ch.strength !== undefined) Field.Strength = Ch.strength;
    if (Ch.bearing !== undefined) Field.Direction = PE.Forces.Along(Ch.bearing);
    if (Ch.freq !== undefined) Field.Rate = Ch.freq;
    if (Link.local) { Field.Centre[0] = preset.p.origin[0]; Field.Centre[2] = preset.p.origin[2]; }
    Field.Enabled = true;
}

let NodeCounter = 0;
/**
 * A Particle Editor effect as a Fluid Studio scene node. `P` is the effect's parameter block exactly as the Particle Editor holds it
 * (preset `p`, deep-copied); `Number` is the Particle Editor's effect number, which seeds the GPU random stream.
 */
export function createParticleEffect(presetId, overrides = {}, field = null)
{
    const Preset = PE.presetById(presetId);
    if (!Preset) throw new Error(`Unknown particle preset ${presetId}`);
    if (field && !overrides.P) applyWindLink(field, Preset);
    const Number_ = overrides.Number || (field ? field.NextNumber++ : 1);
    NodeCounter += 1;
    const node = {
        Id: overrides.Id || `particles-${Date.now().toString(36)}${NodeCounter.toString(36)}`,
        Kind: 'Particles',
        Name: overrides.Name || Preset.name,
        PresetId: presetId,
        Number: Number_,
        P: overrides.P ? JSON.parse(JSON.stringify(overrides.P)) : JSON.parse(JSON.stringify(Preset.p)),
        Enabled: overrides.Enabled !== false,
        Visible: overrides.Visible !== false,
        Position: [0, 0, 0],
    };
    return node;
}

//------------------------------------------------------------------------------------------------------------------------
//                                                  RUNTIME
//------------------------------------------------------------------------------------------------------------------------

const BlitShader = /* wgsl */ `
struct U { flash: vec4f };
@group(0) @binding(0) var Src: texture_2d<f32>;
@group(0) @binding(1) var Smp: sampler;
@group(0) @binding(2) var<uniform> B: U;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: VO;
  o.pos = vec4f(p[i], 0.0, 1.0);
  o.uv = vec2f(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5);
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let c = textureSample(Src, Smp, i.uv);
  return vec4f(c.rgb + B.flash.rgb, 1.0);
}`;

export class ParticleWorld
{
    /** Creates the WebGPU canvas over the fluid canvas. Resolves to null when WebGPU is unavailable. */
    static async create(fluidCanvas)
    {
        const Canvas = document.createElement('canvas');
        Canvas.className = 'particle-canvas';
        Canvas.setAttribute('aria-hidden', 'true');
        Object.assign(Canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', display: 'none' });
        fluidCanvas.parentElement.appendChild(Canvas);
        const world = new ParticleWorld(Canvas, fluidCanvas);
        world.Engine.keepAlpha = true;
        try
        {
            const Facts = await world.Engine.init();
            world.AdapterName = Facts.adapter || world.Engine.adapterName || 'WebGPU GPU';
            world.initialiseBlit();
            world.Ready = true;
        }
        catch (error)
        {
            world.Error = error;
            Canvas.remove();
        }
        return world;
    }

    constructor(canvas, fluidCanvas)
    {
        this.Canvas = canvas;
        this.FluidCanvas = fluidCanvas;
        this.Engine = new PE.Engine(canvas);
        this.Ready = false;
        this.Error = null;
        this.AdapterName = '—';
        this.Lightning = new PE.Lightning();
        this.Effects = new Map();            // node.Id → Effect (the Particle Editor's per-effect runtime record)
        this.Time = 0;
        this.Step = 0;
        this.Web = { NextAt: 0 };
        this.Ground = 0;
        this.Active = false;
        this.Statistics = { systems: 0, particles: 0 };
        this.LastLightningSettings = '';
        this.Composite = 'blit';            // the engine configures an opaque canvas; frame() switches as needed
    }

    /** Switches between the transparent overlay and the opaque blit canvas (see the file header). */
    setComposite(mode)
    {
        if (mode === this.Composite) return;
        this.Composite = mode;
        this.Engine.context.configure({
            device: this.Engine.device, format: this.Engine.format, alphaMode: mode === 'blit' ? 'opaque' : 'premultiplied',
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
        });
    }

    initialiseBlit()
    {
        const d = this.Engine.device;
        const module = d.createShaderModule({ code: BlitShader });
        this.BlitPipe = d.createRenderPipeline({
            layout: 'auto',
            vertex: { module, entryPoint: 'vs' },
            fragment: { module, entryPoint: 'fs', targets: [{ format: this.Engine.format }] },
            primitive: { topology: 'triangle-list' },
        });
        this.BlitUniform = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        this.BlitSampler = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
        this.FluidTexture = null;
    }

    //--------------------------------------------------------------------------------------------------------------------
    //                                              EFFECT LIFECYCLE
    //--------------------------------------------------------------------------------------------------------------------

    /** ConstructEffect's runtime half: the Effect record around a node's `P`. */
    constructEffect(node)
    {
        const Effect = {
            Token: node.Id,
            Number: node.Number,
            PresetId: node.PresetId,
            Node: node,
            P: node.P,
            Gpu: null,
            Accumulated: 0,
            PendingBurst: 0,
            OverrideOrigin: null,
            NeedFill: true,
            Head: 0,
            BurstTimer: undefined,
            AliveSamples: [],
            Capacity: node.P.capacity,
            Kind: node.P.kind,
        };
        Effect.Gpu = this.Engine.createSystem(Effect.P);
        return Effect;
    }

    /** RebuildGpu from ParticleEditor.js. */
    rebuild(id)
    {
        const Effect = this.Effects.get(id);
        if (!Effect) return;
        if (Effect.Gpu) this.Engine.destroySystem(Effect.Gpu);
        Effect.Gpu = this.Engine.createSystem(Effect.P);
        Effect.Capacity = Effect.P.capacity;
        Effect.Kind = Effect.P.kind;
        Object.assign(Effect, { NeedFill: true, Head: 0, Accumulated: 0, PendingBurst: 0 });
    }

    /** Matches the runtime to scene.Particles: new nodes get GPU systems, removed nodes release them, P swaps rebuild. */
    sync(scene, hiddenIds = null)
    {
        if (!this.Ready) return;
        const nodes = scene.Particles || [];
        const seen = new Set();
        for (const node of nodes)
        {
            seen.add(node.Id);
            let Effect = this.Effects.get(node.Id);
            if (!Effect) { Effect = this.constructEffect(node); this.Effects.set(node.Id, Effect); }
            else if (Effect.P !== node.P || Effect.Number !== node.Number || Effect.Capacity !== node.P.capacity || Effect.Kind !== node.P.kind)
            {
                Effect.P = node.P;
                Effect.Number = node.Number;
                Effect.PresetId = node.PresetId;
                this.rebuild(node.Id);
            }
            Effect.Node = node;
            Effect.Hidden = node.Enabled === false || node.Visible === false || Boolean(hiddenIds && hiddenIds.has(node.Id));
        }
        for (const [id, Effect] of this.Effects)
        {
            if (seen.has(id)) continue;
            this.Engine.destroySystem(Effect.Gpu);
            Effect.Gpu = null;
            this.Effects.delete(id);
        }
        this.applyLightningSettings(scene.ParticleField);
    }

    applyLightningSettings(field)
    {
        if (!field) return;
        const L = field.Lightning;
        const key = JSON.stringify(L);
        if (key === this.LastLightningSettings) return;
        this.LastLightningSettings = key;
        this.Lightning.auto = L.Auto;
        this.Lightning.intervalMin = L.IntervalMin;
        this.Lightning.intervalMax = L.IntervalMax;
        this.Lightning.distance = L.Distance;
        this.Lightning.amp = L.Amp;
        this.Lightning.levels = L.Levels;
        this.Lightning.branchChance = L.BranchChance;
    }

    /** Effects in scene order (the Particle Editor's Scene.Effects order drives draw order). */
    orderedEffects(scene)
    {
        const out = [];
        for (const node of scene.Particles || []) { const Effect = this.Effects.get(node.Id); if (Effect) out.push(Effect); }
        return out;
    }

    /** ResetAll from ParticleEditor.js. */
    resetAll()
    {
        if (!this.Ready) return;
        for (const id of this.Effects.keys()) this.rebuild(id);
        this.Lightning.bolts = [];
        this.Lightning.flash = 0;
        this.Time = 0;
        this.Step = 0;
        this.Web.NextAt = 0;
        this.Lightning.nextAt = 1.5;
        this.Lightning.rng = PE.mulberry32(20261008);
    }

    reset(id) { if (this.Ready) this.rebuild(id); }

    /** ReceiveStrike from ParticleEditor.js. */
    receiveStrike(scene, Point)
    {
        for (const Effect of this.orderedEffects(scene))
            if (Effect.PresetId === 'strikeSparks') { Effect.PendingBurst += 160; Effect.OverrideOrigin = Point; }
    }

    /** StrikeNow from ParticleEditor.js. Returns the strike point in particle space. */
    strikeNow(scene)
    {
        if (!this.Ready) return null;
        const Hit = this.Lightning.strike(this.Time);
        this.receiveStrike(scene, Hit);
        return Hit;
    }

    /** BurstAll from ParticleEditor.js. */
    burstAll(scene)
    {
        for (const Effect of this.orderedEffects(scene))
        {
            if (Effect.P.kind === 7) continue;
            Effect.PendingBurst += Effect.P.transition ? Effect.Gpu.cap : Math.max(80, Math.round(Effect.Gpu.cap * 0.45));
        }
    }

    /** The inspector's Burst action from ParticleEditor.js (smaller than BurstAll's: 60 / 40 % rather than 80 / 45 %). */
    burst(id)
    {
        const Effect = this.Effects.get(id);
        if (!Effect || Effect.P.kind === 7) return;
        Effect.PendingBurst += Effect.P.transition ? Effect.Gpu.cap : Math.max(60, Math.round(Effect.Gpu.cap * 0.4));
    }

    destroy()
    {
        for (const Effect of this.Effects.values()) if (Effect.Gpu) this.Engine.destroySystem(Effect.Gpu);
        this.Effects.clear();
    }

    //--------------------------------------------------------------------------------------------------------------------
    //                                              CAMERA & PACKING
    //--------------------------------------------------------------------------------------------------------------------

    /** ResolveCamera from ParticleEditor.js, reading the Fluid Studio orbit camera and moving into particle space. */
    resolveCamera(camera, Aspect)
    {
        const Ground = this.Ground;
        const Target = [camera.target[0], camera.target[1] - Ground, camera.target[2]];
        const Cos = Math.cos(camera.pitch), Sin = Math.sin(camera.pitch);
        const Eye = [
            Target[0] + camera.distance * Cos * Math.sin(camera.yaw),
            Target[1] + camera.distance * Sin,
            Target[2] + camera.distance * Cos * Math.cos(camera.yaw)
        ];
        const View = ConstructLookAt(Eye, Target, [0, 1, 0]);
        const Proj = ConstructPerspective(camera.fovY, Aspect, 0.05, 400);
        const Fwd = Normalize3(Subtract3(Target, Eye));
        const Right = Normalize3(Cross3(Fwd, [0, 1, 0]));
        return { ViewProjection: MultiplyProjection(Proj, View), Eye, Right, Up: Cross3(Right, Fwd), Fov: camera.fovY };
    }

    /** ConstructLines from ParticleEditor.js (the probe cross is the Particle Editor's field probe, which lives in its own UI). */
    constructLines(scene, Selected)
    {
        const Out = [];
        const Line = (A, B, Col) => Out.push(A[0], A[1], A[2], ...Col, B[0], B[1], B[2], ...Col);
        const Cross = (C, S, Col) =>
        {
            Line([C[0] - S, C[1], C[2]], [C[0] + S, C[1], C[2]], Col);
            Line([C[0], C[1] - S, C[2]], [C[0], C[1] + S, C[2]], Col);
            Line([C[0], C[1], C[2] - S], [C[0], C[1], C[2] + S], Col);
        };
        const Box = (Lo, Hi, Col) =>
        {
            const Pts = [
                [Lo[0], Lo[1], Lo[2]], [Hi[0], Lo[1], Lo[2]], [Hi[0], Lo[1], Hi[2]], [Lo[0], Lo[1], Hi[2]],
                [Lo[0], Hi[1], Lo[2]], [Hi[0], Hi[1], Lo[2]], [Hi[0], Hi[1], Hi[2]], [Lo[0], Hi[1], Hi[2]]
            ];
            for (const [A, B] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) Line(Pts[A], Pts[B], Col);
        };
        const Wind = scene.ParticleField.Wind;
        if (Wind.showDomain)
            Box(Domain.Minimum, [Domain.Minimum[0] + Domain.Size[0], Domain.Minimum[1] + Domain.Size[1], Domain.Minimum[2] + Domain.Size[2]], [0.45, 0.6, 0.85, 0.55]);
        for (const E of this.orderedEffects(scene))
        {
            if (!E.P.visible || E.Hidden) continue;
            const O = E.P.origin, Chosen = Selected === E.Token;
            Cross(O, 0.14, Chosen ? [0.95, 0.78, 0.35, 1] : [0.6, 0.65, 0.75, 0.55]);
            if (E.P.kind === 3 || E.P.kind === 4)
            {
                const H = E.P.boxHalf[0];
                Box([O[0] - H, O[1] - H, O[2] - H], [O[0] + H, O[1] + H, O[2] + H], Chosen ? [0.95, 0.78, 0.35, 0.9] : [0.5, 0.88, 1, 0.38]);
            }
            if (E.P.emitShape === 3 && E.P.kind < 3)
            {
                const H = E.P.boxHalf;
                Box([O[0] - H[0], O[1] - H[1], O[2] - H[2]], [O[0] + H[0], O[1] + H[1], O[2] + H[2]], [0.6, 0.7, 0.9, 0.3]);
            }
        }
        return new Float32Array(Out);
    }

    /** PackFields from ParticleEditor.js. */
    packFields(scene)
    {
        const Out = new Float32Array(128);
        let Count = 0;
        const Put = (Type, Pos, F) =>
        {
            if (Count >= 8) return;
            const O = (1 + 3 * Count) * 4;
            Out.set([Pos[0], Pos[1], Pos[2], F.radius], O);
            Out.set([Type, F.strength, F.swirl || 0, F.swallow || 0], O + 4);
            Out.set([F.t0 || 0, F.duration, F.period || 0, 0], O + 8);
            Count++;
        };
        const Effects = this.orderedEffects(scene);
        for (const E of Effects)
        {
            const A = E.P.attractor;
            if (E.P.visible && !E.Hidden && A && A.enabled) Put(0, E.P.origin, { radius: A.radius, strength: A.strength, swirl: A.swirl, swallow: A.swallow, t0: 0, duration: 1e9, period: 0 });
        }
        for (const E of Effects)
        {
            const M = E.P.magneticField;
            if (E.P.visible && !E.Hidden && M) Put(3, E.P.origin, { radius: M.radius, strength: M.strength, swirl: M.guide, swallow: 0, t0: 0, duration: 1e9, period: 0 });
        }
        for (const Entry of PE.Forces.ForGpu(scene.ParticleField.Forces, this.Time).Forces) Put(Entry.type, Entry.pos, Entry);
        Out[0] = Count;
        Out[1] = this.Time;
        return Out;
    }

    /** PackLens from ParticleEditor.js (its 0.5 / tan(pi / 8) is the projection scale of its fixed 45° camera). */
    packLens(scene, Camera, Aspect)
    {
        const Out = new Float32Array(32);
        let Holes = 0, Shimmers = 0;
        const VP = Camera.ViewProjection;
        const Scale = 0.5 / Math.tan(Camera.Fov / 2);
        const Project = Origin =>
        {
            const Clip = [0, 1, 2, 3].map(R => VP[R] * Origin[0] + VP[4 + R] * Origin[1] + VP[8 + R] * Origin[2] + VP[12 + R]);
            if (Clip[3] <= 0.01) return null;
            const Dist = Math.hypot(Origin[0] - Camera.Eye[0], Origin[1] - Camera.Eye[1], Origin[2] - Camera.Eye[2]);
            return { U: (Clip[0] / Clip[3]) * 0.5 + 0.5, V: 0.5 - (Clip[1] / Clip[3]) * 0.5, K: Scale / Math.max(Dist, 0.01) };
        };
        const Effects = this.orderedEffects(scene);
        for (const E of Effects)
        {
            const Hole = E.P.blackHole;
            if (!E.P.visible || E.Hidden || !Hole || Holes >= 2) continue;
            const Pt = Project(E.P.origin);
            if (!Pt) continue;
            Out.set([Pt.U, Pt.V, Hole.horizon * (Hole.einstein || 0) * Pt.K, Hole.horizon * Pt.K], Holes * 4);
            Holes++;
        }
        for (const E of Effects)
        {
            const Sh = E.P.heatShimmer;
            if (!E.P.visible || E.Hidden || !Sh || Shimmers >= 2) continue;
            const Pt = Project(E.P.origin);
            if (!Pt) continue;
            Out.set([Pt.U, Pt.V, Sh.radius * Pt.K, Sh.strength], 12 + Shimmers * 8);
            Out.set([this.Time * Sh.rate, Sh.freq, 0, 0], 16 + Shimmers * 8);
            Shimmers++;
        }
        Out[8] = Holes; Out[9] = Aspect; Out[10] = 0.35; Out[11] = Shimmers;
        return { Count: Holes, ShimmerCount: Shimmers, Packed: Out };
    }

    //--------------------------------------------------------------------------------------------------------------------
    //                                              FRAME
    //--------------------------------------------------------------------------------------------------------------------

    resize()
    {
        const Bounds = this.FluidCanvas.getBoundingClientRect();
        const Ratio = Math.min(window.devicePixelRatio || 1, 2);
        const W = Math.max(64, Math.floor(Bounds.width * Ratio)), H = Math.max(64, Math.floor(Bounds.height * Ratio));
        if (this.Canvas.width !== W || this.Canvas.height !== H)
        {
            this.Canvas.width = W; this.Canvas.height = H;
            this.Engine.resize(W, H);
        }
    }

    /** Copies the fluid frame (just drawn by the WebGL2 renderer, still the current drawing buffer) into the particle canvas. */
    blitFluidFrame(flash)
    {
        const d = this.Engine.device;
        const src = this.FluidCanvas;
        if (!this.FluidTexture || this.FluidTexture.width !== src.width || this.FluidTexture.height !== src.height)
        {
            this.FluidTexture?.destroy();
            this.FluidTexture = d.createTexture({
                size: [Math.max(1, src.width), Math.max(1, src.height)], format: 'rgba8unorm',
                usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
            });
            this.BlitGroup = d.createBindGroup({
                layout: this.BlitPipe.getBindGroupLayout(0),
                entries: [
                    { binding: 0, resource: this.FluidTexture.createView() },
                    { binding: 1, resource: this.BlitSampler },
                    { binding: 2, resource: { buffer: this.BlitUniform } },
                ],
            });
        }
        d.queue.copyExternalImageToTexture({ source: src }, { texture: this.FluidTexture }, [src.width, src.height]);
        d.queue.writeBuffer(this.BlitUniform, 0, new Float32Array([flash, flash, flash, 0]));
        const enc = d.createCommandEncoder();
        const pass = enc.beginRenderPass({
            colorAttachments: [{ view: this.Engine.context.getCurrentTexture().createView(), clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
        });
        pass.setPipeline(this.BlitPipe);
        pass.setBindGroup(0, this.BlitGroup);
        pass.draw(3);
        pass.end();
        d.queue.submit([enc.finish()]);
    }

    /**
     * Advance from ParticleEditor.js. `Delta` is the simulated time this frame (0 while paused); the Fluid Studio passes the
     * time its own solver advanced, so particles and gas stay on one clock. `ground` is the gas domain's floor height.
     */
    frame(scene, camera, Delta, { selection = null, ground = 0, hiddenIds = null, playing = true } = {})
    {
        const has = this.Ready && (scene.Particles || []).length > 0 && !this.Engine.deviceLost;
        if (!has)
        {
            if (this.Active) { this.Canvas.style.display = 'none'; this.Active = false; }
            if (this.Ready) this.sync(scene, hiddenIds);
            this.Statistics = { systems: 0, particles: 0 };
            return;
        }
        if (!this.Active) { this.Canvas.style.display = 'block'; this.Active = true; }
        this.Ground = ground;
        this.sync(scene, hiddenIds);
        this.resize();

        const Field = scene.ParticleField;
        const Wind = Field.Wind;
        Delta = Math.min(0.05, Delta) * (Field.TimeScale ?? 1);
        const Playing = playing;
        this.Time += Delta;
        this.Step++;

        for (const Hit of this.Lightning.update(Delta, this.Time)) this.receiveStrike(scene, Hit);
        const Effects = this.orderedEffects(scene);
        if (Field.Web.Enabled && this.Time >= this.Web.NextAt)
        {
            const Origins = Effects.filter(E => E.P.visible && !E.Hidden).map(E => [E.P.origin[0], E.P.origin[1], E.P.origin[2]]);
            if (Origins.length >= 2) this.Lightning.web(this.Time, Origins, { k: Field.Web.Links, life: Field.Web.Interval * 0.9 });
            this.Web.NextAt = this.Time + Field.Web.Interval;
        }

        const Engine = this.Engine;
        const Canvas = Engine.canvas;
        const Aspect = Canvas.width / Math.max(1, Canvas.height);
        const Camera = this.resolveCamera(camera, Aspect);
        const Global = new Float32Array(52);
        const Off = PE.GLOB_OFF;
        Global.set(Camera.ViewProjection, Off.viewProj);
        Global.set([Camera.Right[0], Camera.Right[1], Camera.Right[2], 0], Off.camRight);
        Global.set([Camera.Up[0], Camera.Up[1], Camera.Up[2], 0], Off.camUp);
        Global.set([Camera.Eye[0], Camera.Eye[1], Camera.Eye[2], 1], Off.camPos);
        Global.set([Domain.Minimum[0], Domain.Minimum[1], Domain.Minimum[2], 0], Off.windMin);
        Global.set([Domain.Size[0], Domain.Size[1], Domain.Size[2], 0], Off.windSize);
        const Flow = PE.Forces.ForGpu(Field.Forces).Lattice;
        Global.set([Domain.Dimensions[0], Domain.Dimensions[1], Domain.Dimensions[2], Flow.length], Off.windDim);
        Global.set([this.Time, Delta, this.Step, Wind.windScale], Off.timing);
        Global.set([Wind.arrowRef, 0.012, this.Lightning.flash, Wind.turbulence], Off.viz);
        Global.set([Wind.swirl, 0.45, 0.22, Wind.arrowStride || 3], Off.swirl);

        const Components = new Float32Array(PE.WIND.maxComps * 8);
        Flow.slice(0, PE.WIND.maxComps).forEach((Comp, I) =>
        {
            Components.set([Comp.x, Comp.z, Math.max(0.5, Comp.radius), Comp.type, Comp.strength, (Comp.bearing * Math.PI) / 180, Comp.freq, Comp.enabled ? 1 : 0], I * 8);
        });

        const ProjectionHalf = Math.tan(Camera.Fov / 2);
        const Jobs = [];
        let Alive = 0, Systems = 0;
        for (const E of Effects)
        {
            if (!E.P.visible || E.Hidden || !E.Gpu) continue;
            Systems += 1;
            Alive += E.Gpu.stats_ ? E.Gpu.stats_.alive : 0;
            const P = E.P, Gpu = E.Gpu;
            if (P.kind === 7)
            {
                const Fibre = P.fibre;
                const Key = Fibre.pathShape + '|' + Fibre.pathSize;
                let Path = null;
                if (Gpu.pathKey !== Key) { Gpu.pathKey = Key; Path = PE.samplePath(Fibre.pathShape, Fibre.pathSize, PE.PATH_SAMPLES); }
                PE.fillFibre(Gpu.fibreCpu, P, { lf: (this.Time / Fibre.loopSeconds) % 1, projScale: (0.5 * Canvas.height) / ProjectionHalf, viewW: Canvas.width, viewH: Canvas.height });
                Jobs.push({ gpu: Gpu, cpu: Gpu.fibreCpu, path: Path, fibre: true, simulate: false, draw: false, strands: Fibre.strands, segments: Fibre.segments, sparks: Fibre.sparks > 0, alpha: false, mol: false, emitN: 0, steps: 0, gd: 1 });
                continue;
            }
            const Molecular = P.kind === 3 || P.kind === 4;
            const Simulate = Playing && Delta > 0;
            let Release = 0, Steps = 0, StepDelta = Delta, Head = E.Head, Origin = P.origin;
            if (Simulate)
            {
                if (P.burstEvery > 0)
                {
                    E.BurstTimer = (E.BurstTimer ?? 0) - Delta;
                    if (E.BurstTimer <= 0)
                    {
                        E.BurstTimer = P.burstEvery * (0.7 + 0.6 * Math.random());
                        E.PendingBurst += P.burstCount;
                        E.OverrideOrigin = P.burstAtOrigin ? null : [-3 + 6 * Math.random(), 3.5 + 2.5 * Math.random(), -3 + 6 * Math.random()];
                    }
                }
                if (E.OverrideOrigin) { Origin = E.OverrideOrigin; E.OverrideOrigin = null; }
                if (Molecular)
                {
                    Steps = Clamp(Math.round(Delta / P.simDt), 1, 8);
                    StepDelta = Math.min(Delta / Steps, P.simDt * 1.25);
                    if (E.NeedFill) { Release = Gpu.cap; E.NeedFill = false; Head = 0; }
                }
                else
                {
                    E.Accumulated += P.rate * Delta;
                    Release = Math.floor(E.Accumulated);
                    E.Accumulated -= Release;
                    Release = Math.min(Gpu.cap, Release + E.PendingBurst);
                    E.PendingBurst = 0;
                    E.Head = (Head + Release) % Gpu.cap;
                }
            }
            const Half = P.boxHalf[0];
            const Cutoff = 2.5 * P.sigma;
            const GridDim = Molecular ? Clamp(Math.floor((2 * Half) / Cutoff), 1, PE.MAX_GD) : 1;
            PE.fillSys(Gpu.cpu, P, {
                origin: Origin, dt: StepDelta, time: this.Time, frame: this.Step, cap: Gpu.cap, emitN: Release, head: Head,
                seed: (this.Step * 7919 + E.Number * 104729) >>> 0, mol: Molecular, gd: GridDim, cellSize: Molecular ? (2 * Half) / GridDim : 1
            });
            Jobs.push({
                gpu: Gpu, cpu: Gpu.cpu, simulate: Simulate, mol: Molecular, emitN: Release, steps: Steps, gd: GridDim, swarm: P.kind === 6,
                readStats: Simulate && this.Step % 3 === 0, draw: true, alpha: P.blend === 'alpha', cube: P.shape === 4,
                shatter: !!(P.transition && P.transition.fragment), fly: !!(P.transition && P.transition.after === 'butterfly')
            });
        }
        this.Statistics = { systems: Systems, particles: Alive };

        const Segments = this.Lightning.pack(this.Time);
        const Lines = this.constructLines(scene, selection);
        const Lens = this.packLens(scene, Camera, Aspect);
        this.PackedFields = this.packFields(scene);

        // The Particle Editor clears to ClearColour + flash · 0.22; here the fluid frame takes the clear colour's place, plus the
        // same flash: blitted with it, or (overlay) as a transparent clear of flash · 0.22 that the compositor adds onto the gas.
        const Lensing = Lens.Count + Lens.ShimmerCount > 0;
        this.setComposite(Lensing ? 'blit' : 'overlay');
        if (Lensing) this.blitFluidFrame(this.Lightning.flash * 0.22);
        Engine.render({
            glob: Global, fields: this.PackedFields, lensCount: Lens.Count + Lens.ShimmerCount, lens: Lens.Packed, comps: Components,
            clear: Lensing ? ClearColour.map(Ch => Ch + this.Lightning.flash * 0.22) : [0, 0, 0].map(() => this.Lightning.flash * 0.22),
            clearAlpha: Lensing ? 1 : 0, load: Lensing, floor: false, floorDepth: Wind.showFloor, arrows: Wind.showArrows,
            lines: Lines, lineCount: Lines.length / 7, segCount: Segments, segData: this.Lightning.dataBuf, jobs: Jobs, probe: null
        });
    }

    /** Particle-space point → Fluid Studio world point. */
    toWorld(point) { return [point[0], point[1] + this.Ground, point[2]]; }
    /** Fluid Studio world point → particle-space point. */
    toParticle(point) { return [point[0], point[1] - this.Ground, point[2]]; }
}
