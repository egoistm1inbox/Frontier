/*============================================================================================================================================
                                                  GRAPHICALINTERFACEWIDGETS.H
============================================================================================================================================*/
// 🧩 Domain-agnostic C++20 FrontierOS Graphite interface components, status ribbon, navigation dock, switches, sliders, circular icons

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Instrumentation/InstrumentPrimitiveBuffer.h"
#include "Engine/Components/Instrumentation/ModularGaugeComponents.h"
#include "Engine/Components/Instrumentation/VehicleInstrumentReading.h"

#include <cstddef>
#include <cstdint>
#include <string_view>
#include <vector>

namespace Frontier::Components::Instrumentation
{

//------------------------------------------------------------------------------------------------------------------------
//                                                      ENUMERATIONS
//------------------------------------------------------------------------------------------------------------------------

enum class FrontierAppIconKind : uint8_t
{
    Tune        = 0u,
    Paint       = 1u,
    Lighting    = 2u,
    Telemetry   = 3u,
    TeamRadio   = 4u,
    Gallery     = 5u,
    Marketplace = 6u,
    Settings    = 7u,
    Cockpit     = 8u,
    Messages    = 9u,
    Exchange    = 10u,
    Energy      = 11u,
    Connect     = 12u,
    Wallet      = 13u,
    Count       = 14u,
};

enum class CapsuleVisualStyle : uint8_t
{
    ElevatedSurface = 0u,
    FilledContrast  = 1u,
    TintedAccent    = 2u,
    SubtleOutline   = 3u,
};

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct FrontierThemeScheme
{
    RgbaColor BackdropTint      {}; // [-] - Stage backdrop color (#0d0d0f Graphite / #000000 Black / #eeeef1 Light)
    RgbaColor SurfacePrimary    {}; // [-] - Primary panel interior fill
    RgbaColor SurfaceElevated   {}; // [-] - Elevated control or nested tile fill
    RgbaColor SurfaceSubtle     {}; // [-] - Recessed track or input well fill
    RgbaColor BorderHairline    {}; // [-] - 1 px perimeter hairline stroke
    RgbaColor TextPrimary       {}; // [-] - High-contrast headline ink
    RgbaColor TextSecondary     {}; // [-] - Supporting caption ink
    RgbaColor TextMuted         {}; // [-] - Dimmed metadata ink
    RgbaColor ContrastFill      {}; // [-] - Primary white/dark CTA button fill
    RgbaColor ContrastInk       {}; // [-] - Ink over ContrastFill
    RgbaColor AccentPrimary     {}; // [-] - FrontierOS Cobalt (#3e91ff)
    RgbaColor AccentSecondary   {}; // [-] - FrontierOS Sky (#8cbcff)
    RgbaColor PositiveTint      {}; // [-] - Emerald (#3ddc84)
    RgbaColor WarningTint       {}; // [-] - Solar Amber (#ffd23f)
    RgbaColor CriticalTint      {}; // [-] - Crimson (#ff3b4e)
    bool      LightAppearance   = false;
};

struct PanelSurfaceDescriptor
{
    float     CenterX           = 0.0f;  // [px] - Horizontal center
    float     CenterY           = 0.0f;  // [px] - Vertical center
    float     WidthPx           = 240.0f;// [px] - Total width
    float     HeightPx          = 120.0f;// [px] - Total height
    float     CornerRadiusPx    = 16.0f; // [px] - Rounded corner radius
    float     OutlineWidthPx    = 1.0f;  // [px] - Border stroke width
    float     WeavePitchPx      = 0.0f;  // [px] - Negative enables procedural carbon-fiber twill weave
    RgbaColor FillTint          { 0.078f, 0.082f, 0.094f, 0.98f };
    RgbaColor BorderTint        { 1.000f, 1.000f, 1.000f, 0.07f };
};

struct CapsuleButtonDescriptor
{
    float              CenterX      = 0.0f;  // [px] - Horizontal center
    float              CenterY      = 0.0f;  // [px] - Vertical center
    float              WidthPx      = 124.0f;// [px] - Capsule width
    float              HeightPx     = 34.0f; // [px] - Capsule height
    float              CapHeightPx  = 11.5f; // [px] - Label cap height
    std::string_view   LabelText    {};
    CapsuleVisualStyle VisualStyle  = CapsuleVisualStyle::ElevatedSurface;
    bool               HoveredFocus = false;
    RgbaColor          AccentTint   { 0.243f, 0.569f, 1.000f, 1.0f };
};

struct SegmentedOptionEntry
{
    std::string_view LabelText {};
    HmiTouchCommand  Command   = HmiTouchCommand::None;
};

struct CircularIconDescriptor
{
    float               CenterX         = 0.0f;  // [px] - Horizontal center
    float               CenterY         = 0.0f;  // [px] - Vertical center
    float               DiameterPx      = 78.0f; // [px] - Outer circle diameter
    FrontierAppIconKind IconKind        = FrontierAppIconKind::Tune;
    std::string_view    CaptionText     {};
    bool                HoveredFocus    = false;
    bool                UpdateDotActive = false;
};

//------------------------------------------------------------------------------------------------------------------------
//                                              GRAPHICAL INTERFACE WIDGETS
//------------------------------------------------------------------------------------------------------------------------

class GraphicalInterfaceWidgets
{
public:
    [[nodiscard]] static FrontierThemeScheme QueryThemeScheme(
        uint8_t ThemeMode,
        bool    NightAmberActive = false) noexcept;

