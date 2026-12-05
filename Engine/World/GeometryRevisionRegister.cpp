/*============================================================================================================================================
                                                    GEOMETRYREVISIONREGISTER.CPP
============================================================================================================================================*/
// 🧩 Implementation of generation-checked geometry slots, monotonic content revisions & timeline-deferred retirement.

#include "Engine/World/GeometryRevisionRegister.h"

#include <algorithm>

namespace Frontier::World
{

namespace
{

[[nodiscard]] constexpr uint64_t MixWord64(uint64_t Seed, uint64_t Word) noexcept
{
    Seed ^= Word + 0x9E3779B97F4A7C15ull + (Seed << 6u) + (Seed >> 2u);
    return Seed;
}

} // namespace

std::size_t SurfelForestLookupKeyHash::operator()(const SurfelForestLookupKey& Key) const noexcept
{
    uint64_t H = 14695981039346656037ull;
    H = MixWord64(H, Key.StableGeometryId);
    H = MixWord64(H, Key.GeometryContentRevision);
    H = MixWord64(H, (static_cast<uint64_t>(Key.QuantizedSpacingMicrons) << 32u) | Key.DefaultMaterialOrdinal);
    return static_cast<std::size_t>(H ^ (H >> 32u));
}

GeometryInstanceToken GeometryRevisionRegister::RegisterGeometry(
    InstanceToken OwnerInstance,
    std::size_t   InitialPayloadBytes,
    uint64_t      InitialVertexHash64,
    uint64_t      InitialStableId)
{
    if (!OwnerInstance.QueryValid()) return {};
    if (const auto It = SlotByInstance.find(OwnerInstance.SlotIndex);
        It != SlotByInstance.end() && It->second < Slots.size() && Slots[It->second].Occupied &&
        Slots[It->second].Entry.OwnerInstance == OwnerInstance)
    {
        return Slots[It->second].Entry.Token;
    }

    uint32_t Chosen = 0u;
    if (!FreeSlots.empty())
    {
        Chosen = FreeSlots.back();
        FreeSlots.pop_back();
    }
    else
    {
        Chosen = static_cast<uint32_t>(Slots.size());
        Slots.emplace_back();
    }

    auto& Storage = Slots[Chosen];
    Storage.Generation = (Storage.Generation == 0xFFFFFFFFu) ? 1u : Storage.Generation + 1u;
    Storage.Occupied   = true;
    Storage.Entry      = {};
    Storage.Entry.Token                   = GeometryInstanceToken{ Chosen, Storage.Generation };
    Storage.Entry.OwnerInstance           = OwnerInstance;
    Storage.Entry.StableGeometryId        = (InitialStableId != InvalidStableGeometryId) ? InitialStableId : NextStableId;
    NextStableId                          = std::max(NextStableId, Storage.Entry.StableGeometryId + 1u);
    Storage.Entry.VertexContentHash64     = InitialVertexHash64;
    Storage.Entry.ResidentPayloadBytes    = InitialPayloadBytes;

    SlotByInstance[OwnerInstance.SlotIndex] = Chosen;
    TotalResidentBytes += InitialPayloadBytes;
    ++ActiveCount;
    ++PositionRevision;
    ++RadianceRevision;
    return Storage.Entry.Token;
}

bool GeometryRevisionRegister::UnregisterGeometry(
    GeometryInstanceToken Token, uint64_t SafeTimelineTick, std::function<void()> ReleaseCallback)
{
    if (Find(Token) == nullptr) return false;
    auto& Storage = Slots[Token.SlotIndex];
    const std::size_t OldBytes = Storage.Entry.ResidentPayloadBytes;
    TotalResidentBytes -= std::min(TotalResidentBytes, OldBytes);

    if (OldBytes > 0u || ReleaseCallback)
    {
        RetiredQueue.push_back(RetiredGeometryPayload{
            Storage.Entry.StableGeometryId, Storage.Entry.GeometryContentRevision,
            SafeTimelineTick, OldBytes, std::move(ReleaseCallback) });
        RetiredBytes += OldBytes;
    }

    SlotByInstance.erase(Storage.Entry.OwnerInstance.SlotIndex);
    Storage.Occupied = false;
    Storage.Entry    = {};
    FreeSlots.push_back(Token.SlotIndex);
    --ActiveCount;
    ++PositionRevision;
    ++RadianceRevision;
    return true;
}

bool GeometryRevisionRegister::PublishGeometryEdit(
    GeometryInstanceToken Token,
    std::size_t         NewResidentPayloadBytes,
    uint64_t            NewVertexHash64,
    uint64_t            SafeTimelineTick,
    std::function<void()> RetirePreviousPayload)
{
    if (Find(Token) == nullptr) return false;
    auto& Entry = Slots[Token.SlotIndex].Entry;
    const std::size_t OldBytes = Entry.ResidentPayloadBytes;

    if (OldBytes > 0u || RetirePreviousPayload)
    {
        RetiredQueue.push_back(RetiredGeometryPayload{
            Entry.StableGeometryId, Entry.GeometryContentRevision,
            SafeTimelineTick, OldBytes, std::move(RetirePreviousPayload) });
        RetiredBytes += OldBytes;
    }

    TotalResidentBytes -= std::min(TotalResidentBytes, OldBytes);
    TotalResidentBytes += NewResidentPayloadBytes;

    ++Entry.GeometryContentRevision;
    Entry.VertexContentHash64  = NewVertexHash64;
    Entry.ResidentPayloadBytes = NewResidentPayloadBytes;
    Entry.RequireGpuUpload     = true;
    Entry.PendingSurfelReseed  = true;
    Entry.PendingSurfelRadiance = true;
    ++PositionRevision;
    ++RadianceRevision;
    return true;
}

bool GeometryRevisionRegister::PublishUvEdit(GeometryInstanceToken Token) noexcept
{
    if (Find(Token) == nullptr) return false;
    auto& Entry = Slots[Token.SlotIndex].Entry;
    ++Entry.UvRevision;
    Entry.RequireGpuUpload      = true;
    Entry.PendingSurfelRadiance = true;
    ++RadianceRevision;
    return true;
}

bool GeometryRevisionRegister::PublishSurfaceTextureEdit(GeometryInstanceToken Token) noexcept
{
    if (Find(Token) == nullptr) return false;
    auto& Entry = Slots[Token.SlotIndex].Entry;
    ++Entry.SurfaceTextureRevision;
    Entry.PendingSurfelRadiance = true;
    ++RadianceRevision;
    return true;
}

bool GeometryRevisionRegister::AcknowledgeGpuUpload(GeometryInstanceToken Token) noexcept
{
    if (Find(Token) == nullptr) return false;
    Slots[Token.SlotIndex].Entry.RequireGpuUpload = false;
    return true;
}

bool GeometryRevisionRegister::AcknowledgeSurfelSync(
    GeometryInstanceToken Token, uint64_t SyncedGeometryRevision, uint64_t SyncedTextureRevision) noexcept
{
    if (Find(Token) == nullptr) return false;
    auto& Entry = Slots[Token.SlotIndex].Entry;
    if (Entry.GeometryContentRevision == SyncedGeometryRevision) Entry.PendingSurfelReseed = false;
    if (Entry.SurfaceTextureRevision == SyncedTextureRevision)   Entry.PendingSurfelRadiance = false;
    return true;
}

uint32_t GeometryRevisionRegister::AdvanceTimeline(uint64_t CompletedTimelineTick)
{
    uint32_t Released = 0u;
    while (!RetiredQueue.empty() && RetiredQueue.front().RetireTimelineTick <= CompletedTimelineTick)
    {
        RetiredGeometryPayload& Front = RetiredQueue.front();
        RetiredBytes -= std::min(RetiredBytes, Front.PayloadBytes);
        if (Front.ReleaseCallback) Front.ReleaseCallback();
        RetiredQueue.pop_front();
        ++Released;
    }
    return Released;
}

uint32_t GeometryRevisionRegister::DrainAllRetired()
{
    uint32_t Released = 0u;
    while (!RetiredQueue.empty())
    {
        RetiredGeometryPayload& Front = RetiredQueue.front();
        RetiredBytes -= std::min(RetiredBytes, Front.PayloadBytes);
        if (Front.ReleaseCallback) Front.ReleaseCallback();
        RetiredQueue.pop_front();
        ++Released;
    }
    RetiredBytes = 0u;
    return Released;
}

const GeometryRevisionEntry* GeometryRevisionRegister::Find(GeometryInstanceToken Token) const noexcept
{
    if (!Token.QueryValid() || Token.SlotIndex >= Slots.size()) return nullptr;
    const auto& Storage = Slots[Token.SlotIndex];
    return (Storage.Occupied && Storage.Generation == Token.Generation) ? &Storage.Entry : nullptr;
}

GeometryInstanceToken GeometryRevisionRegister::FindByInstance(InstanceToken OwnerInstance) const noexcept
{
    if (!OwnerInstance.QueryValid()) return {};
    const auto It = SlotByInstance.find(OwnerInstance.SlotIndex);
    if (It == SlotByInstance.end() || It->second >= Slots.size()) return {};
    const auto& Storage = Slots[It->second];
    return (Storage.Occupied && Storage.Entry.OwnerInstance == OwnerInstance) ? Storage.Entry.Token : GeometryInstanceToken{};
}

SurfelForestLookupKey GeometryRevisionRegister::ConstructSurfelKey(
    GeometryInstanceToken Token, uint32_t QuantizedSpacingMicrons, uint32_t DefaultMaterialOrdinal) const noexcept
{
    const auto* Entry = Find(Token);
    if (Entry == nullptr) return {};
    return SurfelForestLookupKey{ Entry->StableGeometryId, Entry->GeometryContentRevision,
                                  QuantizedSpacingMicrons, DefaultMaterialOrdinal };
}

uint64_t GeometryRevisionRegister::ComputeSurfelPositionSignature() const noexcept
{
    uint64_t H = MixWord64(14695981039346656037ull, PositionRevision);
    for (const auto& Slot : Slots)
    {
        if (!Slot.Occupied) continue;
        H = MixWord64(H, Slot.Entry.StableGeometryId);
        H = MixWord64(H, Slot.Entry.GeometryContentRevision);
    }
    return H;
}

uint64_t GeometryRevisionRegister::ComputeSurfelRadianceSignature() const noexcept
{
    uint64_t H = MixWord64(14695981039346656037ull, RadianceRevision);
    for (const auto& Slot : Slots)
    {
        if (!Slot.Occupied) continue;
        H = MixWord64(H, Slot.Entry.StableGeometryId);
        H = MixWord64(H, Slot.Entry.SurfaceTextureRevision);
        H = MixWord64(H, Slot.Entry.UvRevision);
    }
    return H;
}

} // namespace Frontier::World
