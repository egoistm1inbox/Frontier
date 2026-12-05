/*============================================================================================================================================
                                                      SOLIDARCMODULARCOMPONENTS.CPP
============================================================================================================================================*/
// 🧩 Registered SolidArc modular component generators: stair plus every procedural studio / garage prop, rebuilt from saved controls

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
    std::string Cable(const OrthonormalBasis& Plane, const std::vector<Vector2>& Path, double Radius, const std::string& Material, const std::string& Caption)
    {
        if (!Recorder.HealthyCondition || Path.size() < 2 || Radius <= 1.0e-5) return {};
        const std::string Body = Recorder.SweepBentPipe(Plane, Path, 6.0 * Radius, Radius, FeatureCombination::Separate, {}, Caption.c_str());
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

const std::array<GeneratorEntry, 1>& RegisteredGenerators()
{
    static const std::array<GeneratorEntry, 1> Entries = { {
        { { "Stair", "Modular stair", "Components/Stair.solidarc", "",
            "Extruded tread slabs, optional risers, YZ-profile stringer plates on the nosing line, cylinder balusters, handrail, filleted newels",
            -2.35, 0.42 },
          &ConstructStairSchema, &ConstructStairComponent },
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

SketcherDocument StageSketcherComponentControl(const SketcherDocument& Document, const std::string& Control, double Amount, std::string& OutRefusal)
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
