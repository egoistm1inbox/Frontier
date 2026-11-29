/*====================================================================================================================================
                                                         SURFELLODTRANSFER.WGSL
====================================================================================================================================*/
// Adaptive Surfel LOD Radiance Inheritance (@workgroup_size(64)). Standalone shader (no common prelude).
//
// Runs once per applied residency delta, BEFORE SurfelRadiosityIntegrate. Each record seeds one newly streamed surfel:
//   kind 1 (refine / split)  : child copies its previously-resident ancestor's SH1 + outgoing radiosity
//   kind 2 (merge / coarsen) : parent takes the area-weighted average of its previously-resident descendants
//   kind 0 (no relatives)    : zero history (the integrator treats it as fresh and updates it every frame)
// The accumulated sample count is capped so inherited estimates keep converging towards the new surfel's own value.
// Source slots are never destination slots within one delta (slot reuse is deferred by one update on the CPU).
//
// Record layout (20 x u32): [dst, count, sampleCap(f32), kind, src0..src7, weight0..weight7 (f32)]

struct TransferParams {
  recordCount : u32,
  latestIsB   : u32,   // which ping-pong buffer holds the most recent radiance
  pad0        : u32,
  pad1        : u32,
};

@group(0) @binding(0) var<uniform> uTransfer : TransferParams;
@group(0) @binding(1) var<storage, read> sRecords : array<u32>;
@group(0) @binding(2) var<storage, read_write> sIrrA : array<vec4f>;
@group(0) @binding(3) var<storage, read_write> sIrrB : array<vec4f>;

const RECORD_WORDS : u32 = 20u;
const MAX_SOURCES  : u32 = 8u;

fn LoadLatest(i: u32) -> vec4f {
  if (uTransfer.latestIsB != 0u) {
    return sIrrB[i];
  }
  return sIrrA[i];
}

@compute @workgroup_size(64, 1, 1)
fn csMain(@builtin(global_invocation_id) gid: vec3u) {
  let r = gid.x;
  if (r >= uTransfer.recordCount) {
    return;
  }
  let base = r * RECORD_WORDS;
  let dst = sRecords[base + 0u];
  let count = min(sRecords[base + 1u], MAX_SOURCES);
  let sampleCap = bitcast<f32>(sRecords[base + 2u]);

  var a0 = vec4f(0.0);
  var a1 = vec4f(0.0);
  var a2 = vec4f(0.0);
  var a3 = vec4f(0.0);
  var wSum : f32 = 0.0;
  for (var k = 0u; k < count; k += 1u) {
    let src = sRecords[base + 4u + k];
    let w = bitcast<f32>(sRecords[base + 12u + k]);
    let sb = src * 4u;
    a0 += LoadLatest(sb + 0u) * w;
    a1 += LoadLatest(sb + 1u) * w;
    a2 += LoadLatest(sb + 2u) * w;
    a3 += LoadLatest(sb + 3u) * w;
    wSum += w;
  }

  var o0 = vec4f(0.0);
  var o1 = vec4f(0.0);
  var o2 = vec4f(0.0);
  var o3 = vec4f(0.0);
  if (wSum > 1e-6) {
    let inv = 1.0 / wSum;
    o0 = a0 * inv;
    o0.w = min(o0.w, sampleCap);
    o1 = a1 * inv;
    o2 = a2 * inv;
    o3 = a3 * inv;
  }

  let db = dst * 4u;
  sIrrA[db + 0u] = o0;
  sIrrA[db + 1u] = o1;
  sIrrA[db + 2u] = o2;
  sIrrA[db + 3u] = o3;
  sIrrB[db + 0u] = o0;
  sIrrB[db + 1u] = o1;
  sIrrB[db + 2u] = o2;
  sIrrB[db + 3u] = o3;
}
