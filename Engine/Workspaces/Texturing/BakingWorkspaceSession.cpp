/*============================================================================================================================================
                                                          BAKINGWORKSPACESESSION.CPP
============================================================================================================================================*/
// 🧩 Implementation of BakingWorkspaceSession: real Vulkan GPU GTX BVH4 + RTX RayQuery baking, study import & PNG/.fvol export.

#include "Engine/Workspaces/Texturing/BakingWorkspaceSession.h"

#include "Engine/GeometricRaster/Baking/GpuTextureBaker.h"
#include "Engine/GeometricRaster/Baking/GpuSdfBaker.h"
#include "Engine/GeometricRaster/Baking/StudyGeometryBuilder.h"
#include "Engine/GeometricRaster/Baking/TextureBakerRasterizer.h"
#include "Engine/GeometricRaster/VulkanInterchange.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <thread>

namespace Frontier::Workspaces
{

using namespace Frontier::GeometricRaster;
using namespace Frontier::GeometricRaster::Baking;

struct BakingGpuEngineStorage
{
    std::unique_ptr<VulkanInterchange> OwnedDevice {};
    VulkanInterchange*                 ActiveDevice = nullptr;
    std::filesystem::path              ShaderDirectory {};
    GpuTextureBaker                    Baker {};
    GpuSdfBaker                        SdfBaker {};
    TextureBakerRasterizer             Rasterizer {};
    PreparedStudyPair                  StudyPair {};
    bool                               StudyUploadedToGpu = false;
    bool                               HasCustomLow  = false;
    bool                               HasCustomHigh = false;
    uint32_t                           ActiveLowTris  = 0u;
    uint32_t                           ActiveHighTris = 0u;

