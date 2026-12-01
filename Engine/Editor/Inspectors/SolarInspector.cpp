/*============================================================================================================================================
                                                            SOLARINSPECTOR.CPP
============================================================================================================================================*/
// 🧩 Brand-new 1:1 HTML parity port of Sun (Solar) Inspector (5 pages: Overview, Temperature, Sun disc, Dynamic, Baking)

#include "Engine/Editor/Inspectors/SolarInspector.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"
#include "Engine/Constants/MathConstants.h"
#include "Engine/GeometricRaster/Atmosphere/CelestialEphemerisSolver.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>

namespace Frontier
{

namespace
{

[[nodiscard]] uint8_t ClampByteSol(float V) noexcept
{
    return static_cast<uint8_t>(std::clamp(std::lround(V), 0l, 255l));
}

// Exact SunGraph.jsx temperature Planck spectrum: B(L)=1/(L^5*expm1(14387769/(L*T))), L in nm, T in Kelvin
[[nodiscard]] float PlanckBandPower(float Nm, float Kelvin) noexcept
{
    const float L = std::max(1.0f, Nm);
    const float X = 14387769.0f / (L * Kelvin);
    const float Ex = std::expm1(X);
    if (std::fabs(Ex) < 1.0e-12f) return 0.0f;
    return 1.0f / (std::pow(L, 5.0f) * Ex);
}

[[nodiscard]] float NormalizedPlanckPeak(float Kelvin) noexcept
{
    float Peak = 0.0f;
    for (int I = 0; I < 81; ++I)
    {
        Peak = std::max(Peak, PlanckBandPower(380.0f + static_cast<float>(I) * 5.0f, Kelvin));
    }
    return std::max(1.0e-12f, Peak);
}

[[nodiscard]] float NormalizedPlanck(float Nm, float Kelvin) noexcept
{
    return std::clamp(PlanckBandPower(Nm, Kelvin) / NormalizedPlanckPeak(Kelvin), 0.0f, 1.0f);
}

// Day facts replicate SunCards.jsx SunDay: 241 samples at 0.1h, crossing at Elevation + 0.83° = 0
struct SolarDayFacts
{
    float   Hours       = 0.0f;
    float   Elevation   = 0.0f;
    float   Azimuth     = 0.0f;
    bool    Manual      = false;
    float   Rise        = 0.0f;
    float   Sunset      = 0.0f;
    float   Length      = 0.0f;
    bool    HasRise     = false;
    bool    HasSunset   = false;
    float   PeakElev    = 0.0f;
    float   PeakHours   = 0.0f;
    float   AirMass     = 0.0f;
    bool    HasAirMass  = false;
    std::string Phase;
    std::string Compass;
};

[[nodiscard]] std::string SolarPhaseLabel(float Elev) noexcept
{
    if (Elev >= 0.0f)           return "Day";
    if (Elev >= -6.0f)          return "Civil twilight";
    if (Elev >= -12.0f)         return "Nautical twilight";
    if (Elev >= -18.0f)         return "Astronomical twilight";
    return "Night";
}

[[nodiscard]] std::string SolarCompassLabel(float Az) noexcept
{
    static constexpr std::array<const char*, 8u> Comp = {{ "N", "NE", "E", "SE", "S", "SW", "W", "NW" }};
    const float Wrapped = std::fmod(std::fmod(Az, 360.0f) + 360.0f, 360.0f);
    const int Idx = static_cast<int>(std::lround(Wrapped / 45.0f)) % 8;
    return Comp[static_cast<std::size_t>(Idx)];
}

[[nodiscard]] float Wrap24(float Hours) noexcept
{
    return std::fmod(std::fmod(Hours, 24.0f) + 24.0f, 24.0f);
}

[[nodiscard]] std::string SolarClock(float Hours) noexcept
{
    const int Minutes = static_cast<int>(std::lround(Wrap24(Hours) * 60.0f)) % 1440;
    char Buf[16]{};
    std::snprintf(Buf, sizeof(Buf), "%02d:%02d", Minutes / 60, Minutes % 60);
    return std::string(Buf);
}

[[nodiscard]] SolarDayFacts ComputeSolarDayFacts(const GeometricRaster::SolarCelestialConfiguration& Solar, const GeometricRaster::SolarEphemerisOutcome& Solved) noexcept
{
    SolarDayFacts Facts {};
    Facts.Hours     = Wrap24(Solar.LocalHours);
    Facts.Manual    = Solar.ManualDirectionOverride;
    Facts.Elevation = Facts.Manual ? Solar.ManualElevationDegrees : Solved.ElevationDegrees;
    Facts.Azimuth   = Facts.Manual ? Solar.ManualAzimuthDegrees : Solved.AzimuthDegrees;

    GeometricRaster::SolarCelestialConfiguration Base = Solar;
    Base.ManualDirectionOverride = false;

    std::array<float, 241u> SampleElev {};
    for (int Step = 0; Step < 241; ++Step)
    {
        Base.LocalHours = static_cast<float>(Step) * 0.1f;
        const auto S = GeometricRaster::CelestialEphemerisSolver::SolveSolarEphemeris(Base);
        SampleElev[static_cast<std::size_t>(Step)] = S.ElevationDegrees;
    }

    auto Crossing = [&](bool Rising) noexcept -> float
    {
        for (int Step = 1; Step < 241; ++Step)
        {
            const float A = SampleElev[static_cast<std::size_t>(Step - 1)] + 0.83f;
            const float B = SampleElev[static_cast<std::size_t>(Step)] + 0.83f;
            if (Rising ? (A < 0.0f && B >= 0.0f) : (A >= 0.0f && B < 0.0f))
            {
                return static_cast<float>(Step - 1) * 0.1f + (A / (A - B)) * 0.1f;
            }
        }
        return -1.0f;
    };

    const float Rise   = Crossing(true);
    const float Sunset = Crossing(false);
    Facts.HasRise     = (Rise   >= 0.0f);
    Facts.HasSunset   = (Sunset >= 0.0f);
    Facts.Rise        = Rise;
    Facts.Sunset      = Sunset;

    if (Facts.HasRise && Facts.HasSunset)
    {
        Facts.Length = std::fmod(Sunset - Rise + 24.0f, 24.0f);
    }
    else if (SampleElev[120] > 0.0f)
    {
        Facts.Length = 24.0f;
    }

    int PeakIdx = 0;
    for (int Step = 1; Step < 241; ++Step)
    {
        if (SampleElev[static_cast<std::size_t>(Step)] > SampleElev[static_cast<std::size_t>(PeakIdx)])
        {
            PeakIdx = Step;
        }
    }
    Facts.PeakElev  = SampleElev[static_cast<std::size_t>(PeakIdx)];
    Facts.PeakHours = static_cast<float>(PeakIdx) * 0.1f;

    if (Facts.Elevation > 0.0f)
    {
        const float AltRad = Facts.Elevation * static_cast<float>(Frontier::Constants::PiFloat / 180.0);
        Facts.AirMass = 1.0f / (std::sin(AltRad) + 0.50572f * std::pow(Facts.Elevation + 6.07995f, -1.6364f));
        Facts.HasAirMass = true;
    }

    Facts.Phase   = SolarPhaseLabel(Facts.Elevation);
    Facts.Compass = SolarCompassLabel(Facts.Azimuth);
    return Facts;
}

// Dashed vertical line helper
[[nodiscard]] void ConstructDashedVLine(
    PixelSpace& Surface, float X, float TopY, float BottomY, ColorRgba Ink,
    float DashLen, float GapLen, float Thickness = 1.0f) noexcept
{
    InspectorPrimitives::ConstructDashedSegment(Surface, Point2D{ X, TopY }, Point2D{ X, BottomY }, Ink, DashLen, GapLen, Thickness);
}

// Exact .sun-ref-status 2-col row (#18191a, 16px radius, small + strong)
[[nodiscard]] float ConstructSolarRefStatus(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    const SolarDayFacts& Facts) noexcept
{
    constexpr const char* Deg = "\xC2\xB0";
    const float Gap = 7.0f;
    const float HalfW = (InnerWidth - Gap) * 0.5f;
    const float RowH = 76.0f;
    for (int Col = 0; Col < 2; ++Col)
    {
        const Rectangle2D Box { LeftX + static_cast<float>(Col) * (HalfW + Gap), TopY, HalfW, RowH };
        Surface.FillRectangle(Box, ColorRgba{ 24u, 25u, 26u, 255u }, 16.0f);
        Surface.StrokeRectangle(Box, ColorRgba{ 255u, 255u, 255u, 18u }, 16.0f, 1.0f);
        const float X = Box.X + 12.0f;
        const float Y = Box.Y + 12.0f;

        if (Col == 0)
        {
            WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { X, Y }, 10.0f, ColorRgba{ 133u, 133u, 133u, 255u }, Facts.Elevation < 0.0f ? "Below horizon" : "Above horizon");
            char Buf[32]{};
            std::snprintf(Buf, sizeof(Buf), "%.1f%s", Facts.Elevation, Deg);
            WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { X, Y + 26.0f }, 26.0f, ColorRgba{ 233u, 233u, 233u, 255u }, Buf);
        }
        else
        {
            WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { X, Y }, 10.0f, ColorRgba{ 133u, 133u, 133u, 255u }, Facts.Phase.c_str());
            char AzBuf[64]{};
            std::snprintf(AzBuf, sizeof(AzBuf), "%.0f%s %s", Facts.Azimuth, Deg, Facts.Compass.c_str());
            WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { X, Y + 26.0f }, 26.0f, ColorRgba{ 233u, 233u, 233u, 255u }, AzBuf);
        }
    }
    return TopY + RowH + 9.0f;
}

