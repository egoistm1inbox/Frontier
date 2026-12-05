/*============================================================================================================================================
                                                          SKETCHERCOMPONENTSCHEMA.H
============================================================================================================================================*/
// 🧩 Modular component schema saved inside .solidarc: typed controls (lengths, angles, counts, toggles, colour channels) with gates

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                    INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include <cstdint>
#include <string>
#include <string_view>
#include <vector>

namespace Frontier::Workspaces::Sketcher
{

//------------------------------------------------------------------------------------------------------------------------
//                                                    ENUMS
//------------------------------------------------------------------------------------------------------------------------

// 📝 What a control edits and how the Inspector draws it. Length / Angle / Count read Amount within [Low, High]
//    (Count rounds to whole numbers); Toggle reads Amount > 0.5; Colour reads Tint + Finish and ignores Amount.
enum class SketcherControlCategory : uint8_t
{
    Length = 0,                                                                              // [len] - Metres
    Angle  = 1,                                                                              // [deg] - Degrees
    Count  = 2,                                                                              // [-]   - Whole number
    Toggle = 3,                                                                              // [-]   - On / off (gates controls)
    Colour = 4,                                                                              // [-]   - sRGB tint channel
};

// 📝 Optical model of a colour channel's tinted matcap (mirrors the analytic matcap finishes).
enum class SketcherTintFinish : uint8_t
{
    Metal   = 0,                                                                             // Tinted reflection only
    Brushed = 1,                                                                             // Metal blurred along screen x
    Plastic = 2,                                                                             // Diffuse base + white Fresnel
    Paint   = 3,                                                                             // Plastic base + sharp clear coat
};

//------------------------------------------------------------------------------------------------------------------------
//                                                    STRUCTS
//------------------------------------------------------------------------------------------------------------------------

struct SketcherControlTint
{
    double Red   = 0.5;                                                                      // [0-1] - Display-referred sRGB
    double Green = 0.5;                                                                      // [0-1] - Display-referred sRGB
    double Blue  = 0.5;                                                                      // [0-1] - Display-referred sRGB
};

// 📝 One exposed parameter. Gate names a Toggle control: while that toggle (or any toggle gating it) is off the control
//    is hidden in the Inspector and the generator skips the geometry it drives. Material is the channel name a Colour
//    control writes: the custom matcap the generator assigns to its bodies and the runtime material AutoSpace resolves.
struct SketcherComponentControl
{
    std::string             Name        = {};                                                // [-]   - Stable key ("StepCount")
    std::string             Caption     = {};                                                // [-]   - Inspector label ("Steps")
    std::string             Group       = {};                                                // [-]   - Inspector section ("Steps", "Railing")
    std::string             Description = {};                                                // [-]   - Tooltip
    SketcherControlCategory Category    = SketcherControlCategory::Length;                   // [-]   - Editor + meaning
    double                  Amount      = 0.0;                                               // [*]   - Length / angle / count / toggle
    double                  Low         = 0.0;                                               // [*]   - Lowest accepted amount
    double                  High        = 1.0;                                               // [*]   - Highest accepted amount
    std::string             Gate        = {};                                                // [-]   - Toggle control name ("" = always)
    SketcherControlTint     Tint        = {};                                                // [0-1] - Colour channel tint
    SketcherTintFinish      Finish      = SketcherTintFinish::Paint;                         // [-]   - Colour channel finish
    std::string             Material    = {};                                                // [-]   - Colour channel / matcap name
};

// 📝 Saved as [Component] in the .solidarc TOML prefix and part of the undo history. Generator names the registered
//    rebuild routine (SolidArcModularComponents); an empty Generator means the document is not a modular component.
struct SketcherComponentSchema
{
    std::string                           Generator = {};                                    // [-] - Registered rebuild routine ("Stair")
    uint32_t                              Revision  = 1;                                     // [-] - Generator layout revision
    std::vector<SketcherComponentControl> Controls  = {};                                    // [-] - Inspector order
};

//------------------------------------------------------------------------------------------------------------------------
//                                                    PUBLIC FUNCTIONS
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] inline const SketcherComponentControl* FindSketcherComponentControl(const SketcherComponentSchema& Schema, std::string_view Name) noexcept
{
    for (const SketcherComponentControl& Control : Schema.Controls)
        if (Control.Name == Name) return &Control;
    return nullptr;
}

[[nodiscard]] inline SketcherComponentControl* FindSketcherComponentControl(SketcherComponentSchema& Schema, std::string_view Name) noexcept
{
    for (SketcherComponentControl& Control : Schema.Controls)
        if (Control.Name == Name) return &Control;
    return nullptr;
}

// 📝 Open when every toggle along the Gate chain is on (depth-limited, so a cyclic chain reads as closed).
[[nodiscard]] inline bool SketcherControlOpenCondition(const SketcherComponentSchema& Schema, const SketcherComponentControl& Control) noexcept
{
    const SketcherComponentControl* Cursor = &Control;
    for (int Depth = 0; Depth < 16; ++Depth)
    {
        if (Cursor->Gate.empty()) return true;
        const SketcherComponentControl* Gate = FindSketcherComponentControl(Schema, Cursor->Gate);
        if (!Gate || Gate->Category != SketcherControlCategory::Toggle || Gate->Amount <= 0.5) return false;
        Cursor = Gate;
    }
    return false;
}

[[nodiscard]] inline std::string_view SketcherControlCategoryName(SketcherControlCategory Category) noexcept
{
    switch (Category)
    {
        case SketcherControlCategory::Length: return "Length";
        case SketcherControlCategory::Angle:  return "Angle";
        case SketcherControlCategory::Count:  return "Count";
        case SketcherControlCategory::Toggle: return "Toggle";
        case SketcherControlCategory::Colour: return "Colour";
    }
    return "Length";
}

[[nodiscard]] inline std::string_view SketcherTintFinishName(SketcherTintFinish Finish) noexcept
{
    switch (Finish)
    {
        case SketcherTintFinish::Metal:   return "Metal";
        case SketcherTintFinish::Brushed: return "Brushed";
        case SketcherTintFinish::Plastic: return "Plastic";
        case SketcherTintFinish::Paint:   return "Paint";
    }
    return "Paint";
}

[[nodiscard]] inline bool InterpretSketcherControlCategory(std::string_view Name, SketcherControlCategory& Out) noexcept
{
    for (SketcherControlCategory Candidate : { SketcherControlCategory::Length, SketcherControlCategory::Angle, SketcherControlCategory::Count,
                                               SketcherControlCategory::Toggle, SketcherControlCategory::Colour })
        if (SketcherControlCategoryName(Candidate) == Name) { Out = Candidate; return true; }
    return false;
}

[[nodiscard]] inline bool InterpretSketcherTintFinish(std::string_view Name, SketcherTintFinish& Out) noexcept
{
    for (SketcherTintFinish Candidate : { SketcherTintFinish::Metal, SketcherTintFinish::Brushed, SketcherTintFinish::Plastic, SketcherTintFinish::Paint })
        if (SketcherTintFinishName(Candidate) == Name) { Out = Candidate; return true; }
    return false;
}

} // namespace Frontier::Workspaces::Sketcher
