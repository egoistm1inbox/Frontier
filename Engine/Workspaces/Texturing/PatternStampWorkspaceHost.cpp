/*============================================================================================================================================
                                                        PATTERNSTAMPWORKSPACEHOST.CPP
============================================================================================================================================*/
// 🧩 Implementation of shared 3-column Pattern Studio & Stamp Studio workspace host + Vulkan VectorCanvasRasterizer + ContentBrowser bridge.

#include "Engine/Workspaces/Texturing/PatternStampWorkspaceHost.h"
#include "Engine/Components/Controls/DropdownSelector.h"
#include "Engine/Workspaces/Texturing/TexturingPaneAppearance.h"

#include <imgui.h>
#include <cstdio>

#include "Engine/Codecs/FontCodec.h"
#include "Engine/Codecs/VectorCodec.h"
#include "Engine/GeometricRaster/Vector/VulkanVectorRenderMethod.h"
#include "Engine/Input/InputExtension.h"
#include "Engine/Codecs/LosslessPngEncoder.h"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <fstream>
#include <initializer_list>
#include <utility>
#include <vector>

namespace Frontier::Workspaces
{

namespace
{

[[nodiscard]] std::string NormalizeLowerFileSuffix(const std::filesystem::path& FilePath)
{
    std::string Ext = FilePath.extension().string();
    for (char& Ch : Ext)
    {
        Ch = static_cast<char>(std::tolower(static_cast<unsigned char>(Ch)));
    }
    return Ext;
}






} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                                     LIFECYCLE
//------------------------------------------------------------------------------------------------------------------------

PatternStampWorkspaceHost::PatternStampWorkspaceHost(PatternStampWorkspaceMode InitialMode)
    : Session(InitialMode)
    , CachedPresetMode(InitialMode)
{
    LayerStackPane.AttachSession(&Session);
    ToolHeaderPane.AttachSession(&Session);
    InspectorPane.AttachSession(&Session);
    BindPaneCallbacks();

    ToolHeaderPane.ConfigureShortcutConsumedQuery([this]() { return DeckFrame.QueryShortcutConsumed(); });

    DeckFrame.ConfigureActiveHost(
        (InitialMode == PatternStampWorkspaceMode::Stamp) ? ToolDeckHostSurface::Stamp : ToolDeckHostSurface::Pattern);
    DeckFrame.ConfigureSupportQuery([this](const ToolDeckDirective& D) { return VerifyToolDeckSupport(D); });
    DeckFrame.ConfigureDirectiveSink([this](const ToolDeckDirective& D) { ExecuteToolDeckDirective(D); });
    DeckFrame.ConfigureReadingSyncSink([this](ToolShelf& Deck) { SynchronizeToolDeckReading(Deck); });
    DeckFrame.ConfigureDebugSelectionSink(
        [this](const ToolDeckWorkspaceEntry&, uint32_t OptionIndex, std::string_view)
        {
            AssignToolDeckDebugOption(OptionIndex);
        });
    DeckFrame.ConfigureChromeContextSink([this](ViewportChromeContext& Ctx) { PopulateChromeContext(Ctx); });
    DeckFrame.ConfigureChromeResultSink([this](const ViewportChromeResult& Res) { HandleChromeResult(Res); });
    DeckFrame.ConfigureHostSheetOpenQuery([this]() { return ActiveChromeSheet != ChromeSheetKind::None; });
    DeckFrame.ConfigureRow1AccessorySink(
        [this](PixelSpace& Surf, Rectangle2D Row, const PaneInputReading& In, std::vector<Rectangle2D>& Shields)
        {
            PresentRow1Accessories(Surf, Row, In, Shields);
        });
    DeckFrame.ConfigureHostOverlaySink(
        [this](PixelSpace& Surf, Rectangle2D Pane, const PaneInputReading& In, std::vector<Rectangle2D>& Shields)
        {
            PresentChromeOverlays(Surf, Pane, In, Shields);
        });
    DeckFrame.ConfigureExternalTextFocusQuery(
        []()
        {
            return ImGui::GetCurrentContext() != nullptr && ImGui::GetIO().WantTextInput;
        });
    DeckFrame.ConfigureLevelChosenSink(
        [this](const LevelSelectorEntry& Entry)
        {
            if (Entry.VariantIndex < Session.QueryPresetDirectory().size())
            {
                Session.LoadPresetByIndex(Entry.VariantIndex);
                ToolHeaderPane.AccessInteractor().ResetActiveTools();
                ToolHeaderPane.AccessInteractor().SynchronizeGizmoAnchor();
            }
        });
}

void PatternStampWorkspaceHost::BindPaneCallbacks()
{
    ToolHeaderPane.AssignBridgeCallback(
        [this](std::string_view CommandTag)
        {
            ExecuteCanvasCommandBridge(CommandTag);
        });

    ToolHeaderPane.AssignCanvasBoundsCallback(
        [this](Rectangle2D CanvasWindowLogicalBounds)
        {
            SynchronizeDropTargetBounds(CanvasWindowLogicalBounds);
        });

    ToolHeaderPane.AccessInteractor().AssignSvgPasteRequestCallback(
        [this](std::string_view ClipboardText, float DropDocX, float DropDocY) -> bool
        {
            std::string Diag {};
            if (Session.ImportSvgIntoSession(ClipboardText, false, DropDocX, DropDocY, "Clipboard SVG", 0u, &Diag))
            {
                Session.StatusNotice = "Pasted clipboard SVG vector";
                return true;
            }
            if (!Diag.empty())
            {
                Session.StatusNotice = Diag;
            }
            return false;
        });
}

void PatternStampWorkspaceHost::ConfigureMode(PatternStampWorkspaceMode TargetMode) noexcept
{
    Session.ConfigureMode(TargetMode);
    LayerStackPane.AttachSession(&Session);
    ToolHeaderPane.AttachSession(&Session);
    InspectorPane.AttachSession(&Session);
    ToolHeaderPane.AttachVulkanRasterizer(BoundRasterizer);
    DeckFrame.ConfigureActiveHost(
        (TargetMode == PatternStampWorkspaceMode::Stamp) ? ToolDeckHostSurface::Stamp : ToolDeckHostSurface::Pattern);
    CachedPresetCount = 0u;
    LastPushedExclusiveTool.clear();
    LastSyncedDebugOrdinal = -2;
    if (BoundBrowserPanel != nullptr)
    {
        AttachContentBrowserPanel(BoundBrowserPanel);
    }
}

void PatternStampWorkspaceHost::ConfigureLaunchPolicy(const Configuration::EngineConfiguration& Config) noexcept
{
    ActiveEngineConfig = Config;
}

void PatternStampWorkspaceHost::ConfigureRepositoryRoot(const std::filesystem::path& RepoRoot) noexcept
{
    RepositoryRootPath = RepoRoot;
}

void PatternStampWorkspaceHost::AttachVulkanRasterizer(GeometricRaster::VectorCanvasRasterizer* TargetRasterizer) noexcept
{
    BoundRasterizer = TargetRasterizer;
    ToolHeaderPane.AttachVulkanRasterizer(TargetRasterizer);
    if (BoundBrowserPanel != nullptr && BoundRasterizer != nullptr)
    {
        PopulateBrowserStarterPresets();
    }
}

void PatternStampWorkspaceHost::PopulateBrowserStarterPresets()
{
    if (BoundBrowserPanel == nullptr)
    {
        return;
    }

    const auto& Presets = Session.QueryPresetDirectory();
    for (std::size_t Idx = 0u; Idx < Presets.size(); ++Idx)
    {
        const auto& Preset = Presets[Idx];
        std::vector<uint8_t> ThumbRgba {};
        if (BoundRasterizer != nullptr)
        {
            PatternStampWorkspaceSession PresetPreviewSession(Session.Mode);
            PresetPreviewSession.LoadPresetByIndex(Idx);
            (void)BoundRasterizer->RenderThumbnailRGBA(128u, 128u, PresetPreviewSession, ThumbRgba);
        }
        const std::filesystem::path VirtualPresetPath =
            std::filesystem::path((Session.Mode == PatternStampWorkspaceMode::Pattern) ? "preset://pattern" : "preset://stamp") /
            std::to_string(Idx);
        (void)BoundBrowserPanel->AccessThumbnailRepository().RegisterOrUpdateProjectEntry(
            "Preset · " + Preset.Title,
            ContentCategory::Vectors,
            Preset.SwatchA,
            VirtualPresetPath,
            ThumbRgba);
    }
}

void PatternStampWorkspaceHost::AttachContentBrowserPanel(ContentBrowserPanel* TargetPanel)
{
    BoundBrowserPanel = TargetPanel;
    if (TargetPanel == nullptr)
    {
        return;
    }

    TargetPanel->ConfigureWorkspaceDomain(WorkspaceCategory::Vector);

    const Rectangle2D InitialCanvasBounds = ToolHeaderPane.QueryCanvasWindowLogicalBounds();

    TargetPanel->ClearColourSlots();
    const char* SlotId    = (Session.Mode == PatternStampWorkspaceMode::Pattern) ? "pattern.layer_fill" : "stamp.layer_fill";
    const char* SlotTitle = (Session.Mode == PatternStampWorkspaceMode::Pattern) ? "Pattern Vector Fill" : "Stamp Vector Fill";
    TargetPanel->RegisterColourSlot(ColourSlotRegistration{
        SlotId,
        SlotTitle,
        InitialCanvasBounds,
        nullptr,
        [this](ColorRgba AssignedRgba, const ColourSwatchEntry&)
        {
            if (Session.ApplyColourDrop(AssignedRgba, 0u, Session.ActivePointPinIndex, false))
            {
                Session.StatusNotice = "Applied colour swatch";
            }
        },
        [this](ColorRgba AssignedRgba, const ColourSwatchEntry& Entry, Point2D DropLogicalPos)
        {
            AssignBrowserColourDrop(AssignedRgba, Entry, DropLogicalPos);
        },
    });
    TargetPanel->FocusColourSlot(SlotId);

    TargetPanel->ClearContentDropZones();
    const char* DropZoneId    = (Session.Mode == PatternStampWorkspaceMode::Pattern) ? "pattern.vector_canvas" : "stamp.vector_canvas";
    const char* DropZoneTitle = (Session.Mode == PatternStampWorkspaceMode::Pattern) ? "Pattern Vector Canvas" : "Stamp Vector Canvas";
    TargetPanel->RegisterContentDropZone(ContentDropZoneRegistration{
        DropZoneId,
        DropZoneTitle,
        InitialCanvasBounds,
        ContentCategory::All,
        [this](const ContentRepositoryEntry& Entry, Point2D DropLogicalPos)
        {
            ApplyBrowserContentDrop(Entry, DropLogicalPos);
        },
    });

    TargetPanel->AssignContentActivationCallback(
        [this](const ContentRepositoryEntry& Entry)
        {
            ActivateBrowserEntry(Entry);
        });

    PopulateBrowserStarterPresets();
}

#if FRONTIER_EDITOR_ENABLED
void PatternStampWorkspaceHost::AttachContentBrowser(Editor::Explorer::ContentBrowser* TargetBrowser)
{
    BoundBrowser = TargetBrowser;
    AttachContentBrowserPanel(TargetBrowser != nullptr ? &TargetBrowser->AccessPanel() : nullptr);
}
#endif

void PatternStampWorkspaceHost::SynchronizeDropTargetBounds(Rectangle2D CanvasWindowLogicalBounds) noexcept
{
    if (BoundBrowserPanel == nullptr || CanvasWindowLogicalBounds.Width < 16.0f || CanvasWindowLogicalBounds.Height < 16.0f)
    {
        return;
    }
    const char* ColourSlotId = (Session.Mode == PatternStampWorkspaceMode::Pattern) ? "pattern.layer_fill" : "stamp.layer_fill";
    const char* DropZoneId   = (Session.Mode == PatternStampWorkspaceMode::Pattern) ? "pattern.vector_canvas" : "stamp.vector_canvas";
    BoundBrowserPanel->UpdateColourSlotBounds(ColourSlotId, CanvasWindowLogicalBounds);
    BoundBrowserPanel->UpdateContentDropZoneBounds(DropZoneId, CanvasWindowLogicalBounds);
}

void PatternStampWorkspaceHost::ResolveCanvasDropPick(
    Point2D   DropLogicalPos,
    float&    OutDocX,
    float&    OutDocY,
    uint32_t& OutPickedLayerId) const
{
    OutDocX          = 256.0f;
    OutDocY          = 256.0f;
    OutPickedLayerId = 0u;

    const Rectangle2D CanvasBounds = ToolHeaderPane.QueryCanvasWindowLogicalBounds();
    if (CanvasBounds.Width < 16.0f || CanvasBounds.Height < 16.0f)
    {
        return;
    }

    const float LocalX = DropLogicalPos.X - CanvasBounds.X;
    const float LocalY = DropLogicalPos.Y - CanvasBounds.Y;
    const uint32_t ViewW = static_cast<uint32_t>(std::max(1.0f, std::round(CanvasBounds.Width)));
    const uint32_t ViewH = static_cast<uint32_t>(std::max(1.0f, std::round(CanvasBounds.Height)));

    const auto Metrics = GeometricRaster::VectorCanvasRasterizer::ComputeTileLayoutMetrics(ViewW, ViewH, Session);
    GeometricRaster::VectorCanvasRasterizer::ConvertScreenToDocumentPx(Metrics, LocalX, LocalY, OutDocX, OutDocY);

    if (BoundRasterizer != nullptr && CanvasBounds.Contains(DropLogicalPos))
    {
        const int32_t PxX = std::clamp(static_cast<int32_t>(std::round(LocalX)), 0, static_cast<int32_t>(ViewW) - 1);
        const int32_t PxY = std::clamp(static_cast<int32_t>(std::round(LocalY)), 0, static_cast<int32_t>(ViewH) - 1);
        const auto Hit    = BoundRasterizer->Pick2DPixel(PxX, PxY);
        OutPickedLayerId  = Hit.InstanceSlot;
    }
}

void PatternStampWorkspaceHost::AssignBrowserColourDrop(
    ColorRgba              AssignedRgba,
    const ColourSwatchEntry& Entry,
    Point2D                DropLogicalPos)
{
    const auto& Snapshot     = Input::InputExtension::InspectActiveEditorSnapshot();
    const bool  StrokeTarget = Snapshot.AltHeld;
    const Rectangle2D CanvasBounds = ToolHeaderPane.QueryCanvasWindowLogicalBounds();

    uint32_t TargetLayerId = 0u;
    if (DropLogicalPos.X >= 0.0f && CanvasBounds.Contains(DropLogicalPos))
    {
        float DocX = 256.0f;
        float DocY = 256.0f;
        ResolveCanvasDropPick(DropLogicalPos, DocX, DocY, TargetLayerId);
        if (TargetLayerId == 0u)
        {
            // Dropped on empty canvas background: assign ground fill tint
            Session.PushUndoSnapshot();
            Session.Document.GroundEnabled = true;
            Session.Document.GroundTintA   = AssignedRgba;
            Session.BumpRevision();
            Session.RecomputeSummaryMetrics();
            Session.StatusNotice = "Applied " + Entry.AliasName + " to tile ground";
            return;
        }
    }

    if (Session.ApplyColourDrop(AssignedRgba, TargetLayerId, Session.ActivePointPinIndex, StrokeTarget))
    {
        Session.StatusNotice = "Applied " + Entry.AliasName + (StrokeTarget ? " to stroke" : " to vector fill");
    }
}

void PatternStampWorkspaceHost::ApplyBrowserContentDrop(
    const ContentRepositoryEntry& Entry,
    Point2D                       DropLogicalPos)
{
    float    DocX          = 256.0f;
    float    DocY          = 256.0f;
    uint32_t PickedLayerId = 0u;
    ResolveCanvasDropPick(DropLogicalPos, DocX, DocY, PickedLayerId);

    const auto Cat = static_cast<ContentCategory>(Entry.IndexHeader.CategoryCode);
    if (Cat == ContentCategory::Fonts)
    {
        std::filesystem::path ResolvedFont = Entry.DiskPath;
        if (ResolvedFont.is_relative() && !RepositoryRootPath.empty() && std::filesystem::exists(RepositoryRootPath / ResolvedFont))
        {
            ResolvedFont = RepositoryRootPath / ResolvedFont;
        }
        if (BoundRasterizer != nullptr && std::filesystem::exists(ResolvedFont))
        {
            const std::string Ext = NormalizeLowerFileSuffix(ResolvedFont);
            if (Ext == ".fontspace")
            {
                Codecs::FontSpaceDocumentModel FontDoc {};
                std::string FontDiag {};
                if (Codecs::FontDecoder::DecodeFromFile(ResolvedFont, FontDoc, FontDiag))
                {
                    std::error_code FontEc {};
                    for (const auto& FontCandidate : std::filesystem::directory_iterator(ResolvedFont.parent_path(), FontEc))
                    {
                        const std::string CandidateExt = NormalizeLowerFileSuffix(FontCandidate.path());
                        if (FontCandidate.is_regular_file(FontEc) && (CandidateExt == ".ttf" || CandidateExt == ".otf"))
                        {
                            ResolvedFont = FontCandidate.path();
                            break;
                        }
                    }
                }
            }
            (void)GeometricRaster::ThorVGVectorFrontend::RegisterTypefaceFile(ResolvedFont);
        }
        if (Session.ApplyFontDrop(ResolvedFont, Entry.DisplayTitle, DocX, DocY, PickedLayerId))
        {
            Session.StatusNotice = "Applied typeface " + Entry.DisplayTitle;
        }
        return;
    }

    if (Cat == ContentCategory::Vectors)
    {
        const std::string PathStr = Entry.DiskPath.generic_string();
        if (PathStr.starts_with("preset://"))
        {
            const std::size_t SlashPos = PathStr.find_last_of('/');
            if (SlashPos != std::string::npos && SlashPos + 1u < PathStr.size())
            {
                const std::size_t PresetIdx = static_cast<std::size_t>(std::strtoull(PathStr.c_str() + SlashPos + 1u, nullptr, 10));
                Session.LoadPresetByIndex(PresetIdx);
                ToolHeaderPane.AccessInteractor().SynchronizeGizmoAnchor();
                Session.StatusNotice = "Loaded starter preset: " + Session.Document.DocumentName;
                return;
            }
        }
        const std::string Ext = NormalizeLowerFileSuffix(Entry.DiskPath);
        if (Ext == ".vectorspace" && std::filesystem::exists(Entry.DiskPath))
        {
            std::string LoadDiag {};
            if (!LoadVectorSpaceFile(Entry.DiskPath, &LoadDiag))
            {
                Session.StatusNotice = LoadDiag;
            }
            return;
        }
        if (!Entry.DiskPath.empty() && std::filesystem::exists(Entry.DiskPath))
        {
            std::string SvgDiag {};
            if (Session.ImportSvgIntoSession(Entry.DiskPath.string(), true, DocX, DocY, Entry.DisplayTitle, PickedLayerId, &SvgDiag))
            {
                Session.StatusNotice = "Dropped vector " + Entry.DisplayTitle;
                return;
            }
        }
        // Procedural stock vector fallback when DiskPath is not an external file yet
        Session.AddLayer(PatternStampLayerCategory::Motif);
        if (PatternStampLayerSpec* Created = Session.InspectSelectedLayer())
        {
            Created->Name     = Entry.DisplayTitle;
            Created->CenterX  = DocX;
            Created->CenterY  = DocY;
            Created->FillTint = ColorRgba{
                Entry.IndexHeader.TintRed,
                Entry.IndexHeader.TintGreen,
                Entry.IndexHeader.TintBlue,
                255u };
            Created->CubicSubpaths.clear();
            PatternStampWorkspaceSession::SeedMotifCubicSubpathsIfEmpty(*Created);
            Session.BumpRevision();
            Session.RecomputeSummaryMetrics();
            Session.StatusNotice = "Placed vector motif " + Entry.DisplayTitle;
        }
        return;
    }

    if (Cat == ContentCategory::Materials || Cat == ContentCategory::Textures)
    {
        PatternStampLayerSpec* Target = (PickedLayerId != 0u) ? Session.FindLayerById(PickedLayerId) : Session.InspectSelectedLayer();
        if (Target == nullptr)
        {
            Session.AddLayer(PatternStampLayerCategory::Motif);
            Target = Session.InspectSelectedLayer();
            if (Target != nullptr)
            {
                Target->CenterX = DocX;
                Target->CenterY = DocY;
            }
        }
        if (Target != nullptr)
        {
            Session.PushUndoSnapshot();
            Target->FillTint = ColorRgba{
                Entry.IndexHeader.TintRed,
                Entry.IndexHeader.TintGreen,
                Entry.IndexHeader.TintBlue,
                255u };
            const auto& FinishLabels = PatternStampWorkspaceSession::InspectFinishLabels();
            for (std::size_t F = 0u; F < FinishLabels.size(); ++F)
            {
                if (Entry.DisplayTitle.find(FinishLabels[F]) != std::string::npos)
                {
                    Target->FinishPreset = static_cast<PatternStampFinishPreset>(F);
                    break;
                }
            }
            Session.BumpRevision();
            Session.RecomputeSummaryMetrics();
            Session.StatusNotice = "Applied surface preset " + Entry.DisplayTitle;
        }
        return;
    }
}

void PatternStampWorkspaceHost::ActivateBrowserEntry(const ContentRepositoryEntry& Entry)
{
    ApplyBrowserContentDrop(Entry, ToolHeaderPane.QueryCanvasWindowLogicalBounds().Center());
}

void PatternStampWorkspaceHost::ExecuteCanvasCommandBridge(std::string_view CommandTag)
{
    std::string Diag {};
    if (CommandTag == "save.vectorspace")
    {
        if (!SaveVectorSpaceToBrowser({}, &Diag) && !Diag.empty())
        {
            Session.StatusNotice = Diag;
        }
    }
    else if (CommandTag == "save.svg")
    {
        (void)ExportDocumentToSvgFile({}, &Diag);
        if (!Diag.empty())
        {
            Session.StatusNotice = Diag;
        }
    }
    else if (CommandTag == "save.png")
    {
        if (!ExportDocumentToPngFile({}, &Diag) && !Diag.empty())
        {
            Session.StatusNotice = Diag;
        }
    }
    else if (CommandTag == "save.pbr")
    {
        const bool OkVec = SaveVectorSpaceToBrowser({}, &Diag);
        const bool OkSvg = ExportDocumentToSvgFile({}, &Diag);
        const bool OkPng = ExportDocumentToPngFile({}, &Diag);
        if (OkVec && OkSvg && OkPng)
        {
            Session.StatusNotice = "Exported .VectorSpace + SVG + RGBA raster";
        }
    }
    else if (CommandTag == "save.open")
    {
        if (BoundBrowserPanel != nullptr)
        {
            (void)BoundBrowserPanel->ActivateCategory(ContentCategory::Vectors);
            BoundBrowserPanel->ConfigureShelfExtent(ContentShelfExtent::SplitHalf, false);
            Session.StatusNotice = "Select or drag any .VectorSpace, .svg, or starter preset from ContentBrowser";
        }
        else
        {
            Session.StatusNotice = "Open ContentBrowser (Vectors) to load a .VectorSpace, .svg, or starter preset";
        }
    }
    else if (CommandTag == "bridge.material" || CommandTag == "bridge.paint_pattern" || CommandTag == "bridge.paint_stamp")
    {
        const std::filesystem::path PngOut = ResolveWorkspaceVectorDirectory() / (BuildSanitizedDocumentStem() + ".png");
        const bool OkVec = SaveVectorSpaceToBrowser({}, &Diag);
        const bool OkPng = ExportDocumentToPngFile(PngOut, &Diag);
        if (OkPng && BoundBrowserPanel != nullptr)
        {
            std::vector<uint8_t> ThumbRgba {};
            if (BoundRasterizer != nullptr)
            {
                (void)BoundRasterizer->RenderThumbnailRGBA(128u, 128u, Session, ThumbRgba);
            }
            ColorRgba PreviewTint = Session.Document.GroundEnabled
                ? Session.Document.GroundTintA
                : ColorRgba{ 239u, 244u, 207u, 255u };
            if (const auto* Sel = Session.InspectSelectedLayer())
            {
                PreviewTint = Sel->FillTint;
            }
            (void)BoundBrowserPanel->AccessThumbnailRepository().RegisterOrUpdateProjectEntry(
                Session.Document.DocumentName,
                ContentCategory::Textures,
                PreviewTint,
                PngOut,
                ThumbRgba);
        }
        if (OkVec && OkPng)
        {
            Session.StatusNotice = "Published " + Session.Document.DocumentName + " (.VectorSpace + RGBA Texture) to ContentBrowser";
        }
        else if (OkVec)
        {
            Session.StatusNotice = "Saved " + Session.Document.DocumentName + " (.VectorSpace) to ContentBrowser";
        }
    }
}

bool PatternStampWorkspaceHost::IntakeExternalFileDrop(
    const std::filesystem::path& DroppedPath,
    std::string&                 OutDiagnostic,
    float                        DropDocX,
    float                        DropDocY)
{
    std::error_code Ec {};
    if (!std::filesystem::exists(DroppedPath, Ec) || std::filesystem::is_directory(DroppedPath, Ec))
    {
        OutDiagnostic = "Dropped path does not exist: " + DroppedPath.string();
        return false;
    }

    const std::string Ext = NormalizeLowerFileSuffix(DroppedPath);
    if (Ext == ".vectorspace")
    {
        if (BoundBrowserPanel != nullptr)
        {
            (void)BoundBrowserPanel->IntakeExternalAssetDrop(DroppedPath);
        }
        return LoadVectorSpaceFile(DroppedPath, &OutDiagnostic);
    }

    if (Ext == ".svg")
    {
        if (BoundBrowserPanel != nullptr)
        {
            (void)BoundBrowserPanel->IntakeExternalAssetDrop(DroppedPath);
        }
        const bool Ok = Session.ImportSvgIntoSession(
            DroppedPath.string(),
            true,
            DropDocX,
            DropDocY,
            DroppedPath.stem().string(),
            0u,
            &OutDiagnostic);
        if (Ok)
        {
            Session.StatusNotice = "Imported SVG: " + DroppedPath.filename().string();
        }
        return Ok;
    }

    if (Ext == ".ttf" || Ext == ".otf" || Ext == ".ttc" || Ext == ".fontspace")
    {
        std::filesystem::path TypefaceFile = DroppedPath;
        if (Ext == ".fontspace")
        {
            Codecs::FontSpaceDocumentModel FontDoc {};
            if (Codecs::FontDecoder::DecodeFromFile(DroppedPath, FontDoc, OutDiagnostic))
            {
                for (const auto& FontCandidate : std::filesystem::directory_iterator(DroppedPath.parent_path(), Ec))
                {
                    const std::string CandidateExt = NormalizeLowerFileSuffix(FontCandidate.path());
                    if (FontCandidate.is_regular_file(Ec) && (CandidateExt == ".ttf" || CandidateExt == ".otf"))
                    {
                        TypefaceFile = FontCandidate.path();
                        break;
                    }
                }
            }
        }
        (void)GeometricRaster::ThorVGVectorFrontend::RegisterTypefaceFile(TypefaceFile);
        if (BoundBrowserPanel != nullptr)
        {
            (void)BoundBrowserPanel->IntakeExternalAssetDrop(DroppedPath);
        }
        const bool Ok = Session.ApplyFontDrop(TypefaceFile, DroppedPath.stem().string(), DropDocX, DropDocY, 0u);
        OutDiagnostic = Ok ? ("Applied font: " + DroppedPath.filename().string()) : "Failed to apply dropped font";
        return Ok;
    }

    if (BoundBrowserPanel != nullptr)
    {
        const auto Intake = BoundBrowserPanel->IntakeExternalAssetDrop(DroppedPath);
        OutDiagnostic = Intake.DiagnosticMessage;
        return Intake.Accepted;
    }

    OutDiagnostic = "Unsupported dropped vector asset extension: " + Ext;
    return false;
}

std::filesystem::path PatternStampWorkspaceHost::ResolveWorkspaceVectorDirectory() const
{
    if (BoundBrowserPanel != nullptr)
    {
        const auto& Policy = BoundBrowserPanel->AccessThumbnailRepository().QueryImportPolicy();
        if (!Policy.ActiveProjectRoot.empty())
        {
            return Policy.ActiveProjectRoot / "Vectors";
        }
        if (!Policy.ScratchSessionRoot.empty())
        {
            return Policy.ScratchSessionRoot / "Vectors";
        }
    }
    if (!RepositoryRootPath.empty())
    {
        return RepositoryRootPath / "ProjectContent/Vectors";
    }
    return std::filesystem::current_path() / "Saved/Vectors";
}

std::string PatternStampWorkspaceHost::BuildSanitizedDocumentStem() const
{
    std::string Stem {};
    for (const char Ch : Session.Document.DocumentName)
    {
        if (std::isalnum(static_cast<unsigned char>(Ch)) || Ch == '_' || Ch == '-')
        {
            Stem.push_back(Ch);
        }
        else if (Ch == ' ' && (Stem.empty() || Stem.back() != '_'))
        {
            Stem.push_back('_');
        }
    }
    if (Stem.empty())
    {
        Stem = (Session.Mode == PatternStampWorkspaceMode::Pattern) ? "PatternTile" : "StampVector";
    }
    return Stem;
}

bool PatternStampWorkspaceHost::SaveVectorSpaceToBrowser(
    const std::filesystem::path& TargetPath,
    std::string*                 OptionalDiagnostic)
{
    std::filesystem::path OutPath = TargetPath;
    if (OutPath.empty())
    {
        OutPath = ResolveWorkspaceVectorDirectory() / (BuildSanitizedDocumentStem() + ".VectorSpace");
    }
    if (OutPath.has_parent_path())
    {
        std::error_code Ec {};
        std::filesystem::create_directories(OutPath.parent_path(), Ec);
    }

    std::string LocalDiag {};
    const auto  Model = Session.BuildVectorSpaceModel();
    if (!Codecs::VectorEncoder::EncodeToFile(OutPath, Model, LocalDiag))
    {
        if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = LocalDiag;
        return false;
    }

    std::vector<uint8_t> ThumbRgba {};
    if (BoundRasterizer != nullptr)
    {
        (void)BoundRasterizer->RenderThumbnailRGBA(128u, 128u, Session, ThumbRgba);
    }

    ColorRgba PreviewTint = Session.Document.GroundEnabled
        ? Session.Document.GroundTintA
        : ColorRgba{ 239u, 244u, 207u, 255u };
    if (const auto* Sel = Session.InspectSelectedLayer())
    {
        PreviewTint = Sel->FillTint;
    }

    if (BoundBrowserPanel != nullptr)
    {
        (void)BoundBrowserPanel->AccessThumbnailRepository().RegisterOrUpdateProjectEntry(
            Session.Document.DocumentName,
            ContentCategory::Vectors,
            PreviewTint,
            OutPath,
            ThumbRgba);
    }

    Session.StatusNotice = "Saved " + OutPath.filename().string();
    if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = Session.StatusNotice;
    return true;
}

bool PatternStampWorkspaceHost::LoadVectorSpaceFile(
    const std::filesystem::path& SourcePath,
    std::string*                 OptionalDiagnostic)
{
    std::string LocalDiag {};
    Codecs::VectorSpaceDocumentModel Model {};
    if (!Codecs::VectorDecoder::DecodeFromFile(SourcePath, Model, LocalDiag))
    {
        if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = LocalDiag;
        return false;
    }
    if (!Session.LoadFromVectorSpaceModel(Model))
    {
        if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = "Failed to hydrate Pattern/Stamp session from " + SourcePath.string();
        return false;
    }
    Session.StatusNotice = "Loaded " + SourcePath.filename().string();
    if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = Session.StatusNotice;
    return true;
}

bool PatternStampWorkspaceHost::ExportDocumentToSvgFile(
    const std::filesystem::path& TargetPath,
    std::string*                 OptionalDiagnostic) const
{
    std::filesystem::path OutPath = TargetPath;
    if (OutPath.empty())
    {
        OutPath = ResolveWorkspaceVectorDirectory() / (BuildSanitizedDocumentStem() + ".svg");
    }
    if (OutPath.has_parent_path())
    {
        std::error_code Ec {};
        std::filesystem::create_directories(OutPath.parent_path(), Ec);
    }

    const std::string SvgText = Session.ExportDocumentToSvgString();
    std::ofstream Out(OutPath, std::ios::binary | std::ios::trunc);
    if (!Out)
    {
        if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = "Cannot open SVG export path: " + OutPath.string();
        return false;
    }
    Out.write(SvgText.data(), static_cast<std::streamsize>(SvgText.size()));
    if (!Out.good())
    {
        if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = "Failed writing SVG export file: " + OutPath.string();
        return false;
    }
    if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = "Exported " + OutPath.filename().string();
    return true;
}

bool PatternStampWorkspaceHost::ExportDocumentToPngFile(
    const std::filesystem::path& TargetPath,
    std::string*                 OptionalDiagnostic)
{
    if (BoundRasterizer == nullptr)
    {
        if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = "PNG export requires an initialized Vulkan VectorCanvasRasterizer";
        return false;
    }

    std::filesystem::path OutPath = TargetPath;
    if (OutPath.empty())
    {
        OutPath = ResolveWorkspaceVectorDirectory() / (BuildSanitizedDocumentStem() + ".png");
    }

    const uint32_t ExportRes = std::clamp(Session.ResolutionPx, 128u, 2048u);
    PatternStampWorkspaceSession ExportSession = Session;
    ExportSession.ZoomFraction = 1.0f;
    ExportSession.PanOffsetU   = 0.0f;
    ExportSession.PanOffsetV   = 0.0f;
    std::vector<uint8_t> Pixels {};
    if (!BoundRasterizer->RenderThumbnailRGBA(ExportRes, ExportRes, ExportSession, Pixels) ||
        !Frontier::Codecs::WriteLosslessRgba8PngFile(OutPath, ExportRes, ExportRes, Pixels))
    {
        if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = "Failed exporting RGBA PNG: " + OutPath.string();
        return false;
    }

    Session.StatusNotice = "Exported " + OutPath.filename().string();
    if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = Session.StatusNotice;
    return true;
}

void PatternStampWorkspaceHost::RegisterDockPanes(Components::HeadlessWorkspaceDockContainer& DockContainer)
{
    using Components::DockPlacementDirection;
    using Components::PaneDirectiveMask;
    using Components::WorkspaceDockPaneDescriptor;

    RegisteredTabCount = 0u;

    // 3-Column Studio layout matching 01-HTML-pattern.png & 01-HTML-stamp.png: Left Layers | Center Pattern/Stamp | Right Inspector
    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "Layers",
        DockPlacementDirection::SplitLeft,
        0.21f,
        PaneDirectiveMask::StandardPaneDirectives,
        [this]() { LayerStackPane.PresentInImGuiPane(1.0 / 60.0, 1.0f); },
    });

    const char* CenterTitle = (Session.Mode == PatternStampWorkspaceMode::Pattern) ? "Pattern" : "Stamp";
    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        CenterTitle,
        DockPlacementDirection::CenterTabGroup,
        0.54f,
        PaneDirectiveMask::CentralViewportDirectives,
        [this]() { ToolHeaderPane.PresentInImGuiPane(1.0 / 60.0, 1.0f); },
    });
    ++RegisteredTabCount;

    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "Inspector",
        DockPlacementDirection::SplitRight,
        0.25f,
        PaneDirectiveMask::StandardPaneDirectives,
        [this]() { InspectorPane.PresentInImGuiPane(1.0 / 60.0, 1.0f); },
    });
}


