/*============================================================================================================================================
                                                           BAKINGWORKSPACESESSION.H
============================================================================================================================================*/
// 🧩 Authoring session for Frontier Baking Studio: 18 PBR surface & 3D volume SDF targets, High/Low studies & Vulkan GPU baker bridge.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/PixelSpace.h"
#include "Engine/GeometricRaster/Baking/GpuSdfBaker.h"
#include "Engine/GeometricRaster/Baking/GpuTextureBaker.h"

#include <array>
#include <atomic>
#include <chrono>
#include <cstdint>
#include <filesystem>
#include <memory>
#include <string>
#include <vector>

namespace Frontier::GeometricRaster
{
class VulkanInterchange;
}

namespace Frontier::Workspaces
{

//------------------------------------------------------------------------------------------------------------------------
//                                                      ENUMERATIONS
//------------------------------------------------------------------------------------------------------------------------

enum class BakerTargetId : uint8_t
{
    VolumeSdf          = 0,
    TangentNormal      = 1,
    WorldNormal        = 2,
    ModelSpaceNormal   = 3,
    BentNormal         = 4,
    BevelNormal        = 5,
    AmbientOcclusion   = 6,
    SecondaryAo        = 7,
    Curvature          = 8,
    Convexity          = 9,
    Concavity          = 10,
    Thickness          = 11,
    HeightDisplacement = 12,
    TopDownDust        = 13,
    UvIslandId         = 14,
    PartMaterialId     = 15,
    WorldPosition      = 16,
    UvWireframe        = 17,
    Count              = 18,
};

enum class BakerTargetGroup : uint8_t
{
    VolumeDistance = 0,
    Normals           = 1,
    Surface           = 2,
    DiagnosticMasks       = 3,
    Count             = 4,
};

enum class BakerStudyShape : uint8_t
{
    UtahTeapot = 0,
    ShaderBall = 1,
    ChamferBox = 2,
    UvSphere   = 3,
    TorusKnot  = 4,
    Count      = 5,
};

enum class BakerViewportLayout : uint8_t
{
    ThreeDOnly = 0,
    TwoDOnly   = 1,
    SplitView  = 2,
    Count      = 3,
};

enum class BakerComputeDevice : uint8_t
{
    AutoGpu             = 0,
    GtxComputeBvh4      = 1,
    RtxHardwareRayQuery = 2,
    Count               = 3,
};

enum class TangentNormalConvention : uint8_t
{
    OpenGlPlusY   = 0,
    DirectXMinusY = 1,
    Count         = 2,
};

enum class VolumeSectionAxis : uint8_t
{
    AxisZ = 0,
    AxisY = 1,
    AxisX = 2,
    Count = 3,
};

enum class BakerQuickPreset : uint8_t
{
    PbrStandard   = 0,
    PbrPlusVolume = 1,
    Normals       = 2,
    SelectAll     = 3,
    Count         = 4,
};

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct BakerTargetDescriptor
{
    BakerTargetId    Id           = BakerTargetId::TangentNormal;
    BakerTargetGroup Group        = BakerTargetGroup::Normals;
    const char*      Label        = "Tangent Normal";
    const char*      ShortSummary = "High-to-Low normal";
    bool             VolumeTarget = false;
};

struct BakerStudyDescriptor
{
    BakerStudyShape Study    = BakerStudyShape::UtahTeapot;
    const char*     Label    = "Utah Teapot (High/Low)";
    uint32_t        LowTris  = 16256u;
    uint32_t        HighTris = 16256u;
};

struct BakedPaintChannelTransfer
{
    bool                 Ready              = false;
    uint32_t             ResolutionPx       = 0u;
    std::vector<uint8_t> TangentNormalRgba8 {};
    std::vector<uint8_t> AmbientOccRgba8    {};
    std::vector<uint8_t> CurvatureRgba8     {};
    std::vector<uint8_t> HeightRgba8        {};
};

//------------------------------------------------------------------------------------------------------------------------
//                                                  SESSION SPECIFICATION
//------------------------------------------------------------------------------------------------------------------------

struct BakingGpuEngineStorage;

enum class BakeExportEncoding : uint8_t
{
    PngMap     = 0u,
    VolumeFvol = 1u,
};

enum class BakePipelinePhase : uint8_t
{
    Idle                = 0u,
    SurfaceDispatchWait = 1u,
    SurfaceCopyWait     = 2u,
    VolumeDispatchWait  = 3u,
};

struct BakingWorkspaceSession
{
    static constexpr std::size_t TargetCount = static_cast<std::size_t>(BakerTargetId::Count);

