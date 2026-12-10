/*============================================================================================================================================
                                                    CENTERCONSOLEHMIENCODER.H
============================================================================================================================================*/
// 🧩 Modular GPU primitive encoder for Surface 3: Full-bleed FrontierOS v3.7.2 Graphite Tablet Environment & 14-Application Suite

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Instrumentation/GraphicalInterfaceWidgets.h"
#include "Engine/Components/Instrumentation/InstrumentPrimitiveBuffer.h"
#include "Engine/Components/Instrumentation/InstrumentSpringMotion.h"
#include "Engine/Components/Instrumentation/ModularGaugeComponents.h"
#include "Engine/Components/Instrumentation/VehicleInstrumentReading.h"

#include <array>
#include <cstdint>
#include <span>
#include <vector>

namespace Frontier::Components::Instrumentation
{

//------------------------------------------------------------------------------------------------------------------------
//                                               CENTER CONSOLE HMI ENCODER
//------------------------------------------------------------------------------------------------------------------------

class CenterConsoleHmiEncoder
{
public:
    static constexpr uint32_t DefaultWidthPx       = 1280u;
    static constexpr uint32_t DefaultHeightPx      = 720u;
    static constexpr uint32_t WaveformSampleCount  = 64u;
    static constexpr uint32_t WaveformChannelCount = 4u;

    void Initialize() noexcept;

    void AdvanceWaveformSamples(const VehicleInstrumentReading& Reading) noexcept;

    static void AdvanceApplicationTimeline(
        float                        DeltaSeconds,
        HmiInteractiveConfiguration& InOutConfiguration) noexcept;

    void EncodeSurface(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    [[nodiscard]] HmiTouchCommand ResolveTouchCommand(float NormalizedU, float NormalizedV) const noexcept;

    [[nodiscard]] bool ApplyScrollDelta(
        float                        NormalizedU,
        float                        NormalizedV,
        float                        DeltaYPx,
        HmiInteractiveConfiguration& InOutConfiguration) const noexcept;

    void ApplyTouchCommandAt(
        HmiTouchCommand              Command,
        float                        NormalizedV,
        HmiInteractiveConfiguration& InOutConfiguration) const noexcept;

    static void ApplyTouchCommand(
        HmiTouchCommand              Command,
        HmiInteractiveConfiguration& InOutConfiguration) noexcept;

    [[nodiscard]] std::span<const uint8_t> InspectWaveformTexelsRgba8() const noexcept;

private:
    void EncodeHomeLauncherPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeControlShadeOverlay(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeLockScreenOverlay(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeTuneBenchPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodePaintBenchPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeLightingBenchPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeCockpitClusterPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeEnergyPowertrainPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeConnectPortalPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeWalletFinancePage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeExchangeConverterPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeMarketplacePage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeSettingsPreferencesPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeTelemetryDashboardPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeTeamRadioPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeGalleryViewerPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeMessagesThreadPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeArcadeRacerPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    void EncodeRecentOverviewPage(
        InstrumentPrimitiveBuffer&         OutBuffer,
        const ProceduralTypefaceSheet&     Typeface,
        const FrontierThemeScheme&         Theme,
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration);

    DampedScalarMotion          PageSlideMotion_              {};
    DampedScalarMotion          ArcadeLaneMotion_             {};
    std::vector<TouchHitRegion> HitRegions_                   {};
    uint32_t                    LastWidthPx_                  = DefaultWidthPx;
    uint32_t                    LastHeightPx_                 = DefaultHeightPx;
    double                      SampleAccumSeconds_           = 0.0;
    std::array<float, 256u>     RingSamples_                  {};
    std::vector<uint8_t>        WaveformTexelsRgba8_          {};
    float                       LastMessengerChatMaxScrollPx_   = 0.0f;
    float                       LastMessengerThreadMaxScrollPx_ = 0.0f;
};

} // namespace Frontier::Components::Instrumentation
