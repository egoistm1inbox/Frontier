/*============================================================================================================================================
                                                 GRAPHICALINTERFACEWIDGETS.CPP
============================================================================================================================================*/
// 🧩 Category-agnostic C++20 FrontierOS Graphite interface components, status ribbon, navigation dock, switches, sliders, circular icons

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Instrumentation/GraphicalInterfaceWidgets.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>

namespace Frontier::Components::Instrumentation
{

namespace
{

constexpr float PiValue = 3.14159265359f;

void AppendCircleFill(
    InstrumentPrimitiveBuffer& OutBuffer,
    float                      CenterX,
    float                      CenterY,
    float                      RadiusPx,
    RgbaColor                  PrimaryTint,
    RgbaColor                  SecondaryTint = { 0.0f, 0.0f, 0.0f, 0.0f },
    BoxGradientDirection       Gradient      = BoxGradientDirection::SolidFill)
{
    PanelBoxParameters Disc {};
    Disc.CenterX        = CenterX;
    Disc.CenterY        = CenterY;
    Disc.WidthPx        = RadiusPx * 2.0f;
    Disc.HeightPx       = RadiusPx * 2.0f;
    Disc.CornerRadiusPx = RadiusPx;
    Disc.Gradient       = Gradient;
    Disc.PrimaryColor   = PrimaryTint;
    Disc.SecondaryColor = (Gradient == BoxGradientDirection::SolidFill) ? PrimaryTint : SecondaryTint;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Disc);
}

void AppendRingStroke(
    InstrumentPrimitiveBuffer& OutBuffer,
    float                      CenterX,
    float                      CenterY,
    float                      RadiusPx,
    float                      ThicknessPx,
    RgbaColor                  Tint)
{
    RadialArcParameters Ring {};
    Ring.CenterX          = CenterX;
    Ring.CenterY          = CenterY;
    Ring.InnerRadiusPx    = std::max(0.5f, RadiusPx - ThicknessPx * 0.5f);
    Ring.OuterRadiusPx    = RadiusPx + ThicknessPx * 0.5f;
    Ring.StartAngleRad    = 0.0f;
    Ring.SweepAngleRad    = 6.2830f;
    Ring.RoundCapsEnabled = true;
    Ring.StartColor       = Tint;
    Ring.EndColor         = Tint;
    ModularGaugeComponents::AppendRadialArc(OutBuffer, Ring);
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                                    THEME & HIT ZONES
//------------------------------------------------------------------------------------------------------------------------

FrontierThemeScheme GraphicalInterfaceWidgets::QueryThemeScheme(
    uint8_t ThemeMode,
    bool    NightAmberActive) noexcept
{
    FrontierThemeScheme Scheme {};
    if (ThemeMode == 2u)
    {
        Scheme.BackdropTint    = { 0.933f, 0.933f, 0.945f, 1.0f };
        Scheme.SurfacePrimary  = { 0.988f, 0.988f, 0.994f, 0.98f };
        Scheme.SurfaceElevated = { 0.942f, 0.946f, 0.962f, 0.98f };
        Scheme.SurfaceSubtle   = { 0.886f, 0.892f, 0.914f, 0.98f };
        Scheme.BorderHairline  = { 0.050f, 0.055f, 0.075f, 0.09f };
        Scheme.TextPrimary     = { 0.078f, 0.082f, 0.098f, 1.0f };
        Scheme.TextSecondary   = { 0.370f, 0.390f, 0.435f, 1.0f };
        Scheme.TextMuted       = { 0.530f, 0.550f, 0.595f, 1.0f };
        Scheme.ContrastFill    = { 0.086f, 0.090f, 0.106f, 1.0f };
        Scheme.ContrastInk     = { 0.985f, 0.988f, 0.996f, 1.0f };
        Scheme.LightAppearance = true;
    }
    else if (ThemeMode == 1u)
    {
        Scheme.BackdropTint    = { 0.004f, 0.004f, 0.006f, 1.0f };
        Scheme.SurfacePrimary  = { 0.047f, 0.049f, 0.057f, 0.98f };
        Scheme.SurfaceElevated = { 0.086f, 0.090f, 0.104f, 0.98f };
        Scheme.SurfaceSubtle   = { 0.125f, 0.130f, 0.150f, 0.98f };
        Scheme.BorderHairline  = { 1.000f, 1.000f, 1.000f, 0.085f };
        Scheme.TextPrimary     = { 0.960f, 0.966f, 0.980f, 1.0f };
        Scheme.TextSecondary   = { 0.585f, 0.605f, 0.650f, 1.0f };
        Scheme.TextMuted       = { 0.395f, 0.412f, 0.452f, 1.0f };
        Scheme.ContrastFill    = { 0.945f, 0.952f, 0.968f, 1.0f };
        Scheme.ContrastInk     = { 0.065f, 0.070f, 0.082f, 1.0f };
        Scheme.LightAppearance = false;
    }
    else
    {
        Scheme.BackdropTint    = { 0.051f, 0.051f, 0.059f, 1.0f };
        Scheme.SurfacePrimary  = { 0.078f, 0.082f, 0.094f, 0.98f };
        Scheme.SurfaceElevated = { 0.114f, 0.118f, 0.137f, 0.98f };
        Scheme.SurfaceSubtle   = { 0.155f, 0.162f, 0.186f, 0.98f };
        Scheme.BorderHairline  = { 1.000f, 1.000f, 1.000f, 0.072f };
        Scheme.TextPrimary     = { 0.955f, 0.962f, 0.978f, 1.0f };
        Scheme.TextSecondary   = { 0.585f, 0.605f, 0.650f, 1.0f };
        Scheme.TextMuted       = { 0.405f, 0.422f, 0.462f, 1.0f };
        Scheme.ContrastFill    = { 0.945f, 0.952f, 0.968f, 1.0f };
        Scheme.ContrastInk     = { 0.065f, 0.070f, 0.082f, 1.0f };
        Scheme.LightAppearance = false;
    }

    Scheme.AccentPrimary   = { 0.243f, 0.569f, 1.000f, 1.0f };
    Scheme.AccentSecondary = { 0.549f, 0.737f, 1.000f, 1.0f };
    Scheme.PositiveTint    = { 0.239f, 0.863f, 0.518f, 1.0f };
    Scheme.WarningTint     = { 1.000f, 0.824f, 0.247f, 1.0f };
    Scheme.CriticalTint    = { 1.000f, 0.231f, 0.306f, 1.0f };

    if (NightAmberActive)
    {
        Scheme.BackdropTint.Blue    *= 0.82f;
        Scheme.SurfacePrimary.Blue  *= 0.84f;
        Scheme.SurfaceElevated.Blue *= 0.86f;
        Scheme.TextPrimary.Blue     *= 0.86f;
    }
    return Scheme;
}

RgbaColor GraphicalInterfaceWidgets::QueryAmbientAccentTint(uint8_t SwatchIndex) noexcept
{
    static constexpr std::array<RgbaColor, 6u> Swatches {{
        { 0.243f, 0.569f, 1.000f, 1.0f },
        { 0.239f, 0.863f, 0.518f, 1.0f },
        { 1.000f, 0.620f, 0.180f, 1.0f },
        { 0.980f, 0.220f, 0.580f, 1.0f },
        { 0.620f, 0.440f, 1.000f, 1.0f },
        { 0.180f, 0.840f, 0.960f, 1.0f },
    }};
    return Swatches[SwatchIndex % Swatches.size()];
}

void GraphicalInterfaceWidgets::RegisterInteractiveZone(
    std::vector<TouchHitRegion>* OutHitRegions,
    HmiTouchCommand              Command,
    float                        CenterX,
    float                        CenterY,
    float                        WidthPx,
    float                        HeightPx)
{
    if (OutHitRegions == nullptr || Command == HmiTouchCommand::None)
    {
        return;
    }
    TouchHitRegion Region {};
    Region.Command = Command;
    Region.MinX    = CenterX - WidthPx * 0.5f;
    Region.MinY    = CenterY - HeightPx * 0.5f;
    Region.MaxX    = CenterX + WidthPx * 0.5f;
    Region.MaxY    = CenterY + HeightPx * 0.5f;
    OutHitRegions->push_back(Region);
}

//------------------------------------------------------------------------------------------------------------------------
//                                                 CONTAINERS & CONTROLS
//------------------------------------------------------------------------------------------------------------------------

void GraphicalInterfaceWidgets::AppendPanelSurface(
    InstrumentPrimitiveBuffer&    OutBuffer,
    const PanelSurfaceDescriptor& Descriptor)
{
    PanelBoxParameters Box {};
    Box.CenterX           = Descriptor.CenterX;
    Box.CenterY           = Descriptor.CenterY;
    Box.WidthPx           = Descriptor.WidthPx;
    Box.HeightPx          = Descriptor.HeightPx;
    Box.CornerRadiusPx    = Descriptor.CornerRadiusPx;
    Box.BorderThicknessPx = Descriptor.OutlineWidthPx;
    Box.DotMatrixPitchPx  = Descriptor.WeavePitchPx;
    Box.PrimaryColor      = Descriptor.FillTint;
    Box.SecondaryColor    = (Descriptor.OutlineWidthPx > 0.05f) ? Descriptor.BorderTint : Descriptor.FillTint;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Box);
}

void GraphicalInterfaceWidgets::AppendActionCapsule(
    InstrumentPrimitiveBuffer&     OutBuffer,
    std::vector<TouchHitRegion>*   OutHitRegions,
    const ProceduralTypefaceSheet& Typeface,
    const FrontierThemeScheme&     Theme,
    HmiTouchCommand                Command,
    const CapsuleButtonDescriptor& Descriptor)
{
    RegisterInteractiveZone(OutHitRegions, Command, Descriptor.CenterX, Descriptor.CenterY, Descriptor.WidthPx, Descriptor.HeightPx);

    PanelBoxParameters Box {};
    Box.CenterX        = Descriptor.CenterX;
    Box.CenterY        = Descriptor.CenterY;
    Box.WidthPx        = Descriptor.WidthPx;
    Box.HeightPx       = Descriptor.HeightPx;
    Box.CornerRadiusPx = Descriptor.HeightPx * 0.5f;

    RgbaColor InkTint = Theme.TextPrimary;
    if (Descriptor.VisualStyle == CapsuleVisualStyle::FilledContrast)
    {
        Box.PrimaryColor   = Theme.ContrastFill;
        Box.SecondaryColor = Theme.ContrastFill;
        InkTint            = Theme.ContrastInk;
    }
    else if (Descriptor.VisualStyle == CapsuleVisualStyle::TintedAccent)
    {
        Box.PrimaryColor      = { Descriptor.AccentTint.Red, Descriptor.AccentTint.Green, Descriptor.AccentTint.Blue, 0.18f };
        Box.SecondaryColor    = { Descriptor.AccentTint.Red, Descriptor.AccentTint.Green, Descriptor.AccentTint.Blue, 0.55f };
        Box.BorderThicknessPx = 1.1f;
        InkTint               = Theme.LightAppearance ? Descriptor.AccentTint : RgbaColor{ 0.56f, 0.76f, 1.0f, 1.0f };
    }
    else if (Descriptor.VisualStyle == CapsuleVisualStyle::SubtleOutline)
    {
        Box.PrimaryColor      = { Theme.SurfacePrimary.Red, Theme.SurfacePrimary.Green, Theme.SurfacePrimary.Blue, 0.45f };
        Box.SecondaryColor    = Theme.BorderHairline;
        Box.BorderThicknessPx = 1.0f;
        InkTint               = Theme.TextSecondary;
    }
    else
    {
        Box.PrimaryColor      = Descriptor.HoveredFocus ? Theme.SurfaceSubtle : Theme.SurfaceElevated;
        Box.SecondaryColor    = Theme.BorderHairline;
        Box.BorderThicknessPx = 1.0f;
    }

    if (Descriptor.HoveredFocus && Descriptor.VisualStyle != CapsuleVisualStyle::TintedAccent)
    {
        Box.BorderThicknessPx = 1.2f;
        Box.SecondaryColor    = Theme.AccentPrimary;
    }

    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Box);

