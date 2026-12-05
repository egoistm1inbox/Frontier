/*============================================================================================================================================
                                                    TYRESMOKEPARTICLESYSTEM.CPP
============================================================================================================================================*/
// 🧩 Bounded rolling tyre-smoke particle pool mirroring FluidVulkanGpuExecutor: fixed VRAM cap, free-list recycle,
//    whole-cell world anchor, idle sleep, 30 Hz cadence, chassis OBB push-out, and G-Buffer depth occlusion.

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/ParticleSpace/TyreSmokeParticleSystem.h"
#include "Engine/SimulationSpace/PhysicsSpace/RigidBodyDynamics.h"

#include <algorithm>
#include <cmath>

namespace Frontier::ParticleSpace
{

namespace
{

[[nodiscard]] float Hash01(uint32_t seedWord) noexcept
{
    uint32_t x = seedWord + 0x9e3779b9u;
    x ^= x >> 16u;
    x *= 0x7feb352du;
    x ^= x >> 15u;
    x *= 0x846ca68bu;
    x ^= x >> 16u;
    return static_cast<float>(x & 0xffffffu) / 16777216.0f;
}

[[nodiscard]] float ClampF(float v, float lo, float hi) noexcept
{
    return std::min(hi, std::max(lo, v));
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                                LIFECYCLE & CONFIGURATION
//------------------------------------------------------------------------------------------------------------------------

bool TyreSmokeParticleSystem::Initialize(
    const TyreSmokeParticleConfiguration& config,
    const std::array<float, 3>& initialVehiclePosZUp)
{
    Teardown();
    Config_ = config;
    Config_.Capacity = std::clamp(Config_.Capacity, 256u, 16384u);
    Config_.CellSizeMeters = std::clamp(Config_.CellSizeMeters, 0.08f, 1.0f);

    Particles_.assign(Config_.Capacity, TyreSmokeParticleRecord {});
    FreeSlots_.clear();
    FreeSlots_.reserve(Config_.Capacity);
    for (uint32_t i = Config_.Capacity; i-- > 0u;)
    {
        FreeSlots_.push_back(i);
    }
    for (TyreSmokeParticleRecord& rec : Particles_)
    {
        rec.PositionAge = { 0.0f, -1.0e4f, 0.0f, 1.0f };
        rec.VelocitySeed = { 0.0f, 0.0f, 0.0f, 0.0f };
        rec.LifeSizeAlpha = { 1.0f, 0.2f, 0.0f, 0.0f };
    }

    const float halfHeightY = static_cast<float>(24u) * Config_.CellSizeMeters * 0.5f;
    AnchorCentreYUp_ = {
        initialVehiclePosZUp[0],
        initialVehiclePosZUp[2] + halfHeightY - Config_.CellSizeMeters * 0.5f,
        -initialVehiclePosZUp[1]
    };
    AnchorCellOrigin_ = { 0, 0, 0 };
    PrevBlowoutActive_ = { false, false, false, false };
    BlowoutBurstTimer_ = { 0.0f, 0.0f, 0.0f, 0.0f };
    WheelSmokeEngaged_ = { false, false, false, false };
    WheelSmokeRate_ = { 0.0f, 0.0f, 0.0f, 0.0f };
    SpawnAccumulator_ = { 0.0f, 0.0f, 0.0f, 0.0f };
    StepAccumulatorSec_ = 0.0f;
    ActiveTailTimerSec_ = 0.0f;
    SimClockSeconds_ = 0.0;
    PresentationOrdinal_ = 0u;
    PresentationLimitEnabled_ = false;
    PresentationStepUsed_ = false;
    ActiveColliderCount_ = 0u;

    Telemetry_ = {};
    Telemetry_.AllocatedBytes = QueryAllocatedBytes();
    Telemetry_.AnchorCentreYUp = AnchorCentreYUp_;
    Telemetry_.FreeCount = static_cast<uint32_t>(FreeSlots_.size());
    Initialized_ = true;
    return true;
}

void TyreSmokeParticleSystem::Teardown() noexcept
{
    Particles_.clear();
    FreeSlots_.clear();
    Telemetry_ = {};
    ActiveColliderCount_ = 0u;
    Initialized_ = false;
}

void TyreSmokeParticleSystem::ConfigurePresentationOrdinal(const uint64_t Ordinal) noexcept
{
    if (PresentationLimitEnabled_ && Ordinal == PresentationOrdinal_)
    {
        PresentationStepUsed_ = true;
        return;
    }
    PresentationLimitEnabled_ = true;
    PresentationOrdinal_ = Ordinal;
    PresentationStepUsed_ = false;
}

//------------------------------------------------------------------------------------------------------------------------
//                                               WORLD ANCHOR RELOCATION
//------------------------------------------------------------------------------------------------------------------------

bool TyreSmokeParticleSystem::RelocateWorldAnchor(
    const std::array<float, 3>& targetYUp,
    const SimulationSpace::Fluid::FluidColliderBox* SolidBox) noexcept
{
    (void)SolidBox;
    const float cell = std::max(0.05f, Config_.CellSizeMeters);
    const std::array<int32_t, 3> targetCell {
        static_cast<int32_t>(std::floor(targetYUp[0] / cell)),
        static_cast<int32_t>(std::floor(targetYUp[1] / cell)),
        static_cast<int32_t>(std::floor(targetYUp[2] / cell))
    };
    const std::array<int32_t, 3> anchorCell {
        static_cast<int32_t>(std::floor(AnchorCentreYUp_[0] / cell)),
        static_cast<int32_t>(std::floor(AnchorCentreYUp_[1] / cell)),
        static_cast<int32_t>(std::floor(AnchorCentreYUp_[2] / cell))
    };
    const std::array<int32_t, 3> shift {
        targetCell[0] - anchorCell[0],
        targetCell[1] - anchorCell[1],
        targetCell[2] - anchorCell[2]
    };
    const int32_t maxShift = std::max({ std::abs(shift[0]), std::abs(shift[1]), std::abs(shift[2]) });
    if (maxShift == 0)
    {
        return false;
    }
    // Teleport guard: a whole-window jump clears stale puffs so density cannot wrap onto the new position.
    if (maxShift > 160)
    {
        for (TyreSmokeParticleRecord& rec : Particles_)
        {
            if (rec.LifeSizeAlpha[3] >= 0.5f)
            {
                rec.PositionAge = { 0.0f, -1.0e4f, 0.0f, 1.0f };
                rec.VelocitySeed = { 0.0f, 0.0f, 0.0f, 0.0f };
                rec.LifeSizeAlpha[2] = 0.0f;
                rec.LifeSizeAlpha[3] = 0.0f;
            }
        }
        FreeSlots_.clear();
        for (uint32_t i = Config_.Capacity; i-- > 0u;)
        {
            FreeSlots_.push_back(i);
        }
        AnchorCentreYUp_ = targetYUp;
        AnchorCellOrigin_ = targetCell;
        ++Telemetry_.RelocationCount;
        return true;
    }
    // Whole-cell shift: puffs stay locked at true world coordinates; only the anchor quantum advances.
    AnchorCentreYUp_[0] += static_cast<float>(shift[0]) * cell;
    AnchorCentreYUp_[1] += static_cast<float>(shift[1]) * cell;
    AnchorCentreYUp_[2] += static_cast<float>(shift[2]) * cell;
    AnchorCellOrigin_ = targetCell;
    ++Telemetry_.RelocationCount;
    return true;
}

//------------------------------------------------------------------------------------------------------------------------
//                                               DEPTH OCCLUSION (CPU MIRROR)
//------------------------------------------------------------------------------------------------------------------------

bool TyreSmokeParticleSystem::IsOccludedCpu(
    const std::array<float, 3>& particleYUp,
    const std::array<float, 3>& cameraYUp,
    const std::array<float, 3>& cameraForwardYUp,
    const float sceneDepthMeters,
    const float depthBiasMeters) noexcept
{
    if (sceneDepthMeters <= 0.05f)
    {
        return false;
    }
    const float dx = particleYUp[0] - cameraYUp[0];
    const float dy = particleYUp[1] - cameraYUp[1];
    const float dz = particleYUp[2] - cameraYUp[2];
    const float particleDepth = dx * cameraForwardYUp[0] + dy * cameraForwardYUp[1] + dz * cameraForwardYUp[2];
    if (particleDepth <= 0.05f)
    {
        return true;
    }
    // Smoke behind an opaque surface (car fender, wheel, tarmac crest) is discarded; smoke beside it stays visible.
    return particleDepth > sceneDepthMeters + depthBiasMeters;
}

//------------------------------------------------------------------------------------------------------------------------
//                                               SPAWN / KILL / INTEGRATE
//------------------------------------------------------------------------------------------------------------------------

void TyreSmokeParticleSystem::SpawnPuff(
    const std::array<float, 3>& positionYUp,
    const std::array<float, 3>& velocityYUp,
    const float lifetimeSec,
    const float sizeMeters,
    const float seed01) noexcept
{
    if (FreeSlots_.empty())
    {
        ++Telemetry_.DroppedSpawnCount;
        return;
    }
    const uint32_t slot = FreeSlots_.back();
    FreeSlots_.pop_back();
    TyreSmokeParticleRecord& rec = Particles_[slot];
    rec.PositionAge = { positionYUp[0], positionYUp[1], positionYUp[2], 0.0f };
    rec.VelocitySeed = { velocityYUp[0], velocityYUp[1], velocityYUp[2], seed01 };
    rec.LifeSizeAlpha = { std::max(0.2f, lifetimeSec), std::max(0.02f, sizeMeters), 1.0f, 1.0f };
    ++Telemetry_.SpawnedCount;
}

void TyreSmokeParticleSystem::KillExpiredPuffs(const float deltaTimeSeconds) noexcept
{
    (void)deltaTimeSeconds;
    for (uint32_t i = 0u; i < Particles_.size(); ++i)
    {
        TyreSmokeParticleRecord& rec = Particles_[i];
        if (rec.LifeSizeAlpha[3] < 0.5f)
        {
            continue;
        }
        const float age = rec.PositionAge[3];
        const float lifetime = rec.LifeSizeAlpha[0];
        if (age >= lifetime)
        {
            // Kill: park below floor, zero alpha, return slot to the free-list for immediate recycle.
            rec.PositionAge = { 0.0f, -1.0e4f, 0.0f, 1.0f };
            rec.VelocitySeed = { 0.0f, 0.0f, 0.0f, rec.VelocitySeed[3] };
            rec.LifeSizeAlpha[2] = 0.0f;
            rec.LifeSizeAlpha[3] = 0.0f;
            FreeSlots_.push_back(i);
            ++Telemetry_.KilledCount;
        }
    }
}

void TyreSmokeParticleSystem::IntegratePuffs(const float deltaTimeSeconds) noexcept
{
    const float dt = std::clamp(deltaTimeSeconds, 1.0f / 240.0f, 1.0f / 15.0f);
    const float dragDecay = std::exp(-std::max(0.0f, Config_.DragPerSec) * dt);
    const float t = static_cast<float>(SimClockSeconds_);
    for (TyreSmokeParticleRecord& rec : Particles_)
    {
        if (rec.LifeSizeAlpha[3] < 0.5f)
        {
            continue;
        }
        float px = rec.PositionAge[0];
        float py = rec.PositionAge[1];
        float pz = rec.PositionAge[2];
        float vx = rec.VelocitySeed[0];
        float vy = rec.VelocitySeed[1];
        float vz = rec.VelocitySeed[2];
        const float seed = rec.VelocitySeed[3];
        const float age = rec.PositionAge[3] + dt;
        const float lifetime = rec.LifeSizeAlpha[0];
        const float lifeFrac = ClampF(age / std::max(0.05f, lifetime), 0.0f, 1.0f);

        // Curl confinement: cheap value-noise curl so plumes roll instead of rising in straight columns.
        const float freq = 1.4f;
        const float eps = 0.08f;
        auto noise = [&](float x, float y, float z) noexcept -> float
        {
            const int32_t ix = static_cast<int32_t>(std::floor(x));
            const int32_t iy = static_cast<int32_t>(std::floor(y));
            const int32_t iz = static_cast<int32_t>(std::floor(z));
            const float fx = x - static_cast<float>(ix);
            const float fy = y - static_cast<float>(iy);
            const float fz = z - static_cast<float>(iz);
            const float ux = fx * fx * (3.0f - 2.0f * fx);
            const float uy = fy * fy * (3.0f - 2.0f * fy);
            const float uz = fz * fz * (3.0f - 2.0f * fz);
            auto h = [&](int32_t hx, int32_t hy, int32_t hz) noexcept -> float
            {
                uint32_t hh = static_cast<uint32_t>(hx) * 374761393u +
                              static_cast<uint32_t>(hy) * 668265263u +
                              static_cast<uint32_t>(hz) * 2147483647u;
                hh = (hh ^ (hh >> 13u)) * 1274126177u;
                hh = hh ^ (hh >> 16u);
                return static_cast<float>(hh) / 4294967296.0f;
            };
            const float c000 = h(ix, iy, iz);
            const float c100 = h(ix + 1, iy, iz);
            const float c010 = h(ix, iy + 1, iz);
            const float c110 = h(ix + 1, iy + 1, iz);
            const float c001 = h(ix, iy, iz + 1);
            const float c101 = h(ix + 1, iy, iz + 1);
            const float c011 = h(ix, iy + 1, iz + 1);
            const float c111 = h(ix + 1, iy + 1, iz + 1);
            const float x00 = c000 + (c100 - c000) * ux;
            const float x10 = c010 + (c110 - c010) * ux;
            const float x01 = c001 + (c101 - c001) * ux;
            const float x11 = c011 + (c111 - c011) * ux;
            const float y0 = x00 + (x10 - x00) * uy;
            const float y1 = x01 + (x11 - x01) * uy;
            return y0 + (y1 - y0) * uz;
        };
        const float sx = px * freq;
        const float sy = py * freq + t * 0.6f;
        const float sz = pz * freq - t * 0.4f;
        const float dN1dy = (noise(sx, sy + eps, sz) - noise(sx, sy - eps, sz)) / (2.0f * eps);
        const float dN1dz = (noise(sx, sy, sz + eps) - noise(sx, sy, sz - eps)) / (2.0f * eps);
        const float dN2dx = (noise(sx + eps + 31.7f, sy, sz) - noise(sx - eps + 31.7f, sy, sz)) / (2.0f * eps);
        const float dN2dz = (noise(sx + 31.7f, sy, sz + eps) - noise(sx + 31.7f, sy, sz - eps)) / (2.0f * eps);
        const float dN3dx = (noise(sx + eps, sy + 17.3f, sz) - noise(sx - eps, sy + 17.3f, sz)) / (2.0f * eps);
        const float dN3dy = (noise(sx, sy + eps + 17.3f, sz) - noise(sx, sy - eps + 17.3f, sz)) / (2.0f * eps);
        const float curlX = (dN3dy - dN2dz) * Config_.VorticityGain;
        const float curlY = (dN1dz - dN3dx) * Config_.VorticityGain;
        const float curlZ = (dN2dx - dN1dy) * Config_.VorticityGain;

        vx += curlX * dt;
        vy += (curlY + Config_.BuoyancyMps2 - Config_.GravityMps2) * dt;
        vz += curlZ * dt;
        vx *= dragDecay;
        vy *= dragDecay;
        vz *= dragDecay;
        px += vx * dt;
        py += vy * dt;
        pz += vz * dt;
        if (py < 0.02f)
        {
            py = 0.02f;
            vy = std::fabs(vy) * 0.25f;
            vx *= 0.8f;
            vz *= 0.8f;
        }

        const float size = rec.LifeSizeAlpha[1] + Config_.ParticleSizeGrowth * dt * (0.5f + seed);
        const float alpha = (lifeFrac < 0.12f) ? (lifeFrac / 0.12f) : (1.0f - (lifeFrac - 0.12f) / 0.88f);
        rec.PositionAge = { px, py, pz, age };
        rec.VelocitySeed = { vx, vy, vz, seed };
        rec.LifeSizeAlpha[1] = size;
        rec.LifeSizeAlpha[2] = ClampF(alpha, 0.0f, 1.0f);
    }
}

void TyreSmokeParticleSystem::ApplyChassisPushOut() noexcept
{
    if (ActiveColliderCount_ == 0u)
    {
        return;
    }
    const auto& box = ActiveChassisBox_;
    for (TyreSmokeParticleRecord& rec : Particles_)
    {
        if (rec.LifeSizeAlpha[3] < 0.5f)
        {
            continue;
        }
        const float px = rec.PositionAge[0];
        const float py = rec.PositionAge[1];
        const float pz = rec.PositionAge[2];
        const float dx = px - box.CentreMeters[0];
        const float dy = py - box.CentreMeters[1];
        const float dz = pz - box.CentreMeters[2];
        const float lx = dx * box.Axes[0][0] + dy * box.Axes[0][1] + dz * box.Axes[0][2];
        const float ly = dx * box.Axes[1][0] + dy * box.Axes[1][1] + dz * box.Axes[1][2];
        const float lz = dx * box.Axes[2][0] + dy * box.Axes[2][1] + dz * box.Axes[2][2];
        const float qx = std::abs(lx) - box.HalfExtentMeters[0];
        const float qy = std::abs(ly) - box.HalfExtentMeters[1];
        const float qz = std::abs(lz) - box.HalfExtentMeters[2];
        const bool inside = (qx < 0.0f) && (qy < 0.0f) && (qz < 0.0f);
        if (!inside)
        {
            continue;
        }
        // Push out along the shallowest axis so smoke parts around the body instead of filling the cabin.
        float pushX = 0.0f;
        float pushY = 0.0f;
        float pushZ = 0.0f;
        if (qx >= qy && qx >= qz)
        {
            const float s = (lx >= 0.0f) ? 1.0f : -1.0f;
            pushX = box.Axes[0][0] * s * (-qx + 0.05f);
            pushY = box.Axes[0][1] * s * (-qx + 0.05f);
            pushZ = box.Axes[0][2] * s * (-qx + 0.05f);
        }
        else if (qy >= qx && qy >= qz)
        {
            const float s = (ly >= 0.0f) ? 1.0f : -1.0f;
            pushX = box.Axes[1][0] * s * (-qy + 0.05f);
            pushY = box.Axes[1][1] * s * (-qy + 0.05f);
            pushZ = box.Axes[1][2] * s * (-qy + 0.05f);
        }
        else
        {
            const float s = (lz >= 0.0f) ? 1.0f : -1.0f;
            pushX = box.Axes[2][0] * s * (-qz + 0.05f);
            pushY = box.Axes[2][1] * s * (-qz + 0.05f);
            pushZ = box.Axes[2][2] * s * (-qz + 0.05f);
        }
        rec.PositionAge[0] += pushX;
        rec.PositionAge[1] += pushY;
        rec.PositionAge[2] += pushZ;
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                               VEHICLE CORNER STEPPING
//------------------------------------------------------------------------------------------------------------------------

void TyreSmokeParticleSystem::StepFromVehicleCorners(
    const Mathematics::Axis3D& chassisPosZUp,
    const SimulationSpace::PhysicsSpace::RigidOrientationQuaternion& chassisOrientZUp,
    const Mathematics::Axis3D& chassisLinearVelZUp,
    std::span<const SimulationSpace::PhysicsSpace::WheelCornerReading, 4u> corners,
    const float deltaTimeSeconds)
{
    if (!Initialized_ || deltaTimeSeconds <= 0.0f)
    {
        return;
    }
    const float dt = ClampF(deltaTimeSeconds, 1.0f / 240.0f, 1.0f / 15.0f);
    SimClockSeconds_ += static_cast<double>(dt);

    // 1. Project the moving chassis OBB into Y-up particle coordinates, retaining pitch, roll and yaw.
    const Mathematics::Axis3D fwdWorldZUp = SimulationSpace::PhysicsSpace::RigidBodyDynamics::RotateByQuaternion(
        chassisOrientZUp, Mathematics::Axis3D{ 1.0f, 0.0f, 0.0f });
    const Mathematics::Axis3D leftWorldZUp = SimulationSpace::PhysicsSpace::RigidBodyDynamics::RotateByQuaternion(
        chassisOrientZUp, Mathematics::Axis3D{ 0.0f, 1.0f, 0.0f });
    const Mathematics::Axis3D upWorldZUp = SimulationSpace::PhysicsSpace::RigidBodyDynamics::RotateByQuaternion(
        chassisOrientZUp, Mathematics::Axis3D{ 0.0f, 0.0f, 1.0f });

    ActiveColliderCount_ = 0u;
    if (Config_.EnableChassisColliders)
    {
        ActiveChassisBox_.CentreMeters = WorldZUpToParticleYUp(chassisPosZUp + upWorldZUp * 0.40f);
        ActiveChassisBox_.Axes = {
            WorldZUpToParticleYUp(fwdWorldZUp), WorldZUpToParticleYUp(leftWorldZUp), WorldZUpToParticleYUp(upWorldZUp)
        };
        ActiveChassisBox_.HalfExtentMeters = { 2.15f, 0.78f, 0.48f };
        ActiveColliderCount_ = 1u;
    }

    // 2. Relocate the rolling world anchor by whole cells so smoke stays anchored in world space during turns.
    const float halfHeightY = static_cast<float>(24u) * Config_.CellSizeMeters * 0.5f;
    const std::array<float, 3> targetCentreYUp {
        chassisPosZUp.X,
        chassisPosZUp.Z + halfHeightY - Config_.CellSizeMeters * 0.5f,
        -chassisPosZUp.Y
    };
    (void)RelocateWorldAnchor(targetCentreYUp, InspectChassisBox());

    // 3. Hysteresis onset (200 W engage, 120 W release, 0.05/0.08 s ramps) matching VehicleTyreFluidCoupling.
    static constexpr float kEngagePowerW = 200.0f;
    static constexpr float kReleasePowerW = 120.0f;
    static constexpr float kFullPowerW = 18000.0f;
    static constexpr float kMinSlipMps = 0.35f;
    static constexpr float kOnsetRiseSec = 0.05f;
    static constexpr float kOnsetFallSec = 0.08f;

    uint32_t activeSmokeWheels = 0u;
    uint32_t activeFireWheels = 0u;
    float totalSmokeFlux = 0.0f;
    float peakFireIntensity01 = 0.0f;

    struct SpawnRequest
    {
        std::array<float, 3> PositionYUp {};
        std::array<float, 3> VelocityYUp {};
        float LifetimeSec = 4.5f;
        float SizeMeters = 0.22f;
        float Seed01 = 0.5f;
        float Weight = 0.0f;
    };
    std::array<SpawnRequest, 4u> requests {};
    uint32_t requestCount = 0u;

    for (uint32_t i = 0u; i < 4u; ++i)
    {
        const SimulationSpace::PhysicsSpace::WheelCornerReading& w = corners[i];
        peakFireIntensity01 = std::max(peakFireIntensity01, w.TireFireIntensity01);

        if (w.BlowoutActive && !PrevBlowoutActive_[i])
        {
            BlowoutBurstTimer_[i] = 0.55f;
        }
        PrevBlowoutActive_[i] = w.BlowoutActive;
        if (BlowoutBurstTimer_[i] > 0.0f)
        {
            BlowoutBurstTimer_[i] = std::max(0.0f, BlowoutBurstTimer_[i] - dt);
        }

        const float slidingPowerW = std::hypot(w.LongitudinalForceN, w.LateralForceN) * w.SlipSpeedMps;
        const float rawSmokeRate = std::max(0.0f, w.SmokeEmissionRate);
        const bool powerEligible = w.InContact && (w.SlipSpeedMps >= kMinSlipMps) &&
            (slidingPowerW >= (WheelSmokeEngaged_[i] ? kReleasePowerW : kEngagePowerW));
        const bool pyroEligible = (rawSmokeRate > 0.015f) || (BlowoutBurstTimer_[i] > 0.0f);
        WheelSmokeEngaged_[i] = powerEligible || pyroEligible;

        const float PowerSmokeRate = powerEligible
            ? std::max(0.035f, ClampF((slidingPowerW - kReleasePowerW) / (kFullPowerW - kReleasePowerW), 0.0f, 1.8f) * 1.15f)
            : 0.0f;
        const float TargetSmokeRate = std::max(rawSmokeRate, PowerSmokeRate);
        const float RampSeconds = (TargetSmokeRate > WheelSmokeRate_[i]) ? kOnsetRiseSec : kOnsetFallSec;
        const float RampWeight = 1.0f - std::exp(-dt / RampSeconds);
        WheelSmokeRate_[i] += (TargetSmokeRate - WheelSmokeRate_[i]) * RampWeight;
        if (WheelSmokeRate_[i] < 0.005f && !WheelSmokeEngaged_[i])
        {
            WheelSmokeRate_[i] = 0.0f;
        }

        const float smokeFlux = WheelSmokeRate_[i] + ((BlowoutBurstTimer_[i] > 0.0f) ? 1.45f : 0.0f);
        const float fireLevel = ClampF(w.TireFireIntensity01, 0.0f, 1.0f);
        const bool isSmoking = smokeFlux > 0.015f;
        const bool isBurning = (fireLevel > 0.015f) || (w.FireFuelRate > 0.03f);
        if (isSmoking) ++activeSmokeWheels;
        if (isBurning) ++activeFireWheels;
        totalSmokeFlux += smokeFlux;
        if (!isSmoking && !isBurning)
        {
            continue;
        }

        const float steerC = std::cos(w.SteerAngleRad);
        const float steerS = std::sin(w.SteerAngleRad);
        const Mathematics::Axis3D wheelHeadingZUp = fwdWorldZUp * steerC + leftWorldZUp * steerS;
        const float sideSign = ((i & 1u) == 0u) ? 1.0f : -1.0f;
        const Mathematics::Axis3D outwardZUp = leftWorldZUp * sideSign;
        const Mathematics::Axis3D emitPosZUp = w.InContact
            ? (w.ContactPointWorldM + Mathematics::Axis3D{ 0.0f, 0.0f, 0.14f })
            : (chassisPosZUp + upWorldZUp * 0.34f);

        const float estRadiusM = 0.34f;
        const float surfaceSpeed = w.AngularVelocityRadS * estRadiusM;
        const float CarriedSpeed = chassisLinearVelZUp.X * wheelHeadingZUp.X +
            chassisLinearVelZUp.Y * wheelHeadingZUp.Y + chassisLinearVelZUp.Z * wheelHeadingZUp.Z;
        const float treadFlingMps = ClampF((surfaceSpeed - CarriedSpeed) * 0.35f, -9.0f, 9.0f);
        const float wheelLiftMps = ClampF(std::fabs(w.AngularVelocityRadS) * 0.055f, 0.40f, 3.4f) + fireLevel * 2.6f;
        Mathematics::Axis3D ejectVelZUp {
            chassisLinearVelZUp.X * 0.28f - wheelHeadingZUp.X * treadFlingMps - w.GroundSlipVelocityWorldMps.X * 0.30f + outwardZUp.X * (0.65f + smokeFlux * 0.45f),
            chassisLinearVelZUp.Y * 0.28f - wheelHeadingZUp.Y * treadFlingMps - w.GroundSlipVelocityWorldMps.Y * 0.30f + outwardZUp.Y * (0.65f + smokeFlux * 0.45f),
            wheelLiftMps
        };
        const float velMag = std::sqrt(ejectVelZUp.X * ejectVelZUp.X + ejectVelZUp.Y * ejectVelZUp.Y + ejectVelZUp.Z * ejectVelZUp.Z);
        if (velMag > 14.0f)
        {
            const float invScale = 14.0f / velMag;
            ejectVelZUp.X *= invScale;
            ejectVelZUp.Y *= invScale;
            ejectVelZUp.Z *= invScale;
        }

        SpawnRequest& req = requests[requestCount++];
        req.PositionYUp = WorldZUpToParticleYUp(emitPosZUp);
        req.VelocityYUp = WorldZUpToParticleYUp(ejectVelZUp);
        req.LifetimeSec = Config_.ParticleLifetimeSec * (0.75f + 0.5f * Hash01(i * 7919u + static_cast<uint32_t>(SimClockSeconds_ * 1000.0)));
        req.SizeMeters = ClampF(Config_.ParticleSizeMeters + smokeFlux * 0.09f + fireLevel * 0.16f, 0.08f, 0.72f);
        req.Seed01 = Hash01(i * 104729u + static_cast<uint32_t>(SimClockSeconds_ * 1000.0));
        req.Weight = smokeFlux * Config_.SmokeGain;
    }

    // 4. Idle early-out: 0.00 ms when cold and the tail has cleared. Sleep hides the resident tail without clearing.
    const bool hasEmission = (requestCount > 0u);
    if (hasEmission)
    {
        ActiveTailTimerSec_ = Config_.IdleSleepGraceSec;
    }
    else if (ActiveTailTimerSec_ > 0.0f)
    {
        ActiveTailTimerSec_ = std::max(0.0f, ActiveTailTimerSec_ - dt);
    }
    const bool shouldSleep = Config_.EnableIdleEarlyOut && !hasEmission && (ActiveTailTimerSec_ <= 0.0f);
    if (shouldSleep)
    {
        ++Telemetry_.IdleSkippedTicks;
        Telemetry_.ActiveSmokeWheels = activeSmokeWheels;
        Telemetry_.ActiveFireWheels = activeFireWheels;
        Telemetry_.TotalSmokeFlux = totalSmokeFlux;
        Telemetry_.PeakFireIntensity01 = peakFireIntensity01;
        Telemetry_.ParticlesActive = false;
        Telemetry_.AnchorCentreYUp = AnchorCentreYUp_;
        Telemetry_.ActiveCount = static_cast<uint32_t>(Config_.Capacity - FreeSlots_.size());
        Telemetry_.FreeCount = static_cast<uint32_t>(FreeSlots_.size());
        return;
    }

    // 5. Fixed 30 Hz cadence + presentation-ordinal budget (max one solve per presentation).
    if (Config_.FixedStepHz > 1.0f)
    {
        if (PresentationLimitEnabled_ && PresentationStepUsed_)
        {
            ++Telemetry_.IdleSkippedTicks;
            return;
        }
        StepAccumulatorSec_ += dt;
        const float stepInterval = 1.0f / Config_.FixedStepHz;
        if (StepAccumulatorSec_ < stepInterval)
        {
            ++Telemetry_.IdleSkippedTicks;
            return;
        }
        StepAccumulatorSec_ = 0.0f;
        PresentationStepUsed_ = true;
    }

    // 6. Kill expired puffs first so their slots recycle for this tick's new smoke (never re-simulate the dead).
    KillExpiredPuffs(dt);

    // 7. Spawn new smoke from recycled slots with backpressure (drop excess, never overwrite live puffs).
    // Fractional accumulator: Weight is puffs/sec, dt is seconds. Accumulate across ticks so low rates still spawn.
    for (uint32_t r = 0u; r < requestCount; ++r)
    {
        const SpawnRequest& req = requests[r];
        SpawnAccumulator_[r] += req.Weight * dt;
        const uint32_t spawnN = static_cast<uint32_t>(std::floor(SpawnAccumulator_[r]));
        SpawnAccumulator_[r] -= static_cast<float>(spawnN);
        for (uint32_t s = 0u; s < spawnN; ++s)
        {
            const float jitter = Hash01(static_cast<uint32_t>(Telemetry_.SpawnedCount + s * 131u));
            const std::array<float, 3> pos {
                req.PositionYUp[0] + (jitter - 0.5f) * 0.35f,
                req.PositionYUp[1] + Hash01(static_cast<uint32_t>(Telemetry_.SpawnedCount + s * 137u)) * 0.25f,
                req.PositionYUp[2] + (Hash01(static_cast<uint32_t>(Telemetry_.SpawnedCount + s * 139u)) - 0.5f) * 0.35f
            };
            SpawnPuff(pos, req.VelocityYUp, req.LifetimeSec, req.SizeMeters, jitter);
        }
    }

    // 8. Integrate live puffs, push out of the chassis OBB, and publish telemetry.
    IntegratePuffs(dt);
    ApplyChassisPushOut();
    ++Telemetry_.StepCount;
    ++Telemetry_.TotalDispatches;

    Telemetry_.ActiveSmokeWheels = activeSmokeWheels;
    Telemetry_.ActiveFireWheels = activeFireWheels;
    Telemetry_.TotalSmokeFlux = totalSmokeFlux;
    Telemetry_.PeakFireIntensity01 = peakFireIntensity01;
    Telemetry_.ParticlesActive = (ActiveTailTimerSec_ > 0.0f) || hasEmission;
    Telemetry_.AnchorCentreYUp = AnchorCentreYUp_;
    Telemetry_.ActiveCount = static_cast<uint32_t>(Config_.Capacity - FreeSlots_.size());
    Telemetry_.FreeCount = static_cast<uint32_t>(FreeSlots_.size());
    Telemetry_.AllocatedBytes = QueryAllocatedBytes();
}

} // namespace Frontier::ParticleSpace
