/*============================================================================================================================================
                                                             UVWORKSPACEHOST.CPP
============================================================================================================================================*/
// 🧩 Implementation of UVWorkspaceHost registering StandaloneWorkspace / FeatureSet docked tabs, external drops & ContentBrowser integration

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/UV/UVWorkspaceHost.h"

#include "Engine/Components/Controls/DropdownSelector.h"
#include "Engine/Workspaces/UV/Solvers/SeamCutGenerator.h"
#include "Engine/Workspaces/UV/UVPaneAppearance.h"

#include <algorithm>
#include <array>
#include <cctype>
#include <cstdio>
#include <imgui.h>

namespace Frontier::Workspaces
{

namespace
{

[[nodiscard]] const char* QuerySpatialPresetLabel(Editor::SpatialProjectionPreset Preset) noexcept
{
    switch (Preset)
    {
        case Editor::SpatialProjectionPreset::Perspective:  return "Perspective";
        case Editor::SpatialProjectionPreset::Orthographic: return "Orthographic";
        case Editor::SpatialProjectionPreset::Top:          return "Top";
        case Editor::SpatialProjectionPreset::Front:        return "Front";
        case Editor::SpatialProjectionPreset::Right:        return "Right";
    }
    return "Perspective";
}

[[nodiscard]] const char* QueryShortSurfaceLabel(GeometricRaster::SurfaceDisplayMode Mode) noexcept
{
    switch (Mode)
    {
        case GeometricRaster::SurfaceDisplayMode::SurfaceMaterial:    return "Surface";
        case GeometricRaster::SurfaceDisplayMode::PriorityLayerTint:  return "Islands";
        case GeometricRaster::SurfaceDisplayMode::StretchHeatmap:     return "Stretch";
        case GeometricRaster::SurfaceDisplayMode::UDIMCheckerPreview: return "Checker";
        case GeometricRaster::SurfaceDisplayMode::MatCapPreview:      return "MatCap";
        case GeometricRaster::SurfaceDisplayMode::MaterialMatCap:     return "Mat+Surf";
    }
    return "Surface";
}

[[nodiscard]] const char* QuerySelectionModeToolKey(UVSelectionMode Mode) noexcept
{
    switch (Mode)
    {
        case UVSelectionMode::Islands:  return "island";
        case UVSelectionMode::Faces:    return "face";
        case UVSelectionMode::Edges:    return "edge";
        case UVSelectionMode::Vertices: return "vertex";
        case UVSelectionMode::Layers:   return "layer";
    }
    return "island";
}

[[nodiscard]] std::string NormalizeLowerExt(const std::filesystem::path& FilePath)
{
    std::string Ext = FilePath.extension().string();
    std::transform(Ext.begin(), Ext.end(), Ext.begin(), [](unsigned char Ch) { return static_cast<char>(std::tolower(Ch)); });
    return Ext;
}

} // namespace

UVWorkspaceHost::UVWorkspaceHost()
{
    Outliner.AttachSession(&Session);
    ViewportHost2D.ConfigureHostRole(UVViewportHostMode::Dedicated2D);
    ViewportHost2D.AttachSession(&Session);
    ViewportHost3D.ConfigureHostRole(UVViewportHostMode::Dedicated3D);
    ViewportHost3D.AttachSession(&Session);
    Inspector.AttachSession(&Session);

    auto ShortcutQuery = [this]() { return DeckFrame.QueryShortcutConsumed(); };
    ViewportHost2D.ConfigureShortcutConsumedQuery(ShortcutQuery);
    ViewportHost3D.ConfigureShortcutConsumedQuery(std::move(ShortcutQuery));

    DeckFrame.ConfigureActiveHost(ToolDeckHostSurface::Uv);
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
            if (Entry.VariantIndex < Session.Asset.UDIMTiles.size())
            {
                Session.ActiveUDIMNumber  = Session.Asset.UDIMTiles[Entry.VariantIndex];
                Session.FramebuffersDirty = true;
                CachedActiveUDIMTile      = 0u;
            }
        });
}

void UVWorkspaceHost::ConfigureLaunchPolicy(const Configuration::EngineConfiguration& Config) noexcept
{
    ActiveEngineConfig = Config;
}

bool UVWorkspaceHost::AttachVulkanRasterizer(GeometricRaster::UVWorkspaceRasterizer* BoundRasterizer)
{
    return Session.AttachVulkanRasterizer(BoundRasterizer);
}

