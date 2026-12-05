/*============================================================================================================================================
                                                          WORKSPACEDOCKCONTAINER.CPP
============================================================================================================================================*/
// 🧩 Application-scoped domain token issuance and patched Dear ImGui unrounded trapezoidal dockspace builder.

#include "Engine/Components/Docking/WorkspaceDockContainer.h"

#include <imgui.h>
#include <imgui_internal.h>

#include <algorithm>
#include <atomic>
#include <cstdio>
#include <cstring>

namespace Frontier::Components
{

namespace
{

std::atomic<uint64_t> NextApplicationDomainCounter{0x46524E5400000001ULL};

void FormatWindowRootLabel(
    char                      *Buffer,
    std::size_t                BufferSize,
    ApplicationDockDomainToken Domain,
    HostWindowToken            WindowToken) noexcept
{
    std::snprintf(Buffer, BufferSize, "##FrontierDockRoot_%llX_%u",
                  static_cast<unsigned long long>(Domain.Identifier), WindowToken.SlotIndex);
}

void FormatUniquePaneLabel(
    char                      *Buffer,
    std::size_t                BufferSize,
    std::string_view           Title,
    ApplicationDockDomainToken Domain,
    uint32_t                   PaneIdentifier) noexcept
{
    std::snprintf(Buffer, BufferSize, "%.*s##FRNT_%llX_%u", static_cast<int>(Title.size()), Title.data(),
                  static_cast<unsigned long long>(Domain.Identifier), PaneIdentifier);
}

} // namespace

ApplicationDockDomainToken IssueApplicationDockDomain() noexcept
{
    return ApplicationDockDomainToken{NextApplicationDomainCounter.fetch_add(1ULL, std::memory_order_acq_rel)};
}

uint32_t FoldDomainToImGuiClassId(ApplicationDockDomainToken Domain) noexcept
{
    if (!Domain.Valid())
        return 0u;
    const uint32_t Folded = static_cast<uint32_t>(Domain.Identifier ^ (Domain.Identifier >> 32u));
    return (Folded != 0u) ? Folded : 1u;
}

void PresentHostWindowImGuiDockRegion(
    ApplicationDockDomainToken                     DomainToken,
    HostWindowToken                                WindowToken,
    float                                          SurfaceWidthPx,
    float                                          SurfaceHeightPx,
    bool                                           RebuildLayout,
    const std::vector<ImGuiPanePresentationEntry> &PanesInWindow,
    uint32_t                                      *OutAddButtonClickedCount,
    bool                                           RespectMainViewportWorkArea,
    float                                          TopInsetPx,
    CentralViewportRegionReading                  *OutCentralRegion,
    Rectangle2D                                    TopCenterReservedPhysicalBounds)
{
    if (SurfaceWidthPx <= 1.0f || SurfaceHeightPx <= 1.0f)
        return;

    ImGuiWindowClass ApplicationDockClass{};
    ApplicationDockClass.ClassId                  = FoldDomainToImGuiClassId(DomainToken);
    ApplicationDockClass.DockNodeFlagsOverrideSet = ImGuiDockNodeFlags_NoWindowMenuButton | ImGuiDockNodeFlags_NoCloseButton;
    ApplicationDockClass.DockingAllowUnclassed    = false;

    char RootWindowName[96]{};
    FormatWindowRootLabel(RootWindowName, sizeof(RootWindowName), DomainToken, WindowToken);

    ImVec2 RootPosition { 0.0f, 0.0f };
    ImVec2 RootSize { SurfaceWidthPx, SurfaceHeightPx };
    if (RespectMainViewportWorkArea)
    {
        if (const ImGuiViewport* MainViewport = ImGui::GetMainViewport();
            MainViewport != nullptr && MainViewport->WorkSize.x > 1.0f && MainViewport->WorkSize.y > 1.0f)
        {
            RootPosition = MainViewport->WorkPos;
            RootSize     = MainViewport->WorkSize;
        }
    }

    if (TopInsetPx > 0.0f)
    {
        const float AppliedInset = std::min(TopInsetPx, std::max(0.0f, RootSize.y - 120.0f));
        RootPosition.y += AppliedInset;
        RootSize.y     -= AppliedInset;
    }

    ImGui::SetNextWindowPos(RootPosition, ImGuiCond_Always);
    ImGui::SetNextWindowSize(RootSize, ImGuiCond_Always);

    constexpr ImGuiWindowFlags RootHostWindowMask =
        ImGuiWindowFlags_NoTitleBar | ImGuiWindowFlags_NoCollapse | ImGuiWindowFlags_NoResize |
        ImGuiWindowFlags_NoMove | ImGuiWindowFlags_NoBringToFrontOnFocus | ImGuiWindowFlags_NoNavFocus |
        ImGuiWindowFlags_NoDocking;

    ImGui::PushStyleVar(ImGuiStyleVar_WindowRounding, 0.0f);
    ImGui::PushStyleVar(ImGuiStyleVar_WindowBorderSize, 0.0f);
    ImGui::PushStyleVar(ImGuiStyleVar_WindowPadding, ImVec2(0.0f, 0.0f));
    ImGui::Begin(RootWindowName, nullptr, RootHostWindowMask);
    ImGui::PopStyleVar(3);

    const ImGuiID  RootDockId         = ImGui::GetID(RootWindowName);
    ImGuiDockNode* ExistingRootRegion = ImGui::DockBuilderGetNode(RootDockId);

    if (RebuildLayout || ExistingRootRegion == nullptr)
    {
        ImGui::DockBuilderRemoveNode(RootDockId);
        ImGui::DockBuilderAddNode(RootDockId, ImGuiDockNodeFlags_DockSpace);
        ImGui::DockBuilderSetNodeSize(RootDockId, RootSize);

        ImGuiID RemainingCenterId = RootDockId;
        ImGuiID LeftRegionId      = 0;
        ImGuiID RightRegionId     = 0;
        ImGuiID TopRegionId       = 0;
        ImGuiID BottomRegionId    = 0;
        ImGuiID CenterRightId     = 0;

        std::vector<ImGuiID> PaneTargets(PanesInWindow.size(), 0);

        // Pass 1: Carve perimeter dock regions (left/right/top/bottom) before subdividing the central viewport area.
        for (std::size_t Idx = 0; Idx < PanesInWindow.size(); ++Idx)
        {
            const auto &Entry        = PanesInWindow[Idx];
            const float ClampedRatio = std::clamp(Entry.SplitRatio, 0.10f, 0.85f);

            switch (Entry.Placement)
            {
            case DockPlacementDirection::SplitLeft:
                if (LeftRegionId == 0)
                {
                    LeftRegionId = ImGui::DockBuilderSplitNode(RemainingCenterId, ImGuiDir_Left, ClampedRatio, nullptr,
                                                               &RemainingCenterId);
                }
                PaneTargets[Idx] = LeftRegionId;
                break;

            case DockPlacementDirection::SplitRight:
                if (RightRegionId == 0)
                {
                    RightRegionId = ImGui::DockBuilderSplitNode(RemainingCenterId, ImGuiDir_Right, ClampedRatio,
                                                                nullptr, &RemainingCenterId);
                }
                PaneTargets[Idx] = RightRegionId;
                break;

            case DockPlacementDirection::SplitTop:
                if (TopRegionId == 0)
                {
                    TopRegionId = ImGui::DockBuilderSplitNode(RemainingCenterId, ImGuiDir_Up, ClampedRatio, nullptr,
                                                              &RemainingCenterId);
                }
                PaneTargets[Idx] = TopRegionId;
                break;

            case DockPlacementDirection::SplitBottom:
                if (BottomRegionId == 0)
                {
                    BottomRegionId = ImGui::DockBuilderSplitNode(RemainingCenterId, ImGuiDir_Down, ClampedRatio,
                                                                 nullptr, &RemainingCenterId);
                }
                PaneTargets[Idx] = BottomRegionId;
                break;

            default:
                break;
            }
        }

        // Pass 2: Optionally split the central viewport into adjacent viewports and dock all remaining panes.
        for (std::size_t Idx = 0; Idx < PanesInWindow.size(); ++Idx)
        {
            const auto &Entry = PanesInWindow[Idx];
            if (Entry.Placement == DockPlacementDirection::CenterSplitRight)
            {
                if (CenterRightId == 0)
                {
                    const float ClampedRatio = std::clamp(Entry.SplitRatio, 0.10f, 0.85f);
                    CenterRightId = ImGui::DockBuilderSplitNode(RemainingCenterId, ImGuiDir_Right, ClampedRatio,
                                                                nullptr, &RemainingCenterId);
                }
                PaneTargets[Idx] = CenterRightId;
            }
        }

        for (std::size_t Idx = 0; Idx < PanesInWindow.size(); ++Idx)
        {
            char PaneLabel[160]{};
            FormatUniquePaneLabel(PaneLabel, sizeof(PaneLabel), PanesInWindow[Idx].TitleText, DomainToken,
                                  PanesInWindow[Idx].PaneIdentifier);
            const ImGuiID TargetId = (PaneTargets[Idx] != 0) ? PaneTargets[Idx] : RemainingCenterId;
            ImGui::DockBuilderDockWindow(PaneLabel, TargetId);
        }

        ImGui::DockBuilderFinish(RootDockId);
    }
    else if (std::abs(ExistingRootRegion->Size.x - RootSize.x) > 0.5f ||
             std::abs(ExistingRootRegion->Size.y - RootSize.y) > 0.5f)
    {
        ImGui::DockBuilderSetNodeSize(RootDockId, RootSize);
    }

    ImGui::DockSpace(RootDockId, RootSize, ImGuiDockNodeFlags_None, &ApplicationDockClass);

    if (OutCentralRegion != nullptr)
    {
        CentralViewportRegionReading Reading {};
        Reading.TopCenterReservedPhysicalBounds = TopCenterReservedPhysicalBounds;
        if (ImGuiDockNode *RootNode = ImGui::DockBuilderGetNode(RootDockId))
        {
            float MinX = 1.0e9f, MinY = 1.0e9f, MaxX = -1.0e9f, MaxY = -1.0e9f;
            float PrimaryLeft = 1.0e9f;
            auto AccumulateLeaf = [&](auto &&Self, ImGuiDockNode *Node) -> void
            {
                if (Node == nullptr || !Node->IsVisible)
                    return;
                if (Node->IsSplitNode())
                {
                    Self(Self, Node->ChildNodes[0]);
                    Self(Self, Node->ChildNodes[1]);
                    return;
                }
                if (Node->Windows.empty())
                    return;

                // Identify whether this leaf hosts registered central viewports by exact unique pane label.
                bool CentralLeaf  = false;
                bool PrimaryGroup = false;
                for (const auto &Entry : PanesInWindow)
                {
                    if (Entry.Placement != DockPlacementDirection::CenterTabGroup &&
                        Entry.Placement != DockPlacementDirection::CenterSplitRight)
                        continue;
                    char PaneLabel[160]{};
                    FormatUniquePaneLabel(PaneLabel, sizeof(PaneLabel), Entry.TitleText, DomainToken, Entry.PaneIdentifier);
                    for (ImGuiWindow *Win : Node->Windows)
                    {
                        if (Win != nullptr && std::strcmp(Win->Name, PaneLabel) == 0)
                        {
                            CentralLeaf = true;
                            if (Entry.Placement == DockPlacementDirection::CenterTabGroup)
                                PrimaryGroup = true;
                            break;
                        }
                    }
                }
                if (!CentralLeaf)
                    return;

                // [FRONTIER PATCH I] Keep this strip's leading tab run clear of the top-centre Frontier notch.
                const Rectangle2D &Notch = TopCenterReservedPhysicalBounds;
                float LeadingInset = 0.0f;
                if (Notch.Width > 1.0f && Node->Pos.y <= Notch.Bottom() + 0.5f && Node->Pos.y + 28.0f > Notch.Y)
                {
                    // WidthAllTabsIdeal avoids feedback oscillation once section_1 shrinks inside LeadingInset.
                    const float TabsRun = (Node->TabBar != nullptr && Node->TabBar->WidthAllTabsIdeal > 1.0f)
                        ? Node->TabBar->WidthAllTabsIdeal
                        : ((Node->TabBar != nullptr && Node->TabBar->WidthAllTabs > 1.0f)
                               ? Node->TabBar->WidthAllTabs
                               : (118.0f * static_cast<float>(Node->Windows.Size) + 28.0f));
                    if (Node->Pos.x < Notch.Right() + 18.0f && Node->Pos.x + TabsRun > Notch.X - 10.0f)
                    {
                        // Keep every tab strictly right of the notch; when the run is wider than the remaining strip,
                        // ImGui shrinks/scrolls section_1 inside that inset instead of drawing tabs beneath Frontier.
                        const float Desired = (Notch.Right() + 18.0f) - Node->Pos.x;
                        const float MaxInset = std::max(0.0f, Node->Size.x - 140.0f);
                        LeadingInset = std::min(Desired, MaxInset);
                    }
                }
                ImGui::DockNodeSetLeadingTabInset(Node->ID, LeadingInset);

                const float ContentTop = (Node->TabBar != nullptr && Node->TabBar->BarRect.GetHeight() > 1.0f)
                    ? Node->TabBar->BarRect.Max.y
                    : Node->Pos.y;
                MinX = std::min(MinX, Node->Pos.x);
                MinY = std::min(MinY, ContentTop);
                MaxX = std::max(MaxX, Node->Pos.x + Node->Size.x);
                MaxY = std::max(MaxY, Node->Pos.y + Node->Size.y);
                Reading.Valid = true;
                if (Node->TabBar != nullptr &&
                    ((PrimaryGroup && Node->Pos.x < PrimaryLeft) ||
                     (!Reading.PrimaryTabBarPhysicalBounds.Width && Node->Pos.x < PrimaryLeft)))
                {
                    if (PrimaryGroup || Reading.PrimaryTabBarPhysicalBounds.Width <= 0.0f)
                        PrimaryLeft = Node->Pos.x;
                    Reading.PrimaryTabBarPhysicalBounds = {
                        Node->TabBar->BarRect.Min.x, Node->TabBar->BarRect.Min.y,
                        Node->TabBar->BarRect.GetWidth(), Node->TabBar->BarRect.GetHeight() };
                    const ImRect &AddR = Node->FrontierAddRect;
                    if (AddR.GetWidth() > 1.0f && AddR.GetHeight() > 1.0f)
                    {
                        Reading.PrimaryAddButtonPhysicalBounds = {
                            AddR.Min.x, AddR.Min.y, AddR.GetWidth(), AddR.GetHeight() };
                    }
                    else
                    {
                        Reading.PrimaryAddButtonPhysicalBounds = {};
                    }
                }
            };
            AccumulateLeaf(AccumulateLeaf, RootNode);
            if (Reading.Valid && MaxX > MinX && MaxY > MinY)
                Reading.ContentPhysicalBounds = { MinX, MinY, MaxX - MinX, MaxY - MinY };
            else
                Reading.Valid = false;
        }
        *OutCentralRegion = Reading;
    }
    ImGui::End();

    uint32_t ClickedAddTotal = 0u;
    for (const auto &Entry : PanesInWindow)
    {
        char PaneLabel[160]{};
        FormatUniquePaneLabel(PaneLabel, sizeof(PaneLabel), Entry.TitleText, DomainToken, Entry.PaneIdentifier);

        ImGui::SetNextWindowClass(&ApplicationDockClass);
        bool *ClosePointer = QueryPaneDirectiveEnabled(Entry.Directives, PaneDirectiveMask::EnableCloseButton)
                                 ? Entry.VisibilityToggle
                                 : nullptr;

        if (ImGui::Begin(
                PaneLabel,
                ClosePointer,
                ImGuiWindowFlags_NoCollapse | ImGuiWindowFlags_NoScrollbar | ImGuiWindowFlags_NoScrollWithMouse))
        {
            const ImGuiID ActiveDockRegionId = ImGui::GetWindowDockID();
            if (ActiveDockRegionId != 0 &&
                QueryPaneDirectiveEnabled(Entry.Directives, PaneDirectiveMask::EnableTrailingAddButton))
            {
                ImGui::DockNodeSetAddButton(ActiveDockRegionId, true);
                if (ImGui::DockNodeConsumeAddRequest(ActiveDockRegionId))
                    ++ClickedAddTotal;
            }

            if (Entry.ContentPresenter)
                Entry.ContentPresenter();
        }
        ImGui::End();
    }

    if (OutAddButtonClickedCount != nullptr)
        *OutAddButtonClickedCount = ClickedAddTotal;
}

} // namespace Frontier::Components
