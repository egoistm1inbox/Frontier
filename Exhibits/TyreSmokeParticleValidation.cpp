/*============================================================================================================================================
                                                    TYRESMOKEPARTICLEVALIDATION.CPP
============================================================================================================================================*/
// 🧩 Validation harness for the bounded tyre-smoke particle redo: VRAM ceiling, depth occlusion, free-list
//    recycle, idle sleep, rolling anchor, and chassis push-out. Mirrors VehicleTyreSmokeValidation structure.

#include "Engine/Codecs/LosslessPngEncoder.h"
#include "Engine/ParticleSpace/ParticleGpuRenderer.h"
#include "Engine/ParticleSpace/TyreSmokeParticleSystem.h"
#include "Engine/SimulationSpace/PhysicsSpace/VehicleDynamicsSolver.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <filesystem>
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
    w.InContact = true;
    w.ContactPointWorldM = { posX, posY, posZ };
    w.VerticalLoadNewtons = loadN;
    w.LateralForceN = fyN;
    w.LongitudinalForceN = 1800.0f;
    w.AngularVelocityRadS = omegaRadS;
    w.TreadTempKelvin = treadTempK;
    w.FlashTempKelvin = flashTempK;
    w.CarcassTempKelvin = carcassTempK;
    w.GasTempKelvin = gasTempK;
    w.InflationPressurePsi = pressurePsi;
    w.SmokeEmissionRate = smokeRate;
    w.FireFuelRate = fireFuel;
    w.TireFireIntensity01 = fireIntensity;
    w.BlowoutActive = blowout;
    w.GroundSlipVelocityWorldMps = { slipVelX, slipVelY, 0.0f };
    w.SlipSpeedMps = std::hypot(slipVelX, slipVelY);
    return w;
}

} // namespace

