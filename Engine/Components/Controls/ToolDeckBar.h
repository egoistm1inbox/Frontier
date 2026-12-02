/*============================================================================================================================================
                                                                TOOLDECKBAR.H
============================================================================================================================================*/
// 🧩 Single-row 52 px workspace toolbar (Project Zero ToolDeck parity): Workspace switcher + Pinned/Shelf picker, responsive captioned tool
//    capsules with PlanFolds stack folding + overflow stack, active-tool readout, per-workspace Debug view selector, flyouts, and hints.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Controls/TextInputField.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"
#include "Engine/Components/PixelSpace.h"

#include <cstdint>
#include <functional>
#include <span>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

namespace Frontier
{

//------------------------------------------------------------------------------------------------------------------------
//                                                      ENUMERATIONS
//------------------------------------------------------------------------------------------------------------------------

enum class ToolDeckSymbol : uint16_t
{
    Activity = 0u,
    AlignHorizontalDistributeCenter,
    AlignHorizontalSpaceBetween,
    AlignVerticalJustifyCenter,
    Anchor,
    ArrowDown,
    ArrowDownToLine,
    ArrowDownUp,
    ArrowLeftRight,
    ArrowRight,
    ArrowUp,
    AudioLines,
    AudioWaveform,
    Axis3d,
    Blend,
    Bookmark,
    Box,
    Boxes,
    BrickWall,
    Brush,
    Cable,
    Camera,
    ChartColumn,
    ChevronDown,
    ChevronUp,
    Circle,
    CircleDashed,
    CircleDot,
    CircleMinus,
    CirclePlus,
    Cloud,
    CloudFog,
    Code2,
    Cog,
    Columns2,
    Compass,
    Cone,
    Container,
    Copy,
    CopyPlus,
    Crosshair,
    Cylinder,
    Diamond,
    Dices,
    Disc,
    Download,
    Droplet,
    Droplets,
    Ear,
    Earth,
    Ellipsis,
    Equal,
    Eraser,
    Expand,
    Eye,
    EyeOff,
    FileImage,
    Fingerprint,
    Flame,
    FlipHorizontal,
    FlipHorizontal2,
    Flower2,
    Focus,
    Folder,
    Footprints,
    Gauge,
    Gem,
    Globe,
    Grid2x2,
    Grip,
    Group,
    Hand,
    HardDrive,
    Headphones,
    Hexagon,
    Image,
    InfinityLoop,
    IterationCw,
    Lasso,
    Layers,
    LayoutGrid,
    Leaf,
    Library,
    Lightbulb,
    Link,
    ListOrdered,
    Lock,
    Magnet,
    Maximize2,
    Merge,
    MessageSquare,
    Minus,
    Mountain,
    MousePointer2,
    MousePointerClick,
    Move,
    Move3d,
    MoveDiagonal,
    MoveHorizontal,
    MoveUpRight,
    Navigation,
    Network,
    OctagonX,
    Orbit,
    PaintBucket,
    Paintbrush,
    PenLine,
    PenTool,
    Pin,
    PinOff,
    Pipette,
    Play,
    Plus,
    Puzzle,
    Radar,
    Radio,
    RectangleHorizontal,
    RectangleVertical,
    RefreshCw,
    Repeat,
    Rotate3d,
    RotateCcw,
    RotateCw,
    RotateCwSquare,
    Route,
    Ruler,
    Save,
    Scale3d,
    Scaling,
    Scan,
    ScanLine,
    ScanSearch,
    Scissors,
    Search,
    Shapes,
    Shield,
    Shrub,
    Slash,
    SlidersHorizontal,
    Sparkles,
    Speaker,
    Spline,
    Split,
    SprayCan,
    Sprout,
    Square,
    SquareDashed,
    SquareDashedMousePointer,
    SquareMinus,
    SquarePlus,
    Stamp,
    Star,
    StepForward,
    Sticker,
    Sun,
    Sunrise,
    Target,
    Thermometer,
    Tornado,
    Trash2,
    TrendingDown,
    TrendingUp,
    Triangle,
    TriangleRight,
    Type,
    Umbrella,
    Unlink,
    Video,
    VolumeX,
    WandSparkles,
    Waves,
    Waypoints,
    Weight,
    Wind,
    Zap,
    Count
};

enum class ToolDeckItemMode : uint8_t
{
    Tool    = 0u, // [-] - Exclusive cursor tool (one active per workspace)
    Toggle  = 1u, // [-] - Independent switch (snap, mirror, isolate) that stays lit while on
    Command = 2u, // [-] - One-shot command (bake, export, focus, delete) that flashes once
};

enum class ToolDeckTopic : uint8_t
{
    None        = 0u,
    Tool        = 1u,
    Workspace   = 2u,
    Debug       = 3u,
    InspectTool = 4u,
};

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct ToolDeckToolSpec
{
    std::string      Key       {};                           // [-] - Slug key ("select", "box-select", "move")
    std::string      Label     {};                           // [-] - Display label ("Select", "Box select")
    ToolDeckSymbol   Symbol    = ToolDeckSymbol::Box;        // [-] - 24x24 Lucide vector icon symbol
    std::string      Hint      {};                           // [-] - One-line hint shown in readout/flyout/tooltip
    std::string      Shortcut  {};                           // [-] - Optional keyboard shortcut ("Q", "Ctrl+D", "Del")
    ToolDeckItemMode Mode      = ToolDeckItemMode::Tool;     // [-] - Tool / Toggle / Command behavior
    bool             DefaultOn = false;                      // [-] - Default initial toggle state when Mode == Toggle
};

struct ToolDeckGroupSpec
{
    std::string                   Key   {};     // [-] - Group key ("select", "transform", "snap")
    std::string                   Label {};     // [-] - Captioned uppercase label ("Select", "Transform")
    int32_t                       Rank  = 1;    // [-] - Fold priority: Rank 1 folds last, highest Rank folds first
    std::vector<ToolDeckToolSpec> Tools {};     // [-] - Ordered tools inside this capsule
};

struct ToolDeckShelfSpec
{
    std::string Key   {}; // [-] - Shelf identifier ("Essentials", "Surface", "Simulation", "World", "Optimise", "Plugins")
    std::string Label {}; // [-] - Section heading in WorkspacePicker
};

struct ToolDeckWorkspaceSpec
{
    std::string                    Key        {};                      // [-] - Workspace key ("Scene", "UV", "Material", ...)
    std::string                    Label      {};                      // [-] - Display name ("Scene", "UV editor", ...)
    ToolDeckSymbol                 Symbol     = ToolDeckSymbol::Box;   // [-] - Workspace icon
    std::string                    Shelf      = "Plugins";             // [-] - Shelf key
    std::string                    Note       {};                      // [-] - One-line workspace summary
    bool                           Plugin     = false;                 // [-] - True for registered plugin decks
    bool                           Deferred   = false;                 // [-] - True for prototype decks explicitly deferred in the Editor
    std::vector<std::string>       DebugViews { "Lit" };               // [-] - Per-workspace Debug selector entries
    std::vector<ToolDeckGroupSpec> Groups     {};                      // [-] - Ordered tool groups
};

struct ToolDeckFoldPlan
{
    std::vector<bool> FoldedGroups    {};     // [-] - True where group i folds into a single 36px stack capsule
    uint32_t          ShownGroupCount = 0u;   // [cnt] - Leading groups shown directly; remainder moves into +N overflow
};

struct ToolDeckEvent
{
    ToolDeckTopic    Topic        = ToolDeckTopic::None;     // [-] - Event topic
    std::string      WorkspaceKey {};                        // [-] - Active workspace key
    std::string      GroupKey     {};                        // [-] - Group key (Tool / InspectTool)
    std::string      ToolKey      {};                        // [-] - Tool key (Tool / InspectTool)
    std::string      Label        {};                        // [-] - Tool display label
    ToolDeckItemMode Mode         = ToolDeckItemMode::Tool;  // [-] - Tool / Toggle / Command
    bool             ToggledOn    = false;                   // [-] - Resulting switch state when Mode == Toggle
    std::string      DebugView    {};                        // [-] - Active debug view label
    Point2D          InspectSpot  {};                        // [px] - Logical anchor for InspectTool requests
};

//------------------------------------------------------------------------------------------------------------------------
//                                                  CLASS DECLARATION
//------------------------------------------------------------------------------------------------------------------------

class ToolDeckBar
{
public:
    static constexpr float RecommendedHeightPx = 52.0f; // [px] - Fixed single-row ToolDeck height
    static constexpr float ButtonSizePx        = 30.0f; // [px] - Square icon button extent
    static constexpr float ButtonGapPx         = 2.0f;  // [px] - Intra-capsule button gap
    static constexpr float CapsulePadPx        = 3.0f;  // [px] - Capsule inner padding (36px capsule height)
    static constexpr float GroupBetweenPx      = 12.0f; // [px] - Horizontal spacing between groups

