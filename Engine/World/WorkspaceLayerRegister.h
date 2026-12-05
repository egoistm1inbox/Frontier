/*============================================================================================================================================
                                                      WORKSPACELAYERREGISTER.H
============================================================================================================================================*/
// 🧩 Scene instance Workspace Layer folders, workspace access masks, active-layer-only authoring readings, SurfelGiEnabled
//    per-instance policy, undoable layer commands & TOML round-trip codec (Phase 0 U1).

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/World/InstanceToken.h"

#include <array>
#include <cstdint>
#include <deque>
#include <limits>
#include <span>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

namespace Frontier::World
{

//------------------------------------------------------------------------------------------------------------------------
//                                                       CONSTANTS
//------------------------------------------------------------------------------------------------------------------------

inline constexpr uint32_t InvalidLayerSlot       = std::numeric_limits<uint32_t>::max();
inline constexpr uint64_t InvalidLayerSerial     = 0ull;
inline constexpr uint32_t MaxLayerUndoCheckpoints = 64u;

//------------------------------------------------------------------------------------------------------------------------
//                                                      ENUMERATIONS
//------------------------------------------------------------------------------------------------------------------------

enum class WorkspaceAccessBit : uint32_t
{
    None      = 0u,
    Scene     = 1u << 0u, // [-] - Unfiltered world workspace (all instances + Unassigned)
    Sketcher  = 1u << 1u, // [-] - Parametric B-rep CAD (MatCap default, PBR toggle)
    Uv        = 1u << 2u, // [-] - UV unwrap / pack (MatCap default + on-demand 2D sheet)
    Paint     = 1u << 3u, // [-] - Texture Paint (OpenPBR Direct default)
    Material  = 1u << 4u, // [-] - Dynamic / OpenPBR Material authoring
    Bake      = 1u << 5u, // [-] - High-to-low GPU surface & volume baking
    Fracture  = 1u << 6u, // [-] - Voronoi / engineering fracture
    Component = 1u << 7u, // [-] - ComponentSpace class authoring
    All       = 0xFFu
};

[[nodiscard]] constexpr uint32_t ToWorkspaceMask(WorkspaceAccessBit Bit) noexcept
{
    return static_cast<uint32_t>(Bit);
}

[[nodiscard]] constexpr bool QueryWorkspaceVisibilityFiltered(WorkspaceAccessBit Workspace) noexcept
{
    return Workspace != WorkspaceAccessBit::Scene;
}

[[nodiscard]] constexpr std::array<WorkspaceAccessBit, 8u> QueryAllWorkspaces() noexcept
{
    return {
        WorkspaceAccessBit::Scene, WorkspaceAccessBit::Sketcher, WorkspaceAccessBit::Uv,     WorkspaceAccessBit::Paint,
        WorkspaceAccessBit::Material, WorkspaceAccessBit::Bake, WorkspaceAccessBit::Fracture, WorkspaceAccessBit::Component,
    };
}

enum class LayerDropPlacement : int8_t
{
    Before = -1,
    Inside = 0,
    After  = 1,
};

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct WorkspaceLayerToken
{
    uint32_t SlotIndex  = InvalidLayerSlot; // [idx] - Slot inside WorkspaceLayerRegister
    uint16_t Generation = 0u;               // [ver] - Non-zero slot generation
    uint16_t Reserved   = 0u;               // [-]   - Alignment padding (always zero)

    [[nodiscard]] constexpr bool QueryValid() const noexcept
    {
        return SlotIndex != InvalidLayerSlot && Generation != 0u;
    }
    [[nodiscard]] constexpr bool operator==(const WorkspaceLayerToken&) const noexcept = default;
};

static_assert(sizeof(WorkspaceLayerToken) == 8u, "WorkspaceLayerToken must remain 8 bytes.");

struct WorkspaceLayerFolderEntry
{
    WorkspaceLayerToken Token           {};                            // [id]   - Generation-checked layer idinstance
    uint64_t            Serial          = InvalidLayerSerial;          // [id]   - Persistent serialized layer idinstance
    WorkspaceLayerToken EnclosingLayer  {};                            // [id]   - Enclosing layer folder (invalid = root)
    std::string         Title           {};                            // [-]    - Outliner display name
    std::array<uint8_t, 4u> TintRgba    { 126u, 178u, 146u, 255u };    // [rgba] - Folder accent colour
    uint32_t            AccessMask      = ToWorkspaceMask(WorkspaceAccessBit::Scene); // [mask] - WorkspaceAccessBit mask
    bool                VisibilityEnabled = true;                      // [-]    - Authored layer visibility
    bool                Locked          = false;                       // [-]    - Blocks instance edits & layer structural edits
};

struct WorkspaceLayerVisibleRow
{
    WorkspaceLayerToken Token      {}; // [id]    - Layer row in deterministic display order
    uint32_t            DepthLevel = 0u; // [count] - Nesting depth (0 = root layer)
};

struct InstanceLayerAssignment
{
    InstanceToken                        Instance               {};      // [id]   - World geometry instance
    WorkspaceLayerToken                  PrimaryLayer         {};      // [id]   - Primary layer (invalid = Unassigned)
    std::vector<WorkspaceLayerToken>     AdditionalLayers     {};      // [ids]  - Alt-drop secondary layer secondary layer links
    uint32_t                             WorkspaceOverrideMask = 0u;   // [mask] - Per-instance workspace access adjustment
    bool                                 RestrictToEnclosingLayer = false; // [-] - Intersect override with enclosing layer mask
    bool                                 SurfelGiRequested    = true;  // [-]    - Geometry Inspector Enable Surfel GI request
    bool                                 GlassSurface         = false; // [-]    - Transparent glass never seeds surfels

