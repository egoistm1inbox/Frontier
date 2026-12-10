/*============================================================================================================================================
                                                    VEHICLEINSTRUMENTREADING.H
============================================================================================================================================*/
// 🧩 Decoupled vehicle telemetry reading, cluster design selector & interactive HMI parameters for GPU instrumentation units

#pragma once

#include <array>
#include <cstdint>
#include <string>
#include <vector>

namespace Frontier::Components::Instrumentation
{

//------------------------------------------------------------------------------------------------------------------------
//                                                      ENUMERATIONS
//------------------------------------------------------------------------------------------------------------------------

enum class ClusterDesignTheme : uint8_t
{
    SportChronoGForce       = 0u, // Single concentric sport dial + curved fuel/temp flanks + dedicated right G-Meter
    ApexHockeyRibbon        = 1u, // Curved-to-horizontal dot-matrix hockey-stick RPM bar + octagonal gear & mode drum
    LuxuryFiligreeMedallion = 2u, // Haute-horlogerie 18k champagne-gold & midnight mandala guilloche medallion
    CobaltDualDialShowcase  = 3u, // Electric cobalt-blue dual dials + swept cyan radar fans & ISO telltales
    GrandTourerQuadWing     = 4u, // Brushed-titanium 10,000-RPM central tachometer + 4 concentric wing fluid/fuel arcs
    Count                   = 5u,
};

enum class HmiPageCategory : uint8_t
{
    RouteNavigation       = 0u,  // FrontierOS Connect (EOS / Photon / GameLift / Dedicated servers + Multiplayer Lobby)
    VehicleDynamics       = 1u,  // FrontierOS Tune v1.8.0 (831.4 hp dyno, Solid / See-through X-ray, 8 tuning benches)
    CabinClimate          = 2u,  // FrontierOS Lighting v3.7.0 (Exterior / Interior 3D night preview + 7 light zones)
    CameraTelemetry       = 3u,  // FrontierOS Telemetry v2.0.4 (4-corner PSI/thermal, HUD speed arc, G-force, inclinometer)
    MediaAcoustics        = 4u,  // FrontierOS Team Radio v4.0.1 (Push-to-talk channels, squad roster, live comms waveform)
    AppLauncherHome       = 5u,  // FrontierOS Home Screen + 7x2 App Grid + Control Centre + Lock Screen
    VehicleCustomizerApp  = 6u,  // FrontierOS Paint v2.3.0 (Skin library, 3D turntable, 8 zones, 2D HSV picker + swatches)
    EditorialFeedApp      = 7u,  // FrontierOS Exchange v1.0.0 (5-currency swap/buy/convert + live 3x4 keypad)
    ApplicationMarketApp  = 8u,  // FrontierOS Marketplace v41.2.0 (Neon Drift featured hero + 6 automotive magazines)
    ArcadeRacerApp        = 9u,  // FrontierOS Neon Drift / Playable 3D ControlVehicle Arcade Suite
    AppearanceThemeApp    = 10u, // FrontierOS Settings v3.7.2 (Graphite / Black / Light theme + 11 preference pages)
    TelemetryStorageApp   = 11u, // FrontierOS Gallery v1.0.0 (Studio captures, vehicle photography, wallpaper assignment)
    RecentAppsOverview    = 12u, // FrontierOS Overview Multitasking Switcher
    MessagingChatApp      = 13u, // FrontierOS Messages v3.0.0 (Crew & driver threads, credit transfers, quick replies)
    CockpitClusterApp     = 14u, // FrontierOS Cockpit v1.0.0 (Live 5-cluster GPU selector & display controls)
    EnergyPowertrainApp   = 15u, // FrontierOS Energy v1.0.0 (Gas/Diesel/Hybrid/Electric + 7 digital gauges + Voltcoin fill)
    WalletFinanceApp      = 16u, // FrontierOS Wallet v1.0.0 (Carbon/Titanium/Aurum/Iridium Frontier Pay card + funds)
    Count                 = 17u,
};

enum class VehicleCustomizerSection : uint8_t
{
    ExteriorCabinLighting = 0u,
    AdaptiveAirSuspension = 1u,
    CabinSeatingLayout    = 2u,
    Count                 = 3u,
};

enum class ExteriorHeadlampMode : uint8_t
{
    Off        = 0u,
    LowBeam    = 1u,
    MatrixAuto = 2u,
    LaserHigh  = 3u,
    Count      = 4u,
};

enum class SuspensionHeightPreset : uint8_t
{
    TrackLowered = 0u, // -20 mm aero lowered stance
    NormalRoad   = 1u, //   0 mm balanced grand-touring ride height
    RampLift     = 2u, // +30 mm nose/chassis clearance lift
    Count        = 3u,
};

enum class CabinSeatingPreset : uint8_t
{
    DriverSport     = 0u, // Bolstered 18-deg upright sport driving posture
    ExecutiveLounge = 1u, // 42-deg zero-gravity lounge recline + ottoman extension
    CargoFlatFold   = 2u, // Rear row folded flat (1,180 L luggage deck)
    CampRelax       = 3u, // Dual-row flat cabin lounge arrangement
    Count           = 4u,
};

enum class ArcadeGameSelection : uint8_t
{
    HighwayOutrun     = 0u, // Wangan 3D night highway traffic weaver + near-miss slipstream + twin nitro
    TougeDriftArena   = 1u, // Real slip-angle 3D ControlVehicle drift gymkhana & glowing clipping zones
    ParktronicSlalom  = 2u, // Ultrasonic radar 3D precision slalom & target-bay parking challenge
    LuminaSprints25D  = 3u, // Rayman-inspired 2.5D (3D-in-2D) platformer starring Pipa in Sunglass Canopy
    HyperWarpTube     = 4u, // 3D octagonal neon warp-tunnel reflex interceptor runner
    OrbitPrismBreaker = 5u, // 3D isometric neon crystal brick & plasma-core breaker
    Count             = 6u,
};

enum class VehicleDriveProfile : uint8_t
{
    Comfort = 0u,
    Sport   = 1u,
    Track   = 2u,
    Drift   = 3u,
    Count   = 4u,
};

enum class CameraViewpointSource : uint8_t
{
    RearReverse   = 0u,
    FrontSplitter = 1u,
    QuarterWheel  = 2u,
    Count         = 3u,
};

enum class DashboardWidgetLayout : uint8_t
{
    CircularComplications    = 0u, // 8 Watch-Ultra circular liquid/radar/thermal/V2X/compass/SOS complications
    HorologicalComplications = 1u, // 16 Horological & Biometric Watch-Ultra complications (4x4 matrix)
    EvDynamicsCards          = 2u, // 6 EV Charging, Fuel/Oil Ring, Roll Clinometer & Liquid-Lightning tiles
    VehicleTelltaleGrid      = 3u, // 43 ISO glowing vehicle informational telltale lamps (9x5 matrix)
    BentoTelemetryCards      = 4u, // Dark-glass bento forecast curve, reaction bar, 3-wedge risk & recovery tiles
    HybridDriverDock         = 5u, // Compact left complications + right bento status tiles + transient alerts
    TransientPopupsOnly      = 6u, // Clean display; only 1-5s animated self-destructing warning/fuel/chat alerts
    Hidden                   = 7u, // All dashboard display widgets on standby
    Count                    = 8u,
};

enum class DashboardPopupKind : uint8_t
{
    FuelLowWarning        = 0u, // Amber liquid-wave fuel reserve toast (1-5s animated -> destroyed)
    CrewChatMessage       = 1u, // Cobalt-blue V2X / crew radio speech-bubble toast (1-5s animated -> destroyed)
    HazardProximityAlert  = 2u, // Crimson ring + warning triangle proximity toast (1-5s animated -> destroyed)
    TirePressureWarning   = 3u, // Amber acoustic/tick fan + triangle PSI toast (1-5s animated -> destroyed)
    EmergencySosReady     = 4u, // Chamfered double-border crimson SOS octagon toast (1-5s animated -> destroyed)
    RangeForecastAdvisory = 5u, // Bento lightning range/energy advisory toast (1-5s animated -> destroyed)
    Count                 = 6u,
};

enum class HmiTouchCommand : uint8_t
{
    None                       = 0u,
    SelectPageNavigation       = 1u,
    SelectPageDynamics         = 2u,
    SelectPageClimate          = 3u,
    SelectPageCamera           = 4u,
    SelectPageMedia            = 5u,
    SelectDriveComfort         = 6u,
    SelectDriveSport           = 7u,
    SelectDriveTrack           = 8u,
    SelectDriveDrift           = 9u,
    ToggleStabilityEsc         = 10u,
    ToggleTractionTcs          = 11u,
    ToggleAeroWing             = 12u,
    CycleClusterTheme          = 13u,
    DriverTempUp               = 14u,
    DriverTempDown             = 15u,
    PassengerTempUp            = 16u,
    PassengerTempDown          = 17u,
    FanSpeedStep               = 18u,
    ToggleSeatHeatLeft         = 19u,
    ToggleSeatHeatRight        = 20u,
    ToggleWindshieldHud        = 21u,
    CycleCameraSource          = 22u,
    RouteZoomIn                = 23u,
    RouteZoomOut               = 24u,
    ToggleMediaPlayback        = 25u,
    NextMediaTrack             = 26u,
    OpenAppLauncherGrid        = 27u,
    AndroidNavigateBack        = 28u,
    LaunchCarCustomizerApp     = 29u,
    LaunchEditorialFeedApp     = 30u,
    LaunchApplicationMarket    = 31u,
    LaunchArcadeGameApp        = 32u,
    LaunchAppearanceApp        = 33u,
    LaunchStorageFilesApp      = 34u,
    SelectCustomizerLighting   = 35u,
    SelectCustomizerSuspension = 36u,
    SelectCustomizerSeating    = 37u,
    CycleHeadlampMode          = 38u,
    ToggleDaytimeSignature     = 39u,
    ToggleWelcomeCarpet        = 40u,
    SelectAmbientSwatch0       = 41u,
    SelectAmbientSwatch1       = 42u,
    SelectAmbientSwatch2       = 43u,
    SelectAmbientSwatch3       = 44u,
    SelectAmbientSwatch4       = 45u,
    SelectRideHeightLow        = 46u,
    SelectRideHeightNormal     = 47u,
    SelectRideHeightLift       = 48u,
    ToggleAntiRollBar          = 49u,
    SelectSeatingSport         = 50u,
    SelectSeatingLounge        = 51u,
    SelectSeatingCargo         = 52u,
    SelectSeatingCamp          = 53u,
    SeatReclineDecrease        = 54u,
    SeatReclineIncrease        = 55u,
    SeatSlideForward           = 56u,
    SeatSlideRearward          = 57u,
    CycleSeatMassageMode       = 58u,
    FeedPreviousStory          = 59u,
    FeedNextStory              = 60u,
    FeedToggleLike             = 61u,
    FeedToggleBookmark         = 62u,
    FeedToggleReader           = 63u,
    MarketFilterAll            = 64u,
    MarketFilterDriving        = 65u,
    MarketFilterMedia          = 66u,
    MarketTriggerSlot0         = 67u,
    MarketTriggerSlot1         = 68u,
    MarketTriggerSlot2         = 69u,
    MarketTriggerSlot3         = 70u,
    MarketTriggerSlot4         = 71u,
    MarketTriggerSlot5         = 72u,
    ArcadeSteerLeft            = 73u,
    ArcadeSteerRight           = 74u,
    ArcadeTriggerBoost         = 75u,
    ArcadePlayAgain            = 76u,
    ThemeSelectCluster0        = 77u,
    ThemeSelectCluster1        = 78u,
    ThemeSelectCluster2        = 79u,
    ThemeSelectCluster3        = 80u,
    ThemeSelectCluster4        = 81u,
    ThemeCycleDashWidgets      = 82u,
    RadioStepStationDown       = 83u,
    RadioStepStationUp         = 84u,
    StorageSelectSlot0         = 85u,
    StorageSelectSlot1         = 86u,
    StorageSelectSlot2         = 87u,
    StorageSelectSlot3         = 88u,
    StorageSelectSlot4         = 89u,
    OpenRecentAppsOverview     = 90u,
    SelectHeadlampOff          = 91u,
    SelectHeadlampLow          = 92u,
    SelectHeadlampMatrix       = 93u,
    SelectHeadlampLaser        = 94u,
    SuspensionSoften           = 95u,
    SuspensionStiffen          = 96u,
    FeedSelectStory0           = 97u,
    FeedSelectStory1           = 98u,
    FeedSelectStory2           = 99u,
    FeedSelectStory3           = 100u,
    ArcadeSelectLane0          = 101u,
    ArcadeSelectLane1          = 102u,
    ArcadeSelectLane2          = 103u,
    OpenAndroidHomeScreen      = 104u,
    OpenAllAppsDrawer          = 105u,
    RideHeightDecrease         = 106u,
    RideHeightIncrease         = 107u,
    ToggleSuspensionBounceDemo = 108u,
    ArcadeSelectGameOutrun     = 109u,
    ArcadeSelectGameDrift      = 110u,
    ArcadeSelectGameSlalom     = 111u,
    ArcadeToggleGearReverse    = 112u,
    PreviousMediaTrack         = 113u,
    ToggleMediaShuffle         = 114u,
    ToggleMediaMute            = 115u,
    ToggleMediaRepeat          = 116u,
    LaunchMessagingApp         = 117u,
    MessengerSelectThread0     = 118u,
    MessengerSelectThread1     = 119u,
    MessengerSelectThread2     = 120u,
    MessengerSelectThread3     = 121u,
    MessengerSelectThread4     = 122u,
    MessengerSelectThread5     = 123u,
    MessengerSelectThread6     = 124u,
    MessengerSelectThread7     = 125u,
    MessengerToggleLightTheme  = 126u,
    MessengerCycleAccentTint   = 127u,
    MessengerCycleEmojiSymbol  = 128u,
    MessengerSendQuickMessage  = 129u,
    MessengerToggleVoiceCall   = 130u,
    MessengerToggleVideoCall   = 131u,
    MessengerCyclePhotoOffset     = 132u,
    MessengerSelectThread8        = 133u,
    MessengerSelectThread9        = 134u,
    MessengerSelectThread10       = 135u,
    MessengerSelectThread11       = 136u,
    MessengerScrollChatUp         = 137u,
    MessengerScrollChatDown       = 138u,
    MessengerScrollChatToBottom   = 139u,
    MessengerScrollThreadsUp      = 140u,
    MessengerScrollThreadsDown    = 141u,
    MessengerChatScrollbarScrub   = 142u,
    MessengerThreadScrollbarScrub = 143u,
    ArcadeSelectGameLumina        = 144u,
    ArcadeSelectGameWarp          = 145u,
    ArcadeSelectGamePrism         = 146u,
    ArcadeSecondaryAction         = 147u,