    using EventCallback = std::function<void(const ToolDeckEvent&)>;

    ToolDeckBar();
    ~ToolDeckBar() noexcept = default;

    static void ConstructIcon(
        PixelSpace&    Surface,
        ToolDeckSymbol Symbol,
        Point2D        TopLeft,
        float          SizePx,
        ColorRgba      Ink,
        float          ViewBoxStrokeWidth = 1.7f) noexcept;

    [[nodiscard]] static float            ComputeCapsuleWidth(uint32_t ToolCount) noexcept;
    [[nodiscard]] static ToolDeckFoldPlan PlanFolds(std::span<const ToolDeckGroupSpec> Groups, float AvailableRoomPx);

    void RegisterWorkspace(ToolDeckWorkspaceSpec Workspace);
    void AssignEventCallback(EventCallback Callback) noexcept { OnEvent = std::move(Callback); }
    void ConfigureKeyboardShortcutsEnabled(bool Enabled) noexcept { KeyboardShortcutsEnabled = Enabled; }
    [[nodiscard]] bool QueryKeyboardShortcutsEnabled() const noexcept { return KeyboardShortcutsEnabled; }

    bool ConfigureCurrentWorkspace(std::string_view WorkspaceKey, bool EmitCallback = false);
    void SetActiveToolSilent(std::string_view WorkspaceKey, std::string_view GroupKey, std::string_view ToolKey);
    void SetToolToggledSilent(std::string_view WorkspaceKey, std::string_view GroupKey, std::string_view ToolKey, bool Enabled);
    void SetDebugViewSilent(std::string_view WorkspaceKey, std::string_view DebugView);
    bool RunTool(std::string_view GroupKey, std::string_view ToolKey, bool EmitCallback = true);
    void TogglePin(std::string_view WorkspaceKey);

