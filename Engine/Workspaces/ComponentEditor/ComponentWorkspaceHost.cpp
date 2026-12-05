/*============================================================================================================================================
                                                        COMPONENTWORKSPACEHOST.CPP
============================================================================================================================================*/
// 🧩 Implementation of ComponentWorkspaceHost: Project Zero 3-dock shell matching HtmlReference/*.png

#include "Engine/Workspaces/ComponentEditor/ComponentWorkspaceHost.h"
#include "Engine/Components/Controls/DropdownSelector.h"
#include "Engine/Workspaces/Texturing/TexturingPaneAppearance.h"

#include <algorithm>
#include <array>
#include <cstdio>

namespace Frontier::Workspaces::ComponentEditor
{

namespace
{

[[nodiscard]] ToolDeckDirective ResolveComponentDirective(std::string_view GroupKey, std::string_view ToolKey) noexcept
{
    ToolDeckDirective D {};
    const auto* Ws = ToolDeckRepository::FindWorkspace("ComponentEditor");
    if (Ws == nullptr) return D;
    D.Workspace = Ws;
    for (const auto& G : Ws->Groups)
    {
        if (GroupKey != G.Key) continue;
        D.Group = &G;
        for (const auto& T : G.Tools)
        {
            if (ToolKey == T.Key) { D.Tool = &T; break; }
        }
        break;
    }
    return D;
}

[[nodiscard]] constexpr std::array<const char*, 7u> InspectChannelLabels() noexcept
{
    return {{ "Lit", "Unlit", "Triangle density", "World normals", "UV checker", "LOD clusters", "Collision" }};
}

} // namespace

ComponentWorkspaceHost::ComponentWorkspaceHost()
{
    ViewportHost.AttachRenderer(&Renderer);

    DeckFrame.ConfigureActiveHost(ToolDeckHostSurface::ComponentEditor);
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
        [this]()
        {
            return (ImGui::GetCurrentContext() != nullptr && ImGui::GetIO().WantTextInput) ||
                   Session.ComponentSearch.Active || Session.DetailsSearch.Active;
        });
    DeckFrame.ConfigureLevelChosenSink(
        [this](const LevelSelectorEntry& Entry)
        {
            if (Entry.VariantIndex < Session.Documents.size())
            {
                Session.SelectTab(Entry.VariantIndex);
            }
        });
}

void ComponentWorkspaceHost::AttachVulkanDevice(
    GeometricRaster::VulkanInterchange& TargetDevice,
    const std::filesystem::path&        CompiledShaderDirectory,
    const std::filesystem::path&        RepositoryRoot)
{
    Session.VulkanReady = Renderer.InitializeVulkan(TargetDevice, CompiledShaderDirectory);
    Session.AttachRenderer(&Renderer);
#if FRONTIER_FLUID_HAS_VULKAN
    (void)Session.AttachVulkanInterchange(&TargetDevice, CompiledShaderDirectory);
#endif
    Session.InitializeDefaultWorkspace(RepositoryRoot);
}