    ~BakingGpuEngineStorage()
    {
        Rasterizer.TeardownRasterizer();
        SdfBaker.TeardownSdfBaker();
        Baker.TeardownBaker();
        if (OwnedDevice != nullptr)
        {
            OwnedDevice->TeardownInterchange();
        }
    }
};

namespace
{

constexpr std::array<BakerTargetDescriptor, BakingWorkspaceSession::TargetCount> BakerTargetEntries {{
    { BakerTargetId::VolumeSdf,          BakerTargetGroup::VolumeDistance, "Volume SDF",            "3D distance grid",     true  },
    { BakerTargetId::TangentNormal,      BakerTargetGroup::Normals,           "Tangent Normal",        "High-to-Low normal",   false },
    { BakerTargetId::WorldNormal,        BakerTargetGroup::Normals,           "World Normal",          "Scene XYZ vector",     false },
    { BakerTargetId::ModelSpaceNormal,   BakerTargetGroup::Normals,           "Object Normal",         "Local XYZ vector",     false },
    { BakerTargetId::BentNormal,         BakerTargetGroup::Normals,           "Bent Normal",           "Average unoccluded ray", false },
    { BakerTargetId::BevelNormal,        BakerTargetGroup::Normals,           "Bevel Normal",          "Rounded edge filter",  false },
    { BakerTargetId::AmbientOcclusion,   BakerTargetGroup::Surface,           "Ambient Occlusion",     "Hemisphere sky AO",    false },
    { BakerTargetId::SecondaryAo,        BakerTargetGroup::Surface,           "Secondary AO",          "Tight contact creases",false },
    { BakerTargetId::Curvature,          BakerTargetGroup::Surface,           "Curvature",             "Ridge & cavity signed",false },
    { BakerTargetId::Convexity,          BakerTargetGroup::Surface,           "Convexity",             "Positive ridges",      false },
    { BakerTargetId::Concavity,          BakerTargetGroup::Surface,           "Concavity",             "Recessed grooves",     false },
    { BakerTargetId::Thickness,          BakerTargetGroup::Surface,           "Thickness",             "Interior ray depth",   false },
    { BakerTargetId::HeightDisplacement, BakerTargetGroup::Surface,           "Height / Displacement", "Cage ray offset",      false },
    { BakerTargetId::TopDownDust,        BakerTargetGroup::DiagnosticMasks,       "Top-Down Dust",         "Directional overlay",  false },
    { BakerTargetId::UvIslandId,         BakerTargetGroup::DiagnosticMasks,       "UV Island ID",          "Chart color index",    false },
    { BakerTargetId::PartMaterialId,     BakerTargetGroup::DiagnosticMasks,       "Part / Material ID",    "Sub-surface ID color", false },
    { BakerTargetId::WorldPosition,      BakerTargetGroup::DiagnosticMasks,       "World Position",        "Normalized XYZ bbox",  false },
    { BakerTargetId::UvWireframe,        BakerTargetGroup::DiagnosticMasks,       "UV Wireframe",          "Edge triangle overlay",false },
}};

constexpr std::array<BakerStudyDescriptor, 5u> BakerStudyEntries {{
    { BakerStudyShape::UtahTeapot, "Utah Teapot (High/Low)", 2928u,  12544u },
    { BakerStudyShape::ShaderBall, "Shader Ball (High/Low)", 2520u,  12928u },
    { BakerStudyShape::ChamferBox, "Chamfer Box (High/Low)",  192u,   9408u },
    { BakerStudyShape::UvSphere,   "UV Sphere (High/Low)",   1280u,   6912u },
    { BakerStudyShape::TorusKnot,  "Torus Knot Study",       1728u,  12096u },
}};

[[nodiscard]] std::filesystem::path DiscoverRepoRoot()
{
#ifdef FRONTIER_REPO_ROOT_DIR
    return std::filesystem::path(FRONTIER_REPO_ROOT_DIR);
#else
    return std::filesystem::current_path();
#endif
}

[[nodiscard]] StudyGeometryCategory ToStudyKind(BakerStudyShape Shape) noexcept
{
    switch (Shape)
    {
        case BakerStudyShape::UtahTeapot: return StudyGeometryCategory::UtahTeapot;
        case BakerStudyShape::ShaderBall: return StudyGeometryCategory::ShaderBall;
        case BakerStudyShape::ChamferBox: return StudyGeometryCategory::ChamferBox;
        case BakerStudyShape::UvSphere:   return StudyGeometryCategory::UvSphere;
        case BakerStudyShape::TorusKnot:  return StudyGeometryCategory::TorusKnot;
        default:                          return StudyGeometryCategory::UtahTeapot;
    }
}

[[nodiscard]] const char* ShortFileSanitizedTarget(BakerTargetId Target) noexcept
{
    switch (Target)
    {
        case BakerTargetId::VolumeSdf:          return "VolumeSdfSlice";
        case BakerTargetId::TangentNormal:      return "TangentNormal";
        case BakerTargetId::WorldNormal:        return "WorldNormal";
        case BakerTargetId::ModelSpaceNormal:   return "ObjectNormal";
        case BakerTargetId::BentNormal:         return "BentNormal";
        case BakerTargetId::BevelNormal:        return "BevelNormal";
        case BakerTargetId::AmbientOcclusion:   return "AmbientOcclusion";
        case BakerTargetId::SecondaryAo:        return "SecondaryAO";
        case BakerTargetId::Curvature:          return "Curvature";
        case BakerTargetId::Convexity:          return "Convexity";
        case BakerTargetId::Concavity:          return "Concavity";
        case BakerTargetId::Thickness:          return "Thickness";
        case BakerTargetId::HeightDisplacement: return "Height";
        case BakerTargetId::TopDownDust:        return "TopDownDust";
        case BakerTargetId::UvIslandId:         return "UvIslandId";
        case BakerTargetId::PartMaterialId:     return "PartMaterialId";
        case BakerTargetId::WorldPosition:      return "WorldPosition";
        case BakerTargetId::UvWireframe:        return "UvWireframe";
        default:                                return "Channel";
    }
}

} // namespace

BakingWorkspaceSession::BakingWorkspaceSession() noexcept
{
    ResetDefaults();
}

BakingWorkspaceSession::~BakingWorkspaceSession() noexcept
{
    if (BakingActive)
    {
        RequestBakeCancel();
        (void)RunBakeToCompletion();
    }
}

void BakingWorkspaceSession::AttachExternalVulkanDevice(
    VulkanInterchange*           ExternalDevice,
    const std::filesystem::path& ShaderDirectory)
{
    if (BakingActive)
    {
        RequestBakeCancel();
        (void)RunBakeToCompletion();
    }
    if (!GpuStorage)
    {
        GpuStorage = std::make_unique<BakingGpuEngineStorage>();
    }
    GpuStorage->Rasterizer.TeardownRasterizer();
    GpuStorage->SdfBaker.TeardownSdfBaker();
    GpuStorage->Baker.TeardownBaker();
    GpuStorage->OwnedDevice.reset();
    GpuStorage->ActiveDevice      = ExternalDevice;
    GpuStorage->ShaderDirectory   = ShaderDirectory;
    GpuStorage->StudyUploadedToGpu = false;
}

bool BakingWorkspaceSession::EnsureGpuEngineReady()
{
    if (!GpuStorage)
    {
        GpuStorage = std::make_unique<BakingGpuEngineStorage>();
    }

    if (GpuStorage->ActiveDevice == nullptr)
    {
        GpuStorage->OwnedDevice = std::make_unique<VulkanInterchange>();
        std::string Diag;
        if (!GpuStorage->OwnedDevice->InitializeInterchange(DiscoverRepoRoot(), &Diag))
        {
            ProgressStatus      = "Vulkan init failed: " + Diag;
            DeviceIndicatorText = "GPU Unavailable";
            return false;
        }
        GpuStorage->ActiveDevice = GpuStorage->OwnedDevice.get();
    }

    if (!GpuStorage->Baker.Ready())
    {
        if (!GpuStorage->Baker.InitializeBaker(GpuStorage->ActiveDevice, GpuStorage->ShaderDirectory) ||
            !GpuStorage->SdfBaker.InitializeSdfBaker(GpuStorage->ActiveDevice, GpuStorage->ShaderDirectory))
        {
            ProgressStatus      = "Shader compile/load failed";
            DeviceIndicatorText = "Baker Init Error";
            return false;
        }
    }

    if (!GpuStorage->Rasterizer.Ready())
    {
        if (!GpuStorage->Rasterizer.InitializeRasterizer(
                GpuStorage->ActiveDevice,
                &GpuStorage->Baker,
                GpuStorage->ShaderDirectory))
        {
            ProgressStatus = "Preview rasterizer init failed";
            return false;
        }
    }

    if (!GpuStorage->StudyUploadedToGpu)
    {
        if (!GpuStorage->HasCustomLow && !GpuStorage->HasCustomHigh)
        {
            GpuStorage->StudyPair = StudyGeometryBuilder::ConstructStudioStudy(ToStudyKind(Study));
        }
        if (!GpuStorage->Baker.UploadStudyGeometry(GpuStorage->StudyPair))
        {
            ProgressStatus = "Study GPU upload failed";
            return false;
        }
        GpuStorage->ActiveLowTris      = GpuStorage->StudyPair.LowTriangleCount;
        GpuStorage->ActiveHighTris     = GpuStorage->StudyPair.HighTriangleCount;
        GpuStorage->StudyUploadedToGpu = true;

        BakeOrbitCamera Cam {};
        TextureBakerRasterizer::AlignCameraToStudy(GpuStorage->StudyPair, Cam);
        CameraYawRadians     = Cam.YawRadians;
        CameraPitchRadians   = Cam.PitchRadians;
        CameraDistanceMeters = Cam.DistanceMeters;
        CameraPivotX         = Cam.TargetPivot.X;
        CameraPivotY         = Cam.TargetPivot.Y;
        CameraPivotZ         = Cam.TargetPivot.Z;
    }

    const bool PreferCompute = (ComputeDevice == BakerComputeDevice::GtxComputeBvh4);
    const BakeAccelerationEngine ActiveBackend = GpuStorage->Baker.QueryActiveBackend(PreferCompute);
    const std::string_view Adapter = GpuStorage->ActiveDevice->QueryAdapterName();
    const std::string AdapterShort(Adapter.substr(0u, std::min<std::size_t>(Adapter.size(), 22u)));
    DeviceIndicatorText = (ActiveBackend == BakeAccelerationEngine::RtxHardwareRayQuery)
        ? ("RTX RayQuery · " + AdapterShort)
        : ("GTX BVH4 · " + AdapterShort);
    return true;
}

void BakingWorkspaceSession::ResetDefaults() noexcept
{
    if (BakingActive)
    {
        RequestBakeCancel();
        (void)RunBakeToCompletion();
    }
    CancelRequested        = false;
    ActiveDebugViewOrdinal = 0u;
    ShowHistogramOverlay   = false;
    CompareReferenceBaked  = false;
    ExportEncoding         = BakeExportEncoding::PngMap;
    Study                  = BakerStudyShape::UtahTeapot;
    ViewportLayout         = BakerViewportLayout::ThreeDOnly;
    ComputeDevice          = BakerComputeDevice::AutoGpu;
    TargetResolutionPx     = 512u;
    NormalConvention       = TangentNormalConvention::OpenGlPlusY;
    AoSampleCount          = 12;
    FrontCageOffsetMeters  = 0.14f;
    RearCageOffsetMeters   = 0.14f;
    AoMaxRayDistanceMeters = 0.45f;
    UvEdgePaddingPx        = 6;
    ShowHighWireOverlay    = false;
    ShowCageOverlay        = false;

    VolumeGridDim          = 36u;
    SignedInteriorDistance = true;
    VolumeBoundsPadding    = 0.16f;
    SectionAxis            = VolumeSectionAxis::AxisZ;
    SectionDepthNormalized = 0.50f;

    InspectedTarget        = BakerTargetId::TangentNormal;
    BakedReadyTargets.fill(false);
    BakingActive           = false;
    VolumeSdfBaked         = false;
    SurfaceBaked           = false;
    BridgedToPaint         = false;
    BakeProgress           = 0.0f;
    ProgressStatus         = "Ready to bake";
    DeviceIndicatorText    = "Vulkan GPU Ready";
    CustomLowAssetLabel.clear();
    CustomHighAssetLabel.clear();
    LastExportedPath.clear();
    PaintTransferSnapshot  = {};

    ResetOrbitCamera();
    ApplyQuickPreset(BakerQuickPreset::PbrPlusVolume);
}

void BakingWorkspaceSession::ResetOrbitCamera() noexcept
{
    if (GpuStorage && GpuStorage->StudyUploadedToGpu)
    {
        BakeOrbitCamera Cam {};
        TextureBakerRasterizer::AlignCameraToStudy(GpuStorage->StudyPair, Cam);
        CameraYawRadians     = Cam.YawRadians;
        CameraPitchRadians   = Cam.PitchRadians;
        CameraDistanceMeters = Cam.DistanceMeters;
        CameraPivotX         = Cam.TargetPivot.X;
        CameraPivotY         = Cam.TargetPivot.Y;
        CameraPivotZ         = Cam.TargetPivot.Z;
    }
    else
    {
        CameraYawRadians     = 0.72f;
        CameraPitchRadians   = 0.36f;
        CameraDistanceMeters = 2.25f;
        CameraPivotX         = 0.0f;
        CameraPivotY         = 0.0f;
        CameraPivotZ         = 0.45f;
    }
}

void BakingWorkspaceSession::OrbitCameraByDelta(float DeltaYawRad, float DeltaPitchRad) noexcept
{
    CameraYawRadians   += DeltaYawRad;
    CameraPitchRadians  = std::clamp(CameraPitchRadians + DeltaPitchRad, -1.42f, 1.42f);
}

void BakingWorkspaceSession::PanCameraByDelta(float RightMeters, float UpMeters) noexcept
{
    const float Cy = std::cos(CameraYawRadians);
    const float Sy = std::sin(CameraYawRadians);
    CameraPivotX += -Sy * RightMeters;
    CameraPivotY +=  Cy * RightMeters;
    CameraPivotZ +=  UpMeters;
}

void BakingWorkspaceSession::ZoomCameraByFactor(float ScaleMultiplier) noexcept
{
    CameraDistanceMeters = std::clamp(CameraDistanceMeters * ScaleMultiplier, 0.35f, 18.0f);
}

void BakingWorkspaceSession::ApplyQuickPreset(BakerQuickPreset Preset) noexcept
{
    SelectedTargets.fill(false);
    if (Preset == BakerQuickPreset::PbrStandard)
    {
        SelectedTargets[static_cast<std::size_t>(BakerTargetId::TangentNormal)]      = true;
        SelectedTargets[static_cast<std::size_t>(BakerTargetId::AmbientOcclusion)]   = true;
        SelectedTargets[static_cast<std::size_t>(BakerTargetId::Curvature)]          = true;
        SelectedTargets[static_cast<std::size_t>(BakerTargetId::HeightDisplacement)] = true;
    }
    else if (Preset == BakerQuickPreset::PbrPlusVolume)
    {
        SelectedTargets[static_cast<std::size_t>(BakerTargetId::VolumeSdf)]          = true;
        SelectedTargets[static_cast<std::size_t>(BakerTargetId::TangentNormal)]      = true;
        SelectedTargets[static_cast<std::size_t>(BakerTargetId::AmbientOcclusion)]   = true;
        SelectedTargets[static_cast<std::size_t>(BakerTargetId::Curvature)]          = true;
        SelectedTargets[static_cast<std::size_t>(BakerTargetId::HeightDisplacement)] = true;
    }
    else if (Preset == BakerQuickPreset::Normals)
    {
        SelectedTargets[static_cast<std::size_t>(BakerTargetId::TangentNormal)] = true;
        SelectedTargets[static_cast<std::size_t>(BakerTargetId::WorldNormal)]   = true;
        SelectedTargets[static_cast<std::size_t>(BakerTargetId::BentNormal)]    = true;
        SelectedTargets[static_cast<std::size_t>(BakerTargetId::BevelNormal)]   = true;
    }
    else
    {
        SelectedTargets.fill(true);
    }
}

void BakingWorkspaceSession::ToggleTargetSelected(BakerTargetId Target) noexcept
{
    const std::size_t Index = static_cast<std::size_t>(Target);
    if (Index < SelectedTargets.size())
    {
        SelectedTargets[Index] = !SelectedTargets[Index];
    }
}

void BakingWorkspaceSession::InspectTarget(BakerTargetId Target) noexcept
{
    if (static_cast<std::size_t>(Target) < TargetCount)
    {
        InspectedTarget = Target;
    }
}

void BakingWorkspaceSession::SelectStudy(BakerStudyShape NextStudy) noexcept
{
    if (BakingActive)
    {
        RequestBakeCancel();
        (void)RunBakeToCompletion();
    }
    if (static_cast<std::size_t>(NextStudy) < BakerStudyEntries.size())
    {
        Study          = NextStudy;
        SurfaceBaked   = false;
        VolumeSdfBaked = false;
        BridgedToPaint = false;
        BakedReadyTargets.fill(false);
        BakeProgress   = 0.0f;
        ProgressStatus = "Ready to bake";
        CustomLowAssetLabel.clear();
        CustomHighAssetLabel.clear();
        if (GpuStorage)
        {
            GpuStorage->HasCustomLow       = false;
            GpuStorage->HasCustomHigh      = false;
            GpuStorage->StudyUploadedToGpu = false;
        }
    }
}

void BakingWorkspaceSession::AssignResolution(uint32_t NextResPx) noexcept
{
    if (NextResPx == 256u || NextResPx == 512u || NextResPx == 1024u || NextResPx == 2048u)
    {
        TargetResolutionPx = NextResPx;
    }
}

void BakingWorkspaceSession::AssignVolumeGridDim(uint32_t NextDim) noexcept
{
    if (NextDim == 24u || NextDim == 36u || NextDim == 48u || NextDim == 64u)
    {
        VolumeGridDim = NextDim;
    }
}

void BakingWorkspaceSession::ExecuteBakeSimulation() noexcept
{
    if (BakingActive)
    {
        return;
    }

    RequestedTargetCount = 0u;
    bool     AnySurface  = false;
    uint32_t ActiveMask  = 0u;
    TotalSurfaceMaps     = 0u;
    WantVolumeThisBake   = false;
    VolumeDoneThisBake   = false;
    for (std::size_t I = 0u; I < TargetCount; ++I)
    {
        if (!SelectedTargets[I])
        {
            continue;
        }
        ++RequestedTargetCount;
        ActiveMask |= (1u << I);
        if (I == static_cast<std::size_t>(BakerTargetId::VolumeSdf))
        {
            WantVolumeThisBake = true;
        }
        else
        {
            AnySurface = true;
            ++TotalSurfaceMaps;
        }
    }
    if (RequestedTargetCount == 0u)
    {
        ProgressStatus = "Select at least one bake target";
        BakeProgress   = 0.0f;
        return;
    }

    if (!EnsureGpuEngineReady())
    {
        BakeProgress = 0.0f;
        return;
    }

    CancelRequested     = false;
    CancelFlag.store(false, std::memory_order_relaxed);
    CompletedSurfaceMaps = 0u;
    ActiveSurfaceChannel = 0u;
    AccumulatedGpuMs     = 0.0;
    InFlightCommand      = VK_NULL_HANDLE;
    InFlightTick         = 0ull;
    BakeStartTime        = std::chrono::steady_clock::now();
    const bool PreferCompute = (ComputeDevice == BakerComputeDevice::GtxComputeBvh4);
    ActiveBackend        = GpuStorage->Baker.QueryActiveBackend(PreferCompute);

    ActiveSurfaceSpec                         = {};
    ActiveSurfaceSpec.ResolutionPx            = TargetResolutionPx;
    ActiveSurfaceSpec.AoSampleCount           = static_cast<uint32_t>(std::clamp(AoSampleCount, 4, 64));
    ActiveSurfaceSpec.FrontCageMeters         = FrontCageOffsetMeters;
    ActiveSurfaceSpec.RearCageMeters          = RearCageOffsetMeters;
    ActiveSurfaceSpec.AoMaxRayDistanceMeters  = AoMaxRayDistanceMeters;
    ActiveSurfaceSpec.TangentSignY            = (NormalConvention == TangentNormalConvention::DirectXMinusY) ? -1.0f : 1.0f;
    ActiveSurfaceSpec.EdgePaddingPx           = static_cast<uint32_t>(std::clamp(UvEdgePaddingPx, 0, 24));
    ActiveSurfaceSpec.ActiveTargetBitmask     = ActiveMask;
    ActiveSurfaceSpec.PreferComputeBvh4       = PreferCompute;
    ActiveSurfaceSpec.CancelToken             = &CancelFlag;

    ActiveVolumeSpec                          = {};
    ActiveVolumeSpec.GridDim                  = VolumeGridDim;
    ActiveVolumeSpec.SignedInteriorDistance   = SignedInteriorDistance;
    ActiveVolumeSpec.BoundsPaddingFraction    = VolumeBoundsPadding;
    ActiveVolumeSpec.SectionAxis              = static_cast<uint32_t>(SectionAxis);
    ActiveVolumeSpec.SectionDepthNormalized   = SectionDepthNormalized;
    ActiveVolumeSpec.SectionSizePx            = 512u;
    ActiveVolumeSpec.PreferComputeBvh4        = PreferCompute;

    BakingActive = true;
    BakeProgress = 0.0f;

    if (AnySurface)
    {
        GeometricRaster::Baking::BakeCompletionSummary DispatchSummary {};
        if (!GpuStorage->Baker.BeginSurfaceBakeDispatch(ActiveSurfaceSpec, DispatchSummary, InFlightCommand, InFlightTick))
        {
            BakingActive   = false;
            PipelinePhase  = BakePipelinePhase::Idle;
            ProgressStatus = DispatchSummary.DiagnosticText;
            return;
        }
        ActiveBackend = DispatchSummary.ExecutedBackend;
        PipelinePhase = BakePipelinePhase::SurfaceDispatchWait;
        ProgressStatus = "Tracing high-to-low surface rays...";
        return;
    }

    if (WantVolumeThisBake)
    {
        GeometricRaster::Baking::BakeCompletionSummary VolSummary {};
        if (!GpuStorage->SdfBaker.BeginVolumeSdfDispatch(
                GpuStorage->Baker.InspectAccel(), GpuStorage->Baker.InspectActiveStudy(),
                ActiveVolumeSpec, VolSummary, InFlightCommand, InFlightTick))
        {
            BakingActive   = false;
            PipelinePhase  = BakePipelinePhase::Idle;
            ProgressStatus = VolSummary.DiagnosticText;
            return;
        }
        PipelinePhase  = BakePipelinePhase::VolumeDispatchWait;
        ProgressStatus = "Tracing 3D volume SDF...";
    }
}

void BakingWorkspaceSession::RequestBakeCancel() noexcept
{
    if (!BakingActive || CancelRequested)
    {
        return;
    }
    CancelRequested = true;
    CancelFlag.store(true, std::memory_order_relaxed);
    ProgressStatus  = "Stopping after current GPU slice...";
}

void BakingWorkspaceSession::FinishActiveBake(bool Cancelled, double ElapsedMs) noexcept
{
    BakingActive = false;
    PipelinePhase = BakePipelinePhase::Idle;
    InFlightCommand = VK_NULL_HANDLE;
    InFlightTick    = 0ull;

    if (!SelectedTargets[static_cast<std::size_t>(InspectedTarget)] || !QueryTargetReady(InspectedTarget))
    {
        for (std::size_t I = 0u; I < TargetCount; ++I)
        {
            if (QueryTargetReady(static_cast<BakerTargetId>(I)))
            {
                InspectedTarget = static_cast<BakerTargetId>(I);
                break;
            }
        }
    }

    ++BakeCompletionRevision;
    const char* DeviceTag = (ActiveBackend == GeometricRaster::Baking::BakeAccelerationEngine::RtxHardwareRayQuery) ? "RTX RayQuery" : "GTX BVH4";
    char Buf[128] {};
    char BadgeBuf[80] {};
    if (Cancelled)
    {
        BakeProgress = (RequestedTargetCount > 0u)
            ? static_cast<float>(CompletedSurfaceMaps + (VolumeDoneThisBake ? 1u : 0u)) / static_cast<float>(RequestedTargetCount)
            : 0.0f;
        std::snprintf(Buf, sizeof(Buf), "Stopped · kept %u/%u surface maps · %.0f ms", CompletedSurfaceMaps, TotalSurfaceMaps, ElapsedMs);
        CancelRequested = false;
        CancelFlag.store(false, std::memory_order_relaxed);
    }
    else
    {
        BakeProgress = 1.0f;
        std::snprintf(Buf, sizeof(Buf), "Done · %s · %zu maps · %.0f ms", DeviceTag, RequestedTargetCount, ElapsedMs);
    }
    std::snprintf(BadgeBuf, sizeof(BadgeBuf), "%s · %.0f ms", DeviceTag, ElapsedMs);
    ProgressStatus      = Buf;
    DeviceIndicatorText = BadgeBuf;
}

void BakingWorkspaceSession::AdvanceBakeFrame() noexcept
{
    if (!BakingActive || GpuStorage == nullptr || !GpuStorage->Baker.Ready())
    {
        return;
    }

    if (CancelRequested && PipelinePhase == BakePipelinePhase::SurfaceDispatchWait)
    {
        // Cannot abort an in-flight GPU dispatch safely without waiting; drain it then stop before readback
    }

    auto* Device = GpuStorage->ActiveDevice;
    if (InFlightCommand != VK_NULL_HANDLE)
    {
        if (Device == nullptr || !Device->QueryTimelineReached(InFlightTick))
        {
            return;
        }
        Device->FreeCommandBuffer(InFlightCommand);
        InFlightCommand = VK_NULL_HANDLE;
        InFlightTick    = 0ull;

        if (PipelinePhase == BakePipelinePhase::SurfaceCopyWait && ActiveSurfaceChannel < GeometricRaster::Baking::GpuTextureBaker::SurfaceTargetCount)
        {
            GpuStorage->Baker.CompleteSurfaceChannelReadback(ActiveSurfaceChannel);
            const std::size_t TargetOrdinal = static_cast<std::size_t>(ActiveSurfaceChannel) + 1u;
            if (TargetOrdinal < TargetCount && SelectedTargets[TargetOrdinal] && !BakedReadyTargets[TargetOrdinal])
            {
                BakedReadyTargets[TargetOrdinal] = true;
                ++CompletedSurfaceMaps;
            }
            ++ActiveSurfaceChannel;
            ++BakeCompletionRevision;
            const uint32_t DoneUnits = CompletedSurfaceMaps + (VolumeDoneThisBake ? 1u : 0u);
            BakeProgress = (RequestedTargetCount > 0u)
                ? 0.95f * static_cast<float>(DoneUnits) / static_cast<float>(RequestedTargetCount)
                : 0.0f;
        }
    }

    const auto Now       = std::chrono::steady_clock::now();
    const double TotalMs = std::chrono::duration<double, std::milli>(Now - BakeStartTime).count();

    switch (PipelinePhase)
    {
        case BakePipelinePhase::SurfaceDispatchWait:
        {
            if (CancelRequested)
            {
                // Keep image layout valid for preview without copying channels
                GeometricRaster::Baking::BakeCompletionSummary Partial {};
                GpuStorage->Baker.FinalizeSurfaceBakeReadback(Partial);
                SurfaceBaked = (CompletedSurfaceMaps > 0u);
                FinishActiveBake(true, TotalMs);
                return;
            }
            ActiveSurfaceChannel = 0u;
            PipelinePhase        = BakePipelinePhase::SurfaceCopyWait;
            ProgressStatus       = "Reading back baked maps...";
            [[fallthrough]];
        }
        case BakePipelinePhase::SurfaceCopyWait:
        {
            if (ActiveSurfaceChannel >= GeometricRaster::Baking::GpuTextureBaker::SurfaceTargetCount)
            {
                GeometricRaster::Baking::BakeCompletionSummary SurfRes {};
                GpuStorage->Baker.FinalizeSurfaceBakeReadback(SurfRes);
                SurfaceBaked = (CompletedSurfaceMaps > 0u);
                AccumulatedGpuMs += SurfRes.SurfaceElapsedMs;
                ActiveBackend     = SurfRes.ExecutedBackend;

                if (!CancelRequested && WantVolumeThisBake && !VolumeDoneThisBake)
                {
                    GeometricRaster::Baking::BakeCompletionSummary VolSummary {};
                    if (GpuStorage->SdfBaker.BeginVolumeSdfDispatch(
                            GpuStorage->Baker.InspectAccel(), GpuStorage->Baker.InspectActiveStudy(),
                            ActiveVolumeSpec, VolSummary, InFlightCommand, InFlightTick))
                    {
                        PipelinePhase  = BakePipelinePhase::VolumeDispatchWait;
                        ProgressStatus = "Tracing 3D volume SDF...";
                        return;
                    }
                }
                FinishActiveBake(CancelRequested, TotalMs);
                return;
            }

            if (CancelRequested)
            {
                ActiveSurfaceChannel = GeometricRaster::Baking::GpuTextureBaker::SurfaceTargetCount;
                return;
            }

            // Submit at most one channel copy per frame slice; completion handled at frame top on timeline reach
            if (!GpuStorage->Baker.BeginSurfaceChannelReadback(ActiveSurfaceChannel, InFlightCommand, InFlightTick))
            {
                ActiveSurfaceChannel = GeometricRaster::Baking::GpuTextureBaker::SurfaceTargetCount;
            }
            return;
        }
        case BakePipelinePhase::VolumeDispatchWait:
        {
            if (CancelRequested)
            {
                FinishActiveBake(true, TotalMs);
                return;
            }
            GeometricRaster::Baking::BakeCompletionSummary VolRes {};
            GpuStorage->SdfBaker.CompleteVolumeSdfReadback(VolRes);
            VolumeSdfBaked = true;
            VolumeDoneThisBake = true;
            BakedReadyTargets[static_cast<std::size_t>(BakerTargetId::VolumeSdf)] = true;
            ++BakeCompletionRevision;
            FinishActiveBake(false, TotalMs);
            return;
        }
        case BakePipelinePhase::Idle:
        default:
            BakingActive = false;
            return;
    }
}

bool BakingWorkspaceSession::RunBakeToCompletion(uint32_t MaxIterations) noexcept
{
    if (!BakingActive)
    {
        ExecuteBakeSimulation();
    }
    uint32_t Iter = 0u;
    while (BakingActive && Iter < MaxIterations)
    {
        AdvanceBakeFrame();
        if (BakingActive)
        {
            std::this_thread::sleep_for(std::chrono::milliseconds(1));
        }
        ++Iter;
    }
    if (BakingActive && GpuStorage && GpuStorage->ActiveDevice)
    {
        vkQueueWaitIdle(GpuStorage->ActiveDevice->AccessQueue());
        AdvanceBakeFrame();
    }
    return !BakingActive;
}

void BakingWorkspaceSession::ApplyToolDeckDebugView(uint32_t ViewOrdinal) noexcept
{
    ActiveDebugViewOrdinal = std::min(ViewOrdinal, 5u);
    switch (ActiveDebugViewOrdinal)
    {
        case 0u: break; // Final shaded
        case 1u: break; // Clay
        case 2u: break; // Low wire
        case 3u: ShowCageOverlay = true; break;
        case 4u:
            if (SurfaceBaked)
            {
                if (QueryTargetReady(BakerTargetId::BentNormal))      InspectTarget(BakerTargetId::BentNormal);
                else if (QueryTargetReady(BakerTargetId::AmbientOcclusion)) InspectTarget(BakerTargetId::AmbientOcclusion);
            }
            break;
        case 5u: break; // Error heat
        default: break;
    }
}

bool BakingWorkspaceSession::ResyncStudyPairToGpu()
{
    if (!EnsureGpuEngineReady()) return false;
    if (GpuStorage != nullptr)
    {
        GpuStorage->StudyUploadedToGpu = false;
    }
    return EnsureGpuEngineReady();
}

void BakingWorkspaceSession::AutoFitCageOffsets() noexcept
{
    if (BakingActive) return;
    (void)EnsureGpuEngineReady();
    float Diag = 4.0f;
    if (GpuStorage && GpuStorage->Baker.Ready() && GpuStorage->Baker.QueryStudyUploaded())
    {
        Diag = GpuStorage->Baker.InspectActiveStudy().BoundsDiagMeters;
    }
    const float Offset = std::clamp(Diag * 0.035f, 0.01f, 0.60f);
    FrontCageOffsetMeters = Offset;
    RearCageOffsetMeters  = Offset;
    ShowCageOverlay       = true;
    ProgressStatus        = "Cage fitted to study bounds";
}

void BakingWorkspaceSession::CycleRayDistance() noexcept
{
    static constexpr float Steps[4] = { 0.15f, 0.45f, 1.0f, 2.5f };
    float Next = Steps[0];
    for (uint32_t I = 0u; I < 4u; ++I)
    {
        if (std::abs(AoMaxRayDistanceMeters - Steps[I]) < 1.0e-3f)
        {
            Next = Steps[(I + 1u) % 4u];
            break;
        }
    }
    AoMaxRayDistanceMeters = Next;
    char Buf[64] {};
    std::snprintf(Buf, sizeof(Buf), "AO ray distance %.2f m", Next);
    ProgressStatus = Buf;
}

void BakingWorkspaceSession::CycleEdgePadding() noexcept
{
    static constexpr int32_t Steps[4] = { 2, 6, 12, 24 };
    int32_t Next = Steps[0];
    for (uint32_t I = 0u; I < 4u; ++I)
    {
        if (UvEdgePaddingPx == Steps[I])
        {
            Next = Steps[(I + 1u) % 4u];
            break;
        }
    }
    UvEdgePaddingPx = Next;
    char Buf[64] {};
    std::snprintf(Buf, sizeof(Buf), "UV edge padding %d px", UvEdgePaddingPx);
    ProgressStatus = Buf;
}

std::array<uint32_t, 64u> BakingWorkspaceSession::ComputeInspectedLuminanceHistogram() const
{
    std::array<uint32_t, 64u> Bins {};
    const uint8_t* Pixels = nullptr;
    uint32_t W = 0u, H = 0u;
    if (BakingActive || !QueryInspectedPlanarRgba8(Pixels, W, H) || Pixels == nullptr)
    {
        return Bins;
    }
    const std::size_t TexelCount = static_cast<std::size_t>(W) * H;
    for (std::size_t I = 0u; I < TexelCount; ++I)
    {
        const uint8_t* P = Pixels + I * 4u;
        if (P[3] < 16u) continue;
        const uint32_t Lum = (54u * P[0] + 183u * P[1] + 19u * P[2]) >> 8u;
        Bins[std::min(63u, Lum >> 2u)] += 1u;
    }
    return Bins;
}

void BakingWorkspaceSession::RefreshSdfSectionOnGpu() noexcept
{
    if (!VolumeSdfBaked || !GpuStorage || !GpuStorage->Baker.Ready())
    {
        return;
    }
    (void)GpuStorage->SdfBaker.UpdateSdfSectionPreview(
        static_cast<uint32_t>(SectionAxis),
        SectionDepthNormalized,
        SignedInteriorDistance,
        512u);
}

void BakingWorkspaceSession::SendBakedTargetsToPaint() noexcept
{
    if (BakingActive) return;
    if (!SurfaceBaked || !GpuStorage || !GpuStorage->Baker.Ready())
    {
        return;
    }
    PaintTransferSnapshot.ResolutionPx       = GpuStorage->Baker.QuerySurfaceResolutionPx();
    PaintTransferSnapshot.TangentNormalRgba8 = GpuStorage->Baker.InspectChannelRgba8(0u);
    PaintTransferSnapshot.AmbientOccRgba8    = GpuStorage->Baker.InspectChannelRgba8(5u);
    PaintTransferSnapshot.CurvatureRgba8     = GpuStorage->Baker.InspectChannelRgba8(7u);
    PaintTransferSnapshot.HeightRgba8        = GpuStorage->Baker.InspectChannelRgba8(11u);
    PaintTransferSnapshot.Ready              = !PaintTransferSnapshot.TangentNormalRgba8.empty();

    BridgedToPaint = true;
    ProgressStatus = "Sent Baked AO / Curvature / Normals to Texture Paint";
}

bool BakingWorkspaceSession::RenderSpatialViewportRgba8(
    uint32_t              WidthPx,
    uint32_t              HeightPx,
    std::vector<uint8_t>& OutRgbaPixels)
{
    if (BakingActive)
    {
        return false;
    }
    if (!EnsureGpuEngineReady())
    {
        return false;
    }
    BakeViewportRenderSpec ViewSpec {};
    ViewSpec.WidthPx               = WidthPx;
    ViewSpec.HeightPx              = HeightPx;
    ViewSpec.InspectedTargetId     = static_cast<uint32_t>(InspectedTarget);
    ViewSpec.SurfaceBaked          = SurfaceBaked;
    ViewSpec.ShowHighWireOverlay   = ShowHighWireOverlay;
    ViewSpec.ShowCageOverlay       = ShowCageOverlay;
    ViewSpec.FrontCageMeters       = FrontCageOffsetMeters;
    ViewSpec.PreviewDebugMode      = ActiveDebugViewOrdinal;
    ViewSpec.Camera.TargetPivot    = { CameraPivotX, CameraPivotY, CameraPivotZ };
    ViewSpec.Camera.YawRadians     = CameraYawRadians;
    ViewSpec.Camera.PitchRadians   = CameraPitchRadians;
    ViewSpec.Camera.DistanceMeters = CameraDistanceMeters;
    ViewSpec.Camera.VerticalFovDeg = 42.0f;
    ViewSpec.Camera.Basis          = Mathematics::WorldCoordinateBasis::RightHandedZUp;

    if (!GpuStorage->Rasterizer.RenderSpatialViewport(ViewSpec))
    {
        return false;
    }
    OutRgbaPixels = GpuStorage->Rasterizer.InspectSpatialRgba8();
    return !OutRgbaPixels.empty();
}

bool BakingWorkspaceSession::QueryInspectedPlanarRgba8(
    const uint8_t*& OutPixels,
    uint32_t&       OutWidthPx,
    uint32_t&       OutHeightPx) const noexcept
{
    OutPixels   = nullptr;
    OutWidthPx  = 0u;
    OutHeightPx = 0u;
    if (BakingActive)
    {
        return false;
    }
    if (!GpuStorage || !GpuStorage->Baker.Ready())
    {
        return false;
    }
    if (InspectedTarget == BakerTargetId::VolumeSdf)
    {
        const auto& Sec = GpuStorage->SdfBaker.InspectSdfSectionRgba8();
        const uint32_t DimPx = GpuStorage->SdfBaker.QuerySdfSectionSizePx();
        if (DimPx == 0u || Sec.size() < static_cast<std::size_t>(DimPx) * DimPx * 4u)
        {
            return false;
        }
        OutPixels   = Sec.data();
        OutWidthPx  = DimPx;
        OutHeightPx = DimPx;
        return true;
    }

    const uint32_t ChannelSlot = static_cast<uint32_t>(InspectedTarget) - 1u;
    const uint32_t ResPx       = GpuStorage->Baker.QuerySurfaceResolutionPx();
    const auto&    Pixels      = GpuStorage->Baker.InspectChannelRgba8(ChannelSlot);
    if (ResPx == 0u || Pixels.size() < static_cast<std::size_t>(ResPx) * ResPx * 4u)
    {
        return false;
    }
    OutPixels   = Pixels.data();
    OutWidthPx  = ResPx;
    OutHeightPx = ResPx;
    return true;
}

bool BakingWorkspaceSession::LoadCustomStudyAsset(
    const std::filesystem::path& AssetFilePath,
    bool                         ImportAsHighPoly,
    std::string*                 OutDiagnostic)
{
    if (BakingActive)
    {
        RequestBakeCancel();
        (void)RunBakeToCompletion();
    }
    if (!GpuStorage)
    {
        GpuStorage = std::make_unique<BakingGpuEngineStorage>();
    }
    if (!GpuStorage->HasCustomLow && !GpuStorage->HasCustomHigh && GpuStorage->StudyPair.LowTriangleCount == 0u)
    {
        GpuStorage->StudyPair = StudyGeometryBuilder::ConstructStudioStudy(ToStudyKind(Study));
    }

    GeometrySpace::PolygonNetwork Imported {};
    const bool NormalizePedestal = (!GpuStorage->HasCustomLow && !GpuStorage->HasCustomHigh);
    if (!StudyGeometryBuilder::ImportPolygonNetworkFromFile(AssetFilePath, Imported, NormalizePedestal, OutDiagnostic))
    {
        return false;
    }

    GeometrySpace::PolygonNetwork LowNet  = GpuStorage->StudyPair.LowNetwork;
    GeometrySpace::PolygonNetwork HighNet = GpuStorage->StudyPair.HighNetwork;
    if (ImportAsHighPoly)
    {
        HighNet              = std::move(Imported);
        CustomHighAssetLabel = AssetFilePath.filename().string();
        GpuStorage->HasCustomHigh = true;
    }
    else
    {
        LowNet              = std::move(Imported);
        CustomLowAssetLabel = AssetFilePath.filename().string();
        GpuStorage->HasCustomLow = true;
        if (!GpuStorage->HasCustomHigh)
        {
            HighNet = LowNet;
        }
    }

    const std::string CombinedLabel = !CustomLowAssetLabel.empty()
        ? (CustomLowAssetLabel + " Study")
        : (!CustomHighAssetLabel.empty() ? (CustomHighAssetLabel + " Study") : QueryActiveStudyDescriptor().Label);

    GpuStorage->StudyPair          = StudyGeometryBuilder::PrepareFromPolygonNetworks(std::move(LowNet), std::move(HighNet), CombinedLabel);
    GpuStorage->ActiveLowTris      = GpuStorage->StudyPair.LowTriangleCount;
    GpuStorage->ActiveHighTris     = GpuStorage->StudyPair.HighTriangleCount;
    GpuStorage->StudyUploadedToGpu = false;

    SurfaceBaked   = false;
    VolumeSdfBaked = false;
    BridgedToPaint = false;
    BakedReadyTargets.fill(false);
    BakeProgress   = 0.0f;
    ProgressStatus = "Imported " + AssetFilePath.filename().string();
    return EnsureGpuEngineReady();
}

bool BakingWorkspaceSession::ExportInspectedTargetPng(const std::filesystem::path& ExplicitOutputPath)
{
    if (BakingActive) return false;
    if (!GpuStorage || !GpuStorage->Baker.Ready())
    {
        ProgressStatus = "Bake before exporting PNG";
        return false;
    }

    std::filesystem::path OutPath = ExplicitOutputPath;
    if (OutPath.empty())
    {
        const std::filesystem::path ExportDir = DiscoverRepoRoot() / "EngineExports/Baking";
        std::string FileName = std::string("Bake_") + ShortFileSanitizedTarget(InspectedTarget) + ".png";
        OutPath = ExportDir / FileName;
    }

    bool Ok = false;
    if (InspectedTarget == BakerTargetId::VolumeSdf)
    {
        Ok = GpuStorage->SdfBaker.ExportSdfSectionPng(OutPath);
    }
    else
    {
        Ok = GpuStorage->Baker.ExportSurfaceChannelPng(static_cast<uint32_t>(InspectedTarget) - 1u, OutPath);
    }
    if (Ok)
    {
        LastExportedPath = OutPath.string();
        ProgressStatus   = "Exported " + OutPath.filename().string();
    }
    else
    {
        ProgressStatus = "Bake target before exporting PNG";
    }
    return Ok;
}

bool BakingWorkspaceSession::ExportVolumeSdfFvol(const std::filesystem::path& ExplicitOutputPath)
{
    if (BakingActive) return false;
    if (!VolumeSdfBaked || !GpuStorage || !GpuStorage->Baker.Ready())
    {
        ProgressStatus = "Bake Volume SDF first";
        return false;
    }

    std::filesystem::path OutPath = ExplicitOutputPath;
    if (OutPath.empty())
    {
        OutPath = DiscoverRepoRoot() / "EngineExports/Baking/BakedVolumeSdf.fvol";
    }
    if (GpuStorage->SdfBaker.ExportVolumeFvol(OutPath))
    {
        LastExportedPath = OutPath.string();
        ProgressStatus   = "Exported " + OutPath.filename().string();
        return true;
    }
    ProgressStatus = "Failed writing .fvol file";
    return false;
}

uint32_t BakingWorkspaceSession::QueryActiveLowTriangles() const noexcept
{
    if (GpuStorage && GpuStorage->ActiveLowTris > 0u)
    {
        return GpuStorage->ActiveLowTris;
    }
    return QueryActiveStudyDescriptor().LowTris;
}

uint32_t BakingWorkspaceSession::QueryActiveHighTriangles() const noexcept
{
    if (GpuStorage && GpuStorage->ActiveHighTris > 0u)
    {
        return GpuStorage->ActiveHighTris;
    }
    return QueryActiveStudyDescriptor().HighTris;
}

std::size_t BakingWorkspaceSession::CountSelectedTargets() const noexcept
{
    std::size_t Total = 0u;
    for (bool Selected : SelectedTargets)
    {
        if (Selected)
        {
            ++Total;
        }
    }
    return Total;
}

bool BakingWorkspaceSession::QueryPresetMatched(BakerQuickPreset Preset) const noexcept
{
    BakingWorkspaceSession InspectSession;
    InspectSession.ApplyQuickPreset(Preset);
    return InspectSession.SelectedTargets == SelectedTargets;
}

bool BakingWorkspaceSession::QueryTargetReady(BakerTargetId Target) const noexcept
{
    const std::size_t Index = static_cast<std::size_t>(Target);
    return (Index < BakedReadyTargets.size()) && BakedReadyTargets[Index];
}

const BakerStudyDescriptor& BakingWorkspaceSession::QueryActiveStudyDescriptor() const noexcept
{
    const std::size_t Index = static_cast<std::size_t>(Study);
    return BakerStudyEntries[Index < BakerStudyEntries.size() ? Index : 0u];
}

const std::array<BakerTargetDescriptor, BakingWorkspaceSession::TargetCount>& BakingWorkspaceSession::QueryTargetRegistry() noexcept
{
    return BakerTargetEntries;
}

const BakerTargetDescriptor& BakingWorkspaceSession::QueryTargetDescriptor(BakerTargetId Target) noexcept
{
    const std::size_t Index = static_cast<std::size_t>(Target);
    return BakerTargetEntries[Index < BakerTargetEntries.size() ? Index : 0u];
}

const std::array<BakerStudyDescriptor, 5u>& BakingWorkspaceSession::QueryStudyRegistry() noexcept
{
    return BakerStudyEntries;
}

const char* BakingWorkspaceSession::QueryGroupHeading(BakerTargetGroup Group) noexcept
{
    switch (Group)
    {
        case BakerTargetGroup::VolumeDistance: return "3D Volume & Distance Field";
        case BakerTargetGroup::Normals:           return "Normals & Vectors";
        case BakerTargetGroup::Surface:           return "Surface, Occlusion & Curvature";
        case BakerTargetGroup::DiagnosticMasks:       return "Masks, Height & UV Layout";
        default:                                  return "Bake Targets";
    }
}

} // namespace Frontier::Workspaces