//------------------------------------------------------------------------------------------------------------------------
//                                           SHARED TOOLDECK WIRING (M5)
//------------------------------------------------------------------------------------------------------------------------

namespace
{

[[nodiscard]] std::string_view PatternStampExclusiveToolKey(PatternStampToolCategory Category, bool PatternMode) noexcept
{
    switch (Category)
    {
        case PatternStampToolCategory::Select:        return "select/select";
        case PatternStampToolCategory::HandPan:       return "select/pan";
        case PatternStampToolCategory::Curve:         return "select/curve";
        case PatternStampToolCategory::Pen:           return "select/pen";
        case PatternStampToolCategory::EditPoints:    return "select/edit-points";
        case PatternStampToolCategory::PointGradient: return "select/point-gradient";
        case PatternStampToolCategory::Square:        return PatternMode ? "shapes/square"   : "tip/square";
        case PatternStampToolCategory::Circle:        return PatternMode ? "shapes/circle"   : "tip/circle";
        case PatternStampToolCategory::Diamond:       return PatternMode ? "shapes/diamond"  : "tip/diamond";
        case PatternStampToolCategory::Triangle:      return PatternMode ? "shapes/triangle" : "tip/triangle";
        case PatternStampToolCategory::Star:          return PatternMode ? "shapes/star"     : "tip/star";
        case PatternStampToolCategory::Hexagon:       return PatternMode ? "shapes/hexagon"  : "tip/hexagon";
        case PatternStampToolCategory::Stripe:        return PatternMode ? "shapes/stripe"   : "tip/stripe";
        case PatternStampToolCategory::TextBlock:     return PatternMode ? "shapes/text"     : "tip/text";
        default:                                      return "select/select";
    }
}

[[nodiscard]] bool ResolveModifierKey(std::string_view Key, PatternStampModifierCategory& OutCategory) noexcept
{
    if      (Key == "noise-scale")  OutCategory = PatternStampModifierCategory::NoiseScale;
    else if (Key == "grid-array")   OutCategory = PatternStampModifierCategory::GridArray;
    else if (Key == "radial-array") OutCategory = PatternStampModifierCategory::RadialArray;
    else if (Key == "mirror")       OutCategory = PatternStampModifierCategory::MirrorSymmetry;
    else if (Key == "inset-echo")   OutCategory = PatternStampModifierCategory::InsetEcho;
    else if (Key == "scatter")      OutCategory = PatternStampModifierCategory::ScatterDropout;
    else if (Key == "domain-warp")  OutCategory = PatternStampModifierCategory::DomainWarp;
    else if (Key == "bevel-wear")   OutCategory = PatternStampModifierCategory::BevelEdgeWear;
    else return false;
    return true;
}

[[nodiscard]] bool ResolveFinishKey(std::string_view Key, PatternStampFinishPreset& OutPreset) noexcept
{
    if      (Key == "printed-dye")     OutPreset = PatternStampFinishPreset::PrintedDye;
    else if (Key == "woven-cotton")    OutPreset = PatternStampFinishPreset::WovenCotton;
    else if (Key == "cut-pile-wool")   OutPreset = PatternStampFinishPreset::CutPileWool;
    else if (Key == "glazed-ceramic")  OutPreset = PatternStampFinishPreset::GlazedCeramic;
    else if (Key == "metal-inlay")     OutPreset = PatternStampFinishPreset::MetalInlay;
    else if (Key == "embossed-rubber") OutPreset = PatternStampFinishPreset::EmbossedRubber;
    else return false;
    return true;
}

struct VectorViewChannelChoice
{
    PatternStampViewChannel Channel;
    const char*             Label;
};

constexpr std::array<VectorViewChannelChoice, 12u> kShellViewChannels {{
    { PatternStampViewChannel::VectorSVG,      "Vector / SVG"      },
    { PatternStampViewChannel::Seamless2x2,    "Seamless 2x2"      },
    { PatternStampViewChannel::StackedPbrTile, "Stacked PBR tile"  },
    { PatternStampViewChannel::Albedo,         "Albedo"            },
    { PatternStampViewChannel::Roughness,      "Roughness"         },
    { PatternStampViewChannel::Metalness,      "Metalness"         },
    { PatternStampViewChannel::Height,         "Height relief"     },
    { PatternStampViewChannel::Normal,         "Normal"            },
    { PatternStampViewChannel::Occlusion,      "Occlusion"         },
    { PatternStampViewChannel::Opacity,        "Opacity"           },
    { PatternStampViewChannel::Emissive,       "Emissive"          },
    { PatternStampViewChannel::Clearcoat,      "Clearcoat"         },
}};

} // namespace

