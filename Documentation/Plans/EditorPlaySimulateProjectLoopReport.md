# 🧩 Editor Play / Simulate · Project-Owned Runtime Main Loop — Fix Report

> **TL;DR**: Frontier Editor Play / Simulate did nothing on AutoSpace scenes. The editor never ran AutoSpace's runtime main
> loop (`LobbyLifecycle::TickSimulation`). The fix adds optional Play-in-Editor hooks to `ProjectEditorSceneAdapter`.
> AutoSpace implements them with a persistent, full-fidelity `LobbyLifecycle` ticked at the `RuntimeLifecycle` fixed
> cadence. The loop runs the Jolt Hero vehicle (drivable in Play), wheel and portal sync, the world category loops
> (including the force-field loop), and engine particles. Its poses are mirrored into the editor scene, and edit poses
> are restored on Stop.

Branch: `arena/d9d6332f-frontier` (continued from merge `a80e6ca` of `48c4f86`).

---

## 1. Root Cause

| # | Finding | Evidence |
| :-: | :--- | :--- |
| 1 | The editor loads AutoSpace through the **disk path**. `AutoSpaceSpaceResourceArchive::LoadLobbyFromDisk` builds a `ShowcaseWorldSceneBundle` and **no `LobbyLifecycle`**. | `AutoSpaceEditorSceneAdapter.cpp` disk branch |
| 2 | The procedural fallback builds a `LobbyLifecycle` with `EnableHeroVehiclePhysics = false` and `EnableEngineParticles = false`, then calls `Shutdown()` straight away. | same file, fallback branch |
| 3 | `TickEditorScene`, the only per-tick project hook, animates **only the Dynamic Emissive Orb**. | `TickAutoSpaceEditorScene` |
| 4 | The generic `WorldPhysicsExchange` builds Jolt bodies from the bundle, but it knows nothing about AutoSpace's `VehiclePhysicsRig`, wheel and portal sync, or particle clouds. | `EditorSimulationAdapter::SynchronizeToolbarControls` |

Result: pressing Play or Simulate never stepped `TickSimulation`, Jolt, particles, or the world category loops.

## 2. Fix

### 2.1 Engine contract: `Engine/Lifecycle/ProjectEditorSceneRegistry.h`

- New structures:
  - `ProjectEditorPlayInput`: wall Δt, plus the drive, shift, reset, assist and portal keys.
  - `ProjectEditorPlayPose`: scene entry index, Z-up position, ZYX Euler and visibility.
  - `ProjectEditorPlayReading`: hero pose, speed, gear, RPM, particle count, fixed steps and simulated time.
  - `ProjectEditorPlayTickResult`.
- New optional adapter hooks: `BeginPlaySession`, `TickPlaySession` and `EndPlaySession`.
- Projects without these hooks keep the existing behaviour.

### 2.2 AutoSpace: `AutoSpaceEditorSceneAdapter.cpp`

The new `AutoSpaceEditorPlaySession` is owned by the adapter through a `shared_ptr` captured in the hooks, so there are no globals.

- **Begin** builds a persistent `LobbyLifecycle` with `LobbyPolicyEngine::BuildDefault(lobby)`. This is the same policy as `AutoSpace.exe`: Hero Jolt physics on, plus engine particles per lobby policy.
  - Lobby `ClusterInstances` are bound to editor `Objects` by **`StableIdentifier`**, because the disk and lobby orderings differ.
- **Tick** follows these steps:
  1. Keyboard input goes to `SubmitHeroVehicleDirective` through the shared `HeroDriveKeyboardTranslator`. Simulate submits released pedals, so the vehicle coasts.
  2. The fixed cadence matches `RuntimeLifecycle::ExecuteFixedCadenceTick`: **60 Hz, 0.1 s clamp, at most 4 sub-steps**. Each step is one `TickSimulation`, which runs Jolt internally at 120 Hz.
  3. Diff-gated mirroring of translation, rotation, visibility and portal clip planes into the bundle. Static props are never pushed, so editor placement edits survive Play.
  4. Portal apertures (P key), the atmosphere clock and the orb material are mirrored.
  5. The live readout is filled in.
- **End** calls `LobbyLifecycle::Shutdown()`, which stops Jolt.

### 2.3 Single-source drive rules: `Source/Gameplay/HeroDriveKeyboardTranslator.{h,cpp}`

- The steering ramp (4.8 / 6.8 per s), auto-reverse below 0.75 m/s, burnout line-lock, sequential shift and the Sport → Drift → Safe assist cycle were taken verbatim out of `AutoSpaceLaunch.cpp`.
- `AutoSpaceLaunch.cpp` now calls the translator too. The editor and the executable drive identically.

### 2.4 Editor: `EditorLifecycle.{h,cpp}`