    // FrontierOS v3.7.2 Graphite Shell & 14-Application Commands
    ToggleControlShade            = 148u,
    DismissLockScreen             = 149u,
    EngageLockScreen              = 150u,
    DismissHeadsUpBanner          = 151u,
    StepVolumeDown                = 152u,
    StepVolumeUp                  = 153u,
    TogglePushToTalk              = 154u,
    ClearNotificationList         = 155u,
    LaunchCockpitClusterApp       = 156u,
    LaunchEnergyPowertrainApp     = 157u,
    LaunchWalletFinanceApp        = 158u,
    ToggleTuneSeeThrough          = 159u,
    SelectCameraPreset0           = 160u,
    SelectCameraPreset1           = 161u,
    SelectCameraPreset2           = 162u,
    SelectCameraPreset3           = 163u,
    SelectCameraPreset4           = 164u,
    SelectTuneTab0                = 165u,
    SelectTuneTab1                = 166u,
    SelectTuneTab2                = 167u,
    SelectTuneTab3                = 168u,
    SelectTuneTab4                = 169u,
    SelectTuneTab5                = 170u,
    SelectTuneTab6                = 171u,
    SelectTuneTab7                = 172u,
    RevertTuneConfiguration       = 173u,
    ApplyTuneConfiguration        = 174u,
    TogglePaintNightPreview       = 175u,
    SelectPaintSkin0              = 176u,
    SelectPaintSkin1              = 177u,
    SelectPaintSkin2              = 178u,
    SelectPaintSkin3              = 179u,
    SelectPaintSkin4              = 180u,
    SelectPaintSkin5              = 181u,
    SelectPaintSkin6              = 182u,
    SelectPaintZone0              = 183u,
    SelectPaintZone1              = 184u,
    SelectPaintZone2              = 185u,
    SelectPaintZone3              = 186u,
    SelectPaintZone4              = 187u,
    SelectPaintZone5              = 188u,
    SelectPaintSwatch0            = 189u,
    SelectPaintSwatch1            = 190u,
    SelectPaintSwatch2            = 191u,
    SelectPaintSwatch3            = 192u,
    SelectPaintSwatch4            = 193u,
    SelectPaintSwatch5            = 194u,
    SelectPaintSwatch6            = 195u,
    SelectPaintSwatch7            = 196u,
    SelectPaintSwatch8            = 197u,
    SelectPaintSwatch9            = 198u,
    ApplyPaintConfiguration       = 199u,
    ToggleLightingInteriorTab     = 200u,
    SelectLightingZone0           = 201u,
    SelectLightingZone1           = 202u,
    SelectLightingZone2           = 203u,
    SelectLightingZone3           = 204u,
    SelectLightingZone4           = 205u,
    SelectLightingZone5           = 206u,
    SelectLightingZone6           = 207u,
    SelectLightingScene0          = 208u,
    SelectLightingScene1          = 209u,
    SelectLightingScene2          = 210u,
    SelectLightingScene3          = 211u,
    SelectLightingScene4          = 212u,
    SelectLightingScene5          = 213u,
    ToggleLightingActiveZone      = 214u,
    SelectCockpitModeLive         = 215u,
    SelectCockpitModeSweep        = 216u,
    SelectCockpitModeIdle         = 217u,
    SelectPowertrainGas           = 218u,
    SelectPowertrainDiesel        = 219u,
    SelectPowertrainHybrid        = 220u,
    SelectPowertrainElectric      = 221u,
    SelectChargerOption0          = 222u,
    SelectChargerOption1          = 223u,
    SelectChargerOption2          = 224u,
    SelectChargerOption3          = 225u,
    StepChargeLimitDown           = 226u,
    StepChargeLimitUp             = 227u,
    TriggerChargingSession        = 228u,
    ConnectEndpointEos            = 229u,
    ConnectEndpointPhoton         = 230u,
    ConnectEndpointGameLift       = 231u,
    ConnectEndpointDedicated      = 232u,
    ToggleOnlineReadyStatus       = 233u,
    DisconnectOnlineEndpoint      = 234u,
    SelectWalletSection0          = 235u,
    SelectWalletSection1          = 236u,
    SelectWalletSection2          = 237u,
    WalletDepositDemoFunds        = 238u,
    SelectWalletTier0             = 239u,
    SelectWalletTier1             = 240u,
    SelectWalletTier2             = 241u,
    SelectWalletTier3             = 242u,
    SwapExchangeCurrencies        = 243u,
    CycleExchangeSellCoin         = 244u,
    CycleExchangeBuyCoin          = 245u,
    ExchangePresetQuarter         = 246u,
    ExchangePresetHalf            = 247u,
    ExchangePresetThreeQuarter    = 248u,
    ExchangePresetMaximum         = 249u,
    ExchangeClearInput            = 250u,
    ExchangeDigit1                = 251u,
    ExchangeDigit2                = 252u,
    ExchangeDigit3                = 253u,
    ExchangeDigit4                = 254u,
    ExchangeExecuteSwap           = 255u,
};

enum class HudTouchCommand : uint8_t
{
    None                   = 0u,
    ToggleFuelStationRoute = 1u,
    RefuelVehicleReserve   = 2u,
    AcknowledgeHazardAlert = 3u,
};

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct WheelInstrumentCorner
{
    float TreadTemperatureCelsius = 32.0f;  // [degC] - Ambient parked surface tread temperature
    float BrakeTemperatureCelsius = 36.0f;  // [degC] - Ambient parked brake rotor thermal reading
    float PressureBar             = 2.35f;  // [bar]  - Cold tyre inflation pressure
    float CombinedSlipRatio       = 0.0f;   // [0..1] - Normalized combined longitudinal/lateral slip
    float VerticalLoadNewtons     = 3400.0f;// [N]    - Static vertical contact load
};

struct NavigationTurnReading
{
    float       DistanceToTurnMeters = 280.0f; // [m]   - Distance until next maneuver
    float       TurnAngleDegrees     = 42.0f;  // [deg] - Positive = right turn, negative = left turn
    uint32_t    SpeedLimitKph        = 120u;   // [km/h]- Posted road speed limit
    float       LeadVehicleMeters    = 38.0f;  // [m]   - Radar lead-vehicle headway
    std::string NextStreetLabel      = "Grand Boulevard North";
    std::string EtaLabel             = "14 min";
};

struct AugmentedRealityHudReading
{
    bool  RoadCarpetEnabled           = true;   // [-]   - Projects perspective lane guidance chevrons onto road ahead
    float LaneCurveOffsetMeters       = 0.0f;   // [m]   - Lateral road curvature offset at 60 m horizon (+left, -right)
    bool  FuelStationNearby           = true;   // [-]   - Fuel station detected alongside road ahead
    float FuelStationForwardMeters    = 168.0f; // [m]   - Forward distance X to fuel station entrance
    float FuelStationLateralMeters    = -8.2f;  // [m]   - Lateral offset Y (-right side pit/station bay)
    bool  LeadVehicleDetected         = true;   // [-]   - Radar/vision target locked ahead in lane
    float LeadVehicleForwardMeters    = 75.0f;  // [m]   - Forward distance X
    float LeadVehicleLateralMeters    = 0.0f;   // [m]   - Lateral offset Y in vehicle frame
    float LeadVehicleClosingKph       = 0.0f;   // [km/h]- Relative speed
    bool  OncomingLaneThreatActive    = false;  // [-]   - Vehicle in opposing lane / wrong-way collision threat
    float OncomingForwardMeters       = 112.0f; // [m]   - Forward distance to oncoming vehicle
    float OncomingLateralMeters       = 2.6f;   // [m]   - Lateral offset Y of oncoming vehicle
    float OncomingTimeToCollisionSec  = 1.9f;   // [s]   - Estimated time to collision
    bool  AnimalCrossingActive        = false;  // [-]   - Bio-LiDAR animal detected crossing roadway ahead
    float AnimalForwardMeters         = 54.0f;  // [m]   - Forward distance X to crossing animal
    float AnimalLateralMeters         = 1.1f;   // [m]   - Live lateral position Y as animal crosses lane
    float AnimalStridePhase           = 0.0f;   // [rad] - Animation phase for bounding gait & LiDAR scan
};

struct HmiInteractiveConfiguration
{
    HmiPageCategory            ActivePage               = HmiPageCategory::AppLauncherHome;
    ClusterDesignTheme         ClusterTheme             = ClusterDesignTheme::SportChronoGForce;
    VehicleDriveProfile        DriveProfile             = VehicleDriveProfile::Sport;
    CameraViewpointSource      CameraSource             = CameraViewpointSource::RearReverse;
    bool                       WindshieldHudEnabled     = true;
    bool                       StabilityEscEnabled      = true;
    bool                       TractionTcsEnabled       = true;
    bool                       ActiveAeroEnabled        = true;
    bool                       MediaPlaying             = true;
    float                      DriverTempCelsius        = 20.5f; // [degC]
    float                      PassengerTempCelsius     = 21.5f; // [degC]
    uint32_t                   CabinFanLevel            = 3u;    // [0..7]
    uint32_t                   LeftSeatHeatLevel        = 1u;    // [0..3]
    uint32_t                   RightSeatHeatLevel       = 0u;    // [0..3]
    float                      SuspensionStiffness01    = 0.68f; // [0..1]
    float                      HudBrightness01          = 0.90f; // [0..1]
    float                      HudElevationOffset01     = 0.50f; // [0..1]
    float                      NavigationZoomLevel      = 1.0f;  // [0.5..2.5]
    uint32_t                   MediaTrackIndex          = 0u;
    float                      SoundstageBalanceX       = 0.0f;  // [-1..+1]
    float                      SoundstageFadeY          = -0.08f;// [-1..+1]
    HmiTouchCommand            HoveredCommand           = HmiTouchCommand::None;
    HudTouchCommand            HoveredHudCommand        = HudTouchCommand::None;
    DashboardWidgetLayout      WidgetLayout             = DashboardWidgetLayout::HybridDriverDock;
    float                      PopupLifetimeSeconds     = 3.5f;  // [1.0..5.0 s] before transient alert self-destructs
    bool                       FuelStationRouteActive   = false;
    bool                       HazardAlertDismissed     = false;
    float                      TouchPulse01             = 0.0f;  // [0..1]

