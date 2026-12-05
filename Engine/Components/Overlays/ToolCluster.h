/*============================================================================================================================================
                                                               TOOLCLUSTER.H
============================================================================================================================================*/
// 🧩 ToolDeck capsule primitives: rank-ordered fold planner, per-workspace memory (exclusive tool, toggles, stack faces, command rings),
//    30px tool buttons with notch/hold/right-click stack opening, 250px flyout, tracked captions, keycaps and 230px hover hints.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Overlays/ToolDeckRepository.h"
#include "Engine/Components/Controls/ControlAppearance.h"

#include <algorithm>
#include <array>
#include <cstdint>
#include <functional>
#include <span>
#include <string_view>
#include <vector>

namespace Frontier
{

struct PaneInputReading;

//------------------------------------------------------------------------------------------------------------------------
//                                                        CONSTANTS
//------------------------------------------------------------------------------------------------------------------------

namespace ToolClusterMetrics
{

inline constexpr float ButtonSizePx        = 30.0f;  // [px] - .td-tool square extent
inline constexpr float ButtonGapPx         = 2.0f;   // [px] - gap between buttons inside a capsule
inline constexpr float CapsulePadPx        = 3.0f;   // [px] - inner capsule padding
inline constexpr float GroupGapPx          = 12.0f;  // [px] - gap between groups
inline constexpr float CapsuleHeightPx     = 36.0f;  // [px] - 3 + 30 + 3
inline constexpr float CapsuleRadiusPx     = 11.0f;  // [px] - .td-capsule corner radius
inline constexpr float ToolRadiusPx        = 8.0f;   // [px] - .td-tool corner radius
inline constexpr float CaptionHeightPx     = 10.0f;  // [px] - .td-caption line box
inline constexpr float CaptionGapPx        = 2.0f;   // [px] - capsule-to-caption gap
inline constexpr float ReadoutWidthPx      = 196.0f; // [px] - .td-readout fixed width
inline constexpr float DebugWidthPx        = 134.0f; // [px] - .td-view fixed width
inline constexpr float NarrowWidthPx       = 700.0f; // [px] - container query hiding workspace label
inline constexpr float ReadoutHideWidthPx  = 1040.0f;// [px] - container query hiding readout
inline constexpr float FlyoutWidthPx       = 250.0f; // [px] - .td-flyout width
inline constexpr float HintWidthPx         = 230.0f; // [px] - .td-hint width
inline constexpr double HoldOpenSeconds    = 0.320;  // [s]  - press-and-hold stack open threshold
inline constexpr double HintDelaySeconds   = 0.420;  // [s]  - hover hint delay
inline constexpr float CommandRingSeconds  = 0.45f;  // [s]  - one-shot command ring lifetime
inline constexpr uint32_t MaxGroups        = 32u;    // [count] - group ceiling per workspace
inline constexpr uint32_t MaxFlatTools     = 160u;   // [count] - packed toggle/ring ceiling per workspace

} // namespace ToolClusterMetrics

namespace ToolDeckColors
{

inline constexpr ColorRgba Accent         { 59u, 130u, 246u, 255u };  // #3b82f6
inline constexpr ColorRgba AccentTint     { 59u, 130u, 246u, 41u };   // 16% accent
inline constexpr ColorRgba AccentEdge     { 59u, 130u, 246u, 115u };  // 45% accent
inline constexpr ColorRgba WorkspaceFill  { 26u, 26u, 26u, 255u };    // #1a1a1a
inline constexpr ColorRgba WorkspaceHover { 32u, 32u, 32u, 255u };    // #202020
inline constexpr ColorRgba CapsuleFill    { 22u, 22u, 22u, 255u };    // #161616
inline constexpr ColorRgba CapsuleStroke  { 255u, 255u, 255u, 10u };  // #ffffff0a
inline constexpr ColorRgba ToolHover      { 36u, 36u, 36u, 255u };    // #242424
inline constexpr ColorRgba ToolInk        { 169u, 169u, 169u, 255u }; // #a9a9a9
inline constexpr ColorRgba ToolHoverInk   { 240u, 240u, 240u, 255u }; // #f0f0f0
inline constexpr ColorRgba WhiteInk       { 242u, 242u, 242u, 255u }; // #f2f2f2
inline constexpr ColorRgba CaptionInk     { 87u, 87u, 87u, 255u };    // #575757
inline constexpr ColorRgba CaptionLitInk  { 214u, 214u, 214u, 255u }; // #d6d6d6
inline constexpr ColorRgba SubtleStroke   { 255u, 255u, 255u, 20u };  // #ffffff14
inline constexpr ColorRgba HoverStroke    { 255u, 255u, 255u, 38u };  // #ffffff26
inline constexpr ColorRgba DividerStroke  { 255u, 255u, 255u, 16u };  // #ffffff10
inline constexpr ColorRgba PickerFill     { 21u, 21u, 21u, 247u };    // #151515f7
inline constexpr ColorRgba FindFill       { 29u, 29u, 29u, 255u };    // #1d1d1d
inline constexpr ColorRgba FlyoutFill     { 23u, 23u, 23u, 245u };    // #171717f5
inline constexpr ColorRgba HintFill       { 26u, 26u, 26u, 242u };    // #1a1a1af2
inline constexpr ColorRgba RowHover       { 35u, 35u, 35u, 255u };    // #232323
inline constexpr ColorRgba RowActive      { 34u, 34u, 34u, 255u };    // #222
inline constexpr ColorRgba KeycapFill     { 34u, 34u, 34u, 255u };    // #222
inline constexpr ColorRgba FaintInk       { 106u, 106u, 106u, 255u }; // #6a6a6a
inline constexpr ColorRgba MutedInk       { 114u, 114u, 114u, 255u }; // #727272

[[nodiscard]] inline ColorRgba ScaleAlpha(ColorRgba Source, float AlphaScale) noexcept
{
    Source.Alpha = static_cast<uint8_t>(std::clamp(static_cast<float>(Source.Alpha) * AlphaScale, 0.0f, 255.0f));
    return Source;
}

} // namespace ToolDeckColors

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct ToolDeckFoldPlan
{
    std::array<bool, ToolClusterMetrics::MaxGroups> Folded          {};   // [-]     - Per-group stack-fold decision
    uint32_t                                        ShownGroupCount = 0u; // [count] - Groups kept inline before overflow stack
};

struct ToolDeckWorkspaceMemory
{
    int32_t                                         ActiveGroupIndex   = -1;  // [idx] - Exclusive cursor-mode group ordinal
    int32_t                                         ActiveToolIndex    = -1;  // [idx] - Exclusive cursor-mode tool ordinal
    uint64_t                                        ToggleMask         = 0ull;// [bits]- Lit toggles indexed by flat tool offset
    uint64_t                                        ToggleSeededMask   = 0ull;// [bits]- DefaultOn seed bits already applied
    std::array<int32_t, ToolClusterMetrics::MaxGroups> StackFaceTool   {};    // [idx] - Last-used tool ordinal per folded group
    std::array<float, ToolClusterMetrics::MaxFlatTools> CommandRingSeconds {}; // [s]  - Remaining command ring pulse per flat tool

