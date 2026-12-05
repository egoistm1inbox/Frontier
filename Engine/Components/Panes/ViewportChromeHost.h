/*============================================================================================================================================
                                                           VIEWPORTCHROMEHOST.H
============================================================================================================================================*/
// 🧩 Shared 192px viewport shell (Preview.jsx .pv-scene 50px + .pv-construct 44px + .pv-heading 46px + .td-deck 52px slot).
//    Renders Rows 1-3 (140px) above the host's ToolShelf row so Scene, Fracture and every docked workspace share identical chrome.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Controls/ExecutionModeStrip.h"
#include "Engine/Components/Overlays/LevelSelector.h"

#include <cstdint>
#include <string>

namespace Frontier
{

//------------------------------------------------------------------------------------------------------------------------
//                                                        STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct ViewportChromeContext
{
    std::string    LevelSummary            {};            // [-]   - Custom Row-1 subtitle (falls back to "N constructed / M visible")
    uint32_t       ConstructedCount        = 0u;          // [cnt] - Constructed entries in active level/document
    uint32_t       VisibleCount            = 0u;          // [cnt] - Visible entries in active level/document
    bool           ShowPreviewTag          = true;        // [-]   - Gold PREVIEW tag right of level switcher
    std::string    PreviewTagLabel         = "PREVIEW";   // [-]   - Tag caption (8px weighted text)

    bool           ShowExecutionStrip      = true;        // [-]   - Edit/Simulate/Play strip (false on non-simulated hosts)
    ExecutionStripPhase ActivePhase        = ExecutionStripPhase::Edit; // [idx] - Edit / Simulate / Play
    bool           PlayPaused              = false;       // [-]   - Play transport paused
    bool           EnableTransportControls = true;        // [-]   - Stop / Step capsules beside strip outside Edit

    bool           ConstructEnabled        = true;        // [-]   - Construct cream capsule interactive
    std::string    ConstructLabel          = "Construct"; // [-]   - Construct capsule label
    std::string    ConstructShortcutLabel  = "Ctrl+A";    // [-]   - Construct capsule shortcut hint
    bool           FitEnabled              = true;        // [-]   - Fit square interactive

    std::string    ProjectionLabel         = "Perspective"; // [-] - Projection / view capsule label
    const char*    ProjectionSymbol        = "Video";     // [-]   - Lucide symbol key inside projection capsule
    bool           ProjectionEnabled       = true;        // [-]   - Projection / view capsule interactive
    bool           ProjectionOpen          = false;       // [-]   - Projection / view sheet currently open

    bool           SplitVisible            = true;        // [-]   - Split-viewport circular control shown
    bool           SplitEnabled            = false;       // [-]   - Split-viewport latched
    bool           DiagnosticsVisible      = true;        // [-]   - Diagnostics circular control shown
    bool           DiagnosticsEnabled      = false;       // [-]   - Diagnostics overlay latched

    bool           RenderVisible           = true;        // [-]   - Right render/options capsule shown
    std::string    RenderLabel             = "Render";    // [-]   - Right capsule label
    bool           RenderActive            = false;       // [-]   - Render/options sheet currently open

    std::string    CategoryCaption         = "NOTHING SELECTED"; // [-] - Tracked 8px uppercase category caption
    std::string    HeadingTitle            {};            // [-]   - 19px selected title (or active level title)
    bool           SelectionPresent        = false;       // [-]   - Lit title ink (#e8e8e8) vs dim fallback (#6a6a6a)

    bool           OverlayBlocking         = false;       // [-]   - Any sheet open blocks chrome pointer activation
    bool           LevelsShielded          = false;       // [-]   - Other sheets suppress level header activation
};

struct ViewportChromeResult
{
    bool                LevelsJustOpened      = false;
    bool                PlayToggleRequested   = false;
    bool                PhaseChanged          = false;
    ExecutionStripPhase SelectedPhase         = ExecutionStripPhase::Edit;
    bool                StopRequested         = false;
    bool                StepRequested         = false;
    bool                ConstructClicked      = false;
    bool                FitClicked            = false;
    bool                ProjectionClicked     = false;
    bool                SplitClicked          = false;
    bool                DiagnosticsClicked    = false;
    bool                RenderClicked         = false;

    Rectangle2D         ConstructButtonBounds  {};
    Rectangle2D         FitButtonBounds        {};
    Rectangle2D         ProjectionButtonBounds {};
    Rectangle2D         RenderButtonBounds     {};
};

//------------------------------------------------------------------------------------------------------------------------
//                                                  CLASS DECLARATION
//------------------------------------------------------------------------------------------------------------------------

class ViewportChromeHost
{
public:
    static constexpr float SceneRowHeightPx     = 50.0f;
    static constexpr float ConstructRowHeightPx = 44.0f;
    static constexpr float HeadingRowHeightPx   = 46.0f;
    static constexpr float DeckRowHeightPx      = 52.0f;
    static constexpr float PreDeckHeightPx      = SceneRowHeightPx + ConstructRowHeightPx + HeadingRowHeightPx; // 140px
    static constexpr float TotalHeightPx        = PreDeckHeightPx + DeckRowHeightPx;                            // 192px

    [[nodiscard]] LevelSelector&       AccessLevelSelector() noexcept       { return Levels; }
    [[nodiscard]] const LevelSelector& InspectLevelSelector() const noexcept { return Levels; }

    [[nodiscard]] ViewportChromeResult Construct(
        PixelSpace&                 Surface,
        Rectangle2D                 Bounds,
        const ViewportChromeContext& Context,
        const PaneInputReading&     Input,
        const PaneInputReading&     LevelsInput) noexcept;

    void ConstructOverlay(
        PixelSpace&             OverlaySurface,
        Rectangle2D             PaneBounds,
        const PaneInputReading& LevelsInput);

    void DismissOverlays() noexcept { Levels.Dismiss(); }
    [[nodiscard]] bool QueryAnyOverlayOpen() const noexcept { return Levels.QueryOpen(); }

private:
    LevelSelector Levels {};
};

} // namespace Frontier
