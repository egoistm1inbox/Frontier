/*============================================================================================================================================
                                                VEHICLECOCKPITINSTRUMENTATION.H
============================================================================================================================================*/
// 🚘 Native automotive cockpit displays: Android tablet HMI (CenterConsoleHmiEncoder + 3D VehicleStudioShowcase + live
//    2nd-render-engine camera), 5-theme RPM instrument cluster (InstrumentClusterEncoder + 4 s boot sweep), optical
//    windshield HUD, on-screen HUD, and exact 3D ray-plane touch picking

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Instrumentation/CenterConsoleHmiEncoder.h"
#include "Engine/Components/Instrumentation/InstrumentClusterEncoder.h"
#include "Engine/Components/Instrumentation/InstrumentPrimitiveBuffer.h"
#include "Engine/Components/Instrumentation/InstrumentSurfaceRasterizer.h"
#include "Engine/Components/Instrumentation/VehicleInstrumentReading.h"
#include "Engine/GeometricRaster/GlobalIllumination/TieredWorldRenderSequence.h"
#include "Engine/Mathematics/CoordinateSpace.h"
#include "Engine/SimulationSpace/PhysicsSpace/VehicleDynamicsSolver.h"
#include "Source/Geometry/StudioProceduralSurface.h"

#include <array>
#include <condition_variable>
#include <cstdint>
#include <filesystem>
#include <mutex>
#include <string>
#include <string_view>
#include <thread>
#include <vector>