    if (!Descriptor.LabelText.empty())
    {
        ModularGaugeComponents::AppendCharacterRun(
            OutBuffer,
            Typeface,
            Descriptor.LabelText,
            Descriptor.CenterX,
            Descriptor.CenterY,
            Descriptor.CapHeightPx,
            InkTint,
            TextHorizontalAlign::Center,
            0.7f,
            0.06f);
    }
}

void GraphicalInterfaceWidgets::AppendSegmentedTrack(
    InstrumentPrimitiveBuffer&     OutBuffer,
    std::vector<TouchHitRegion>*   OutHitRegions,
    const ProceduralTypefaceSheet& Typeface,
    const FrontierThemeScheme&     Theme,
    float                          CenterX,
    float                          CenterY,
    float                          TotalWidthPx,
    float                          HeightPx,
    const SegmentedOptionEntry*    Options,
    std::size_t                    OptionCount,
    std::size_t                    ActiveIndex,
    HmiTouchCommand                HoveredCommand)
{
    if (Options == nullptr || OptionCount == 0u)
    {
        return;
    }

    PanelBoxParameters Track {};
    Track.CenterX           = CenterX;
    Track.CenterY           = CenterY;
    Track.WidthPx           = TotalWidthPx;
    Track.HeightPx          = HeightPx;
    Track.CornerRadiusPx    = HeightPx * 0.5f;
    Track.BorderThicknessPx = 1.0f;
    Track.PrimaryColor      = Theme.LightAppearance ? Theme.SurfaceSubtle : RgbaColor{ 0.055f, 0.058f, 0.068f, 0.96f };
    Track.SecondaryColor    = Theme.BorderHairline;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Track);

    const float InnerPad = 3.0f;
    const float CellW    = (TotalWidthPx - InnerPad * 2.0f) / static_cast<float>(OptionCount);
    const float LeftX    = CenterX - TotalWidthPx * 0.5f + InnerPad;

    for (std::size_t Index = 0u; Index < OptionCount; ++Index)
    {
        const float CellCx   = LeftX + (static_cast<float>(Index) + 0.5f) * CellW;
        const bool  Selected = (Index == ActiveIndex);
        const bool  Hovered  = (Options[Index].Command != HmiTouchCommand::None && Options[Index].Command == HoveredCommand);

        RegisterInteractiveZone(OutHitRegions, Options[Index].Command, CellCx, CenterY, CellW, HeightPx);

        if (Selected || Hovered)
        {
            PanelBoxParameters ActiveBox {};
            ActiveBox.CenterX        = CellCx;
            ActiveBox.CenterY        = CenterY;
            ActiveBox.WidthPx        = CellW - 2.0f;
            ActiveBox.HeightPx       = HeightPx - InnerPad * 2.0f;
            ActiveBox.CornerRadiusPx = (HeightPx - InnerPad * 2.0f) * 0.5f;
            ActiveBox.PrimaryColor   = Selected
                ? (Theme.LightAppearance ? Theme.SurfacePrimary : RgbaColor{ 0.195f, 0.205f, 0.235f, 1.0f })
                : Theme.SurfaceElevated;
            ActiveBox.SecondaryColor = ActiveBox.PrimaryColor;
            ModularGaugeComponents::AppendRoundedPanel(OutBuffer, ActiveBox);
        }

        ModularGaugeComponents::AppendCharacterRun(
            OutBuffer,
            Typeface,
            Options[Index].LabelText,
            CellCx,
            CenterY,
            10.5f,
            Selected ? Theme.TextPrimary : Theme.TextSecondary,
            TextHorizontalAlign::Center,
            0.6f,
            Selected ? 0.08f : 0.0f);
    }
}

void GraphicalInterfaceWidgets::AppendSwitchControl(
    InstrumentPrimitiveBuffer&   OutBuffer,
    std::vector<TouchHitRegion>* OutHitRegions,
    const FrontierThemeScheme&   Theme,
    HmiTouchCommand              Command,
    float                        CenterX,
    float                        CenterY,
    bool                         EngagedActive,
    bool                         HoveredFocus)
{
    constexpr float TrackW = 42.0f;
    constexpr float TrackH = 23.0f;
    RegisterInteractiveZone(OutHitRegions, Command, CenterX, CenterY, TrackW + 10.0f, TrackH + 8.0f);

    PanelBoxParameters Track {};
    Track.CenterX           = CenterX;
    Track.CenterY           = CenterY;
    Track.WidthPx           = TrackW;
    Track.HeightPx          = TrackH;
    Track.CornerRadiusPx    = TrackH * 0.5f;
    Track.BorderThicknessPx = HoveredFocus ? 1.2f : 1.0f;
    Track.PrimaryColor      = EngagedActive
        ? Theme.ContrastFill
        : (Theme.LightAppearance ? Theme.SurfaceSubtle : RgbaColor{ 0.145f, 0.150f, 0.172f, 1.0f });
    Track.SecondaryColor    = HoveredFocus ? Theme.AccentPrimary : Theme.BorderHairline;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Track);

    const float KnobOffset = EngagedActive ? 9.2f : -9.2f;
    const RgbaColor KnobTint = EngagedActive
        ? Theme.ContrastInk
        : (Theme.LightAppearance ? RgbaColor{ 0.45f, 0.47f, 0.52f, 1.0f } : RgbaColor{ 0.55f, 0.57f, 0.62f, 1.0f });
    AppendCircleFill(OutBuffer, CenterX + KnobOffset, CenterY, 8.2f, KnobTint);
}

