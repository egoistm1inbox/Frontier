/*==========================================================================================================================================
                                                   TEXTUREPAINTWORKSPACEHOST.CPP
==========================================================================================================================================*/
// 🏛️ Implementation of TexturePaintWorkspaceHost: 3-column dock registration + floating Project Zero BrushStudio modal.

#include "Engine/Workspaces/Texturing/TexturePaintWorkspaceHost.h"
#include "Engine/Components/Controls/DropdownSelector.h"
#include "Engine/Workspaces/Texturing/TexturingPaneAppearance.h"
#include <cstdio>

#include <imgui.h>
#include <imgui_internal.h>

namespace Frontier::Workspaces
{

TexturePaintWorkspaceHost::TexturePaintWorkspaceHost()
{
    LayerStackPane.AttachSession(&Session);
    ViewportPane.AttachSession(&Session);
    InspectorPane.AttachSession(&Session);

    InspectorPane.SetOpenBrushStudioCallback([this]()
    {
        ViewportPane.ConfigureBrushInspectorOpen(true);
    });

    ViewportPane.ConfigureShortcutConsumedQuery([this]() { return DeckFrame.QueryShortcutConsumed(); });

    DeckFrame.ConfigureActiveHost(ToolDeckHostSurface::TexturePaint);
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
            const auto& Studies = TexturePaintSession::QueryStudyRegistry();
            if (Entry.VariantIndex < Studies.size())
            {
                Session.SelectStudy(Studies[Entry.VariantIndex].Asset);
                CachedStudyEntryKey = PaintStudyAsset::Count;
            }
        });
}

void TexturePaintWorkspaceHost::Initialize(const Configuration::EngineConfiguration* Config) noexcept
{
    if (Config != nullptr)
    {
        ActiveEngineConfig = *Config;
    }
    DockSpaceConfigured = false;
}

void TexturePaintWorkspaceHost::Shutdown() noexcept
{
    DockSpaceConfigured = false;
    EnableSharedChromeForViewports(false);
}

void TexturePaintWorkspaceHost::ConfigureLaunchPolicy(const Configuration::EngineConfiguration& Config) noexcept
{
    ActiveEngineConfig = Config;
}

void TexturePaintWorkspaceHost::AttachContentBrowserPanel(ContentBrowserPanel* TargetPanel)
{
    BoundBrowserPanel = TargetPanel;
}

#if FRONTIER_EDITOR_ENABLED
void TexturePaintWorkspaceHost::AttachContentBrowser(Editor::Explorer::ContentBrowser* TargetBrowser)
{
    BoundBrowser = TargetBrowser;
    AttachContentBrowserPanel(TargetBrowser != nullptr ? &TargetBrowser->AccessPanel() : nullptr);
}
#endif

void TexturePaintWorkspaceHost::OpenBrushStudioModal(float /*AnchorX*/, float /*AnchorY*/) noexcept
{
    ViewportPane.ConfigureBrushInspectorOpen(true);
}

void TexturePaintWorkspaceHost::RegisterDockPanes(Components::HeadlessWorkspaceDockContainer& DockContainer)
{
    using Components::DockPlacementDirection;
    using Components::PaneDirectiveMask;
    using Components::WorkspaceDockPaneDescriptor;

    RegisteredTabCount = 0u;

    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "Layers",
        DockPlacementDirection::SplitLeft,
        0.22f,
        PaneDirectiveMask::StandardPaneDirectives,
        [this]() { LayerStackPane.PresentInImGuiPane(1.0 / 60.0, 1.0f); },
    });
    ++RegisteredTabCount;

    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "Texture Paint",
        DockPlacementDirection::CenterTabGroup,
        0.54f,
        PaneDirectiveMask::CentralViewportDirectives,
        [this]() { ViewportPane.PresentInImGuiPane(1.0 / 60.0, 1.0f); },
    });
    ++RegisteredTabCount;

    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "Layer Inspector",
        DockPlacementDirection::SplitRight,
        0.24f,
        PaneDirectiveMask::StandardPaneDirectives,
        [this]() { InspectorPane.PresentInImGuiPane(1.0 / 60.0, 1.0f); },
    });
    ++RegisteredTabCount;
}

