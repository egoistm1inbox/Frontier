/*============================================================================================================================================
                                                    PROJECTEDITORSCENEREGISTRY.H
============================================================================================================================================*/
// 🧩 Decoupled project-to-editor scene & ProjectBrowser adapter registry enabling dynamic C++ projects to populate Frontier Editor

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/GeometricRaster/GlobalIllumination/ShowcaseGalleryScene.h"

#include <cstdint>
#include <filesystem>
#include <functional>
#include <string>
#include <vector>

namespace Frontier::Lifecycle
{

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct ProjectSceneCameraEntry
{
    std::string                             Title    {}; // [-] - Outliner label for auxiliary project camera
    std::string                             Subtitle {}; // [-] - Outliner secondary caption
    GeometricRaster::PerspectiveCameraBasis Camera   {}; // [-] - Optical camera basis in world coordinates
};

struct ProjectBrowserDisplayDescriptor
{
    std::string                        SummaryCaption     {}; // [-] - ProjectBrowser card summary line
    std::string                        Description        {}; // [-] - ProjectBrowser details inspector text
    std::vector<std::string>           ViewTitles         {}; // [-] - Selectable scene/lobby variant titles in ProjectBrowser
    std::vector<std::filesystem::path> ViewThumbnailPaths {}; // [-] - Optional PNG preview paths per view variant
};

struct ProjectEditorSceneRequest
{
    std::filesystem::path ProjectSpacePath  {};   // [-]  - Selected .projectspace file opened in Frontier Editor
    std::filesystem::path RepositoryRoot    {};   // [-]  - Resolved Frontier repository root directory
    uint32_t              ViewportWidthPx   = 640u; // [px] - Initial editor viewport width
    uint32_t              ViewportHeightPx  = 384u; // [px] - Initial editor viewport height
    uint32_t              SceneVariantIndex = 0u;   // [idx]- Active project scene/lobby variant ordinal
};

struct ProjectEditorSceneResult
{
    std::string                          SceneFolderTitle         {}; // [-] - Root geometry folder title in Outliner
    std::string                          SceneFolderSubtitle      {}; // [-] - Root geometry folder subtitle in Outliner
    std::string                          ActiveVariantTitle       {}; // [-] - Human-readable active variant label
    GeometricRaster::UnifiedLightingMode PreferredLightingMode    = GeometricRaster::UnifiedLightingMode::UnifiedAll3;
    float                                PreferredExposureGain    = 1.0f; // [x] - Calibrated viewport exposure gain
    bool                                 DisableStaticClipmapBake = false; // [-] - Skip distant clipmap bake for studio interiors
    std::vector<ProjectSceneCameraEntry> ExtraCameras             {}; // [-] - Auxiliary project cameras registered in Outliner
};

// Per-tick Play / Simulate input forwarded from the Frontier Editor viewport into a project's own runtime main loop.
struct ProjectEditorPlayInput
{
    double WallDeltaSeconds         = 0.0;   // [s] - Editor wall-clock delta (project applies its own fixed cadence)
    bool   DriverInputEnabled       = false; // [-] - True in Play (keyboard drives the project); false in Simulate
    bool   ForwardHeld              = false; // [-] - W / Up Arrow held
    bool   BrakeHeld                = false; // [-] - S / Down Arrow held
    bool   SteerLeftHeld            = false; // [-] - A / Left Arrow held
    bool   SteerRightHeld           = false; // [-] - D / Right Arrow held
    bool   HandbrakeHeld            = false; // [-] - Space held
    bool   BurnoutHeld              = false; // [-] - B held
    bool   ShiftUpPressed           = false; // [-] - E / Left Shift pressed this tick
    bool   ShiftDownPressed         = false; // [-] - Q / Left Ctrl pressed this tick
    bool   ResetPressed             = false; // [-] - R pressed this tick (respawn the driven vehicle)
    bool   AssistCyclePressed       = false; // [-] - T pressed this tick (cycle traction / stability assists)
    bool   PortalShapeCyclePressed  = false; // [-] - P pressed this tick (cycle portal aperture shape)
};

// One editor scene entry pose produced by the project's runtime main loop during Play / Simulate. The adapter already
// wrote the pose (plus clip planes) into the bundle; the editor mirrors it into the Outliner so live sync keeps it.
struct ProjectEditorPlayPose
{
    uint32_t            SceneEntryIndex   = 0u;   // [idx] - Index into ShowcaseWorldSceneBundle::Objects
    Mathematics::Axis3D PositionZUp       {};     // [m]   - World translation (Z-up)
    Mathematics::Axis3D EulerDegreesZUp   {};     // [deg] - ZYX Euler rotation (Z-up)
    bool                VisibilityEnabled = true; // [-]   - Runtime visibility (e.g. portal exit projections)
};

// Live readout of the project's runtime main loop for editor camera follow & telemetry.
struct ProjectEditorPlayReading
{
    bool                HeroVehicleActive      = false; // [-]     - Project drives a physics vehicle this session
    Mathematics::Axis3D HeroPositionZUp        {};      // [m]     - Driven vehicle chassis position (Z-up)
    Mathematics::Axis3D HeroEulerDegreesZUp    {};      // [deg]   - Driven vehicle chassis ZYX Euler (Z-up)
    float               HeroSpeedKph           = 0.0f;  // [km/h]  - Driven vehicle speed
    int32_t             HeroGear               = 0;     // [-]     - Active transmission gear
    float               HeroEngineRpm          = 0.0f;  // [rpm]   - Engine speed
    uint32_t            SimulatedParticleCount = 0u;    // [count] - Live project particle population
    uint64_t            FixedStepsExecuted     = 0ull;  // [count] - Project fixed simulation steps since Play began
    double              SimulatedSeconds       = 0.0;   // [s]     - Project simulated time since Play began
};

struct ProjectEditorPlayTickResult
{
    std::vector<ProjectEditorPlayPose> Poses            {};      // [-] - Scene entries whose pose changed this tick
    bool                               SceneMutated     = false; // [-] - Any pose, portal, atmosphere or material change
    bool                               MaterialsMutated = false; // [-] - Material register slots changed (GPU resync)
    ProjectEditorPlayReading           Reading          {};      // [-] - Live project readout
};

struct ProjectEditorSceneAdapter
{
    std::string ProjectIdentifier {}; // [-] - Unique adapter identifier (e.g. "AutoSpace")

