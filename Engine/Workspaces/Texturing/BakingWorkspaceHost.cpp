/*============================================================================================================================================
                                                           BAKINGWORKSPACEHOST.CPP
============================================================================================================================================*/
// 🧩 Implementation of BakingWorkspaceHost 3-column studio dock (Bake Targets | Baking Viewport | Baker Parameters).

#include "Engine/Workspaces/Texturing/BakingWorkspaceHost.h"
#include "Engine/Components/Controls/DropdownSelector.h"
#include "Engine/Workspaces/Texturing/TexturingPaneAppearance.h"
#include <imgui.h>
#include <cstdio>

namespace Frontier::Workspaces
{

BakingWorkspaceHost::BakingWorkspaceHost()
{
    TargetsPane.AttachSession(&Session);
    ViewportPane.AttachSession(&Session);
    InspectorPane.AttachSession(&Session);

    ViewportPane.ConfigureShortcutConsumedQuery([this]() { return DeckFrame.QueryShortcutConsumed(); });

    DeckFrame.ConfigureActiveHost(ToolDeckHostSurface::Baking);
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
            const auto& Studies = BakingWorkspaceSession::QueryStudyRegistry();
            if (Entry.VariantIndex < Studies.size())
            {
                Session.SelectStudy(Studies[Entry.VariantIndex].Study);
                ViewportPane.InvalidateCachedFrames();
                CachedStudyEntryKey = BakerStudyShape::Count;
            }
        });
}

void BakingWorkspaceHost::ConfigureLaunchPolicy(const Configuration::EngineConfiguration& Config) noexcept
{
    ActiveEngineConfig = Config;
}

void BakingWorkspaceHost::AttachVulkanDevice(
    GeometricRaster::VulkanInterchange* ExternalDevice,
    const std::filesystem::path&        ShaderDirectory)
{
    Session.AttachExternalVulkanDevice(ExternalDevice, ShaderDirectory);
    ViewportPane.InvalidateCachedFrames();
}

void BakingWorkspaceHost::AttachContentBrowserPanel(ContentBrowserPanel* TargetPanel)
{
    BoundBrowserPanel = TargetPanel;
}

#if FRONTIER_EDITOR_ENABLED
void BakingWorkspaceHost::AttachContentBrowser(Editor::Explorer::ContentBrowser* TargetBrowser)
{
    BoundBrowser = TargetBrowser;
    AttachContentBrowserPanel(TargetBrowser != nullptr ? &TargetBrowser->AccessPanel() : nullptr);
}
#endif

void BakingWorkspaceHost::RegisterDockPanes(Components::HeadlessWorkspaceDockContainer& DockContainer)
{
    using Components::DockPlacementDirection;
    using Components::PaneDirectiveMask;
    using Components::WorkspaceDockPaneDescriptor;

    RegisteredTabCount = 0u;

    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "Bake Map Targets",
        DockPlacementDirection::SplitLeft,
        0.22f,
        PaneDirectiveMask::StandardPaneDirectives,
        [this]() { TargetsPane.PresentInImGuiPane(1.0 / 60.0, 1.0f); },
    });

    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "Baking",
        DockPlacementDirection::CenterTabGroup,
        0.53f,
        PaneDirectiveMask::CentralViewportDirectives,
        [this]() { ViewportPane.PresentInImGuiPane(1.0 / 60.0, 1.0f); },
    });
    ++RegisteredTabCount;

    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "Baker Parameters",
        DockPlacementDirection::SplitRight,
        0.25f,
        PaneDirectiveMask::StandardPaneDirectives,
        [this]() { InspectorPane.PresentInImGuiPane(1.0 / 60.0, 1.0f); },
    });
}

bool BakingWorkspaceHost::IntakeExternalFileDrop(
    const std::string& DropFilePath,
    bool               ImportAsHighPoly,
    std::string&       OutDiagnostic)
{
    const bool Loaded = Session.LoadCustomStudyAsset(std::filesystem::path(DropFilePath), ImportAsHighPoly, &OutDiagnostic);
    if (Loaded)
    {
        ViewportPane.InvalidateCachedFrames();
    }
    return Loaded;
}