    [[nodiscard]] static RgbaColor QueryAmbientAccentTint(uint8_t SwatchIndex) noexcept;

    static void RegisterInteractiveZone(
        std::vector<TouchHitRegion>* OutHitRegions,
        HmiTouchCommand              Command,
        float                        CenterX,
        float                        CenterY,
        float                        WidthPx,
        float                        HeightPx);

    static void AppendPanelSurface(
        InstrumentPrimitiveBuffer&    OutBuffer,
        const PanelSurfaceDescriptor& Descriptor);

    static void AppendActionCapsule(
        InstrumentPrimitiveBuffer&     OutBuffer,
        std::vector<TouchHitRegion>*   OutHitRegions,
        const ProceduralTypefaceSheet& Typeface,
        const FrontierThemeScheme&     Theme,
        HmiTouchCommand                Command,
        const CapsuleButtonDescriptor& Descriptor);

    static void AppendSegmentedTrack(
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
        HmiTouchCommand                HoveredCommand);

    static void AppendSwitchControl(
        InstrumentPrimitiveBuffer&   OutBuffer,
        std::vector<TouchHitRegion>* OutHitRegions,
        const FrontierThemeScheme&   Theme,
        HmiTouchCommand              Command,
        float                        CenterX,
        float                        CenterY,
        bool                         EngagedActive,
        bool                         HoveredFocus);

    static void AppendLabeledSlider(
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
        RgbaColor                      ActiveTint);

    static void AppendCircularAppIcon(
        InstrumentPrimitiveBuffer&     OutBuffer,
        std::vector<TouchHitRegion>*   OutHitRegions,
        const ProceduralTypefaceSheet& Typeface,
        const FrontierThemeScheme&     Theme,
        HmiTouchCommand                Command,
        const CircularIconDescriptor&  Descriptor);

    static void AppendStatusRibbon(
        InstrumentPrimitiveBuffer&         OutBuffer,
        std::vector<TouchHitRegion>&       OutHitRegions,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        float                              SurfaceWidthPx,
        std::string_view                   ClockText,
        std::string_view                   ActivityCapsuleText,
        uint32_t                           BatteryPercent,
        bool                               OnlineConnected,
        bool                               AppBackdropActive);

    static void AppendNavigationDock(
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
        HmiTouchCommand                    HoveredCommand);

    static void AppendWindowHeader(
        InstrumentPrimitiveBuffer&     OutBuffer,
        std::vector<TouchHitRegion>&   OutHitRegions,
        const ProceduralTypefaceSheet& Typeface,
        const FrontierThemeScheme&     Theme,
        float                          SurfaceWidthPx,
        std::string_view               TitleText,
        std::string_view               SubtitleText,
        bool                           BackHovered);

    static void AppendHeadsUpBanner(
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
        HmiTouchCommand                TapCommand);
};

} // namespace Frontier::Components::Instrumentation