    [[nodiscard]] constexpr bool QuerySurfelGiEnabled() const noexcept
    {
        return SurfelGiRequested && !GlassSurface;
    }
};

struct WorkspaceLayerReading
{
    WorkspaceAccessBit                 Workspace           = WorkspaceAccessBit::Scene; // [-]   - Owning workspace
    std::vector<WorkspaceLayerToken>   OrderedActiveLayers {};                           // [ids] - [0] = primary active layer
    uint64_t                           ReadingRevision     = 0ull;                       // [ver] - Bumped on active-layer change

    [[nodiscard]] constexpr bool QueryVisibilityFiltered() const noexcept
    {
        return QueryWorkspaceVisibilityFiltered(Workspace);
    }
};

struct WorkspaceLayerDocumentCheckpoint
{
    // Layers serialized in deterministic display order (DFS); LayerInstanceLists[i] matches Layers[i].Token.SlotIndex.
    std::vector<WorkspaceLayerFolderEntry>     Layers            {};
    std::vector<std::vector<InstanceToken>>    LayerInstanceLists  {};
    std::vector<InstanceToken>                 InstanceOrder       {};
    std::vector<InstanceLayerAssignment>         Assignments       {};
    uint64_t                                   NextLayerSerial   = 1ull;
    uint64_t                                   DocumentRevision  = 0ull;
    std::string                                Label             {};
};

//------------------------------------------------------------------------------------------------------------------------
//                                                  FUNCTION PROTOTYPES
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] std::string_view QueryWorkspaceAccessTag(WorkspaceAccessBit Workspace) noexcept;
[[nodiscard]] std::string      FormatWorkspaceAccessMask(uint32_t Mask);
[[nodiscard]] uint32_t         ParseWorkspaceAccessMask(std::string_view Text, bool& OutRecognized) noexcept;

class WorkspaceLayerRegister
{
public:
    WorkspaceLayerRegister() noexcept;