    [[nodiscard]] std::span<const ToolDeckWorkspaceSpec> QueryWorkspaces() const noexcept { return Workspaces; }
    [[nodiscard]] std::span<const ToolDeckShelfSpec>     QueryShelves() const noexcept { return Shelves; }
    [[nodiscard]] std::span<const std::string>           QueryPinnedWorkspaces() const noexcept { return PinnedKeys; }
    [[nodiscard]] const ToolDeckWorkspaceSpec*           FindWorkspace(std::string_view WorkspaceKey) const noexcept;
    [[nodiscard]] const ToolDeckWorkspaceSpec&           InspectCurrentWorkspace() const noexcept;
    [[nodiscard]] std::string_view                       QueryCurrentWorkspaceKey() const noexcept { return CurrentWorkspaceKey; }
    [[nodiscard]] std::string_view                       QueryActiveGroupKey(std::string_view WorkspaceKey = {}) const noexcept;
    [[nodiscard]] std::string_view                       QueryActiveToolKey(std::string_view WorkspaceKey = {}) const noexcept;
    [[nodiscard]] bool QueryToolToggled(
        std::string_view WorkspaceKey,
        std::string_view GroupKey,
        std::string_view ToolKey) const noexcept;
    [[nodiscard]] std::string_view QueryDebugView(std::string_view WorkspaceKey = {}) const noexcept;

    [[nodiscard]] bool        QueryAnyOverlayOpen() const noexcept { return PickerOpen || FlyoutOpen || DebugMenuOpen; }
    [[nodiscard]] bool        QueryPickerOpen() const noexcept { return PickerOpen; }
    [[nodiscard]] bool        QueryFlyoutOpen() const noexcept { return FlyoutOpen; }
    [[nodiscard]] bool        QueryDebugMenuOpen() const noexcept { return DebugMenuOpen; }
    [[nodiscard]] bool        QuerySearchFocused() const noexcept { return PickerOpen && PickerSearchBuffer.Active; }
    [[nodiscard]] bool        QueryAnimating() const noexcept;
    [[nodiscard]] Rectangle2D QueryActiveOverlayBounds() const noexcept { return LastOverlayBounds; }
    void                      OpenWorkspacePicker() noexcept;
    void                      CloseAllOverlays() noexcept;