// Exact .sun-ref-card: header (Position + 2 PROPS badge), Solar Orbit row, SunGizmo, Latitude row
[[nodiscard]] float ConstructSolarRefCard(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    const SolarDayFacts& Facts,
    GeometricRaster::SolarCelestialConfiguration& Solar,
    const PaneInputReading& Input,
    bool& OutMutated) noexcept
{
    constexpr const char* Deg = "\xC2\xB0";
    const Rectangle2D Card { LeftX, TopY, InnerWidth, 402.0f };
    Surface.FillRectangle(Card, ColorRgba{ 24u, 25u, 26u, 255u }, 16.0f);
    Surface.StrokeRectangle(Card, ColorRgba{ 255u, 255u, 255u, 18u }, 16.0f, 1.0f);

    // Header: "☼  Position" left + "2 PROPS" badge right
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Medium, { Card.X + 15.0f, Card.Y + 15.0f }, 12.0f, ColorRgba{ 233u, 233u, 233u, 255u }, "\xE2\x98\x81  Position");
    const char* Badge = "2 PROPS";
    const float BW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 9.0f, Badge) + 14.0f;
    const Rectangle2D BadgeBox { Card.Right() - 15.0f - BW, Card.Y + 12.0f, BW, 18.0f };
    Surface.FillRectangle(BadgeBox, ColorRgba{ 255u, 255u, 255u, 21u }, 12.0f);
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { BadgeBox.Center().X - WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 9.0f, Badge) * 0.5f, BadgeBox.Y + 4.0f }, 9.0f, ColorRgba{ 119u, 119u, 119u, 255u }, Badge);

    // Solar Orbit row
    const float OrbitY = Card.Y + 41.0f;
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { Card.X + 15.0f, OrbitY }, 11.0f, ColorRgba{ 170u, 170u, 170u, 255u }, "Solar Orbit");
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { Card.X + 15.0f, OrbitY + 15.0f }, 10.0f, ColorRgba{ 133u, 133u, 133u, 255u }, "Drag the sun to steer its direction");
    char ElBuf[32]{}, AzBuf[32]{};
    std::snprintf(ElBuf, sizeof(ElBuf), "EL %.1f%s", Facts.Elevation, Deg);
    std::snprintf(AzBuf, sizeof(AzBuf), "AZ %.0f%s", Facts.Azimuth, Deg);
    const float RightX = Card.Right() - 15.0f;
    char HrsBuf[64]{};
    std::snprintf(HrsBuf, sizeof(HrsBuf), "%.2f h  %.0f%s", Facts.Hours, Facts.Azimuth, Deg);
    const float HW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 20.0f, HrsBuf);
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { RightX - HW, OrbitY }, 20.0f, ColorRgba{ 233u, 233u, 233u, 255u }, HrsBuf);
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { Card.X + 15.0f, OrbitY + 30.0f }, 10.0f, ColorRgba{ 133u, 133u, 133u, 255u }, ElBuf);
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { Card.X + 15.0f, OrbitY + 42.0f }, 10.0f, ColorRgba{ 133u, 133u, 133u, 255u }, AzBuf);

    // SunGizmo: 360x280 viewBox dome (cx=180, cy=143, r=103, ry=49) with horizon, arcs, spokes, sun
    const Rectangle2D GizmoBox { Card.X + 15.0f, OrbitY + 66.0f, InnerWidth - 30.0f, 220.0f };
    {
        const float GCX = GizmoBox.X + GizmoBox.Width * 0.5f;
        const float GCY = GizmoBox.Y + GizmoBox.Height * 0.5f;
        const float GR  = std::min(GizmoBox.Width, GizmoBox.Height) * 0.5f - 6.0f;
        const float GRY = GR * 0.475f; // ry/r = 49/103

        // Horizon fill (#151515 @ 0.6)
        Surface.FillEllipse(Point2D{ GCX, GCY }, GR, GRY, ColorRgba{ 21u, 21u, 21u, 153u });

        // 3 inner ellipses (0.25, 0.5, 0.75) + outer ellipse #707070 @ 0.65
        for (float Frac : { 0.25f, 0.5f, 0.75f })
        {
            Surface.StrokeEllipse(Point2D{ GCX, GCY }, GR * Frac, GRY * Frac, ColorRgba{ 255u, 255u, 255u, 18u }, 1.0f);
        }
        Surface.StrokeEllipse(Point2D{ GCX, GCY }, GR, GRY, ColorRgba{ 112u, 112u, 112u, 166u }, 1.2f);

        // 12 spokes #ffffff12
        for (int S = 0; S < 12; ++S)
        {
            const float A = static_cast<float>(S) * 30.0f * static_cast<float>(Frontier::Constants::PiFloat / 180.0);
            Surface.StrokeLine(Point2D{ GCX, GCY }, Point2D{ GCX + std::cos(A) * GR, GCY + std::sin(A) * GRY }, ColorRgba{ 255u, 255u, 255u, 18u }, 1.0f);
        }

        const auto DrawArc = [&](float StartDeg, float EndDeg, float RadiusX, float RadiusY, ColorRgba Ink, float Thickness, bool Dashed) noexcept
        {
            const int Steps = 96;
            for (int I = 0; I < Steps; ++I)
            {
                const float A0 = (StartDeg + (EndDeg - StartDeg) * static_cast<float>(I) / static_cast<float>(Steps)) * static_cast<float>(Frontier::Constants::PiFloat / 180.0);
                const float A1 = (StartDeg + (EndDeg - StartDeg) * static_cast<float>(I + 1) / static_cast<float>(Steps)) * static_cast<float>(Frontier::Constants::PiFloat / 180.0);
                if (Dashed && (I % 2 == 0)) continue;
                const Point2D P0 { GCX + std::cos(A0) * RadiusX, GCY + std::sin(A0) * RadiusY };
                const Point2D P1 { GCX + std::cos(A1) * RadiusX, GCY + std::sin(A1) * RadiusY };
                Surface.StrokeLine(P0, P1, Ink, Thickness);
            }
        };

        // Nocturnal dashed arc #77736b @ 0.5 (lower half) + diurnal golden arc #e2ac5b 1.8px (upper half)
        DrawArc(-180.0f, 0.0f, GR * 0.97f, GRY * 0.97f, ColorRgba{ 119u, 115u, 107u, 128u }, 1.2f, true);
        DrawArc(0.0f, 180.0f, GR * 0.97f, GRY * 0.97f, ColorRgba{ 226u, 172u, 91u, 255u }, 1.8f, false);

        // Dashed plumb/horizon line #b8aa8e (vertical through center)
        ConstructDashedVLine(Surface, GCX, GCY - GRY, GCY + GRY, ColorRgba{ 184u, 170u, 142u, 200u }, 3.0f, 3.0f, 1.0f);

        // Ground shadow ellipse #c5c0b6 (bottom)
        Surface.FillEllipse(Point2D{ GCX, GCY + GRY * 0.7f }, GR * 0.7f, GRY * 0.25f, ColorRgba{ 197u, 192u, 182u, 120u });

        // Horizon crossing ring (r=5.5, #181818 fill, #f1efe7 1.7px stroke) at the sun's horizon crossing
        const float SunEl = Facts.Elevation;
        const float SunAz = Facts.Azimuth;
        const float SunAngle = std::atan2(std::sin(SunAz * static_cast<float>(Frontier::Constants::PiFloat / 180.0)), std::cos(SunAz * static_cast<float>(Frontier::Constants::PiFloat / 180.0)));
        const float SunY = GCY - std::tan(std::clamp(SunEl, -85.0f, 85.0f) * static_cast<float>(Frontier::Constants::PiFloat / 180.0)) * GR * 0.9f;
        const float SunX = GCX + std::sin(SunAngle) * GR;

        // Sun radial glow #ffda87
        for (int Ring = 12; Ring >= 1; --Ring)
        {
            const float Frac = static_cast<float>(Ring) / 12.0f;
            const float R = 8.0f + Frac * 26.0f;
            const uint8_t A = ClampByteSol(std::pow(1.0f - Frac, 2.0f) * 100.0f);
            Surface.FillCircle(Point2D{ SunX, SunY }, R, ColorRgba{ 255u, 218u, 135u, A });
        }
        // Sun core r=8 #f4cd75 / #fff4c7 (or #9b805c at night)
        const ColorRgba SunCore = Facts.Elevation > 0.0f ? ColorRgba{ 244u, 205u, 117u, 255u } : ColorRgba{ 155u, 128u, 92u, 255u };
        Surface.FillCircle(Point2D{ SunX, SunY }, 8.0f, SunCore);
        Surface.FillCircle(Point2D{ SunX, SunY }, 4.0f, ColorRgba{ 255u, 244u, 199u, 255u });

        const auto Label = [&](float Deg2, const char* Txt) noexcept
        {
            const float A = Deg2 * static_cast<float>(Frontier::Constants::PiFloat / 180.0);
            const Point2D P { GCX + std::cos(A) * (GR + 12.0f), GCY + std::sin(A) * (GRY + 12.0f) };
            WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { P.X - 3.0f, P.Y - 4.0f }, 9.0f, ColorRgba{ 110u, 110u, 110u, 255u }, Txt);
        };
        Label(-90.0f, "N"); Label(0.0f, "E"); Label(90.0f, "S"); Label(180.0f, "W");

        InspectorPrimitives::RegisterInteractiveRect(GizmoBox);
        const Point2D GizmoCursor { Input.PrimaryPointer.X, Input.PrimaryPointer.Y };
        if (GizmoBox.Contains(GizmoCursor) && Input.PrimaryPointer.Pressed)
        {
            const float DX = (GizmoCursor.X - SunX) * 0.65f;
            const float DY = -(GizmoCursor.Y - SunY) * 0.6f;
            const float NewAz = std::fmod(Facts.Azimuth + DX + 360.0f, 360.0f);
            const float NewEl = std::clamp(Facts.Elevation + DY, -90.0f, 90.0f);
            Solar.ManualDirectionOverride = true;
            Solar.ManualAzimuthDegrees     = NewAz;
            Solar.ManualElevationDegrees   = NewEl;
            OutMutated = true;
        }
    }

    // Latitude row
    const Point2D Cursor { Input.PrimaryPointer.X, Input.PrimaryPointer.Y };
    const float LatY = GizmoBox.Bottom() + 14.0f;
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { Card.X + 15.0f, LatY }, 11.0f, ColorRgba{ 170u, 170u, 170u, 255u }, "Latitude");
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { Card.X + 15.0f, LatY + 15.0f }, 10.0f, ColorRgba{ 133u, 133u, 133u, 255u }, "Adjust observer latitude");
    char LatBuf[32]{};
    std::snprintf(LatBuf, sizeof(LatBuf), "%.1f%s", Solar.SiteLatitudeDegrees, Deg);
    const float LatW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 20.0f, LatBuf);
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { Card.Right() - 15.0f - LatW, LatY }, 20.0f, ColorRgba{ 233u, 233u, 233u, 255u }, LatBuf);

    const Rectangle2D LatSlider { Card.X + 15.0f, LatY + 38.0f, InnerWidth - 30.0f, 4.0f };
    Surface.FillRectangle(LatSlider, ColorRgba{ 40u, 40u, 44u, 255u }, 2.0f);
    const float LatT = std::clamp((Solar.SiteLatitudeDegrees + 90.0f) / 180.0f, 0.0f, 1.0f);
    Surface.FillRectangle({ LatSlider.X, LatSlider.Y, LatT * LatSlider.Width, LatSlider.Height }, ColorRgba{ 232u, 184u, 94u, 255u }, 2.0f);
    const Point2D LatKnob { LatSlider.X + LatT * LatSlider.Width, LatSlider.Center().Y };
    Surface.FillCircle(LatKnob, 6.0f, ColorRgba{ 232u, 184u, 94u, 255u });
    InspectorPrimitives::RegisterInteractiveRect(LatSlider);
    if (LatSlider.Contains(Cursor) && Input.PrimaryPointer.Pressed)
    {
        const float Val = std::clamp(((Cursor.X - LatSlider.X) / LatSlider.Width) * 180.0f - 90.0f, -90.0f, 90.0f);
        Solar.SiteLatitudeDegrees = std::lround(Val * 10.0f) / 10.0f;
        OutMutated = true;
    }

    char LatDeg[48]{};
    std::snprintf(LatDeg, sizeof(LatDeg), "%.1f%s %s", std::fabs(Solar.SiteLatitudeDegrees), Deg, Solar.SiteLatitudeDegrees < 0.0f ? "S" : "N");
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { Card.X + 15.0f, LatSlider.Bottom() + 6.0f }, 10.0f, ColorRgba{ 133u, 133u, 133u, 255u }, LatDeg);

    return Card.Bottom() + 9.0f;
}