    // ---- Layer folder commands (each records one undo checkpoint) -----------------------------------------
    WorkspaceLayerToken ConstructLayer(
        std::string_view         Title,
        uint32_t                 AccessMask     = ToWorkspaceMask(WorkspaceAccessBit::Scene),
        WorkspaceLayerToken      EnclosingLayer = {},
        std::array<uint8_t, 4u>  TintRgba       = { 126u, 178u, 146u, 255u });
    bool DeleteLayer(WorkspaceLayerToken Layer, bool DeleteOwnedEntities = false, bool OverrideLock = false) noexcept;
    bool RenameLayer(WorkspaceLayerToken Layer, std::string_view NextTitle);
    bool AssignLayerTint(WorkspaceLayerToken Layer, std::array<uint8_t, 4u> TintRgba);
    bool AssignLayerWorkspaces(WorkspaceLayerToken Layer, uint32_t AccessMask, bool ApplyToNested = true);
    bool AssignLayerVisibility(WorkspaceLayerToken Layer, bool Visible);
    bool AssignLayerLock(WorkspaceLayerToken Layer, bool Locked, bool ApplyToNested = true);
    bool RepositionLayer(WorkspaceLayerToken Moving, WorkspaceLayerToken Target, LayerDropPlacement Placement);

    // ---- Instance registration, secondary layer link & Surfel GI policy (each records one undo checkpoint) ------------
    bool RegisterInstance(InstanceToken Instance, bool SurfelGiRequested = true, bool GlassSurface = false);
    bool UnregisterInstance(InstanceToken Instance);
    bool AssignEntitiesToLayer(
        std::span<const InstanceToken> Instances,
        WorkspaceLayerToken            TargetLayer,
        LayerDropPlacement             Placement         = LayerDropPlacement::Inside,
        InstanceToken                  AnchorInstance      = {},
        bool                           AddSecondaryLayer     = false);
    bool AssignInstanceWorkspaceOverride(InstanceToken Instance, uint32_t OverrideMask, bool RestrictToEnclosing);
    bool AssignSurfelGiRequested(std::span<const InstanceToken> Instances, bool EnableSurfelGi);
    bool AssignSurfelGiForLayer(WorkspaceLayerToken Layer, bool EnableSurfelGi, bool ApplyToNested = true);
    bool AssignInstanceGlassSurface(InstanceToken Instance, bool GlassSurface);

    // ---- Per-workspace active-layer readings (session reading; non-undo, bumps ReadingRevision) ------------
    bool AssignSoleActiveLayer(WorkspaceAccessBit Workspace, WorkspaceLayerToken Layer) noexcept;
    bool ToggleSecondaryActiveLayer(WorkspaceAccessBit Workspace, WorkspaceLayerToken Layer) noexcept;
    bool AutoActivateFromSceneSelection(WorkspaceAccessBit Workspace, std::span<const InstanceToken> SceneSelection) noexcept;
    void ClearReadingHistory() noexcept;

    // ---- Undo / Redo --------------------------------------------------------------------------------------
    [[nodiscard]] bool ApplyUndo() noexcept;
    [[nodiscard]] bool ApplyRedo() noexcept;
    [[nodiscard]] uint32_t QueryUndoCount() const noexcept { return static_cast<uint32_t>(UndoCheckpoints.size()); }
    [[nodiscard]] uint32_t QueryRedoCount() const noexcept { return static_cast<uint32_t>(RedoCheckpoints.size()); }