    void RenderDeckRow(
        PixelSpace&             Surface,
        Rectangle2D             DeckBounds,
        const PaneInputReading& Input,
        double                  DeltaSeconds,
        bool                    ExternalOverlayBlocking = false,
        bool                    SuppressKeyboardShortcuts = false);

    void RenderOverlays(
        PixelSpace&             OverlaySurface,
        Rectangle2D             HostPaneBounds,
        const PaneInputReading& Input,
        double                  DeltaSeconds);

private:
    struct WorkspaceMemory
    {
        std::string                               ActiveId    {}; // [-] - "group/tool" active cursor tool
        std::unordered_map<std::string, bool>     Toggled     {}; // [-] - "group/tool" -> switch state
        std::unordered_map<std::string, std::string> Faces    {}; // [-] - groupKey -> remembered stack face toolKey
        std::string                               ActiveDebug {}; // [-] - Selected Debug view label
    };

    WorkspaceMemory&       EnsureMemory(const ToolDeckWorkspaceSpec& Workspace);
    const WorkspaceMemory* FindMemory(std::string_view WorkspaceKey) const noexcept;
    void                   ExecuteToolInternal(
        const ToolDeckWorkspaceSpec& Workspace,
        const ToolDeckGroupSpec&     Group,
        const ToolDeckToolSpec&      Tool,
        bool                         EmitCallback);
    void                   ProcessKeyboardShortcuts(
        const ToolDeckWorkspaceSpec& Workspace,
        const PaneInputReading&      Input);

    std::vector<ToolDeckShelfSpec>                   Shelves                  {};
    std::vector<ToolDeckWorkspaceSpec>               Workspaces               {};
    std::vector<std::string>                         PinnedKeys               {};
    std::string                                      CurrentWorkspaceKey      = "Scene";
    std::unordered_map<std::string, WorkspaceMemory> Memories                 {};
    EventCallback                                    OnEvent                  {};
    bool                                             KeyboardShortcutsEnabled = true;

    // Layout & interaction anchors
    Rectangle2D LastDeckBounds            {};
    Rectangle2D WorkspaceButtonBounds     {};
    Rectangle2D DebugButtonBounds         {};
    Rectangle2D LastOverlayBounds         {};
    float       MeasuredGroupsRoomPx      = 800.0f;
    float       SweepTimerSeconds         = 0.0f;

    // Command pulse ring animation ("workspace:group/tool" -> remaining seconds [0..0.45])
    std::unordered_map<std::string, float> CommandFlashTimers {};

    // Press-and-hold timer on folded stack buttons (320 ms)
    std::string HoldStackGroupKey         {};
    Rectangle2D HoldStackAnchor           {};
    float       HoldStackElapsedSeconds   = 0.0f;
    bool        HoldStackTriggered        = false;

    // Hover hint tooltip state (420 ms delay)
    std::string HoverToolFullId           {};
    ToolDeckToolSpec HoverToolCopy        {};
    Rectangle2D HoverButtonBounds         {};
    uint32_t    HoverStackCount           = 0u;
    float       HoverElapsedSeconds       = 0.0f;

    // Stack / +N Overflow Flyout state
    bool                      FlyoutOpen       = false;
    Point2D                   FlyoutAnchorSpot {};
    std::vector<std::string>  FlyoutGroupKeys  {};
    float                     FlyoutScrollY    = 0.0f;

    // Debug dropdown state
    bool  DebugMenuOpen   = false;
    float DebugMenuScrollY = 0.0f;

    // Workspace Picker dialog state
    bool           PickerOpen         = false;
    Point2D        PickerAnchorSpot   {};
    TextEditBuffer PickerSearchBuffer {};
    std::string    LastPickerQuery    {};
    uint32_t       PickerHighlightIdx = 0u;
    float          PickerScrollY      = 0.0f;
};

} // namespace Frontier