void UVWorkspaceHost::AttachContentBrowserPanel(ContentBrowserPanel* TargetPanel)
{
    BoundBrowserPanel = TargetPanel;
    Session.AttachContentBrowserPanel(TargetPanel);
    if (TargetPanel == nullptr)
    {
        return;
    }

    // UV workspace locks the drawer down to Colours + Studio MatCap Materials
    TargetPanel->ConfigureWorkspaceDomain(WorkspaceCategory::UV);
    TargetPanel->ConfigureColourMatCapLock(true);
    (void)TargetPanel->ActivateCategory(ContentCategory::Colours);
    TargetPanel->AssignContentActivationCallback(
        [this](const ContentRepositoryEntry& Entry)
        {
            using GeometrySpace::SampleAssetPreset;
            if (Entry.IndexHeader.MatCapPresetMarker != 0u)
            {
                Session.ApplyMatCapToActiveSelection(Entry.IndexHeader.MatCapSlotOrdinal, true);
                return;
            }
            if (Entry.DisplayTitle == "Controlled Integrator")
            {
                Session.LoadSamplePreset(SampleAssetPreset::ControlledIntegrator);
            }
            else if (Entry.DisplayTitle == "Aero Coupe GT")
            {
                Session.LoadSamplePreset(SampleAssetPreset::AeroCoupeGT);
            }
            else if (Entry.DisplayTitle == "Tactical Crate")
            {
                Session.LoadSamplePreset(SampleAssetPreset::TacticalCrate);
            }
            else if (Entry.DisplayTitle == "Armored Bust")
            {
                Session.LoadSamplePreset(SampleAssetPreset::ArmoredBust);
            }
            else if (Entry.DisplayTitle == "UDIM Arch Kit")
            {
                Session.LoadSamplePreset(SampleAssetPreset::UDIMArchKit);
            }
        });

    TargetPanel->ClearColourSlots();
    TargetPanel->ClearMatCapSlots();
    TargetPanel->RegisterColourSlot(ColourSlotRegistration{
        "uv.priority_layer.tint",
        "Active UV Priority Layer Tint",
        Rectangle2D{ 16.0f, 96.0f, 260.0f, 44.0f },
        nullptr,
        [this](ColorRgba AssignedRgba, const ColourSwatchEntry&)
        {
            Session.AssignSelectedLayerTint(
                {
                    static_cast<float>(AssignedRgba.Red) / 255.0f,
                    static_cast<float>(AssignedRgba.Green) / 255.0f,
                    static_cast<float>(AssignedRgba.Blue) / 255.0f,
                },
                true);
        },
    });
    TargetPanel->RegisterMatCapSlot(MatCapSlotRegistration{
        "uv.shading.matcap_grid",
        "Inspector MatCap Material",
        Rectangle2D{ 1500.0f, 340.0f, 260.0f, 88.0f },
        [this](uint8_t SlotOrdinal, const ContentRepositoryEntry&)
        {
            Session.ApplyMatCapToActiveSelection(SlotOrdinal, true);
        },
    });
    TargetPanel->RegisterMatCapSlot(MatCapSlotRegistration{
        "uv.viewport3d.surface",
        "3D Viewport Surface MatCap",
        Rectangle2D{ 380.0f, 96.0f, 520.0f, 420.0f },
        [this](uint8_t SlotOrdinal, const ContentRepositoryEntry&)
        {
            Session.ApplyMatCapToActiveSelection(SlotOrdinal, true);
        },
    });
    TargetPanel->FocusColourSlot("uv.priority_layer.tint");
}

#if FRONTIER_EDITOR_ENABLED
void UVWorkspaceHost::AttachContentBrowser(Editor::Explorer::ContentBrowser* TargetBrowser)
{
    BoundBrowser = TargetBrowser;
    AttachContentBrowserPanel(TargetBrowser != nullptr ? &TargetBrowser->AccessPanel() : nullptr);
}
#endif

bool UVWorkspaceHost::IntakeExternalFileDrop(
    const std::filesystem::path& DroppedPath,
    std::string&                 OutDiagnostic)
{
    const std::string Ext = NormalizeLowerExt(DroppedPath);
    if (Ext == ".obj" || Ext == ".gltf")
    {
#if FRONTIER_EDITOR_ENABLED
        if (BoundBrowser != nullptr)
        {
            (void)BoundBrowser->IntakeExternalAssetDrop(DroppedPath);
        }
        else
#endif
        if (BoundBrowserPanel != nullptr)
        {
            (void)BoundBrowserPanel->IntakeExternalAssetDrop(DroppedPath);
        }
        return Session.ImportExternalGeometry(DroppedPath, OutDiagnostic);
    }

    if (Ext == ".uvspace")
    {
        return Session.LoadUVSpaceDocument(DroppedPath, OutDiagnostic);
    }

    if (Ext == ".png" || Ext == ".jpg" || Ext == ".jpeg" || Ext == ".tga" || Ext == ".hdr")
    {
#if FRONTIER_EDITOR_ENABLED
        if (BoundBrowser != nullptr)
        {
            (void)BoundBrowser->IntakeExternalAssetDrop(DroppedPath);
        }
        else
#endif
        if (BoundBrowserPanel != nullptr)
        {
            (void)BoundBrowserPanel->IntakeExternalAssetDrop(DroppedPath);
        }
        auto& TileCfg          = Session.AccessUDIMTileSetting(Session.ActiveUDIMNumber);
        TileCfg.BackdropPreset = GeometricRaster::UVBackdropPreset::TrimSheetAtlas;
        Session.FramebuffersDirty = true;
        Session.StatusBannerText  = "Applied Texture Backdrop Preview on Active UDIM";
        OutDiagnostic.clear();
        return true;
    }

    OutDiagnostic = "Unsupported UV Workspace drop extension: " + Ext;
    return false;
}

void UVWorkspaceHost::RegisterDockPanes(Components::HeadlessWorkspaceDockContainer& DockContainer)
{
    using Components::DockPlacementDirection;
    using Components::PaneDirectiveMask;
    using Components::WorkspaceDockPaneDescriptor;

    RegisteredTabCount = 0u;

    // Left Pane: Outliner (UV Space)
    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "Outliner",
        DockPlacementDirection::SplitLeft,
        0.19f,
        PaneDirectiveMask::StandardPaneDirectives,
        [this]() { Outliner.PresentInImGuiPane(1.0 / 60.0, 1.0f); },
    });

    // Separate Central Viewports: dedicated 2D UV Canvas & dedicated 3D Surface Viewport
    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "2D UV",
        DockPlacementDirection::CenterTabGroup,
        0.50f,
        PaneDirectiveMask::CentralViewportDirectives,
        [this]() { ViewportHost2D.PresentInImGuiPane(1.0 / 60.0, 1.0f); },
    });
    ++RegisteredTabCount;

    const float RightSplitRatio =
        (ActiveEngineConfig.QueryLaunchMode() == Configuration::HostLaunchMode::FeatureSet) ? 0.42f : 0.50f;
    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "3D Surface",
        DockPlacementDirection::CenterSplitRight,
        RightSplitRatio,
        PaneDirectiveMask::CentralViewportDirectives,
        [this]() { ViewportHost3D.PresentInImGuiPane(1.0 / 60.0, 1.0f); },
    });
    ++RegisteredTabCount;

    // In HostLaunchMode::FeatureSet, register peer domain workspace tabs in the central dock group
    if (ActiveEngineConfig.QueryLaunchMode() == Configuration::HostLaunchMode::FeatureSet)
    {
        const char* PeerWorkspaces[4] = {
            "Geometry",
            "Texture",
            "Material",
            "Simulate",
        };
        for (const char* PeerTitle : PeerWorkspaces)
        {
            (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
                PeerTitle,
                DockPlacementDirection::CenterTabGroup,
                0.50f,
                PaneDirectiveMask::CentralViewportDirectives,
                [PeerTitle]()
                {
                    ImGui::TextUnformatted(PeerTitle);
                },
            });
            ++RegisteredTabCount;
        }
    }

    // Right Pane: 5-Tab UV Inspector
    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "Inspector",
        DockPlacementDirection::SplitRight,
        0.24f,
        PaneDirectiveMask::StandardPaneDirectives,
        [this]() { Inspector.PresentInImGuiPane(1.0 / 60.0, 1.0f); },
    });
}