void TexturePaintWorkspaceHost::PresentDockedLayout(double DeltaSeconds, float TopInsetPx)
{
    ImGuiViewport* MainViewport = ImGui::GetMainViewport();
    if (MainViewport == nullptr)
    {
        return;
    }
    if (!ViewportPane.QuerySharedChromeActive() && DockSpaceConfigured)
    {
        DockSpaceConfigured = false;
    }
    const float  AppliedInset = std::clamp(TopInsetPx, 0.0f, std::max(0.0f, MainViewport->WorkSize.y - 120.0f));
    const ImVec2 HostPos { MainViewport->WorkPos.x, MainViewport->WorkPos.y + AppliedInset };
    const ImVec2 HostSize { MainViewport->WorkSize.x, std::max(1.0f, MainViewport->WorkSize.y - AppliedInset) };

    if (ViewportPane.QuerySharedChromeActive())
    {
        ImGui::PushStyleVar(ImGuiStyleVar_WindowPadding, ImVec2(0.0f, 0.0f));
        if (ImGui::Begin("Layers##PaintLayers_0")) { LayerStackPane.PresentInImGuiPane(DeltaSeconds, 1.0f); }
        ImGui::End();
        if (ImGui::Begin("Texture Paint##PaintViewport_0")) { ViewportPane.PresentInImGuiPane(DeltaSeconds, 1.0f); }
        ImGui::End();
        if (ImGui::Begin("Layer Inspector##PaintInspector_0")) { InspectorPane.PresentInImGuiPane(DeltaSeconds, 1.0f); }
        ImGui::End();
        ImGui::PopStyleVar();
        return;
    }

    const ImGuiID DockspaceId = ImGui::GetID("FrontierTexturePaintDockSpace");
    if (!DockSpaceConfigured)
    {
        DockSpaceConfigured = true;
        ImGui::DockBuilderRemoveNode(DockspaceId);
        ImGui::DockBuilderAddNode(DockspaceId, ImGuiDockNodeFlags_DockSpace);
        ImGui::DockBuilderSetNodeSize(DockspaceId, HostSize);

        ImGuiID CenterNode = DockspaceId;
        ImGuiID LeftNode   = ImGui::DockBuilderSplitNode(CenterNode, ImGuiDir_Left, 0.22f, nullptr, &CenterNode);
        ImGuiID RightNode  = ImGui::DockBuilderSplitNode(CenterNode, ImGuiDir_Right, 0.31f, nullptr, &CenterNode);

        ImGui::DockBuilderDockWindow("Layers##PaintLayers_0", LeftNode);
        ImGui::DockBuilderDockWindow("Texture Paint##PaintViewport_0", CenterNode);
        ImGui::DockBuilderDockWindow("Layer Inspector##PaintInspector_0", RightNode);
        ImGui::DockBuilderFinish(DockspaceId);
    }

    ImGui::SetNextWindowPos(HostPos);
    ImGui::SetNextWindowSize(HostSize);
    ImGui::SetNextWindowViewport(MainViewport->ID);
    ImGui::PushStyleVar(ImGuiStyleVar_WindowPadding, ImVec2(0.0f, 0.0f));
    const ImGuiWindowFlags HostFlags =
        ImGuiWindowFlags_NoTitleBar | ImGuiWindowFlags_NoCollapse | ImGuiWindowFlags_NoResize |
        ImGuiWindowFlags_NoMove | ImGuiWindowFlags_NoBringToFrontOnFocus | ImGuiWindowFlags_NoNavFocus |
        ImGuiWindowFlags_NoBackground;
    ImGui::Begin("##FrontierTexturePaintHostWindow", nullptr, HostFlags);
    ImGui::PopStyleVar();
    ImGui::DockSpace(DockspaceId, ImVec2(0.0f, 0.0f), ImGuiDockNodeFlags_PassthruCentralNode);
    ImGui::End();

    ImGui::PushStyleVar(ImGuiStyleVar_WindowPadding, ImVec2(0.0f, 0.0f));
    if (ImGui::Begin("Layers##PaintLayers_0"))
    {
        LayerStackPane.PresentInImGuiPane(DeltaSeconds, 1.0f);
    }
    ImGui::End();

    if (ImGui::Begin("Texture Paint##PaintViewport_0"))
    {
        ViewportPane.PresentInImGuiPane(DeltaSeconds, 1.0f);
    }
    ImGui::End();

    if (ImGui::Begin("Layer Inspector##PaintInspector_0"))
    {
        InspectorPane.PresentInImGuiPane(DeltaSeconds, 1.0f);
    }
    ImGui::End();
    ImGui::PopStyleVar();
}


//------------------------------------------------------------------------------------------------------------------------
//                                           SHARED TOOLDECK BRIDGE (M4)
//------------------------------------------------------------------------------------------------------------------------

