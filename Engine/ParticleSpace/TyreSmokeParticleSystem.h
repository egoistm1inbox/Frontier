/*============================================================================================================================================
                                                    TYRESMOKEPARTICLESYSTEM.H
============================================================================================================================================*/
// 🧩 Bounded rolling tyre-smoke particle pool mirroring FluidVulkanGpuExecutor: fixed VRAM cap, free-list recycle,
//    whole-cell world anchor, idle sleep, 30 Hz cadence, chassis OBB push-out, and G-Buffer depth occlusion.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Mathematics/AxisCoordinates.h"
#include "Engine/SimulationSpace/Fluid/FluidRegionTypes.h"
#include "Engine/SimulationSpace/PhysicsSpace/RigidBodyDynamics.h"
#include "Engine/SimulationSpace/PhysicsSpace/VehicleDynamicsSolver.h"

#include <array>
#include <cstdint>
#include <span>
#include <vector>

namespace Frontier::ParticleSpace
{

//------------------------------------------------------------------------------------------------------------------------
//                                                  CONFIGURATION & TELEMETRY
//------------------------------------------------------------------------------------------------------------------------

struct TyreSmokeParticleConfiguration
{
    uint32_t                Capacity              = 8192u;   // [count] - Hard pool cap; 8192 x 48 B = 384 KiB VRAM ceiling
    float                   CellSizeMeters        = 0.32f;   // [m]     - Rolling-anchor quantum, matches fluid pitch
    float                   FixedStepHz           = 30.0f;   // [Hz]    - Decoupled compute cadence for 60-120+ FPS
    float                   IdleSleepGraceSec     = 12.0f;   // [s]     - Smoke tail drift before 0-ms sleep
    float                   SmokeGain             = 10.50f;  // [1/s]   - Pyrolysis SmokeEmissionRate -> spawn rate
    float                   ParticleLifetimeSec   = 4.50f;   // [s]     - Mean smoke puff lifetime before kill + recycle
    float                   ParticleSizeMeters    = 0.22f;   // [m]     - Base sprite diameter at birth
    float                   ParticleSizeGrowth    = 0.85f;   // [m/s]   - Expansion rate while drifting
    float                   DragPerSec            = 0.55f;   // [1/s]   - Velocity damping
    float                   BuoyancyMps2          = 1.35f;   // [m/s^2] - Hot smoke rise acceleration
    float                   GravityMps2           = 0.35f;   // [m/s^2] - Cool smoke settle acceleration
    float                   VorticityGain         = 2.65f;   // [-]     - Curl confinement strength
    bool                    EnableChassisColliders = true;   // [-]     - OBB push-out so smoke parts around bodywork
    bool                    EnableIdleEarlyOut     = true;   // [-]     - 0.00 ms when cold and tail cleared
    bool                    EnableDepthOcclusion   = true;   // [-]     - Discard sprites behind opaque G-Buffer depth
};

struct TyreSmokeParticleTelemetry
{
    uint32_t ActiveCount          = 0u;     // [count] - Live smoke puffs resident in pool
    uint32_t FreeCount            = 0u;     // [count] - Recycled slots awaiting spawn
    uint32_t ActiveSmokeWheels    = 0u;     // [count] - Wheels currently emitting (0..4)
    uint32_t ActiveFireWheels     = 0u;     // [count] - Wheels currently on fire (0..4)
    uint32_t OccludedCount        = 0u;     // [count] - Sprites discarded by depth test this tick
    uint64_t KilledCount          = 0ull;   // [count] - Lifetime-expired puffs killed + recycled
    uint64_t SpawnedCount         = 0ull;   // [count] - Puffs spawned from free slots
    uint64_t DroppedSpawnCount    = 0ull;   // [count] - Spawns dropped by backpressure (pool full)
    uint64_t RelocationCount      = 0ull;   // [count] - Whole-cell world-anchor shifts performed
    uint64_t StepCount            = 0ull;   // [count] - Completed particle compute ticks
    uint64_t IdleSkippedTicks     = 0ull;   // [count] - Ticks skipped at 0.00 ms via idle early-out
    uint64_t TotalDispatches      = 0ull;   // [count] - Compute dispatches issued
    uint64_t AllocatedBytes       = 0ull;   // [B]     - Pool VRAM footprint (capacity x 48 B)
    float    TotalSmokeFlux       = 0.0f;   // [-]     - Sum of active smoke emission across all 4 tyres
    float    PeakFireIntensity01  = 0.0f;   // [0..1]  - Highest active tyre fire intensity
    bool     ParticlesActive      = false;  // [-]     - True when smoke should be rendered
    std::array<float, 3> AnchorCentreYUp { 0.0f, 2.5f, 0.0f }; // [m] - Rolling world anchor in fluid Y-up
};

//------------------------------------------------------------------------------------------------------------------------
//                                               SMOKE PARTICLE RECORD (48 B)
//------------------------------------------------------------------------------------------------------------------------

/// GPU ABI record for tyre-smoke puffs (48 bytes, 16-byte aligned). Dead puffs carry flags bit0 = 0 and park at y = -1e4.
struct alignas(16) TyreSmokeParticleRecord
{
    std::array<float, 4> PositionAge   { 0.0f, -1.0e4f, 0.0f, 1.0f }; // [m,s] - xyz world position Y-up, w age
    std::array<float, 4> VelocitySeed  { 0.0f, 0.0f, 0.0f, 0.0f };    // [m/s,-] - xyz velocity, w seed [0..1]
    std::array<float, 4> LifeSizeAlpha { 1.0f, 0.2f, 0.0f, 0.0f };    // [s,m,-,-] - lifetime, size, alpha, flags (bit0 alive)
};
static_assert(sizeof(TyreSmokeParticleRecord) == 48u, "TyreSmokeParticleRecord must be 48 bytes for Slang SSBO parity");

//------------------------------------------------------------------------------------------------------------------------
//                                                TYRE SMOKE PARTICLE SYSTEM
//------------------------------------------------------------------------------------------------------------------------

class TyreSmokeParticleSystem
{
public:
    TyreSmokeParticleSystem() = default;
    ~TyreSmokeParticleSystem() = default;