void ComponentWorkspaceHost::RenderWorkspace(
    PixelSpace&             Surface,
    Rectangle2D             WindowBounds,
    const PaneInputReading& Input,
    double                  DeltaSeconds) noexcept
{
    Session.Tick(DeltaSeconds);

    if (!SharedShellRequested)
    {
        EnableSharedChromeForViewports(false);
    }

    // Keyboard shortcuts (suppressed while a shared-shell sheet or deck overlay owns input)
    if (!QueryChromeBlockingActive() && !DeckFrame.QueryShortcutConsumed())
    {
        if (Input.ShortcutDuplicate)
        {
            ExecuteToolDeckDirective(ResolveComponentDirective("edit", "duplicate"));
        }
        if (Input.DeletePressed)
        {
            ExecuteToolDeckDirective(ResolveComponentDirective("edit", "delete"));
        }
    }

    const ControlPointer& Ptr = Input.PrimaryPointer;
    Surface.FillRectangle(WindowBounds, ColorRgba { 9u, 9u, 9u, 255u }, 0.0f);

    constexpr float Gap  = 2.0f;
    constexpr float TabH = 32.0f;
    const float LeftW    = std::clamp(WindowBounds.Width * 0.195f, 264.0f, 300.0f);
    const float RightW   = std::clamp(WindowBounds.Width * 0.222f, 296.0f, 336.0f);
    const float CenterW  = std::max(360.0f, WindowBounds.Width - LeftW - RightW - Gap * 2.0f);

    // 1. Left Dock (280px): [Components | Content] tab strip + panel
    {
        const Rectangle2D Dock { WindowBounds.X, WindowBounds.Y, LeftW, WindowBounds.Height };
        Surface.FillRectangle(Dock, WorkspaceSurfaceColors::DockBackground, 0.0f);

        const Rectangle2D Bar { Dock.X, Dock.Y, Dock.Width, TabH };
        Surface.FillRectangle(Bar, WorkspaceSurfaceColors::TabBarBackground, 0.0f);
        static constexpr std::array<const char*, 2> LeftTabs {{ "Components", "Content" }};
        uint32_t ActiveLeft = static_cast<uint32_t>(Session.ActiveLeftTab);
        uint32_t NextLeft = ActiveLeft;
        if (CapsuleButton::ConstructSegmented(Surface, { Bar.X + 8.0f, Bar.Y + 3.0f, 188.0f, 26.0f }, LeftTabs.data(), 2u, ActiveLeft, Ptr, NextLeft).Clicked)
        {
            Session.ActiveLeftTab = static_cast<LeftDockTab>(NextLeft);
        }

        const Rectangle2D Body { Dock.X, Bar.Bottom(), Dock.Width, Dock.Height - TabH };
        if (Session.ActiveLeftTab == LeftDockTab::Components)
        {
            TreePanel.Render(Surface, Body, Session, Input, DeltaSeconds);
        }
        else
        {
            ContentTray.Render(Surface, Body, Session, Input);
        }
    }

    // 2. Center Dock: Top Tab Strip + ViewportHost + Collapsible Drawer
    {
        const Rectangle2D Center { WindowBounds.X + LeftW + Gap, WindowBounds.Y, CenterW, WindowBounds.Height };
        Surface.FillRectangle(Center, WorkspaceSurfaceColors::DockBackground, 0.0f);

        // Trapezoidal WorkspaceTabStrip class tabs + centered "Frontier · Component Editor"
        const Rectangle2D TabBar { Center.X, Center.Y, Center.Width, TabH };
        Surface.FillRectangle(TabBar, WorkspaceSurfaceColors::TabBarBackground, 0.0f);
        const Components::WorkspaceTabMetrics TabMetrics = Components::ConstructWorkspaceTabMetrics(1.0f);

        const float S = Surface.QueryScale();
        const Point2D O = Surface.QueryOrigin();
        float TabRunRight = TabBar.Right() - 4.0f;
        if (SharedShellRequested && ReservedTopCenterPhysical.Width > 1.0f)
        {
            const float NotchLeftLogical = (ReservedTopCenterPhysical.X - O.X) / std::max(S, 0.01f);
            TabRunRight = std::max(TabBar.X + 200.0f, std::min(TabRunRight, NotchLeftLogical - 12.0f));
        }

        // Choose the first visible class tab so the active tab and the '+' button fit before TabRunRight.
        auto MeasureTabWidth = [&](std::size_t Idx) -> float
        {
            const auto& D = Session.Documents[Idx];
            const std::string L = D.ClassDefinition.Title + (D.Dirty ? " •" : "");
            return std::clamp(Surface.MeasureTextWidth(10.6f, L.c_str()) + 56.0f, 128.0f, 224.0f);
        };
        const std::size_t DocCount = Session.Documents.size();
        std::size_t FirstVisible = std::min(FirstVisibleClassTab, Session.ActiveDocIndex);
        auto FitsFrom = [&](std::size_t Start) -> bool
        {
            float Used = TabBar.X + 6.0f + ((Start > 0u) ? 26.0f : 0.0f) + 34.0f; // reserve '<' chip + '+' add button
            for (std::size_t K = Start; K <= Session.ActiveDocIndex && K < DocCount; ++K)
            {
                Used += MeasureTabWidth(K) + 2.0f;
            }
            return Used <= TabRunRight;
        };
        while (FirstVisible < Session.ActiveDocIndex && !FitsFrom(FirstVisible))
        {
            ++FirstVisible;
        }
        FirstVisibleClassTab = FirstVisible;

        float Tx = TabBar.X + 6.0f;
        if (FirstVisible > 0u)
        {
            const Rectangle2D BackChip { Tx, TabBar.Y + 5.0f, 22.0f, TabBar.Height - 6.0f };
            if (CapsuleButton::ConstructRoundIcon(
                    Surface, BackChip.Center().X, BackChip.Center().Y, ControlIcon::UndoArrow, Ptr).Clicked)
            {
                FirstVisibleClassTab = FirstVisible - 1u;
            }
            Tx += 26.0f;
        }
        for (std::size_t I = FirstVisible; I < Session.Documents.size(); ++I)
        {
            const float RemainingAfter = static_cast<float>(Session.Documents.size() - 1u - I) * 96.0f;
            if (Tx + MeasureTabWidth(I) + 34.0f > TabRunRight && I != Session.ActiveDocIndex)
            {
                if (Tx + 26.0f <= TabRunRight - 30.0f)
                {
                    const Rectangle2D MoreChip { Tx, TabBar.Y + 5.0f, 22.0f, TabBar.Height - 6.0f };
                    if (CapsuleButton::ConstructRoundIcon(
                            Surface, MoreChip.Center().X, MoreChip.Center().Y, ControlIcon::RedoArrow, Ptr).Clicked)
                    {
                        FirstVisibleClassTab = I;
                    }
                    Tx += 26.0f;
                }
                break;
            }
            (void)RemainingAfter;
            const auto& Doc = Session.Documents[I];
            const bool Active = (I == Session.ActiveDocIndex);
            const std::string Label = Doc.ClassDefinition.Title + (Doc.Dirty ? " •" : "");
            const float Tw = std::clamp(Surface.MeasureTextWidth(10.6f, Label.c_str()) + 56.0f, 128.0f, 224.0f);
            const float TabY = TabBar.Y + 4.0f;
            const float TabBodyH = TabBar.Height - 4.0f;
            const Rectangle2D TR { Tx, TabY, Tw, TabBodyH };
            const Components::WorkspaceTabContour Contour = Components::ConstructWorkspaceTabContour(
                Tx, TabY, Tw, TabBodyH, TabMetrics, false);
            if (Contour.VertexCount == 4u)
            {
                const std::array<Point2D, 4> Pts {{
                    { Contour.Vertices[0].X, Contour.Vertices[0].Y },
                    { Contour.Vertices[1].X, Contour.Vertices[1].Y },
                    { Contour.Vertices[2].X, Contour.Vertices[2].Y },
                    { Contour.Vertices[3].X, Contour.Vertices[3].Y },
                }};
                Surface.FillPolygon(Pts, Active ? WorkspaceSurfaceColors::DockBackground : ColorRgba { 16u, 16u, 18u, 255u });
                Surface.StrokeLine(Pts[0], Pts[1], ColorRgba { 38u, 38u, 38u, 255u }, 0.9f);
                Surface.StrokeLine(Pts[1], Pts[2], ColorRgba { 38u, 38u, 38u, 255u }, 0.9f);
                Surface.StrokeLine(Pts[3], Pts[0], ColorRgba { 38u, 38u, 38u, 255u }, 0.9f);
            }
            WorkspaceAppearance::ConstructTruncatedText(
                Surface, Active ? FontWeightClass::Medium : FontWeightClass::Regular,
                { TR.X + 20.0f, TR.Y + 6.0f }, Tw - 42.0f, 10.6f,
                Active ? WorkspaceSurfaceColors::PrimaryInk : WorkspaceSurfaceColors::MutedInk, Label);

            if (ControlAppearance::QueryPointerOver(TR, Ptr) && Ptr.Pressed)
            {
                Session.SelectTab(I);
            }
            Tx += Tw - TabMetrics.AdjacentOverlapPx * 0.5f;
        }

        // Real '+' class-tab button (seats shared Projects capsule immediately to its right)
        const Rectangle2D AddTabRect { Tx + 4.0f, TabBar.Y + 4.0f, 24.0f, TabBar.Height - 4.0f };
        LastAddTabLogicalRect = AddTabRect;
        if (CapsuleButton::ConstructRoundIcon(
                Surface, AddTabRect.Center().X, AddTabRect.Center().Y, ControlIcon::PlusAdd, Ptr).Clicked)
        {
            ExecuteToolDeckDirective(ResolveComponentDirective("edit", "new-class"));
        }
        Tx = AddTabRect.Right() + 6.0f;

        if (!SharedShellRequested)
        {
            const char* AppCap = "Frontier · Component Editor";
            const float AppW = Surface.MeasureTextWidth(10.6f, AppCap);
            if (Tx + 12.0f < TabBar.Center().X - AppW * 0.5f)
            {
                WorkspaceAppearance::ConstructWeightedText(
                    Surface, FontWeightClass::Medium, { TabBar.Center().X - AppW * 0.5f, TabBar.Y + 9.0f },
                    10.6f, WorkspaceSurfaceColors::MutedInk, AppCap);
            }
        }

        const float DrawerH = Session.DrawerExpanded ? 218.0f : 28.0f;
        const Rectangle2D DrawerRect { Center.X, Center.Bottom() - DrawerH, Center.Width, DrawerH };
        const Rectangle2D ViewRect { Center.X, TabBar.Bottom(), Center.Width, std::max(180.0f, DrawerRect.Y - TabBar.Bottom()) };

        Rectangle2D ViewportRenderRect = ViewRect;
        PaneInputReading ViewportInput = Input;
        if (SharedShellRequested)
        {
            auto ToPhys = [&](Rectangle2D R) -> Rectangle2D
            {
                return { O.X + R.X * S, O.Y + R.Y * S, R.Width * S, R.Height * S };
            };

            if (!ExternalBlocking && !DeckFrame.QueryAnyOverlayOpen() &&
                ImGui::GetCurrentContext() != nullptr && !ImGui::GetIO().WantTextInput &&
                ImGui::IsKeyPressed(ImGuiKey_F3, false))
            {
                OpenExclusiveChromeSheet(ChromeSheetKind::View);
            }

            EnableSharedChromeForViewports(true);
            Components::CentralViewportRegionReading Region {};
            Region.ContentPhysicalBounds           = ToPhys(ViewRect);
            Region.PrimaryTabBarPhysicalBounds     = ToPhys(TabBar);
            Region.PrimaryAddButtonPhysicalBounds  = ToPhys(AddTabRect);
            Region.TopCenterReservedPhysicalBounds = ReservedTopCenterPhysical;
            Region.Valid = (ViewRect.Width > 120.0f && ViewRect.Height > 220.0f);

            if (DeckFrame.PresentCentreShell(Region, S, DeltaSeconds, ExternalBlocking))
            {
                if (DeckFrame.AccessDeck().QueryOverlayOpen())
                {
                    ActiveChromeSheet = ChromeSheetKind::None;
                }
                ViewportRenderRect = {
                    ViewRect.X,
                    ViewRect.Y + ToolDeckViewportFrame::ShellHeightPx,
                    ViewRect.Width,
                    std::max(80.0f, ViewRect.Height - ToolDeckViewportFrame::ShellHeightPx)
                };
            }
            if (QueryChromeBlockingActive())
            {
                ViewportInput.PrimaryPointer = {};
                ViewportInput.WheelDeltaY = 0.0f;
                ViewportInput.PointerDeltaX = 0.0f;
                ViewportInput.PointerDeltaY = 0.0f;
            }
        }
        ViewportHost.ExternalOverlayOpen = QueryChromeBlockingActive();
        ViewportHost.Render(Surface, ViewportRenderRect, Session, ViewportInput);
        DrawerPanel.Render(Surface, DrawerRect, Session, Input);
    }

    // 3. Right Dock (320px): Details Inspector
    {
        const Rectangle2D Right { WindowBounds.X + LeftW + Gap + CenterW + Gap, WindowBounds.Y, RightW, WindowBounds.Height };
        Surface.FillRectangle(Right, WorkspaceSurfaceColors::DockBackground, 0.0f);

        const Rectangle2D Bar { Right.X, Right.Y, Right.Width, TabH };
        Surface.FillRectangle(Bar, WorkspaceSurfaceColors::TabBarBackground, 0.0f);
        Surface.FillRectangle({ Bar.X + 6.0f, Bar.Y + 4.0f, 88.0f, TabH - 4.0f }, WorkspaceSurfaceColors::DockBackground, 6.0f);
        WorkspaceAppearance::ConstructWeightedText(
            Surface, FontWeightClass::Medium, { Bar.X + 20.0f, Bar.Y + 10.0f }, 10.8f, WorkspaceSurfaceColors::PrimaryInk, "Details");

        DetailsPanel.Render(Surface, { Right.X, Bar.Bottom(), Right.Width, Right.Height - TabH }, Session, Input, DeltaSeconds);
    }
}


