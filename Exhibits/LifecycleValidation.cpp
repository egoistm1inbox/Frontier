/*============================================================================================================================================
                                                          LIFECYCLEVALIDATION.CPP
============================================================================================================================================*/
// 🧩 End-to-end validation for LifecycleSequence, RuntimeLifecycle, WorkspaceLifecycle, and EditorLifecycle

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Configuration/BuildConfiguration.h"
#include "Engine/Components/Controls/ControlAppearance.h"
#include "Engine/Components/Controls/DropdownSelector.h"
#include "Engine/Components/Overlays/ToolDeckRepository.h"
#include "Engine/Components/Overlays/ToolShelf.h"
#include "Engine/Components/PixelSpace.h"
#include "Engine/Lifecycle/EditorLifecycle.h"
#include "Engine/Lifecycle/LifecycleSequence.h"
#include "Engine/Lifecycle/RuntimeLifecycle.h"
#include "Engine/Lifecycle/WorkspaceLifecycle.h"
#include "Exhibits/SoftwareCanvasRasterizer.h"

#include <imgui.h>

#include <array>
#include <cstdio>
#include <filesystem>
#include <string>
#include <vector>

namespace
{

//------------------------------------------------------------------------------------------------------------------------
//                                                    VALIDATION HELPERS
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] bool VerifyCondition(bool Condition, const char* Description)
{
    if (!Condition)
    {
        std::fprintf(stderr, "[LifecycleValidation] FAILED: %s\n", Description);
        return false;
    }
    return true;
}

//------------------------------------------------------------------------------------------------------------------------
//                                            TEST 1: LIFECYCLESEQUENCE ORDERING
//------------------------------------------------------------------------------------------------------------------------

struct RecordedParticipant
{
    std::string               Identifier {};
    std::vector<std::string>* EventLog   = nullptr;
    bool                      FailOnInit = false;
    uint32_t                  TickTotal  = 0u;

    [[nodiscard]] bool Initialize() noexcept
    {
        if (EventLog != nullptr)
        {
            EventLog->push_back("Init:" + Identifier);
        }
        return !FailOnInit;
    }

    void Tick(double Δt) noexcept
    {
        if (Δt > 0.0)
        {
            ++TickTotal;
        }
        if (EventLog != nullptr)
        {
            EventLog->push_back("Tick:" + Identifier);
        }
    }

    void Suspend() noexcept
    {
        if (EventLog != nullptr)
        {
            EventLog->push_back("Suspend:" + Identifier);
        }
    }

    void Resume() noexcept
    {
        if (EventLog != nullptr)
        {
            EventLog->push_back("Resume:" + Identifier);
        }
    }

    void Finalize() noexcept
    {
        if (EventLog != nullptr)
        {
            EventLog->push_back("Finalize:" + Identifier);
        }
    }
};

static_assert(
    Frontier::Lifecycle::SuspendableParticipant<RecordedParticipant>,
    "RecordedParticipant must satisfy the SuspendableParticipant C++20 concept.");