    // Android Home & 3D ControlVehicle Studio parameters
    bool                       LauncherAllAppsOpen      = false;
    float                      VehicleStudioYawRad      = 0.0f;  // [rad] Interactive turntable yaw offset
    float                      VehicleStudioPitchRad    = 0.0f;  // [rad] Interactive turntable pitch offset

    // Android Application Suite interactive parameters
    VehicleCustomizerSection   CustomizerSection        = VehicleCustomizerSection::ExteriorCabinLighting;
    ExteriorHeadlampMode       HeadlampMode             = ExteriorHeadlampMode::MatrixAuto;
    bool                       DaytimeSignatureAmber    = false;
    bool                       WelcomeLightCarpetActive = true;
    uint8_t                    CabinAmbientColorIndex   = 0u;    // [0..4] Obsidian Ember / Ice Cyan / Solar Gold / Mint / Violet
    SuspensionHeightPreset     RideHeightPreset         = SuspensionHeightPreset::NormalRoad;
    float                      RideHeightMillimeters    = 0.0f;  // [-45..+65 mm] Continuous air-spring target height
    bool                       SuspensionBounceDemoActive = false;// Live pneumatic heave/pitch demonstration cycle
    float                      SuspensionHeaveMeters    = 0.0f;  // [m] Live smoothed + oscillating vertical chassis offset
    float                      SuspensionPitchRad       = 0.0f;  // [rad] Live pneumatic nose-lift / dive pitch angle
    float                      SuspensionBouncePhaseRad = 0.0f;  // [rad] Phase accumulator for active heave demonstration
    bool                       AntiRollFirmActive       = true;
    CabinSeatingPreset         SeatingPreset            = CabinSeatingPreset::DriverSport;
    float                      SeatReclineDegrees       = 20.0f; // [14..46 deg]
    float                      SeatSlideNormalized      = 0.50f; // [0..1]
    uint8_t                    SeatMassageMode          = 1u;    // [0=Off, 1=Wave, 2=Pulse]
    bool                       MediaShuffleEnabled      = false;
    bool                       MediaMuted               = false;
    bool                       MediaRepeatEnabled       = true;