// Exact .sun-ref-facts 3x2 grid
[[nodiscard]] float ConstructSolarRefFacts(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    const SolarDayFacts& Facts) noexcept
{
    constexpr const char* Deg = "\xC2\xB0";
    const float RowH = 72.0f;
    const float ColW = (InnerWidth - 4.0f) / 3.0f;
    const float BoxH = RowH * 2.0f;
    const Rectangle2D FactsBox { LeftX, TopY, InnerWidth, BoxH };
    Surface.FillRectangle(FactsBox, ColorRgba{ 24u, 25u, 26u, 255u }, 16.0f);
    Surface.StrokeRectangle(FactsBox, ColorRgba{ 255u, 255u, 255u, 18u }, 16.0f, 1.0f);

    char DlBuf[32]{}, NoonBuf[32]{}, AirBuf[32]{};
    std::snprintf(DlBuf, sizeof(DlBuf), "%.1f h", Facts.Length);
    std::snprintf(NoonBuf, sizeof(NoonBuf), "%.1f%s", Facts.PeakElev, Deg);
    std::snprintf(AirBuf, sizeof(AirBuf), "%.2f", Facts.HasAirMass ? Facts.AirMass : 0.0f);

    for (int Idx = 0; Idx < 6; ++Idx)
    {
        const int Col = Idx % 3;
        const int Row = Idx / 3;
        const float X = FactsBox.X + static_cast<float>(Col) * ColW;
        const float Y = FactsBox.Y + static_cast<float>(Row) * RowH;
        const Rectangle2D Cell { X, Y, ColW, RowH };

        const char* Label = nullptr;
        const char* Value = nullptr;
        if (Idx == 0)      { Label = "SUNRISE";       Value = Facts.HasRise ? SolarClock(Facts.Rise).c_str() : "—"; }
        else if (Idx == 1) { Label = "SUNSET";        Value = Facts.HasSunset ? SolarClock(Facts.Sunset).c_str() : "—"; }
        else if (Idx == 2) { Label = "DAYLIGHT";      Value = DlBuf; }
        else if (Idx == 3) { Label = "NOON ALT.";     Value = NoonBuf; }
        else if (Idx == 4) { Label = "PHASE";         Value = Facts.Phase.c_str(); }
        else               { Label = "AIR MASS";      Value = Facts.HasAirMass ? AirBuf : "—"; }

        if (Col > 0) Surface.StrokeLine({ Cell.X, Cell.Y }, { Cell.X, Cell.Bottom() }, ColorRgba{ 255u, 255u, 255u, 11u }, 1.0f);
        if (Row > 0) Surface.StrokeLine({ Cell.X, Cell.Y }, { Cell.Right(), Cell.Y }, ColorRgba{ 255u, 255u, 255u, 11u }, 1.0f);

        WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { Cell.X + 12.0f, Cell.Y + 12.0f }, 9.0f, ColorRgba{ 133u, 133u, 133u, 255u }, Label);
        WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { Cell.X + 12.0f, Cell.Y + 28.0f }, 16.0f, ColorRgba{ 233u, 233u, 233u, 255u }, Value);
    }
    return FactsBox.Bottom() + 12.0f;
}