//------------------------------------------------------------------------------------------------------------------------
//                                             TOOLDECK BRIDGE & SHARED CHROME
//------------------------------------------------------------------------------------------------------------------------

bool UVWorkspaceHost::VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
{
    if (Directive.Group == nullptr || Directive.Tool == nullptr || Session.Asset.Network.Faces.empty())
    {
        return false;
    }

    const std::string_view Group = Directive.Group->Key;
    const std::string_view Tool  = Directive.Tool->Key;

    if (Group == "select")
    {
        return true;
    }
    if (Group == "transform")
    {
        if (Tool == "move" || Tool == "rotate" || Tool == "scale")
        {
            return true;
        }
        return Session.VerifyComponentSelectionPresent(); // flip, turn-90
    }
    if (Group == "unwrap")
    {
        return true; // solvers operate on all islands / full network
    }
    if (Group == "seams")
    {
        if (Tool == "mark-seam" || Tool == "clear-seam" || Tool == "seams-from-islands")
        {
            return true;
        }
        return Session.VerifyComponentSelectionPresent(); // weld, split
    }
    if (Group == "layout")
    {
        if (Tool == "pack" || Tool == "distribute" || Tool == "stack-similar")
        {
            return true;
        }
        return Session.VerifyComponentSelectionPresent(); // align, straighten
    }
    if (Group == "texel")
    {
        return true; // probe, equalize (whole mesh), checker, stretch
    }
    if (Group == "pin")
    {
        if (Tool == "relax")
        {
            return true;
        }
        return Session.VerifyComponentSelectionPresent(); // pin, unpin
    }
    return false;
}