//------------------------------------------------------------------------------------------------------------------------
//                                           SHARED TOOLDECK BRIDGE (M4)
//------------------------------------------------------------------------------------------------------------------------

namespace
{
[[nodiscard]] BakerTargetId MapBakeToolToTarget(std::string_view GroupKey, std::string_view ToolKey) noexcept
{
    if (GroupKey == "masks")
    {
        if (ToolKey == "occlusion")  return BakerTargetId::AmbientOcclusion;
        if (ToolKey == "curvature")  return BakerTargetId::Curvature;
        if (ToolKey == "cavity")     return BakerTargetId::Concavity;
        if (ToolKey == "convexity")  return BakerTargetId::Convexity;
        if (ToolKey == "edge-wear")  return BakerTargetId::SecondaryAo;
        if (ToolKey == "dirt")       return BakerTargetId::Concavity;
        if (ToolKey == "dust")       return BakerTargetId::TopDownDust;
        if (ToolKey == "thickness")  return BakerTargetId::Thickness;
        if (ToolKey == "bevel-mask") return BakerTargetId::BevelNormal;
    }
    if (GroupKey == "geometry")
    {
        if (ToolKey == "tangent-normal") return BakerTargetId::TangentNormal;
        if (ToolKey == "world-normal")   return BakerTargetId::WorldNormal;
        if (ToolKey == "model-normal")   return BakerTargetId::ModelSpaceNormal;
        if (ToolKey == "bent-normal")    return BakerTargetId::BentNormal;
        if (ToolKey == "height")         return BakerTargetId::HeightDisplacement;
        if (ToolKey == "position")       return BakerTargetId::WorldPosition;
        if (ToolKey == "uv-island")      return BakerTargetId::UvIslandId;
        if (ToolKey == "part-id")        return BakerTargetId::PartMaterialId;
        if (ToolKey == "wireframe")      return BakerTargetId::UvWireframe;
        if (ToolKey == "volume-sdf")     return BakerTargetId::VolumeSdf;
    }
    return BakerTargetId::Count;
}

[[nodiscard]] const char* QueryBakeTargetToolKey(BakerTargetId Target) noexcept
{
    switch (Target)
    {
        case BakerTargetId::AmbientOcclusion:  return "occlusion";
        case BakerTargetId::Curvature:         return "curvature";
        case BakerTargetId::Concavity:         return "cavity";
        case BakerTargetId::Convexity:         return "convexity";
        case BakerTargetId::SecondaryAo:       return "edge-wear";
        case BakerTargetId::TopDownDust:       return "dust";
        case BakerTargetId::Thickness:         return "thickness";
        case BakerTargetId::BevelNormal:       return "bevel-mask";
        case BakerTargetId::TangentNormal:     return "tangent-normal";
        case BakerTargetId::WorldNormal:       return "world-normal";
        case BakerTargetId::ModelSpaceNormal:  return "model-normal";
        case BakerTargetId::BentNormal:        return "bent-normal";
        case BakerTargetId::HeightDisplacement: return "height";
        case BakerTargetId::WorldPosition:     return "position";
        case BakerTargetId::UvIslandId:        return "uv-island";
        case BakerTargetId::PartMaterialId:    return "part-id";
        case BakerTargetId::UvWireframe:       return "wireframe";
        case BakerTargetId::VolumeSdf:         return "volume-sdf";
        default:                               return "";
    }
}
} // namespace

void BakingWorkspaceHost::ConfigureToolDeckWorkspaceSwitchSink(ToolDeckViewportFrame::WorkspaceSwitchSink Sink)
{
    DeckFrame.ConfigureWorkspaceSwitchSink(std::move(Sink));
}

void BakingWorkspaceHost::ConfigureProjectReturnSink(ToolDeckViewportFrame::ProjectReturnSink Sink)
{
    DeckFrame.ConfigureProjectReturnSink(std::move(Sink));
}

void BakingWorkspaceHost::EnableSharedChromeForViewports(bool Enable) noexcept
{
    ViewportPane.ConfigureSharedChromeActive(Enable);
    if (!Enable)
    {
        ActiveChromeSheet = ChromeSheetKind::None;
        DeckFrame.DismissOverlays();
    }
}

