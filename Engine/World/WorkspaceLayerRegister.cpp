/*============================================================================================================================================
                                                     WORKSPACELAYERREGISTER.CPP
============================================================================================================================================*/
// 🧩 Implementation of Workspace Layer folders, access masks, active-layer-only readings, SurfelGiEnabled policy,
//    exact-order undo/redo checkpoints & TOML round-trip codec.

#include "Engine/World/WorkspaceLayerRegister.h"

#include <toml++/toml.hpp>

#include <algorithm>
#include <bit>
#include <cctype>
#include <functional>
#include <sstream>
#include <unordered_set>

namespace Frontier::World
{

namespace
{

[[nodiscard]] constexpr uint32_t WorkspaceOrdinal(WorkspaceAccessBit Workspace) noexcept
{
    const uint32_t Mask = ToWorkspaceMask(Workspace);
    return (Mask != 0u && (Mask & (Mask - 1u)) == 0u) ? static_cast<uint32_t>(std::countr_zero(Mask)) : 0u;
}

[[nodiscard]] constexpr uint64_t MixHash64(uint64_t Seed, uint64_t Word) noexcept
{
    Seed ^= Word + 0x9E3779B97F4A7C15ull + (Seed << 6u) + (Seed >> 2u);
    return Seed;
}

[[nodiscard]] uint64_t MixText64(uint64_t Seed, std::string_view Text) noexcept
{
    uint64_t H = 14695981039346656037ull;
    for (const unsigned char Ch : Text)
    {
        H ^= static_cast<uint64_t>(Ch);
        H *= 1099511628211ull;
    }
    return MixHash64(Seed, H ^ (Text.size() * 1099511628211ull));
}

[[nodiscard]] std::string LowercaseCopy(std::string_view Text)
{
    std::string Out(Text);
    for (char& Ch : Out) Ch = static_cast<char>(std::tolower(static_cast<unsigned char>(Ch)));
    return Out;
}

void EraseTokenFromList(std::vector<WorkspaceLayerToken>& List, WorkspaceLayerToken Token) noexcept
{
    List.erase(std::remove(List.begin(), List.end(), Token), List.end());
}

void EraseInstanceFromList(std::vector<InstanceToken>& List, InstanceToken Token) noexcept
{
    List.erase(std::remove(List.begin(), List.end(), Token), List.end());
}

} // namespace

std::string_view QueryWorkspaceAccessTag(WorkspaceAccessBit Workspace) noexcept
{
    switch (Workspace)
    {
        case WorkspaceAccessBit::Scene:     return "scene";
        case WorkspaceAccessBit::Sketcher:  return "sketcher";
        case WorkspaceAccessBit::Uv:        return "uv";
        case WorkspaceAccessBit::Paint:     return "paint";
        case WorkspaceAccessBit::Material:  return "material";
        case WorkspaceAccessBit::Bake:      return "bake";
        case WorkspaceAccessBit::Fracture:  return "fracture";
        case WorkspaceAccessBit::Component: return "component";
        default:                            return "none";
    }
}

std::string FormatWorkspaceAccessMask(uint32_t Mask)
{
    std::string Out {};
    for (const WorkspaceAccessBit Bit : QueryAllWorkspaces())
    {
        if ((Mask & ToWorkspaceMask(Bit)) == 0u) continue;
        if (!Out.empty()) Out += '|';
        Out += QueryWorkspaceAccessTag(Bit);
    }
    return Out.empty() ? std::string("none") : Out;
}

uint32_t ParseWorkspaceAccessMask(std::string_view Text, bool& OutRecognized) noexcept
{
    OutRecognized = true;
    uint32_t Mask = 0u;
    std::size_t Cursor = 0u;
    while (Cursor <= Text.size())
    {
        const std::size_t Sep = Text.find('|', Cursor);
        const std::string Token = LowercaseCopy(Text.substr(Cursor, Sep == std::string_view::npos ? Sep : Sep - Cursor));
        if (Token == "all")
        {
            Mask |= ToWorkspaceMask(WorkspaceAccessBit::All);
        }
        else if (!Token.empty() && Token != "none")
        {
            bool Matched = false;
            for (const WorkspaceAccessBit Bit : QueryAllWorkspaces())
            {
                if (Token == QueryWorkspaceAccessTag(Bit))
                {
                    Mask |= ToWorkspaceMask(Bit);
                    Matched = true;
                    break;
                }
            }
            if (!Matched) OutRecognized = false;
        }
        if (Sep == std::string_view::npos) break;
        Cursor = Sep + 1u;
    }
    return Mask;
}

WorkspaceLayerRegister::WorkspaceLayerRegister() noexcept
{
    const auto All = QueryAllWorkspaces();
    for (std::size_t I = 0u; I < Readings.size(); ++I)
    {
        Readings[I].Workspace = All[I];
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                                  CHECKPOINTS & UNDO / REDO
//------------------------------------------------------------------------------------------------------------------------

WorkspaceLayerDocumentCheckpoint WorkspaceLayerRegister::CaptureDocumentPayload(std::string_view Label) const
{
    WorkspaceLayerDocumentCheckpoint Out {};
    Out.Label            = std::string(Label);
    Out.NextLayerSerial  = NextLayerSerial;
    Out.DocumentRevision = DocumentRevision;
    Out.InstanceOrder      = InstanceOrder;

    std::function<void(uint32_t, std::size_t)> AppendList = [&](uint32_t EnclosingSlot, std::size_t Depth)
    {
        (void)Depth;
        const std::vector<uint32_t>* List = nullptr;
        if (EnclosingSlot == InvalidLayerSlot)
        {
            List = &RootLayerOrder;
        }
        else if (const auto It = NestedLayerOrder.find(EnclosingSlot); It != NestedLayerOrder.end())
        {
            List = &It->second;
        }
        if (List == nullptr) return;
        for (const uint32_t Slot : *List)
        {
            if (Slot >= LayerSlots.size() || !LayerSlots[Slot].Occupied) continue;
            Out.Layers.push_back(LayerSlots[Slot].Entry);
            if (const auto EntIt = LayerInstanceOrder.find(Slot); EntIt != LayerInstanceOrder.end()) Out.LayerInstanceLists.push_back(EntIt->second);
            else Out.LayerInstanceLists.emplace_back();
            AppendList(Slot, Depth + 1u);
        }
    };
    AppendList(InvalidLayerSlot, 0u);

    Out.Assignments.reserve(InstanceOrder.size());
    for (const InstanceToken Instance : InstanceOrder)
    {
        if (const auto It = AssignmentBySlot.find(Instance.SlotIndex); It != AssignmentBySlot.end())
        {
            Out.Assignments.push_back(It->second);
        }
    }
    return Out;
}

void WorkspaceLayerRegister::RestoreDocumentPayload(WorkspaceLayerDocumentCheckpoint&& Payload) noexcept
{
    uint32_t MaxSlot = 0u;
    for (const auto& Entry : Payload.Layers) MaxSlot = std::max(MaxSlot, Entry.Token.SlotIndex);
    if (LayerSlots.size() <= MaxSlot) LayerSlots.resize(static_cast<std::size_t>(MaxSlot) + 1u);

    for (auto& Slot : LayerSlots)
    {
        if (Slot.Occupied)
        {
            Slot.Occupied = false;
            Slot.Entry    = {};
        }
    }
    RootLayerOrder.clear();
    NestedLayerOrder.clear();
    LayerInstanceOrder.clear();
    AssignmentBySlot.clear();

    ActiveLayerCount = static_cast<uint32_t>(Payload.Layers.size());
    for (std::size_t I = 0u; I < Payload.Layers.size(); ++I)
    {
        const WorkspaceLayerFolderEntry& Entry = Payload.Layers[I];
        const uint32_t Slot = Entry.Token.SlotIndex;
        auto& Storage = LayerSlots[Slot];
        Storage.Generation = std::max(Storage.Generation, Entry.Token.Generation);
        Storage.Occupied   = true;
        Storage.Entry      = Entry;
        if (!Entry.EnclosingLayer.QueryValid()) RootLayerOrder.push_back(Slot);
        else NestedLayerOrder[Entry.EnclosingLayer.SlotIndex].push_back(Slot);
        if (I < Payload.LayerInstanceLists.size() && !Payload.LayerInstanceLists[I].empty())
        {
            LayerInstanceOrder[Slot] = Payload.LayerInstanceLists[I];
        }
    }
    FreeLayerSlots.clear();
    for (uint32_t Slot = 0u; Slot < LayerSlots.size(); ++Slot)
    {
        if (!LayerSlots[Slot].Occupied) FreeLayerSlots.push_back(Slot);
    }

    InstanceOrder = std::move(Payload.InstanceOrder);
    for (auto& Assignment : Payload.Assignments)
    {
        AssignmentBySlot[Assignment.Instance.SlotIndex] = std::move(Assignment);
    }
    NextLayerSerial  = Payload.NextLayerSerial;
    DocumentRevision = Payload.DocumentRevision;
    PruneInvalidActiveLayers();
}

void WorkspaceLayerRegister::PushUndoCheckpoint(std::string_view Label)
{
    UndoCheckpoints.push_back(CaptureDocumentPayload(Label));
    if (UndoCheckpoints.size() > MaxLayerUndoCheckpoints) UndoCheckpoints.pop_front();
    RedoCheckpoints.clear();
}

bool WorkspaceLayerRegister::ApplyUndo() noexcept
{
    if (UndoCheckpoints.empty()) return false;
    WorkspaceLayerDocumentCheckpoint Current = CaptureDocumentPayload(UndoCheckpoints.back().Label);
    WorkspaceLayerDocumentCheckpoint Previous = std::move(UndoCheckpoints.back());
    UndoCheckpoints.pop_back();
    RedoCheckpoints.push_back(std::move(Current));
    RestoreDocumentPayload(std::move(Previous));
    return true;
}

bool WorkspaceLayerRegister::ApplyRedo() noexcept
{
    if (RedoCheckpoints.empty()) return false;
    WorkspaceLayerDocumentCheckpoint Current = CaptureDocumentPayload(RedoCheckpoints.back().Label);
    WorkspaceLayerDocumentCheckpoint Next = std::move(RedoCheckpoints.back());
    RedoCheckpoints.pop_back();
    UndoCheckpoints.push_back(std::move(Current));
    RestoreDocumentPayload(std::move(Next));
    return true;
}

void WorkspaceLayerRegister::ClearReadingHistory() noexcept
{
    UndoCheckpoints.clear();
    RedoCheckpoints.clear();
}

//------------------------------------------------------------------------------------------------------------------------
//                                                       VALIDATION INTERNAL ROUTINES
//------------------------------------------------------------------------------------------------------------------------

bool WorkspaceLayerRegister::VerifyLayerToken(WorkspaceLayerToken Layer) const noexcept
{
    return Layer.QueryValid() && Layer.SlotIndex < LayerSlots.size() &&
           LayerSlots[Layer.SlotIndex].Occupied && LayerSlots[Layer.SlotIndex].Generation == Layer.Generation;
}

const WorkspaceLayerFolderEntry* WorkspaceLayerRegister::FindLayer(WorkspaceLayerToken Layer) const noexcept
{
    return VerifyLayerToken(Layer) ? &LayerSlots[Layer.SlotIndex].Entry : nullptr;
}

const InstanceLayerAssignment* WorkspaceLayerRegister::FindAssignment(InstanceToken Instance) const noexcept
{
    if (!Instance.QueryValid()) return nullptr;
    const auto It = AssignmentBySlot.find(Instance.SlotIndex);
    return (It != AssignmentBySlot.end() && It->second.Instance == Instance) ? &It->second : nullptr;
}

WorkspaceLayerToken WorkspaceLayerRegister::FindLayerBySerial(uint64_t Serial) const noexcept
{
    if (Serial == InvalidLayerSerial) return {};
    for (const auto& Slot : LayerSlots)
    {
        if (Slot.Occupied && Slot.Entry.Serial == Serial) return Slot.Entry.Token;
    }
    return {};
}

bool WorkspaceLayerRegister::ContainsNestedLayer(WorkspaceLayerToken PotentialEnclosure, WorkspaceLayerToken Candidate) const noexcept
{
    WorkspaceLayerToken Cursor = Candidate;
    for (uint32_t Guard = 0u; Guard <= ActiveLayerCount; ++Guard)
    {
        if (!Cursor.QueryValid()) return false;
        if (Cursor == PotentialEnclosure) return true;
        const auto* Entry = FindLayer(Cursor);
        if (Entry == nullptr) return false;
        Cursor = Entry->EnclosingLayer;
    }
    return true;
}

std::vector<WorkspaceLayerToken> WorkspaceLayerRegister::CollectLayerChain(WorkspaceLayerToken Layer) const
{
    std::vector<WorkspaceLayerToken> Chain {};
    WorkspaceLayerToken Cursor = Layer;
    for (uint32_t Guard = 0u; Guard <= ActiveLayerCount && Cursor.QueryValid(); ++Guard)
    {
        const auto* Entry = FindLayer(Cursor);
        if (Entry == nullptr) break;
        Chain.push_back(Cursor);
        Cursor = Entry->EnclosingLayer;
    }
    return Chain;
}

bool WorkspaceLayerRegister::VerifyLayerLocked(WorkspaceLayerToken Layer) const noexcept
{
    WorkspaceLayerToken Cursor = Layer;
    for (uint32_t Guard = 0u; Guard <= ActiveLayerCount && Cursor.QueryValid(); ++Guard)
    {
        const auto* Entry = FindLayer(Cursor);
        if (Entry == nullptr) return false;
        if (Entry->Locked) return true;
        Cursor = Entry->EnclosingLayer;
    }
    return false;
}

bool WorkspaceLayerRegister::VerifyLayerEffectivelyVisible(WorkspaceLayerToken Layer) const noexcept
{
    WorkspaceLayerToken Cursor = Layer;
    for (uint32_t Guard = 0u; Guard <= ActiveLayerCount && Cursor.QueryValid(); ++Guard)
    {
        const auto* Entry = FindLayer(Cursor);
        if (Entry == nullptr) return false;
        if (!Entry->VisibilityEnabled) return false;
        Cursor = Entry->EnclosingLayer;
    }
    return true;
}

void WorkspaceLayerRegister::PruneInvalidActiveLayers() noexcept
{
    for (auto& Reading : Readings)
    {
        std::erase_if(Reading.OrderedActiveLayers, [&](WorkspaceLayerToken Token) { return !VerifyLayerToken(Token); });
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                                       LAYER COMMANDS
//------------------------------------------------------------------------------------------------------------------------

WorkspaceLayerToken WorkspaceLayerRegister::ConstructLayer(
    std::string_view        Title,
    uint32_t                AccessMask,
    WorkspaceLayerToken     EnclosingLayer,
    std::array<uint8_t, 4u> TintRgba)
{
    if (EnclosingLayer.QueryValid() && (!VerifyLayerToken(EnclosingLayer) || VerifyLayerLocked(EnclosingLayer))) return {};

    std::string BaseTitle(Title);
    if (BaseTitle.empty()) BaseTitle = "Layer";
    std::string UniqueTitle = BaseTitle;
    for (uint32_t Suffix = 2u;; ++Suffix)
    {
        bool Taken = false;
        for (const auto& Slot : LayerSlots)
        {
            if (Slot.Occupied && Slot.Entry.Title == UniqueTitle) { Taken = true; break; }
        }
        if (!Taken) break;
        UniqueTitle = BaseTitle + " " + std::to_string(Suffix);
    }

    PushUndoCheckpoint("Construct Layer " + UniqueTitle);

    uint32_t ChosenSlot = 0u;
    if (!FreeLayerSlots.empty())
    {
        ChosenSlot = FreeLayerSlots.back();
        FreeLayerSlots.pop_back();
    }
    else
    {
        ChosenSlot = static_cast<uint32_t>(LayerSlots.size());
        LayerSlots.emplace_back();
    }

    auto& Storage = LayerSlots[ChosenSlot];
    Storage.Generation = static_cast<uint16_t>(Storage.Generation == 0xFFFFu ? 1u : Storage.Generation + 1u);
    Storage.Occupied   = true;
    Storage.Entry      = {};
    Storage.Entry.Token           = WorkspaceLayerToken{ ChosenSlot, Storage.Generation, 0u };
    Storage.Entry.Serial          = NextLayerSerial++;
    Storage.Entry.EnclosingLayer  = EnclosingLayer;
    Storage.Entry.Title           = std::move(UniqueTitle);
    Storage.Entry.TintRgba        = TintRgba;
    Storage.Entry.AccessMask      = AccessMask | ToWorkspaceMask(WorkspaceAccessBit::Scene);

    if (EnclosingLayer.QueryValid()) NestedLayerOrder[EnclosingLayer.SlotIndex].push_back(ChosenSlot);
    else RootLayerOrder.push_back(ChosenSlot);

    ++ActiveLayerCount;
    ++DocumentRevision;
    return Storage.Entry.Token;
}

bool WorkspaceLayerRegister::DeleteLayer(WorkspaceLayerToken Layer, bool DeleteOwnedEntities, bool OverrideLock) noexcept
{
    const auto* Entry = FindLayer(Layer);
    if (Entry == nullptr) return false;
    if (!OverrideLock && VerifyLayerLocked(Layer)) return false;

    PushUndoCheckpoint("Delete Layer " + Entry->Title);

    const WorkspaceLayerToken Enclosing = Entry->EnclosingLayer;
    const uint32_t Slot = Layer.SlotIndex;

    // Detach slot from adjacent order, then splice direct nested layers into the same enclosure at the removed position.
    auto& AdjacentOrder = Enclosing.QueryValid() ? NestedLayerOrder[Enclosing.SlotIndex] : RootLayerOrder;
    const auto PosIt = std::find(AdjacentOrder.begin(), AdjacentOrder.end(), Slot);
    std::size_t InsertAt = (PosIt != AdjacentOrder.end()) ? static_cast<std::size_t>(PosIt - AdjacentOrder.begin()) : AdjacentOrder.size();
    if (PosIt != AdjacentOrder.end()) AdjacentOrder.erase(PosIt);

    std::vector<WorkspaceLayerToken> DirectNestedTokens {};
    if (const auto NestedIt = NestedLayerOrder.find(Slot); NestedIt != NestedLayerOrder.end())
    {
        for (const uint32_t NestedSlot : NestedIt->second)
        {
            if (NestedSlot < LayerSlots.size() && LayerSlots[NestedSlot].Occupied)
            {
                DirectNestedTokens.push_back(LayerSlots[NestedSlot].Entry.Token);
            }
        }
        if (!DeleteOwnedEntities)
        {
            for (const uint32_t NestedSlot : NestedIt->second)
            {
                if (NestedSlot < LayerSlots.size() && LayerSlots[NestedSlot].Occupied)
                {
                    LayerSlots[NestedSlot].Entry.EnclosingLayer = Enclosing;
                }
            }
            // AdjacentOrder already IS NestedLayerOrder[Enclosing.SlotIndex] when Enclosing is valid.
            AdjacentOrder.insert(AdjacentOrder.begin() + static_cast<std::ptrdiff_t>(InsertAt),
                               NestedIt->second.begin(), NestedIt->second.end());
        }
        NestedLayerOrder.erase(NestedIt);
    }

    std::vector<InstanceToken> DirectEntities = LayerInstanceOrder.count(Slot) ? LayerInstanceOrder[Slot] : std::vector<InstanceToken>{};
    LayerInstanceOrder.erase(Slot);
    for (const InstanceToken Instance : DirectEntities)
    {
        auto AssignIt = AssignmentBySlot.find(Instance.SlotIndex);
        if (AssignIt == AssignmentBySlot.end()) continue;
        if (DeleteOwnedEntities)
        {
            EraseInstanceFromList(InstanceOrder, Instance);
            AssignmentBySlot.erase(AssignIt);
        }
        else
        {
            AssignIt->second.PrimaryLayer = Enclosing;
            if (Enclosing.QueryValid()) LayerInstanceOrder[Enclosing.SlotIndex].push_back(Instance);
        }
    }

    if (DeleteOwnedEntities)
    {
        // Recursively delete nested layers under the removed folder (bottom-up).
        std::vector<WorkspaceLayerToken> RemovedSubtreeTokens {};
        std::function<void(uint32_t)> CollectSubtree = [&](uint32_t RootSlot)
        {
            if (const auto It = NestedLayerOrder.find(RootSlot); It != NestedLayerOrder.end())
            {
                const auto NestedCopy = It->second;
                for (const uint32_t NestedSlot : NestedCopy) CollectSubtree(NestedSlot);
            }
            if (RootSlot >= LayerSlots.size() || !LayerSlots[RootSlot].Occupied) return;
            RemovedSubtreeTokens.push_back(LayerSlots[RootSlot].Entry.Token);
            if (const auto EntIt = LayerInstanceOrder.find(RootSlot); EntIt != LayerInstanceOrder.end())
            {
                for (const InstanceToken Instance : EntIt->second)
                {
                    EraseInstanceFromList(InstanceOrder, Instance);
                    AssignmentBySlot.erase(Instance.SlotIndex);
                }
                LayerInstanceOrder.erase(EntIt);
            }
            LayerSlots[RootSlot].Occupied = false;
            LayerSlots[RootSlot].Entry    = {};
            FreeLayerSlots.push_back(RootSlot);
            --ActiveLayerCount;
            NestedLayerOrder.erase(RootSlot);
        };
        for (const WorkspaceLayerToken NestedToken : DirectNestedTokens) CollectSubtree(NestedToken.SlotIndex);

        for (auto& [InstanceSlot, Assignment] : AssignmentBySlot)
        {
            (void)InstanceSlot;
            for (const WorkspaceLayerToken RemovedToken : RemovedSubtreeTokens)
            {
                EraseTokenFromList(Assignment.AdditionalLayers, RemovedToken);
            }
        }
    }

    for (auto& [InstanceSlot, Assignment] : AssignmentBySlot)
    {
        (void)InstanceSlot;
        EraseTokenFromList(Assignment.AdditionalLayers, Layer);
        if (Assignment.PrimaryLayer.QueryValid()) EraseTokenFromList(Assignment.AdditionalLayers, Assignment.PrimaryLayer);
    }

    LayerSlots[Slot].Occupied = false;
    LayerSlots[Slot].Entry    = {};
    FreeLayerSlots.push_back(Slot);
    --ActiveLayerCount;
    ++DocumentRevision;
    PruneInvalidActiveLayers();
    return true;
}

bool WorkspaceLayerRegister::RenameLayer(WorkspaceLayerToken Layer, std::string_view NextTitle)
{
    auto* Entry = FindLayer(Layer);
    if (Entry == nullptr || VerifyLayerLocked(Layer) || NextTitle.empty() || Entry->Title == NextTitle) return false;
    PushUndoCheckpoint("Rename Layer " + Entry->Title);
    LayerSlots[Layer.SlotIndex].Entry.Title = std::string(NextTitle);
    ++DocumentRevision;
    return true;
}

bool WorkspaceLayerRegister::AssignLayerTint(WorkspaceLayerToken Layer, std::array<uint8_t, 4u> TintRgba)
{
    const auto* Entry = FindLayer(Layer);
    if (Entry == nullptr || VerifyLayerLocked(Layer) || Entry->TintRgba == TintRgba) return false;
    PushUndoCheckpoint("Tint Layer " + Entry->Title);
    LayerSlots[Layer.SlotIndex].Entry.TintRgba = TintRgba;
    ++DocumentRevision;
    return true;
}

bool WorkspaceLayerRegister::AssignLayerWorkspaces(WorkspaceLayerToken Layer, uint32_t AccessMask, bool ApplyToNested)
{
    const auto* Entry = FindLayer(Layer);
    if (Entry == nullptr || VerifyLayerLocked(Layer)) return false;
    const uint32_t FinalMask = AccessMask | ToWorkspaceMask(WorkspaceAccessBit::Scene);
    PushUndoCheckpoint("Assign Workspaces on " + Entry->Title);
    std::function<void(WorkspaceLayerToken)> Apply = [&](WorkspaceLayerToken Current)
    {
        LayerSlots[Current.SlotIndex].Entry.AccessMask = FinalMask;
        if (!ApplyToNested) return;
        if (const auto It = NestedLayerOrder.find(Current.SlotIndex); It != NestedLayerOrder.end())
        {
            for (const uint32_t NestedSlot : It->second)
            {
                if (NestedSlot < LayerSlots.size() && LayerSlots[NestedSlot].Occupied)
                {
                    Apply(LayerSlots[NestedSlot].Entry.Token);
                }
            }
        }
    };
    Apply(Layer);
    ++DocumentRevision;
    return true;
}

bool WorkspaceLayerRegister::AssignLayerVisibility(WorkspaceLayerToken Layer, bool Visible)
{
    const auto* Entry = FindLayer(Layer);
    if (Entry == nullptr || Entry->VisibilityEnabled == Visible) return false;
    PushUndoCheckpoint("Toggle Layer Visibility " + Entry->Title);
    LayerSlots[Layer.SlotIndex].Entry.VisibilityEnabled = Visible;
    ++DocumentRevision;
    return true;
}

bool WorkspaceLayerRegister::AssignLayerLock(WorkspaceLayerToken Layer, bool Locked, bool ApplyToNested)
{
    const auto* Entry = FindLayer(Layer);
    if (Entry == nullptr || (!Locked && Entry->EnclosingLayer.QueryValid() && VerifyLayerLocked(Entry->EnclosingLayer))) return false;
    PushUndoCheckpoint(std::string(Locked ? "Lock Layer " : "Unlock Layer ") + Entry->Title);
    std::function<void(WorkspaceLayerToken)> Apply = [&](WorkspaceLayerToken Current)
    {
        LayerSlots[Current.SlotIndex].Entry.Locked = Locked;
        if (!ApplyToNested) return;
        if (const auto It = NestedLayerOrder.find(Current.SlotIndex); It != NestedLayerOrder.end())
        {
            for (const uint32_t NestedSlot : It->second)
            {
                if (NestedSlot < LayerSlots.size() && LayerSlots[NestedSlot].Occupied)
                {
                    Apply(LayerSlots[NestedSlot].Entry.Token);
                }
            }
        }
    };
    Apply(Layer);
    ++DocumentRevision;
    return true;
}

bool WorkspaceLayerRegister::RepositionLayer(WorkspaceLayerToken Moving, WorkspaceLayerToken Target, LayerDropPlacement Placement)
{
    if (!VerifyLayerToken(Moving) || !VerifyLayerToken(Target) || Moving == Target) return false;
    if (VerifyLayerLocked(Moving)) return false;

    const WorkspaceLayerToken NewEnclosing = (Placement == LayerDropPlacement::Inside)
        ? Target : LayerSlots[Target.SlotIndex].Entry.EnclosingLayer;
    if (NewEnclosing.QueryValid())
    {
        if (VerifyLayerLocked(NewEnclosing)) return false;
        if (NewEnclosing == Moving || ContainsNestedLayer(Moving, NewEnclosing)) return false;
    }

    PushUndoCheckpoint("Reposition Layer " + LayerSlots[Moving.SlotIndex].Entry.Title);

    const WorkspaceLayerToken OldEnclosing = LayerSlots[Moving.SlotIndex].Entry.EnclosingLayer;
    auto& OldList = OldEnclosing.QueryValid() ? NestedLayerOrder[OldEnclosing.SlotIndex] : RootLayerOrder;
    OldList.erase(std::remove(OldList.begin(), OldList.end(), Moving.SlotIndex), OldList.end());

    auto& NewList = NewEnclosing.QueryValid() ? NestedLayerOrder[NewEnclosing.SlotIndex] : RootLayerOrder;
    if (Placement == LayerDropPlacement::Inside)
    {
        NewList.push_back(Moving.SlotIndex);
    }
    else
    {
        const auto It = std::find(NewList.begin(), NewList.end(), Target.SlotIndex);
        std::size_t Idx = (It != NewList.end()) ? static_cast<std::size_t>(It - NewList.begin()) : NewList.size();
        if (Placement == LayerDropPlacement::After && It != NewList.end()) ++Idx;
        NewList.insert(NewList.begin() + static_cast<std::ptrdiff_t>(Idx), Moving.SlotIndex);
    }
    LayerSlots[Moving.SlotIndex].Entry.EnclosingLayer = NewEnclosing;
    ++DocumentRevision;
    return true;
}

//------------------------------------------------------------------------------------------------------------------------
//                                                 INSTANCE SECONDARY LAYER LINK & SURFEL POLICY
//------------------------------------------------------------------------------------------------------------------------

bool WorkspaceLayerRegister::RegisterInstance(InstanceToken Instance, bool SurfelGiRequested, bool GlassSurface)
{
    if (!Instance.QueryValid() || FindAssignment(Instance) != nullptr) return false;
    PushUndoCheckpoint("Register Instance");
    InstanceLayerAssignment Assignment {};
    Assignment.Instance            = Instance;
    Assignment.SurfelGiRequested = SurfelGiRequested;
    Assignment.GlassSurface      = GlassSurface;
    InstanceOrder.push_back(Instance);
    AssignmentBySlot[Instance.SlotIndex] = std::move(Assignment);
    ++DocumentRevision;
    return true;
}

bool WorkspaceLayerRegister::UnregisterInstance(InstanceToken Instance)
{
    if (FindAssignment(Instance) == nullptr) return false;
    PushUndoCheckpoint("Unregister Instance");
    const WorkspaceLayerToken Primary = AssignmentBySlot[Instance.SlotIndex].PrimaryLayer;
    if (Primary.QueryValid())
    {
        if (const auto It = LayerInstanceOrder.find(Primary.SlotIndex); It != LayerInstanceOrder.end())
        {
            EraseInstanceFromList(It->second, Instance);
        }
    }
    EraseInstanceFromList(InstanceOrder, Instance);
    AssignmentBySlot.erase(Instance.SlotIndex);
    ++DocumentRevision;
    return true;
}

bool WorkspaceLayerRegister::AssignEntitiesToLayer(
    std::span<const InstanceToken> Instances,
    WorkspaceLayerToken            TargetLayer,
    LayerDropPlacement             Placement,
    InstanceToken                  AnchorInstance,
    bool                           AddSecondaryLayer)
{
    if (TargetLayer.QueryValid() && (!VerifyLayerToken(TargetLayer) || VerifyLayerLocked(TargetLayer))) return false;

    std::vector<InstanceToken> ValidMoving {};
    ValidMoving.reserve(Instances.size());
    for (const InstanceToken Instance : Instances)
    {
        const auto* Existing = FindAssignment(Instance);
        if (Existing == nullptr) continue;
        if (!AddSecondaryLayer && Existing->PrimaryLayer.QueryValid() && VerifyLayerLocked(Existing->PrimaryLayer)) continue;
        if (std::find(ValidMoving.begin(), ValidMoving.end(), Instance) == ValidMoving.end()) ValidMoving.push_back(Instance);
    }
    if (ValidMoving.empty()) return false;

    PushUndoCheckpoint(AddSecondaryLayer ? "Add Layer SecondaryLayer" : "Assign Instances to Layer");

    if (AddSecondaryLayer)
    {
        if (!TargetLayer.QueryValid()) { UndoCheckpoints.pop_back(); return false; }
        for (const InstanceToken Instance : ValidMoving)
        {
            auto& Assignment = AssignmentBySlot[Instance.SlotIndex];
            if (Assignment.PrimaryLayer == TargetLayer) continue;
            EraseTokenFromList(Assignment.AdditionalLayers, TargetLayer);
            Assignment.AdditionalLayers.push_back(TargetLayer);
        }
        ++DocumentRevision;
        return true;
    }

    for (const InstanceToken Instance : ValidMoving)
    {
        auto& Assignment = AssignmentBySlot[Instance.SlotIndex];
        if (Assignment.PrimaryLayer.QueryValid())
        {
            if (const auto It = LayerInstanceOrder.find(Assignment.PrimaryLayer.SlotIndex); It != LayerInstanceOrder.end())
            {
                EraseInstanceFromList(It->second, Instance);
            }
        }
        EraseTokenFromList(Assignment.AdditionalLayers, TargetLayer);
        Assignment.PrimaryLayer = TargetLayer;
    }

    if (TargetLayer.QueryValid())
    {
        auto& DestList = LayerInstanceOrder[TargetLayer.SlotIndex];
        if (Placement != LayerDropPlacement::Inside && AnchorInstance.QueryValid())
        {
            const auto It = std::find(DestList.begin(), DestList.end(), AnchorInstance);
            if (It != DestList.end())
            {
                std::size_t Idx = static_cast<std::size_t>(It - DestList.begin());
                if (Placement == LayerDropPlacement::After) ++Idx;
                DestList.insert(DestList.begin() + static_cast<std::ptrdiff_t>(Idx), ValidMoving.begin(), ValidMoving.end());
                ++DocumentRevision;
                return true;
            }
        }
        DestList.insert(DestList.end(), ValidMoving.begin(), ValidMoving.end());
    }
    ++DocumentRevision;
    return true;
}

bool WorkspaceLayerRegister::AssignInstanceWorkspaceOverride(InstanceToken Instance, uint32_t OverrideMask, bool RestrictToEnclosing)
{
    if (FindAssignment(Instance) == nullptr) return false;
    PushUndoCheckpoint("Assign Instance Workspace Override");
    auto& Assignment = AssignmentBySlot[Instance.SlotIndex];
    Assignment.WorkspaceOverrideMask    = OverrideMask;
    Assignment.RestrictToEnclosingLayer = RestrictToEnclosing;
    ++DocumentRevision;
    return true;
}

bool WorkspaceLayerRegister::AssignSurfelGiRequested(std::span<const InstanceToken> Instances, bool EnableSurfelGi)
{
    bool Any = false;
    for (const InstanceToken Instance : Instances)
    {
        if (FindAssignment(Instance) != nullptr) { Any = true; break; }
    }
    if (!Any) return false;
    PushUndoCheckpoint(EnableSurfelGi ? "Enable Surfel GI" : "Disable Surfel GI");
    for (const InstanceToken Instance : Instances)
    {
        if (auto It = AssignmentBySlot.find(Instance.SlotIndex); It != AssignmentBySlot.end() && It->second.Instance == Instance)
        {
            It->second.SurfelGiRequested = EnableSurfelGi;
        }
    }
    ++DocumentRevision;
    return true;
}

bool WorkspaceLayerRegister::AssignSurfelGiForLayer(WorkspaceLayerToken Layer, bool EnableSurfelGi, bool ApplyToNested)
{
    const auto Instances = QueryLayerEntities(Layer, ApplyToNested);
    return AssignSurfelGiRequested(Instances, EnableSurfelGi);
}

bool WorkspaceLayerRegister::AssignInstanceGlassSurface(InstanceToken Instance, bool GlassSurface)
{
    if (FindAssignment(Instance) == nullptr) return false;
    PushUndoCheckpoint("Assign Glass Surface");
    AssignmentBySlot[Instance.SlotIndex].GlassSurface = GlassSurface;
    ++DocumentRevision;
    return true;
}

//------------------------------------------------------------------------------------------------------------------------
//                                                  ACTIVE-LAYER READINGS
//------------------------------------------------------------------------------------------------------------------------

WorkspaceLayerReading WorkspaceLayerRegister::QueryReading(WorkspaceAccessBit Workspace) const noexcept
{
    return Readings[WorkspaceOrdinal(Workspace)];
}

bool WorkspaceLayerRegister::AssignSoleActiveLayer(WorkspaceAccessBit Workspace, WorkspaceLayerToken Layer) noexcept
{
    if (Layer.QueryValid())
    {
        if (!VerifyLayerToken(Layer)) return false;
        if (Workspace != WorkspaceAccessBit::Scene)
        {
            uint32_t Mask = 0u;
            for (const WorkspaceLayerToken ChainToken : CollectLayerChain(Layer))
            {
                Mask |= LayerSlots[ChainToken.SlotIndex].Entry.AccessMask;
            }
            if ((Mask & ToWorkspaceMask(Workspace)) == 0u) return false;
        }
    }
    auto& Reading = Readings[WorkspaceOrdinal(Workspace)];
    const std::vector<WorkspaceLayerToken> Next = Layer.QueryValid()
        ? std::vector<WorkspaceLayerToken>{ Layer } : std::vector<WorkspaceLayerToken>{};
    if (Reading.OrderedActiveLayers == Next) return true;
    Reading.OrderedActiveLayers = Next;
    ++Reading.ReadingRevision;
    return true;
}

bool WorkspaceLayerRegister::ToggleSecondaryActiveLayer(WorkspaceAccessBit Workspace, WorkspaceLayerToken Layer) noexcept
{
    if (!VerifyLayerToken(Layer)) return false;
    auto& Reading = Readings[WorkspaceOrdinal(Workspace)];
    const auto It = std::find(Reading.OrderedActiveLayers.begin(), Reading.OrderedActiveLayers.end(), Layer);
    if (It != Reading.OrderedActiveLayers.end())
    {
        Reading.OrderedActiveLayers.erase(It);
        ++Reading.ReadingRevision;
        return true;
    }
    if (Reading.OrderedActiveLayers.empty()) return AssignSoleActiveLayer(Workspace, Layer);
    if (Workspace != WorkspaceAccessBit::Scene)
    {
        uint32_t Mask = 0u;
        for (const WorkspaceLayerToken ChainToken : CollectLayerChain(Layer))
        {
            Mask |= LayerSlots[ChainToken.SlotIndex].Entry.AccessMask;
        }
        if ((Mask & ToWorkspaceMask(Workspace)) == 0u) return false;
    }
    Reading.OrderedActiveLayers.push_back(Layer);
    ++Reading.ReadingRevision;
    return true;
}

bool WorkspaceLayerRegister::AutoActivateFromSceneSelection(
    WorkspaceAccessBit Workspace, std::span<const InstanceToken> SceneSelection) noexcept
{
    if (Workspace == WorkspaceAccessBit::Scene) return false;
    for (const InstanceToken Instance : SceneSelection)
    {
        const auto* Assignment = FindAssignment(Instance);
        if (Assignment == nullptr || !VerifyInstanceAccessible(Instance, Workspace)) continue;
        if (Assignment->PrimaryLayer.QueryValid() && AssignSoleActiveLayer(Workspace, Assignment->PrimaryLayer)) return true;
        for (const WorkspaceLayerToken Extra : Assignment->AdditionalLayers)
        {
            if (AssignSoleActiveLayer(Workspace, Extra)) return true;
        }
    }
    return false;
}

//------------------------------------------------------------------------------------------------------------------------
//                                                          QUERIES
//------------------------------------------------------------------------------------------------------------------------

std::vector<WorkspaceLayerVisibleRow> WorkspaceLayerRegister::BuildVisibleLayerRows() const
{
    std::vector<WorkspaceLayerVisibleRow> Rows {};
    Rows.reserve(ActiveLayerCount);
    std::function<void(uint32_t, uint32_t)> Walk = [&](uint32_t EnclosingSlot, uint32_t Depth)
    {
        const std::vector<uint32_t>* List = nullptr;
        if (EnclosingSlot == InvalidLayerSlot) List = &RootLayerOrder;
        else if (const auto It = NestedLayerOrder.find(EnclosingSlot); It != NestedLayerOrder.end()) List = &It->second;
        if (List == nullptr) return;
        for (const uint32_t Slot : *List)
        {
            if (Slot >= LayerSlots.size() || !LayerSlots[Slot].Occupied) continue;
            Rows.push_back(WorkspaceLayerVisibleRow{ LayerSlots[Slot].Entry.Token, Depth });
            Walk(Slot, Depth + 1u);
        }
    };
    Walk(InvalidLayerSlot, 0u);
    return Rows;
}

std::vector<InstanceToken> WorkspaceLayerRegister::QueryLayerEntities(WorkspaceLayerToken Layer, bool IncludeNested) const
{
    std::vector<InstanceToken> Out {};
    if (!VerifyLayerToken(Layer)) return Out;
    std::unordered_set<uint32_t> Seen {};
    auto AppendUnique = [&](InstanceToken Instance)
    {
        if (FindAssignment(Instance) != nullptr && Seen.insert(Instance.SlotIndex).second) Out.push_back(Instance);
    };

    if (const auto It = LayerInstanceOrder.find(Layer.SlotIndex); It != LayerInstanceOrder.end())
    {
        for (const InstanceToken Instance : It->second) AppendUnique(Instance);
    }
    if (IncludeNested)
    {
        std::function<void(uint32_t)> WalkNested = [&](uint32_t Slot)
        {
            if (const auto It = NestedLayerOrder.find(Slot); It != NestedLayerOrder.end())
            {
                for (const uint32_t NestedSlot : It->second)
                {
                    if (const auto EntIt = LayerInstanceOrder.find(NestedSlot); EntIt != LayerInstanceOrder.end())
                    {
                        for (const InstanceToken Instance : EntIt->second) AppendUnique(Instance);
                    }
                    WalkNested(NestedSlot);
                }
            }
        };
        WalkNested(Layer.SlotIndex);
    }
    // Alt-secondary layer link instances assigned secondarily to this layer (or a nested layer inside its subtree)
    for (const InstanceToken Instance : InstanceOrder)
    {
        if (Seen.count(Instance.SlotIndex) != 0u) continue;
        const auto* Assignment = FindAssignment(Instance);
        if (Assignment == nullptr) continue;
        for (const WorkspaceLayerToken Extra : Assignment->AdditionalLayers)
        {
            if (Extra == Layer || (IncludeNested && ContainsNestedLayer(Layer, Extra)))
            {
                AppendUnique(Instance);
                break;
            }
        }
    }
    return Out;
}

std::vector<InstanceToken> WorkspaceLayerRegister::QueryUnassignedEntities() const
{
    std::vector<InstanceToken> Out {};
    for (const InstanceToken Instance : InstanceOrder)
    {
        const auto* Assignment = FindAssignment(Instance);
        if (Assignment != nullptr && !Assignment->PrimaryLayer.QueryValid()) Out.push_back(Instance);
    }
    return Out;
}

std::vector<InstanceToken> WorkspaceLayerRegister::QueryWorkspaceVisibleEntities(WorkspaceAccessBit Workspace) const
{
    if (Workspace == WorkspaceAccessBit::Scene) return InstanceOrder;

    const auto& Reading = Readings[WorkspaceOrdinal(Workspace)];
    std::vector<InstanceToken> Out {};
    std::unordered_set<uint32_t> Seen {};
    for (const WorkspaceLayerToken Active : Reading.OrderedActiveLayers)
    {
        if (!VerifyLayerToken(Active) || !VerifyLayerEffectivelyVisible(Active)) continue;
        for (const InstanceToken Instance : QueryLayerEntities(Active, true))
        {
            if (!VerifyInstanceAccessible(Instance, Workspace)) continue;
            if (Seen.insert(Instance.SlotIndex).second) Out.push_back(Instance);
        }
    }
    return Out;
}

std::vector<InstanceToken> WorkspaceLayerRegister::QueryWorkspaceEditableEntities(WorkspaceAccessBit Workspace) const
{
    auto Visible = QueryWorkspaceVisibleEntities(Workspace);
    std::erase_if(Visible, [&](InstanceToken Instance) { return !VerifyInstanceEditable(Instance, Workspace); });
    return Visible;
}

uint32_t WorkspaceLayerRegister::QueryEffectiveWorkspaceMask(InstanceToken Instance) const noexcept
{
    const auto* Assignment = FindAssignment(Instance);
    if (Assignment == nullptr) return 0u;

    uint32_t LayerMask = 0u;
    if (Assignment->PrimaryLayer.QueryValid())
    {
        for (const WorkspaceLayerToken ChainToken : CollectLayerChain(Assignment->PrimaryLayer))
        {
            LayerMask |= LayerSlots[ChainToken.SlotIndex].Entry.AccessMask;
        }
    }
    for (const WorkspaceLayerToken Extra : Assignment->AdditionalLayers)
    {
        for (const WorkspaceLayerToken ChainToken : CollectLayerChain(Extra))
        {
            LayerMask |= LayerSlots[ChainToken.SlotIndex].Entry.AccessMask;
        }
    }

    uint32_t Effective = LayerMask;
    if (Assignment->RestrictToEnclosingLayer && Assignment->WorkspaceOverrideMask != 0u)
    {
        Effective = LayerMask & Assignment->WorkspaceOverrideMask;
    }
    else
    {
        Effective |= Assignment->WorkspaceOverrideMask;
    }
    return Effective | ToWorkspaceMask(WorkspaceAccessBit::Scene);
}

bool WorkspaceLayerRegister::QuerySurfelGiEnabled(InstanceToken Instance) const noexcept
{
    const auto* Assignment = FindAssignment(Instance);
    return Assignment != nullptr && Assignment->QuerySurfelGiEnabled();
}

bool WorkspaceLayerRegister::VerifyInstanceAccessible(InstanceToken Instance, WorkspaceAccessBit Workspace) const noexcept
{
    return (QueryEffectiveWorkspaceMask(Instance) & ToWorkspaceMask(Workspace)) != 0u;
}

bool WorkspaceLayerRegister::VerifyInstanceEditable(InstanceToken Instance, WorkspaceAccessBit Workspace) const noexcept
{
    const auto* Assignment = FindAssignment(Instance);
    if (Assignment == nullptr || !VerifyInstanceAccessible(Instance, Workspace)) return false;
    if (Assignment->PrimaryLayer.QueryValid() && VerifyLayerLocked(Assignment->PrimaryLayer)) return false;
    if (Workspace != WorkspaceAccessBit::Scene)
    {
        const auto Visible = QueryWorkspaceVisibleEntities(Workspace);
        if (std::find(Visible.begin(), Visible.end(), Instance) == Visible.end()) return false;
    }
    return true;
}

uint64_t WorkspaceLayerRegister::ComputeDocumentHash64() const noexcept
{
    uint64_t H = MixHash64(14695981039346656037ull, DocumentRevision);
    H = MixHash64(H, NextLayerSerial);
    const auto Payload = CaptureDocumentPayload();
    for (std::size_t I = 0u; I < Payload.Layers.size(); ++I)
    {
        const auto& Entry = Payload.Layers[I];
        H = MixHash64(H, Entry.Token.SlotIndex);
        H = MixHash64(H, Entry.Token.Generation);
        H = MixHash64(H, Entry.Serial);
        H = MixHash64(H, Entry.EnclosingLayer.SlotIndex ^ (static_cast<uint64_t>(Entry.EnclosingLayer.Generation) << 32u));
        H = MixText64(H, Entry.Title);
        H = MixHash64(H, Entry.AccessMask);
        H = MixHash64(H, (Entry.VisibilityEnabled ? 1ull : 0ull) | (Entry.Locked ? 2ull : 0ull));
        for (const uint8_t Ch : Entry.TintRgba) H = MixHash64(H, Ch);
        for (const InstanceToken Instance : Payload.LayerInstanceLists[I])
        {
            H = MixHash64(H, Instance.SlotIndex ^ (static_cast<uint64_t>(Instance.Generation) << 32u));
        }
    }
    for (const InstanceToken Instance : Payload.InstanceOrder)
    {
        H = MixHash64(H, Instance.SlotIndex ^ (static_cast<uint64_t>(Instance.Generation) << 32u));
    }
    for (const auto& Assignment : Payload.Assignments)
    {
        H = MixHash64(H, Assignment.WorkspaceOverrideMask);
        H = MixHash64(H, (Assignment.RestrictToEnclosingLayer ? 1ull : 0ull) |
                         (Assignment.SurfelGiRequested ? 2ull : 0ull) |
                         (Assignment.GlassSurface ? 4ull : 0ull));
        for (const WorkspaceLayerToken Extra : Assignment.AdditionalLayers)
        {
            H = MixHash64(H, Extra.SlotIndex ^ (static_cast<uint64_t>(Extra.Generation) << 32u));
        }
    }
    return H;
}

uint64_t WorkspaceLayerRegister::ComputeSessionHash64() const noexcept
{
    uint64_t H = ComputeDocumentHash64();
    for (const auto& Reading : Readings)
    {
        H = MixHash64(H, Reading.ReadingRevision);
        for (const WorkspaceLayerToken Active : Reading.OrderedActiveLayers)
        {
            H = MixHash64(H, Active.SlotIndex ^ (static_cast<uint64_t>(Active.Generation) << 32u));
        }
    }
    return H;
}

//------------------------------------------------------------------------------------------------------------------------
//                                                         TOML CODEC
//------------------------------------------------------------------------------------------------------------------------

std::string WorkspaceLayerRegister::SerializeToToml() const
{
    toml::table Root {};
    Root.insert_or_assign("SchemaVersion", 1);
    Root.insert_or_assign("DocumentRevision", static_cast<int64_t>(DocumentRevision));
    Root.insert_or_assign("NextLayerSerial", static_cast<int64_t>(NextLayerSerial));

    const auto Payload = CaptureDocumentPayload();
    toml::array LayerArray {};
    for (std::size_t I = 0u; I < Payload.Layers.size(); ++I)
    {
        const auto& Entry = Payload.Layers[I];
        const auto* Enclosing = FindLayer(Entry.EnclosingLayer);
        toml::table Row {};
        Row.insert_or_assign("Serial", static_cast<int64_t>(Entry.Serial));
        Row.insert_or_assign("EnclosingSerial", static_cast<int64_t>(Enclosing ? Enclosing->Serial : InvalidLayerSerial));
        Row.insert_or_assign("Title", Entry.Title);
        Row.insert_or_assign("Workspaces", FormatWorkspaceAccessMask(Entry.AccessMask));
        Row.insert_or_assign("VisibilityEnabled", Entry.VisibilityEnabled);
        Row.insert_or_assign("Locked", Entry.Locked);
        toml::array Tint {};
        for (const uint8_t Ch : Entry.TintRgba) Tint.push_back(static_cast<int64_t>(Ch));
        Row.insert_or_assign("TintRgba", std::move(Tint));
        toml::array Instances {};
        for (const InstanceToken Instance : Payload.LayerInstanceLists[I])
        {
            toml::array IdParts { static_cast<int64_t>(Instance.SlotIndex), static_cast<int64_t>(Instance.Generation),
                                  static_cast<int64_t>(Instance.CategoryOrdinal) };
            Instances.push_back(std::move(IdParts));
        }
        Row.insert_or_assign("PrimaryEntities", std::move(Instances));
        LayerArray.push_back(std::move(Row));
    }
    Root.insert_or_assign("Layers", std::move(LayerArray));

    toml::array InstanceArray {};
    for (const InstanceToken Instance : Payload.InstanceOrder)
    {
        const auto* Assignment = FindAssignment(Instance);
        if (Assignment == nullptr) continue;
        toml::table Row {};
        toml::array IdParts { static_cast<int64_t>(Instance.SlotIndex), static_cast<int64_t>(Instance.Generation),
                              static_cast<int64_t>(Instance.CategoryOrdinal) };
        Row.insert_or_assign("Instance", std::move(IdParts));
        const auto* Primary = FindLayer(Assignment->PrimaryLayer);
        Row.insert_or_assign("PrimarySerial", static_cast<int64_t>(Primary ? Primary->Serial : InvalidLayerSerial));
        toml::array Extras {};
        for (const WorkspaceLayerToken Extra : Assignment->AdditionalLayers)
        {
            if (const auto* ExtraEntry = FindLayer(Extra)) Extras.push_back(static_cast<int64_t>(ExtraEntry->Serial));
        }
        Row.insert_or_assign("AdditionalSerials", std::move(Extras));
        Row.insert_or_assign("WorkspaceOverride", FormatWorkspaceAccessMask(Assignment->WorkspaceOverrideMask));
        Row.insert_or_assign("RestrictToEnclosing", Assignment->RestrictToEnclosingLayer);
        Row.insert_or_assign("SurfelGiRequested", Assignment->SurfelGiRequested);
        Row.insert_or_assign("GlassSurface", Assignment->GlassSurface);
        InstanceArray.push_back(std::move(Row));
    }
    Root.insert_or_assign("Instances", std::move(InstanceArray));

    toml::array ReadingArray {};
    for (const auto& Reading : Readings)
    {
        toml::table Row {};
        Row.insert_or_assign("Workspace", std::string(QueryWorkspaceAccessTag(Reading.Workspace)));
        Row.insert_or_assign("ReadingRevision", static_cast<int64_t>(Reading.ReadingRevision));
        toml::array ActiveSerials {};
        for (const WorkspaceLayerToken Active : Reading.OrderedActiveLayers)
        {
            if (const auto* Entry = FindLayer(Active)) ActiveSerials.push_back(static_cast<int64_t>(Entry->Serial));
        }
        Row.insert_or_assign("ActiveSerials", std::move(ActiveSerials));
        ReadingArray.push_back(std::move(Row));
    }
    Root.insert_or_assign("WorkspaceReadings", std::move(ReadingArray));

    std::ostringstream Stream {};
    Stream << Root;
    return Stream.str();
}

bool WorkspaceLayerRegister::DeserializeFromToml(std::string_view TomlText, std::string& OutDiagnostic)
{
    OutDiagnostic.clear();
    toml::table Parsed {};
    try
    {
        Parsed = toml::parse(TomlText);
    }
    catch (const toml::parse_error& Failure)
    {
        OutDiagnostic = std::string("WorkspaceLayers TOML parse failed: ") + Failure.what();
        return false;
    }

    auto ParseInstanceId = [](const toml::array* Arr, InstanceToken& OutToken) -> bool
    {
        if (Arr == nullptr || Arr->size() != 3u) return false;
        OutToken.SlotIndex       = static_cast<uint32_t>((*Arr)[0u].value_or<int64_t>(-1));
        OutToken.Generation      = static_cast<uint16_t>((*Arr)[1u].value_or<int64_t>(0));
        OutToken.CategoryOrdinal = static_cast<uint16_t>((*Arr)[2u].value_or<int64_t>(0));
        return OutToken.QueryValid();
    };

    WorkspaceLayerRegister Fresh {};

    // 1. Layers (two passes so enclosing references may appear in any order)
    struct PendingLayerRow
    {
        uint64_t Serial          = 0ull;
        uint64_t EnclosingSerial = 0ull;
        WorkspaceLayerFolderEntry Entry {};
        std::vector<InstanceToken> PrimaryEntities {};
    };
    std::vector<PendingLayerRow> PendingLayers {};
    if (const toml::array* LayerArr = Parsed["Layers"].as_array())
    {
        std::unordered_set<uint64_t> SeenSerials {};
        for (const auto& TomlRow : *LayerArr)
        {
            const toml::table* Row = TomlRow.as_table();
            if (Row == nullptr) { OutDiagnostic = "Layers row is not a TOML section"; return false; }
            PendingLayerRow Pending {};
            Pending.Serial          = static_cast<uint64_t>((*Row)["Serial"].value_or<int64_t>(0));
            Pending.EnclosingSerial = static_cast<uint64_t>((*Row)["EnclosingSerial"].value_or<int64_t>(0));
            if (Pending.Serial == InvalidLayerSerial || !SeenSerials.insert(Pending.Serial).second)
            {
                OutDiagnostic = "Duplicate or zero layer Serial";
                return false;
            }
            Pending.Entry.Serial            = Pending.Serial;
            Pending.Entry.Title             = (*Row)["Title"].value_or<std::string>("Layer");
            bool Recognized                 = true;
            Pending.Entry.AccessMask        = ParseWorkspaceAccessMask((*Row)["Workspaces"].value_or<std::string>("scene"), Recognized) |
                                              ToWorkspaceMask(WorkspaceAccessBit::Scene);
            if (!Recognized) { OutDiagnostic = "Unknown workspace key in layer " + Pending.Entry.Title; return false; }
            Pending.Entry.VisibilityEnabled = (*Row)["VisibilityEnabled"].value_or<bool>(true);
            Pending.Entry.Locked            = (*Row)["Locked"].value_or<bool>(false);
            if (const toml::array* Tint = (*Row)["TintRgba"].as_array(); Tint != nullptr && Tint->size() == 4u)
            {
                for (std::size_t C = 0u; C < 4u; ++C) Pending.Entry.TintRgba[C] = static_cast<uint8_t>((*Tint)[C].value_or<int64_t>(0));
            }
            if (const toml::array* Ents = (*Row)["PrimaryEntities"].as_array())
            {
                for (const auto& IdNode : *Ents)
                {
                    InstanceToken Tok {};
                    if (!ParseInstanceId(IdNode.as_array(), Tok)) { OutDiagnostic = "Invalid PrimaryEntities token"; return false; }
                    Pending.PrimaryEntities.push_back(Tok);
                }
            }
            PendingLayers.push_back(std::move(Pending));
        }
    }

    Fresh.LayerSlots.resize(PendingLayers.size());
    Fresh.ActiveLayerCount = static_cast<uint32_t>(PendingLayers.size());
    for (std::size_t I = 0u; I < PendingLayers.size(); ++I)
    {
        const uint32_t Slot = static_cast<uint32_t>(I);
        Fresh.LayerSlots[Slot].Generation = 1u;
        Fresh.LayerSlots[Slot].Occupied   = true;
        Fresh.LayerSlots[Slot].Entry      = std::move(PendingLayers[I].Entry);
        Fresh.LayerSlots[Slot].Entry.Token = WorkspaceLayerToken{ Slot, 1u, 0u };
    }
    for (std::size_t I = 0u; I < PendingLayers.size(); ++I)
    {
        const uint64_t EncSerial = PendingLayers[I].EnclosingSerial;
        const uint32_t Slot = static_cast<uint32_t>(I);
        if (EncSerial != InvalidLayerSerial)
        {
            const WorkspaceLayerToken Enc = Fresh.FindLayerBySerial(EncSerial);
            if (!Enc.QueryValid() || Enc.SlotIndex == Slot)
            {
                OutDiagnostic = "Dangling or self enclosing layer serial " + std::to_string(EncSerial);
                return false;
            }
            Fresh.LayerSlots[Slot].Entry.EnclosingLayer = Enc;
            Fresh.NestedLayerOrder[Enc.SlotIndex].push_back(Slot);
        }
        else
        {
            Fresh.RootLayerOrder.push_back(Slot);
        }
        if (!PendingLayers[I].PrimaryEntities.empty())
        {
            Fresh.LayerInstanceOrder[Slot] = std::move(PendingLayers[I].PrimaryEntities);
        }
    }
    for (const auto& Slot : Fresh.LayerSlots)
    {
        if (Slot.Occupied)
        {
            // Cycle detection
            WorkspaceLayerToken Cursor = Slot.Entry.EnclosingLayer;
            for (std::size_t Guard = 0u; Guard <= PendingLayers.size() && Cursor.QueryValid(); ++Guard)
            {
                if (Cursor == Slot.Entry.Token) { OutDiagnostic = "Cycle detected in layer enclosure"; return false; }
                Cursor = Fresh.LayerSlots[Cursor.SlotIndex].Entry.EnclosingLayer;
            }
        }
    }

    // 2. Instances
    std::unordered_set<uint32_t> SeenInstanceSlots {};
    if (const toml::array* InstanceArr = Parsed["Instances"].as_array())
    {
        for (const auto& TomlRow : *InstanceArr)
        {
            const toml::table* Row = TomlRow.as_table();
            if (Row == nullptr) { OutDiagnostic = "Instances row is not a TOML section"; return false; }
            InstanceLayerAssignment Assignment {};
            if (!ParseInstanceId((*Row)["Instance"].as_array(), Assignment.Instance) ||
                !SeenInstanceSlots.insert(Assignment.Instance.SlotIndex).second)
            {
                OutDiagnostic = "Invalid or duplicate Instance token";
                return false;
            }
            const uint64_t PrimarySerial = static_cast<uint64_t>((*Row)["PrimarySerial"].value_or<int64_t>(0));
            if (PrimarySerial != InvalidLayerSerial)
            {
                Assignment.PrimaryLayer = Fresh.FindLayerBySerial(PrimarySerial);
                if (!Assignment.PrimaryLayer.QueryValid()) { OutDiagnostic = "Dangling PrimarySerial"; return false; }
            }
            if (const toml::array* Extras = (*Row)["AdditionalSerials"].as_array())
            {
                for (const auto& SerNode : *Extras)
                {
                    const WorkspaceLayerToken Extra = Fresh.FindLayerBySerial(static_cast<uint64_t>(SerNode.value_or<int64_t>(0)));
                    if (!Extra.QueryValid()) { OutDiagnostic = "Dangling AdditionalSerials"; return false; }
                    Assignment.AdditionalLayers.push_back(Extra);
                }
            }
            bool Recognized = true;
            Assignment.WorkspaceOverrideMask = ParseWorkspaceAccessMask(
                (*Row)["WorkspaceOverride"].value_or<std::string>("none"), Recognized) & ~ToWorkspaceMask(WorkspaceAccessBit::Scene);
            if (!Recognized) { OutDiagnostic = "Unknown workspace key in WorkspaceOverride"; return false; }
            Assignment.RestrictToEnclosingLayer = (*Row)["RestrictToEnclosing"].value_or<bool>(false);
            Assignment.SurfelGiRequested        = (*Row)["SurfelGiRequested"].value_or<bool>(true);
            Assignment.GlassSurface             = (*Row)["GlassSurface"].value_or<bool>(false);
            Fresh.InstanceOrder.push_back(Assignment.Instance);
            Fresh.AssignmentBySlot[Assignment.Instance.SlotIndex] = std::move(Assignment);
        }
    }
    // Rebuild primary instance lists from authoritative Instance rows across ALL occupied layer slots.
    for (uint32_t Slot = 0u; Slot < Fresh.LayerSlots.size(); ++Slot)
    {
        if (!Fresh.LayerSlots[Slot].Occupied) continue;
        auto& List = Fresh.LayerInstanceOrder[Slot];
        std::erase_if(List, [&](InstanceToken Instance)
        {
            const auto It = Fresh.AssignmentBySlot.find(Instance.SlotIndex);
            return It == Fresh.AssignmentBySlot.end() || It->second.PrimaryLayer.SlotIndex != Slot;
        });
        for (const InstanceToken Instance : Fresh.InstanceOrder)
        {
            const auto& Asgn = Fresh.AssignmentBySlot[Instance.SlotIndex];
            if (Asgn.PrimaryLayer.SlotIndex == Slot && std::find(List.begin(), List.end(), Instance) == List.end())
            {
                List.push_back(Instance);
            }
        }
        if (List.empty()) Fresh.LayerInstanceOrder.erase(Slot);
    }

    // 3. Workspace readings
    if (const toml::array* ReadingArr = Parsed["WorkspaceReadings"].as_array())
    {
        for (const auto& TomlRow : *ReadingArr)
        {
            const toml::table* Row = TomlRow.as_table();
            if (Row == nullptr) continue;
            bool Recognized = true;
            const uint32_t BitMask = ParseWorkspaceAccessMask((*Row)["Workspace"].value_or<std::string>("scene"), Recognized);
            if (!Recognized || BitMask == 0u || (BitMask & (BitMask - 1u)) != 0u)
            {
                OutDiagnostic = "Invalid WorkspaceReadings workspace key";
                return false;
            }
            auto& Reading = Fresh.Readings[WorkspaceOrdinal(static_cast<WorkspaceAccessBit>(BitMask))];
            Reading.ReadingRevision = static_cast<uint64_t>((*Row)["ReadingRevision"].value_or<int64_t>(0));
            if (const toml::array* Active = (*Row)["ActiveSerials"].as_array())
            {
                for (const auto& SerNode : *Active)
                {
                    const WorkspaceLayerToken Tok = Fresh.FindLayerBySerial(static_cast<uint64_t>(SerNode.value_or<int64_t>(0)));
                    if (!Tok.QueryValid()) { OutDiagnostic = "Dangling ActiveSerials"; return false; }
                    Reading.OrderedActiveLayers.push_back(Tok);
                }
            }
        }
    }

    Fresh.NextLayerSerial  = static_cast<uint64_t>(Parsed["NextLayerSerial"].value_or<int64_t>(1));
    for (const auto& Slot : Fresh.LayerSlots) Fresh.NextLayerSerial = std::max(Fresh.NextLayerSerial, Slot.Entry.Serial + 1u);
    Fresh.DocumentRevision = static_cast<uint64_t>(Parsed["DocumentRevision"].value_or<int64_t>(0));

    *this = std::move(Fresh);
    return true;
}

} // namespace Frontier::World