void UVWorkspaceHost::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (!VerifyToolDeckSupport(Directive))
    {
        Session.StatusBannerText = "Select UV components first to use this tool";
        return;
    }

    const std::string_view Group = Directive.Group->Key;
    const std::string_view Tool  = Directive.Tool->Key;

    auto ResetRegionTools = [&]()
    {
        ViewportHost2D.AccessInteractor().ResetActiveTools();
        ViewportHost3D.AccessInteractor().ResetActiveTools();
        Session.ClearExclusiveDeckTools();
    };

    if (Group == "select")
    {
        ResetRegionTools();
        Session.Gizmo2D.ConfigureHandleFilter(Editor::GizmoHandleFilter::Universal);
        Session.Gizmo3D.ConfigureHandleFilter(Editor::GizmoHandleFilter::Universal);
        if (Tool == "loop")
        {
            Session.AssignSelectionMode(UVSelectionMode::Edges);
            Session.EdgeLoopSelectActive = true;
            Session.StatusBannerText     = "Edge Loop Select Active  |  Click an edge to select its quad loop";
        }
        else if (Tool == "island")  Session.AssignSelectionMode(UVSelectionMode::Islands);
        else if (Tool == "face")    Session.AssignSelectionMode(UVSelectionMode::Faces);
        else if (Tool == "edge")    Session.AssignSelectionMode(UVSelectionMode::Edges);
        else if (Tool == "vertex")  Session.AssignSelectionMode(UVSelectionMode::Vertices);
        else if (Tool == "layer")   Session.AssignSelectionMode(UVSelectionMode::Layers);
        Session.FramebuffersDirty = true;
        return;
    }

    if (Group == "transform")
    {
        if (Tool == "move" || Tool == "rotate" || Tool == "scale")
        {
            const auto Filter = (Tool == "move")    ? Editor::GizmoHandleFilter::TranslateOnly
                              : (Tool == "rotate")  ? Editor::GizmoHandleFilter::RotateOnly
                                                    : Editor::GizmoHandleFilter::ScaleOnly;
            const bool AlreadyActive = !Session.SeamBrushActive && !Session.EdgeLoopSelectActive &&
                                       !Session.TexelDensityProbeActive &&
                                       Session.ActiveRegionTool == UVRegionSelectTool::Inactive &&
                                       Session.Gizmo2D.QueryHandleFilter() == Filter;
            ResetRegionTools();
            const auto NextFilter = AlreadyActive ? Editor::GizmoHandleFilter::Universal : Filter;
            Session.Gizmo2D.ConfigureHandleFilter(NextFilter);
            Session.Gizmo3D.ConfigureHandleFilter(NextFilter);
            Session.StatusBannerText = (NextFilter == Editor::GizmoHandleFilter::TranslateOnly) ? "Move Gizmo Active [W]"
                                     : (NextFilter == Editor::GizmoHandleFilter::RotateOnly)    ? "Rotate Gizmo Active [E]"
                                     : (NextFilter == Editor::GizmoHandleFilter::ScaleOnly)     ? "Scale Gizmo Active [R]"
                                                                                                : "Universal Gizmo Active";
            Session.FramebuffersDirty = true;
            return;
        }
        if (Tool == "flip")    { Session.QueueDirective(UVCommandDirective::MirrorSelectedHorizontal); return; }
        if (Tool == "turn-90") { Session.QueueDirective(UVCommandDirective::TurnSelectedUVsQuarter);   return; }
        return;
    }

    if (Group == "unwrap")
    {
        if (Tool == "auto-unwrap")
        {
            Session.ActiveUnwrapMethod = UVProjectionMethod::ConformalLSCM;
            Session.QueueDirective(UVCommandDirective::UnwrapConformal);
        }
        else if (Tool == "planar")
        {
            Session.ActiveUnwrapMethod = UVProjectionMethod::SmartAngleProject;
            Session.QueueDirective(UVCommandDirective::ProjectSmartUV);
        }
        else if (Tool == "box")
        {
            Session.ActiveUnwrapMethod = UVProjectionMethod::CubicBox;
            Session.QueueDirective(UVCommandDirective::ProjectCubicBox);
        }
        else if (Tool == "cylinder")
        {
            Session.ActiveUnwrapMethod = UVProjectionMethod::Cylindrical;
            Session.QueueDirective(UVCommandDirective::ProjectCylindrical);
        }
        else if (Tool == "sphere")
        {
            Session.ActiveUnwrapMethod = UVProjectionMethod::Spherical;
            Session.QueueDirective(UVCommandDirective::ProjectSpherical);
        }
        return;
    }

    if (Group == "seams")
    {
        if (Tool == "mark-seam" || Tool == "clear-seam")
        {
            const bool WantClear = (Tool == "clear-seam");
            const bool AlreadyActive = Session.SeamBrushActive && (Session.SeamBrushClearMode == WantClear);
            ResetRegionTools();
            Session.Gizmo2D.ConfigureHandleFilter(Editor::GizmoHandleFilter::Universal);
            Session.Gizmo3D.ConfigureHandleFilter(Editor::GizmoHandleFilter::Universal);
            Session.SeamBrushActive = !AlreadyActive;
            if (!AlreadyActive)
            {
                Session.SeamBrushClearMode = WantClear;
                Session.WorkspaceConfig.AccessUVPreferences().SeamOverlayEnabled = true;
                Session.RenderOptions2D.SeamOverlayEnabled = true;
                Session.RenderOptions3D.SeamOverlayEnabled = true;
                Session.StatusBannerText = WantClear
                    ? "Clear Seam Brush Active  |  Drag across seams to remove & weld (Alt = loop)"
                    : "Mark Seam Brush Active [K]  |  Drag across edges to cut seams (Alt = loop)";
            }
            else
            {
                Session.StatusBannerText = "Seam Brush Disabled";
            }
            Session.FramebuffersDirty = true;
            return;
        }
        if (Tool == "seams-from-islands")
        {
            Session.WorkspaceConfig.AccessUVPreferences().SeamOverlayEnabled = true;
            Session.QueueDirective(UVCommandDirective::DeriveSeamsFromIslands);
            return;
        }
        if (Tool == "weld")  { Session.QueueDirective(UVCommandDirective::StitchSelectedSeams); return; }
        if (Tool == "split") { Session.QueueDirective(UVCommandDirective::SplitSelectedIsland); return; }
        return;
    }

    if (Group == "layout")
    {
        if (Tool == "pack")          { Session.QueueDirective(UVCommandDirective::PackUVsConcaveSkyline); return; }
        if (Tool == "align")         { Session.QueueDirective(UVCommandDirective::AlignSelectedIslands);    return; }
        if (Tool == "distribute")    { Session.QueueDirective(UVCommandDirective::AutoDistributeUDIMs);     return; }
        if (Tool == "straighten")    { Session.QueueDirective(UVCommandDirective::StraightenSelectedEdges); return; }
        if (Tool == "stack-similar") { Session.QueueDirective(UVCommandDirective::StackSimilarIslands);     return; }
        return;
    }

    if (Group == "texel")
    {
        if (Tool == "texel-density")
        {
            const bool AlreadyActive = Session.TexelDensityProbeActive;
            ResetRegionTools();
            Session.TexelDensityProbeActive = !AlreadyActive;
            Session.StatusBannerText = !AlreadyActive
                ? "Texel Density Probe Active  |  Hover any face in 2D or 3D for px/m"
                : "Texel Density Probe Disabled";
            return;
        }
        if (Tool == "match-density")
        {
            Session.QueueDirective(UVCommandDirective::EqualizeTexelDensity);
            return;
        }
        if (Tool == "checker")
        {
            auto& Prefs = Session.WorkspaceConfig.AccessUVPreferences();
            Prefs.CheckerOverlayEnabled = Directive.ToggleOn;
            if (!Session.StretchOverlayLatched && Session.ActiveDebugViewOrdinal == 0u)
            {
                Session.RenderOptions3D.DisplayMode = Directive.ToggleOn
                    ? GeometricRaster::SurfaceDisplayMode::UDIMCheckerPreview
                    : GeometricRaster::SurfaceDisplayMode::SurfaceMaterial;
            }
            Session.StatusBannerText  = Directive.ToggleOn ? "UDIM Checker Enabled" : "UDIM Checker Hidden";
            Session.FramebuffersDirty = true;
            return;
        }
        if (Tool == "stretch")
        {
            Session.AssignStretchOverlayToggle(Directive.ToggleOn);
            return;
        }
        return;
    }

    if (Group == "pin")
    {
        if (Tool == "pin")    { Session.RenderOptions2D.PinOverlayEnabled = true; Session.QueueDirective(UVCommandDirective::PinSelectedUVs);   return; }
        if (Tool == "unpin")  { Session.QueueDirective(UVCommandDirective::UnpinSelectedUVs); return; }
        if (Tool == "relax")  { Session.QueueDirective(UVCommandDirective::RelaxStretchGPU);    return; }
    }
}