namespace
{
[[nodiscard]] std::string_view PaintExclusiveToolKey(PaintToolCategory Category) noexcept
{
    switch (Category)
    {
        case PaintToolCategory::Brush:      return "paint/brush";
        case PaintToolCategory::Eraser:     return "paint/eraser";
        case PaintToolCategory::Fill:       return "paint/fill";
        case PaintToolCategory::Sample:     return "paint/picker";
        case PaintToolCategory::Smudge:     return "retouch/smudge";
        case PaintToolCategory::Clone:      return "retouch/clone";
        case PaintToolCategory::Blur:       return "retouch/blur";
        case PaintToolCategory::Sharpen:    return "retouch/sharpen";
        case PaintToolCategory::Stencil:    return "project/stencil";
        case PaintToolCategory::Stamp:      return "project/decal";
        case PaintToolCategory::Line:       return "project/line";
        case PaintToolCategory::Gradient3D: return "project/gradient";
        case PaintToolCategory::Curve3D:    return "project/curve";
        case PaintToolCategory::Text:       return "project/text";
        case PaintToolCategory::Move:       return "project/move";
        default:                            return "paint/brush";
    }
}

[[nodiscard]] std::string_view BrushTipToolKey(BrushTipShape Shape) noexcept
{
    switch (Shape)
    {
        case BrushTipShape::Round:     return "tip/round";
        case BrushTipShape::Chisel:    return "tip/chisel";
        case BrushTipShape::Chalk:     return "tip/chalk";
        case BrushTipShape::Splatter:  return "tip/splatter";
        case BrushTipShape::Sponge:    return "tip/sponge";
        case BrushTipShape::CustomImage: return "tip/custom";
        default:                       return "tip/round";
    }
}
} // namespace

void TexturePaintWorkspaceHost::ConfigureToolDeckWorkspaceSwitchSink(ToolDeckViewportFrame::WorkspaceSwitchSink Sink)
{
    DeckFrame.ConfigureWorkspaceSwitchSink(std::move(Sink));
}

void TexturePaintWorkspaceHost::ConfigureProjectReturnSink(ToolDeckViewportFrame::ProjectReturnSink Sink)
{
    DeckFrame.ConfigureProjectReturnSink(std::move(Sink));
}

void TexturePaintWorkspaceHost::EnableSharedChromeForViewports(bool Enable) noexcept
{
    ViewportPane.ConfigureSharedChromeActive(Enable);
    if (!Enable)
    {
        ActiveChromeSheet = ChromeSheetKind::None;
        DeckFrame.DismissOverlays();
    }
}

bool TexturePaintWorkspaceHost::VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
{
    const std::string_view G = (Directive.Group != nullptr) ? std::string_view(Directive.Group->Key) : std::string_view{};
    const std::string_view T = (Directive.Tool != nullptr) ? std::string_view(Directive.Tool->Key) : std::string_view{};
    const auto* Sel = Session.InspectSelectedLayer();
    if (G == "retouch" || T == "line" || T == "stencil" || T == "move" || T == "curve" || T == "mirror")
    {
        return Sel != nullptr && !Sel->Locked && Sel->Category == PaintLayerCategory::Paint;
    }
    if (T == "delete") return Session.Layers.size() > 1u && Sel != nullptr && !Sel->Locked;
    if (T == "undo")   return Session.QueryUndoAvailable();
    if (T == "redo")   return Session.QueryRedoAvailable();
    if (T == "invert-mask")
    {
        return Sel != nullptr && !Sel->Locked && Sel->Mask.Attached;
    }
    if (T == "merge-down")
    {
        if (Sel == nullptr || Sel->Locked) return false;
        const int32_t Idx = static_cast<int32_t>(std::find_if(
            Session.Layers.begin(), Session.Layers.end(),
            [&](const PaintLayerEntry& L) { return L.Id == Session.SelectedLayerId; }) - Session.Layers.begin());
        return Idx > 0;
    }
    if (G == "layers" && T != "new-layer" && T != "fill-layer" && T != "material-layer" && T != "group")
    {
        return Sel != nullptr && !Sel->Locked;
    }
    if (G == "masks" && T != "edge-wear" && T != "dirt")
    {
        return Sel != nullptr && !Sel->Locked && Sel->Category != PaintLayerCategory::Folder;
    }
    return true;
}