    BakerStudyShape         Study                   = BakerStudyShape::UtahTeapot;
    BakerViewportLayout     ViewportLayout          = BakerViewportLayout::ThreeDOnly;
    BakerComputeDevice      ComputeDevice           = BakerComputeDevice::AutoGpu;
    uint32_t                TargetResolutionPx      = 512u;
    TangentNormalConvention NormalConvention        = TangentNormalConvention::OpenGlPlusY;
    int32_t                 AoSampleCount           = 12;
    float                   FrontCageOffsetMeters   = 0.14f;
    float                   RearCageOffsetMeters    = 0.14f;
    float                   AoMaxRayDistanceMeters  = 0.45f;
    int32_t                 UvEdgePaddingPx         = 6;
    bool                    ShowHighWireOverlay     = false;
    bool                    ShowCageOverlay         = false;

    uint32_t                VolumeGridDim           = 36u;
    bool                    SignedInteriorDistance  = true;
    float                   VolumeBoundsPadding     = 0.16f;
    VolumeSectionAxis       SectionAxis             = VolumeSectionAxis::AxisZ;
    float                   SectionDepthNormalized  = 0.50f;

    BakerTargetId           InspectedTarget         = BakerTargetId::TangentNormal;
    std::array<bool, TargetCount> SelectedTargets   {};
    std::array<bool, TargetCount> BakedReadyTargets {};

    bool                    BakingActive            = false;
    bool                    CancelRequested         = false;
    uint64_t                BakeCompletionRevision  = 0u;
    uint32_t                ActiveDebugViewOrdinal  = 0u;
    bool                    ShowHistogramOverlay    = false;
    bool                    CompareReferenceBaked   = false; // Split view shows unbaked clay on 3D half vs baked map on 2D half
    BakeExportEncoding      ExportEncoding          = BakeExportEncoding::PngMap;
    bool                    VolumeSdfBaked          = false;
    bool                    SurfaceBaked            = false;
    bool                    BridgedToPaint          = false;
    float                   BakeProgress            = 0.0f;
    std::string             ProgressStatus          = "Ready to bake";
    std::string             DeviceIndicatorText     = "Vulkan GPU Ready";
    std::string             CustomLowAssetLabel     {};
    std::string             CustomHighAssetLabel    {};
    std::string             LastExportedPath        {};
    BakedPaintChannelTransfer PaintTransferSnapshot {};

    // Interactive 3D Orbit Camera angles synced with BakingViewportPane
    float                   CameraYawRadians        = 0.72f;
    float                   CameraPitchRadians      = 0.36f;
    float                   CameraDistanceMeters    = 2.25f;
    float                   CameraPivotX            = 0.0f;
    float                   CameraPivotY            = 0.0f;
    float                   CameraPivotZ            = 0.45f;

    std::unique_ptr<BakingGpuEngineStorage> GpuStorage {};

    BakingWorkspaceSession() noexcept;
    ~BakingWorkspaceSession() noexcept;

    BakingWorkspaceSession(BakingWorkspaceSession&&) noexcept            = default;
    BakingWorkspaceSession& operator=(BakingWorkspaceSession&&) noexcept = default;
    BakingWorkspaceSession(const BakingWorkspaceSession&)                = delete;
    BakingWorkspaceSession& operator=(const BakingWorkspaceSession&)     = delete;

    void AttachExternalVulkanDevice(
        GeometricRaster::VulkanInterchange* ExternalDevice,
        const std::filesystem::path&        ShaderDirectory = {});

    [[nodiscard]] bool EnsureGpuEngineReady();
    [[nodiscard]] bool ResyncStudyPairToGpu();

