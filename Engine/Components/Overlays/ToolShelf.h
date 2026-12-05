/*============================================================================================================================================
                                                                 TOOLSHELF.H
============================================================================================================================================*/
// 🧩 Shared 52px ToolDeck row (1:1 native port of ToolDeck.jsx + ToolDeck.css): workspace capsule + picker, rank-folded tool groups,
//    overflow stack, active-tool readout (hidden <=1040px), 134px DEBUG selector, per-workspace memory, and global keyboard shortcuts.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Overlays/ToolCluster.h"
#include "Engine/Components/Controls/TextInputField.h"

#include <array>
#include <cstdint>
#include <functional>
#include <string>
#include <vector>

namespace Frontier
{

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct ToolShelfExternalReading
{
    int32_t GizmoModeOrdinal       = -1;   // [0-3] - 0 Universal, 1 Translate, 2 Rotate, 3 Scale (-1 = leave deck memory)
    int32_t CoordinateSpaceOrdinal = -1;   // [0-2] - 0 Local, 1 Global, 2 World (-1 = leave deck memory)
    int32_t ActiveDebugOrdinal     = -1;   // [idx] - Selected index within resolved debug option list (-1 = leave)
    int8_t  GridSnapEnabled        = -1;   // [0-1] - Sticky translation/rotation/scale snap reading (-1 = leave)
};

struct ToolShelfReading
{
    std::string    WorkspaceKey       {}; // [-]     - Active workspace repository key
    std::string    WorkspaceLabel     {}; // [-]     - Active workspace display label
    bool           PickerOpen         = false;
    bool           FlyoutOpen         = false;
    bool           DebugSheetOpen     = false;
    std::string    SearchText         {}; // [-]     - Live picker search needle
    int32_t        CursorRow          = 0;  // [idx] - Highlighted flat picker row
    std::string    CursorWorkspaceKey {}; // [-]     - Workspace key under picker cursor
    uint32_t       VisiblePickerRows  = 0u; // [count] - Filtered picker row count
    uint32_t       PinnedCount        = 0u; // [count] - Number of pinned workspaces
    uint32_t       FoldedGroupCount   = 0u; // [count] - Groups folded into stacks at last layout width
    uint32_t       ShownGroupCount    = 0u; // [count] - Groups rendered inline before overflow stack
    std::string    ActiveToolLabel    {}; // [-]     - Current exclusive tool label (readout)
    bool           ShortcutConsumed   = false; // [-] - Deck consumed a tool/workspace key pulse this step
};

struct ToolShelfResult
{
    bool OverlayOpenAtEntry = false; // [-] - A ToolDeck sheet was open when this step began (blocks canvas pointer)
    bool AnyOverlayOpen     = false; // [-] - Any ToolDeck sheet visible after this step
    bool Animating          = false; // [-] - Command ring / hold / hint timer needs continuous refresh
    bool ShortcutConsumed   = false; // [-] - Deck consumed a keyboard shortcut this step
};

//------------------------------------------------------------------------------------------------------------------------
//                                                  CLASS DECLARATION
//------------------------------------------------------------------------------------------------------------------------

class ToolShelf
{
public:
    using WorkspaceSwitchCallback = std::function<void(ToolDeckHostSurface Surface, const ToolDeckWorkspaceEntry& Workspace)>;
    using ToolDirectiveCallback   = std::function<void(const ToolDeckDirective& Directive)>;
    using ToolSupportQuery        = ToolSupportPredicate;
    using DebugSelectionCallback  = std::function<void(const ToolDeckWorkspaceEntry& Workspace, uint32_t OptionIndex, std::string_view OptionLabel)>;
    using DebugOptionsQuery       = std::function<std::vector<std::string>(const ToolDeckWorkspaceEntry& Workspace)>;

    ToolShelf();

    void ConfigureActiveHost(ToolDeckHostSurface Surface) noexcept;
    void ConfigureWorkspaceSwitchCallback(WorkspaceSwitchCallback Callback);
    void ConfigureToolDirectiveCallback(ToolDirectiveCallback Callback);
    void ConfigureToolSupportQuery(ToolSupportQuery Callback);
    void ConfigureDebugSelectionCallback(DebugSelectionCallback Callback);
    void ConfigureDebugOptionsQuery(DebugOptionsQuery Callback);
    void ConfigureExternalTextFocusQuery(std::function<bool()> Callback);
    void ApplyExternalReading(const ToolShelfExternalReading& Reading) noexcept;
    void SelectActiveTool(std::string_view GroupKey, std::string_view ToolKey) noexcept;
    void AssignToolToggle(std::string_view GroupKey, std::string_view ToolKey, bool Enabled) noexcept;

    void DismissOverlays() noexcept;
    void TogglePicker() noexcept;

