/*============================================================================================================================================
                                                      SOLIDARCMODULARCOMPONENTS.CPP
============================================================================================================================================*/
// 🧩 Registered SolidArc modular component generators: stair plus every procedural set / garage prop, rebuilt from saved controls

//------------------------------------------------------------------------------------------------------------------------
//                                                    INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/ParametricSketcher/Document/SolidArcModularComponents.h"

#include "Engine/Workspaces/ParametricSketcher/Document/SolidArcFeatureAuthoring.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <string>
#include <utility>
#include <vector>

namespace Frontier::Workspaces::Sketcher
{

namespace
{

using namespace Frontier::GeometrySpace::Parametric;
using namespace Frontier::Workspaces::Sketcher::SolidArcAuthoring;

//------------------------------------------------------------------------------------------------------------------------
//                                                 CONTROL CONSTRUCTION
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] SketcherControlTint TintFromHex(uint32_t Hex) noexcept
{
    return { double((Hex >> 16u) & 0xFFu) / 255.0, double((Hex >> 8u) & 0xFFu) / 255.0, double(Hex & 0xFFu) / 255.0 };
}

[[nodiscard]] SketcherComponentControl ConstructAmountControl(
    SketcherControlCategory Category,
    std::string             Name,
    std::string             Caption,
    std::string             Group,
    double                  Amount,
    double                  Low,
    double                  High,
    std::string             Gate        = {},
    std::string             Description = {})
{
    SketcherComponentControl Control;
    Control.Name        = std::move(Name);
    Control.Caption     = std::move(Caption);
    Control.Group       = std::move(Group);
    Control.Description = std::move(Description);
    Control.Category    = Category;
    Control.Amount      = Amount;
    Control.Low         = Low;
    Control.High        = High;
    Control.Gate        = std::move(Gate);
    return Control;
}

[[nodiscard]] SketcherComponentControl LengthControl(std::string Name, std::string Caption, std::string Group, double Amount, double Low, double High,
                                                     std::string Gate = {}, std::string Description = {})
{
    return ConstructAmountControl(SketcherControlCategory::Length, std::move(Name), std::move(Caption), std::move(Group), Amount, Low, High, std::move(Gate),
                                  std::move(Description));
}

[[nodiscard]] SketcherComponentControl AngleControl(std::string Name, std::string Caption, std::string Group, double Amount, double Low, double High,
                                                    std::string Gate = {}, std::string Description = {})
{
    return ConstructAmountControl(SketcherControlCategory::Angle, std::move(Name), std::move(Caption), std::move(Group), Amount, Low, High, std::move(Gate),
                                  std::move(Description));
}

[[nodiscard]] SketcherComponentControl CountControl(std::string Name, std::string Caption, std::string Group, int Amount, int Low, int High,
                                                    std::string Gate = {}, std::string Description = {})
{
    return ConstructAmountControl(SketcherControlCategory::Count, std::move(Name), std::move(Caption), std::move(Group), Amount, Low, High, std::move(Gate),
                                  std::move(Description));
}

[[nodiscard]] SketcherComponentControl ToggleControl(std::string Name, std::string Caption, std::string Group, bool Enabled, std::string Gate = {},
                                                     std::string Description = {})
{
    return ConstructAmountControl(SketcherControlCategory::Toggle, std::move(Name), std::move(Caption), std::move(Group), Enabled ? 1.0 : 0.0, 0.0, 1.0,
                                  std::move(Gate), std::move(Description));
}

[[nodiscard]] SketcherComponentControl ColourControl(std::string Name, std::string Caption, uint32_t Hex, SketcherTintFinish Finish, std::string Material,
                                                     std::string Gate = {})
{
    SketcherComponentControl Control;
    Control.Name     = std::move(Name);
    Control.Caption  = std::move(Caption);
    Control.Group    = "Colours";
    Control.Category = SketcherControlCategory::Colour;
    Control.Tint     = TintFromHex(Hex);
    Control.Finish   = Finish;
    Control.Material = std::move(Material);
    Control.Gate     = std::move(Gate);
    return Control;
}

//------------------------------------------------------------------------------------------------------------------------
//                                                 CONTROL INTERPRETATION
//------------------------------------------------------------------------------------------------------------------------

// 📝 Generators read clamped amounts by name; a missing name reads the fallback (never happens after normalisation).
struct ControlReader
{
    const SketcherComponentSchema& Schema;

    [[nodiscard]] double Length(std::string_view Name, double Fallback = 0.0) const noexcept
    {
        const SketcherComponentControl* Control = FindSketcherComponentControl(Schema, Name);
        return Control ? Control->Amount : Fallback;
    }

    [[nodiscard]] double Radians(std::string_view Name, double Fallback = 0.0) const noexcept
    {
        return Length(Name, Fallback) * DegToRad;
    }

    [[nodiscard]] int Count(std::string_view Name, int Fallback = 0) const noexcept
    {
        const SketcherComponentControl* Control = FindSketcherComponentControl(Schema, Name);
        return Control ? int(std::lround(Control->Amount)) : Fallback;
    }

    // On only while the toggle itself is on and its whole gate chain is open.
    [[nodiscard]] bool Toggle(std::string_view Name) const noexcept
    {
        const SketcherComponentControl* Control = FindSketcherComponentControl(Schema, Name);
        return Control && Control->Amount > 0.5 && SketcherControlOpenCondition(Schema, *Control);
    }
};

//------------------------------------------------------------------------------------------------------------------------
//                                               ORIENTED B-REP PRIMITIVE AUTHORING
//------------------------------------------------------------------------------------------------------------------------

// 📝 Right-handed body frame (Along × Across = Normal) used for oriented blocks.
struct BodyAxes
{
    Vector3 Along  = { 1.0, 0.0, 0.0 };                                                      // [-] - Half.X direction
    Vector3 Across = { 0.0, 1.0, 0.0 };                                                      // [-] - Half.Y direction
    Vector3 Normal = { 0.0, 0.0, 1.0 };                                                      // [-] - Half.Z direction (extrusion)
};

// RightHandedYUp (x, y, z) → RightHandedZUp (x, −z, y): the procedural AutoSpace props were authored Y-up.
[[nodiscard]] Vector3 ConvertHtmlToSolidArc(Vector3 Html) noexcept
{
    return { Html.X, -Html.Z, Html.Y };
}

// Roll about z → pitch about x → yaw about y, exactly as StudioProceduralSurface RotateHtmlYUpVector.
[[nodiscard]] Vector3 RotateHtmlVector(Vector3 Point, double Pitch, double Yaw, double Roll) noexcept
{
    double X = Point.X, Y = Point.Y, Z = Point.Z;
    if (std::abs(Roll) > 1.0e-9)
    {
        const double Nx = X * std::cos(Roll) - Y * std::sin(Roll);
        const double Ny = X * std::sin(Roll) + Y * std::cos(Roll);
        X = Nx; Y = Ny;
    }
    if (std::abs(Pitch) > 1.0e-9)
    {
        const double Ny = Y * std::cos(Pitch) - Z * std::sin(Pitch);
        const double Nz = Y * std::sin(Pitch) + Z * std::cos(Pitch);
        Y = Ny; Z = Nz;
    }
    if (std::abs(Yaw) > 1.0e-9)
    {
        const double Nx = X * std::cos(Yaw) + Z * std::sin(Yaw);
        const double Nz = -X * std::sin(Yaw) + Z * std::cos(Yaw);
        X = Nx; Z = Nz;
    }
    return { X, Y, Z };
}

// Unit vector perpendicular to Direction (stable for any direction).
[[nodiscard]] Vector3 ResolvePerpendicular(Vector3 Direction) noexcept
{
    const Vector3 Helper = std::abs(Direction.Z) < 0.9 ? Vector3{ 0.0, 0.0, 1.0 } : Vector3{ 1.0, 0.0, 0.0 };
    return Normalize(Cross(Helper, Direction));
}

// 📝 Every primitive is its own body (Separate): props are assemblies of touching parts, so no Boolean ever meets a
//    coincident face (see SolidArcCommercialEquipmentReport). Material is the colour channel / matcap name.
struct ComponentAuthoring
{
    EquipmentBuildRecorder& Recorder;

    [[nodiscard]] bool HealthyCondition() const noexcept { return Recorder.HealthyCondition; }

    void Style(const std::string& Body, const std::string& Caption, const std::string& Material)
    {
        if (!Recorder.HealthyCondition || Body.empty()) return;
        SketcherDocument& Document = Recorder.Document;
        Document.Captions[Body]               = Caption;
        Document.Appearance.BodyMatcaps[Body] = Material;
        for (SketcherBodyFigures& Figures : Document.Summary.Bodies)
            if (Figures.Key == Body) Figures.Caption = Caption;
    }

    // Box centred on Centre with half extents Half along Axes (Z-up metres).
    std::string Block(Vector3 Centre, Vector3 Half, const std::string& Material, const std::string& Caption, const BodyAxes& Axes = {}, double CornerRadius = 0.0)
    {
        if (!Recorder.HealthyCondition) return {};
        if (Half.X <= 1.0e-5 || Half.Y <= 1.0e-5 || Half.Z <= 1.0e-5) return {};
        const OrthonormalBasis Plane = ConstructCustomBasis(Centre - Axes.Normal * Half.Z, Axes.Along, Axes.Across);
        const double SafeCorner = std::min(CornerRadius, 0.45 * std::min(Half.X, Half.Y));
        const std::string Body = Recorder.ExtrudeCenteredRect(Plane, 0.0, 0.0, 2.0 * Half.X, 2.0 * Half.Y, SafeCorner, SketchCornerShape::Fillet, 2.0 * Half.Z,
                                                              FeatureCombination::Separate, {}, Caption.c_str());
        Style(Body, Caption, Material);
        return Body;
    }

    // Procedural AutoSpace AddBox(Centre, Half, Rx, Ry, Rz) in Y-up coordinates, rebuilt as an oriented SolidArc block.
    std::string HtmlBlock(Vector3 HtmlCentre, Vector3 HtmlHalf, const std::string& Material, const std::string& Caption, double Pitch = 0.0, double Yaw = 0.0,
                          double Roll = 0.0, double CornerRadius = 0.0)
    {
        const Vector3 FrameX = ConvertHtmlToSolidArc(RotateHtmlVector({ 1.0, 0.0, 0.0 }, Pitch, Yaw, Roll));
        const Vector3 FrameY = ConvertHtmlToSolidArc(RotateHtmlVector({ 0.0, 1.0, 0.0 }, Pitch, Yaw, Roll));
        const Vector3 FrameZ = ConvertHtmlToSolidArc(RotateHtmlVector({ 0.0, 0.0, 1.0 }, Pitch, Yaw, Roll));
        // 💡 (FrameX, −FrameZ, FrameY) is right-handed and equals the world axes when unrotated.
        const BodyAxes Axes = { FrameX, FrameZ * -1.0, FrameY };
        return Block(ConvertHtmlToSolidArc(HtmlCentre), { HtmlHalf.X, HtmlHalf.Z, HtmlHalf.Y }, Material, Caption, Axes, CornerRadius);
    }

    // Exact cylinder (equal radii) or revolved frustum / cone between Start and End.
    std::string Tube(Vector3 Start, Vector3 End, double StartRadius, double EndRadius, const std::string& Material, const std::string& Caption)
    {
        if (!Recorder.HealthyCondition) return {};
        const Vector3 Span     = End - Start;
        const double  Distance = Length(Span);
        if (Distance <= 1.0e-5 || std::max(StartRadius, EndRadius) <= 1.0e-5) return {};
        const Vector3 Direction = Span * (1.0 / Distance);
        const Vector3 Across    = ResolvePerpendicular(Direction);
        std::string   Body;
        if (std::abs(StartRadius - EndRadius) < 1.0e-5)
        {
            const OrthonormalBasis Plane = ConstructCustomBasis(Start, Across, Cross(Direction, Across));
            Body = Recorder.ExtrudeCircle(Plane, 0.0, 0.0, StartRadius, Distance, FeatureCombination::Separate, {}, Caption.c_str());
        }
        else
        {
            const OrthonormalBasis Meridian = ConstructCustomBasis(Start, Across, Direction);
            std::vector<Vector2> Section = { { 0.0, 0.0 }, { StartRadius, 0.0 } };
            if (EndRadius > 1.0e-5) Section.push_back({ EndRadius, Distance });
            Section.push_back({ 0.0, Distance });
            if (StartRadius <= 1.0e-5) Section.erase(Section.begin() + 1);
            Body = Recorder.RevolveMeridian(Meridian, Section, TwoPiValue, FeatureCombination::Separate, {}, Caption.c_str());
        }
        Style(Body, Caption, Material);
        return Body;
    }