[[nodiscard]] bool ValidateDeterministicSequenceRollback()
{
    using Frontier::Lifecycle::LifecyclePhase;
    using Frontier::Lifecycle::LifecycleSequence;

    // 1A: Forward Initialize -> Tick -> Reverse Suspend -> Forward Resume -> Reverse Finalize
    {
        std::vector<std::string> Events;
        RecordedParticipant      Alpha{ "Alpha", &Events, false, 0u };
        RecordedParticipant      Beta{ "Beta", &Events, false, 0u };
        RecordedParticipant      Gamma{ "Gamma", &Events, false, 0u };

        LifecycleSequence Sequence;
        const uint32_t    SlotAlpha = Sequence.RegisterParticipant("Alpha", Alpha);
        const uint32_t    SlotBeta  = Sequence.RegisterParticipant("Beta", Beta);
        const uint32_t    SlotGamma = Sequence.RegisterParticipant("Gamma", Gamma);
        if (!VerifyCondition(SlotAlpha == 0u && SlotBeta == 1u && SlotGamma == 2u, "Sequential participant slot indices"))
        {
            return false;
        }

        if (!VerifyCondition(Sequence.Initialize(), "Sequence Initialize succeeds") ||
            !VerifyCondition(Sequence.QueryPhase() == LifecyclePhase::Active, "Phase == Active"))
        {
            return false;
        }

        Sequence.Tick(1.0 / 60.0);
        if (!VerifyCondition(Sequence.Suspend(), "Sequence Suspend succeeds") ||
            !VerifyCondition(Sequence.QueryPhase() == LifecyclePhase::Suspended, "Phase == Suspended"))
        {
            return false;
        }

        // Tick while Suspended must be ignored
        Sequence.Tick(1.0 / 60.0);
        if (!VerifyCondition(Alpha.TickTotal == 1u && Gamma.TickTotal == 1u, "Suspended sequence skips Tick"))
        {
            return false;
        }

        if (!VerifyCondition(Sequence.Resume(), "Sequence Resume succeeds"))
        {
            return false;
        }

        Sequence.Finalize();
        if (!VerifyCondition(Sequence.QueryPhase() == LifecyclePhase::Finalized, "Phase == Finalized"))
        {
            return false;
        }

        const std::vector<std::string> Expected = {
            "Init:Alpha",     "Init:Beta",      "Init:Gamma",
            "Tick:Alpha",     "Tick:Beta",      "Tick:Gamma",
            "Suspend:Gamma",  "Suspend:Beta",   "Suspend:Alpha",
            "Resume:Alpha",   "Resume:Beta",    "Resume:Gamma",
            "Finalize:Gamma", "Finalize:Beta",  "Finalize:Alpha",
        };
        if (!VerifyCondition(Events == Expected, "Deterministic forward/reverse ordering matches exact trace"))
        {
            return false;
        }
    }

    // 1B: Partial failure rollback (Gamma fails -> Beta then Alpha finalized in reverse)
    {
        std::vector<std::string> RollbackEvents;
        RecordedParticipant      Alpha{ "Alpha", &RollbackEvents, false, 0u };
        RecordedParticipant      Beta{ "Beta", &RollbackEvents, false, 0u };
        RecordedParticipant      BrokenGamma{ "Gamma", &RollbackEvents, true, 0u };

        LifecycleSequence Sequence;
        (void)Sequence.RegisterParticipant("Alpha", Alpha);
        (void)Sequence.RegisterParticipant("Beta", Beta);
        (void)Sequence.RegisterParticipant("Gamma", BrokenGamma);

        const bool                     Initialized      = Sequence.Initialize();
        const std::vector<std::string> ExpectedRollback = {
            "Init:Alpha",
            "Init:Beta",
            "Init:Gamma",
            "Finalize:Beta",
            "Finalize:Alpha",
        };

        if (!VerifyCondition(!Initialized, "Sequence.Initialize returns false when Gamma fails") ||
            !VerifyCondition(Sequence.QueryPhase() == LifecyclePhase::Dormant, "Failed Initialize rolls back to Dormant") ||
            !VerifyCondition(Sequence.InspectMetrics().ActiveCount == 0u, "ActiveCount == 0 after rollback") ||
            !VerifyCondition(RollbackEvents == ExpectedRollback, "Reverse rollback finalizes Beta then Alpha only"))
        {
            return false;
        }
    }

    return true;
}

//------------------------------------------------------------------------------------------------------------------------
//                                            TEST 2: RUNTIMELIFECYCLE GAME LOOP
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] bool ValidateRuntimeLifecycleLoop()
{
    using Frontier::Lifecycle::LifecyclePhase;
    using Frontier::Lifecycle::RuntimeLifecycle;
    using Frontier::Lifecycle::RuntimeLoopConfiguration;
    using Frontier::Windowing::WindowConfigurationDescriptor;

    std::vector<std::string> DomainTrace;
    RecordedParticipant      SimulationDomain{ "SimulationSpace", &DomainTrace, false, 0u };
    RecordedParticipant      AudioDomain{ "AudioSpace", &DomainTrace, false, 0u };
    RecordedParticipant      RasterDomain{ "GeometricRaster", &DomainTrace, false, 0u };

    RuntimeLifecycle Runtime;
    (void)Runtime.RegisterDomainParticipant("SimulationSpace", SimulationDomain);
    (void)Runtime.RegisterDomainParticipant("AudioSpace", AudioDomain);
    (void)Runtime.RegisterDomainParticipant("GeometricRaster", RasterDomain);

    RuntimeLoopConfiguration Config{};
    Config.WindowDescriptor     = WindowConfigurationDescriptor::ConstructGameWindow("Frontier Game", 1280u, 720u);
    Config.DefaultStepSeconds   = 1.0 / 120.0;
    Config.MaximumStepSeconds   = 0.05;
    Config.SuspendWhenMinimized = true;
    Config.PreferHeadlessWindow = true;

    if (!VerifyCondition(Runtime.Initialize(Config), "RuntimeLifecycle Initialize"))
    {
        return false;
    }

    const uint32_t Executed = Runtime.ExecuteBoundedLoop(4u, 1.0 / 120.0);
    if (!VerifyCondition(Executed == 4u, "ExecuteBoundedLoop ran 4 ticks") ||
        !VerifyCondition(SimulationDomain.TickTotal == 4u && RasterDomain.TickTotal == 4u, "All runtime domains ticked 4 times"))
    {
        return false;
    }

    // Minimized window auto-suspends RuntimeLifecycle when SuspendWhenMinimized == true
    auto* Headless = Runtime.AccessHeadlessWindow();
    if (!VerifyCondition(Headless != nullptr, "AccessHeadlessWindow returns bound HeadlessPlatformWindow"))
    {
        return false;
    }

    Headless->ResizeSurface(0u, 0u, 1.0f);
    (void)Runtime.ExecuteSingleTick(1.0 / 120.0);
    if (!VerifyCondition(Runtime.QueryPhase() == LifecyclePhase::Suspended, "Minimized window suspends RuntimeLifecycle") ||
        !VerifyCondition(SimulationDomain.TickTotal == 4u, "Suspended RuntimeLifecycle pauses domain ticks"))
    {
        return false;
    }

    Headless->ResizeSurface(1280u, 720u, 1.0f);
    (void)Runtime.ExecuteSingleTick(1.0 / 120.0);
    if (!VerifyCondition(Runtime.QueryPhase() == LifecyclePhase::Active, "Restored window resumes RuntimeLifecycle") ||
        !VerifyCondition(SimulationDomain.TickTotal == 5u, "Resumed RuntimeLifecycle ticks domains again"))
    {
        return false;
    }

    Runtime.Finalize();
    return VerifyCondition(!Runtime.QueryRunning(), "RuntimeLifecycle Finalize stops running loop");
}