// Exact .direction-sliders: two unboxed sliders (Azimuth, Elevation)
[[nodiscard]] float ConstructDirectionSliders(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    GeometricRaster::SolarCelestialConfiguration& Solar,
    const PaneInputReading& Input, bool& OutMutated) noexcept
{
    float CurY = TopY;
    const float RowH = 56.0f;
    constexpr const char* Deg = "\xC2\xB0";

    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { LeftX, CurY + 6.0f }, 11.0f, ColorRgba{ 170u, 170u, 170u, 255u }, "Azimuth");
    const Rectangle2D AzSlider { LeftX, CurY + 24.0f, InnerWidth, 4.0f };
    Surface.FillRectangle(AzSlider, ColorRgba{ 40u, 40u, 44u, 255u }, 2.0f);
    const float AzT = std::clamp(Solar.ManualAzimuthDegrees / 360.0f, 0.0f, 1.0f);
    Surface.FillRectangle({ AzSlider.X, AzSlider.Y, AzT * AzSlider.Width, AzSlider.Height }, ColorRgba{ 232u, 184u, 94u, 255u }, 2.0f);
    const Point2D AzKnob { AzSlider.X + AzT * AzSlider.Width, AzSlider.Center().Y };
    Surface.FillCircle(AzKnob, 6.0f, ColorRgba{ 232u, 184u, 94u, 255u });
    InspectorPrimitives::RegisterInteractiveRect(AzSlider);
    if (AzSlider.Contains(Point2D{ Input.PrimaryPointer.X, Input.PrimaryPointer.Y }) && Input.PrimaryPointer.Pressed)
    {
        const float Val = std::clamp(((Input.PrimaryPointer.X - AzSlider.X) / AzSlider.Width) * 360.0f, 0.0f, 360.0f);
        Solar.ManualAzimuthDegrees = std::lround(Val * 10.0f) / 10.0f;
        Solar.ManualDirectionOverride = true;
        OutMutated = true;
    }
    CurY += RowH;

    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { LeftX, CurY + 6.0f }, 11.0f, ColorRgba{ 170u, 170u, 170u, 255u }, "Elevation");
    const Rectangle2D ElSlider { LeftX, CurY + 24.0f, InnerWidth, 4.0f };
    Surface.FillRectangle(ElSlider, ColorRgba{ 40u, 40u, 44u, 255u }, 2.0f);
    const float ElT = std::clamp((Solar.ManualElevationDegrees + 90.0f) / 180.0f, 0.0f, 1.0f);
    Surface.FillRectangle({ ElSlider.X, ElSlider.Y, ElT * ElSlider.Width, ElSlider.Height }, ColorRgba{ 232u, 184u, 94u, 255u }, 2.0f);
    const Point2D ElKnob { ElSlider.X + ElT * ElSlider.Width, ElSlider.Center().Y };
    Surface.FillCircle(ElKnob, 6.0f, ColorRgba{ 232u, 184u, 94u, 255u });
    InspectorPrimitives::RegisterInteractiveRect(ElSlider);
    if (ElSlider.Contains(Point2D{ Input.PrimaryPointer.X, Input.PrimaryPointer.Y }) && Input.PrimaryPointer.Pressed)
    {
        const float Val = std::clamp(((Input.PrimaryPointer.X - ElSlider.X) / ElSlider.Width) * 180.0f - 90.0f, -90.0f, 90.0f);
        Solar.ManualElevationDegrees = std::lround(Val * 10.0f) / 10.0f;
        Solar.ManualDirectionOverride = true;
        OutMutated = true;
    }

    return CurY + RowH + 12.0f;
}

// Exact SunCards.css .solar-disc visualization
[[nodiscard]] float ConstructSolarDiscVisual(
    PixelSpace& Surface, float CenterX, float CenterY, float Diameter, bool Radiant, float Glare) noexcept
{
    const float R = Diameter * 0.5f;
    if (Radiant && Glare > 0.0f)
    {
        for (int Ring = 14; Ring >= 1; --Ring)
        {
            const float Frac = static_cast<float>(Ring) / 14.0f;
            const float HaloR = R + Frac * (R * 2.2f) * Glare;
            const uint8_t A = ClampByteSol(std::pow(1.0f - Frac, 2.2f) * 70.0f * Glare);
            Surface.FillCircle(Point2D{ CenterX, CenterY }, HaloR, ColorRgba{ 255u, 224u, 166u, A });
        }
    }
    for (int Ring = 8; Ring >= 1; --Ring)
    {
        const float Frac = static_cast<float>(Ring) / 8.0f;
        const float RR = R * Frac;
        const uint8_t A = ClampByteSol(std::pow(1.0f - Frac, 1.5f) * 40.0f);
        Surface.FillCircle(Point2D{ CenterX, CenterY }, RR, ColorRgba{ 252u, 228u, 182u, A });
    }
    Surface.FillCircle(Point2D{ CenterX, CenterY }, R, ColorRgba{ 252u, 228u, 182u, 255u });
    return R;
}

// Exact .sun-temperature-control (Colour Temperature slider + number input + scale)
[[nodiscard]] float ConstructSunTemperatureControl(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    float& InOutKelvin, const PaneInputReading& Input, bool& OutMutated) noexcept
{
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { LeftX, TopY }, 11.0f, ColorRgba{ 170u, 170u, 170u, 255u }, "Colour Temperature");
    const Rectangle2D ValBox { LeftX + InnerWidth - 110.0f, TopY - 2.0f, 100.0f, 24.0f };
    Surface.FillRectangle(ValBox, ColorRgba{ 20u, 20u, 22u, 255u }, 6.0f);
    char ValBuf[32]{};
    std::snprintf(ValBuf, sizeof(ValBuf), "%.0f", InOutKelvin);
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { ValBox.X + 10.0f, ValBox.Y + 6.0f }, 12.0f, ColorRgba{ 233u, 233u, 233u, 255u }, ValBuf);
    const float ValW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 12.0f, ValBuf);
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { ValBox.X + 10.0f + ValW + 4.0f, ValBox.Y + 8.0f }, 10.0f, ColorRgba{ 133u, 133u, 133u, 255u }, "K");

    const Rectangle2D Slider { LeftX, TopY + 30.0f, InnerWidth, 4.0f };
    Surface.FillRectangle(Slider, ColorRgba{ 40u, 40u, 44u, 255u }, 2.0f);
    const float T = std::clamp((InOutKelvin - 1000.0f) / 39000.0f, 0.0f, 1.0f);
    Surface.FillRectangle({ Slider.X, Slider.Y, T * Slider.Width, Slider.Height }, ColorRgba{ 255u, 225u, 192u, 255u }, 2.0f);
    const Point2D Knob { Slider.X + T * Slider.Width, Slider.Center().Y };
    Surface.FillCircle(Knob, 6.0f, ColorRgba{ 255u, 225u, 192u, 255u });
    InspectorPrimitives::RegisterInteractiveRect(Slider);
    if (Slider.Contains(Point2D{ Input.PrimaryPointer.X, Input.PrimaryPointer.Y }) && Input.PrimaryPointer.Pressed)
    {
        const float Val = std::clamp(((Input.PrimaryPointer.X - Slider.X) / Slider.Width) * 39000.0f + 1000.0f, 1000.0f, 40000.0f);
        InOutKelvin = std::lround(Val / 50.0f) * 50.0f;
        OutMutated = true;
    }

    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { LeftX, Slider.Bottom() + 6.0f }, 10.0f, ColorRgba{ 133u, 133u, 133u, 255u }, "1000 warm");
    const float SunW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 10.0f, "5800 sun");
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { LeftX + Slider.Width * 0.5f - SunW * 0.5f, Slider.Bottom() + 6.0f }, 10.0f, ColorRgba{ 133u, 133u, 133u, 255u }, "5800 sun");
    const float CoolW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 10.0f, "40000 cool");
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { LeftX + Slider.Width - CoolW, Slider.Bottom() + 6.0f }, 10.0f, ColorRgba{ 133u, 133u, 133u, 255u }, "40000 cool");

    return Slider.Bottom() + 30.0f;
}

// Exact .readout rows (Observer and date: Declination / Equation of Time)
[[nodiscard]] float ConstructReadoutRow(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    const char* Label, const char* Value) noexcept
{
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { LeftX, TopY }, 11.0f, ColorRgba{ 133u, 133u, 133u, 255u }, Label);
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { LeftX + InnerWidth - WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 12.0f, Value), TopY - 1.0f }, 12.0f, ColorRgba{ 233u, 233u, 233u, 255u }, Value);
    return TopY + 22.0f;
}

// Exact .section-caption (BAKING eyebrow + subtitle)
[[nodiscard]] float ConstructBakingCaption(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth) noexcept
{
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Medium, { LeftX, TopY }, 9.6f, ColorRgba{ 108u, 108u, 108u, 255u }, "BAKING");
    const char* Sub = "Browser bakes \xC2\xB7 the 3D viewport uses these";
    const float SW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 9.6f, Sub);
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { LeftX + InnerWidth - SW, TopY }, 9.6f, ColorRgba{ 108u, 108u, 108u, 255u }, Sub);
    return TopY + 24.0f;
}