    TyreSmokeParticleSystem(const TyreSmokeParticleSystem&)            = delete;
    TyreSmokeParticleSystem& operator=(const TyreSmokeParticleSystem&) = delete;

    [[nodiscard]] bool Initialize(
        const TyreSmokeParticleConfiguration& config = {},
        const std::array<float, 3>& initialVehiclePosZUp = { 0.0f, 0.0f, 0.0f });

    void Teardown() noexcept;
    void ConfigurePresentationOrdinal(uint64_t Ordinal) noexcept;

    /// Steps bounded tyre smoke from Z-up wheel corners, relocates the world anchor by whole cells, kills expired
    /// puffs into the free-list, and recycles slots for new smoke. Mirrors VehicleTyreFluidCoupling cadence.
    void StepFromVehicleCorners(
        const Mathematics::Axis3D& chassisPosZUp,
        const SimulationSpace::PhysicsSpace::RigidOrientationQuaternion& chassisOrientZUp,
        const Mathematics::Axis3D& chassisLinearVelZUp,
        std::span<const SimulationSpace::PhysicsSpace::WheelCornerReading, 4u> corners,
        float deltaTimeSeconds);

    /// Relocates the rolling world anchor toward `targetYUp` by exact whole-cell increments. Returns true when moved.
    [[nodiscard]] bool RelocateWorldAnchor(
        const std::array<float, 3>& targetYUp,
        const SimulationSpace::Fluid::FluidColliderBox* SolidBox = nullptr) noexcept;

    /// CPU mirror of the depth-occlusion test: true when the particle sits behind opaque scene depth.
    [[nodiscard]] static bool IsOccludedCpu(
        const std::array<float, 3>& particleYUp,
        const std::array<float, 3>& cameraYUp,
        const std::array<float, 3>& cameraForwardYUp,
        float sceneDepthMeters,
        float depthBiasMeters = 0.05f) noexcept;