    uint8_t                    FeedArticleIndex         = 0u;    // [0..3]
    bool                       FeedReaderExpanded       = false;
    uint8_t                    FeedLikedMask            = 0x02u;
    uint8_t                    FeedSavedMask            = 0x01u;

    uint8_t                    MarketCategoryIndex      = 0u;    // [0=All, 1=Driving, 2=Media]
    uint8_t                    MarketInstalledMask      = 0x05u; // Slots 0 & 2 pre-installed
    int8_t                     MarketDownloadingSlot    = -1;    // -1 = idle, [0..5] = active download
    float                      MarketDownloadProgress01 = 0.0f;  // [0..1]

    ArcadeGameSelection        ArcadeSelectedGame       = ArcadeGameSelection::HighwayOutrun;
    int8_t                     ArcadePlayerLane         = 1;     // [0=Left, 1=Center, 2=Right]
    float                      ArcadeLateralMeters      = 0.0f;  // [-4.8..+4.8 m] Continuous smooth lateral steering
    bool                       ArcadeRoundOver          = false;
    uint32_t                   ArcadeScorePoints        = 0u;
    uint32_t                   ArcadeBestPoints         = 1280u;
    uint8_t                    ArcadeShieldCount        = 3u;
    uint8_t                    ArcadeComboMultiplier    = 1u;    // [1..8x] Near-miss / drift / precision chain multiplier
    float                      ArcadeComboTimerSec      = 0.0f;
    float                      ArcadeNearMissFlashSec   = 0.0f;
    std::array<float, 3u>      ArcadeTrafficProgress01  { 0.10f, 0.46f, 0.78f };
    std::array<uint8_t, 3u>    ArcadeTrafficLane        { 0u, 2u, 0u };
    float                      ArcadeBonusOrbProgress01 = 0.30f;
    uint8_t                    ArcadeBonusOrbLane       = 1u;
    float                      ArcadeRoadScroll01       = 0.0f;
    float                      ArcadeBoostRemainingSec  = 0.0f;
    float                      ArcadeHitCooldownSec     = 0.0f;
    uint32_t                   ArcadeSpawnSeed          = 0x5A17C3u;