//------------------------------------------------------------------------------------------------------------------------
//                                               SHARED TOOLDECK WIRING (M6)
//------------------------------------------------------------------------------------------------------------------------

bool ComponentWorkspaceHost::VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
{
    const std::string_view G = (Directive.Group != nullptr) ? std::string_view(Directive.Group->Key) : std::string_view{};
    const std::string_view T = (Directive.Tool != nullptr) ? std::string_view(Directive.Tool->Key) : std::string_view{};
    const auto* Doc = Session.InspectActiveDocument();
    if (Doc == nullptr) return false;
    if (G == "edit")
    {
        if (T == "duplicate" || T == "delete" || T == "reset-transform") return Session.QuerySelectionEditable();
        if (T == "compile") return Doc->CompilePermitted;
    }
    if (G == "simulate" && T == "kick")
    {
        return Doc->SelectedToken.Valid() || Doc->ClassDefinition.Storage.QueryOriginToken().Valid();
    }
    return true;
}

void ComponentWorkspaceHost::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (!VerifyToolDeckSupport(Directive))
    {
        return;
    }
    const std::string_view G = (Directive.Group != nullptr) ? std::string_view(Directive.Group->Key) : std::string_view{};
    const std::string_view T = (Directive.Tool != nullptr) ? std::string_view(Directive.Tool->Key) : std::string_view{};

    if (G == "select")
    {
        if (T == "pick") PanToolSelected = false;
        else if (T == "pan") PanToolSelected = true;
        ViewportHost.PanToolActive = PanToolSelected;
    }
    else if (G == "edit")
    {
        if      (T == "duplicate")       Session.DuplicateSelectedComponent();
        else if (T == "delete")          Session.RemoveSelectedComponent();
        else if (T == "reset-transform") Session.ResetSelectedComponentTransform();
        else if (T == "select-origin")   Session.SelectOriginComponent();
        else if (T == "sequence-view")
        {
            Session.ActiveCenterTab = Directive.ToggleOn
                ? CenterViewTab::ExecutionSequence : CenterViewTab::Viewport;
        }
        else if (T == "compile")   Session.CompileActiveDocument();
        else if (T == "new-class") Session.CreateNewClassDocument();
    }
    else if (G == "add")
    {
        using Cat = ComponentClass::ComponentCategory;
        if      (T == "add-pivot")      Session.AddComponentToActive(Cat::TransformPivot,     "TransformPivot");
        else if (T == "add-constraint") Session.AddComponentToActive(Cat::ConstraintInstance, "PhysicsConstraint");
        else if (T == "add-light")      Session.AddComponentToActive(Cat::LightInstance,      "PointLight");
        else if (T == "add-camera")     Session.AddComponentToActive(Cat::CameraInstance,     "PilotCamera");
        else if (T == "add-collider")   Session.AddComponentToActive(Cat::CollisionVolume,    "BoxCollider");
        else if (T == "add-body")       Session.AddComponentToActive(Cat::RigidBodyInstance,  "RigidBody");
    }
    else if (G == "simulate")
    {
        if (T == "play" && Session.SimulationActive != Directive.ToggleOn) Session.ToggleSimulation();
        else if (T == "kick")
        {
            if (auto* Doc = Session.AccessActiveDocument())
            {
                const auto Target = Doc->SelectedToken.Valid()
                    ? Doc->SelectedToken : Doc->ClassDefinition.Storage.QueryOriginToken();
                Session.TriggerConstraintKick(Target);
                Session.StatusNote = "Impulse applied to constraint";
            }
        }
        else if (T == "reset-motion") Session.ResetMotionKinematics();
        else if (T == "drawer")       Session.DrawerExpanded = Directive.ToggleOn;
    }
    else if (G == "navigate")
    {
        if      (T == "focus")     Session.FocusSelectedOrClass();
        else if (T == "turntable") Session.RenderOptions.TurntableEnabled = Directive.ToggleOn;
        else if (T == "dot-floor") Session.RenderOptions.ShowDotFloor = Directive.ToggleOn;
        else if (T == "helpers")   Session.RenderOptions.ShowDebugHelpers = Directive.ToggleOn;
    }
}