bool BakingWorkspaceHost::VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
{
    if (Directive.Group == nullptr || Directive.Tool == nullptr)
    {
        return false;
    }
    const std::string_view G = Directive.Group->Key;
    const std::string_view T = Directive.Tool->Key;
    if (T == "stop")
    {
        return Session.BakingActive && !Session.CancelRequested;
    }
    if (Session.BakingActive)
    {
        return false;
    }
    if (G == "run")
    {
        if (T == "bake-selected")
        {
            return Session.SelectedTargets[static_cast<std::size_t>(Session.InspectedTarget)];
        }
        return Session.CountSelectedTargets() > 0u;
    }
    if (T == "send-to-paint")
    {
        return Session.SurfaceBaked && (
            Session.QueryTargetReady(BakerTargetId::AmbientOcclusion) ||
            Session.QueryTargetReady(BakerTargetId::Curvature) ||
            Session.QueryTargetReady(BakerTargetId::TangentNormal));
    }
    if (T == "export")
    {
        return (Session.ExportEncoding == BakeExportEncoding::VolumeFvol) ? Session.VolumeSdfBaked : Session.SurfaceBaked;
    }
    if (T == "solo-channel")
    {
        return Session.SurfaceBaked;
    }
    return true;
}

void BakingWorkspaceHost::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (!VerifyToolDeckSupport(Directive)) return;

    if (Directive.Group == nullptr || Directive.Tool == nullptr)
    {
        return;
    }
    const std::string_view G = Directive.Group->Key;
    const std::string_view T = Directive.Tool->Key;

    if (G == "masks" || G == "geometry")
    {
        const BakerTargetId Target = MapBakeToolToTarget(G, T);
        if (Target != BakerTargetId::Count && !Session.BakingActive)
        {
            Session.SelectedTargets[static_cast<std::size_t>(Target)] = Directive.ToggleOn;
        }
        return;
    }

    if (G == "source")
    {
        if (Session.BakingActive) return;
        if      (T == "high-to-low") { (void)Session.ResyncStudyPairToGpu(); ViewportPane.InvalidateCachedFrames(); }
        else if (T == "cage")        { Session.ShowCageOverlay = Directive.ToggleOn; }
        else if (T == "fit-cage")    { Session.AutoFitCageOffsets(); }
        else if (T == "ray-distance"){ Session.CycleRayDistance(); }
        else if (T == "high-wire")   { Session.ShowHighWireOverlay = Directive.ToggleOn; }
        return;
    }

    if (G == "output")
    {
        if (Session.BakingActive) return;
        if (T == "resolution")
        {
            static constexpr uint32_t Steps[4] = { 256u, 512u, 1024u, 2048u };
            uint32_t Next = 512u;
            for (uint32_t I = 0u; I < 4u; ++I)
            {
                if (Session.TargetResolutionPx == Steps[I]) { Next = Steps[(I + 1u) % 4u]; break; }
            }
            Session.AssignResolution(Next);
        }
        else if (T == "padding")
        {
            Session.CycleEdgePadding();
        }
        else if (T == "format")
        {
            Session.ExportEncoding = (Session.ExportEncoding == BakeExportEncoding::PngMap)
                ? BakeExportEncoding::VolumeFvol : BakeExportEncoding::PngMap;
            if (Session.ExportEncoding == BakeExportEncoding::VolumeFvol)
            {
                Session.InspectTarget(BakerTargetId::VolumeSdf);
            }
        }
        else if (T == "export")
        {
            if (Session.ExportEncoding == BakeExportEncoding::VolumeFvol) (void)Session.ExportVolumeSdfFvol();
            else                                                          (void)Session.ExportInspectedTargetPng();
        }
        else if (T == "send-to-paint")
        {
            Session.SendBakedTargetsToPaint();
        }
        return;
    }

    if (G == "run")
    {
        if (T == "stop")
        {
            Session.RequestBakeCancel();
        }
        else if (T == "bake-selected" || T == "bake-all")
        {
            if (Session.BakingActive) return;
            if (T == "bake-selected")
            {
                for (std::size_t I = 0u; I < BakingWorkspaceSession::TargetCount; ++I)
                {
                    Session.SelectedTargets[I] = (static_cast<BakerTargetId>(I) == Session.InspectedTarget);
                }
            }
            Session.ExecuteBakeSimulation();
        }
        return;
    }

    if (G == "inspect")
    {
        if (T == "compare")
        {
            Session.CompareReferenceBaked = Directive.ToggleOn;
            Session.ViewportLayout = Session.CompareReferenceBaked
                ? BakerViewportLayout::SplitView : BakerViewportLayout::ThreeDOnly;
        }
        else if (T == "histogram")
        {
            Session.ShowHistogramOverlay = Directive.ToggleOn;
        }
        else if (T == "solo-channel")
        {
            for (uint32_t Step = 1u; Step <= 17u; ++Step)
            {
                const uint32_t Cur  = static_cast<uint32_t>(Session.InspectedTarget);
                const uint32_t Next = ((std::max(1u, Cur) - 1u + Step) % 17u) + 1u;
                if (Session.QueryTargetReady(static_cast<BakerTargetId>(Next)))
                {
                    Session.InspectTarget(static_cast<BakerTargetId>(Next));
                    break;
                }
            }
        }
        return;
    }
}