void PatternStampWorkspaceHost::ConfigureToolDeckWorkspaceSwitchSink(ToolDeckViewportFrame::WorkspaceSwitchSink Sink)
{
    DeckFrame.ConfigureWorkspaceSwitchSink(std::move(Sink));
}

void PatternStampWorkspaceHost::ConfigureProjectReturnSink(ToolDeckViewportFrame::ProjectReturnSink Sink)
{
    DeckFrame.ConfigureProjectReturnSink(std::move(Sink));
}

void PatternStampWorkspaceHost::EnableSharedChromeForViewports(bool Enable) noexcept
{
    ToolHeaderPane.ConfigureSharedChromeActive(Enable);
    if (!Enable)
    {
        ActiveChromeSheet = ChromeSheetKind::None;
        DeckFrame.DismissOverlays();
    }
}

bool PatternStampWorkspaceHost::VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
{
    const std::string_view G = (Directive.Group != nullptr) ? std::string_view(Directive.Group->Key) : std::string_view{};
    const std::string_view T = (Directive.Tool != nullptr) ? std::string_view(Directive.Tool->Key) : std::string_view{};
    const auto* Sel = Session.InspectSelectedLayer();
    const bool EditableSel    = (Sel != nullptr) && !Sel->Locked;
    const bool EditableVector = EditableSel && (Sel->Category != PatternStampLayerCategory::Folder);

    if (G == "select" || G == "shapes" || G == "tip")
    {
        return true;
    }
    if (G == "modifiers" || G == "finish")
    {
        return EditableVector;
    }
    if (G == "colour")
    {
        if (T == "mirror-layer")
        {
            return EditableVector && Sel->Category != PatternStampLayerCategory::Typographic;
        }
        return EditableVector;
    }
    if (G == "layers")
    {
        if (T == "add-motif" || T == "add-type" || T == "add-wash" || T == "add-folder")
        {
            return Session.Document.Layers.size() < PatternStampWorkspaceSession::MaxLayerLimit;
        }
        if (T == "undo") return Session.QueryCanUndo();
        if (T == "redo") return Session.QueryCanRedo();
        if (T == "duplicate") return EditableSel && Session.Document.Layers.size() < PatternStampWorkspaceSession::MaxLayerLimit;
        if (T == "delete")    return EditableSel && Session.Document.Layers.size() > 1u;
        if (T == "move-up" || T == "move-down")
        {
            if (!EditableSel) return false;
            const auto It = std::find_if(
                Session.Document.Layers.begin(), Session.Document.Layers.end(),
                [&](const PatternStampLayerSpec& L) { return L.Identity == Sel->Identity; });
            if (It == Session.Document.Layers.end()) return false;
            const std::ptrdiff_t Idx = std::distance(Session.Document.Layers.begin(), It);
            return (T == "move-up")
                ? (static_cast<std::size_t>(Idx + 1) < Session.Document.Layers.size())
                : (Idx > 0);
        }
        return EditableVector;
    }
    if (G == "output" || G == "library")
    {
        if (T == "tile-preview" || T == "ghost-tiles")
        {
            return Session.Mode == PatternStampWorkspaceMode::Pattern;
        }
        return true;
    }
    return false;
}