void TexturePaintWorkspaceHost::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (!VerifyToolDeckSupport(Directive)) return;

    const std::string_view G = (Directive.Group != nullptr) ? std::string_view(Directive.Group->Key) : std::string_view{};
    const std::string_view T = (Directive.Tool != nullptr) ? std::string_view(Directive.Tool->Key) : std::string_view{};

    if (G == "paint")
    {
        if      (T == "brush")  Session.SelectTool(PaintToolCategory::Brush);
        else if (T == "eraser") Session.SelectTool(PaintToolCategory::Eraser);
        else if (T == "soften") Session.SelectTool(PaintToolCategory::Smudge);
        else if (T == "fill")   Session.SelectTool(PaintToolCategory::Fill);
        else if (T == "picker") Session.SelectTool(PaintToolCategory::Sample);
    }
    else if (G == "retouch")
    {
        if      (T == "smudge")  Session.SelectTool(PaintToolCategory::Smudge);
        else if (T == "clone")   Session.SelectTool(PaintToolCategory::Clone);
        else if (T == "blur")    Session.SelectTool(PaintToolCategory::Blur);
        else if (T == "sharpen") Session.SelectTool(PaintToolCategory::Sharpen);
    }
    else if (G == "tip")
    {
        if (T == "brush-studio") { ViewportPane.ConfigureBrushInspectorOpen(true); return; }
        else if (T == "round")     Session.AssignBrushTipShape(BrushTipShape::Round);
        else if (T == "chisel")    Session.AssignBrushTipShape(BrushTipShape::Chisel);
        else if (T == "chalk")     Session.AssignBrushTipShape(BrushTipShape::Chalk);
        else if (T == "splatter")  Session.AssignBrushTipShape(BrushTipShape::Splatter);
        else if (T == "sponge")    Session.AssignBrushTipShape(BrushTipShape::Sponge);
    }
    else if (G == "channels")
    {
        if      (T == "colour")    Session.AssignPaintChannel(PaintSurfaceChannel::Albedo,    Directive.ToggleOn);
        else if (T == "roughness") Session.AssignPaintChannel(PaintSurfaceChannel::Roughness, Directive.ToggleOn);
        else if (T == "metallic")  Session.AssignPaintChannel(PaintSurfaceChannel::Metalness, Directive.ToggleOn);
        else if (T == "height")    Session.AssignPaintChannel(PaintSurfaceChannel::Height,    Directive.ToggleOn);
    }
    else if (G == "project")
    {
        if (T == "mirror") { Session.Brush.MirrorAcrossU = Directive.ToggleOn; }
        else if (T == "stencil")  Session.SelectTool(PaintToolCategory::Stencil);
        else if (T == "decal")    Session.SelectTool(PaintToolCategory::Stamp);
        else if (T == "line")     Session.SelectTool(PaintToolCategory::Line);
        else if (T == "gradient")
        {
            const auto* Sel = Session.InspectSelectedLayer();
            if (Sel == nullptr || Sel->Category != PaintLayerCategory::Gradient)
            {
                Session.AddLayer(PaintLayerCategory::Gradient);
            }
            Session.SelectTool(PaintToolCategory::Gradient3D);
        }
        else if (T == "curve")    Session.SelectTool(PaintToolCategory::Curve3D);
        else if (T == "text")     Session.SelectTool(PaintToolCategory::Text);
        else if (T == "move")     Session.SelectTool(PaintToolCategory::Move);
    }
    else if (G == "masks")
    {
        if      (T == "curvature-mask") Session.ApplySmartMaskToSelectedLayer(PaintMaskGenerator::EdgeWear);
        else if (T == "occlusion-mask") Session.ApplySmartMaskToSelectedLayer(PaintMaskGenerator::CreviceDirt);
        else if (T == "top-dust")       Session.ApplySmartMaskToSelectedLayer(PaintMaskGenerator::TopDust);
        else if (T == "edge-wear")      Session.AddLayer(PaintLayerCategory::WearGen);
        else if (T == "dirt")           Session.AddLayer(PaintLayerCategory::WearGen);
        else if (T == "toggle-mask")    Session.ToggleOrCreateMaskOnSelectedLayer();
        else if (T == "invert-mask")
        {
            if (auto* Sel = Session.AccessSelectedLayer())
            {
                if (Sel->Mask.Attached)
                {
                    Session.PushUndoSnapshot();
                    Sel->Mask.Invert = !Sel->Mask.Invert;
                    Session.InspectorStatus = Sel->Mask.Invert ? "Mask inverted" : "Mask normal";
                    ++Session.ContentRevision;
                }
            }
        }
    }
    else if (G == "layers")
    {
        if      (T == "new-layer")      Session.AddLayer(PaintLayerCategory::Paint);
        else if (T == "fill-layer")     Session.AddLayer(PaintLayerCategory::Fill);
        else if (T == "material-layer") Session.AddLayer(PaintLayerCategory::Material);
        else if (T == "group")          Session.AddLayer(PaintLayerCategory::Folder);
        else if (T == "merge-down")     (void)Session.MergeDownSelectedLayer();
        else if (T == "duplicate")      Session.DuplicateSelectedLayer();
        else if (T == "delete")         Session.DeleteSelectedLayer();
        else if (T == "undo")           Session.ApplyUndo();
        else if (T == "redo")           Session.ApplyRedo();
    }

    if (G == "paint" || G == "retouch" || G == "tip" || (G == "project" && T != "mirror"))
    {
        Session.LineAnchorActive = false;
    }
}