    std::string HtmlTube(Vector3 HtmlStart, Vector3 HtmlEnd, double StartRadius, double EndRadius, const std::string& Material, const std::string& Caption)
    {
        return Tube(ConvertHtmlToSolidArc(HtmlStart), ConvertHtmlToSolidArc(HtmlEnd), StartRadius, EndRadius, Material, Caption);
    }

    // Exact torus: tube circle of radius Minor swept at radius Major about Axis through Centre.
    std::string Ring(Vector3 Centre, Vector3 Axis, double Major, double Minor, const std::string& Material, const std::string& Caption)
    {
        if (!Recorder.HealthyCondition || Major <= Minor || Minor <= 1.0e-5) return {};
        const Vector3          Direction = Normalize(Axis);
        const OrthonormalBasis Meridian  = ConstructCustomBasis(Centre, ResolvePerpendicular(Direction), Direction);
        const std::string Body = Recorder.RevolveCircleSection(Meridian, Major, 0.0, Minor, TwoPiValue, FeatureCombination::Separate, {}, Caption.c_str());
        Style(Body, Caption, Material);
        return Body;
    }

    // Hollow cylinder (annulus extruded Height along Axis from the base centre).
    std::string Sleeve(Vector3 BaseCentre, Vector3 Axis, double Outer, double Inner, double Height, const std::string& Material, const std::string& Caption)
    {
        if (!Recorder.HealthyCondition || Inner <= 1.0e-5 || Outer <= Inner || Height <= 1.0e-5) return {};
        const Vector3 Direction = Normalize(Axis);
        const Vector3 Across    = ResolvePerpendicular(Direction);
        SketcherConstructRequest Request;
        Request.Kind           = SketcherConstructCategory::Tube;
        Request.Combination    = Recorder.ResolveInitialOrSeparate(FeatureCombination::Separate);
        Request.PlaneCondition = true;
        Request.Plane          = ConstructCustomBasis(BaseCentre, Across, Cross(Direction, Across));
        Request.Position       = { 0.0, 0.0, 0.0 };
        Request.Radius         = Outer;
        Request.Inner          = Inner;
        Request.Height         = Height;
        if (!Recorder.RecordOutcome(ConstructSketcherPrimitive(Recorder.Document, Request), Caption.c_str())) return {};
        const std::string Body = Recorder.LatestBodyKey();
        Style(Body, Caption, Material);
        return Body;
    }

    std::string Ball(Vector3 Centre, double Radius, const std::string& Material, const std::string& Caption)
    {
        if (!Recorder.HealthyCondition || Radius <= 1.0e-5) return {};
        SketcherConstructRequest Request;
        Request.Kind        = SketcherConstructCategory::Sphere;
        Request.Combination = Recorder.ResolveInitialOrSeparate(FeatureCombination::Separate);
        Request.Position    = Centre;
        Request.Radius      = Radius;
        if (!Recorder.RecordOutcome(ConstructSketcherPrimitive(Recorder.Document, Request), Caption.c_str())) return {};
        const std::string Body = Recorder.LatestBodyKey();
        Style(Body, Caption, Material);
        return Body;
    }

    // Closed outline (plane coordinates) extruded Thickness along the plane normal.
    std::string Plate(const OrthonormalBasis& Plane, const std::vector<Vector2>& Outline, double Thickness, const std::string& Material, const std::string& Caption)
    {
        if (!Recorder.HealthyCondition || Outline.size() < 3 || Thickness <= 1.0e-5) return {};
        const std::string Body = Recorder.ExtrudeClosedPolyline(Plane, Outline, 0.0, SketchCornerShape::Fillet, Thickness, FeatureCombination::Separate, {},
                                                                Caption.c_str());
        Style(Body, Caption, Material);
        return Body;
    }

    // Round cable swept along a G1-filleted path on a plane (floor runs: ConstructBasisXY at the cable height).
    std::string Cable(const OrthonormalBasis& Plane, const std::vector<Vector2>& Path, double BendRadius, double Radius, const std::string& Material,
                      const std::string& Caption)
    {
        if (!Recorder.HealthyCondition || Path.size() < 2 || Radius <= 1.0e-5) return {};
        const std::string Body = Recorder.SweepBentPipe(Plane, Path, std::max(BendRadius, 3.6 * Radius), Radius, FeatureCombination::Separate, {}, Caption.c_str());
        Style(Body, Caption, Material);
        return Body;
    }
};

[[nodiscard]] std::string Numbered(const char* Stem, int Index)
{
    return std::string(Stem) + " " + (Index + 1 < 10 ? "0" : "") + std::to_string(Index + 1);
}

//------------------------------------------------------------------------------------------------------------------------
//                                          1. MODULAR STAIR (TREADS · RISERS · STRINGERS · RAILING)
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] SketcherComponentSchema ConstructStairSchema()
{
    SketcherComponentSchema Schema;
    Schema.Generator = "Stair";
    Schema.Controls  = {
        CountControl("StepCount", "Steps", "Steps", 12, 2, 32, {}, "Number of treads (the last one is the landing level)"),
        LengthControl("StepWidth", "Width", "Steps", 1.0, 0.6, 3.0, {}, "Tread width across the flight"),
        LengthControl("StepLength", "Step length", "Steps", 0.28, 0.2, 0.45, {}, "Going: horizontal advance per step"),
        LengthControl("StepRise", "Step rise", "Steps", 0.175, 0.12, 0.22, {}, "Vertical rise per step"),
        LengthControl("StepThickness", "Thickness", "Steps", 0.04, 0.02, 0.1, {}, "Tread slab thickness"),
        LengthControl("Nosing", "Nosing", "Steps", 0.025, 0.0, 0.05, {}, "Tread overhang past the riser line"),
        ToggleControl("Risers", "Closed risers", "Steps", true, {}, "Vertical boards closing each step"),
        LengthControl("RiserThickness", "Riser thickness", "Steps", 0.018, 0.01, 0.04, "Risers"),
        ToggleControl("Stringers", "Stringers", "Structure", true, {}, "Side carriage plates along the pitch line"),
        LengthControl("StringerThickness", "Stringer thickness", "Structure", 0.05, 0.03, 0.1, "Stringers"),
        LengthControl("StringerDepth", "Stringer depth", "Structure", 0.26, 0.18, 0.4, "Stringers", "Plate depth measured square to the pitch line"),
        ToggleControl("Railing", "Railing", "Railing", true, {}, "Handrail with balusters (reveals the railing controls)"),
        CountControl("RailingSides", "Railing sides", "Railing", 1, 1, 2, "Railing", "1 = right (+x) side · 2 = both sides"),
        LengthControl("RailingHeight", "Rail height", "Railing", 0.9, 0.75, 1.2, "Railing", "Handrail centre above the nosing line"),
        LengthControl("HandrailRadius", "Handrail radius", "Railing", 0.025, 0.015, 0.04, "Railing"),
        CountControl("BalustersPerStep", "Balusters / step", "Railing", 1, 0, 3, "Railing"),
        LengthControl("BalusterRadius", "Baluster radius", "Railing", 0.012, 0.006, 0.025, "Railing"),
        LengthControl("RailingInset", "Rail inset", "Railing", 0.05, 0.03, 0.15, "Railing", "Rail axis distance inside the tread edge"),
        ToggleControl("NewelPosts", "Newel posts", "Railing", true, "Railing", "Square posts at the foot and head of the rail"),
        LengthControl("NewelSize", "Newel size", "Railing", 0.09, 0.06, 0.14, "NewelPosts"),
        ColourControl("TreadColour", "Treads", 0x8a5a32, SketcherTintFinish::Paint, "StairTread"),
        ColourControl("RiserColour", "Risers", 0xebe6dc, SketcherTintFinish::Plastic, "StairRiser", "Risers"),
        ColourControl("StringerColour", "Stringers", 0x2b2f36, SketcherTintFinish::Paint, "StairStringer", "Stringers"),
        ColourControl("RailingColour", "Railing", 0xc3c8cf, SketcherTintFinish::Brushed, "StairRailing", "Railing"),
        ColourControl("NewelColour", "Newels", 0x6e4a2b, SketcherTintFinish::Paint, "StairNewel", "NewelPosts"),
    };
    return Schema;
}

