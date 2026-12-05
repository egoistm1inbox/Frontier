/*============================================================================================================================================
                                                              TOOLCLUSTER.CPP
============================================================================================================================================*/
// 🧩 Implementation of ToolCluster fold planning, per-workspace memory, capsule rendering, stack flyouts, keycaps and hover hints.

#include "Engine/Components/Overlays/ToolCluster.h"

#include "Engine/Components/Panes/WorkspaceAppearance.h"

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <string>
#include <vector>

namespace Frontier
{

namespace
{

struct StackHoldTracker
{
    const void* MemoryIdentity = nullptr;
    uint32_t    GroupIndex     = UINT32_MAX;
    double      HeldSeconds    = 0.0;
    bool        Opened         = false;
};

StackHoldTracker& AccessStackHoldTracker() noexcept
{
    static StackHoldTracker Tracker {};
    return Tracker;
}

[[nodiscard]] bool QueryDirectiveSupported(
    const ToolSupportPredicate*   SupportQuery,
    const ToolDeckWorkspaceEntry& Workspace,
    const ToolDeckGroupEntry&     Group,
    const ToolDeckToolEntry&      Tool) noexcept
{
    if (SupportQuery == nullptr || !(*SupportQuery))
    {
        return true;
    }
    return (*SupportQuery)(ToolDeckDirective{ &Workspace, &Group, &Tool, false });
}

[[nodiscard]] std::string UppercaseAscii(std::string_view Source)
{
    std::string Out(Source);
    for (char& Ch : Out)
    {
        Ch = static_cast<char>(std::toupper(static_cast<unsigned char>(Ch)));
    }
    return Out;
}

void ConstructToolFace(
    PixelSpace&                   Surface,
    Rectangle2D                   ButtonBounds,
    const ToolDeckWorkspaceEntry& Workspace,
    const ToolDeckGroupEntry&     Group,
    uint32_t                      ToolIndex,
    bool                          Stacked,
    bool                          HoldsActiveGroup,
    ToolDeckWorkspaceMemory&      Memory,
    bool                          Hovered,
    bool                          Supported,
    float                         AlphaScale) noexcept
{
    using namespace ToolClusterMetrics;
    const ToolDeckToolEntry& Tool = Group.Tools[ToolIndex];
    const bool Lit = ToolCluster::QueryToolLit(
        Workspace,
        static_cast<uint32_t>(&Group - Workspace.Groups.data()),
        ToolIndex,
        Memory);

    if (Lit && Tool.Mode == ToolDeckToolMode::Tool)
    {
        Surface.FillRectangle(ButtonBounds, ToolDeckColors::ScaleAlpha(ToolDeckColors::Accent, AlphaScale), ToolRadiusPx);
        Surface.StrokeRectangle(ButtonBounds, ToolDeckColors::ScaleAlpha(ColorRgba{ 112u, 168u, 250u, 255u }, AlphaScale), ToolRadiusPx, 1.0f);
    }
    else if (Lit && Tool.Mode == ToolDeckToolMode::Toggle)
    {
        Surface.FillRectangle(ButtonBounds, ToolDeckColors::ScaleAlpha(ToolDeckColors::AccentTint, AlphaScale), ToolRadiusPx);
        Surface.StrokeRectangle(ButtonBounds, ToolDeckColors::ScaleAlpha(ToolDeckColors::AccentEdge, AlphaScale), ToolRadiusPx, 1.0f);
    }
    else if (Hovered && Supported)
    {
        Surface.FillRectangle(ButtonBounds, ToolDeckColors::ScaleAlpha(ToolDeckColors::ToolHover, AlphaScale), ToolRadiusPx);
    }

    ColorRgba Ink = Lit ? ColorRgba{ 255u, 255u, 255u, 255u } : (Hovered ? ToolDeckColors::ToolHoverInk : ToolDeckColors::ToolInk);
    if (!Supported)
    {
        AlphaScale *= 0.40f;
    }
    ToolDeckRepository::ConstructSymbol(
        Surface, Tool.Symbol,
        { ButtonBounds.X + (ButtonSizePx - 16.0f) * 0.5f, ButtonBounds.Y + (ButtonSizePx - 16.0f) * 0.5f },
        16.0f, ToolDeckColors::ScaleAlpha(Ink, AlphaScale), 1.7f);

    if (Tool.Mode == ToolDeckToolMode::Toggle)
    {
        const ColorRgba DotInk = Lit ? ToolDeckColors::Accent : ColorRgba{ 58u, 58u, 58u, 255u };
        Surface.FillCircle({ ButtonBounds.Right() - 6.0f, ButtonBounds.Y + 6.0f }, 2.0f, ToolDeckColors::ScaleAlpha(DotInk, AlphaScale));
    }

    if (Stacked)
    {
        ColorRgba NotchInk { 106u, 106u, 106u, 255u };
        if (Lit)
        {
            NotchInk = ColorRgba{ 255u, 255u, 255u, 176u };
        }
        else if (HoldsActiveGroup)
        {
            NotchInk = ToolDeckColors::Accent;
        }
        else if (Hovered)
        {
            NotchInk = ColorRgba{ 207u, 207u, 207u, 255u };
        }
        const std::array<Point2D, 3u> Notch {{
            { ButtonBounds.Right() - 3.0f, ButtonBounds.Bottom() - 8.0f },
            { ButtonBounds.Right() - 3.0f, ButtonBounds.Bottom() - 3.0f },
            { ButtonBounds.Right() - 8.0f, ButtonBounds.Bottom() - 3.0f },
        }};
        Surface.FillPolygon(Notch, ToolDeckColors::ScaleAlpha(NotchInk, AlphaScale));
    }

    const uint32_t FlatOffset = ToolCluster::QueryFlatToolOffset(
        Workspace.Groups, static_cast<uint32_t>(&Group - Workspace.Groups.data())) + ToolIndex;
    if (FlatOffset < Memory.CommandRingSeconds.size() && Memory.CommandRingSeconds[FlatOffset] > 0.0f)
    {
        const float Remaining = std::clamp(Memory.CommandRingSeconds[FlatOffset] / CommandRingSeconds, 0.0f, 1.0f);
        const float Grow      = (1.0f - Remaining) * 0.35f;
        const float Inset     = -ButtonSizePx * Grow * 0.5f;
        const Rectangle2D Ring {
            ButtonBounds.X + Inset, ButtonBounds.Y + Inset,
            ButtonBounds.Width - 2.0f * Inset, ButtonBounds.Height - 2.0f * Inset
        };
        Surface.FillRectangle(Ring, ColorRgba{ 59u, 130u, 246u, static_cast<uint8_t>(41.0f * Remaining) }, ToolRadiusPx);
        Surface.StrokeRectangle(Ring, ColorRgba{ 59u, 130u, 246u, static_cast<uint8_t>(255.0f * Remaining) }, ToolRadiusPx, 1.0f);
    }
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                                  MEMORY & FOLD PLANNER
//------------------------------------------------------------------------------------------------------------------------

ToolDeckWorkspaceMemory::ToolDeckWorkspaceMemory() noexcept
{
    StackFaceTool.fill(-1);
    CommandRingSeconds.fill(0.0f);
}

float ToolCluster::MeasureGroupWidth(uint32_t ToolCount) noexcept
{
    using namespace ToolClusterMetrics;
    if (ToolCount == 0u)
    {
        return 0.0f;
    }
    return CapsulePadPx * 2.0f + static_cast<float>(ToolCount) * ButtonSizePx + static_cast<float>(ToolCount - 1u) * ButtonGapPx;
}

ToolDeckFoldPlan ToolCluster::PlanToolFolds(std::span<const ToolDeckGroupEntry> Groups, float RoomPx) noexcept
{
    using namespace ToolClusterMetrics;
    ToolDeckFoldPlan Plan {};
    const uint32_t Count = static_cast<uint32_t>(std::min(Groups.size(), static_cast<std::size_t>(MaxGroups)));
    Plan.ShownGroupCount = Count;
    if (Count == 0u)
    {
        return Plan;
    }

    const auto WidthOfPrefix = [&](uint32_t PrefixCount) -> float
    {
        float Sum = 0.0f;
        for (uint32_t At = 0u; At < PrefixCount; ++At)
        {
            const uint32_t ToolCount = Plan.Folded[At] ? 1u : static_cast<uint32_t>(Groups[At].Tools.size());
            Sum += MeasureGroupWidth(ToolCount) + (At > 0u ? GroupGapPx : 0.0f);
        }
        return Sum;
    };

    std::vector<uint32_t> Order;
    Order.reserve(Count);
    for (uint32_t At = 0u; At < Count; ++At)
    {
        if (Groups[At].Tools.size() > 1u)
        {
            Order.push_back(At);
        }
    }
    std::sort(Order.begin(), Order.end(), [&](uint32_t Lhs, uint32_t Rhs)
    {
        if (Groups[Lhs].Rank != Groups[Rhs].Rank)
        {
            return Groups[Lhs].Rank > Groups[Rhs].Rank;
        }
        return Lhs > Rhs;
    });

    for (const uint32_t At : Order)
    {
        if (WidthOfPrefix(Count) <= RoomPx)
        {
            break;
        }
        Plan.Folded[At] = true;
    }
    for (auto It = Order.rbegin(); It != Order.rend(); ++It)
    {
        const uint32_t At = *It;
        if (!Plan.Folded[At])
        {
            continue;
        }
        Plan.Folded[At] = false;
        if (WidthOfPrefix(Count) > RoomPx)
        {
            Plan.Folded[At] = true;
        }
    }

    uint32_t Shown = Count;
    while (Shown > 1u && WidthOfPrefix(Count) > RoomPx && WidthOfPrefix(Shown) + GroupGapPx + MeasureGroupWidth(1u) > RoomPx)
    {
        --Shown;
    }
    if (Shown < Count && WidthOfPrefix(Count) <= RoomPx)
    {
        Shown = Count;
    }
    Plan.ShownGroupCount = Shown;
    return Plan;
}

uint32_t ToolCluster::QueryFlatToolOffset(std::span<const ToolDeckGroupEntry> Groups, uint32_t GroupIndex) noexcept
{
    uint32_t Offset = 0u;
    const uint32_t Limit = std::min(GroupIndex, static_cast<uint32_t>(Groups.size()));
    for (uint32_t At = 0u; At < Limit; ++At)
    {
        Offset += static_cast<uint32_t>(Groups[At].Tools.size());
    }
    return Offset;
}

void ToolCluster::SeedWorkspaceMemory(const ToolDeckWorkspaceEntry& Workspace, ToolDeckWorkspaceMemory& InOutMemory) noexcept
{
    if (InOutMemory.ActiveGroupIndex < 0 || InOutMemory.ActiveToolIndex < 0)
    {
        for (uint32_t G = 0u; G < Workspace.Groups.size(); ++G)
        {
            const auto& Tools = Workspace.Groups[G].Tools;
            for (uint32_t T = 0u; T < Tools.size(); ++T)
            {
                if (Tools[T].Mode == ToolDeckToolMode::Tool)
                {
                    InOutMemory.ActiveGroupIndex = static_cast<int32_t>(G);
                    InOutMemory.ActiveToolIndex  = static_cast<int32_t>(T);
                    break;
                }
            }
            if (InOutMemory.ActiveGroupIndex >= 0)
            {
                break;
            }
        }
    }

    for (uint32_t G = 0u; G < Workspace.Groups.size(); ++G)
    {
        const uint32_t Base = QueryFlatToolOffset(Workspace.Groups, G);
        const auto&    Tools = Workspace.Groups[G].Tools;
        for (uint32_t T = 0u; T < Tools.size(); ++T)
        {
            const uint32_t Flat = Base + T;
            if (Flat < 64u && Tools[T].Mode == ToolDeckToolMode::Toggle)
            {
                const uint64_t Bit = (1ull << Flat);
                if ((InOutMemory.ToggleSeededMask & Bit) == 0ull)
                {
                    InOutMemory.ToggleSeededMask |= Bit;
                    if (Tools[T].DefaultOn)
                    {
                        InOutMemory.ToggleMask |= Bit;
                    }
                }
            }
        }
    }
}

bool ToolCluster::QueryToolLit(
    const ToolDeckWorkspaceEntry&  Workspace,
    uint32_t                       GroupIndex,
    uint32_t                       ToolIndex,
    const ToolDeckWorkspaceMemory& Memory) noexcept
{
    if (GroupIndex >= Workspace.Groups.size() || ToolIndex >= Workspace.Groups[GroupIndex].Tools.size())
    {
        return false;
    }
    const ToolDeckToolEntry& Tool = Workspace.Groups[GroupIndex].Tools[ToolIndex];
    if (Tool.Mode == ToolDeckToolMode::Tool)
    {
        return Memory.ActiveGroupIndex == static_cast<int32_t>(GroupIndex) &&
               Memory.ActiveToolIndex  == static_cast<int32_t>(ToolIndex);
    }
    if (Tool.Mode == ToolDeckToolMode::Toggle)
    {
        const uint32_t Flat = QueryFlatToolOffset(Workspace.Groups, GroupIndex) + ToolIndex;
        if (Flat < 64u)
        {
            return (Memory.ToggleMask & (1ull << Flat)) != 0ull;
        }
    }
    return false;
}

bool ToolCluster::QueryGroupHoldsActive(
    const ToolDeckWorkspaceEntry&  Workspace,
    uint32_t                       GroupIndex,
    const ToolDeckWorkspaceMemory& Memory) noexcept
{
    (void)Workspace;
    return Memory.ActiveGroupIndex == static_cast<int32_t>(GroupIndex);
}

ToolDeckDirective ToolCluster::InvokeTool(
    const ToolDeckWorkspaceEntry& Workspace,
    uint32_t                      GroupIndex,
    uint32_t                      ToolIndex,
    ToolDeckWorkspaceMemory&      InOutMemory) noexcept
{
    SeedWorkspaceMemory(Workspace, InOutMemory);
    ToolDeckDirective Directive {};
    if (GroupIndex >= Workspace.Groups.size() || ToolIndex >= Workspace.Groups[GroupIndex].Tools.size())
    {
        return Directive;
    }
    const ToolDeckGroupEntry& Group = Workspace.Groups[GroupIndex];
    const ToolDeckToolEntry&  Tool  = Group.Tools[ToolIndex];
    const uint32_t Flat = QueryFlatToolOffset(Workspace.Groups, GroupIndex) + ToolIndex;

    if (GroupIndex < InOutMemory.StackFaceTool.size())
    {
        InOutMemory.StackFaceTool[GroupIndex] = static_cast<int32_t>(ToolIndex);
    }
    bool ToggleOn = false;
    if (Tool.Mode == ToolDeckToolMode::Tool)
    {
        InOutMemory.ActiveGroupIndex = static_cast<int32_t>(GroupIndex);
        InOutMemory.ActiveToolIndex  = static_cast<int32_t>(ToolIndex);
    }
    else if (Tool.Mode == ToolDeckToolMode::Toggle && Flat < 64u)
    {
        InOutMemory.ToggleMask ^= (1ull << Flat);
        ToggleOn = (InOutMemory.ToggleMask & (1ull << Flat)) != 0ull;
    }
    else if (Tool.Mode == ToolDeckToolMode::Command && Flat < InOutMemory.CommandRingSeconds.size())
    {
        InOutMemory.CommandRingSeconds[Flat] = ToolClusterMetrics::CommandRingSeconds;
    }

    Directive.Workspace = &Workspace;
    Directive.Group     = &Group;
    Directive.Tool      = &Tool;
    Directive.ToggleOn  = ToggleOn;
    return Directive;
}

void ToolCluster::AdvanceMemoryTimers(ToolDeckWorkspaceMemory& InOutMemory, double DeltaSeconds) noexcept
{
    const float Step = static_cast<float>(std::max(0.0, DeltaSeconds));
    for (float& Remaining : InOutMemory.CommandRingSeconds)
    {
        Remaining = std::max(0.0f, Remaining - Step);
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                                    CAPSULE CONSTRUCTION
//------------------------------------------------------------------------------------------------------------------------

ToolClusterContact ToolCluster::ConstructGroup(
    PixelSpace&                   Surface,
    Point2D                       TopLeft,
    const ToolDeckWorkspaceEntry& Workspace,
    uint32_t                      GroupIndex,
    bool                          Folded,
    ToolDeckWorkspaceMemory&      InOutMemory,
    const ToolClusterInteraction& Interaction,
    const ToolSupportPredicate*   SupportQuery,
    float                         UnavailableAlpha) noexcept
{
    using namespace ToolClusterMetrics;
    ToolClusterContact Contact {};
    if (GroupIndex >= Workspace.Groups.size())
    {
        return Contact;
    }
    SeedWorkspaceMemory(Workspace, InOutMemory);
    const ToolDeckGroupEntry& Group = Workspace.Groups[GroupIndex];
    const auto& Tools = Group.Tools;
    if (Tools.empty())
    {
        return Contact;
    }

    const bool     Stacked = Folded && Tools.size() > 1u;
    const uint32_t VisibleCount = Stacked ? 1u : static_cast<uint32_t>(Tools.size());
    const float    CapsuleW = MeasureGroupWidth(VisibleCount);
    Contact.WidthPx = CapsuleW;

    const bool HoldsActive = QueryGroupHoldsActive(Workspace, GroupIndex, InOutMemory);
    const Rectangle2D CapsuleBounds { TopLeft.X, TopLeft.Y, CapsuleW, CapsuleHeightPx };
    Surface.FillRectangle(CapsuleBounds, ToolDeckColors::ScaleAlpha(ToolDeckColors::CapsuleFill, UnavailableAlpha), CapsuleRadiusPx);
    Surface.StrokeRectangle(CapsuleBounds, ToolDeckColors::ScaleAlpha(ToolDeckColors::CapsuleStroke, UnavailableAlpha), CapsuleRadiusPx, 1.0f);

    const PaneInputReading* Input = Interaction.Input;
    const ControlPointer Pointer = (Input != nullptr && Interaction.Enabled) ? Input->PrimaryPointer : ControlPointer{ -1.0e9f, -1.0e9f, false, false, false, false };
    const Point2D Cursor { Pointer.X, Pointer.Y };

    uint32_t FaceToolIndex = 0u;
    if (Stacked)
    {
        if (HoldsActive && InOutMemory.ActiveToolIndex >= 0 && static_cast<std::size_t>(InOutMemory.ActiveToolIndex) < Tools.size())
        {
            FaceToolIndex = static_cast<uint32_t>(InOutMemory.ActiveToolIndex);
        }
        else if (InOutMemory.StackFaceTool[GroupIndex] >= 0 &&
                 static_cast<std::size_t>(InOutMemory.StackFaceTool[GroupIndex]) < Tools.size())
        {
            FaceToolIndex = static_cast<uint32_t>(InOutMemory.StackFaceTool[GroupIndex]);
        }
    }

    for (uint32_t Slot = 0u; Slot < VisibleCount; ++Slot)
    {
        const uint32_t ToolIndex = Stacked ? FaceToolIndex : Slot;
        const float BtnX = TopLeft.X + CapsulePadPx + static_cast<float>(Slot) * (ButtonSizePx + ButtonGapPx);
        const Rectangle2D Btn { BtnX, TopLeft.Y + CapsulePadPx, ButtonSizePx, ButtonSizePx };
        const bool Hovered = Pointer.Enabled && Btn.Contains(Cursor);
        const bool Supported = QueryDirectiveSupported(SupportQuery, Workspace, Group, Tools[ToolIndex]);

        ConstructToolFace(
            Surface, Btn, Workspace, Group, ToolIndex, Stacked, HoldsActive, InOutMemory,
            Hovered && Supported, Supported, UnavailableAlpha);

        if (Hovered)
        {
            Contact.Hovered.Workspace    = &Workspace;
            Contact.Hovered.Group        = &Group;
            Contact.Hovered.Tool         = &Tools[ToolIndex];
            Contact.Hovered.AnchorBounds = Btn;
            Contact.Hovered.StackCount   = Stacked ? static_cast<uint32_t>(Tools.size()) : 0u;
            Contact.Hovered.Supported    = Supported;
        }

        if (!Stacked)
        {
            if (Hovered && Pointer.Pressed)
            {
                Contact.Invocations.push_back(InvokeTool(Workspace, GroupIndex, ToolIndex, InOutMemory));
            }
            continue;
        }

        // Stacked face: corner notch click, secondary click, or 320ms press-and-hold opens the flyout.
        const Rectangle2D NotchBounds { Btn.Right() - 12.0f, Btn.Bottom() - 12.0f, 12.0f, 12.0f };
        StackHoldTracker& Hold = AccessStackHoldTracker();
        const bool SameHold = (Hold.MemoryIdentity == &InOutMemory && Hold.GroupIndex == GroupIndex);

        if (Hovered && Input != nullptr && Input->SecondaryPressed)
        {
            Contact.StackOpenRequested = true;
            Contact.StackAnchorBounds  = Btn;
            Hold.Opened = true;
        }
        else if (Hovered && Pointer.Pressed && NotchBounds.Contains(Cursor))
        {
            Contact.StackOpenRequested = true;
            Contact.StackAnchorBounds  = Btn;
            Hold.MemoryIdentity = &InOutMemory;
            Hold.GroupIndex     = GroupIndex;
            Hold.HeldSeconds    = 0.0;
            Hold.Opened         = true;
        }
        else if (Hovered && Pointer.Pressed)
        {
            Hold.MemoryIdentity = &InOutMemory;
            Hold.GroupIndex     = GroupIndex;
            Hold.HeldSeconds    = 0.0;
            Hold.Opened         = false;
        }
        else if (SameHold && Pointer.Down && !Hold.Opened)
        {
            Contact.HoldActive = true;
            if (!Hovered)
            {
                Hold.MemoryIdentity = nullptr;
                Hold.GroupIndex     = UINT32_MAX;
            }
            else
            {
                Hold.HeldSeconds += std::max(0.0, Interaction.DeltaSeconds);
                if (Hold.HeldSeconds >= HoldOpenSeconds)
                {
                    Hold.Opened                  = true;
                    Contact.StackOpenRequested   = true;
                    Contact.StackAnchorBounds    = Btn;
                }
            }
        }
        else if (SameHold && Pointer.Released)
        {
            if (!Hold.Opened && Hovered)
            {
                Contact.Invocations.push_back(InvokeTool(Workspace, GroupIndex, ToolIndex, InOutMemory));
            }
            Hold.MemoryIdentity = nullptr;
            Hold.GroupIndex     = UINT32_MAX;
            Hold.HeldSeconds    = 0.0;
            Hold.Opened         = false;
        }
    }

    if (Stacked)
    {
        // Folded captions reach 48px into the neighboring gaps (.td-group.folded .td-caption).
        ConstructTrackedCaption(
            Surface,
            { TopLeft.X + CapsuleW * 0.5f - 24.0f, TopLeft.Y + CapsuleHeightPx + CaptionGapPx, 48.0f, CaptionHeightPx },
            Group.Label, HoldsActive, true);
    }
    else
    {
        ConstructTrackedCaption(
            Surface,
            { TopLeft.X, TopLeft.Y + CapsuleHeightPx + CaptionGapPx, CapsuleW, CaptionHeightPx },
            Group.Label, HoldsActive, true);
    }
    return Contact;
}

ToolClusterContact ToolCluster::ConstructOverflowCapsule(
    PixelSpace&                   Surface,
    Point2D                       TopLeft,
    const ToolDeckWorkspaceEntry& Workspace,
    uint32_t                      HiddenGroupCount,
    bool                          HoldsActive,
    bool                          SheetOpen,
    const ToolClusterInteraction& Interaction) noexcept
{
    using namespace ToolClusterMetrics;
    ToolClusterContact Contact {};
    const float CapsuleW = MeasureGroupWidth(1u);
    Contact.WidthPx = CapsuleW;

    const Rectangle2D CapsuleBounds { TopLeft.X, TopLeft.Y, CapsuleW, CapsuleHeightPx };
    Surface.FillRectangle(CapsuleBounds, ToolDeckColors::CapsuleFill, CapsuleRadiusPx);
    Surface.StrokeRectangle(CapsuleBounds, ToolDeckColors::CapsuleStroke, CapsuleRadiusPx, 1.0f);

    const Rectangle2D Btn { TopLeft.X + CapsulePadPx, TopLeft.Y + CapsulePadPx, ButtonSizePx, ButtonSizePx };
    const PaneInputReading* Input = Interaction.Input;
    const ControlPointer Pointer = (Input != nullptr && Interaction.Enabled) ? Input->PrimaryPointer : ControlPointer{ -1.0e9f, -1.0e9f, false, false, false, false };
    const bool Hovered = Pointer.Enabled && Btn.Contains({ Pointer.X, Pointer.Y });

    if (Hovered || SheetOpen)
    {
        Surface.FillRectangle(Btn, ToolDeckColors::ToolHover, ToolRadiusPx);
    }
    const ColorRgba Ink = HoldsActive ? ToolDeckColors::Accent : (Hovered ? ToolDeckColors::ToolHoverInk : ToolDeckColors::ToolInk);
    ToolDeckRepository::ConstructSymbol(Surface, "Ellipsis", { Btn.X + 7.0f, Btn.Y + 7.0f }, 16.0f, Ink, 2.0f);

    if (Hovered && Pointer.Pressed)
    {
        Contact.StackOpenRequested = true;
        Contact.StackAnchorBounds  = Btn;
    }

    char Caption[16] {};
    std::snprintf(Caption, sizeof(Caption), "+%u", HiddenGroupCount);
    ConstructTrackedCaption(
        Surface,
        { TopLeft.X + CapsuleW * 0.5f - 24.0f, TopLeft.Y + CapsuleHeightPx + CaptionGapPx, 48.0f, CaptionHeightPx },
        Caption, HoldsActive, true);
    (void)Workspace;
    return Contact;
}

//------------------------------------------------------------------------------------------------------------------------
//                                                     FLYOUT CONSTRUCTION
//------------------------------------------------------------------------------------------------------------------------

float ToolCluster::QueryFlyoutHeight(
    const ToolDeckWorkspaceEntry& Workspace,
    std::span<const uint32_t>     GroupOrdinals) noexcept
{
    // 6px top/bottom padding; per group: 19px header + 34px per tool row + 5px inter-group rule.
    float Height = 12.0f;
    for (std::size_t At = 0u; At < GroupOrdinals.size(); ++At)
    {
        const uint32_t G = GroupOrdinals[At];
        if (G >= Workspace.Groups.size())
        {
            continue;
        }
        Height += 19.0f + static_cast<float>(Workspace.Groups[G].Tools.size()) * 34.0f + (At > 0u ? 5.0f : 0.0f);
    }
    return Height;
}

ToolCluster::ToolFlyoutContact ToolCluster::ConstructFlyout(
    PixelSpace&                     Surface,
    Rectangle2D                     FlyoutBounds,
    const ToolDeckWorkspaceEntry&   Workspace,
    std::span<const uint32_t>       GroupOrdinals,
    ToolDeckWorkspaceMemory&        InOutMemory,
    const ControlPointer&           Pointer,
    const ToolSupportPredicate*     SupportQuery,
    std::vector<ToolDeckDirective>& OutInvocations) noexcept
{
    ToolFlyoutContact Contact {};
    SeedWorkspaceMemory(Workspace, InOutMemory);

    Surface.FillRectangle(FlyoutBounds, ToolDeckColors::FlyoutFill, 14.0f);
    Surface.StrokeRectangle(FlyoutBounds, ColorRgba{ 255u, 255u, 255u, 18u }, 14.0f, 1.0f);

    const Point2D Cursor { Pointer.X, Pointer.Y };
    Surface.PushClip(FlyoutBounds);
    float Y = FlyoutBounds.Y + 6.0f;
    for (std::size_t At = 0u; At < GroupOrdinals.size(); ++At)
    {
        const uint32_t G = GroupOrdinals[At];
        if (G >= Workspace.Groups.size())
        {
            continue;
        }
        if (At > 0u)
        {
            Y += 4.0f;
            Surface.StrokeLine({ FlyoutBounds.X + 6.0f, Y }, { FlyoutBounds.Right() - 6.0f, Y }, ToolDeckColors::CapsuleStroke, 1.0f);
            Y += 1.0f;
        }
        const ToolDeckGroupEntry& Group = Workspace.Groups[G];
        char CountText[16] {};
        std::snprintf(CountText, sizeof(CountText), "%zu", Group.Tools.size());
        ConstructTrackedCaption(
            Surface, { FlyoutBounds.X + 14.0f, Y + 5.0f, FlyoutBounds.Width - 52.0f, 10.0f },
            Group.Label, false, false, 8.0f, 1.2f);
        Surface.TextRightAligned(
            { FlyoutBounds.X + 6.0f, Y + 5.0f, FlyoutBounds.Width - 20.0f, 10.0f }, 8.0f,
            ColorRgba{ 108u, 108u, 108u, 255u }, CountText);
        Y += 19.0f;

        for (uint32_t T = 0u; T < Group.Tools.size(); ++T)
        {
            const ToolDeckToolEntry& Tool = Group.Tools[T];
            const Rectangle2D Row { FlyoutBounds.X + 6.0f, Y, FlyoutBounds.Width - 12.0f, 32.0f };
            const bool Supported = QueryDirectiveSupported(SupportQuery, Workspace, Group, Tool);
            const bool Lit       = QueryToolLit(Workspace, G, T, InOutMemory);
            const bool Hovered   = Pointer.Enabled && Supported && Row.Contains(Cursor);

            if (Lit)
            {
                Surface.FillRectangle(Row, ToolDeckColors::AccentTint, 9.0f);
            }
            else if (Hovered)
            {
                Surface.FillRectangle(Row, ToolDeckColors::RowHover, 9.0f);
            }

            const float Alpha = Supported ? 1.0f : 0.40f;
            const ColorRgba IconInk = Lit ? ToolDeckColors::Accent : ColorRgba{ 154u, 154u, 154u, 255u };
            ToolDeckRepository::ConstructSymbol(
                Surface, Tool.Symbol, { Row.X + 8.0f, Row.Y + 8.5f }, 15.0f,
                ToolDeckColors::ScaleAlpha(IconInk, Alpha), 1.7f);

            const float RightReserve = (Tool.Mode == ToolDeckToolMode::Toggle) ? 38.0f : 46.0f;
            const float TextW = std::max(20.0f, Row.Width - 34.0f - RightReserve);
            WorkspaceAppearance::ConstructTruncatedText(
                Surface, FontWeightClass::Regular, { Row.X + 31.0f, Row.Y + 4.0f }, TextW, 11.5f,
                ToolDeckColors::ScaleAlpha(Lit ? ColorRgba{ 255u, 255u, 255u, 255u } : ColorRgba{ 207u, 207u, 207u, 255u }, Alpha),
                Tool.Label);
            WorkspaceAppearance::ConstructTruncatedText(
                Surface, FontWeightClass::Regular, { Row.X + 31.0f, Row.Y + 18.0f }, TextW, 9.0f,
                ToolDeckColors::ScaleAlpha(ToolDeckColors::FaintInk, Alpha),
                Supported ? std::string_view(Tool.Hint) : std::string_view("Unavailable in this host"));

            if (Tool.Mode == ToolDeckToolMode::Toggle)
            {
                const Rectangle2D SwitchBox { Row.Right() - 32.0f, Row.Y + 9.0f, 24.0f, 14.0f };
                Surface.FillRectangle(
                    SwitchBox, ToolDeckColors::ScaleAlpha(Lit ? ToolDeckColors::Accent : ColorRgba{ 51u, 51u, 51u, 255u }, Alpha), 7.0f);
                Surface.FillCircle(
                    { SwitchBox.X + (Lit ? 17.0f : 7.0f), SwitchBox.Y + 7.0f }, 5.0f,
                    ToolDeckColors::ScaleAlpha(Lit ? ColorRgba{ 255u, 255u, 255u, 255u } : ColorRgba{ 221u, 221u, 221u, 255u }, Alpha));
            }
            else if (Tool.Shortcut[0] != '\0')
            {
                const float KeyW = MeasureKeycapWidth(Surface, Tool.Shortcut);
                (void)ConstructKeycap(Surface, { Row.Right() - 8.0f - KeyW, Row.Y + 8.5f }, Tool.Shortcut);
            }

            if (Hovered && Pointer.Pressed)
            {
                OutInvocations.push_back(InvokeTool(Workspace, G, T, InOutMemory));
                if (Tool.Mode != ToolDeckToolMode::Toggle)
                {
                    Contact.KeepOpen = false;
                }
            }
            Y += 34.0f;
        }
    }
    Surface.PopClip();

    if (Pointer.Pressed && !FlyoutBounds.Contains(Cursor))
    {
        Contact.KeepOpen = false;
    }
    return Contact;
}

//------------------------------------------------------------------------------------------------------------------------
//                                                  CAPTIONS, KEYCAPS & HINTS
//------------------------------------------------------------------------------------------------------------------------

void ToolCluster::ConstructTrackedCaption(
    PixelSpace&      Surface,
    Rectangle2D      Bounds,
    std::string_view Caption,
    bool             HoldsActive,
    bool             Centered,
    float            PixelSize,
    float            TrackingPx) noexcept
{
    if (Caption.empty() || Bounds.Width <= 0.0f || Bounds.Height <= 0.0f)
    {
        return;
    }
    const std::string Upper = UppercaseAscii(Caption);
    const ColorRgba Ink = HoldsActive ? ToolDeckColors::CaptionLitInk
        : (PixelSize >= 8.0f && !Centered ? ColorRgba{ 110u, 110u, 110u, 255u } : ToolDeckColors::CaptionInk);

    float TotalW = 0.0f;
    std::vector<float> Advances(Upper.size(), 0.0f);
    for (std::size_t At = 0u; At < Upper.size(); ++At)
    {
        const char Ch[2] = { Upper[At], '\0' };
        Advances[At] = Surface.MeasureTextWidth(PixelSize, Ch);
        TotalW += Advances[At] + (At + 1u < Upper.size() ? TrackingPx : 0.0f);
    }

    float X = Centered ? (Bounds.X + (Bounds.Width - TotalW) * 0.5f) : Bounds.X;
    const float Y = Bounds.Y + std::max(0.0f, (Bounds.Height - PixelSize) * 0.5f - 0.5f);
    Surface.PushClip(Bounds);
    for (std::size_t At = 0u; At < Upper.size(); ++At)
    {
        const char Ch[2] = { Upper[At], '\0' };
        if (X >= Bounds.X && X <= Bounds.Right())
        {
            Surface.Text({ X, Y }, PixelSize, Ink, Ch);
        }
        X += Advances[At] + TrackingPx;
        if (X > Bounds.Right())
        {
            break;
        }
    }
    Surface.PopClip();
}

float ToolCluster::MeasureKeycapWidth(PixelSpace& Surface, std::string_view Text) noexcept
{
    if (Text.empty())
    {
        return 0.0f;
    }
    return WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 9.0f, Text) + 10.0f;
}

float ToolCluster::ConstructKeycap(PixelSpace& Surface, Point2D TopLeft, std::string_view Text) noexcept
{
    const float Width = MeasureKeycapWidth(Surface, Text);
    if (Width <= 0.0f)
    {
        return 0.0f;
    }
    const Rectangle2D Box { TopLeft.X, TopLeft.Y, Width, 15.0f };
    Surface.FillRectangle(Box, ToolDeckColors::KeycapFill, 5.0f);
    Surface.StrokeRectangle(Box, ColorRgba{ 255u, 255u, 255u, 13u }, 5.0f, 1.0f);
    Surface.TextCentered(Box, 9.0f, ToolDeckColors::ToolInk, std::string(Text).c_str());
    return Width;
}

void ToolCluster::ConstructHintTip(
    PixelSpace&             Surface,
    Rectangle2D             PaneBounds,
    const ToolHoverReading& Hover) noexcept
{
    using namespace ToolClusterMetrics;
    if (Hover.Tool == nullptr)
    {
        return;
    }
    const bool HasStackNote = Hover.StackCount > 1u;
    const bool HasModeNote  = (Hover.Tool->Mode != ToolDeckToolMode::Tool) || !Hover.Supported;
    const float Height = 20.0f + 24.0f + 15.0f + (HasStackNote ? 15.0f : 0.0f) + (HasModeNote ? 15.0f : 0.0f) + 10.0f;
    const float Left = std::clamp(
        Hover.AnchorBounds.Center().X - HintWidthPx * 0.5f,
        PaneBounds.X + 8.0f,
        std::max(PaneBounds.X + 8.0f, PaneBounds.Right() - HintWidthPx - 8.0f));
    float Top = Hover.AnchorBounds.Bottom() + 9.0f;
    if (Top + Height > PaneBounds.Bottom() - 4.0f && Hover.AnchorBounds.Y - 9.0f - Height >= PaneBounds.Y)
    {
        Top = Hover.AnchorBounds.Y - 9.0f - Height;
    }
    const Rectangle2D Box { Left, Top, HintWidthPx, Height };
    Surface.FillRectangle(Box, ToolDeckColors::HintFill, 12.0f);
    Surface.StrokeRectangle(Box, ColorRgba{ 255u, 255u, 255u, 18u }, 12.0f, 1.0f);

    float Y = Box.Y + 10.0f;
    const float KeyW = MeasureKeycapWidth(Surface, Hover.Tool->Shortcut);
    WorkspaceAppearance::ConstructTruncatedText(
        Surface, FontWeightClass::Regular, { Box.X + 12.0f, Y },
        Box.Width - 24.0f - (KeyW > 0.0f ? KeyW + 10.0f : 0.0f), 12.0f,
        ColorRgba{ 236u, 236u, 236u, 255u }, Hover.Tool->Label);
    if (KeyW > 0.0f)
    {
        (void)ConstructKeycap(Surface, { Box.Right() - 12.0f - KeyW, Y - 1.5f }, Hover.Tool->Shortcut);
    }
    Y += 20.0f;
    WorkspaceAppearance::ConstructTruncatedText(
        Surface, FontWeightClass::Regular, { Box.X + 12.0f, Y }, Box.Width - 24.0f, 10.5f,
        ColorRgba{ 162u, 162u, 162u, 255u }, Hover.Tool->Hint);
    Y += 19.0f;

    if (HasStackNote)
    {
        char Note[80] {};
        std::snprintf(Note, sizeof(Note), "Hold, right-click or the notch - %u more", Hover.StackCount - 1u);
        Surface.Text({ Box.X + 12.0f, Y }, 9.0f, ColorRgba{ 111u, 111u, 111u, 255u }, Note);
        Y += 15.0f;
    }
    if (!Hover.Supported)
    {
        const char* Reason = (Hover.Workspace != nullptr && Hover.Workspace->UnavailableReason[0] != '\0')
            ? Hover.Workspace->UnavailableReason
            : "Not wired in this host";
        WorkspaceAppearance::ConstructTruncatedText(
            Surface, FontWeightClass::Regular, { Box.X + 12.0f, Y }, Box.Width - 24.0f, 9.0f,
            ColorRgba{ 191u, 162u, 122u, 255u }, Reason);
    }
    else if (HasModeNote)
    {
        ConstructTrackedCaption(
            Surface, { Box.X + 12.0f, Y, Box.Width - 24.0f, 10.0f },
            Hover.Tool->Mode == ToolDeckToolMode::Toggle ? "Switch" : "Runs once",
            false, false, 8.0f, 0.6f);
    }
}

} // namespace Frontier