// Exact BakedMapCard layout (Sun lighting bake / Sun disk bake)
[[nodiscard]] float ConstructBakeMapCard(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    const char* Title, const char* MapName,
    const char* PlannedSize, const char* PlannedFormat,
    const char* StatusText, bool Baked,
    const GeometricRaster::SolarEphemerisOutcome& Solved,
    float MarkerFrac, const char* MarkerLabel,
    const PaneInputReading& Input, bool& OutBakeClicked) noexcept
{
    (void)Solved;
    const float CardH = 225.0f;
    const Rectangle2D Card { LeftX, TopY, InnerWidth, CardH };
    InspectorPrimitives::ConstructSectionSurface(Surface, Card, Title);

    const float BodyX = LeftX + 25.0f;
    const float BodyW = InnerWidth - 50.0f;

    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Medium, { BodyX, Card.Y + 56.0f }, 12.0f, ColorRgba{ 202u, 202u, 202u, 255u }, MapName);
    const float StatusW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 10.0f, StatusText);
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { Card.Right() - 25.0f - StatusW, Card.Y + 59.0f }, 10.0f, Baked ? ColorRgba{ 82u, 202u, 125u, 255u } : InspectorMetrics::DimInk, StatusText);

    const Rectangle2D PreviewBox { BodyX, Card.Y + 78.0f, BodyW, 96.0f };
    if (Baked)
    {
        Surface.FillRectangle(PreviewBox, ColorRgba{ 14u, 15u, 17u, 255u }, 8.0f);
        for (int I = 0; I < 32; ++I)
        {
            const float T = static_cast<float>(I) / 31.0f;
            const uint8_t R = ClampByteSol(180.0f + 60.0f * T);
            const uint8_t G = ClampByteSol(160.0f + 50.0f * T);
            const uint8_t B = ClampByteSol(120.0f + 40.0f * T);
            Surface.FillRectangle({ PreviewBox.X + (PreviewBox.Width / 32.0f) * static_cast<float>(I), PreviewBox.Y, PreviewBox.Width / 32.0f + 0.6f, PreviewBox.Height }, ColorRgba{ R, G, B, 255u });
        }
        const float Mx = PreviewBox.X + std::clamp(MarkerFrac, 0.0f, 1.0f) * PreviewBox.Width;
        Surface.StrokeLine({ Mx, PreviewBox.Y }, { Mx, PreviewBox.Bottom() }, ColorRgba{ 232u, 184u, 94u, 255u }, 1.5f);
        const float MW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 9.0f, MarkerLabel);
        WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { Mx - MW * 0.5f, PreviewBox.Bottom() + 4.0f }, 9.0f, ColorRgba{ 232u, 184u, 94u, 255u }, MarkerLabel);
    }
    else
    {
        Surface.FillRectangle(PreviewBox, ColorRgba{ 12u, 13u, 15u, 255u }, 8.0f);
        WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { PreviewBox.Center().X - 40.0f, PreviewBox.Center().Y - 6.0f }, 10.0f, InspectorMetrics::DimInk, "Unbaked");
    }

    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { BodyX, PreviewBox.Bottom() + 12.0f }, 10.0f, ColorRgba{ 133u, 133u, 133u, 255u }, PlannedSize);
    const float PFW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 10.0f, PlannedFormat);
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { BodyX + BodyW - PFW, PreviewBox.Bottom() + 12.0f }, 10.0f, ColorRgba{ 133u, 133u, 133u, 255u }, PlannedFormat);

    const Rectangle2D BakeBtn { BodyX, Card.Bottom() - 42.0f, 72.0f, 26.0f };
    const bool BakeHov = BakeBtn.Contains(Point2D{ Input.PrimaryPointer.X, Input.PrimaryPointer.Y });
    Surface.FillRectangle(BakeBtn, BakeHov ? ColorRgba{ 44u, 46u, 50u, 255u } : ColorRgba{ 34u, 35u, 38u, 255u }, 8.0f);
    Surface.StrokeRectangle(BakeBtn, ColorRgba{ 255u, 255u, 255u, 24u }, 8.0f, 1.0f);
    WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { BakeBtn.X + 14.0f, BakeBtn.Y + 7.0f }, 11.0f, ColorRgba{ 233u, 233u, 233u, 255u }, "Bake");
    if (BakeHov && Input.PrimaryPointer.Pressed)
    {
        OutBakeClicked = true;
    }

    return Card.Bottom() + InspectorMetrics::SectionGap;
}

} // namespace

void SolarInspector::UpdateSolarSkySurface(const GeometricRaster::SolarCelestialConfiguration& Solar, uint32_t /*DesignIndex*/)
{
    uint64_t Key = 0x501A1101ull;
    Key = InspectorPrimitives::MixRevisionFloat(Key, Solar.LocalHours);
    Key = InspectorPrimitives::MixRevisionFloat(Key, Solar.ColorTemperatureKelvin);

    const uint32_t W = 444u, H = 368u;
    InspectorGpuBakeSpec GpuSpec { InspectorGpuBakeMode::SolarBake, 0u, { Solar.ColorTemperatureKelvin, Solar.AngularDiameterDegrees, Solar.LocalHours, 0.0f } };
    SunNowPreview.EnsureUpdatedGpu(Key, W, H, GpuSpec, [&](std::vector<uint8_t>& Pixels)
    {
        const auto Solved = GeometricRaster::CelestialEphemerisSolver::SolveSolarEphemeris(Solar);
        const float Elev = Solved.ElevationDegrees;
        const float SunX = static_cast<float>(W) * 0.50f;
        const float SunY = static_cast<float>(H) * std::clamp(0.68f - Elev / 100.0f, 0.24f, 0.78f);

        for (uint32_t Y = 0u; Y < H; ++Y)
        {
            const float V = static_cast<float>(Y) / static_cast<float>(H);
            const float BaseR = 112.0f + (218.0f - 112.0f) * std::pow(V, 1.25f);
            const float BaseG = 148.0f + (234.0f - 148.0f) * std::pow(V, 1.25f);
            const float BaseB = 192.0f + (242.0f - 192.0f) * std::pow(V, 1.25f);

            for (uint32_t X = 0u; X < W; ++X)
            {
                const float DX = static_cast<float>(X) - SunX;
                const float DY = static_cast<float>(Y) - SunY;
                const float D  = std::sqrt(DX * DX + DY * DY);
                const float Halo = std::exp(-D / 64.0f) * 86.0f + std::exp(-D * D / 52.0f) * 145.0f;

                const std::size_t Off = (static_cast<std::size_t>(Y) * W + X) * 4u;
                Pixels[Off + 0u] = ClampByteSol(BaseR + Halo);
                Pixels[Off + 1u] = ClampByteSol(BaseG + Halo * 0.98f);
                Pixels[Off + 2u] = ClampByteSol(BaseB + Halo * 0.94f);
                Pixels[Off + 3u] = 255u;
            }
        }
    });
}

void SolarInspector::UpdateSolarBakeSurface(const GeometricRaster::SolarCelestialConfiguration& Solar)
{
    uint64_t Key = 0x501A5505ull;
    Key = InspectorPrimitives::MixRevisionFloat(Key, Solar.LocalHours);
    Key = InspectorPrimitives::MixRevisionFloat(Key, Solar.ColorTemperatureKelvin);
    InspectorGpuBakeSpec GpuSpec { InspectorGpuBakeMode::SolarBake, 1u, { Solar.ColorTemperatureKelvin, Solar.AngularDiameterDegrees, Solar.LocalHours, 0.0f } };
    SolarBakeLut.EnsureUpdatedGpu(Key, 256u, 64u, GpuSpec, [](std::vector<uint8_t>& Pixels)
    {
        for (std::size_t I = 0u; I < Pixels.size(); I += 4u)
        {
            Pixels[I + 0u] = 240u; Pixels[I + 1u] = 220u; Pixels[I + 2u] = 188u; Pixels[I + 3u] = 255u;
        }
    });
}

