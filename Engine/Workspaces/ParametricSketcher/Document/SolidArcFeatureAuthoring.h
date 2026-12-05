/*============================================================================================================================================
                                                         SOLIDARCFEATUREAUTHORING.H                                                         
============================================================================================================================================*/
// 🧩 Shared SolidArc B-rep authoring primitives: sketch bases plus the recorder that sketches, extrudes, revolves, pipes and lofts
#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES                                                        
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/ParametricSketcher/Document/SketcherDocument.h"

#include <numbers>
#include <string>
#include <vector>

namespace Frontier::Workspaces::Sketcher::SolidArcAuthoring
{

using GeometrySpace::Parametric::BlendProfile;
using GeometrySpace::Parametric::FeatureCombination;
using GeometrySpace::Parametric::OrthonormalBasis;
using GeometrySpace::Parametric::SketchCornerShape;
using GeometrySpace::Parametric::Vector2;
using GeometrySpace::Parametric::Vector3;

//------------------------------------------------------------------------------------------------------------------------
//                                                       CONSTANTS                                                        
//------------------------------------------------------------------------------------------------------------------------

inline constexpr double PiValue    = std::numbers::pi;                                       // [rad] - Half turn
inline constexpr double TwoPiValue = 2.0 * std::numbers::pi;                                 // [rad] - Full turn
inline constexpr double HalfPi     = 0.5 * std::numbers::pi;                                 // [rad] - Quarter turn
inline constexpr double DegToRad   = std::numbers::pi / 180.0;                               // [rad] - One degree

//------------------------------------------------------------------------------------------------------------------------
//                                         ORTHONORMAL SKETCH BASIS CONSTRUCTORS                                          
//------------------------------------------------------------------------------------------------------------------------

// 📝 XY: sketch (u, v) = world (x, y), extrude +z. XZ: sketch v = world +z, extrude -y. YZ: sketch u = world +y, v = +z,
//    extrude +x. Custom: Gram-Schmidt of AxisX / AxisY, extrude along AxisX × AxisY.
[[nodiscard]] OrthonormalBasis ConstructBasisXY(Vector3 Origin) noexcept;
[[nodiscard]] OrthonormalBasis ConstructBasisXZ(Vector3 Origin) noexcept;
[[nodiscard]] OrthonormalBasis ConstructBasisYZ(Vector3 Origin) noexcept;
[[nodiscard]] OrthonormalBasis ConstructCustomBasis(Vector3 Origin, Vector3 AxisX, Vector3 AxisY) noexcept;

//------------------------------------------------------------------------------------------------------------------------
//                                            ATOMIC CAD AUTHORING ACCUMULATOR                                            
//------------------------------------------------------------------------------------------------------------------------

// 📝 Every call appends editable sketch + feature steps to Document. The first refusal latches HealthyCondition = false and
//    writes "ContextLabel: refusal" into Diagnostic; every later call then returns empty without touching the document.
//    New / Separate combinations return the created body key; Union / Difference / Intersection return TargetBody.
struct EquipmentBuildRecorder
{
    SketcherDocument& Document;
    std::string&      Diagnostic;
    bool              HealthyCondition = true;

    bool RecordOutcome(const SketcherCommandOutcome& Outcome, const char* ContextLabel);

    [[nodiscard]] std::string LatestStepLabel() const;

    [[nodiscard]] std::string LatestBodyKey() const;

    void LabelAndStyleBody(const std::string& BodyKey, const std::string& CaptionText, const std::string& MatcapName);

    [[nodiscard]] FeatureCombination ResolveInitialOrSeparate(FeatureCombination Requested) const noexcept;

    std::string ExtrudeCenteredRect(
        const OrthonormalBasis& Plane,
        double                  CenterU,
        double                  CenterV,
        double                  SpanU,
        double                  SpanV,
        double                  CornerRadius,
        SketchCornerShape       CornerShape,
        double                  Distance,
        FeatureCombination      Combination,
        const std::string&      TargetBody,
        const char*             ContextLabel);