void GraphicalInterfaceWidgets::AppendLabeledSlider(
    InstrumentPrimitiveBuffer&     OutBuffer,
    std::vector<TouchHitRegion>*   OutHitRegions,
    const ProceduralTypefaceSheet& Typeface,
    const FrontierThemeScheme&     Theme,
    HmiTouchCommand                DecrementCommand,
    HmiTouchCommand                IncrementCommand,
    float                          OriginX,
    float                          CenterY,
    float                          TotalWidthPx,
    std::string_view               ReadoutText,
    std::string_view               UnitText,
    float                          NormalizedFraction01,
    RgbaColor                      ActiveTint)
{
    const float Clamped01 = std::clamp(NormalizedFraction01, 0.0f, 1.0f);
    const float WellW     = UnitText.empty() ? 52.0f : 74.0f;
    const float WellCx    = OriginX + WellW * 0.5f;

    PanelBoxParameters Well {};
    Well.CenterX           = WellCx;
    Well.CenterY           = CenterY;
    Well.WidthPx           = WellW;
    Well.HeightPx          = 28.0f;
    Well.CornerRadiusPx    = 8.0f;
    Well.BorderThicknessPx = 1.0f;
    Well.PrimaryColor      = Theme.LightAppearance ? Theme.SurfaceSubtle : RgbaColor{ 0.035f, 0.038f, 0.045f, 1.0f };
    Well.SecondaryColor    = Theme.BorderHairline;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Well);

    if (UnitText.empty())
    {
        ModularGaugeComponents::AppendCharacterRun(
            OutBuffer, Typeface, ReadoutText, WellCx, CenterY, 11.0f, Theme.TextPrimary, TextHorizontalAlign::Center, 0.5f, 0.06f);
    }
    else
    {
        ModularGaugeComponents::AppendCharacterRun(
            OutBuffer, Typeface, ReadoutText, OriginX + 24.0f, CenterY, 11.0f, Theme.TextPrimary, TextHorizontalAlign::Center, 0.5f, 0.06f);
        ModularGaugeComponents::AppendCharacterRun(
            OutBuffer, Typeface, UnitText, OriginX + WellW - 14.0f, CenterY, 9.5f, Theme.TextMuted, TextHorizontalAlign::Center, 0.4f);
    }

    const float TrackLeft  = OriginX + WellW + 10.0f;
    const float TrackWidth = std::max(60.0f, TotalWidthPx - WellW - 10.0f);
    const float TrackCx    = TrackLeft + TrackWidth * 0.5f;

    RegisterInteractiveZone(OutHitRegions, DecrementCommand, TrackLeft + TrackWidth * 0.25f, CenterY, TrackWidth * 0.5f, 30.0f);
    RegisterInteractiveZone(OutHitRegions, IncrementCommand, TrackLeft + TrackWidth * 0.75f, CenterY, TrackWidth * 0.5f, 30.0f);

    PanelBoxParameters Track {};
    Track.CenterX        = TrackCx;
    Track.CenterY        = CenterY;
    Track.WidthPx        = TrackWidth;
    Track.HeightPx       = 26.0f;
    Track.CornerRadiusPx = 13.0f;
    Track.PrimaryColor   = Theme.LightAppearance ? Theme.SurfaceSubtle : RgbaColor{ 0.140f, 0.145f, 0.165f, 1.0f };
    Track.SecondaryColor = Track.PrimaryColor;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Track);

    const float FillW = std::max(26.0f, 26.0f + (TrackWidth - 26.0f) * Clamped01);
    PanelBoxParameters Fill {};
    Fill.CenterX        = TrackLeft + FillW * 0.5f;
    Fill.CenterY        = CenterY;
    Fill.WidthPx        = FillW;
    Fill.HeightPx       = 26.0f;
    Fill.CornerRadiusPx = 13.0f;
    Fill.PrimaryColor   = { ActiveTint.Red * 0.58f, ActiveTint.Green * 0.58f, ActiveTint.Blue * 0.58f, 0.85f };
    Fill.SecondaryColor = Fill.PrimaryColor;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Fill);

    const float ThumbX = TrackLeft + 13.0f + (TrackWidth - 26.0f) * Clamped01;
    AppendCircleFill(OutBuffer, ThumbX, CenterY, 10.2f, { 0.96f, 0.97f, 0.99f, 1.0f });
}

//------------------------------------------------------------------------------------------------------------------------
//                                       14 FRONTIEROS CIRCULAR APPLICATION ICONS
//------------------------------------------------------------------------------------------------------------------------

