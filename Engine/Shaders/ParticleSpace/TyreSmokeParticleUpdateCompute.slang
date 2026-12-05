/*============================================================================================================================================
                                                    TYRESMOKEPARTICLEUPDATECOMPUTE.SLANG
============================================================================================================================================*/
// 🧩 Bounded tyre-smoke particle update: kill expired puffs into the free-list, recycle slots for new smoke,
//    integrate curl + buoyancy, and park dead puffs below the floor. Mirrors TyreSmokeParticleSystem CPU logic.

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

public struct TyreSmokeParticleUpdateUniformBlock
{
    public float4 GridCentreHalf;   // xyz = rolling anchor centre Y-up (m), w = half height (m)
    public float4 TimeDtDrag;       // x = simulation time (s), y = delta time (s), z = drag (1/s), w = buoyancy (m/s^2)
    public float4 GravityVorticity; // x = gravity (m/s^2), y = vorticity gain, z = cell size (m), w = capacity
    public float4 KillSpawn;        // x = kill expired (0/1), y = spawn count this tick, z = seed base, w = pad
};

[[vk::binding(0, 0)]] ConstantBuffer<TyreSmokeParticleUpdateUniformBlock> uParams;
[[vk::binding(1, 0)]] StructuredBuffer<TyreSmokeParticleRecord>           gReadParticles;
[[vk::binding(2, 0)]] RWStructuredBuffer<TyreSmokeParticleRecord>         gWriteParticles;

//------------------------------------------------------------------------------------------------------------------------
//                                                      COMPUTE ENTRY
//------------------------------------------------------------------------------------------------------------------------

[shader("compute")]
[numthreads(64, 1, 1)]
void ComputeEntry(uint3 dispatchThreadId : SV_DispatchThreadID)
{
    int index = int(dispatchThreadId.x);
    int capacity = int(uParams.GravityVorticity.w + 0.5);
    if (index >= capacity) return;

    TyreSmokeParticleRecord rec = gReadParticles[index];
    float alive = rec.LifeSizeAlpha.w;
    if (alive < 0.5)
    {
        // Dead puff: park below floor, zero alpha, never re-simulate. CPU free-list recycles this slot.
        TyreSmokeParticleRecord parked;
        parked.PositionAge = float4(0.0, -1.0e4, 0.0, 1.0);
        parked.VelocitySeed = float4(0.0, 0.0, 0.0, rec.VelocitySeed.w);
        parked.LifeSizeAlpha = float4(rec.LifeSizeAlpha.x, rec.LifeSizeAlpha.y, 0.0, 0.0);
        gWriteParticles[index] = parked;
        return;
    }

    float dt = max(uParams.TimeDtDrag.y, 1.0e-4);
    float age = rec.PositionAge.w + dt;
    float lifetime = max(rec.LifeSizeAlpha.x, 0.05);
    if (age >= lifetime)
    {
        // Kill expired puff: park, zero alpha, flags = 0. Slot returns to CPU free-list for recycle.
        TyreSmokeParticleRecord killed;
        killed.PositionAge = float4(0.0, -1.0e4, 0.0, 1.0);
        killed.VelocitySeed = float4(0.0, 0.0, 0.0, rec.VelocitySeed.w);
        killed.LifeSizeAlpha = float4(rec.LifeSizeAlpha.x, rec.LifeSizeAlpha.y, 0.0, 0.0);
        gWriteParticles[index] = killed;
        return;
    }

    float3 position = rec.PositionAge.xyz;
    float3 velocity = rec.VelocitySeed.xyz;
    float seed = rec.VelocitySeed.w;
    float simTime = uParams.TimeDtDrag.x;
    float drag = max(uParams.TimeDtDrag.z, 0.0);
    float buoyancy = uParams.TimeDtDrag.w;
    float gravity = uParams.GravityVorticity.x;
    float vorticityGain = uParams.GravityVorticity.y;

    // Curl confinement so plumes roll instead of rising in straight columns.
    float3 curl = CurlNoise(position * 1.4 + float3(simTime * 0.6, seed * 3.1, -simTime * 0.4)) * vorticityGain;
    velocity += (curl + float3(0.0, buoyancy - gravity, 0.0)) * dt;
    velocity *= exp(-drag * dt);
    position += velocity * dt;
    if (position.y < 0.02)
    {
        position.y = 0.02;
        velocity.y = abs(velocity.y) * 0.25;
        velocity.xz *= 0.8;
    }

    float lifeFrac = clamp(age / lifetime, 0.0, 1.0);
    float size = rec.LifeSizeAlpha.y + 0.85 * dt * (0.5 + seed);
    float alpha = (lifeFrac < 0.12) ? (lifeFrac / 0.12) : (1.0 - (lifeFrac - 0.12) / 0.88);

    TyreSmokeParticleRecord outRec;
    outRec.PositionAge = float4(position, age);
    outRec.VelocitySeed = float4(velocity, seed);
    outRec.LifeSizeAlpha = float4(lifetime, size, clamp(alpha, 0.0, 1.0), 1.0);
    gWriteParticles[index] = outRec;
}