- The request that built the scene is kept in `ActiveProjectSceneRequest`.
- The adapter pointer is now reset on every scene switch. Before, it went stale for non-adapter scenes.
- **Edit → Play / Simulate edge:**
  - `BeginProjectPlaySession` captures Outliner poses, `ClusterInstances`, portals and the atmosphere clock.
  - It is attempted once per edge, with no per-tick retry on failure.
  - If Begin fails, the editor falls back to the generic path and logs the diagnostic.
- **Per tick:**
  - In Play, keys are gathered: WASD and arrows, Space, B, E/Q or Shift/Ctrl, R, T, P. WASD is ignored while flying with the right mouse button.
  - `TickPlaySession` runs, then poses are mirrored into Outliner entries so `SynchronizeShowcaseGallerySceneLive` keeps them.
  - `PhysicsOwnsRigid = true` stops the hierarchy propagation from moving wheels twice.
  - The chase camera follows the hero, using the same framing as the generic path.
- **Pause and step:** the toolbar single-step advances exactly one 1/60 s step.
- **Stop edge:** `EndProjectPlaySession` shuts the lobby down and restores the captured edit state.
- **Keyboard:** in Play, the gizmo shortcuts W/E/R/Q/X/F are suppressed so the keys drive the vehicle.
- **Teardown:** the session also ends on scene switch and in `Finalize()`.

### 2.5 Generic exchange suppression: `EditorSimulationAdapter`

- `EditorSimulationToolbarState::WorldPhysicsExchangeEnabled` (default `true`) is set to `false` while a project session owns Play.
- This prevents two Jolt worlds from fighting over the same instances.
- `WorldSimulationSession` (the component-placement simulation) is untouched.

## 3. Scope Notes: Force Fields & Fluid

- **Force fields:** `TickSimulation` calls `World::ExecuteWorldSimulationSequence`, which runs `ExecuteForceFieldLoop` every fixed step. This is the same as `AutoSpace.exe`.
  - The current AutoSpace lobbies author **no** `ForceFieldInstance` entities.
  - `StepCloudsCpu` receives empty force records, in both the executable and the editor.
- **Particles:** `ParticleGpuSimulation::StepCloudsCpu` steps on every fixed step when the lobby policy enables engine particles.
  - Particle clouds are currently stepped but **not rendered** by either host. The particle count is exposed in `ProjectEditorPlayReading`.
- **Fluid:** `AutoSpace.exe`'s main loop does not run `FluidGpuSolver`, and no AutoSpace lobby has a fluid region.
  - Coupling `ForceFieldRegister` force records and a fluid gas-velocity sampler into the lobby particle step would change `AutoSpace.exe` behaviour too. It is a proposed follow-up, waiting for approval.

## 4. Verification

| Check | Result |
| :--- | :--- |
| Per-TU compile, Editor profile, Ninja Release (GCC, Linux) | 🟢 all 7 touched TUs compile (`EditorLifecycle`, `ProjectEditorSceneRegistry`, `EditorSimulationAdapter`, `AutoSpaceEditorSceneAdapter`, `HeroDriveKeyboardTranslator`, `LobbyLifecycle`, `AutoSpaceLaunch`) |
| Full link / runtime | Not possible in the sandbox: 2 cores, 3 GB RAM, no X11/Wayland headers. **Needs a Windows Editor-profile run.** |

### Manual Windows check

1. Open AutoSpace in the Editor and pick a lobby.
2. Press **Play**. The console should print `Project Play session 'AutoSpace' running its own runtime main loop.`
3. Drive with WASD / arrows. Space is the handbrake, B burnout, E/Q shift, R respawn, T assists, P portal shape. The chase camera should follow above 1.2 km/h.
4. Press **Simulate**. The vehicle should settle and coast under physics, with no keyboard drive.
5. Press **Stop**. All poses, visibility and portal clip planes should return to their edit-time state.

## 5. Files

- `Engine/Lifecycle/ProjectEditorSceneRegistry.h`
- `Engine/Lifecycle/EditorLifecycle.{h,cpp}`
- `Engine/SimulationSpace/EditorSimulationAdapter.{h,cpp}`
- `Projects/AutoSpace/Source/Editor/AutoSpaceEditorSceneAdapter.cpp`
- `Projects/AutoSpace/Source/Gameplay/HeroDriveKeyboardTranslator.{h,cpp}` (new)
- `Projects/AutoSpace/Source/Gameplay/LobbyLifecycle.h` (adds `QueryHeroVehicleWorldEulerDegrees`)
- `Projects/AutoSpace/Source/AutoSpaceLaunch.cpp` (now uses the shared translator)
- `Projects/AutoSpace/CMakeLists.txt`