void UVWorkspaceHost::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    if (std::string_view(Deck.QueryActiveWorkspace().Key) != "UV")
    {
        return;
    }

    std::string GroupKey = "select";
    std::string ToolKey  = QuerySelectionModeToolKey(Session.SelectionMode);

    if (Session.SeamBrushActive)
    {
        GroupKey = "seams";
        ToolKey  = Session.SeamBrushClearMode ? "clear-seam" : "mark-seam";
    }
    else if (Session.EdgeLoopSelectActive)
    {
        GroupKey = "select";
        ToolKey  = "loop";
    }
    else if (Session.TexelDensityProbeActive)
    {
        GroupKey = "texel";
        ToolKey  = "texel-density";
    }
    else if (Session.ActiveRegionTool == UVRegionSelectTool::Inactive)
    {
        switch (Session.Gizmo2D.QueryHandleFilter())
        {
            case Editor::GizmoHandleFilter::TranslateOnly: GroupKey = "transform"; ToolKey = "move";   break;
            case Editor::GizmoHandleFilter::RotateOnly:    GroupKey = "transform"; ToolKey = "rotate"; break;
            case Editor::GizmoHandleFilter::ScaleOnly:     GroupKey = "transform"; ToolKey = "scale";  break;
            case Editor::GizmoHandleFilter::Universal:
            default: break;
        }
    }

    const std::string Composite = GroupKey + "/" + ToolKey;
    if (Composite != LastPushedExclusiveTool)
    {
        Deck.SelectActiveTool(GroupKey, ToolKey);
        LastPushedExclusiveTool = Composite;
    }

    Deck.AssignToolToggle("texel", "checker", Session.WorkspaceConfig.InspectUVPreferences().CheckerOverlayEnabled);
    Deck.AssignToolToggle("texel", "stretch", Session.StretchOverlayLatched);

    if (LastSyncedDebugOrdinal != static_cast<int32_t>(Session.ActiveDebugViewOrdinal))
    {
        ToolShelfExternalReading Reading {};
        Reading.ActiveDebugOrdinal = static_cast<int32_t>(Session.ActiveDebugViewOrdinal);
        Deck.ApplyExternalReading(Reading);
        LastSyncedDebugOrdinal = static_cast<int32_t>(Session.ActiveDebugViewOrdinal);
    }
}

void UVWorkspaceHost::AssignToolDeckDebugOption(uint32_t OptionIndex)
{
    Session.ApplyToolDeckDebugView(OptionIndex);
}

void UVWorkspaceHost::ConfigureToolDeckWorkspaceSwitchSink(ToolDeckViewportFrame::WorkspaceSwitchSink Sink)
{
    DeckFrame.ConfigureWorkspaceSwitchSink(std::move(Sink));
}

void UVWorkspaceHost::ConfigureProjectReturnSink(ToolDeckViewportFrame::ProjectReturnSink Sink)
{
    DeckFrame.ConfigureProjectReturnSink(std::move(Sink));
}

void UVWorkspaceHost::EnableSharedChromeForViewports(bool Enable) noexcept
{
    ViewportHost2D.ConfigureSharedChromeActive(Enable);
    ViewportHost3D.ConfigureSharedChromeActive(Enable);
}

void UVWorkspaceHost::OpenExclusiveChromeSheet(ChromeSheetKind Sheet) noexcept
{
    ActiveChromeSheet = (ActiveChromeSheet == Sheet) ? ChromeSheetKind::None : Sheet;
    DeckFrame.DismissOverlays();
}

void UVWorkspaceHost::RefreshUDIMLevelEntries()
{
    const auto& Tiles = Session.Asset.UDIMTiles;
    const uint32_t ActiveTile = Session.ActiveUDIMNumber;
    const uint32_t ResPx = Session.QueryUDIMTileSetting(ActiveTile).ResolutionPx;
    if (Tiles == CachedLevelUDIMTiles && ActiveTile == CachedActiveUDIMTile && ResPx == CachedLevelTileResPx)
    {
        return;
    }

    std::vector<LevelSelectorEntry> Entries;
    Entries.reserve(Tiles.size());
    uint32_t ActiveIdx = 0u;
    for (uint32_t Idx = 0u; Idx < Tiles.size(); ++Idx)
    {
        const uint32_t Tile = Tiles[Idx];
        if (Tile == ActiveTile)
        {
            ActiveIdx = Idx;
        }
        const uint32_t TileRes = Session.QueryUDIMTileSetting(Tile).ResolutionPx;
        LevelSelectorEntry E {};
        E.Title        = "UDIM " + std::to_string(Tile);
        E.Summary      = std::to_string(TileRes) + " px tile · U" + std::to_string((Tile - 1001u) % 10u) + " V" + std::to_string((Tile - 1001u) / 10u);
        E.Kind         = LevelSelectorKind::ProjectVariant;
        E.VariantIndex = Idx;
        E.Symbol       = "LayoutGrid";
        Entries.push_back(std::move(E));
    }
    DeckFrame.ConfigureLevelEntries(std::move(Entries), ActiveIdx);
    CachedLevelUDIMTiles = Tiles;
    CachedActiveUDIMTile = ActiveTile;
    CachedLevelTileResPx = ResPx;
}