void ComponentWorkspaceHost::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    if (std::string_view(Deck.QueryActiveWorkspace().Key) != "ComponentEditor")
    {
        return;
    }
    const std::string_view Exclusive = PanToolSelected ? std::string_view("select/pan") : std::string_view("select/pick");
    const std::size_t Slash = Exclusive.find('/');
    if (Deck.InspectReading().ActiveToolLabel !=
        ((PanToolSelected) ? std::string("Pan") : std::string("Pick & orbit")))
    {
        Deck.SelectActiveTool(Exclusive.substr(0u, Slash), Exclusive.substr(Slash + 1u));
    }

    Deck.AssignToolToggle("edit", "sequence-view", Session.ActiveCenterTab == CenterViewTab::ExecutionSequence);
    Deck.AssignToolToggle("simulate", "play",   Session.SimulationActive);
    Deck.AssignToolToggle("simulate", "drawer", Session.DrawerExpanded);
    Deck.AssignToolToggle("navigate", "turntable", Session.RenderOptions.TurntableEnabled);
    Deck.AssignToolToggle("navigate", "dot-floor", Session.RenderOptions.ShowDotFloor);
    Deck.AssignToolToggle("navigate", "helpers",   Session.RenderOptions.ShowDebugHelpers);

    const int32_t DebugOrd = QueryToolDeckDebugOptionIndex();
    if (DebugOrd != LastSyncedDebugOrdinal)
    {
        ToolShelfExternalReading Reading {};
        Reading.ActiveDebugOrdinal = DebugOrd;
        Deck.ApplyExternalReading(Reading);
        LastSyncedDebugOrdinal = DebugOrd;
    }
}