void PatternStampWorkspaceHost::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (!VerifyToolDeckSupport(Directive)) return;

    const std::string_view G = (Directive.Group != nullptr) ? std::string_view(Directive.Group->Key) : std::string_view{};
    const std::string_view T = (Directive.Tool != nullptr) ? std::string_view(Directive.Tool->Key) : std::string_view{};
    const bool PatternMode = (Session.Mode == PatternStampWorkspaceMode::Pattern);
    const auto* SelConst = Session.InspectSelectedLayer();
    const bool EditableVector = (SelConst != nullptr) && !SelConst->Locked && (SelConst->Category != PatternStampLayerCategory::Folder);

    if (G == "select")
    {
        if      (T == "select")         Session.SelectExclusiveCanvasTool(PatternStampToolCategory::Select);
        else if (T == "pan")            Session.SelectExclusiveCanvasTool(PatternStampToolCategory::HandPan);
        else if (T == "curve")          Session.SelectExclusiveCanvasTool(PatternStampToolCategory::Curve);
        else if (T == "pen")            Session.SelectExclusiveCanvasTool(PatternStampToolCategory::Pen);
        else if (T == "edit-points")    Session.SelectExclusiveCanvasTool(PatternStampToolCategory::EditPoints);
        else if (T == "point-gradient") Session.SelectExclusiveCanvasTool(PatternStampToolCategory::PointGradient);
    }
    else if ((PatternMode && G == "shapes") || (!PatternMode && G == "tip"))
    {
        if      (T == "square")   Session.SelectExclusiveCanvasTool(PatternStampToolCategory::Square);
        else if (T == "circle")   Session.SelectExclusiveCanvasTool(PatternStampToolCategory::Circle);
        else if (T == "diamond")  Session.SelectExclusiveCanvasTool(PatternStampToolCategory::Diamond);
        else if (T == "triangle") Session.SelectExclusiveCanvasTool(PatternStampToolCategory::Triangle);
        else if (T == "star")     Session.SelectExclusiveCanvasTool(PatternStampToolCategory::Star);
        else if (T == "hexagon")  Session.SelectExclusiveCanvasTool(PatternStampToolCategory::Hexagon);
        else if (T == "stripe")   Session.SelectExclusiveCanvasTool(PatternStampToolCategory::Stripe);
        else if (T == "text")     Session.SelectExclusiveCanvasTool(PatternStampToolCategory::TextBlock);
    }
    else if (G == "modifiers")
    {
        PatternStampModifierCategory Category = PatternStampModifierCategory::NoiseScale;
        if (EditableVector && ResolveModifierKey(T, Category) &&
            Session.QueryModifierActiveOnSelectedLayer(Category) != Directive.ToggleOn)
        {
            (void)Session.ToggleModifierOnSelectedLayer(Category);
        }
    }
    else if (G == "finish")
    {
        PatternStampFinishPreset Preset = PatternStampFinishPreset::PrintedDye;
        if (EditableVector && ResolveFinishKey(T, Preset))
        {
            Session.ApplyFinishPresetToSelectedLayer(Preset);
            const auto& Labels = PatternStampWorkspaceSession::InspectFinishLabels();
            const std::size_t Ord = static_cast<std::size_t>(Preset);
            Session.StatusNotice = std::string("Applied finish: ") + (Ord < Labels.size() ? Labels[Ord] : "Custom");
        }
    }
    else if (G == "colour")
    {
        if (!EditableVector)
        {
            return;
        }
        if (T == "fill")
        {
            if (auto* Sel = Session.InspectSelectedLayer(); Sel != nullptr && Sel->FillEnabled != Directive.ToggleOn)
            {
                Session.PushUndoSnapshot();
                Sel->FillEnabled = Directive.ToggleOn;
                Session.BumpRevision();
                Session.StatusNotice = Sel->FillEnabled ? "Layer fill enabled" : "Layer fill disabled";
            }
        }
        else if (T == "mirror-layer")  (void)Session.MirrorSelectedLayerHorizontally();
        else if (T == "swap-colours")  (void)Session.SwapSelectedLayerTints();
        else if (T == "randomise")     (void)Session.RandomiseSelectedLayerPalette();
        else if (T == "mask")          { if (const auto* Sel = Session.InspectSelectedLayer(); Sel != nullptr && Sel->Mask.Enabled != Directive.ToggleOn) { Session.ToggleSelectedLayerMask(); } }
    }
    else if (G == "layers")
    {
        if      (T == "add-motif")  Session.AddLayer(PatternStampLayerCategory::Motif);
        else if (T == "add-type")   Session.AddLayer(PatternStampLayerCategory::Typographic);
        else if (T == "add-wash")   Session.AddLayer(PatternStampLayerCategory::GradientWash);
        else if (T == "add-folder") Session.AddLayer(PatternStampLayerCategory::Folder);
        else if (T == "duplicate" && VerifyToolDeckSupport(Directive)) (void)Session.DuplicateSelectedLayer();
        else if (T == "delete" && VerifyToolDeckSupport(Directive))    (void)Session.DeleteSelectedLayer();
        else if (T == "mask" && EditableVector)                        { if (const auto* Sel = Session.InspectSelectedLayer(); Sel != nullptr && Sel->Mask.Enabled != Directive.ToggleOn) { Session.ToggleSelectedLayerMask(); } }
        else if (T == "swap-colours" && EditableVector)                (void)Session.SwapSelectedLayerTints();
        else if ((T == "move-up" || T == "move-down") && VerifyToolDeckSupport(Directive))
        {
            (void)Session.MoveLayerStep(Session.Document.SelectedLayerId, (T == "move-up") ? 1 : -1);
        }
        else if (T == "undo") (void)Session.ApplyUndo();
        else if (T == "redo") (void)Session.ApplyRedo();
        ToolHeaderPane.AccessInteractor().SynchronizeGizmoAnchor();
    }
    else if (G == "output" || G == "library")
    {
        if (T == "resolution") Session.CycleResolution();
        else if (T == "tile-preview" && PatternMode)
        {
            Session.ViewChannel = Directive.ToggleOn
                ? PatternStampViewChannel::Seamless2x2
                : PatternStampViewChannel::VectorSVG;
        }
        else if (T == "ghost-tiles" && PatternMode)
        {
            Session.Document.ShowGhostTileBorders = Directive.ToggleOn;
        }
        else if (T == "save-vectorspace" || T == "save-stamp") ExecuteCanvasCommandBridge("save.vectorspace");
        else if (T == "export-svg")                            ExecuteCanvasCommandBridge("save.svg");
        else if (T == "export-png")                            ExecuteCanvasCommandBridge("save.png");
        else if (T == "browse")                                ExecuteCanvasCommandBridge("save.open");
        else if (T == "send-paint")                            ExecuteCanvasCommandBridge("bridge.paint_pattern");
        else if (T == "use-stamp")                             ExecuteCanvasCommandBridge("bridge.paint_stamp");
        else if (T == "tile-material")                         ExecuteCanvasCommandBridge("bridge.material");
    }
}