void UVWorkspaceHost::PopulateChromeContext(ViewportChromeContext& Context)
{
    RefreshUDIMLevelEntries();
    if (CachedChromeUVRevision != Session.Asset.Network.UVRevision)
    {
        CachedChromeUVRevision = Session.Asset.Network.UVRevision;
        CachedChromeChartCount = static_cast<uint32_t>(SeamCutGenerator::PartitionConnectedUVIslands(Session.Asset.Network).size());
    }

    char Summary[96] {};
    std::snprintf(
        Summary, sizeof(Summary), "%u charts · %zu faces · UDIM %u",
        CachedChromeChartCount, Session.Asset.Network.Faces.size(), Session.ActiveUDIMNumber);
    Context.LevelSummary       = Summary;
    Context.ShowPreviewTag     = Session.LiveUnwrapEnabled;
    Context.PreviewTagLabel    = "LIVE UV";
    Context.ShowExecutionStrip = false;

    Context.ConstructEnabled       = true;
    Context.ConstructLabel         = "Construct";
    Context.ConstructShortcutLabel = ""; // Ctrl+A is Select All in UV, not Construct
    Context.FitEnabled             = true;

    Context.ProjectionLabel   = QuerySpatialPresetLabel(Session.InspectViewportProjection().InspectSpatialCamera().Preset);
    Context.ProjectionSymbol  = "Video";
    Context.ProjectionEnabled = true;
    Context.ProjectionOpen    = (ActiveChromeSheet == ChromeSheetKind::Projection);

    Context.SplitVisible = false; // 2D UV and 3D Surface are real dock panes with an interactive dock splitter

    const auto& Prefs = Session.WorkspaceConfig.InspectUVPreferences();
    Context.DiagnosticsVisible = true;
    Context.DiagnosticsEnabled = (ActiveChromeSheet == ChromeSheetKind::Diagnostics) ||
                                 Prefs.WireframeOverlayEnabled || Prefs.SeamOverlayEnabled || Session.LiveUnwrapEnabled;

    Context.RenderVisible = true;
    Context.RenderLabel   = QueryShortSurfaceLabel(Session.RenderOptions3D.DisplayMode);
    Context.RenderActive  = (ActiveChromeSheet == ChromeSheetKind::Surface);

    if (Session.SelectionMode == UVSelectionMode::Layers && Session.SelectedLayerOrdinal != 0u)
    {
        Context.CategoryCaption  = "PRIORITY LAYER · UDIM " + std::to_string(Session.ActiveUDIMNumber);
        Context.HeadingTitle     = "Layer " + std::to_string(Session.SelectedLayerOrdinal);
        for (const auto& Layer : Session.Asset.Layers.InspectLayers())
        {
            if (Layer.LayerOrdinal == Session.SelectedLayerOrdinal)
            {
                Context.HeadingTitle = Layer.LayerTitle;
                break;
            }
        }
        Context.SelectionPresent = true;
    }
    else if (Session.VerifyComponentSelectionPresent())
    {
        char Caption[96] {};
        const uint32_t NF = Session.SelectionMask.CountSelectedFaces();
        const uint32_t NE = Session.SelectionMask.CountSelectedEdges();
        const uint32_t NV = Session.SelectionMask.CountSelectedVertices();
        if (NF > 0u)      std::snprintf(Caption, sizeof(Caption), "%u FACES SELECTED · %s", NF, QuerySpatialPresetLabel(Session.InspectViewportProjection().InspectSpatialCamera().Preset));
        else if (NE > 0u) std::snprintf(Caption, sizeof(Caption), "%u EDGES SELECTED", NE);
        else              std::snprintf(Caption, sizeof(Caption), "%u VERTICES SELECTED", NV);
        Context.CategoryCaption  = Caption;
        Context.HeadingTitle     = Session.Asset.Network.NetworkTitle;
        Context.SelectionPresent = true;
    }
    else
    {
        Context.CategoryCaption  = "UV DOCUMENT · UDIM " + std::to_string(Session.ActiveUDIMNumber);
        Context.HeadingTitle     = Session.Asset.Network.NetworkTitle;
        Context.SelectionPresent = true;
    }
}

void UVWorkspaceHost::HandleChromeResult(const ViewportChromeResult& Result)
{
    LastChromeResult = Result;
    if (Result.LevelsJustOpened)
    {
        ActiveChromeSheet = ChromeSheetKind::None;
    }
    if (Result.ConstructClicked)   OpenExclusiveChromeSheet(ChromeSheetKind::Construct);
    if (Result.FitClicked)         { Session.FitSelectionOrNetwork(); Session.StatusBannerText = "Framed Selection / Network"; }
    if (Result.ProjectionClicked)  OpenExclusiveChromeSheet(ChromeSheetKind::Projection);
    if (Result.DiagnosticsClicked) OpenExclusiveChromeSheet(ChromeSheetKind::Diagnostics);
    if (Result.RenderClicked)      OpenExclusiveChromeSheet(ChromeSheetKind::Surface);
}

void UVWorkspaceHost::PresentRow1Accessories(
    PixelSpace&                   Surface,
    Rectangle2D                   RowBounds,
    const PaneInputReading&       Input,
    std::vector<Rectangle2D>&     OutShieldBounds)
{
    const UVAppearance::UVThemeColors Theme = UVAppearance::QueryThemeColors();
    const Point2D Cursor { Input.PrimaryPointer.X, Input.PrimaryPointer.Y };
    const bool    Pressed = Input.PrimaryPointer.Enabled && Input.PrimaryPointer.Pressed;

    float RightX = RowBounds.Right() - 12.0f;
    const float CapY = RowBounds.Y + 10.0f;
    const float CapH = 30.0f;

    const Rectangle2D LiveRect { RightX - 104.0f, CapY, 104.0f, CapH };
    OutShieldBounds.push_back(LiveRect);
    if (UVAppearance::ConstructCapsuleButton(
            Surface, LiveRect, Session.LiveUnwrapEnabled ? "Live Unwrap ●" : "Live Unwrap", Theme, Cursor, Pressed,
            Session.LiveUnwrapEnabled, false, 9.8f, -1.0f,
            OptionalTooltip::FromText("Re-run conformal LSCM unwrap automatically after seam or pin edits.")))
    {
        Session.LiveUnwrapEnabled = !Session.LiveUnwrapEnabled;
        if (Session.LiveUnwrapEnabled)
        {
            Session.QueueDirective(UVCommandDirective::UnwrapConformal);
        }
        Session.FramebuffersDirty = true;
    }
    RightX = LiveRect.X - 6.0f;

    const Rectangle2D PocketsRect { RightX - 98.0f, CapY, 98.0f, CapH };
    OutShieldBounds.push_back(PocketsRect);
    if (UVAppearance::ConstructCapsuleButton(
            Surface, PocketsRect, "Fill Pockets", Theme, Cursor, Pressed,
            Session.FillPocketsEnabled, false, 9.8f, -1.0f,
            OptionalTooltip::FromText("Expand packed islands into empty UV pockets after skyline packing.")))
    {
        Session.FillPocketsEnabled = !Session.FillPocketsEnabled;
        if (Session.FillPocketsEnabled)
        {
            Session.QueueDirective(UVCommandDirective::ExpandEmptyPockets);
        }
    }
}