int32_t ComponentWorkspaceHost::QueryToolDeckDebugOptionIndex() const noexcept
{
    return static_cast<int32_t>(Session.RenderOptions.Channel);
}

void ComponentWorkspaceHost::AssignToolDeckDebugOption(uint32_t OptionIndex)
{
    Session.RenderOptions.Channel = static_cast<GeometricRaster::ComponentEditor::ComponentInspectionChannel>(
        std::min(OptionIndex, 6u));
}

void ComponentWorkspaceHost::ConfigureToolDeckWorkspaceSwitchSink(ToolDeckViewportFrame::WorkspaceSwitchSink Sink)
{
    DeckFrame.ConfigureWorkspaceSwitchSink(std::move(Sink));
}

void ComponentWorkspaceHost::ConfigureProjectReturnSink(ToolDeckViewportFrame::ProjectReturnSink Sink)
{
    DeckFrame.ConfigureProjectReturnSink(std::move(Sink));
}

void ComponentWorkspaceHost::EnableSharedChromeForViewports(bool Enable) noexcept
{
    SharedChromeActive = Enable;
    ViewportHost.SharedChromeActive = Enable;
    ViewportHost.PanToolActive = PanToolSelected;
    if (!Enable)
    {
        ActiveChromeSheet = ChromeSheetKind::None;
        ViewportHost.ExternalOverlayOpen = false;
    }
}

bool ComponentWorkspaceHost::QueryChromeBlockingActive() const
{
    return ActiveChromeSheet != ChromeSheetKind::None || DeckFrame.QueryAnyOverlayOpen();
}

