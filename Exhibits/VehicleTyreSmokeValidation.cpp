/*============================================================================================================================================
                                                    VEHICLETYRESMOKEVALIDATION.CPP
============================================================================================================================================*/
// 🧩 End-to-end validation harness for Phases 1-5:
//    1) Complete 4-node thermal, Ideal-Gas pressure, pyrolysis smoke, self-sustaining tyre fire & blowout physics
//    2) Budgeted 3D FEM softbody tyres (live PSI, thermal softening, drift sidewall shear, blowout collapse, sleep cache, LOD)
//    3) Infinite world-space rolling fluid grid + SparseTileBank + 0.00 ms idle early-out + 30 Hz cadence
//    4) 4-wheel tyre-to-fluid coupling + moving chassis colliders + automatic Dynamic GI fire light registration (0 static rebakes)
//    5) Volumetric smoke shadow optical depth & fire lighting verification

#include "Engine/Codecs/LosslessPngEncoder.h"
#include "Engine/GeometricRaster/GlobalIllumination/TieredWorldRenderSequence.h"
#include "Engine/Mathematics/CoordinateSpace.h"
#include "Engine/SimulationSpace/Deformable/VehicleTireDeformBridge.h"
#include "Engine/SimulationSpace/Fluid/FluidVolumeRenderer.h"
#include "Engine/SimulationSpace/Fluid/VehicleTyreFluidCoupling.h"
#include "Engine/SimulationSpace/PhysicsSpace/VehicleDynamicsSolver.h"
#include "Engine/SimulationSpace/SimulationViewportOverlayPass.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <cstdio>
#include <iostream>
#include <string_view>
#include <vector>

namespace
{

int gPassed = 0;
int gFailures = 0;

void Check(bool condition, const char* label)
{
    if (!condition)
    {
        std::cerr << "  [FAIL] " << label << "\n";
        ++gFailures;
    }
    else
    {
        ++gPassed;
        std::cout << "  [PASS] " << label << "\n";
    }
}

Frontier::SimulationSpace::PhysicsSpace::WheelCornerReading MakeCorner(
    float posX, float posY, float posZ,
    float treadTempK, float flashTempK, float carcassTempK, float gasTempK,
    float pressurePsi, float smokeRate, float fireFuel, float fireIntensity,
    float slipVelX, float slipVelY, float loadN, float fyN, float omegaRadS, bool blowout)
{
    Frontier::SimulationSpace::PhysicsSpace::WheelCornerReading w {};
    w.InContact                  = true;
    w.ContactPointWorldM         = { posX, posY, posZ };
    w.VerticalLoadNewtons        = loadN;
    w.LateralForceN              = fyN;
    w.LongitudinalForceN         = 1800.0f;
    w.AngularVelocityRadS        = omegaRadS;
    w.TreadTempKelvin            = treadTempK;
    w.FlashTempKelvin            = flashTempK;
    w.CarcassTempKelvin          = carcassTempK;
    w.GasTempKelvin              = gasTempK;
    w.InflationPressurePsi       = pressurePsi;
    w.SmokeEmissionRate          = smokeRate;
    w.FireFuelRate               = fireFuel;
    w.TireFireIntensity01        = fireIntensity;
    w.BlowoutActive              = blowout;
    w.GroundSlipVelocityWorldMps = { slipVelX, slipVelY, 0.0f };
    w.SlipSpeedMps               = std::hypot(slipVelX, slipVelY);
    return w;
}

void VerifySmokeMotionCpu()
{
    using namespace Frontier::SimulationSpace::Fluid;
    using namespace Frontier::SimulationSpace::ForceFields;
    using namespace Frontier::SimulationSpace::PhysicsSpace;
    using Frontier::Mathematics::Axis3D;

    std::cout << "\n[Test 5C] Cold Tyres, Bounded Release, Local Wake\n";
    VehicleTyreFluidCoupling Smoke {};
    VehicleTyreFluidConfiguration Configuration {};
    Configuration.GridCells = { 16u, 12u, 16u };
    Configuration.PressureIterations = 4u;
    Configuration.FixedFluidStepHz = 0.0f;
    Configuration.IdleSleepGraceSec = 0.30f;
    Check(Smoke.Initialize(Configuration), "Smoke regression initialized");
    std::array<WheelCornerReading, 4u> Corners {};
    for (auto& Corner : Corners)
    {
        Corner.InContact = true;
        Corner.VerticalLoadNewtons = 3800.0f;
        Corner.TreadTempKelvin = 328.15f;
        Corner.FlashTempKelvin = 328.15f;
    }
    const RigidOrientationQuaternion Rotation { 0.0f, 0.0f, 0.0f, 1.0f };
    Frontier::GeometricRaster::WorldSceneSpecification Lighting {};
    Axis3D SmokeVelocity {};
    const auto Advance = [&](const uint32_t Ticks, const Axis3D Velocity = Axis3D{})
    {
        for (uint32_t Tick = 0u; Tick < Ticks; ++Tick)
        {
            Smoke.StepFromVehicleCorners({}, Rotation, SmokeVelocity + Velocity, Corners, 1.0f / 60.0f, &Lighting);
        }
    };
    Advance(120u);
    Check(Smoke.InspectTelemetry().FluidStepCount == 0u && Smoke.InspectLastSources().empty(),
          "Two seconds of cold stationary idle produce no sources or solves");
    for (auto& Corner : Corners)
    {
        Corner.SlipSpeedMps = 8.0f;
        Corner.LongitudinalForceN = 4000.0f;
        Corner.SmokeEmissionRate = 1.0f;
    }
    Advance(20u);
    Check(Smoke.InspectTelemetry().FluidStepCount == 0u && Smoke.InspectTelemetry().TotalSmokeFlux == 0.0f,
          "Cold startup slip and a stale smoke reading cannot manufacture smoke");
    for (auto& Corner : Corners)
    {
        Corner.SlipSpeedMps = 0.0f;
        Corner.SmokeEmissionRate = 0.0f;
        Corner.AngularVelocityRadS = 12.0f / 0.34f;
    }
    Advance(30u, { 12.0f, 0.0f, 0.0f });
    Check(Smoke.InspectTelemetry().FluidStepCount == 0u,
          "Ordinary cold rolling does not release smoke even at road speed");
    auto& Rear = Corners[2];
    Rear.ContactPointWorldM = { -1.3f, 0.8f, 0.0f };
    SmokeVelocity = { 10.0f, 3.0f, 0.0f };
    Rear.FlashTempKelvin = 480.0f;
    Rear.SlipSpeedMps = 8.0f;
    Rear.SmokeEmissionRate = 0.8f;
    Advance(1u);
    const float FirstFlux = Smoke.InspectTelemetry().TotalSmokeFlux;
    Check(FirstFlux > 0.0f && FirstFlux < 0.10f, "Initial hot tyre release ramps gently rather than bursting");
    Advance(25u);
    const float FullFlux = Smoke.InspectTelemetry().TotalSmokeFlux;
    Check(FullFlux > FirstFlux && FullFlux < 0.85f, "Sustained burnout reaches a bounded release rate");
    Check(Smoke.InspectTelemetry().ActiveSmokeWheels == 1u && Smoke.InspectTelemetry().ActiveFireWheels == 0u,
          "Only the slipping hot rear tyre smokes; warm rubber does not glow");
    bool RestrainedRelease = true;
    for (const auto& Source : Smoke.InspectLastSources())
    {
        RestrainedRelease = RestrainedRelease && Source.Fuel == 0.0f && Source.RadiusMeters < 0.50f &&
            Source.VelocityMps[1] < 1.6f && Source.Density < 3.0f;
    }
    Check(RestrainedRelease, "Release stays tyre-sized with low lift, bounded density, no fire fuel");
    const auto Forces = Smoke.InspectMotionForces();
    Check(Forces.size() == 6u, "Existing CPU / Slang force route receives three ambient plus three local descriptors");
    if (Forces.size() == 6u)
    {
        const std::array<float, 3> Still {};
        const auto WindAtRest = EvaluateSingleForceModel(Forces[0], {}, Still, 0.0f);
        Check(WindAtRest == Still, "Default ambient air has no invented directional wind");
        bool LocalReach = true;
        for (size_t Index = 3u; Index < Forces.size(); ++Index)
        {
            const auto Distant = EvaluateSingleForceModel(Forces[Index], { 100.0f, 2.0f, 100.0f }, Still, 0.0f);
            LocalReach = LocalReach && Distant == Still;
        }
        Check(LocalReach, "The moving wake exerts exactly zero force on distant old smoke");
        std::array<float, 3> AboveLeft { Forces[3].PositionRadius[0], Forces[3].PositionRadius[1] + 0.5f,
                                        Forces[3].PositionRadius[2] };
        std::array<float, 3> AboveRight { Forces[4].PositionRadius[0], Forces[4].PositionRadius[1] + 0.5f,
                                         Forces[4].PositionRadius[2] };
        const auto Left = EvaluateSingleForceModel(Forces[3], AboveLeft, Still, 0.0f);
        const auto Right = EvaluateSingleForceModel(Forces[4], AboveRight, Still, 0.0f);
        Check(Left[2] * Right[2] < 0.0f, "Rear wake circulation has opposite signs on the two sides");
        const float PreviousWakeX = Forces[3].PositionRadius[0];
        const std::array<ForceModelGpuRecord, 3u> Ambient { Forces[0], Forces[1], Forces[2] };
        Smoke.StepFromVehicleCorners({ 3.0f, 2.0f, 0.0f }, Rotation, {}, Corners, 1.0f / 60.0f);
        const auto Moved = Smoke.InspectMotionForces();
        Check(Moved.size() == 6u && std::memcmp(Ambient.data(), Moved.data(), sizeof(Ambient)) == 0,
              "Chassis translation leaves ambient descriptors fixed in world coordinates");
        Check(Moved.size() == 6u && std::fabs(Moved[3].PositionRadius[0] - PreviousWakeX - 3.0f) < 1.0e-5f,
              "Only the local wake follows chassis translation");
    }
    Smoke.ConfigureSmokeMotionEnabled(false);
    Advance(1u);
    Check(Smoke.InspectMotionForces().empty(), "Motion-off comparison removes all new force descriptors");
    Smoke.ConfigureSmokeMotionEnabled(true);
    SmokeVelocity = {};
    Rear.SmokeEmissionRate = 0.0f;
    Rear.SlipSpeedMps = 0.0f;
    Rear.LongitudinalForceN = 0.0f;
    Rear.FlashTempKelvin = 328.15f;
    Advance(100u);
    Check(!Smoke.InspectTelemetry().FluidActive && Smoke.InspectLastSources().empty(),
          "Stopping release drains the short tail rather than creating endless new smoke");
    const auto SleepingTicks = Smoke.InspectTelemetry().FluidStepCount;
    Advance(30u);
    Check(Smoke.InspectTelemetry().FluidStepCount == SleepingTicks,
          "Stationary air forces cannot keep a cold vehicle's solver awake");
    // Native stopped-car telemetry exposed residual physical fire + 0.42 m/s numerical slip.
    // These readings must not restart smoke after the residual volume has gone to sleep.
    Rear.FlashTempKelvin = 523.149f;
    Rear.TreadTempKelvin = 442.919f;
    Rear.SlipSpeedMps = 0.422429f;
    Rear.LongitudinalForceN = 4000.0f;
    Rear.SmokeEmissionRate = 0.62f;
    Rear.TireFireIntensity01 = 0.65f;
    Rear.FireFuelRate = 0.65f;
    Advance(100u);
    Check(Smoke.InspectLastSources().empty() && Smoke.InspectTelemetry().TotalSmokeFlux == 0.0f &&
          Smoke.InspectTelemetry().FluidStepCount == SleepingTicks && Lighting.PointLights.empty(),
          "Actual hot stopped-car readings cannot restart smoke or orange lighting from residual physical fire");
    Rear.SlipSpeedMps = 0.0f;
    Rear.TireFireIntensity01 = 0.0f;
    Rear.FireFuelRate = 0.0f;
    Check(Smoke.Initialize(Configuration), "Fire confirmation regression reinitialized");
    Rear.TreadTempKelvin = 650.0f;
    Advance(1u);
    Check(Lighting.PointLights.empty(), "Hot non-burning rubber creates no orange point lights");
    Rear.TireFireIntensity01 = 0.9f;
    Rear.FireFuelRate = 1.0f;
    Rear.TreadTempKelvin = 650.0f;
    Rear.FlashTempKelvin = 680.0f;
    Advance(30u);
    bool NoEarlyFuel = Smoke.InspectTelemetry().ActiveFireWheels == 0u;
    for (const auto& Source : Smoke.InspectLastSources()) NoEarlyFuel = NoEarlyFuel && Source.Fuel == 0.0f;
    Check(NoEarlyFuel && Lighting.PointLights.empty(),
          "A brief hot flash cannot instantly ignite flame sources or orange point lights");
    Advance(100u);
    Check(Smoke.InspectTelemetry().ActiveFireWheels == 1u,
          "Sustained genuinely hot bulk rubber can still produce tyre fire");
}

void VerifyChassisObstructionCpu()
{
    using namespace Frontier::SimulationSpace::Fluid;
    using namespace Frontier::SimulationSpace::PhysicsSpace;
    using Frontier::Mathematics::Axis3D;

    std::cout << "\n[Test 5B] Moving Chassis Oriented-Box Obstruction\n";
    const auto OrientationYUp = RigidBodyDynamics::NormalizeQuaternion({ 0.12f, 0.18f, 0.31f, 0.92f });
    const auto OrientationZUp = RigidBodyDynamics::NormalizeQuaternion(
        { OrientationYUp.X, -OrientationYUp.Z, OrientationYUp.Y, OrientationYUp.W });
    bool QuaternionBasisParity = true;
    for (const Axis3D LocalYUp : { Axis3D{ 1.0f, 0.0f, 0.0f }, Axis3D{ 0.0f, 1.0f, 0.0f }, Axis3D{ 0.0f, 0.0f, 1.0f } })
    {
        const auto ExpectedZUp = Frontier::Mathematics::ConvertVectorBetweenBases(
            RigidBodyDynamics::RotateByQuaternion(OrientationYUp, LocalYUp),
            Frontier::Mathematics::WorldCoordinateBasis::RightHandedYUp,
            Frontier::Mathematics::WorldCoordinateBasis::RightHandedZUp);
        const auto ActualZUp = RigidBodyDynamics::RotateByQuaternion(OrientationZUp,
            Frontier::Mathematics::ConvertVectorBetweenBases(LocalYUp,
                Frontier::Mathematics::WorldCoordinateBasis::RightHandedYUp,
                Frontier::Mathematics::WorldCoordinateBasis::RightHandedZUp));
        QuaternionBasisParity = QuaternionBasisParity &&
            std::fabs(ExpectedZUp.X - ActualZUp.X) < 1.0e-5f &&
            std::fabs(ExpectedZUp.Y - ActualZUp.Y) < 1.0e-5f &&
            std::fabs(ExpectedZUp.Z - ActualZUp.Z) < 1.0e-5f;
    }
    Check(QuaternionBasisParity, "Full Jolt quaternion conversion matches vector basis conversion on all three axes");
    VehicleTyreFluidCoupling Coupling {};
    VehicleTyreFluidConfiguration Configuration {};
    Configuration.GridCells = { 12u, 8u, 12u };
    Check(Coupling.Initialize(Configuration), "Chassis obstruction validation initialized");
    const auto Rotation = RigidBodyDynamics::NormalizeQuaternion({ 0.12f, 0.18f, 0.31f, 0.92f });
    const Axis3D ChassisPosition { 10.0f, -7.0f, 1.0f };
    const std::array<WheelCornerReading, 4> ColdCorners {};
    Coupling.StepFromVehicleCorners(ChassisPosition, Rotation, {}, ColdCorners, 1.0f / 60.0f);
    const auto* ChassisBox = Coupling.InspectChassisBox();
    Check(ChassisBox != nullptr && Coupling.InspectTelemetry().ActiveColliderCount == 1u,
          "The chassis uses an OBB rather than an overlapping sphere chain");
    if (ChassisBox == nullptr) return;

    SparseTileBank Coordinates {};
    Coordinates.ConfigureFixed({ 24u, 16u, 24u }, 0.20f, { 0.0f, 1.5f, 0.0f });
    const auto PackedBox = Coordinates.BuildVolumeUniforms(FluidBoundaryOrdinal::InfiniteFloor, {}, ChassisBox);
    Check(PackedBox.LookupOriginCount[3] == FluidBoxColliderEncoding && sizeof(PackedBox) == 160u,
          "One oriented box occupies the existing 160-byte volume uniform layout");
    bool AxisQueriesCorrect = true;
    for (size_t Axis = 0u; Axis < 3u; ++Axis)
    {
        for (float Direction : { -1.0f, 1.0f })
        {
            auto Interior = ChassisBox->CentreMeters;
            auto Exterior = Interior;
            for (size_t Component = 0u; Component < 3u; ++Component)
            {
                Interior[Component] += ChassisBox->Axes[Axis][Component] * ChassisBox->HalfExtentMeters[Axis] * Direction * 0.9f;
                Exterior[Component] += ChassisBox->Axes[Axis][Component] * ChassisBox->HalfExtentMeters[Axis] * Direction * 1.1f;
            }
            AxisQueriesCorrect = AxisQueriesCorrect && IsSolidAtFluidWorld(PackedBox, Interior) && !IsSolidAtFluidWorld(PackedBox, Exterior);
        }
    }
    Check(AxisQueriesCorrect, "All six OBB faces respect the chassis pitch, roll and yaw in Y-up coordinates");
    const auto PreviousCentre = ChassisBox->CentreMeters;
    Coupling.StepFromVehicleCorners(ChassisPosition + Axis3D{ 20.0f, 0.0f, 0.0f }, Rotation, {}, ColdCorners, 1.0f / 60.0f);
    const auto MovedBox = Coordinates.BuildVolumeUniforms(FluidBoundaryOrdinal::InfiniteFloor, {}, Coupling.InspectChassisBox());
    Check(IsSolidAtFluidWorld(MovedBox, Coupling.InspectChassisBox()->CentreMeters) && !IsSolidAtFluidWorld(MovedBox, PreviousCentre),
          "Translation moves the obstruction without leaving a solid trail");

    FluidColliderBox TransportBox = *Coupling.InspectChassisBox();
    TransportBox.CentreMeters = { 0.0f, 1.0f, 0.0f };
    TransportBox.HalfExtentMeters = { 0.65f, 0.28f, 0.45f };
    FluidCpuSimulationState Simulation {};
    Simulation.InitializeFixed({ 24u, 16u, 24u }, 0.20f, { 0.0f, 1.5f, 0.0f });
    FluidReleaseSourceParameters Source {};
    Source.PositionMeters = TransportBox.CentreMeters;
    Source.RadiusMeters = 1.5f;
    Source.Density = 3.0f;
    Source.Temperature = 0.5f;
    Source.Fuel = 0.0f;
    const std::array<FluidReleaseSourceParameters, 1> Sources { Source };
    FluidStepSettings Settings {};
    Settings.Boundary = FluidBoundaryOrdinal::InfiniteFloor;
    Settings.Advection = FluidAdvectionOrdinal::MacCormack;
    Settings.PressureIterations = 12u;
    for (uint32_t Tick = 0u; Tick < 3u; ++Tick)
    {
        StepFluidSimulationCpu(Simulation, Settings, Sources, {}, {}, 1.0f / 30.0f, &TransportBox);
    }
    const auto Volume = Simulation.TileBank.BuildVolumeUniforms(Settings.Boundary, {}, &TransportBox);
    uint32_t SolidCells = 0u;
    uint32_t OccupiedFluidCells = 0u;
    bool SolidFieldsZero = true;
    for (uint32_t Z = 0u; Z < Simulation.State.Depth; ++Z)
    {
        for (uint32_t Y = 0u; Y < Simulation.State.Height; ++Y)
        {
            for (uint32_t X = 0u; X < Simulation.State.Width; ++X)
            {
                const auto Index = Simulation.State.LinearIndex(X, Y, Z);
                if (IsSolidAtFluidCell(Volume, { static_cast<int32_t>(X), static_cast<int32_t>(Y), static_cast<int32_t>(Z) }))
                {
                    ++SolidCells;
                    SolidFieldsZero = SolidFieldsZero && Simulation.State.Cells[Index] == std::array<float, 4>{} &&
                        Simulation.Velocity.Cells[Index] == std::array<float, 4>{};
                }
                else if (Simulation.State.Cells[Index][0] > 0.01f)
                {
                    ++OccupiedFluidCells;
                }
            }
        }
    }
    Check(SolidCells > 20u && SolidFieldsZero, "Injection, transport, thermodynamics and projection keep OBB cells empty and motionless");
    Check(OccupiedFluidCells > 100u, "Smoke remains in the fluid cells around the OBB");

    FluidVulkanGpuExecutor RollingSolver {};
    FluidCpuSimulationState RollingVolume {};
    const std::array<float, 3> InitialCentre { 0.07f, 1.50f, 0.11f };
    Check(RollingSolver.Initialize({ 16u, 8u, 16u }, 0.32f, InitialCentre), "Offset-centre rolling-window regression initialized");
    RollingVolume.InitializeFixed({ 16u, 8u, 16u }, 0.32f, InitialCentre);
    RollingVolume.State.Cells[RollingVolume.State.LinearIndex(8, 4, 8)] = { 3.0f, 0.0f, 0.0f, 0.0f };
    RollingVolume.Pressure.Cells[RollingVolume.Pressure.LinearIndex(8, 4, 8)] = { 2.0f, 0.0f, 0.0f, 0.0f };
    Check(RollingSolver.RelocateWorldGrid(RollingVolume, { 0.61f, 1.50f, 0.11f }, Settings.Boundary, {}),
          "A sub-two-cell target displacement queues exactly one whole-cell translation");
    Check(RollingVolume.TileBank.QueryGridCentre() == RollingSolver.QueryCentreMeters() &&
          std::fabs(RollingSolver.QueryCentreMeters()[0] - 0.39f) < 1.0e-5f &&
          RollingVolume.State.Cells[RollingVolume.State.LinearIndex(7, 4, 8)][0] == 3.0f &&
          RollingVolume.Pressure.Cells[RollingVolume.Pressure.LinearIndex(7, 4, 8)][0] == 2.0f,
          "CPU relocation preserves the executor's initial offset and exact integer shift for scalar and pressure fields");
    Check(RollingSolver.RelocateWorldGrid(RollingVolume, { 10000.0f, 1.50f, 0.11f }, Settings.Boundary, {}),
          "A distant teleport clears the rolling volume");
    Check(std::all_of(RollingVolume.State.Cells.begin(), RollingVolume.State.Cells.end(), [](const auto& Cell) { return Cell[0] == 0.0f; }),
          "A whole-window teleport cannot wrap stale density onto the new vehicle position");

    FluidVulkanGpuExecutor SleepingSolver {};
    FluidCpuSimulationState SleepingVolume {};
    Check(SleepingSolver.Initialize({ 8u, 8u, 8u }, 0.20f, { 0.0f, 0.8f, 0.0f }), "Idle restart regression initialized");
    SleepingVolume.InitializeFixed({ 8u, 8u, 8u }, 0.20f, { 0.0f, 0.8f, 0.0f });
    SleepingSolver.SetIdleEarlyOutEnabled(true, 0.5f);
    FluidReleaseSourceParameters SleepSource {};
    SleepSource.PositionMeters = { 0.0f, 0.7f, 0.0f };
    SleepSource.Density = 8.0f;
    SleepSource.Temperature = 0.5f;
    SleepSource.Fuel = 0.0f;
    std::array<FluidReleaseSourceParameters, 1> SleepSources { SleepSource };
    SleepingSolver.ExecuteStep(SleepingVolume, Settings, SleepSources, {}, {}, 1.0f / 30.0f);
    for (uint32_t Tick = 0u; Tick < 20u; ++Tick) SleepingSolver.ExecuteStep(SleepingVolume, Settings, {}, {}, {}, 0.05f);
    Check(!SleepingSolver.InspectTelemetry().HasActiveFluid &&
          std::any_of(SleepingVolume.State.Cells.begin(), SleepingVolume.State.Cells.end(), [](const auto& Cell) { return Cell[0] > 0.001f; }),
          "Sleep hides a still-resident tail without paying to clear the volume on idle ticks");
    SleepSources[0].Density = 0.0f;
    SleepingSolver.ExecuteStep(SleepingVolume, Settings, SleepSources, {}, {}, 1.0f / 30.0f);
    Check(std::all_of(SleepingVolume.State.Cells.begin(), SleepingVolume.State.Cells.end(), [](const auto& Cell) { return Cell[0] == 0.0f; }),
          "The first wake solve clears expired smoke before injecting new heat");

    const std::array<FluidColliderSphere, 1> Spheres { FluidColliderSphere{ { 0.0f, 1.0f, 0.0f }, 0.5f } };
    const auto SphereVolume = Coordinates.BuildVolumeUniforms(Settings.Boundary, Spheres);
    Check(SphereVolume.LookupOriginCount[3] == 1 && IsSolidAtFluidWorld(SphereVolume, Spheres[0].CentreMeters) &&
          !IsSolidAtFluidWorld(SphereVolume, { 0.6f, 1.0f, 0.0f }), "Existing sphere-only fluid presets retain their encoding");
    Configuration.EnableChassisColliders = false;
    Check(Coupling.Initialize(Configuration), "Optional chassis obstruction validation reinitialized");
    Coupling.StepFromVehicleCorners({}, Rotation, {}, ColdCorners, 1.0f / 60.0f);
    Check(Coupling.InspectChassisBox() == nullptr && Coupling.InspectTelemetry().ActiveColliderCount == 0u,
          "Disabling chassis obstruction removes the OBB");

    constexpr uint32_t Width = 240u;
    constexpr uint32_t Height = 160u;
    const auto Camera = BuildFluidPerspectiveCamera({ 4.0f, 3.0f, 5.0f }, { 0.0f, 1.0f, 0.0f }, 0.7f, Width, Height);
    FluidVolumeRenderSettings Optics {};
    Optics.Steps = 40;
    Optics.ShadowSteps = 4;
    Optics.DensityScale = 0.08f;
    Optics.Absorption = 1.2f;
    const auto Uniforms = BuildFluidVolumeRaymarchUniforms(Volume, Optics, Camera, false);
    std::vector<uint8_t> Pixels(Width * Height * 4u, 255u);
    for (uint32_t Y = 0u; Y < Height; ++Y)
    {
        for (uint32_t X = 0u; X < Width; ++X)
        {
            const auto Rgba = RenderFluidVolumePixelCpu(Uniforms, Simulation.State, Simulation.Pressure,
                static_cast<float>(X) + 0.5f, static_cast<float>(Y) + 0.5f);
            for (size_t Channel = 0u; Channel < 3u; ++Channel)
            {
                Pixels[(static_cast<size_t>(Y) * Width + X) * 4u + Channel] =
                    static_cast<uint8_t>(std::clamp(Rgba[Channel], 0.0f, 1.0f) * 255.0f + 0.5f);
            }
        }
    }
    Check(Frontier::Codecs::WriteLosslessRgba8PngFile("Exhibits/Images/VehicleTyreFluid/ChassisObstruction.png", Width, Height, Pixels),
          "CPU oriented-box renderer diagnostic PNG written (not an AutoSpace car capture)");
}

#if FRONTIER_FLUID_HAS_VULKAN && FRONTIER_SIM_OVERLAY_HAS_VULKAN
[[nodiscard]] float DecodeNativeHalf(const uint16_t Word) noexcept
{
    const uint32_t Exponent = (Word >> 10u) & 31u;
    const uint32_t Mantissa = Word & 1023u;
    const float Magnitude = Exponent == 0u ? std::ldexp(static_cast<float>(Mantissa), -24)
        : std::ldexp(static_cast<float>(Mantissa + 1024u), static_cast<int>(Exponent) - 25);
    return (Word & 0x8000u) != 0u ? -Magnitude : Magnitude;
}

bool ReadNativeFluidWords(
    Frontier::GeometricRaster::VulkanInterchange& Device,
    const Frontier::GeometricRaster::DeviceImageResource& Image,
    std::vector<uint16_t>& Words)
{
    Words.clear();
    const size_t WordCount = static_cast<size_t>(Image.WidthPx) * Image.HeightPx * Image.DepthPx * 4u;
    auto Staging = Device.AllocateBuffer(WordCount * sizeof(uint16_t), VK_BUFFER_USAGE_TRANSFER_DST_BIT,
        VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT);
    if (Staging.HostAddress == nullptr)
    {
        if (Staging.BufferHandle != VK_NULL_HANDLE) Device.ReleaseBuffer(Staging);
        return false;
    }
    VkCommandBuffer Commands = Device.BeginSingleTimeCommands();
    if (Commands == VK_NULL_HANDLE)
    {
        Device.ReleaseBuffer(Staging);
        return false;
    }
    VkImageMemoryBarrier Transfer { VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER };
    Transfer.srcAccessMask = VK_ACCESS_SHADER_WRITE_BIT | VK_ACCESS_SHADER_READ_BIT;
    Transfer.dstAccessMask = VK_ACCESS_TRANSFER_READ_BIT;
    Transfer.oldLayout = VK_IMAGE_LAYOUT_GENERAL;
    Transfer.newLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
    Transfer.srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
    Transfer.dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
    Transfer.image = Image.ImageHandle;
    Transfer.subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0u, 1u, 0u, 1u };
    vkCmdPipelineBarrier(Commands, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT, VK_PIPELINE_STAGE_TRANSFER_BIT,
        0u, 0u, nullptr, 0u, nullptr, 1u, &Transfer);
    VkBufferImageCopy Copy {};
    Copy.imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0u, 0u, 1u };
    Copy.imageExtent = { Image.WidthPx, Image.HeightPx, Image.DepthPx };
    vkCmdCopyImageToBuffer(Commands, Image.ImageHandle, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, Staging.BufferHandle, 1u, &Copy);
    Transfer.srcAccessMask = VK_ACCESS_TRANSFER_READ_BIT;
    Transfer.dstAccessMask = VK_ACCESS_SHADER_READ_BIT | VK_ACCESS_SHADER_WRITE_BIT;
    Transfer.oldLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
    Transfer.newLayout = VK_IMAGE_LAYOUT_GENERAL;
    vkCmdPipelineBarrier(Commands, VK_PIPELINE_STAGE_TRANSFER_BIT, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT | VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT,
        0u, 0u, nullptr, 0u, nullptr, 1u, &Transfer);
    const uint64_t Signal = Device.DispatchCommandBufferAsync(Commands);
    const bool Completed = Signal != 0u && Device.AwaitTimelineTick(Signal);
    if (Completed)
    {
        Words.resize(WordCount);
        std::memcpy(Words.data(), Staging.HostAddress, WordCount * sizeof(uint16_t));
    }
    Device.FreeCommandBuffer(Commands);
    Device.ReleaseBuffer(Staging);
    return Completed;
}