namespace AutoSpace
{

// Selectable camera feeds rendered by the secondary VulkanWorldRenderSequence inside the in-car HMI
enum class HmiCameraFeedMode : uint8_t
{
    RearBackupCam = 0u,
    ChaseFollowCam,
    FrontBumperCam,
    DriftWheelCam,
    OverheadDroneCam,
    Count
};

// Render engine override mode for the HMI secondary renderer (SyncToMain strictly mirrors main viewport engine)
enum class HmiEngineSyncMode : uint8_t
{
    SyncToMain = 0u,
    ForceOpenPbr,
    ForceSurfelGi,
    ForceMatCap,
    ForcePathTracer,
    Count
};

// Interactive clickable buttons rendered on the 3D center-console HMI touchscreen
enum class HmiButtonId : uint8_t
{
    None = 0u,
    CycleFeedCam,
    CycleHmiEngine,
    ToggleWindshieldHud,
    ToggleStabilityAssist,
    ToggleTransmissionMode,
    Count
};

struct HmiControlPanel
{
    HmiCameraFeedMode FeedMode               = HmiCameraFeedMode::RearBackupCam;
    HmiEngineSyncMode EngineMode             = HmiEngineSyncMode::SyncToMain;
    bool              WindshieldHudEnabled   = true;
    bool              OnScreenHudEnabled     = true;
    HmiButtonId       HoveredButton          = HmiButtonId::None;
    HmiButtonId       LastClickedButton      = HmiButtonId::None;
    float             ClickFlashSeconds      = 0.0f;
};

struct CockpitTelemetryReading
{
    float       SpeedKph              = 0.0f;
    float       EngineRpm             = 850.0f;
    float       MaxRpm                = 7800.0f;
    int32_t     Gear                  = 1;
    float       Throttle01            = 0.0f;
    float       Brake01               = 0.0f;
    float       Handbrake01           = 0.0f;
    float       SteerInput            = 0.0f;
    float       VehicleYawDeg         = 0.0f;
    float       RearSlipRatio         = 0.0f;
    float       WheelSlipRatios[4]    { 0.0f, 0.0f, 0.0f, 0.0f };
    bool        StabilityAssistOn     = true;
    bool        AutomaticTransmission = true;
    bool        AbsActive             = false;
    bool        InteriorViewActive    = false;
    std::string ActiveCameraLabel     {};
    Frontier::GeometricRaster::WorldRenderEngine MainRenderEngine =
        Frontier::GeometricRaster::WorldRenderEngine::SurfelGi;
    Frontier::GeometricRaster::WorldRenderEngine ActiveHmiRenderEngine =
        Frontier::GeometricRaster::WorldRenderEngine::SurfelGi;
};

struct HmiRayHitResult
{
    bool        HitScreen     = false;
    float       U             = 0.0f;
    float       V             = 0.0f;
    HmiButtonId HoveredButton = HmiButtonId::None;
    Frontier::Components::Instrumentation::HmiTouchHit TabletHit {}; // Resolved tabletHMI hit zone + zone-local UV
};

// Mouse state routed onto the 3D tablet (ray-plane hit + left button edges of this tick)
struct CockpitTabletPointer
{
    HmiRayHitResult Hit            {};
    bool            PrimaryPressed = false;
    bool            PrimaryHeld    = false;
    bool            PrimaryReleased= false;
};

// Keyboard state routed to the tablet while it owns keyboard focus (Messenger composer or 3-Game Arcade)
struct CockpitTabletKeyboard
{
    std::string_view TypedUtf8  {};
    bool             Enter      = false;
    bool             Backspace  = false;
    bool             Escape     = false;
    bool             SteerLeft  = false; // A / Left  (pressed edge)
    bool             SteerRight = false; // D / Right (pressed edge)
    bool             Boost      = false; // W / Up / Space
    bool             Reverse    = false; // S / Down / R
    bool             Game1      = false; // 1 = HighwayOutrun
    bool             Game2      = false; // 2 = TougeDriftArena
    bool             Game3      = false; // 3 = ParktronicSlalom
};

// Vehicle-side actions requested by tablet touches that the launcher applies to the Jolt hero vehicle
struct CockpitTabletActions
{
    bool    ToggleStabilityAssist = false;
    int32_t RequestedAssistMode   = -1; // -1 = unchanged, 0 = Sport, 1 = Drift/Off, 2 = Track
};

// Owns the 4 packed cockpit RGBA8 display buffers (HMI, Dashboard Cluster, Windshield Glass HUD, On-Screen HUD)
class VehicleCockpitInstrumentation
{
public:
    // Slot [0] tabletHMI + Slot [1] RPM cluster run at the native WebGL2 workbench resolutions (1280x720 / 1280x480)
    static constexpr uint32_t HmiWidthPx         = Frontier::Components::Instrumentation::CenterConsoleHmiEncoder::DefaultWidthPx;
    static constexpr uint32_t HmiHeightPx        = Frontier::Components::Instrumentation::CenterConsoleHmiEncoder::DefaultHeightPx;
    static constexpr uint32_t HmiFeedWidthPx     = 400u; // Live camera feed sized to the CameraTelemetry 836x456 viewport
    static constexpr uint32_t HmiFeedHeightPx    = 218u;
    static constexpr uint32_t StudioWidthPx      = 640u; // 3D VehicleStudioShowcase render target (2x2 SSAA internally)
    static constexpr uint32_t StudioHeightPx     = 360u;
    static constexpr uint32_t ClusterWidthPx     = Frontier::Components::Instrumentation::InstrumentClusterEncoder::DefaultWidthPx;
    static constexpr uint32_t ClusterHeightPx    = Frontier::Components::Instrumentation::InstrumentClusterEncoder::DefaultHeightPx;
    static constexpr uint32_t WindshieldWidthPx  = 512u;
    static constexpr uint32_t WindshieldHeightPx = 256u;
    static constexpr uint32_t OverlayWidthPx     = 640u;
    static constexpr uint32_t OverlayHeightPx    = 360u;

    VehicleCockpitInstrumentation();
    ~VehicleCockpitInstrumentation();
    VehicleCockpitInstrumentation(const VehicleCockpitInstrumentation&)            = delete;
    VehicleCockpitInstrumentation& operator=(const VehicleCockpitInstrumentation&) = delete;