void BakingWorkspaceHost::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    if (std::string_view(Deck.QueryActiveWorkspace().Key) != "Bake")
    {
        return;
    }

    Deck.AssignToolToggle("masks", "occlusion",  Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::AmbientOcclusion)]);
    Deck.AssignToolToggle("masks", "curvature",  Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::Curvature)]);
    Deck.AssignToolToggle("masks", "cavity",     Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::Concavity)]);
    Deck.AssignToolToggle("masks", "convexity",  Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::Convexity)]);
    Deck.AssignToolToggle("masks", "edge-wear",  Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::SecondaryAo)]);
    Deck.AssignToolToggle("masks", "dirt",       Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::Concavity)]);
    Deck.AssignToolToggle("masks", "dust",       Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::TopDownDust)]);
    Deck.AssignToolToggle("masks", "thickness",  Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::Thickness)]);
    Deck.AssignToolToggle("masks", "bevel-mask", Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::BevelNormal)]);

    static constexpr BakerTargetId GeoTargets[10] = {
        BakerTargetId::TangentNormal, BakerTargetId::WorldNormal, BakerTargetId::ModelSpaceNormal,
        BakerTargetId::BentNormal, BakerTargetId::HeightDisplacement, BakerTargetId::WorldPosition,
        BakerTargetId::UvIslandId, BakerTargetId::PartMaterialId, BakerTargetId::UvWireframe,
        BakerTargetId::VolumeSdf };
    for (BakerTargetId Id : GeoTargets)
    {
        Deck.AssignToolToggle("geometry", QueryBakeTargetToolKey(Id), Session.SelectedTargets[static_cast<std::size_t>(Id)]);
    }

    Deck.AssignToolToggle("source",  "cage",      Session.ShowCageOverlay);
    Deck.AssignToolToggle("source",  "high-wire", Session.ShowHighWireOverlay);
    Deck.AssignToolToggle("inspect", "compare",   Session.CompareReferenceBaked);
    Deck.AssignToolToggle("inspect", "histogram", Session.ShowHistogramOverlay);

    if (LastSyncedDebugOrdinal != static_cast<int32_t>(Session.ActiveDebugViewOrdinal))
    {
        ToolShelfExternalReading Reading {};
        Reading.ActiveDebugOrdinal = static_cast<int32_t>(Session.ActiveDebugViewOrdinal);
        Deck.ApplyExternalReading(Reading);
        LastSyncedDebugOrdinal = static_cast<int32_t>(Session.ActiveDebugViewOrdinal);
    }
}

void BakingWorkspaceHost::AssignToolDeckDebugOption(uint32_t OptionIndex)
{
    Session.ApplyToolDeckDebugView(OptionIndex);
    ViewportPane.InvalidateCachedFrames();
}

