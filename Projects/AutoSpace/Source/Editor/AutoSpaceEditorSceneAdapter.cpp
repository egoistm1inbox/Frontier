/*============================================================================================================================================
                                                  AUTOSPACEEDITORSCENEADAPTER.CPP
============================================================================================================================================*/
// 🧩 Frontier Editor & ProjectBrowser integration adapter populating AutoSpace's 3 Studio Lobbies inside Frontier Editor

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Source/Editor/AutoSpaceEditorSceneAdapter.h"

#include "Engine/Configuration/BuildConfiguration.h"

#if FRONTIER_PROFILE_EDITOR

#include "Engine/Lifecycle/ProjectEditorSceneRegistry.h"
#include "Engine/Mathematics/AxisCoordinates.h"
#include "Engine/Serialization/Container/TextFormatPrimitives.h"
#include "Source/Gameplay/HeroDriveKeyboardTranslator.h"
#include "Source/Gameplay/LobbyLifecycle.h"
#include "Source/Serialization/AutoSpaceSpaceResourceArchive.h"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <limits>
#include <memory>
#include <string>
#include <string_view>
#include <unordered_map>
#include <utility>
#include <vector>

namespace AutoSpace
{

namespace
{


[[nodiscard]] bool MatchesAutoSpaceProjectFile(const std::filesystem::path& ProjectSpacePath)
{
    if (ProjectSpacePath.empty())
    {
        return false;
    }
    const std::string SuffixLower = Frontier::Serialization::LowercaseAscii(ProjectSpacePath.extension().string());
    const std::string StemLower   = Frontier::Serialization::LowercaseAscii(ProjectSpacePath.stem().string());
    return SuffixLower == ".projectspace" && StemLower == "autospace";
}

[[nodiscard]] StudioLobbyId ResolveLobbyFromVariant(uint32_t VariantIndex) noexcept
{
    switch (VariantIndex % 4u)
    {
        case 1u:  return StudioLobbyId::StudioLobby2ForestStage;
        case 2u:  return StudioLobbyId::StudioLobby3RacingGarage;
        case 3u:  return StudioLobbyId::StudioLobby4TrainingGround;
        case 0u:
        default:  return StudioLobbyId::StudioLobby1Cyclorama;
    }
}

[[nodiscard]] float ResolveLobbyExposureGain(StudioLobbyId LobbyId) noexcept
{
    switch (LobbyId)
    {
        case StudioLobbyId::StudioLobby2ForestStage:    return 1.22f;
        case StudioLobbyId::StudioLobby3RacingGarage:   return 1.20f;
        case StudioLobbyId::StudioLobby4TrainingGround: return 1.05f;
        case StudioLobbyId::StudioLobby1Cyclorama:
        default:                                        return 1.18f;
    }
}

[[nodiscard]] bool QueryAutoSpaceBrowserDescriptor(
    const std::filesystem::path&                  ProjectSpacePath,
    const std::filesystem::path&                  RepositoryRoot,
    Frontier::Lifecycle::ProjectBrowserDisplayDescriptor& OutDescriptor)
{
    OutDescriptor.SummaryCaption = "Automotive Showcase · 4 Lobbies · Game & Editor";
    OutDescriptor.Description =
        "AutoSpace interactive automotive project with 4 selectable lobbies (Cyclorama, Forest Soundstage, "
        "Racing Garage, Training Ground), Jolt vehicle physics, live Eulerian tire smoke, studio lighting, and Game Mode.";
    OutDescriptor.ViewTitles = {
        "Lobby 1 · Cyclorama",
        "Lobby 2 · Forest Soundstage",
        "Lobby 3 · Racing Garage",
        "Lobby 4 · Training Ground",
    };

    const std::filesystem::path ProjectRoot    = ProjectSpacePath.has_parent_path() ? ProjectSpacePath.parent_path() : (RepositoryRoot / "Projects" / "AutoSpace");
    const std::filesystem::path ScreenshotsDir = ProjectRoot / "Saved" / "Screenshots";
    const std::filesystem::path ExhibitsDir    = RepositoryRoot / "Exhibits" / "Images" / "AutoSpace";
    const std::array<std::filesystem::path, 4> FallbackThumbs = {{
        ExhibitsDir / "studio-lobby-Hero34-VulkanGi.png",
        ExhibitsDir / "studio-lobby-2-Hero34-VulkanGi.png",
        ExhibitsDir / "studio-lobby-3-Hero34-VulkanGi.png",
        {},
    }};

    OutDescriptor.ViewThumbnailPaths.resize(4u);
    std::error_code ExistEc {};
    for (std::size_t Idx = 0u; Idx < 4u; ++Idx)
    {
        const std::filesystem::path RuntimeShot = ScreenshotsDir / ("Level_" + std::to_string(Idx) + ".png");
        if (std::filesystem::exists(RuntimeShot, ExistEc) && !ExistEc)
        {
            OutDescriptor.ViewThumbnailPaths[Idx] = RuntimeShot;
        }
        else if (!FallbackThumbs[Idx].empty() && std::filesystem::exists(FallbackThumbs[Idx], ExistEc) && !ExistEc)
        {
            OutDescriptor.ViewThumbnailPaths[Idx] = FallbackThumbs[Idx];
        }
        else
        {
            OutDescriptor.ViewThumbnailPaths[Idx] = RuntimeShot;
        }
    }
    return true;
}

[[nodiscard]] bool ConstructAutoSpaceEditorScene(
    const Frontier::Lifecycle::ProjectEditorSceneRequest& Request,
    Frontier::GeometricRaster::ShowcaseWorldSceneBundle&  OutBundle,
    Frontier::Lifecycle::ProjectEditorSceneResult&        OutResult,
    std::string&                                          OutDiagnostic)
{
    using namespace Frontier::GeometricRaster;
    using namespace Frontier::Mathematics;
    using namespace Frontier::SpatialAcceleration;

    const StudioLobbyId SelectedLobby = ResolveLobbyFromVariant(Request.SceneVariantIndex);
    const std::string   LobbyLabel(LobbyPolicyEngine::QueryLabel(SelectedLobby));

    // Phase 4: Prefer native disk-backed .WorldSpace / .MaterialSpace / .GeometrySpace (with embedded signed SDF)
    // / .PhotometrySpace assets when present under Projects/AutoSpace/Content/, falling back cleanly to procedural build.
    const std::filesystem::path ProjectRoot = Request.ProjectSpacePath.empty()
        ? (Request.RepositoryRoot / "Projects" / "AutoSpace")
        : Request.ProjectSpacePath.parent_path();
    const std::filesystem::path LobbyWorldPath =
        AutoSpaceSpaceResourceArchive::ResolveLobbyWorldPath(ProjectRoot, SelectedLobby);
    std::error_code DiskCheckEc {};
    if (std::filesystem::exists(LobbyWorldPath, DiskCheckEc))
    {
        std::vector<LobbyLoadedCameraPreset> DiskExtraCameras;
        LobbyArchiveSummary                  DiskSummary {};
        std::string                          DiskDiag {};
        if (AutoSpaceSpaceResourceArchive::LoadLobbyFromDisk(
                ProjectRoot,
                SelectedLobby,
                Request.ViewportWidthPx,
                Request.ViewportHeightPx,
                OutBundle,
                DiskExtraCameras,
                DiskSummary,
                DiskDiag))
        {
            OutResult.SceneFolderTitle         = "AutoSpace · " + LobbyLabel;
            OutResult.SceneFolderSubtitle      = "Disk-backed .WorldSpace · Native Space Resources";
            OutResult.ActiveVariantTitle       = LobbyLabel;
            OutResult.PreferredLightingMode    = UnifiedLightingMode::ExactReference;
            OutResult.PreferredExposureGain    = ResolveLobbyExposureGain(SelectedLobby);
            OutResult.DisableStaticClipmapBake = true;
            OutResult.ExtraCameras.clear();
            for (const auto& CamPreset : DiskExtraCameras)
            {
                Frontier::Lifecycle::ProjectSceneCameraEntry ExtraCam {};
                ExtraCam.Title    = CamPreset.Label.empty() ? "Camera Preset" : CamPreset.Label;
                ExtraCam.Subtitle = "AutoSpace Camera Preset (.WorldSpace)";
                ExtraCam.Camera   = CamPreset.Camera;
                OutResult.ExtraCameras.push_back(std::move(ExtraCam));
            }
            OutDiagnostic.clear();
            return true;
        }
    }

    LobbyPolicy Policy = LobbyPolicyEngine::BuildDefault(SelectedLobby);
    Policy.EnableHeroVehiclePhysics   = false;
    Policy.EnableEngineParticles      = false;

    LobbyLifecycle LobbyBuilder {};
    if (!LobbyBuilder.InitializeAndBuild(Request.RepositoryRoot, Policy, OutDiagnostic))
    {
        return false;
    }

    OutBundle = {};

    const auto& SrcScene      = LobbyBuilder.InspectWorldScene();
    const auto& SrcGeometries = LobbyBuilder.InspectGeometryAssets();

    OutBundle.Scene.MaterialRegister     = SrcScene.MaterialRegister;
    OutBundle.Scene.AreaLights           = SrcScene.AreaLights;
    OutBundle.Scene.PhotometricRadiators = SrcScene.PhotometricRadiators;
    OutBundle.Scene.PhotometricProfiles  = SrcScene.PhotometricProfiles;
    OutBundle.Scene.Atmosphere           = SrcScene.Atmosphere;
    OutBundle.Scene.Sun                  = SrcScene.Sun;
    OutBundle.Scene.SkyRadiance          = SrcScene.SkyRadiance;
    OutBundle.Scene.Portals              = SrcScene.Portals;

    const std::size_t InstanceCount = std::min(SrcGeometries.size(), SrcScene.ClusterInstances.size());
    OutBundle.DynamicGeometryAssets.reserve(InstanceCount);
    OutBundle.Scene.ClusterInstances.reserve(InstanceCount);
    OutBundle.Objects.reserve(InstanceCount);

    for (std::size_t Idx = 0u; Idx < InstanceCount; ++Idx)
    {
        const auto& SrcGeometry = SrcGeometries[Idx];
        if (!SrcGeometry)
        {
            continue;
        }

        auto DynGeometry     = std::make_unique<ShowcaseGeometryAsset>();
        DynGeometry->Network = SrcGeometry->Network;
        DynGeometry->Pyramid = SrcGeometry->Pyramid;

        Axis3D MinLocal {
            std::numeric_limits<float>::max(),
            std::numeric_limits<float>::max(),
            std::numeric_limits<float>::max()
        };
        Axis3D MaxLocal {
            std::numeric_limits<float>::lowest(),
            std::numeric_limits<float>::lowest(),
            std::numeric_limits<float>::lowest()
        };
        for (const Axis3D& Pos : DynGeometry->Pyramid.Positions)
        {
            MinLocal.X = std::min(MinLocal.X, Pos.X);
            MinLocal.Y = std::min(MinLocal.Y, Pos.Y);
            MinLocal.Z = std::min(MinLocal.Z, Pos.Z);
            MaxLocal.X = std::max(MaxLocal.X, Pos.X);
            MaxLocal.Y = std::max(MaxLocal.Y, Pos.Y);
            MaxLocal.Z = std::max(MaxLocal.Z, Pos.Z);
        }
        if (DynGeometry->Pyramid.Positions.empty())
        {
            MinLocal = { -0.5f, -0.5f, -0.5f };
            MaxLocal = {  0.5f,  0.5f,  0.5f };
        }

        RigidClusterInstance Inst = SrcScene.ClusterInstances[Idx];
        Inst.PyramidAsset         = &DynGeometry->Pyramid;
        const Scalar3D Extents {
            std::max(0.05f, (MaxLocal.X - MinLocal.X) * Inst.UniformScale),
            std::max(0.05f, (MaxLocal.Y - MinLocal.Y) * Inst.UniformScale),
            std::max(0.05f, (MaxLocal.Z - MinLocal.Z) * Inst.UniformScale)
        };
        Inst.LocalHalfExtents = { Extents.X * 0.5f, Extents.Y * 0.5f, Extents.Z * 0.5f };

        const uint32_t ClusterIdx = static_cast<uint32_t>(OutBundle.Scene.ClusterInstances.size());
        OutBundle.Scene.ClusterInstances.push_back(Inst);

        ShowcaseWorldAssetEntry ObjEntry {};
        ObjEntry.Title                  = SrcGeometry->DisplayTitle.empty() ? SrcGeometry->StableId : SrcGeometry->DisplayTitle;
        ObjEntry.StableIdentifier       = SrcGeometry->StableId;
        ObjEntry.ParentStableIdentifier = SrcGeometry->ParentStableId;
        ObjEntry.Subtitle               = SrcGeometry->Subtitle.empty() ? "AutoSpace Lobby Geometry" : SrcGeometry->Subtitle;
        ObjEntry.AuthorNotes            = "Constructed by AutoSpace LobbyLifecycle inside MainWorld.WorldSpace.";
        ObjEntry.CenterWorld            = Inst.WorldTranslation;
        ObjEntry.DimensionsMeters       = Extents;
        ObjEntry.AuthoredDimensions     = Extents;
        ObjEntry.RotationXDegrees       = Inst.RotationXDegrees;
        ObjEntry.RotationYDegrees       = Inst.RotationYDegrees;
        ObjEntry.RotationZDegrees       = Inst.RotationZDegrees;
        ObjEntry.MaterialSlot           = Inst.MaterialSlot;
        ObjEntry.ClusterInstanceIndex = ClusterIdx;
        ObjEntry.MaterialTitle        =
            OutBundle.Scene.MaterialRegister.InspectAuthoredMaterial(Inst.MaterialSlot).MaterialName;

        for (const auto& Cluster : DynGeometry->Pyramid.Clusters)
        {
            if (Cluster.HierarchyLevel != 0u)
            {
                continue;
            }
            for (uint32_t TriOrd = 0u; TriOrd < Cluster.TriangleCount; ++TriOrd)
            {
                const auto& Tri = DynGeometry->Pyramid.Triangles[Cluster.TriangleStartOffset + TriOrd];
                const Axis3D P0 = DynGeometry->Pyramid.Positions[Tri.VertexIndex0];
                const Axis3D P1 = DynGeometry->Pyramid.Positions[Tri.VertexIndex1];
                const Axis3D P2 = DynGeometry->Pyramid.Positions[Tri.VertexIndex2];
                const Axis3D CrossN = EvaluateCross(P1 - P0, P2 - P0);
                if (EvaluateLengthSquared(CrossN) <= 1.0e-12f)
                {
                    continue;
                }
                const Axis3D FlatN = NormalizeAxis(CrossN, { 0.0f, 0.0f, 1.0f });
                CachedLocalSmoothTriangle Cached {};
                Cached.Corner0 = P0;
                Cached.Corner1 = P1;
                Cached.Corner2 = P2;
                Cached.Normal0 = (Tri.PackedNormal0 != 0u)
                    ? NormalizeAxis(UnpackClusterOctahedralUnitVector(Tri.PackedNormal0), FlatN)
                    : FlatN;
                Cached.Normal1 = (Tri.PackedNormal1 != 0u)
                    ? NormalizeAxis(UnpackClusterOctahedralUnitVector(Tri.PackedNormal1), FlatN)
                    : FlatN;
                Cached.Normal2 = (Tri.PackedNormal2 != 0u)
                    ? NormalizeAxis(UnpackClusterOctahedralUnitVector(Tri.PackedNormal2), FlatN)
                    : FlatN;
                Cached.MaterialSlotOverride = (Tri.MaterialOrdinal != 0u)
                    ? static_cast<uint16_t>(Tri.MaterialOrdinal)
                    : static_cast<uint16_t>(0xFFFFu);
                ObjEntry.LocalSmoothTriangles.push_back(Cached);
            }
        }

        OutBundle.Objects.push_back(std::move(ObjEntry));
        OutBundle.DynamicGeometryAssets.push_back(std::move(DynGeometry));
    }

    OutBundle.Scene.SceneTree = SrcScene.SceneTree;

    const auto& Presets = LobbyBuilder.InspectCameraPresets();
    if (!Presets.empty())
    {
        OutBundle.EditorCamera                  = Presets.front().Camera;
        OutBundle.EditorCamera.ViewportWidthPx  = Request.ViewportWidthPx;
        OutBundle.EditorCamera.ViewportHeightPx = Request.ViewportHeightPx;
    }

    OutResult.SceneFolderTitle         = "AutoSpace · " + LobbyLabel;
    OutResult.SceneFolderSubtitle      = "MainWorld · Single-level Lobby Scene";
    OutResult.ActiveVariantTitle       = LobbyLabel;
    OutResult.PreferredLightingMode    = UnifiedLightingMode::ExactReference;
    OutResult.PreferredExposureGain    = ResolveLobbyExposureGain(SelectedLobby);
    OutResult.DisableStaticClipmapBake = true;

    for (std::size_t CamIdx = 1u; CamIdx < Presets.size(); ++CamIdx)
    {
        Frontier::Lifecycle::ProjectSceneCameraEntry ExtraCam {};
        ExtraCam.Title    = Presets[CamIdx].Label.empty()
            ? ("Camera Preset " + std::to_string(CamIdx + 1u))
            : Presets[CamIdx].Label;
        ExtraCam.Subtitle = "AutoSpace Camera Preset";
        ExtraCam.Camera   = Presets[CamIdx].Camera;
        OutResult.ExtraCameras.push_back(std::move(ExtraCam));
    }

    LobbyBuilder.Shutdown();
    OutDiagnostic.clear();
    return true;
}

[[nodiscard]] bool TickAutoSpaceEditorScene(
    uint32_t                                             SceneVariantIndex,
    double                                               ElapsedSeconds,
    Frontier::GeometricRaster::ShowcaseWorldSceneBundle& InOutBundle,
    bool&                                                OutMaterialsMutated)
{
    OutMaterialsMutated = false;
    bool OrbUpdated     = false;

    Frontier::Mathematics::Axis3D    OrbPos {};
    Frontier::Mathematics::LinearRGB OrbRgb {};
    float                            OrbNits = 26000.0f;
    EvaluateDynamicEmissiveOrbState(SceneVariantIndex, ElapsedSeconds, OrbPos, OrbRgb, OrbNits);

    for (std::size_t Idx = 0u; Idx < InOutBundle.Objects.size(); ++Idx)
    {
        auto& Obj = InOutBundle.Objects[Idx];
        if (Obj.Title == "Dynamic Emissive Orb")
        {
            Obj.CenterWorld = OrbPos;
            const std::size_t CIdx = Obj.ClusterInstanceIndex;
            if (CIdx < InOutBundle.Scene.ClusterInstances.size())
            {
                auto& Inst               = InOutBundle.Scene.ClusterInstances[CIdx];
                Inst.PreviousTranslation = Inst.WorldTranslation;
                Inst.WorldTranslation    = OrbPos;
                Inst.AnalyticalShapeCode = 2u;
                Inst.CastShadows         = true;
                OrbUpdated               = true;
            }
            break;
        }
    }

    const uint32_t SlotCount = InOutBundle.Scene.MaterialRegister.QuerySlotCount();
    for (uint32_t Slot = 1u; Slot < SlotCount; ++Slot)
    {
        const auto& Existing = InOutBundle.Scene.MaterialRegister.InspectAuthoredMaterial(static_cast<uint16_t>(Slot));
        if (Existing.MaterialName == "DynamicEmissiveOrb")
        {
            Frontier::MaterialSpace::SurfaceMaterial Updated = Existing;
            Updated.Diffuse.BaseColor                        = OrbRgb;
            Updated.PorosityLight.EmissionTint               = OrbRgb;
            Updated.PorosityLight.EmissionLuminanceNits      = OrbNits;
            Updated.PorosityLight.BlackbodyTemperatureKelvin = 0.0f;
            if (InOutBundle.Scene.MaterialRegister.UpdateMaterialSlot(static_cast<uint16_t>(Slot), Updated))
            {
                OutMaterialsMutated = true;
                OrbUpdated          = true;
            }
            break;
        }
    }

    return OrbUpdated;
}

//------------------------------------------------------------------------------------------------------------------------
//                                          PLAY-IN-EDITOR · AUTOSPACE RUNTIME MAIN LOOP
//------------------------------------------------------------------------------------------------------------------------

// Last pose mirrored from one lobby ClusterInstance into the editor bundle (diff gate: static props are never pushed,
// so editor-side placement edits of non-simulated geometry survive Play untouched).
struct MirroredInstancePose
{
    Frontier::Mathematics::Axis3D WorldTranslation  {};
    float                         RotationXDegrees  = 0.0f;
    float                         RotationYDegrees  = 0.0f;
    float                         RotationZDegrees  = 0.0f;
    bool                          VisibilityEnabled = true;
    bool                          ClipPlaneEnabled  = false;
    std::array<float, 4>          ClipPlaneWorld    { 0.0f, 0.0f, 1.0f, 0.0f };
};

[[nodiscard]] MirroredInstancePose CaptureMirroredPose(const Frontier::GeometricRaster::RigidClusterInstance& Inst) noexcept
{
    MirroredInstancePose Pose {};
    Pose.WorldTranslation  = Inst.WorldTranslation;
    Pose.RotationXDegrees  = Inst.RotationXDegrees;
    Pose.RotationYDegrees  = Inst.RotationYDegrees;
    Pose.RotationZDegrees  = Inst.RotationZDegrees;
    Pose.VisibilityEnabled = Inst.VisibilityEnabled;
    Pose.ClipPlaneEnabled  = Inst.ClipPlaneEnabled;
    for (std::size_t K = 0u; K < 4u; ++K)
    {
        Pose.ClipPlaneWorld[K] = Inst.ClipPlaneWorld[K];
    }
    return Pose;
}

[[nodiscard]] bool VerifyMirroredPoseMatches(
    const MirroredInstancePose&                               Last,
    const Frontier::GeometricRaster::RigidClusterInstance& Inst) noexcept
{
    constexpr float Tolerance = 1.0e-5f;
    auto Near = [](float A, float B) noexcept { return std::fabs(A - B) <= Tolerance; };
    if (!Near(Last.WorldTranslation.X, Inst.WorldTranslation.X) ||
        !Near(Last.WorldTranslation.Y, Inst.WorldTranslation.Y) ||
        !Near(Last.WorldTranslation.Z, Inst.WorldTranslation.Z) ||
        !Near(Last.RotationXDegrees, Inst.RotationXDegrees) ||
        !Near(Last.RotationYDegrees, Inst.RotationYDegrees) ||
        !Near(Last.RotationZDegrees, Inst.RotationZDegrees) ||
        Last.VisibilityEnabled != Inst.VisibilityEnabled ||
        Last.ClipPlaneEnabled != Inst.ClipPlaneEnabled)
    {
        return false;
    }
    for (std::size_t K = 0u; K < 4u; ++K)
    {
        if (!Near(Last.ClipPlaneWorld[K], Inst.ClipPlaneWorld[K]))
        {
            return false;
        }
    }
    return true;
}

[[nodiscard]] uint16_t FindMaterialSlotByName(
    const Frontier::MaterialSpace::CompactMaterialRegister& Register,
    std::string_view                                        MaterialName) noexcept
{
    const uint32_t SlotCount = Register.QuerySlotCount();
    for (uint32_t Slot = 1u; Slot < SlotCount; ++Slot)
    {
        if (Register.InspectAuthoredMaterial(static_cast<uint16_t>(Slot)).MaterialName == MaterialName)
        {
            return static_cast<uint16_t>(Slot);
        }
    }
    return 0u;
}

// Owns a full-fidelity LobbyLifecycle (Jolt Hero vehicle, wheel/portal sync, world category loops incl. force-field
// instances, engine particles) and ticks it at the AutoSpace RuntimeLifecycle fixed cadence while the editor plays.
class AutoSpaceEditorPlaySession
{
public:
    [[nodiscard]] bool BeginSession(
        const Frontier::Lifecycle::ProjectEditorSceneRequest&  Request,
        const Frontier::GeometricRaster::ShowcaseWorldSceneBundle& EditorBundle,
        std::string&                                           OutDiagnostic)
    {
        EndSession();

        const StudioLobbyId SelectedLobby = ResolveLobbyFromVariant(Request.SceneVariantIndex);
        // 📝 Same LobbyPolicy the standalone AutoSpace executable builds (Hero Jolt physics + engine particles on).
        const LobbyPolicy Policy = LobbyPolicyEngine::BuildDefault(SelectedLobby);

        auto Built = std::make_unique<LobbyLifecycle>();
        if (!Built->InitializeAndBuild(Request.RepositoryRoot, Policy, OutDiagnostic))
        {
            Built->Shutdown();
            return false;
        }
        Lobby = std::move(Built);

        // ① Bind lobby ClusterInstances to editor scene entries by StableIdentifier (disk & lobby orderings differ)
        std::unordered_map<std::string, std::vector<uint32_t>> EntriesByStableId {};
        EntriesByStableId.reserve(EditorBundle.Objects.size());
        for (std::size_t EntryIdx = EditorBundle.Objects.size(); EntryIdx-- > 0u;)
        {
            const auto& Obj = EditorBundle.Objects[EntryIdx];
            if (!Obj.StableIdentifier.empty())
            {
                EntriesByStableId[Obj.StableIdentifier].push_back(static_cast<uint32_t>(EntryIdx));
            }
        }

        const auto& SrcScene      = Lobby->InspectWorldScene();
        const auto& SrcGeometries = Lobby->InspectGeometryAssets();
        const std::size_t LobbyInstanceCount = std::min(SrcGeometries.size(), SrcScene.ClusterInstances.size());
        LobbyToEntry.assign(LobbyInstanceCount, UINT32_MAX);
        LastMirrored.resize(LobbyInstanceCount);
        uint32_t BoundCount = 0u;
        for (std::size_t LobbyIdx = 0u; LobbyIdx < LobbyInstanceCount; ++LobbyIdx)
        {
            LastMirrored[LobbyIdx] = CaptureMirroredPose(SrcScene.ClusterInstances[LobbyIdx]);
            const auto& SrcGeometry = SrcGeometries[LobbyIdx];
            if (!SrcGeometry || SrcGeometry->StableId.empty())
            {
                continue;
            }
            auto Found = EntriesByStableId.find(SrcGeometry->StableId);
            if (Found == EntriesByStableId.end() || Found->second.empty())
            {
                continue;
            }
            LobbyToEntry[LobbyIdx] = Found->second.back();
            Found->second.pop_back();
            ++BoundCount;
        }

        // ② Lobby-hidden instances (portal exit projections) start hidden in the editor too
        for (std::size_t LobbyIdx = 0u; LobbyIdx < LobbyInstanceCount; ++LobbyIdx)
        {
            if (LobbyToEntry[LobbyIdx] != UINT32_MAX && !SrcScene.ClusterInstances[LobbyIdx].VisibilityEnabled)
            {
                LastMirrored[LobbyIdx].VisibilityEnabled = true; // Force first-tick push of the hidden pose
            }
        }

        LobbyOrbMaterialSlot  = FindMaterialSlotByName(SrcScene.MaterialRegister, "DynamicEmissiveOrb");
        EditorOrbMaterialSlot = FindMaterialSlotByName(EditorBundle.Scene.MaterialRegister, "DynamicEmissiveOrb");
        Translator            = {};
        AccumulatedSeconds    = 0.0;
        FixedStepsExecuted    = 0ull;
        SimulatedSeconds      = 0.0;
        PendingFullMirror     = true;

        if (BoundCount == 0u)
        {
            OutDiagnostic = "AutoSpace Play: no editor scene entry matched a lobby StableIdentifier.";
            EndSession();
            return false;
        }
        OutDiagnostic.clear();
        return true;
    }