void ComponentWorkspaceHost::RefreshClassLevelEntries()
{
    if (CachedClassDocCount == Session.Documents.size() && CachedActiveDocIndex == Session.ActiveDocIndex &&
        !Session.Documents.empty())
    {
        return;
    }
    CachedClassDocCount  = Session.Documents.size();
    CachedActiveDocIndex = Session.ActiveDocIndex;
    std::vector<LevelSelectorEntry> Entries;
    Entries.reserve(Session.Documents.size());
    for (std::size_t Idx = 0u; Idx < Session.Documents.size(); ++Idx)
    {
        const auto& Def = Session.Documents[Idx].ClassDefinition;
        LevelSelectorEntry E {};
        E.Title        = Def.Title;
        E.Summary      = ComponentClass::ComponentClassDefinition::QueryArchetypeLabel(Def.ClassArchetype);
        E.Kind         = LevelSelectorKind::ProjectVariant;
        E.VariantIndex = static_cast<uint32_t>(Idx);
        E.Symbol       = "Puzzle";
        Entries.push_back(std::move(E));
    }
    DeckFrame.ConfigureLevelEntries(std::move(Entries), static_cast<uint32_t>(Session.ActiveDocIndex));
}

void ComponentWorkspaceHost::PopulateChromeContext(ViewportChromeContext& Context)
{
    RefreshClassLevelEntries();
    const auto* Doc = Session.InspectActiveDocument();
    const auto* SelHdr = (Doc != nullptr) ? Doc->ClassDefinition.Storage.InspectHeader(Doc->SelectedToken) : nullptr;

    char Summary[112] {};
    std::snprintf(
        Summary, sizeof(Summary), "%zu class tabs · %u tris · %.1f ms · %s",
        Session.Documents.size(), Session.LastDrawnTris, Session.LastRenderMs,
        Session.SimulationActive ? "Simulating" : "Edit pose");
    Context.LevelSummary       = Summary;
    Context.ShowPreviewTag     = true;
    Context.PreviewTagLabel    = Session.VulkanReady ? "GPU VULKAN" : "LOCAL";
    Context.ShowExecutionStrip = false;

    Context.ConstructEnabled       = true;
    Context.ConstructLabel         = "Class";
    Context.ConstructShortcutLabel = "";
    Context.FitEnabled             = true;

    Context.ProjectionLabel   = (Session.ActiveCenterTab == CenterViewTab::ExecutionSequence)
        ? std::string("View · Sequence")
        : (Session.RenderOptions.TurntableEnabled ? std::string("View · Turntable") : std::string("View · Orbit"));
    Context.ProjectionSymbol  = "Orbit";
    Context.ProjectionEnabled = true;
    Context.ProjectionOpen    = (ActiveChromeSheet == ChromeSheetKind::View);

    Context.SplitVisible       = false;
    Context.DiagnosticsVisible = true;
    Context.DiagnosticsEnabled = (ActiveChromeSheet == ChromeSheetKind::View) || Session.SimulationActive;

    const auto Labels = InspectChannelLabels();
    const std::size_t ChOrd = std::min(static_cast<std::size_t>(Session.RenderOptions.Channel), Labels.size() - 1u);
    Context.RenderVisible = true;
    Context.RenderLabel   = Labels[ChOrd];
    Context.RenderActive  = (ActiveChromeSheet == ChromeSheetKind::Render);

    Context.CategoryCaption  = (Doc != nullptr)
        ? ("COMPONENT CLASS · " + std::string(ComponentClass::ComponentClassDefinition::QueryArchetypeLabel(Doc->ClassDefinition.ClassArchetype)))
        : std::string("COMPONENT CLASS");
    Context.HeadingTitle     = (SelHdr != nullptr) ? SelHdr->Title
        : ((Doc != nullptr) ? Doc->ClassDefinition.Title : "Component Editor");
    Context.SelectionPresent = (SelHdr != nullptr);
}

void ComponentWorkspaceHost::OpenExclusiveChromeSheet(ChromeSheetKind Sheet) noexcept
{
    ActiveChromeSheet = (ActiveChromeSheet == Sheet) ? ChromeSheetKind::None : Sheet;
    DeckFrame.DismissOverlays();
}

void ComponentWorkspaceHost::HandleChromeResult(const ViewportChromeResult& Result)
{
    LastChromeResult = Result;
    if (Result.LevelsJustOpened)
    {
        ActiveChromeSheet = ChromeSheetKind::None;
    }
    if (Result.ConstructClicked)   OpenExclusiveChromeSheet(ChromeSheetKind::Class);
    if (Result.FitClicked)         Session.FocusSelectedOrClass();
    if (Result.ProjectionClicked)  OpenExclusiveChromeSheet(ChromeSheetKind::View);
    if (Result.DiagnosticsClicked) OpenExclusiveChromeSheet(ChromeSheetKind::View);
    if (Result.RenderClicked)      OpenExclusiveChromeSheet(ChromeSheetKind::Render);
}