void VerifyNativeFluidOcclusion(
    const std::filesystem::path& ShaderDirectory, const std::filesystem::path& CaptureDirectory = {})
{
    using namespace Frontier::GeometricRaster;
    using namespace Frontier::SimulationSpace;
    using namespace Frontier::SimulationSpace::Fluid;

    std::cout << "\n[Test 6] Native Vulkan Half-Resolution Fluid Depth Occlusion\n";
    VulkanInterchange Device {};
    std::string Diagnostic;
    const bool DeviceReady = Device.InitializeInterchange(".", &Diagnostic);
    Check(DeviceReady, "Vulkan interchange initialized for native optical verification");
    if (!DeviceReady)
    {
        std::cerr << Diagnostic << "\n";
        return;
    }

    // A uniform source makes the exact centre velocity predictable: (dt*10) * dissipation.
    // The former Vulkan route skipped this self-advection/damping entirely.
    FluidVulkanGpuExecutor VelocityTransport {};
    Check(VelocityTransport.AttachVulkanInterchange(&Device) &&
          VelocityTransport.Initialize({ 12u, 12u, 12u }, 0.25f, { 0.0f, 2.0f, 0.0f }, ShaderDirectory),
          "Native velocity-transport regression initialized");
    FluidStepSettings VelocitySettings {};
    VelocitySettings.Boundary = FluidBoundaryOrdinal::OpenAll;
    VelocitySettings.Advection = FluidAdvectionOrdinal::MacCormack;
    VelocitySettings.VelocityDissipation = 0.5f;
    VelocitySettings.Buoyancy = VelocitySettings.Gravity = VelocitySettings.Expansion = VelocitySettings.Vorticity = 0.0f;
    VelocitySettings.PressureIterations = 4u;
    FluidReleaseSourceParameters UniformSource {};
    UniformSource.PositionMeters = { 0.0f, 2.0f, 0.0f };
    UniformSource.RadiusMeters = 10.0f;
    UniformSource.VelocityMps = { 1.0f, 0.0f, 0.0f };
    UniformSource.Density = UniformSource.Temperature = UniformSource.Fuel = UniformSource.Jitter = 0.0f;
    FluidCpuSimulationState NoVelocityFallback {};
    VelocityTransport.ExecuteStep(NoVelocityFallback, VelocitySettings, std::span(&UniformSource, 1u), {}, {}, 1.0f / 30.0f);
    (void)Device.AwaitTimelineTick(VelocityTransport.InspectVolumeGpuFeed().LastSubmittedTimeline);
    std::vector<uint16_t> TransportVelocityWords;
    const bool TransportVelocityRead = ReadNativeFluidWords(Device, VelocityTransport.InspectActiveVelocityImage(), TransportVelocityWords);
    const size_t CentreWord = ((6u * 12u + 6u) * 12u + 6u) * 4u;
    float CentreVelocity = 0.0f;
    if (TransportVelocityRead && CentreWord < TransportVelocityWords.size())
    {
        CentreVelocity = DecodeNativeHalf(TransportVelocityWords[CentreWord]);
    }
    Check(TransportVelocityRead && std::fabs(CentreVelocity - 1.0f / 6.0f) < 0.005f,
          "Native velocity is self-advected and damped before scalar transport, not left as stationary stamped momentum");
    Check(NoVelocityFallback.State.Cells.empty(), "Velocity transport proof uses GPU readback, not CPU simulation");
    VelocityTransport.Teardown();

    // Exercise the same descriptors sent by AutoSpace through native Vulkan, not only the CPU sampler.
    VehicleTyreFluidCoupling MotionDescriptorProducer {};
    VehicleTyreFluidConfiguration MotionConfiguration {};
    MotionConfiguration.GridCells = { 12u, 8u, 12u };
    MotionConfiguration.FixedFluidStepHz = 0.0f;
    MotionConfiguration.PressureIterations = 4u;
    Check(MotionDescriptorProducer.Initialize(MotionConfiguration), "Native motion descriptors initialized");
    std::array<PhysicsSpace::WheelCornerReading, 4u> MotionCorners {};
    MotionCorners[2].InContact = true;
    MotionCorners[2].VerticalLoadNewtons = 3800.0f;
    MotionCorners[2].FlashTempKelvin = 480.0f;
    MotionCorners[2].SmokeEmissionRate = 0.8f;
    MotionCorners[2].SlipSpeedMps = 8.0f;
    MotionDescriptorProducer.StepFromVehicleCorners({}, { 0.0f, 0.0f, 0.0f, 1.0f }, { 10.0f, 3.0f, 0.0f }, MotionCorners, 1.0f / 30.0f);
    const auto MotionDescriptors = MotionDescriptorProducer.InspectMotionForces();
    Check(MotionDescriptors.size() == 6u, "Native verification uses the six production smoke-motion descriptors");
    std::array<std::vector<uint16_t>, 2u> NativeMotionVelocity {};
    for (uint32_t Mode = 0u; Mode < 2u; ++Mode)
    {
        FluidVulkanGpuExecutor MotionSolver {};
        Check(MotionSolver.AttachVulkanInterchange(&Device) &&
              MotionSolver.Initialize({ 16u, 12u, 16u }, 0.20f, { 0.0f, 1.0f, 0.0f }, ShaderDirectory),
              "Native motion comparison initialized");
        Check(MotionSolver.InspectTelemetry().Route == FluidExecutionRoute::VulkanComputeGpu,
              "Motion comparison never silently substitutes CPU simulation");
        FluidStepSettings MotionSettings {};
        MotionSettings.Boundary = FluidBoundaryOrdinal::InfiniteFloor;
        MotionSettings.PressureIterations = 4u;
        FluidCpuSimulationState Unused {};
        std::array<FluidReleaseSourceParameters, 1u> MotionSources {};
        MotionSources[0].PositionMeters = { -0.9f, 0.45f, 0.0f };
        MotionSources[0].Density = 1.0f;
        MotionSources[0].Temperature = 0.3f;
        for (uint32_t Tick = 0u; Tick < 8u; ++Tick)
        {
            MotionSolver.ExecuteStep(Unused, MotionSettings, MotionSources,
                Mode == 0u ? std::span<const ForceFields::ForceModelGpuRecord>{} : MotionDescriptors,
                {}, 1.0f / 30.0f);
        }
        (void)Device.AwaitTimelineTick(MotionSolver.InspectVolumeGpuFeed().LastSubmittedTimeline);
        Check(ReadNativeFluidWords(Device, MotionSolver.InspectActiveVelocityImage(), NativeMotionVelocity[Mode]),
              "Native motion-comparison velocity read back");
        Check(Unused.State.Cells.empty(), "Motion comparison does not allocate a CPU substitute volume");
    }
    Check(!NativeMotionVelocity[0].empty() && NativeMotionVelocity[0] != NativeMotionVelocity[1],
          "Production force descriptors change actual GPU velocity after retired descriptor slots are reused");

    VehicleTyreFluidCoupling Airborne {};
    VehicleTyreFluidConfiguration FlightConfiguration {};
    FlightConfiguration.GridCells = { 32u, 36u, 32u };
    FlightConfiguration.FixedFluidStepHz = 0.0f;
    FlightConfiguration.PressureIterations = 4u;
    FlightConfiguration.FireConfirmationSec = 0.0f;
    Check(Airborne.AttachVulkanInterchange(&Device) && Airborne.Initialize(FlightConfiguration, {}, ShaderDirectory),
          "Native flight coupling initialized on the production Vulkan executor");
    std::array<PhysicsSpace::WheelCornerReading, 4u> FlightCorners {};
    FlightCorners[2].WheelHubLocalMeters = { -1.3f, 0.8f, 0.0f };
    FlightCorners[2].TreadTempKelvin = 650.0f;
    FlightCorners[2].TireFireIntensity01 = 0.8f;
    FlightCorners[2].FireFuelRate = 0.5f;
    bool NativeFlightValid = true;
    for (uint32_t Pose = 0u; Pose < 5u; ++Pose)
    {
        const float Angle = static_cast<float>(Pose) * 1.57079633f;
        const float Altitude = 30.0f + static_cast<float>(Pose) * 25.0f;
        Airborne.StepFromVehicleCorners({ 0.0f, 0.0f, Altitude },
            { 0.0f, std::sin(Angle * 0.5f), 0.0f, std::cos(Angle * 0.5f) }, {}, FlightCorners, 1.0f / 30.0f);
        const auto AirFeed = Airborne.InspectVolumeGpuFeed();
        (void)Device.AwaitTimelineTick(AirFeed.LastSubmittedTimeline);
        std::vector<uint16_t> Words;
        const bool Read = ReadNativeFluidWords(Device, Airborne.InspectExecutor().InspectActiveStateImage(), Words);
        bool DensityPresent = false;
        for (size_t Word = 0u; Word < Words.size(); Word += 4u)
            DensityPresent = DensityPresent || ((Words[Word] & 0x7fffu) != 0u);
        NativeFlightValid = NativeFlightValid && Read && DensityPresent && AirFeed.GpuResident &&
            AirFeed.CentreMeters[1] > Altitude - 0.5f && AirFeed.CentreMeters[1] < Altitude + 0.5f;
    }
    Check(NativeFlightValid, "Actual GPU scalar readbacks contain airborne fire through a full flip from 30 to 130 metres altitude");
    Check(Airborne.InspectHeadlessState().State.Cells.empty(), "Native flight proof never substitutes a CPU volume");
    Airborne.Teardown();

    FluidVulkanGpuExecutor Solver {};
    Check(Solver.AttachVulkanInterchange(&Device), "Native verification uses the existing Frontier solver");
    Check(Solver.Initialize({ 32u, 16u, 32u }, 0.20f, { 0.0f, 1.5f, 0.0f }, ShaderDirectory), "Native fluid grid initialized");
    if (Solver.InspectTelemetry().Route != FluidExecutionRoute::VulkanComputeGpu)
    {
        Check(false, "Native verification must never silently fall back to CPU simulation");
        return;
    }
    FluidCpuSimulationState UnusedCpuFallback {};
    FluidStepSettings Settings {};
    Settings.Boundary = FluidBoundaryOrdinal::InfiniteFloor;
    Settings.PressureIterations = 12u;
    Settings.Vorticity = 2.0f;
    Settings.FireThreshold = 1.15f;
    Settings.FireSoftness = 2.65f;
    std::array<FluidReleaseSourceParameters, 2u> Sources {};
    Sources[0].PositionMeters = { -0.8f, 0.45f, 0.0f };
    Sources[0].VelocityMps = { 0.0f, 1.6f, 0.0f };
    Sources[0].RadiusMeters = 0.55f;
    Sources[0].Density = 10.0f;
    Sources[0].Temperature = 0.70f;
    Sources[0].Fuel = 0.0f;
    Sources[1] = Sources[0];
    Sources[1].Shape = ReleaseSourceShapeOrdinal::SpherePair;
    Sources[1].PositionMeters = { 0.80f, 0.45f, 0.0f };
    Sources[1].Orientation = { 0.22f, 0.0f, 0.0f };
    Sources[1].RadiusMeters = 0.35f;
    Sources[1].Temperature = 8.0f;
    Sources[1].Fuel = 4.0f;
    Solver.SetSunLightParameters({ 0.45f, 0.80f, 0.38f }, 1.15f, 1.35f);
    for (uint32_t Tick = 0u; Tick < 40u; ++Tick)
    {
        Solver.ExecuteStep(UnusedCpuFallback, Settings, Sources, {}, {}, 1.0f / 30.0f);
    }
    const auto Feed = Solver.InspectVolumeGpuFeed();
    Check(Feed.GpuResident && Feed.StateViewHandle != 0u && Feed.SunLightViewHandle != 0u && Feed.CoverageBufferHandle != 0u,
          "State, pre-integrated sunlight and active bounds are native GPU resources");
    Check(UnusedCpuFallback.State.Cells.empty(), "The Vulkan solve never allocates or runs the CPU volume");
    Check(Solver.InspectTelemetry().CompletedTicks == 40u && Solver.InspectTelemetry().TotalDispatches > 800u,
          "Repeated solves wrap retired descriptor slots across hundreds of compute dispatches");
    (void)Device.AwaitTimelineTick(Feed.LastSubmittedTimeline);

    SimulationViewportOverlayPass Optics {};
    const bool OpticsReady = Optics.InitializeOverlay(&Device, ShaderDirectory);
    Check(OpticsReady && Optics.QueryFluidComputeReady(), "The half-resolution march and HDR stack are native Vulkan compute programs");
    if (!OpticsReady || !Optics.QueryFluidComputeReady()) return;

    constexpr uint32_t Width = 321u;
    constexpr uint32_t Height = 181u;
    std::vector<uint8_t> WorldPixels(Width * Height * 4u, 255u);
    std::vector<std::array<float, 4>> Positions(Width * Height);
    const auto ObstructedPixel = [](uint32_t X, uint32_t Y)
    {
        return X >= Width / 2u - 32u && X < Width / 2u + 8u && Y >= 40u && Y < Height - 10u;
    };
    for (uint32_t Y = 0u; Y < Height; ++Y)
    {
        for (uint32_t X = 0u; X < Width; ++X)
        {
            const size_t Pixel = (static_cast<size_t>(Y) * Width + X) * 4u;
            WorldPixels[Pixel] = ObstructedPixel(X, Y) ? 96u : 60u;
            WorldPixels[Pixel + 1u] = ObstructedPixel(X, Y) ? 104u : 68u;
            WorldPixels[Pixel + 2u] = ObstructedPixel(X, Y) ? 112u : 80u;
        }
    }
    auto WorldImage = Device.AllocateImage2D(Width, Height, VK_FORMAT_R8G8B8A8_UNORM,
        VK_IMAGE_USAGE_SAMPLED_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
    auto PositionImage = Device.AllocateImage2D(Width, Height, VK_FORMAT_R32G32B32A32_SFLOAT,
        VK_IMAGE_USAGE_SAMPLED_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
    Check(WorldImage.ImageHandle != VK_NULL_HANDLE && PositionImage.ImageHandle != VK_NULL_HANDLE,
          "Synthetic world display and Z-up G-Buffer allocated at odd viewport dimensions");
    if (WorldImage.ImageHandle == VK_NULL_HANDLE || PositionImage.ImageHandle == VK_NULL_HANDLE)
    {
        if (WorldImage.ImageHandle != VK_NULL_HANDLE) Device.ReleaseImage2D(WorldImage);
        if (PositionImage.ImageHandle != VK_NULL_HANDLE) Device.ReleaseImage2D(PositionImage);
        return;
    }

    const auto UploadPixels = [&](const DeviceImageResource& Image, std::span<const std::byte> Bytes,
                                  VkImageLayout PreviousLayout, VkImageLayout FinalLayout)
    {
        auto Staging = Device.AllocateBuffer(Bytes.size_bytes(), VK_BUFFER_USAGE_TRANSFER_SRC_BIT,
            VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT);
        if (Staging.HostAddress == nullptr)
        {
            if (Staging.BufferHandle != VK_NULL_HANDLE) Device.ReleaseBuffer(Staging);
            return false;
        }
        std::memcpy(Staging.HostAddress, Bytes.data(), Bytes.size_bytes());
        VkCommandBuffer Commands = Device.BeginSingleTimeCommands();
        if (Commands == VK_NULL_HANDLE)
        {
            Device.ReleaseBuffer(Staging);
            return false;
        }
        VkImageMemoryBarrier Transfer { VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER };
        Transfer.srcAccessMask = (PreviousLayout == VK_IMAGE_LAYOUT_UNDEFINED)
            ? VkAccessFlags{ 0u }
            : VkAccessFlags{ VK_ACCESS_SHADER_READ_BIT };
        Transfer.dstAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT;
        Transfer.oldLayout = PreviousLayout;
        Transfer.newLayout = VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL;
        Transfer.srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
        Transfer.dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
        Transfer.image = Image.ImageHandle;
        Transfer.subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0u, 1u, 0u, 1u };
        vkCmdPipelineBarrier(Commands, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, VK_PIPELINE_STAGE_TRANSFER_BIT,
            0u, 0u, nullptr, 0u, nullptr, 1u, &Transfer);
        VkBufferImageCopy Copy {};
        Copy.imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0u, 0u, 1u };
        Copy.imageExtent = { Image.WidthPx, Image.HeightPx, 1u };
        vkCmdCopyBufferToImage(Commands, Staging.BufferHandle, Image.ImageHandle, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1u, &Copy);
        Transfer.srcAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT;
        Transfer.dstAccessMask = VK_ACCESS_SHADER_READ_BIT;
        Transfer.oldLayout = VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL;
        Transfer.newLayout = FinalLayout;
        vkCmdPipelineBarrier(Commands, VK_PIPELINE_STAGE_TRANSFER_BIT, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT,
            0u, 0u, nullptr, 0u, nullptr, 1u, &Transfer);
        const uint64_t Signal = Device.DispatchCommandBufferAsync(Commands);
        (void)Device.AwaitTimelineTick(Signal);
        Device.FreeCommandBuffer(Commands);
        Device.ReleaseBuffer(Staging);
        return Signal != 0u;
    };
    Check(UploadPixels(WorldImage, std::as_bytes(std::span(WorldPixels)), VK_IMAGE_LAYOUT_UNDEFINED,
                       VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL), "World display uploaded");
    Check(UploadPixels(PositionImage, std::as_bytes(std::span(Positions)), VK_IMAGE_LAYOUT_UNDEFINED,
                       VK_IMAGE_LAYOUT_GENERAL), "Unobstructed G-Buffer uploaded");

    SimulationViewportCompositeRequest Request {};
    Request.WorldSourceView = WorldImage.ViewHandle;
    Request.WorldGBufPosMatView = PositionImage.ViewHandle;
    Request.TargetWidthPx = Width;
    Request.TargetHeightPx = Height;
    Request.HasPerspectiveCamera = true;
    Request.PerspectiveCamera.CameraOrigin = { 0.0f, -8.0f, 2.7f };
    Request.PerspectiveCamera.TargetPoint = { 0.0f, 0.0f, 0.9f };
    Request.PerspectiveCamera.ViewportWidthPx = Width;
    Request.PerspectiveCamera.ViewportHeightPx = Height;
    Request.RenderFeed.FluidVolume = Feed;
    Request.RenderFeed.SimulationSeconds = 40.0 / 30.0;
    Request.FluidRaymarchSteps = 40.0f;
    Request.DrawParticles = false;
    Request.DrawDeformables = false;
    SimulationViewportCompositeResult Result {};
    std::vector<uint8_t> UnoccludedPixels;
    std::vector<uint8_t> OccludedPixels;
    uint32_t ReadWidth = 0u;
    uint32_t ReadHeight = 0u;
    const bool FirstStack = Optics.CompositeOntoGpuViewport(Request, Result);
    const bool FirstReadback = FirstStack && Optics.ReadbackLastCompositeRgba8(UnoccludedPixels, ReadWidth, ReadHeight);
    Check(FirstReadback && ReadWidth == Width && ReadHeight == Height && Result.FluidDepthSource == 1u,
          "Native half-resolution fluid output read back at odd dimensions with texture-backed depth");
    const std::filesystem::path OutputDirectory = "Exhibits/Images/VehicleTyreFluid";
    if (FirstReadback)
    {
        Check(Frontier::Codecs::WriteLosslessRgba8PngFile(OutputDirectory / "NativeFluidUnoccluded.png", Width, Height, UnoccludedPixels),
              "Unoccluded native fluid diagnostic PNG written");
    }

    const auto Basis = ComputeCameraBasis(Request.PerspectiveCamera);
    const auto NearSurface = Basis.CameraOrigin + Basis.ForwardAxis;
    for (uint32_t Y = 0u; Y < Height; ++Y)
    {
        for (uint32_t X = 0u; X < Width; ++X)
        {
            if (ObstructedPixel(X, Y)) Positions[static_cast<size_t>(Y) * Width + X] = { NearSurface.X, NearSurface.Y, NearSurface.Z, 1.0f };
        }
    }
    Check(UploadPixels(PositionImage, std::as_bytes(std::span(Positions)), VK_IMAGE_LAYOUT_GENERAL, VK_IMAGE_LAYOUT_GENERAL),
          "Opaque Z-up foreground depths uploaded");
    const bool SecondStack = Optics.CompositeOntoGpuViewport(Request, Result);
    const bool SecondReadback = SecondStack && Optics.ReadbackLastCompositeRgba8(OccludedPixels, ReadWidth, ReadHeight);
    Check(SecondReadback, "Depth-occluded native fluid output read back");
    if (FirstReadback && SecondReadback)
    {
        uint32_t UnoccludedChanged = 0u;
        uint32_t OccludedChanged = 0u;
        uint32_t VisibleSmokePixels = 0u;
        for (uint32_t Y = 44u; Y < Height - 14u; ++Y)
        {
            for (uint32_t X = 4u; X < Width - 4u; ++X)
            {
                const size_t Pixel = (static_cast<size_t>(Y) * Width + X) * 4u;
                if (X >= Width / 2u - 28u && X < Width / 2u + 4u)
                {
                    if (std::memcmp(UnoccludedPixels.data() + Pixel, WorldPixels.data() + Pixel, 4u) != 0) ++UnoccludedChanged;
                    if (std::memcmp(OccludedPixels.data() + Pixel, WorldPixels.data() + Pixel, 4u) != 0) ++OccludedChanged;
                }
                else if (X > Width / 2u + 12u && std::memcmp(OccludedPixels.data() + Pixel, WorldPixels.data() + Pixel, 4u) != 0)
                {
                    ++VisibleSmokePixels;
                }
            }
        }
        Check(UnoccludedChanged > 20u, "Control image contains actual native fluid over the foreground test region");
        Check(OccludedChanged == 0u, "Opaque foreground pixels remain bit-exact after 2x2 min-depth fluid occlusion");
        Check(VisibleSmokePixels > 20u, "Unblocked smoke/fire remains visible beside the occluder");
        Check(std::memcmp(OccludedPixels.data(), WorldPixels.data(), 4u) == 0, "An untouched sky pixel is bit-exact through inverse/forward ACES compositing");
        Check(Frontier::Codecs::WriteLosslessRgba8PngFile(OutputDirectory / "NativeFluidDepthOcclusion.png", Width, Height, OccludedPixels),
              "Depth-occluded native fluid diagnostic PNG written");
    }

    Request.RenderFeed.FluidVolume.ResidualOpacity01 = 0.0f;
    std::vector<uint8_t> FullyFaded;
    const bool FadeRead = Optics.CompositeOntoGpuViewport(Request, Result) &&
        Optics.ReadbackLastCompositeRgba8(FullyFaded, ReadWidth, ReadHeight);
    Check(FadeRead && FullyFaded == WorldPixels,
          "Zero residual opacity removes native smoke, shadow and fire bounce bit-exactly before sleep");
    Request.RenderFeed.FluidVolume.ResidualOpacity01 = 1.0f;
    Request.RenderFeed.FluidVolume.RenderTransportSec = 1.0f / 60.0f;
    std::vector<uint8_t> TransportedPixels;
    const bool RenderTransportRead = Optics.CompositeOntoGpuViewport(Request, Result) &&
        Optics.ReadbackLastCompositeRgba8(TransportedPixels, ReadWidth, ReadHeight);
    Check(RenderTransportRead && TransportedPixels != OccludedPixels,
          "Sub-solve velocity transport changes native rendered pixels without another fluid solve");
    Request.RenderFeed.FluidVolume.RenderTransportSec = 0.0f;

    // Deterministic isolated production-coupling fixture; fixed chassis pose, prescribed sliding wheel.
    // This measures released gas, not a Jolt driving sequence or hardware frame-rate benchmark.
    VehicleTyreFluidCoupling ReleasedPlume {};
    VehicleTyreFluidConfiguration PlumeConfiguration {};
    PlumeConfiguration.GridCells = { 48u, 32u, 48u };
    Check(ReleasedPlume.AttachVulkanInterchange(&Device) && ReleasedPlume.Initialize(PlumeConfiguration, {}, ShaderDirectory),
          "Native released-plume fixture uses production coupling at unchanged voxel pitch on a smaller window");
    std::array<PhysicsSpace::WheelCornerReading, 4u> PlumeCorners {};
    PlumeCorners[2] = MotionCorners[2];
    PlumeCorners[2].WheelHubLocalMeters = { -1.3f, 0.85f, 0.30f };
    PlumeCorners[2].ContactPointWorldM = { -1.3f, 0.85f, 0.0f };
    PlumeCorners[2].LongitudinalForceN = 4000.0f;
    PlumeCorners[2].SlipSpeedMps = 12.0f;
    std::array<double, 3u> CentroidHeight {}, Spread {}, ScalarMass {};
    auto PlumeRequest = Request;
    PlumeRequest.WorldGBufPosMatView = VK_NULL_HANDLE;
    PlumeRequest.PerspectiveCamera.CameraOrigin = { 3.0f, -9.0f, 4.0f };
    PlumeRequest.PerspectiveCamera.TargetPoint = { 0.0f, 0.0f, 1.0f };
    bool PlumeReadbacks = true;
    bool PlumePictures = true;
    const bool CaptureSequence = !CaptureDirectory.empty();
    bool SequencePictures = true;
    DeviceImageResource CaptureWorldImage {};
    const uint32_t PlumeTicks = CaptureSequence ? 180u : 90u;
    if (CaptureSequence)
    {
        std::filesystem::create_directories(CaptureDirectory);
        CaptureWorldImage = Device.AllocateImage2D(642u, 362u, VK_FORMAT_R8G8B8A8_UNORM,
            VK_IMAGE_USAGE_SAMPLED_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
        std::vector<uint8_t> Background(642u * 362u * 4u, 255u);
        for (size_t Pixel = 0u; Pixel < Background.size(); Pixel += 4u)
        {
            Background[Pixel] = 30u;
            Background[Pixel + 1u] = 35u;
            Background[Pixel + 2u] = 43u;
        }
        SequencePictures = CaptureWorldImage.ImageHandle != VK_NULL_HANDLE &&
            UploadPixels(CaptureWorldImage, std::as_bytes(std::span(Background)),
                VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_GENERAL);
        Check(SequencePictures, "The native capture background matches the full capture dimensions");
    }
    for (uint32_t Tick = 1u; Tick <= PlumeTicks; ++Tick)
    {
        if (Tick > 30u) PlumeCorners = {};
        ReleasedPlume.StepFromVehicleCorners({}, { 0.0f, 0.0f, 0.0f, 1.0f },
            Tick <= 30u ? Frontier::Mathematics::Axis3D{ 10.0f, 3.0f, 0.0f } : Frontier::Mathematics::Axis3D{},
            PlumeCorners, 1.0f / 30.0f);
        if (CaptureSequence && Tick % 2u == 0u)
        {
            auto CaptureRequest = PlumeRequest;
            CaptureRequest.WorldSourceView = CaptureWorldImage.ViewHandle;
            CaptureRequest.TargetWidthPx = 642u;
            CaptureRequest.TargetHeightPx = 362u;
            CaptureRequest.PerspectiveCamera.ViewportWidthPx = 642u;
            CaptureRequest.PerspectiveCamera.ViewportHeightPx = 362u;
            CaptureRequest.RenderFeed.FluidVolume = ReleasedPlume.InspectVolumeGpuFeed();
            CaptureRequest.RenderFeed.SimulationSeconds = Tick / 30.0;
            for (uint32_t View = 0u; View < 2u; ++View)
            {
                CaptureRequest.PerspectiveCamera.CameraOrigin = View == 0u
                    ? Frontier::Mathematics::Axis3D{ 0.0f, -2.6f, 1.2f }
                    : Frontier::Mathematics::Axis3D{ -4.2f, 0.4f, 1.4f };
                CaptureRequest.PerspectiveCamera.TargetPoint = { -0.9f, 0.85f, 0.55f };
                std::vector<uint8_t> CapturedPixels;
                const bool Captured = Optics.CompositeOntoGpuViewport(CaptureRequest, Result) &&
                    Optics.ReadbackLastCompositeRgba8(CapturedPixels, ReadWidth, ReadHeight);
                const auto Filename = "View" + std::to_string(View) + "-" + std::to_string(Tick) + ".png";
                SequencePictures = Captured && Frontier::Codecs::WriteLosslessRgba8PngFile(
                    CaptureDirectory / Filename, ReadWidth, ReadHeight, CapturedPixels) && SequencePictures;
            }
        }
        if (Tick % 30u != 0u || Tick > 90u) continue;
        const uint32_t Reading = Tick / 30u - 1u;
        const auto PlumeFeed = ReleasedPlume.InspectVolumeGpuFeed();
        (void)Device.AwaitTimelineTick(PlumeFeed.LastSubmittedTimeline);
        std::vector<uint16_t> PlumeWords;
        PlumeReadbacks = ReadNativeFluidWords(Device, ReleasedPlume.InspectExecutor().InspectActiveStateImage(), PlumeWords) && PlumeReadbacks;
        std::array<double, 3u> FirstMoment {}, SecondMoment {};
        for (uint32_t Z = 0u; Z < PlumeFeed.GridCells[2]; ++Z)
        for (uint32_t Y = 0u; Y < PlumeFeed.GridCells[1]; ++Y)
        for (uint32_t X = 0u; X < PlumeFeed.GridCells[0]; ++X)
        {
            const size_t Word = ((static_cast<size_t>(Z) * PlumeFeed.GridCells[1] + Y) * PlumeFeed.GridCells[0] + X) * 4u;
            if (Word >= PlumeWords.size()) continue;
            const double Density = DecodeNativeHalf(PlumeWords[Word]);
            ScalarMass[Reading] += Density;
            const std::array<uint32_t, 3u> Cell { X, Y, Z };
            for (uint32_t Axis = 0u; Axis < 3u; ++Axis)
            {
                const double Coordinate = PlumeFeed.CentreMeters[Axis] +
                    (static_cast<double>(Cell[Axis]) + 0.5 - PlumeFeed.GridCells[Axis] * 0.5) * PlumeFeed.CellSizeMeters;
                FirstMoment[Axis] += Density * Coordinate;
                SecondMoment[Axis] += Density * Coordinate * Coordinate;
            }
        }
        const double Mass = std::max(ScalarMass[Reading], 1.0e-10);
        CentroidHeight[Reading] = FirstMoment[1] / Mass;
        double Variance = 0.0;
        for (uint32_t Axis = 0u; Axis < 3u; ++Axis)
            Variance += std::max(0.0, SecondMoment[Axis] / Mass - std::pow(FirstMoment[Axis] / Mass, 2.0));
        Spread[Reading] = std::sqrt(Variance);
        PlumeRequest.RenderFeed.FluidVolume = PlumeFeed;
        PlumeRequest.RenderFeed.SimulationSeconds = Tick / 30.0;
        std::vector<uint8_t> PlumePixels;
        const bool ReadPicture = Optics.CompositeOntoGpuViewport(PlumeRequest, Result) &&
            Optics.ReadbackLastCompositeRgba8(PlumePixels, ReadWidth, ReadHeight);
        PlumePictures = ReadPicture && Frontier::Codecs::WriteLosslessRgba8PngFile(
            OutputDirectory / "Transport" / ("NativeReleased-" + std::to_string(Tick) + ".png"), Width, Height, PlumePixels) && PlumePictures;
        std::cout << "  [Native plume] seconds=" << Tick / 30.0 << " densitySum=" << ScalarMass[Reading]
                  << " centroidHeightM=" << CentroidHeight[Reading] << " rmsRadiusM=" << Spread[Reading] << "\n";
    }
    Check(PlumeReadbacks && ScalarMass[0] > 1.0 && ScalarMass[2] > ScalarMass[0] * 0.25,
          "Released smoke retains over a quarter of its native scalar mass two seconds after source-off");
    Check(CentroidHeight[2] > CentroidHeight[0] + 0.25,
          "Released production smoke gains at least twenty-five centimetres of density-weighted height after source-off");
    Check(Spread[2] > Spread[0] + 0.10,
          "Released production smoke expands its measured three-dimensional RMS radius after source-off");
    Check(PlumePictures && ReleasedPlume.InspectHeadlessState().State.Cells.empty(),
          "Three native plume PNGs use GPU simulation and rendering without CPU-painted smoke");
    if (CaptureSequence)
    {
        Check(SequencePictures, "Native smoke sequence writes two camera views at fifteen samples per simulated second");
        if (CaptureWorldImage.ImageHandle != VK_NULL_HANDLE) Device.ReleaseImage2D(CaptureWorldImage);
        std::cout << "  [Native sequence] samplesPerView=" << PlumeTicks / 2u
                  << " durationSeconds=" << PlumeTicks / 30.0 << " output=" << CaptureDirectory.string() << "\n";
    }
    ReleasedPlume.Teardown();

    auto PositionBuffer = Device.AllocateBuffer(Positions.size() * sizeof(Positions[0]), VK_BUFFER_USAGE_STORAGE_BUFFER_BIT,
        VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT);
    auto NormalBuffer = Device.AllocateBuffer(Positions.size() * sizeof(Positions[0]), VK_BUFFER_USAGE_STORAGE_BUFFER_BIT,
        VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT);
    const bool BufferDepthReady = PositionBuffer.HostAddress != nullptr && NormalBuffer.HostAddress != nullptr;
    Check(BufferDepthReady, "Portal-route position/normal storage buffers allocated for depth parity");
    if (BufferDepthReady)
    {
        auto* PositionWords = static_cast<std::array<float, 4>*>(PositionBuffer.HostAddress);
        auto* NormalWords = static_cast<std::array<float, 4>*>(NormalBuffer.HostAddress);
        for (size_t Pixel = 0u; Pixel < Positions.size(); ++Pixel)
        {
            PositionWords[Pixel] = Positions[Pixel];
            const bool OpaqueHit = Positions[Pixel][3] != 0.0f;
            PositionWords[Pixel][3] = OpaqueHit ? 0.0f : -1.0f;
            // A sky position can retain a first-hit glass pick token; its negative mask must still exclude it.
            NormalWords[Pixel] = { 0.0f, 0.0f, 1.0f, 1.0f };
        }
        Request.WorldGBufPosMatView = VK_NULL_HANDLE;
        Request.WorldGBufPositionBuffer = PositionBuffer.BufferHandle;
        Request.WorldGBufNormalBuffer = NormalBuffer.BufferHandle;
        std::vector<uint8_t> BufferOccludedPixels {};
        const bool BufferStack = Optics.CompositeOntoGpuViewport(Request, Result);
        const bool BufferRead = BufferStack && Optics.ReadbackLastCompositeRgba8(BufferOccludedPixels, ReadWidth, ReadHeight);
        Check(BufferRead && Result.FluidDepthSource == 2u, "Native buffer-backed 2x2 depth march and HDR stack read back");
        Check(BufferRead && SecondReadback && BufferOccludedPixels == OccludedPixels,
              "Portal-route buffers preserve opaque zero masks, ignore sky and match the SurfelGi texture result bit-exactly");
        Request.WorldGBufPosMatView = PositionImage.ViewHandle;
        Request.WorldGBufPositionBuffer = VK_NULL_HANDLE;
        Request.WorldGBufNormalBuffer = VK_NULL_HANDLE;
    }
    if (PositionBuffer.BufferHandle != VK_NULL_HANDLE) Device.ReleaseBuffer(PositionBuffer);
    if (NormalBuffer.BufferHandle != VK_NULL_HANDLE) Device.ReleaseBuffer(NormalBuffer);

    Solver.SetFixedStepRateHz(30.0f);
    Check(Solver.RelocateWorldGrid(UnusedCpuFallback, { 0.64f, 1.5f, 0.0f }, Settings.Boundary, {}), "A native rolling-window relocation is queued");
    Solver.ExecuteStep(UnusedCpuFallback, Settings, Sources, {}, {}, 1.0f / 120.0f);
    Check(std::fabs(Solver.InspectVolumeGpuFeed().CentreMeters[0] - Feed.CentreMeters[0]) < 1.0e-5f,
          "A render tick before the next 30 Hz solve retains the resident volume's world coordinates");
    for (uint32_t Tick = 0u; Tick < 3u; ++Tick) Solver.ExecuteStep(UnusedCpuFallback, Settings, Sources, {}, {}, 1.0f / 120.0f);
    Check(Solver.InspectVolumeGpuFeed().CentreMeters[0] > Feed.CentreMeters[0] + 0.5f,
          "The published centre advances only after the texture shift is submitted");
    (void)Device.AwaitTimelineTick(Solver.InspectVolumeGpuFeed().LastSubmittedTimeline);
    Solver.SetFixedStepRateHz(0.0f);
    FluidColliderBox SolidBox {};
    SolidBox.CentreMeters = { -0.80f, 0.55f, 0.0f };
    SolidBox.Axes = {{ { 0.8f, 0.0f, 0.6f }, { 0.0f, 1.0f, 0.0f }, { -0.6f, 0.0f, 0.8f } }};
    SolidBox.HalfExtentMeters = { 0.65f, 0.35f, 0.40f };
    for (uint32_t Tick = 0u; Tick < 4u; ++Tick)
    {
        Solver.ExecuteStep(UnusedCpuFallback, Settings, Sources, {}, {}, 1.0f / 30.0f, &SolidBox);
    }
    const auto ObstructedFeed = Solver.InspectVolumeGpuFeed();
    (void)Device.AwaitTimelineTick(ObstructedFeed.LastSubmittedTimeline);
    std::vector<uint16_t> StateWords;
    std::vector<uint16_t> VelocityWords;
    const bool StateRead = ReadNativeFluidWords(Device, Solver.InspectActiveStateImage(), StateWords);
    const bool VelocityRead = ReadNativeFluidWords(Device, Solver.InspectActiveVelocityImage(), VelocityWords);
    Check(StateRead && VelocityRead, "Native OBB scalar and velocity fields read back for CPU/Slang solid-cell agreement");
    if (StateRead && VelocityRead)
    {
        SparseTileBank Coordinates {};
        Coordinates.ConfigureFixed(ObstructedFeed.GridCells, ObstructedFeed.CellSizeMeters, ObstructedFeed.CentreMeters);
        const auto Volume = Coordinates.BuildVolumeUniforms(Settings.Boundary, {}, &SolidBox);
        uint32_t SolidCells = 0u;
        uint32_t OccupiedCells = 0u;
        bool SolidFieldsZero = true;
        for (uint32_t Z = 0u; Z < ObstructedFeed.GridCells[2]; ++Z)
        {
            for (uint32_t Y = 0u; Y < ObstructedFeed.GridCells[1]; ++Y)
            {
                for (uint32_t X = 0u; X < ObstructedFeed.GridCells[0]; ++X)
                {
                    const size_t Word = ((static_cast<size_t>(Z) * ObstructedFeed.GridCells[1] + Y) * ObstructedFeed.GridCells[0] + X) * 4u;
                    if (IsSolidAtFluidCell(Volume, { static_cast<int32_t>(X), static_cast<int32_t>(Y), static_cast<int32_t>(Z) }))
                    {
                        ++SolidCells;
                        for (size_t Channel = 0u; Channel < 4u; ++Channel)
                        {
                            SolidFieldsZero = SolidFieldsZero && (StateWords[Word + Channel] & 0x7fffu) == 0u &&
                                (VelocityWords[Word + Channel] & 0x7fffu) == 0u;
                        }
                    }
                    else if ((StateWords[Word] & 0x7fffu) != 0u)
                    {
                        ++OccupiedCells;
                    }
                }
            }
        }
        Check(SolidCells > 20u && SolidFieldsZero, "Native Slang transport leaves every CPU-classified OBB cell empty and motionless");
        Check(OccupiedCells > 100u, "Native fluid remains active outside the OBB");
    }
    Solver.SetIdleEarlyOutEnabled(true, 0.5f);
    Solver.ExecuteStep(UnusedCpuFallback, Settings, Sources, {}, {}, 1.0f / 30.0f);
    for (uint32_t Tick = 0u; Tick < 20u; ++Tick) Solver.ExecuteStep(UnusedCpuFallback, Settings, {}, {}, {}, 0.05f);
    const auto SleepingTicks = Solver.InspectTelemetry().CompletedTicks;
    const auto SleepingDispatches = Solver.InspectTelemetry().TotalDispatches;
    Solver.ExecuteStep(UnusedCpuFallback, Settings, {}, {}, {}, 0.05f);
    Check(!Solver.InspectTelemetry().HasActiveFluid && Solver.InspectTelemetry().CompletedTicks == SleepingTicks &&
          Solver.InspectTelemetry().TotalDispatches == SleepingDispatches, "Native idle ticks dispatch no fluid work");
    std::array<FluidReleaseSourceParameters, 1> HeatOnly { Sources[0] };
    HeatOnly[0].Density = 0.0f;
    HeatOnly[0].Temperature = 0.5f;
    HeatOnly[0].Fuel = 0.0f;
    Solver.ExecuteStep(UnusedCpuFallback, Settings, HeatOnly, {}, {}, 1.0f / 30.0f);
    (void)Device.AwaitTimelineTick(Solver.InspectVolumeGpuFeed().LastSubmittedTimeline);
    const bool WokenRead = ReadNativeFluidWords(Device, Solver.InspectActiveStateImage(), StateWords);
    bool ExpiredDensityCleared = WokenRead;
    for (size_t Word = 0u; Word < StateWords.size(); Word += 4u) ExpiredDensityCleared = ExpiredDensityCleared && (StateWords[Word] & 0x7fffu) == 0u;
    Check(ExpiredDensityCleared, "The native wake solve clears stale smoke with the existing GPU shift program");
    const auto BeforeBudgetTicks = Solver.InspectTelemetry().CompletedTicks;
    Solver.ConfigurePresentationOrdinal(900u);
    for (uint32_t Substep = 0u; Substep < 4u; ++Substep)
    {
        Solver.ConfigurePresentationOrdinal(900u);
        Solver.ExecuteStep(UnusedCpuFallback, Settings, HeatOnly, {}, {}, 1.0f / 30.0f);
    }
    Check(Solver.InspectTelemetry().CompletedTicks == BeforeBudgetTicks + 1u,
          "Four native fixed callbacks sharing one presentation ordinal execute exactly one solve");
    Solver.ConfigurePresentationOrdinal(901u);
    Solver.ExecuteStep(UnusedCpuFallback, Settings, HeatOnly, {}, {}, 1.0f / 30.0f);
    Check(Solver.InspectTelemetry().CompletedTicks == BeforeBudgetTicks + 2u,
          "The next native presentation ordinal permits one new solve");
    (void)Device.AwaitTimelineTick(Solver.InspectVolumeGpuFeed().LastSubmittedTimeline);
    // A fixed world-space puff is left behind by an actively stepping rolling window.
    // Both images use the SAME native state; only the optical edge envelope differs.
    FluidVulkanGpuExecutor ExitSolver {};
    Check(ExitSolver.AttachVulkanInterchange(&Device) &&
          ExitSolver.Initialize({ 96u, 16u, 96u }, 1.0f / 6.0f, { 0.0f, 1.25f, 0.0f }, ShaderDirectory),
          "Native outgoing-grid smoke test retains the production sixteen-metre horizontal extent");
    ExitSolver.SetFixedStepRateHz(30.0f);
    ExitSolver.SetWindowTravelSpeedMps(12.0f);
    FluidStepSettings ExitSettings {};
    ExitSettings.Boundary = FluidBoundaryOrdinal::InfiniteFloor;
    ExitSettings.PressureIterations = 4u;
    ExitSettings.Buoyancy = ExitSettings.Gravity = ExitSettings.Vorticity = 0.0f;
    ExitSettings.Dissipation = 0.985f;
    FluidReleaseSourceParameters ExitSource {};
    ExitSource.PositionMeters = { -3.0f, 0.45f, 0.0f };
    ExitSource.RadiusMeters = 0.60f;
    ExitSource.Density = 10.0f;
    ExitSource.Temperature = ExitSource.Fuel = ExitSource.Jitter = 0.0f;
    ExitSource.VelocityMps = {};
    FluidCpuSimulationState NoExitFallback {};
    for (uint32_t Tick = 0u; Tick < 10u; ++Tick)
        ExitSolver.ExecuteStep(NoExitFallback, ExitSettings, std::span(&ExitSource, 1u), {}, {}, 1.0f / 30.0f);
    auto ExitBackground = WorldPixels;
    for (size_t Pixel = 0u; Pixel < ExitBackground.size(); Pixel += 4u)
    {
        ExitBackground[Pixel] = 30u;
        ExitBackground[Pixel + 1u] = 35u;
        ExitBackground[Pixel + 2u] = 43u;
    }
    Check(UploadPixels(WorldImage, std::as_bytes(std::span(ExitBackground)), VK_IMAGE_LAYOUT_GENERAL, VK_IMAGE_LAYOUT_GENERAL),
          "Outgoing-grid native test uploads a uniform reference background");
    auto ExitRequest = Request;
    ExitRequest.WorldGBufPosMatView = VK_NULL_HANDLE;
    ExitRequest.WorldGBufPositionBuffer = VK_NULL_HANDLE;
    ExitRequest.WorldGBufNormalBuffer = VK_NULL_HANDLE;
    ExitRequest.PerspectiveCamera.CameraOrigin = { -3.0f, -6.0f, 1.8f };
    ExitRequest.PerspectiveCamera.TargetPoint = { -3.0f, 0.0f, 0.45f };
    std::array<double, 2> PreviousSignal {}, MaximumSignal {}, MaximumSignalDrop {}, LastSignal {}, LastVisibleSignal {};
    bool ExitImages = true;
    bool ExitStillSimulates = true;
    std::filesystem::create_directories("Build/WindowExitSequence");
    const auto ExitStartTicks = ExitSolver.InspectTelemetry().CompletedTicks;
    for (uint32_t Tick = 0u; Tick <= 24u; ++Tick)
    {
        if (Tick > 0u)
        {
            (void)ExitSolver.RelocateWorldGrid(NoExitFallback, { static_cast<float>(Tick) * 0.40f, 1.25f, 0.0f }, ExitSettings.Boundary, {});
            ExitSolver.ExecuteStep(NoExitFallback, ExitSettings, {}, {}, {}, 1.0f / 30.0f);
        }
        ExitRequest.RenderFeed.FluidVolume = ExitSolver.InspectVolumeGpuFeed();
        ExitRequest.RenderFeed.SimulationSeconds = (10u + Tick) / 30.0;
        ExitStillSimulates = ExitStillSimulates && ExitRequest.RenderFeed.FluidVolume.HasActiveFluid &&
            ExitRequest.RenderFeed.FluidVolume.ResidualOpacity01 == 1.0f;
        const auto CurrentFeed = ExitRequest.RenderFeed.FluidVolume;
        for (uint32_t Mode = 0u; Mode < 2u; ++Mode)
        {
            ExitRequest.RenderFeed.FluidVolume.WindowFadeBandMeters = Mode == 0u ? 0.85f : CurrentFeed.WindowFadeBandMeters;
            ExitRequest.RenderFeed.FluidVolume.WindowFadeGuardMeters = Mode == 0u ? 0.0f : CurrentFeed.WindowFadeGuardMeters;
            std::vector<uint8_t> ExitPixels;
            const bool ExitRead = Optics.CompositeOntoGpuViewport(ExitRequest, Result) &&
                Optics.ReadbackLastCompositeRgba8(ExitPixels, ReadWidth, ReadHeight);
            double Signal = 0.0;
            for (size_t Byte = 0u; Byte < ExitPixels.size(); ++Byte)
                if (Byte % 4u != 3u) Signal += std::abs(static_cast<int>(ExitPixels[Byte]) - static_cast<int>(ExitBackground[Byte]));
            MaximumSignal[Mode] = std::max(MaximumSignal[Mode], Signal);
            if (Tick > 0u) MaximumSignalDrop[Mode] = std::max(MaximumSignalDrop[Mode], PreviousSignal[Mode] - Signal);
            PreviousSignal[Mode] = LastSignal[Mode] = Signal;
            if (Signal > 0.0) LastVisibleSignal[Mode] = Signal;
            ExitImages = ExitRead && Frontier::Codecs::WriteLosslessRgba8PngFile(
                std::filesystem::path("Build/WindowExitSequence") / ("Mode" + std::to_string(Mode) + "-" + std::to_string(Tick) + ".png"),
                Width, Height, ExitPixels) && ExitImages;
            std::cout << "  [Window exit] tick=" << Tick << " mode=" << Mode << " signal=" << Signal << "\n";
        }
    }
    const double NarrowDrop = MaximumSignalDrop[0] / std::max(MaximumSignal[0], 1.0);
    const double SmoothDrop = MaximumSignalDrop[1] / std::max(MaximumSignal[1], 1.0);
    std::cout << "  [Window exit] maximumNormalizedDrop narrow=" << NarrowDrop << " speedFade=" << SmoothDrop << "\n";
    Check(ExitImages && MaximumSignal[0] > 1000.0 && MaximumSignal[1] > 1000.0,
          "Both outgoing-grid controls render the same actual GPU smoke before it reaches the edge");
    Check(SmoothDrop < NarrowDrop * 0.85,
          "Speed-aware edge envelope reduces the worst native per-solve pixel-signal drop by at least fifteen percent");
    std::cout << "  [Window exit] lastVisibleSignal narrow=" << LastVisibleSignal[0] / std::max(MaximumSignal[0], 1.0)
              << " speedFade=" << LastVisibleSignal[1] / std::max(MaximumSignal[1], 1.0) << "\n";
    Check(LastVisibleSignal[1] / std::max(MaximumSignal[1], 1.0) < 0.01,
          "The final visible edge image is below one percent of initial signal before disappearing");
    Check(LastSignal[1] == 0.0 && ExitStillSimulates && ExitSolver.InspectTelemetry().CompletedTicks == ExitStartTicks + 24u,
          "Outgoing smoke fades completely while the solver stays active, with no idle-timer fade");
    Check(NoExitFallback.State.Cells.empty(), "Outgoing-window evidence never substitutes CPU smoke");
    ExitSolver.Teardown();

    Optics.TeardownOverlay();
    Solver.Teardown();
    Device.ReleaseImage2D(PositionImage);
    Device.ReleaseImage2D(WorldImage);
}
#endif

} // namespace