    [[nodiscard]] bool TickSession(
        const Frontier::Lifecycle::ProjectEditorPlayInput& Input,
        Frontier::GeometricRaster::ShowcaseWorldSceneBundle& InOutBundle,
        Frontier::Lifecycle::ProjectEditorPlayTickResult&  OutResult)
    {
        OutResult = {};
        if (!Lobby)
        {
            return false;
        }
        LobbyLifecycle& ActiveLobby = *Lobby;
        const bool      HeroActive  = ActiveLobby.QueryHeroVehiclePhysicsActive();

        float ForwardSpeedMps = 0.0f;
        if (HeroActive)
        {
            if (const auto Reading = ActiveLobby.AcquireHeroVehicleReading(); Reading.Valid())
            {
                ForwardSpeedMps = Reading->ForwardSpeedMps;
            }
        }

        // ① Driver input (Play only) — identical rules to the AutoSpace executable via HeroDriveKeyboardTranslator
        bool PortalsMutated = false;
        if (Input.DriverInputEnabled)
        {
            if (Input.ResetPressed && HeroActive)
            {
                ActiveLobby.ResetHeroVehicleToSpawn();
                Translator.ResetSteeringRamp();
            }
            if (Input.AssistCyclePressed && HeroActive)
            {
                (void)ActiveLobby.SubmitHeroVehicleDirective(Translator.ConstructNextAssistDirective());
            }
            if (Input.PortalShapeCyclePressed)
            {
                ActiveLobby.CycleActivePortalShape();
                PortalsMutated = true;
            }
        }
        if (HeroActive)
        {
            HeroDriveKeyReading Keys {};
            if (Input.DriverInputEnabled)
            {
                Keys.ForwardHeld      = Input.ForwardHeld;
                Keys.BrakeHeld        = Input.BrakeHeld;
                Keys.SteerLeftHeld    = Input.SteerLeftHeld;
                Keys.SteerRightHeld   = Input.SteerRightHeld;
                Keys.HandbrakeHeld    = Input.HandbrakeHeld;
                Keys.BurnoutHeld      = Input.BurnoutHeld;
                Keys.ShiftUpPressed   = Input.ShiftUpPressed;
                Keys.ShiftDownPressed = Input.ShiftDownPressed;
            }
            // 💡 Simulate mode submits released pedals so the vehicle coasts under pure physics.
            (void)ActiveLobby.SubmitHeroVehicleDirective(
                Translator.TranslateDriverKeys(Keys, Input.WallDeltaSeconds, ForwardSpeedMps));
        }

        // ② Fixed cadence (mirrors RuntimeLifecycle::ExecuteFixedCadenceTick: 60 Hz, 0.1 s clamp, 4 sub-steps max)
        constexpr double FixedStepSeconds  = 1.0 / 60.0;
        constexpr double MaxWallSeconds    = 0.1;
        constexpr uint32_t MaxStepsPerTick = 4u;
        const double WallΔt = std::isfinite(Input.WallDeltaSeconds) ? std::clamp(Input.WallDeltaSeconds, 0.0, MaxWallSeconds) : 0.0;
        AccumulatedSeconds += WallΔt;
        uint32_t StepsThisTick = 0u;
        while (AccumulatedSeconds >= FixedStepSeconds && StepsThisTick < MaxStepsPerTick)
        {
            ActiveLobby.TickSimulation(FixedStepSeconds);
            AccumulatedSeconds -= FixedStepSeconds;
            ++StepsThisTick;
        }
        if (StepsThisTick == MaxStepsPerTick && AccumulatedSeconds >= FixedStepSeconds)
        {
            AccumulatedSeconds = std::fmod(AccumulatedSeconds, FixedStepSeconds);
        }
        FixedStepsExecuted += StepsThisTick;
        SimulatedSeconds   += static_cast<double>(StepsThisTick) * FixedStepSeconds;

        const auto& SrcScene = ActiveLobby.InspectWorldScene();
        if (StepsThisTick > 0u || PortalsMutated || PendingFullMirror)
        {
            // ③ Mirror lobby runtime poses into the editor bundle (diff-gated)
            const std::size_t MirrorCount = std::min(LobbyToEntry.size(), SrcScene.ClusterInstances.size());
            for (std::size_t LobbyIdx = 0u; LobbyIdx < MirrorCount; ++LobbyIdx)
            {
                const uint32_t EntryIdx = LobbyToEntry[LobbyIdx];
                if (EntryIdx == UINT32_MAX || EntryIdx >= InOutBundle.Objects.size())
                {
                    continue;
                }
                auto& Obj = InOutBundle.Objects[EntryIdx];
                if (Obj.ClusterInstanceIndex >= InOutBundle.Scene.ClusterInstances.size())
                {
                    continue;
                }
                const auto& Src = SrcScene.ClusterInstances[LobbyIdx];
                if (VerifyMirroredPoseMatches(LastMirrored[LobbyIdx], Src))
                {
                    continue;
                }
                LastMirrored[LobbyIdx] = CaptureMirroredPose(Src);

                auto& Dst               = InOutBundle.Scene.ClusterInstances[Obj.ClusterInstanceIndex];
                Dst.PreviousTranslation = Dst.WorldTranslation;
                Dst.WorldTranslation    = Src.WorldTranslation;
                Dst.RotationXDegrees    = Src.RotationXDegrees;
                Dst.RotationYDegrees    = Src.RotationYDegrees;
                Dst.RotationZDegrees    = Src.RotationZDegrees;
                Dst.VisibilityEnabled   = Src.VisibilityEnabled;
                Dst.ClipPlaneEnabled    = Src.ClipPlaneEnabled;
                for (std::size_t K = 0u; K < 4u; ++K)
                {
                    Dst.ClipPlaneWorld[K] = Src.ClipPlaneWorld[K];
                }
                Obj.CenterWorld      = Src.WorldTranslation;
                Obj.RotationXDegrees = Src.RotationXDegrees;
                Obj.RotationYDegrees = Src.RotationYDegrees;
                Obj.RotationZDegrees = Src.RotationZDegrees;

                Frontier::Lifecycle::ProjectEditorPlayPose Pose {};
                Pose.SceneEntryIndex   = EntryIdx;
                Pose.PositionZUp       = Src.WorldTranslation;
                Pose.EulerDegreesZUp   = { Src.RotationXDegrees, Src.RotationYDegrees, Src.RotationZDegrees };
                Pose.VisibilityEnabled = Src.VisibilityEnabled;
                OutResult.Poses.push_back(Pose);
            }
            PendingFullMirror = false;

            // ④ Portal apertures, atmosphere clock & Dynamic Emissive Orb material
            if (PortalsMutated)
            {
                InOutBundle.Scene.Portals = SrcScene.Portals;
            }
            InOutBundle.Scene.Atmosphere.SimulationSeconds = SrcScene.Atmosphere.SimulationSeconds;
            if (LobbyOrbMaterialSlot != 0u && EditorOrbMaterialSlot != 0u)
            {
                const auto& OrbMaterial = SrcScene.MaterialRegister.InspectAuthoredMaterial(LobbyOrbMaterialSlot);
                if (InOutBundle.Scene.MaterialRegister.UpdateMaterialSlot(EditorOrbMaterialSlot, OrbMaterial))
                {
                    OutResult.MaterialsMutated = true;
                }
            }
            OutResult.SceneMutated = !OutResult.Poses.empty() || PortalsMutated || OutResult.MaterialsMutated;
        }

        // ⑤ Live readout
        auto& Reading                  = OutResult.Reading;
        Reading.HeroVehicleActive      = HeroActive;
        Reading.FixedStepsExecuted     = FixedStepsExecuted;
        Reading.SimulatedSeconds       = SimulatedSeconds;
        Reading.SimulatedParticleCount = ActiveLobby.InspectParticleSimulation().QueryStatistics().ActiveParticleCount;
        if (HeroActive)
        {
            float HeroYawDegrees = 0.0f;
            ActiveLobby.QueryHeroVehicleWorldPose(Reading.HeroPositionZUp, HeroYawDegrees);
            Reading.HeroEulerDegreesZUp = ActiveLobby.QueryHeroVehicleWorldEulerDegrees();
            if (const auto VehicleReading = ActiveLobby.AcquireHeroVehicleReading(); VehicleReading.Valid())
            {
                Reading.HeroSpeedKph  = VehicleReading->SpeedKph;
                Reading.HeroGear      = VehicleReading->ActiveGear;
                Reading.HeroEngineRpm = VehicleReading->EngineRpm;
            }
        }
        return OutResult.SceneMutated;
    }

