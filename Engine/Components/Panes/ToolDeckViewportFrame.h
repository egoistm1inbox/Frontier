/*============================================================================================================================================
                                                          TOOLDECKVIEWPORTFRAME.H
============================================================================================================================================*/
// 🧩 Shared 192px centre-column shell (ViewportChromeHost Rows 1-3 + ToolShelf) for docked standalone workspaces:
//    spans all central dock leaves above their canvases, seats the Projects return capsule in the primary central tab strip,
//    registers same-frame pointer shields, and reports ShortcutConsumed before dock panes poll input so keys single-fire.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Docking/WorkspaceDockContainer.h"
#include "Engine/Components/Overlays/ToolShelf.h"
#include "Engine/Components/Panes/ViewportChromeHost.h"

#include <functional>
#include <string>
#include <string_view>
#include <vector>

namespace Frontier
{

class ToolDeckViewportFrame
{
public:
    using WorkspaceSwitchSink  = std::function<void(ToolDeckHostSurface Surface, const ToolDeckWorkspaceEntry& Workspace)>;
    using ProjectReturnSink    = std::function<void()>;
    using SupportQuery         = std::function<bool(const ToolDeckDirective& Directive)>;
    using DirectiveSink        = std::function<void(const ToolDeckDirective& Directive)>;
    using ReadingSyncSink      = std::function<void(ToolShelf& Deck)>;
    using DebugOptionsQuery    = std::function<std::vector<std::string>(const ToolDeckWorkspaceEntry& Workspace)>;
    using DebugSelectionSink   = std::function<void(const ToolDeckWorkspaceEntry& Workspace, uint32_t OptionIndex, std::string_view OptionLabel)>;
    using ChromeContextSink    = std::function<void(ViewportChromeContext& Context)>;
    using ChromeResultSink     = std::function<void(const ViewportChromeResult& Result)>;
    using HostSheetOpenQuery   = std::function<bool()>;
    // 🧩 Optional Row-1 right-side controls for non-simulated hosts (drawn when ViewportChromeContext::ShowExecutionStrip == false).
    using Row1AccessorySink    = std::function<void(PixelSpace& Surface, Rectangle2D RowBounds, const PaneInputReading& Input, std::vector<Rectangle2D>& OutShieldBounds)>;
    using ExternalFocusQuery   = std::function<bool()>;
    // 🧩 Draws host Construct/Projection/Render/Diagnostics sheets in centre-column logical space; appends logical sheet rects to OutShieldBounds.
    using HostOverlaySink      = std::function<void(PixelSpace& OverlaySurface, Rectangle2D PaneBounds, const PaneInputReading& Input, std::vector<Rectangle2D>& OutShieldBounds)>;
    using LevelChosenSink      = std::function<void(const LevelSelectorEntry& Entry)>;

    ToolDeckViewportFrame();

    void ConfigureActiveHost(ToolDeckHostSurface Surface) noexcept;
    void ConfigureWorkspaceSwitchSink(WorkspaceSwitchSink Sink);
    void ConfigureProjectReturnSink(ProjectReturnSink Sink);
    void ConfigureSupportQuery(SupportQuery Query);
    void ConfigureDirectiveSink(DirectiveSink Sink);
    void ConfigureReadingSyncSink(ReadingSyncSink Sink);
    void ConfigureDebugOptionsQuery(DebugOptionsQuery Query);
    void ConfigureDebugSelectionSink(DebugSelectionSink Sink);
    void ConfigureChromeContextSink(ChromeContextSink Sink);
    void ConfigureChromeResultSink(ChromeResultSink Sink);
    void ConfigureHostSheetOpenQuery(HostSheetOpenQuery Query);
    void ConfigureRow1AccessorySink(Row1AccessorySink Sink);
    void ConfigureExternalTextFocusQuery(ExternalFocusQuery Query);
    void ConfigureHostOverlaySink(HostOverlaySink Sink);
    void ConfigureLevelEntries(std::vector<LevelSelectorEntry> Entries, uint32_t ActiveIndex);
    void ConfigureLevelChosenSink(LevelChosenSink Sink);

    // 🧩 Call BEFORE HeadlessWorkspaceDockContainer::PresentWindowImGuiPanes (uses previous layout pass's central region).
    //    Foreground draw-list submission still composites above every dock window built later in the same frame.
    [[nodiscard]] bool PresentCentreShell(
        const Components::CentralViewportRegionReading& CentralRegion,
        float                                           HostUiScale,
        double                                          DeltaTimeSeconds,
        bool                                            ExternalBlocking);

    void DismissOverlays() noexcept;

    [[nodiscard]] ViewportChromeHost&       AccessChrome() noexcept       { return Chrome; }
    [[nodiscard]] const ViewportChromeHost& InspectChrome() const noexcept { return Chrome; }
    [[nodiscard]] ToolShelf&                AccessDeck() noexcept         { return Deck; }
    [[nodiscard]] const ToolShelf&          InspectDeck() const noexcept  { return Deck; }
    [[nodiscard]] bool                      QueryShortcutConsumed() const noexcept { return ShortcutConsumedThisTick; }
    [[nodiscard]] bool                      QueryAnyOverlayOpen() const noexcept;
    [[nodiscard]] bool                      QueryAnimating() const noexcept { return LastAnimating; }
    [[nodiscard]] bool                      QueryPresented() const noexcept { return PresentedLastTick; }
    [[nodiscard]] Rectangle2D               QueryProjectsPhysicalBounds() const noexcept { return LastProjectsPhysicalBounds; }
    [[nodiscard]] Rectangle2D               QueryShellPhysicalBounds() const noexcept { return LastShellPhysicalBounds; }

    static constexpr float ShellHeightPx = ViewportChromeHost::TotalHeightPx;

private:
    ViewportChromeHost Chrome {};
    ToolShelf          Deck   {};

    WorkspaceSwitchSink  WorkspaceSwitchCallback {};
    ProjectReturnSink    ProjectReturnCallback   {};
    ReadingSyncSink      ReadingSyncCallback     {};
    ChromeContextSink    ChromeContextCallback   {};
    ChromeResultSink     ChromeResultCallback    {};
    HostSheetOpenQuery   HostSheetOpenCallback   {};
    Row1AccessorySink    Row1AccessoryCallback   {};
    HostOverlaySink      HostOverlayCallback     {};

    bool        ShortcutConsumedThisTick   = false;
    bool        LastAnimating              = false;
    bool        PresentedLastTick          = false;
    Rectangle2D LastProjectsPhysicalBounds {};
    Rectangle2D LastShellPhysicalBounds    {};
};

} // namespace Frontier
