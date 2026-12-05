/*============================================================================================================================================
                                                    TYRESMOKEPARTICLERASTERIZATION.SLANG
============================================================================================================================================*/
// 🧩 Depth-occluded tyre-smoke sprite rasterization: per-puff G-Buffer depth test so smoke stays behind car
//    fenders and wheels. Mirrors FluidVolumeMarchCompute 2x2 min-depth occlusion on Frontier's particle pool.

import ForceFieldNoise;

//------------------------------------------------------------------------------------------------------------------------
//                                                    DATA & UNIFORM BLOCKS
//------------------------------------------------------------------------------------------------------------------------

public struct TyreSmokeParticleRecord
{
    public float4 PositionAge;   // xyz = world position Y-up (m), w = age (s)
    public float4 VelocitySeed;  // xyz = velocity (m/s), w = seed [0..1]
    public float4 LifeSizeAlpha; // x = lifetime (s), y = size (m), z = alpha, w = flags (bit0 alive)
};

/// Matches C++ TyreSmokeParticleSpriteUniformBlock byte-for-byte (192 bytes, 16-byte aligned).
public struct TyreSmokeParticleSpriteUniformBlock
{
    public float4x4 ViewProjection;       // Row-major world -> clip projection
    public float4 CameraPositionFocal;    // xyz = camera position Y-up (m), w = focal pixels
    public float4 CameraForwardViewport;  // xyz = camera forward Y-up, w = viewport width (px)
    public float4 ViewportHeightDepth;    // x = viewport height (px), y = depth bias (m), z = depth source (0 none, 1 texture), w = pad
    public float4 SmokeColourAlpha;       // rgb = smoke tint, a = global alpha scale
};

public struct TyreSmokeSpriteVertexOutput
{
    float4 ClipPosition : SV_Position;
    float4 Colour       : COLOR0;
    float2 PointCoord   : TEXCOORD0;
    float  ViewDepth    : TEXCOORD1;
};

[[vk::binding(0, 0)]] ConstantBuffer<TyreSmokeParticleSpriteUniformBlock> uParams;
[[vk::binding(1, 0)]] StructuredBuffer<TyreSmokeParticleRecord>           gParticles;
[[vk::binding(2, 0)]] Texture2D<float4>                                   gGBufPosition; // xyz = world pos Y-up, w = hit mask (1 opaque, 0 sky)
[[vk::binding(3, 0)]] SamplerState                                        gLinearClampSampler;

//------------------------------------------------------------------------------------------------------------------------
//                                                   SHARED VERTEX HELPER
//------------------------------------------------------------------------------------------------------------------------

void EvaluateSmokeVertexCore(
    int particle,
    out float3 outPosition,
    out float4 outColour,
    out float outPixelDiameter,
    out float outViewDepth)
{
    TyreSmokeParticleRecord rec = gParticles[particle];
    float3 position = rec.PositionAge.xyz;
    float alpha = rec.LifeSizeAlpha.z;
    float size = rec.LifeSizeAlpha.y;
    float alive = rec.LifeSizeAlpha.w;
    if (alive < 0.5 || alpha <= 0.0 || position.y < -100.0)
    {
        outPosition = float3(0.0, -1.0e4, 0.0);
        outColour = float4(0.0, 0.0, 0.0, 0.0);
        outPixelDiameter = 0.0;
        outViewDepth = -1.0;
        return;
    }

    float3 toParticle = position - uParams.CameraPositionFocal.xyz;
    float depth = dot(toParticle, uParams.CameraForwardViewport.xyz);
    if (depth <= 0.05)
    {
        outPosition = position;
        outColour = float4(0.0, 0.0, 0.0, 0.0);
        outPixelDiameter = 0.0;
        outViewDepth = depth;
        return;
    }

    // G-Buffer depth occlusion: discard puffs behind opaque car/tarmac surfaces (smoke never bleeds in front).
    if (uParams.ViewportHeightDepth.z > 0.5)
    {
        float4 clip = mul(uParams.ViewProjection, float4(position, 1.0));
        float2 uv = clip.xy / max(clip.w, 1.0e-4) * 0.5 + 0.5;
        if (all(uv >= 0.0) && all(uv <= 1.0))
        {
            float4 scene = gGBufPosition.SampleLevel(gLinearClampSampler, uv, 0.0);
            if (scene.w > 0.5)
            {
                float3 toScene = scene.xyz - uParams.CameraPositionFocal.xyz;
                float sceneDepth = dot(toScene, uParams.CameraForwardViewport.xyz);
                float bias = uParams.ViewportHeightDepth.y;
                if (depth > sceneDepth + bias)
                {
                    outPosition = position;
                    outColour = float4(0.0, 0.0, 0.0, 0.0);
                    outPixelDiameter = 0.0;
                    outViewDepth = depth;
                    return;
                }
            }
        }
    }

    float pixels = size * uParams.CameraPositionFocal.w / max(depth, 0.05);
    outPosition = position;
    outColour = float4(uParams.SmokeColourAlpha.rgb, alpha * uParams.SmokeColourAlpha.a);
    outPixelDiameter = clamp(pixels, 1.0, 256.0);
    outViewDepth = depth;
}

//------------------------------------------------------------------------------------------------------------------------
//                                            QUAD VERTEX & FRAGMENT ENTRIES
//------------------------------------------------------------------------------------------------------------------------

[shader("vertex")]
TyreSmokeSpriteVertexOutput TyreSmokeSpriteVertexEntry(uint vertexId : SV_VertexID)
{
    static const float2 kQuadCorners[6] = {
        float2(-1.0, -1.0), float2( 1.0, -1.0), float2( 1.0,  1.0),
        float2(-1.0, -1.0), float2( 1.0,  1.0), float2(-1.0,  1.0)
    };
    static const float2 kQuadUvs[6] = {
        float2(0.0, 1.0), float2(1.0, 1.0), float2(1.0, 0.0),
        float2(0.0, 1.0), float2(1.0, 0.0), float2(0.0, 0.0)
    };

    int particle = int(vertexId / 6u);
    uint corner = vertexId % 6u;

    float3 pos;
    float4 col;
    float pixelDia;
    float viewDepth;
    EvaluateSmokeVertexCore(particle, pos, col, pixelDia, viewDepth);

    float4 clip = mul(uParams.ViewProjection, float4(pos, 1.0));
    float2 viewport = max(float2(uParams.CameraForwardViewport.w, uParams.ViewportHeightDepth.x), float2(1.0, 1.0));
    float2 ndcOffset = kQuadCorners[corner] * (pixelDia / viewport);
    clip.xy += ndcOffset * clip.w;
    if (col.a <= 0.0) clip = float4(0.0, 0.0, 2.0, 1.0);

    TyreSmokeSpriteVertexOutput o;
    o.ClipPosition = clip;
    o.Colour = col;
    o.PointCoord = kQuadUvs[corner];
    o.ViewDepth = viewDepth;
    return o;
}

[shader("fragment")]
float4 TyreSmokeSpriteFragmentEntry(TyreSmokeSpriteVertexOutput input) : SV_Target
{
    if (input.Colour.a <= 0.0) discard;
    float2 q = input.PointCoord - 0.5;
    float d = length(q) * 2.0;
    if (d > 1.0) discard;
    float alpha = input.Colour.a * exp(-d * d * 3.5) * (1.0 - smoothstep(0.75, 1.0, d));
    if (alpha < 0.01) discard;
    return float4(input.Colour.rgb, alpha);
}