// 📝 Z-up metres. The flight climbs +y from y = 0 (first riser line), width centred on x = 0, floor at z = 0. Tread i tops out
//    at (i + 1)·Rise and spans y ∈ [i·Run − Nosing, (i + 1)·Run (+ riser thickness)]; the nosing line z = Rise + y·Rise/Run
//    carries the stringer top edge and the handrail (RailingHeight above it).
void ConstructStairComponent(ComponentAuthoring& Author, const ControlReader& Read)
{
    const int    StepCount = Read.Count("StepCount", 12);
    const double Width     = Read.Length("StepWidth", 1.0);
    const double Run       = Read.Length("StepLength", 0.28);
    const double Rise      = Read.Length("StepRise", 0.175);
    const double Thickness = std::min(Read.Length("StepThickness", 0.04), 0.8 * Rise);
    const double Nosing    = Read.Length("Nosing", 0.025);
    const bool   Risers    = Read.Toggle("Risers");
    const double RiserGap  = Risers ? Read.Length("RiserThickness", 0.018) : 0.0;
    const double Slope     = Rise / Run;
    const double HalfWidth = 0.5 * Width;

    for (int Step = 0; Step < StepCount && Author.HealthyCondition(); ++Step)
    {
        const double Front = Step * Run - Nosing;
        const double Back  = (Step + 1) * Run + RiserGap;
        const double Top   = (Step + 1) * Rise;
        Author.Block({ 0.0, 0.5 * (Front + Back), Top - 0.5 * Thickness }, { HalfWidth, 0.5 * (Back - Front), 0.5 * Thickness }, "StairTread",
                     Numbered("Tread", Step));
        if (Risers && Rise - Thickness > 1.0e-3)
        {
            const double Bottom = Step * Rise;
            Author.Block({ 0.0, Step * Run + 0.5 * RiserGap, 0.5 * (Bottom + Top - Thickness) }, { HalfWidth, 0.5 * RiserGap, 0.5 * (Top - Thickness - Bottom) },
                         "StairRiser", Numbered("Riser", Step));
        }
    }

    if (Read.Toggle("Stringers"))
    {
        constexpr double Lift       = 0.04;                                                  // [m] - Stringer top above the nosing line
        const double     Thick      = Read.Length("StringerThickness", 0.05);
        const double     CosPitch   = Run / std::hypot(Run, Rise);
        const double     PlumbDepth = std::max(Read.Length("StringerDepth", 0.26) / CosPitch, Rise + Lift + 0.03);
        const double     FootEnd    = (PlumbDepth - Rise - Lift) / Slope;
        const double     HeadY      = StepCount * Run + RiserGap;
        const double     TopZ       = StepCount * Rise + Lift;
        const auto       Upper      = [&](double Y) { return Slope * Y + Rise + Lift; };
        const std::vector<Vector2> Outline = {
            { -Nosing, 0.0 },
            { FootEnd, 0.0 },
            { HeadY, Upper(HeadY) - PlumbDepth },
            { HeadY, TopZ },
            { (StepCount - 1) * Run, TopZ },
            { -Nosing, Upper(-Nosing) },
        };
        Author.Plate(ConstructBasisYZ({ HalfWidth, 0.0, 0.0 }), Outline, Thick, "StairStringer", "Stringer right");
        Author.Plate(ConstructBasisYZ({ -HalfWidth - Thick, 0.0, 0.0 }), Outline, Thick, "StairStringer", "Stringer left");
    }

    if (Read.Toggle("Railing"))
    {
        const int    Sides      = Read.Count("RailingSides", 1);
        const double Height     = Read.Length("RailingHeight", 0.9);
        const double RailRadius = Read.Length("HandrailRadius", 0.025);
        const int    PerStep    = Read.Count("BalustersPerStep", 1);
        const double PostRadius = Read.Length("BalusterRadius", 0.012);
        const double Inset      = std::min(Read.Length("RailingInset", 0.05), 0.45 * Width);
        const bool   Newels     = Read.Toggle("NewelPosts");
        const double NewelSize  = Read.Length("NewelSize", 0.09);
        const auto   RailZ      = [&](double Y) { return Slope * Y + Rise + Height; };
        for (int Side = 0; Side < Sides && Author.HealthyCondition(); ++Side)
        {
            const double      SideSign = Side == 0 ? 1.0 : -1.0;
            const double      RailX    = SideSign * (HalfWidth - Inset);
            const std::string Suffix   = Side == 0 ? " right" : " left";
            for (int Step = 0; Step < StepCount && PerStep > 0; ++Step)
            {
                for (int Post = 0; Post < PerStep; ++Post)
                {
                    const double Y = Step * Run + (Post + 0.5) * Run / PerStep;
                    Author.Tube({ RailX, Y, (Step + 1) * Rise }, { RailX, Y, RailZ(Y) }, PostRadius, PostRadius, "StairRailing",
                                Numbered("Baluster", Step * PerStep + Post) + Suffix);
                }
            }
            double RailStart = -Nosing;
            double RailEnd   = (StepCount - 0.5) * Run;
            if (Newels)
            {
                const double FootY = -Nosing - 0.5 * NewelSize - 0.01;
                const double HeadY = (StepCount - 0.5) * Run;
                const double FootTop = RailZ(FootY) + 0.08;
                const double HeadTop = RailZ(HeadY) + 0.08;
                const double HeadBase = StepCount * Rise;
                Author.Block({ RailX, FootY, 0.5 * FootTop }, { 0.5 * NewelSize, 0.5 * NewelSize, 0.5 * FootTop }, "StairNewel", "Newel foot" + Suffix, {}, 0.006);
                Author.Block({ RailX, HeadY, 0.5 * (HeadBase + HeadTop) }, { 0.5 * NewelSize, 0.5 * NewelSize, 0.5 * (HeadTop - HeadBase) }, "StairNewel",
                             "Newel head" + Suffix, {}, 0.006);
                RailStart = FootY;
                RailEnd   = HeadY;
            }
            Author.Tube({ RailX, RailStart, RailZ(RailStart) }, { RailX, RailEnd, RailZ(RailEnd) }, RailRadius, RailRadius, "StairRailing", "Handrail" + Suffix);
        }
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                       2. SET / GARAGE PROPS (PORTED FROM AUTOSPACE PROCEDURAL BUILDERS)
//------------------------------------------------------------------------------------------------------------------------

// 📝 Colour channels named exactly after the AutoSpace StudioMaterialCode they replace, with the palette's sRGB albedo,
//    so the runtime resolves a channel by name and tints it from the saved colour.
[[nodiscard]] SketcherComponentControl MaterialChannel(std::string_view Material, std::string Gate = {})
{
    struct ChannelDefault
    {
        std::string_view   Material;
        const char*        Caption;
        uint32_t           Hex;
        SketcherTintFinish Finish;
    };
    static constexpr ChannelDefault Defaults[] = {
        { "DarkMetal",         "Dark metal",      0x21252bu, SketcherTintFinish::Metal },
        { "ChromeMetal",       "Chrome",          0xd8dde5u, SketcherTintFinish::Metal },
        { "RubberMat",         "Rubber",          0x121417u, SketcherTintFinish::Plastic },
        { "PelicanCase",       "Flight case",     0x272b33u, SketcherTintFinish::Plastic },
        { "FanHousing",        "Housing",         0x3a404au, SketcherTintFinish::Paint },
        { "FanBlade",          "Blades",          0xaab3bfu, SketcherTintFinish::Brushed },
        { "CherryRedTool",     "Tool red",        0xc81e24u, SketcherTintFinish::Paint },
        { "SafetyYellow",      "Safety yellow",   0xe6a814u, SketcherTintFinish::Paint },
        { "TimberBench",       "Timber",          0x6e4a2bu, SketcherTintFinish::Paint },
        { "TetherScreen",      "Screen",          0x224c78u, SketcherTintFinish::Plastic },
        { "EmissiveDiffuser",  "Light diffuser",  0xf5f7ffu, SketcherTintFinish::Plastic },
        { "VehicleTireRubber", "Tyre rubber",     0x101114u, SketcherTintFinish::Plastic },
        { "VehicleRimAlloy",   "Rim alloy",       0xbec6d1u, SketcherTintFinish::Brushed },
        { "UmbrellaSilver",    "Silver",          0xcdd4deu, SketcherTintFinish::Brushed },
        { "StadiumSkyBlue",    "Cylinder blue",   0x25578fu, SketcherTintFinish::Paint },
    };
    for (const ChannelDefault& Entry : Defaults)
    {
        if (Entry.Material != Material) continue;
        return ColourControl(std::string(Material) + "Colour", Entry.Caption, Entry.Hex, Entry.Finish, std::string(Material), std::move(Gate));
    }
    return ColourControl(std::string(Material) + "Colour", std::string(Material), 0x808080u, SketcherTintFinish::Paint, std::string(Material), std::move(Gate));
}

// Procedural props are authored Y-up (x right, y up, z toward the viewer), like the AutoSpace builders they replace.
[[nodiscard]] Vector3 H(double X, double Y, double Z) noexcept
{
    return { X, Y, Z };
}

// Ball joint on a cable corner so consecutive straight runs read as one continuous cable.
void HtmlCableRun(ComponentAuthoring& Author, const std::vector<Vector3>& Points, double Radius, const std::string& Material, const std::string& Caption)
{
    for (size_t Index = 0; Index + 1 < Points.size(); ++Index)
    {
        Author.HtmlTube(Points[Index], Points[Index + 1], Radius, Radius, Material, Numbered(Caption.c_str(), int(Index)));
        if (Index + 2 < Points.size()) Author.Ball(ConvertHtmlToSolidArc(Points[Index + 1]), Radius, Material, Numbered((Caption + " joint").c_str(), int(Index)));
    }
}

// Floor cable on the ground plane: Y-up (x, z) waypoints swept as one G1 filleted pipe at height Lift.
void FloorCable(ComponentAuthoring& Author, const std::vector<Vector2>& HtmlXz, double Lift, double Radius, const std::string& Material, const std::string& Caption)
{
    std::vector<Vector2> Path;
    for (const Vector2& Point : HtmlXz) Path.push_back({ Point.X, -Point.Y });
    Author.Cable(ConstructBasisXY({ 0.0, 0.0, Lift }), Path, std::max(0.45, 4.0 * Radius), Radius, Material, Caption);
}

//------------------------------------------------------------------------------------------------------------------------
//                                                 2a. TETHER WORKSTATION
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] SketcherComponentSchema ConstructWorkstationSchema()
{
    SketcherComponentSchema Schema;
    Schema.Generator = "Workstation";
    Schema.Controls  = {
        ToggleControl("Desk", "Desk", "Desk", true, {}, "Tether desk with cross-braced legs"),
        LengthControl("DeskWidth", "Desk width", "Desk", 1.48, 0.9, 2.4, "Desk"),
        LengthControl("DeskDepth", "Desk depth", "Desk", 0.72, 0.5, 1.1, "Desk"),
        LengthControl("DeskHeight", "Desk height", "Desk", 0.78, 0.6, 1.1, "Desk"),
        ToggleControl("Laptop", "Tether laptop", "Desk", true, "Desk", "Laptop, tilted screen and capture drive"),
        ToggleControl("FlightCases", "Flight cases", "Cases", true, {}, "Pelican cases beside the desk"),
        CountControl("CaseRibs", "Lid ribs", "Cases", 5, 0, 9, "FlightCases"),
        ToggleControl("CoiledCables", "Coiled cable", "Cables", true, {}, "Floor coil with a lead running off-set"),
        LengthControl("CoilRadius", "Coil radius", "Cables", 0.26, 0.15, 0.45, "CoiledCables"),
        MaterialChannel("DarkMetal"),
        MaterialChannel("TetherScreen", "Laptop"),
        MaterialChannel("PelicanCase"),
        MaterialChannel("ChromeMetal", "FlightCases"),
        MaterialChannel("RubberMat", "CoiledCables"),
    };
    return Schema;
}

void ConstructWorkstationComponent(ComponentAuthoring& Author, const ControlReader& Read)
{
    const bool   Desk = Read.Toggle("Desk");
    const double Dw   = Read.Length("DeskWidth", 1.48);
    const double Dd   = Read.Length("DeskDepth", 0.72);
    const double Dh   = Read.Length("DeskHeight", 0.78);
    if (Desk)
    {
        Author.HtmlBlock(H(0.0, Dh, 0.0), H(Dw * 0.5, 0.024, Dd * 0.5), "DarkMetal", "Desk top", 0.0, 0.0, 0.0, 0.01);
        int Leg = 0;
        for (const double Sx : { -1.0, 1.0 })
        {
            for (const double Sz : { -1.0, 1.0 })
            {
                const double Tx = Sx * Dw * 0.44, Tz = Sz * Dd * 0.40;
                const double Fx = Sx * Dw * 0.49, Fz = Sz * Dd * 0.46;
                Author.HtmlTube(H(Tx, Dh - 0.02, Tz), H(Fx, 0.01, Fz), 0.0085, 0.0085, "DarkMetal", Numbered("Desk leg", Leg));
                Author.HtmlTube(H(Tx - Sx * 0.04, Dh - 0.02, Tz), H(Fx, 0.01, Fz), 0.008, 0.008, "DarkMetal", Numbered("Desk brace", Leg));
                ++Leg;
            }
        }
        if (Read.Toggle("Laptop"))
        {
            Author.HtmlBlock(H(-0.12, Dh + 0.032, 0.02), H(0.22, 0.009, 0.15), "DarkMetal", "Laptop base", 0.0, -0.18, 0.0);
            Author.HtmlBlock(H(-0.14, Dh + 0.150, -0.13), H(0.22, 0.135, 0.008), "DarkMetal", "Laptop lid", -0.22, -0.18, 0.0);
            Author.HtmlBlock(H(-0.135, Dh + 0.150, -0.12), H(0.20, 0.118, 0.004), "TetherScreen", "Laptop screen", -0.22, -0.18, 0.0);
            Author.HtmlBlock(H(0.36, Dh + 0.045, 0.06), H(0.11, 0.025, 0.08), "PelicanCase", "Capture drive", 0.0, 0.22, 0.0, 0.006);
        }
    }

    if (Read.Toggle("FlightCases"))
    {
        const double Cx = Desk ? Dw * 0.52 + 0.28 : 0.0;
        const double Cz = Desk ? -0.12 : 0.0;
        Author.HtmlBlock(H(Cx, 0.18, Cz), H(0.34, 0.18, 0.24), "PelicanCase", "Flight case wide", 0.0, 0.15, 0.0, 0.02);
        const int Ribs = Read.Count("CaseRibs", 5);
        for (int Rib = 0; Rib < Ribs; ++Rib)
        {
            const double Offset = (Rib - 0.5 * (Ribs - 1)) * 0.11;
            // The rib sits on the rotated lid: offset along the case's own x axis (yaw 0.15).
            Author.HtmlBlock(H(Cx + Offset * std::cos(0.15), 0.368, Cz - Offset * std::sin(0.15)), H(0.018, 0.01, 0.22), "DarkMetal", Numbered("Lid rib", Rib), 0.0,
                             0.15, 0.0);
        }
        Author.HtmlBlock(H(Cx - 0.44, 0.26, Cz - 0.22), H(0.16, 0.26, 0.20), "PelicanCase", "Flight case tall", 0.0, -0.24, 0.0, 0.02);
        Author.HtmlTube(H(Cx - 0.44, 0.53, Cz - 0.28), H(Cx - 0.44, 0.53, Cz - 0.16), 0.012, 0.012, "ChromeMetal", "Case handle");
    }

    if (Read.Toggle("CoiledCables"))
    {
        const double Cx    = Desk ? -Dw * 0.48 : 0.42;
        const double Cz    = Desk ? 0.38 : 0.28;
        const double Coil  = Read.Length("CoilRadius", 0.26);
        Author.Ring(ConvertHtmlToSolidArc(H(Cx, 0.014, Cz)), { 0.0, 0.0, 1.0 }, Coil, 0.012, "RubberMat", "Cable coil");
        Author.HtmlTube(H(Cx - Coil, 0.014, Cz), H(Cx - Coil - 0.89, 0.014, Cz - 0.65), 0.011, 0.011, "RubberMat", "Cable lead");
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                                    2b. WIND FAN
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] SketcherComponentSchema ConstructWindFanSchema()
{
    SketcherComponentSchema Schema;
    Schema.Generator = "WindFan";
    Schema.Controls  = {
        LengthControl("StandHeight", "Hub height", "Stand", 1.28, 0.9, 2.0, {}, "Fan hub above the floor"),
        LengthControl("FanRadius", "Fan radius", "Drum", 0.52, 0.3, 0.8),
        AngleControl("TiltDeg", "Tilt", "Drum", -4.0, -30.0, 30.0, {}, "Drum pitch about the yoke pivots"),
        CountControl("BladeCount", "Blades", "Drum", 5, 3, 8),
        ToggleControl("Cage", "Guard cage", "Drum", true, {}, "Concentric guard rings with radial spokes (reveals cage controls)"),
        CountControl("CageRings", "Cage rings", "Drum", 3, 1, 5, "Cage"),
        CountControl("CageSpokes", "Cage spokes", "Drum", 8, 4, 16, "Cage"),
        ToggleControl("PowerCable", "Power cable", "Stand", true),
        MaterialChannel("DarkMetal"),
        MaterialChannel("ChromeMetal"),
        MaterialChannel("RubberMat"),
        MaterialChannel("FanHousing"),
        MaterialChannel("FanBlade"),
        MaterialChannel("PelicanCase"),
    };
    return Schema;
}

void ConstructWindFanComponent(ComponentAuthoring& Author, const ControlReader& Read)
{
    const double CageR = Read.Length("FanRadius", 0.52);
    const double HubY  = std::max(Read.Length("StandHeight", 1.28), CageR + 0.45);
    const double Tilt  = Read.Radians("TiltDeg", -4.0);
    const double CosT  = std::cos(Tilt);
    const double SinT  = std::sin(Tilt);
    const auto   DrumPt = [&](double Lx, double Ly, double Lz) { return H(Lx, HubY + Ly * CosT - Lz * SinT, Ly * SinT + Lz * CosT); };
    const Vector3 DrumAxis = ConvertHtmlToSolidArc(H(0.0, -SinT, CosT));
    const Vector3 DrumU    = ConvertHtmlToSolidArc(H(1.0, 0.0, 0.0));
    const Vector3 DrumV    = ConvertHtmlToSolidArc(H(0.0, CosT, SinT));

    Author.HtmlBlock(H(0.0, 0.12, 0.0), H(0.11, 0.045, 0.11), "DarkMetal", "Stand hub", 0.0, 0.0, 0.0, 0.01);
    for (int Leg = 0; Leg < 4; ++Leg)
    {
        const double A  = Leg / 4.0 * TwoPiValue + PiValue * 0.25;
        const double Ex = std::cos(A) * 0.44;
        const double Ez = std::sin(A) * 0.44;
        Author.HtmlTube(H(0.0, 0.12, 0.0), H(Ex, 0.075, Ez), 0.022, 0.018, "DarkMetal", Numbered("Stand leg", Leg));
        Author.HtmlTube(H(Ex, 0.075, Ez), H(Ex, 0.025, Ez), 0.024, 0.024, "RubberMat", Numbered("Foot", Leg));
    }
    Author.HtmlTube(H(0.0, 0.14, 0.0), H(0.0, HubY - CageR - 0.1, 0.0), 0.028, 0.025, "ChromeMetal", "Mast");
    Author.HtmlTube(H(0.0, HubY - CageR - 0.14, 0.0), H(0.0, HubY - CageR - 0.05, 0.0), 0.036, 0.036, "DarkMetal", "Mast clamp");

    const double YokeW = CageR + 0.09;
    Author.HtmlBlock(H(0.0, HubY - CageR - 0.08, 0.0), H(YokeW, 0.02, 0.028), "FanHousing", "Yoke bridge");
    Author.HtmlBlock(H(-YokeW, HubY - (CageR + 0.08) * 0.5, 0.0), H(0.022, (CageR + 0.08) * 0.52, 0.028), "FanHousing", "Yoke arm left");
    Author.HtmlBlock(H(YokeW, HubY - (CageR + 0.08) * 0.5, 0.0), H(0.022, (CageR + 0.08) * 0.52, 0.028), "FanHousing", "Yoke arm right");
    Author.HtmlTube(H(-YokeW - 0.05, HubY, 0.0), H(-YokeW + 0.02, HubY, 0.0), 0.042, 0.042, "DarkMetal", "Pivot knob left");
    Author.HtmlTube(H(YokeW - 0.02, HubY, 0.0), H(YokeW + 0.05, HubY, 0.0), 0.042, 0.042, "DarkMetal", "Pivot knob right");

    constexpr double HalfD = 0.18;
    Author.Sleeve(ConvertHtmlToSolidArc(DrumPt(0.0, 0.0, -HalfD)), DrumAxis, CageR + 0.006, CageR - 0.006, 2.0 * HalfD, "FanHousing", "Drum shell");

    if (Read.Toggle("Cage"))
    {
        const int Rings  = Read.Count("CageRings", 3);
        const int Spokes = Read.Count("CageSpokes", 8);
        int Index = 0;
        for (const double Zface : { -HalfD - 0.015, HalfD + 0.025 })
        {
            for (int Ring = 0; Ring < Rings; ++Ring)
            {
                const double Rs = Rings > 1 ? 0.38 + (0.96 - 0.38) * Ring / (Rings - 1) : 0.96;
                Author.Ring(ConvertHtmlToSolidArc(DrumPt(0.0, 0.0, Zface)), DrumAxis, CageR * Rs, 0.005, "ChromeMetal", Numbered("Guard ring", Index++));
            }
        }
        for (int Spoke = 0; Spoke < Spokes; ++Spoke)
        {
            const double A = double(Spoke) / Spokes * TwoPiValue;
            Author.HtmlTube(DrumPt(0.0, 0.0, HalfD + 0.028), DrumPt(std::cos(A) * CageR, std::sin(A) * CageR, HalfD + 0.022), 0.0055, 0.0055, "ChromeMetal",
                            Numbered("Front spoke", Spoke));
            Author.HtmlTube(DrumPt(0.0, 0.0, -HalfD - 0.018), DrumPt(std::cos(A) * CageR, std::sin(A) * CageR, -HalfD - 0.015), 0.0055, 0.0055, "ChromeMetal",
                            Numbered("Rear spoke", Spoke));
        }
    }

    Author.HtmlTube(DrumPt(0.0, 0.0, -HalfD - 0.24), DrumPt(0.0, 0.0, 0.04), 0.11, 0.10, "DarkMetal", "Motor");
    Author.HtmlBlock(DrumPt(0.0, -0.15, -HalfD - 0.14), H(0.075, 0.06, 0.065), "PelicanCase", "Controller", Tilt, 0.0, 0.0, 0.008);

    // 📝 Blades: flat swept plates on the drum mid plane, each a closed outline (root narrower than tip) 6 mm thick.
    const int Blades = Read.Count("BladeCount", 5);
    constexpr double BladeThickness = 0.006;
    const OrthonormalBasis BladePlane = ConstructCustomBasis(ConvertHtmlToSolidArc(DrumPt(0.0, 0.0, 0.0)) - Normalize(Cross(DrumU, DrumV)) * (0.5 * BladeThickness),
                                                             DrumU, DrumV);
    for (int Blade = 0; Blade < Blades; ++Blade)
    {
        const double BaseAng = double(Blade) / Blades * TwoPiValue;
        const double Sweep   = 0.44 * 5.0 / std::max(Blades, 1);
        const double RInner  = 0.07;
        const double ROuter  = CageR * 0.89;
        const double A0      = BaseAng - Sweep * 0.45;
        const double A1      = BaseAng + Sweep * 0.55;
        const std::vector<Vector2> Outline = {
            { std::cos(A0) * RInner, std::sin(A0) * RInner },
            { std::cos(A1) * RInner, std::sin(A1) * RInner },
            { std::cos(A1 + 0.14) * ROuter, std::sin(A1 + 0.14) * ROuter },
            { std::cos(A0 + 0.08) * ROuter, std::sin(A0 + 0.08) * ROuter },
        };
        Author.Plate(BladePlane, Outline, BladeThickness, "FanBlade", Numbered("Blade", Blade));
    }
    Author.HtmlTube(DrumPt(0.0, 0.0, -0.02), DrumPt(0.0, 0.0, 0.09), 0.068, 0.02, "ChromeMetal", "Spinner");

    if (Read.Toggle("PowerCable"))
    {
        HtmlCableRun(Author, { DrumPt(0.0, -0.18, -HalfD - 0.14), H(0.14, 0.55, -0.35), H(0.22, 0.014, -0.68), H(-0.42, 0.014, -1.25) }, 0.011, "RubberMat",
                     "Power cable");
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                                    2c. FOUR-POST CAR LIFT
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] SketcherComponentSchema ConstructCarLiftSchema()
{
    SketcherComponentSchema Schema;
    Schema.Generator = "CarLift";
    Schema.Controls  = {
        LengthControl("LiftHeight", "Lift height", "Lift", 2.12, 0.15, 2.6, {}, "Runway deck height (lowered 0.15 → raised 2.6)"),
        LengthControl("PostHeight", "Post height", "Lift", 3.85, 3.0, 4.5),
        LengthControl("DeckLength", "Deck length", "Lift", 4.75, 3.5, 6.0),
        LengthControl("DeckWidth", "Deck width", "Lift", 2.48, 2.0, 3.2),
        ToggleControl("PowerUnit", "Power unit", "Details", true, {}, "Hydraulic pump and reservoir on the head post"),
        ToggleControl("ApproachRamps", "Approach ramps", "Details", true),
        ToggleControl("WheelStops", "Wheel stops", "Details", true),
        ToggleControl("CentreJack", "Rolling jack", "Details", true, {}, "Bridge jack between the runways"),
        MaterialChannel("DarkMetal"),
        MaterialChannel("SafetyYellow"),
        MaterialChannel("FanHousing"),
        MaterialChannel("ChromeMetal"),
        MaterialChannel("CherryRedTool"),
    };
    return Schema;
}

void ConstructCarLiftComponent(ComponentAuthoring& Author, const ControlReader& Read)
{
    const double LiftH   = Read.Length("LiftHeight", 2.12);
    const double PostH   = std::max(Read.Length("PostHeight", 3.85), LiftH + 0.6);
    const double DeckLen = Read.Length("DeckLength", 4.75);
    const double DeckW   = Read.Length("DeckWidth", 2.48);
    const double PostX   = DeckLen * 0.44;
    const double PostZ   = DeckW * 0.54;

    Author.HtmlBlock(H(0.0, 0.012, 0.0), H(DeckLen * 0.56, 0.012, DeckW * 0.68), "DarkMetal", "Floor plate");
    Author.HtmlBlock(H(0.0, 0.034, PostZ + 0.18), H(DeckLen * 0.56, 0.010, 0.08), "SafetyYellow", "Floor stripe front");
    Author.HtmlBlock(H(0.0, 0.034, -(PostZ + 0.18)), H(DeckLen * 0.56, 0.010, 0.08), "SafetyYellow", "Floor stripe rear");

    int Post = 0;
    for (const double Sx : { -1.0, 1.0 })
    {
        for (const double Sz : { -1.0, 1.0 })
        {
            const double Px = Sx * PostX, Pz = Sz * PostZ;
            Author.HtmlBlock(H(Px, 0.074, Pz), H(0.22, 0.05, 0.22), "SafetyYellow", Numbered("Post foot", Post));
            Author.HtmlBlock(H(Px, 0.124 + (PostH - 0.124) * 0.5, Pz), H(0.11, (PostH - 0.124) * 0.5, 0.12), "FanHousing", Numbered("Post", Post));
            Author.HtmlTube(H(Px - Sx * 0.135, 0.124, Pz), H(Px - Sx * 0.135, LiftH + 0.12, Pz), 0.024, 0.024, "ChromeMetal", Numbered("Lift ram", Post));
            Author.HtmlBlock(H(Px, LiftH - 0.06, Pz), H(0.16, 0.22, 0.17), "SafetyYellow", Numbered("Carriage", Post));
            ++Post;
        }
        Author.HtmlBlock(H(Sx * PostX, PostH + 0.12, 0.0), H(0.10, 0.12, PostZ + 0.12), "FanHousing", Sx < 0.0 ? "Head beam left" : "Head beam right");
        Author.HtmlBlock(H(Sx * PostX, LiftH - 0.39, 0.0), H(0.12, 0.11, PostZ + 0.08), "SafetyYellow", Sx < 0.0 ? "Cross beam left" : "Cross beam right");
    }

    if (Read.Toggle("PowerUnit"))
    {
        Author.HtmlBlock(H(PostX + 0.33, 1.35, PostZ), H(0.14, 0.28, 0.14), "CherryRedTool", "Pump unit", 0.0, 0.0, 0.0, 0.01);
        Author.HtmlTube(H(PostX + 0.33, 1.63, PostZ), H(PostX + 0.33, 2.02, PostZ), 0.08, 0.08, "DarkMetal", "Reservoir");
    }

    constexpr double TrackZ = 0.78;
    for (const double Sz : { -1.0, 1.0 })
    {
        const std::string Side = Sz < 0.0 ? " rear" : " front";
        Author.HtmlBlock(H(0.0, LiftH - 0.05, Sz * TrackZ), H(DeckLen * 0.50, 0.050, 0.32), "FanHousing", "Runway" + Side);
        Author.HtmlBlock(H(0.0, LiftH + 0.032, Sz * (TrackZ + 0.31)), H(DeckLen * 0.49, 0.032, 0.025), "SafetyYellow", "Runway lip" + Side);
        if (Read.Toggle("ApproachRamps"))
        {
            const double Drop = std::min(0.36, LiftH);
            Author.HtmlBlock(H(-DeckLen * 0.5 - 0.34, LiftH - 0.18 * Drop / 0.36, Sz * TrackZ), H(0.38, 0.035, 0.29), "SafetyYellow", "Approach ramp" + Side, 0.0,
                             0.0, 0.38 * Drop / 0.36);
        }
        if (Read.Toggle("WheelStops"))
            Author.HtmlBlock(H(DeckLen * 0.47, LiftH + 0.06, Sz * TrackZ), H(0.06, 0.060, 0.26), "CherryRedTool", "Wheel stop" + Side);
    }
    if (Read.Toggle("CentreJack")) Author.HtmlBlock(H(0.35, LiftH - 0.08, 0.0), H(0.42, 0.04, TrackZ - 0.33), "CherryRedTool", "Rolling jack");
}

//------------------------------------------------------------------------------------------------------------------------
//                                                    2d. GARAGE TOOL CART
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] SketcherComponentSchema ConstructToolCartSchema()
{
    SketcherComponentSchema Schema;
    Schema.Generator = "ToolCart";
    Schema.Controls  = {
        LengthControl("CartWidth", "Width", "Cart", 1.55, 1.0, 2.0),
        LengthControl("CartDepth", "Depth", "Cart", 0.72, 0.5, 1.0),
        LengthControl("CartHeight", "Height", "Cart", 0.94, 0.7, 1.1),
        ToggleControl("TopChest", "Top chest", "Cart", true, {}, "Drawer chest on the top shelf"),
        CountControl("TopDrawers", "Drawers", "Cart", 4, 1, 6, "TopChest"),
        ToggleControl("SideBox", "Side tool box", "Cart", true),
        ToggleControl("TyreStack", "Tyre stack", "Load", true, {}, "Wheels stacked on the lower shelf"),
        CountControl("TyreCount", "Tyres", "Load", 2, 1, 3, "TyreStack"),
        ToggleControl("Bucket", "Parts bucket", "Load", true),
        MaterialChannel("ChromeMetal"),
        MaterialChannel("RubberMat"),
        MaterialChannel("CherryRedTool"),
        MaterialChannel("VehicleTireRubber", "TyreStack"),
        MaterialChannel("VehicleRimAlloy", "TyreStack"),
        MaterialChannel("UmbrellaSilver", "Bucket"),
    };
    return Schema;
}

void ConstructToolCartComponent(ComponentAuthoring& Author, const ControlReader& Read)
{
    const double W = Read.Length("CartWidth", 1.55), D = Read.Length("CartDepth", 0.72), Hh = Read.Length("CartHeight", 0.94);
    Author.HtmlBlock(H(0.0, 0.20, 0.0), H(W * 0.5, 0.025, D * 0.5), "ChromeMetal", "Lower shelf", 0.0, 0.0, 0.0, 0.01);
    Author.HtmlBlock(H(0.0, Hh, 0.0), H(W * 0.5, 0.028, D * 0.5), "ChromeMetal", "Top shelf", 0.0, 0.0, 0.0, 0.01);
    int Corner = 0;
    for (const double Sx : { -1.0, 1.0 })
    {
        for (const double Sz : { -1.0, 1.0 })
        {
            const double Cx = Sx * W * 0.47, Cz = Sz * D * 0.45;
            Author.HtmlTube(H(Cx, 0.12, Cz), H(Cx, Hh - 0.028, Cz), 0.022, 0.022, "ChromeMetal", Numbered("Upright", Corner));
            Author.HtmlTube(H(Cx, 0.10, Cz), H(Cx, 0.004, Cz), 0.048, 0.048, "RubberMat", Numbered("Castor", Corner));
            ++Corner;
        }
    }
    Author.HtmlTube(H(W * 0.54, Hh + 0.08, -D * 0.38), H(W * 0.54, Hh + 0.08, D * 0.38), 0.018, 0.018, "ChromeMetal", "Push handle");

    if (Read.Toggle("TopChest"))
    {
        const int Drawers = Read.Count("TopDrawers", 4);
        Author.HtmlBlock(H(0.22 * W / 1.55, Hh + 0.288, 0.0), H(0.48 * W / 1.55, 0.26, 0.31), "CherryRedTool", "Top chest", 0.0, 0.0, 0.0, 0.01);
        for (int Drawer = 0; Drawer < Drawers; ++Drawer)
        {
            const double Y = Hh + 0.10 + Drawer * 0.46 / std::max(Drawers, 1);
            Author.HtmlBlock(H(0.22 * W / 1.55, Y, 0.324), H(0.42 * W / 1.55, 0.014, 0.014), "ChromeMetal", Numbered("Drawer pull", Drawer));
        }
    }
    if (Read.Toggle("SideBox"))
    {
        Author.HtmlBlock(H(-0.48 * W / 1.55, Hh + 0.168, 0.02), H(0.24, 0.14, 0.26), "CherryRedTool", "Side tool box", 0.0, 0.0, 0.0, 0.01);
        Author.HtmlBlock(H(-0.48 * W / 1.55, Hh + 0.168, 0.294), H(0.19, 0.014, 0.014), "ChromeMetal", "Side box pull");
    }
    if (Read.Toggle("TyreStack"))
    {
        const int Tyres = std::min(Read.Count("TyreCount", 2), std::max(1, int((Hh - 0.028 - 0.425) / 0.22) + 1));
        for (int Tyre = 0; Tyre < Tyres; ++Tyre)
        {
            const double Off = Tyre * 0.22;
            Author.HtmlTube(H(-0.24, 0.225 + Off, 0.0), H(-0.24, 0.425 + Off, 0.0), std::min(0.31, D * 0.45), std::min(0.31, D * 0.45), "VehicleTireRubber",
                            Numbered("Tyre", Tyre));
            Author.HtmlTube(H(-0.24, 0.255 + Off, 0.0), H(-0.24, 0.43 + Off, 0.0), 0.17, 0.17, "VehicleRimAlloy", Numbered("Rim", Tyre));
        }
    }
    if (Read.Toggle("Bucket"))
    {
        Author.HtmlBlock(H(W * 0.5 + 0.28, 0.22, 0.08), H(0.13, 0.22, 0.18), "UmbrellaSilver", "Parts bucket", 0.0, -0.25, 0.0, 0.015);
        Author.HtmlBlock(H(W * 0.5 + 0.28, 0.48, 0.02), H(0.04, 0.04, 0.04), "CherryRedTool", "Bucket lid");
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                                    2e. GARAGE TYRE RACK
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] SketcherComponentSchema ConstructTyreRackSchema()
{
    SketcherComponentSchema Schema;
    Schema.Generator = "TyreRack";
    Schema.Controls  = {
        LengthControl("RackWidth", "Width", "Rack", 2.4, 1.6, 3.6),
        LengthControl("RackHeight", "Height", "Rack", 1.95, 1.5, 2.6),
        CountControl("Tiers", "Tiers", "Rack", 2, 1, 3),
        CountControl("TyresPerTier", "Tyres / tier", "Rack", 5, 2, 8),
        ToggleControl("FloorKit", "Floor kit", "Floor", true, {}, "Creeper, air line and jack stands in front of the rack"),
        CountControl("JackStands", "Jack stands", "Floor", 2, 0, 4, "FloorKit"),
        MaterialChannel("FanHousing"),
        MaterialChannel("SafetyYellow"),
        MaterialChannel("VehicleTireRubber"),
        MaterialChannel("VehicleRimAlloy"),
        MaterialChannel("CherryRedTool", "FloorKit"),
        MaterialChannel("ChromeMetal", "FloorKit"),
        MaterialChannel("DarkMetal", "FloorKit"),
    };
    return Schema;
}

void ConstructTyreRackComponent(ComponentAuthoring& Author, const ControlReader& Read)
{
    const double Rw = Read.Length("RackWidth", 2.4), Rh = Read.Length("RackHeight", 1.95);
    const int    Tiers = std::max(1, std::min(Read.Count("Tiers", 2), int((Rh - 0.55 - 0.34) / 0.83) + 1));
    const int    Tyres = std::max(1, std::min(Read.Count("TyresPerTier", 5), int((Rw - 0.1) / 0.44)));
    int Index = 0;
    for (const double Sx : { -1.0, 1.0 })
        for (const double Sz : { -1.0, 1.0 })
            Author.HtmlTube(H(Sx * Rw * 0.5, 0.0, Sz * 0.34), H(Sx * Rw * 0.5, Rh, Sz * 0.34), 0.026, 0.026, "FanHousing", Numbered("Post", Index++));
    for (int Tier = 0; Tier < Tiers; ++Tier)
    {
        const double Ry = 0.55 + Tier * 0.83;
        Author.HtmlBlock(H(0.0, Ry, -0.28), H(Rw * 0.5 + 0.026, 0.035, 0.035), "SafetyYellow", Numbered("Rear beam", Tier));
        Author.HtmlBlock(H(0.0, Ry, 0.28), H(Rw * 0.5 + 0.026, 0.035, 0.035), "SafetyYellow", Numbered("Front beam", Tier));
        for (int Tyre = 0; Tyre < Tyres; ++Tyre)
        {
            const double Tx = (Tyre - 0.5 * (Tyres - 1)) * 0.44;
            Author.HtmlTube(H(Tx - 0.16, Ry + 0.34, 0.0), H(Tx + 0.16, Ry + 0.34, 0.0), 0.34, 0.34, "VehicleTireRubber", Numbered("Tyre", Tier * Tyres + Tyre));
            Author.HtmlTube(H(Tx - 0.17, Ry + 0.34, 0.0), H(Tx + 0.17, Ry + 0.34, 0.0), 0.18, 0.18, "VehicleRimAlloy", Numbered("Rim", Tier * Tyres + Tyre));
        }
    }
    if (Read.Toggle("FloorKit"))
    {
        Author.HtmlBlock(H(-0.45, 0.08, 0.92), H(0.36, 0.06, 0.18), "CherryRedTool", "Creeper", 0.0, 0.32, 0.0, 0.02);
        Author.HtmlTube(H(-0.75, 0.12, 1.02), H(-1.35, 0.95, 1.25), 0.018, 0.016, "ChromeMetal", "Air line");
        const int Stands = Read.Count("JackStands", 2);
        for (int Stand = 0; Stand < Stands; ++Stand)
        {
            const double Jx = 0.42 + Stand * 0.44;
            Author.HtmlTube(H(Jx, 0.0, 0.88), H(Jx, 0.36, 0.88), 0.14, 0.045, "SafetyYellow", Numbered("Jack stand", Stand));
            Author.HtmlBlock(H(Jx, 0.385, 0.88), H(0.06, 0.025, 0.04), "DarkMetal", Numbered("Jack saddle", Stand));
        }
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                                    2f. ROLLER TOOL CHEST
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] SketcherComponentSchema ConstructToolChestSchema()
{
    SketcherComponentSchema Schema;
    Schema.Generator = "ToolChest";
    Schema.Controls  = {
        LengthControl("ChestWidth", "Width", "Chest", 1.86, 1.2, 2.4),
        LengthControl("ChestDepth", "Depth", "Chest", 0.68, 0.5, 0.9),
        LengthControl("BaseHeight", "Base height", "Chest", 0.96, 0.8, 1.1),
        CountControl("DrawerRows", "Drawer rows", "Chest", 5, 2, 7),
        ToggleControl("TopBox", "Top box", "Top", true, {}, "Hinged top box with an open lid"),
        CountControl("TopDrawers", "Top drawers", "Top", 3, 1, 4, "TopBox"),
        ToggleControl("SocketTray", "Socket tray", "Top", true, {}, "Socket rail and a ratchet on the work top"),
        MaterialChannel("CherryRedTool"),
        MaterialChannel("RubberMat"),
        MaterialChannel("ChromeMetal"),
        MaterialChannel("DarkMetal", "SocketTray"),
    };
    return Schema;
}

void ConstructToolChestComponent(ComponentAuthoring& Author, const ControlReader& Read)
{
    const double W = Read.Length("ChestWidth", 1.86), D = Read.Length("ChestDepth", 0.68), BaseH = Read.Length("BaseHeight", 0.96);
    const double S = W / 1.86;
    Author.HtmlBlock(H(0.0, 0.14 + (BaseH - 0.14) * 0.5, 0.0), H(W * 0.5, (BaseH - 0.14) * 0.5, D * 0.5), "CherryRedTool", "Chest body", 0.0, 0.0, 0.0, 0.012);
    Author.HtmlBlock(H(0.0, BaseH + 0.015, 0.0), H(W * 0.49, 0.015, D * 0.48), "RubberMat", "Work top mat");
    int Corner = 0;
    for (const double Sx : { -1.0, 1.0 })
    {
        for (const double Sz : { -1.0, 1.0 })
        {
            const double Cx = Sx * W * 0.43, Cz = Sz * D * 0.38;
            Author.HtmlTube(H(Cx, 0.105, Cz), H(Cx, 0.0, Cz), 0.062, 0.062, "RubberMat", Numbered("Castor", Corner));
            Author.HtmlBlock(H(Cx, 0.1225, Cz), H(0.04, 0.0175, 0.04), "ChromeMetal", Numbered("Castor plate", Corner));
            ++Corner;
        }
    }
    Author.HtmlTube(H(W * 0.55, BaseH - 0.06, -D * 0.36), H(W * 0.55, BaseH - 0.06, D * 0.36), 0.018, 0.018, "ChromeMetal", "Side handle");
    for (const double Sz : { -1.0, 1.0 })
        Author.HtmlTube(H(W * 0.5, BaseH - 0.06, Sz * D * 0.36), H(W * 0.55, BaseH - 0.06, Sz * D * 0.36), 0.014, 0.014, "ChromeMetal",
                        Sz < 0.0 ? "Handle standoff rear" : "Handle standoff front");
    const int Rows = Read.Count("DrawerRows", 5);
    int Pull = 0;
    for (const double ColX : { -0.45 * S, 0.45 * S })
    {
        for (int Row = 0; Row < Rows; ++Row)
        {
            const double Y = 0.24 + Row * (BaseH - 0.38) / std::max(Rows - 1, 1);
            Author.HtmlBlock(H(ColX, Y, D * 0.5 + 0.014), H(0.39 * S, 0.014, 0.014), "ChromeMetal", Numbered("Drawer pull", Pull++));
        }
    }
    if (Read.Toggle("TopBox"))
    {
        Author.HtmlBlock(H(-0.42 * S, BaseH + 0.28, -0.02), H(0.46 * S, 0.25, std::min(0.29, D * 0.45)), "CherryRedTool", "Top box", 0.0, 0.0, 0.0, 0.01);
        const int TopDrawers = Read.Count("TopDrawers", 3);
        for (int Drawer = 0; Drawer < TopDrawers; ++Drawer)
            Author.HtmlBlock(H(-0.42 * S, BaseH + 0.11 + Drawer * 0.33 / TopDrawers, std::min(0.29, D * 0.45) - 0.002), H(0.39 * S, 0.012, 0.012), "ChromeMetal",
                             Numbered("Top drawer pull", Drawer));
        Author.HtmlBlock(H(-0.42 * S, BaseH + 0.58, -0.08), H(0.465 * S, 0.025, std::min(0.28, D * 0.44)), "CherryRedTool", "Open lid", -0.35, 0.0, 0.0);
    }
    if (Read.Toggle("SocketTray"))
    {
        Author.HtmlBlock(H(0.36 * S, BaseH + 0.055, 0.04), H(0.24 * S, 0.025, 0.14), "DarkMetal", "Socket tray");
        for (int Socket = 0; Socket < 7; ++Socket)
        {
            const double Sx = (0.18 + Socket * 0.058) * S;
            Author.HtmlTube(H(Sx, BaseH + 0.08, 0.04), H(Sx, BaseH + 0.135, 0.04), 0.014, 0.014, "ChromeMetal", Numbered("Socket", Socket));
        }
        Author.HtmlBlock(H(0.66 * S, BaseH + 0.072, -0.08), H(0.11, 0.042, 0.042), "CherryRedTool", "Ratchet grip", 0.0, 0.42, 0.0);
        Author.HtmlBlock(H(0.66 * S + 0.16 * std::cos(0.42), BaseH + 0.072, -0.08 - 0.16 * std::sin(0.42)), H(0.055, 0.028, 0.028), "ChromeMetal", "Ratchet head",
                         0.0, 0.42, 0.0);
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                                    2g. PEGBOARD WORKBENCH
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] SketcherComponentSchema ConstructWorkbenchSchema()
{
    SketcherComponentSchema Schema;
    Schema.Generator = "Workbench";
    Schema.Controls  = {
        LengthControl("BenchWidth", "Width", "Bench", 2.25, 1.5, 3.0),
        LengthControl("BenchDepth", "Depth", "Bench", 0.82, 0.6, 1.0),
        LengthControl("BenchHeight", "Height", "Bench", 0.94, 0.8, 1.05),
        ToggleControl("LowerShelf", "Lower shelf", "Bench", true),
        ToggleControl("Pegboard", "Pegboard", "Pegboard", true, {}, "Back board with hanging tools (reveals pegboard controls)"),
        CountControl("Wrenches", "Wrenches", "Pegboard", 8, 0, 12, "Pegboard"),
        CountControl("Screwdrivers", "Screwdrivers", "Pegboard", 5, 0, 8, "Pegboard"),
        ToggleControl("ShelfLight", "Shelf light", "Pegboard", true, "Pegboard"),
        ToggleControl("BenchTools", "Bench tools", "Bench", true, {}, "Vice block and portable tool box on the top"),
        ToggleControl("RollingDrum", "Rolling drum", "Bench", true, {}, "Red storage drum beside the bench"),
        MaterialChannel("TimberBench"),
        MaterialChannel("FanHousing"),
        MaterialChannel("DarkMetal"),
        MaterialChannel("ChromeMetal"),
        MaterialChannel("CherryRedTool"),
        MaterialChannel("EmissiveDiffuser", "ShelfLight"),
        MaterialChannel("SafetyYellow", "RollingDrum"),
    };
    return Schema;
}

void ConstructWorkbenchComponent(ComponentAuthoring& Author, const ControlReader& Read)
{
    const double W = Read.Length("BenchWidth", 2.25), D = Read.Length("BenchDepth", 0.82), Hh = Read.Length("BenchHeight", 0.94);
    const double S = W / 2.25;
    Author.HtmlBlock(H(0.0, Hh, 0.0), H(W * 0.50, 0.036, D * 0.50), "TimberBench", "Bench top", 0.0, 0.0, 0.0, 0.008);
    if (Read.Toggle("LowerShelf")) Author.HtmlBlock(H(0.0, 0.24, 0.0), H(W * 0.47 - 0.032, 0.022, D * 0.44 - 0.032), "FanHousing", "Lower shelf");
    int Leg = 0;
    const bool Pegboard = Read.Toggle("Pegboard");
    for (const double Sx : { -1.0, 1.0 })
    {
        for (const double Sz : { -1.0, 1.0 })
            Author.HtmlBlock(H(Sx * W * 0.47, (Hh - 0.036) * 0.5, Sz * D * 0.44), H(0.032, (Hh - 0.036) * 0.5, 0.032), "DarkMetal", Numbered("Leg", Leg++));
        if (Pegboard)
            Author.HtmlBlock(H(Sx * W * 0.47, Hh + 0.586, -D * 0.44), H(0.026, 0.55, 0.026), "DarkMetal", Sx < 0.0 ? "Upright left" : "Upright right");
    }
    if (Pegboard)
    {
        Author.HtmlBlock(H(0.0, Hh + 0.54, -D * 0.43 - 0.008), H(W * 0.47 - 0.026, 0.46, 0.010), "FanHousing", "Pegboard");
        Author.HtmlBlock(H(0.0, Hh + 1.06, -D * 0.22), H(W * 0.46, 0.035, 0.14), "DarkMetal", "Top shelf");
        if (Read.Toggle("ShelfLight")) Author.HtmlBlock(H(0.0, Hh + 1.013, -D * 0.22), H(W * 0.42, 0.012, 0.07), "EmissiveDiffuser", "Shelf light");
        const int Wrenches = Read.Count("Wrenches", 8);
        for (int Wrench = 0; Wrench < Wrenches; ++Wrench)
        {
            const double Wx  = W * (-0.347 + Wrench * 0.462 / std::max(Wrenches, 1) * (Wrenches > 8 ? 1.0 : Wrenches / 8.0));
            const double Len = 0.22 + (Wrench % 4) * 0.06;
            Author.HtmlBlock(H(Wx, Hh + 0.62 - Len * 0.35, -D * 0.40), H(0.016, Len * 0.5, 0.012), "ChromeMetal", Numbered("Wrench", Wrench));
        }
        const int Drivers = Read.Count("Screwdrivers", 5);
        for (int Driver = 0; Driver < Drivers; ++Driver)
        {
            const double Sx = (0.35 + Driver * 0.11 * std::min(1.0, 5.0 / std::max(Drivers, 1) * 1.0)) * S;
            Author.HtmlBlock(H(Sx, Hh + 0.72, -D * 0.40), H(0.018, 0.06, 0.018), "CherryRedTool", Numbered("Driver handle", Driver));
            Author.HtmlTube(H(Sx, Hh + 0.66, -D * 0.40), H(Sx, Hh + 0.46, -D * 0.40), 0.007, 0.007, "ChromeMetal", Numbered("Driver shaft", Driver));
        }
    }
    if (Read.Toggle("BenchTools"))
    {
        Author.HtmlBlock(H(-W * 0.36, Hh + 0.126, D * 0.32), H(0.11, 0.09, 0.14), "CherryRedTool", "Vice", 0.0, 0.0, 0.0, 0.006);
        Author.HtmlTube(H(-W * 0.36 - 0.16, Hh + 0.11, D * 0.48), H(-W * 0.36 + 0.16, Hh + 0.11, D * 0.48), 0.012, 0.012, "ChromeMetal", "Vice handle");
        Author.HtmlBlock(H(0.52 * S, Hh + 0.166, 0.05), H(0.28, 0.13, 0.16), "CherryRedTool", "Tool box", 0.0, -0.18, 0.0, 0.01);
        Author.HtmlTube(H(0.52 * S - 0.1 * std::cos(0.18), Hh + 0.33, 0.05 - 0.1 * std::sin(0.18)), H(0.52 * S + 0.1 * std::cos(0.18), Hh + 0.33, 0.05 + 0.1 * std::sin(0.18)),
                        0.012, 0.012, "ChromeMetal", "Tool box handle");
    }
    if (Read.Toggle("RollingDrum"))
    {
        const double Dx = -W * 0.5 - 0.42;
        Author.HtmlTube(H(Dx, 0.0, -0.05), H(Dx, 0.88, -0.05), 0.29, 0.29, "CherryRedTool", "Drum");
        Author.HtmlTube(H(Dx, 0.28, -0.05), H(Dx, 0.31, -0.05), 0.305, 0.305, "SafetyYellow", "Drum band lower");
        Author.HtmlTube(H(Dx, 0.58, -0.05), H(Dx, 0.61, -0.05), 0.305, 0.305, "SafetyYellow", "Drum band upper");
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                                    2h. AIR COMPRESSOR STATION
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] SketcherComponentSchema ConstructAirCompressorSchema()
{
    SketcherComponentSchema Schema;
    Schema.Generator = "AirCompressor";
    Schema.Controls  = {
        LengthControl("TankHeight", "Tank height", "Compressor", 1.34, 0.9, 1.8, {}, "Cylindrical receiver length below the dome"),
        LengthControl("TankRadius", "Tank radius", "Compressor", 0.28, 0.18, 0.38),
        ToggleControl("HoseReel", "Hose coil", "Compressor", true),
        CountControl("HoseLoops", "Hose loops", "Compressor", 5, 2, 9, "HoseReel"),
        ToggleControl("GasCylinders", "Gas cylinders", "Cylinders", true, {}, "Wall rack with two gas cylinders (reveals cylinder controls)"),
        LengthControl("CylinderHeight", "Cylinder height", "Cylinders", 1.38, 1.0, 1.6, "GasCylinders"),
        MaterialChannel("CherryRedTool"),
        MaterialChannel("DarkMetal"),
        MaterialChannel("FanHousing"),
        MaterialChannel("ChromeMetal"),
        MaterialChannel("SafetyYellow"),
        MaterialChannel("StadiumSkyBlue", "GasCylinders"),
    };
    return Schema;
}

void ConstructAirCompressorComponent(ComponentAuthoring& Author, const ControlReader& Read)
{
    const double TankH = Read.Length("TankHeight", 1.34), R = Read.Length("TankRadius", 0.28);
    const double Top   = 0.14 + TankH;
    Author.HtmlTube(H(-0.35, 0.14, 0.0), H(-0.35, Top, 0.0), R, R, "CherryRedTool", "Receiver tank");
    Author.Ball(ConvertHtmlToSolidArc(H(-0.35, Top, 0.0)), R - 0.002, "CherryRedTool", "Tank dome");
    Author.HtmlBlock(H(-0.35, 0.07, 0.0), H(std::max(0.34, R + 0.06), 0.07, std::max(0.34, R + 0.06)), "DarkMetal", "Base plinth", 0.0, 0.0, 0.0, 0.01);
    Author.HtmlBlock(H(-0.35, Top + R + 0.002, 0.0), H(0.32, 0.025, 0.22), "DarkMetal", "Pump deck");
    Author.HtmlTube(H(-0.52, Top + R + 0.12, 0.0), H(-0.26, Top + R + 0.12, 0.0), 0.11, 0.11, "FanHousing", "Motor");
    Author.HtmlBlock(H(-0.14, Top + R + 0.18, 0.0), H(0.11, 0.15, 0.11), "DarkMetal", "Pump head", 0.0, 0.0, 0.0, 0.008);
    Author.HtmlTube(H(-0.35 + R + 0.01, Top - 0.16, 0.12), H(-0.35 + R + 0.13, Top - 0.16, 0.12), 0.042, 0.042, "ChromeMetal", "Gauge");
    if (Read.Toggle("HoseReel"))
    {
        const int Loops = Read.Count("HoseLoops", 5);
        for (int Loop = 0; Loop < Loops; ++Loop)
        {
            const double Cy = 0.72 + Loop * 0.035;
            Author.Ring(ConvertHtmlToSolidArc(H(-0.35 + R + 0.24, Cy, 0.18)), { 0.0, 0.0, 1.0 }, 0.11, 0.0155, "SafetyYellow", Numbered("Hose loop", Loop));
        }
    }
    if (Read.Toggle("GasCylinders"))
    {
        const double CylH = Read.Length("CylinderHeight", 1.38);
        Author.HtmlBlock(H(0.52, 0.04, 0.0), H(0.32, 0.025, 0.24), "DarkMetal", "Cylinder pallet");
        Author.HtmlTube(H(0.22, 0.065, -0.18), H(0.22, CylH, -0.18), 0.018, 0.018, "DarkMetal", "Rack post left");
        Author.HtmlTube(H(0.82, 0.065, -0.18), H(0.82, CylH, -0.18), 0.018, 0.018, "DarkMetal", "Rack post right");
        Author.HtmlTube(H(0.20, CylH, -0.18), H(0.84, CylH, -0.18), 0.018, 0.018, "DarkMetal", "Rack rail");
        const struct { double X, Radius, Height; const char* Material; const char* Caption; } Cylinders[] = {
            { 0.38, 0.115, CylH + 0.06, "StadiumSkyBlue", "Oxygen cylinder" },
            { 0.66, 0.110, CylH - 0.02, "SafetyYellow", "Argon cylinder" },
        };
        for (const auto& Cylinder : Cylinders)
        {
            Author.HtmlTube(H(Cylinder.X, 0.065, 0.02), H(Cylinder.X, Cylinder.Height, 0.02), Cylinder.Radius, Cylinder.Radius, Cylinder.Material, Cylinder.Caption);
            Author.Ball(ConvertHtmlToSolidArc(H(Cylinder.X, Cylinder.Height, 0.02)), Cylinder.Radius - 0.001, Cylinder.Material, std::string(Cylinder.Caption) + " dome");
            Author.HtmlTube(H(Cylinder.X, Cylinder.Height + Cylinder.Radius - 0.02, 0.02), H(Cylinder.X, Cylinder.Height + Cylinder.Radius + 0.10, 0.02), 0.032, 0.026,
                            "ChromeMetal", std::string(Cylinder.Caption) + " valve");
        }
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                                    2i. DIAGNOSTIC CABINET
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] SketcherComponentSchema ConstructDiagnosticCabinetSchema()
{
    SketcherComponentSchema Schema;
    Schema.Generator = "DiagnosticCabinet";
    Schema.Controls  = {
        LengthControl("CabinetWidth", "Width", "Cabinet", 1.16, 0.8, 1.6),
        LengthControl("CabinetHeight", "Height", "Cabinet", 1.70, 1.3, 2.0),
        LengthControl("CabinetDepth", "Depth", "Cabinet", 0.84, 0.6, 1.0),
        CountControl("Drawers", "Drawers", "Cabinet", 4, 1, 6),
        ToggleControl("Screen", "Scan screen", "Cabinet", true),
        MaterialChannel("CherryRedTool"),
        MaterialChannel("TetherScreen", "Screen"),
        MaterialChannel("ChromeMetal"),
        MaterialChannel("RubberMat"),
    };
    return Schema;
}

void ConstructDiagnosticCabinetComponent(ComponentAuthoring& Author, const ControlReader& Read)
{
    const double W = Read.Length("CabinetWidth", 1.16), Hh = Read.Length("CabinetHeight", 1.70), D = Read.Length("CabinetDepth", 0.84);
    Author.HtmlBlock(H(0.0, 0.06 + (Hh - 0.06) * 0.5, 0.0), H(W * 0.5, (Hh - 0.06) * 0.5, D * 0.5), "CherryRedTool", "Cabinet body", 0.0, 0.0, 0.0, 0.015);
    if (Read.Toggle("Screen")) Author.HtmlBlock(H(0.0, Hh - 0.38, D * 0.5 + 0.02), H(W * 0.414, 0.28, 0.02), "TetherScreen", "Scan screen", 0.0, 0.0, 0.0, 0.01);
    const int Drawers = Read.Count("Drawers", 4);
    for (int Drawer = 0; Drawer < Drawers; ++Drawer)
        Author.HtmlBlock(H(0.0, 0.24 + Drawer * 0.57 / std::max(Drawers - 1, 1) * (Drawers > 1 ? 1.0 : 0.0), D * 0.5 + 0.016), H(W * 0.414, 0.016, 0.016),
                         "ChromeMetal", Numbered("Drawer pull", Drawer));
    int Castor = 0;
    for (const double Sx : { -0.46, 0.46 })
        for (const double Sz : { -0.32, 0.32 })
            Author.HtmlTube(H(Sx * W / 1.16, 0.06, Sz * D / 0.84), H(Sx * W / 1.16, 0.0, Sz * D / 0.84), 0.045, 0.045, "RubberMat", Numbered("Castor", Castor++));
}

//------------------------------------------------------------------------------------------------------------------------
//                                                    2j. GARAGE FLOOR CABLES
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] SketcherComponentSchema ConstructGarageCablesSchema()
{
    SketcherComponentSchema Schema;
    Schema.Generator = "GarageCables";
    Schema.Controls  = {
        LengthControl("CableSpan", "Span", "Cables", 11.5, 6.0, 18.0, {}, "Run length along x (cables stretch, offsets stay)"),
        LengthControl("PowerRadius", "Power cable radius", "Cables", 0.024, 0.012, 0.04),
        ToggleControl("SignalCable", "Signal cable", "Cables", true),
        ToggleControl("AirHose", "Air hose", "Cables", true),
        ToggleControl("CableRamp", "Cable ramp", "Cables", true, {}, "Rubber protector bridging the bundle"),
        MaterialChannel("RubberMat"),
        MaterialChannel("SafetyYellow"),
    };
    return Schema;
}

void ConstructGarageCablesComponent(ComponentAuthoring& Author, const ControlReader& Read)
{
    const double S = Read.Length("CableSpan", 11.5) / 11.5;
    const double Power = Read.Length("PowerRadius", 0.024);
    FloorCable(Author, { { -5.6 * S, -1.20 }, { -4.2 * S, 0.60 }, { -2.8 * S, 1.85 }, { -1.1 * S, 2.55 }, { 0.6 * S, 3.25 }, { 2.1 * S, 4.15 }, { 3.6 * S, 4.95 },
                         { 5.1 * S, 5.45 } },
               Power, Power, "RubberMat", "Power cable");
    if (Read.Toggle("SignalCable"))
        FloorCable(Author, { { -5.3 * S, -0.80 }, { -3.8 * S, 0.90 }, { -2.3 * S, 2.10 }, { -0.7 * S, 2.75 }, { 0.85 * S, 3.40 }, { 2.5 * S, 4.05 }, { 4.2 * S, 4.65 } },
                   0.019, 0.019, "RubberMat", "Signal cable");
    if (Read.Toggle("AirHose"))
        FloorCable(Author, { { 1.2 * S, -3.40 }, { 2.4 * S, -1.60 }, { 3.3 * S, 0.45 }, { 4.6 * S, 2.15 }, { 5.8 * S, 3.45 } }, 0.018, 0.018, "SafetyYellow", "Air hose");
    if (Read.Toggle("CableRamp"))
    {
        Author.HtmlBlock(H(2.35 * S, 0.032, 4.25), H(0.95, 0.032, 0.26), "RubberMat", "Cable ramp", 0.0, -0.45, 0.0, 0.02);
        Author.HtmlBlock(H(2.35 * S, 0.074, 4.25), H(0.88, 0.010, 0.14), "SafetyYellow", "Ramp stripe", 0.0, -0.45, 0.0);
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                                    GENERATOR REGISTRY
//------------------------------------------------------------------------------------------------------------------------

using SchemaRoutine = SketcherComponentSchema (*)();
using BuildRoutine  = void (*)(ComponentAuthoring&, const ControlReader&);

struct GeneratorEntry
{
    SolidArcComponentDescriptor Descriptor = {};
    SchemaRoutine               Schema     = nullptr;
    BuildRoutine                Build      = nullptr;
};

const std::array<GeneratorEntry, 11>& RegisteredGenerators()
{
    static const std::array<GeneratorEntry, 11> Entries = { {
        { { "Stair", "Modular stair", "Components/Stair.solidarc", "",
            "Extruded tread slabs, optional risers, YZ-profile stringer plates on the nosing line, cylinder balusters, handrail, filleted newels", -2.35, 0.42 },
          &ConstructStairSchema, &ConstructStairComponent },
        { { "Workstation", "Tether workstation", "Props/Workstation.solidarc", "BuildWorkstationSurface",
            "Filleted desk slab, splayed cylinder legs, oriented laptop blocks, filleted flight cases, exact torus cable coil", -0.7853981633974483, 0.48 },
          &ConstructWorkstationSchema, &ConstructWorkstationComponent },
        { { "WindFan", "Wind fan", "Props/WindFan.solidarc", "BuildStudioFanSurface",
            "Revolved tapered legs and mast, hollow drum sleeve, torus guard rings, flat swept blade plates, revolved spinner", -0.7853981633974483, 0.30 },
          &ConstructWindFanSchema, &ConstructWindFanComponent },
        { { "CarLift", "Four-post car lift", "Props/CarLift.solidarc", "BuildCarLiftSurface",
            "Extruded posts, runways and beams, cylinder rams, rolled approach ramps, pump unit", -0.7853981633974483, 0.42 },
          &ConstructCarLiftSchema, &ConstructCarLiftComponent },
        { { "ToolCart", "Garage tool cart", "Props/GarageToolCart.solidarc", "BuildGaragePropsSurface (tool-cart)",
            "Filleted shelves, cylinder uprights and castors, drawer chest, stacked tyre cylinders", -0.7853981633974483, 0.42 },
          &ConstructToolCartSchema, &ConstructToolCartComponent },
        { { "TyreRack", "Garage tyre rack", "Props/GarageTyreRack.solidarc", "BuildGaragePropsSurface (tire-rack)",
            "Cylinder posts, extruded tier beams, horizontal tyre and rim cylinders, revolved jack-stand cones", -0.7853981633974483, 0.36 },
          &ConstructTyreRackSchema, &ConstructTyreRackComponent },
        { { "ToolChest", "Roller tool chest", "Props/GarageToolChest.solidarc", "BuildGaragePropsSurface (tool-chest)",
            "Filleted chest body, drawer pulls, pitched open lid, socket rail cylinders", -0.7853981633974483, 0.42 },
          &ConstructToolChestSchema, &ConstructToolChestComponent },
        { { "Workbench", "Pegboard workbench", "Props/GarageWorkbench.solidarc", "BuildGaragePropsSurface (workbench)",
            "Timber slab, extruded legs and pegboard, hanging tools, shelf light, banded storage drum", -0.7853981633974483, 0.36 },
          &ConstructWorkbenchSchema, &ConstructWorkbenchComponent },
        { { "AirCompressor", "Air compressor station", "Props/GarageAirCompressor.solidarc", "BuildGaragePropsSurface (air-compressor)",
            "Cylinder receiver with spherical dome, pump deck, torus hose coil, domed gas cylinders with revolved valves", -0.7853981633974483, 0.36 },
          &ConstructAirCompressorSchema, &ConstructAirCompressorComponent },
        { { "DiagnosticCabinet", "Diagnostic cabinet", "Props/GarageDiagnosticCabinet.solidarc", "BuildGaragePropsSurface (diagnostic-cabinet)",
            "Filleted cabinet body, inset scan screen, drawer pulls, castor cylinders", -0.7853981633974483, 0.36 },
          &ConstructDiagnosticCabinetSchema, &ConstructDiagnosticCabinetComponent },
        { { "GarageCables", "Garage floor cables", "Props/GarageCables.solidarc", "BuildGarageCablesSurface",
            "G1 filleted swept floor cables, filleted rubber cable ramp", -0.7853981633974483, 0.62 },
          &ConstructGarageCablesSchema, &ConstructGarageCablesComponent },
    } };
    return Entries;
}

[[nodiscard]] const GeneratorEntry* FindGenerator(std::string_view Generator) noexcept
{
    for (const GeneratorEntry& Entry : RegisteredGenerators())
        if (Entry.Descriptor.Generator == Generator) return &Entry;
    return nullptr;
}

// 📝 The generator's defaults define which controls exist and their ranges; Source only contributes amounts and tints
//    (clamped, counts rounded, toggles snapped to 0 / 1). Unknown controls in Source are dropped, missing ones defaulted.
[[nodiscard]] SketcherComponentSchema NormaliseSchema(const GeneratorEntry& Entry, const SketcherComponentSchema& Source)
{
    SketcherComponentSchema Normalised = Entry.Schema();
    for (SketcherComponentControl& Control : Normalised.Controls)
    {
        const SketcherComponentControl* Given = FindSketcherComponentControl(Source, Control.Name);
        if (!Given) continue;
        switch (Control.Category)
        {
            case SketcherControlCategory::Colour:
                Control.Tint   = { std::clamp(Given->Tint.Red, 0.0, 1.0), std::clamp(Given->Tint.Green, 0.0, 1.0), std::clamp(Given->Tint.Blue, 0.0, 1.0) };
                Control.Finish = Given->Finish;
                break;
            case SketcherControlCategory::Toggle:
                Control.Amount = Given->Amount > 0.5 ? 1.0 : 0.0;
                break;
            case SketcherControlCategory::Count:
                Control.Amount = std::clamp(std::round(Given->Amount), Control.Low, Control.High);
                break;
            default:
                Control.Amount = std::isfinite(Given->Amount) ? std::clamp(Given->Amount, Control.Low, Control.High) : Control.Amount;
                break;
        }
    }
    return Normalised;
}

void RegisterColourChannels(SketcherDocument& Document, const SketcherComponentSchema& Schema)
{
    for (const SketcherComponentControl& Control : Schema.Controls)
    {
        if (Control.Category != SketcherControlCategory::Colour || Control.Material.empty()) continue;
        const std::string Path = SketcherTintMatcapPath(Control.Tint, Control.Finish);
        auto& Customs = Document.Appearance.CustomMatcaps;
        const auto Found = std::find_if(Customs.begin(), Customs.end(), [&](const SketcherCustomMatcap& Custom) { return Custom.Name == Control.Material; });
        if (Found == Customs.end()) Customs.push_back({ Control.Material, Path });
        else Found->Path = Path;
    }
}

[[nodiscard]] double ElapsedMilliseconds(std::chrono::steady_clock::time_point Start) noexcept
{
    return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - Start).count();
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                                    PUBLIC FUNCTIONS
//------------------------------------------------------------------------------------------------------------------------

std::span<const SolidArcComponentDescriptor> QuerySolidArcComponentDescriptors() noexcept
{
    static const std::vector<SolidArcComponentDescriptor> Descriptors = []
    {
        std::vector<SolidArcComponentDescriptor> Built;
        for (const GeneratorEntry& Entry : RegisteredGenerators()) Built.push_back(Entry.Descriptor);
        return Built;
    }();
    return Descriptors;
}

const SolidArcComponentDescriptor* FindSolidArcComponentDescriptor(std::string_view Generator) noexcept
{
    const GeneratorEntry* Entry = FindGenerator(Generator);
    return Entry ? &Entry->Descriptor : nullptr;
}

SketcherComponentSchema ConstructSolidArcComponentSchema(std::string_view Generator)
{
    const GeneratorEntry* Entry = FindGenerator(Generator);
    return Entry ? Entry->Schema() : SketcherComponentSchema{};
}

const std::vector<SolidArcComponentPreset>& QuerySolidArcComponentPresets()
{
    static const std::vector<SolidArcComponentPreset> Presets = []
    {
        std::vector<SolidArcComponentPreset> Built;
        for (const GeneratorEntry& Entry : RegisteredGenerators()) Built.push_back({ Entry.Descriptor.Generator, Entry.Descriptor.ContainerPath, {} });
        Built.push_back({ "Workstation", "Props/WorkstationGripCases.solidarc", { { "Desk", 0.0 } } });
        return Built;
    }();
    return Presets;
}

SketcherComponentSchema ConstructSolidArcPresetSchema(const SolidArcComponentPreset& Preset)
{
    SketcherComponentSchema Schema = ConstructSolidArcComponentSchema(Preset.Generator);
    for (const auto& [Name, Amount] : Preset.Overrides)
    {
        if (SketcherComponentControl* Control = FindSketcherComponentControl(Schema, Name)) Control->Amount = Amount;
    }
    return Schema;
}

SketcherDocument ConstructSolidArcComponentDocument(const SketcherComponentSchema& Schema, std::string& OutFailureDiagnostic)
{
    OutFailureDiagnostic.clear();
    const GeneratorEntry* Entry = FindGenerator(Schema.Generator);
    if (!Entry)
    {
        OutFailureDiagnostic = "no registered component generator named " + Schema.Generator;
        return CreateSketcherDocument(Schema.Generator.empty() ? std::string("Untitled") : Schema.Generator);
    }
    const std::string           Title      = std::string(Entry->Descriptor.Generator);
    SketcherDocument            Document   = CreateSketcherDocument(Title);
    const SketcherComponentSchema Normalised = NormaliseSchema(*Entry, Schema);
    Document.Component                     = Normalised;
    Document.Tree.Description              = std::string(Entry->Descriptor.EngineeringSummary);
    RegisterColourChannels(Document, Normalised);

    EquipmentBuildRecorder Recorder{ Document, OutFailureDiagnostic, true };
    ComponentAuthoring     Author{ Recorder };
    const ControlReader    Read{ Document.Component };
    Entry->Build(Author, Read);

    // 📝 Construction commands leave a history behind; a generated component starts with a clean one.
    Document.UndoEntries.clear();
    Document.RedoEntries.clear();
    Document.Selection = {};
    if (OutFailureDiagnostic.empty())
    {
        if (!Document.Summary.PresentCondition || Document.Summary.Bodies.empty())
        {
            OutFailureDiagnostic = Title + ": the generator produced no body";
        }
        else if (!Document.Summary.SoundCondition)
        {
            for (const SketcherBodyFigures& Body : Document.Summary.Bodies)
            {
                if (Body.SoundCondition) continue;
                OutFailureDiagnostic = Title + ": body " + Body.Caption + " (" + Body.Key + ") failed the B-rep audit";
                break;
            }
        }
    }
    return Document;
}

SketcherDocument PreviewSketcherComponentControl(const SketcherDocument& Document, const std::string& Control, double Amount, std::string& OutRefusal)
{
    SketcherComponentSchema Schema = Document.Component;
    SketcherComponentControl* Target = FindSketcherComponentControl(Schema, Control);
    if (!Target)
    {
        OutRefusal = "the component has no control named " + Control;
        return CreateSketcherDocument(Document.Title);
    }
    Target->Amount = Amount;
    SketcherDocument Staged = ConstructSolidArcComponentDocument(Schema, OutRefusal);
    Staged.Title = Document.Title;
    return Staged;
}

SketcherCommandOutcome ReplaceSketcherComponent(SketcherDocument& Document, const SketcherComponentSchema& Schema, const std::string& Label)
{
    const auto             Start = std::chrono::steady_clock::now();
    SketcherCommandOutcome Outcome;
    Outcome.Label = Label;
    std::string      Refusal;
    SketcherDocument Rebuilt = ConstructSolidArcComponentDocument(Schema, Refusal);
    if (!Refusal.empty())
    {
        Outcome.Refusal      = Refusal;
        Outcome.Milliseconds = ElapsedMilliseconds(Start);
        return Outcome;
    }
    // 💡 Picture planes, reference surfaces, drawing sheet and dimensions stay the document's; custom matcaps that are
    //    not colour channels (user pictures) are carried over so face / body assignments elsewhere keep resolving.
    for (const SketcherCustomMatcap& Custom : Document.Appearance.CustomMatcaps)
    {
        if (Custom.Path.starts_with(SketcherTintMatcapPrefix)) continue;
        auto& Customs = Rebuilt.Appearance.CustomMatcaps;
        if (std::none_of(Customs.begin(), Customs.end(), [&](const SketcherCustomMatcap& Known) { return Known.Name == Custom.Name; })) Customs.push_back(Custom);
    }
    Outcome.AcceptedCondition = true;
    Outcome.Milliseconds      = ElapsedMilliseconds(Start);
    return AdoptSketcherPreview(Document, std::move(Rebuilt), Outcome);
}

SketcherCommandOutcome AssignSketcherComponentControl(SketcherDocument& Document, const std::string& Control, double Amount)
{
    SketcherComponentSchema   Schema = Document.Component;
    SketcherComponentControl* Target = FindSketcherComponentControl(Schema, Control);
    if (!Target)
    {
        SketcherCommandOutcome Refused;
        Refused.Label   = "Component " + Control;
        Refused.Refusal = "the component has no control named " + Control;
        return Refused;
    }
    if (Target->Category == SketcherControlCategory::Colour)
    {
        SketcherCommandOutcome Refused;
        Refused.Label   = "Component " + Control;
        Refused.Refusal = Control + " is a colour channel (use AssignSketcherComponentTint)";
        return Refused;
    }
    Target->Amount = Amount;
    char Text[64];
    std::snprintf(Text, sizeof(Text), "%.4g", Amount);
    const std::string Caption = Target->Category == SketcherControlCategory::Toggle ? (Target->Caption + (Amount > 0.5 ? " on" : " off"))
                                                                                    : (Target->Caption + " " + Text);
    return ReplaceSketcherComponent(Document, Schema, Caption);
}

} // namespace Frontier::Workspaces::Sketcher