void PatternStampWorkspaceHost::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    const bool PatternMode = (Session.Mode == PatternStampWorkspaceMode::Pattern);
    const std::string_view ExpectedWorkspace = PatternMode ? std::string_view("Pattern") : std::string_view("Stamp");
    if (std::string_view(Deck.QueryActiveWorkspace().Key) != ExpectedWorkspace)
    {
        return;
    }

    const std::string_view Composite = PatternStampExclusiveToolKey(Session.ActiveTool, PatternMode);
    if (Composite != LastPushedExclusiveTool)
    {
        const std::size_t Slash = Composite.find('/');
        if (Slash != std::string_view::npos)
        {
            Deck.SelectActiveTool(Composite.substr(0u, Slash), Composite.substr(Slash + 1u));
        }
        LastPushedExclusiveTool = Composite;
    }

    static constexpr std::array<std::pair<PatternStampModifierCategory, const char*>, 8u> kModifierSync {{
        { PatternStampModifierCategory::NoiseScale,     "noise-scale"  },
        { PatternStampModifierCategory::GridArray,      "grid-array"   },
        { PatternStampModifierCategory::RadialArray,    "radial-array" },
        { PatternStampModifierCategory::MirrorSymmetry, "mirror"       },
        { PatternStampModifierCategory::InsetEcho,      "inset-echo"   },
        { PatternStampModifierCategory::ScatterDropout, "scatter"      },
        { PatternStampModifierCategory::DomainWarp,     "domain-warp"  },
        { PatternStampModifierCategory::BevelEdgeWear,  "bevel-wear"   },
    }};
    for (const auto& [Category, Key] : kModifierSync)
    {
        Deck.AssignToolToggle("modifiers", Key, Session.QueryModifierActiveOnSelectedLayer(Category));
    }

    const auto* Sel = Session.InspectSelectedLayer();
    const bool FillOn = (Sel != nullptr) && Sel->FillEnabled;
    const bool MaskOn = (Sel != nullptr) && Sel->Mask.Enabled;
    if (PatternMode)
    {
        Deck.AssignToolToggle("colour", "fill",         FillOn);
        Deck.AssignToolToggle("colour", "mask",         MaskOn);
        Deck.AssignToolToggle("output", "tile-preview", Session.ViewChannel == PatternStampViewChannel::Seamless2x2);
        Deck.AssignToolToggle("output", "ghost-tiles",  Session.Document.ShowGhostTileBorders);
    }
    else
    {
        Deck.AssignToolToggle("layers", "mask", MaskOn);
    }

    const int32_t DebugOrd = QueryToolDeckDebugOptionIndex();
    const int8_t  SnapOn   = (Session.SnapStepPx > 0) ? static_cast<int8_t>(1) : static_cast<int8_t>(0);
    if (DebugOrd != LastSyncedDebugOrdinal || SnapOn != LastSyncedSnapEnabled)
    {
        ToolShelfExternalReading Reading {};
        Reading.ActiveDebugOrdinal = DebugOrd;
        Reading.GridSnapEnabled    = SnapOn;
        Deck.ApplyExternalReading(Reading);
        LastSyncedDebugOrdinal = DebugOrd;
        LastSyncedSnapEnabled  = SnapOn;
    }
}