void GraphicalInterfaceWidgets::AppendCircularAppIcon(
    InstrumentPrimitiveBuffer&     OutBuffer,
    std::vector<TouchHitRegion>*   OutHitRegions,
    const ProceduralTypefaceSheet& Typeface,
    const FrontierThemeScheme&     Theme,
    HmiTouchCommand                Command,
    const CircularIconDescriptor&  Descriptor)
{
    const float Cx  = Descriptor.CenterX;
    const float Cy  = Descriptor.CenterY;
    const float Rad = Descriptor.DiameterPx * 0.5f;
    const float S   = Descriptor.DiameterPx / 78.0f;

    RegisterInteractiveZone(
        OutHitRegions,
        Command,
        Cx,
        Cy + (Descriptor.CaptionText.empty() ? 0.0f : 10.0f * S),
        Descriptor.DiameterPx + 18.0f,
        Descriptor.DiameterPx + (Descriptor.CaptionText.empty() ? 8.0f : 32.0f * S));

    if (Descriptor.HoveredFocus)
    {
        AppendRingStroke(OutBuffer, Cx, Cy, Rad + 3.0f * S, 2.0f * S, Theme.AccentPrimary);
    }

    switch (Descriptor.IconKind)
    {
        case FrontierAppIconKind::Tune:
        {
            AppendCircleFill(
                OutBuffer, Cx, Cy, Rad,
                { 0.13f, 0.79f, 0.90f, 1.0f }, { 0.07f, 0.38f, 0.88f, 1.0f }, BoxGradientDirection::VerticalLinear);
            const RgbaColor White { 0.97f, 0.99f, 1.0f, 1.0f };
            ModularGaugeComponents::AppendOrientedBar(OutBuffer, Cx, Cy - 23.0f * S, Cx, Cy + 23.0f * S, 4.4f * S, { 0.78f, 0.92f, 1.0f, 0.95f }, 2.0f * S);
            ModularGaugeComponents::AppendOrientedBar(OutBuffer, Cx - 11.0f * S, Cy - 17.0f * S, Cx + 11.0f * S, Cy - 17.0f * S, 4.2f * S, White, 2.0f * S);
            ModularGaugeComponents::AppendOrientedBar(OutBuffer, Cx - 11.0f * S, Cy + 16.0f * S, Cx + 11.0f * S, Cy + 16.0f * S, 4.2f * S, White, 2.0f * S);
            for (int Coil = -2; Coil <= 2; ++Coil)
            {
                const float Yc = Cy + static_cast<float>(Coil) * 6.2f * S;
                ModularGaugeComponents::AppendOrientedBar(
                    OutBuffer, Cx - 11.5f * S, Yc + 1.8f * S, Cx + 11.5f * S, Yc - 1.8f * S, 4.0f * S, White, 2.0f * S);
            }
            break;
        }
        case FrontierAppIconKind::Paint:
        {
            AppendCircleFill(
                OutBuffer, Cx, Cy, Rad,
                { 0.18f, 0.19f, 0.23f, 1.0f }, { 0.07f, 0.08f, 0.10f, 1.0f }, BoxGradientDirection::VerticalLinear);
            static constexpr std::array<RgbaColor, 8u> WheelColors {{
                { 1.00f, 0.25f, 0.34f, 1.0f }, { 1.00f, 0.58f, 0.16f, 1.0f },
                { 1.00f, 0.88f, 0.22f, 1.0f }, { 0.26f, 0.88f, 0.48f, 1.0f },
                { 0.18f, 0.82f, 0.98f, 1.0f }, { 0.26f, 0.50f, 1.00f, 1.0f },
                { 0.62f, 0.34f, 1.00f, 1.0f }, { 0.94f, 0.28f, 0.78f, 1.0f },
            }};
            for (std::size_t Seg = 0u; Seg < 8u; ++Seg)
            {
                RadialArcParameters Arc {};
                Arc.CenterX       = Cx;
                Arc.CenterY       = Cy;
                Arc.InnerRadiusPx = 15.5f * S;
                Arc.OuterRadiusPx = 25.0f * S;
                Arc.StartAngleRad = static_cast<float>(Seg) * (2.0f * PiValue / 8.0f);
                Arc.SweepAngleRad = (2.0f * PiValue / 8.0f) - 0.06f;
                Arc.StartColor    = WheelColors[Seg];
                Arc.EndColor      = WheelColors[(Seg + 1u) % 8u];
                ModularGaugeComponents::AppendRadialArc(OutBuffer, Arc);
            }
            AppendCircleFill(OutBuffer, Cx, Cy, 13.5f * S, { 0.34f, 0.24f, 0.58f, 1.0f });
            AppendCircleFill(OutBuffer, Cx, Cy + 3.2f * S, 6.2f * S, { 0.97f, 0.98f, 1.0f, 1.0f });
            ModularGaugeComponents::AppendChevronSignal(OutBuffer, Cx, Cy - 3.5f * S, 5.2f * S, 3.2f * S, -4.5f * S, -PiValue * 0.5f, 0.0f, { 0.97f, 0.98f, 1.0f, 1.0f });
            break;
        }
        case FrontierAppIconKind::Lighting:
        {
            AppendCircleFill(
                OutBuffer, Cx, Cy, Rad,
                { 1.00f, 0.72f, 0.12f, 1.0f }, { 0.96f, 0.38f, 0.04f, 1.0f }, BoxGradientDirection::VerticalLinear);
            const RgbaColor White { 0.99f, 0.99f, 1.0f, 1.0f };
            RadialArcParameters Dome {};
            Dome.CenterX       = Cx - 1.0f * S;
            Dome.CenterY       = Cy;
            Dome.InnerRadiusPx = 0.5f;
            Dome.OuterRadiusPx = 16.5f * S;
            Dome.StartAngleRad = -PiValue * 0.5f;
            Dome.SweepAngleRad = PiValue;
            Dome.StartColor    = White;
            Dome.EndColor      = White;
            ModularGaugeComponents::AppendRadialArc(OutBuffer, Dome);
            for (int Ray = 0; Ray < 4; ++Ray)
            {
                const float Ry = Cy - 10.5f * S + static_cast<float>(Ray) * 7.0f * S;
                ModularGaugeComponents::AppendOrientedBar(OutBuffer, Cx - 19.5f * S, Ry, Cx - 5.5f * S, Ry, 3.2f * S, White, 1.6f * S);
            }
            break;
        }
        case FrontierAppIconKind::Telemetry:
        {
            AppendCircleFill(OutBuffer, Cx, Cy, Rad, { 0.05f, 0.055f, 0.065f, 1.0f });
            AppendRingStroke(OutBuffer, Cx, Cy, 24.5f * S, 2.6f * S, { 0.86f, 0.48f, 0.22f, 1.0f });
            PolarTickRingParameters Ticks {};
            Ticks.CenterX          = Cx;
            Ticks.CenterY          = Cy;
            Ticks.MajorInnerRadius = 17.5f * S;
            Ticks.OuterRadius      = 22.0f * S;
            Ticks.StartAngleRad    = 2.35f;
            Ticks.SweepAngleRad    = 4.72f;
            Ticks.TotalTickCount   = 13u;
            Ticks.MajorTickStride  = 3u;
            Ticks.MajorHalfWidthPx = 1.0f * S;
            Ticks.RedlineStartFrac = 0.75f;
            Ticks.NormalColor      = { 0.92f, 0.94f, 0.98f, 0.9f };
            Ticks.RedlineColor     = { 0.98f, 0.24f, 0.28f, 1.0f };
            ModularGaugeComponents::AppendPolarTickRing(OutBuffer, Ticks);
            TaperedNeedleParameters Needle {};
            Needle.CenterX          = Cx;
            Needle.CenterY          = Cy;
            Needle.AngleRadians     = -0.68f;
            Needle.InnerStartRadius = -3.0f * S;
            Needle.TipRadius        = 19.5f * S;
            Needle.RootHalfWidthPx  = 2.4f * S;
            Needle.TipHalfWidthPx   = 0.8f * S;
            Needle.BossRadiusPx     = 3.8f * S;
            Needle.NeedleColor      = { 1.00f, 0.52f, 0.14f, 1.0f };
            Needle.TrailColor       = Needle.NeedleColor;
            ModularGaugeComponents::AppendTaperedNeedle(OutBuffer, Needle);
            break;
        }
        case FrontierAppIconKind::TeamRadio:
        {
            AppendCircleFill(
                OutBuffer, Cx, Cy, Rad,
                { 0.90f, 0.97f, 0.92f, 1.0f }, { 0.73f, 0.87f, 0.78f, 1.0f }, BoxGradientDirection::VerticalLinear);
            ModularGaugeComponents::AppendOrientedBar(OutBuffer, Cx - 6.0f * S, Cy - 26.0f * S, Cx - 6.0f * S, Cy - 10.0f * S, 3.2f * S, { 0.16f, 0.18f, 0.22f, 1.0f }, 1.5f * S);
            PanelBoxParameters Body {};
            Body.CenterX        = Cx;
            Body.CenterY        = Cy + 5.0f * S;
            Body.WidthPx        = 23.0f * S;
            Body.HeightPx       = 34.0f * S;
            Body.CornerRadiusPx = 5.5f * S;
            Body.PrimaryColor   = { 0.17f, 0.19f, 0.22f, 1.0f };
            Body.SecondaryColor = Body.PrimaryColor;
            ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Body);
            PanelBoxParameters Lcd {};
            Lcd.CenterX        = Cx;
            Lcd.CenterY        = Cy - 3.5f * S;
            Lcd.WidthPx        = 15.5f * S;
            Lcd.HeightPx       = 9.5f * S;
            Lcd.CornerRadiusPx = 2.2f * S;
            Lcd.PrimaryColor   = { 0.24f, 0.88f, 0.52f, 1.0f };
            Lcd.SecondaryColor = Lcd.PrimaryColor;
            ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Lcd);
            AppendCircleFill(OutBuffer, Cx, Cy + 11.5f * S, 5.2f * S, { 0.09f, 0.10f, 0.12f, 1.0f });
            break;
        }
        case FrontierAppIconKind::Gallery:
        {
            AppendCircleFill(
                OutBuffer, Cx, Cy, Rad,
                { 1.00f, 0.47f, 0.45f, 1.0f }, { 1.00f, 0.64f, 0.24f, 1.0f }, BoxGradientDirection::VerticalLinear);
            PanelBoxParameters BackCard {};
            BackCard.CenterX         = Cx + 4.0f * S;
            BackCard.CenterY         = Cy - 3.0f * S;
            BackCard.WidthPx         = 31.0f * S;
            BackCard.HeightPx        = 26.0f * S;
            BackCard.CornerRadiusPx  = 5.0f * S;
            BackCard.RotationRadians = 0.14f;
            BackCard.PrimaryColor    = { 1.0f, 1.0f, 1.0f, 0.55f };
            BackCard.SecondaryColor  = BackCard.PrimaryColor;
            ModularGaugeComponents::AppendRoundedPanel(OutBuffer, BackCard);

            PanelBoxParameters FrontCard {};
            FrontCard.CenterX         = Cx - 2.0f * S;
            FrontCard.CenterY         = Cy + 2.5f * S;
            FrontCard.WidthPx         = 34.0f * S;
            FrontCard.HeightPx        = 28.0f * S;
            FrontCard.CornerRadiusPx  = 5.5f * S;
            FrontCard.RotationRadians = -0.06f;
            FrontCard.PrimaryColor    = { 0.99f, 0.99f, 1.0f, 1.0f };
            FrontCard.SecondaryColor  = FrontCard.PrimaryColor;
            ModularGaugeComponents::AppendRoundedPanel(OutBuffer, FrontCard);

            AppendCircleFill(OutBuffer, Cx - 8.5f * S, Cy - 3.5f * S, 3.2f * S, { 1.00f, 0.58f, 0.30f, 1.0f });
            ModularGaugeComponents::AppendChevronSignal(OutBuffer, Cx + 1.5f * S, Cy + 7.5f * S, 10.5f * S, 3.4f * S, -6.0f * S, -PiValue * 0.5f, 0.0f, { 1.00f, 0.55f, 0.28f, 1.0f });
            break;
        }
        case FrontierAppIconKind::Marketplace:
        {
            AppendCircleFill(OutBuffer, Cx, Cy, Rad, { 0.055f, 0.058f, 0.070f, 1.0f });
            RadialArcParameters Handle {};
            Handle.CenterX       = Cx;
            Handle.CenterY       = Cy - 11.5f * S;
            Handle.InnerRadiusPx = 7.2f * S;
            Handle.OuterRadiusPx = 9.4f * S;
            Handle.StartAngleRad = PiValue;
            Handle.SweepAngleRad = PiValue;
            Handle.StartColor    = { 0.88f, 0.90f, 0.95f, 1.0f };
            Handle.EndColor      = Handle.StartColor;
            ModularGaugeComponents::AppendRadialArc(OutBuffer, Handle);

            PanelBoxParameters Bag {};
            Bag.CenterX        = Cx;
            Bag.CenterY        = Cy + 5.5f * S;
            Bag.WidthPx        = 34.0f * S;
            Bag.HeightPx       = 31.0f * S;
            Bag.CornerRadiusPx = 5.0f * S;
            Bag.Gradient       = BoxGradientDirection::HorizontalLinear;
            Bag.PrimaryColor   = { 0.98f, 0.98f, 1.0f, 1.0f };
            Bag.SecondaryColor = { 0.85f, 0.87f, 0.92f, 1.0f };
            ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Bag);

            ModularGaugeComponents::AppendQuadraticBezier(
                OutBuffer,
                Cx - 6.5f * S, Cy + 4.0f * S,
                Cx,            Cy + 11.5f * S,
                Cx + 6.5f * S, Cy + 4.0f * S,
                1.3f * S,
                { 0.92f, 0.20f, 0.30f, 1.0f },
                { 0.92f, 0.20f, 0.30f, 1.0f });
            break;
        }
        case FrontierAppIconKind::Settings:
        {
            AppendCircleFill(
                OutBuffer, Cx, Cy, Rad,
                { 0.50f, 0.53f, 0.59f, 1.0f }, { 0.26f, 0.28f, 0.33f, 1.0f }, BoxGradientDirection::VerticalLinear);
            for (int Row = 0; Row < 2; ++Row)
            {
                const float Sy  = Cy + (Row == 0 ? -9.0f : 9.0f) * S;
                const bool  Top = (Row == 0);
                PanelBoxParameters Capsule {};
                Capsule.CenterX        = Cx;
                Capsule.CenterY        = Sy;
                Capsule.WidthPx        = 34.0f * S;
                Capsule.HeightPx       = 13.0f * S;
                Capsule.CornerRadiusPx = 6.5f * S;
                Capsule.PrimaryColor   = Top ? RgbaColor{ 0.96f, 0.97f, 0.99f, 1.0f } : RgbaColor{ 0.72f, 0.75f, 0.80f, 0.75f };
                Capsule.SecondaryColor = Capsule.PrimaryColor;
                ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Capsule);
                AppendCircleFill(
                    OutBuffer,
                    Cx + (Top ? 9.5f : -9.5f) * S,
                    Sy,
                    4.6f * S,
                    Top ? RgbaColor{ 0.32f, 0.35f, 0.40f, 1.0f } : RgbaColor{ 0.98f, 0.99f, 1.0f, 1.0f });
            }
            break;
        }
        case FrontierAppIconKind::Cockpit:
        {
            AppendCircleFill(
                OutBuffer, Cx, Cy, Rad,
                { 0.97f, 0.98f, 1.00f, 1.0f }, { 0.78f, 0.81f, 0.86f, 1.0f }, BoxGradientDirection::VerticalLinear);
            PanelBoxParameters Binnacle {};
            Binnacle.CenterX        = Cx;
            Binnacle.CenterY        = Cy + 1.0f * S;
            Binnacle.WidthPx        = 50.0f * S;
            Binnacle.HeightPx       = 31.0f * S;
            Binnacle.CornerRadiusPx = 9.0f * S;
            Binnacle.PrimaryColor   = { 0.08f, 0.09f, 0.11f, 1.0f };
            Binnacle.SecondaryColor = Binnacle.PrimaryColor;
            ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Binnacle);

            RadialArcParameters GaugeArc {};
            GaugeArc.CenterX       = Cx;
            GaugeArc.CenterY       = Cy + 6.0f * S;
            GaugeArc.InnerRadiusPx = 12.5f * S;
            GaugeArc.OuterRadiusPx = 15.5f * S;
            GaugeArc.StartAngleRad = 3.45f;
            GaugeArc.SweepAngleRad = 2.52f;
            GaugeArc.StartColor    = { 0.24f, 0.88f, 0.52f, 1.0f };
            GaugeArc.EndColor      = { 1.00f, 0.76f, 0.18f, 1.0f };
            ModularGaugeComponents::AppendRadialArc(OutBuffer, GaugeArc);

            ModularGaugeComponents::AppendCharacterRun(
                OutBuffer, Typeface, "128", Cx, Cy + 2.5f * S, 9.5f * S, { 0.98f, 0.99f, 1.0f, 1.0f }, TextHorizontalAlign::Center, 0.3f, 0.10f);
            break;
        }
        case FrontierAppIconKind::Messages:
        {
            AppendCircleFill(
                OutBuffer, Cx, Cy, Rad,
                { 0.38f, 0.64f, 1.00f, 1.0f }, { 0.12f, 0.38f, 0.98f, 1.0f }, BoxGradientDirection::VerticalLinear);
            PanelBoxParameters BackBub {};
            BackBub.CenterX        = Cx + 6.5f * S;
            BackBub.CenterY        = Cy + 5.5f * S;
            BackBub.WidthPx        = 26.0f * S;
            BackBub.HeightPx       = 19.0f * S;
            BackBub.CornerRadiusPx = 7.5f * S;
            BackBub.PrimaryColor   = { 0.72f, 0.85f, 1.0f, 0.78f };
            BackBub.SecondaryColor = BackBub.PrimaryColor;
            ModularGaugeComponents::AppendRoundedPanel(OutBuffer, BackBub);

            PanelBoxParameters FrontBub {};
            FrontBub.CenterX        = Cx - 4.0f * S;
            FrontBub.CenterY        = Cy - 3.5f * S;
            FrontBub.WidthPx        = 32.0f * S;
            FrontBub.HeightPx       = 23.0f * S;
            FrontBub.CornerRadiusPx = 9.0f * S;
            FrontBub.PrimaryColor   = { 0.99f, 0.99f, 1.0f, 1.0f };
            FrontBub.SecondaryColor = FrontBub.PrimaryColor;
            ModularGaugeComponents::AppendRoundedPanel(OutBuffer, FrontBub);

            for (int Dot = -1; Dot <= 1; ++Dot)
            {
                AppendCircleFill(OutBuffer, Cx - 4.0f * S + static_cast<float>(Dot) * 6.5f * S, Cy - 3.5f * S, 2.0f * S, { 0.20f, 0.48f, 0.98f, 1.0f });
            }
            break;
        }
        case FrontierAppIconKind::Exchange:
        {
            AppendCircleFill(
                OutBuffer, Cx, Cy, Rad,
                { 0.92f, 0.98f, 0.93f, 1.0f }, { 0.76f, 0.89f, 0.80f, 1.0f }, BoxGradientDirection::VerticalLinear);
            PanelBoxParameters Sheet {};
            Sheet.CenterX        = Cx + 3.5f * S;
            Sheet.CenterY        = Cy - 3.5f * S;
            Sheet.WidthPx        = 34.0f * S;
            Sheet.HeightPx       = 26.0f * S;
            Sheet.CornerRadiusPx = 5.5f * S;
            Sheet.PrimaryColor   = { 0.99f, 1.00f, 0.99f, 1.0f };
            Sheet.SecondaryColor = Sheet.PrimaryColor;
            ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Sheet);

            ModularGaugeComponents::AppendOrientedBar(OutBuffer, Cx - 8.0f * S, Cy + 2.0f * S, Cx + 1.0f * S, Cy - 4.0f * S, 2.6f * S, { 0.16f, 0.78f, 0.46f, 1.0f }, 1.2f * S);
            ModularGaugeComponents::AppendOrientedBar(OutBuffer, Cx + 1.0f * S, Cy - 4.0f * S, Cx + 6.0f * S, Cy - 1.0f * S, 2.6f * S, { 0.16f, 0.78f, 0.46f, 1.0f }, 1.2f * S);
            ModularGaugeComponents::AppendOrientedBar(OutBuffer, Cx + 6.0f * S, Cy - 1.0f * S, Cx + 15.0f * S, Cy - 10.0f * S, 2.6f * S, { 0.16f, 0.78f, 0.46f, 1.0f }, 1.2f * S);

            for (int Coin = 0; Coin < 3; ++Coin)
            {
                PanelBoxParameters Disc {};
                Disc.CenterX        = Cx - 9.5f * S;
                Disc.CenterY        = Cy + (15.5f - static_cast<float>(Coin) * 4.8f) * S;
                Disc.WidthPx        = 17.5f * S;
                Disc.HeightPx       = 5.8f * S;
                Disc.CornerRadiusPx = 2.9f * S;
                Disc.PrimaryColor   = (Coin % 2 == 0) ? RgbaColor{ 0.96f, 0.72f, 0.16f, 1.0f } : RgbaColor{ 0.84f, 0.56f, 0.08f, 1.0f };
                Disc.SecondaryColor = Disc.PrimaryColor;
                ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Disc);
            }
            break;
        }
        case FrontierAppIconKind::Energy:
        {
            AppendCircleFill(OutBuffer, Cx, Cy, Rad, { 0.055f, 0.058f, 0.070f, 1.0f });
            ModularGaugeComponents::AppendOrientedBar(
                OutBuffer, Cx - 16.0f * S, Cy - 14.0f * S, Cx + 16.0f * S, Cy + 16.0f * S, 6.2f * S, { 0.18f, 0.68f, 0.36f, 1.0f }, 2.5f * S);
            ModularGaugeComponents::AppendOrientedBar(
                OutBuffer, Cx - 16.0f * S, Cy + 16.0f * S, Cx + 16.0f * S, Cy - 14.0f * S, 6.2f * S, { 0.96f, 0.46f, 0.12f, 1.0f }, 2.5f * S);
            ModularGaugeComponents::AppendOrientedBar(
                OutBuffer, Cx + 6.0f * S, Cy - 5.0f * S, Cx + 21.0f * S, Cy - 18.0f * S, 3.0f * S, { 0.85f, 0.72f, 0.58f, 1.0f }, 1.4f * S);
            ModularGaugeComponents::AppendOrientedBar(
                OutBuffer, Cx - 20.0f * S, Cy - 17.0f * S, Cx - 8.0f * S, Cy - 6.0f * S, 4.5f * S, { 0.76f, 0.82f, 0.88f, 1.0f }, 1.8f * S);
            break;
        }
        case FrontierAppIconKind::Connect:
        {
            AppendCircleFill(
                OutBuffer, Cx, Cy, Rad,
                { 0.08f, 0.16f, 0.36f, 1.0f }, { 0.03f, 0.05f, 0.14f, 1.0f }, BoxGradientDirection::VerticalLinear);
            AppendCircleFill(
                OutBuffer, Cx, Cy, 16.5f * S,
                { 0.22f, 0.78f, 1.00f, 1.0f }, { 0.12f, 0.34f, 0.90f, 1.0f }, BoxGradientDirection::VerticalLinear);
            ModularGaugeComponents::AppendQuadraticBezier(
                OutBuffer,
                Cx - 25.0f * S, Cy + 5.5f * S,
                Cx + 2.0f * S,  Cy + 14.0f * S,
                Cx + 25.0f * S, Cy - 5.5f * S,
                1.6f * S,
                { 1.00f, 0.80f, 0.28f, 1.0f },
                { 1.00f, 0.62f, 0.18f, 1.0f });
            AppendCircleFill(OutBuffer, Cx + 18.0f * S, Cy + 10.0f * S, 1.8f * S, { 1.0f, 0.86f, 0.38f, 1.0f });
            AppendCircleFill(OutBuffer, Cx - 17.0f * S, Cy - 13.0f * S, 1.4f * S, { 0.85f, 0.94f, 1.0f, 0.9f });
            break;
        }
        case FrontierAppIconKind::Wallet:
        default:
        {
            AppendCircleFill(
                OutBuffer, Cx, Cy, Rad,
                { 0.24f, 0.78f, 0.66f, 1.0f }, { 0.06f, 0.44f, 0.46f, 1.0f }, BoxGradientDirection::VerticalLinear);
            PanelBoxParameters Billfold {};
            Billfold.CenterX        = Cx - 1.0f * S;
            Billfold.CenterY        = Cy + 2.0f * S;
            Billfold.WidthPx        = 34.0f * S;
            Billfold.HeightPx       = 26.0f * S;
            Billfold.CornerRadiusPx = 6.0f * S;
            Billfold.PrimaryColor   = { 0.98f, 0.99f, 1.0f, 1.0f };
            Billfold.SecondaryColor = Billfold.PrimaryColor;
            ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Billfold);

            PanelBoxParameters Clasp {};
            Clasp.CenterX        = Cx + 11.5f * S;
            Clasp.CenterY        = Cy + 2.0f * S;
            Clasp.WidthPx        = 13.5f * S;
            Clasp.HeightPx       = 10.5f * S;
            Clasp.CornerRadiusPx = 5.2f * S;
            Clasp.PrimaryColor   = { 0.10f, 0.56f, 0.52f, 1.0f };
            Clasp.SecondaryColor = Clasp.PrimaryColor;
            ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Clasp);
            AppendCircleFill(OutBuffer, Cx + 8.5f * S, Cy + 2.0f * S, 2.2f * S, { 0.98f, 0.99f, 1.0f, 1.0f });
            break;
        }
    }

    if (Descriptor.UpdateDotActive)
    {
        AppendCircleFill(OutBuffer, Cx + Rad * 0.74f, Cy - Rad * 0.74f, 4.8f * S, Theme.CriticalTint);
    }

    if (!Descriptor.CaptionText.empty())
    {
        ModularGaugeComponents::AppendCharacterRun(
            OutBuffer,
            Typeface,
            Descriptor.CaptionText,
            Cx,
            Cy + Rad + 16.0f * S,
            11.5f * S,
            Theme.TextPrimary,
            TextHorizontalAlign::Center,
            0.5f,
            0.04f);
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                      FRONTIEROS STATUS RIBBON & NAVIGATION DOCK
//------------------------------------------------------------------------------------------------------------------------

void GraphicalInterfaceWidgets::AppendStatusRibbon(
    InstrumentPrimitiveBuffer&         OutBuffer,
    std::vector<TouchHitRegion>&       OutHitRegions,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    float                              SurfaceWidthPx,
    std::string_view                   ClockText,
    std::string_view                   ActivityCapsuleText,
    uint32_t                           BatteryPercent,
    bool                               OnlineConnected,
    bool                               AppBackdropActive)
{
    constexpr float BarH = 36.0f;
    if (AppBackdropActive)
    {
        PanelBoxParameters TopBg {};
        TopBg.CenterX        = SurfaceWidthPx * 0.5f;
        TopBg.CenterY        = BarH * 0.5f;
        TopBg.WidthPx        = SurfaceWidthPx;
        TopBg.HeightPx       = BarH;
        TopBg.CornerRadiusPx = 0.0f;
        TopBg.PrimaryColor   = Theme.BackdropTint;
        TopBg.SecondaryColor = Theme.BackdropTint;
        ModularGaugeComponents::AppendRoundedPanel(OutBuffer, TopBg);
    }

    RegisterInteractiveZone(&OutHitRegions, HmiTouchCommand::ToggleControlShade, SurfaceWidthPx * 0.5f, BarH * 0.5f, SurfaceWidthPx, BarH);

    ModularGaugeComponents::AppendCharacterRun(
        OutBuffer, Typeface, ClockText, 18.0f, 18.0f, 11.5f, Theme.TextPrimary, TextHorizontalAlign::Left, 0.6f, 0.08f);

    if (!ActivityCapsuleText.empty())
    {
        PanelBoxParameters Capsule {};
        Capsule.CenterX           = SurfaceWidthPx * 0.5f;
        Capsule.CenterY           = 18.0f;
        Capsule.WidthPx           = 210.0f;
        Capsule.HeightPx          = 22.0f;
        Capsule.CornerRadiusPx    = 11.0f;
        Capsule.BorderThicknessPx = 1.0f;
        Capsule.PrimaryColor      = Theme.SurfaceElevated;
        Capsule.SecondaryColor    = Theme.BorderHairline;
        ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Capsule);
        AppendCircleFill(OutBuffer, SurfaceWidthPx * 0.5f - 88.0f, 18.0f, 3.5f, Theme.PositiveTint);
        ModularGaugeComponents::AppendCharacterRun(
            OutBuffer, Typeface, ActivityCapsuleText, SurfaceWidthPx * 0.5f + 6.0f, 18.0f, 9.5f, Theme.TextPrimary, TextHorizontalAlign::Center, 0.5f);
    }

    // Right status cluster: notification pips, connection ring, cellular bars, battery readout + cell
    const float RightEdge = SurfaceWidthPx - 18.0f;
    PanelBoxParameters BattBody {};
    BattBody.CenterX           = RightEdge - 10.0f;
    BattBody.CenterY           = 18.0f;
    BattBody.WidthPx           = 18.0f;
    BattBody.HeightPx          = 10.0f;
    BattBody.CornerRadiusPx    = 2.5f;
    BattBody.BorderThicknessPx = 1.1f;
    BattBody.PrimaryColor      = { 0.0f, 0.0f, 0.0f, 0.0f };
    BattBody.SecondaryColor    = Theme.TextSecondary;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, BattBody);

    const float BattFrac = std::clamp(static_cast<float>(BatteryPercent) / 100.0f, 0.08f, 1.0f);
    PanelBoxParameters BattFill {};
    BattFill.CenterX        = (RightEdge - 17.0f) + (14.0f * BattFrac) * 0.5f;
    BattFill.CenterY        = 18.0f;
    BattFill.WidthPx        = 14.0f * BattFrac;
    BattFill.HeightPx       = 6.4f;
    BattFill.CornerRadiusPx = 1.5f;
    BattFill.PrimaryColor   = (BatteryPercent < 20u) ? Theme.CriticalTint : Theme.TextPrimary;
    BattFill.SecondaryColor = BattFill.PrimaryColor;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, BattFill);

    char BattBuf[16] {};
    std::snprintf(BattBuf, sizeof(BattBuf), "%u%%", std::min(BatteryPercent, 100u));
    ModularGaugeComponents::AppendCharacterRun(
        OutBuffer, Typeface, BattBuf, RightEdge - 25.0f, 18.0f, 10.5f, Theme.TextPrimary, TextHorizontalAlign::Right, 0.4f, 0.05f);

    // 4 ascending cellular signal bars
    const float SigBaseX = RightEdge - 66.0f;
    for (int Bar = 0; Bar < 4; ++Bar)
    {
        const float Bh = 3.5f + static_cast<float>(Bar) * 2.2f;
        ModularGaugeComponents::AppendOrientedBar(
            OutBuffer,
            SigBaseX + static_cast<float>(Bar) * 3.6f,
            22.5f,
            SigBaseX + static_cast<float>(Bar) * 3.6f,
            22.5f - Bh,
            2.0f,
            (Bar < 3 || OnlineConnected) ? Theme.TextSecondary : Theme.TextMuted,
            0.8f);
    }

    // Connection dot + mini app notification circles
    AppendCircleFill(OutBuffer, RightEdge - 82.0f, 18.0f, 4.2f, OnlineConnected ? Theme.PositiveTint : Theme.TextMuted);
    AppendCircleFill(OutBuffer, RightEdge - 98.0f, 18.0f, 5.5f, { 0.48f, 0.51f, 0.58f, 0.9f });
}