    ToolDeckWorkspaceMemory() noexcept;
};

struct ToolDeckDirective
{
    const ToolDeckWorkspaceEntry* Workspace = nullptr; // [-] - Owning workspace repository entry
    const ToolDeckGroupEntry*     Group     = nullptr; // [-] - Owning group repository entry
    const ToolDeckToolEntry*      Tool      = nullptr; // [-] - Invoked tool repository entry
    bool                          ToggleOn  = false;   // [-] - Resulting toggle reading for Toggle tools
};

using ToolSupportPredicate = std::function<bool(const ToolDeckDirective& Directive)>;

struct ToolClusterInteraction
{
    const PaneInputReading* Input        = nullptr; // [-] - Full pane input for hold / secondary-click detection
    double                  DeltaSeconds = 0.0;     // [s] - Step duration for hold & ring timers
    bool                    Enabled      = true;    // [-] - Pointer contact allowed (false while another sheet is open)
};

struct ToolHoverReading
{
    const ToolDeckWorkspaceEntry* Workspace  = nullptr; // [-]     - Hovered workspace
    const ToolDeckGroupEntry*     Group      = nullptr; // [-]     - Hovered group
    const ToolDeckToolEntry*      Tool       = nullptr; // [-]     - Hovered tool
    Rectangle2D                   AnchorBounds {};      // [px]    - Hovered button bounds
    uint32_t                      StackCount = 0u;      // [count] - Tools in stack (0 when unstacked)
    bool                          Supported  = true;    // [-]     - Host supports this tool directive
};

struct ToolClusterContact
{
    float                          WidthPx             = 0.0f; // [px] - Rendered capsule width
    bool                           StackOpenRequested  = false;// [-]  - Notch / secondary-click / 320ms hold requested flyout
    Rectangle2D                    StackAnchorBounds   {};     // [px] - Flyout anchor button bounds
    bool                           HoldActive          = false;// [-]  - Pointer currently held on a stacked face
    std::vector<ToolDeckDirective> Invocations         {};     // [-]  - Tool invocations emitted this step
    ToolHoverReading               Hovered             {};     // [-]  - Hovered tool reading for hint timer
};

//------------------------------------------------------------------------------------------------------------------------
//                                                  CLASS DECLARATION
//------------------------------------------------------------------------------------------------------------------------

class ToolCluster
{
public:
    struct ToolFlyoutContact
    {
        bool KeepOpen = true; // [-] - False after non-toggle selection, Escape or outside press
    };