void TexturePaintWorkspaceHost::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    if (std::string_view(Deck.QueryActiveWorkspace().Key) != "Paint")
    {
        return;
    }

    std::string Composite(PaintExclusiveToolKey(Session.ActiveTool));
    if (Session.ActiveTool == PaintToolCategory::Brush || Session.ActiveTool == PaintToolCategory::Eraser)
    {
        const auto TipKey = BrushTipToolKey(Session.Brush.TipShape);
        if (TipKey != "tip/custom")
        {
            Composite = TipKey;
        }
    }
    if (Composite != LastPushedExclusiveTool)
    {
        const std::size_t Slash = Composite.find('/');
        Deck.SelectActiveTool(Composite.substr(0u, Slash), Composite.substr(Slash + 1u));
        LastPushedExclusiveTool = Composite;
    }

    Deck.AssignToolToggle("channels", "colour",    Session.Brush.PaintChannels[static_cast<std::size_t>(PaintSurfaceChannel::Albedo)]);
    Deck.AssignToolToggle("channels", "roughness", Session.Brush.PaintChannels[static_cast<std::size_t>(PaintSurfaceChannel::Roughness)]);
    Deck.AssignToolToggle("channels", "metallic",  Session.Brush.PaintChannels[static_cast<std::size_t>(PaintSurfaceChannel::Metalness)]);
    Deck.AssignToolToggle("channels", "height",    Session.Brush.PaintChannels[static_cast<std::size_t>(PaintSurfaceChannel::Height)]);
    Deck.AssignToolToggle("project",  "mirror",    Session.Brush.MirrorAcrossU);

    if (LastSyncedDebugOrdinal != static_cast<int32_t>(Session.ActiveDebugViewOrdinal))
    {
        ToolShelfExternalReading Reading {};
        Reading.ActiveDebugOrdinal = static_cast<int32_t>(Session.ActiveDebugViewOrdinal);
        Deck.ApplyExternalReading(Reading);
        LastSyncedDebugOrdinal = static_cast<int32_t>(Session.ActiveDebugViewOrdinal);
    }
}

void TexturePaintWorkspaceHost::AssignToolDeckDebugOption(uint32_t OptionIndex)
{
    Session.ApplyToolDeckDebugView(OptionIndex);
}

void TexturePaintWorkspaceHost::RefreshPaintStudyEntries()
{
    if (CachedStudyEntryKey == Session.Study)
    {
        return;
    }
    CachedStudyEntryKey = Session.Study;
    const auto& Studies = TexturePaintSession::QueryStudyRegistry();
    std::vector<LevelSelectorEntry> Entries;
    Entries.reserve(Studies.size());
    uint32_t ActiveIdx = 0u;
    for (uint32_t I = 0u; I < Studies.size(); ++I)
    {
        if (Studies[I].Asset == Session.Study) ActiveIdx = I;
        LevelSelectorEntry E {};
        E.Title        = Studies[I].Label;
        E.Summary      = std::to_string(Studies[I].PartCount) + " parts · " + std::to_string(Studies[I].UvIslands) + " UV islands";
        E.Kind         = LevelSelectorKind::ProjectVariant;
        E.VariantIndex = I;
        E.Symbol       = "Box";
        Entries.push_back(std::move(E));
    }
    DeckFrame.ConfigureLevelEntries(std::move(Entries), ActiveIdx);
}