    void ResetDefaults() noexcept;
    void ApplyQuickPreset(BakerQuickPreset Preset) noexcept;
    void ToggleTargetSelected(BakerTargetId Target) noexcept;
    void InspectTarget(BakerTargetId Target) noexcept;
    void SelectStudy(BakerStudyShape NextStudy) noexcept;
    void AssignResolution(uint32_t NextResPx) noexcept;
    void AssignVolumeGridDim(uint32_t NextDim) noexcept;
    void ExecuteBakeSimulation() noexcept;
    void RequestBakeCancel() noexcept;
    void AdvanceBakeFrame() noexcept;
    bool RunBakeToCompletion(uint32_t MaxIterations = 20000u) noexcept;
    void ApplyToolDeckDebugView(uint32_t ViewOrdinal) noexcept;
    void AutoFitCageOffsets() noexcept;
    void CycleRayDistance() noexcept;
    void CycleEdgePadding() noexcept;
    [[nodiscard]] std::array<uint32_t, 64u> ComputeInspectedLuminanceHistogram() const;
    void RefreshSdfSectionOnGpu() noexcept;
    void SendBakedTargetsToPaint() noexcept;

    void ResetOrbitCamera() noexcept;
    void OrbitCameraByDelta(float DeltaYawRad, float DeltaPitchRad) noexcept;
    void PanCameraByDelta(float RightMeters, float UpMeters) noexcept;
    void ZoomCameraByFactor(float ScaleMultiplier) noexcept;

    [[nodiscard]] bool RenderSpatialViewportRgba8(
        uint32_t             WidthPx,
        uint32_t             HeightPx,
        std::vector<uint8_t>& OutRgbaPixels);

    [[nodiscard]] bool QueryInspectedPlanarRgba8(
        const uint8_t*& OutPixels,
        uint32_t&       OutWidthPx,
        uint32_t&       OutHeightPx) const noexcept;

    [[nodiscard]] bool LoadCustomStudyAsset(
        const std::filesystem::path& AssetFilePath,
        bool                         ImportAsHighPoly,
        std::string*                 OutDiagnostic = nullptr);

    [[nodiscard]] bool ExportInspectedTargetPng(const std::filesystem::path& ExplicitOutputPath = {});
    [[nodiscard]] bool ExportVolumeSdfFvol(const std::filesystem::path& ExplicitOutputPath = {});

    [[nodiscard]] uint32_t QueryActiveLowTriangles() const noexcept;
    [[nodiscard]] uint32_t QueryActiveHighTriangles() const noexcept;
    [[nodiscard]] std::size_t CountSelectedTargets() const noexcept;
    [[nodiscard]] bool        QueryPresetMatched(BakerQuickPreset Preset) const noexcept;
    [[nodiscard]] bool        QueryTargetReady(BakerTargetId Target) const noexcept;
    [[nodiscard]] const BakerStudyDescriptor& QueryActiveStudyDescriptor() const noexcept;

    [[nodiscard]] static const std::array<BakerTargetDescriptor, TargetCount>& QueryTargetRegistry() noexcept;
    [[nodiscard]] static const BakerTargetDescriptor& QueryTargetDescriptor(BakerTargetId Target) noexcept;
    [[nodiscard]] static const std::array<BakerStudyDescriptor, 5u>& QueryStudyRegistry() noexcept;
    [[nodiscard]] static const char* QueryGroupHeading(BakerTargetGroup Group) noexcept;

private:
    friend class BakingWorkspaceHost;
    void FinishActiveBake(bool Cancelled, double ElapsedMs) noexcept;

    GeometricRaster::Baking::SurfaceBakeExecutionSpec ActiveSurfaceSpec   {};
    GeometricRaster::Baking::VolumeBakeExecutionSpec  ActiveVolumeSpec    {};
    GeometricRaster::Baking::BakeAccelerationEngine   ActiveBackend       = GeometricRaster::Baking::BakeAccelerationEngine::GtxComputeBvh4;
    BakePipelinePhase          PipelinePhase          = BakePipelinePhase::Idle;
    VkCommandBuffer            InFlightCommand        = VK_NULL_HANDLE;
    uint64_t                   InFlightTick           = 0ull;
    uint32_t                   ActiveSurfaceChannel   = 0u;
    uint32_t                   CompletedSurfaceMaps   = 0u;
    uint32_t                   TotalSurfaceMaps       = 0u;
    std::size_t                RequestedTargetCount   = 0u;
    bool                       WantVolumeThisBake     = false;
    bool                       VolumeDoneThisBake     = false;
    double                     AccumulatedGpuMs       = 0.0;
    std::atomic<bool>          CancelFlag             { false };
    std::chrono::steady_clock::time_point BakeStartTime {};
};

} // namespace Frontier::Workspaces