    // ---- Queries ------------------------------------------------------------------------------------------
    [[nodiscard]] const WorkspaceLayerFolderEntry* FindLayer(WorkspaceLayerToken Layer) const noexcept;
    [[nodiscard]] const InstanceLayerAssignment*     FindAssignment(InstanceToken Instance) const noexcept;
    [[nodiscard]] WorkspaceLayerReading            QueryReading(WorkspaceAccessBit Workspace) const noexcept;
    [[nodiscard]] WorkspaceLayerToken              FindLayerBySerial(uint64_t Serial) const noexcept;
    [[nodiscard]] std::vector<WorkspaceLayerVisibleRow> BuildVisibleLayerRows() const;
    [[nodiscard]] std::vector<InstanceToken>       QueryLayerEntities(WorkspaceLayerToken Layer, bool IncludeNested) const;
    [[nodiscard]] std::vector<InstanceToken>       QueryUnassignedEntities() const;
    [[nodiscard]] std::vector<InstanceToken>       QueryWorkspaceVisibleEntities(WorkspaceAccessBit Workspace) const;
    [[nodiscard]] std::vector<InstanceToken>       QueryWorkspaceEditableEntities(WorkspaceAccessBit Workspace) const;
    [[nodiscard]] uint32_t                         QueryEffectiveWorkspaceMask(InstanceToken Instance) const noexcept;
    [[nodiscard]] bool                             QuerySurfelGiEnabled(InstanceToken Instance) const noexcept;
    [[nodiscard]] bool                             VerifyInstanceAccessible(InstanceToken Instance, WorkspaceAccessBit Workspace) const noexcept;
    [[nodiscard]] bool                             VerifyInstanceEditable(InstanceToken Instance, WorkspaceAccessBit Workspace) const noexcept;
    [[nodiscard]] bool                             VerifyLayerLocked(WorkspaceLayerToken Layer) const noexcept;
    [[nodiscard]] bool                             VerifyLayerEffectivelyVisible(WorkspaceLayerToken Layer) const noexcept;
    [[nodiscard]] uint32_t                         QueryActiveLayerCount() const noexcept { return ActiveLayerCount; }
    [[nodiscard]] uint32_t                         QueryRegisteredInstanceCount() const noexcept { return static_cast<uint32_t>(InstanceOrder.size()); }
    [[nodiscard]] uint64_t                         QueryDocumentRevision() const noexcept { return DocumentRevision; }
    [[nodiscard]] uint64_t                         ComputeDocumentHash64() const noexcept;
    [[nodiscard]] uint64_t                         ComputeSessionHash64() const noexcept;

    // ---- TOML codec ---------------------------------------------------------------------------------------
    [[nodiscard]] std::string SerializeToToml() const;
    [[nodiscard]] bool          DeserializeFromToml(std::string_view TomlText, std::string& OutDiagnostic);

private:
    struct LayerSlotEntry
    {
        uint16_t                   Generation = 0u;
        bool                       Occupied   = false;
        WorkspaceLayerFolderEntry  Entry      {};
    };

    [[nodiscard]] WorkspaceLayerDocumentCheckpoint CaptureDocumentPayload(std::string_view Label = {}) const;
    void                                           RestoreDocumentPayload(WorkspaceLayerDocumentCheckpoint&& Payload) noexcept;
    void                                  PushUndoCheckpoint(std::string_view Label);
    [[nodiscard]] bool                    VerifyLayerToken(WorkspaceLayerToken Layer) const noexcept;
    [[nodiscard]] bool                    ContainsNestedLayer(WorkspaceLayerToken PotentialEnclosure, WorkspaceLayerToken Candidate) const noexcept;
    [[nodiscard]] std::vector<WorkspaceLayerToken> CollectLayerChain(WorkspaceLayerToken Layer) const;
    void                                  PruneInvalidActiveLayers() noexcept;

    std::vector<LayerSlotEntry>                       LayerSlots       {};
    std::vector<uint32_t>                               FreeLayerSlots   {};
    std::vector<uint32_t>                               RootLayerOrder   {}; // [idx] - SlotIndex order at root
    std::unordered_map<uint32_t, std::vector<uint32_t>> NestedLayerOrder {}; // [key: Enclosing SlotIndex] -> nested SlotIndex order
    std::unordered_map<uint32_t, std::vector<InstanceToken>> LayerInstanceOrder {}; // [key: PrimaryLayer SlotIndex] -> ordered instances
    std::vector<InstanceToken>                          InstanceOrder      {}; // [idx] - Registration order (Unassigned preserves this)
    std::unordered_map<uint32_t, InstanceLayerAssignment> AssignmentBySlot {}; // [key: Instance.SlotIndex] -> assignment

    std::array<WorkspaceLayerReading, 8u>               Readings         {};
    std::deque<WorkspaceLayerDocumentCheckpoint>        UndoCheckpoints  {};
    std::deque<WorkspaceLayerDocumentCheckpoint>        RedoCheckpoints  {};

    uint64_t                                            NextLayerSerial  = 1ull;
    uint64_t                                            DocumentRevision = 0ull;
    uint32_t                                            ActiveLayerCount = 0u;
};

} // namespace Frontier::World