    [[nodiscard]] static float MeasureGroupWidth(uint32_t ToolCount) noexcept;
    [[nodiscard]] static ToolDeckFoldPlan PlanToolFolds(std::span<const ToolDeckGroupEntry> Groups, float RoomPx) noexcept;
    [[nodiscard]] static uint32_t QueryFlatToolOffset(std::span<const ToolDeckGroupEntry> Groups, uint32_t GroupIndex) noexcept;

    static void SeedWorkspaceMemory(const ToolDeckWorkspaceEntry& Workspace, ToolDeckWorkspaceMemory& InOutMemory) noexcept;
    [[nodiscard]] static bool QueryToolLit(
        const ToolDeckWorkspaceEntry& Workspace,
        uint32_t                      GroupIndex,
        uint32_t                      ToolIndex,
        const ToolDeckWorkspaceMemory& Memory) noexcept;
    [[nodiscard]] static bool QueryGroupHoldsActive(
        const ToolDeckWorkspaceEntry&  Workspace,
        uint32_t                       GroupIndex,
        const ToolDeckWorkspaceMemory& Memory) noexcept;
    [[nodiscard]] static ToolDeckDirective InvokeTool(
        const ToolDeckWorkspaceEntry& Workspace,
        uint32_t                      GroupIndex,
        uint32_t                      ToolIndex,
        ToolDeckWorkspaceMemory&      InOutMemory) noexcept;
    static void AdvanceMemoryTimers(ToolDeckWorkspaceMemory& InOutMemory, double DeltaSeconds) noexcept;

    // 🧩 Constructs one captioned capsule (all tools inline, or one stacked face + notch when Folded). Advances X by WidthPx + gap.
    [[nodiscard]] static ToolClusterContact ConstructGroup(
        PixelSpace&                 Surface,
        Point2D                     TopLeft,
        const ToolDeckWorkspaceEntry& Workspace,
        uint32_t                    GroupIndex,
        bool                        Folded,
        ToolDeckWorkspaceMemory&    InOutMemory,
        const ToolClusterInteraction& Interaction,
        const ToolSupportPredicate*   SupportQuery = nullptr,
        float                       UnavailableAlpha = 1.0f) noexcept;

    // 🧩 Constructs the trailing "+N" overflow capsule when trailing groups exceed available width.
    [[nodiscard]] static ToolClusterContact ConstructOverflowCapsule(
        PixelSpace&                   Surface,
        Point2D                       TopLeft,
        const ToolDeckWorkspaceEntry& Workspace,
        uint32_t                      HiddenGroupCount,
        bool                          HoldsActive,
        bool                          SheetOpen,
        const ToolClusterInteraction& Interaction) noexcept;

    // 🧩 Constructs the 250px stack / overflow flyout. Toggle rows keep the flyout open; tool & command rows close it.
    [[nodiscard]] static ToolFlyoutContact ConstructFlyout(
        PixelSpace&                     Surface,
        Rectangle2D                     FlyoutBounds,
        const ToolDeckWorkspaceEntry&   Workspace,
        std::span<const uint32_t>       GroupOrdinals,
        ToolDeckWorkspaceMemory&        InOutMemory,
        const ControlPointer&           Pointer,
        const ToolSupportPredicate*     SupportQuery,
        std::vector<ToolDeckDirective>& OutInvocations) noexcept;

    [[nodiscard]] static float QueryFlyoutHeight(
        const ToolDeckWorkspaceEntry& Workspace,
        std::span<const uint32_t>     GroupOrdinals) noexcept;

    static void ConstructTrackedCaption(
        PixelSpace&      Surface,
        Rectangle2D      Bounds,
        std::string_view Caption,
        bool             HoldsActive,
        bool             Centered  = true,
        float            PixelSize = 7.5f,
        float            TrackingPx = 1.1f) noexcept;

    [[nodiscard]] static float MeasureKeycapWidth(PixelSpace& Surface, std::string_view Text) noexcept;
    static float ConstructKeycap(PixelSpace& Surface, Point2D TopLeft, std::string_view Text) noexcept;

    // 🧩 Constructs the 230px delayed hover hint card below AnchorBounds.
    static void ConstructHintTip(
        PixelSpace&            Surface,
        Rectangle2D            PaneBounds,
        const ToolHoverReading& Hover) noexcept;
};

} // namespace Frontier