void GraphicalInterfaceWidgets::AppendNavigationDock(
    InstrumentPrimitiveBuffer&         OutBuffer,
    std::vector<TouchHitRegion>&       OutHitRegions,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    float                              SurfaceWidthPx,
    float                              SurfaceHeightPx,
    bool                               DrawerOpen,
    bool                               OverviewOpen,
    bool                               PushToTalkActive,
    uint32_t                           VolumePercent,
    HmiTouchCommand                    HoveredCommand)
{
    const float DockCy   = SurfaceHeightPx - 30.0f;
    const float CenterX  = SurfaceWidthPx * 0.5f;
    constexpr float CapW = 340.0f;
    constexpr float CapH = 44.0f;

    PanelBoxParameters CenterDock {};
    CenterDock.CenterX           = CenterX;
    CenterDock.CenterY           = DockCy;
    CenterDock.WidthPx           = CapW;
    CenterDock.HeightPx          = CapH;
    CenterDock.CornerRadiusPx    = CapH * 0.5f;
    CenterDock.BorderThicknessPx = 1.0f;
    CenterDock.PrimaryColor      = Theme.LightAppearance
        ? RgbaColor{ 0.95f, 0.96f, 0.98f, 0.96f }
        : RgbaColor{ 0.125f, 0.130f, 0.150f, 0.96f };
    CenterDock.SecondaryColor    = Theme.BorderHairline;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, CenterDock);

    // 1. Leftmost slot: 3x3 App Grid button
    const float AppsX = CenterX - 130.0f;
    RegisterInteractiveZone(&OutHitRegions, HmiTouchCommand::OpenAllAppsDrawer, AppsX, DockCy, 72.0f, CapH);
    if (DrawerOpen || HoveredCommand == HmiTouchCommand::OpenAllAppsDrawer)
    {
        PanelBoxParameters Hi {};
        Hi.CenterX        = AppsX;
        Hi.CenterY        = DockCy;
        Hi.WidthPx        = 64.0f;
        Hi.HeightPx       = 36.0f;
        Hi.CornerRadiusPx = 18.0f;
        Hi.PrimaryColor   = DrawerOpen ? RgbaColor{ 0.22f, 0.24f, 0.28f, 1.0f } : Theme.SurfaceSubtle;
        Hi.SecondaryColor = Hi.PrimaryColor;
        ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Hi);
    }
    for (int Gy = -1; Gy <= 1; ++Gy)
    {
        for (int Gx = -1; Gx <= 1; ++Gx)
        {
            AppendCircleFill(
                OutBuffer,
                AppsX + static_cast<float>(Gx) * 4.6f,
                DockCy + static_cast<float>(Gy) * 4.6f,
                1.35f,
                Theme.TextPrimary);
        }
    }

    // 2. Second slot: ||| Recents Overview button (rightmost of the Android trio at x=748)
    const float RecentsX = CenterX + 108.0f;
    RegisterInteractiveZone(&OutHitRegions, HmiTouchCommand::OpenRecentAppsOverview, RecentsX, DockCy, 64.0f, CapH);
    if (OverviewOpen || HoveredCommand == HmiTouchCommand::OpenRecentAppsOverview)
    {
        PanelBoxParameters Hi {};
        Hi.CenterX        = RecentsX;
        Hi.CenterY        = DockCy;
        Hi.WidthPx        = 60.0f;
        Hi.HeightPx       = 36.0f;
        Hi.CornerRadiusPx = 18.0f;
        Hi.PrimaryColor   = Theme.SurfaceSubtle;
        Hi.SecondaryColor = Hi.PrimaryColor;
        ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Hi);
    }
    for (int Bar = -1; Bar <= 1; ++Bar)
    {
        ModularGaugeComponents::AppendOrientedBar(
            OutBuffer,
            RecentsX + static_cast<float>(Bar) * 4.5f,
            DockCy - 5.5f,
            RecentsX + static_cast<float>(Bar) * 4.5f,
            DockCy + 5.5f,
            1.6f,
            Theme.TextPrimary,
            0.8f);
    }

    // 3. Third slot: Signature White Contrast Home Capsule [ □ ]
    const float HomeX = CenterX + 38.0f;
    RegisterInteractiveZone(&OutHitRegions, HmiTouchCommand::OpenAndroidHomeScreen, HomeX, DockCy, 76.0f, CapH);
    PanelBoxParameters HomePill {};
    HomePill.CenterX        = HomeX;
    HomePill.CenterY        = DockCy;
    HomePill.WidthPx        = 98.0f;
    HomePill.HeightPx       = 36.0f;
    HomePill.CornerRadiusPx = 18.0f;
    HomePill.PrimaryColor   = Theme.ContrastFill;
    HomePill.SecondaryColor = Theme.ContrastFill;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, HomePill);

    PanelBoxParameters HomeSq {};
    HomeSq.CenterX           = HomeX;
    HomeSq.CenterY           = DockCy;
    HomeSq.WidthPx           = 11.5f;
    HomeSq.HeightPx          = 11.5f;
    HomeSq.CornerRadiusPx    = 3.4f;
    HomeSq.BorderThicknessPx = 1.6f;
    HomeSq.PrimaryColor      = Theme.ContrastFill;
    HomeSq.SecondaryColor    = Theme.ContrastInk;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, HomeSq);

    // 4. Fourth slot: < Back chevron (left of Home in the Android trio at x=588)
    const float BackX = CenterX - 52.0f;
    RegisterInteractiveZone(&OutHitRegions, HmiTouchCommand::AndroidNavigateBack, BackX, DockCy, 68.0f, CapH);
    ModularGaugeComponents::AppendChevronSignal(
        OutBuffer, BackX + 2.0f, DockCy, 5.5f, 1.4f, -4.5f, PiValue, 0.0f, Theme.TextPrimary);

    // Right cluster: [Mic PTT] circle + [-  Speaker 70  +] volume capsule
    const float VolCapW  = 144.0f;
    const float VolCapCx = SurfaceWidthPx - 18.0f - VolCapW * 0.5f;
    const float MicCx    = VolCapCx - VolCapW * 0.5f - 28.0f;

    RegisterInteractiveZone(&OutHitRegions, HmiTouchCommand::TogglePushToTalk, MicCx, DockCy, 42.0f, 42.0f);
    PanelBoxParameters MicDisc {};
    MicDisc.CenterX           = MicCx;
    MicDisc.CenterY           = DockCy;
    MicDisc.WidthPx           = 38.0f;
    MicDisc.HeightPx          = 38.0f;
    MicDisc.CornerRadiusPx    = 19.0f;
    MicDisc.BorderThicknessPx = 1.0f;
    MicDisc.PrimaryColor      = PushToTalkActive ? Theme.PositiveTint : CenterDock.PrimaryColor;
    MicDisc.SecondaryColor    = Theme.BorderHairline;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, MicDisc);
    ModularGaugeComponents::AppendOrientedBar(
        OutBuffer, MicCx, DockCy - 5.5f, MicCx, DockCy + 1.5f, 4.2f, PushToTalkActive ? Theme.ContrastInk : Theme.TextPrimary, 2.1f);
    ModularGaugeComponents::AppendOrientedBar(
        OutBuffer, MicCx, DockCy + 3.5f, MicCx, DockCy + 7.2f, 1.5f, PushToTalkActive ? Theme.ContrastInk : Theme.TextPrimary, 0.6f);

    PanelBoxParameters VolCap {};
    VolCap.CenterX           = VolCapCx;
    VolCap.CenterY           = DockCy;
    VolCap.WidthPx           = VolCapW;
    VolCap.HeightPx          = 38.0f;
    VolCap.CornerRadiusPx    = 19.0f;
    VolCap.BorderThicknessPx = 1.0f;
    VolCap.PrimaryColor      = CenterDock.PrimaryColor;
    VolCap.SecondaryColor    = Theme.BorderHairline;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, VolCap);

    RegisterInteractiveZone(&OutHitRegions, HmiTouchCommand::StepVolumeDown, VolCapCx - 48.0f, DockCy, 42.0f, 38.0f);
    RegisterInteractiveZone(&OutHitRegions, HmiTouchCommand::ToggleMediaMute, VolCapCx - 8.0f, DockCy, 36.0f, 38.0f);
    RegisterInteractiveZone(&OutHitRegions, HmiTouchCommand::StepVolumeUp, VolCapCx + 48.0f, DockCy, 42.0f, 38.0f);

    ModularGaugeComponents::AppendOrientedBar(OutBuffer, VolCapCx - 55.0f, DockCy, VolCapCx - 45.0f, DockCy, 1.6f, Theme.TextSecondary, 0.8f);
    ModularGaugeComponents::AppendChevronSignal(OutBuffer, VolCapCx - 16.0f, DockCy, 4.2f, 2.2f, -3.5f, PiValue, 0.0f, Theme.TextSecondary);

    char VolText[12] {};
    std::snprintf(VolText, sizeof(VolText), "%u", std::min(VolumePercent, 100u));
    ModularGaugeComponents::AppendCharacterRun(
        OutBuffer, Typeface, VolText, VolCapCx + 14.0f, DockCy, 11.0f, Theme.TextPrimary, TextHorizontalAlign::Center, 0.4f, 0.06f);

    ModularGaugeComponents::AppendOrientedBar(OutBuffer, VolCapCx + 45.0f, DockCy, VolCapCx + 55.0f, DockCy, 1.6f, Theme.TextSecondary, 0.8f);
    ModularGaugeComponents::AppendOrientedBar(OutBuffer, VolCapCx + 50.0f, DockCy - 5.0f, VolCapCx + 50.0f, DockCy + 5.0f, 1.6f, Theme.TextSecondary, 0.8f);
}

