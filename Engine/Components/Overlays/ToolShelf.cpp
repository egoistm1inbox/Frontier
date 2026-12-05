/*============================================================================================================================================
                                                                TOOLSHELF.CPP
============================================================================================================================================*/
// 🧩 Implementation of ToolShelf (1:1 native port of ToolDeck.jsx + ToolDeck.css: 52px row, fold planner, picker, flyouts, readout, DEBUG).

#include "Engine/Components/Overlays/ToolShelf.h"

#include "Engine/Components/Controls/DropdownSelector.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <utility>

namespace Frontier
{

namespace
{

inline constexpr float kCapsuleMaxWidthPx   = 168.0f;
inline constexpr float kPickerWidthPx       = 330.0f;
inline constexpr float kPickerRowHeightPx   = 38.0f;
inline constexpr float kPickerSectionHeadPx = 19.0f;
inline constexpr float kPickerFooterHeight  = 38.0f;

[[nodiscard]] std::string TrimmedLower(std::string_view Source)
{
    std::size_t First = 0u;
    while (First < Source.size() && std::isspace(static_cast<unsigned char>(Source[First])) != 0)
    {
        ++First;
    }
    std::size_t Last = Source.size();
    while (Last > First && std::isspace(static_cast<unsigned char>(Source[Last - 1u])) != 0)
    {
        --Last;
    }
    std::string Out(Source.substr(First, Last - First));
    for (char& Ch : Out)
    {
        Ch = static_cast<char>(std::tolower(static_cast<unsigned char>(Ch)));
    }
    return Out;
}

[[nodiscard]] bool ContainsCaseInsensitive(std::string_view Haystack, std::string_view LowerNeedle)
{
    if (LowerNeedle.empty())
    {
        return true;
    }
    return TrimmedLower(Haystack).find(LowerNeedle) != std::string::npos;
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                                  CONFIGURATION & QUERIES
//------------------------------------------------------------------------------------------------------------------------

ToolShelf::ToolShelf()
{
    for (const char* Key : { "Scene", "UV", "Material" })
    {
        if (const ToolDeckWorkspaceEntry* Entry = ToolDeckRepository::FindWorkspace(Key))
        {
            PinnedOrdinals.push_back(ToolDeckRepository::QueryWorkspaceOrdinal(*Entry));
        }
    }
    const auto Workspaces = ToolDeckRepository::QueryWorkspaces();
    for (uint32_t Ord = 0u; Ord < Workspaces.size() && Ord < MaxWorkspaceSlots; ++Ord)
    {
        ToolCluster::SeedWorkspaceMemory(Workspaces[Ord], Memories[Ord]);
    }
    ActiveWorkspaceOrd = ToolDeckRepository::QueryWorkspaceOrdinal(QueryActiveWorkspace());
    RebuildPickerSections();
}

void ToolShelf::ConfigureActiveHost(ToolDeckHostSurface Surface) noexcept
{
    ActiveHost = Surface;
    if (const ToolDeckWorkspaceEntry* Entry = ToolDeckRepository::FindWorkspaceForHost(Surface))
    {
        const uint32_t Ord = ToolDeckRepository::QueryWorkspaceOrdinal(*Entry);
        if (Ord != ActiveWorkspaceOrd)
        {
            ActiveWorkspaceOrd = Ord;
            SweepSeconds       = 0.70f;
        }
    }
}

void ToolShelf::ConfigureWorkspaceSwitchCallback(WorkspaceSwitchCallback Callback)
{
    WorkspaceSwitchSink = std::move(Callback);
}

void ToolShelf::ConfigureToolDirectiveCallback(ToolDirectiveCallback Callback)
{
    ToolDirectiveSink = std::move(Callback);
}

void ToolShelf::ConfigureToolSupportQuery(ToolSupportQuery Callback)
{
    SupportQuery = std::move(Callback);
}

void ToolShelf::ConfigureDebugSelectionCallback(DebugSelectionCallback Callback)
{
    DebugSelectionSink = std::move(Callback);
}

void ToolShelf::ConfigureDebugOptionsQuery(DebugOptionsQuery Callback)
{
    DebugOptionsCallback = std::move(Callback);
}

void ToolShelf::ConfigureExternalTextFocusQuery(std::function<bool()> Callback)
{
    ExternalTextFocus = std::move(Callback);
}

void ToolShelf::ApplyExternalReading(const ToolShelfExternalReading& Reading) noexcept
{
    SynchronizeExternalMemory(Reading);
    if (Reading.ActiveDebugOrdinal >= 0 && ActiveWorkspaceOrd < DebugOrdinals.size())
    {
        const auto Options = ResolveDebugOptions(QueryActiveWorkspace());
        if (static_cast<std::size_t>(Reading.ActiveDebugOrdinal) < Options.size())
        {
            DebugOrdinals[ActiveWorkspaceOrd] = static_cast<uint32_t>(Reading.ActiveDebugOrdinal);
        }
    }
}

const ToolDeckToolEntry* ToolShelf::FindToolByKey(
    const ToolDeckWorkspaceEntry& Workspace,
    std::string_view              GroupKey,
    std::string_view              ToolKey,
    uint32_t&                     OutGroupOrdinal,
    uint32_t&                     OutToolOrdinal) const noexcept
{
    for (uint32_t G = 0u; G < Workspace.Groups.size(); ++G)
    {
        if (GroupKey != Workspace.Groups[G].Key)
        {
            continue;
        }
        for (uint32_t T = 0u; T < Workspace.Groups[G].Tools.size(); ++T)
        {
            if (ToolKey == Workspace.Groups[G].Tools[T].Key)
            {
                OutGroupOrdinal = G;
                OutToolOrdinal  = T;
                return &Workspace.Groups[G].Tools[T];
            }
        }
    }
    return nullptr;
}

void ToolShelf::SelectActiveTool(std::string_view GroupKey, std::string_view ToolKey) noexcept
{
    if (ActiveWorkspaceOrd >= Memories.size())
    {
        return;
    }
    const ToolDeckWorkspaceEntry& Workspace = QueryActiveWorkspace();
    uint32_t G = 0u;
    uint32_t T = 0u;
    if (FindToolByKey(Workspace, GroupKey, ToolKey, G, T) != nullptr)
    {
        ToolDeckWorkspaceMemory& Memory = Memories[ActiveWorkspaceOrd];
        Memory.ActiveGroupIndex = static_cast<int32_t>(G);
        Memory.ActiveToolIndex  = static_cast<int32_t>(T);
        Memory.StackFaceTool[G] = static_cast<int32_t>(T);
    }
}

void ToolShelf::AssignToolToggle(std::string_view GroupKey, std::string_view ToolKey, bool Enabled) noexcept
{
    if (ActiveWorkspaceOrd >= Memories.size())
    {
        return;
    }
    const ToolDeckWorkspaceEntry& Workspace = QueryActiveWorkspace();
    uint32_t G = 0u;
    uint32_t T = 0u;
    if (FindToolByKey(Workspace, GroupKey, ToolKey, G, T) != nullptr)
    {
        const uint32_t Flat = ToolCluster::QueryFlatToolOffset(Workspace.Groups, G) + T;
        if (Flat < 64u)
        {
            if (Enabled)
            {
                Memories[ActiveWorkspaceOrd].ToggleMask |= (1ull << Flat);
            }
            else
            {
                Memories[ActiveWorkspaceOrd].ToggleMask &= ~(1ull << Flat);
            }
        }
    }
}

void ToolShelf::SynchronizeExternalMemory(const ToolShelfExternalReading& Reading) noexcept
{
    const ToolDeckWorkspaceEntry& Workspace = QueryActiveWorkspace();
    if (ActiveWorkspaceOrd >= Memories.size())
    {
        return;
    }
    ToolDeckWorkspaceMemory& Memory = Memories[ActiveWorkspaceOrd];
    if (Reading.GizmoModeOrdinal >= 0 && Reading.GizmoModeOrdinal <= 3)
    {
        static constexpr const char* kModeKeys[4] = { "universal", "move", "rotate", "scale" };
        uint32_t G = 0u;
        uint32_t T = 0u;
        if (FindToolByKey(Workspace, "transform", kModeKeys[Reading.GizmoModeOrdinal], G, T) != nullptr)
        {
            Memory.ActiveGroupIndex = static_cast<int32_t>(G);
            Memory.ActiveToolIndex  = static_cast<int32_t>(T);
            Memory.StackFaceTool[G] = static_cast<int32_t>(T);
        }
    }
    if (Reading.CoordinateSpaceOrdinal >= 0)
    {
        uint32_t G = 0u;
        uint32_t T = 0u;
        if (FindToolByKey(Workspace, "snap", "world-space", G, T) != nullptr)
        {
            const uint32_t Flat = ToolCluster::QueryFlatToolOffset(Workspace.Groups, G) + T;
            if (Flat < 64u)
            {
                if (Reading.CoordinateSpaceOrdinal == 2)
                {
                    Memory.ToggleMask |= (1ull << Flat);
                }
                else
                {
                    Memory.ToggleMask &= ~(1ull << Flat);
                }
            }
        }
    }
    if (Reading.GridSnapEnabled >= 0)
    {
        uint32_t G = 0u;
        uint32_t T = 0u;
        if (FindToolByKey(Workspace, "snap", "grid-snap", G, T) != nullptr)
        {
            const uint32_t Flat = ToolCluster::QueryFlatToolOffset(Workspace.Groups, G) + T;
            if (Flat < 64u)
            {
                if (Reading.GridSnapEnabled != 0)
                {
                    Memory.ToggleMask |= (1ull << Flat);
                }
                else
                {
                    Memory.ToggleMask &= ~(1ull << Flat);
                }
            }
        }
    }
}

void ToolShelf::DismissOverlays() noexcept
{
    PickerOpen                = false;
    FlyoutOpen                = false;
    DebugSheetOpen            = false;
    PickerSearchEditor.Active = false;
    HintTool                  = {};
    HintHoverSeconds          = 0.0;
}

void ToolShelf::TogglePicker() noexcept
{
    if (PickerOpen)
    {
        PickerOpen                = false;
        PickerSearchEditor.Active = false;
        return;
    }
    FlyoutOpen       = false;
    DebugSheetOpen   = false;
    HintTool         = {};
    HintHoverSeconds = 0.0;
    PickerOpen       = true;
    PickerCursor     = 0;
    PickerScrollPx   = 0.0f;
    LastNeedle.clear();
    PickerSearchEditor.Begin("");
    PickerSearchEditor.DeleteSelection();
    RebuildPickerSections();
}

bool ToolShelf::QueryOverlayOpen() const noexcept
{
    return PickerOpen || FlyoutOpen || DebugSheetOpen;
}

const ToolDeckWorkspaceEntry& ToolShelf::QueryActiveWorkspace() const noexcept
{
    const auto Workspaces = ToolDeckRepository::QueryWorkspaces();
    return Workspaces[std::min<std::size_t>(ActiveWorkspaceOrd, Workspaces.size() - 1u)];
}

const ToolDeckWorkspaceMemory& ToolShelf::InspectMemory(std::string_view WorkspaceKey) const noexcept
{
    if (const ToolDeckWorkspaceEntry* Entry = ToolDeckRepository::FindWorkspace(WorkspaceKey))
    {
        const uint32_t Ord = ToolDeckRepository::QueryWorkspaceOrdinal(*Entry);
        if (Ord < Memories.size())
        {
            return Memories[Ord];
        }
    }
    return Memories[0];
}

bool ToolShelf::VerifyToolSupported(std::string_view GroupKey, std::string_view ToolKey) const
{
    uint32_t G = 0u;
    uint32_t T = 0u;
    const ToolDeckWorkspaceEntry& Workspace = QueryActiveWorkspace();
    const ToolDeckToolEntry* Tool = FindToolByKey(Workspace, GroupKey, ToolKey, G, T);
    if (Tool == nullptr || Workspace.HostSurface == ToolDeckHostSurface::None)
    {
        return false;
    }
    if (SupportQuery)
    {
        return SupportQuery(ToolDeckDirective{ &Workspace, &Workspace.Groups[G], Tool, false });
    }
    return true;
}

std::vector<std::string> ToolShelf::ResolveDebugOptions(const ToolDeckWorkspaceEntry& Workspace) const
{
    if (DebugOptionsCallback)
    {
        std::vector<std::string> Options = DebugOptionsCallback(Workspace);
        if (!Options.empty())
        {
            return Options;
        }
    }
    std::vector<std::string> Options;
    Options.reserve(Workspace.DebugViews.size());
    for (const char* Label : Workspace.DebugViews)
    {
        Options.emplace_back(Label);
    }
    return Options;
}

ToolShelfReading ToolShelf::InspectReading() const
{
    ToolShelfReading Reading {};
    const ToolDeckWorkspaceEntry& Workspace = QueryActiveWorkspace();
    const ToolDeckWorkspaceMemory& Memory = Memories[std::min<std::size_t>(ActiveWorkspaceOrd, Memories.size() - 1u)];
    Reading.WorkspaceKey     = Workspace.Key;
    Reading.WorkspaceLabel   = Workspace.Label;
    Reading.PickerOpen       = PickerOpen;
    Reading.FlyoutOpen       = FlyoutOpen;
    Reading.DebugSheetOpen   = DebugSheetOpen;
    Reading.SearchText       = PickerSearchEditor.Text;
    Reading.CursorRow        = PickerCursor;
    Reading.VisiblePickerRows = static_cast<uint32_t>(PickerFlatRows.size());
    Reading.PinnedCount      = static_cast<uint32_t>(PinnedOrdinals.size());
    Reading.ShownGroupCount  = LastShownGroups;
    Reading.FoldedGroupCount = LastFoldedGroups;
    Reading.ShortcutConsumed = ShortcutConsumed;
    if (PickerCursor >= 0 && static_cast<std::size_t>(PickerCursor) < PickerFlatRows.size())
    {
        Reading.CursorWorkspaceKey = ToolDeckRepository::QueryWorkspaces()[PickerFlatRows[static_cast<std::size_t>(PickerCursor)].WorkspaceOrdinal].Key;
    }
    if (Memory.ActiveGroupIndex >= 0 && static_cast<std::size_t>(Memory.ActiveGroupIndex) < Workspace.Groups.size())
    {
        const auto& Tools = Workspace.Groups[static_cast<std::size_t>(Memory.ActiveGroupIndex)].Tools;
        if (Memory.ActiveToolIndex >= 0 && static_cast<std::size_t>(Memory.ActiveToolIndex) < Tools.size())
        {
            Reading.ActiveToolLabel = Tools[static_cast<std::size_t>(Memory.ActiveToolIndex)].Label;
        }
    }
    return Reading;
}

//------------------------------------------------------------------------------------------------------------------------
//                                               WORKSPACE & PICKER SELECTION
//------------------------------------------------------------------------------------------------------------------------

int32_t ToolShelf::FindPinnedSlot(uint32_t WorkspaceOrdinal) const noexcept
{
    const auto It = std::find(PinnedOrdinals.begin(), PinnedOrdinals.end(), WorkspaceOrdinal);
    return (It != PinnedOrdinals.end()) ? static_cast<int32_t>(It - PinnedOrdinals.begin()) : -1;
}

void ToolShelf::TogglePinned(uint32_t WorkspaceOrdinal) noexcept
{
    const int32_t Slot = FindPinnedSlot(WorkspaceOrdinal);
    if (Slot >= 0)
    {
        if (PinnedOrdinals.size() > 1u)
        {
            PinnedOrdinals.erase(PinnedOrdinals.begin() + Slot);
        }
    }
    else
    {
        PinnedOrdinals.push_back(WorkspaceOrdinal);
    }
    RebuildPickerSections();
}

void ToolShelf::RequestWorkspace(uint32_t WorkspaceOrdinal)
{
    const auto Workspaces = ToolDeckRepository::QueryWorkspaces();
    if (WorkspaceOrdinal >= Workspaces.size() || WorkspaceOrdinal >= MaxWorkspaceSlots)
    {
        return;
    }
    const ToolDeckWorkspaceEntry& Target = Workspaces[WorkspaceOrdinal];
    if (Target.HostSurface == ToolDeckHostSurface::None)
    {
        return; // Honest greyed-out entry: never activate a missing solver host.
    }
    const bool Changed = (WorkspaceOrdinal != ActiveWorkspaceOrd);
    ActiveWorkspaceOrd         = WorkspaceOrdinal;
    ActiveHost                 = Target.HostSurface;
    FlyoutOpen                 = false;
    DebugSheetOpen             = false;
    PickerOpen                 = false;
    PickerSearchEditor.Active  = false;
    HintTool                   = {};
    HintHoverSeconds           = 0.0;
    if (Changed)
    {
        SweepSeconds = 0.70f;
    }
    ToolCluster::SeedWorkspaceMemory(Target, Memories[ActiveWorkspaceOrd]);
    if (WorkspaceSwitchSink)
    {
        WorkspaceSwitchSink(Target.HostSurface, Target);
    }
}

void ToolShelf::RebuildPickerSections()
{
    PickerSections.clear();
    PickerFlatRows.clear();

    const auto Workspaces = ToolDeckRepository::QueryWorkspaces();
    const std::string Needle = TrimmedLower(PickerSearchEditor.Text);

    if (!Needle.empty())
    {
        PickerSection Found { "RESULTS", {} };
        for (uint32_t Ord = 0u; Ord < Workspaces.size(); ++Ord)
        {
            const ToolDeckWorkspaceEntry& W = Workspaces[Ord];
            const std::string Haystack = std::string(W.Label) + " " + W.Note + " " + W.Shelf;
            if (ContainsCaseInsensitive(Haystack, Needle))
            {
                Found.Rows.push_back({ Ord, {} });
                continue;
            }
            for (const ToolDeckGroupEntry& G : W.Groups)
            {
                bool Matched = false;
                for (const ToolDeckToolEntry& T : G.Tools)
                {
                    if (ContainsCaseInsensitive(T.Label, Needle))
                    {
                        Found.Rows.push_back({ Ord, T.Label });
                        Matched = true;
                        break;
                    }
                }
                if (Matched)
                {
                    break;
                }
            }
        }
        if (!Found.Rows.empty())
        {
            for (const auto& Row : Found.Rows)
            {
                PickerFlatRows.push_back(Row);
            }
            PickerSections.push_back(std::move(Found));
        }
        return;
    }

    PickerSection Pinned { "PINNED", {} };
    for (const uint32_t Ord : PinnedOrdinals)
    {
        if (Ord < Workspaces.size())
        {
            Pinned.Rows.push_back({ Ord, {} });
        }
    }
    if (!Pinned.Rows.empty())
    {
        for (const auto& Row : Pinned.Rows)
        {
            PickerFlatRows.push_back(Row);
        }
        PickerSections.push_back(std::move(Pinned));
    }

    for (const ToolDeckShelfEntry& Shelf : ToolDeckRepository::QueryShelves())
    {
        PickerSection Section { Shelf.Label, {} };
        for (uint32_t Ord = 0u; Ord < Workspaces.size(); ++Ord)
        {
            if (std::string_view(Workspaces[Ord].Shelf) == std::string_view(Shelf.Key) && FindPinnedSlot(Ord) < 0)
            {
                Section.Rows.push_back({ Ord, {} });
            }
        }
        if (!Section.Rows.empty())
        {
            for (const auto& Row : Section.Rows)
            {
                PickerFlatRows.push_back(Row);
            }
            PickerSections.push_back(std::move(Section));
        }
    }
}

void ToolShelf::DispatchInvocations(const std::vector<ToolDeckDirective>& Invocations)
{
    for (const ToolDeckDirective& Directive : Invocations)
    {
        if (ToolDirectiveSink)
        {
            ToolDirectiveSink(Directive);
        }
    }
}

void ToolShelf::ProcessGlobalShortcuts(const PaneInputReading& Input, bool TextEditorBusy, bool& InOutConsumed)
{
    if (Input.BackquotePressed && !TextEditorBusy)
    {
        TogglePicker();
        InOutConsumed = true;
        return;
    }
    if (PickerOpen)
    {
        if (Input.EscapePressed)
        {
            PickerOpen                = false;
            PickerSearchEditor.Active = false;
            InOutConsumed             = true;
            return;
        }
        const int32_t RowCount = static_cast<int32_t>(PickerFlatRows.size());
        if (RowCount > 0)
        {
            if (Input.ArrowDownPressed)
            {
                PickerCursor  = (PickerCursor + 1) % RowCount;
                InOutConsumed = true;
            }
            else if (Input.ArrowUpPressed)
            {
                PickerCursor  = (PickerCursor + RowCount - 1) % RowCount;
                InOutConsumed = true;
            }
            if (Input.EnterPressed && PickerCursor >= 0 && PickerCursor < RowCount)
            {
                const uint32_t Ord = PickerFlatRows[static_cast<std::size_t>(PickerCursor)].WorkspaceOrdinal;
                InOutConsumed = true;
                RequestWorkspace(Ord);
                return;
            }
        }
        return;
    }
    if (TextEditorBusy)
    {
        return;
    }
    if (Input.EscapePressed)
    {
        FlyoutOpen      = false;
        DebugSheetOpen  = false;
        InOutConsumed   = true;
        return;
    }
    if (Input.PinnedSlotPressed >= 1u && Input.PinnedSlotPressed <= PinnedOrdinals.size())
    {
        RequestWorkspace(PinnedOrdinals[Input.PinnedSlotPressed - 1u]);
        InOutConsumed = true;
        return;
    }
    if ((Input.CyclePinnedNext || Input.CyclePinnedPrev) && !PinnedOrdinals.empty())
    {
        std::vector<uint32_t> Cycle = PinnedOrdinals;
        if (FindPinnedSlot(ActiveWorkspaceOrd) < 0)
        {
            Cycle.push_back(ActiveWorkspaceOrd);
        }
        const auto It = std::find(Cycle.begin(), Cycle.end(), ActiveWorkspaceOrd);
        const std::size_t At    = (It != Cycle.end()) ? static_cast<std::size_t>(It - Cycle.begin()) : 0u;
        const std::size_t Count = Cycle.size();
        const std::size_t Next  = Input.CyclePinnedNext ? ((At + 1u) % Count) : ((At + Count - 1u) % Count);
        RequestWorkspace(Cycle[Next]);
        InOutConsumed = true;
        return;
    }

    // Single-key / Ctrl+ / Alt+ tool shortcuts of the active workspace (ToolDeck.jsx Press handler).
    const bool AltOnlyChord = Input.AltHeld && !Input.ControlHeld;
    const bool ShiftDigitChord = Input.ShiftHeld && !Input.ControlHeld && !Input.AltHeld &&
        Input.TypedUtf8.size() == 1u && Input.TypedUtf8[0] >= '0' && Input.TypedUtf8[0] <= '9';
    std::string Pressed = Input.ControlHeld ? "Ctrl+" : (AltOnlyChord ? "Alt+" : (ShiftDigitChord ? "Shift+" : ""));
    for (const char Ch : Input.TypedUtf8)
    {
        if (Ch == ' ')
        {
            Pressed += "Space";
        }
        else if (static_cast<unsigned char>(Ch) >= 32u && Ch != '`')
        {
            if (Input.ShiftHeld && Ch >= 'a' && Ch <= 'z')
            {
                continue; // Shift+letter produces uppercase TypedUtf8; plain letter tools own it.
            }
            Pressed += static_cast<char>(std::toupper(static_cast<unsigned char>(Ch)));
        }
    }
    if (Input.DeletePressed)
    {
        Pressed = Input.ControlHeld ? "Ctrl+Del" : "Del";
    }
    else if (Input.TabPressed && !Input.ControlHeld)
    {
        Pressed = "Tab";
    }
    else if (Input.ShortcutUndo)
    {
        Pressed = "Ctrl+Z";
    }
    else if (Input.ShortcutRedo)
    {
        Pressed = "Ctrl+Shift+Z";
    }
    if (Pressed.empty() || Pressed == "Ctrl+" || Pressed == "Alt+")
    {
        return;
    }

    const ToolDeckWorkspaceEntry& Workspace = QueryActiveWorkspace();
    if (Workspace.HostSurface == ToolDeckHostSurface::None)
    {
        return;
    }
    ToolDeckWorkspaceMemory& Memory = Memories[ActiveWorkspaceOrd];
    for (uint32_t G = 0u; G < Workspace.Groups.size(); ++G)
    {
        const auto& Tools = Workspace.Groups[G].Tools;
        for (uint32_t T = 0u; T < Tools.size(); ++T)
        {
            const ToolDeckToolEntry& Tool = Tools[T];
            if (Tool.Shortcut[0] == '\0')
            {
                continue;
            }
            if (TrimmedLower(Tool.Shortcut) == TrimmedLower(Pressed))
            {
                if (SupportQuery && !SupportQuery(ToolDeckDirective{ &Workspace, &Workspace.Groups[G], &Tool, false }))
                {
                    return;
                }
                const ToolDeckDirective Directive = ToolCluster::InvokeTool(Workspace, G, T, Memory);
                InOutConsumed = true;
                if (ToolDirectiveSink)
                {
                    ToolDirectiveSink(Directive);
                }
                return;
            }
        }
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                                       PICKER BOUNDS
//------------------------------------------------------------------------------------------------------------------------

Rectangle2D ToolShelf::QueryPickerBounds(Rectangle2D PaneBounds) const noexcept
{
    const float Width = std::min(kPickerWidthPx, std::max(200.0f, PaneBounds.Width - 16.0f));
    float ContentH    = 8.0f + 34.0f + 6.0f + kPickerFooterHeight + 8.0f;
    for (std::size_t S = 0u; S < PickerSections.size(); ++S)
    {
        ContentH += kPickerSectionHeadPx + static_cast<float>(PickerSections[S].Rows.size()) * kPickerRowHeightPx + (S > 0u ? 5.0f : 0.0f);
    }
    if (TrimmedLower(PickerSearchEditor.Text).empty())
    {
        ContentH += 24.0f; // plugin note
    }
    if (PickerFlatRows.empty())
    {
        ContentH += 26.0f;
    }
    const float MaxH   = std::max(160.0f, PaneBounds.Height - 16.0f);
    const float Height = std::min(ContentH, std::min(620.0f, MaxH));
    const float AnchorX = (WorkspaceCapsuleBounds.Width > 1.0f) ? WorkspaceCapsuleBounds.X : (PaneBounds.X + 10.0f);
    const float AnchorY = (WorkspaceCapsuleBounds.Height > 1.0f) ? (WorkspaceCapsuleBounds.Bottom() + 8.0f) : (PaneBounds.Y + 48.0f);
    const float Left   = std::clamp(AnchorX, PaneBounds.X + 8.0f, std::max(PaneBounds.X + 8.0f, PaneBounds.Right() - Width - 8.0f));
    float Top = AnchorY;
    if (Top + Height > PaneBounds.Bottom() - 8.0f && WorkspaceCapsuleBounds.Y - 8.0f - Height >= PaneBounds.Y + 8.0f)
    {
        Top = WorkspaceCapsuleBounds.Y - 8.0f - Height;
    }
    else
    {
        Top = std::min(Top, std::max(PaneBounds.Y + 8.0f, PaneBounds.Bottom() - Height - 8.0f));
    }
    return { Left, Top, Width, Height };
}

//------------------------------------------------------------------------------------------------------------------------
//                                                    DECK CONSTRUCTION
//------------------------------------------------------------------------------------------------------------------------

ToolShelfResult ToolShelf::Construct(
    PixelSpace&             Surface,
    Rectangle2D             DeckBounds,
    Rectangle2D             PaneBounds,
    const PaneInputReading& Input,
    double                  DeltaTimeSeconds,
    PixelSpace*             OverlaySurface) noexcept
{
    using namespace ToolClusterMetrics;
    (void)OverlaySurface;
    ToolShelfResult Result {};
    Result.OverlayOpenAtEntry = QueryOverlayOpen();
    LastDeckBounds  = DeckBounds;
    LastPaneBounds  = PaneBounds;
    ShortcutConsumed = false;
    SweepSeconds    = std::max(0.0f, SweepSeconds - static_cast<float>(std::max(0.0, DeltaTimeSeconds)));

    for (ToolDeckWorkspaceMemory& Memory : Memories)
    {
        ToolCluster::AdvanceMemoryTimers(Memory, DeltaTimeSeconds);
    }

    const bool ExternalTextBusy = ExternalTextFocus && ExternalTextFocus();
    if (Input.KeyboardFocused || PickerOpen)
    {
        ProcessGlobalShortcuts(Input, ExternalTextBusy, ShortcutConsumed);
    }
    if (PickerOpen)
    {
        PaneInputReading SearchInput = Input;
        if (Input.BackquotePressed)
        {
            // Swallow the opening/closing backquote so it never enters the search needle.
            std::string Filtered;
            for (const char Ch : Input.TypedUtf8)
            {
                if (Ch != '`')
                {
                    Filtered.push_back(Ch);
                }
            }
            SearchInput.TypedUtf8 = std::move(Filtered);
        }
        SearchInput.EnterPressed = false; // Enter opens the highlighted workspace row (Construct is gated by ViewportPanel)
        WorkspaceAppearance::ForwardInputToTextBuffer(PickerSearchEditor, SearchInput, DeltaTimeSeconds);
        const std::string Needle = TrimmedLower(PickerSearchEditor.Text);
        if (Needle != LastNeedle)
        {
            LastNeedle     = Needle;
            PickerCursor   = 0;
            PickerScrollPx = 0.0f;
            RebuildPickerSections();
        }
    }
    Result.ShortcutConsumed = ShortcutConsumed;

    const ToolDeckWorkspaceEntry& Workspace = QueryActiveWorkspace();
    ToolDeckWorkspaceMemory&      Memory    = Memories[ActiveWorkspaceOrd];
    ToolCluster::SeedWorkspaceMemory(Workspace, Memory);

    const Point2D        Cursor { Input.PrimaryPointer.X, Input.PrimaryPointer.Y };
    const bool           AnySheetOpen = QueryOverlayOpen();
    const ControlPointer HeaderPointer = Input.PrimaryPointer;
    const bool           Narrow = DeckBounds.Width <= NarrowWidthPx;

    // Workspace-switch top sweep line (.td-deck::before 0.7s ease-out).
    if (SweepSeconds > 0.0f)
    {
        const float Alpha = std::clamp(SweepSeconds / 0.70f, 0.0f, 1.0f) * 0.90f;
        Surface.StrokeLine(
            { DeckBounds.X + 12.0f, DeckBounds.Y + 0.5f }, { DeckBounds.Right() - 12.0f, DeckBounds.Y + 0.5f },
            ColorRgba{ 59u, 130u, 246u, static_cast<uint8_t>(Alpha * 255.0f) }, 1.0f);
        Result.Animating = true;
    }

    // 1. Workspace capsule (.td-workspace: 36px, radius 11px, max-width 168px).
    const float LabelW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 12.0f, Workspace.Label);
    const float PluginExtra = Workspace.Plugin ? 16.0f : 0.0f;
    const float DesiredCapsuleW = 11.0f + 16.0f + 8.0f + LabelW + PluginExtra + 8.0f + 12.0f + 10.0f;
    const float CapsuleW = Narrow ? 44.0f : std::clamp(DesiredCapsuleW, 56.0f, kCapsuleMaxWidthPx);
    WorkspaceCapsuleBounds = { DeckBounds.X + 10.0f, DeckBounds.Y + 4.0f, CapsuleW, CapsuleHeightPx };
    {
        const bool Hovered = !AnySheetOpen && HeaderPointer.Enabled && WorkspaceCapsuleBounds.Contains(Cursor);
        const ColorRgba Fill = (Hovered || PickerOpen) ? ToolDeckColors::WorkspaceHover : ToolDeckColors::WorkspaceFill;
        Surface.FillRectangle(WorkspaceCapsuleBounds, Fill, CapsuleRadiusPx);
        const ColorRgba Stroke = PickerOpen ? ToolDeckColors::Accent
            : (Hovered ? ToolDeckColors::HoverStroke : ToolDeckColors::SubtleStroke);
        Surface.StrokeRectangle(WorkspaceCapsuleBounds, Stroke, CapsuleRadiusPx, 1.0f);

        ToolDeckRepository::ConstructSymbol(
            Surface, Workspace.Symbol,
            { WorkspaceCapsuleBounds.X + (Narrow ? 8.0f : 11.0f), WorkspaceCapsuleBounds.Y + 10.0f },
            16.0f, ToolDeckColors::WhiteInk, 1.7f);
        if (!Narrow)
        {
            const float TextX   = WorkspaceCapsuleBounds.X + 35.0f;
            const float MaxTextW = WorkspaceCapsuleBounds.Right() - 24.0f - PluginExtra - TextX;
            WorkspaceAppearance::ConstructTruncatedText(
                Surface, FontWeightClass::Regular, { TextX, WorkspaceCapsuleBounds.Y + 11.0f },
                std::max(10.0f, MaxTextW), 12.0f, ToolDeckColors::WhiteInk, Workspace.Label);
            if (Workspace.Plugin)
            {
                ToolDeckRepository::ConstructSymbol(
                    Surface, "Puzzle",
                    { WorkspaceCapsuleBounds.Right() - 36.0f, WorkspaceCapsuleBounds.Y + 13.0f },
                    10.0f, ColorRgba{ 138u, 138u, 138u, 255u }, 1.7f);
            }
        }
        ToolDeckRepository::ConstructSymbol(
            Surface, PickerOpen ? "ChevronUp" : "ChevronDown",
            { WorkspaceCapsuleBounds.Right() - 20.0f, WorkspaceCapsuleBounds.Y + 12.0f },
            12.0f, PickerOpen ? ToolDeckColors::Accent : ColorRgba{ 119u, 119u, 119u, 255u }, 1.7f);

        if (Hovered && HeaderPointer.Pressed)
        {
            TogglePicker();
        }
        ToolCluster::ConstructTrackedCaption(
            Surface,
            { WorkspaceCapsuleBounds.X, DeckBounds.Y + 4.0f + CapsuleHeightPx + CaptionGapPx, CapsuleW, CaptionHeightPx },
            "Workspace", false, !Narrow);
    }

    // Divider: 1px wide, 28px tall (.td-divider: margin 4px -2px 0 inside 12px flex gaps).
    const float DividerX = WorkspaceCapsuleBounds.Right() + 9.0f;
    Surface.StrokeLine(
        { DividerX, DeckBounds.Y + 8.0f }, { DividerX, DeckBounds.Y + 36.0f }, ToolDeckColors::DividerStroke, 1.0f);

    // 2. Right-side reservations: readout (>1040px) + 134px DEBUG selector.
    ResolvedDebugList = ResolveDebugOptions(Workspace);
    const bool  ShowDebug   = !ResolvedDebugList.empty();
    const bool  ShowReadout = DeckBounds.Width > ReadoutHideWidthPx;
    const float ReadoutW    = ShowReadout ? ReadoutWidthPx : 0.0f;
    const float DebugW      = ShowDebug ? DebugWidthPx : 0.0f;

    float RightX = DeckBounds.Right() - 12.0f;
    if (ShowDebug)
    {
        DebugButtonBounds = { RightX - DebugW, DeckBounds.Y + 4.0f, DebugW, CapsuleHeightPx };
        RightX = DebugButtonBounds.X - GroupGapPx;
    }
    else
    {
        DebugButtonBounds = {};
    }
    Rectangle2D ReadoutBounds {};
    if (ShowReadout)
    {
        ReadoutBounds = { RightX - ReadoutW, DeckBounds.Y + 4.0f, ReadoutW, CapsuleHeightPx };
        RightX = ReadoutBounds.X - GroupGapPx;
    }

    const float GroupsLeft  = WorkspaceCapsuleBounds.Right() + 21.0f;
    const float GroupsRoom  = std::max(0.0f, RightX - GroupsLeft);
    const ToolDeckFoldPlan Plan = ToolCluster::PlanToolFolds(Workspace.Groups, GroupsRoom);
    const uint32_t GroupCount   = static_cast<uint32_t>(std::min(Workspace.Groups.size(), static_cast<std::size_t>(ToolClusterMetrics::MaxGroups)));

    // 3. Captioned tool groups (folded by rank, then trailing overflow stack).
    const ToolClusterInteraction Interaction { &Input, DeltaTimeSeconds, !AnySheetOpen };
    const float WorkspaceAlpha = (Workspace.HostSurface == ToolDeckHostSurface::None) ? 0.65f : 1.0f;
    float GroupX = GroupsLeft;
    std::vector<ToolDeckDirective> StepInvocations;
    ToolHoverReading StepHover {};
    bool AnyHold = false;

    for (uint32_t G = 0u; G < Plan.ShownGroupCount && G < GroupCount; ++G)
    {
        if (G > 0u)
        {
            GroupX += GroupGapPx;
        }
        ToolClusterContact Contact = ToolCluster::ConstructGroup(
            Surface, { GroupX, DeckBounds.Y + 4.0f }, Workspace, G, Plan.Folded[G], Memory, Interaction, &SupportQuery, WorkspaceAlpha);
        GroupX += Contact.WidthPx;

        for (const auto& Inv : Contact.Invocations)
        {
            StepInvocations.push_back(Inv);
        }
        if (Contact.Hovered.Tool != nullptr)
        {
            StepHover = Contact.Hovered;
        }
        AnyHold = AnyHold || Contact.HoldActive;

        if (Contact.StackOpenRequested)
        {
            const bool SameFlyout = FlyoutOpen && FlyoutGroups.size() == 1u && FlyoutGroups[0] == G;
            FlyoutGroups.assign(1u, G);
            FlyoutAnchorBounds = Contact.StackAnchorBounds;
            FlyoutOpen         = !SameFlyout;
            DebugSheetOpen     = false;
            HintTool           = {};
            HintHoverSeconds   = 0.0;
        }
    }

    if (Plan.ShownGroupCount < GroupCount)
    {
        GroupX += GroupGapPx;
        bool HoldsInOverflow = false;
        for (uint32_t G = Plan.ShownGroupCount; G < GroupCount; ++G)
        {
            HoldsInOverflow = HoldsInOverflow || ToolCluster::QueryGroupHoldsActive(Workspace, G, Memory);
        }
        const bool OverflowOpen = FlyoutOpen && FlyoutGroups.size() > 1u;
        ToolClusterContact Contact = ToolCluster::ConstructOverflowCapsule(
            Surface, { GroupX, DeckBounds.Y + 4.0f }, Workspace, GroupCount - Plan.ShownGroupCount,
            HoldsInOverflow, OverflowOpen, Interaction);
        if (Contact.StackOpenRequested)
        {
            if (OverflowOpen)
            {
                FlyoutOpen = false;
            }
            else
            {
                FlyoutGroups.clear();
                for (uint32_t G = Plan.ShownGroupCount; G < GroupCount; ++G)
                {
                    FlyoutGroups.push_back(G);
                }
                FlyoutAnchorBounds = Contact.StackAnchorBounds;
                FlyoutOpen         = true;
                DebugSheetOpen     = false;
            }
            HintTool         = {};
            HintHoverSeconds = 0.0;
        }
    }
    DispatchInvocations(StepInvocations);

    // 4. Readout (.td-readout: 196px, 1px left rule, blue status dot + active tool + hint).
    if (ShowReadout)
    {
        Surface.StrokeLine(
            { ReadoutBounds.X, ReadoutBounds.Y }, { ReadoutBounds.X, ReadoutBounds.Bottom() },
            ColorRgba{ 255u, 255u, 255u, 13u }, 1.0f);
        const ToolDeckToolEntry* ActiveTool = nullptr;
        if (Memory.ActiveGroupIndex >= 0 && static_cast<std::size_t>(Memory.ActiveGroupIndex) < Workspace.Groups.size())
        {
            const auto& Tools = Workspace.Groups[static_cast<std::size_t>(Memory.ActiveGroupIndex)].Tools;
            if (Memory.ActiveToolIndex >= 0 && static_cast<std::size_t>(Memory.ActiveToolIndex) < Tools.size())
            {
                ActiveTool = &Tools[static_cast<std::size_t>(Memory.ActiveToolIndex)];
            }
        }
        if (ActiveTool != nullptr)
        {
            Surface.FillCircle({ ReadoutBounds.X + 15.0f, ReadoutBounds.Y + 10.5f }, 3.0f, ToolDeckColors::Accent);
            const float KeyW = ToolCluster::MeasureKeycapWidth(Surface, ActiveTool->Shortcut);
            WorkspaceAppearance::ConstructTruncatedText(
                Surface, FontWeightClass::Regular, { ReadoutBounds.X + 25.0f, ReadoutBounds.Y + 3.0f },
                std::max(16.0f, ReadoutW - 25.0f - (KeyW > 0.0f ? KeyW + 6.0f : 0.0f)), 12.0f,
                ColorRgba{ 236u, 236u, 236u, 255u }, ActiveTool->Label);
            if (KeyW > 0.0f)
            {
                (void)ToolCluster::ConstructKeycap(Surface, { ReadoutBounds.Right() - KeyW, ReadoutBounds.Y + 2.5f }, ActiveTool->Shortcut);
            }
            WorkspaceAppearance::ConstructTruncatedText(
                Surface, FontWeightClass::Regular, { ReadoutBounds.X + 12.0f, ReadoutBounds.Y + 21.0f },
                ReadoutW - 16.0f, 9.5f, ToolDeckColors::MutedInk, ActiveTool->Hint);
        }
        else
        {
            Surface.Text({ ReadoutBounds.X + 12.0f, ReadoutBounds.Y + 12.0f }, 9.5f, ToolDeckColors::MutedInk, "No tool");
        }
    }

    // 5. DEBUG view selector (.td-view: 134x36 r=11 #161616 + ChevronDown).
    if (ShowDebug)
    {
        const bool Hovered = !AnySheetOpen && HeaderPointer.Enabled && DebugButtonBounds.Contains(Cursor);
        Surface.FillRectangle(DebugButtonBounds, ToolDeckColors::CapsuleFill, CapsuleRadiusPx);
        Surface.StrokeRectangle(
            DebugButtonBounds,
            DebugSheetOpen ? ToolDeckColors::Accent : (Hovered ? ColorRgba{ 255u, 255u, 255u, 31u } : ColorRgba{ 255u, 255u, 255u, 13u }),
            CapsuleRadiusPx, 1.0f);
        const uint32_t DebugIdx = DebugOrdinals[ActiveWorkspaceOrd] % static_cast<uint32_t>(ResolvedDebugList.size());
        WorkspaceAppearance::ConstructTruncatedText(
            Surface, FontWeightClass::Regular, { DebugButtonBounds.X + 12.0f, DebugButtonBounds.Y + 11.5f },
            DebugW - 40.0f, 11.0f, ColorRgba{ 216u, 216u, 216u, 255u }, ResolvedDebugList[DebugIdx]);
        ToolDeckRepository::ConstructSymbol(
            Surface, DebugSheetOpen ? "ChevronUp" : "ChevronDown",
            { DebugButtonBounds.Right() - 23.0f, DebugButtonBounds.Y + 12.0f },
            12.0f, DebugSheetOpen ? ToolDeckColors::Accent : ColorRgba{ 119u, 119u, 119u, 255u }, 1.7f);
        ToolCluster::ConstructTrackedCaption(
            Surface,
            { DebugButtonBounds.X, DeckBounds.Y + 4.0f + CapsuleHeightPx + CaptionGapPx, DebugW, CaptionHeightPx },
            "Debug", false, true);

        if (Hovered && HeaderPointer.Pressed)
        {
            const bool Opening = !DebugSheetOpen;
            DebugSheetOpen     = Opening;
            DebugListWorkspace = &Workspace;
            PickerOpen         = false;
            FlyoutOpen         = false;
            HintTool           = {};
            HintHoverSeconds   = 0.0;
        }
    }

    // 6. Delayed hover hint timer (420ms on the same tool while no sheet is open).
    if (!QueryOverlayOpen() && StepHover.Tool != nullptr)
    {
        if (HintTool.Tool == StepHover.Tool)
        {
            HintHoverSeconds += std::max(0.0, DeltaTimeSeconds);
        }
        else
        {
            HintTool         = StepHover;
            HintHoverSeconds = 0.0;
        }
        if (HintHoverSeconds < HintDelaySeconds)
        {
            Result.Animating = true;
        }
    }
    else
    {
        HintTool         = {};
        HintHoverSeconds = 0.0;
    }

    // Fold-plan telemetry for InspectReading() consumers is recomputed from LastDeckBounds in InspectReading when needed.
    LastShownGroups = Plan.ShownGroupCount;
    LastFoldedGroups = 0u;
    for (uint32_t G = 0u; G < Plan.ShownGroupCount; ++G)
    {
        if (Plan.Folded[G])
        {
            ++LastFoldedGroups;
        }
    }

    Result.AnyOverlayOpen = QueryOverlayOpen();
    Result.Animating      = Result.Animating || AnyHold || SweepSeconds > 0.0f;
    for (const float Remaining : Memory.CommandRingSeconds)
    {
        if (Remaining > 0.0f)
        {
            Result.Animating = true;
            break;
        }
    }
    LastAnimating = Result.Animating;
    return Result;
}

//------------------------------------------------------------------------------------------------------------------------
//                                                  OVERLAY CONSTRUCTION
//------------------------------------------------------------------------------------------------------------------------

bool ToolShelf::ConstructOverlays(
    PixelSpace&             OverlaySurface,
    Rectangle2D             PaneBounds,
    const PaneInputReading& Input,
    double                  DeltaTimeSeconds) noexcept
{
    (void)DeltaTimeSeconds;
    const Point2D Cursor { Input.PrimaryPointer.X, Input.PrimaryPointer.Y };
    bool AnyConstructed = false;

    if (DebugSheetOpen && !ResolvedDebugList.empty())
    {
        AnyConstructed = true;
        std::vector<const char*> Labels;
        Labels.reserve(ResolvedDebugList.size());
        for (const std::string& Label : ResolvedDebugList)
        {
            Labels.push_back(Label.c_str());
        }
        const uint32_t Current = std::min<uint32_t>(DebugOrdinals[ActiveWorkspaceOrd], static_cast<uint32_t>(Labels.size() - 1u));
        uint32_t Chosen = Current;
        const Rectangle2D Sheet = DropdownSelector::QuerySheetBounds(
            OverlaySurface, DebugButtonBounds, Labels.data(), static_cast<uint32_t>(Labels.size()));
        if (DropdownSelector::ConstructOptionSheet(
                OverlaySurface, DebugButtonBounds, Labels.data(), static_cast<uint32_t>(Labels.size()),
                Current, Input.PrimaryPointer, Chosen).Clicked)
        {
            DebugOrdinals[ActiveWorkspaceOrd] = Chosen;
            DebugSheetOpen = false;
            if (DebugSelectionSink && DebugListWorkspace != nullptr && Chosen < ResolvedDebugList.size())
            {
                DebugSelectionSink(*DebugListWorkspace, Chosen, ResolvedDebugList[Chosen]);
            }
        }
        else if (Input.PrimaryPointer.Pressed && !Sheet.Contains(Cursor) && !DebugButtonBounds.Contains(Cursor))
        {
            DebugSheetOpen = false;
        }
    }

    if (FlyoutOpen && !FlyoutGroups.empty())
    {
        AnyConstructed = true;
        ToolDeckWorkspaceMemory& Memory = Memories[ActiveWorkspaceOrd];
        const float Height = std::min(
            ToolCluster::QueryFlyoutHeight(QueryActiveWorkspace(), FlyoutGroups),
            std::max(120.0f, PaneBounds.Height * 0.70f));
        const float Left = std::clamp(
            FlyoutAnchorBounds.X - 4.0f, PaneBounds.X + 8.0f,
            std::max(PaneBounds.X + 8.0f, PaneBounds.Right() - ToolClusterMetrics::FlyoutWidthPx - 8.0f));
        float Top = FlyoutAnchorBounds.Bottom() + 8.0f;
        if (Top + Height > PaneBounds.Bottom() - 8.0f && FlyoutAnchorBounds.Y - 8.0f - Height >= PaneBounds.Y + 8.0f)
        {
            Top = FlyoutAnchorBounds.Y - 8.0f - Height;
        }
        FlyoutBounds = { Left, Top, ToolClusterMetrics::FlyoutWidthPx, Height };

        std::vector<ToolDeckDirective> Invocations;
        const ToolCluster::ToolFlyoutContact Contact = ToolCluster::ConstructFlyout(
            OverlaySurface, FlyoutBounds, QueryActiveWorkspace(), FlyoutGroups, Memory,
            Input.PrimaryPointer, &SupportQuery, Invocations);
        DispatchInvocations(Invocations);
        if (!Contact.KeepOpen)
        {
            FlyoutOpen = false;
        }
    }

    if (PickerOpen)
    {
        AnyConstructed = true;
        const Rectangle2D Picker = QueryPickerBounds(PaneBounds);
        OverlaySurface.FillRectangle(Picker, ToolDeckColors::PickerFill, 16.0f);
        OverlaySurface.StrokeRectangle(Picker, ToolDeckColors::SubtleStroke, 16.0f, 1.0f);

        if (Input.PrimaryPointer.Pressed && !Picker.Contains(Cursor) && !WorkspaceCapsuleBounds.Contains(Cursor))
        {
            PickerOpen                = false;
            PickerSearchEditor.Active = false;
            return AnyConstructed;
        }

        // Search field (.td-find: 34px, #1d1d1d, blue focus ring).
        const Rectangle2D FindBox { Picker.X + 8.0f, Picker.Y + 8.0f, Picker.Width - 16.0f, 34.0f };
        OverlaySurface.FillRectangle(FindBox, ToolDeckColors::FindFill, 10.0f);
        OverlaySurface.StrokeRectangle(
            FindBox,
            PickerSearchEditor.Active ? ToolDeckColors::Accent : ColorRgba{ 255u, 255u, 255u, 18u },
            10.0f, 1.0f);
        ToolDeckRepository::ConstructSymbol(
            OverlaySurface, "Search", { FindBox.X + 10.0f, FindBox.Y + 10.5f }, 13.0f,
            PickerSearchEditor.Active ? ColorRgba{ 187u, 187u, 187u, 255u } : ColorRgba{ 119u, 119u, 119u, 255u }, 1.8f);

        const auto AllWorkspaces = ToolDeckRepository::QueryWorkspaces();
        char CountBuf[16] {};
        std::snprintf(CountBuf, sizeof(CountBuf), "%zu", AllWorkspaces.size());
        const Rectangle2D CountBadge { FindBox.Right() - 32.0f, FindBox.Y + 9.0f, 22.0f, 16.0f };
        OverlaySurface.FillRectangle(CountBadge, ColorRgba{ 38u, 38u, 38u, 255u }, 6.0f);
        OverlaySurface.TextCentered(CountBadge, 9.0f, ToolDeckColors::FaintInk, CountBuf);

        const Rectangle2D InputRect { FindBox.X + 31.0f, FindBox.Y + 2.0f, FindBox.Width - 68.0f, 30.0f };
        ControlPointer FindPointer = Input.PrimaryPointer;
        if (FindPointer.Enabled && Input.PrimaryPointer.Pressed && FindBox.Contains(Cursor) && !PickerSearchEditor.Active)
        {
            PickerSearchEditor.Begin(PickerSearchEditor.Text);
        }
        const uint32_t LengthBefore = PickerSearchEditor.Length;
        (void)TextInputField::Construct(OverlaySurface, InputRect, PickerSearchEditor, FindPointer, 12.0f, 1.0f, {}, true);
        if (PickerSearchEditor.Length == 0u)
        {
            OverlaySurface.PushClip(InputRect);
            OverlaySurface.Text(
                { InputRect.X + (PickerSearchEditor.Active ? 8.0f : 6.0f), FindBox.Y + 10.5f }, 12.0f,
                ColorRgba{ 98u, 98u, 98u, 255u }, "Find a workspace or tool");
            OverlaySurface.PopClip();
        }
        if (PickerSearchEditor.Length != LengthBefore || TrimmedLower(PickerSearchEditor.Text) != LastNeedle)
        {
            LastNeedle   = TrimmedLower(PickerSearchEditor.Text);
            PickerCursor = 0;
            RebuildPickerSections();
        }

        const Rectangle2D ListViewport {
            Picker.X + 4.0f, FindBox.Bottom() + 6.0f, Picker.Width - 8.0f,
            std::max(40.0f, Picker.Bottom() - kPickerFooterHeight - (FindBox.Bottom() + 6.0f))
        };

        // Measure full content height & cursor row offset for scrollIntoView({block: "nearest"}).
        float ContentH    = 0.0f;
        float CursorTop   = 0.0f;
        float CursorBottom = 0.0f;
        int32_t FlatIdx   = 0;
        for (std::size_t S = 0u; S < PickerSections.size(); ++S)
        {
            if (S > 0u) ContentH += 5.0f;
            ContentH += kPickerSectionHeadPx;
            for (std::size_t R = 0u; R < PickerSections[S].Rows.size(); ++R)
            {
                if (FlatIdx == PickerCursor)
                {
                    CursorTop    = ContentH;
                    CursorBottom = ContentH + kPickerRowHeightPx;
                }
                ContentH += kPickerRowHeightPx;
                ++FlatIdx;
            }
        }
        if (PickerFlatRows.empty())
        {
            ContentH += 26.0f;
        }
        if (TrimmedLower(PickerSearchEditor.Text).empty())
        {
            ContentH += 24.0f;
        }

        if (CursorTop < PickerScrollPx)
        {
            PickerScrollPx = CursorTop;
        }
        else if (CursorBottom > PickerScrollPx + ListViewport.Height)
        {
            PickerScrollPx = CursorBottom - ListViewport.Height;
        }
        if (ListViewport.Contains(Cursor) && Input.WheelDeltaY != 0.0f)
        {
            PickerScrollPx -= Input.WheelDeltaY * 36.0f;
        }
        PickerScrollPx = std::clamp(PickerScrollPx, 0.0f, std::max(0.0f, ContentH - ListViewport.Height));

        OverlaySurface.PushClip(ListViewport);
        float Y = ListViewport.Y - PickerScrollPx;
        FlatIdx = 0;
        for (std::size_t S = 0u; S < PickerSections.size(); ++S)
        {
            if (S > 0u)
            {
                Y += 4.0f;
                OverlaySurface.StrokeLine(
                    { ListViewport.X + 4.0f, Y }, { ListViewport.Right() - 4.0f, Y }, ToolDeckColors::CapsuleStroke, 1.0f);
                Y += 1.0f;
            }
            ToolCluster::ConstructTrackedCaption(
                OverlaySurface, { ListViewport.X + 12.0f, Y + 5.0f, ListViewport.Width - 24.0f, 12.0f },
                PickerSections[S].Caption, false, false, 8.0f, 1.4f);
            Y += kPickerSectionHeadPx;

            for (const PickerRowEntry& RowEntry : PickerSections[S].Rows)
            {
                const int32_t Mine = FlatIdx++;
                const ToolDeckWorkspaceEntry& W = AllWorkspaces[RowEntry.WorkspaceOrdinal];
                const Rectangle2D Row { ListViewport.X + 2.0f, Y, ListViewport.Width - 4.0f, kPickerRowHeightPx - 2.0f };
                const bool Current    = (RowEntry.WorkspaceOrdinal == ActiveWorkspaceOrd);
                const bool Available  = (W.HostSurface != ToolDeckHostSurface::None);
                const int32_t PinSlot = FindPinnedSlot(RowEntry.WorkspaceOrdinal);
                const bool Hovered    = Input.PrimaryPointer.Enabled && Row.Contains(Cursor);

                if (Hovered && PickerCursor != Mine)
                {
                    PickerCursor = Mine;
                }
                const bool AtCursor = (PickerCursor == Mine);
                if (AtCursor && Available)
                {
                    OverlaySurface.FillRectangle(Row, ToolDeckColors::RowActive, 9.0f);
                }
                if (Current)
                {
                    OverlaySurface.FillRectangle({ Row.X, Row.Y + 7.0f, 2.0f, Row.Height - 14.0f }, ToolDeckColors::Accent, 1.0f);
                }

                const float Alpha = Available ? 1.0f : 0.40f;
                const ColorRgba IconInk = Current ? ToolDeckColors::Accent
                    : (AtCursor ? ColorRgba{ 230u, 230u, 230u, 255u } : ColorRgba{ 141u, 141u, 141u, 255u });
                ToolDeckRepository::ConstructSymbol(
                    OverlaySurface, W.Symbol, { Row.X + 10.0f, Row.Y + 10.5f }, 15.0f,
                    ToolDeckColors::ScaleAlpha(IconInk, Alpha), 1.6f);

                const float TextX   = Row.X + 36.0f;
                const float KeyReserve = (PinSlot >= 0 && PinSlot < 9) ? 44.0f : 0.0f;
                const float TextMax = std::max(24.0f, Row.Right() - 36.0f - KeyReserve - TextX);
                WorkspaceAppearance::ConstructTruncatedText(
                    OverlaySurface, FontWeightClass::Regular, { TextX, Row.Y + 4.5f },
                    TextMax - (W.Plugin ? 14.0f : 0.0f), 12.0f,
                    ToolDeckColors::ScaleAlpha((Current || AtCursor) ? ColorRgba{ 255u, 255u, 255u, 255u } : ColorRgba{ 207u, 207u, 207u, 255u }, Alpha),
                    W.Label);
                if (W.Plugin)
                {
                    const float Lw = WorkspaceAppearance::MeasureWeightedTextWidth(OverlaySurface, FontWeightClass::Regular, 12.0f, W.Label);
                    ToolDeckRepository::ConstructSymbol(
                        OverlaySurface, "Puzzle", { TextX + std::min(Lw + 6.0f, TextMax - 12.0f), Row.Y + 6.5f },
                        10.0f, ColorRgba{ 138u, 138u, 138u, 255u }, 1.7f);
                }

                std::string Subtitle;
                if (!Available && W.UnavailableReason[0] != '\0')
                {
                    Subtitle = W.UnavailableReason;
                }
                else if (!RowEntry.MatchedToolLabel.empty())
                {
                    Subtitle = "Has " + RowEntry.MatchedToolLabel;
                }
                else
                {
                    Subtitle = W.Note;
                }
                WorkspaceAppearance::ConstructTruncatedText(
                    OverlaySurface, FontWeightClass::Regular, { TextX, Row.Y + 20.0f }, TextMax, 9.5f,
                    ToolDeckColors::ScaleAlpha(ColorRgba{ 108u, 108u, 108u, 255u }, Alpha), Subtitle);

                if (PinSlot >= 0 && PinSlot < 9)
                {
                    char SlotKey[12] {};
                    std::snprintf(SlotKey, sizeof(SlotKey), "Ctrl %d", PinSlot + 1);
                    (void)ToolCluster::ConstructKeycap(OverlaySurface, { Row.Right() - 70.0f, Row.Y + 10.5f }, SlotKey);
                }

                // Pin toggle (22x22 at right 8px): visible on hover, cursor row, or already pinned.
                const Rectangle2D PinBtn { Row.Right() - 30.0f, Row.Y + 7.0f, 22.0f, 22.0f };
                const bool PinHovered = Input.PrimaryPointer.Enabled && PinBtn.Contains(Cursor);
                if (PinHovered)
                {
                    OverlaySurface.FillRectangle(PinBtn, ColorRgba{ 44u, 44u, 44u, 255u }, 7.0f);
                }
                if (PinSlot >= 0 || Hovered || AtCursor)
                {
                    const ColorRgba PinInk = PinHovered ? ColorRgba{ 221u, 221u, 221u, 255u }
                        : (PinSlot >= 0 ? ColorRgba{ 154u, 154u, 154u, 255u } : ColorRgba{ 77u, 77u, 77u, 255u });
                    ToolDeckRepository::ConstructSymbol(
                        OverlaySurface, PinSlot >= 0 ? "Pin" : "PinOff",
                        { PinBtn.X + 5.0f, PinBtn.Y + 5.0f }, 12.0f, PinInk, 1.7f);
                }

                if (Input.PrimaryPointer.Pressed)
                {
                    if (PinHovered)
                    {
                        if (!(PinSlot >= 0 && PinnedOrdinals.size() == 1u))
                        {
                            TogglePinned(RowEntry.WorkspaceOrdinal);
                        }
                    }
                    else if (Hovered && Available)
                    {
                        RequestWorkspace(RowEntry.WorkspaceOrdinal);
                        OverlaySurface.PopClip();
                        return true;
                    }
                }
                Y += kPickerRowHeightPx;
            }
        }

        if (PickerFlatRows.empty())
        {
            const std::string EmptyMsg = std::string("No workspace or tool called \"") + PickerSearchEditor.Text + "\"";
            WorkspaceAppearance::ConstructTruncatedText(
                OverlaySurface, FontWeightClass::Regular, { ListViewport.X + 12.0f, Y + 8.0f },
                ListViewport.Width - 24.0f, 10.0f, ToolDeckColors::FaintInk, EmptyMsg);
            Y += 26.0f;
        }
        if (TrimmedLower(PickerSearchEditor.Text).empty())
        {
            ToolDeckRepository::ConstructSymbol(
                OverlaySurface, "Puzzle", { ListViewport.X + 10.0f, Y + 8.0f }, 11.0f,
                ColorRgba{ 85u, 85u, 85u, 255u }, 1.7f);
            WorkspaceAppearance::ConstructTruncatedText(
                OverlaySurface, FontWeightClass::Regular, { ListViewport.X + 27.0f, Y + 8.0f },
                ListViewport.Width - 36.0f, 8.5f, ColorRgba{ 85u, 85u, 85u, 255u },
                "Plugins add workspaces with Register({ Key, Label, Symbol, Groups })", true);
        }
        OverlaySurface.PopClip();

        // Scrollbar indicator on the right edge when content overflows.
        if (ContentH > ListViewport.Height + 1.0f)
        {
            const float Ratio = ListViewport.Height / ContentH;
            const float ThumbH = std::max(24.0f, ListViewport.Height * Ratio);
            const float ThumbY = ListViewport.Y + (ListViewport.Height - ThumbH) * (PickerScrollPx / (ContentH - ListViewport.Height));
            OverlaySurface.FillRectangle(
                { ListViewport.Right() - 3.0f, ThumbY, 2.0f, ThumbH }, ColorRgba{ 255u, 255u, 255u, 34u }, 1.0f);
        }

        // Footer keycap legend (.td-picker > footer).
        const float RuleY = Picker.Bottom() - kPickerFooterHeight + 2.0f;
        OverlaySurface.StrokeLine({ Picker.X + 8.0f, RuleY }, { Picker.Right() - 8.0f, RuleY }, ToolDeckColors::CapsuleStroke, 1.0f);
        float Fx = Picker.X + 14.0f;
        const float Fy = RuleY + 9.0f;
        const auto Legend = [&](std::string_view Key, std::string_view Caption)
        {
            Fx += ToolCluster::ConstructKeycap(OverlaySurface, { Fx, Fy }, Key) + 4.0f;
            const float Cw = WorkspaceAppearance::MeasureWeightedTextWidth(OverlaySurface, FontWeightClass::Regular, 9.5f, Caption);
            OverlaySurface.Text({ Fx, Fy + 2.0f }, 9.5f, ColorRgba{ 108u, 108u, 108u, 255u }, std::string(Caption).c_str());
            Fx += Cw + 7.0f;
        };
        Legend("\xE2\x86\x91 \xE2\x86\x93", "move");
        Legend("Enter", "open");
        Legend("Ctrl [ ]", "cycle");
        Legend("Esc", "close");
    }

    if (!QueryOverlayOpen() && HintTool.Tool != nullptr && HintHoverSeconds >= ToolClusterMetrics::HintDelaySeconds)
    {
        ToolCluster::ConstructHintTip(OverlaySurface, PaneBounds, HintTool);
        AnyConstructed = true;
    }

    if (HintTool.Tool != nullptr && !QueryOverlayOpen() && HintHoverSeconds < ToolClusterMetrics::HintDelaySeconds)
    {
        LastAnimating = true;
    }
    if (DropdownSelector::QueryAnyScrollAnimating())
    {
        LastAnimating = true;
    }

    return AnyConstructed;
}

} // namespace Frontier