    void EndSession() noexcept
    {
        if (Lobby)
        {
            Lobby->Shutdown();
            Lobby.reset();
        }
        LobbyToEntry.clear();
        LastMirrored.clear();
        LobbyOrbMaterialSlot  = 0u;
        EditorOrbMaterialSlot = 0u;
        AccumulatedSeconds    = 0.0;
        PendingFullMirror     = false;
    }

private:
    std::unique_ptr<LobbyLifecycle>   Lobby                 {};
    HeroDriveKeyboardTranslator       Translator            {};
    std::vector<uint32_t>             LobbyToEntry          {};        // [idx] - Lobby ClusterInstance -> editor Objects index
    std::vector<MirroredInstancePose> LastMirrored          {};        // [-]   - Diff gate per lobby ClusterInstance
    uint16_t                          LobbyOrbMaterialSlot  = 0u;      // [idx] - Lobby DynamicEmissiveOrb material slot
    uint16_t                          EditorOrbMaterialSlot = 0u;      // [idx] - Editor DynamicEmissiveOrb material slot
    double                            AccumulatedSeconds    = 0.0;     // [s]   - Fixed-cadence accumulator
    uint64_t                          FixedStepsExecuted    = 0ull;    // [count]
    double                            SimulatedSeconds      = 0.0;     // [s]
    bool                              PendingFullMirror     = false;   // [-]   - First tick pushes lobby-hidden entries
};

} // namespace

void RegisterAutoSpaceEditorSceneAdapter()
{
    auto PlaySession = std::make_shared<AutoSpaceEditorPlaySession>();

    Frontier::Lifecycle::ProjectEditorSceneAdapter Adapter {};
    Adapter.ProjectIdentifier      = "AutoSpace";
    Adapter.MatchesProject         = &MatchesAutoSpaceProjectFile;
    Adapter.QueryBrowserDescriptor = &QueryAutoSpaceBrowserDescriptor;
    Adapter.ConstructEditorScene   = &ConstructAutoSpaceEditorScene;
    Adapter.TickEditorScene        = &TickAutoSpaceEditorScene;
    Adapter.BeginPlaySession       = [PlaySession](
        const Frontier::Lifecycle::ProjectEditorSceneRequest&      Request,
        const Frontier::GeometricRaster::ShowcaseWorldSceneBundle& EditorBundle,
        std::string&                                               OutDiagnostic)
    {
        return PlaySession->BeginSession(Request, EditorBundle, OutDiagnostic);
    };
    Adapter.TickPlaySession = [PlaySession](
        const Frontier::Lifecycle::ProjectEditorPlayInput&   Input,
        Frontier::GeometricRaster::ShowcaseWorldSceneBundle& InOutBundle,
        Frontier::Lifecycle::ProjectEditorPlayTickResult&    OutResult)
    {
        return PlaySession->TickSession(Input, InOutBundle, OutResult);
    };
    Adapter.EndPlaySession = [PlaySession]() { PlaySession->EndSession(); };
    Frontier::Lifecycle::ProjectEditorSceneRegistry::RegisterAdapter(std::move(Adapter));
}

} // namespace AutoSpace

#else

namespace AutoSpace
{
void RegisterAutoSpaceEditorSceneAdapter() {}
} // namespace AutoSpace

#endif // FRONTIER_PROFILE_EDITOR
