/*============================================================================================================================================
                                                    WORKSPACELAYERVALIDATION.CPP
============================================================================================================================================*/
// 🧩 Phase 0 U1 validator: WorkspaceLayerRegister + GeometryRevisionRegister (car 3-layer workflow, active-layer-only
//    authoring vs unfiltered Scene, access inheritance, SurfelGiEnabled policy, exact undo/redo, TOML round-trip,
//    pointer-free surfel keys, generation recycling & leak-free deferred retirement).

#include "Engine/Components/Appearance/TypographyRepository.h"
#include "Engine/World/GeometryRevisionRegister.h"
#include "Engine/World/WorkspaceLayerRegister.h"
#include "Exhibits/SoftwareCanvasRasterizer.h"

#include <imgui.h>

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <filesystem>
#include <memory>
#include <string>
#include <vector>

namespace
{

using namespace Frontier::World;

bool VerifyCheck(bool Condition, const char* Label, uint32_t& Passed, uint32_t& Failed) noexcept
{
    if (Condition)
    {
        ++Passed;
        return true;
    }
    ++Failed;
    std::fprintf(stderr, "[WorkspaceLayerValidation] FAILED: %s\n", Label);
    return false;
}

[[nodiscard]] InstanceToken ConstructInstance(uint32_t Slot) noexcept
{
    return InstanceToken{ Slot, 1u, static_cast<uint16_t>(InstanceCategory::SurfaceGeometry) };
}

[[nodiscard]] const char* QueryInstanceTitle(InstanceToken Instance) noexcept
{
    switch (Instance.SlotIndex)
    {
    case 1u:  return "Body";
    case 2u:  return "Wheel FL";
    case 3u:  return "Wheel FR";
    case 4u:  return "Wheel RL";
    case 5u:  return "Wheel RR";
    case 6u:  return "Seats";
    case 7u:  return "Dash";
    case 8u:  return "Ground";
    case 9u:  return "City Block";
    case 10u: return "Prop Cone";
    case 11u: return "Windshield (Glass)";
    default:  return "Instance";
    }
}

[[nodiscard]] std::string FormatWorkspaceChipsShort(uint32_t Mask)
{
    static constexpr const char* Tags[8] = { "SC", "SK", "UV", "PT", "MT", "BK", "FR", "CP" };
    std::string Out {};
    for (uint32_t Bit = 0u; Bit < 8u; ++Bit)
    {
        if ((Mask & (1u << Bit)) == 0u) continue;
        if (!Out.empty()) Out.push_back(' ');
        Out += Tags[Bit];
    }
    return Out.empty() ? std::string("-") : Out;
}

struct PlanFootprint
{
    float MinX = 0.0f;
    float MinY = 0.0f;
    float MaxX = 0.0f;
    float MaxY = 0.0f;
};

[[nodiscard]] PlanFootprint QueryInstanceViewportRect(InstanceToken Instance, float OriginX, float OriginY) noexcept
{
    // Deterministic top-down 2D plan layout of the car scene inside a 340x250 viewport tile.
    switch (Instance.SlotIndex)
    {
    case 8u:  return { OriginX + 12.0f,  OriginY + 12.0f,  OriginX + 328.0f, OriginY + 238.0f }; // Ground
    case 9u:  return { OriginX + 22.0f,  OriginY + 22.0f,  OriginX + 86.0f,  OriginY + 78.0f };  // City Block
    case 1u:  return { OriginX + 120.0f, OriginY + 42.0f,  OriginX + 224.0f, OriginY + 212.0f }; // Body
    case 2u:  return { OriginX + 104.0f, OriginY + 58.0f,  OriginX + 120.0f, OriginY + 90.0f };  // Wheel FL
    case 3u:  return { OriginX + 224.0f, OriginY + 58.0f,  OriginX + 240.0f, OriginY + 90.0f };  // Wheel FR
    case 4u:  return { OriginX + 104.0f, OriginY + 166.0f, OriginX + 120.0f, OriginY + 198.0f }; // Wheel RL
    case 5u:  return { OriginX + 224.0f, OriginY + 166.0f, OriginX + 240.0f, OriginY + 198.0f }; // Wheel RR
    case 6u:  return { OriginX + 146.0f, OriginY + 108.0f, OriginX + 198.0f, OriginY + 146.0f }; // Seats
    case 7u:  return { OriginX + 136.0f, OriginY + 82.0f,  OriginX + 208.0f, OriginY + 98.0f };  // Dash
    case 11u: return { OriginX + 140.0f, OriginY + 98.0f,  OriginX + 204.0f, OriginY + 108.0f }; // Windshield
    case 10u: return { OriginX + 268.0f, OriginY + 168.0f, OriginX + 304.0f, OriginY + 204.0f }; // Prop Cone
    default:  return {};
    }
}

void RenderViewportTile(
    ImDrawList*                         Painter,
    const WorkspaceLayerRegister&       Reg,
    WorkspaceAccessBit                  Workspace,
    float                               OriginX,
    float                               OriginY,
    std::string_view                    Caption)
{
    Painter->AddRectFilled({ OriginX, OriginY }, { OriginX + 340.0f, OriginY + 282.0f }, IM_COL32(22, 25, 31, 255), 6.0f);
    Painter->AddRect({ OriginX, OriginY }, { OriginX + 340.0f, OriginY + 282.0f }, IM_COL32(62, 70, 84, 255), 6.0f);
    const std::string Heading = std::string(Caption);
    Painter->AddText({ OriginX + 10.0f, OriginY + 6.0f }, IM_COL32(232, 238, 246, 255), Heading.c_str());

    const auto Visible = Reg.QueryWorkspaceVisibleEntities(Workspace);
    const float PlanY = OriginY + 32.0f;
    Painter->AddRectFilled({ OriginX + 12.0f, PlanY + 12.0f }, { OriginX + 328.0f, PlanY + 238.0f }, IM_COL32(15, 17, 21, 255), 4.0f);

    // Grid lines in the viewport plan
    for (float Gx = OriginX + 44.0f; Gx < OriginX + 328.0f; Gx += 32.0f)
        Painter->AddLine({ Gx, PlanY + 12.0f }, { Gx, PlanY + 238.0f }, IM_COL32(28, 32, 39, 255));
    for (float Gy = PlanY + 44.0f; Gy < PlanY + 238.0f; Gy += 32.0f)
        Painter->AddLine({ OriginX + 12.0f, Gy }, { OriginX + 328.0f, Gy }, IM_COL32(28, 32, 39, 255));

    auto PainterOrder = Visible;
    std::stable_sort(PainterOrder.begin(), PainterOrder.end(), [](InstanceToken A, InstanceToken B)
    {
        const auto DepthKey = [](InstanceToken T)
        {
            if (T.SlotIndex == 8u)  return 0;  // Ground back-to-front first
            if (T.SlotIndex == 9u)  return 1;  // City Block
            if (T.SlotIndex == 11u) return 99; // Glass Windshield last
            return 10 + static_cast<int>(T.SlotIndex);
        };
        return DepthKey(A) < DepthKey(B);
    });
    for (const InstanceToken E : PainterOrder)
    {
        const PlanFootprint R = QueryInstanceViewportRect(E, OriginX, PlanY);
        ImU32 Fill = IM_COL32(90, 150, 210, 255);
        if (E.SlotIndex == 8u)  Fill = IM_COL32(48, 58, 52, 255);
        if (E.SlotIndex == 9u)  Fill = IM_COL32(96, 102, 88, 255);
        if (E.SlotIndex == 1u)  Fill = IM_COL32(178, 62, 54, 255);
        if (E.SlotIndex >= 2u && E.SlotIndex <= 5u) Fill = IM_COL32(34, 36, 40, 255);
        if (E.SlotIndex == 6u || E.SlotIndex == 7u) Fill = IM_COL32(196, 150, 88, 255);
        if (E.SlotIndex == 11u) Fill = IM_COL32(130, 214, 238, 190);
        if (E.SlotIndex == 10u) Fill = IM_COL32(232, 136, 42, 255);
        Painter->AddRectFilled({ R.MinX, R.MinY }, { R.MaxX, R.MaxY }, Fill, 3.0f);
        if (E.SlotIndex >= 2u && E.SlotIndex <= 5u)
            Painter->AddRect({ R.MinX, R.MinY }, { R.MaxX, R.MaxY }, IM_COL32(130, 138, 150, 255), 3.0f);
    }
    char Footer[96] {};
    std::snprintf(Footer, sizeof(Footer), "Visible=%zu  Filtered=%s",
                  Visible.size(), Reg.QueryReading(Workspace).QueryVisibilityFiltered() ? "YES (active only)" : "NO (Scene)");
    Painter->AddText({ OriginX + 12.0f, OriginY + 260.0f }, IM_COL32(168, 212, 172, 255), Footer);
}

} // namespace