void TexturePaintWorkspaceHost::PopulateChromeContext(ViewportChromeContext& Context)
{
    RefreshPaintStudyEntries();
    const auto* Sel = Session.InspectSelectedLayer();
    uint32_t Visible = 0u;
    for (const auto& L : Session.Layers) { if (L.Visible) ++Visible; }

    char Summary[96] {};
    std::snprintf(Summary, sizeof(Summary), "%u px · %zu layers (%u visible)", Session.ResolutionPx, Session.Layers.size(), Visible);
    Context.LevelSummary       = Summary;
    Context.ShowPreviewTag     = true;
    Context.PreviewTagLabel    = Session.StatusBanner == "Vulkan GPU" ? "GPU" : "LOCAL";
    Context.ShowExecutionStrip = false;

    Context.ConstructEnabled       = true;
    Context.ConstructLabel         = "Document";
    Context.ConstructShortcutLabel = "";
    Context.FitEnabled             = true;

    const char* LayoutLabel = (Session.ViewportLayout == PaintViewportLayout::SplitView) ? "3D + 2D Split"
        : ((Session.ViewportLayout == PaintViewportLayout::TwoDOnly) ? "2D UV Atlas" : "3D Mesh");
    Context.ProjectionLabel   = LayoutLabel;
    Context.ProjectionSymbol  = "LayoutGrid";
    Context.ProjectionEnabled = true;
    Context.ProjectionOpen    = (ActiveChromeSheet == ChromeSheetKind::Layout);

    Context.SplitVisible = false;
    Context.DiagnosticsVisible = true;
    Context.DiagnosticsEnabled = (ActiveChromeSheet == ChromeSheetKind::Channels) ||
                                 Session.WireframeOverlay || Session.ViewChannelIndex != 0u;

    const auto& ChLabels = TexturePaintSession::QueryViewChannelLabels();
    Context.RenderVisible = true;
    Context.RenderLabel   = (Session.ViewChannelIndex == 23u) ? "Mask isolate"
        : ((Session.ViewChannelIndex < ChLabels.size()) ? ChLabels[Session.ViewChannelIndex] : "3D Mesh");
    Context.RenderActive  = (ActiveChromeSheet == ChromeSheetKind::Channels);

    Context.CategoryCaption  = (Sel != nullptr) ? "SELECTED LAYER · " + std::to_string(Session.CountPaintedChannels()) + " CHANNELS" : "NO LAYER SELECTED";
    Context.HeadingTitle     = (Sel != nullptr) ? Sel->Name : Session.DocumentName;
    Context.SelectionPresent = (Sel != nullptr);
}

void TexturePaintWorkspaceHost::OpenExclusiveChromeSheet(ChromeSheetKind Sheet) noexcept
{
    ActiveChromeSheet = (ActiveChromeSheet == Sheet) ? ChromeSheetKind::None : Sheet;
    DeckFrame.DismissOverlays();
}

void TexturePaintWorkspaceHost::HandleChromeResult(const ViewportChromeResult& Result)
{
    LastChromeResult = Result;
    if (Result.LevelsJustOpened)
    {
        ActiveChromeSheet = ChromeSheetKind::None;
    }
    if (Result.ConstructClicked)   OpenExclusiveChromeSheet(ChromeSheetKind::Document);
    if (Result.FitClicked)         { Session.ResetOrbitCamera(); Session.InspectorStatus = "Camera framed to study"; }
    if (Result.ProjectionClicked)  OpenExclusiveChromeSheet(ChromeSheetKind::Layout);
    if (Result.DiagnosticsClicked) OpenExclusiveChromeSheet(ChromeSheetKind::Channels);
    if (Result.RenderClicked)      OpenExclusiveChromeSheet(ChromeSheetKind::Channels);
}