    // Game 1: Touge Drift Gymkhana 3D physics state
    float                      ArcadeDriftPosX          = 0.0f;
    float                      ArcadeDriftPosY          = -8.2f;
    float                      ArcadeDriftVelX          = 9.5f;
    float                      ArcadeDriftVelY          = 0.0f;
    float                      ArcadeDriftHeadingRad    = 0.18f;
    float                      ArcadeDriftSlipDeg       = 0.0f;
    int8_t                     ArcadeDriftSteerInput    = 0;     // [-1=Left, 0=Straight, +1=Right]
    uint8_t                    ArcadeDriftTargetZone    = 0u;    // [0..3] Active glowing apex clipping zone

    // Game 2: Parktronic Slalom & Precision Bay 3D physics state
    float                      ArcadeSlalomPosX         = -10.5f;
    float                      ArcadeSlalomPosY         = -2.8f;
    float                      ArcadeSlalomSpeedMps     = 4.2f;
    float                      ArcadeSlalomHeadingRad   = 0.22f;
    int8_t                     ArcadeSlalomSteerInput   = 0;
    bool                       ArcadeSlalomReverseGear  = false;
    uint8_t                    ArcadeSlalomStageIndex   = 0u;    // [0..2] Chicane / Alley / Hairpin Dock
    float                      ArcadeSlalomFrontProx01  = 0.25f; // [0=Far, 1=Close] Ultrasonic front radar
    float                      ArcadeSlalomRearProx01   = 0.15f; // [0=Far, 1=Close] Ultrasonic rear radar