float SolarInspector::ConstructOverviewPage(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    OutlinerRecordEntry& Entry, SolarInstanceData& Instance,
    const GeometricRaster::SolarEphemerisOutcome& Solved,
    const PaneInputReading& Input, bool& OutMutated) noexcept
{
    auto& Solar = Instance.Solar;
    const float PadX  = std::clamp(InnerWidth * 0.065f, 14.0f, 22.0f);
    const float BodyX = LeftX + PadX;
    const float BodyW = std::max(100.0f, InnerWidth - PadX * 2.0f);

    const SolarDayFacts Facts = ComputeSolarDayFacts(Solar, Solved);

    float CurY = ConstructSolarRefStatus(Surface, LeftX, TopY, InnerWidth, Facts);
    CurY = ConstructSolarRefCard(Surface, LeftX, CurY, InnerWidth, Facts, Solar, Input, OutMutated);
    CurY = ConstructSolarRefFacts(Surface, LeftX, CurY, InnerWidth, Facts);
    CurY += 4.0f;

    CurY = ConstructDirectionSliders(Surface, LeftX, CurY, InnerWidth, Solar, Input, OutMutated);
    CurY += 4.0f;

    // Sunlight intensity card
    {
        const Rectangle2D Card { LeftX, CurY, InnerWidth, 288.0f };
        InspectorPrimitives::ConstructSectionSurface(Surface, Card, "Sunlight intensity");

        char IntBuf[32]{};
        std::snprintf(IntBuf, sizeof(IntBuf), "%.1f", Solar.SolarIntensityMultiplier);
        InspectorPrimitives::ConstructMetricReadout(Surface, BodyX, Card.Y + 56.0f, IntBuf, "\xC3\x97", "Sunlight intensity multiplier", 30.0f);

        const std::array<InspectorPrimitives::InspectorLivePlotSeries, 1u> Series = {{
            { "Combined gain", ColorRgba{ 217u, 198u, 161u, 255u }, [D = Solar.DirectGainMultiplier](float I) noexcept { return I * D; } },
        }};
        (void)InspectorPrimitives::ConstructLivePlot(
            Surface, BodyX, Card.Y + 112.0f, BodyW, 7501u, 0.0f, 60.0f, 0.0f, 300.0f,
            Series, Solar.SolarIntensityMultiplier, "\xC3\x97 intensity", "\xC3\x97",
            "Intensity \xC3\x97 Direct \xC2\xB7 relative authored gain, not measured lux.",
            ActiveDragId, Input, OutMutated);

        const float AfterPlot = Card.Y + 226.0f;
        (void)InspectorPrimitives::ConstructScalarFieldRow(
            Surface, BodyX, AfterPlot, BodyW, 7502u, "Intensity", "\xC3\x97", "%.1f",
            0.0f, 60.0f, Solar.SolarIntensityMultiplier, ActiveDragId, Input, OutMutated);

        WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { BodyX, Card.Bottom() - 16.0f }, 10.0f, InspectorMetrics::DimInk, "0 \xC3\x97");
        const float R60W = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 10.0f, "60 \xC3\x97");
        WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { BodyX + BodyW - R60W, Card.Bottom() - 16.0f }, 10.0f, InspectorMetrics::DimInk, "60 \xC3\x97");

        CurY = Card.Bottom() + InspectorMetrics::SectionGap;
    }

    // .world-quick-presence quick controls
    {
        const std::array<InspectorQuickSwitchSpec, 4u> Quick = {{
            { "Enabled",         InspectorSwitchSymbol::Sun,    Entry.VisibilityEnabled,       false },
            { "Real time",       InspectorSwitchSymbol::Clock,  Instance.RealTime,             false },
            { "Day cycle",       InspectorSwitchSymbol::Cycle,  Solar.CycleAnimationEnabled,   false },
            { "Manual direction", InspectorSwitchSymbol::Compass, Solar.ManualDirectionOverride, false },
        }};
        int32_t Clicked = -1;
        CurY = InspectorPrimitives::ConstructWorldQuickPresenceSection(Surface, LeftX, CurY, InnerWidth, Quick, Input, Clicked);
        if (Clicked == 0)
        {
            Entry.VisibilityEnabled = !Entry.VisibilityEnabled;
            Solar.SolarEnabled       = Entry.VisibilityEnabled;
            OutMutated = true;
        }
        else if (Clicked == 1)
        {
            const bool Next = !Instance.RealTime;
            Instance.RealTime = Next;
            if (Next) { Solar.CycleAnimationEnabled = false; Solar.ManualDirectionOverride = false; }
            OutMutated = true;
        }
        else if (Clicked == 2)
        {
            const bool Next = !Solar.CycleAnimationEnabled;
            Solar.CycleAnimationEnabled = Next;
            if (Next) { Instance.RealTime = false; Solar.ManualDirectionOverride = false; }
            OutMutated = true;
        }
        else if (Clicked == 3)
        {
            const bool Next = !Solar.ManualDirectionOverride;
            Solar.ManualDirectionOverride = Next;
            if (Next) { Instance.RealTime = false; Solar.CycleAnimationEnabled = false; }
            OutMutated = true;
        }
    }

    // Tags + Notes
    {
        static constexpr std::array<const char*, 5u> TagSuggestions = {{ "environment", "sky", "light", "sun", "celestial" }};
        bool TagsMut = false;
        CurY = InspectorPrimitives::ConstructEditableTagsSection(Surface, LeftX, CurY, InnerWidth, Instance.Tags, TagSuggestions, Input, TagsMut);
        if (TagsMut) OutMutated = true;

        bool NotesMut = false;
        std::string Mirror = Instance.NoteCards.empty() ? std::string{} : Instance.NoteCards.front();
        CurY = InspectorPrimitives::ConstructNoteCardsSection(Surface, LeftX, CurY, InnerWidth, Instance.NoteCards, Mirror, Input, NotesMut);
        if (NotesMut) OutMutated = true;
        if (!Mirror.empty() && Instance.NoteCards.size() == 1u) Instance.NoteCards[0] = Mirror;
    }

    return CurY;
}

float SolarInspector::ConstructTemperaturePage(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    SolarInstanceData& Instance,
    const PaneInputReading& Input, bool& OutMutated) noexcept
{
    auto& Solar = Instance.Solar;
    const float PadX  = std::clamp(InnerWidth * 0.065f, 14.0f, 22.0f);
    const float BodyX = LeftX + PadX;
    const float BodyW = std::max(100.0f, InnerWidth - PadX * 2.0f);

    const bool IsKelvin = (Solar.TintSource == GeometricRaster::SolarTintSource::KelvinTemperature);

    const Rectangle2D Card { LeftX, TopY, InnerWidth, 720.0f };
    InspectorPrimitives::ConstructSectionSurface(Surface, Card, "Temperature");

    char BigVal[32]{};
    std::snprintf(BigVal, sizeof(BigVal), "%.0f K", Solar.ColorTemperatureKelvin);
    InspectorPrimitives::ConstructMetricReadout(Surface, BodyX, Card.Y + 56.0f, BigVal, "", nullptr, 30.0f);

    const std::array<const char*, 2u> Sources = {{ "RGB tint", "Temperature (Kelvin)" }};
    uint32_t SourceIdx = IsKelvin ? 1u : 0u;
    const float DropY = Card.Y + 120.0f;
    bool SourceChanged = false;
    float AfterDrop = InspectorPrimitives::ConstructDropdownFieldRow(
        Surface, BodyX, DropY, BodyW, "Colour source", Sources, SourceIdx, ColourSourceMenu, Input, SourceChanged, false);
    if (SourceChanged)
    {
        Solar.TintSource = (SourceIdx == 1u) ? GeometricRaster::SolarTintSource::KelvinTemperature : GeometricRaster::SolarTintSource::RgbTint;
        OutMutated = true;
    }

    const std::array<InspectorPrimitives::InspectorLivePlotSeries, 1u> Series = {{
        { "Relative power", ColorRgba{ 210u, 190u, 173u, 255u }, [K = Solar.ColorTemperatureKelvin](float Nm) noexcept { return NormalizedPlanck(Nm, K); } },
    }};
    float AfterPlot = InspectorPrimitives::ConstructLivePlot(
        Surface, BodyX, AfterDrop + 4.0f, BodyW, 7601u, 380.0f, 780.0f, 0.0f, 1.0f,
        Series, PlanckProbeNm, "nm", "",
        "Normalized Planck spectrum for the temperature draft. RGB tint mode does not use this blackbody spectrum.",
        ActiveDragId, Input, OutMutated);

    AfterPlot = ConstructSunTemperatureControl(Surface, BodyX, AfterPlot + 12.0f, BodyW, Solar.ColorTemperatureKelvin, Input, OutMutated);
    if (OutMutated)
    {
        Solar.TintSource = GeometricRaster::SolarTintSource::KelvinTemperature;
    }

    if (!IsKelvin)
    {
        InspectorPrimitives::ConstructWrappedParagraph(
            Surface, BodyX, AfterPlot + 6.0f, BodyW, 10.6f, 15.0f, InspectorMetrics::MutedInk,
            "Adjust temperature to use the Kelvin colour source.");
        AfterPlot += 34.0f;
    }

    AfterPlot = InspectorPrimitives::ConstructWrappedParagraph(
        Surface, BodyX, AfterPlot + 4.0f, BodyW, 10.6f, 15.0f, InspectorMetrics::MutedInk,
        "Blackbody tint approximation \xC2\xB7 linear RGB");
    AfterPlot += 12.0f;

    {
        WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { BodyX, AfterPlot }, 11.0f, InspectorMetrics::MutedInk, "Sun Tint");
        const Rectangle2D Swatch { BodyX + BodyW - 40.0f, AfterPlot - 2.0f, 30.0f, 24.0f };
        Surface.FillRectangle(Swatch, IsKelvin ? ColorRgba{ 60u, 60u, 60u, 255u } : ColorRgba{
            static_cast<uint8_t>(std::clamp(Solar.ManualRgbTint.R * 255.0f, 0.0f, 255.0f)),
            static_cast<uint8_t>(std::clamp(Solar.ManualRgbTint.G * 255.0f, 0.0f, 255.0f)),
            static_cast<uint8_t>(std::clamp(Solar.ManualRgbTint.B * 255.0f, 0.0f, 255.0f)), 255u }, 6.0f);
        Surface.StrokeRectangle(Swatch, ColorRgba{ 255u, 255u, 255u, 20u }, 6.0f, 1.0f);
    }

    return Card.Bottom() + InspectorMetrics::SectionGap;
}

