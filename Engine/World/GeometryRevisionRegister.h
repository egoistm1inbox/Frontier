/*============================================================================================================================================
                                                     GEOMETRYREVISIONREGISTER.H
============================================================================================================================================*/
// 🧩 Generation-checked geometry instance slots with monotonic StableGeometryId + GeometryContentRevision / UvRevision /
//    SurfaceTextureRevision, pointer-free Surfel forest lookup keys & timeline-deferred payload retirement (Phase 0 U1).

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/World/InstanceToken.h"

#include <cstddef>
#include <cstdint>
#include <deque>
#include <functional>
#include <limits>
#include <unordered_map>
#include <vector>

namespace Frontier::World
{

inline constexpr uint32_t InvalidGeometrySlot     = std::numeric_limits<uint32_t>::max();
inline constexpr uint64_t InvalidStableGeometryId = 0ull;

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct GeometryInstanceToken
{
    uint32_t SlotIndex  = InvalidGeometrySlot; // [idx] - Slot inside GeometryRevisionRegister
    uint32_t Generation = 0u;                  // [ver] - Non-zero slot generation (immune to slot recycling)

    [[nodiscard]] constexpr bool QueryValid() const noexcept
    {
        return SlotIndex != InvalidGeometrySlot && Generation != 0u;
    }
    [[nodiscard]] constexpr bool operator==(const GeometryInstanceToken&) const noexcept = default;
};

static_assert(sizeof(GeometryInstanceToken) == 8u, "GeometryInstanceToken must remain 8 bytes.");

// Pointer-free key replacing raw `const ClusterPyramid*` in Surfel forest lookup & TopoSig.
struct SurfelForestLookupKey
{
    uint64_t StableGeometryId         = InvalidStableGeometryId; // [id]   - Never reused across slot recycling
    uint64_t GeometryContentRevision  = 0ull;                    // [ver]  - Bumped on ANY vertex/positions/faces/B-rep edit
    uint32_t QuantizedSpacingMicrons  = 0u;                      // [um]   - Quantized finest surfel spacing
    uint32_t DefaultMaterialOrdinal   = 0u;                      // [idx]  - Fallback scalar material slot

    [[nodiscard]] constexpr bool operator==(const SurfelForestLookupKey&) const noexcept = default;
};

struct SurfelForestLookupKeyHash
{
    [[nodiscard]] std::size_t operator()(const SurfelForestLookupKey& Key) const noexcept;
};

struct GeometryRevisionEntry
{
    GeometryInstanceToken Token                   {};      // [id]   - Generation-checked geometry slot idinstance
    InstanceToken       OwnerInstance           {};      // [id]   - World instance owning this surface geometry
    uint64_t            StableGeometryId        = 0ull;  // [id]   - Persistent monotonic geometry idinstance
    uint64_t            GeometryContentRevision = 1ull;  // [ver]  - Vertex / positions/faces / B-rep revision (surfel reseed)
    uint64_t            UvRevision              = 1ull;  // [ver]  - Parameterized UV seam/unwrap revision
    uint64_t            SurfaceTextureRevision  = 1ull;  // [ver]  - Paint / dynamic material radiance revision (no reseed)
    uint64_t            VertexContentHash64     = 0ull;  // [hash] - Optional content fingerprint of positions/faces
    std::size_t         ResidentPayloadBytes    = 0u;    // [B]    - Live payload byte estimate owned by this slot
    bool                RequireGpuUpload        = true;  // [-]    - Pending cluster pyramid / vertex upload
    bool                PendingSurfelReseed     = true;  // [-]    - Geometry positions changed since last surfel sync
    bool                PendingSurfelRadiance   = true;  // [-]    - Material/texture changed; irradiance refresh only
};

struct RetiredGeometryPayload
{
    uint64_t                  StableGeometryId        = 0ull;
    uint64_t                  RetiredContentRevision  = 0ull;
    uint64_t                  RetireTimelineTick      = 0ull;
    std::size_t               PayloadBytes            = 0u;
    std::function<void()>     ReleaseCallback         {};
};

//------------------------------------------------------------------------------------------------------------------------
//                                                    REGISTER PROTOTYPE
//------------------------------------------------------------------------------------------------------------------------

class GeometryRevisionRegister
{
public:
    GeometryRevisionRegister() noexcept = default;