void VerifyFlightAndCombustionCpu()
{
    using namespace Frontier::SimulationSpace::PhysicsSpace;
    using namespace Frontier::SimulationSpace::Fluid;
    using Frontier::Mathematics::Axis3D;
    std::cout << "\n[Test 6] Drift-only Release, Vertical Flight, Finite Combustion, Open Outflow\n";
    TyreCombustionState Fire {};
    for (uint32_t I = 0u; I < 1200u; ++I)
        AdvanceTyreCombustion(Fire, 328.15f, 613.15f, 50000.0f, 1.0f, 1.0f / 120.0f);
    Check(Fire.Intensity01 == 0.0f, "External sliding power without bulk heat cannot ignite a flash fire");
    for (uint32_t I = 0u; I < 600u; ++I)
        AdvanceTyreCombustion(Fire, 650.0f, 613.15f, 50000.0f, 1.0f, 1.0f / 120.0f);
    Check(Fire.Intensity01 == 0.0f, "Five seconds of overheated bulk rubber is insufficient to ignite");
    for (uint32_t I = 0u; I < 1200u; ++I)
        AdvanceTyreCombustion(Fire, 650.0f, 613.15f, 50000.0f, 1.0f, 1.0f / 120.0f);
    Check(Fire.Intensity01 > 0.5f && Fire.FuelRemaining01 < 1.0f, "Sustained severe bulk heating ignites and consumes finite rubber fuel");
    for (uint32_t I = 0u; I < 480u; ++I)
        AdvanceTyreCombustion(Fire, 650.0f, 613.15f, 0.0f, 1.0f, 1.0f / 120.0f);
    Check(Fire.Intensity01 == 0.0f, "Removing sliding heat extinguishes even a hot tyre within four seconds, including in air");
    for (uint32_t I = 0u; I < 7200u; ++I)
        AdvanceTyreCombustion(Fire, 650.0f, 613.15f, 50000.0f, 1.0f, 1.0f / 120.0f);
    Check(Fire.Intensity01 == 0.0f && Fire.FuelRemaining01 <= 0.01f,
          "Prolonged heating cannot sustain or reignite depleted rubber fuel");

    VehicleTyreFluidConfiguration Configuration {};
    Configuration.GridCells = { 32u, 36u, 32u };
    Configuration.FixedFluidStepHz = 0.0f;
    Configuration.PressureIterations = 4u;
    Configuration.FireConfirmationSec = 0.0f; // Supplies already-established fire for flight geometry checks only.
    VehicleTyreFluidCoupling Smoke {};
    Check(Smoke.Initialize(Configuration), "Flight regression initialized");
    std::array<WheelCornerReading, 4u> Corners {};
    Corners[2].InContact = true;
    Corners[2].VerticalLoadNewtons = 3800.0f;
    Corners[2].FlashTempKelvin = 510.0f;
    Corners[2].TreadTempKelvin = 450.0f;
    Corners[2].SlipSpeedMps = 10.0f;
    Corners[2].LongitudinalForceN = 4000.0f;
    Corners[2].SmokeEmissionRate = 0.8f;
    const RigidOrientationQuaternion Identity { 0.0f, 0.0f, 0.0f, 1.0f };
    for (uint32_t Tick = 0u; Tick < 10u; ++Tick)
        Smoke.StepFromVehicleCorners({}, Identity, {}, Corners, 1.0f / 60.0f);
    Check(Smoke.InspectLastSources().empty(), "Hot stationary wheelspin cannot produce ordinary drift smoke");
    for (uint32_t Tick = 0u; Tick < 10u; ++Tick)
        Smoke.StepFromVehicleCorners({}, Identity, { 15.0f, 0.0f, 0.0f }, Corners, 1.0f / 60.0f);
    Check(Smoke.InspectLastSources().empty(), "Hot straight-line wheelspin cannot produce ordinary drift smoke");
    for (uint32_t Tick = 0u; Tick < 10u; ++Tick)
        Smoke.StepFromVehicleCorners({}, Identity, { 10.0f, 3.0f, 0.0f }, Corners, 1.0f / 60.0f);
    Check(Smoke.InspectTelemetry().DriftActive && !Smoke.InspectLastSources().empty(), "Hot loaded lateral drift releases tyre smoke");
    Corners[2].InContact = false;
    for (uint32_t Tick = 0u; Tick < 45u; ++Tick)
        Smoke.StepFromVehicleCorners({ 0.0f, 0.0f, 30.0f }, Identity, { 10.0f, 3.0f, 4.0f }, Corners, 1.0f / 60.0f);
    Check(!Smoke.InspectTelemetry().DriftActive && Smoke.InspectLastSources().empty(), "Leaving a ramp stops contact smoke even while sideslipping in air");

    Corners[2].TreadTempKelvin = 650.0f;
    Corners[2].TireFireIntensity01 = 0.8f;
    Corners[2].FireFuelRate = 0.5f;
    Corners[2].WheelHubLocalMeters = { -1.3f, 0.8f, 0.0f };
    bool FlightBoundsValid = true;
    bool FlightDensityValid = true;
    bool FlightLightsValid = true;
    Frontier::GeometricRaster::WorldSceneSpecification FlightLighting {};
    for (uint32_t Pose = 0u; Pose < 5u; ++Pose)
    {
        const float Angle = static_cast<float>(Pose) * 1.57079633f;
        const RigidOrientationQuaternion Pitch { 0.0f, std::sin(Angle * 0.5f), 0.0f, std::cos(Angle * 0.5f) };
        const float Altitude = 30.0f + static_cast<float>(Pose) * 25.0f;
        Smoke.StepFromVehicleCorners({ 0.0f, 0.0f, Altitude }, Pitch, {}, Corners, 1.0f / 60.0f, &FlightLighting);
        FlightLightsValid = FlightLightsValid && FlightLighting.PointLights.size() == 1u &&
            FlightLighting.PointLights[0].PositionWorld.Z > Altitude - 2.0f &&
            FlightLighting.PointLights[0].PositionWorld.Z < Altitude + 3.0f;
        const auto Feed = Smoke.InspectVolumeGpuFeed();
        const float Bottom = Feed.CentreMeters[1] - Feed.GridCells[1] * Feed.CellSizeMeters * 0.5f;
        const float Top = Feed.CentreMeters[1] + Feed.GridCells[1] * Feed.CellSizeMeters * 0.5f;
        FlightBoundsValid = FlightBoundsValid && Feed.CentreMeters[1] > Altitude - 0.5f &&
            Feed.CentreMeters[1] < Altitude + 0.5f && Smoke.InspectLastSources().size() > 0u;
        for (const auto& Source : Smoke.InspectLastSources())
        {
            FlightBoundsValid = FlightBoundsValid && Source.PositionMeters[1] - std::fabs(Source.Orientation[1]) > Bottom &&
                Source.PositionMeters[1] + std::fabs(Source.Orientation[1]) < Top;
        }
        const auto& Cells = Smoke.InspectHeadlessState().State.Cells;
        FlightDensityValid = FlightDensityValid && std::any_of(Cells.begin(), Cells.end(), [](const auto& Cell) { return Cell[0] > 0.0f; });
    }
    Check(FlightBoundsValid, "Burning wheel seats stay inside the translating volume through a full pitch flip at 30 to 130 metres altitude");
    Check(FlightDensityValid, "Flipped airborne fire actually injects density at every tested altitude");
    Check(FlightLightsValid, "Airborne fire lighting follows rotated wheel hubs instead of stale ground contacts");

    FluidCpuSimulationState Volume {};
    Volume.InitializeFixed({ 8u, 8u, 8u }, 0.25f, { 0.0f, 10.0f, 0.0f });
    for (auto& Cell : Volume.State.Cells) Cell = { 1.0f, 2.0f, 0.0f, 0.0f };
    FluidThermodynamicsUniformBlock Thermo {};
    Thermo.Volume = Volume.TileBank.BuildVolumeUniforms(FluidBoundaryOrdinal::InfiniteFloor, {});
    Thermo.ThermoControl = { 1.0f / 30.0f, 0.0f, 0.0f, 0.0f };
    FluidVolumeGridCpu Cooled {};
    RunFluidThermodynamicsCpu(Thermo, Volume.State, Cooled);
    Check(Cooled.FetchClamped(4, 7, 4)[0] < Cooled.FetchClamped(4, 4, 4)[0], "Dense InfiniteFloor now damps its open top instead of retaining a roof-height sheet");
    for (auto& Cell : Volume.Velocity.Cells) Cell = { 0.0f, -4.0f, 0.0f, 0.0f };
    FluidAdvectUniformBlock Advect {};
    Advect.Volume = Thermo.Volume;
    Advect.AdvectParams = { 0.05f, 1.0f, 1.0f, 0.0f };
    FluidVolumeGridCpu Transported {};
    RunFluidAdvectCpu(Advect, Volume.Velocity, Volume.State, Transported);
    Check(Transported.FetchClamped(4, 7, 4)[0] == 0.0f, "Open-boundary backtraces sample ambient rather than duplicating top-edge gas");
}