    // Game 3: Lumina Sprints 2.5D (Rayman-style 3D-in-2D platformer starring Pipa the Lantern-Sprite)
    float                      ArcadeLuminaScrollX      = 0.0f;
    float                      ArcadeLuminaPlayerZ      = 1.85f;
    float                      ArcadeLuminaVelZ         = 0.0f;
    float                      ArcadeLuminaSpeedX       = 6.4f;
    bool                       ArcadeLuminaGrounded     = true;
    bool                       ArcadeLuminaGliding      = false;
    float                      ArcadeLuminaDashSec      = 0.0f;
    float                      ArcadeLuminaAnimPhase    = 0.0f;
    uint16_t                   ArcadeLuminaChimeMask    = 0u;
    uint8_t                    ArcadeLuminaBeetleMask   = 0u;
    uint32_t                   ArcadeLuminaChimesTotal  = 0u;

    // Game 4: Hyper Warp Tube (3D Octagonal Neon Tunnel Runner)
    float                      ArcadeWarpAngleRad       = 0.0f;
    float                      ArcadeWarpVelRad         = 0.0f;
    float                      ArcadeWarpDepth          = 0.0f;
    float                      ArcadeWarpPhaseSec       = 0.0f;
    std::array<float, 4u>      ArcadeWarpRingZ          { 14.0f, 26.0f, 38.0f, 50.0f };
    std::array<uint8_t, 4u>    ArcadeWarpGapSector      { 0u, 3u, 6u, 2u };