int32_t PatternStampWorkspaceHost::QueryToolDeckDebugOptionIndex() const noexcept
{
    if (Session.Mode == PatternStampWorkspaceMode::Pattern)
    {
        switch (Session.ViewChannel)
        {
            case PatternStampViewChannel::VectorSVG:      return 0;
            case PatternStampViewChannel::Seamless2x2:    return 1;
            case PatternStampViewChannel::StackedPbrTile: return 2;
            case PatternStampViewChannel::Albedo:         return 3;
            case PatternStampViewChannel::Roughness:      return 4;
            case PatternStampViewChannel::Height:         return 5;
            case PatternStampViewChannel::Normal:         return 6;
            default:                                      return -1;
        }
    }
    switch (Session.ViewChannel)
    {
        case PatternStampViewChannel::VectorSVG: return 0;
        case PatternStampViewChannel::Albedo:    return 1;
        case PatternStampViewChannel::Height:    return 2;
        case PatternStampViewChannel::Opacity:   return 3;
        case PatternStampViewChannel::Normal:    return 4;
        case PatternStampViewChannel::Roughness: return 5;
        default:                                 return -1;
    }
}

void PatternStampWorkspaceHost::AssignToolDeckDebugOption(uint32_t OptionIndex)
{
    if (Session.Mode == PatternStampWorkspaceMode::Pattern)
    {
        static constexpr PatternStampViewChannel kChannelByOrdinal[7] = {
            PatternStampViewChannel::VectorSVG,
            PatternStampViewChannel::Seamless2x2,
            PatternStampViewChannel::StackedPbrTile,
            PatternStampViewChannel::Albedo,
            PatternStampViewChannel::Roughness,
            PatternStampViewChannel::Height,
            PatternStampViewChannel::Normal,
        };
        if (OptionIndex < 7u)
        {
            Session.ViewChannel = kChannelByOrdinal[OptionIndex];
        }
    }
    else
    {
        static constexpr PatternStampViewChannel kChannelByOrdinal[6] = {
            PatternStampViewChannel::VectorSVG,
            PatternStampViewChannel::Albedo,
            PatternStampViewChannel::Height,
            PatternStampViewChannel::Opacity,
            PatternStampViewChannel::Normal,
            PatternStampViewChannel::Roughness,
        };
        if (OptionIndex < 6u)
        {
            Session.ViewChannel = kChannelByOrdinal[OptionIndex];
        }
    }
}

void PatternStampWorkspaceHost::RefreshPresetLevelEntries()
{
    const auto& Presets = Session.QueryPresetDirectory();
    if (CachedPresetMode == Session.Mode && CachedPresetCount == Presets.size() && !Presets.empty())
    {
        return;
    }
    CachedPresetMode  = Session.Mode;
    CachedPresetCount = Presets.size();
    std::vector<LevelSelectorEntry> Entries;
    Entries.reserve(Presets.size());
    const bool PatternMode = (Session.Mode == PatternStampWorkspaceMode::Pattern);
    for (std::size_t Idx = 0u; Idx < Presets.size(); ++Idx)
    {
        LevelSelectorEntry E {};
        E.Title        = Presets[Idx].Title;
        E.Summary      = Presets[Idx].Subtitle;
        E.Kind         = LevelSelectorKind::ProjectVariant;
        E.VariantIndex = static_cast<uint32_t>(Idx);
        E.Symbol       = PatternMode ? "LayoutGrid" : "Stamp";
        Entries.push_back(std::move(E));
    }
    DeckFrame.ConfigureLevelEntries(std::move(Entries), static_cast<uint32_t>(Session.QueryActivePresetIndex()));
}