    std::string ExtrudeCircle(
        const OrthonormalBasis& Plane,
        double                  CenterU,
        double                  CenterV,
        double                  Radius,
        double                  Distance,
        FeatureCombination      Combination,
        const std::string&      TargetBody,
        const char*             ContextLabel);

    std::string ExtrudeRegularPolygon(
        const OrthonormalBasis& Plane,
        double                  CenterU,
        double                  CenterV,
        double                  Radius,
        int                     Sides,
        double                  PhaseRadians,
        double                  CornerRadius,
        double                  Distance,
        FeatureCombination      Combination,
        const std::string&      TargetBody,
        const char*             ContextLabel);

    std::string ExtrudeClosedPolyline(
        const OrthonormalBasis&     Plane,
        const std::vector<Vector2>& Contour,
        double                      CornerRadius,
        SketchCornerShape           CornerShape,
        double                      Distance,
        FeatureCombination          Combination,
        const std::string&          TargetBody,
        const char*                 ContextLabel);

    std::string ExtrudeSlot(
        const OrthonormalBasis& Plane,
        Vector2                 EndpointA,
        Vector2                 EndpointB,
        double                  SlotHalfWidth,
        double                  Distance,
        FeatureCombination      Combination,
        const std::string&      TargetBody,
        const char*             ContextLabel);

    // Revolves a closed meridian polyline (Radius >= 0, AxialOffset) around the sketch Y-axis
    std::string RevolveMeridian(
        const OrthonormalBasis&     MeridianPlane,
        const std::vector<Vector2>& MeridianPoints,
        double                      AngleRadians,
        FeatureCombination          Combination,
        const std::string&          TargetBody,
        const char*                 ContextLabel);

    // Revolves an off-axis circle around the sketch Y-axis (exact torus or partial curved tubular rail!)
    std::string RevolveCircleSection(
        const OrthonormalBasis& MeridianPlane,
        double                  MajorRadius,
        double                  AxialOffset,
        double                  TubeRadius,
        double                  AngleRadians,
        FeatureCombination      Combination,
        const std::string&      TargetBody,
        const char*             ContextLabel);

    // Sweeps a circular pipe along a uniformly arc-length-sampled G1 rounded-elbow spline path (curvature-safe: R_min >= 3.4 * TubeRadius)
    std::string SweepBentPipe(
        const OrthonormalBasis&     PathPlane,
        const std::vector<Vector2>& Waypoints,
        double                      ElbowBendRadius,
        double                      TubeRadius,
        FeatureCombination          Combination,
        const std::string&          TargetBody,
        const char*                 ContextLabel);

    // Constructs a closed polygon sketch on a station plane for multi-station solid lofting
    std::string ConstructPolygonLoftSection(
        const OrthonormalBasis& StationPlane,
        double                  Radius,
        int                     Sides,
        double                  PhaseRadians,
        const char*             ContextLabel);

    // Constructs a crisp closed rectangular section on a station plane for clean planar-wall solid lofting
    std::string ConstructRectLoftSection(
        const OrthonormalBasis& StationPlane,
        double                  SpanU,
        double                  SpanV,
        double                  /*CornerFillet*/,
        const char*             ContextLabel);

    std::string LoftSolidFromSections(const std::vector<std::string>& SectionLabels, const char* ContextLabel);

    bool MachineCompoundCutter(
        SketcherCompoundCutterCategory CutterType,
        const std::string&             TargetBody,
        const OrthonormalBasis&        FaceSpot,
        double                         OuterRadius,
        double                         OuterDepth,
        double                         InnerRadius,
        double                         InnerDepth,
        double                         /*SpanLength*/,
        const char*                    ContextLabel);

    // Applies genuine 3D rolling-ball fillets or chamfers to edges of TargetBody inside [BoxMin, BoxMax]
    void ApplyRollingBallBevelsInBox(
        const std::string& TargetBody,
        Vector3            BoxMin,
        Vector3            BoxMax,
        BlendProfile       Profile,
        double             Size,
        double             MinEdgeLength = 0.015);
};

} // namespace Frontier::Workspaces::Sketcher::SolidArcAuthoring