void TexturePaintWorkspaceHost::PresentRow1Accessories(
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

    const Rectangle2D BrushRect { RightX - 104.0f, CapY, 104.0f, CapH };
    OutShieldBounds.push_back(BrushRect);
    if (TexturingAppearance::ConstructCapsuleButtonControl(
            Surface, BrushRect, "Brush Studio", Theme, { Cursor.X, Cursor.Y }, Pressed,
            ViewportPane.QueryBrushInspectorOpen(), false, ControlIcon::Count, 9.8f, -1.0f,
            OptionalTooltip::FromText("Open Brush Studio presets & dynamics.")))
    {
        ViewportPane.ConfigureBrushInspectorOpen(!ViewportPane.QueryBrushInspectorOpen());
    }
    RightX = BrushRect.X - 6.0f;

    const Rectangle2D ResRect { RightX - 84.0f, CapY, 84.0f, CapH };
    OutShieldBounds.push_back(ResRect);
    char ResLabel[24] {};
    std::snprintf(ResLabel, sizeof(ResLabel), "%u px", Session.ResolutionPx);
    if (TexturingAppearance::ConstructCapsuleButtonControl(
            Surface, ResRect, ResLabel, Theme, { Cursor.X, Cursor.Y }, Pressed,
            false, false, ControlIcon::Count, 9.8f, -1.0f,
            OptionalTooltip::FromText("Cycle document texture resolution.")))
    {
        static constexpr uint32_t Steps[4] = { 512u, 1024u, 2048u, 4096u };
        uint32_t Next = 1024u;
        for (uint32_t I = 0u; I < 4u; ++I)
        {
            if (Session.ResolutionPx == Steps[I]) { Next = Steps[(I + 1u) % 4u]; break; }
        }
        Session.AssignResolution(Next);
    }
    RightX = ResRect.X - 6.0f;

    const Rectangle2D SaveRect { RightX - 62.0f, CapY, 62.0f, CapH };
    OutShieldBounds.push_back(SaveRect);
    if (TexturingAppearance::ConstructCapsuleButtonControl(
            Surface, SaveRect, "Save", Theme, { Cursor.X, Cursor.Y }, Pressed,
            false, false, ControlIcon::Count, 9.8f, -1.0f,
            OptionalTooltip::FromText("Persist paint document state locally.")))
    {
        Session.StatusBanner   = "Saved locally";
        Session.InspectorStatus = "Saved locally";
    }
}