void PatternStampWorkspaceHost::PopulateChromeContext(ViewportChromeContext& Context)
{
    RefreshPresetLevelEntries();
    const auto* Sel = Session.InspectSelectedLayer();
    const bool PatternMode = (Session.Mode == PatternStampWorkspaceMode::Pattern);

    char Summary[112] {};
    std::snprintf(
        Summary, sizeof(Summary), "%u px · %zu layers · %d instances · %d%% coverage",
        Session.ResolutionPx, Session.Document.Layers.size(), Session.InstancesEvaluated, Session.SurfaceFractionPct);
    Context.LevelSummary       = Summary;
    Context.ShowPreviewTag     = true;
    Context.PreviewTagLabel    = (BoundRasterizer != nullptr) ? "GPU VECTOR" : "LOCAL";
    Context.ShowExecutionStrip = false;

    Context.ConstructEnabled       = true;
    Context.ConstructLabel         = "Document";
    Context.ConstructShortcutLabel = "";
    Context.FitEnabled             = true;

    Context.ProjectionLabel   = (Session.SnapStepPx > 0)
        ? ("View · Snap " + std::to_string(Session.SnapStepPx))
        : std::string("View · Snap off");
    Context.ProjectionSymbol  = "LayoutGrid";
    Context.ProjectionEnabled = true;
    Context.ProjectionOpen    = (ActiveChromeSheet == ChromeSheetKind::View);

    Context.SplitVisible       = false;
    Context.DiagnosticsVisible = true;
    Context.DiagnosticsEnabled = (ActiveChromeSheet == ChromeSheetKind::View) || !Session.ShowGrid || !Session.ShowAxes;

    const auto& ChLabels = PatternStampWorkspaceSession::InspectViewChannelLabels();
    const std::size_t ChOrd = static_cast<std::size_t>(Session.ViewChannel);
    Context.RenderVisible = true;
    Context.RenderLabel   = (ChOrd < ChLabels.size()) ? ChLabels[ChOrd] : "Vector / SVG";
    Context.RenderActive  = (ActiveChromeSheet == ChromeSheetKind::Channels);

    Context.CategoryCaption  = (Sel != nullptr)
        ? (PatternMode ? "PATTERN LAYER · " : "STAMP LAYER · ") + std::to_string(Sel->Channels.size()) + " CHANNELS"
        : (PatternMode ? "PATTERN DOCUMENT" : "STAMP DOCUMENT");
    Context.HeadingTitle     = (Sel != nullptr) ? Sel->Name : Session.Document.DocumentName;
    Context.SelectionPresent = (Sel != nullptr);
}

void PatternStampWorkspaceHost::OpenExclusiveChromeSheet(ChromeSheetKind Sheet) noexcept
{
    ActiveChromeSheet = (ActiveChromeSheet == Sheet) ? ChromeSheetKind::None : Sheet;
    DeckFrame.DismissOverlays();
}

void PatternStampWorkspaceHost::HandleChromeResult(const ViewportChromeResult& Result)
{
    LastChromeResult = Result;
    if (Result.LevelsJustOpened)
    {
        ActiveChromeSheet = ChromeSheetKind::None;
    }
    if (Result.ConstructClicked)   OpenExclusiveChromeSheet(ChromeSheetKind::Document);
    if (Result.FitClicked)
    {
        Session.ZoomFraction = 1.0f;
        Session.PanOffsetU   = 0.0f;
        Session.PanOffsetV   = 0.0f;
        Session.StatusNotice = "Zoom fit 100%";
    }
    if (Result.ProjectionClicked)  OpenExclusiveChromeSheet(ChromeSheetKind::View);
    if (Result.DiagnosticsClicked) OpenExclusiveChromeSheet(ChromeSheetKind::View);
    if (Result.RenderClicked)      OpenExclusiveChromeSheet(ChromeSheetKind::Channels);
}

void PatternStampWorkspaceHost::PresentRow1Accessories(
    PixelSpace&                Surface,
    Rectangle2D                RowBounds,
    const PaneInputReading&    Input,
    std::vector<Rectangle2D>&  OutShieldBounds)
{
    const auto Theme = TexturingAppearance::QueryTexturingThemeColors();
    const ControlPointer Cursor = Input.PrimaryPointer;
    const bool Pressed = Cursor.Pressed;
    const float CapH   = 28.0f;
    const float CapY   = RowBounds.Y + (RowBounds.Height - CapH) * 0.5f;
    float RightX       = LastChromeResult.ConstructButtonBounds.X - 10.0f;
    if (RightX < RowBounds.X + 40.0f)
    {
        RightX = RowBounds.Right() - 12.0f;
    }

    const Rectangle2D StudioRect { RightX - 104.0f, CapY, 104.0f, CapH };
    OutShieldBounds.push_back(StudioRect);
    if (TexturingAppearance::ConstructCapsuleButtonControl(
            Surface, StudioRect, "Tool Studio", Theme, { Cursor.X, Cursor.Y }, Pressed,
            ToolHeaderPane.ToolStudioModalOpen, false, ControlIcon::Count, 9.8f, -1.0f,
            OptionalTooltip::FromText("Open Tool Studio library, shape parameters and channels.")))
    {
        ToolHeaderPane.ToolStudioModalOpen = !ToolHeaderPane.ToolStudioModalOpen;
        ActiveChromeSheet = ChromeSheetKind::None;
        DeckFrame.DismissOverlays();
    }
    RightX = StudioRect.X - 6.0f;

    const Rectangle2D ResRect { RightX - 84.0f, CapY, 84.0f, CapH };
    OutShieldBounds.push_back(ResRect);
    char ResLabel[24] {};
    std::snprintf(ResLabel, sizeof(ResLabel), "%u px", Session.ResolutionPx);
    if (TexturingAppearance::ConstructCapsuleButtonControl(
            Surface, ResRect, ResLabel, Theme, { Cursor.X, Cursor.Y }, Pressed,
            false, false, ControlIcon::Count, 9.8f, -1.0f,
            OptionalTooltip::FromText("Cycle document resolution 256 / 512 / 1024 / 2048 / 4096 px.")))
    {
        Session.CycleResolution();
    }
    RightX = ResRect.X - 6.0f;

    const Rectangle2D ExportRect { RightX - 74.0f, CapY, 74.0f, CapH };
    OutShieldBounds.push_back(ExportRect);
    if (TexturingAppearance::ConstructCapsuleButtonControl(
            Surface, ExportRect, "Export", Theme, { Cursor.X, Cursor.Y }, Pressed,
            ActiveChromeSheet == ChromeSheetKind::Export, false, ControlIcon::Count, 9.8f, -1.0f,
            OptionalTooltip::FromText("Save .VectorSpace, export SVG/PNG or publish to Paint.")))
    {
        OpenExclusiveChromeSheet(ChromeSheetKind::Export);
    }
}