void ComponentWorkspaceHost::PresentRow1Accessories(
    PixelSpace&               Surface,
    Rectangle2D               RowBounds,
    const PaneInputReading&   Input,
    std::vector<Rectangle2D>& OutShieldBounds)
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

    const Rectangle2D CompileRect { RightX - 84.0f, CapY, 84.0f, CapH };
    OutShieldBounds.push_back(CompileRect);
    const bool CanCompile = VerifyToolDeckSupport(ResolveComponentDirective("edit", "compile"));
    if (TexturingAppearance::ConstructCapsuleButtonControl(
            Surface, CompileRect, "Compile", Theme, { Cursor.X, Cursor.Y }, Pressed && CanCompile,
            false, !CanCompile, ControlIcon::WrenchRepair, 9.8f, 13.0f,
            OptionalTooltip::FromText("Compile active component class payload.")))
    {
        ExecuteToolDeckDirective(ResolveComponentDirective("edit", "compile"));
    }
    RightX = CompileRect.X - 6.0f;

    const Rectangle2D SimRect { RightX - 68.0f, CapY, 68.0f, CapH };
    OutShieldBounds.push_back(SimRect);
    if (TexturingAppearance::ConstructCapsuleButtonControl(
            Surface, SimRect, Session.SimulationActive ? "Stop" : "Sim", Theme, { Cursor.X, Cursor.Y }, Pressed,
            Session.SimulationActive, false, ControlIcon::MotionActivity, 9.8f, 13.0f,
            OptionalTooltip::FromText("Run or pause live physics preview (Space).")))
    {
        ExecuteToolDeckDirective(ResolveComponentDirective("simulate", "play"));
    }
    RightX = SimRect.X - 6.0f;

    const Rectangle2D AddRect { RightX - 72.0f, CapY, 72.0f, CapH };
    OutShieldBounds.push_back(AddRect);
    if (TexturingAppearance::ConstructCapsuleButtonControl(
            Surface, AddRect, "+ Add", Theme, { Cursor.X, Cursor.Y }, Pressed,
            Session.AddSheetOpen, false, ControlIcon::PlusAdd, 9.8f, 13.0f,
            OptionalTooltip::FromText("Open component Add palette in the left Components dock.")))
    {
        Session.ActiveLeftTab = LeftDockTab::Components;
        Session.AddSheetOpen  = !Session.AddSheetOpen;
        ActiveChromeSheet = ChromeSheetKind::None;
        DeckFrame.DismissOverlays();
    }
}