float SolarInspector::ConstructSunDiscPage(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    SolarInstanceData& Instance,
    const PaneInputReading& Input, bool& OutMutated) noexcept
{
    auto& Solar = Instance.Solar;
    const float PadX  = std::clamp(InnerWidth * 0.065f, 14.0f, 22.0f);
    const float BodyX = LeftX + PadX;
    const float BodyW = std::max(100.0f, InnerWidth - PadX * 2.0f);

    const Rectangle2D Card { LeftX, TopY, InnerWidth, 514.0f };
    InspectorPrimitives::ConstructSectionSurface(Surface, Card, "Sun disc");

    char AngBuf[32]{};
    std::snprintf(AngBuf, sizeof(AngBuf), "%.2f\xC2\xB0", Solar.AngularDiameterDegrees);
    InspectorPrimitives::ConstructMetricReadout(Surface, BodyX, Card.Y + 56.0f, AngBuf, "", nullptr, 30.0f);

    const float Diameter = std::min(120.0f, 20.0f + Solar.AngularDiameterDegrees * 30.0f);
    const bool Radiant = (Solar.AppearanceMode == GeometricRaster::SolarAppearanceMode::Radiant);
    const Point2D DiscC { Card.Center().X, Card.Y + 210.0f };
    ConstructSolarDiscVisual(Surface, DiscC.X, DiscC.Y, Diameter, Radiant, Solar.SunGlareStrength);

    float FY = Card.Y + 290.0f;
    FY = InspectorPrimitives::ConstructScalarFieldRow(Surface, BodyX, FY, BodyW, 7701u, "Angular Diameter", "deg", "%.2f", 0.1f, 5.0f, Solar.AngularDiameterDegrees, ActiveDragId, Input, OutMutated);

    const std::array<const char*, 2u> Appearances = {{ "Muted disc", "Radiant glare" }};
    uint32_t AppIdx = Radiant ? 1u : 0u;
    bool AppChanged = false;
    FY = InspectorPrimitives::ConstructDropdownFieldRow(
        Surface, BodyX, FY + 6.0f, BodyW, "Appearance", Appearances, AppIdx, AppearanceMenu, Input, AppChanged, false);
    if (AppChanged)
    {
        Solar.AppearanceMode = (AppIdx == 1u) ? GeometricRaster::SolarAppearanceMode::Radiant : GeometricRaster::SolarAppearanceMode::Muted;
        OutMutated = true;
    }

    (void)InspectorPrimitives::ConstructScalarFieldRow(Surface, BodyX, FY + 6.0f, BodyW, 7702u, "Flare / glare", "\xC3\x97", "%.2f", 0.0f, 2.0f, Solar.SunGlareStrength, ActiveDragId, Input, OutMutated);

    return Card.Bottom() + InspectorMetrics::SectionGap;
}

float SolarInspector::ConstructDynamicPage(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    SolarInstanceData& Instance,
    const GeometricRaster::SolarEphemerisOutcome& Solved,
    const PaneInputReading& Input, bool& OutMutated) noexcept
{
    auto& Solar = Instance.Solar;
    const float PadX  = std::clamp(InnerWidth * 0.065f, 14.0f, 22.0f);
    const float BodyX = LeftX + PadX;
    const float BodyW = std::max(100.0f, InnerWidth - PadX * 2.0f);

    // ---- Daylight cycle card ----
    {
        const Rectangle2D Card { LeftX, TopY, InnerWidth, 410.0f };
        InspectorPrimitives::ConstructSectionSurface(Surface, Card, "Daylight cycle");

        char TimeBuf[16]{};
        const int HH = static_cast<int>(std::floor(Solar.LocalHours)) % 24;
        const int MM = static_cast<int>(std::lround((Solar.LocalHours - std::floor(Solar.LocalHours)) * 60.0f)) % 60;
        std::snprintf(TimeBuf, sizeof(TimeBuf), "%02d:%02d", HH, MM);
        InspectorPrimitives::ConstructMetricReadout(Surface, BodyX, Card.Y + 56.0f, TimeBuf, "", Solar.CycleAnimationEnabled ? "Day cycle running" : "Day cycle stopped \xC2\xB7 Quick controls on the Overview start it", 30.0f);

        GeometricRaster::SolarCelestialConfiguration Base = Solar;
        Base.ManualDirectionOverride = false;
        const std::array<InspectorPrimitives::InspectorLivePlotSeries, 1u> DaySeries = {{
            { "Elevation", ColorRgba{ 222u, 204u, 170u, 255u }, [&Base](float H) noexcept
            {
                Base.LocalHours = H;
                return GeometricRaster::CelestialEphemerisSolver::SolveSolarEphemeris(Base).ElevationDegrees;
            } },
        }};
        (void)InspectorPrimitives::ConstructLivePlot(
            Surface, BodyX, Card.Y + 118.0f, BodyW, 7801u, 0.0f, 24.0f, -90.0f, 90.0f,
            DaySeries, Solar.LocalHours, "h", "\xC2\xB0",
            "Drag to sample \xC2\xB7 arrow keys for precision",
            ActiveDragId, Input, OutMutated);

        (void)InspectorPrimitives::ConstructScalarFieldRow(
            Surface, BodyX, Card.Y + 346.0f, BodyW, 7802u, "Local Hours", "h", "%.1f",
            0.0f, 24.0f, Solar.LocalHours, ActiveDragId, Input, OutMutated);

        TopY = Card.Bottom() + InspectorMetrics::SectionGap;
    }

    // ---- Dynamic settings card ----
    {
        const Rectangle2D Card { LeftX, TopY, InnerWidth, 168.0f };
        InspectorPrimitives::ConstructSectionSurface(Surface, Card, "Dynamic settings");

        float FY = Card.Y + 52.0f;
        FY = InspectorPrimitives::ConstructScalarFieldRow(Surface, BodyX, FY, BodyW, 7901u, "Day duration", "h", "%.1f", 0.01f, 168.0f, Solar.DayDurationHours, ActiveDragId, Input, OutMutated);

        const std::array<const char*, 5u> Speeds = {{ "x1", "x8", "x30", "x100", "Custom" }};
        uint32_t SpeedIdx = 1u;
        bool SpeedChanged = false;
        FY = InspectorPrimitives::ConstructDropdownFieldRow(Surface, BodyX, FY + 6.0f, BodyW, "Speed", Speeds, SpeedIdx, SpeedMenu, Input, SpeedChanged, false);
        if (SpeedChanged) OutMutated = true;

        FY = InspectorPrimitives::ConstructScalarFieldRow(Surface, BodyX, FY + 6.0f, BodyW, 7903u, "Direct", "\xC3\x97", "%.2f", 0.0f, 5.0f, Solar.DirectGainMultiplier, ActiveDragId, Input, OutMutated);

        TopY = Card.Bottom() + InspectorMetrics::SectionGap;
    }

    // ---- Observer and date card ----
    {
        const Rectangle2D Card { LeftX, TopY, InnerWidth, 620.0f };
        InspectorPrimitives::ConstructSectionSurface(Surface, Card, "Observer and date");

        GeometricRaster::SolarCelestialConfiguration Base = Solar;
        Base.ManualDirectionOverride = false;
        const std::array<InspectorPrimitives::InspectorLivePlotSeries, 1u> YearSeries = {{
            { "Noon elevation", ColorRgba{ 187u, 198u, 172u, 255u }, [&Base](float D) noexcept
            {
                Base.LocalHours = 12.0f;
                Base.Month       = static_cast<uint32_t>(((static_cast<int>(std::lround(D)) - 1) / 31) + 1);
                Base.DayOfMonth  = static_cast<uint32_t>(((static_cast<int>(std::lround(D)) - 1) % 31) + 1);
                return GeometricRaster::CelestialEphemerisSolver::SolveSolarEphemeris(Base).ElevationDegrees;
            } },
        }};
        const int DOY = static_cast<int>(static_cast<int>(Base.Month) * 31 + static_cast<int>(Base.DayOfMonth));
        float YearProbeX = static_cast<float>(std::min(365, std::max(1, DOY)));
        (void)InspectorPrimitives::ConstructLivePlot(
            Surface, BodyX, Card.Y + 56.0f, BodyW, 8001u, 1.0f, 365.0f, -90.0f, 90.0f,
            YearSeries, YearProbeX, "day", "\xC2\xB0",
            "Drag to set the date \xC2\xB7 noon elevation through 2026 at this location. NOAA geometric model.",
            ActiveDragId, Input, OutMutated);

        float FY = Card.Y + 280.0f;
        FY = InspectorPrimitives::ConstructScalarFieldRow(Surface, BodyX, FY, BodyW, 8002u, "Latitude", "deg", "%.2f", -90.0f, 90.0f, Solar.SiteLatitudeDegrees, ActiveDragId, Input, OutMutated);
        FY = InspectorPrimitives::ConstructScalarFieldRow(Surface, BodyX, FY + 4.0f, BodyW, 8003u, "Longitude", "deg", "%.2f", -180.0f, 180.0f, Solar.SiteLongitudeDegrees, ActiveDragId, Input, OutMutated);
        float DayOfMonthVal = static_cast<float>(Solar.DayOfMonth);
        FY = InspectorPrimitives::ConstructScalarFieldRow(Surface, BodyX, FY + 4.0f, BodyW, 8004u, "Day of Month", "", "%.0f", 1.0f, 31.0f, DayOfMonthVal, ActiveDragId, Input, OutMutated);
        float MonthVal = static_cast<float>(Solar.Month);
        FY = InspectorPrimitives::ConstructScalarFieldRow(Surface, BodyX, FY + 4.0f, BodyW, 8005u, "Month", "", "%.0f", 1.0f, 12.0f, MonthVal, ActiveDragId, Input, OutMutated);
        float YearVal = static_cast<float>(Solar.Year);
        FY = InspectorPrimitives::ConstructScalarFieldRow(Surface, BodyX, FY + 4.0f, BodyW, 8006u, "Year", "", "%.0f", 2000.0f, 2100.0f, YearVal, ActiveDragId, Input, OutMutated);
        FY = InspectorPrimitives::ConstructScalarFieldRow(Surface, BodyX, FY + 4.0f, BodyW, 8007u, "UTC offset", "h", "%.1f", -12.0f, 14.0f, Solar.UtcOffsetHours, ActiveDragId, Input, OutMutated);
        Solar.DayOfMonth = static_cast<uint32_t>(std::lround(DayOfMonthVal));
        Solar.Month       = static_cast<uint32_t>(std::lround(MonthVal));
        Solar.Year        = static_cast<int32_t>(std::lround(YearVal));

        char DecBuf[32]{}, EoTBuf[32]{};
        std::snprintf(DecBuf, sizeof(DecBuf), "%.2f\xC2\xB0", Solved.DeclinationDegrees);
        std::snprintf(EoTBuf, sizeof(EoTBuf), "%.2f min", Solved.EquationOfTimeMinutes);
        FY = ConstructReadoutRow(Surface, BodyX, FY + 12.0f, BodyW, "Declination", DecBuf);
        FY = ConstructReadoutRow(Surface, BodyX, FY + 4.0f, BodyW, "Equation of Time", EoTBuf);

        FY = InspectorPrimitives::ConstructWrappedParagraph(
            Surface, BodyX, FY + 8.0f, BodyW, 10.6f, 15.0f, InspectorMetrics::MutedInk,
            "Solar position uses the native NOAA calculation, translated to JavaScript.");

        TopY = Card.Bottom() + InspectorMetrics::SectionGap;
    }

    return TopY;
}