    GeometryInstanceToken RegisterGeometry(
        InstanceToken       OwnerInstance,
        std::size_t         InitialPayloadBytes   = 0u,
        uint64_t            InitialVertexHash64   = 0ull,
        uint64_t            InitialStableId       = InvalidStableGeometryId);

    bool UnregisterGeometry(
        GeometryInstanceToken Token,
        uint64_t            SafeTimelineTick,
        std::function<void()> ReleaseCallback = {});

    // Same-count vertex moves, B-rep extrudes & primitive shape rebuilds all route here.
    bool PublishGeometryEdit(
        GeometryInstanceToken Token,
        std::size_t         NewResidentPayloadBytes,
        uint64_t            NewVertexHash64,
        uint64_t            SafeTimelineTick,
        std::function<void()> RetirePreviousPayload = {});

    bool PublishUvEdit(GeometryInstanceToken Token) noexcept;
    bool PublishSurfaceTextureEdit(GeometryInstanceToken Token) noexcept;
    bool AcknowledgeGpuUpload(GeometryInstanceToken Token) noexcept;
    bool AcknowledgeSurfelSync(GeometryInstanceToken Token, uint64_t SyncedGeometryRevision, uint64_t SyncedTextureRevision) noexcept;

    // Releases every retired payload whose RetireTimelineTick <= CompletedTimelineTick. Returns released count.
    uint32_t AdvanceTimeline(uint64_t CompletedTimelineTick);
    uint32_t DrainAllRetired();

    [[nodiscard]] const GeometryRevisionEntry* Find(GeometryInstanceToken Token) const noexcept;
    [[nodiscard]] GeometryInstanceToken          FindByInstance(InstanceToken OwnerInstance) const noexcept;
    [[nodiscard]] SurfelForestLookupKey        ConstructSurfelKey(
        GeometryInstanceToken Token, uint32_t QuantizedSpacingMicrons, uint32_t DefaultMaterialOrdinal) const noexcept;
    [[nodiscard]] uint64_t                     ComputeSurfelPositionSignature() const noexcept;
    [[nodiscard]] uint64_t                     ComputeSurfelRadianceSignature() const noexcept;

    [[nodiscard]] uint32_t    QueryActiveCount() const noexcept { return ActiveCount; }
    [[nodiscard]] uint32_t    QueryPendingRetireCount() const noexcept { return static_cast<uint32_t>(RetiredQueue.size()); }
    [[nodiscard]] std::size_t QueryRetiredBytes() const noexcept { return RetiredBytes; }
    [[nodiscard]] std::size_t QueryTotalResidentBytes() const noexcept { return TotalResidentBytes; }

private:
    struct GeometrySlotEntry
    {
        uint32_t               Generation = 0u;
        bool                   Occupied   = false;
        GeometryRevisionEntry  Entry      {};
    };

    std::vector<GeometrySlotEntry>          Slots            {};
    std::vector<uint32_t>                     FreeSlots        {};
    std::unordered_map<uint32_t, uint32_t>    SlotByInstance   {}; // [key: InstanceToken.SlotIndex] -> geometry SlotIndex
    std::deque<RetiredGeometryPayload>        RetiredQueue     {};
    uint64_t                                  NextStableId     = 1ull;
    uint64_t                                  PositionRevision = 0ull;
    uint64_t                                  RadianceRevision = 0ull;
    std::size_t                               TotalResidentBytes = 0u;
    std::size_t                               RetiredBytes       = 0u;
    uint32_t                                  ActiveCount        = 0u;
};

} // namespace Frontier::World