void GraphicalInterfaceWidgets::AppendWindowHeader(
    InstrumentPrimitiveBuffer&     OutBuffer,
    std::vector<TouchHitRegion>&   OutHitRegions,
    const ProceduralTypefaceSheet& Typeface,
    const FrontierThemeScheme&     Theme,
    float                          /*SurfaceWidthPx*/,
    std::string_view               TitleText,
    std::string_view               SubtitleText,
    bool                           BackHovered)
{
    constexpr float BackCx = 34.0f;
    constexpr float BackCy = 66.0f;
    RegisterInteractiveZone(&OutHitRegions, HmiTouchCommand::AndroidNavigateBack, BackCx, BackCy, 42.0f, 42.0f);

    PanelBoxParameters BackDisc {};
    BackDisc.CenterX           = BackCx;
    BackDisc.CenterY           = BackCy;
    BackDisc.WidthPx           = 34.0f;
    BackDisc.HeightPx          = 34.0f;
    BackDisc.CornerRadiusPx    = 17.0f;
    BackDisc.BorderThicknessPx = 1.0f;
    BackDisc.PrimaryColor      = BackHovered ? Theme.SurfaceSubtle : Theme.SurfaceElevated;
    BackDisc.SecondaryColor    = BackHovered ? Theme.AccentPrimary : Theme.BorderHairline;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, BackDisc);

    ModularGaugeComponents::AppendChevronSignal(
        OutBuffer, BackCx + 1.5f, BackCy, 4.8f, 1.3f, -4.0f, PiValue, 0.0f, Theme.TextPrimary);

    if (SubtitleText.empty())
    {
        ModularGaugeComponents::AppendCharacterRun(
            OutBuffer, Typeface, TitleText, 66.0f, BackCy, 19.0f, Theme.TextPrimary, TextHorizontalAlign::Left, 0.7f, 0.10f);
    }
    else
    {
        ModularGaugeComponents::AppendCharacterRun(
            OutBuffer, Typeface, TitleText, 66.0f, BackCy - 6.0f, 18.5f, Theme.TextPrimary, TextHorizontalAlign::Left, 0.7f, 0.10f);
        ModularGaugeComponents::AppendCharacterRun(
            OutBuffer, Typeface, SubtitleText, 66.0f, BackCy + 12.0f, 9.5f, Theme.TextMuted, TextHorizontalAlign::Left, 0.5f);
    }
}