    // Loads the Poppins tablet typeface, geometric cluster typeface and ControlVehicle .face studio meshes
    void InitializeInstrumentation(const std::filesystem::path& RepositoryRoot);
    [[nodiscard]] bool QueryInstrumentationInitialized() const noexcept { return InstrumentationReady_; }

    // Synchronous mode blocks Publish until the tablet + cluster raster completes (deterministic screenshots / validation)
    void SetSynchronousInstrumentation(bool Synchronous) noexcept { SynchronousRaster_ = Synchronous; }

    struct InstrumentFrameStats
    {
        double   StudioMs        = 0.0; // 3D VehicleStudioShowcase render (0 when the page has no studio viewport)
        double   TabletMs        = 0.0; // 1280x720 tabletHMI primitive raster
        double   ClusterMs       = 0.0; // 1280x480 RPM cluster primitive raster
        uint64_t CompletedFrames = 0ull;
    };
    [[nodiscard]] InstrumentFrameStats QueryInstrumentFrameStats() const;

    [[nodiscard]] static const char* FeedModeShortLabel(HmiCameraFeedMode Mode) noexcept;
    [[nodiscard]] static const char* RenderEngineShortLabel(Frontier::GeometricRaster::WorldRenderEngine Engine) noexcept;
    [[nodiscard]] static Frontier::GeometricRaster::WorldRenderEngine ResolveHmiRenderEngine(
        Frontier::GeometricRaster::WorldRenderEngine MainEngine,
        HmiEngineSyncMode                            SyncMode) noexcept;

    // Build camera basis for the secondary VulkanWorldRenderSequence feeding the HMI screen
    [[nodiscard]] static Frontier::GeometricRaster::PerspectiveCameraBasis BuildHmiFeedCamera(
        const Frontier::Mathematics::Axis3D& VehiclePosWorld,
        float                                VehicleYawDeg,
        HmiCameraFeedMode                    FeedMode) noexcept;

    // Transform local cockpit display anchors into live world-space specs for VulkanWorldRenderSequence
    [[nodiscard]] std::array<Frontier::GeometricRaster::CockpitDisplaySurfaceSpec, 4u> BuildWorldDisplaySpecs(
        const Frontier::Mathematics::Axis3D& VehiclePosWorld,
        float                                VehicleYawDeg,
        const HmiControlPanel&               HmiPanel,
        bool                                 IncludeInCarDisplays) const noexcept;

    // Exact 3D ray-plane intersection from main viewport cursor (NormX, NormY in [0..1]) against center-console HMI
    [[nodiscard]] HmiRayHitResult EvaluateHmiRayHit(
        const Frontier::GeometricRaster::PerspectiveCameraBasis& MainCamera,
        float                                                    CursorNormX,
        float                                                    CursorNormY,
        const Frontier::Mathematics::Axis3D&                     VehiclePosWorld,
        float                                                    VehicleYawDeg) const noexcept;

    // ---- tabletHMI interaction (3D raycast touch, slider scrubbing, studio orbit drag, keyboard focus) ----
    CockpitTabletActions ProcessTabletPointer(const CockpitTabletPointer& Pointer, HmiControlPanel& HmiPanel);
    void                 ProcessTabletKeyboard(const CockpitTabletKeyboard& Keyboard);
    void                 ReleaseTabletFocus() noexcept;
    void                 ClearTabletHover() noexcept;
    // Messenger composer + 3-Game Arcade own the keyboard while the cockpit is in HMI Focus view (cam mode 3)
    [[nodiscard]] bool   QueryTabletKeyboardFocus() const noexcept
    {
        return TabletConfig_.ActivePage == Frontier::Components::Instrumentation::HmiPageCategory::MessagingChatApp ||
               TabletConfig_.ActivePage == Frontier::Components::Instrumentation::HmiPageCategory::ArcadeRacerApp;
    }
    [[nodiscard]] bool   QueryTabletPointerCaptured() const noexcept;
    [[nodiscard]] bool   QueryWantsLiveCameraFeed() const noexcept;