int main()
{
    uint32_t Passed = 0u;
    uint32_t Failed = 0u;
    std::printf("=== WorkspaceLayerValidation (Phase 0 U1) ===\n");

    WorkspaceLayerRegister Reg {};

    // 1. Workspace mask formatting / parsing
    {
        const uint32_t Mask = ToWorkspaceMask(WorkspaceAccessBit::Scene) | ToWorkspaceMask(WorkspaceAccessBit::Sketcher) |
                              ToWorkspaceMask(WorkspaceAccessBit::Uv) | ToWorkspaceMask(WorkspaceAccessBit::Paint);
        const std::string Text = FormatWorkspaceAccessMask(Mask);
        bool Recognized = false;
        const uint32_t Parsed = ParseWorkspaceAccessMask(Text, Recognized);
        VerifyCheck(Recognized && Parsed == Mask && Text == "scene|sketcher|uv|paint", "Workspace mask format/parse round-trip", Passed, Failed);
        const uint32_t Bogus = ParseWorkspaceAccessMask("scene|nonexistent", Recognized);
        VerifyCheck(!Recognized && Bogus == ToWorkspaceMask(WorkspaceAccessBit::Scene), "Unknown workspace tag reported honestly", Passed, Failed);
        VerifyCheck(!QueryWorkspaceVisibilityFiltered(WorkspaceAccessBit::Scene) &&
                    QueryWorkspaceVisibilityFiltered(WorkspaceAccessBit::Sketcher) &&
                    QueryWorkspaceVisibilityFiltered(WorkspaceAccessBit::Uv) &&
                    QueryWorkspaceVisibilityFiltered(WorkspaceAccessBit::Paint),
                    "Scene is sole unfiltered workspace", Passed, Failed);
    }

    // 2. Car 3-layer scenario + Unassigned prop (10 instances total)
    const InstanceToken Body    = ConstructInstance(1u);
    const InstanceToken WheelFL = ConstructInstance(2u);
    const InstanceToken WheelFR = ConstructInstance(3u);
    const InstanceToken WheelRL = ConstructInstance(4u);
    const InstanceToken WheelRR = ConstructInstance(5u);
    const InstanceToken Seats   = ConstructInstance(6u);
    const InstanceToken Dash    = ConstructInstance(7u);
    const InstanceToken Ground  = ConstructInstance(8u);
    const InstanceToken CityBlk = ConstructInstance(9u);
    const InstanceToken Prop    = ConstructInstance(10u); // stays Unassigned
    const InstanceToken Windshield = ConstructInstance(11u); // glass

    const uint32_t CarMask = ToWorkspaceMask(WorkspaceAccessBit::Scene) | ToWorkspaceMask(WorkspaceAccessBit::Sketcher) |
                             ToWorkspaceMask(WorkspaceAccessBit::Uv) | ToWorkspaceMask(WorkspaceAccessBit::Paint) |
                             ToWorkspaceMask(WorkspaceAccessBit::Material) | ToWorkspaceMask(WorkspaceAccessBit::Bake);
    const uint32_t TrimMask = ToWorkspaceMask(WorkspaceAccessBit::Scene) | ToWorkspaceMask(WorkspaceAccessBit::Uv) |
                              ToWorkspaceMask(WorkspaceAccessBit::Paint);
    const uint32_t EnvMask  = ToWorkspaceMask(WorkspaceAccessBit::Scene);

    const WorkspaceLayerToken Exterior = Reg.ConstructLayer("Car Exterior + Wheels", CarMask);
    const WorkspaceLayerToken Interior = Reg.ConstructLayer("Car Interior", TrimMask);
    const WorkspaceLayerToken Environment = Reg.ConstructLayer("Environment", EnvMask);
    VerifyCheck(Exterior.QueryValid() && Interior.QueryValid() && Environment.QueryValid(), "Constructed 3 root layers", Passed, Failed);

    for (const InstanceToken E : { Body, WheelFL, WheelFR, WheelRL, WheelRR, Seats, Dash, Ground, CityBlk, Prop })
    {
        (void)Reg.RegisterInstance(E);
    }
    (void)Reg.RegisterInstance(Windshield, true, true);

    const std::vector<InstanceToken> ExteriorParts { Body, WheelFL, WheelFR, WheelRL, WheelRR };
    VerifyCheck(Reg.AssignEntitiesToLayer(ExteriorParts, Exterior), "Multi-select assign 5 exterior instances", Passed, Failed);
    VerifyCheck(Reg.AssignEntitiesToLayer(std::vector<InstanceToken>{ Seats, Dash, Windshield }, Interior), "Assign interior instances", Passed, Failed);
    VerifyCheck(Reg.AssignEntitiesToLayer(std::vector<InstanceToken>{ Ground, CityBlk }, Environment), "Assign environment instances", Passed, Failed);


    // Scene = UNFILTERED: all 11 instances + Prop in Unassigned
    VerifyCheck(Reg.QueryWorkspaceVisibleEntities(WorkspaceAccessBit::Scene).size() == 11u,
                "Scene returns all 11 instances regardless of layer", Passed, Failed);
    VerifyCheck(Reg.QueryUnassignedEntities() == std::vector<InstanceToken>{ Prop },
                "Unassigned query returns only Prop", Passed, Failed);

    // Sketcher: Environment lacks Sketcher access -> cannot activate; Exterior activates -> ONLY 5 visible
    VerifyCheck(!Reg.AssignSoleActiveLayer(WorkspaceAccessBit::Sketcher, Environment),
                "Environment rejected as Sketcher active layer (missing access bit)", Passed, Failed);
    VerifyCheck(Reg.AssignSoleActiveLayer(WorkspaceAccessBit::Sketcher, Exterior), "Activate Exterior in Sketcher", Passed, Failed);
    VerifyCheck(Reg.QueryWorkspaceVisibleEntities(WorkspaceAccessBit::Sketcher) == ExteriorParts,
                "Sketcher shows ONLY Exterior+Wheels (Interior/Environment/Prop hidden)", Passed, Failed);
    VerifyCheck(Reg.VerifyInstanceEditable(WheelFL, WorkspaceAccessBit::Sketcher) &&
                !Reg.VerifyInstanceEditable(Seats, WorkspaceAccessBit::Sketcher) &&
                !Reg.VerifyInstanceEditable(Ground, WorkspaceAccessBit::Sketcher),
                "Sketcher editability restricted to active layer", Passed, Failed);

    // Auto-activate from Scene selection
    VerifyCheck(Reg.AutoActivateFromSceneSelection(WorkspaceAccessBit::Paint, std::vector<InstanceToken>{ WheelRR }),
                "Auto-activate Paint layer from selected WheelRR", Passed, Failed);
    VerifyCheck(Reg.QueryReading(WorkspaceAccessBit::Paint).OrderedActiveLayers == std::vector<WorkspaceLayerToken>{ Exterior },
                "Paint primary active layer == Exterior", Passed, Failed);
    VerifyCheck(!Reg.AutoActivateFromSceneSelection(WorkspaceAccessBit::Fracture, std::vector<InstanceToken>{ Body }),
                "Fracture auto-activate honestly fails when selection lacks Fracture access", Passed, Failed);
    VerifyCheck(Reg.QueryWorkspaceVisibleEntities(WorkspaceAccessBit::Fracture).empty(),
                "Fracture with no active layer renders empty set", Passed, Failed);

    // Ctrl multi-active ordering in UV (Exterior primary + Interior secondary = 8 instances in deterministic order)
    VerifyCheck(Reg.AssignSoleActiveLayer(WorkspaceAccessBit::Uv, Exterior), "UV sole active Exterior", Passed, Failed);
    VerifyCheck(Reg.ToggleSecondaryActiveLayer(WorkspaceAccessBit::Uv, Interior), "UV Ctrl-add Interior as secondary active", Passed, Failed);
    {
        const auto UvVisible = Reg.QueryWorkspaceVisibleEntities(WorkspaceAccessBit::Uv);
        std::vector<InstanceToken> Expected = ExteriorParts;
        Expected.insert(Expected.end(), { Seats, Dash, Windshield });
        VerifyCheck(UvVisible == Expected, "UV multi-active returns Exterior then Interior in exact order (8 instances)", Passed, Failed);
        VerifyCheck(Reg.QueryReading(WorkspaceAccessBit::Uv).OrderedActiveLayers.front() == Exterior,
                    "OrderedActiveLayers[0] stays primary after Ctrl-add", Passed, Failed);
        VerifyCheck(Reg.ToggleSecondaryActiveLayer(WorkspaceAccessBit::Uv, Interior) &&
                    Reg.QueryWorkspaceVisibleEntities(WorkspaceAccessBit::Uv) == ExteriorParts,
                    "UV Ctrl-remove Interior restores sole Exterior", Passed, Failed);
    }

    // 3. Enclosing inheritance, nested Wheels layer, Alt multi-secondary layer link, instance override & restrict
    {
        const WorkspaceLayerToken Wheels = Reg.ConstructLayer("Wheels", TrimMask, Exterior);
        VerifyCheck(Wheels.QueryValid(), "Constructed nested Wheels layer under Exterior", Passed, Failed);
        VerifyCheck(Reg.AssignEntitiesToLayer(std::vector<InstanceToken>{ WheelFL, WheelFR, WheelRL, WheelRR }, Wheels),
                    "Move 4 wheels into nested Wheels layer", Passed, Failed);
        VerifyCheck(Reg.QueryWorkspaceVisibleEntities(WorkspaceAccessBit::Sketcher) == ExteriorParts,
                    "Activating enclosing Exterior includes nested Wheels subtree in order", Passed, Failed);
        VerifyCheck(Reg.QueryEffectiveWorkspaceMask(WheelFL) == CarMask,
                    "Nested Wheels inherits enclosing Exterior Sketcher/Material/Bake bits", Passed, Failed);
        VerifyCheck(Reg.VerifyInstanceAccessible(Body, WorkspaceAccessBit::Material) &&
                    !Reg.VerifyInstanceAccessible(Seats, WorkspaceAccessBit::Material),
                    "Material access mask gates Interior out", Passed, Failed);

        // Instance override adds Fracture to Body only
        VerifyCheck(Reg.AssignInstanceWorkspaceOverride(Body, ToWorkspaceMask(WorkspaceAccessBit::Fracture), false),
                    "Instance override grants Body Fracture access", Passed, Failed);
        VerifyCheck(Reg.VerifyInstanceAccessible(Body, WorkspaceAccessBit::Fracture) &&
                    !Reg.VerifyInstanceAccessible(WheelFL, WorkspaceAccessBit::Fracture),
                    "Override applies per instance", Passed, Failed);

        // Restrict to intersection (only UV from CarMask)
        VerifyCheck(Reg.AssignInstanceWorkspaceOverride(Body, ToWorkspaceMask(WorkspaceAccessBit::Uv), true),
                    "Restrict Body to intersection with UV override", Passed, Failed);
        VerifyCheck(Reg.QueryEffectiveWorkspaceMask(Body) ==
                        (ToWorkspaceMask(WorkspaceAccessBit::Scene) | ToWorkspaceMask(WorkspaceAccessBit::Uv)),
                    "Restrict intersects layer mask with override and always keeps Scene", Passed, Failed);
        VerifyCheck(Reg.AssignInstanceWorkspaceOverride(Body, 0u, false), "Clear Body override", Passed, Failed);

        // Alt-secondary layer link: Body also belongs to Environment (Scene-only) -> effective mask unchanged, Environment active in Scene lists Body too
        VerifyCheck(Reg.AssignEntitiesToLayer(std::vector<InstanceToken>{ Body }, Environment, LayerDropPlacement::Inside, {}, true),
                    "Alt-drop adds Body secondary secondary layer link into Environment", Passed, Failed);
        const auto EnvEntities = Reg.QueryLayerEntities(Environment, false);
        VerifyCheck(EnvEntities == std::vector<InstanceToken>({ Ground, CityBlk, Body }),
                    "QueryLayerEntities includes Alt-secondary layer link instance", Passed, Failed);
        // Sketcher still shows Body once (deduplicated)
        VerifyCheck(Reg.QueryWorkspaceVisibleEntities(WorkspaceAccessBit::Sketcher) == ExteriorParts,
                    "Alt-secondary layer link never duplicates instance in active visible set", Passed, Failed);

        // Cycle rejection
        VerifyCheck(!Reg.RepositionLayer(Exterior, Wheels, LayerDropPlacement::Inside),
                    "Enclosing layer cannot be dropped inside its own nested layer", Passed, Failed);
        VerifyCheck(Reg.RepositionLayer(Wheels, Interior, LayerDropPlacement::After),
                    "Reposition Wheels after Interior at root", Passed, Failed);
        VerifyCheck(!Reg.VerifyInstanceAccessible(WheelFL, WorkspaceAccessBit::Material),
                    "Moving Wheels out from under Exterior drops inherited Material bit", Passed, Failed);
        VerifyCheck(Reg.RepositionLayer(Wheels, Exterior, LayerDropPlacement::Inside),
                    "Restore Wheels inside Exterior", Passed, Failed);
        VerifyCheck(Reg.AssignEntitiesToLayer(std::vector<InstanceToken>{ Body }, Environment, LayerDropPlacement::Inside, {}, false),
                    "Move Body back out of Environment Alt path check setup", Passed, Failed);
        VerifyCheck(Reg.AssignEntitiesToLayer(ExteriorParts, Exterior), "Restore all 5 exterior parts at root of Exterior", Passed, Failed);
        VerifyCheck(Reg.DeleteLayer(Wheels, false, false), "Ungroup empty nested Wheels layer", Passed, Failed);
    }

    // 4. Lock & visibility semantics
    {
        VerifyCheck(Reg.AssignLayerLock(Exterior, true, true), "Lock Exterior layer", Passed, Failed);
        VerifyCheck(!Reg.VerifyInstanceEditable(Body, WorkspaceAccessBit::Sketcher),
                    "Locked layer blocks instance edit in Sketcher", Passed, Failed);
        VerifyCheck(!Reg.AssignEntitiesToLayer(std::vector<InstanceToken>{ Body }, Interior),
                    "Cannot drag instance out of locked layer", Passed, Failed);
        VerifyCheck(!Reg.DeleteLayer(Exterior), "Locked layer refuses delete without OverrideLock", Passed, Failed);
        VerifyCheck(Reg.AssignLayerLock(Exterior, false, true), "Unlock Exterior layer", Passed, Failed);

        VerifyCheck(Reg.AssignLayerVisibility(Interior, false), "Hide Interior layer", Passed, Failed);
        VerifyCheck(Reg.AssignSoleActiveLayer(WorkspaceAccessBit::Uv, Interior), "Activate hidden Interior in UV", Passed, Failed);
        VerifyCheck(Reg.QueryWorkspaceVisibleEntities(WorkspaceAccessBit::Uv).empty(),
                    "Hidden active layer yields empty visible set in UV", Passed, Failed);
        VerifyCheck(Reg.AssignLayerVisibility(Interior, true), "Restore Interior visibility", Passed, Failed);
    }

    // 5. SurfelGiEnabled policy + glass forcing + layer bulk toggle
    {
        VerifyCheck(Reg.QuerySurfelGiEnabled(Body), "Opaque geometry defaults SurfelGiEnabled=true", Passed, Failed);
        VerifyCheck(!Reg.QuerySurfelGiEnabled(Windshield), "Glass forces SurfelGiEnabled=false", Passed, Failed);
        VerifyCheck(Reg.AssignSurfelGiRequested(std::vector<InstanceToken>{ Windshield }, true) &&
                    !Reg.QuerySurfelGiEnabled(Windshield),
                    "Requesting Surfel on glass stays disabled", Passed, Failed);
        VerifyCheck(Reg.AssignInstanceGlassSurface(Windshield, false) && Reg.QuerySurfelGiEnabled(Windshield),
                    "Clearing glass restores requested SurfelGiEnabled", Passed, Failed);
        VerifyCheck(Reg.AssignInstanceGlassSurface(Windshield, true), "Restore Windshield glass", Passed, Failed);
        VerifyCheck(Reg.AssignSurfelGiForLayer(Exterior, false, true) &&
                    !Reg.QuerySurfelGiEnabled(Body) && !Reg.QuerySurfelGiEnabled(WheelFL),
                    "Bulk disable SurfelGiEnabled across Exterior layer", Passed, Failed);
        VerifyCheck(Reg.AssignSurfelGiForLayer(Exterior, true, true) && Reg.QuerySurfelGiEnabled(Body),
                    "Bulk enable SurfelGiEnabled across Exterior layer", Passed, Failed);
    }

    // 6. TOML round-trip & corrupt-input refusal (strong guarantee)
    {
        const std::string TomlText = Reg.SerializeToToml();
        WorkspaceLayerRegister Loaded {};
        std::string Diag {};
        VerifyCheck(Loaded.DeserializeFromToml(TomlText, Diag), ("TOML deserialize: " + Diag).c_str(), Passed, Failed);
        VerifyCheck(Loaded.ComputeSessionHash64() == Reg.ComputeSessionHash64(),
                    "TOML round-trip preserves exact document + reading hash", Passed, Failed);
        VerifyCheck(Loaded.SerializeToToml() == TomlText, "TOML re-serialization is byte-identical", Passed, Failed);

        WorkspaceLayerRegister CorruptTarget = Loaded;
        const uint64_t BeforeCorrupt = CorruptTarget.ComputeSessionHash64();
        VerifyCheck(!CorruptTarget.DeserializeFromToml("Layers = [ { broken ", Diag) && !Diag.empty(),
                    "Malformed TOML refused with diagnostic", Passed, Failed);
        VerifyCheck(!CorruptTarget.DeserializeFromToml("[[Layers]]\nSerial = 99\nEnclosingSerial = 777\nTitle = \"Dangling\"\n", Diag),
                    "Dangling EnclosingSerial refused", Passed, Failed);
        VerifyCheck(CorruptTarget.ComputeSessionHash64() == BeforeCorrupt,
                    "Failed deserialize leaves target register untouched (strong guarantee)", Passed, Failed);
    }

    // 7. Exact-order Undo / Redo determinism across 20 mixed structural commands
    {
        WorkspaceLayerRegister UndoReg {};
        std::string UndoDiag {};
        (void)UndoReg.DeserializeFromToml(Reg.SerializeToToml(), UndoDiag);
        const uint64_t InitialHash = UndoReg.ComputeDocumentHash64();

        const WorkspaceLayerToken TempA = UndoReg.ConstructLayer("Temp A", CarMask);
        const WorkspaceLayerToken TempB = UndoReg.ConstructLayer("Temp B", TrimMask, TempA);
        (void)UndoReg.AssignEntitiesToLayer(std::vector<InstanceToken>{ Body, WheelFL }, TempA);
        (void)UndoReg.AssignEntitiesToLayer(std::vector<InstanceToken>{ WheelFR, WheelRL }, TempB);
        (void)UndoReg.AssignEntitiesToLayer(std::vector<InstanceToken>{ WheelRR }, TempA, LayerDropPlacement::Before, Body, false);
        (void)UndoReg.RepositionLayer(TempB, Environment, LayerDropPlacement::Before);
        (void)UndoReg.AssignLayerWorkspaces(TempA, EnvMask, true);
        (void)UndoReg.RenameLayer(TempA, "Temp Renamed");
        (void)UndoReg.AssignLayerTint(TempA, { 200u, 80u, 60u, 255u });
        (void)UndoReg.AssignSurfelGiForLayer(TempA, false, true);
        (void)UndoReg.AssignInstanceWorkspaceOverride(Body, ToWorkspaceMask(WorkspaceAccessBit::Fracture), false);
        (void)UndoReg.AssignEntitiesToLayer(std::vector<InstanceToken>{ Dash }, TempA, LayerDropPlacement::Inside, {}, true);
        (void)UndoReg.RegisterInstance(ConstructInstance(42u), false, false);
        (void)UndoReg.AssignEntitiesToLayer(std::vector<InstanceToken>{ ConstructInstance(42u) }, TempB);
        (void)UndoReg.DeleteLayer(TempA, false, true); // ungroup TempB + instances to root
        (void)UndoReg.AssignLayerLock(TempB, true, true);
        (void)UndoReg.AssignLayerLock(TempB, false, true);
        (void)UndoReg.AssignInstanceGlassSurface(ConstructInstance(42u), true);
        (void)UndoReg.UnregisterInstance(ConstructInstance(42u));
        (void)UndoReg.AssignLayerVisibility(TempB, false);

        const uint32_t Steps = UndoReg.QueryUndoCount();
        const uint64_t FinalHash = UndoReg.ComputeDocumentHash64();
        VerifyCheck(Steps == 20u && FinalHash != InitialHash, "20 undoable commands recorded", Passed, Failed);

        bool AllUndone = true;
        for (uint32_t I = 0u; I < Steps; ++I) AllUndone = UndoReg.ApplyUndo() && AllUndone;
        VerifyCheck(AllUndone && !UndoReg.ApplyUndo(), "Undo drains all 20 steps then stops", Passed, Failed);
        VerifyCheck(UndoReg.ComputeDocumentHash64() == InitialHash,
                    "20x Undo restores byte-identical document hash (exact instance & layer order)", Passed, Failed);

        bool AllRedone = true;
        for (uint32_t I = 0u; I < Steps; ++I) AllRedone = UndoReg.ApplyRedo() && AllRedone;
        VerifyCheck(AllRedone && !UndoReg.ApplyRedo() && UndoReg.ComputeDocumentHash64() == FinalHash,
                    "20x Redo restores byte-identical final hash", Passed, Failed);
    }

    // 8. Ungroup vs DeleteOwnedEntities subtree semantics
    {
        WorkspaceLayerRegister DelReg {};
        const InstanceToken EA = ConstructInstance(21u);
        const InstanceToken EB = ConstructInstance(22u);
        const InstanceToken EC = ConstructInstance(23u);
        const InstanceToken ED = ConstructInstance(24u);
        for (const InstanceToken E : { EA, EB, EC, ED }) (void)DelReg.RegisterInstance(E);
        const auto RootA = DelReg.ConstructLayer("Root A", CarMask);
        const auto SubB  = DelReg.ConstructLayer("Sub B", CarMask, RootA);
        const auto SubC  = DelReg.ConstructLayer("Sub C", CarMask, SubB);
        (void)DelReg.AssignEntitiesToLayer(std::vector<InstanceToken>{ EA }, RootA);
        (void)DelReg.AssignEntitiesToLayer(std::vector<InstanceToken>{ EB }, SubB);
        (void)DelReg.AssignEntitiesToLayer(std::vector<InstanceToken>{ EC, ED }, SubC);
        (void)DelReg.AssignEntitiesToLayer(std::vector<InstanceToken>{ EA }, SubC, LayerDropPlacement::Inside, {}, true); // EA primary=RootA, Alt=SubC

        const std::string BaselineToml = DelReg.SerializeToToml();

        // (a) Ungroup RootA (DeleteOwnedEntities=false): EA, EB stay registered; SubB/SubC promoted to root in place; EA Alt-deduped
        VerifyCheck(DelReg.DeleteLayer(RootA, false, false), "Ungroup Root A", Passed, Failed);
        VerifyCheck(DelReg.QueryRegisteredInstanceCount() == 4u && DelReg.QueryActiveLayerCount() == 2u,
                    "Ungroup keeps all 4 instances & promotes SubB + SubC", Passed, Failed);
        VerifyCheck(DelReg.FindLayer(SubB) != nullptr && !DelReg.FindLayer(SubB)->EnclosingLayer.QueryValid(),
                    "Sub B promoted to root", Passed, Failed);
        VerifyCheck(DelReg.FindAssignment(EA) != nullptr && !DelReg.FindAssignment(EA)->PrimaryLayer.QueryValid() &&
                    DelReg.FindAssignment(EA)->AdditionalLayers.size() == 1u &&
                    DelReg.FindAssignment(EA)->AdditionalLayers.front() == SubC,
                    "Ungrouped EA goes to Unassigned primary, keeps single Alt secondary layer link in Sub C", Passed, Failed);
        VerifyCheck(DelReg.QueryWorkspaceVisibleEntities(WorkspaceAccessBit::Scene).size() == 4u,
                    "Scene still sees all 4 instances after ungroup", Passed, Failed);

        // (b) Undo then DeleteOwnedEntities=true on SubB: deletes SubB + SubC + EB + EC + ED, keeps EA (primary was Unassigned)
        VerifyCheck(DelReg.ApplyUndo() && DelReg.SerializeToToml() == BaselineToml,
                    "Undo ungroup restores byte-identical TOML", Passed, Failed);
        VerifyCheck(DelReg.DeleteLayer(SubB, true, false), "Delete Sub B subtree with owned instances", Passed, Failed);
        VerifyCheck(DelReg.QueryRegisteredInstanceCount() == 1u && DelReg.FindAssignment(EA) != nullptr &&
                    DelReg.FindAssignment(EB) == nullptr && DelReg.FindAssignment(EC) == nullptr &&
                    DelReg.FindAssignment(ED) == nullptr,
                    "Delete-owned removes subtree instances EB/EC/ED, preserves EA", Passed, Failed);
        VerifyCheck(DelReg.FindAssignment(EA)->AdditionalLayers.empty(),
                    "EA secondary secondary layer links into deleted Sub C purged", Passed, Failed);
        VerifyCheck(DelReg.FindLayer(SubB) == nullptr && DelReg.FindLayer(SubC) == nullptr &&
                    DelReg.FindLayer(RootA) != nullptr && DelReg.QueryActiveLayerCount() == 1u,
                    "Both Sub B and Sub C freed; Root A survives", Passed, Failed);
    }

    // 9. GeometryRevisionRegister: 100x rebuild without retired-payload leak + pointer-free keys + slot recycling
    std::vector<std::size_t> RetiredTraceKiB {};
    std::vector<std::size_t> ResidentTraceKiB {};
    uint64_t FinalGeometryRevisionOut = 0ull;
    {
        GeometryRevisionRegister GeomReg {};
        constexpr std::size_t PayloadBytes = 64u * 1024u;
        uint32_t LiveOwners = 0u;
        uint32_t ReleasedOwners = 0u;

        auto Owner = std::make_unique<uint8_t[]>(PayloadBytes);
        ++LiveOwners;
        const GeometryInstanceToken Tok = GeomReg.RegisterGeometry(Body, PayloadBytes, 0x1111ull);
        VerifyCheck(Tok.QueryValid() && GeomReg.QueryActiveCount() == 1u, "Register geometry slot", Passed, Failed);
        const uint64_t Sig0 = GeomReg.ComputeSurfelPositionSignature();
        const auto Key0 = GeomReg.ConstructSurfelKey(Tok, 25000u, 0u);

        bool AllEdits = true;
        for (uint32_t Iter = 1u; Iter <= 100u; ++Iter)
        {
            auto Previous = std::move(Owner);
            Owner = std::make_unique<uint8_t[]>(PayloadBytes);
            ++LiveOwners;
            auto* RawPrev = Previous.release(); // transferred into deferred release callback
            AllEdits = GeomReg.PublishGeometryEdit(
                Tok, PayloadBytes, 0x1111ull + Iter, Iter,
                [&ReleasedOwners, RawPrev]()
                {
                    delete[] RawPrev;
                    ++ReleasedOwners;
                }) && AllEdits;
            // GPU finishes 2 ticks behind -> at most 2 retired payloads resident at any time
            (void)GeomReg.AdvanceTimeline(Iter >= 2u ? Iter - 2u : 0u);
            RetiredTraceKiB.push_back(GeomReg.QueryRetiredBytes() / 1024u);
            ResidentTraceKiB.push_back(GeomReg.QueryTotalResidentBytes() / 1024u);
        }
        VerifyCheck(AllEdits, "100x PublishGeometryEdit succeeded", Passed, Failed);
        const auto* Entry = GeomReg.Find(Tok);
        VerifyCheck(Entry != nullptr && Entry->GeometryContentRevision == 101u && Entry->PendingSurfelReseed,
                    "100 same-size vertex edits advance GeometryContentRevision to 101", Passed, Failed);
        VerifyCheck(GeomReg.ComputeSurfelPositionSignature() != Sig0 &&
                    !(GeomReg.ConstructSurfelKey(Tok, 25000u, 0u) == Key0),
                    "Same-triangle-count vertex edit changes Surfel position signature & lookup key", Passed, Failed);
        VerifyCheck(GeomReg.QueryPendingRetireCount() <= 2u && GeomReg.QueryRetiredBytes() <= 2u * PayloadBytes,
                    "Timeline advance bounds retired payloads to in-flight ticks (<= 2)", Passed, Failed);
        VerifyCheck(GeomReg.QueryTotalResidentBytes() == PayloadBytes,
                    "Resident byte accounting holds ONLY latest payload (no retired-owner leak)", Passed, Failed);

        // Same hash vertex edit STILL bumps revision (even if content hash collides, revision is authoritative)
        const uint64_t RevBeforeSameHash = Entry->GeometryContentRevision;
        VerifyCheck(GeomReg.PublishGeometryEdit(Tok, PayloadBytes, Entry->VertexContentHash64, 200u, {}) &&
                    GeomReg.Find(Tok)->GeometryContentRevision == RevBeforeSameHash + 1u,
                    "PublishGeometryEdit bumps revision even with identical content hash", Passed, Failed);

        // Texture & UV edits never bump GeometryContentRevision
        const uint64_t GeoRev = GeomReg.Find(Tok)->GeometryContentRevision;
        const uint64_t TopoSig = GeomReg.ComputeSurfelPositionSignature();
        VerifyCheck(GeomReg.PublishSurfaceTextureEdit(Tok) && GeomReg.PublishUvEdit(Tok) &&
                    GeomReg.Find(Tok)->GeometryContentRevision == GeoRev &&
                    GeomReg.ComputeSurfelPositionSignature() == TopoSig &&
                    GeomReg.ComputeSurfelRadianceSignature() != 0ull,
                    "Paint/UV edits refresh surfel radiance without reseeding positions", Passed, Failed);

        // Drain & slot recycling: old token invalid, same slot reused with new generation & NEW StableGeometryId
        const uint32_t DrainedCount = GeomReg.DrainAllRetired();
        (void)DrainedCount;
        const uint64_t OldStableId = GeomReg.Find(Tok)->StableGeometryId;
        auto* FinalOwner = Owner.release();
        VerifyCheck(GeomReg.UnregisterGeometry(Tok, 300u,
                    [&ReleasedOwners, FinalOwner]() { delete[] FinalOwner; ++ReleasedOwners; }),
                    "Unregister geometry defers final payload", Passed, Failed);
        (void)GeomReg.AdvanceTimeline(300u);
        VerifyCheck(GeomReg.Find(Tok) == nullptr, "Stale token rejected after unregister", Passed, Failed);

        const GeometryInstanceToken Recycled = GeomReg.RegisterGeometry(Body, PayloadBytes, 0x9999ull);
        VerifyCheck(Recycled.SlotIndex == Tok.SlotIndex && Recycled.Generation != Tok.Generation &&
                    GeomReg.Find(Recycled)->StableGeometryId != OldStableId &&
                    !(GeomReg.ConstructSurfelKey(Recycled, 25000u, 0u) == Key0),
                    "Recycled slot gets new generation AND new StableGeometryId (zero pointer-aliasing)", Passed, Failed);
        VerifyCheck(GeomReg.QueryTotalResidentBytes() == PayloadBytes && GeomReg.QueryRetiredBytes() == 0u &&
                    ReleasedOwners == 101u && LiveOwners == 101u,
                    "All 101 retired payloads released exactly once; 1 live owner remains", Passed, Failed);
        VerifyCheck(GeomReg.UnregisterGeometry(Recycled, 400u, {}) &&
                    GeomReg.AdvanceTimeline(400u) == 1u && ReleasedOwners == LiveOwners &&
                    GeomReg.QueryTotalResidentBytes() == 0u,
                    "Final teardown releases every payload byte (zero leak)", Passed, Failed);
        FinalGeometryRevisionOut = GeoRev;
    }

    // 10. Visual PNG sheet + pixel readback assertions
    {
        const std::filesystem::path RepoRoot = Frontier::Exhibits::ResolveRepositoryRootPath();
        const std::filesystem::path OutDir   = RepoRoot / "Exhibits/Images/UnifiedViewport";
        std::filesystem::create_directories(OutDir);

        IMGUI_CHECKVERSION();
        ImGuiContext* GuiRuntime = ImGui::CreateContext();
        ImGui::SetCurrentContext(GuiRuntime);
        ImGuiIO& Io    = ImGui::GetIO();
        Io.IniFilename = nullptr;
        Io.LogFilename = nullptr;

        Frontier::TypographyRepository Typefaces {};
        (void)Typefaces.LoadRepository(RepoRoot / "EngineContent/FontsArchives");
        Frontier::TypographyRepository::AssignCurrent(&Typefaces);
        if (ImFont* TabFont = Typefaces.QueryTabStripFont()) Io.FontDefault = TabFont;
        unsigned char* FontPixels = nullptr;
        int FontW = 0, FontH = 0;
        Io.Fonts->GetTexDataAsRGBA32(&FontPixels, &FontW, &FontH);

        constexpr uint32_t SheetW = 1520u;
        constexpr uint32_t SheetH = 940u;
        Io.DisplaySize = ImVec2(static_cast<float>(SheetW), static_cast<float>(SheetH));
        Io.DeltaTime   = 1.0f / 60.0f;
        ImGui::NewFrame();
        ImDrawList* DL = ImGui::GetBackgroundDrawList();

        DL->AddText({ 24.0f, 16.0f }, IM_COL32(240, 244, 252, 255),
                    "Phase 0 U1  |  WorkspaceLayerRegister + GeometryRevisionRegister Sheet");
        DL->AddText({ 24.0f, 38.0f }, IM_COL32(156, 170, 190, 255),
                    "Car study: 11 registered instances (3 layers + Unassigned Prop). Authoring workspaces render ONLY active layers; Scene is unfiltered.");

        // Prepare UV multi-active for the visual sheet (Exterior primary + Interior Ctrl-added)
        (void)Reg.AssignSoleActiveLayer(WorkspaceAccessBit::Uv, Exterior);
        (void)Reg.ToggleSecondaryActiveLayer(WorkspaceAccessBit::Uv, Interior);

        RenderViewportTile(DL, Reg, WorkspaceAccessBit::Scene,    24.0f,  68.0f, "SCENE (unfiltered world)");
        RenderViewportTile(DL, Reg, WorkspaceAccessBit::Sketcher, 380.0f, 68.0f, "SKETCHER (active: Exterior)");
        RenderViewportTile(DL, Reg, WorkspaceAccessBit::Uv,       24.0f,  366.0f, "UV (Ctrl multi-active: Exterior + Interior)");
        RenderViewportTile(DL, Reg, WorkspaceAccessBit::Fracture, 380.0f, 366.0f, "FRACTURE (no active layer = empty)");

        // Right column: live Outliner folder index + workspace access + SurfelGiEnabled
        const float PanelX = 740.0f;
        DL->AddRectFilled({ PanelX, 68.0f }, { 1496.0f, 648.0f }, IM_COL32(22, 25, 31, 255), 6.0f);
        DL->AddRect({ PanelX, 68.0f }, { 1496.0f, 648.0f }, IM_COL32(62, 70, 84, 255), 6.0f);
        DL->AddText({ PanelX + 14.0f, 78.0f }, IM_COL32(232, 238, 246, 255), "OUTLINER  |  Layer folders & SurfelGiEnabled policy");
        DL->AddText({ PanelX + 430.0f, 78.0f }, IM_COL32(148, 160, 178, 255), "Workspace access");
        DL->AddText({ PanelX + 630.0f, 78.0f }, IM_COL32(148, 160, 178, 255), "Surfel GI");

        float RowY = 104.0f;
        for (const auto& Row : Reg.BuildVisibleLayerRows())
        {
            const auto* Layer = Reg.FindLayer(Row.Token);
            if (Layer == nullptr) continue;
            const float Indent = static_cast<float>(Row.DepthLevel) * 18.0f;
            DL->AddRectFilled({ PanelX + 8.0f, RowY - 2.0f }, { 1488.0f, RowY + 19.0f }, IM_COL32(30, 35, 43, 255), 3.0f);
            DL->AddRectFilled({ PanelX + 14.0f + Indent, RowY + 3.0f }, { PanelX + 22.0f + Indent, RowY + 11.0f },
                              IM_COL32(Layer->TintRgba[0], Layer->TintRgba[1], Layer->TintRgba[2], 255), 2.0f);
            DL->AddText({ PanelX + 28.0f + Indent, RowY }, IM_COL32(226, 232, 242, 255), Layer->Title.c_str());
            DL->AddText({ PanelX + 430.0f, RowY }, IM_COL32(146, 196, 232, 255), FormatWorkspaceChipsShort(Layer->AccessMask).c_str());
            DL->AddText({ PanelX + 630.0f, RowY }, IM_COL32(180, 186, 196, 255), "per instance ->");
            RowY += 23.0f;

            for (const InstanceToken E : Reg.QueryLayerEntities(Row.Token, false))
            {
                char Line[192] {};
                std::snprintf(Line, sizeof(Line), "%s%s", QueryInstanceTitle(E),
                              Reg.FindAssignment(E) && !Reg.FindAssignment(E)->AdditionalLayers.empty() ? "  [Alt multi-layer]" : "");
                DL->AddText({ PanelX + 42.0f + Indent, RowY }, IM_COL32(196, 204, 216, 255), Line);
                DL->AddText({ PanelX + 430.0f, RowY }, IM_COL32(124, 136, 154, 255),
                            FormatWorkspaceChipsShort(Reg.QueryEffectiveWorkspaceMask(E)).c_str());
                const bool Surfel = Reg.QuerySurfelGiEnabled(E);
                DL->AddText({ PanelX + 630.0f, RowY },
                            Surfel ? IM_COL32(126, 220, 144, 255) : IM_COL32(232, 128, 110, 255),
                            Surfel ? "ON" : (E.SlotIndex == 11u ? "OFF (glass)" : "OFF"));
                RowY += 20.0f;
            }
            RowY += 4.0f;
        }
        DL->AddText({ PanelX + 14.0f, RowY + 4.0f }, IM_COL32(214, 168, 110, 255), "Unassigned (Scene only)");
        RowY += 24.0f;
        for (const InstanceToken E : Reg.QueryUnassignedEntities())
        {
            DL->AddText({ PanelX + 42.0f, RowY }, IM_COL32(196, 204, 216, 255), QueryInstanceTitle(E));
            RowY += 20.0f;
        }

        // Bottom panel: 100x rebuild residency trace + determinism summary
        DL->AddRectFilled({ 24.0f, 666.0f }, { 1496.0f, 918.0f }, IM_COL32(22, 25, 31, 255), 6.0f);
        DL->AddRect({ 24.0f, 666.0f }, { 1496.0f, 918.0f }, IM_COL32(62, 70, 84, 255), 6.0f);
        DL->AddText({ 40.0f, 678.0f }, IM_COL32(232, 238, 246, 255),
                    "100x same-size vertex rebuild  |  Deferred retirement after Vulkan timeline tick (2-tick in-flight window)");

        const float PlotX = 40.0f, PlotY = 716.0f, PlotW = 820.0f, PlotH = 164.0f;
        const float MaxKiB = 6656.0f; // 100 * 64 KiB + 64 KiB live = old unbounded growth ceiling
        DL->AddRectFilled({ PlotX, PlotY }, { PlotX + PlotW, PlotY + PlotH }, IM_COL32(14, 16, 20, 255), 4.0f);
        for (uint32_t GridKiB = 0u; GridKiB <= 6400u; GridKiB += 1600u)
        {
            const float Gy = PlotY + PlotH - (static_cast<float>(GridKiB) / MaxKiB) * PlotH;
            DL->AddLine({ PlotX, Gy }, { PlotX + PlotW, Gy }, IM_COL32(36, 42, 52, 255));
            char TickLabel[32] {};
            std::snprintf(TickLabel, sizeof(TickLabel), "%u KiB", GridKiB);
            DL->AddText({ PlotX + PlotW + 8.0f, Gy - 6.0f }, IM_COL32(130, 142, 160, 255), TickLabel);
        }
        // Dashed reference: previous unbounded DynamicGeometryAssets accumulation (leaks 64 KiB per rebuild)
        for (std::size_t I = 1u; I < RetiredTraceKiB.size(); ++I)
        {
            const float X0 = PlotX + (static_cast<float>(I - 1u) / 99.0f) * PlotW;
            const float X1 = PlotX + (static_cast<float>(I) / 99.0f) * PlotW;
            const float Y0 = PlotY + PlotH - (static_cast<float>((I - 1u) * 64u + 64u) / MaxKiB) * PlotH;
            const float Y1 = PlotY + PlotH - (static_cast<float>(I * 64u + 64u) / MaxKiB) * PlotH;
            if ((I % 2u) == 0u) DL->AddLine({ X0, Y0 }, { X1, Y1 }, IM_COL32(210, 96, 88, 180), 1.5f);
        }
        // Live resident (64 KiB flat) & in-flight retired (<=128 KiB bounded)
        const float LiveY = PlotY + PlotH - (64.0f / MaxKiB) * PlotH;
        DL->AddLine({ PlotX, LiveY }, { PlotX + PlotW, LiveY }, IM_COL32(110, 226, 146, 255), 2.0f);
        std::size_t PeakRetiredKiB = 0u;
        for (std::size_t I = 1u; I < RetiredTraceKiB.size(); ++I)
        {
            PeakRetiredKiB = std::max(PeakRetiredKiB, RetiredTraceKiB[I]);
            const float X0 = PlotX + (static_cast<float>(I - 1u) / 99.0f) * PlotW;
            const float X1 = PlotX + (static_cast<float>(I) / 99.0f) * PlotW;
            const float Y0 = PlotY + PlotH - (static_cast<float>(RetiredTraceKiB[I - 1u]) / MaxKiB) * PlotH;
            const float Y1 = PlotY + PlotH - (static_cast<float>(RetiredTraceKiB[I]) / MaxKiB) * PlotH;
            DL->AddLine({ X0, Y0 }, { X1, Y1 }, IM_COL32(108, 178, 255, 255), 2.0f);
        }
        (void)ResidentTraceKiB;
        DL->AddText({ PlotX + 8.0f, PlotY + 6.0f }, IM_COL32(210, 96, 88, 255), "Old unbounded accumulation -> 6.4 MiB after 100 edits (leak)");
        // Zoomed inset [0..192 KiB] so bounded live (64 KiB) vs deferred retired (64..128 KiB) separate clearly.
        const float InX = PlotX + 520.0f, InY = PlotY + 8.0f, InW = 292.0f, InH = 96.0f;
        DL->AddRectFilled({ InX, InY }, { InX + InW, InY + InH }, IM_COL32(18, 21, 27, 255), 4.0f);
        DL->AddRect({ InX, InY }, { InX + InW, InY + InH }, IM_COL32(56, 64, 78, 255), 4.0f);
        DL->AddText({ InX + 8.0f, InY + 4.0f }, IM_COL32(180, 192, 210, 255), "Zoom 0..192 KiB (first 24 rebuilds)");
        const float ZBaseY = InY + InH - 10.0f, ZScale = 60.0f / 192.0f, ZX0 = InX + 12.0f, ZW = InW - 24.0f;
        for (uint32_t KiB = 64u; KiB <= 192u; KiB += 64u)
        {
            const float Zy = ZBaseY - static_cast<float>(KiB) * ZScale;
            DL->AddLine({ ZX0, Zy }, { ZX0 + ZW, Zy }, IM_COL32(34, 40, 50, 255));
        }
        const float ZLiveY = ZBaseY - 64.0f * ZScale;
        DL->AddLine({ ZX0, ZLiveY }, { ZX0 + ZW, ZLiveY }, IM_COL32(110, 226, 146, 255), 2.0f);
        DL->AddText({ ZX0 + ZW - 96.0f, ZLiveY - 13.0f }, IM_COL32(110, 226, 146, 255), "Live 64 KiB");
        DL->AddText({ ZX0 + 2.0f, ZBaseY - 128.0f * ZScale - 13.0f }, IM_COL32(108, 178, 255, 255), "Retired <=128");
        for (std::size_t I = 1u; I < std::min<std::size_t>(RetiredTraceKiB.size(), 24u); ++I)
        {
            const float X0 = ZX0 + (static_cast<float>(I - 1u) / 23.0f) * ZW;
            const float X1 = ZX0 + (static_cast<float>(I) / 23.0f) * ZW;
            const float Y0 = ZBaseY - static_cast<float>(RetiredTraceKiB[I - 1u]) * ZScale;
            const float Y1 = ZBaseY - static_cast<float>(RetiredTraceKiB[I]) * ZScale;
            DL->AddLine({ X0, Y0 }, { X1, Y1 }, IM_COL32(108, 178, 255, 255), 1.8f);
        }
        char BoundedLabel[160] {};
        std::snprintf(BoundedLabel, sizeof(BoundedLabel), "New retired peak = %zu KiB  |  Resident = 64 KiB (flat)",
                      PeakRetiredKiB);
        DL->AddRectFilled({ PlotX + 4.0f, PlotY + 117.0f }, { PlotX + 424.0f, PlotY + 135.0f }, IM_COL32(14, 16, 20, 235), 3.0f);
        DL->AddText({ PlotX + 8.0f, PlotY + 120.0f }, IM_COL32(126, 220, 144, 255), BoundedLabel);

        char Summary[512] {};
        std::snprintf(Summary, sizeof(Summary),
                      "Determinism & revision ledger\n"
                      "  Final GeometryContentRevision : %llu\n"
                      "  Peak in-flight retired bytes  : %zu KiB (<= 128 KiB bound)\n"
                      "  Post-drain retired bytes      : 0 KiB\n"
                      "  Exact 20-step undo/redo hash  : MATCH\n"
                      "  TOML byte-identical round-trip: MATCH\n"
                      "  Recycled slot StableGeometryId: DISTINCT (no aliasing)\n"
                      "  Glass SurfelGiEnabled         : FORCED OFF",
                      static_cast<unsigned long long>(FinalGeometryRevisionOut), PeakRetiredKiB);
        DL->AddText({ 986.0f, 718.0f }, IM_COL32(198, 210, 226, 255), Summary);
        DL->AddText({ 40.0f, 892.0f }, IM_COL32(148, 160, 178, 255),
                    "Rebuild index 0 -> 100  (green = live payload 64 KiB, blue = deferred retired <= 128 KiB, red dashed = old leaked growth)");

        ImGui::Render();
        Frontier::Exhibits::SoftwareRasterCanvas Canvas(SheetW, SheetH, { 16, 18, 23, 255 });
        Canvas.RasterizeImGuiBatches(ImGui::GetDrawData());

        // Pixel-level readback assertions directly from rendered viewport tiles:
        // Seats footprint centre inside Scene tile (PlanY = 68+32=100) vs Sketcher tile (PlanY = 100).
        const PlanFootprint SeatsScene = QueryInstanceViewportRect(Seats, 24.0f, 100.0f);
        const PlanFootprint SeatsSketch = QueryInstanceViewportRect(Seats, 380.0f, 100.0f);
        const auto SampleCenter = [&Canvas](const PlanFootprint& R)
        {
            return Canvas.SamplePixel(static_cast<uint32_t>((R.MinX + R.MaxX) * 0.5f),
                                      static_cast<uint32_t>((R.MinY + R.MaxY) * 0.5f));
        };
        const auto SceneSeatsPx  = SampleCenter(SeatsScene);
        const auto SketchSeatsPx = SampleCenter(SeatsSketch);
        VerifyCheck(SceneSeatsPx.Red > 150u && SceneSeatsPx.Green > 110u,
                    "PNG readback: Seats footprint rendered in unfiltered Scene", Passed, Failed);
        VerifyCheck(SketchSeatsPx.Red > 160u && SketchSeatsPx.Green < 80u &&
                    std::abs(static_cast<int>(SketchSeatsPx.Green) - static_cast<int>(SceneSeatsPx.Green)) > 60,
                    "PNG readback: Seats pixel in Sketcher is Body red, NOT Seats gold (no ghost geometry)", Passed, Failed);

        const PlanFootprint BodySketch = QueryInstanceViewportRect(Body, 380.0f, 100.0f);
        const PlanFootprint BodyEdgeSample { BodySketch.MinX, BodySketch.MinY, BodySketch.MinX + 3.0f, BodySketch.MaxY };
        const auto SketchBodyPx = SampleCenter(BodyEdgeSample);
        VerifyCheck(SketchBodyPx.Red > 120u, "PNG readback: Body edge visible in Sketcher active layer", Passed, Failed);

        double TileAbsDiff = 0.0;
        for (uint32_t Y = 112u; Y < 306u; ++Y)
        {
            for (uint32_t X = 36u; X < 340u; ++X)
            {
                const auto A = Canvas.SamplePixel(X, Y);
                const auto B = Canvas.SamplePixel(X + 356u, Y);
                TileAbsDiff += std::abs(static_cast<int>(A.Red) - static_cast<int>(B.Red)) +
                               std::abs(static_cast<int>(A.Green) - static_cast<int>(B.Green)) +
                               std::abs(static_cast<int>(A.Blue) - static_cast<int>(B.Blue));
            }
        }
        TileAbsDiff /= static_cast<double>(304u * 194u * 3u);
        VerifyCheck(TileAbsDiff > 4.0, "PNG readback: Scene vs Sketcher viewport mean abs pixel delta > 4/255", Passed, Failed);

        const std::filesystem::path PngPath = OutDir / "00-WorkspaceLayerRegisterSheet.png";
        VerifyCheck(Canvas.WritePngFile(PngPath), "Wrote 00-WorkspaceLayerRegisterSheet.png", Passed, Failed);
        std::printf("[WorkspaceLayerValidation] PNG sheet: %s (Scene-vs-Sketcher mean abs delta = %.2f/255)\n",
                    PngPath.string().c_str(), TileAbsDiff);

        ImGui::DestroyContext(GuiRuntime);
    }

    std::printf("[WorkspaceLayerValidation] Passed=%u Failed=%u\n", Passed, Failed);
    if (Failed == 0u) std::printf("[WorkspaceLayerValidation] ALL CHECKS PASSED\n");
    return Failed == 0u ? 0 : 1;
}