void PatternStampWorkspaceHost::PresentChromeOverlays(
    PixelSpace&                OverlaySurface,
    Rectangle2D                PaneBounds,
    const PaneInputReading&    Input,
    std::vector<Rectangle2D>&  OutShieldBounds)
{
    if (ActiveChromeSheet == ChromeSheetKind::None)
    {
        return;
    }
    const ControlPointer Ptr = Input.PrimaryPointer;
    auto ClampSheet = [&](Rectangle2D Sheet) -> Rectangle2D
    {
        Sheet.X = std::clamp(Sheet.X, PaneBounds.X + 6.0f, std::max(PaneBounds.X + 6.0f, PaneBounds.Right() - Sheet.Width - 6.0f));
        if (Sheet.Bottom() > PaneBounds.Bottom() - 6.0f)
        {
            Sheet.Y = std::max(6.0f, PaneBounds.Bottom() - 6.0f - Sheet.Height);
        }
        return Sheet;
    };
    auto DismissOnOutsidePress = [&](Rectangle2D Sheet, std::initializer_list<Rectangle2D> Anchors)
    {
        if (!Ptr.Pressed || Sheet.Contains({ Ptr.X, Ptr.Y }))
        {
            return;
        }
        for (const Rectangle2D& Anchor : Anchors)
        {
            if (Anchor.Contains({ Ptr.X, Ptr.Y }))
            {
                return;
            }
        }
        ActiveChromeSheet = ChromeSheetKind::None;
    };

    const bool PatternMode = (Session.Mode == PatternStampWorkspaceMode::Pattern);

    if (ActiveChromeSheet == ChromeSheetKind::Document)
    {
        struct Action { const char* Label; ControlIcon Icon; uint32_t Op; uint32_t Value; };
        static constexpr std::array<Action, 9u> Actions {{
            { "DOCUMENT", ControlIcon::Count, 0u, 0u },
            { "Reset to starter preset", ControlIcon::RefreshCycle, 1u, 0u },
            { "RESOLUTION", ControlIcon::Count, 0u, 0u },
            { "256 x 256 px", ControlIcon::Count, 2u, 256u },
            { "512 x 512 px", ControlIcon::Count, 2u, 512u },
            { "1024 x 1024 px", ControlIcon::Count, 2u, 1024u },
            { "2048 x 2048 px", ControlIcon::Count, 2u, 2048u },
            { "4096 x 4096 px", ControlIcon::Count, 2u, 4096u },
            { "Ground backdrop", ControlIcon::LayoutGrid, 3u, 0u },
        }};
        std::vector<DropdownDirectiveEntry> Entries;
        Entries.reserve(Actions.size());
        for (const auto& A : Actions)
        {
            DropdownDirectiveEntry E {};
            E.Label = A.Label; E.LeadingIcon = A.Icon;
            if (A.Op == 0u) E.SectionCaption = true;
            if (A.Op == 2u) E.Selected = (Session.ResolutionPx == A.Value);
            if (A.Op == 3u) { E.Selected = Session.Document.GroundEnabled; E.DividerAbove = true; }
            Entries.push_back(E);
        }
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { LastChromeResult.ConstructButtonBounds.X, LastChromeResult.ConstructButtonBounds.Bottom() + 6.0f }, 228.0f, Entries);
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        int32_t Chosen = -1;
        if (DropdownSelector::ConstructDirectiveSheet(OverlaySurface, Sheet, Entries, Ptr, Chosen).Clicked &&
            Chosen >= 0 && Chosen < static_cast<int32_t>(Actions.size()))
        {
            const auto& A = Actions[static_cast<std::size_t>(Chosen)];
            if (A.Op == 1u)
            {
                Session.LoadPresetByIndex(Session.QueryActivePresetIndex());
                ToolHeaderPane.AccessInteractor().ResetActiveTools();
                ActiveChromeSheet = ChromeSheetKind::None;
            }
            else if (A.Op == 2u)
            {
                Session.AssignResolution(A.Value);
                ActiveChromeSheet = ChromeSheetKind::None;
            }
            else if (A.Op == 3u)
            {
                Session.PushUndoSnapshot();
                Session.Document.GroundEnabled = !Session.Document.GroundEnabled;
                Session.BumpRevision();
            }
        }
        DismissOnOutsidePress(Sheet, { LastChromeResult.ConstructButtonBounds });
    }
    else if (ActiveChromeSheet == ChromeSheetKind::View)
    {
        struct Action { const char* Label; const char* Hint; ControlIcon Icon; uint32_t Op; int32_t Value; };
        static constexpr std::array<Action, 11u> Actions {{
            { "CANVAS GUIDES", "", ControlIcon::Count, 0u, 0 },
            { "Show pixel grid", "", ControlIcon::LayoutGrid, 1u, 0 },
            { "Show origin axes", "", ControlIcon::EditFocus, 2u, 0 },
            { "Ghost tile borders", "", ControlIcon::PatternTile, 3u, 0 },
            { "SNAP STEP", "", ControlIcon::Count, 0u, 0 },
            { "Snap off", "", ControlIcon::CloseCross, 4u, 0 },
            { "Snap 8 px", "", ControlIcon::Count, 4u, 8 },
            { "Snap 16 px", "", ControlIcon::Count, 4u, 16 },
            { "Snap 32 px", "", ControlIcon::Count, 4u, 32 },
            { "Snap 64 px", "", ControlIcon::Count, 4u, 64 },
            { "Fit canvas 100%", "Ctrl+0", ControlIcon::MoveArrows, 5u, 0 },
        }};
        std::vector<DropdownDirectiveEntry> Entries;
        Entries.reserve(Actions.size());
        for (const auto& A : Actions)
        {
            DropdownDirectiveEntry E {};
            E.Label = A.Label; E.ShortcutHint = A.Hint; E.LeadingIcon = A.Icon;
            if (A.Op == 0u) E.SectionCaption = true;
            if (A.Op == 1u) E.Selected = Session.ShowGrid;
            if (A.Op == 2u) E.Selected = Session.ShowAxes;
            if (A.Op == 3u)
            {
                E.Selected = PatternMode && Session.Document.ShowGhostTileBorders;
                E.Disabled = !PatternMode;
                E.DisabledReason = "Ghost tile borders apply to Pattern Studio tiling.";
            }
            if (A.Op == 4u) E.Selected = (Session.SnapStepPx == A.Value);
            if (A.Op == 5u) E.DividerAbove = true;
            Entries.push_back(E);
        }
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { LastChromeResult.ProjectionButtonBounds.X, LastChromeResult.ProjectionButtonBounds.Bottom() + 6.0f }, 224.0f, Entries);
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        int32_t Chosen = -1;
        if (DropdownSelector::ConstructDirectiveSheet(OverlaySurface, Sheet, Entries, Ptr, Chosen).Clicked &&
            Chosen >= 0 && Chosen < static_cast<int32_t>(Actions.size()))
        {
            const auto& A = Actions[static_cast<std::size_t>(Chosen)];
            if (A.Op == 1u) Session.ShowGrid = !Session.ShowGrid;
            else if (A.Op == 2u) Session.ShowAxes = !Session.ShowAxes;
            else if (A.Op == 3u && PatternMode) Session.Document.ShowGhostTileBorders = !Session.Document.ShowGhostTileBorders;
            else if (A.Op == 4u) { Session.SnapStepPx = A.Value; ActiveChromeSheet = ChromeSheetKind::None; }
            else if (A.Op == 5u)
            {
                Session.ZoomFraction = 1.0f; Session.PanOffsetU = 0.0f; Session.PanOffsetV = 0.0f;
                ActiveChromeSheet = ChromeSheetKind::None;
            }
        }
        DismissOnOutsidePress(Sheet, { LastChromeResult.ProjectionButtonBounds });
    }
    else if (ActiveChromeSheet == ChromeSheetKind::Channels)
    {
        std::array<const char*, kShellViewChannels.size()> Labels {};
        for (std::size_t Idx = 0u; Idx < kShellViewChannels.size(); ++Idx)
        {
            Labels[Idx] = kShellViewChannels[Idx].Label;
        }
        uint32_t Current = 0u;
        for (uint32_t Idx = 0u; Idx < kShellViewChannels.size(); ++Idx)
        {
            if (kShellViewChannels[Idx].Channel == Session.ViewChannel) { Current = Idx; break; }
        }
        uint32_t Chosen = Current;
        Rectangle2D Anchor = LastChromeResult.RenderButtonBounds;
        Anchor.X = std::max(8.0f, Anchor.Right() - 190.0f);
        Anchor.Width = 190.0f;
        Rectangle2D Sheet = DropdownSelector::QuerySheetBounds(
            OverlaySurface, Anchor, Labels.data(), static_cast<uint32_t>(Labels.size()));
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        if (DropdownSelector::ConstructOptionSheet(
                OverlaySurface, Sheet, Labels.data(), static_cast<uint32_t>(Labels.size()), Current, Ptr, Chosen).Clicked &&
            Chosen < kShellViewChannels.size())
        {
            Session.ViewChannel = kShellViewChannels[Chosen].Channel;
            ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, { LastChromeResult.RenderButtonBounds });
    }
    else if (ActiveChromeSheet == ChromeSheetKind::Export)
    {
        struct Action { const char* Label; const char* Hint; ControlIcon Icon; const char* Command; };
        const Action PatternActions[7] = {
            { "Save .VectorSpace", "", ControlIcon::SaveDisk, "save.vectorspace" },
            { "Export SVG vector", "", ControlIcon::VectorCurve, "save.svg" },
            { "Export RGBA PNG", "", ControlIcon::ImageTile, "save.png" },
            { "Export all (.VectorSpace + SVG + PNG)", "", ControlIcon::DownloadExport, "save.pbr" },
            { "Open vector library", "", ControlIcon::FolderOpen, "save.open" },
            { "Use in Paint", "", ControlIcon::BrushTool, "bridge.paint_pattern" },
            { "Tile on Material", "", ControlIcon::MaterialSphere, "bridge.material" },
        };
        const Action StampActions[6] = {
            { "Save stamp .VectorSpace", "", ControlIcon::SaveDisk, "save.vectorspace" },
            { "Export SVG vector", "", ControlIcon::VectorCurve, "save.svg" },
            { "Export RGBA PNG", "", ControlIcon::ImageTile, "save.png" },
            { "Export all (.VectorSpace + SVG + PNG)", "", ControlIcon::DownloadExport, "save.pbr" },
            { "Open stamp library", "", ControlIcon::FolderOpen, "save.open" },
            { "Use Stamp in Paint", "", ControlIcon::StampTool, "bridge.paint_stamp" },
        };
        const Action* ActionsPtr = PatternMode ? PatternActions : StampActions;
        const std::size_t ActionCount = PatternMode ? 7u : 6u;
        std::vector<DropdownDirectiveEntry> Entries;
        Entries.reserve(ActionCount);
        for (std::size_t Idx = 0u; Idx < ActionCount; ++Idx)
        {
            DropdownDirectiveEntry E {};
            E.Label = ActionsPtr[Idx].Label;
            E.ShortcutHint = ActionsPtr[Idx].Hint;
            E.LeadingIcon = ActionsPtr[Idx].Icon;
            E.DividerAbove = (Idx == 4u) || (Idx == 5u);
            Entries.push_back(E);
        }
        const float AnchorX = LastChromeResult.ConstructButtonBounds.X - 200.0f;
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { AnchorX, LastChromeResult.ConstructButtonBounds.Bottom() + 6.0f }, 268.0f, Entries);
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        int32_t Chosen = -1;
        if (DropdownSelector::ConstructDirectiveSheet(OverlaySurface, Sheet, Entries, Ptr, Chosen).Clicked &&
            Chosen >= 0 && static_cast<std::size_t>(Chosen) < ActionCount)
        {
            ExecuteCanvasCommandBridge(ActionsPtr[static_cast<std::size_t>(Chosen)].Command);
            ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, {});
    }
}

bool PatternStampWorkspaceHost::PresentSharedCentreShell(
    const Components::CentralViewportRegionReading& CentralRegion,
    float                                           HostUiScale,
    double                                          DeltaTimeSeconds,
    bool                                            ExternalBlocking)
{
    if (!ExternalBlocking && !DeckFrame.QueryAnyOverlayOpen() &&
        ImGui::GetCurrentContext() != nullptr && !ImGui::GetIO().WantTextInput &&
        ImGui::IsKeyPressed(ImGuiKey_F3, false))
    {
        OpenExclusiveChromeSheet(ChromeSheetKind::View);
    }

    const bool Presented = DeckFrame.PresentCentreShell(CentralRegion, HostUiScale, DeltaTimeSeconds, ExternalBlocking);
    if (Presented)
    {
        EnableSharedChromeForViewports(true);
        if (DeckFrame.AccessDeck().QueryOverlayOpen())
        {
            ActiveChromeSheet = ChromeSheetKind::None;
        }
    }
    return Presented;
}

} // namespace Frontier::Workspaces