    [[nodiscard]] bool Ready() const noexcept { return Initialized_; }
    [[nodiscard]] const TyreSmokeParticleConfiguration& InspectConfiguration() const noexcept { return Config_; }
    [[nodiscard]] const TyreSmokeParticleTelemetry& InspectTelemetry() const noexcept { return Telemetry_; }
    [[nodiscard]] std::span<const TyreSmokeParticleRecord> InspectParticles() const noexcept { return Particles_; }
    [[nodiscard]] std::span<const uint32_t> InspectFreeSlots() const noexcept { return FreeSlots_; }
    [[nodiscard]] const std::array<float, 3>& QueryAnchorCentreYUp() const noexcept { return AnchorCentreYUp_; }
    [[nodiscard]] const SimulationSpace::Fluid::FluidColliderBox* InspectChassisBox() const noexcept
    {
        return (ActiveColliderCount_ != 0u) ? &ActiveChassisBox_ : nullptr;
    }
    [[nodiscard]] uint64_t QueryAllocatedBytes() const noexcept
    {
        return static_cast<uint64_t>(Config_.Capacity) * sizeof(TyreSmokeParticleRecord);
    }

    /// Right-handed isometric helpers: Frontier World (Z-up) <-> Particle (Y-up), det = +1, zero mirror.
    [[nodiscard]] static std::array<float, 3> WorldZUpToParticleYUp(const Mathematics::Axis3D& v) noexcept
    {
        return { v.X, v.Z, -v.Y };
    }
    [[nodiscard]] static Mathematics::Axis3D ParticleYUpToWorldZUp(const std::array<float, 3>& v) noexcept
    {
        return { v[0], -v[2], v[1] };
    }

private:
    void SpawnPuff(
        const std::array<float, 3>& positionYUp,
        const std::array<float, 3>& velocityYUp,
        float lifetimeSec,
        float sizeMeters,
        float seed01) noexcept;
    void KillExpiredPuffs(float deltaTimeSeconds) noexcept;
    void IntegratePuffs(float deltaTimeSeconds) noexcept;
    void ApplyChassisPushOut() noexcept;

    TyreSmokeParticleConfiguration                     Config_             {};
    TyreSmokeParticleTelemetry                         Telemetry_          {};
    std::vector<TyreSmokeParticleRecord>               Particles_         {};
    std::vector<uint32_t>                              FreeSlots_         {};
    SimulationSpace::Fluid::FluidColliderBox           ActiveChassisBox_   {};
    uint32_t                                           ActiveColliderCount_ = 0u;
    std::array<float, 3>                               AnchorCentreYUp_    { 0.0f, 2.5f, 0.0f };
    std::array<int32_t, 3>                             AnchorCellOrigin_   { 0, 0, 0 };
    std::array<bool, 4u>                               PrevBlowoutActive_  { false, false, false, false };
    std::array<float, 4u>                              BlowoutBurstTimer_  { 0.0f, 0.0f, 0.0f, 0.0f };
    std::array<bool, 4u>                               WheelSmokeEngaged_  { false, false, false, false };
    std::array<float, 4u>                              WheelSmokeRate_     { 0.0f, 0.0f, 0.0f, 0.0f };
    std::array<float, 4u>                              SpawnAccumulator_   { 0.0f, 0.0f, 0.0f, 0.0f };
    float                                              StepAccumulatorSec_ = 0.0f;
    float                                              ActiveTailTimerSec_ = 0.0f;
    double                                             SimClockSeconds_    = 0.0;
    uint64_t                                           PresentationOrdinal_ = 0u;
    bool                                               PresentationLimitEnabled_ = false;
    bool                                               PresentationStepUsed_ = false;
    bool                                               Initialized_        = false;
};

} // namespace Frontier::ParticleSpace