//------------------------------------------------------------------------------------------------------------------------
//                                           TEST 3: WORKSPACELIFECYCLE SESSIONS
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] bool ValidateWorkspaceLifecycleMultiDocument()
{
    using Frontier::Lifecycle::WorkspaceDocumentDescriptor;
    using Frontier::Lifecycle::WorkspaceLifecycle;
    using Frontier::Lifecycle::WorkspaceSessionToken;

    WorkspaceLifecycle Workspace;
    if (!VerifyCondition(Workspace.Initialize(false), "WorkspaceLifecycle Initialize(false)") ||
        !VerifyCondition(Workspace.OpenSessionCount() == 0u, "Starts with 0 open sessions when requested"))
    {
        return false;
    }

    WorkspaceDocumentDescriptor FirstDoc{};
    FirstDoc.DocumentTitle = "ChassisAssembly";

    WorkspaceDocumentDescriptor SecondDoc{};
    SecondDoc.DocumentTitle = "SuspensionRig";

    const WorkspaceSessionToken TokenA = Workspace.OpenSession(FirstDoc);
    const WorkspaceSessionToken TokenB = Workspace.OpenSession(SecondDoc);

    if (!VerifyCondition(TokenA.Valid() && TokenB.Valid(), "Both workspace session tokens valid") ||
        !VerifyCondition(Workspace.OpenSessionCount() == 2u, "2 open workspace sessions") ||
        !VerifyCondition(Workspace.QueryActiveSession() == TokenB, "Second session is active"))
    {
        return false;
    }

    // Default startup scene inside every session MUST be empty (0 entries)
    const auto* ActivePanes = Workspace.InspectSessionPanes(TokenB);
    if (!VerifyCondition(ActivePanes != nullptr, "InspectSessionPanes returns valid panes") ||
        !VerifyCondition(ActivePanes->Outliner.QueryTotalCount() == 0u, "Default workspace session starts with 0 Outliner entries"))
    {
        return false;
    }

    // Revision undo/redo & save tracking
    if (!VerifyCondition(Workspace.RecordRevision(TokenB, "Construct WheelHub") == 1u, "RecordRevision -> 1") ||
        !VerifyCondition(Workspace.RecordRevision(TokenB, "Transform WheelHub") == 2u, "RecordRevision -> 2") ||
        !VerifyCondition(Workspace.InspectSession(TokenB).Modified, "Session marked Modified after revision") ||
        !VerifyCondition(Workspace.StepBackwardRevision(TokenB), "StepBackwardRevision succeeds") ||
        !VerifyCondition(Workspace.InspectSession(TokenB).RevisionCursor == 1u, "RevisionCursor == 1 after step back") ||
        !VerifyCondition(Workspace.StepForwardRevision(TokenB), "StepForwardRevision succeeds"))
    {
        return false;
    }

    Workspace.MarkSessionSaved(TokenB);
    if (!VerifyCondition(!Workspace.InspectSession(TokenB).Modified, "Modified cleared after MarkSessionSaved"))
    {
        return false;
    }

    Workspace.Tick(1.0 / 60.0);

    // Closing active TokenB falls back to TokenA and invalidates stale TokenB
    if (!VerifyCondition(Workspace.CloseSession(TokenB), "CloseSession(TokenB)") ||
        !VerifyCondition(Workspace.InspectSessionPanes(TokenB) == nullptr, "Closed TokenB rejected by generation check") ||
        !VerifyCondition(Workspace.QueryActiveSession() == TokenA, "Active session falls back to TokenA"))
    {
        return false;
    }

    Workspace.Finalize();
    return true;
}

//------------------------------------------------------------------------------------------------------------------------
//                                        TEST 4: EDITORLIFECYCLE AUTHORING ORCHESTRATION
//------------------------------------------------------------------------------------------------------------------------

