/*============================================================================================================================================
                                                       SOLIDARCMODULARCOMPONENTS.H
============================================================================================================================================*/
// 🧩 Registered SolidArc modular component generators: stair plus every procedural studio / garage prop, rebuilt from saved controls

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                    INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/ParametricSketcher/Document/SketcherComponentSchema.h"
#include "Engine/Workspaces/ParametricSketcher/Document/SketcherDocument.h"

#include <span>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace Frontier::Workspaces::Sketcher
{

//------------------------------------------------------------------------------------------------------------------------
//                                                    STRUCTS
//------------------------------------------------------------------------------------------------------------------------

// 📝 One registered generator. ContainerPath is relative to Content/SolidArc/ ("Props/Workstation.solidarc"); the AutoSpace
//    runtime loads the same path. SourceRoutine names the procedural AutoSpace routine the generator replaces.
struct SolidArcComponentDescriptor
{
    std::string_view Generator          = {};                                                // [-]   - Registry key ("Stair")
    std::string_view Caption            = {};                                                // [-]   - Inspector caption ("Modular stair")
    std::string_view ContainerPath      = {};                                                // [-]   - Under Content/SolidArc/
    std::string_view SourceRoutine      = {};                                                // [-]   - Replaced procedural routine ("" = new)
    std::string_view EngineeringSummary = {};                                                // [-]   - Feature provenance
    double           OrbitYawRadians    = -0.7853981633974483;                               // [rad] - Hero azimuth
    double           OrbitPitchRadians  = 0.48;                                              // [rad] - Hero elevation
};

// 📝 One saved container: a generator with control overrides on top of its defaults. Every generator has a default
//    preset at its descriptor ContainerPath; extra presets cover level placements that need another configuration
//    (the Lobby 1 / 2 grip cases are the Workstation with the desk switched off).
struct SolidArcComponentPreset
{
    std::string_view                               Generator     = {};                       // [-] - Registry key
    std::string_view                               ContainerPath = {};                       // [-] - Under Content/SolidArc/
    std::vector<std::pair<std::string_view, double>> Overrides   = {};                       // [-] - Control name → amount
};

//------------------------------------------------------------------------------------------------------------------------
//                                                    PUBLIC FUNCTIONS
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] std::span<const SolidArcComponentDescriptor> QuerySolidArcComponentDescriptors() noexcept;
[[nodiscard]] const SolidArcComponentDescriptor*           FindSolidArcComponentDescriptor(std::string_view Generator) noexcept;

[[nodiscard]] const std::vector<SolidArcComponentPreset>& QuerySolidArcComponentPresets();
[[nodiscard]] SketcherComponentSchema                     ConstructSolidArcPresetSchema(const SolidArcComponentPreset& Preset);

// The generator's controls at their defaults (empty schema for an unknown generator).
[[nodiscard]] SketcherComponentSchema ConstructSolidArcComponentSchema(std::string_view Generator);

// 📝 Builds a fresh document from Schema: every amount is clamped to [Low, High] (counts rounded), the colour channels
//    become tint:rrggbb:Finish custom matcaps, gated geometry is skipped while its toggle chain is off, and the clamped
//    schema is stored in Document.Component. A refusal (kernel or audit) lands in OutFailureDiagnostic.
[[nodiscard]] SketcherDocument ConstructSolidArcComponentDocument(const SketcherComponentSchema& Schema, std::string& OutFailureDiagnostic);

// 📝 Undoable rebuilds (one history entry, adopted through AdoptSketcherPreview so undo restores tree, bodies and controls):
//    AssignSketcherComponentControl edits one Length / Angle / Count / Toggle amount; ReplaceSketcherComponent swaps in a whole
//    schema (Inspector reset, or a new generator chosen from the registry). Colour edits use AssignSketcherComponentTint.
[[nodiscard]] SketcherCommandOutcome AssignSketcherComponentControl(SketcherDocument& Document, const std::string& Control, double Amount);
[[nodiscard]] SketcherCommandOutcome ReplaceSketcherComponent(SketcherDocument& Document, const SketcherComponentSchema& Schema, const std::string& Label);

// Live drag preview: the document Schema with Control set to Amount would rebuild into (no history; refusal in OutRefusal).
[[nodiscard]] SketcherDocument StageSketcherComponentControl(const SketcherDocument& Document, const std::string& Control, double Amount, std::string& OutRefusal);

} // namespace Frontier::Workspaces::Sketcher