int main(int ArgumentCount, char** Arguments)
{
    using namespace Frontier::ParticleSpace;
    using namespace Frontier::SimulationSpace::PhysicsSpace;
    using namespace Frontier::Mathematics;

    (void)ArgumentCount;
    (void)Arguments;

    std::cout << "=== Frontier Bounded Tyre-Smoke Particle Redo Validation ===\n";

    // -----------------------------------------------------------------------------------------------------------------
    // TEST 1: VRAM ceiling — pool never exceeds its hard cap, even under sustained burnout
    // -----------------------------------------------------------------------------------------------------------------
    std::cout << "\n[Test 1] VRAM Ceiling (Attempt-1 Blowout Regression)\n";
    {
        TyreSmokeParticleSystem smoke {};
        TyreSmokeParticleConfiguration cfg {};
        cfg.Capacity = 2048u;
        cfg.FixedStepHz = 0.0f;
        cfg.IdleSleepGraceSec = 0.5f;
        Check(smoke.Initialize(cfg, { 0.0f, 0.0f, 0.0f }), "Bounded smoke pool initialized");
        Check(smoke.QueryAllocatedBytes() == 2048ull * sizeof(TyreSmokeParticleRecord),
              "VRAM footprint equals capacity x 48 B (no unbounded growth)");
        Check(smoke.QueryAllocatedBytes() < 128ull * 1024ull, "2048-puff pool stays under 128 KiB VRAM");
        Check(smoke.InspectTelemetry().AllocatedBytes == smoke.QueryAllocatedBytes(),
              "Telemetry VRAM matches pool query");

        std::array<WheelCornerReading, 4u> burn {
            MakeCorner(1.3f, 0.8f, 0.0f, 360.0f, 375.0f, 340.0f, 330.0f, 38.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 3800.0f, 400.0f, 18.0f, false),
            MakeCorner(1.3f, -0.8f, 0.0f, 360.0f, 375.0f, 340.0f, 330.0f, 38.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 3800.0f, 400.0f, 18.0f, false),
            MakeCorner(-1.3f, 0.8f, 0.0f, 625.0f, 650.0f, 540.0f, 470.0f, 51.4f, 1.35f, 1.25f, 0.82f, 14.0f, 6.5f, 4400.0f, 3400.0f, 88.0f, false),
            MakeCorner(-1.3f, -0.8f, 0.0f, 635.0f, 660.0f, 550.0f, 480.0f, 52.1f, 1.45f, 1.35f, 0.88f, 14.0f, 6.5f, 4400.0f, 3400.0f, 92.0f, false)
        };
        const RigidOrientationQuaternion identQ { 0.0f, 0.0f, 0.0f, 1.0f };
        bool vramBounded = true;
        for (int f = 0; f < 600; ++f)
        {
            smoke.StepFromVehicleCorners({ static_cast<float>(f) * 0.05f, 0.0f, 0.45f }, identQ, { 9.0f, 0.0f, 0.0f }, burn, 1.0f / 60.0f);
            vramBounded = vramBounded && (smoke.QueryAllocatedBytes() == 2048ull * sizeof(TyreSmokeParticleRecord));
            vramBounded = vramBounded && (smoke.InspectTelemetry().ActiveCount <= 2048u);
            vramBounded = vramBounded && (smoke.InspectParticles().size() == 2048u);
        }
        Check(vramBounded, "600-tick burnout never exceeds the 2048-puff VRAM ceiling");
        Check(smoke.InspectTelemetry().SpawnedCount > 0ull, "Burnout spawned smoke puffs from the bounded pool");
        std::cout << "    [Info] Spawned=" << smoke.InspectTelemetry().SpawnedCount
                  << ", Killed=" << smoke.InspectTelemetry().KilledCount
                  << ", Dropped=" << smoke.InspectTelemetry().DroppedSpawnCount
                  << ", Active=" << smoke.InspectTelemetry().ActiveCount << "\n";
    }

    // -----------------------------------------------------------------------------------------------------------------
    // TEST 2: Depth occlusion — smoke behind opaque depth is discarded, smoke beside it stays visible
    // -----------------------------------------------------------------------------------------------------------------
    std::cout << "\n[Test 2] Depth Occlusion (Attempt-1 In-Front Regression)\n";
    {
        // Camera at origin looking down +Z (Y-up). Opaque fender at depth 3 m.
        const std::array<float, 3> cam { 0.0f, 1.5f, -4.0f };
        const std::array<float, 3> fwd { 0.0f, 0.0f, 1.0f };
        const std::array<float, 3> behindFender { 0.0f, 1.5f, 1.0f };  // depth 5 m, behind 3 m occluder
        const std::array<float, 3> besideFender { 2.0f, 1.5f, 1.0f };  // depth 5 m, beside occluder (no hit)
        const std::array<float, 3> inFront { 0.0f, 1.5f, -2.0f };      // depth 2 m, in front of occluder
        Check(TyreSmokeParticleSystem::IsOccludedCpu(behindFender, cam, fwd, 3.0f),
              "Puff behind opaque fender depth is occluded (smoke never bleeds in front)");
        Check(!TyreSmokeParticleSystem::IsOccludedCpu(besideFender, cam, fwd, 0.0f),
              "Puff beside occluder with sky depth stays visible");
        Check(!TyreSmokeParticleSystem::IsOccludedCpu(inFront, cam, fwd, 3.0f),
              "Puff in front of occluder stays visible");
        Check(!TyreSmokeParticleSystem::IsOccludedCpu(behindFender, cam, fwd, 0.0f),
              "Sky (zero depth) never occludes smoke");

        // Sprite draw calls must carry depth-test state so the Vulkan pipeline enables depthTestEnable.
        ParticleGpuRenderer renderer {};
        ParticleCloudNode node {};
        node.NodeId = "smoke-test";
        node.Enabled = true;
        node.Visible = true;
        node.Evaluated.Count = 64u;
        node.Evaluated.CarrierMode = ParticleCarrierOrdinal::Sprite;
        ParticleGpuSimulation sim {};
        CarrierSolidRegistry solids {};
        (void)sim.EnsureCloudRecord(node, solids, 0.0f);
        ParticleCameraView camera {};
        camera.ViewportWidthPx = 640.0f;
        camera.ViewportHeightPx = 360.0f;
        const std::array<ParticleCloudNode, 1u> nodes { node };
        const auto calls = renderer.BuildSpriteRenderCalls(nodes, sim, camera, 0.0f, 4.0f);
        bool depthOk = !calls.empty();
        for (const auto& call : calls)
        {
            depthOk = depthOk && call.EnableDepthTest && !call.WriteDepth;
        }
        Check(depthOk, "Sprite draw calls enable depth test and disable depth write");
        Check(RequiresParticleDepthBuffer(nodes), "Sprite clouds require a depth buffer for occlusion");
    }

    // -----------------------------------------------------------------------------------------------------------------
    // TEST 3: Lifecycle — dead puffs are killed + recycled, new smoke spawns after old dies
    // -----------------------------------------------------------------------------------------------------------------
    std::cout << "\n[Test 3] Free-List Lifecycle (Attempt-2 Corpse Regression)\n";
    {
        TyreSmokeParticleSystem smoke {};
        TyreSmokeParticleConfiguration cfg {};
        cfg.Capacity = 512u;
        cfg.FixedStepHz = 0.0f;
        cfg.IdleSleepGraceSec = 0.5f;
        cfg.ParticleLifetimeSec = 0.30f;
        Check(smoke.Initialize(cfg, { 0.0f, 0.0f, 0.0f }), "Lifecycle pool initialized");

        std::array<WheelCornerReading, 4u> burn {
            MakeCorner(1.3f, 0.8f, 0.0f, 625.0f, 650.0f, 540.0f, 470.0f, 51.4f, 1.35f, 1.25f, 0.82f, 14.0f, 6.5f, 4400.0f, 3400.0f, 88.0f, false),
            MakeCorner(1.3f, -0.8f, 0.0f, 625.0f, 650.0f, 540.0f, 470.0f, 51.4f, 1.35f, 1.25f, 0.82f, 14.0f, 6.5f, 4400.0f, 3400.0f, 88.0f, false),
            MakeCorner(-1.3f, 0.8f, 0.0f, 625.0f, 650.0f, 540.0f, 470.0f, 51.4f, 1.35f, 1.25f, 0.82f, 14.0f, 6.5f, 4400.0f, 3400.0f, 88.0f, false),
            MakeCorner(-1.3f, -0.8f, 0.0f, 625.0f, 650.0f, 540.0f, 470.0f, 51.4f, 1.35f, 1.25f, 0.82f, 14.0f, 6.5f, 4400.0f, 3400.0f, 88.0f, false)
        };
        const RigidOrientationQuaternion identQ { 0.0f, 0.0f, 0.0f, 1.0f };

        // Phase A: burnout fills the pool.
        for (int f = 0; f < 30; ++f)
        {
            smoke.StepFromVehicleCorners({ 0.0f, 0.0f, 0.45f }, identQ, { 0.0f, 0.0f, 0.0f }, burn, 1.0f / 60.0f);
        }
        const auto telA = smoke.InspectTelemetry();
        Check(telA.ActiveCount > 0u, "Burnout fills the pool with live smoke");
        Check(telA.SpawnedCount > 0ull, "Burnout spawned puffs");

        // Phase B: extinguish and let every puff expire. Dead slots must return to the free-list.
        std::array<WheelCornerReading, 4u> cold {
            MakeCorner(1.3f, 0.8f, 0.0f, 305.0f, 308.0f, 302.0f, 300.0f, 35.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 4000.0f, 0.0f, 20.0f, false),
            MakeCorner(1.3f, -0.8f, 0.0f, 305.0f, 308.0f, 302.0f, 300.0f, 35.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 4000.0f, 0.0f, 20.0f, false),
            MakeCorner(-1.3f, 0.8f, 0.0f, 305.0f, 308.0f, 302.0f, 300.0f, 35.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 4000.0f, 0.0f, 20.0f, false),
            MakeCorner(-1.3f, -0.8f, 0.0f, 305.0f, 308.0f, 302.0f, 300.0f, 35.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 4000.0f, 0.0f, 20.0f, false)
        };
        for (int f = 0; f < 120; ++f)
        {
            smoke.StepFromVehicleCorners({ 0.0f, 0.0f, 0.45f }, identQ, { 0.0f, 0.0f, 0.0f }, cold, 1.0f / 60.0f);
        }
        const auto telB = smoke.InspectTelemetry();
        Check(telB.KilledCount > 0ull, "Expired puffs were killed (not re-simulated)");
        Check(telB.ActiveCount == 0u, "Pool drains to zero after extinguish + expiry");
        Check(telB.FreeCount == 512u, "All slots returned to the free-list");

        // Phase C: reignite. New smoke must spawn immediately from recycled slots (no corpse blockage).
        const uint64_t spawnedBefore = telB.SpawnedCount;
        for (int f = 0; f < 10; ++f)
        {
            smoke.StepFromVehicleCorners({ 0.0f, 0.0f, 0.45f }, identQ, { 0.0f, 0.0f, 0.0f }, burn, 1.0f / 60.0f);
        }
        const auto telC = smoke.InspectTelemetry();
        Check(telC.SpawnedCount > spawnedBefore, "New smoke spawns immediately after old smoke died (slots recycled)");
        Check(telC.ActiveCount > 0u, "Reignited burnout repopulates the pool");

        // Dead puffs must be parked below the floor with zero alpha and cleared flags.
        bool parkedOk = true;
        for (const auto& rec : smoke.InspectParticles())
        {
            if (rec.LifeSizeAlpha[3] < 0.5f)
            {
                parkedOk = parkedOk && (rec.PositionAge[1] < -100.0f) && (rec.LifeSizeAlpha[2] == 0.0f);
            }
        }
        Check(parkedOk, "Dead puffs park below the floor with zero alpha");
        std::cout << "    [Info] Killed=" << telC.KilledCount << ", Spawned=" << telC.SpawnedCount
                  << ", Dropped=" << telC.DroppedSpawnCount << "\n";
    }

    // -----------------------------------------------------------------------------------------------------------------
    // TEST 4: Idle sleep — 0.00 ms when cold, wake clears stale tail before injecting new heat
    // -----------------------------------------------------------------------------------------------------------------
    std::cout << "\n[Test 4] Idle Early-Out (0.00 ms When Cold)\n";
    {
        TyreSmokeParticleSystem smoke {};
        TyreSmokeParticleConfiguration cfg {};
        cfg.Capacity = 256u;
        cfg.FixedStepHz = 0.0f;
        cfg.IdleSleepGraceSec = 0.5f;
        cfg.EnableIdleEarlyOut = true;
        Check(smoke.Initialize(cfg, { 0.0f, 0.0f, 0.0f }), "Idle pool initialized");

        std::array<WheelCornerReading, 4u> cold {
            MakeCorner(1.3f, 0.8f, 0.0f, 305.0f, 308.0f, 302.0f, 300.0f, 35.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 4000.0f, 0.0f, 20.0f, false),
            MakeCorner(1.3f, -0.8f, 0.0f, 305.0f, 308.0f, 302.0f, 300.0f, 35.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 4000.0f, 0.0f, 20.0f, false),
            MakeCorner(-1.3f, 0.8f, 0.0f, 305.0f, 308.0f, 302.0f, 300.0f, 35.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 4000.0f, 0.0f, 20.0f, false),
            MakeCorner(-1.3f, -0.8f, 0.0f, 305.0f, 308.0f, 302.0f, 300.0f, 35.2f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 4000.0f, 0.0f, 20.0f, false)
        };
        const RigidOrientationQuaternion identQ { 0.0f, 0.0f, 0.0f, 1.0f };
        const auto t0 = std::chrono::steady_clock::now();
        for (int f = 0; f < 120; ++f)
        {
            smoke.StepFromVehicleCorners({ static_cast<float>(f) * 0.25f, 0.0f, 0.45f }, identQ, { 15.0f, 0.0f, 0.0f }, cold, 1.0f / 60.0f);
        }
        const auto t1 = std::chrono::steady_clock::now();
        const double idleUs = std::chrono::duration<double, std::micro>(t1 - t0).count() / 120.0;
        const auto tel = smoke.InspectTelemetry();
        Check(tel.StepCount == 0ull, "Idle early-out executes 0 particle steps when tyres are cold");
        Check(tel.IdleSkippedTicks == 120ull, "All 120 cold ticks skipped cleanly");
        Check(!tel.ParticlesActive, "ParticlesActive is false when idle (0.00 ms render skip)");
        std::cout << "    [Info] Idle cruising overhead = " << idleUs << " us/frame\n";
    }

    // -----------------------------------------------------------------------------------------------------------------
    // TEST 5: Rolling anchor — smoke stays in world space when the car moves; teleport clears
    // -----------------------------------------------------------------------------------------------------------------
    std::cout << "\n[Test 5] Rolling World Anchor\n";
    {
        TyreSmokeParticleSystem smoke {};
        TyreSmokeParticleConfiguration cfg {};
        cfg.Capacity = 512u;
        cfg.FixedStepHz = 0.0f;
        cfg.IdleSleepGraceSec = 60.0f;
        Check(smoke.Initialize(cfg, { 0.0f, 0.0f, 0.0f }), "Rolling pool initialized");

        std::array<WheelCornerReading, 4u> burn {
            MakeCorner(1.3f, 0.8f, 0.0f, 625.0f, 650.0f, 540.0f, 470.0f, 51.4f, 1.35f, 1.25f, 0.82f, 14.0f, 6.5f, 4400.0f, 3400.0f, 88.0f, false),
            MakeCorner(1.3f, -0.8f, 0.0f, 625.0f, 650.0f, 540.0f, 470.0f, 51.4f, 1.35f, 1.25f, 0.82f, 14.0f, 6.5f, 4400.0f, 3400.0f, 88.0f, false),
            MakeCorner(-1.3f, 0.8f, 0.0f, 625.0f, 650.0f, 540.0f, 470.0f, 51.4f, 1.35f, 1.25f, 0.82f, 14.0f, 6.5f, 4400.0f, 3400.0f, 88.0f, false),
            MakeCorner(-1.3f, -0.8f, 0.0f, 625.0f, 650.0f, 540.0f, 470.0f, 51.4f, 1.35f, 1.25f, 0.82f, 14.0f, 6.5f, 4400.0f, 3400.0f, 88.0f, false)
        };
        const RigidOrientationQuaternion identQ { 0.0f, 0.0f, 0.0f, 1.0f };
        for (int f = 0; f < 12; ++f)
        {
            smoke.StepFromVehicleCorners({ static_cast<float>(f) * 0.30f, static_cast<float>(f) * 0.22f, 0.45f }, identQ, { 9.0f, 6.5f, 0.0f }, burn, 1.0f / 60.0f);
        }
        const auto tel = smoke.InspectTelemetry();
        Check(tel.RelocationCount > 0ull, "World anchor relocated by whole cells as the car moved");
        Check(tel.ActiveCount > 0u, "Smoke remains resident after relocation (anchored in world)");

        // Teleport: stale density must clear so it cannot wrap onto the new position.
        smoke.StepFromVehicleCorners({ 10000.0f, 0.0f, 0.45f }, identQ, { 0.0f, 0.0f, 0.0f }, burn, 1.0f / 60.0f);
        bool staleCleared = true;
        for (const auto& rec : smoke.InspectParticles())
        {
            if (rec.LifeSizeAlpha[3] >= 0.5f)
            {
                staleCleared = staleCleared && (rec.PositionAge[0] > 9000.0f);
            }
        }
        Check(staleCleared, "Whole-window teleport clears stale smoke (no wrap onto new position)");
    }

    // -----------------------------------------------------------------------------------------------------------------
    // TEST 6: Chassis OBB push-out — smoke parts around the body instead of filling the cabin
    // -----------------------------------------------------------------------------------------------------------------
    std::cout << "\n[Test 6] Chassis OBB Push-Out\n";
    {
        TyreSmokeParticleSystem smoke {};
        TyreSmokeParticleConfiguration cfg {};
        cfg.Capacity = 512u;
        cfg.FixedStepHz = 0.0f;
        cfg.IdleSleepGraceSec = 60.0f;
        Check(smoke.Initialize(cfg, { 0.0f, 0.0f, 0.0f }), "OBB pool initialized");

        std::array<WheelCornerReading, 4u> burn {
            MakeCorner(0.0f, 0.0f, 0.0f, 625.0f, 650.0f, 540.0f, 470.0f, 51.4f, 1.35f, 1.25f, 0.82f, 0.0f, 0.0f, 4400.0f, 3400.0f, 88.0f, false),
            MakeCorner(0.0f, 0.0f, 0.0f, 625.0f, 650.0f, 540.0f, 470.0f, 51.4f, 1.35f, 1.25f, 0.82f, 0.0f, 0.0f, 4400.0f, 3400.0f, 88.0f, false),
            MakeCorner(0.0f, 0.0f, 0.0f, 625.0f, 650.0f, 540.0f, 470.0f, 51.4f, 1.35f, 1.25f, 0.82f, 0.0f, 0.0f, 4400.0f, 3400.0f, 88.0f, false),
            MakeCorner(0.0f, 0.0f, 0.0f, 625.0f, 650.0f, 540.0f, 470.0f, 51.4f, 1.35f, 1.25f, 0.82f, 0.0f, 0.0f, 4400.0f, 3400.0f, 88.0f, false)
        };
        const RigidOrientationQuaternion identQ { 0.0f, 0.0f, 0.0f, 1.0f };
        for (int f = 0; f < 20; ++f)
        {
            smoke.StepFromVehicleCorners({ 0.0f, 0.0f, 0.45f }, identQ, { 0.0f, 0.0f, 0.0f }, burn, 1.0f / 60.0f);
        }
        const auto* box = smoke.InspectChassisBox();
        Check(box != nullptr, "Chassis OBB is active during burnout");
        if (box != nullptr)
        {
            uint32_t insideCount = 0u;
            for (const auto& rec : smoke.InspectParticles())
            {
                if (rec.LifeSizeAlpha[3] < 0.5f) continue;
                const float dx = rec.PositionAge[0] - box->CentreMeters[0];
                const float dy = rec.PositionAge[1] - box->CentreMeters[1];
                const float dz = rec.PositionAge[2] - box->CentreMeters[2];
                const float lx = dx * box->Axes[0][0] + dy * box->Axes[0][1] + dz * box->Axes[0][2];
                const float ly = dx * box->Axes[1][0] + dy * box->Axes[1][1] + dz * box->Axes[1][2];
                const float lz = dx * box->Axes[2][0] + dy * box->Axes[2][1] + dz * box->Axes[2][2];
                if (std::abs(lx) < box->HalfExtentMeters[0] && std::abs(ly) < box->HalfExtentMeters[1] && std::abs(lz) < box->HalfExtentMeters[2])
                {
                    ++insideCount;
                }
            }
            Check(insideCount == 0u, "No live puff remains inside the chassis OBB (smoke parts around bodywork)");
        }
    }

    // -----------------------------------------------------------------------------------------------------------------
    // TEST 7: CPU sprite diagnostic PNG (depth-occluded smoke over a synthetic occluder)
    // -----------------------------------------------------------------------------------------------------------------
    std::cout << "\n[Test 7] CPU Depth-Occlusion Diagnostic PNG\n";
    {
        constexpr uint32_t Width = 320u;
        constexpr uint32_t Height = 180u;
        std::vector<uint8_t> pixels(Width * Height * 4u, 255u);
        const std::array<float, 3> cam { 0.0f, 1.5f, -4.0f };
        const std::array<float, 3> fwd { 0.0f, 0.0f, 1.0f };
        // Synthetic occluder: vertical bar at x in [140,180), depth 3 m. Smoke puffs at depth 5 m behind it.
        for (uint32_t y = 0u; y < Height; ++y)
        {
            for (uint32_t x = 0u; x < Width; ++x)
            {
                const size_t px = (static_cast<size_t>(y) * Width + x) * 4u;
                const bool occludedBar = (x >= 140u && x < 180u && y >= 40u && y < 140u);
                pixels[px] = occludedBar ? 96u : 60u;
                pixels[px + 1u] = occludedBar ? 104u : 68u;
                pixels[px + 2u] = occludedBar ? 112u : 80u;
                // Smoke puff column at x=240 (beside bar), depth 5 m: visible. Column at x=160 (behind bar): occluded.
                const bool smokeCol = (x >= 230u && x < 250u && y >= 60u && y < 120u);
                const bool smokeBehindBar = (x >= 150u && x < 170u && y >= 60u && y < 120u);
                const std::array<float, 3> puff { (static_cast<float>(x) - 160.0f) * 0.02f, 1.5f, 1.0f };
                const float sceneDepth = occludedBar ? 3.0f : 0.0f;
                const bool occluded = TyreSmokeParticleSystem::IsOccludedCpu(puff, cam, fwd, sceneDepth);
                if (smokeCol && !occluded)
                {
                    pixels[px] = 220u;
                    pixels[px + 1u] = 220u;
                    pixels[px + 2u] = 220u;
                }
                if (smokeBehindBar && occluded)
                {
                    // Bar colour retained: smoke correctly hidden behind the occluder.
                    pixels[px] = 96u;
                    pixels[px + 1u] = 104u;
                    pixels[px + 2u] = 112u;
                }
            }
        }
        const std::filesystem::path outDir = "Exhibits/Images/TyreSmokeParticle";
        std::filesystem::create_directories(outDir);
        Check(Frontier::Codecs::WriteLosslessRgba8PngFile(outDir / "DepthOcclusion.png", Width, Height, pixels),
              "Depth-occlusion diagnostic PNG written (smoke visible beside bar, hidden behind bar)");
    }

    std::cout << "\n=== Validation Complete: passed=" << gPassed << ", failures=" << gFailures << " ===\n";
    return (gFailures == 0) ? 0 : 1;
}