    std::function<bool(const std::filesystem::path& ProjectSpacePath)> MatchesProject {};

    std::function<bool(
        const std::filesystem::path&     ProjectSpacePath,
        const std::filesystem::path&     RepositoryRoot,
        ProjectBrowserDisplayDescriptor& OutDescriptor)> QueryBrowserDescriptor {};

    std::function<bool(
        const ProjectEditorSceneRequest&           Request,
        GeometricRaster::ShowcaseWorldSceneBundle& OutBundle,
        ProjectEditorSceneResult&                  OutResult,
        std::string&                               OutDiagnostic)> ConstructEditorScene {};

    std::function<bool(
        uint32_t                                   SceneVariantIndex,
        double                                     ElapsedSeconds,
        GeometricRaster::ShowcaseWorldSceneBundle& InOutBundle,
        bool&                                      OutMaterialsMutated)> TickEditorScene {};

    // Optional Play-in-Editor hooks: when provided, the editor's Play / Simulate buttons run the project's OWN runtime
    // main loop (the same lifecycle its standalone executable ticks) and mirror its poses into the editor scene.
    std::function<bool(
        const ProjectEditorSceneRequest&                 Request,
        const GeometricRaster::ShowcaseWorldSceneBundle& EditorBundle,
        std::string&                                     OutDiagnostic)> BeginPlaySession {};

    std::function<bool(
        const ProjectEditorPlayInput&              Input,
        GeometricRaster::ShowcaseWorldSceneBundle& InOutBundle,
        ProjectEditorPlayTickResult&               OutResult)> TickPlaySession {};

    std::function<void()> EndPlaySession {};
};

//------------------------------------------------------------------------------------------------------------------------
//                                                  FUNCTION PROTOTYPES
//------------------------------------------------------------------------------------------------------------------------

class ProjectEditorSceneRegistry
{
public:
    static void RegisterAdapter(ProjectEditorSceneAdapter Adapter);

    [[nodiscard]] static const ProjectEditorSceneAdapter* FindMatchingAdapter(
        const std::filesystem::path& ProjectSpacePath);

    [[nodiscard]] static std::size_t QueryRegisteredCount() noexcept;
};

} // namespace Frontier::Lifecycle