void GraphicalInterfaceWidgets::AppendHeadsUpBanner(
    InstrumentPrimitiveBuffer&     OutBuffer,
    std::vector<TouchHitRegion>&   OutHitRegions,
    const ProceduralTypefaceSheet& Typeface,
    const FrontierThemeScheme&     Theme,
    float                          CenterX,
    float                          CenterY,
    FrontierAppIconKind            IconKind,
    std::string_view               MetaText,
    std::string_view               TitleText,
    std::string_view               DetailText,
    HmiTouchCommand                TapCommand)
{
    constexpr float BannerW = 486.0f;
    constexpr float BannerH = 62.0f;
    RegisterInteractiveZone(&OutHitRegions, TapCommand, CenterX, CenterY, BannerW, BannerH);

    PanelBoxParameters Toast {};
    Toast.CenterX           = CenterX;
    Toast.CenterY           = CenterY;
    Toast.WidthPx           = BannerW;
    Toast.HeightPx          = BannerH;
    Toast.CornerRadiusPx    = 18.0f;
    Toast.BorderThicknessPx = 1.0f;
    Toast.HaloRadiusPx      = 10.0f;
    Toast.PrimaryColor      = Theme.LightAppearance
        ? RgbaColor{ 0.99f, 0.99f, 1.0f, 0.97f }
        : RgbaColor{ 0.125f, 0.132f, 0.155f, 0.97f };
    Toast.SecondaryColor    = Theme.BorderHairline;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Toast);

    CircularIconDescriptor MiniIcon {};
    MiniIcon.CenterX    = CenterX - BannerW * 0.5f + 32.0f;
    MiniIcon.CenterY    = CenterY;
    MiniIcon.DiameterPx = 36.0f;
    MiniIcon.IconKind   = IconKind;
    AppendCircularAppIcon(OutBuffer, nullptr, Typeface, Theme, HmiTouchCommand::None, MiniIcon);

    const float TextX = CenterX - BannerW * 0.5f + 62.0f;
    ModularGaugeComponents::AppendCharacterRun(
        OutBuffer, Typeface, MetaText, TextX, CenterY - 16.0f, 8.5f, Theme.TextMuted, TextHorizontalAlign::Left, 0.4f);
    ModularGaugeComponents::AppendCharacterRun(
        OutBuffer, Typeface, TitleText, TextX, CenterY - 1.0f, 11.5f, Theme.TextPrimary, TextHorizontalAlign::Left, 0.5f, 0.09f);
    ModularGaugeComponents::AppendCharacterRun(
        OutBuffer, Typeface, DetailText, TextX, CenterY + 15.0f, 9.5f, Theme.TextSecondary, TextHorizontalAlign::Left, 0.4f);
}

} // namespace Frontier::Components::Instrumentation