void VerifySmokeTransportCpu()
{
    using namespace Frontier::SimulationSpace::Fluid;
    using Frontier::Mathematics::Axis3D;
    std::cout << "\n[Test 7] Smoke Lift, Temporal Fade, Moving Source Continuity\n";
    VehicleTyreFluidCoupling Producer {};
    VehicleTyreFluidConfiguration Configuration {};
    Configuration.GridCells = { 16u, 12u, 16u };
    Configuration.FixedFluidStepHz = 30.0f;
    Configuration.PressureIterations = 4u;
    Check(Producer.Initialize(Configuration), "Measured smoke transport producer initialized");
    std::array<Frontier::SimulationSpace::PhysicsSpace::WheelCornerReading, 4u> Corners {};
    auto& Rear = Corners[2];
    Rear.InContact = true;
    Rear.VerticalLoadNewtons = 3800.0f;
    Rear.SlipSpeedMps = 12.0f;
    Rear.LongitudinalForceN = 4000.0f;
    Rear.SmokeEmissionRate = 0.8f;
    Rear.FlashTempKelvin = 510.0f;
    Rear.TreadTempKelvin = 450.0f;
    Producer.StepFromVehicleCorners({}, { 0.0f, 0.0f, 0.0f, 1.0f }, { 15.0f, 4.0f, 0.0f }, Corners, 1.0f / 60.0f);
    const auto& Settings = Producer.InspectFluidStepSettings();
    bool RisingSources = !Producer.InspectLastSources().empty();
    bool SweptSources = true;
    for (const auto& Source : Producer.InspectLastSources())
    {
        // Injection caps density at 1.5 * the requested density. Test the actual worst-case core ratio.
        RisingSources = RisingSources && Settings.Buoyancy * Source.Temperature > Settings.Gravity * Source.Density * 1.5f;
        SweptSources = SweptSources && Source.Shape == ReleaseSourceShapeOrdinal::SweptSphere;
    }
    Check(RisingSources, "Every production non-burning source has positive thermal lift even at its density cap");
    Check(SweptSources, "Moving tyre and arch sources sweep the contact travel instead of stamping separate spheres");
    FluidReleaseSourceParameters Sweep {};
    Sweep.Shape = ReleaseSourceShapeOrdinal::SweptSphere;
    Sweep.RadiusMeters = 0.30f;
    Sweep.Orientation = { 0.50f, 0.0f, 0.0f };
    Sweep.Jitter = 0.0f;
    FluidVolumeUniformBlock MaskVolume {};
    MaskVolume.GridCentreCellSize[3] = 1.0f / 6.0f;
    const auto Mask = BuildFluidInjectUniforms(MaskVolume, 1u, std::span(&Sweep, 1u), 1.0f / 30.0f, 0.0f);
    bool Continuous = true;
    for (uint32_t I = 0u; I <= 20u; ++I)
        Continuous = Continuous && EvaluateReleaseSourceMaskCpu(Mask, 0, { -0.5f + 0.05f * static_cast<float>(I), 0.0f, 0.0f }) > 0.0f;
    Check(Continuous && EvaluateReleaseSourceMaskCpu(Mask, 0, { 0.0f, 0.4f, 0.0f }) == 0.0f,
          "Swept release has no longitudinal holes and remains tyre-sized across the travel direction");

    constexpr float CellSize = 1.0f / 6.0f;
    const std::array<uint32_t, 3> ProductionGrid { 96u, 32u, 96u };
    const auto ExitFade = CalculateFluidWindowExitFade(ProductionGrid, CellSize, 12.0f, 1.0f / 30.0f);
    Check(ExitFade[0] > 3.5f && ExitFade[1] > 0.55f && ExitFade[0] + ExitFade[1] <= 5.0f,
          "Road-speed edge fade spans several frames and retains a three-metre tyre neighbourhood");
    SparseTileBank ExitCoordinates {};
    ExitCoordinates.ConfigureFixed(ProductionGrid, CellSize, { 0.0f, 2.5f, 0.0f });
    const auto ExitVolume = ExitCoordinates.BuildVolumeUniforms(FluidBoundaryOrdinal::InfiniteFloor, {});
    bool DiscardInvisible = true;
    for (const float Speed : { 3.0f, 12.0f, 25.0f, 40.0f })
    {
        const auto Fade = CalculateFluidWindowExitFade(ProductionGrid, CellSize, Speed, 1.0f / 30.0f);
        const float RemovedReach = Speed / 30.0f + CellSize * 0.5f;
        for (const auto Point : { std::array<float, 3>{ -8.0f + RemovedReach, 0.3f, 0.0f },
                                 std::array<float, 3>{ 8.0f - RemovedReach, 0.3f, 0.0f },
                                 std::array<float, 3>{ 0.0f, 0.3f, -8.0f + RemovedReach },
                                 std::array<float, 3>{ 0.0f, 0.3f, 8.0f - RemovedReach } })
            DiscardInvisible = DiscardInvisible && EvaluateFluidWindowOpacityCpu(ExitVolume, Point, Fade[0], Fade[1]) == 0.0f;
    }
    Check(DiscardInvisible, "Cells lost by one rolling-window shift are already fully transparent on every horizontal face");
    float PreviousExitOpacity = 1.0f;
    float MaximumExitDrop = 0.0f;
    bool ExitMonotonic = true;
    for (uint32_t Sample = 0u; Sample < 70u; ++Sample)
    {
        const float Distance = 6.0f - static_cast<float>(Sample) * 0.10f;
        const float Opacity = EvaluateFluidWindowOpacityCpu(ExitVolume, { -8.0f + Distance, 0.3f, 0.0f }, ExitFade[0], ExitFade[1]);
        MaximumExitDrop = std::max(MaximumExitDrop, PreviousExitOpacity - Opacity);
        ExitMonotonic = ExitMonotonic && Opacity <= PreviousExitOpacity;
        PreviousExitOpacity = Opacity;
    }
    Check(ExitMonotonic && MaximumExitDrop < 0.07f && PreviousExitOpacity == 0.0f,
          "Twelve-metre-per-second edge travel fades monotonically without a one-cell opacity cliff");
    Check(EvaluateFluidWindowOpacityCpu(ExitVolume, { -2.75f, 0.01f, 0.0f }, ExitFade[0], ExitFade[1]) == 1.0f,
          "Speed-aware edge fading leaves ground contact and the complete near-car source region intact");

    FluidVulkanGpuExecutor Tail {};
    FluidCpuSimulationState TailState {};
    Check(Tail.Initialize({ 8u, 8u, 8u }, 0.25f, { 0.0f, 1.0f, 0.0f }), "Tail fade executor initialized");
    TailState.InitializeFixed({ 8u, 8u, 8u }, 0.25f, { 0.0f, 1.0f, 0.0f });
    Tail.SetIdleEarlyOutEnabled(true, 0.6f);
    Tail.SetFixedStepRateHz(30.0f);
    FluidStepSettings TailSettings {};
    TailSettings.PressureIterations = 2u;
    Sweep.Shape = ReleaseSourceShapeOrdinal::Sphere;
    Sweep.PositionMeters = { 0.0f, 0.8f, 0.0f };
    Sweep.Density = 1.0f;
    Sweep.Fuel = 0.0f;
    Tail.ExecuteStep(TailState, TailSettings, std::span(&Sweep, 1u), {}, {}, 1.0f / 30.0f);
    Tail.SetWindowTravelSpeedMps(12.0f);
    const auto MovingExitFeed = Tail.InspectVolumeGpuFeed();
    Tail.SetWindowTravelSpeedMps(0.0f);
    Check(Tail.InspectVolumeGpuFeed().WindowFadeGuardMeters == MovingExitFeed.WindowFadeGuardMeters &&
          MovingExitFeed.WindowFadeGuardMeters > 0.0f,
          "Braking retains the current tail's exit envelope instead of brightening its already faded cells");
    const auto Before = Tail.InspectTelemetry().CompletedTicks;
    Tail.ExecuteStep(TailState, TailSettings, {}, {}, {}, 1.0f / 120.0f);
    Check(Tail.InspectTelemetry().CompletedTicks == Before && Tail.InspectVolumeGpuFeed().RenderTransportSec > 0.0f &&
          Tail.InspectVolumeGpuFeed().RenderTransportSec < 1.0f / 30.0f,
          "Between-solve render transport advances without adding simulation dispatches");
    float Previous = Tail.InspectVolumeGpuFeed().ResidualOpacity01;
    float LargestDrop = 0.0f;
    bool Monotonic = true;
    for (uint32_t Tick = 0u; Tick < 80u; ++Tick)
    {
        Tail.ExecuteStep(TailState, TailSettings, {}, {}, {}, 1.0f / 120.0f);
        const float Opacity = Tail.InspectVolumeGpuFeed().ResidualOpacity01;
        LargestDrop = std::max(LargestDrop, Previous - Opacity);
        Monotonic = Monotonic && Opacity <= Previous;
        Previous = Opacity;
    }
    Check(Monotonic && LargestDrop < 0.05f && Previous == 0.0f && !Tail.InspectTelemetry().HasActiveFluid,
          "Residual opacity falls smoothly to zero before solver sleep, with no final-volume cutoff");
    const auto Volume = TailState.TileBank.BuildVolumeUniforms(FluidBoundaryOrdinal::InfiniteFloor, {});
    Check(EvaluateFluidWindowOpacityCpu(Volume, { 1.0f, 0.5f, 0.0f }) == 0.0f &&
          EvaluateFluidWindowOpacityCpu(Volume, { 0.95f, 0.5f, 0.0f }) < 0.02f &&
          EvaluateFluidWindowOpacityCpu(Volume, { 0.0f, 0.01f, 0.0f }) == 1.0f,
          "The last side cell becomes optically transparent while the ground contact remains visible");
}