void ComponentWorkspaceHost::PresentChromeOverlays(
    PixelSpace&               OverlaySurface,
    Rectangle2D               PaneBounds,
    const PaneInputReading&   Input,
    std::vector<Rectangle2D>& OutShieldBounds)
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
        if (!Ptr.Pressed || Sheet.Contains({ Ptr.X, Ptr.Y })) return;
        for (const Rectangle2D& Anchor : Anchors) { if (Anchor.Contains({ Ptr.X, Ptr.Y })) return; }
        ActiveChromeSheet = ChromeSheetKind::None;
    };
    auto RunDir = [&](const char* Group, const char* Tool)
    {
        ExecuteToolDeckDirective(ResolveComponentDirective(Group, Tool));
    };

    if (ActiveChromeSheet == ChromeSheetKind::Class)
    {
        struct Action { const char* Label; ControlIcon Icon; const char* Tool; };
        static constexpr std::array<Action, 15u> Actions {{
            { "COMPONENT CLASS", ControlIcon::Count, nullptr },
            { "Compile class payload", ControlIcon::WrenchRepair, "compile" },
            { "New class tab", ControlIcon::PlusAdd, "new-class" },
            { "ADD COMPONENT", ControlIcon::Count, nullptr },
            { "Transform pivot", ControlIcon::EditFocus, "add-pivot" },
            { "Physics constraint", ControlIcon::PinAnchor, "add-constraint" },
            { "Light source", ControlIcon::SunIllumination, "add-light" },
            { "Pilot camera", ControlIcon::CameraBody, "add-camera" },
            { "Box collider", ControlIcon::CubeShape, "add-collider" },
            { "Rigid body", ControlIcon::VolumeBoxes, "add-body" },
            { "SELECTED PART", ControlIcon::Count, nullptr },
            { "Select spatial origin", ControlIcon::VectorPointer, "select-origin" },
            { "Duplicate part", ControlIcon::CopyDuplicate, "duplicate" },
            { "Reset local transform", ControlIcon::RefreshCycle, "reset-transform" },
            { "Delete part", ControlIcon::TrashDelete, "delete" },
        }};
        std::vector<DropdownDirectiveEntry> Entries;
        Entries.reserve(Actions.size());
        for (const auto& A : Actions)
        {
            DropdownDirectiveEntry E {};
            E.Label = A.Label; E.LeadingIcon = A.Icon;
            E.SectionCaption = (A.Tool == nullptr);
            if (A.Tool != nullptr)
            {
                E.Disabled = !VerifyToolDeckSupport(ResolveComponentDirective("edit", A.Tool)) &&
                             !VerifyToolDeckSupport(ResolveComponentDirective("add", A.Tool));
                if (E.Disabled) E.DisabledReason = "Select a non-root component part first.";
            }
            Entries.push_back(E);
        }
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { LastChromeResult.ConstructButtonBounds.X, LastChromeResult.ConstructButtonBounds.Bottom() + 6.0f }, 236.0f, Entries);
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        int32_t Chosen = -1;
        if (DropdownSelector::ConstructDirectiveSheet(OverlaySurface, Sheet, Entries, Ptr, Chosen).Clicked &&
            Chosen >= 0 && Chosen < static_cast<int32_t>(Actions.size()) && Actions[static_cast<std::size_t>(Chosen)].Tool != nullptr)
        {
            const char* Tool = Actions[static_cast<std::size_t>(Chosen)].Tool;
            const bool AddOp = std::string_view(Tool).starts_with("add-");
            RunDir(AddOp ? "add" : "edit", Tool);
            ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, { LastChromeResult.ConstructButtonBounds });
    }
    else if (ActiveChromeSheet == ChromeSheetKind::View)
    {
        struct Action { const char* Label; const char* Hint; ControlIcon Icon; const char* Group; const char* Tool; uint32_t Sel; };
        static constexpr std::array<Action, 10u> Actions {{
            { "CENTRE VIEW", "", ControlIcon::Count, nullptr, nullptr, 0u },
            { "Assembly sequence", "", ControlIcon::LayoutList, "edit", "sequence-view", 1u },
            { "Payload drawer", "", ControlIcon::LayoutRows, "simulate", "drawer", 2u },
            { "CAMERA & HELPERS", "", ControlIcon::Count, nullptr, nullptr, 0u },
            { "Focus selected / class", "F", ControlIcon::EditFocus, "navigate", "focus", 0u },
            { "Turntable orbit", "", ControlIcon::RefreshCycle, "navigate", "turntable", 3u },
            { "Dot-grid floor", "", ControlIcon::LayoutGrid, "navigate", "dot-floor", 4u },
            { "Joint / light / camera helpers", "", ControlIcon::ShapeStar, "navigate", "helpers", 5u },
            { "Kick constraint", "", ControlIcon::SparklesAntiAliasing, "simulate", "kick", 0u },
            { "Reset motion pose", "", ControlIcon::UndoArrow, "simulate", "reset-motion", 0u },
        }};
        std::vector<DropdownDirectiveEntry> Entries;
        Entries.reserve(Actions.size());
        for (const auto& A : Actions)
        {
            DropdownDirectiveEntry E {};
            E.Label = A.Label; E.ShortcutHint = A.Hint; E.LeadingIcon = A.Icon;
            E.SectionCaption = (A.Group == nullptr);
            if      (A.Sel == 1u) E.Selected = (Session.ActiveCenterTab == CenterViewTab::ExecutionSequence);
            else if (A.Sel == 2u) E.Selected = Session.DrawerExpanded;
            else if (A.Sel == 3u) E.Selected = Session.RenderOptions.TurntableEnabled;
            else if (A.Sel == 4u) E.Selected = Session.RenderOptions.ShowDotFloor;
            else if (A.Sel == 5u) E.Selected = Session.RenderOptions.ShowDebugHelpers;
            Entries.push_back(E);
        }
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { LastChromeResult.ProjectionButtonBounds.X, LastChromeResult.ProjectionButtonBounds.Bottom() + 6.0f }, 248.0f, Entries);
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        int32_t Chosen = -1;
        if (DropdownSelector::ConstructDirectiveSheet(OverlaySurface, Sheet, Entries, Ptr, Chosen).Clicked &&
            Chosen >= 0 && Chosen < static_cast<int32_t>(Actions.size()) && Actions[static_cast<std::size_t>(Chosen)].Group != nullptr)
        {
            const auto& A = Actions[static_cast<std::size_t>(Chosen)];
            RunDir(A.Group, A.Tool);
            if (A.Sel == 0u) ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, { LastChromeResult.ProjectionButtonBounds });
    }
    else if (ActiveChromeSheet == ChromeSheetKind::Render)
    {
        const auto Labels = InspectChannelLabels();
        std::vector<DropdownDirectiveEntry> Entries;
        DropdownDirectiveEntry Cap {};
        Cap.Label = "INSPECTION CHANNEL"; Cap.SectionCaption = true;
        Entries.push_back(Cap);
        for (std::size_t Idx = 0u; Idx < Labels.size(); ++Idx)
        {
            DropdownDirectiveEntry E {};
            E.Label = Labels[Idx];
            E.Selected = (Idx == static_cast<std::size_t>(Session.RenderOptions.Channel));
            Entries.push_back(E);
        }
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { LastChromeResult.RenderButtonBounds.X, LastChromeResult.RenderButtonBounds.Bottom() + 6.0f }, 224.0f, Entries);
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        int32_t Chosen = -1;
        if (DropdownSelector::ConstructDirectiveSheet(OverlaySurface, Sheet, Entries, Ptr, Chosen).Clicked &&
            Chosen >= 1 && Chosen <= static_cast<int32_t>(Labels.size()))
        {
            AssignToolDeckDebugOption(static_cast<uint32_t>(Chosen - 1));
            ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, { LastChromeResult.RenderButtonBounds });
    }
}

} // namespace Frontier::Workspaces::ComponentEditor