void BakingWorkspaceHost::RefreshBakeStudyEntries()
{
    if (CachedStudyEntryKey == Session.Study && CachedLowLabelKey == Session.CustomLowAssetLabel)
    {
        return;
    }
    CachedStudyEntryKey = Session.Study;
    CachedLowLabelKey   = Session.CustomLowAssetLabel;
    const auto& Studies = BakingWorkspaceSession::QueryStudyRegistry();
    std::vector<LevelSelectorEntry> Entries;
    Entries.reserve(Studies.size());
    uint32_t ActiveIdx = 0u;
    for (uint32_t I = 0u; I < Studies.size(); ++I)
    {
        if (Studies[I].Study == Session.Study) ActiveIdx = I;
        LevelSelectorEntry E {};
        E.Title        = Studies[I].Label;
        E.Summary      = "High-poly to low-poly pair";
        E.Kind         = LevelSelectorKind::ProjectVariant;
        E.VariantIndex = I;
        E.Symbol       = "Box";
        Entries.push_back(std::move(E));
    }
    DeckFrame.ConfigureLevelEntries(std::move(Entries), ActiveIdx);
}

void BakingWorkspaceHost::PopulateChromeContext(ViewportChromeContext& Context)
{
    RefreshBakeStudyEntries();
    const auto& Study = Session.QueryActiveStudyDescriptor();
    const std::size_t SelectedCount = Session.CountSelectedTargets();

    char Summary[128] {};
    if (Session.BakingActive)
    {
        std::snprintf(Summary, sizeof(Summary), "%.0f%% · %s", Session.BakeProgress * 100.0f, Session.DeviceIndicatorText.c_str());
    }
    else
    {
        std::snprintf(Summary, sizeof(Summary), "%u px · %zu targets · %u low tris", Session.TargetResolutionPx, SelectedCount, Session.QueryActiveLowTriangles());
    }
    Context.LevelSummary       = Summary;
    Context.ShowPreviewTag     = true;
    Context.PreviewTagLabel    = Session.BakingActive ? "BAKING" : (Session.SurfaceBaked ? "BAKED" : "GPU");
    Context.ShowExecutionStrip = false;

    Context.ConstructEnabled       = !Session.BakingActive;
    Context.ConstructLabel         = "Presets";
    Context.ConstructShortcutLabel = "";
    Context.FitEnabled             = true;

    const char* LayoutLabel = (Session.ViewportLayout == BakerViewportLayout::SplitView) ? "3D + 2D Split"
        : ((Session.ViewportLayout == BakerViewportLayout::TwoDOnly) ? "2D Map" : "3D Preview");
    Context.ProjectionLabel   = LayoutLabel;
    Context.ProjectionSymbol  = "LayoutGrid";
    Context.ProjectionEnabled = true;
    Context.ProjectionOpen    = (ActiveChromeSheet == ChromeSheetKind::Layout);

    Context.SplitVisible = false;
    Context.DiagnosticsVisible = true;
    Context.DiagnosticsEnabled = (ActiveChromeSheet == ChromeSheetKind::Output) ||
                                 Session.ShowCageOverlay || Session.ShowHighWireOverlay || Session.ActiveDebugViewOrdinal != 0u;

    char OutLabel[32] {};
    std::snprintf(OutLabel, sizeof(OutLabel), "%u px · %s", Session.TargetResolutionPx,
                  Session.ExportEncoding == BakeExportEncoding::VolumeFvol ? "FVOL" : "PNG");
    Context.RenderVisible = true;
    Context.RenderLabel   = OutLabel;
    Context.RenderActive  = (ActiveChromeSheet == ChromeSheetKind::Output);

    const auto& TargetDesc = BakingWorkspaceSession::QueryTargetDescriptor(Session.InspectedTarget);
    char Caption[160] {};
    std::snprintf(Caption, sizeof(Caption), "%s · %s", Study.Label, Session.ProgressStatus.c_str());
    Context.CategoryCaption  = Caption;
    Context.HeadingTitle     = TargetDesc.Label;
    Context.SelectionPresent = true;
}