    // ---- RPM cluster (5 Cluster Editor themes + 4 s boot sweep) ----
    void CycleClusterTheme() noexcept;
    void SelectClusterTheme(Frontier::Components::Instrumentation::ClusterDesignTheme Theme) noexcept;
    void ReplayClusterBootSweep() noexcept;
    void SelectTabletPage(Frontier::Components::Instrumentation::HmiPageCategory Page) noexcept;
    [[nodiscard]] Frontier::Components::Instrumentation::ClusterDesignTheme QueryClusterTheme() const noexcept;
    [[nodiscard]] bool QueryClusterBootActive() const noexcept;
    [[nodiscard]] const Frontier::Components::Instrumentation::HmiInteractiveConfiguration& InspectTabletConfiguration() const noexcept
    {
        return TabletConfig_;
    }
    [[nodiscard]] Frontier::Components::Instrumentation::HmiInteractiveConfiguration& AccessTabletConfiguration() noexcept
    {
        return TabletConfig_;
    }

    // Rasterize all 4 automotive displays + blit live 2nd-engine RGBA8 frame into WorldSceneSpecification buffer
    void PublishCockpitDisplaysToScene(
        Frontier::GeometricRaster::WorldSceneSpecification& Scene,
        const CockpitTelemetryReading&                      Telemetry,
        const HmiControlPanel&                              HmiPanel,
        const std::vector<uint8_t>&                         HmiFeedRgba8,
        uint32_t                                            HmiFeedW,
        uint32_t                                            HmiFeedH,
        const Frontier::Mathematics::Axis3D&                VehiclePosWorld,
        float                                               VehicleYawDeg,
        bool                                                IncludeInCarDisplays);

private:
    void UpdateInstrumentReading(const CockpitTelemetryReading& T, double NowSec);

    // Main thread: encode both surfaces (cheap primitive streams) + snapshot inputs, then wake the raster worker
    void SubmitInstrumentJob(double NowSec, const std::vector<uint8_t>& FeedRgba8, uint32_t FeedW, uint32_t FeedH);
    // Main thread: copy a completed tablet + cluster raster into the atlas (returns true when new pixels landed)
    bool CollectInstrumentJob(uint32_t* AtlasBase, bool Wait);
    // Background thread: 3D studio render + band-parallel primitive rasterization of both surfaces
    void InstrumentWorkerMain();
    void StopInstrumentWorker() noexcept;

    [[nodiscard]] bool QueryInsideStudioStage(float U, float V) const noexcept;
    void ApplyTabletCommand(
        const Frontier::Components::Instrumentation::HmiTouchHit& Hit,
        HmiControlPanel&                                          HmiPanel,
        CockpitTabletActions&                                     Actions);

    void RenderWindshieldHudCanvas(
        uint32_t*                      Dst,
        const CockpitTelemetryReading& T) const;

    void RenderOnScreenOverlayCanvas(
        uint32_t*                      Dst,
        const CockpitTelemetryReading& T) const;

    VehicleCockpitAnchorLayout  Layout_        {};

    // tabletHMI + RPM cluster instrumentation state (C++20 ports of the WebGL2 TabletHmi / ClusterEditor workbenches)
    Frontier::Components::Instrumentation::CenterConsoleHmiEncoder       TabletEncoder_   {};
    Frontier::Components::Instrumentation::InstrumentClusterEncoder      ClusterEncoder_  {};
    Frontier::Components::Instrumentation::InstrumentPrimitiveBuffer     TabletBuffer_    {};
    Frontier::Components::Instrumentation::InstrumentPrimitiveBuffer     ClusterBuffer_   {};
    Frontier::Components::Instrumentation::ProceduralTypefaceSheet       TabletTypeface_  {};
    Frontier::Components::Instrumentation::ProceduralTypefaceSheet       ClusterTypeface_ {};
    Frontier::Components::Instrumentation::InstrumentSurfaceRasterizer   Rasterizer_      {};
    Frontier::Components::Instrumentation::VehicleStudioShowcaseRenderer Studio_          {};
    Frontier::Components::Instrumentation::HmiInteractiveConfiguration   TabletConfig_    {};
    Frontier::Components::Instrumentation::VehicleInstrumentReading      Reading_         {};
    std::vector<uint8_t>        StudioRgba8_          {};