void TexturePaintWorkspaceHost::PresentChromeOverlays(
    PixelSpace&                OverlaySurface,
    Rectangle2D                PaneBounds,
    const PaneInputReading&    Input,
    std::vector<Rectangle2D>&  OutShieldBounds)
{
    if (ActiveChromeSheet == ChromeSheetKind::None)
    {
        return;
    }
    if (Input.EscapePressed)
    {
        ActiveChromeSheet = ChromeSheetKind::None;
        return;
    }

    const ControlPointer Ptr = Input.PrimaryPointer;
    auto ClampSheet = [&](Rectangle2D Sheet)
    {
        if (Sheet.Right() > PaneBounds.Right() - 6.0f)
        {
            Sheet.X = std::max(6.0f, PaneBounds.Right() - 6.0f - Sheet.Width);
        }
        if (Sheet.Bottom() > PaneBounds.Bottom() - 6.0f)
        {
            Sheet.Y = std::max(6.0f, PaneBounds.Bottom() - 6.0f - Sheet.Height);
        }
        return Sheet;
    };
    auto DismissOnOutsidePress = [&](Rectangle2D Sheet, Rectangle2D Anchor)
    {
        if (Ptr.Pressed && !Sheet.Contains({ Ptr.X, Ptr.Y }) && !Anchor.Contains({ Ptr.X, Ptr.Y }))
        {
            ActiveChromeSheet = ChromeSheetKind::None;
        }
    };

    if (ActiveChromeSheet == ChromeSheetKind::Document)
    {
        struct Action { const char* Label; const char* Hint; ControlIcon Icon; uint32_t Op; uint32_t Value; };
        static constexpr std::array<Action, 10u> Actions {{
            { "DOCUMENT", "", ControlIcon::Count, 0u, 0u },
            { "New paint document", "", ControlIcon::CircleCheck, 1u, 0u },
            { "Resolution: 512 px", "", ControlIcon::Count, 2u, 512u },
            { "Resolution: 1024 px", "", ControlIcon::Count, 2u, 1024u },
            { "Resolution: 2048 px", "", ControlIcon::Count, 2u, 2048u },
            { "Resolution: 4096 px", "", ControlIcon::Count, 2u, 4096u },
            { "STUDY MESH", "", ControlIcon::Count, 0u, 0u },
            { "Utah Teapot", "", ControlIcon::CubeShape, 3u, 0u },
            { "Shader Ball", "", ControlIcon::CircleCheck, 3u, 1u },
            { "Chamfer Box", "", ControlIcon::CubeShape, 3u, 2u },
        }};
        std::vector<DropdownDirectiveEntry> Entries;
        Entries.reserve(Actions.size());
        for (const auto& A : Actions)
        {
            DropdownDirectiveEntry E {};
            E.Label = A.Label; E.ShortcutHint = A.Hint; E.LeadingIcon = A.Icon;
            if (A.Op == 0u) E.SectionCaption = true;
            if (A.Op == 2u) E.Selected = (Session.ResolutionPx == A.Value);
            if (A.Op == 3u) E.Selected = (static_cast<uint32_t>(Session.Study) == A.Value);
            Entries.push_back(E);
        }
        constexpr float SheetW = 228.0f;
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { LastChromeResult.ConstructButtonBounds.X, LastChromeResult.ConstructButtonBounds.Bottom() + 6.0f }, SheetW, Entries);
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        int32_t Chosen = -1;
        if (DropdownSelector::ConstructDirectiveSheet(OverlaySurface, Sheet, Entries, Ptr, Chosen).Clicked &&
            Chosen >= 0 && Chosen < static_cast<int32_t>(Actions.size()))
        {
            const auto& A = Actions[static_cast<std::size_t>(Chosen)];
            if (A.Op == 1u) { Session.ResetDefaults(); CachedStudyEntryKey = PaintStudyAsset::Count; }
            if (A.Op == 2u) { Session.AssignResolution(A.Value); }
            if (A.Op == 3u) { Session.SelectStudy(static_cast<PaintStudyAsset>(A.Value)); CachedStudyEntryKey = PaintStudyAsset::Count; }
            ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, LastChromeResult.ConstructButtonBounds);
    }
    else if (ActiveChromeSheet == ChromeSheetKind::Layout)
    {
        static constexpr std::array<const char*, 3u> Options {{ "3D Mesh", "3D + 2D Split", "2D UV Atlas" }};
        const uint32_t Current = static_cast<uint32_t>(Session.ViewportLayout);
        uint32_t Chosen = Current;
        Rectangle2D Sheet = DropdownSelector::QuerySheetBounds(
            OverlaySurface, LastChromeResult.ProjectionButtonBounds, Options.data(), static_cast<uint32_t>(Options.size()));
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        if (DropdownSelector::ConstructOptionSheet(
                OverlaySurface, Sheet, Options.data(), static_cast<uint32_t>(Options.size()), Current, Ptr, Chosen).Clicked &&
            Chosen < Options.size())
        {
            Session.ViewportLayout = static_cast<PaintViewportLayout>(Chosen);
            ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, LastChromeResult.ProjectionButtonBounds);
    }
    else if (ActiveChromeSheet == ChromeSheetKind::Channels)
    {
        static constexpr std::array<const char*, 8u> Options {{
            "Lit PBR (Final)", "Albedo", "Roughness", "Metalness", "Height", "Mask isolate", "Wireframe overlay", "Normal map" }};
        uint32_t Current = 0u;
        if (Session.ViewChannelIndex == 23u) Current = 5u;
        else if (Session.ViewChannelIndex >= 1u && Session.ViewChannelIndex <= 4u) Current = Session.ViewChannelIndex;
        else if (Session.ViewChannelIndex == 5u) Current = 7u;
        else if (Session.WireframeOverlay) Current = 6u;
        uint32_t Chosen = Current;
        Rectangle2D Anchor = LastChromeResult.RenderButtonBounds;
        Anchor.X = std::max(8.0f, Anchor.Right() - 190.0f);
        Anchor.Width = 190.0f;
        Rectangle2D Sheet = DropdownSelector::QuerySheetBounds(
            OverlaySurface, Anchor, Options.data(), static_cast<uint32_t>(Options.size()));
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        if (DropdownSelector::ConstructOptionSheet(
                OverlaySurface, Sheet, Options.data(), static_cast<uint32_t>(Options.size()), Current, Ptr, Chosen).Clicked &&
            Chosen < Options.size())
        {
            if (Chosen <= 6u)
            {
                Session.ApplyToolDeckDebugView(Chosen);
            }
            else
            {
                Session.ViewChannelIndex = 5u;
                Session.ActiveDebugViewOrdinal = 0u;
                Session.WireframeOverlay = false;
            }
            ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, LastChromeResult.RenderButtonBounds);
    }
}

bool TexturePaintWorkspaceHost::PresentSharedCentreShell(
    const Components::CentralViewportRegionReading& CentralRegion,
    float                                           HostUiScale,
    double                                          DeltaTimeSeconds,
    bool                                            ExternalBlocking)
{
    if (!ExternalBlocking && !DeckFrame.QueryAnyOverlayOpen() &&
        ImGui::GetCurrentContext() != nullptr && !ImGui::GetIO().WantTextInput &&
        ImGui::IsKeyPressed(ImGuiKey_F3, false))
    {
        OpenExclusiveChromeSheet(ChromeSheetKind::Channels);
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