void UVWorkspaceHost::PresentChromeOverlays(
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

    if (ActiveChromeSheet == ChromeSheetKind::Construct)
    {
        struct ConstructAction
        {
            const char*                       Label;
            const char*                       Hint;
            ControlIcon                       Icon;
            bool                              Caption;
            bool                              Divider;
            GeometrySpace::SampleAssetPreset  Preset;
            int32_t                           Op;
        };
        // Op: 0 = Add UDIM, 1 = Load preset, 2 = Select All, 3 = Invert, 4 = Select Linked, 5 = Fit, 6 = Clear
        static constexpr std::array<ConstructAction, 13u> Actions {{
            { "UV TILE & SAMPLES", "", ControlIcon::Count, true, false, GeometrySpace::SampleAssetPreset::ControlledIntegrator, -1 },
            { "Add UDIM Tile", "", ControlIcon::LayoutGrid, false, false, GeometrySpace::SampleAssetPreset::ControlledIntegrator, 0 },
            { "Controlled Integrator", "", ControlIcon::CubeShape, false, true, GeometrySpace::SampleAssetPreset::ControlledIntegrator, 1 },
            { "Aero Coupe GT", "", ControlIcon::CubeShape, false, false, GeometrySpace::SampleAssetPreset::AeroCoupeGT, 1 },
            { "Tactical Crate", "", ControlIcon::CubeShape, false, false, GeometrySpace::SampleAssetPreset::TacticalCrate, 1 },
            { "Armored Bust", "", ControlIcon::CubeShape, false, false, GeometrySpace::SampleAssetPreset::ArmoredBust, 1 },
            { "UDIM Arch Kit", "", ControlIcon::LayoutGrid, false, false, GeometrySpace::SampleAssetPreset::UDIMArchKit, 1 },
            { "SELECTION", "", ControlIcon::Count, true, true, GeometrySpace::SampleAssetPreset::ControlledIntegrator, -1 },
            { "Select All", "Ctrl+A", ControlIcon::CircleCheck, false, false, GeometrySpace::SampleAssetPreset::ControlledIntegrator, 2 },
            { "Invert Selection", "Ctrl+I", ControlIcon::RefreshCycle, false, false, GeometrySpace::SampleAssetPreset::ControlledIntegrator, 3 },
            { "Select Linked Island", "Ctrl+L", ControlIcon::LayersSlabs, false, false, GeometrySpace::SampleAssetPreset::ControlledIntegrator, 4 },
            { "Fit Selection", "F", ControlIcon::ExternalOpen, false, false, GeometrySpace::SampleAssetPreset::ControlledIntegrator, 5 },
            { "Clear Selection", "", ControlIcon::CloseCross, false, false, GeometrySpace::SampleAssetPreset::ControlledIntegrator, 6 },
        }};

        std::vector<DropdownDirectiveEntry> Entries;
        Entries.reserve(Actions.size());
        for (const auto& A : Actions)
        {
            DropdownDirectiveEntry E {};
            E.Label          = A.Label;
            E.ShortcutHint   = A.Hint;
            E.LeadingIcon    = A.Icon;
            E.SectionCaption = A.Caption;
            E.DividerAbove   = A.Divider;
            E.Selected       = (A.Op == 1 && Session.ActivePreset == A.Preset);
            Entries.push_back(E);
        }

        constexpr float SheetW = 252.0f;
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { LastChromeResult.ConstructButtonBounds.X, LastChromeResult.ConstructButtonBounds.Bottom() + 6.0f },
            SheetW, Entries);
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);

        int32_t Chosen = -1;
        if (DropdownSelector::ConstructDirectiveSheet(OverlaySurface, Sheet, Entries, Ptr, Chosen).Clicked &&
            Chosen >= 0 && Chosen < static_cast<int32_t>(Actions.size()))
        {
            const auto& A = Actions[static_cast<std::size_t>(Chosen)];
            switch (A.Op)
            {
                case 0: Session.ConstructNextUDIMTile(); CachedLevelUDIMTiles.clear(); break;
                case 1: Session.LoadSamplePreset(A.Preset); CachedLevelUDIMTiles.clear(); CachedChromeUVRevision = UINT64_MAX; break;
                case 2: Session.SelectAllInActiveMode(); break;
                case 3: Session.InvertSelectionInActiveMode(); break;
                case 4: Session.SelectLinkedIslandInActiveMode(); break;
                case 5: Session.FitSelectionOrNetwork(); break;
                case 6: Session.ClearViewportSelection(); break;
                default: break;
            }
            Session.FramebuffersDirty = true;
            ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, LastChromeResult.ConstructButtonBounds);
    }
    else if (ActiveChromeSheet == ChromeSheetKind::Projection)
    {
        static constexpr std::array<const char*, 5u> Options {{
            "Perspective", "Orthographic", "Top", "Front", "Right" }};
        const uint32_t Current = static_cast<uint32_t>(Session.InspectViewportProjection().InspectSpatialCamera().Preset);
        uint32_t Chosen = Current;
        Rectangle2D Sheet = DropdownSelector::QuerySheetBounds(
            OverlaySurface, LastChromeResult.ProjectionButtonBounds, Options.data(), static_cast<uint32_t>(Options.size()));
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        if (DropdownSelector::ConstructOptionSheet(
                OverlaySurface, Sheet, Options.data(), static_cast<uint32_t>(Options.size()), Current, Ptr, Chosen).Clicked &&
            Chosen < Options.size())
        {
            Session.AccessViewportProjection().ApplySpatialPreset(static_cast<Editor::SpatialProjectionPreset>(Chosen));
            Session.FramebuffersDirty = true;
            ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, LastChromeResult.ProjectionButtonBounds);
    }
    else if (ActiveChromeSheet == ChromeSheetKind::Surface)
    {
        static constexpr std::array<const char*, 6u> Options {{
            "Surface Material", "Priority Tint (Islands)", "Stretch Heat (Isometric L2)",
            "UDIM Checker", "MatCap Preview", "Material + MatCap" }};
        const uint32_t Current = static_cast<uint32_t>(Session.RenderOptions3D.DisplayMode);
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
            const auto NewMode = static_cast<GeometricRaster::SurfaceDisplayMode>(Chosen);
            Session.RenderOptions3D.DisplayMode = NewMode;
            Session.StretchOverlayLatched = false;
            if (NewMode == GeometricRaster::SurfaceDisplayMode::UDIMCheckerPreview)
            {
                Session.ActiveDebugViewOrdinal = 0u;
                Session.WorkspaceConfig.AccessUVPreferences().CheckerOverlayEnabled = true;
            }
            else if (NewMode == GeometricRaster::SurfaceDisplayMode::PriorityLayerTint)
            {
                Session.ActiveDebugViewOrdinal = 1u;
            }
            else if (NewMode == GeometricRaster::SurfaceDisplayMode::StretchHeatmap)
            {
                Session.StretchOverlayLatched = true;
                Session.RenderOptions2D.DisplayMode = GeometricRaster::UVCanvasDisplayMode::StretchHeatmap;
            }
            Session.FramebuffersDirty = true;
            ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, LastChromeResult.RenderButtonBounds);
    }
    else if (ActiveChromeSheet == ChromeSheetKind::Diagnostics)
    {
        auto& Prefs = Session.WorkspaceConfig.AccessUVPreferences();
        std::array<DropdownDirectiveEntry, 7u> Entries {};
        Entries[0].Label = "VIEWPORT DIAGNOSTICS";
        Entries[0].SectionCaption = true;
        const char* ToggleLabels[4] = { "3D Wireframe Overlay", "Seam Cut Overlay", "Pin Lock Beacons", "3D Ground Grid" };
        const bool  ToggleStates[4] = {
            Prefs.WireframeOverlayEnabled, Prefs.SeamOverlayEnabled,
            Session.RenderOptions2D.PinOverlayEnabled, Session.RenderOptions3D.GroundGridEnabled };
        for (uint32_t I = 0u; I < 4u; ++I)
        {
            Entries[I + 1u].Label    = ToggleLabels[I];
            Entries[I + 1u].Selected = ToggleStates[I];
        }
        Entries[5].Label        = "Select Flipped Faces";
        Entries[5].DividerAbove = true;
        Entries[5].LeadingIcon  = ControlIcon::TriangleAlert;
        Entries[6].Label        = "Select Overlapping Faces";
        Entries[6].LeadingIcon  = ControlIcon::LayersSlabs;
        constexpr float SheetW = 238.0f;
        const float AnchorX = std::min(LastChromeResult.RenderButtonBounds.Right() - SheetW, PaneBounds.Right() - SheetW - 8.0f);
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { std::max(8.0f, AnchorX), LastChromeResult.RenderButtonBounds.Bottom() + 6.0f }, SheetW, Entries);
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);

        int32_t Chosen = -1;
        if (DropdownSelector::ConstructDirectiveSheet(OverlaySurface, Sheet, Entries, Ptr, Chosen).Clicked)
        {
            switch (Chosen)
            {
                case 1: Prefs.WireframeOverlayEnabled = !Prefs.WireframeOverlayEnabled; break;
                case 2: Prefs.SeamOverlayEnabled      = !Prefs.SeamOverlayEnabled;      break;
                case 3: Session.RenderOptions2D.PinOverlayEnabled = !Session.RenderOptions2D.PinOverlayEnabled; break;
                case 4: Session.RenderOptions3D.GroundGridEnabled = !Session.RenderOptions3D.GroundGridEnabled; break;
                case 5: Session.QueueDirective(UVCommandDirective::SelectFlippedFaces);     ActiveChromeSheet = ChromeSheetKind::None; break;
                case 6: Session.QueueDirective(UVCommandDirective::SelectOverlappingFaces); ActiveChromeSheet = ChromeSheetKind::None; break;
                default: break;
            }
            Session.FramebuffersDirty = true;
        }
        DismissOnOutsidePress(Sheet, LastChromeResult.RenderButtonBounds);
    }
}

bool UVWorkspaceHost::PresentSharedCentreShell(
    const Components::CentralViewportRegionReading& CentralRegion,
    float                                           HostUiScale,
    double                                          DeltaTimeSeconds,
    bool                                            ExternalBlocking)
{
    if (!ExternalBlocking && !DeckFrame.QueryAnyOverlayOpen() &&
        ImGui::GetCurrentContext() != nullptr && !ImGui::GetIO().WantTextInput &&
        ImGui::IsKeyPressed(ImGuiKey_F3, false))
    {
        OpenExclusiveChromeSheet(ChromeSheetKind::Diagnostics);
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