int main(int ArgumentCount, char** Arguments)
{
    using namespace Frontier::SimulationSpace;
    using namespace Frontier::SimulationSpace::Fluid;
    using namespace Frontier::SimulationSpace::Deformable;
    using namespace Frontier::SimulationSpace::PhysicsSpace;
    using namespace Frontier::GeometricRaster;
    using namespace Frontier::Mathematics;

    std::cout << "=== Frontier Vehicle Tyre Physics + 3D FEM + Infinite World Smoke/Fire + GI Validation ===\n";

    // -----------------------------------------------------------------------------------------------------------------
    // TEST 1: Phase 1 Tyre Specification & Physical Constants Sanity
    // -----------------------------------------------------------------------------------------------------------------
    std::cout << "\n[Test 1] Phase 1 PacejkaTireSpecification 4-Node Thermal & Pyrolysis Defaults\n";
    {
        PacejkaTireSpecification spec {};
        Check(spec.ColdInflationPsi > 25.0f && spec.ColdInflationPsi < 50.0f, "ColdInflationPsi realistic (35 PSI)");
        Check(spec.SmokeOnsetTempK < spec.SmokeFullTempK, "Pyrolysis smoke onset < full temp");
        Check(spec.SmokeFullTempK < spec.IgnitionTempK, "Smoke full temp < rubber vapour ignition temp");
        Check(spec.IgnitionTempK < spec.BlowoutTempK, "Ignition temp < blowout temp");
        Check(spec.FlashThermalMassJPerK < spec.TreadThermalMassJPerK && spec.TreadThermalMassJPerK < spec.CarcassThermalMassJPerK,
              "4-node thermal mass hierarchy (C_flash < C_tread < C_carcass)");
    }

    // -----------------------------------------------------------------------------------------------------------------
    // TEST 2: Phase 2 3D Neo-Hookean FEM Softbody Tyres (Live PSI, Sidewall Shear, Blowout, Sleep Cache, LOD)
    // -----------------------------------------------------------------------------------------------------------------
    std::cout << "\n[Test 2] Phase 2 3D FEM Softbody Tyres (Live PSI, Shear, Blowout, Sleep Cache, LOD)\n";
    {
        VehicleTireDeformBridge fem {};
        VehicleTireLodPolicy policy {};
        policy.LiveFemMaxDistanceMeters  = 18.0f;
        policy.LiveXpbdMaxDistanceMeters = 45.0f;
        policy.MaxRealtimeSubsteps       = 4u;
        policy.AllowStationarySleepCache = true;
        fem.Initialize(policy, nullptr);
        Check(fem.Initialized(), "VehicleTireDeformBridge initialized");

        std::array<VehicleWheelDeformInput, 4u> inputs {};
        for (uint32_t i = 0u; i < 4u; ++i)
        {
            inputs[i].InContact           = true;
            inputs[i].VerticalLoadNewtons = 4200.0f;
            inputs[i].AngularVelocityRadS = 0.0f;
            inputs[i].CarcassTempKelvin   = 300.0f;
            inputs[i].ColdPressurePsi     = 35.0f;
            inputs[i].LivePressurePsi     = 35.0f;
            inputs[i].LateralForceNewtons = 0.0f;
            inputs[i].BlowoutActive       = false;
        }

        // First solve settles parked wheels
        fem.StepAllWheels(inputs, 1.0f / 60.0f, 0.016f, 8.0f);
        const auto telFirst = fem.InspectTelemetry(WheelCornerOrdinal::RearLeft);
        Check(telFirst.ActiveTier == WheelSolverTier::LiveFem3D, "Close camera (8m) selects LiveFem3D");
        Check(std::fabs(telFirst.EffectivePressurePsi - 35.0f) < 0.1f, "Live Ideal-Gas PSI fed directly into FEM");
        Check(!telFirst.SkippedViaSleepCache, "Initial solve runs FEM");

        // Second parked frame MUST hit stationary sleep cache (0.00 ms!)
        const auto tSleep0 = std::chrono::steady_clock::now();
        fem.StepAllWheels(inputs, 1.0f / 60.0f, 0.033f, 8.0f);
        const auto tSleep1 = std::chrono::steady_clock::now();
        const double sleepUs = std::chrono::duration<double, std::micro>(tSleep1 - tSleep0).count();
        const auto telParked = fem.InspectTelemetry(WheelCornerOrdinal::RearLeft);
        Check(telParked.SkippedViaSleepCache, "Parked wheel hits stationary sleep cache (0.00 ms)");
        std::cout << "    [Info] Parked 4-wheel FEM sleep-cache time = " << sleepUs << " us\n";

        // High-G drift with hot tyre + lateral load + pressure rise
        for (uint32_t i = 0u; i < 4u; ++i)
        {
            inputs[i].AngularVelocityRadS = 24.0f;
            inputs[i].CarcassTempKelvin   = 445.0f;
            inputs[i].LivePressurePsi     = 41.5f;
            inputs[i].LateralForceNewtons = 3900.0f;
        }
        const auto tDrift0 = std::chrono::steady_clock::now();
        fem.StepAllWheels(inputs, 1.0f / 60.0f, 0.050f, 8.0f);
        const auto tDrift1 = std::chrono::steady_clock::now();
        const double driftMs = std::chrono::duration<double, std::milli>(tDrift1 - tDrift0).count();
        const auto telDrift = fem.InspectTelemetry(WheelCornerOrdinal::RearLeft);
        Check(!telDrift.SkippedViaSleepCache, "Active drifting wheel wakes FEM solver");
        Check(telDrift.SidewallShearMeters > 0.01f, "Drift lateral force generates realistic sidewall shear");
        Check(std::fabs(telDrift.EffectivePressurePsi - 41.5f) < 0.1f, "Hot Ideal-Gas PSI propagated to FEM");
        std::cout << "    [Info] Active 4-wheel 3D FEM drift step = " << driftMs << " ms, shear = "
                  << (telDrift.SidewallShearMeters * 1000.0f) << " mm\n";

        // Blowout collapse test
        inputs[2].BlowoutActive   = true;
        inputs[2].LivePressurePsi = 0.0f;
        fem.StepAllWheels(inputs, 1.0f / 60.0f, 0.066f, 8.0f);
        const auto telBlowout = fem.InspectTelemetry(WheelCornerOrdinal::RearLeft);
        Check(telBlowout.EffectivePressurePsi <= 0.01f, "Blowout collapses FEM pneumatic pressure to 0 PSI");
        Check(telBlowout.SidewallShearMeters > telDrift.SidewallShearMeters, "Blowout softens lateral sidewall stiffness");

        // Distance LOD test
        fem.StepAllWheels(inputs, 1.0f / 60.0f, 0.083f, 30.0f);
        Check(fem.InspectTelemetry(WheelCornerOrdinal::FrontLeft).ActiveTier == WheelSolverTier::LivePneumaticXpbd,
              "Mid-distance (30m) auto-switches to LivePneumaticXpbd");
        Check(fem.SelectTierForDistance(60.0f) == WheelSolverTier::LivePneumaticXpbd,
              "Far distance (60m) safely falls back to LivePneumaticXpbd when no baked VAT atlas is bound");
    }

    // -----------------------------------------------------------------------------------------------------------------
    // TEST 3 & 4: Infinite World-Space Tyre Smoke & Fire + 0.00 ms Idle Early-Out + Dynamic GI Fire Lights
    // -----------------------------------------------------------------------------------------------------------------
    std::cout << "\n[Test 3 & 4] Infinite World-Space Smoke/Fire, Idle Early-Out, World Relocation & GI Fire Lights\n";
    {
        VehicleTyreFluidCoupling coupling {};
        VehicleTyreFluidConfiguration cfg {};
        cfg.GridCells          = { 32u, 14u, 32u }; // Fast headless CPU validation resolution
        cfg.CellSizeMeters     = 0.35f;
        cfg.FixedFluidStepHz   = 30.0f;
        cfg.PressureIterations = 10u;
        cfg.FireConfirmationSec = 0.0f; // This fixture supplies already-burning bulk rubber.
        cfg.EnableGiFireLights = true;
        cfg.EnableIdleEarlyOut = true;

        Check(coupling.Initialize(cfg, { 0.0f, 0.0f, 0.0f }), "VehicleTyreFluidCoupling initialized");

        WorldSceneSpecification worldScene {};
        const uint64_t initialStaticGen  = worldScene.StaticLightGeneration;
        const uint64_t initialDynamicGen = worldScene.DynamicLightGeneration;

        // 3A. Cold idle driving: MUST skip 100% of fluid dispatches (0.00 ms!) and add 0 GI lights
        std::array<WheelCornerReading, 4u> coldCorners {
            MakeCorner( 1.3f,  0.8f, 0.0f, 305.0f, 308.0f, 302.0f, 300.0f, 35.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 4000.0f, 0.0f, 20.0f, false),
            MakeCorner( 1.3f, -0.8f, 0.0f, 305.0f, 308.0f, 302.0f, 300.0f, 35.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 4000.0f, 0.0f, 20.0f, false),
            MakeCorner(-1.3f,  0.8f, 0.0f, 305.0f, 308.0f, 302.0f, 300.0f, 35.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 4000.0f, 0.0f, 20.0f, false),
            MakeCorner(-1.3f, -0.8f, 0.0f, 305.0f, 308.0f, 302.0f, 300.0f, 35.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 4000.0f, 0.0f, 20.0f, false)
        };
        const RigidOrientationQuaternion identQ { 0.0f, 0.0f, 0.0f, 1.0f };

        const auto tIdle0 = std::chrono::steady_clock::now();
        for (int f = 0; f < 120; ++f)
        {
            coupling.StepFromVehicleCorners(
                { static_cast<float>(f) * 0.25f, 0.0f, 0.45f },
                identQ,
                { 15.0f, 0.0f, 0.0f },
                coldCorners,
                1.0f / 60.0f,
                &worldScene);
        }
        const auto tIdle1 = std::chrono::steady_clock::now();
        const double idleUsPerFrame = std::chrono::duration<double, std::micro>(tIdle1 - tIdle0).count() / 120.0;
        const auto telIdle = coupling.InspectTelemetry();
        Check(telIdle.FluidStepCount == 0ull, "Idle early-out executes 0 fluid steps when tyres are cold");
        Check(telIdle.IdleSkippedTicks == 120ull, "All 120 cold ticks skipped cleanly");
        Check(!telIdle.FluidActive, "FluidActive is false when idle (0.00 ms raymarch skip)");
        Check(worldScene.PointLights.empty(), "Zero GI fire lights registered when tyres are cold");
        Check(worldScene.StaticLightGeneration == initialStaticGen, "StaticLightGeneration untouched (0 clipmap rebakes)");
        std::cout << "    [Info] Idle cruising overhead = " << idleUsPerFrame << " us/frame\n";

        // 3B. Rear-tyre burnout + drift turn + tyre fire ignition
        const float startX = 30.0f;
        std::array<WheelCornerReading, 4u> burnCorners {
            MakeCorner(startX + 1.3f,  0.8f, 0.0f, 360.0f, 375.0f, 340.0f, 330.0f, 38.2f, 0.0f,  0.0f,  0.0f,  0.0f,  0.0f, 3800.0f,  400.0f, 18.0f, false),
            MakeCorner(startX + 1.3f, -0.8f, 0.0f, 360.0f, 375.0f, 340.0f, 330.0f, 38.2f, 0.0f,  0.0f,  0.0f,  0.0f,  0.0f, 3800.0f,  400.0f, 18.0f, false),
            MakeCorner(startX - 1.3f,  0.8f, 0.0f, 625.0f, 650.0f, 540.0f, 470.0f, 51.4f, 1.35f, 1.25f, 0.82f, 14.0f, 6.5f, 4400.0f, 3400.0f, 88.0f, false),
            MakeCorner(startX - 1.3f, -0.8f, 0.0f, 635.0f, 660.0f, 550.0f, 480.0f, 52.1f, 1.45f, 1.35f, 0.88f, 14.0f, 6.5f, 4400.0f, 3400.0f, 92.0f, false)
        };

        // Step 12 frames (0.2s) while turning & drifting across multiple world cells
        for (int f = 0; f < 12; ++f)
        {
            const float dx = static_cast<float>(f) * 0.30f;
            const float dy = static_cast<float>(f) * 0.22f;
            for (uint32_t c = 0u; c < 4u; ++c)
            {
                burnCorners[c].ContactPointWorldM.X += 0.30f;
                burnCorners[c].ContactPointWorldM.Y += 0.22f;
            }
            const float yaw = static_cast<float>(f) * 0.14f;
            const RigidOrientationQuaternion turnQ { 0.0f, 0.0f, std::sin(yaw * 0.5f), std::cos(yaw * 0.5f) };
            coupling.StepFromVehicleCorners(
                { startX + dx, dy, 0.45f },
                turnQ,
                { 9.0f, 6.5f, 0.0f },
                burnCorners,
                1.0f / 60.0f,
                &worldScene);
        }

        // Reduced heat is an injection rate, not an instant flame-temperature assignment. Give this
        // already-burning fixture time to establish combustion rather than demanding a flash after 0.2 s.
        const RigidOrientationQuaternion LastBurnRotation { 0.0f, 0.0f, std::sin(11.0f * 0.07f), std::cos(11.0f * 0.07f) };
        for (uint32_t Tick = 0u; Tick < 90u; ++Tick)
        {
            coupling.StepFromVehicleCorners({ startX + 3.3f, 2.42f, 0.45f }, LastBurnRotation,
                {}, burnCorners, 1.0f / 60.0f, &worldScene);
        }

        const auto telBurn = coupling.InspectTelemetry();
        Check(telBurn.FluidActive, "FluidActive transitions true during burnout/fire");
        Check(telBurn.ActiveSmokeWheels == 2u, "Both smoking rear tyres coupled (ActiveSmokeWheels == 2)");
        Check(telBurn.ActiveFireWheels == 2u, "Both burning rear tyres coupled (ActiveFireWheels == 2)");
        Check(telBurn.ActiveColliderCount == 1u, "One moving chassis OBB obstructs the fluid");
        Check(telBurn.FluidStepCount >= 5ull, "30 Hz fluid cadence stepped smoothly during 60 Hz ticks");
        Check(telBurn.RelocationCount > 0ull, "Infinite world-space grid relocated by whole cells as car turned");
        Check(telBurn.ResidentSparseTiles > 0u, "SparseTileBank pinned active world tiles");

        // Verify world-space smoke density & temperature actually accumulated in the fluid volume!
        float peakDensity = 0.0f;
        float peakTemp    = 0.0f;
        size_t PeakDensityIndex = 0u;
        size_t DensityIndex = 0u;
        for (const auto& cell : coupling.InspectHeadlessState().State.Cells)
        {
            if (cell[0] > peakDensity) PeakDensityIndex = DensityIndex;
            ++DensityIndex;
            peakDensity = std::max(peakDensity, cell[0]);
            peakTemp    = std::max(peakTemp, cell[1]);
        }
        Check(peakDensity > 0.25f, "Dense rubber pyrolysis smoke accumulated in world-space volume");
        Check(peakTemp > 1.15f, "Burning tyre flame temperature exceeds combustion threshold in volume");
        std::cout << "    [Info] World-space volume peakDensity = " << peakDensity
                  << ", peakTemp = " << peakTemp
                  << ", relocations = " << telBurn.RelocationCount
                  << ", sparseTiles = " << telBurn.ResidentSparseTiles << "\n";

        // Verify GI Dynamic Fire Lights registered properly!
        Check(telBurn.RegisteredGiFireLights == 2u, "2 burning rear tyres registered 2 dynamic GI point lights");
        Check(worldScene.PointLights.size() == 2u, "WorldSceneSpecification::PointLights holds both tyre fire lights");
        Check(worldScene.DynamicLightGeneration > initialDynamicGen, "DynamicLightGeneration incremented for live GI updates");
        Check(worldScene.StaticLightGeneration == initialStaticGen, "StaticLightGeneration UNCHANGED (0 static clipmap invalidations!)");
        if (worldScene.PointLights.size() == 2u)
        {
            const auto& L0 = worldScene.PointLights[0];
            Check(L0.Mobility == LightMobility::Dynamic, "Fire point light mobility is LightMobility::Dynamic");
            Check(L0.LightRigGroupId == VehicleTyreFluidCoupling::kTyreFireLightRigGroupId, "Fire light tagged with 'TFIR' rig group");
            Check(L0.Intensity > 0.0f && L0.Intensity <= 5.0f && L0.RangeMeters <= 3.5f, "Tyre fire light is nonzero but bounded in intensity and local range");
            Check(L0.Color.R > L0.Color.G && L0.Color.G > L0.Color.B, "Fire light has warm blackbody flame chromaticity");
        }

        // Verify Volumetric Shadowing (SunOpticalDepth) & Fire Radiance on active volume (Phase 5!)
        const auto& cpuSim = coupling.InspectHeadlessState();
        FluidVolumeRenderSettings renderCfg {};
        renderCfg.DensityScale   = 2.35f;
        renderCfg.Absorption     = 1.35f;
        renderCfg.FireIntensity  = 2.85f;
        renderCfg.FireThreshold  = 0.85f;
        renderCfg.ShadowSteps    = 8u;
        const auto volUbo = cpuSim.TileBank.BuildVolumeUniforms(FluidBoundaryOrdinal::InfiniteFloor, {});
        const auto cam    = BuildFluidPerspectiveCamera(
            { startX + 3.0f, 3.5f, 6.0f },
            { startX + 2.0f, 0.8f, 1.5f },
            0.785398f,
            640u,
            360u);
        const auto rayUbo = BuildFluidVolumeRaymarchUniforms(volUbo, renderCfg, cam, false, 1u);
        const std::array<float, 3> halfExt {
            static_cast<float>(volUbo.GridBoundary[0]) * volUbo.GridCentreCellSize[3] * 0.5f,
            static_cast<float>(volUbo.GridBoundary[1]) * volUbo.GridCentreCellSize[3] * 0.5f,
            static_cast<float>(volUbo.GridBoundary[2]) * volUbo.GridCentreCellSize[3] * 0.5f
        };
        const std::array<float, 3> boxMin {
            volUbo.GridCentreCellSize[0] - halfExt[0],
            volUbo.GridCentreCellSize[1] - halfExt[1],
            volUbo.GridCentreCellSize[2] - halfExt[2]
        };
        const std::array<float, 3> boxMax {
            volUbo.GridCentreCellSize[0] + halfExt[0],
            volUbo.GridCentreCellSize[1] + halfExt[1],
            volUbo.GridCentreCellSize[2] + halfExt[2]
        };
        // Project the occupied smoke centre along the sun direction onto tarmac. A fixed contact-point
        // ray can miss a narrow advected plume; that was only reliable with the earlier oversized sources.
        const uint32_t PeakX = static_cast<uint32_t>(PeakDensityIndex % cpuSim.State.Width);
        const uint32_t PeakY = static_cast<uint32_t>((PeakDensityIndex / cpuSim.State.Width) % cpuSim.State.Height);
        const uint32_t PeakZ = static_cast<uint32_t>(PeakDensityIndex / (cpuSim.State.Width * cpuSim.State.Height));
        const float CellSize = volUbo.GridCentreCellSize[3];
        const float PeakHeight = boxMin[1] + (static_cast<float>(PeakY) + 0.5f) * CellSize;
        const float SunDistance = (PeakHeight - 0.05f) / rayUbo.LightDirectionIntensity[1];
        const std::array<float, 3> shadowSampleWorld {
            boxMin[0] + (static_cast<float>(PeakX) + 0.5f) * CellSize - rayUbo.LightDirectionIntensity[0] * SunDistance,
            0.05f,
            boxMin[2] + (static_cast<float>(PeakZ) + 0.5f) * CellSize - rayUbo.LightDirectionIntensity[2] * SunDistance
        };
        const float sunTau = EvaluateSunOpticalDepthCpu(rayUbo, cpuSim.State, shadowSampleWorld, boxMin, boxMax);
        const auto fireRgb = EvaluateFireRadianceCpu(rayUbo, peakTemp);
        Check(sunTau > 0.01f, "Actual occupied smoke casts nonzero sun optical-depth shadow along its projected sun ray");
        Check(fireRgb[0] > 0.5f && fireRgb[0] > fireRgb[2], "Volumetric fire radiance outputs hot orange-yellow flame emission");
        std::cout << "    [Info] Tarmac cast smoke shadow optical depth tau = " << sunTau
                  << " (transmittance = " << std::exp(-sunTau) << "), fireRadiance = ("
                  << fireRgb[0] << ", " << fireRgb[1] << ", " << fireRgb[2] << ")\n";

        // 3C. Extinguish fire -> verify clean GI point light removal without touching static lights
        coupling.StepFromVehicleCorners({ startX + 4.0f, 2.8f, 0.45f }, identQ, { 10.0f, 0.0f, 0.0f }, coldCorners, 1.0f / 60.0f, &worldScene);
        Check(worldScene.PointLights.empty(), "Extinguished tyre fire cleanly removes dynamic GI point lights");
        Check(worldScene.StaticLightGeneration == initialStaticGen, "StaticLightGeneration still untouched after fire extinguish");
    }

    // -----------------------------------------------------------------------------------------------------------------
    // TEST 5: Source hysteresis, thermal separation, six-slot budgeting, paired flame seats and moving idle shutdown
    // -----------------------------------------------------------------------------------------------------------------
    std::cout << "\n[Test 5] Unified Fluid Source Projection Regressions\n";
    {
        const VehicleTyreFluidConfiguration Defaults {};
        Check(Defaults.GridCells == std::array<uint32_t, 3>{ 96u, 32u, 96u } && Defaults.PressureIterations == 12u,
              "AutoSpace uses the budgeted 96x32x96 grid and 12 pressure sweeps");
        Check(Defaults.FixedFluidStepHz == 30.0f && Defaults.IdleSleepGraceSec == 4.0f && Defaults.UseMacCormack,
              "30 Hz MacCormack solver uses a four second residual tail");
        Check(sizeof(FluidInjectUniformBlock) == 560u && sizeof(FluidSunTransmittanceUniformBlock) == 208u,
              "Injection and sunlight shader uniform byte sizes remain compatible");

        VehicleTyreFluidCoupling Projection {};
        VehicleTyreFluidConfiguration Configuration {};
        Configuration.GridCells          = { 12u, 8u, 12u };
        Configuration.FixedFluidStepHz   = 0.0f;
        Configuration.PressureIterations = 4u;
        Configuration.IdleSleepGraceSec  = 0.5f;
        Configuration.FireConfirmationSec = 0.0f;
        Check(Projection.Initialize(Configuration), "Compact source-projection validation initialized");
        WorldSceneSpecification Lighting {};
        const uint64_t StaticGeneration = Lighting.StaticLightGeneration;
        std::array<WheelCornerReading, 4u> Corners {};
        for (uint32_t Corner = 0u; Corner < 4u; ++Corner)
        {
            Corners[Corner].InContact = true;
            Corners[Corner].ContactPointWorldM = { (Corner < 2u) ? 1.30f : -1.30f, (Corner & 1u) ? -0.8f : 0.8f, 0.0f };
            Corners[Corner].WheelHubLocalMeters = { Corners[Corner].ContactPointWorldM.X, Corners[Corner].ContactPointWorldM.Y, 0.34f };
        }
        const auto ColdCorners = Corners;
        const RigidOrientationQuaternion Rotation { 0.0f, 0.0f, 0.0f, 1.0f };
        const auto Advance = [&](uint32_t Ticks, const Axis3D& Velocity = Axis3D{ 10.0f, 3.0f, 0.0f })
        {
            for (uint32_t Tick = 0u; Tick < Ticks; ++Tick)
            {
                Projection.StepFromVehicleCorners({ 0.0f, 0.0f, 0.45f }, Rotation, Velocity, Corners, 1.0f / 60.0f, &Lighting);
            }
        };

        Corners[2].LongitudinalForceN = 3000.0f;
        Corners[2].VerticalLoadNewtons = 3800.0f;
        Corners[2].FlashTempKelvin = 480.0f;
        Corners[2].SlipSpeedMps = 1.0f;
        Advance(20u);
        Check(!Projection.InspectTelemetry().FluidActive, "Three kilowatts cannot engage a previously inactive tyre");
        Corners[2].LongitudinalForceN = 5000.0f;
        Advance(20u);
        Check(Projection.InspectTelemetry().ActiveSmokeWheels == 1u, "Hot loaded rubber with five kilowatts of sliding can engage smoke");
        Corners[2].LongitudinalForceN = 3000.0f;
        Advance(20u);
        Check(Projection.InspectTelemetry().ActiveSmokeWheels == 1u, "An engaged hot tyre keeps smoking above the 2.4 kilowatt release threshold");
        const float PreviousFlux = Projection.InspectTelemetry().TotalSmokeFlux;
        Corners[2].LongitudinalForceN = 0.0f;
        Advance(1u);
        Check(Projection.InspectTelemetry().TotalSmokeFlux > 0.0f && Projection.InspectTelemetry().TotalSmokeFlux < PreviousFlux,
              "Release uses a falling ramp instead of an instantaneous cutoff");
        Advance(80u);
        Check(!Projection.InspectTelemetry().FluidActive, "The compact idle grace expires after release");

        for (auto& Corner : Corners)
        {
            Corner.SmokeEmissionRate = 1.0f;
            Corner.SlipSpeedMps = 8.0f;
            Corner.VerticalLoadNewtons = 3800.0f;
            Corner.FlashTempKelvin = 850.0f;
            Corner.TreadTempKelvin = 650.0f;
        }
        Advance(25u);
        const auto SmokeSources = Projection.InspectLastSources();
        Check(SmokeSources.size() == kMaximumReleaseSources, "Four smoking tyres plus two prioritized arches fill exactly six slots");
        float DensitySum = 0.0f;
        bool SmokeThermalsValid = true;
        uint32_t ArchCount = 0u;
        for (const auto& Source : SmokeSources)
        {
            DensitySum += Source.Density;
            SmokeThermalsValid = SmokeThermalsValid && Source.Fuel == 0.0f &&
                Source.Temperature < Projection.InspectFluidStepSettings().FireThreshold * 0.65f;
            if (Source.SourceId.starts_with("arch_")) ++ArchCount;
        }
        Check(ArchCount == 2u, "Arch selection respects the existing injection ABI");
        Check(std::fabs(DensitySum - Projection.InspectTelemetry().TotalSmokeFlux * Configuration.SmokeGain) < 1.0e-3f,
              "Unselected arch shares stay at the tyre instead of losing smoke density");
        Check(SmokeThermalsValid, "Hot non-burning rubber cannot become incandescent fire or a fire-glow field");

        for (auto& Corner : Corners)
        {
            Corner.TireFireIntensity01 = 0.8f;
            Corner.FireFuelRate = 1.0f;
        }
        Advance(1u);
        uint32_t FlamePairs = 0u;
        bool FlamePairOffsetsValid = true;
        for (const auto& Source : Projection.InspectLastSources())
        {
            if (Source.Shape != ReleaseSourceShapeOrdinal::SpherePair) continue;
            ++FlamePairs;
            const float OffsetLength = std::sqrt(Source.Orientation[0] * Source.Orientation[0] +
                Source.Orientation[1] * Source.Orientation[1] + Source.Orientation[2] * Source.Orientation[2]);
            FlamePairOffsetsValid = FlamePairOffsetsValid && OffsetLength > 0.15f && Source.Fuel > 0.0f;
        }
        Check(FlamePairs == 4u && Projection.InspectLastSources().size() <= kMaximumReleaseSources,
              "All four burning tyres receive two flame seats without dropping a wheel or increasing the uniform ABI");
        Check(FlamePairOffsetsValid, "Sidewall and trailing-tread flame seats are spatially separated and fueled");
        Check(Lighting.PointLights.size() == 4u && Lighting.StaticLightGeneration == StaticGeneration,
              "Four TFIR lights affect dynamic lighting only");

        FluidReleaseSourceParameters Pair {};
        Pair.Shape = ReleaseSourceShapeOrdinal::SpherePair;
        Pair.PositionMeters = { 0.0f, 0.0f, 0.0f };
        Pair.Orientation = { 0.30f, 0.0f, 0.0f };
        Pair.RadiusMeters = 0.12f;
        Pair.Jitter = 0.0f;
        FluidVolumeUniformBlock Volume {};
        Volume.GridCentreCellSize[3] = 0.05f;
        const std::array<FluidReleaseSourceParameters, 1> PairSources { Pair };
        const auto Uniforms = BuildFluidInjectUniforms(Volume, 1u, PairSources, 1.0f / 30.0f, 0.0f);
        Check(std::fabs(EvaluateReleaseSourceMaskCpu(Uniforms, 0, { 0.30f, 0.0f, 0.0f }) - 0.6f) < 1.0e-5f &&
              std::fabs(EvaluateReleaseSourceMaskCpu(Uniforms, 0, { -0.30f, 0.0f, 0.0f }) - 0.4f) < 1.0e-5f,
              "Paired injection preserves the reference's 60/40 sidewall/tread weighting");
        Check(EvaluateReleaseSourceMaskCpu(Uniforms, 0, { 0.0f, 0.0f, 0.0f }) == 0.0f,
              "A paired source is two seats, not a larger replacement sphere");

        constexpr uint32_t Width = 320u;
        constexpr uint32_t Height = 96u;
        std::vector<uint8_t> MaskPixels(Width * Height * 4u, 255u);
        for (uint32_t Y = 0u; Y < Height; ++Y)
        {
            for (uint32_t X = 0u; X < Width; ++X)
            {
                const float Mask = EvaluateReleaseSourceMaskCpu(Uniforms, 0, {
                    (static_cast<float>(X) + 0.5f) / static_cast<float>(Width) * 1.20f - 0.60f,
                    (static_cast<float>(Y) + 0.5f) / static_cast<float>(Height) * 0.36f - 0.18f,
                    0.0f
                });
                const size_t Pixel = (static_cast<size_t>(Y) * Width + X) * 4u;
                MaskPixels[Pixel] = static_cast<uint8_t>(18.0f + Mask * 230.0f);
                MaskPixels[Pixel + 1u] = static_cast<uint8_t>(20.0f + Mask * 130.0f);
                MaskPixels[Pixel + 2u] = static_cast<uint8_t>(24.0f + Mask * 30.0f);
            }
        }
        const std::filesystem::path OutputDirectory = "Exhibits/Images/VehicleTyreFluid";
        std::filesystem::create_directories(OutputDirectory);
        Check(Frontier::Codecs::WriteLosslessRgba8PngFile(OutputDirectory / "FlameSeatMask.png", Width, Height, MaskPixels),
              "Deterministic paired-source mask PNG written (source-mask diagnostic, not a viewport capture)");

        Corners = ColdCorners;
        Advance(120u, { 12.0f, 0.0f, 0.0f });
        Check(!Projection.InspectTelemetry().FluidActive && Lighting.PointLights.empty(),
              "The momentum-only chassis wake cannot prevent sleep or retain TFIR lights while cruising");
        const uint64_t SleepingSteps = Projection.InspectTelemetry().FluidStepCount;
        Advance(10u, { 12.0f, 0.0f, 0.0f });
        Check(Projection.InspectTelemetry().FluidStepCount == SleepingSteps, "Sleeping cruise ticks perform no further fluid steps");

        Configuration.FixedFluidStepHz = 30.0f;
        Check(Projection.Initialize(Configuration), "Fixed-rate source validation reinitialized");
        Corners[2].SmokeEmissionRate = 1.0f;
        Corners[2].SlipSpeedMps = 8.0f;
        Corners[2].VerticalLoadNewtons = 3800.0f;
        Corners[2].FlashTempKelvin = 480.0f;
        Projection.StepFromVehicleCorners({}, Rotation, { 10.0f, 3.0f, 0.0f }, Corners, 1.0f / 15.0f);
        Check(Projection.InspectTelemetry().FluidStepCount == 1u, "A long game tick executes at most one fluid step");
        const auto Feed = Projection.InspectVolumeGpuFeed();
        Check(Feed.SunGridCells == std::array<uint32_t, 3>{ 6u, 4u, 6u }, "The native solver publishes half-resolution sunlight dimensions");
        Check(!Feed.GpuResident && Feed.StateViewHandle == 0u, "CPU-only validation never claims a resident GPU volume");

        Corners[2].AngularVelocityRadS = 10.0f / 0.34f;
        Projection.StepFromVehicleCorners({}, Rotation, { 10.0f, 0.0f, 0.0f }, Corners, 1.0f / 60.0f);
        Check(std::fabs(Projection.InspectLastSources()[0].VelocityMps[0] - 2.8f) < 1.0e-4f,
              "Rolling tread subtracts carried road speed before the bounded fling share");
        Corners[2].AngularVelocityRadS = 1000.0f;
        Projection.StepFromVehicleCorners({}, Rotation, {}, Corners, 1.0f / 60.0f);
        Check(std::fabs(Projection.InspectLastSources()[0].VelocityMps[0] + 2.0f) < 1.0e-4f,
              "Positive tread fling remains capped at two metres per second");
        Corners[2].AngularVelocityRadS = -1000.0f;
        Projection.StepFromVehicleCorners({}, Rotation, {}, Corners, 1.0f / 60.0f);
        Check(std::fabs(Projection.InspectLastSources()[0].VelocityMps[0] - 2.0f) < 1.0e-4f,
              "Reverse tread fling remains capped at two metres per second");
        const auto BeforeBudgetTicks = Projection.InspectTelemetry().FluidStepCount;
        Projection.ConfigurePresentationOrdinal(17u);
        for (uint32_t Substep = 0u; Substep < 4u; ++Substep)
        {
            Projection.ConfigurePresentationOrdinal(17u);
            Projection.StepFromVehicleCorners({}, Rotation, { 10.0f, 3.0f, 0.0f }, Corners, 1.0f / 15.0f);
        }
        Check(Projection.InspectTelemetry().FluidStepCount == BeforeBudgetTicks + 1u,
              "Fixed callbacks sharing a presentation ordinal cannot multiply solver work");
        Projection.ConfigurePresentationOrdinal(18u);
        Projection.StepFromVehicleCorners({}, Rotation, {}, Corners, 1.0f / 60.0f);
        Check(Projection.InspectTelemetry().FluidStepCount == BeforeBudgetTicks + 2u,
              "A new presentation ordinal restores the one-step solver budget");
    }

    VerifyChassisObstructionCpu();
    VerifySmokeMotionCpu();
    VerifyFlightAndCombustionCpu();
    VerifySmokeTransportCpu();

    if (ArgumentCount > 1 && std::string_view(Arguments[1]) == "--gpu")
    {
#if FRONTIER_FLUID_HAS_VULKAN && FRONTIER_SIM_OVERLAY_HAS_VULKAN
        VerifyNativeFluidOcclusion(
            (ArgumentCount > 2) ? std::filesystem::path(Arguments[2]) : std::filesystem::path("CompiledShaders"),
            (ArgumentCount > 3) ? std::filesystem::path(Arguments[3]) : std::filesystem::path{});
#else
        Check(false, "--gpu requires a build with Vulkan headers and volk");
#endif
    }

    std::cout << "\n=== Validation Complete: passed=" << gPassed << ", failures=" << gFailures << " ===\n";
    return (gFailures == 0) ? 0 : 1;
}