#if FRONTIER_EDITOR_ENABLED
[[nodiscard]] bool ValidateEditorLifecycleExhibit(const std::filesystem::path& OutputDirectory)
{
    using Frontier::Lifecycle::EditorLifecycle;
    using Frontier::Lifecycle::EditorStartupConfiguration;
    using Frontier::Windowing::WindowConfigurationDescriptor;

    std::filesystem::create_directories(OutputDirectory);

    IMGUI_CHECKVERSION();
    ImGuiContext* Context = ImGui::CreateContext();
    ImGui::SetCurrentContext(Context);
    ImGuiIO& Io = ImGui::GetIO();
    Io.IniFilename  = nullptr;
    Io.LogFilename  = nullptr;
    Io.ConfigFlags |= ImGuiConfigFlags_DockingEnable;
    Io.DisplaySize  = ImVec2(1440.0f, 900.0f);

    EditorLifecycle     Editor;
    RecordedParticipant GpuOverlayHook{ "SelectionSilhouetteOverlay", nullptr, false, 0u };
    const uint32_t      OverlaySlot = Editor.RegisterGpuViewportOverlay("SelectionSilhouetteOverlay", GpuOverlayHook);
    if (!VerifyCondition(OverlaySlot == 0u, "RegisterGpuViewportOverlay assigns slot 0"))
    {
        ImGui::DestroyContext(Context);
        return false;
    }

    EditorStartupConfiguration Config{};
    Config.WindowDescriptor   = WindowConfigurationDescriptor::ConstructApplicationWindow("Frontier", 1440u, 900u);
    Config.FontRepositoryRoot = Frontier::Exhibits::ResolveRepositoryRootPath() / "EngineContent/FontsArchives";

    if (!VerifyCondition(Editor.Initialize(Config), "EditorLifecycle Initialize succeeds"))
    {
        ImGui::DestroyContext(Context);
        return false;
    }

    unsigned char* AtlasPixels = nullptr;
    int            AtlasWidth  = 0;
    int            AtlasHeight = 0;
    Io.Fonts->GetTexDataAsRGBA32(&AtlasPixels, &AtlasWidth, &AtlasHeight);

    // Verify empty default startup scene inside EditorLifecycle
    const auto  ActiveSession = Editor.AccessWorkspaces().QueryActiveSession();
    const auto* SessionPanes  = Editor.AccessWorkspaces().InspectSessionPanes(ActiveSession);
    auto*       MutablePanes  = Editor.AccessWorkspaces().AccessSessionPanes(ActiveSession);
    if (!VerifyCondition(
            SessionPanes != nullptr && SessionPanes->Outliner.QueryTotalCount() == 0u,
            "EditorLifecycle starts with 0 scene entries"))
    {
        Editor.Finalize();
        ImGui::DestroyContext(Context);
        return false;
    }

    Frontier::Exhibits::SoftwareRasterCanvas Canvas(1440, 900, { 14, 14, 16, 255 });
    for (int WarmupStep = 0; WarmupStep < 3; ++WarmupStep)
    {
        (void)Editor.ExecuteAuthoringTick(1.0 / 60.0);
        Io.DisplaySize = ImVec2(1440.0f, 900.0f);
        Io.DeltaTime   = 1.0f / 60.0f;
        ImGui::NewFrame();
        Editor.PresentPrimaryEditorImGui(1.0 / 60.0);
        ImGui::Render();
        if (WarmupStep == 2)
        {
            Canvas.Clear({ 14, 14, 16, 255 });
            Canvas.RasterizeImGuiBatches(ImGui::GetDrawData());
        }
    }

    const bool WroteExhibit = Canvas.WritePngFile(OutputDirectory / "01-EditorLifecycleWorkspace.png");
    if (!VerifyCondition(WroteExhibit, "01-EditorLifecycleWorkspace.png written") ||
        !VerifyCondition(GpuOverlayHook.TickTotal == 3u, "GPU .slang viewport overlay participant ticked 3 times") ||
        !VerifyCondition(Editor.InspectReading().RegisteredPaneCount == 3u, "RegisteredPaneCount == 3 (Outliner, Viewport, Inspector)") ||
        !VerifyCondition(!Editor.InspectReading().ContentBrowserOpen, "ContentBrowser starts closed behind bottom notch"))
    {
        Editor.Finalize();
        ImGui::DestroyContext(Context);
        return false;
    }

    if (!VerifyCondition(MutablePanes != nullptr, "Scene session panes are available for ToolDeck input"))
    {
        Editor.Finalize();
        ImGui::DestroyContext(Context);
        return false;
    }

    Editor.PopulateShowcaseGallerySession(640u, 384u);
    if (!VerifyCondition(
            MutablePanes->Outliner.QueryTotalCount() > 0u,
            "Showcase Gallery session populates Outliner entries for ToolDeck directives"))
    {
        Editor.Finalize();
        ImGui::DestroyContext(Context);
        return false;
    }

    auto RenderViewportStep = [&](Frontier::Rectangle2D Bounds, const Frontier::PaneInputReading& Reading)
    {
        Frontier::ControlAppearance::ClearHoveredTooltip();
        Io.DisplaySize = ImVec2(Bounds.Width, Bounds.Height);
        Io.DeltaTime   = 1.0f / 60.0f;
        ImGui::NewFrame();
        Frontier::PixelSpace Surface(ImGui::GetForegroundDrawList(), { 0.0f, 0.0f }, 1.0f);
        MutablePanes->Viewport.Render(Surface, Bounds, Reading, 1.0 / 60.0, &Surface);
        ImGui::Render();
    };
    auto ClickViewportAt = [&](Frontier::Rectangle2D Bounds, Frontier::Point2D Target)
    {
        Frontier::PaneInputReading Press{};
        Press.PrimaryPointer.X       = Target.X;
        Press.PrimaryPointer.Y       = Target.Y;
        Press.PrimaryPointer.Enabled = true;
        Press.PrimaryPointer.Down    = true;
        Press.PrimaryPointer.Pressed = true;
        RenderViewportStep(Bounds, Press);

        Frontier::PaneInputReading Release{};
        Release.PrimaryPointer.X        = Target.X;
        Release.PrimaryPointer.Y        = Target.Y;
        Release.PrimaryPointer.Enabled  = true;
        Release.PrimaryPointer.Released = true;
        RenderViewportStep(Bounds, Release);
    };
    auto PulseDeckKey = [&](Frontier::Rectangle2D Bounds, Frontier::PaneInputReading Reading)
    {
        Reading.KeyboardFocused        = true;
        Reading.PrimaryPointer.Enabled = false;
        RenderViewportStep(Bounds, Reading);
        RenderViewportStep(Bounds, {});
    };

    // 1. Four-row 192px chrome + deterministic rank-fold planner.
    constexpr Frontier::Rectangle2D WideViewportBounds { 0.0f, 0.0f, 1280.0f, 760.0f };
    RenderViewportStep(WideViewportBounds, {});
    const Frontier::ToolDeckWorkspaceEntry* SceneWorkspace = Frontier::ToolDeckRepository::FindWorkspace("Scene");
    const auto WideFoldPlan  = Frontier::ToolCluster::PlanToolFolds(SceneWorkspace->Groups, 2400.0f);
    const auto TightFoldPlan = Frontier::ToolCluster::PlanToolFolds(SceneWorkspace->Groups, 220.0f);
    uint32_t TightFoldedCount = 0u;
    for (uint32_t G = 0u; G < TightFoldPlan.ShownGroupCount; ++G)
    {
        if (TightFoldPlan.Folded[G])
        {
            ++TightFoldedCount;
        }
    }

    constexpr Frontier::Rectangle2D NarrowViewportBounds { 0.0f, 0.0f, 520.0f, 640.0f };
    RenderViewportStep(NarrowViewportBounds, {});
    const Frontier::ToolShelfReading NarrowDeckReading = MutablePanes->Viewport.InspectToolShelf().InspectReading();
    RenderViewportStep(WideViewportBounds, {});

    if (!VerifyCondition(
            SceneWorkspace != nullptr &&
                MutablePanes->Viewport.QueryLastCanvasTopY() == 194.0f &&
                MutablePanes->Viewport.QueryLastCanvasPaneBounds().Y == 194.0f,
            "ViewportPanel renders 50px scene + 44px construct + 46px heading + 52px deck = 192px chrome above canvas") ||
        !VerifyCondition(
            WideFoldPlan.ShownGroupCount == SceneWorkspace->Groups.size() &&
                (TightFoldedCount > 0u || TightFoldPlan.ShownGroupCount < SceneWorkspace->Groups.size()),
            "PlanToolFolds keeps all 7 Scene groups inline at 2400px and folds/overflows at 220px") ||
        !VerifyCondition(
            NarrowDeckReading.FoldedGroupCount > 0u || NarrowDeckReading.ShownGroupCount < SceneWorkspace->Groups.size(),
            "Narrow 520px viewport folds Scene tool groups via live ToolShelf telemetry"))
    {
        Editor.Finalize();
        ImGui::DestroyContext(Context);
        return false;
    }

    // 2. Workspace capsule opens 330px picker with all 20 workspaces + 3 default pins.
    Frontier::ToolShelf& SceneDeck = MutablePanes->Viewport.AccessToolShelf();
    ClickViewportAt(WideViewportBounds, SceneDeck.QueryWorkspaceCapsuleBounds().Center());
    Frontier::ToolShelfReading PickerReading = SceneDeck.InspectReading();
    if (!VerifyCondition(
            PickerReading.PickerOpen && PickerReading.VisiblePickerRows == 20u && PickerReading.PinnedCount == 3u,
            "Clicking the workspace capsule opens picker with 20 workspace rows and 3 default pins"))
    {
        Editor.Finalize();
        ImGui::DestroyContext(Context);
        return false;
    }

    {
        RenderViewportStep(WideViewportBounds, {});
        Frontier::Exhibits::SoftwareRasterCanvas PickerCanvas(1280, 760, { 14, 14, 16, 255 });
        PickerCanvas.RasterizeImGuiBatches(ImGui::GetDrawData());
        if (!VerifyCondition(
                PickerCanvas.WritePngFile(OutputDirectory / "02-ToolDeckWorkspacePicker.png"),
                "02-ToolDeckWorkspacePicker.png written with four-row chrome and 20-row picker"))
        {
            Editor.Finalize();
            ImGui::DestroyContext(Context);
            return false;
        }
    }

    // 3. Unhosted workspace refusal ("hair" -> Hair & fur has ToolDeckHostSurface::None).
    {
        Frontier::PaneInputReading TypeHair{};
        TypeHair.TypedUtf8 = "hair";
        PulseDeckKey(WideViewportBounds, TypeHair);
        PickerReading = SceneDeck.InspectReading();
        for (uint32_t Step = 0u; Step < PickerReading.VisiblePickerRows && PickerReading.CursorWorkspaceKey != "Hair"; ++Step)
        {
            Frontier::PaneInputReading Down{};
            Down.ArrowDownPressed = true;
            RenderViewportStep(WideViewportBounds, Down);
            PickerReading = SceneDeck.InspectReading();
        }
        Frontier::PaneInputReading Commit{};
        Commit.EnterPressed = true;
        PulseDeckKey(WideViewportBounds, Commit);
        if (!VerifyCondition(
                PickerReading.CursorWorkspaceKey == "Hair" &&
                    SceneDeck.InspectReading().PickerOpen &&
                    SceneDeck.InspectReading().WorkspaceKey == "Scene",
                "Unhosted Hair workspace row is searchable but Enter refuses activation and keeps Scene active"))
        {
            Editor.Finalize();
            ImGui::DestroyContext(Context);
            return false;
        }
    }

    // 4. Live "frac" search + Enter queues a deferred host switch (never tears down inside ImGui draw).
    {
        Frontier::PaneInputReading SelectAll{};
        SelectAll.ControlHeld = true;
        SelectAll.ShortcutAll = true;
        RenderViewportStep(WideViewportBounds, SelectAll);

        Frontier::PaneInputReading TypeFrac{};
        TypeFrac.TypedUtf8 = "frac";
        PulseDeckKey(WideViewportBounds, TypeFrac);
        PickerReading = SceneDeck.InspectReading();

        Frontier::PaneInputReading Commit{};
        Commit.EnterPressed = true;
        RenderViewportStep(WideViewportBounds, Commit);
        if (!VerifyCondition(
                PickerReading.SearchText == "frac" && PickerReading.VisiblePickerRows == 1u &&
                    PickerReading.CursorWorkspaceKey == "Fracture",
                "Live picker search 'frac' narrows 20 workspaces to Fracture") ||
            !VerifyCondition(
                !SceneDeck.InspectReading().PickerOpen &&
                    Editor.QueryActiveAuthoringWorkspace() == Frontier::Lifecycle::EditorAuthoringWorkspace::Scene &&
                    Editor.QueryToolDeckLevelSwitchPending(),
                "Enter on Fracture closes picker and defers workspace activation until the next lifecycle tick"))
        {
            Editor.Finalize();
            ImGui::DestroyContext(Context);
            return false;
        }
    }

    Frontier::ControlAppearance::ClearHoveredTooltip();
    (void)Editor.ExecuteAuthoringTick(1.0 / 60.0);
    if (!VerifyCondition(
            Editor.QueryActiveAuthoringWorkspace() == Frontier::Lifecycle::EditorAuthoringWorkspace::Fracture &&
                !Editor.QueryToolDeckLevelSwitchPending(),
            "ExecuteAuthoringTick drains the deferred ToolDeck switch into the integrated Fracture workspace"))
    {
        Editor.Finalize();
        ImGui::DestroyContext(Context);
        return false;
    }

    Io.DisplaySize = ImVec2(1440.0f, 900.0f);
    Io.DeltaTime   = 1.0f / 60.0f;
    ImGui::NewFrame();
    Editor.PresentPrimaryEditorImGui(1.0 / 60.0);
    ImGui::Render();
    Canvas.Clear({ 14, 14, 16, 255 });
    Canvas.RasterizeImGuiBatches(ImGui::GetDrawData());
    if (!VerifyCondition(
            Canvas.WritePngFile(OutputDirectory / "03-FractureWorkspaceActive.png"),
            "03-FractureWorkspaceActive.png written after deferred ToolDeck switch"))
    {
        Editor.Finalize();
        ImGui::DestroyContext(Context);
        return false;
    }

    if (!VerifyCondition(
            Editor.ActivateAuthoringWorkspace(Frontier::Lifecycle::EditorAuthoringWorkspace::Scene) &&
                Editor.QueryActiveAuthoringWorkspace() == Frontier::Lifecycle::EditorAuthoringWorkspace::Scene,
            "Fracture workspace returns to Scene through the workspace transition path"))
    {
        Editor.Finalize();
        ImGui::DestroyContext(Context);
        return false;
    }

    // 5. Global tool shortcuts (W / E) + protected primary-camera delete refusal.
    {
        Frontier::PaneInputReading MoveKey{};
        MoveKey.TypedUtf8        = "w";
        MoveKey.KeyboardFocused    = true;
        MoveKey.PrimaryPointer.Enabled = false;
        RenderViewportStep(WideViewportBounds, MoveKey);
        const bool MoveConsumed =
            SceneDeck.InspectReading().ShortcutConsumed &&
            SceneDeck.InspectReading().ActiveToolLabel == "Move" &&
            Editor.AccessTransformGizmo().QueryHandleFilter() == Frontier::Editor::GizmoHandleFilter::TranslateOnly;

        Frontier::PaneInputReading RotateKey{};
        RotateKey.TypedUtf8        = "e";
        RotateKey.KeyboardFocused    = true;
        RotateKey.PrimaryPointer.Enabled = false;
        RenderViewportStep(WideViewportBounds, RotateKey);
        const bool RotateConsumed =
            SceneDeck.InspectReading().ShortcutConsumed &&
            SceneDeck.InspectReading().ActiveToolLabel == "Rotate" &&
            Editor.AccessTransformGizmo().QueryHandleFilter() == Frontier::Editor::GizmoHandleFilter::RotateOnly;

        const Frontier::OutlinerSlotToken CameraToken = Editor.AccessShowcaseScene()->EditorCameraToken;
        MutablePanes->Outliner.SelectSingle(CameraToken);
        const bool DeleteBlocked = !SceneDeck.VerifyToolSupported("edit", "delete");
        Frontier::PaneInputReading DeleteKey{};
        DeleteKey.DeletePressed = true;
        PulseDeckKey(WideViewportBounds, DeleteKey);

        if (!VerifyCondition(MoveConsumed && RotateConsumed, "ToolShelf W / E shortcuts drive TransformGizmo TranslateOnly / RotateOnly") ||
            !VerifyCondition(
                DeleteBlocked && MutablePanes->Outliner.FindEntry(CameraToken) != nullptr,
                "Protected primary editor camera refuses ToolDeck Delete and remains in the Outliner"))
        {
            Editor.Finalize();
            ImGui::DestroyContext(Context);
            return false;
        }
    }

    // 6. LevelSelector sheet: keyboard steering, disabled 'New level' refusal, deferred level switch.
    {
        Frontier::LevelSelector& Levels = MutablePanes->Viewport.AccessLevelSelector();
        RenderViewportStep(WideViewportBounds, {});
        ClickViewportAt(WideViewportBounds, Levels.QueryButtonBounds().Center());
        if (!VerifyCondition(
                Levels.QueryOpen() && Levels.QueryEntryCount() == 4u && Levels.QueryActiveIndex() == 0u,
                "Clicking the 40px level switcher opens LEVELS sheet with 3 levels + disabled New level footer"))
        {
            Editor.Finalize();
            ImGui::DestroyContext(Context);
            return false;
        }

        RenderViewportStep(WideViewportBounds, {});
        Frontier::Exhibits::SoftwareRasterCanvas LevelCanvas(1280, 760, { 14, 14, 16, 255 });
        LevelCanvas.RasterizeImGuiBatches(ImGui::GetDrawData());
        if (!VerifyCondition(
                LevelCanvas.WritePngFile(OutputDirectory / "04-LevelSelectorSheet.png"),
                "04-LevelSelectorSheet.png written with LEVELS sheet open"))
        {
            Editor.Finalize();
            ImGui::DestroyContext(Context);
            return false;
        }

        Frontier::PaneInputReading WrapUp{};
        WrapUp.ArrowUpPressed = true;
        RenderViewportStep(WideViewportBounds, WrapUp);
        Frontier::PaneInputReading Commit{};
        Commit.EnterPressed = true;
        RenderViewportStep(WideViewportBounds, Commit);
        if (!VerifyCondition(
                Levels.QueryOpen() && Levels.QueryActiveIndex() == 0u && !Editor.QueryToolDeckLevelSwitchPending(),
                "Enter on disabled 'New level' footer refuses selection and keeps LEVELS sheet open"))
        {
            Editor.Finalize();
            ImGui::DestroyContext(Context);
            return false;
        }

        Frontier::PaneInputReading StepDown{};
        StepDown.ArrowDownPressed = true;
        RenderViewportStep(WideViewportBounds, StepDown); // 3 -> 0 (Showcase Gallery)
        RenderViewportStep(WideViewportBounds, StepDown); // 0 -> 1 (Blank Plane Sky)
        const uint32_t PreSwitchEntries = MutablePanes->Outliner.QueryTotalCount();
        RenderViewportStep(WideViewportBounds, Commit);
        if (!VerifyCondition(
                !Levels.QueryOpen() && Levels.QueryKeyboardCursor() == 1 &&
                    Editor.QueryToolDeckLevelSwitchPending() &&
                    Editor.QueryDeferredLevelSwitchCount() == 1u &&
                    MutablePanes->Outliner.QueryTotalCount() == PreSwitchEntries,
                "ArrowDown + Enter on 'Blank Plane Sky' closes sheet and defers scene teardown past ImGui draw"))
        {
            Editor.Finalize();
            ImGui::DestroyContext(Context);
            return false;
        }

        (void)Editor.ExecuteAuthoringTick(1.0 / 60.0);
        if (!VerifyCondition(
                !Editor.QueryToolDeckLevelSwitchPending() &&
                    Levels.QueryActiveTitle() == "Blank Plane Sky" &&
                    MutablePanes->Outliner.QueryTotalCount() > 0u,
                "ExecuteAuthoringTick applies deferred level switch to Blank Plane Sky and refreshes LEVELS entries"))
        {
            Editor.Finalize();
            ImGui::DestroyContext(Context);
            return false;
        }
    }

    Editor.AccessContentBrowser().AccessPanel().ConfigureShelfExtent(Frontier::ContentShelfExtent::SplitHalf, true);
    if (!VerifyCondition(Editor.InspectReading().ContentBrowserOpen, "EditorLifecycle reports ContentBrowserOpen when SplitHalf"))
    {
        Editor.Finalize();
        ImGui::DestroyContext(Context);
        return false;
    }

    // Verify per-tick unthrottled FPS & interval telemetry updates (no 0.25 s throttle, no 240 FPS clamp)
    Editor.RecordFramePresentationTiming(0.8f, 0.2f, 2.0f);
    if (!VerifyCondition(
            SessionPanes->Outliner.QueryFooterReadings().RealtimeText == "500 fps" &&
                Editor.QueryLatestViewportTiming().TotalFrameMs == 2.0f,
            "RecordFramePresentationTiming updates Outliner footer & TotalFrameMs immediately to 500 fps / 2.0 ms"))
    {
        Editor.Finalize();
        ImGui::DestroyContext(Context);
        return false;
    }
    Editor.RecordFramePresentationTiming(1.2f, 0.4f, 8.0f);
    if (!VerifyCondition(
            SessionPanes->Outliner.QueryFooterReadings().RealtimeText == "125 fps" &&
                Editor.QueryLatestViewportTiming().TotalFrameMs == 8.0f,
            "RecordFramePresentationTiming updates immediately on the very next tick to 125 fps / 8.0 ms"))
    {
        Editor.Finalize();
        ImGui::DestroyContext(Context);
        return false;
    }

    if (MutablePanes != nullptr)
    {
        MutablePanes->Viewport.ConfigureDiagnosticsVisible(true);
        if (!VerifyCondition(
                Editor.QueryRequiresContinuousRefresh(),
                "EditorLifecycle requests continuous per-tick refresh while Diagnostics overlay is open"))
        {
            Editor.Finalize();
            ImGui::DestroyContext(Context);
            return false;
        }
        MutablePanes->Viewport.ConfigureDiagnosticsVisible(false);
    }

    if (!VerifyCondition(Editor.Suspend(), "EditorLifecycle Suspend") ||
        !VerifyCondition(Editor.Resume(), "EditorLifecycle Resume"))
    {
        Editor.Finalize();
        ImGui::DestroyContext(Context);
        return false;
    }

    Editor.Finalize();
    const bool CleanExit = VerifyCondition(!Editor.InspectReading().AuthoringActive, "EditorLifecycle Finalize resets AuthoringActive");
    ImGui::DestroyContext(Context);
    return CleanExit;
}
#endif

} // namespace

int main()
{
    if (!ValidateDeterministicSequenceRollback())
    {
        return 1;
    }
    if (!ValidateRuntimeLifecycleLoop())
    {
        return 1;
    }
    if (!ValidateWorkspaceLifecycleMultiDocument())
    {
        return 1;
    }

#if FRONTIER_EDITOR_ENABLED
    const auto OutputDir = Frontier::Exhibits::ResolveRepositoryRootPath() / "Exhibits/Images/Lifecycle";
    if (!ValidateEditorLifecycleExhibit(OutputDir))
    {
        return 1;
    }
#endif

    std::printf(
        "[LifecycleValidation] All LifecycleSequence, RuntimeLifecycle, WorkspaceLifecycle%s checks passed.\n",
        FRONTIER_EDITOR_ENABLED ? ", and EditorLifecycle" : "");
    return 0;
}