float SolarInspector::ConstructBakingPage(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    SolarInstanceData& Instance,
    const GeometricRaster::SolarEphemerisOutcome& Solved,
    const PaneInputReading& Input, bool& OutMutated) noexcept
{
    auto& Solar = Instance.Solar;
    (void)Solar;

    float CurY = ConstructBakingCaption(Surface, LeftX, TopY, InnerWidth);
    CurY += 4.0f;

    const bool LightingBaked = (Instance.LightingBakeFace >= 2u);
    char LightStatus[32]{};
    std::snprintf(LightStatus, sizeof(LightStatus), "%s", LightingBaked ? "Baked" : "Unbaked");
    char LightSize[32]{}, LightFmt[48]{};
    const std::array<const char*, 4u> LightSizes = {{ "64 \xC3\x97 16", "128 \xC3\x97 32", "256 \xC3\x97 64", "512 \xC3\x97 128" }};
    std::snprintf(LightSize, sizeof(LightSize), "%s", LightSizes[std::min<std::size_t>(Instance.LightingBakeSizeIndex, 3u)]);
    std::snprintf(LightFmt, sizeof(LightFmt), "RGBA8 sRGB \xC2\xB7 beam over fill");

    const float LightMarkerFrac = std::clamp(
        (Solved.ElevationDegrees - (-12.0f)) / (90.0f - (-12.0f)), 0.0f, 1.0f);
    char LightMarker[48]{};
    std::snprintf(LightMarker, sizeof(LightMarker), "Now %.1f\xC2\xB0", Solved.ElevationDegrees);

    bool BakeClicked = false;
    CurY = ConstructBakeMapCard(
        Surface, LeftX, CurY, InnerWidth, "Sun lighting bake", "Sun lighting LUT",
        LightSize, LightFmt, LightStatus, LightingBaked,
        Solved, LightMarkerFrac, LightMarker, Input, BakeClicked);
    if (BakeClicked)
    {
        Instance.LightingBakeFace = 2u;
        Instance.LightingBakeCount = Instance.LightingBakeCount + 1u;
        OutMutated = true;
    }

    const bool DiskBaked = (Instance.DiskBakeFace >= 2u);
    char DiskStatus[32]{};
    std::snprintf(DiskStatus, sizeof(DiskStatus), "%s", DiskBaked ? "Baked" : "Unbaked");
    char DiskSize[32]{}, DiskFmt[48]{};
    const std::array<const char*, 3u> DiskSizes = {{ "96 \xC3\x97 96", "192 \xC3\x97 192", "384 \xC3\x97 384" }};
    std::snprintf(DiskSize, sizeof(DiskSize), "%s", DiskSizes[std::min<std::size_t>(Instance.DiskBakeSizeIndex, 2u)]);
    std::snprintf(DiskFmt, sizeof(DiskFmt), "RGBA8 sRGB \xC2\xB7 perspective");

    BakeClicked = false;
    CurY = ConstructBakeMapCard(
        Surface, LeftX, CurY, InnerWidth, "Sun disk bake", "Sun disc map",
        DiskSize, DiskFmt, DiskStatus, DiskBaked,
        Solved, 0.5f, "Now", Input, BakeClicked);
    if (BakeClicked)
    {
        Instance.DiskBakeFace = 2u;
        Instance.DiskBakeCount = Instance.DiskBakeCount + 1u;
        OutMutated = true;
    }

    return CurY;
}

float SolarInspector::Construct(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    OutlinerRecordEntry& Entry, SolarInstanceData& Instance,
    const GeometricRaster::AtmosphericMediumConfiguration& /*ActiveMedium*/,
    const PaneInputReading& Input, bool& OutMutated, bool& OutPageSwitched)
{
    static constexpr std::array<const char*, 5u> Pages = {{
        "Overview", "Temperature", "Sun disc", "Dynamic", "Baking"
    }};

    auto& Solar = Instance.Solar;
    const auto Solved = GeometricRaster::CelestialEphemerisSolver::SolveSolarEphemeris(Solar);

    auto RenderPage = [&](uint32_t PageIndex, float PageLeftX, float PageTopY, float PageWidth, const PaneInputReading& PageInput, bool& PageMutated) noexcept -> float
    {
        switch (PageIndex)
        {
            case 0u: return ConstructOverviewPage(Surface, PageLeftX, PageTopY, PageWidth, Entry, Instance, Solved, PageInput, PageMutated);
            case 1u: return ConstructTemperaturePage(Surface, PageLeftX, PageTopY, PageWidth, Instance, PageInput, PageMutated);
            case 2u: return ConstructSunDiscPage(Surface, PageLeftX, PageTopY, PageWidth, Instance, PageInput, PageMutated);
            case 3u: return ConstructDynamicPage(Surface, PageLeftX, PageTopY, PageWidth, Instance, Solved, PageInput, PageMutated);
            case 4u: return ConstructBakingPage(Surface, PageLeftX, PageTopY, PageWidth, Instance, Solved, PageInput, PageMutated);
            default: return PageTopY;
        }
    };

    return InspectorPrimitives::ConstructPageCarousel(
        Surface, LeftX, TopY, InnerWidth, Pages, ActivePage, Carousel,
        Input, OutPageSwitched, OutMutated, RenderPage);
}

} // namespace Frontier