    // Game 5: Orbit Prism Breaker (3D Isometric Crystal Brick Breaker)
    float                      ArcadePrismPaddleX       = 0.0f;
    float                      ArcadePrismBallX         = 0.0f;
    float                      ArcadePrismBallY         = -3.2f;
    float                      ArcadePrismBallVx        = 4.6f;
    float                      ArcadePrismBallVy        = 6.8f;
    uint32_t                   ArcadePrismBrickMask     = 0x00FFFFFFu; // 24 crystal prism blocks (4 rows x 6 cols)

    float                      RadioFrequencyMhz        = 98.4f;
    uint8_t                    StorageSelectedSlot      = 0u;    // [0..4]

    // 3-Column Messenger Application interactive parameters
    uint8_t                    MessengerSelectedThread      = 3u;    // [0..11] Default 3 = "Alamos Apartment"
    bool                       MessengerLightTheme          = false; // false = Dark Mode (#242526), true = Light Mode
    uint8_t                    MessengerAccentTintIndex     = 0u;    // [0..4] 0 = #0084FF Messenger Azure Blue
    uint8_t                    MessengerEmojiIndex          = 0u;    // [0..3] Quick reaction symbol selector
    uint8_t                    MessengerSentMessageCount    = 0u;    // Appended live outgoing messages in active thread
    uint8_t                    MessengerPhotoPageOffset     = 0u;    // [0..2] Shared photo 4x3 gallery offset
    bool                       MessengerVoiceCallActive     = false;
    bool                       MessengerVideoCallActive     = false;
    float                      MessengerCallTimerSec        = 0.0f;
    float                      MessengerChatScrollPx        = 0.0f;  // [px] Distance scrolled UP from newest message (0 = bottom)
    float                      MessengerChatMaxScrollPx     = 0.0f;  // [px] Computed during encode for clamping & scrollbar
    float                      MessengerThreadScrollPx      = 0.0f;  // [px] Distance scrolled DOWN in left thread list
    float                      MessengerThreadMaxScrollPx   = 0.0f;  // [px] Computed during encode for clamping & scrollbar
    std::array<std::vector<std::string>, 12u> MessengerExtraMessages {};

    // FrontierOS v3.7.2 Graphite Operating Environment Parameters
    uint8_t                    FrontierThemeMode            = 0u;    // [0=Graphite, 1=Black OLED, 2=Light Day]
    bool                       ControlShadeVisible          = false; // Pull-down full-screen Control Centre
    bool                       LockOverlayEngaged           = false; // FrontierOS Lock Screen overlay
    bool                       WelcomeBannerVisible         = true;  // Top floating heads-up notification banner
    bool                       NightAmberTintActive         = false; // Warm night glare reduction
    bool                       EcoPowerModeActive           = false; // Reduced background power mode
    bool                       CarHomeWallpaperActive       = false; // 3D ControlVehicle behind Home clock
    bool                       CloudSyncEnabled             = true;  // Cloud profile sync enabled
    bool                       DoNotDisturbActive           = false; // Silences heads-up notifications
    bool                       PushToTalkTransmitting       = false; // Live Team Radio transmit active
    uint8_t                    MasterVolumePercent          = 70u;   // [0..100] NavBar right volume readout
    uint8_t                    ScreenBrightnessPercent      = 100u;  // [30..100] Display backlight percent

    uint8_t                    TuneActiveTab                = 0u;    // [0=Overview..7=Engine]
    bool                       TuneSeeThroughActive         = false; // Solid vs X-ray See-through 3D vehicle
    uint8_t                    VehicleCameraAnglePreset     = 0u;    // [0=3/4, 1=Side, 2=Front, 3=Rear, 4=Top]