    [[nodiscard]] bool                        QueryOverlayOpen() const noexcept;
    [[nodiscard]] bool                        QueryAnimating() const noexcept { return LastAnimating; }
    [[nodiscard]] ToolDeckHostSurface         QueryActiveHost() const noexcept { return ActiveHost; }
    [[nodiscard]] const ToolDeckWorkspaceEntry& QueryActiveWorkspace() const noexcept;
    [[nodiscard]] Rectangle2D                 QueryWorkspaceCapsuleBounds() const noexcept { return WorkspaceCapsuleBounds; }
    [[nodiscard]] Rectangle2D                 QueryDebugButtonBounds() const noexcept { return DebugButtonBounds; }
    [[nodiscard]] Rectangle2D                 QueryPickerBounds(Rectangle2D PaneBounds) const noexcept;
    [[nodiscard]] ToolShelfReading            InspectReading() const;
    [[nodiscard]] const ToolDeckWorkspaceMemory& InspectMemory(std::string_view WorkspaceKey) const noexcept;
    [[nodiscard]] bool                        VerifyToolSupported(std::string_view GroupKey, std::string_view ToolKey) const;

    [[nodiscard]] ToolShelfResult Construct(
        PixelSpace&             Surface,
        Rectangle2D             DeckBounds,
        Rectangle2D             PaneBounds,
        const PaneInputReading& Input,
        double                  DeltaTimeSeconds,
        PixelSpace*             OverlaySurface = nullptr) noexcept;

    // 🧩 Renders only the floating sheets/hint on the foreground surface after the pane clip is popped.
    [[nodiscard]] bool ConstructOverlays(
        PixelSpace&             OverlaySurface,
        Rectangle2D             PaneBounds,
        const PaneInputReading& Input,
        double                  DeltaTimeSeconds) noexcept;

private:
    struct PickerRowEntry
    {
        uint32_t    WorkspaceOrdinal = 0u;
        std::string MatchedToolLabel {};
    };

    struct PickerSection
    {
        std::string                 Caption {};
        std::vector<PickerRowEntry> Rows    {};
    };

    void RequestWorkspace(uint32_t WorkspaceOrdinal);
    void TogglePinned(uint32_t WorkspaceOrdinal) noexcept;
    [[nodiscard]] int32_t FindPinnedSlot(uint32_t WorkspaceOrdinal) const noexcept;
    void RebuildPickerSections();
    void ProcessGlobalShortcuts(const PaneInputReading& Input, bool TextEditorBusy, bool& InOutConsumed);
    void DispatchInvocations(const std::vector<ToolDeckDirective>& Invocations);
    [[nodiscard]] std::vector<std::string> ResolveDebugOptions(const ToolDeckWorkspaceEntry& Workspace) const;
    [[nodiscard]] const ToolDeckToolEntry* FindToolByKey(
        const ToolDeckWorkspaceEntry& Workspace,
        std::string_view              GroupKey,
        std::string_view              ToolKey,
        uint32_t&                     OutGroupOrdinal,
        uint32_t&                     OutToolOrdinal) const noexcept;
    void SynchronizeExternalMemory(const ToolShelfExternalReading& Reading) noexcept;

    static constexpr uint32_t MaxWorkspaceSlots = 32u;

    ToolDeckHostSurface                                 ActiveHost          = ToolDeckHostSurface::WorldEditor;
    uint32_t                                            ActiveWorkspaceOrd  = 0u;
    std::array<ToolDeckWorkspaceMemory, MaxWorkspaceSlots> Memories         {};
    std::array<uint32_t, MaxWorkspaceSlots>             DebugOrdinals       {};
    std::vector<uint32_t>                               PinnedOrdinals      {};

    bool                                                PickerOpen          = false;
    TextEditBuffer                                      PickerSearchEditor  {};
    std::string                                         LastNeedle          {};
    std::vector<PickerSection>                          PickerSections      {};
    std::vector<PickerRowEntry>                         PickerFlatRows      {};
    int32_t                                             PickerCursor        = 0;
    float                                               PickerScrollPx      = 0.0f;

    bool                                                FlyoutOpen          = false;
    std::vector<uint32_t>                               FlyoutGroups        {};
    Rectangle2D                                         FlyoutAnchorBounds  {};
    Rectangle2D                                         FlyoutBounds        {};

    bool                                                DebugSheetOpen      = false;
    const ToolDeckWorkspaceEntry*                       DebugListWorkspace  = nullptr;
    std::vector<std::string>                            ResolvedDebugList   {};

    ToolHoverReading                                    HoveredTool         {};
    ToolHoverReading                                    HintTool            {};
    double                                              HintHoverSeconds    = 0.0;
    float                                               SweepSeconds        = 0.0f;
    bool                                                ShortcutConsumed    = false;
    bool                                                LastAnimating       = false;
    uint32_t                                            LastShownGroups     = 0u;
    uint32_t                                            LastFoldedGroups    = 0u;

    Rectangle2D                                         WorkspaceCapsuleBounds {};
    Rectangle2D                                         DebugButtonBounds      {};
    Rectangle2D                                         LastDeckBounds         {};
    Rectangle2D                                         LastPaneBounds         {};

    WorkspaceSwitchCallback                             WorkspaceSwitchSink {};
    ToolDirectiveCallback                               ToolDirectiveSink     {};
    ToolSupportQuery                                    SupportQuery            {};
    DebugSelectionCallback                              DebugSelectionSink    {};
    DebugOptionsQuery                                   DebugOptionsCallback    {};
    std::function<bool()>                               ExternalTextFocus       {};
};

} // namespace Frontier