void BakingWorkspaceHost::OpenExclusiveChromeSheet(ChromeSheetKind Sheet) noexcept
{
    ActiveChromeSheet = (ActiveChromeSheet == Sheet) ? ChromeSheetKind::None : Sheet;
    DeckFrame.DismissOverlays();
}

void BakingWorkspaceHost::HandleChromeResult(const ViewportChromeResult& Result)
{
    LastChromeResult = Result;
    if (Result.LevelsJustOpened)
    {
        ActiveChromeSheet = ChromeSheetKind::None;
    }
    if (Result.ConstructClicked)   OpenExclusiveChromeSheet(ChromeSheetKind::Presets);
    if (Result.FitClicked)         { Session.ResetOrbitCamera(); ViewportPane.InvalidateCachedFrames(); }
    if (Result.ProjectionClicked)  OpenExclusiveChromeSheet(ChromeSheetKind::Layout);
    if (Result.DiagnosticsClicked) OpenExclusiveChromeSheet(ChromeSheetKind::Output);
    if (Result.RenderClicked)      OpenExclusiveChromeSheet(ChromeSheetKind::Output);
}

void BakingWorkspaceHost::PresentRow1Accessories(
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

    char RunLabel[32] {};
    if (Session.BakingActive)
    {
        std::snprintf(RunLabel, sizeof(RunLabel), Session.CancelRequested ? "Stopping..." : "Stop %.0f%%", Session.BakeProgress * 100.0f);
    }
    else
    {
        std::snprintf(RunLabel, sizeof(RunLabel), "Bake %zu", Session.CountSelectedTargets());
    }
    const Rectangle2D RunRect { RightX - 108.0f, CapY, 108.0f, CapH };
    OutShieldBounds.push_back(RunRect);
    if (TexturingAppearance::ConstructCapsuleButtonControl(
            Surface, RunRect, RunLabel, Theme, { Cursor.X, Cursor.Y }, Pressed,
            Session.BakingActive, !Session.BakingActive, ControlIcon::Count, 9.8f, -1.0f,
            OptionalTooltip::FromText(Session.BakingActive ? "Request cooperative bake stop after current slice." : "Start cooperative GPU bake (Ctrl+B).")))
    {
        if (Session.BakingActive) Session.RequestBakeCancel();
        else                      Session.ExecuteBakeSimulation();
    }
    RightX = RunRect.X - 6.0f;

    const Rectangle2D SendRect { RightX - 112.0f, CapY, 112.0f, CapH };
    OutShieldBounds.push_back(SendRect);
    if (TexturingAppearance::ConstructCapsuleButtonControl(
            Surface, SendRect, "Send to Paint", Theme, { Cursor.X, Cursor.Y }, Pressed,
            Session.BridgedToPaint, false, ControlIcon::Count, 9.8f, -1.0f,
            OptionalTooltip::FromText("Transfer baked AO / curvature / normals into Texture Paint.")))
    {
        Session.SendBakedTargetsToPaint();
    }
}

