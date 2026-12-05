/*============================================================================================================================================
                                                 SOLIDARCMODULARCOMPONENTSVALIDATION.CPP
============================================================================================================================================*/
// 🧩 Validation exhibit for SolidArc modular components: every registered generator preset is built, audited, swept through its
//    controls, retinted, rendered on the GPU, saved as .solidarc and reloaded with its component schema intact

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Codecs/SolidArcContainerCodec.h"
#include "Engine/GeometricRaster/VulkanInterchange.h"
#include "Engine/Workspaces/ParametricSketcher/Document/SketcherDocumentCodec.h"
#include "Engine/Workspaces/ParametricSketcher/Document/SketcherMatcap.h"
#include "Engine/Workspaces/ParametricSketcher/Document/SketcherScene.h"
#include "Engine/Workspaces/ParametricSketcher/Document/SolidArcModularComponents.h"
#include "Engine/Workspaces/ParametricSketcher/Viewport/SketcherPortableImage.h"
#include "Engine/Workspaces/ParametricSketcher/Viewport/SketcherRasterization.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <string>
#include <vector>

namespace
{

using namespace Frontier;
using namespace Frontier::Codecs;
using namespace Frontier::GeometrySpace::Parametric;
using namespace Frontier::Workspaces::Sketcher;

bool VerifyCondition(bool Condition, const char* Label)
{
    if (!Condition)
    {
        std::fprintf(stderr, "[SolidArcModularComponentsValidation] FAILED: %s\n", Label);
        return false;
    }
    return true;
}

void ComputeSceneBounds(
    const SketcherScene&   Scene,
    std::array<double, 3>& OutLow,
    std::array<double, 3>& OutHigh) noexcept
{
    if (Scene.Corners.empty())
    {
        OutLow  = { -0.5, -0.5, -0.5 };
        OutHigh = { +0.5, +0.5, +0.5 };
        return;
    }
    OutLow  = { +1.0e30, +1.0e30, +1.0e30 };
    OutHigh = { -1.0e30, -1.0e30, -1.0e30 };
    for (const SketcherSceneCorner& Corner : Scene.Corners)
    {
        for (std::size_t Axis = 0u; Axis < 3u; ++Axis)
        {
            const double Coord = static_cast<double>(Corner.Position[Axis]);
            OutLow[Axis]       = std::min(OutLow[Axis], Coord);
            OutHigh[Axis]      = std::max(OutHigh[Axis], Coord);
        }
    }
}

bool RenderDocumentViewToBuffer(
    GeometricRaster::VulkanInterchange& Device,
    SketcherRasterization&              Raster,
    const SketcherDocument&             Document,
    const SketcherScene&                Scene,
    const SketcherMatcapLibrary&        Matcaps,
    double                              AzimuthRadians,
    double                              ElevationRadians,
    double                              DistanceScale,
    uint32_t                            WidthPx,
    uint32_t                            HeightPx,
    std::vector<uint32_t>&              OutPixels,
    uint32_t&                           OutForegroundTexels)
{
    std::array<double, 3> Low {};
    std::array<double, 3> High {};
    ComputeSceneBounds(Scene, Low, High);

    OrbitCamera Cam {};
    Cam.Azimuth     = AzimuthRadians;
    Cam.Elevation   = ElevationRadians;
    Cam.FieldOfView = 0.62;
    FitOrbitCamera(Cam, Low, High);
    Cam.Distance *= DistanceScale;

    const OrbitCameraBasis Basis = FrameOrbitCamera(Cam, static_cast<double>(WidthPx), static_cast<double>(HeightPx));

    Raster.Resize(WidthPx, HeightPx);
    Raster.UploadScene(Scene);

    const std::vector<uint32_t> FaceLayers = ComposeSketcherMatcapLayers(Scene, Document.Appearance, Matcaps);
    const std::vector<uint32_t> EdgeStates(Scene.Edges.size(), 0u);
    Raster.AssignStates(FaceLayers, EdgeStates);

    SketcherViewportStyle Style {};
    Style.GridEnabled     = true;
    Style.EdgesEnabled    = true;
    Style.SurfacesEnabled = true;
    Style.EdgeStroke      = 1.45f;

    VkCommandBuffer Cmd = Device.BeginSingleTimeCommands();
    Raster.Record(Cmd, Basis, Style, true, static_cast<int>(WidthPx / 2u), static_cast<int>(HeightPx / 2u));
    vkEndCommandBuffer(Cmd);

    const uint64_t Tick = Device.DispatchCommandBufferAsync(Cmd);
    if (!Device.AwaitTimelineTick(Tick))
    {
        Device.FreeCommandBuffer(Cmd);
        return false;
    }
    Device.FreeCommandBuffer(Cmd);

    const uint32_t* ColourPtr   = Raster.ReadbackColour();
    const uint32_t* IdentityPtr = Raster.ReadbackIdentity();
    if (ColourPtr == nullptr || IdentityPtr == nullptr)
    {
        return false;
    }

    const std::size_t TotalPx = static_cast<std::size_t>(WidthPx) * static_cast<std::size_t>(HeightPx);
    OutPixels.assign(ColourPtr, ColourPtr + TotalPx);

    OutForegroundTexels = 0u;
    for (std::size_t Idx = 0u; Idx < TotalPx; ++Idx)
    {
        if (IdentityPtr[Idx] != 0u)
        {
            ++OutForegroundTexels;
        }
    }
    return true;
}

// 📝 Stair control sweep: the railing toggle gates its controls and bodies, counts drive the flight, and every edit is one
//    undoable rebuild; a colour channel retints without regenerating and undoes back to the saved tint.
bool ValidateStairControls()
{
    std::string Diag {};
    SketcherDocument Stair = ConstructSolidArcComponentDocument(ConstructSolidArcComponentSchema("Stair"), Diag);
    if (!VerifyCondition(Diag.empty() && Stair.Summary.SoundCondition, "Stair default builds sound")) return false;
    const size_t RailedBodies = Stair.Summary.Bodies.size();

    const SketcherComponentControl* Height = FindSketcherComponentControl(Stair.Component, "RailingHeight");
    if (!VerifyCondition(Height && SketcherControlOpenCondition(Stair.Component, *Height), "Railing controls open while Railing is on")) return false;

    if (!VerifyCondition(AssignSketcherComponentControl(Stair, "Railing", 0.0).AcceptedCondition, "Railing toggle rebuilds")) return false;
    Height = FindSketcherComponentControl(Stair.Component, "RailingHeight");
    if (!VerifyCondition(Height && !SketcherControlOpenCondition(Stair.Component, *Height), "Railing controls hide while Railing is off")) return false;
    if (!VerifyCondition(Stair.Summary.Bodies.size() < RailedBodies && Stair.Summary.SoundCondition, "Railing off removes balusters, rail and newels")) return false;

    if (!VerifyCondition(UndoSketcherCommand(Stair) && Stair.Summary.Bodies.size() == RailedBodies, "Undo restores the railing")) return false;

    if (!VerifyCondition(AssignSketcherComponentControl(Stair, "StepCount", 40.0).AcceptedCondition, "Step count rebuilds")) return false;
    const SketcherComponentControl* Steps = FindSketcherComponentControl(Stair.Component, "StepCount");
    if (!VerifyCondition(Steps && Steps->Amount == Steps->High, "Step count clamps to its range")) return false;

    const size_t StepsBefore = Stair.Tree.Steps.size();
    if (!VerifyCondition(AssignSketcherComponentTint(Stair, "TreadColour", { 0.1, 0.3, 0.8 }, SketcherTintFinish::Metal).AcceptedCondition,
                         "Tread colour channel retints"))
        return false;
    if (!VerifyCondition(Stair.Tree.Steps.size() == StepsBefore, "Retint leaves the feature tree untouched")) return false;
    const auto Tread = std::find_if(Stair.Appearance.CustomMatcaps.begin(), Stair.Appearance.CustomMatcaps.end(),
                                    [](const SketcherCustomMatcap& Custom) { return Custom.Name == "StairTread"; });
    if (!VerifyCondition(Tread != Stair.Appearance.CustomMatcaps.end() && Tread->Path == SketcherTintMatcapPath({ 0.1, 0.3, 0.8 }, SketcherTintFinish::Metal),
                         "Tread matcap carries the tint path"))
        return false;
    if (!VerifyCondition(UndoSketcherCommand(Stair), "Undo the retint")) return false;
    const SketcherComponentControl* TreadColour = FindSketcherComponentControl(Stair.Component, "TreadColour");
    return VerifyCondition(TreadColour && std::abs(TreadColour->Tint.Blue - 0.1) > 0.05, "Undo restores the saved tint");
}

[[nodiscard]] std::vector<uint8_t> ReadFileBytes(const std::filesystem::path& Path)
{
    std::ifstream Stream(Path, std::ios::binary);
    return std::vector<uint8_t>(std::istreambuf_iterator<char>(Stream), {});
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                                      ENTRY POINT
//------------------------------------------------------------------------------------------------------------------------

int main()
{
    const std::filesystem::path RepoRoot    = FRONTIER_REPO_ROOT_DIR;
    const std::filesystem::path ShaderDir   = FRONTIER_COMPILED_SHADER_DIR;
    const std::filesystem::path ContentRoot = RepoRoot / "Content/SolidArc";
    const std::filesystem::path ImageDir    = RepoRoot / "Exhibits/Images/SolidArcModularComponents";
    std::filesystem::create_directories(ImageDir);

    if (!ValidateStairControls()) return 1;

    GeometricRaster::VulkanInterchange Device {};
    std::string VulkanDiag {};
    if (!Device.InitializeInterchange(RepoRoot, &VulkanDiag))
    {
        std::fprintf(stderr, "[SolidArcModularComponentsValidation] FAILED Vulkan init: %s\n", VulkanDiag.c_str());
        return 1;
    }
    SketcherRasterization Raster {};
    std::string RasterRefusal {};
    if (!VerifyCondition(Raster.Create(Device, ShaderDir, RasterRefusal), "Initialize SketcherRasterization SPIR-V pipelines"))
    {
        std::fprintf(stderr, "Raster refusal: %s\n", RasterRefusal.c_str());
        return 1;
    }

    constexpr uint32_t TileW  = 480u;
    constexpr uint32_t TileH  = 320u;
    constexpr uint32_t SheetW = TileW * 4u;
    constexpr uint32_t SheetH = TileH * 3u;
    std::vector<uint32_t> SheetPixels(static_cast<std::size_t>(SheetW) * SheetH, 0xFF181A1Eu);

    uint32_t ValidatedCount = 0u;
    for (const SolidArcComponentPreset& Preset : QuerySolidArcComponentPresets())
    {
        const SolidArcComponentDescriptor* Descriptor = FindSolidArcComponentDescriptor(Preset.Generator);
        const std::string Identifier = std::filesystem::path(std::string(Preset.ContainerPath)).stem().string();
        if (!VerifyCondition(Descriptor != nullptr, "Preset names a registered generator")) return 1;

        std::string BuildDiag {};
        SketcherDocument Document = ConstructSolidArcComponentDocument(ConstructSolidArcPresetSchema(Preset), BuildDiag);
        if (!BuildDiag.empty())
        {
            std::fprintf(stderr, "[%s] Build failure: %s\n", Identifier.c_str(), BuildDiag.c_str());
            return 1;
        }
        if (!VerifyCondition(Document.Summary.PresentCondition && Document.Summary.SoundCondition, "Manifold B-rep SoundCondition")) return 1;

        const SketcherDocumentFile Parsed = DecodeSketcherDocument(EncodeSketcherDocument(Document));
        if (!VerifyCondition(Parsed.Refusal.empty() && Parsed.Tree.Steps.size() == Document.Tree.Steps.size() &&
                                 Parsed.Component.Generator == Document.Component.Generator &&
                                 Parsed.Component.Controls.size() == Document.Component.Controls.size(),
                             "TOML roundtrip keeps the feature tree and the [Component] schema"))
            return 1;

        // 💡 Colour channels are per-document custom matcaps: the GPU layer stack is uploaded for each component.
        const SketcherMatcapLibrary Matcaps = AssembleSketcherMatcaps(Document.Appearance);
        Raster.UploadMatcaps(Matcaps.Pictures);
        const SketcherScene Scene = BuildSketcherScene(Document);

        std::vector<uint32_t> TilePixels {};
        uint32_t TileHits = 0u;
        if (!VerifyCondition(RenderDocumentViewToBuffer(Device, Raster, Document, Scene, Matcaps, Descriptor->OrbitYawRadians, Descriptor->OrbitPitchRadians, 0.94,
                                                        TileW, TileH, TilePixels, TileHits) && TileHits > 500u,
                             "Render GPU MatCap preview tile"))
            return 1;
        const std::size_t TileIndex = ValidatedCount;
        if (TileIndex < 12u)
        {
            for (uint32_t Row = 0u; Row < TileH; ++Row)
                std::memcpy(&SheetPixels[(static_cast<std::size_t>((TileIndex / 4u) * TileH + Row) * SheetW) + (TileIndex % 4u) * TileW],
                            &TilePixels[static_cast<std::size_t>(Row) * TileW], sizeof(uint32_t) * TileW);
        }
        const std::filesystem::path ThumbPath = ImageDir / (Identifier + "_Thumb.png");
        if (!VerifyCondition(WriteSketcherPng(ThumbPath.string(), TileW, TileH, TilePixels.data()), "Write thumbnail PNG")) return 1;
        Document.PreviewPngBytes = ReadFileBytes(ThumbPath);
        std::filesystem::remove(ThumbPath);

        std::vector<uint32_t> HeroPixels {};
        uint32_t HeroHits = 0u;
        if (!VerifyCondition(RenderDocumentViewToBuffer(Device, Raster, Document, Scene, Matcaps, Descriptor->OrbitYawRadians, Descriptor->OrbitPitchRadians, 0.92,
                                                        960u, 600u, HeroPixels, HeroHits) && HeroHits > 2000u,
                             "Render 960x600 GPU MatCap hero frame"))
            return 1;
        if (!VerifyCondition(WriteSketcherPng((ImageDir / (Identifier + "_Hero.png")).string(), 960u, 600u, HeroPixels.data()), "Write Hero PNG")) return 1;

        const std::filesystem::path ContainerPath = ContentRoot / std::string(Preset.ContainerPath);
        std::filesystem::create_directories(ContainerPath.parent_path());
        SolidArcCompileSettings DiskSettings {};
        DiskSettings.TessellationSagRatio     = 1.8e-2;
        DiskSettings.TargetMacroGridBudget    = 96u;
        DiskSettings.AuditSampleCount         = 64u;
        DiskSettings.BakeSurfaceDistanceField = false;
        DiskSettings.BuildSpatialStructures   = false;
        DiskSettings.BakeVoxelVolume          = false;
        std::string EncodeDiag {};
        if (!VerifyCondition(SolidArcContainerEncoder::EncodeDocumentToFile(Document, ContainerPath, DiskSettings, {}, nullptr, EncodeDiag),
                             "Encode unified .solidarc container"))
        {
            std::fprintf(stderr, "[%s] Container encode error: %s\n", Identifier.c_str(), EncodeDiag.c_str());
            return 1;
        }

        SolidArcRuntimeDocument Runtime {};
        std::string DecodeDiag {};
        if (!VerifyCondition(SolidArcContainerDecoder::DecodeFromFile(ContainerPath, Runtime, DecodeDiag) && Runtime.GeometryPresent &&
                                 Runtime.Geometry.SurfaceSlots.size() == Document.Summary.Bodies.size(),
                             "Decoded .solidarc carries GeometrySpace with one SurfaceSlot per body"))
            return 1;

        const SketcherDocumentFile Reloaded = LoadSketcherDocumentFile(ContainerPath.string());
        const bool TintPathsKept = std::all_of(Reloaded.Appearance.CustomMatcaps.begin(), Reloaded.Appearance.CustomMatcaps.end(),
                                               [](const SketcherCustomMatcap& Custom) { return Custom.Path.starts_with(SketcherTintMatcapPrefix); });
        if (!VerifyCondition(Reloaded.Refusal.empty() && Reloaded.Component.Generator == Document.Component.Generator && TintPathsKept &&
                                 Reloaded.Appearance.CustomMatcaps.size() == Document.Appearance.CustomMatcaps.size(),
                             "Reloaded .solidarc keeps the component schema and colour channels"))
            return 1;

        std::printf("[SolidArcComponent] %-24s | controls=%2zu steps=%3zu bodies=%2zu faces=%4d tris=%5zu size=%6.1f KB\n", Identifier.c_str(),
                    Document.Component.Controls.size(), Document.Tree.Steps.size(), Document.Summary.Bodies.size(), Document.Summary.Faces,
                    Runtime.Geometry.Network.Faces.size(), static_cast<double>(std::filesystem::file_size(ContainerPath)) / 1024.0);
        std::fflush(stdout);
        ++ValidatedCount;
    }

    if (!VerifyCondition(WriteSketcherPng((ImageDir / "ModularComponentsSheet.png").string(), SheetW, SheetH, SheetPixels.data()), "Write 4x3 ModularComponentsSheet.png"))
        return 1;

    Raster.Destroy();
    Device.TeardownInterchange();
    std::printf("[SolidArcModularComponentsValidation] ALL %u MODULAR COMPONENT PRESETS VALIDATED.\n", ValidatedCount);
    return 0;
}
