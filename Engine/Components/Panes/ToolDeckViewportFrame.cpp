/*============================================================================================================================================
                                                         TOOLDECKVIEWPORTFRAME.CPP
============================================================================================================================================*/
// 🧩 Implementation of the shared 192px centre-column ToolDeck shell for docked standalone workspaces.

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Panes/ToolDeckViewportFrame.h"

#include "Engine/Components/Controls/CapsuleButton.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"

#include <imgui.h>

#include <algorithm>

namespace Frontier
{

namespace
{

void MaskPointerOnly(PaneInputReading& Target) noexcept
{
    Target.PrimaryPointer.Pressed  = false;
    Target.PrimaryPointer.Down     = false;
    Target.PrimaryPointer.Released = false;
    Target.PrimaryPointer.Enabled  = false;
    Target.SecondaryPressed        = false;
    Target.WheelDeltaY             = 0.0f;
}

void MaskKeyboard(PaneInputReading& Target) noexcept
{
    const bool     Esc = Target.EscapePressed;
    const float    X   = Target.PrimaryPointer.X;
    const float    Y   = Target.PrimaryPointer.Y;
    ControlPointer Ptr = Target.PrimaryPointer;
    Target             = {};
    Target.PrimaryPointer   = Ptr;
    Target.PrimaryPointer.X = X;
    Target.PrimaryPointer.Y = Y;
    Target.EscapePressed    = Esc;
}

} // namespace

ToolDeckViewportFrame::ToolDeckViewportFrame()
{
    Deck.ConfigureWorkspaceSwitchCallback(
        [this](ToolDeckHostSurface Surface, const ToolDeckWorkspaceEntry& Workspace)
        {
            if (WorkspaceSwitchCallback)
            {
                WorkspaceSwitchCallback(Surface, Workspace);
            }
        });
}

void ToolDeckViewportFrame::ConfigureActiveHost(ToolDeckHostSurface Surface) noexcept
{
    Deck.ConfigureActiveHost(Surface);
}

void ToolDeckViewportFrame::ConfigureWorkspaceSwitchSink(WorkspaceSwitchSink Sink)
{
    WorkspaceSwitchCallback = std::move(Sink);
}

void ToolDeckViewportFrame::ConfigureProjectReturnSink(ProjectReturnSink Sink)
{
    ProjectReturnCallback = std::move(Sink);
}

void ToolDeckViewportFrame::ConfigureSupportQuery(SupportQuery Query)
{
    Deck.ConfigureToolSupportQuery(std::move(Query));
}

void ToolDeckViewportFrame::ConfigureDirectiveSink(DirectiveSink Sink)
{
    Deck.ConfigureToolDirectiveCallback(std::move(Sink));
}

void ToolDeckViewportFrame::ConfigureReadingSyncSink(ReadingSyncSink Sink)
{
    ReadingSyncCallback = std::move(Sink);
}

void ToolDeckViewportFrame::ConfigureDebugOptionsQuery(DebugOptionsQuery Query)
{
    Deck.ConfigureDebugOptionsQuery(std::move(Query));
}

void ToolDeckViewportFrame::ConfigureDebugSelectionSink(DebugSelectionSink Sink)
{
    Deck.ConfigureDebugSelectionCallback(std::move(Sink));
}

void ToolDeckViewportFrame::ConfigureChromeContextSink(ChromeContextSink Sink)
{
    ChromeContextCallback = std::move(Sink);
}

void ToolDeckViewportFrame::ConfigureChromeResultSink(ChromeResultSink Sink)
{
    ChromeResultCallback = std::move(Sink);
}

void ToolDeckViewportFrame::ConfigureHostSheetOpenQuery(HostSheetOpenQuery Query)
{
    HostSheetOpenCallback = std::move(Query);
}

void ToolDeckViewportFrame::ConfigureRow1AccessorySink(Row1AccessorySink Sink)
{
    Row1AccessoryCallback = std::move(Sink);
}

void ToolDeckViewportFrame::ConfigureExternalTextFocusQuery(ExternalFocusQuery Query)
{
    Deck.ConfigureExternalTextFocusQuery(std::move(Query));
}

void ToolDeckViewportFrame::ConfigureHostOverlaySink(HostOverlaySink Sink)
{
    HostOverlayCallback = std::move(Sink);
}

void ToolDeckViewportFrame::ConfigureLevelEntries(std::vector<LevelSelectorEntry> Entries, uint32_t ActiveIndex)
{
    Chrome.AccessLevelSelector().ConfigureEntries(std::move(Entries), ActiveIndex);
}

void ToolDeckViewportFrame::ConfigureLevelChosenSink(LevelChosenSink Sink)
{
    Chrome.AccessLevelSelector().ConfigureChosenCallback(std::move(Sink));
}

void ToolDeckViewportFrame::DismissOverlays() noexcept
{
    Deck.DismissOverlays();
    Chrome.DismissOverlays();
}

bool ToolDeckViewportFrame::QueryAnyOverlayOpen() const noexcept
{
    return Deck.QueryOverlayOpen() || Chrome.QueryAnyOverlayOpen() ||
           (HostSheetOpenCallback && HostSheetOpenCallback());
}

bool ToolDeckViewportFrame::PresentCentreShell(
    const Components::CentralViewportRegionReading& CentralRegion,
    float                                           HostUiScale,
    double                                          DeltaTimeSeconds,
    bool                                            ExternalBlocking)
{
    ShortcutConsumedThisTick = false;
    PresentedLastTick        = false;
    LastAnimating            = false;

    const float SafeScale = std::clamp(HostUiScale, 0.50f, 3.0f);
    const Rectangle2D ContentPhys = CentralRegion.ContentPhysicalBounds;
    if (ExternalBlocking)
    {
        DismissOverlays();
    }
    if (!CentralRegion.Valid || ContentPhys.Width < 80.0f || ContentPhys.Height < 120.0f)
    {
        return false;
    }

    const float LogicalW = ContentPhys.Width / SafeScale;
    const float LogicalH = ContentPhys.Height / SafeScale;
    const float ShellH   = std::min(ShellHeightPx, std::max(0.0f, LogicalH - 80.0f));
    if (ShellH < ViewportChromeHost::PreDeckHeightPx + 20.0f)
    {
        return false;
    }

    PixelSpace Surface(ImGui::GetForegroundDrawList(), Point2D{ ContentPhys.X, ContentPhys.Y }, SafeScale);
    const Rectangle2D PaneBounds  { 0.0f, 0.0f, LogicalW, LogicalH };
    const Rectangle2D ShellBounds { 0.0f, 0.0f, LogicalW, ShellH };
    LastShellPhysicalBounds = { ContentPhys.X, ContentPhys.Y, ContentPhys.Width, ShellH * SafeScale };

    Surface.FillRectangle(ShellBounds, ColorRgba{ 17u, 17u, 17u, 255u }, 0.0f);
    Surface.StrokeLine(
        { 0.0f, ShellH - 0.5f },
        { LogicalW, ShellH - 0.5f },
        ColorRgba{ 255u, 255u, 255u, 18u },
        1.0f);

    PaneInputReading BaseInput = WorkspaceAppearance::CaptureImGuiStandaloneInput(ContentPhys, SafeScale);
    const ImGuiIO&   Io        = ImGui::GetIO();
    const Point2D    PhysicalCursor { Io.MousePos.x, Io.MousePos.y };
    const bool ShieldedByExternalSurface =
        ExternalBlocking || WorkspaceAppearance::QueryOverlayPointerBlockedAt(PhysicalCursor);
    if (ShieldedByExternalSurface)
    {
        WorkspaceAppearance::SuppressPanePointerInput(BaseInput);
        BaseInput.WheelDeltaY = 0.0f;
        if (ExternalBlocking)
        {
            MaskKeyboard(BaseInput);
        }
    }

    const bool DeckSheetsOpenAtEntry = Deck.QueryOverlayOpen();
    const bool LevelsOpenAtEntry     = Chrome.QueryAnyOverlayOpen();
    const bool HostSheetOpenAtEntry  = HostSheetOpenCallback && HostSheetOpenCallback();
    const bool AnySheetOpenAtEntry   = DeckSheetsOpenAtEntry || LevelsOpenAtEntry || HostSheetOpenAtEntry;

    // Projects return capsule inside the primary central dock tab strip, immediately left of the trailing '+' disc.
    LastProjectsPhysicalBounds = {};
    if (ProjectReturnCallback && CentralRegion.PrimaryTabBarPhysicalBounds.Width > 120.0f)
    {
        const Rectangle2D TabBar = CentralRegion.PrimaryTabBarPhysicalBounds;
        const Rectangle2D AddBtn = CentralRegion.PrimaryAddButtonPhysicalBounds;
        const float BtnW = 78.0f;
        const float BtnH = std::min(20.0f, std::max(16.0f, TabBar.Height - 6.0f));
        const float BtnX = (AddBtn.Width > 1.0f) ? (AddBtn.Right() + 10.0f) : (TabBar.X + 128.0f);
        const float BtnY = TabBar.Y + (TabBar.Height - BtnH) * 0.5f + 1.0f;
        const Rectangle2D Notch = CentralRegion.TopCenterReservedPhysicalBounds;
        const bool ClearOfNotch = (Notch.Width <= 1.0f) ||
            (BtnX >= Notch.Right() + 6.0f) || (BtnX + BtnW <= Notch.X - 6.0f) || (BtnY >= Notch.Bottom());
        if (ClearOfNotch && BtnX >= TabBar.X + 24.0f && BtnX + BtnW <= TabBar.Right() - 8.0f)
        {
            const Rectangle2D ProjectsRect { BtnX, BtnY, BtnW, BtnH };
            LastProjectsPhysicalBounds = ProjectsRect;
            ControlPointer PtrPhys {};
            if (!ShieldedByExternalSurface && !AnySheetOpenAtEntry)
            {
                PtrPhys.X        = PhysicalCursor.X;
                PtrPhys.Y        = PhysicalCursor.Y;
                PtrPhys.Enabled  = true;
                PtrPhys.Down     = ImGui::IsMouseDown(ImGuiMouseButton_Left);
                PtrPhys.Pressed  = ImGui::IsMouseClicked(ImGuiMouseButton_Left);
                PtrPhys.Released = ImGui::IsMouseReleased(ImGuiMouseButton_Left);
            }
            PixelSpace PhysicalSurface(ImGui::GetForegroundDrawList(), Point2D{ 0.0f, 0.0f }, 1.0f);
            ButtonDescriptor ProjectsDesc {};
            ProjectsDesc.Label    = "Projects";
            ProjectsDesc.Tone     = ButtonTone::Secondary;
            ProjectsDesc.FontSize = 10.0f;
            ProjectsDesc.PaddingX = 10.0f;
            ProjectsDesc.Tooltip  = OptionalTooltip::FromText("Return to the Project Browser.");
            if (CapsuleButton::Construct(PhysicalSurface, ProjectsRect, ProjectsDesc, PtrPhys).Pressed)
            {
                ProjectReturnCallback();
            }
            if (ProjectsRect.Contains(PhysicalCursor))
            {
                WorkspaceAppearance::SuppressPanePointerInput(BaseInput);
            }
            WorkspaceAppearance::AppendOverlayPointerShield(ProjectsRect);
        }
    }

    WorkspaceAppearance::AppendOverlayPointerShield(LastShellPhysicalBounds);
    if (AnySheetOpenAtEntry)
    {
        // While any sheet is open at frame entry, canvas panes must not receive the dismissing outside click.
        WorkspaceAppearance::AppendOverlayPointerShield(ContentPhys);
    }

    if (ReadingSyncCallback)
    {
        ReadingSyncCallback(Deck);
    }

    PaneInputReading ChromeInput = BaseInput;
    if (DeckSheetsOpenAtEntry || LevelsOpenAtEntry)
    {
        MaskPointerOnly(ChromeInput);
    }
    PaneInputReading DeckInput = BaseInput;
    if (HostSheetOpenAtEntry)
    {
        MaskPointerOnly(DeckInput);
    }
    if (LevelsOpenAtEntry)
    {
        MaskKeyboard(DeckInput);
    }
    PaneInputReading LevelsInput = BaseInput;
    if (DeckSheetsOpenAtEntry || HostSheetOpenAtEntry)
    {
        MaskPointerOnly(LevelsInput);
        MaskKeyboard(LevelsInput);
    }

    ViewportChromeContext ChromeCtx {};
    if (ChromeContextCallback)
    {
        ChromeContextCallback(ChromeCtx);
    }
    ChromeCtx.OverlayBlocking = DeckSheetsOpenAtEntry || HostSheetOpenAtEntry || ExternalBlocking;
    ChromeCtx.LevelsShielded  = HostSheetOpenAtEntry || DeckSheetsOpenAtEntry || ExternalBlocking;

    const ViewportChromeResult ChromeRes = Chrome.Construct(
        Surface,
        { 0.0f, 0.0f, LogicalW, ViewportChromeHost::PreDeckHeightPx },
        ChromeCtx,
        ChromeInput,
        LevelsInput);
    if (ChromeResultCallback)
    {
        ChromeResultCallback(ChromeRes);
    }
    if (!ChromeCtx.ShowExecutionStrip && Row1AccessoryCallback)
    {
        std::vector<Rectangle2D> AccessoryShields {};
        Row1AccessoryCallback(Surface, { 0.0f, 0.0f, LogicalW, ViewportChromeHost::SceneRowHeightPx }, ChromeInput, AccessoryShields);
        for (const Rectangle2D& LogicalRect : AccessoryShields)
        {
            WorkspaceAppearance::AppendOverlayPointerShield({
                ContentPhys.X + LogicalRect.X * SafeScale,
                ContentPhys.Y + LogicalRect.Y * SafeScale,
                LogicalRect.Width * SafeScale,
                LogicalRect.Height * SafeScale,
            });
        }
    }

    const ToolShelfResult DeckRes = Deck.Construct(
        Surface,
        { 0.0f, ViewportChromeHost::PreDeckHeightPx, LogicalW, ShellH - ViewportChromeHost::PreDeckHeightPx },
        PaneBounds,
        DeckInput,
        DeltaTimeSeconds,
        &Surface);
    (void)Deck.ConstructOverlays(Surface, PaneBounds, DeckInput, DeltaTimeSeconds);
    ShortcutConsumedThisTick = DeckRes.ShortcutConsumed;

    Chrome.ConstructOverlay(Surface, PaneBounds, LevelsInput);

    if (HostOverlayCallback)
    {
        PaneInputReading SheetInput = BaseInput;
        if (DeckSheetsOpenAtEntry || LevelsOpenAtEntry)
        {
            MaskPointerOnly(SheetInput);
            MaskKeyboard(SheetInput);
        }
        std::vector<Rectangle2D> LogicalShields {};
        HostOverlayCallback(Surface, PaneBounds, SheetInput, LogicalShields);
        for (const Rectangle2D& LogicalRect : LogicalShields)
        {
            WorkspaceAppearance::AppendOverlayPointerShield({
                ContentPhys.X + LogicalRect.X * SafeScale,
                ContentPhys.Y + LogicalRect.Y * SafeScale,
                LogicalRect.Width * SafeScale,
                LogicalRect.Height * SafeScale,
            });
        }
    }

    LastAnimating     = DeckRes.Animating || DeckRes.AnyOverlayOpen;
    PresentedLastTick = true;
    return true;
}

} // namespace Frontier