void BakingWorkspaceHost::PresentChromeOverlays(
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

    if (ActiveChromeSheet == ChromeSheetKind::Presets)
    {
        static constexpr std::array<const char*, 4u> PresetLabels {{ "PBR Standard", "PBR + Volume SDF", "Normals Only", "Select All 18 Targets" }};
        std::array<DropdownDirectiveEntry, 5u> Entries {};
        Entries[0].Label = "BAKE PRESETS";
        Entries[0].SectionCaption = true;
        for (uint32_t I = 0u; I < 4u; ++I)
        {
            Entries[I + 1u].Label    = PresetLabels[I];
            Entries[I + 1u].Selected = Session.QueryPresetMatched(static_cast<BakerQuickPreset>(I));
        }
        constexpr float SheetW = 224.0f;
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { LastChromeResult.ConstructButtonBounds.X, LastChromeResult.ConstructButtonBounds.Bottom() + 6.0f },
            SheetW, Entries);
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        int32_t Chosen = -1;
        if (DropdownSelector::ConstructDirectiveSheet(OverlaySurface, Sheet, Entries, Ptr, Chosen).Clicked &&
            Chosen >= 1 && Chosen <= 4 && !Session.BakingActive)
        {
            Session.ApplyQuickPreset(static_cast<BakerQuickPreset>(Chosen - 1));
            ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, LastChromeResult.ConstructButtonBounds);
    }
    else if (ActiveChromeSheet == ChromeSheetKind::Layout)
    {
        static constexpr std::array<const char*, 3u> Options {{ "3D Preview", "3D + 2D Split", "2D Map" }};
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
            Session.ViewportLayout = static_cast<BakerViewportLayout>(Chosen);
            Session.CompareReferenceBaked = (Chosen == 1u);
            ViewportPane.InvalidateCachedFrames();
            ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, LastChromeResult.ProjectionButtonBounds);
    }
    else if (ActiveChromeSheet == ChromeSheetKind::Output)
    {
        std::array<DropdownDirectiveEntry, 11u> Entries {};
        Entries[0].Label = "OUTPUT & DIAGNOSTICS";
        Entries[0].SectionCaption = true;
        const char* Labels[7] = { "Resolution 256 px", "Resolution 512 px", "Resolution 1024 px", "Resolution 2048 px",
                                  "Export encoding: Volume .fvol", "Cage overlay", "High-poly wireframe" };
        for (uint32_t I = 0u; I < 4u; ++I)
        {
            Entries[I + 1u].Label    = Labels[I];
            Entries[I + 1u].Selected = (Session.TargetResolutionPx == (256u << I));
        }
        Entries[5].Label = Labels[4]; Entries[5].Selected = (Session.ExportEncoding == BakeExportEncoding::VolumeFvol); Entries[5].DividerAbove = true;
        Entries[6].Label = Labels[5]; Entries[6].Selected = Session.ShowCageOverlay;
        Entries[7].Label = Labels[6]; Entries[7].Selected = Session.ShowHighWireOverlay;
        Entries[8].Label = "Auto-fit cage offsets"; Entries[8].DividerAbove = true;
        Entries[9].Label = "Cycle AO max ray distance";
        Entries[10].Label = "Cycle UV edge padding";

        constexpr float SheetW = 236.0f;
        const float AnchorX = std::min(LastChromeResult.RenderButtonBounds.Right() - SheetW, PaneBounds.Right() - SheetW - 8.0f);
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { std::max(8.0f, AnchorX), LastChromeResult.RenderButtonBounds.Bottom() + 6.0f },
            SheetW, Entries);
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        int32_t Chosen = -1;
        if (DropdownSelector::ConstructDirectiveSheet(OverlaySurface, Sheet, Entries, Ptr, Chosen).Clicked)
        {
            if (Session.BakingActive) return;
            if (Chosen >= 1 && Chosen <= 4) Session.AssignResolution(256u << (Chosen - 1));
            else if (Chosen == 6) Session.ShowCageOverlay = !Session.ShowCageOverlay;
            else if (Chosen == 7) Session.ShowHighWireOverlay = !Session.ShowHighWireOverlay;
            else if (Chosen == 8) Session.AutoFitCageOffsets();
            else if (Chosen == 9) Session.CycleRayDistance();
            else if (Chosen == 10) Session.CycleEdgePadding();
            if (Chosen == 5)
            {
                Session.ExportEncoding = (Session.ExportEncoding == BakeExportEncoding::PngMap)
                    ? BakeExportEncoding::VolumeFvol : BakeExportEncoding::PngMap;
            }
            ViewportPane.InvalidateCachedFrames();
        }
        DismissOnOutsidePress(Sheet, LastChromeResult.RenderButtonBounds);
    }
}

bool BakingWorkspaceHost::PresentSharedCentreShell(
    const Components::CentralViewportRegionReading& CentralRegion,
    float                                           HostUiScale,
    double                                          DeltaTimeSeconds,
    bool                                            ExternalBlocking)
{
    if (!ExternalBlocking && !DeckFrame.QueryAnyOverlayOpen() &&
        ImGui::GetCurrentContext() != nullptr && !ImGui::GetIO().WantTextInput &&
        ImGui::IsKeyPressed(ImGuiKey_F3, false))
    {
        OpenExclusiveChromeSheet(ChromeSheetKind::Output);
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