    // Asynchronous raster worker (owns Studio_, Rasterizer_, StudioRgba8_ and reads Tablet/ClusterBuffer_ while busy)
    std::thread                 Worker_               {};
    mutable std::mutex          WorkerMutex_          {};
    std::condition_variable     WorkerWake_           {};
    std::condition_variable     WorkerDoneCv_         {};
    bool                        WorkerStop_           = false; // guarded by WorkerMutex_
    bool                        WorkerJobPending_     = false; // guarded by WorkerMutex_
    bool                        WorkerJobDone_        = false; // guarded by WorkerMutex_
    bool                        WorkerBusy_           = false; // main thread: job submitted and not yet collected
    bool                        SynchronousRaster_    = false;
    InstrumentFrameStats        Stats_                {};      // guarded by WorkerMutex_
    Frontier::Components::Instrumentation::VehicleInstrumentReading    JobReading_ {};
    Frontier::Components::Instrumentation::HmiInteractiveConfiguration JobConfig_  {};
    Frontier::Components::Instrumentation::RgbaColor JobClusterBackdrop_ { 0.0f, 0.0f, 0.0f, 1.0f };
    std::vector<uint8_t>        JobWaveform_          {};
    std::vector<uint8_t>        JobFeedRgba8_         {};
    uint32_t                    JobFeedW_             = 0u;
    uint32_t                    JobFeedH_             = 0u;
    bool                        JobUseFeed_           = false;
    bool                        JobUseStudio_         = false;
    std::vector<uint8_t>        TabletPixels_         {};
    std::vector<uint8_t>        ClusterPixels_        {};
    double                      LastSubmitClockSec_   = -1.0;
    Frontier::Components::Instrumentation::ClusterDesignTheme LastClusterTheme_ =
        Frontier::Components::Instrumentation::ClusterDesignTheme::GrandTourerQuadWing;
    bool                        ClusterBootPlayed_    = false;
    bool                        InstrumentationReady_ = false;
    bool                        OrbitDragActive_      = false;
    float                       OrbitStartU_          = 0.0f;
    float                       OrbitStartV_          = 0.0f;
    float                       OrbitBaseYaw_         = 0.0f;
    float                       OrbitBasePitch_       = 0.0f;
    float                       OrbitBaseHeightMm_    = 0.0f;
    bool                        InCarDisplaysActive_  = false;
    double                      LastReadingClockSec_  = -1.0;
    double                      ReadingStartClockSec_ = -1.0;
    float                       PrevSpeedMps_         = 0.0f;
    float                       PrevYawDeg_           = 0.0f;
    float                       SmoothedLongG_        = 0.0f;
    float                       SmoothedLatG_         = 0.0f;
    uint32_t                    HmiOffset_     = 0u;
    uint32_t                    ClusterOffset_ = 0u;
    uint32_t                    WindOffset_    = 0u;
    uint32_t                    OverlayOffset_ = 0u;
    uint32_t                    TotalTexels_   = 0u;
    uint64_t                    AtlasGen_      = 1ull;
    uint64_t                    LastInteractiveSig_ = 0ull;
    uint64_t                    LastTelemetrySig_   = 0ull;
    const uint8_t*              LastFeedPtr_        = nullptr;
    double                      LastRasterClockSec_ = -100.0;
};

} // namespace AutoSpace