    uint8_t                    PaintSkinIndex               = 6u;    // [0=Mirage..6=Glacier]
    uint8_t                    PaintZoneIndex               = 0u;    // [0=Body, 1=Roof, 2=Aero, 3=Rims, 4=Calipers, 5=Tint]
    uint8_t                    PaintSwatchIndex             = 0u;    // [0..17] Active swatch circle
    bool                       PaintNightPreviewActive      = false; // Studio vs Night stage in Paint
    float                      PaintBodyRed                 = 0.847f;// [#D8DDE3 Glacier default]
    float                      PaintBodyGreen               = 0.867f;
    float                      PaintBodyBlue                = 0.890f;

    bool                       LightingInteriorTab          = false; // Exterior vs Interior lighting tab
    uint8_t                    LightingZoneIndex            = 0u;    // [0=Headlights..6=Puddle]
    uint8_t                    LightingZoneEnableMask       = 0x47u; // 4 of 7 zones active by default
    uint8_t                    LightingSceneIndex           = 0u;    // [0=Night drive..5=Welcome]
    uint16_t                   LightingColorKelvin          = 5600u; // [3000..7500 K]

    uint8_t                    CockpitPreviewMode           = 1u;    // [0=Live, 1=Sweep, 2=Idle]
    uint8_t                    EnergyPowertrainMode         = 3u;    // [0=Gas, 1=Diesel, 2=Hybrid, 3=Electric]
    uint8_t                    EnergyChargerSelection       = 2u;    // [0=Home, 1=Public AC, 2=DC fast 150kW, 3=Ultra 800V]
    uint8_t                    EnergyTargetChargePct        = 90u;   // [50..100 %]
    bool                       EnergyChargingSessionActive  = false;

    uint8_t                    OnlineServerSelection        = 0u;    // [0=SignedOut, 1=EOS, 2=Photon, 3=GameLift, 4=Dedicated]
    bool                       OnlineLobbyReadyActive       = false;

    uint8_t                    WalletSectionTab             = 0u;    // [0=Wallet, 1=Cards, 2=History]
    uint8_t                    WalletTierSelection          = 0u;    // [0=Carbon, 1=Titanium, 2=Aurum, 3=Iridium]
    float                      WalletBalanceDollars         = 0.0f;
    int32_t                    WalletEpicCoinBalance        = 40000;
    int32_t                    WalletPigmentBalance         = 1250;
    float                      WalletVoltCoinBalance        = 860.0f;

    uint8_t                    ExchangeSectionTab           = 0u;    // [0=Swap, 1=Send, 2=Buy, 3=Convert]
    uint8_t                    ExchangeSellCoinIndex        = 0u;    // [0=EPC, 1=PGM, 2=PXL, 3=GRD, 4=VLT]
    uint8_t                    ExchangeBuyCoinIndex         = 1u;    // [1=PGM]
    float                      ExchangeInputQuantity        = 0.0f;

    uint8_t                    SettingsPageIndex            = 1u;    // [0=Connection, 1=Display, 2=Wallpaper..]
    bool                       TelemetryTestDriveActive     = false;
    uint8_t                    RadioChannelIndex            = 0u;
};

struct VehicleInstrumentReading
{
    float                                SpeedKph                = 0.0f;    // [km/h] - Default 0 at startup
    float                                EngineRpm               = 0.0f;    // [rpm]  - Default 0 at startup
    float                                RedlineRpm              = 7200.0f; // [rpm]
    float                                MaximumRpm              = 8500.0f; // [rpm]
    int32_t                              ActiveGear              = 0;       // [-1=R, 0=N (Neutral default), 1..6]
    bool                                 ShiftInProgress         = false;
    float                                Throttle01              = 0.0f;    // [0..1]
    float                                Brake01                 = 0.0f;    // [0..1]
    float                                SteeringNormalized      = 0.0f;    // [-1..+1]
    float                                TurboBoostBar           = 0.0f;    // [bar]
    float                                EngineTorqueNm          = 0.0f;    // [N*m]  - Default 0 at startup
    float                                EnginePowerKw           = 0.0f;    // [kW]   - Default 0 at startup
    float                                CoolantTempCelsius      = 89.0f;   // [degC]
    float                                OilTempCelsius          = 94.0f;   // [degC]
    float                                FuelFraction01          = 0.78f;   // [0..1]
    float                                EstimatedRangeKm        = 342.0f;  // [km]
    float                                OdometerKm              = 1284.6f; // [km]
    float                                LongitudinalG           = 0.0f;    // [g]
    float                                LateralG                = 0.0f;    // [g]
    float                                ChassisPitchDegrees     = 0.0f;    // [deg]
    float                                ChassisRollDegrees      = 0.0f;    // [deg]
    float                                HeadingDegrees          = 0.0f;    // [deg]
    float                                AeroDownforceNewtons    = 0.0f;    // [N]
    bool                                 AbsIntervening          = false;
    bool                                 TcsIntervening          = false;
    bool                                 EscIntervening          = false;
    double                               ElapsedSeconds          = 0.0;     // [s]
    float                                DeltaSeconds            = 1.0f / 60.0f; // [s]
    std::array<WheelInstrumentCorner, 4> Corners                 {};        // [0=FL, 1=FR, 2=RL, 3=RR]
    NavigationTurnReading                Navigation              {};
    AugmentedRealityHudReading           AugmentedHud            {};
};

} // namespace Frontier::Components::Instrumentation
