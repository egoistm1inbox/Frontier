/*============================================================================================================================================
                                                CENTERCONSOLEHMIENCODER.JS
============================================================================================================================================*/
// 🧩 Full-bleed Android 14 / Material You Tablet OS & Application Suite Encoder for Surface 3 (1280x720)
//    1:1 WebGL2 mirror of Engine/Components/Instrumentation/CenterConsoleHmiEncoder.{h,cpp}

import { GaugeComponents, SpringDamperSolver } from "../Runtime/ModularGaugeComponents.js";
import { ApplicationIconMotif, FrontierAppIconKind, GraphicalInterfaceWidgets } from "../Runtime/GraphicalInterfaceWidgets.js";

const kPi = Math.PI;

import { HmiCommand, HmiPageId } from "./VehicleInstrumentReading.js";

export { HmiCommand, HmiPageId };

//------------------------------------------------------------------------------------------------------------------------
//                              LOCAL SURFACE HELPERS + FRONTIEROS METADATA TABLES
//        (file-local layer mirroring Engine/Components/Instrumentation/CenterConsoleHmiEncoder.cpp)
//------------------------------------------------------------------------------------------------------------------------

function advanceLinearCongruentialSeed(seed)
{
    return (Math.imul(seed >>> 0, 1664525) + 1013904223) >>> 0;
}

function appendSurfaceDisc(buf, centerX, centerY, radiusPx, tint)
{
    GaugeComponents.appendRoundedPanel(buf, {
        centerX, centerY,
        widthPx: radiusPx * 2.0, heightPx: radiusPx * 2.0,
        cornerRadiusPx: radiusPx, borderThicknessPx: 0.0,
        primaryColor: tint, secondaryColor: tint,
    });
}

function appendRingStroke(buf, centerX, centerY, radiusPx, thicknessPx, tint)
{
    GaugeComponents.appendCircularArc(buf, {
        centerX, centerY,
        innerRadiusPx: Math.max(0.5, radiusPx - thicknessPx * 0.5),
        outerRadiusPx: radiusPx + thicknessPx * 0.5,
        startAngleRad: 0.0, sweepAngleRad: 6.2830,
        roundCaps: true, startColor: tint, endColor: tint,
    });
}

function appendMessengerAvatarDisc(buf, centerX, centerY, radiusPx, ringTint, fillTint)
{
    appendRingStroke(buf, centerX, centerY, radiusPx + 2.0, 2.4, ringTint);
    appendSurfaceDisc(buf, centerX, centerY, radiusPx, fillTint);
}

function appendLocalPanel(buf, centerX, centerY, widthPx, heightPx, cornerRadiusPx, fillTint, borderTint, outlineWidthPx = 1.0)
{
    GaugeComponents.appendRoundedPanel(buf, {
        centerX, centerY, widthPx, heightPx, cornerRadiusPx,
        borderThicknessPx: outlineWidthPx,
        primaryColor: fillTint, secondaryColor: borderTint,
    });
}

function appendLocalText(buf, typeface, originX, centerY, capHeightPx, text, inkTint, align = "left", letterSpacing = 0.04)
{
    GaugeComponents.appendText(buf, typeface, text, originX, centerY, capHeightPx, inkTint, align, letterSpacing);
}

function appendLocalSettingRow(buf, hitRegions, typeface, theme, centerX, centerY, widthPx, titleText, detailText, command, switchEngaged, switchPresent, switchCommand, accentTint)
{
    appendLocalPanel(
        buf, centerX, centerY, widthPx, 58.0, 14.0,
        theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.10, 0.105, 0.122, 0.96],
        theme.borderHairline);
    GraphicalInterfaceWidgets.registerInteractiveZone(hitRegions, command, centerX - widthPx * 0.16, centerY, widthPx * 0.62, 58.0);
    appendLocalText(buf, typeface, centerX - widthPx * 0.5 + 18.0, centerY - 9.0, 12.0, titleText, theme.textPrimary);
    if (detailText && detailText.length > 0)
    {
        appendLocalText(buf, typeface, centerX - widthPx * 0.5 + 18.0, centerY + 12.0, 9.4, detailText, theme.textMuted);
    }
    if (switchPresent)
    {
        GraphicalInterfaceWidgets.appendToggleSwitch(buf, hitRegions, switchCommand, {
            centerX: centerX + widthPx * 0.5 - 34.0, centerY,
            engagedActive: switchEngaged, hoveredFocus: false,
        });
    }
    else
    {
        appendLocalText(buf, typeface, centerX + widthPx * 0.5 - 16.0, centerY, 12.0, detailText, accentTint, "right");
    }
}

export function queryThemeScheme(themeMode, nightAmberActive)
{
    let scheme;
    if (themeMode === 2)
    {
        scheme = {
            backdropTint: [0.933, 0.933, 0.945, 1.0], surfacePrimary: [0.988, 0.988, 0.994, 0.98],
            surfaceElevated: [0.942, 0.946, 0.962, 0.98], surfaceSubtle: [0.886, 0.892, 0.914, 0.98],
            borderHairline: [0.050, 0.055, 0.075, 0.09], textPrimary: [0.078, 0.082, 0.098, 1.0],
            textSecondary: [0.370, 0.390, 0.435, 1.0], textMuted: [0.530, 0.550, 0.595, 1.0],
            contrastFill: [0.086, 0.090, 0.106, 1.0], contrastInk: [0.985, 0.988, 0.996, 1.0],
            lightAppearance: true,
        };
    }
    else if (themeMode === 1)
    {
        scheme = {
            backdropTint: [0.004, 0.004, 0.006, 1.0], surfacePrimary: [0.047, 0.049, 0.057, 0.98],
            surfaceElevated: [0.086, 0.090, 0.104, 0.98], surfaceSubtle: [0.125, 0.130, 0.150, 0.98],
            borderHairline: [1.0, 1.0, 1.0, 0.085], textPrimary: [0.960, 0.966, 0.980, 1.0],
            textSecondary: [0.585, 0.605, 0.650, 1.0], textMuted: [0.395, 0.412, 0.452, 1.0],
            contrastFill: [0.945, 0.952, 0.968, 1.0], contrastInk: [0.065, 0.070, 0.082, 1.0],
            lightAppearance: false,
        };
    }
    else
    {
        scheme = {
            backdropTint: [0.051, 0.051, 0.059, 1.0], surfacePrimary: [0.078, 0.082, 0.094, 0.98],
            surfaceElevated: [0.114, 0.118, 0.137, 0.98], surfaceSubtle: [0.155, 0.162, 0.186, 0.98],
            borderHairline: [1.0, 1.0, 1.0, 0.072], textPrimary: [0.955, 0.962, 0.978, 1.0],
            textSecondary: [0.585, 0.605, 0.650, 1.0], textMuted: [0.405, 0.422, 0.462, 1.0],
            contrastFill: [0.945, 0.952, 0.968, 1.0], contrastInk: [0.065, 0.070, 0.082, 1.0],
            lightAppearance: false,
        };
    }

    scheme.accentPrimary   = [0.243, 0.569, 1.000, 1.0];
    scheme.accentSecondary = [0.549, 0.737, 1.000, 1.0];
    scheme.positiveTint    = [0.239, 0.863, 0.518, 1.0];
    scheme.warningTint     = [1.000, 0.824, 0.247, 1.0];
    scheme.criticalTint    = [1.000, 0.231, 0.306, 1.0];

    if (nightAmberActive)
    {
        scheme.backdropTint[2]    *= 0.82;
        scheme.surfacePrimary[2]  *= 0.84;
        scheme.surfaceElevated[2] *= 0.86;
        scheme.textPrimary[2]     *= 0.86;
    }
    return scheme;
}

// 7x2 All-Apps grid - row-major: index 0 = Paint (col 0, row 0), index 7 = Lighting (col 0, row 1) per launcher row layout.
const kDrawerApplications = [
    { caption: "Paint",      iconKind: FrontierAppIconKind.Paint,      launchCommand: HmiCommand.LaunchCarCustomizerApp },
    { caption: "Tune",       iconKind: FrontierAppIconKind.Tune,       launchCommand: HmiCommand.SelectPageDynamics },
    { caption: "Cockpit",    iconKind: FrontierAppIconKind.Cockpit,    launchCommand: HmiCommand.LaunchCockpitClusterApp },
    { caption: "Energy",     iconKind: FrontierAppIconKind.Energy,     launchCommand: HmiCommand.LaunchEnergyPowertrainApp },
    { caption: "Connect",    iconKind: FrontierAppIconKind.Connect,    launchCommand: HmiCommand.SelectPageNavigation },
    { caption: "Wallet",     iconKind: FrontierAppIconKind.Wallet,     launchCommand: HmiCommand.LaunchWalletFinanceApp },
    { caption: "Exchange",   iconKind: FrontierAppIconKind.Exchange,   launchCommand: HmiCommand.LaunchEditorialFeedApp },
    { caption: "Lighting",   iconKind: FrontierAppIconKind.Lighting,   launchCommand: HmiCommand.SelectPageClimate },
    { caption: "Telemetry",  iconKind: FrontierAppIconKind.Telemetry,  launchCommand: HmiCommand.SelectPageCamera },
    { caption: "Team Radio", iconKind: FrontierAppIconKind.TeamRadio,  launchCommand: HmiCommand.TogglePushToTalk },
    { caption: "Gallery",    iconKind: FrontierAppIconKind.Gallery,    launchCommand: HmiCommand.LaunchStorageFilesApp },
    { caption: "Market",     iconKind: FrontierAppIconKind.Marketplace,launchCommand: HmiCommand.LaunchApplicationMarket },
    { caption: "Settings",   iconKind: FrontierAppIconKind.Settings,   launchCommand: HmiCommand.LaunchAppearanceApp },
    { caption: "Messages",   iconKind: FrontierAppIconKind.Messages,   launchCommand: HmiCommand.LaunchMessagingApp },
];

const kMarketplaceSlots = [
    { title: "Neon Drift Turbo",    publisher: "Apex Studios",   sizeTag: "1.2 GB", priceTag: "Free"     },
    { title: "Tidal Lossless HiFi", publisher: "Tidal Labs",     sizeTag: "84 MB",  priceTag: "$9.99/mo" },
    { title: "Aero Weave Paint",    publisher: "Frontier Labs",  sizeTag: "210 MB", priceTag: "$4.99"    },
    { title: "Convoy Crew Chat",    publisher: "Sector Nine",    sizeTag: "66 MB",  priceTag: "Free"     },
    { title: "Pipa Lumina Runner",  publisher: "Rayman Forge",   sizeTag: "340 MB", priceTag: "$2.99"    },
    { title: "Hyper Warp Tunnel",   publisher: "Warp Foundry",   sizeTag: "188 MB", priceTag: "$1.99"    },
];

const kPaintSwatches = [
    [0.847, 0.867, 0.890, 1.0], // 0  Glacier White
    [0.106, 0.114, 0.129, 1.0], // 1  Obsidian
    [0.243, 0.569, 1.000, 1.0], // 2  Cobalt
    [0.239, 0.863, 0.518, 1.0], // 3  Emerald
    [1.000, 0.824, 0.247, 1.0], // 4  Solar Amber
    [1.000, 0.231, 0.306, 1.0], // 5  Crimson
    [0.612, 0.361, 0.925, 1.0], // 6  Ultraviolet
    [0.055, 0.651, 0.910, 1.0], // 7  Electric Cyan
    [0.549, 0.361, 0.220, 1.0], // 8  Bronze Spice
    [0.557, 0.576, 0.604, 1.0], // 9  Titanium
];

const kMessengerThreads = [
    { name: "Apex Convoy Crew",    preview: "Sector 2 clear, apex line open",    timeTag: "10:12" },
    { name: "Mara Voss",           preview: "Suspension map uploaded - check it", timeTag: "10:04" },
    { name: "Pit Wall",            preview: "Box call in 3 laps, fuel verified",  timeTag: "09:58" },
    { name: "Alamos Apartment",    preview: "Door code is 4471, see you soon",    timeTag: "09:41" },
    { name: "Weekend Touge",       preview: "Meet at the ridge lot at dawn",     timeTag: "09:12" },
    { name: "Niko & Rae",          preview: "Brake pads arrived, torque to 140",  timeTag: "08:47" },
    { name: "Grid Life Weekly",    preview: "Issue 42: aero weave deep dive",     timeTag: "08:20" },
    { name: "Charging Collective", preview: "Ultra 800V bay 3 is finally open",   timeTag: "Yesterday" },
    { name: "Sim Lab",             preview: "New tyre model drops on Thursday",   timeTag: "Yesterday" },
    { name: "Aurum Concierge",     preview: "Your Iridium card ships Monday",     timeTag: "Mon" },
    { name: "Crew Chief Okafor",   preview: "Telemetry looks clean, send laps",   timeTag: "Mon" },
    { name: "Lumina Fan Club",     preview: "Pipa speedrun record broken again",  timeTag: "Sun" },
];

const kQuickReplyLines = [
    "On my way",
    "Copy that",
    "Sending telemetry now",
    "10-4, hold position",
];

const kEditorialArticles = [
    {
        categoryTag:    "Powertrain",
        readTimeTag:    "4 min read  |  Nov 30",
        headlineText:   "Inside the 800V Silicon-Carbide Twin Inverter",
        shortListTitle: "800V Silicon-Carbide Inverter",
        summaryLine0:   "Dual-sided sintered silver cooling cuts switching losses by 38%",
        summaryLine1:   "under track load while enabling 350 kW peak DC fast charging.",
        summaryLine2:   "Torque vectoring updates every 1.2 ms across all four wheels.",
        extendedLine0:  "Hairpin copper stators and oil-immersed rotor sleeves sustain peak",
        extendedLine1:  "thermal output across twelve consecutive grand-prix laps without",
        extendedLine2:  "derating cabin climate capacity or regenerative braking.",
        baseLikeCount:  248,
    },
    {
        categoryTag:    "Aerodynamics",
        readTimeTag:    "5 min read  |  Nov 30",
        headlineText:   "Active Ground-Effect Diffuser & Venturi Tunnels",
        shortListTitle: "Active Venturi Ground-Effect",
        summaryLine0:   "Underbody strakes pair with a twin-actuator wing to balance 420 kg",
        summaryLine1:   "of downforce without penalizing highway grand-touring efficiency.",
        summaryLine2:   "In cruise mode, motorized gill louvers seal flush in 180 ms.",
        extendedLine0:  "Under threshold braking above 140 km/h, the rear wing pitches to",
        extendedLine1:  "34 degrees as an airbrake that shifts aero balance four percent",
        extendedLine2:  "rearward to stabilize high-speed corner entry.",
        baseLikeCount:  319,
    },
    {
        categoryTag:    "Acoustics",
        readTimeTag:    "3 min read  |  Nov 29",
        headlineText:   "Spatial 24-Channel Beryllium Cabin Soundstage",
        shortListTitle: "24-Channel Beryllium Audio",
        summaryLine0:   "Headrest near-field transducers isolate navigation prompts solely",
        summaryLine1:   "to the driver seat while passengers enjoy 24-bit studio masters.",
        summaryLine2:   "Road accelerometers cancel tyre cavity noise by 18 dB on tarmac.",
        extendedLine0:  "Wavefront synthesis reconstructs concert hall reflections matched",
        extendedLine1:  "to the exact seating recline angle chosen in Car Settings.",
        extendedLine2:  "Zero phase smear is maintained across all cabin seats.",
        baseLikeCount:  194,
    },
    {
        categoryTag:    "Graphics",
        readTimeTag:    "6 min read  |  Nov 28",
        headlineText:   "Zero-Readback GPU Slang Cockpit Rendering",
        shortListTitle: "GPU Slang Cockpit Renderer",
        summaryLine0:   "Every dial, Material surface, Bezier route, and TrueType glyph draws",
        summaryLine1:   "from a compact 96-byte instanced SDF stream in under 20 microseconds.",
        summaryLine2:   "Analytic anti-aliasing keeps typography sharp at any viewing angle.",
        extendedLine0:  "All four cockpit displays share one unified C++20 and Slang pipeline,",
        extendedLine1:  "eliminating off-screen texture bloat while keeping instant touch",
        extendedLine2:  "response across 3D cockpit and HiDPI tablet views.",
        baseLikeCount:  412,
    },
];

const kMarketPackages = [
    { titleText: "Track Chrono Pro",     developerText: "Frontier Motorsport", ratingSizeText: "4.9     |  48 MB", categoryGroup: 1, iconMotif: ApplicationIconMotif.ChronoGauge },
    { titleText: "Aero Telemetry Pro",   developerText: "Frontier Dynamics",   ratingSizeText: "4.8     |  64 MB", categoryGroup: 2, iconMotif: ApplicationIconMotif.VehicleSliders },
    { titleText: "Alpine Weather Radar", developerText: "MeteoSwiss Labs",     ratingSizeText: "4.7     |  39 MB", categoryGroup: 1, iconMotif: ApplicationIconMotif.WeatherSunCloud },
    { titleText: "Thermal Cabin Lab",    developerText: "Climate Systems",     ratingSizeText: "4.9     |  42 MB", categoryGroup: 2, iconMotif: ApplicationIconMotif.ClimateBreeze },
    { titleText: "PlugShare Route EV",   developerText: "Recargo Network",     ratingSizeText: "4.8     |  51 MB", categoryGroup: 1, iconMotif: ApplicationIconMotif.ChargingBolt },
    { titleText: "V2X Hazard Shield",    developerText: "Autotalks Safety",    ratingSizeText: "4.9     |  34 MB", categoryGroup: 1, iconMotif: ApplicationIconMotif.RadarShield },
];

function nextLcgSeed(seed)
{
    return (Math.imul(seed >>> 0, 1664525) + 1013904223) >>> 0;
}

function appendRowSettingContainer(buf, typeface, cx, cy, widthPx, heightPx, titleText, subtitleText)
{
    GraphicalInterfaceWidgets.appendSurfaceContainer(buf, {
        centerX: cx, centerY: cy, widthPx, heightPx,
        cornerRadiusPx: 18.0,
        primaryTint: [0.075, 0.078, 0.085, 0.98],
        secondaryTint: [1.0, 1.0, 1.0, 0.055],
        elevatedShadow: false,
    });

    const leftTextX = cx - 0.5 * widthPx + 20.0;
    if (subtitleText)
    {
        GaugeComponents.appendText(buf, typeface, titleText, leftTextX, cy - 8.5, 11.2, [0.94, 0.95, 0.98, 0.98], "left", 0.04);
        GaugeComponents.appendText(buf, typeface, subtitleText, leftTextX, cy + 9.5, 9.2, [0.54, 0.56, 0.62, 0.90], "left", 0.04);
    }
    else
    {
        GaugeComponents.appendText(buf, typeface, titleText, leftTextX, cy, 11.2, [0.94, 0.95, 0.98, 0.98], "left", 0.04);
    }
}

function navigateToPage(config, nextPage)
{
    if (!Array.isArray(config.navigationBackStack))
        config.navigationBackStack = [];
    if (nextPage !== HmiPageId.AppLauncherHome)
        config.launcherAllAppsOpen = false;
    if (config.activePage !== nextPage)
    {
        if (nextPage === HmiPageId.AppLauncherHome)
        {
            config.navigationBackStack.length = 0;
        }
        else if (config.activePage !== HmiPageId.RecentAppsOverview)
        {
            config.navigationBackStack.push(config.activePage);
            if (config.navigationBackStack.length > 12)
                config.navigationBackStack.shift();
        }
        config.activePage = nextPage;
    }
}

export class CenterConsoleHmiEncoder
{
    static WidthPx          = 1280;
    static HeightPx         = 720;
    static WaveformSamples  = 64;
    static WaveformChannels = 4;

    constructor()
    {
        this.waveformRgba8 = new Uint8Array(64 * 4 * 4);
        for (let i = 0; i < 64 * 4; i++)
        {
            this.waveformRgba8[i * 4]     = 128;
            this.waveformRgba8[i * 4 + 1] = 128;
            this.waveformRgba8[i * 4 + 2] = 128;
            this.waveformRgba8[i * 4 + 3] = 255;
        }
        this.sampleAccumSec   = 0.0;
        this.hitRegions       = [];
        this.arcadeLaneSpring = new SpringDamperSolver(26.0, 0.88, 1.0);
    }

    static ensureAppConfigDefaults(config)
    {
        if (config.clusterTheme === undefined)               config.clusterTheme = 2;
        if (config.activePage === undefined)                 config.activePage = HmiPageId.AppLauncherHome;
        if (config.driveProfile === undefined)               config.driveProfile = 1;
        if (config.widgetLayout === undefined)               config.widgetLayout = 2;
        if (config.driverCabinCelsius === undefined)         config.driverCabinCelsius = 20.5;
        if (config.passengerCabinCelsius === undefined)      config.passengerCabinCelsius = 21.5;
        if (config.blowerFanLevel === undefined)             config.blowerFanLevel = 3;
        if (config.driverSeatHeatLevel === undefined)        config.driverSeatHeatLevel = 1;
        if (config.passengerSeatHeatLevel === undefined)     config.passengerSeatHeatLevel = 0;
        if (config.windshieldHudEnabled === undefined)       config.windshieldHudEnabled = true;
        if (config.stabilityControlEnabled === undefined)    config.stabilityControlEnabled = true;
        if (config.tractionControlEnabled === undefined)     config.tractionControlEnabled = true;
        if (config.activeAeroEnabled === undefined)          config.activeAeroEnabled = true;
        if (config.mediaPlaying === undefined)               config.mediaPlaying = true;
        if (config.mediaTrackIndex === undefined)            config.mediaTrackIndex = 0;
        if (config.mediaTrackProgress01 === undefined)       config.mediaTrackProgress01 = 0.38;
        if (config.cabinBalanceX === undefined)              config.cabinBalanceX = 0.0;
        if (config.cabinFadeY === undefined)                 config.cabinFadeY = -0.08;
        if (config.navigationZoom === undefined)             config.navigationZoom = 1.0;
        if (config.cameraSource === undefined)               config.cameraSource = 1;
        if (config.hoveredCommand === undefined)             config.hoveredCommand = HmiCommand.None;
        if (config.launcherAllAppsOpen === undefined)        config.launcherAllAppsOpen = false;
        if (config.vehicleStudioYawRad === undefined)        config.vehicleStudioYawRad = 0.0;
        if (config.vehicleStudioPitchRad === undefined)      config.vehicleStudioPitchRad = 0.0;

        if (config.frontierThemeMode === undefined)          config.frontierThemeMode = 0;       // [0=Graphite, 1=Black OLED, 2=Light Day]
        if (config.controlShadeVisible === undefined)        config.controlShadeVisible = false; // Pull-down full-screen Control Centre
        if (config.lockOverlayEngaged === undefined)         config.lockOverlayEngaged = false;  // FrontierOS Lock Screen overlay
        if (config.welcomeBannerVisible === undefined)       config.welcomeBannerVisible = true; // Top heads-up notification banner
        if (config.nightAmberTintActive === undefined)       config.nightAmberTintActive = false;// Warm night glare reduction
        if (config.ecoPowerModeActive === undefined)         config.ecoPowerModeActive = false;  // Reduced background power mode
        if (config.carHomeWallpaperActive === undefined)     config.carHomeWallpaperActive = false; // 3D ControlVehicle behind Home clock
        if (config.cloudSyncEnabled === undefined)           config.cloudSyncEnabled = true;     // Cloud profile sync enabled
        if (config.doNotDisturbActive === undefined)         config.doNotDisturbActive = false;  // Silences heads-up notifications
        if (config.pushToTalkTransmitting === undefined)     config.pushToTalkTransmitting = false; // Live Team Radio transmit active
        if (config.masterVolumePercent === undefined)        config.masterVolumePercent = 70;    // [0..100] NavBar right volume readout
        if (config.screenBrightnessPercent === undefined)    config.screenBrightnessPercent = 100; // [30..100] Display backlight percent
        if (config.onlineServerSelection === undefined)      config.onlineServerSelection = 0;   // [0=SignedOut, 1=EOS, 2=Photon, 3=GameLift, 4=Dedicated]
        if (config.onlineLobbyReadyActive === undefined)     config.onlineLobbyReadyActive = false;
        if (config.tuneActiveTab === undefined)              config.tuneActiveTab = 0;           // [0=Overview..7=Engine]
        if (config.tuneSeeThroughActive === undefined)       config.tuneSeeThroughActive = false;// Solid vs X-ray See-through 3D vehicle
        if (config.lightingInteriorTab === undefined)        config.lightingInteriorTab = false;// Exterior vs Interior lighting tab
        if (config.lightingZoneIndex === undefined)          config.lightingZoneIndex = 0;      // [0=Headlights..6=Puddle]
        if (config.lightingZoneEnableMask === undefined)     config.lightingZoneEnableMask = 0x47; // 4 of 7 zones active by default
        if (config.lightingSceneIndex === undefined)         config.lightingSceneIndex = 0;     // [0=Night drive..5=Welcome]
        if (config.lightingColorKelvin === undefined)        config.lightingColorKelvin = 5600; // [3000..7500 K]
        if (config.vehicleCameraAnglePreset === undefined)   config.vehicleCameraAnglePreset = 0; // [0=3/4, 1=Side, 2=Front, 3=Rear, 4=Top]
        if (config.paintSkinIndex === undefined)             config.paintSkinIndex = 6;      // [0=Mirage..6=Glacier]
        if (config.paintZoneIndex === undefined)             config.paintZoneIndex = 0;     // [0=Body, 1=Roof, 2=Aero, 3=Rims, 4=Calipers, 5=Tint]
        if (config.paintSwatchIndex === undefined)           config.paintSwatchIndex = 0;   // [0..9] Active swatch circle
        if (config.paintNightPreviewActive === undefined)    config.paintNightPreviewActive = false; // Composite vs Night backdrop in Paint
        if (config.paintBodyRed === undefined)               config.paintBodyRed = 0.847;   // [#D8DDE3 Glacier default]
        if (config.paintBodyGreen === undefined)             config.paintBodyGreen = 0.867;
        if (config.paintBodyBlue === undefined)              config.paintBodyBlue = 0.890;
        if (config.exchangeSectionTab === undefined)          config.exchangeSectionTab = 0;    // [0=Swap, 1=Send, 2=Buy, 3=Convert]
        if (config.exchangeSellCoinIndex === undefined)       config.exchangeSellCoinIndex = 0; // [0=EPC, 1=PGM, 2=PXL, 3=GRD, 4=VLT]
        if (config.exchangeBuyCoinIndex === undefined)        config.exchangeBuyCoinIndex = 1;  // [1=PGM]
        if (config.exchangeInputQuantity === undefined)       config.exchangeInputQuantity = 0.0;
        if (config.settingsPageIndex === undefined)           config.settingsPageIndex = 1;    // [0=Connection, 1=Display, 2=Wallpaper..]
        if (config.walletSectionTab === undefined)            config.walletSectionTab = 0;     // [0=Wallet, 1=Cards, 2=History]
        if (config.walletTierSelection === undefined)         config.walletTierSelection = 0;  // [0=Carbon, 1=Titanium, 2=Aurum, 3=Iridium]
        if (config.walletBalanceDollars === undefined)        config.walletBalanceDollars = 0.0;
        if (config.walletEpicCoinBalance === undefined)       config.walletEpicCoinBalance = 40000;
        if (config.walletPigmentBalance === undefined)        config.walletPigmentBalance = 1250;
        if (config.walletVoltCoinBalance === undefined)       config.walletVoltCoinBalance = 860.0;
        if (config.cockpitPreviewMode === undefined)          config.cockpitPreviewMode = 1;    // [0=Live, 1=Sweep, 2=Idle]
        if (config.energyPowertrainMode === undefined)        config.energyPowertrainMode = 3;  // [0=Gas, 1=Diesel, 2=Hybrid, 3=Electric]
        if (config.energyChargerSelection === undefined)      config.energyChargerSelection = 2;// [0=Home, 1=Public AC, 2=DC fast 150kW, 3=Ultra 800V]
        if (config.energyTargetChargePct === undefined)       config.energyTargetChargePct = 90;// [50..100 %]
        if (config.energyChargingSessionActive === undefined) config.energyChargingSessionActive = false;

        if (config.customizerSection === undefined)          config.customizerSection = 0; // 0=Lights, 1=Suspension, 2=Seating
        if (config.headlampMode === undefined)               config.headlampMode = 2;      // 0=Off, 1=Low, 2=Matrix, 3=Laser
        if (config.daytimeSignatureAmber === undefined)      config.daytimeSignatureAmber = false;
        if (config.welcomeLightCarpetActive === undefined)   config.welcomeLightCarpetActive = true;
        if (config.cabinAmbientColorIndex === undefined)     config.cabinAmbientColorIndex = 0;
        if (config.rideHeightPreset === undefined)           config.rideHeightPreset = 1;  // 0=-25mm, 1=0mm, 2=+45mm
        if (config.rideHeightMillimeters === undefined)      config.rideHeightMillimeters = 0.0;
        if (config.suspensionBounceDemoActive === undefined) config.suspensionBounceDemoActive = false;
        if (config.suspensionHeaveMeters === undefined)      config.suspensionHeaveMeters = 0.0;
        if (config.suspensionPitchRad === undefined)         config.suspensionPitchRad = 0.0;
        if (config.suspensionBouncePhaseRad === undefined)   config.suspensionBouncePhaseRad = 0.0;
        if (config.suspensionStiffness01 === undefined)      config.suspensionStiffness01 = 0.62;
        if (config.antiRollFirmActive === undefined)         config.antiRollFirmActive = true;
        if (config.mediaShuffleEnabled === undefined)        config.mediaShuffleEnabled = true;
        if (config.mediaMuted === undefined)                 config.mediaMuted = false;
        if (config.mediaRepeatEnabled === undefined)         config.mediaRepeatEnabled = false;
        if (config.seatingPreset === undefined)              config.seatingPreset = 0;     // 0=Sport, 1=Lounge, 2=Cargo, 3=Camp
        if (config.seatReclineDegrees === undefined)         config.seatReclineDegrees = 22.0;
        if (config.seatSlideNormalized === undefined)        config.seatSlideNormalized = 0.50;
        if (config.seatMassageMode === undefined)            config.seatMassageMode = 1;
        if (config.feedArticleIndex === undefined)           config.feedArticleIndex = 0;
        if (config.feedReaderExpanded === undefined)         config.feedReaderExpanded = false;
        if (config.feedLikedMask === undefined)              config.feedLikedMask = 0x02;
        if (config.feedSavedMask === undefined)              config.feedSavedMask = 0x01;
        if (config.marketCategoryIndex === undefined)        config.marketCategoryIndex = 0;
        if (config.marketInstalledMask === undefined)        config.marketInstalledMask = 0x05;
        if (config.marketDownloadingSlot === undefined)      config.marketDownloadingSlot = -1;
        if (config.marketDownloadProgress01 === undefined)   config.marketDownloadProgress01 = 0.0;
        if (config.arcadeSelectedGame === undefined)         config.arcadeSelectedGame = 0; // 0=HighwayOutrun, 1=TougeDriftArena, 2=ParktronicSlalom
        if (config.arcadePlayerLane === undefined)           config.arcadePlayerLane = 1;
        if (config.arcadeLateralMeters === undefined)        config.arcadeLateralMeters = 0.0;
        if (config.arcadeSteerAnalog === undefined)          config.arcadeSteerAnalog = 0.0;
        if (config.arcadeShieldCount === undefined)          config.arcadeShieldCount = 3;
        if (config.arcadeRoundOver === undefined)            config.arcadeRoundOver = false;
        if (config.arcadeScorePoints === undefined)          config.arcadeScorePoints = 0;
        if (config.arcadeHighScorePoints === undefined)      config.arcadeHighScorePoints = 1280;
        if (config.arcadeComboMultiplier === undefined)      config.arcadeComboMultiplier = 1;
        if (config.arcadeComboTimerSec === undefined)        config.arcadeComboTimerSec = 0.0;
        if (config.arcadeNearMissFlashSec === undefined)     config.arcadeNearMissFlashSec = 0.0;
        if (config.arcadeHitCooldownSec === undefined)       config.arcadeHitCooldownSec = 0.0;
        if (config.arcadeRoadScrollPhase === undefined)      config.arcadeRoadScrollPhase = 0.0;
        if (config.arcadeBoostRemainingSec === undefined)    config.arcadeBoostRemainingSec = 0.0;
        if (config.arcadeRandomSeed === undefined)           config.arcadeRandomSeed = 0xA341316C;
        if (!Array.isArray(config.arcadeObstacleLane))       config.arcadeObstacleLane = [0, 2, 1];
        if (!Array.isArray(config.arcadeObstacleProgress))   config.arcadeObstacleProgress = [0.12, 0.46, 0.78];
        if (config.arcadeEnergyOrbLane === undefined)        config.arcadeEnergyOrbLane = 1;
        if (config.arcadeEnergyOrbProgress === undefined)    config.arcadeEnergyOrbProgress = 0.62;
        if (config.arcadeDriftPosX === undefined)            config.arcadeDriftPosX = 0.0;
        if (config.arcadeDriftPosY === undefined)            config.arcadeDriftPosY = -10.6;
        if (config.arcadeDriftVelX === undefined)            config.arcadeDriftVelX = 11.5;
        if (config.arcadeDriftVelY === undefined)            config.arcadeDriftVelY = 0.0;
        if (config.arcadeDriftHeadingRad === undefined)      config.arcadeDriftHeadingRad = 0.48;
        if (config.arcadeDriftSlipDeg === undefined)         config.arcadeDriftSlipDeg = 27.5;
        if (config.arcadeDriftTargetZone === undefined)      config.arcadeDriftTargetZone = 0;
        if (config.arcadeSlalomPosX === undefined)           config.arcadeSlalomPosX = -13.0;
        if (config.arcadeSlalomPosY === undefined)           config.arcadeSlalomPosY = -2.4;
        if (config.arcadeSlalomHeadingRad === undefined)     config.arcadeSlalomHeadingRad = 0.0;
        if (config.arcadeSlalomSpeedMps === undefined)       config.arcadeSlalomSpeedMps = 5.4;
        if (config.arcadeSlalomReverseGear === undefined)    config.arcadeSlalomReverseGear = false;
        if (config.arcadeSlalomStageIndex === undefined)     config.arcadeSlalomStageIndex = 0;
        if (config.arcadeSlalomFrontProx01 === undefined)    config.arcadeSlalomFrontProx01 = 0.25;
        if (config.arcadeSlalomRearProx01 === undefined)     config.arcadeSlalomRearProx01 = 0.18;
        if (config.arcadeLuminaScrollX === undefined)        config.arcadeLuminaScrollX = 2.2;
        if (config.arcadeLuminaPlayerZ === undefined)        config.arcadeLuminaPlayerZ = 1.4;
        if (config.arcadeLuminaVelZ === undefined)           config.arcadeLuminaVelZ = 0.0;
        if (config.arcadeLuminaSpeedX === undefined)         config.arcadeLuminaSpeedX = 6.4;
        if (config.arcadeLuminaGrounded === undefined)       config.arcadeLuminaGrounded = true;
        if (config.arcadeLuminaGliding === undefined)        config.arcadeLuminaGliding = false;
        if (config.arcadeLuminaDashSec === undefined)        config.arcadeLuminaDashSec = 0.0;
        if (config.arcadeLuminaAnimPhase === undefined)      config.arcadeLuminaAnimPhase = 0.0;
        if (config.arcadeLuminaChimeMask === undefined)      config.arcadeLuminaChimeMask = 0;
        if (config.arcadeLuminaBeetleMask === undefined)     config.arcadeLuminaBeetleMask = 0;
        if (config.arcadeLuminaChimesTotal === undefined)    config.arcadeLuminaChimesTotal = 0;
        if (config.arcadeWarpAngleRad === undefined)         config.arcadeWarpAngleRad = 0.0;
        if (config.arcadeWarpVelRad === undefined)           config.arcadeWarpVelRad = 0.0;
        if (config.arcadeWarpDepth === undefined)            config.arcadeWarpDepth = 0.0;
        if (config.arcadeWarpPhaseSec === undefined)         config.arcadeWarpPhaseSec = 0.0;
        if (!Array.isArray(config.arcadeWarpRingZ))          config.arcadeWarpRingZ = [14.0, 26.0, 38.0, 50.0];
        if (!Array.isArray(config.arcadeWarpGapSector))      config.arcadeWarpGapSector = [0, 3, 6, 2];
        if (config.arcadePrismPaddleX === undefined)         config.arcadePrismPaddleX = 0.0;
        if (config.arcadePrismBallX === undefined)           config.arcadePrismBallX = 0.0;
        if (config.arcadePrismBallY === undefined)           config.arcadePrismBallY = -3.2;
        if (config.arcadePrismBallVx === undefined)          config.arcadePrismBallVx = 4.6;
        if (config.arcadePrismBallVy === undefined)          config.arcadePrismBallVy = 6.8;
        if (config.arcadePrismBrickMask === undefined)       config.arcadePrismBrickMask = 0x00FFFFFF;
        if (config.radioFrequencyMhz === undefined)          config.radioFrequencyMhz = 98.4;
        if (config.storageSelectedIndex === undefined)       config.storageSelectedIndex = 0;
        if (!Array.isArray(config.navigationBackStack))      config.navigationBackStack = [];
        if (config.messengerSelectedThread === undefined)    config.messengerSelectedThread = 3; // Default 3 = "Alamos Apartment"
        if (config.messengerLightTheme === undefined)        config.messengerLightTheme = false;
        if (config.messengerAccentTintIndex === undefined)   config.messengerAccentTintIndex = 0; // 0 = #0084FF Messenger Azure
        if (config.messengerEmojiIndex === undefined)        config.messengerEmojiIndex = 0;
        if (config.messengerSentMessageCount === undefined)  config.messengerSentMessageCount = 0;
        if (config.messengerPhotoPageOffset === undefined)   config.messengerPhotoPageOffset = 0;
        if (config.messengerVoiceCallActive === undefined)   config.messengerVoiceCallActive = false;
        if (config.messengerVideoCallActive === undefined)   config.messengerVideoCallActive = false;
        if (config.messengerCallTimerSec === undefined)      config.messengerCallTimerSec = 0.0;
        if (config.messengerDraftText === undefined)         config.messengerDraftText = "";
        if (config.messengerLastSentText === undefined)      config.messengerLastSentText = "";
        if (config.messengerChatScrollPx === undefined)      config.messengerChatScrollPx = 0.0;
        if (config.messengerChatMaxScrollPx === undefined)   config.messengerChatMaxScrollPx = 420.0;
        if (config.messengerThreadScrollPx === undefined)    config.messengerThreadScrollPx = 0.0;
        if (config.messengerThreadMaxScrollPx === undefined) config.messengerThreadMaxScrollPx = 220.0;
        if (!config.messengerExtraMessages)                  config.messengerExtraMessages = {};
    }

    static applyScrollDelta(u, v, deltaY, config)
    {
        CenterConsoleHmiEncoder.ensureAppConfigDefaults(config);
        if (config.activePage !== HmiPageId.MessagingChatApp) return false;
        const px = u * 1280.0;
        const py = v * 720.0;
        if (px >= 14.0 && px <= 286.0 && py >= 126.0 && py <= 596.0)
        {
            const maxT = Math.max(0.0, config.messengerThreadMaxScrollPx ?? 220.0);
            config.messengerThreadScrollPx = Math.max(0.0, Math.min(maxT, (config.messengerThreadScrollPx ?? 0.0) + deltaY));
            return true;
        }
        if (px > 286.0 && px <= 964.0 && py >= 124.0 && py <= 600.0)
        {
            // Scrolling UP (deltaY < 0) moves into older messages (increases chatScrollPx from bottom)
            const maxC = Math.max(0.0, config.messengerChatMaxScrollPx ?? 420.0);
            config.messengerChatScrollPx = Math.max(0.0, Math.min(maxC, (config.messengerChatScrollPx ?? 0.0) - deltaY));
            return true;
        }
        return false;
    }

    advanceWaveformSamples(reading)
    {
        const dt = Math.max(0.0, reading.deltaSeconds ?? (1.0 / 60.0));
        this.sampleAccumSec += dt;
        if (this.sampleAccumSec < (1.0 / 30.0)) return false;
        this.sampleAccumSec = 0.0;

        for (let row = 0; row < 4; row++)
        {
            for (let x = 0; x < 63; x++)
            {
                const dst = (row * 64 + x) * 4;
                const src = (row * 64 + x + 1) * 4;
                this.waveformRgba8[dst]     = this.waveformRgba8[src];
                this.waveformRgba8[dst + 1] = this.waveformRgba8[src + 1];
                this.waveformRgba8[dst + 2] = this.waveformRgba8[src + 2];
                this.waveformRgba8[dst + 3] = 255;
            }
        }

        const rpm01    = Math.max(0.0, Math.min(1.0, (reading.engineRpm ?? 0.0) / Math.max(1000.0, reading.maximumRpm ?? 8500.0)));
        const speed01  = Math.max(0.0, Math.min(1.0, (reading.speedKph ?? 0.0) / 280.0));
        const latG01   = Math.max(0.05, Math.min(0.95, 0.5 + 0.35 * (reading.lateralG ?? 0.0)));
        const thr01    = Math.max(0.0, Math.min(1.0, reading.throttle01 ?? 0.0));
        const ch = [
            Math.max(0.04, Math.min(0.96, 0.12 + 0.80 * rpm01)),
            Math.max(0.04, Math.min(0.96, 0.10 + 0.82 * speed01)),
            latG01,
            Math.max(0.04, Math.min(0.96, 0.10 + 0.82 * thr01)),
        ];
        for (let row = 0; row < 4; row++)
        {
            const q = Math.round(Math.max(0.0, Math.min(1.0, ch[row])) * 255.0);
            const dst = (row * 64 + 63) * 4;
            this.waveformRgba8[dst]     = q;
            this.waveformRgba8[dst + 1] = q;
            this.waveformRgba8[dst + 2] = q;
            this.waveformRgba8[dst + 3] = 255;
        }
        return true;
    }

    resolveTouch(normU, normV)
    {
        const px = Math.max(0.0, Math.min(1280.0, normU * 1280.0));
        const py = Math.max(0.0, Math.min(720.0, normV * 720.0));
        for (let i = this.hitRegions.length - 1; i >= 0; i--)
        {
            const r = this.hitRegions[i];
            if (px >= r.minX && px <= r.maxX && py >= r.minY && py <= r.maxY)
            {
                const localU = Math.max(0.0, Math.min(1.0, (px - r.minX) / Math.max(1.0, r.maxX - r.minX)));
                const localV = Math.max(0.0, Math.min(1.0, (py - r.minY) / Math.max(1.0, r.maxY - r.minY)));
                return { command: r.command, u: normU, v: normV, px, py, localU, localV };
            }
        }
        return { command: HmiCommand.None, u: normU, v: normV, px, py, localU: 0.5, localV: 0.5 };
    }

    static advanceApplicationTimeline(dt, config)
    {
        this.ensureAppConfigDefaults(config);
        const clampedDt = Math.max(0.0, Math.min(0.1, dt));

        if (config.mediaPlaying)
        {
            config.mediaTrackProgress01 += clampedDt * 0.012;
            if (config.mediaTrackProgress01 > 1.0)
            {
                config.mediaTrackProgress01 -= 1.0;
                config.mediaTrackIndex = (config.mediaTrackIndex + 1) % kAudioPlaylist.length;
            }
        }

        if (config.marketDownloadingSlot >= 0 && config.marketDownloadingSlot < 6)
        {
            config.marketDownloadProgress01 += clampedDt * 1.15;
            if (config.marketDownloadProgress01 >= 1.0)
            {
                config.marketInstalledMask |= (1 << config.marketDownloadingSlot);
                config.marketDownloadingSlot    = -1;
                config.marketDownloadProgress01 = 0.0;
            }
        }

        if (config.messengerVoiceCallActive || config.messengerVideoCallActive)
        {
            config.messengerCallTimerSec += clampedDt;
        }

        // Live Pneumatic Air Suspension Heave & Active Bounce Demonstration
        {
            const targetLiftM = (config.rideHeightMillimeters / 45.0) * 0.21;
            let goalHeaveM    = targetLiftM;
            if (config.suspensionBounceDemoActive)
            {
                config.suspensionBouncePhaseRad = (config.suspensionBouncePhaseRad + clampedDt * 3.8) % (Math.PI * 20.0);
                const ph = config.suspensionBouncePhaseRad;
                goalHeaveM += 0.145 * Math.sin(ph) + 0.032 * Math.sin(ph * 2.0);
                config.suspensionPitchRad = 0.028 * Math.cos(ph);
            }
            else
            {
                const diff = goalHeaveM - config.suspensionHeaveMeters;
                config.suspensionPitchRad = Math.max(-0.045, Math.min(0.045, diff * 0.22));
            }
            const blend = Math.min(1.0, clampedDt * 7.5);
            config.suspensionHeaveMeters += (goalHeaveM - config.suspensionHeaveMeters) * blend;
        }

        // Live 60-FPS 3-Game 3D ControlVehicle Motorsport Arcade Suite
        if (config.activePage === HmiPageId.ArcadeRacerApp && !config.arcadeRoundOver)
        {
            if (config.arcadeBoostRemainingSec > 0.0)
                config.arcadeBoostRemainingSec = Math.max(0.0, config.arcadeBoostRemainingSec - clampedDt);
            if (config.arcadeHitCooldownSec > 0.0)
                config.arcadeHitCooldownSec = Math.max(0.0, config.arcadeHitCooldownSec - clampedDt);
            if (config.arcadeNearMissFlashSec > 0.0)
                config.arcadeNearMissFlashSec = Math.max(0.0, config.arcadeNearMissFlashSec - clampedDt);
            if (config.arcadeComboTimerSec > 0.0)
            {
                config.arcadeComboTimerSec = Math.max(0.0, config.arcadeComboTimerSec - clampedDt);
                if (config.arcadeComboTimerSec <= 0.0) config.arcadeComboMultiplier = 1;
            }

            if (config.arcadeSelectedGame === 0)
            {
                // Game 0: Wangan Outrun GT (3D Highway Night Weaver + Near-Miss Slipstream!)
                const targetY = -(config.arcadePlayerLane - 1.0) * 3.35 + (config.arcadeSteerAnalog ?? 0.0) * -2.2;
                config.arcadeLateralMeters += (targetY - config.arcadeLateralMeters) * Math.min(1.0, clampedDt * 14.0);

                const boostActive = config.arcadeBoostRemainingSec > 0.0;
                const speedMul    = boostActive ? 1.85 : 1.0;
                const combo       = Math.max(1, config.arcadeComboMultiplier);
                config.arcadeRoadScrollPhase = (config.arcadeRoadScrollPhase + clampedDt * 2.1 * speedMul) % 1.0;
                config.arcadeScorePoints += Math.max(1, Math.round(clampedDt * 90.0 * speedMul * combo));
                if (config.arcadeScorePoints > config.arcadeHighScorePoints)
                    config.arcadeHighScorePoints = config.arcadeScorePoints;

                config.arcadeEnergyOrbProgress += clampedDt * 0.52 * speedMul;
                if (config.arcadeEnergyOrbProgress >= 0.82 && config.arcadeEnergyOrbProgress <= 0.96 &&
                    config.arcadeEnergyOrbLane === config.arcadePlayerLane)
                {
                    config.arcadeScorePoints += 200 * combo;
                    config.arcadeBoostRemainingSec = Math.min(3.0, config.arcadeBoostRemainingSec + 1.4);
                    if (config.arcadeScorePoints > config.arcadeHighScorePoints)
                        config.arcadeHighScorePoints = config.arcadeScorePoints;
                    config.arcadeEnergyOrbProgress = 1.25;
                }
                if (config.arcadeEnergyOrbProgress > 1.15)
                {
                    config.arcadeEnergyOrbProgress = -0.08;
                    config.arcadeRandomSeed = nextLcgSeed(config.arcadeRandomSeed);
                    config.arcadeEnergyOrbLane = (config.arcadeRandomSeed >>> 18) % 3;
                }

                for (let i = 0; i < 3; i++)
                {
                    const prevProg = config.arcadeObstacleProgress[i];
                    const laneRate = (0.46 + 0.07 * i) * speedMul;
                    config.arcadeObstacleProgress[i] += clampedDt * laneRate;
                    const prog = config.arcadeObstacleProgress[i];

                    if (prog >= 0.82 && prog <= 0.95 && config.arcadeHitCooldownSec <= 0.0)
                    {
                        const laneDiff = Math.abs(config.arcadeObstacleLane[i] - config.arcadePlayerLane);
                        if (laneDiff === 0)
                        {
                            if (boostActive)
                            {
                                config.arcadeScorePoints += 180 * combo;
                                config.arcadeObstacleProgress[i] = 1.22;
                            }
                            else
                            {
                                config.arcadeHitCooldownSec  = 0.85;
                                config.arcadeComboMultiplier = 1;
                                if (config.arcadeShieldCount > 0) config.arcadeShieldCount -= 1;
                                if (config.arcadeShieldCount === 0) config.arcadeRoundOver = true;
                            }
                        }
                        else if (laneDiff === 1 && prevProg < 0.88 && prog >= 0.88)
                        {
                            config.arcadeComboMultiplier = Math.min(8, config.arcadeComboMultiplier + 1);
                            config.arcadeComboTimerSec   = 3.8;
                            config.arcadeNearMissFlashSec = 0.75;
                            config.arcadeScorePoints += 250 * config.arcadeComboMultiplier;
                            if (config.arcadeScorePoints > config.arcadeHighScorePoints)
                                config.arcadeHighScorePoints = config.arcadeScorePoints;
                        }
                    }
                    if (config.arcadeObstacleProgress[i] > 1.12)
                    {
                        config.arcadeObstacleProgress[i] -= 1.18;
                        config.arcadeRandomSeed = nextLcgSeed(config.arcadeRandomSeed);
                        config.arcadeObstacleLane[i] = (config.arcadeRandomSeed >>> 16) % 3;
                    }
                }
            }
            else if (config.arcadeSelectedGame === 1)
            {
                // Game 1: Touge Drift Arena (Real 2D Slip-Angle Counter-Steer Powerslide + 4 Apex Clipping Zones!)
                config.arcadeRoadScrollPhase = (config.arcadeRoadScrollPhase + clampedDt * 1.4) % 1.0;
                const curRadius = Math.max(3.5, Math.hypot(config.arcadeDriftPosX, config.arcadeDriftPosY));
                const curTheta  = Math.atan2(config.arcadeDriftPosY, config.arcadeDriftPosX);
                const steerCmd  = (config.arcadePlayerLane - 1) + (config.arcadeSteerAnalog ?? 0.0);
                const targetR   = Math.max(6.8, Math.min(14.2, 10.6 + steerCmd * 2.8));
                const nextR     = curRadius + (targetR - curRadius) * Math.min(1.0, clampedDt * 4.5);
                const omega     = (config.arcadeBoostRemainingSec > 0.0) ? 1.48 : 1.08;
                const nextTheta = curTheta + clampedDt * omega;

                const nextX = nextR * Math.cos(nextTheta);
                const nextY = nextR * Math.sin(nextTheta);
                config.arcadeDriftVelX = (nextX - config.arcadeDriftPosX) / Math.max(clampedDt, 1.0e-3);
                config.arcadeDriftVelY = (nextY - config.arcadeDriftPosY) / Math.max(clampedDt, 1.0e-3);
                config.arcadeDriftPosX = nextX;
                config.arcadeDriftPosY = nextY;

                const velHeading = Math.atan2(config.arcadeDriftVelY, config.arcadeDriftVelX);
                const slipKick   = ((config.arcadeBoostRemainingSec > 0.0) ? 0.72 : 0.48) - steerCmd * 0.16;
                config.arcadeDriftHeadingRad = velHeading + slipKick;
                config.arcadeDriftSlipDeg    = Math.abs(slipKick) * (180.0 / Math.PI);

                const combo = Math.max(1, config.arcadeComboMultiplier);
                if (config.arcadeDriftSlipDeg > 14.0)
                    config.arcadeScorePoints += Math.max(1, Math.round(clampedDt * config.arcadeDriftSlipDeg * 3.4 * combo));

                const zoneAng = (config.arcadeDriftTargetZone % 4) * (0.5 * Math.PI);
                const zoneX   = 10.6 * Math.cos(zoneAng);
                const zoneY   = 10.6 * Math.sin(zoneAng);
                if (Math.hypot(nextX - zoneX, nextY - zoneY) < 3.4)
                {
                    config.arcadeDriftTargetZone  = (config.arcadeDriftTargetZone + 1) % 4;
                    config.arcadeComboMultiplier  = Math.min(8, config.arcadeComboMultiplier + 1);
                    config.arcadeComboTimerSec    = 4.5;
                    config.arcadeNearMissFlashSec = 0.80;
                    config.arcadeScorePoints     += 350 * config.arcadeComboMultiplier;
                }
                if (config.arcadeScorePoints > config.arcadeHighScorePoints)
                    config.arcadeHighScorePoints = config.arcadeScorePoints;
            }
            else if (config.arcadeSelectedGame === 2)
            {
                // Game 2: Parktronic Slalom & Target Bay Challenge (Live Ultrasonic Proximity!)
                const gearSign  = config.arcadeSlalomReverseGear ? -1.0 : 1.0;
                const targetSpd = gearSign * ((config.arcadeBoostRemainingSec > 0.0) ? 8.2 : 5.4);
                config.arcadeSlalomSpeedMps += (targetSpd - config.arcadeSlalomSpeedMps) * Math.min(1.0, clampedDt * 6.0);

                const steerNorm = -(config.arcadePlayerLane - 1) - (config.arcadeSteerAnalog ?? 0.0);
                config.arcadeSlalomHeadingRad += steerNorm * (config.arcadeSlalomSpeedMps * 0.14) * clampedDt;
                config.arcadeSlalomPosX       += Math.cos(config.arcadeSlalomHeadingRad) * config.arcadeSlalomSpeedMps * clampedDt;
                config.arcadeSlalomPosY       += Math.sin(config.arcadeSlalomHeadingRad) * config.arcadeSlalomSpeedMps * clampedDt;
                config.arcadeSlalomPosY        = Math.max(-6.2, Math.min(6.2, config.arcadeSlalomPosY));
                config.arcadeSlalomPosX        = Math.max(-15.0, Math.min(15.5, config.arcadeSlalomPosX));
                config.arcadeRoadScrollPhase   = (config.arcadeRoadScrollPhase + clampedDt * 0.9) % 1.0;

                const stageShift = (config.arcadeSlalomStageIndex % 3) * 0.85;
                const pylons = [
                    [-5.0,  2.1 - stageShift],
                    [ 1.2, -2.2 + stageShift],
                    [ 7.2,  1.9 - stageShift * 0.5],
                ];
                const ch = Math.cos(config.arcadeSlalomHeadingRad);
                const sh = Math.sin(config.arcadeSlalomHeadingRad);
                const fx = config.arcadeSlalomPosX + ch * 2.8, fy = config.arcadeSlalomPosY + sh * 2.8;
                const rx = config.arcadeSlalomPosX - ch * 2.8, ry = config.arcadeSlalomPosY - sh * 2.8;

                let minFront = 12.0, minRear = 12.0;
                for (const [px, py] of pylons)
                {
                    const df = Math.hypot(fx - px, fy - py);
                    const dr = Math.hypot(rx - px, ry - py);
                    minFront = Math.min(minFront, df);
                    minRear  = Math.min(minRear,  dr);
                    if (Math.min(df, dr) < 1.35 && config.arcadeHitCooldownSec <= 0.0)
                    {
                        config.arcadeHitCooldownSec  = 0.95;
                        config.arcadeComboMultiplier = 1;
                        if (config.arcadeShieldCount > 0) config.arcadeShieldCount -= 1;
                        if (config.arcadeShieldCount === 0) config.arcadeRoundOver = true;
                    }
                }
                config.arcadeSlalomFrontProx01 = Math.max(0.08, Math.min(1.0, 1.0 - (minFront - 1.4) / 6.5));
                config.arcadeSlalomRearProx01  = Math.max(0.08, Math.min(1.0, 1.0 - (minRear  - 1.4) / 6.5));

                if (Math.hypot(config.arcadeSlalomPosX - 12.8, config.arcadeSlalomPosY) < 2.8)
                {
                    config.arcadeComboMultiplier  = Math.min(8, config.arcadeComboMultiplier + 1);
                    config.arcadeComboTimerSec    = 6.0;
                    config.arcadeNearMissFlashSec = 1.0;
                    config.arcadeScorePoints     += 1000 * config.arcadeComboMultiplier;
                    if (config.arcadeScorePoints > config.arcadeHighScorePoints)
                        config.arcadeHighScorePoints = config.arcadeScorePoints;
                    config.arcadeSlalomStageIndex = (config.arcadeSlalomStageIndex + 1) % 3;
                    config.arcadeSlalomPosX       = -13.0;
                    config.arcadeSlalomPosY       = (config.arcadeSlalomStageIndex === 1) ? 2.6 : -2.6;
                    config.arcadeSlalomHeadingRad = 0.0;
                }
            }
            else if (config.arcadeSelectedGame === 3)
            {
                // Game 3: LUMINA SPRINTS 2.5D — Rayman-Origins-style 3D-in-2D platformer starring Pipa the Lantern-Sprite!
                if (config.arcadeLuminaDashSec > 0.0)
                    config.arcadeLuminaDashSec = Math.max(0.0, config.arcadeLuminaDashSec - clampedDt);

                const analogSpd = (config.arcadeSteerAnalog ?? 0.0) * 4.2;
                const laneSpd   = (config.arcadePlayerLane === 0) ? 4.4 : ((config.arcadePlayerLane === 2) ? 9.2 : 6.8);
                const dashBoost = (config.arcadeLuminaDashSec > 0.0) ? 6.5 : 0.0;
                const targetSpd = Math.max(2.6, laneSpd + analogSpd + dashBoost);
                config.arcadeLuminaSpeedX += (targetSpd - config.arcadeLuminaSpeedX) * Math.min(1.0, clampedDt * 7.5);

                const prevScroll = config.arcadeLuminaScrollX;
                config.arcadeLuminaScrollX   += config.arcadeLuminaSpeedX * clampedDt;
                config.arcadeLuminaAnimPhase += clampedDt * (config.arcadeLuminaSpeedX * 1.45);
                config.arcadeScorePoints     += Math.round(clampedDt * config.arcadeLuminaSpeedX * 4.0);

                const period = 48.0;
                if (Math.floor(prevScroll / period) !== Math.floor(config.arcadeLuminaScrollX / period))
                {
                    config.arcadeLuminaChimeMask  = 0;
                    config.arcadeLuminaBeetleMask = 0;
                }
                const localX = ((config.arcadeLuminaScrollX % period) + period) % period;

                const plats = [
                    [ 0.0, 10.6, 1.4],
                    [12.2, 20.2, 2.4],
                    [21.8, 28.8, 3.6],
                    [30.4, 39.2, 2.0],
                    [40.8, 47.4, 1.5],
                ];
                const grav  = (config.arcadeLuminaGliding && config.arcadeLuminaVelZ < 0.0) ? -5.8 : -28.0;
                const prevZ = config.arcadeLuminaPlayerZ;
                config.arcadeLuminaVelZ += grav * clampedDt;
                if (config.arcadeLuminaGliding && config.arcadeLuminaVelZ < -2.6) config.arcadeLuminaVelZ = -2.6;
                config.arcadeLuminaPlayerZ += config.arcadeLuminaVelZ * clampedDt;
                config.arcadeLuminaGrounded = false;

                for (const [x0, x1, pz] of plats)
                {
                    if (localX >= x0 - 0.35 && localX <= x1 + 0.35 && prevZ >= pz - 0.15 && config.arcadeLuminaPlayerZ <= pz + 0.05 && config.arcadeLuminaVelZ <= 0.0)
                    {
                        config.arcadeLuminaPlayerZ  = pz;
                        config.arcadeLuminaVelZ     = 0.0;
                        config.arcadeLuminaGrounded = true;
                        config.arcadeLuminaGliding  = false;
                    }
                }

                for (const [mx, mz] of [[18.6, 2.4], [37.8, 2.0]])
                {
                    if (Math.abs(localX - mx) < 1.05 && Math.abs(config.arcadeLuminaPlayerZ - mz) < 0.85 && config.arcadeLuminaVelZ <= 1.0)
                    {
                        config.arcadeLuminaVelZ         = 14.6;
                        config.arcadeLuminaGrounded     = false;
                        config.arcadeLuminaGliding      = false;
                        config.arcadeNearMissFlashSec   = 0.65;
                        config.arcadeScorePoints       += 150 * config.arcadeComboMultiplier;
                    }
                }

                const chimes = [
                    [ 4.0, 2.6], [ 6.0, 3.1], [ 8.0, 2.6],
                    [11.4, 4.2], [14.8, 3.6], [16.8, 4.0],
                    [20.8, 5.4], [25.0, 4.9], [29.6, 4.5],
                    [33.8, 3.2], [39.8, 4.8], [44.2, 2.8],
                ];
                const collectR = (config.arcadeLuminaDashSec > 0.0) ? 2.4 : 1.45;
                for (let ci = 0; ci < chimes.length; ci++)
                {
                    const bit = 1 << ci;
                    if ((config.arcadeLuminaChimeMask & bit) !== 0) continue;
                    if (Math.hypot(localX - chimes[ci][0], (config.arcadeLuminaPlayerZ + 0.75) - chimes[ci][1]) < collectR)
                    {
                        config.arcadeLuminaChimeMask   |= bit;
                        config.arcadeLuminaChimesTotal += 1;
                        config.arcadeComboMultiplier    = Math.min(8, config.arcadeComboMultiplier + 1);
                        config.arcadeComboTimerSec      = 4.2;
                        config.arcadeScorePoints       += 100 * config.arcadeComboMultiplier;
                    }
                }

                const beetles = [[7.6, 1.4], [15.8, 2.4], [34.6, 2.0]];
                for (let bi = 0; bi < beetles.length; bi++)
                {
                    const bit = 1 << bi;
                    if ((config.arcadeLuminaBeetleMask & bit) !== 0) continue;
                    const bx = beetles[bi][0] + Math.sin(config.arcadeLuminaAnimPhase * 0.45 + bi * 2.1) * 1.4;
                    const bz = beetles[bi][1] + 0.45;
                    if (Math.hypot(localX - bx, (config.arcadeLuminaPlayerZ + 0.65) - bz) < 1.25)
                    {
                        if (config.arcadeLuminaDashSec > 0.0 || config.arcadeLuminaVelZ < -1.5)
                        {
                            config.arcadeLuminaBeetleMask  |= bit;
                            config.arcadeLuminaVelZ         = Math.max(config.arcadeLuminaVelZ, 10.5);
                            config.arcadeNearMissFlashSec   = 0.80;
                            config.arcadeComboMultiplier    = Math.min(8, config.arcadeComboMultiplier + 1);
                            config.arcadeComboTimerSec      = 4.8;
                            config.arcadeScorePoints       += 300 * config.arcadeComboMultiplier;
                        }
                        else if (config.arcadeHitCooldownSec <= 0.0)
                        {
                            config.arcadeHitCooldownSec  = 1.15;
                            config.arcadeComboMultiplier = 1;
                            if (config.arcadeShieldCount > 0) config.arcadeShieldCount -= 1;
                            if (config.arcadeShieldCount === 0) config.arcadeRoundOver = true;
                        }
                    }
                }

                if (config.arcadeLuminaPlayerZ < -2.6)
                {
                    config.arcadeLuminaPlayerZ = 4.6;
                    config.arcadeLuminaVelZ    = 2.0;
                    config.arcadeLuminaGliding = true;
                    if (config.arcadeHitCooldownSec <= 0.0)
                    {
                        config.arcadeHitCooldownSec  = 1.2;
                        config.arcadeComboMultiplier = 1;
                        if (config.arcadeShieldCount > 0) config.arcadeShieldCount -= 1;
                        if (config.arcadeShieldCount === 0) config.arcadeRoundOver = true;
                    }
                }
                if (config.arcadeScorePoints > config.arcadeHighScorePoints)
                    config.arcadeHighScorePoints = config.arcadeScorePoints;
            }
            else if (config.arcadeSelectedGame === 4)
            {
                // Game 4: HYPER WARP TUBE — 3D Octagonal Neon Tunnel Runner
                if (config.arcadeWarpPhaseSec > 0.0)
                    config.arcadeWarpPhaseSec = Math.max(0.0, config.arcadeWarpPhaseSec - clampedDt);
                const targetVel = ((config.arcadePlayerLane - 1) + (config.arcadeSteerAnalog ?? 0.0) * 1.4) * 2.8;
                config.arcadeWarpVelRad   += (targetVel - config.arcadeWarpVelRad) * Math.min(1.0, clampedDt * 9.0);
                config.arcadeWarpAngleRad += config.arcadeWarpVelRad * clampedDt;
                const warpSpd = (config.arcadeWarpPhaseSec > 0.0) ? 38.0 : 23.0;
                config.arcadeWarpDepth    += warpSpd * clampedDt;
                config.arcadeScorePoints  += Math.round(clampedDt * warpSpd * 3.5 * config.arcadeComboMultiplier);

                const pi2 = Math.PI * 2.0;
                const normAng = ((config.arcadeWarpAngleRad % pi2) + pi2) % pi2;
                const playerSector = Math.floor((normAng / pi2) * 8.0) % 8;

                for (let ri = 0; ri < 4; ri++)
                {
                    config.arcadeWarpRingZ[ri] -= warpSpd * clampedDt;
                    if (config.arcadeWarpRingZ[ri] < 0.5)
                    {
                        const gap  = config.arcadeWarpGapSector[ri] % 8;
                        const gap2 = (gap + 1) % 8;
                        if (playerSector === gap || playerSector === gap2 || config.arcadeWarpPhaseSec > 0.0)
                        {
                            config.arcadeComboMultiplier  = Math.min(8, config.arcadeComboMultiplier + 1);
                            config.arcadeComboTimerSec    = 4.0;
                            config.arcadeNearMissFlashSec = 0.55;
                            config.arcadeScorePoints     += 200 * config.arcadeComboMultiplier;
                        }
                        else if (config.arcadeHitCooldownSec <= 0.0)
                        {
                            config.arcadeHitCooldownSec  = 0.90;
                            config.arcadeComboMultiplier = 1;
                            if (config.arcadeShieldCount > 0) config.arcadeShieldCount -= 1;
                            if (config.arcadeShieldCount === 0) config.arcadeRoundOver = true;
                        }
                        config.arcadeWarpRingZ[ri] += 48.0;
                        config.arcadeRandomSeed = (Math.imul(config.arcadeRandomSeed, 1664525) + 1013904223) >>> 0;
                        config.arcadeWarpGapSector[ri] = (config.arcadeRandomSeed >>> 16) % 8;
                    }
                }
                if (config.arcadeScorePoints > config.arcadeHighScorePoints)
                    config.arcadeHighScorePoints = config.arcadeScorePoints;
            }
            else
            {
                // Game 5: ORBIT PRISM BREAKER — 3D Isometric Crystal Brick Breaker
                const targetPadX = Math.max(-5.2, Math.min(5.2, (config.arcadePlayerLane - 1) * 3.8 + (config.arcadeSteerAnalog ?? 0.0) * 6.5));
                config.arcadePrismPaddleX += (targetPadX - config.arcadePrismPaddleX) * Math.min(1.0, clampedDt * 11.0);
                const spdMul = (config.arcadeBoostRemainingSec > 0.0) ? 1.35 : 1.0;
                config.arcadePrismBallX += config.arcadePrismBallVx * spdMul * clampedDt;
                config.arcadePrismBallY += config.arcadePrismBallVy * spdMul * clampedDt;

                if (config.arcadePrismBallX < -6.2) { config.arcadePrismBallX = -6.2; config.arcadePrismBallVx =  Math.abs(config.arcadePrismBallVx); }
                if (config.arcadePrismBallX >  6.2) { config.arcadePrismBallX =  6.2; config.arcadePrismBallVx = -Math.abs(config.arcadePrismBallVx); }
                if (config.arcadePrismBallY >  6.4) { config.arcadePrismBallY =  6.4; config.arcadePrismBallVy = -Math.abs(config.arcadePrismBallVy); }

                if (config.arcadePrismBallY < -4.9 && config.arcadePrismBallY > -5.7 && config.arcadePrismBallVy < 0.0)
                {
                    const offset = config.arcadePrismBallX - config.arcadePrismPaddleX;
                    if (Math.abs(offset) < 2.25)
                    {
                        config.arcadePrismBallY  = -4.9;
                        config.arcadePrismBallVy =  Math.abs(config.arcadePrismBallVy);
                        config.arcadePrismBallVx =  Math.max(-7.2, Math.min(7.2, offset * 3.1));
                    }
                }
                for (let rw = 0; rw < 4; rw++)
                {
                    for (let cl = 0; cl < 6; cl++)
                    {
                        const bit = 1 << (rw * 6 + cl);
                        if ((config.arcadePrismBrickMask & bit) === 0) continue;
                        const bx = -5.0 + cl * 2.0, by = 1.4 + rw * 1.25;
                        if (Math.abs(config.arcadePrismBallX - bx) < 1.05 && Math.abs(config.arcadePrismBallY - by) < 0.68)
                        {
                            config.arcadePrismBrickMask   &= ~bit;
                            config.arcadePrismBallVy       = -config.arcadePrismBallVy;
                            config.arcadeComboMultiplier   = Math.min(8, config.arcadeComboMultiplier + 1);
                            config.arcadeComboTimerSec     = 4.5;
                            config.arcadeNearMissFlashSec  = 0.45;
                            config.arcadeScorePoints      += 150 * config.arcadeComboMultiplier;
                        }
                    }
                }
                if (config.arcadePrismBrickMask === 0)
                {
                    config.arcadePrismBrickMask = 0x00FFFFFF;
                    config.arcadeScorePoints   += 1000;
                }
                if (config.arcadePrismBallY < -6.6)
                {
                    config.arcadePrismBallX  = config.arcadePrismPaddleX;
                    config.arcadePrismBallY  = -3.8;
                    config.arcadePrismBallVy = 6.8;
                    config.arcadeComboMultiplier = 1;
                    if (config.arcadeShieldCount > 0) config.arcadeShieldCount -= 1;
                    if (config.arcadeShieldCount === 0) config.arcadeRoundOver = true;
                }
                if (config.arcadeScorePoints > config.arcadeHighScorePoints)
                    config.arcadeHighScorePoints = config.arcadeScorePoints;
            }
        }
    }

    static applyTouchResult(hitOrCommand, config)
    {
        this.ensureAppConfigDefaults(config);
        const cmd    = (typeof hitOrCommand === "number") ? hitOrCommand : (hitOrCommand?.command ?? HmiCommand.None);
        const localU = (typeof hitOrCommand === "object" && hitOrCommand !== null) ? (hitOrCommand.localU ?? 0.5) : 0.5;
        const localV = (typeof hitOrCommand === "object" && hitOrCommand !== null) ? (hitOrCommand.localV ?? 0.5) : 0.5;

        const triggerMarketSlot = slot => {
            const bit = 1 << slot;
            if ((config.marketInstalledMask & bit) !== 0)
            {
                const targets = [
                    HmiPageId.VehicleDynamics,
                    HmiPageId.VehicleCustomizerApp,
                    HmiPageId.CabinClimate,
                    HmiPageId.CabinClimate,
                    HmiPageId.RouteNavigation,
                    HmiPageId.CameraTelemetry,
                ];
                navigateToPage(config, targets[slot % 6]);
            }
            else if (config.marketDownloadingSlot === slot)
            {
                config.marketDownloadingSlot    = -1;
                config.marketDownloadProgress01 = 0.0;
            }
            else
            {
                config.marketDownloadingSlot    = slot;
                config.marketDownloadProgress01 = 0.06;
            }
        };

        switch (cmd)
        {
            case HmiCommand.OpenAppLauncherGrid:
            case HmiCommand.OpenAndroidHomeScreen:
                config.launcherAllAppsOpen = false;
                navigateToPage(config, HmiPageId.AppLauncherHome);
                break;
            case HmiCommand.OpenAllAppsDrawer:
                config.launcherAllAppsOpen = true;
                navigateToPage(config, HmiPageId.AppLauncherHome);
                break;
            case HmiCommand.OpenRecentAppsOverview:   navigateToPage(config, HmiPageId.RecentAppsOverview); break;
            case HmiCommand.AndroidNavigateBack:
                if (config.activePage === HmiPageId.AppLauncherHome && config.launcherAllAppsOpen)
                {
                    config.launcherAllAppsOpen = false;
                }
                else if (Array.isArray(config.navigationBackStack) && config.navigationBackStack.length > 0)
                {
                    config.activePage = config.navigationBackStack.pop();
                }
                else
                {
                    config.activePage          = HmiPageId.AppLauncherHome;
                    config.launcherAllAppsOpen = false;
                }
                break;

            case HmiCommand.SelectPageNavigation:     navigateToPage(config, HmiPageId.RouteNavigation); break;
            case HmiCommand.SelectPageDynamics:       navigateToPage(config, HmiPageId.VehicleDynamics); break;
            case HmiCommand.SelectPageClimate:        navigateToPage(config, HmiPageId.CabinClimate); break;
            case HmiCommand.SelectPageCamera:         navigateToPage(config, HmiPageId.CameraTelemetry); break;
            case HmiCommand.SelectPageMedia:          navigateToPage(config, HmiPageId.AppLauncherHome); break;
            case HmiCommand.LaunchCarCustomizerApp:   navigateToPage(config, HmiPageId.VehicleCustomizerApp); break;
            case HmiCommand.LaunchEditorialFeedApp:   navigateToPage(config, HmiPageId.EditorialFeedApp); break;
            case HmiCommand.LaunchApplicationMarket:  navigateToPage(config, HmiPageId.ApplicationMarketApp); break;
            case HmiCommand.LaunchArcadeGameApp:      navigateToPage(config, HmiPageId.ArcadeRacerApp); break;
            case HmiCommand.LaunchAppearanceApp:      navigateToPage(config, HmiPageId.AppearanceThemeApp); break;
            case HmiCommand.LaunchStorageFilesApp:    navigateToPage(config, HmiPageId.TelemetryStorageApp); break;
            case HmiCommand.LaunchMessagingApp:       navigateToPage(config, HmiPageId.MessagingChatApp); break;

            case HmiCommand.SelectDriveComfort:       config.driveProfile = 0; break;
            case HmiCommand.SelectDriveSport:         config.driveProfile = 1; break;
            case HmiCommand.SelectDriveTrack:         config.driveProfile = 2; break;
            case HmiCommand.SelectDriveDrift:         config.driveProfile = 3; break;

            case HmiCommand.CycleClusterTheme:        config.clusterTheme = (config.clusterTheme + 1) % 5; break;
            case HmiCommand.ToggleStabilityEsc:       config.stabilityControlEnabled = !config.stabilityControlEnabled; break;
            case HmiCommand.ToggleTractionTcs:        config.tractionControlEnabled  = !config.tractionControlEnabled; break;
            case HmiCommand.ToggleAeroWing:           config.activeAeroEnabled       = !config.activeAeroEnabled; break;
            case HmiCommand.ToggleWindshieldHud:      config.windshieldHudEnabled    = !config.windshieldHudEnabled; break;

            case HmiCommand.DriverTempUp:             config.driverCabinCelsius    = Math.min(28.0, config.driverCabinCelsius + 0.5); break;
            case HmiCommand.DriverTempDown:           config.driverCabinCelsius    = Math.max(16.0, config.driverCabinCelsius - 0.5); break;
            case HmiCommand.PassengerTempUp:          config.passengerCabinCelsius = Math.min(28.0, config.passengerCabinCelsius + 0.5); break;
            case HmiCommand.PassengerTempDown:        config.passengerCabinCelsius = Math.max(16.0, config.passengerCabinCelsius - 0.5); break;
            case HmiCommand.FanSpeedStep:             config.blowerFanLevel        = (config.blowerFanLevel + 1) % 8; break;
            case HmiCommand.ToggleSeatHeatLeft:       config.driverSeatHeatLevel    = (config.driverSeatHeatLevel + 1) % 4; break;
            case HmiCommand.ToggleSeatHeatRight:      config.passengerSeatHeatLevel = (config.passengerSeatHeatLevel + 1) % 4; break;

            case HmiCommand.MediaPlayPause:           config.mediaPlaying = !config.mediaPlaying; break;
            case HmiCommand.MediaPrevTrack:
                config.mediaTrackIndex      = (config.mediaTrackIndex + kAudioPlaylist.length - 1) % kAudioPlaylist.length;
                config.mediaTrackProgress01 = 0.08;
                break;
            case HmiCommand.MediaNextTrack:
                config.mediaTrackIndex      = (config.mediaTrackIndex + 1) % kAudioPlaylist.length;
                config.mediaTrackProgress01 = 0.08;
                break;
            case HmiCommand.ToggleMediaShuffle:       config.mediaShuffleEnabled = !config.mediaShuffleEnabled; break;
            case HmiCommand.ToggleMediaMute:          config.mediaMuted          = !config.mediaMuted; break;
            case HmiCommand.ToggleMediaRepeat:        config.mediaRepeatEnabled  = !config.mediaRepeatEnabled; break;
            case HmiCommand.SliderMediaProgressScrub:
                config.mediaTrackProgress01 = Math.max(0.0, Math.min(1.0, localU));
                break;

            case HmiCommand.NavigationZoomIn:         config.navigationZoom = Math.min(2.5, config.navigationZoom + 0.25); break;
            case HmiCommand.NavigationZoomOut:        config.navigationZoom = Math.max(0.5, config.navigationZoom - 0.25); break;
            case HmiCommand.SoundstagePadTouch:
                config.cabinBalanceX = Math.max(-1.0, Math.min(1.0, (localU - 0.5) * 2.0));
                config.cabinFadeY    = Math.max(-1.0, Math.min(1.0, (localV - 0.5) * 2.0));
                break;

            case HmiCommand.SelectCustomizerLighting:   config.customizerSection = 0; break;
            case HmiCommand.SelectCustomizerSuspension: config.customizerSection = 1; break;
            case HmiCommand.SelectCustomizerSeating:    config.customizerSection = 2; break;

            case HmiCommand.CycleHeadlampMode:          config.headlampMode = (config.headlampMode + 1) % 4; break;
            case HmiCommand.SelectHeadlampOff:          config.headlampMode = 0; break;
            case HmiCommand.SelectHeadlampLow:          config.headlampMode = 1; break;
            case HmiCommand.SelectHeadlampMatrix:       config.headlampMode = 2; break;
            case HmiCommand.SelectHeadlampLaser:        config.headlampMode = 3; break;
            case HmiCommand.ToggleDaytimeSignature:     config.daytimeSignatureAmber    = !config.daytimeSignatureAmber; config.nightAmberTintActive = config.daytimeSignatureAmber; break;
            case HmiCommand.ToggleWelcomeCarpet:        config.welcomeLightCarpetActive = !config.welcomeLightCarpetActive; config.carHomeWallpaperActive = config.welcomeLightCarpetActive; break;
            case HmiCommand.SelectAmbientSwatch0:       config.cabinAmbientColorIndex = 0; config.frontierThemeMode = 0; break; // dual-purpose: swatches 0/1/2 also drive the Settings theme selector
            case HmiCommand.SelectAmbientSwatch1:       config.cabinAmbientColorIndex = 1; config.frontierThemeMode = 1; break; // dual-purpose: swatches 0/1/2 also drive the Settings theme selector
            case HmiCommand.SelectAmbientSwatch2:       config.cabinAmbientColorIndex = 2; config.frontierThemeMode = 2; break; // dual-purpose: swatches 0/1/2 also drive the Settings theme selector
            case HmiCommand.SelectAmbientSwatch3:       config.cabinAmbientColorIndex = 3; break;
            case HmiCommand.SelectAmbientSwatch4:       config.cabinAmbientColorIndex = 4; break;

            case HmiCommand.SelectRideHeightLow:
                config.rideHeightPreset           = 0;
                config.rideHeightMillimeters      = -25.0;
                config.suspensionBounceDemoActive = false;
                config.suspensionStiffness01      = 0.84;
                break;
            case HmiCommand.SelectRideHeightNormal:
                config.rideHeightPreset           = 1;
                config.rideHeightMillimeters      = 0.0;
                config.suspensionBounceDemoActive = false;
                config.suspensionStiffness01      = 0.54;
                break;
            case HmiCommand.SelectRideHeightLift:
                config.rideHeightPreset           = 2;
                config.rideHeightMillimeters      = 45.0;
                config.suspensionBounceDemoActive = false;
                config.suspensionStiffness01      = 0.36;
                break;
            case HmiCommand.RideHeightDecrease:
                config.suspensionBounceDemoActive = false;
                config.rideHeightMillimeters      = Math.max(-45.0, config.rideHeightMillimeters - 10.0);
                config.rideHeightPreset           = config.rideHeightMillimeters <= -15.0 ? 0 : (config.rideHeightMillimeters >= 15.0 ? 2 : 1);
                break;
            case HmiCommand.RideHeightIncrease:
                config.suspensionBounceDemoActive = false;
                config.rideHeightMillimeters      = Math.min(65.0, config.rideHeightMillimeters + 10.0);
                config.rideHeightPreset           = config.rideHeightMillimeters <= -15.0 ? 0 : (config.rideHeightMillimeters >= 15.0 ? 2 : 1);
                break;
            case HmiCommand.SliderRideHeightScrub:
                config.suspensionBounceDemoActive = false;
                config.rideHeightMillimeters      = -45.0 + Math.max(0.0, Math.min(1.0, localU)) * 110.0;
                config.rideHeightPreset           = config.rideHeightMillimeters <= -15.0 ? 0 : (config.rideHeightMillimeters >= 15.0 ? 2 : 1);
                break;
            case HmiCommand.ToggleSuspensionBounceDemo:
                config.suspensionBounceDemoActive = !config.suspensionBounceDemoActive;
                break;
            case HmiCommand.SuspensionSoften:
                config.suspensionStiffness01 = Math.max(0.10, config.suspensionStiffness01 - 0.12);
                break;
            case HmiCommand.SuspensionStiffen:
                config.suspensionStiffness01 = Math.min(1.00, config.suspensionStiffness01 + 0.12);
                break;
            case HmiCommand.SliderDamperScrub:
                config.suspensionStiffness01 = Math.max(0.05, Math.min(1.0, localU));
                break;
            case HmiCommand.ToggleAntiRollBar:
                config.antiRollFirmActive = !config.antiRollFirmActive;
                break;

            case HmiCommand.SelectSeatingSport:
                config.seatingPreset       = 0;
                config.seatReclineDegrees  = 18.0;
                config.seatSlideNormalized = 0.44;
                break;
            case HmiCommand.SelectSeatingLounge:
                config.seatingPreset       = 1;
                config.seatReclineDegrees  = 42.0;
                config.seatSlideNormalized = 0.82;
                break;
            case HmiCommand.SelectSeatingCargo:
                config.seatingPreset       = 2;
                config.seatReclineDegrees  = 20.0;
                config.seatSlideNormalized = 0.36;
                break;
            case HmiCommand.SelectSeatingCamp:
                config.seatingPreset       = 3;
                config.seatReclineDegrees  = 64.0;
                config.seatSlideNormalized = 0.92;
                break;
            case HmiCommand.SeatReclineDecrease:
                config.seatReclineDegrees = Math.max(14.0, config.seatReclineDegrees - 4.0);
                break;
            case HmiCommand.SeatReclineIncrease:
                config.seatReclineDegrees = Math.min(64.0, config.seatReclineDegrees + 4.0);
                break;
            case HmiCommand.SliderSeatReclineScrub:
                config.seatReclineDegrees = 14.0 + Math.max(0.0, Math.min(1.0, localU)) * 50.0;
                break;
            case HmiCommand.SeatSlideForward:
                config.seatSlideNormalized = Math.max(0.0, config.seatSlideNormalized - 0.10);
                break;
            case HmiCommand.SeatSlideRearward:
                config.seatSlideNormalized = Math.min(1.0, config.seatSlideNormalized + 0.10);
                break;
            case HmiCommand.SliderSeatSlideScrub:
                config.seatSlideNormalized = Math.max(0.0, Math.min(1.0, localU));
                break;
            case HmiCommand.CycleSeatMassageMode:
                config.seatMassageMode = (config.seatMassageMode + 1) % 3;
                break;

            case HmiCommand.FeedPreviousStory:  config.feedArticleIndex = (config.feedArticleIndex + 3) % 4; break;
            case HmiCommand.FeedNextStory:      config.feedArticleIndex = (config.feedArticleIndex + 1) % 4; break;
            case HmiCommand.FeedSelectStory0:   config.feedArticleIndex = 0; break;
            case HmiCommand.FeedSelectStory1:   config.feedArticleIndex = 1; break;
            case HmiCommand.FeedSelectStory2:   config.feedArticleIndex = 2; break;
            case HmiCommand.FeedSelectStory3:   config.feedArticleIndex = 3; break;
            case HmiCommand.FeedToggleLike:     config.feedLikedMask ^= (1 << (config.feedArticleIndex % 4)); break;
            case HmiCommand.FeedToggleBookmark: config.feedSavedMask ^= (1 << (config.feedArticleIndex % 4)); break;
            case HmiCommand.FeedToggleReader:   config.feedReaderExpanded = !config.feedReaderExpanded; break;

            case HmiCommand.MarketFilterAll:     config.marketCategoryIndex = 0; break;
            case HmiCommand.MarketFilterDriving: config.marketCategoryIndex = 1; break;
            case HmiCommand.MarketFilterMedia:   config.marketCategoryIndex = 2; break;
            case HmiCommand.MarketTriggerSlot0:  triggerMarketSlot(0); break;
            case HmiCommand.MarketTriggerSlot1:  triggerMarketSlot(1); break;
            case HmiCommand.MarketTriggerSlot2:  triggerMarketSlot(2); break;
            case HmiCommand.MarketTriggerSlot3:  triggerMarketSlot(3); break;
            case HmiCommand.MarketTriggerSlot4:  triggerMarketSlot(4); break;
            case HmiCommand.MarketTriggerSlot5:  triggerMarketSlot(5); break;

            case HmiCommand.ArcadeSelectGameOutrun:
            case HmiCommand.ArcadeSelectGameDrift:
            case HmiCommand.ArcadeSelectGameSlalom:
            case HmiCommand.ArcadeSelectGameLumina:
            case HmiCommand.ArcadeSelectGameWarp:
            case HmiCommand.ArcadeSelectGamePrism:
                if (cmd === HmiCommand.ArcadeSelectGameOutrun)      config.arcadeSelectedGame = 0;
                else if (cmd === HmiCommand.ArcadeSelectGameDrift)  config.arcadeSelectedGame = 1;
                else if (cmd === HmiCommand.ArcadeSelectGameSlalom) config.arcadeSelectedGame = 2;
                else if (cmd === HmiCommand.ArcadeSelectGameLumina) config.arcadeSelectedGame = 3;
                else if (cmd === HmiCommand.ArcadeSelectGameWarp)   config.arcadeSelectedGame = 4;
                else                                                config.arcadeSelectedGame = 5;
                config.arcadeRoundOver          = false;
                config.arcadeShieldCount        = 3;
                config.arcadePlayerLane         = 1;
                config.arcadeComboMultiplier    = 1;
                config.arcadeComboTimerSec      = 0.0;
                config.arcadeNearMissFlashSec   = 0.0;
                config.arcadeBoostRemainingSec  = 0.0;
                config.arcadeHitCooldownSec     = 0.0;
                config.arcadeSlalomPosX         = -13.0;
                config.arcadeSlalomPosY         = -2.4;
                config.arcadeSlalomHeadingRad   = 0.0;
                config.arcadeSlalomReverseGear  = false;
                config.arcadeLuminaScrollX      = 2.2;
                config.arcadeLuminaPlayerZ      = 1.4;
                config.arcadeLuminaVelZ         = 0.0;
                config.arcadeLuminaGrounded     = true;
                config.arcadeLuminaGliding      = false;
                config.arcadeLuminaDashSec      = 0.0;
                config.arcadeLuminaChimeMask    = 0;
                config.arcadeLuminaBeetleMask   = 0;
                config.arcadeWarpAngleRad       = 0.0;
                config.arcadeWarpVelRad         = 0.0;
                config.arcadeWarpDepth          = 0.0;
                config.arcadeWarpPhaseSec       = 0.0;
                config.arcadeWarpRingZ          = [14.0, 26.0, 38.0, 50.0];
                config.arcadePrismPaddleX       = 0.0;
                config.arcadePrismBallX         = 0.0;
                config.arcadePrismBallY         = -3.2;
                config.arcadePrismBallVx        = 4.6;
                config.arcadePrismBallVy        = 6.8;
                config.arcadePrismBrickMask     = 0x00FFFFFF;
                break;
            case HmiCommand.ArcadeSecondaryAction:
                if (!config.arcadeRoundOver)
                {
                    if (config.arcadeSelectedGame === 3)
                    {
                        config.arcadeLuminaDashSec = 0.42;
                        config.arcadeLuminaVelZ    = Math.max(config.arcadeLuminaVelZ ?? 0.0, 2.2);
                    }
                    else if (config.arcadeSelectedGame === 4)
                    {
                        config.arcadeWarpPhaseSec = 1.6;
                    }
                    else
                    {
                        config.arcadeBoostRemainingSec = 2.0;
                    }
                }
                break;
            case HmiCommand.ArcadeToggleGearReverse:
                config.arcadeSlalomReverseGear = !config.arcadeSlalomReverseGear;
                break;
            case HmiCommand.ArcadeSteerLeft:
                if (!config.arcadeRoundOver && config.arcadePlayerLane > 0) config.arcadePlayerLane -= 1;
                break;
            case HmiCommand.ArcadeSteerRight:
                if (!config.arcadeRoundOver && config.arcadePlayerLane < 2) config.arcadePlayerLane += 1;
                break;
            case HmiCommand.ArcadeSelectLane0:
            case HmiCommand.ArcadeSelectLane1:
            case HmiCommand.ArcadeSelectLane2:
                if (!config.arcadeRoundOver)
                {
                    if (config.arcadeSelectedGame === 3)
                    {
                        if (config.arcadeLuminaGrounded)
                        {
                            config.arcadeLuminaVelZ     = 11.8;
                            config.arcadeLuminaGrounded = false;
                            config.arcadeLuminaGliding  = false;
                        }
                        else
                        {
                            config.arcadeLuminaGliding = !config.arcadeLuminaGliding;
                        }
                    }
                    else
                    {
                        config.arcadePlayerLane = (cmd === HmiCommand.ArcadeSelectLane0) ? 0 : ((cmd === HmiCommand.ArcadeSelectLane1) ? 1 : 2);
                    }
                }
                break;
            case HmiCommand.ArcadeTriggerBoost:
                if (!config.arcadeRoundOver)
                {
                    if (config.arcadeSelectedGame === 3)
                    {
                        if (config.arcadeLuminaGrounded)
                        {
                            config.arcadeLuminaVelZ     = 11.8;
                            config.arcadeLuminaGrounded = false;
                            config.arcadeLuminaGliding  = false;
                        }
                        else
                        {
                            config.arcadeLuminaGliding = !config.arcadeLuminaGliding;
                        }
                    }
                    else if (config.arcadeSelectedGame === 4)
                    {
                        config.arcadeWarpPhaseSec = 1.6;
                    }
                    else
                    {
                        config.arcadeBoostRemainingSec = 2.4;
                    }
                }
                break;
            case HmiCommand.ArcadePlayAgain:
                config.arcadeRoundOver          = false;
                config.arcadeShieldCount        = 3;
                config.arcadeScorePoints        = 0;
                config.arcadePlayerLane         = 1;
                config.arcadeComboMultiplier    = 1;
                config.arcadeComboTimerSec      = 0.0;
                config.arcadeNearMissFlashSec   = 0.0;
                config.arcadeBoostRemainingSec  = 0.0;
                config.arcadeHitCooldownSec     = 0.0;
                config.arcadeObstacleLane       = [0, 2, 1];
                config.arcadeObstacleProgress   = [0.05, 0.42, 0.76];
                config.arcadeEnergyOrbLane      = 1;
                config.arcadeEnergyOrbProgress  = 0.58;
                config.arcadeSlalomPosX         = -13.0;
                config.arcadeSlalomPosY         = -2.4;
                config.arcadeSlalomHeadingRad   = 0.0;
                config.arcadeSlalomReverseGear  = false;
                // Game 3: Lumina Sprints 2.5D reset
                config.arcadeLuminaScrollX      = 2.2;
                config.arcadeLuminaPlayerZ      = 1.40;
                config.arcadeLuminaVelZ         = 0.0;
                config.arcadeLuminaSpeedX       = 6.4;
                config.arcadeLuminaGrounded     = true;
                config.arcadeLuminaGliding      = false;
                config.arcadeLuminaDashSec      = 0.0;
                config.arcadeLuminaChimeMask    = 0;
                config.arcadeLuminaBeetleMask   = 0;
                config.arcadeLuminaChimesTotal  = 0;
                // Game 4: Hyper Warp Tube reset
                config.arcadeWarpAngleRad       = 0.0;
                config.arcadeWarpDepth          = 0.0;
                config.arcadeWarpPhaseSec       = 0.0;
                config.arcadeWarpRingZ          = [14.0, 26.0, 38.0, 50.0];
                config.arcadeWarpGapSector      = [0, 3, 6, 1];
                // Game 5: Orbit Prism Breaker reset
                config.arcadePrismPaddleX       = 0.0;
                config.arcadePrismBallX         = 0.0;
                config.arcadePrismBallY         = -3.4;
                config.arcadePrismBallVx        = 4.6;
                config.arcadePrismBallVy        = 6.2;
                config.arcadePrismBrickMask     = 0x00FFFFFF;
                break;

            case HmiCommand.ThemeSelectCluster0:   config.clusterTheme = 0; break;
            case HmiCommand.ThemeSelectCluster1:   config.clusterTheme = 1; break;
            case HmiCommand.ThemeSelectCluster2:   config.clusterTheme = 2; break;
            case HmiCommand.ThemeSelectCluster3:   config.clusterTheme = 3; break;
            case HmiCommand.ThemeSelectCluster4:   config.clusterTheme = 4; break;
            case HmiCommand.ThemeCycleDashWidgets: config.widgetLayout = (config.widgetLayout + 1) % 6; break;

            case HmiCommand.RadioStepStationDown:
                config.radioFrequencyMhz -= 0.4;
                if (config.radioFrequencyMhz < 88.0) config.radioFrequencyMhz = 107.6;
                break;
            case HmiCommand.RadioStepStationUp:
                config.radioFrequencyMhz += 0.4;
                if (config.radioFrequencyMhz > 107.8) config.radioFrequencyMhz = 88.4;
                break;

            case HmiCommand.StorageSelectSlot0: config.storageSelectedIndex = 0; break;
            case HmiCommand.StorageSelectSlot1: config.storageSelectedIndex = 1; break;
            case HmiCommand.StorageSelectSlot2: config.storageSelectedIndex = 2; break;
            case HmiCommand.StorageSelectSlot3: config.storageSelectedIndex = 3; break;
            case HmiCommand.StorageSelectSlot4: config.storageSelectedIndex = 4; break;

            case HmiCommand.CameraSourceFront:    config.cameraSource = 0; break;
            case HmiCommand.CameraSourceRear:     config.cameraSource = 1; break;
            case HmiCommand.CameraSourceBirdsEye: config.cameraSource = 2; break;

            case HmiCommand.MessengerSelectThread0:
            case HmiCommand.MessengerSelectThread1:
            case HmiCommand.MessengerSelectThread2:
            case HmiCommand.MessengerSelectThread3:
            case HmiCommand.MessengerSelectThread4:
            case HmiCommand.MessengerSelectThread5:
            case HmiCommand.MessengerSelectThread6:
            case HmiCommand.MessengerSelectThread7:
                config.messengerSelectedThread = cmd - HmiCommand.MessengerSelectThread0;
                config.messengerChatScrollPx   = 0.0;
                break;
            case HmiCommand.MessengerSelectThread8:
            case HmiCommand.MessengerSelectThread9:
            case HmiCommand.MessengerSelectThread10:
            case HmiCommand.MessengerSelectThread11:
                config.messengerSelectedThread = 8 + (cmd - HmiCommand.MessengerSelectThread8);
                config.messengerChatScrollPx   = 0.0;
                break;
            case HmiCommand.MessengerToggleLightTheme:
                config.messengerLightTheme = !config.messengerLightTheme;
                break;
            case HmiCommand.MessengerCycleAccentTint:
                config.messengerAccentTintIndex = ((config.messengerAccentTintIndex ?? 0) + 1) % 5;
                break;
            case HmiCommand.MessengerCycleEmojiSymbol:
                config.messengerEmojiIndex = ((config.messengerEmojiIndex ?? 0) + 1) % 4;
                break;
            case HmiCommand.MessengerSendQuickMessage:
            {
                const quickSent = [
                    "On my way now - pulling up to the front gate!  [+1]",
                    "Sounds awesome! Bringing espresso for the whole crew  [Fire]",
                    "Parked downstairs in bay 2 - heading up now!  [Heart]",
                    "Telemetry synced - see everyone in five minutes!  [Bolt]",
                ];
                let msgText = "";
                if (config.messengerDraftText && config.messengerDraftText.trim().length > 0)
                {
                    msgText = config.messengerDraftText.trim();
                    config.messengerDraftText = "";
                }
                else
                {
                    msgText = quickSent[((config.messengerSentMessageCount ?? 0) + (config.messengerEmojiIndex ?? 0)) % quickSent.length];
                }
                config.messengerLastSentText     = msgText;
                config.messengerSentMessageCount = (config.messengerSentMessageCount ?? 0) + 1;
                if (!config.messengerExtraMessages) config.messengerExtraMessages = {};
                const tid = config.messengerSelectedThread ?? 3;
                if (!Array.isArray(config.messengerExtraMessages[tid])) config.messengerExtraMessages[tid] = [];
                config.messengerExtraMessages[tid].push({ text: msgText, time: "Just now" });
                if (config.messengerExtraMessages[tid].length > 24)
                    config.messengerExtraMessages[tid].shift();
                config.messengerChatScrollPx = 0.0;
                break;
            }
            case HmiCommand.MessengerScrollChatUp:
            {
                const maxC = Math.max(0.0, config.messengerChatMaxScrollPx ?? 420.0);
                config.messengerChatScrollPx = Math.min(maxC, (config.messengerChatScrollPx ?? 0.0) + 110.0);
                break;
            }
            case HmiCommand.MessengerScrollChatDown:
                config.messengerChatScrollPx = Math.max(0.0, (config.messengerChatScrollPx ?? 0.0) - 110.0);
                break;
            case HmiCommand.MessengerScrollChatToBottom:
                config.messengerChatScrollPx = 0.0;
                break;
            case HmiCommand.MessengerScrollThreadsUp:
                config.messengerThreadScrollPx = Math.max(0.0, (config.messengerThreadScrollPx ?? 0.0) - 102.0);
                break;
            case HmiCommand.MessengerScrollThreadsDown:
            {
                const maxT = Math.max(0.0, config.messengerThreadMaxScrollPx ?? 220.0);
                config.messengerThreadScrollPx = Math.min(maxT, (config.messengerThreadScrollPx ?? 0.0) + 102.0);
                break;
            }
            case HmiCommand.MessengerChatScrollbarScrub:
            {
                const maxC = Math.max(0.0, config.messengerChatMaxScrollPx ?? 420.0);
                // localV = 0 at top (oldest = maxC), localV = 1 at bottom (newest = 0)
                config.messengerChatScrollPx = Math.max(0.0, Math.min(maxC, (1.0 - localV) * maxC));
                break;
            }
            case HmiCommand.MessengerThreadScrollbarScrub:
            {
                const maxT = Math.max(0.0, config.messengerThreadMaxScrollPx ?? 220.0);
                config.messengerThreadScrollPx = Math.max(0.0, Math.min(maxT, localV * maxT));
                break;
            }
            case HmiCommand.MessengerToggleVoiceCall:
                config.messengerVoiceCallActive = !config.messengerVoiceCallActive;
                if (config.messengerVoiceCallActive) config.messengerVideoCallActive = false;
                else config.messengerCallTimerSec = 0.0;
                break;
            case HmiCommand.MessengerToggleVideoCall:
                config.messengerVideoCallActive = !config.messengerVideoCallActive;
                if (config.messengerVideoCallActive) config.messengerVoiceCallActive = false;
                else config.messengerCallTimerSec = 0.0;
                break;
            case HmiCommand.MessengerCyclePhotoOffset:
                config.messengerPhotoPageOffset = ((config.messengerPhotoPageOffset ?? 0) + 1) % 3;
                break;
            case HmiCommand.ToggleControlShade:
                config.controlShadeVisible = !config.controlShadeVisible;
                break;
            case HmiCommand.EngageLockScreen:
                config.lockOverlayEngaged = true;
                break;
            case HmiCommand.DismissLockScreen:
                config.lockOverlayEngaged = false;
                break;
            case HmiCommand.DismissHeadsUpBanner:
            case HmiCommand.ClearNotificationList:
                config.welcomeBannerVisible = false;
                break;
            case HmiCommand.StepVolumeDown:
                config.masterVolumePercent = Math.max(0, config.masterVolumePercent - 5);
                break;
            case HmiCommand.StepVolumeUp:
                config.masterVolumePercent = Math.min(100, config.masterVolumePercent + 5);
                break;
            case HmiCommand.TogglePushToTalk:
                // Dual-purpose: dock/shade PTT opens Team Radio when not already on it
                if (!config.pushToTalkTransmitting)
                {
                    config.pushToTalkTransmitting = true;
                    if (config.activePage !== HmiPageId.MediaAcoustics)
                    {
                        navigateToPage(config, HmiPageId.MediaAcoustics);
                    }
                }
                else
                {
                    config.pushToTalkTransmitting = false;
                }
                break;
            case HmiCommand.LaunchCockpitClusterApp:
                navigateToPage(config, HmiPageId.CockpitClusterApp);
                break;
            case HmiCommand.LaunchEnergyPowertrainApp:
                navigateToPage(config, HmiPageId.EnergyPowertrainApp);
                break;
            case HmiCommand.LaunchWalletFinanceApp:
                navigateToPage(config, HmiPageId.WalletFinanceApp);
                break;
            default: break;
        }
    }

    encodeArcadeRacerPage(buf, typeface, theme, reading, config)
    {
        // Full-screen 3D ControlVehicle motorsport viewport (3D composite lands here)
        GaugeComponents.appendStudioMeshViewport(buf, 640.0, 348.0, 1232.0, 608.0, 22.0, false, 0.08);

        // Direct touch zones on the 3 lane columns for instant lane selection
        if (!config.arcadeRoundOver)
        {
            GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.ArcadeSelectLane0, 360.0, 396.0, 250.0, 320.0);
            GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.ArcadeSelectLane1, 640.0, 396.0, 250.0, 320.0);
            GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.ArcadeSelectLane2, 920.0, 396.0, 250.0, 320.0);
        }

        // Game-center header bar (y = 54..106)
        appendLocalPanel(buf, 640.0, 80.0, 1196.0, 54.0, 27.0, [0.055, 0.060, 0.075, 0.92], [0.24, 0.28, 0.38, 0.45]);

        const kGameNames = [
            "Wangan Outrun GT", "Touge Drift Arena", "Parktronic Slalom",
            "Lumina Sprints", "Hyper Warp Tube", "Prism Breaker",
        ];
        const kGameCommands = [
            HmiCommand.ArcadeSelectGameOutrun, HmiCommand.ArcadeSelectGameDrift, HmiCommand.ArcadeSelectGameSlalom,
            HmiCommand.ArcadeSelectGameLumina, HmiCommand.ArcadeSelectGameWarp, HmiCommand.ArcadeSelectGamePrism,
        ];
        const gameIndex = Math.min(config.arcadeSelectedGame ?? 0, 5);
        appendLocalText(buf, typeface, 60.0, 80.0, 13.5, kGameNames[gameIndex],
            [0.95, 0.96, 0.99, 1.0], "left", 0.08);

        const scoreReadout =
            `SCORE ${config.arcadeScorePoints ?? 0}   BEST ${config.arcadeHighScorePoints ?? 0}   x${config.arcadeComboMultiplier ?? 1}`;
        appendLocalText(buf, typeface, 640.0, 74.0, 13.0, scoreReadout,
            [0.95, 0.96, 0.99, 1.0], "center", 0.08);

        // Shield pips
        for (let pip = 0; pip < 3; ++pip)
        {
            const pipCx = 1096.0 + pip * 30.0;
            if (pip < (config.arcadeShieldCount ?? 0))
            {
                appendSurfaceDisc(buf, pipCx, 74.0, 10.0, theme.accentSecondary);
            }
            else
            {
                appendRingStroke(buf, pipCx, 74.0, 10.0, 2.0, [0.35, 0.38, 0.45, 0.9]);
            }
        }

        // Game selector chips
        for (let game = 0; game < kGameCommands.length; ++game)
        {
            const chipCx = 190.0 + game * 190.0;
            const active = (game === gameIndex);
            GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, kGameCommands[game], chipCx, 140.0, 178.0, 34.0);
            appendLocalPanel(
                buf, chipCx, 140.0, 178.0, 34.0, 17.0,
                active ? [0.16, 0.22, 0.40, 0.96] : [0.055, 0.060, 0.075, 0.85],
                active ? theme.accentPrimary : [0.24, 0.28, 0.38, 0.40]);
            appendLocalText(buf, typeface, chipCx, 140.0, 10.0, kGameNames[game],
                active ? [0.97, 0.98, 1.0, 1.0] : [0.62, 0.66, 0.76, 0.95], "center", 0.03);
        }

        // Neon road grid so the canvas reads as a live 3D road even without the composite
        GaugeComponents.appendOrientedBar(buf, 60.0, 470.0, 1220.0, 470.0, 1.6, [0.30, 0.85, 0.95, 0.55], 0.8);
        for (let lane = -3; lane <= 3; ++lane)
        {
            const horizonX = 640.0 + lane * 46.0;
            const baseX    = 640.0 + lane * 190.0;
            GaugeComponents.appendOrientedBar(buf, horizonX, 470.0, baseX, 660.0, 2.0, [0.42, 0.30, 0.86, 0.55], 1.0);
        }
        for (let cross = 0; cross < 5; ++cross)
        {
            const crossY = 486.0 + cross * cross * 8.4 + cross * 14.0;
            const halfW  = 70.0 + cross * 66.0;
            GaugeComponents.appendOrientedBar(buf, 640.0 - halfW, crossY, 640.0 + halfW, crossY, 1.6, [0.30, 0.85, 0.95, 0.40], 0.8);
        }

        // Player lane marker + rival pips along the road
        const playerX = 640.0 + ((config.arcadePlayerLane ?? 1) - 1) * 190.0;
        appendSurfaceDisc(buf, playerX, 612.0, 16.0, theme.accentPrimary);
        appendRingStroke(buf, playerX, 612.0, 24.0, 3.0,
            [theme.accentPrimary[0], theme.accentPrimary[1], theme.accentPrimary[2], 0.6]);
        const obstacleLanes = config.arcadeObstacleLane ?? [0, 2, 1];
        const obstacleProgress = config.arcadeObstacleProgress ?? [0.3, 0.6, 0.9];
        for (let rival = 0; rival < 3; ++rival)
        {
            const rivalX = 640.0 + ((obstacleLanes[rival] ?? 1) - 1) * 190.0;
            const rivalY = 486.0 + (obstacleProgress[rival] ?? 0.0) * 130.0;
            appendLocalPanel(buf, rivalX, rivalY, 34.0, 54.0, 10.0, [0.90, 0.30, 0.36, 0.92], [1.0, 0.75, 0.80, 0.9]);
        }

        // Bottom control rail
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.ArcadeSteerLeft, {
                centerX: 200.0, centerY: 636.0, widthPx: 170.0, heightPx: 46.0,
                labelText: "Steer <",
            }, theme);
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.ArcadeTriggerBoost, {
                centerX: 640.0, centerY: 636.0, widthPx: 240.0, heightPx: 46.0,
                labelText: (config.arcadeBoostRemainingSec ?? 0.0) > 0.0 ? "NITRO ACTIVE" : "Boost / Jump",
                visualStyle: "accent", accentTint: theme.warningTint,
            }, theme);
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.ArcadeSteerRight, {
                centerX: 1080.0, centerY: 636.0, widthPx: 170.0, heightPx: 46.0,
                labelText: "Steer >",
            }, theme);

        // Round-over overlay with play-again
        if (config.arcadeRoundOver)
        {
            appendLocalPanel(buf, 640.0, 372.0, 760.0, 300.0, 28.0, [0.045, 0.048, 0.060, 0.97], theme.criticalTint, 2.0);
            appendLocalText(buf, typeface, 640.0, 300.0, 34.0, "ROUND OVER", theme.criticalTint, "center", 0.14);
            appendLocalText(buf, typeface, 640.0, 356.0, 15.0,
                `Final ${config.arcadeScorePoints ?? 0}  |  Best ${config.arcadeHighScorePoints ?? 0}`,
                [0.95, 0.96, 0.99, 1.0], "center", 0.06);

            GraphicalInterfaceWidgets.appendCommandCapsule(
                buf, this.hitRegions, typeface, HmiCommand.ArcadePlayAgain, {
                    centerX: 640.0, centerY: 452.0, widthPx: 300.0, heightPx: 58.0,
                    labelText: "Play Again", visualStyle: "contrast", textScalePx: 15.0,
                }, theme);
        }
    }

    encodeMessagesThreadPage(buf, typeface, theme, reading, config)
    {
        const lightMode = config.messengerLightTheme;
        const accent = GraphicalInterfaceWidgets.queryAmbientAccentTint(config.messengerAccentTintIndex);

        const pageFill   = lightMode ? [0.945, 0.950, 0.960, 1.0] : [0.052, 0.055, 0.066, 1.0];
        const panelFill  = lightMode ? [1.000, 1.000, 1.000, 0.98] : [0.075, 0.080, 0.096, 0.98];
        const rowFill    = lightMode ? [0.925, 0.930, 0.945, 1.0] : [0.105, 0.112, 0.132, 1.0];
        const inkPrimary = lightMode ? [0.09, 0.10, 0.13, 1.0] : [0.95, 0.96, 0.99, 1.0];
        const inkMuted   = lightMode ? [0.44, 0.47, 0.54, 1.0] : [0.58, 0.61, 0.68, 1.0];

        appendLocalPanel(buf, 640.0, 378.0, 1280.0, 684.0, 0.0, pageFill, pageFill, 0.0);

        const selectedThread = Math.min(config.messengerSelectedThread ?? 0, 11);

        // Window header with back navigation
        GraphicalInterfaceWidgets.appendWindowHeader(
            buf, this.hitRegions, typeface, theme, 1280.0,
            kMessengerThreads[selectedThread].name, "4 members  |  encrypted simplex", false);

        // ---------------- LEFT: thread list (x 14..286, y 132..588) ----------------
        appendLocalPanel(buf, 150.0, 360.0, 272.0, 456.0, 20.0, panelFill, theme.borderHairline);

        const threadViewTop    = 132.0;
        const threadViewBottom = 588.0;
        const threadRowStride  = 50.0;
        const threadRowLead    = 158.0;
        const threadScroll = Math.max(0.0, config.messengerThreadScrollPx ?? 0.0);
        config.messengerThreadMaxScrollPx = Math.max(0.0, (threadRowLead + threadRowStride * 11.0) - threadViewBottom - 6.0);

        const kThreadRings = [
            [0.24, 0.86, 0.52, 1.0], [0.24, 0.57, 1.00, 1.0], [1.00, 0.82, 0.25, 1.0],
            [0.55, 0.36, 0.93, 1.0], [0.18, 0.82, 0.98, 1.0], [1.00, 0.45, 0.30, 1.0],
            [0.24, 0.57, 1.00, 1.0], [0.24, 0.86, 0.52, 1.0], [1.00, 0.82, 0.25, 1.0],
            [0.94, 0.28, 0.78, 1.0], [0.55, 0.36, 0.93, 1.0], [0.18, 0.82, 0.98, 1.0],
        ];

        for (let thread = 0; thread < kMessengerThreads.length; ++thread)
        {
            const rowCy = threadRowLead + thread * threadRowStride - threadScroll;
            if (rowCy < threadViewTop + 18.0 || rowCy > threadViewBottom - 18.0)
            {
                continue;
            }
            const active = (thread === selectedThread);
            if (active)
            {
                appendLocalPanel(buf, 150.0, rowCy, 252.0, 46.0, 13.0, rowFill, accent);
            }
            GraphicalInterfaceWidgets.registerInteractiveZone(
                this.hitRegions, HmiCommand.MessengerSelectThread0 + thread,
                144.0, rowCy, 252.0, 48.0);
            appendMessengerAvatarDisc(buf, 52.0, rowCy, 15.0, kThreadRings[thread], rowFill);
            appendLocalText(buf, typeface, 78.0, rowCy - 8.0, 11.5, kMessengerThreads[thread].name,
                inkPrimary, "left", 0.03);
            appendLocalText(buf, typeface, 78.0, rowCy + 10.0, 9.0, kMessengerThreads[thread].preview,
                inkMuted, "left", 0.02);
            appendLocalText(buf, typeface, 272.0, rowCy - 8.0, 8.6, kMessengerThreads[thread].timeTag,
                inkMuted, "right", 0.03);
        }

        // Thread scrollbar + list scroll zones (x = 279)
        appendLocalPanel(buf, 279.0, 360.0, 6.0, 456.0, 3.0,
            lightMode ? [0.85, 0.86, 0.89, 1.0] : [0.16, 0.17, 0.20, 1.0],
            lightMode ? [0.85, 0.86, 0.89, 1.0] : [0.16, 0.17, 0.20, 1.0], 0.0);
        const threadThumbFrac = Math.max(0.0, Math.min(1.0, threadScroll / Math.max(1.0, config.messengerThreadMaxScrollPx)));
        appendLocalPanel(buf, 279.0, 160.0 + threadThumbFrac * 400.0, 6.0, 74.0, 3.0, accent, accent, 0.0);
        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.MessengerThreadScrollbarScrub, 279.0, 360.0, 18.0, 456.0);
        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.MessengerScrollThreadsUp, 279.0, 152.0, 18.0, 40.0);
        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.MessengerScrollThreadsDown, 279.0, 572.0, 18.0, 40.0);

        // ---------------- CENTER: conversation canvas (x 286..964, y 132..596) ----------------
        appendLocalPanel(buf, 625.0, 364.0, 678.0, 464.0, 20.0, panelFill, theme.borderHairline);

        const chatViewTop    = 132.0;
        const chatViewBottom = 596.0;
        const chatScroll = Math.max(0.0, config.messengerChatScrollPx ?? 0.0);
        config.messengerChatMaxScrollPx = 360.0;

        const kChatSeed = [
            { outgoing: false, sender: "Mara",     text: "Suspension map uploaded - check damping" },
            { outgoing: true,  sender: "You",      text: "Copy, reviewing the heave curve now" },
            { outgoing: false, sender: "Mara",     text: "Bounce demo enabled on the bench" },
            { outgoing: true,  sender: "You",      text: "Slammed to -45 mm, looks planted" },
            { outgoing: false, sender: "Pit Wall", text: "Box call in 3 laps, fuel verified" },
            { outgoing: true,  sender: "You",      text: "Understood, pushing on this stint" },
        ];

        let bubbleCy = 176.0 - chatScroll;
        for (const line of kChatSeed)
        {
            const bubbleCx = line.outgoing ? 790.0 : 440.0;
            const textWidth = line.text.length * 6.4 + 36.0;
            const bubbleW = Math.max(190.0, textWidth);
            if (bubbleCy > chatViewTop - 40.0 && bubbleCy < chatViewBottom + 40.0)
            {
                appendLocalPanel(
                    buf, bubbleCx, bubbleCy, bubbleW, 54.0, 16.0,
                    line.outgoing
                        ? [accent[0] * 0.35, accent[1] * 0.35, accent[2] * 0.40, 0.96]
                        : rowFill,
                    line.outgoing ? accent : theme.borderHairline);
                appendLocalText(buf, typeface, bubbleCx - bubbleW * 0.5 + 16.0, bubbleCy - 14.0, 9.4, line.sender,
                    line.outgoing ? accent : inkMuted, "left", 0.06);
                appendLocalText(buf, typeface, bubbleCx - bubbleW * 0.5 + 16.0, bubbleCy + 8.0, 11.0, line.text,
                    inkPrimary, "left", 0.02);
            }
            bubbleCy += 66.0;
        }

        // Live outgoing messages appended by MessengerSendQuickMessage
        const extraLines = config.messengerExtraMessages?.[selectedThread] ?? [];
        for (const extra of extraLines)
        {
            const bubbleCx = 790.0;
            const bubbleW = Math.max(190.0, extra.length * 6.4 + 36.0);
            if (bubbleCy > chatViewTop - 40.0 && bubbleCy < chatViewBottom + 40.0)
            {
                appendLocalPanel(
                    buf, bubbleCx, bubbleCy, bubbleW, 54.0, 16.0,
                    [accent[0] * 0.35, accent[1] * 0.35, accent[2] * 0.40, 0.96], accent);
                appendLocalText(buf, typeface, bubbleCx - bubbleW * 0.5 + 16.0, bubbleCy - 14.0, 9.4, "You",
                    accent, "left", 0.06);
                appendLocalText(buf, typeface, bubbleCx - bubbleW * 0.5 + 16.0, bubbleCy + 8.0, 11.0, extra,
                    inkPrimary, "left", 0.02);
            }
            bubbleCy += 66.0;
        }

        // Chat scroll zones + scrollbar
        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.MessengerScrollChatUp, 625.0, 152.0, 660.0, 40.0);
        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.MessengerScrollChatDown, 625.0, 576.0, 660.0, 40.0);
        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.MessengerChatScrollbarScrub, 952.0, 364.0, 16.0, 456.0);
        appendLocalPanel(buf, 952.0, 364.0, 6.0, 456.0, 3.0,
            lightMode ? [0.85, 0.86, 0.89, 1.0] : [0.16, 0.17, 0.20, 1.0],
            lightMode ? [0.85, 0.86, 0.89, 1.0] : [0.16, 0.17, 0.20, 1.0], 0.0);
        const chatThumbFrac = Math.max(0.0, Math.min(1.0, chatScroll / Math.max(1.0, config.messengerChatMaxScrollPx)));
        appendLocalPanel(buf, 952.0, 168.0 + chatThumbFrac * 380.0, 6.0, 84.0, 3.0, accent, accent, 0.0);

        // Quick reply chips along the conversation floor
        const kQuickCx = [386.0, 634.0, 880.0];
        const kQuickW = [150.0, 340.0, 150.0];
        for (let quick = 0; quick < 3; ++quick)
        {
            GraphicalInterfaceWidgets.registerInteractiveZone(
                this.hitRegions, HmiCommand.MessengerSendQuickMessage, kQuickCx[quick], 629.0, kQuickW[quick], 34.0);
            appendLocalPanel(
                buf, kQuickCx[quick], 629.0, kQuickW[quick], 34.0, 17.0,
                lightMode ? [0.92, 0.93, 0.95, 1.0] : [0.115, 0.122, 0.145, 1.0],
                theme.borderHairline);
            appendLocalText(buf, typeface, kQuickCx[quick], 629.0, 10.0, kQuickReplyLines[quick],
                inkPrimary, "center", 0.03);
        }

        // ---------------- RIGHT: call & media rail (x 964..1266) ----------------
        appendLocalPanel(buf, 1115.0, 360.0, 302.0, 456.0, 20.0, panelFill, theme.borderHairline);

        appendMessengerAvatarDisc(buf, 1115.0, 156.0, 30.0, accent, rowFill);
        appendLocalText(buf, typeface, 1115.0, 208.0, 13.0, kMessengerThreads[selectedThread].name,
            inkPrimary, "center", 0.04);

        // Voice + video call buttons (voice zone pinned at 1048,234)
        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.MessengerToggleVoiceCall, 1048.0, 234.0, 124.0, 32.0);
        appendLocalPanel(buf, 1048.0, 234.0, 124.0, 32.0, 16.0,
            config.messengerVoiceCallActive ? theme.positiveTint : rowFill,
            config.messengerVoiceCallActive ? theme.positiveTint : theme.borderHairline);
        appendLocalText(buf, typeface, 1048.0, 234.0, 10.5,
            config.messengerVoiceCallActive ? "Voice LIVE" : "Voice",
            config.messengerVoiceCallActive ? [0.03, 0.12, 0.07, 1.0] : inkPrimary,
            "center", 0.05);

        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.MessengerToggleVideoCall, 1182.0, 234.0, 124.0, 32.0);
        appendLocalPanel(buf, 1182.0, 234.0, 124.0, 32.0, 16.0,
            config.messengerVideoCallActive ? theme.accentPrimary : rowFill,
            config.messengerVideoCallActive ? theme.accentPrimary : theme.borderHairline);
        appendLocalText(buf, typeface, 1182.0, 234.0, 10.5,
            config.messengerVideoCallActive ? "Video LIVE" : "Video",
            config.messengerVideoCallActive ? [0.95, 0.98, 1.0, 1.0] : inkPrimary,
            "center", 0.05);

        // Live call timer
        if (config.messengerVoiceCallActive || config.messengerVideoCallActive)
        {
            const callTimerSec = Math.max(0, Math.round(config.messengerCallTimerSec ?? 0));
            const callTimer =
                `Call  ${String(Math.floor(callTimerSec / 60)).padStart(2, "0")}:${String(callTimerSec % 60).padStart(2, "0")}`;
            appendLocalText(buf, typeface, 1115.0, 276.0, 12.0, callTimer, theme.positiveTint, "center", 0.06);
        }

        // Accent tint strip (zone pinned at 1115,320)
        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.MessengerCycleAccentTint, 1115.0, 320.0, 264.0, 34.0);
        appendLocalPanel(buf, 1115.0, 320.0, 264.0, 34.0, 12.0, rowFill, theme.borderHairline);
        for (let swatch = 0; swatch < 6; ++swatch)
        {
            const swatchCx = 1030.0 + swatch * 34.0;
            const accentTint = GraphicalInterfaceWidgets.queryAmbientAccentTint(swatch);
            appendSurfaceDisc(buf, swatchCx, 320.0, 10.0, accentTint);
            if (config.messengerAccentTintIndex === swatch)
            {
                appendRingStroke(buf, swatchCx, 320.0, 15.0, 1.8, inkPrimary);
            }
        }

        // Emoji row (zone pinned at 1115,356)
        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.MessengerCycleEmojiSymbol, 1115.0, 356.0, 264.0, 34.0);
        appendLocalPanel(buf, 1115.0, 356.0, 264.0, 34.0, 12.0, rowFill, theme.borderHairline);
        const kEmojiRow = ["+1", "APX", "GG", "o7", "<3", "EZ"];
        for (let emoji = 0; emoji < kEmojiRow.length; ++emoji)
        {
            appendLocalText(buf, typeface, 1030.0 + emoji * 34.0, 356.0, 9.4, kEmojiRow[emoji],
                inkPrimary, "center", 0.02);
        }

        // Shared gallery grid + photo cycle
        const kSharedPhotos = ["Touge", "Rim", "Cabin", "Sunset"];
        for (let photo = 0; photo < 4; ++photo)
        {
            const tileCx = 1055.0 + (photo % 2) * 120.0;
            const tileCy = 452.0 + Math.floor(photo / 2) * 96.0;
            GaugeComponents.appendRoundedPanel(buf, {
                centerX: tileCx, centerY: tileCy,
                widthPx: 108.0, heightPx: 86.0, cornerRadiusPx: 12.0,
                borderThicknessPx: 1.0, gradientMode: 1.0,
                primaryColor: [0.16, 0.20, 0.32, 1.0],
                secondaryColor: [0.34, 0.26, 0.48, 1.0],
            });
            appendLocalText(buf, typeface, tileCx, tileCy, 10.0, kSharedPhotos[photo],
                [0.95, 0.96, 0.99, 0.95], "center", 0.06);
        }
        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.MessengerCyclePhotoOffset, 1115.0, 582.0, 110.0, 24.0);
        appendLocalPanel(buf, 1115.0, 582.0, 110.0, 24.0, 12.0, rowFill, theme.borderHairline);
        appendLocalText(buf, typeface, 1115.0, 582.0, 9.6, "Next photos", inkPrimary, "center", 0.05);

        // ---------------- FLOOR: light-mode toggle + quick send FAB ----------------
        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.MessengerToggleLightTheme, 58.0, 622.0, 86.0, 52.0);
        appendLocalPanel(buf, 58.0, 622.0, 86.0, 52.0, 18.0,
            lightMode ? [0.97, 0.97, 0.98, 1.0] : rowFill,
            lightMode ? [0.80, 0.82, 0.86, 1.0] : theme.borderHairline);
        appendLocalText(buf, typeface, 58.0, 622.0, 11.5, lightMode ? "Dark" : "Light",
            lightMode ? [0.10, 0.11, 0.14, 1.0] : inkPrimary, "center", 0.06);

        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.MessengerSendQuickMessage, 150.0, 616.0, 52.0, 52.0);
        appendRingStroke(buf, 150.0, 616.0, 26.0, 2.5, accent);
        appendSurfaceDisc(buf, 150.0, 616.0, 22.0, accent);
        GaugeComponents.appendOrientedBar(buf, 150.0, 608.0, 150.0, 624.0, 3.0, [0.98, 0.99, 1.0, 1.0], 1.5);
        GaugeComponents.appendOrientedBar(buf, 142.0, 616.0, 158.0, 616.0, 3.0, [0.98, 0.99, 1.0, 1.0], 1.5);

        // Unread counter chip on the active thread rail
        appendSurfaceDisc(buf, 268.0, 148.0, 8.0, theme.criticalTint);
    }

    encodeEnergyPowertrainPage(buf, typeface, theme, reading, config)
    {
        GraphicalInterfaceWidgets.appendWindowHeader(
            buf, this.hitRegions, typeface, theme, 1280.0, "Energy v1.0.0", "Powertrain  |  charging  |  Voltcoin fill", false);

        const kPowertrainOptions = [
            { labelText: "Gas",      command: HmiCommand.SelectPowertrainGas },
            { labelText: "Diesel",   command: HmiCommand.SelectPowertrainDiesel },
            { labelText: "Hybrid",   command: HmiCommand.SelectPowertrainHybrid },
            { labelText: "Electric", command: HmiCommand.SelectPowertrainElectric },
        ];
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 640.0, 122.0, 680.0, 34.0,
            kPowertrainOptions, Math.min(config.energyPowertrainMode, 3), config.hoveredCommand);

        // Seven digital gauges
        const batteryReadout = `${Math.round((reading.fuelLevel01 ?? 0.0) * 100.0)} %`;
        const rangeReadout = `${Math.round(reading.estimatedRangeKm ?? 0.0)} km`;
        const motorReadout = `${Math.round(reading.oilCelsius ?? 0.0)} C`;
        const targetReadout = `${config.energyTargetChargePct} %`;
        const kGauges = [
            { centerX: 130.0,  label: "State of charge", fill01: 0.78, tint: [0.24, 0.86, 0.52, 1.0] },
            { centerX: 310.0,  label: "Range",           fill01: 0.68, tint: [0.24, 0.57, 1.00, 1.0] },
            { centerX: 490.0,  label: "Consumption",     fill01: 0.42, tint: [1.00, 0.82, 0.25, 1.0] },
            { centerX: 670.0,  label: "Motor temp",      fill01: 0.55, tint: [1.00, 0.45, 0.30, 1.0] },
            { centerX: 850.0,  label: "Regen flow",      fill01: 0.33, tint: [0.24, 0.86, 0.52, 1.0] },
            { centerX: 1030.0, label: "Inverter",        fill01: 0.48, tint: [0.55, 0.36, 0.93, 1.0] },
            { centerX: 1210.0, label: "Target",          fill01: 0.90, tint: [0.24, 0.57, 1.00, 1.0] },
        ];
        for (let gauge = 0; gauge < kGauges.length; ++gauge)
        {
            const gaugeCx = kGauges[gauge].centerX;
            appendLocalPanel(
                buf, gaugeCx, 250.0, 164.0, 150.0, 16.0,
                theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96],
                theme.borderHairline);

            let valueText;
            if (gauge === 0)      valueText = batteryReadout;
            else if (gauge === 1) valueText = rangeReadout;
            else if (gauge === 3) valueText = motorReadout;
            else if (gauge === 6) valueText = targetReadout;
            else if (gauge === 2) valueText = "17.4";
            else if (gauge === 4) valueText = "42 kW";
            else                  valueText = "61 C";

            appendLocalText(buf, typeface, gaugeCx, 222.0, 19.0, valueText, theme.textPrimary, "center", 0.03);
            appendLocalText(buf, typeface, gaugeCx, 252.0, 9.6, kGauges[gauge].label, theme.textMuted, "center", 0.05);
            appendLocalPanel(buf, gaugeCx, 296.0, 128.0, 10.0, 5.0, theme.surfaceSubtle, theme.surfaceSubtle, 0.0);
            appendLocalPanel(
                buf, gaugeCx - 64.0 + 64.0 * kGauges[gauge].fill01, 296.0, 128.0 * kGauges[gauge].fill01, 10.0, 5.0,
                kGauges[gauge].tint, kGauges[gauge].tint, 0.0);
            appendRingStroke(buf, gaugeCx, 352.0, 26.0, 5.0, kGauges[gauge].tint);
            appendSurfaceDisc(buf, gaugeCx, 352.0, 16.0, theme.surfaceElevated);
        }

        // Charger selector + charge limit
        const kChargerOptions = [
            { labelText: "Home",        command: HmiCommand.SelectChargerOption0 },
            { labelText: "Public AC",   command: HmiCommand.SelectChargerOption1 },
            { labelText: "DC 150 kW",   command: HmiCommand.SelectChargerOption2 },
            { labelText: "Ultra 800V",  command: HmiCommand.SelectChargerOption3 },
        ];
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 400.0, 440.0, 620.0, 34.0,
            kChargerOptions, Math.min(config.energyChargerSelection, 3), config.hoveredCommand);

        GraphicalInterfaceWidgets.appendLabeledSlider(
            buf, this.hitRegions, typeface, theme,
            HmiCommand.StepChargeLimitDown, HmiCommand.StepChargeLimitUp,
            90.0, 516.0, 620.0, `${config.energyTargetChargePct}`, "%",
            ((config.energyTargetChargePct ?? 90) - 50.0) / 50.0, theme.positiveTint);
        appendLocalText(buf, typeface, 400.0, 486.0, 10.5, "Charge Limit", theme.textSecondary, "center", 0.08);

        // Charging session control
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.TriggerChargingSession, {
                centerX: 1080.0, centerY: 516.0, widthPx: 360.0, heightPx: 54.0,
                labelText: config.energyChargingSessionActive ? "Stop Charging Session" : "Start Charging Session",
                visualStyle: config.energyChargingSessionActive ? "accent" : "contrast",
                accentTint: theme.positiveTint,
            }, theme);

        // Voltcoin fill + live session line
        appendLocalPanel(
            buf, 640.0, 610.0, 1160.0, 74.0, 16.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.078, 0.083, 0.098, 0.96],
            theme.borderHairline);
        const sessionLine = config.energyChargingSessionActive
            ? `Charging at 148 kW  |  ${(42.0).toFixed(1)} minutes to ${config.energyTargetChargePct} %  |  session live`
            : `Idle  |  target ${config.energyTargetChargePct} %  |  connector locked at bay 3`;
        appendLocalText(
            buf, typeface, 640.0, 610.0, 12.0, sessionLine,
            config.energyChargingSessionActive ? theme.positiveTint : theme.textSecondary,
            "center", 0.04);
    }

    encodeCockpitClusterPage(buf, typeface, theme, reading, config)
    {
        GraphicalInterfaceWidgets.appendWindowHeader(
            buf, this.hitRegions, typeface, theme, 1280.0, "Cockpit v1.0.0", "Live 5-cluster GPU selector  |  display controls", false);

        const kModes = [
            { labelText: "Live",  command: HmiCommand.SelectCockpitModeLive },
            { labelText: "Sweep", command: HmiCommand.SelectCockpitModeSweep },
            { labelText: "Idle",  command: HmiCommand.SelectCockpitModeIdle },
        ];
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 640.0, 122.0, 540.0, 34.0,
            kModes, Math.min(config.cockpitPreviewMode, 2), config.hoveredCommand);

        // Concentric sport dial preview
        appendLocalPanel(
            buf, 400.0, 400.0, 660.0, 460.0, 20.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.070, 0.075, 0.090, 0.97],
            theme.borderHairline);

        GaugeComponents.appendCircularArc(buf, {
            centerX: 400.0, centerY: 400.0,
            innerRadiusPx: 128.0, outerRadiusPx: 152.0,
            startAngleRad: Math.PI * 0.75,
            sweepAngleRad: Math.PI * 1.5,
            roundCaps: false,
            startColor: [0.16, 0.17, 0.20, 1.0],
            endColor: [0.16, 0.17, 0.20, 1.0],
        });

        const rpm01 = Math.max(0.01, Math.min(1.0, (reading.engineRpm ?? 0.0) / Math.max(1.0, reading.redlineRpm ?? 7500.0)));
        GaugeComponents.appendCircularArc(buf, {
            centerX: 400.0, centerY: 400.0,
            innerRadiusPx: 128.0, outerRadiusPx: 152.0,
            startAngleRad: Math.PI * 0.75,
            sweepAngleRad: Math.PI * 1.5 * rpm01,
            roundCaps: false,
            startColor: theme.accentPrimary,
            endColor: theme.criticalTint,
        });

        for (let tick = 0; tick <= 20; ++tick)
        {
            const angle = Math.PI * 0.75 + Math.PI * 1.5 * (tick / 20.0);
            const cosA = Math.cos(angle);
            const sinA = Math.sin(angle);
            GaugeComponents.appendOrientedBar(
                buf,
                400.0 + cosA * 116.0, 400.0 + sinA * 116.0,
                400.0 + cosA * 124.0, 400.0 + sinA * 124.0,
                (tick % 5 === 0) ? 3.0 : 1.6, theme.textSecondary, 1.0);
        }

        appendLocalText(buf, typeface, 400.0, 388.0, 54.0, `${Math.round(reading.speedKph ?? 0.0)}`, theme.textPrimary, "center", 0.02);
        appendLocalText(buf, typeface, 400.0, 434.0, 12.0, "km/h", theme.textMuted, "center", 0.14);
        const gear = reading.activeGear ?? 0;
        const dialGear = gear < 0 ? "R" : (gear === 0 ? "N" : `GEAR ${gear}`);
        appendLocalText(buf, typeface, 400.0, 508.0, 14.0, dialGear, theme.accentSecondary, "center", 0.12);
        appendLocalText(buf, typeface, 400.0, 548.0, 11.0,
            `${Math.round(reading.engineRpm ?? 0.0)} rpm  |  redline ${Math.round(reading.redlineRpm ?? 7500.0)}`,
            theme.textMuted, "center", 0.04);

        let modeLabel = "Live rendering";
        if (config.cockpitPreviewMode === 1) modeLabel = "Calibration sweep";
        else if (config.cockpitPreviewMode === 2) modeLabel = "Idle standby";
        appendLocalText(buf, typeface, 400.0, 620.0, 11.5, modeLabel, theme.textSecondary, "center", 0.08);

        // Cluster theme selector rail
        appendLocalPanel(
            buf, 1000.0, 400.0, 520.0, 460.0, 20.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96],
            theme.borderHairline);
        appendLocalText(buf, typeface, 770.0, 200.0, 13.0, "Cluster Themes", theme.textPrimary, "left", 0.08);

        const kClusterThemes = [
            "Sport Chrono G-Force", "Apex Hockey Ribbon", "Luxury Filigree", "Cobalt Dual Dial", "Grand Tourer Quad",
        ];
        for (let cluster = 0; cluster < kClusterThemes.length; ++cluster)
        {
            const rowCy = 260.0 + cluster * 66.0;
            const active = (config.clusterTheme === cluster);
            appendLocalPanel(
                buf, 1000.0, rowCy, 470.0, 54.0, 13.0,
                active ? [0.16, 0.20, 0.30, 1.0]
                       : (theme.lightAppearance ? [0.96, 0.965, 0.975, 1.0] : [0.10, 0.105, 0.122, 1.0]),
                active ? theme.accentPrimary : theme.borderHairline);
            GraphicalInterfaceWidgets.registerInteractiveZone(
                this.hitRegions, HmiCommand.ThemeSelectCluster0 + cluster, 1000.0, rowCy, 470.0, 54.0);
            appendLocalText(
                buf, typeface, 1000.0, rowCy, 12.5, kClusterThemes[cluster],
                active ? theme.textPrimary : theme.textSecondary, "center", 0.05);
        }

        // Dashboard widget layout cycler
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.ThemeCycleDashWidgets, {
                centerX: 1000.0, centerY: 616.0, widthPx: 470.0, heightPx: 46.0,
                labelText: "Cycle Dashboard Widgets",
            }, theme);
    }

    encodeRecentOverviewPage(buf, typeface, theme, reading, config)
    {
        appendLocalText(
            buf, typeface, 64.0, 76.0, 14.0, "Recent applications",
            [0.95, 0.96, 0.99, 1.0], "left", 0.12);

        const kRecents = [
            { iconKind: FrontierAppIconKind.Paint,      title: "Paint",     caption: "Skins, zones & live turntable",  command: HmiCommand.LaunchCarCustomizerApp },
            { iconKind: FrontierAppIconKind.Messages,   title: "Messages",  caption: "Crew threads, calls & quick sends", command: HmiCommand.LaunchMessagingApp },
            { iconKind: FrontierAppIconKind.Marketplace, title: "Market",   caption: "Featured drops & magazines",      command: HmiCommand.LaunchApplicationMarket },
            { iconKind: FrontierAppIconKind.Tune,       title: "Tune",      caption: "8-bench dyno & chassis setup",     command: HmiCommand.SelectPageDynamics },
        ];

        for (let idx = 0; idx < kRecents.length; ++idx)
        {
            const cx      = 186.0 + idx * 302.0;
            const hovered = (config.hoveredCommand === kRecents[idx].command);

            GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, kRecents[idx].command, cx, 338.0, 276.0, 388.0);

            GraphicalInterfaceWidgets.appendCircularAppIcon(
                buf, null, typeface, theme, HmiCommand.None, {
                    centerX: cx - 106.0, centerY: 136.0,
                    diameterPx: 34.0,
                    iconKind: kRecents[idx].iconKind,
                    captionText: "",
                    hoveredFocus: false,
                    updateDotActive: false,
                });
            appendLocalText(
                buf, typeface, cx - 76.0, 136.0, 11.8, kRecents[idx].title,
                [0.95, 0.96, 0.99, 1.0], "left", 0.10);

            GaugeComponents.appendRoundedPanel(buf, {
                centerX: cx,
                centerY: 358.0,
                widthPx: 276.0, heightPx: 356.0, cornerRadiusPx: 26.0,
                borderThicknessPx: hovered ? 1.8 : 1.0, gradientMode: 1.0,
                primaryColor: [0.10, 0.12, 0.18, 0.96],
                secondaryColor: hovered ? theme.accentPrimary : [0.07, 0.09, 0.14, 0.98],
            });

            // Miniature page preview inside the sheet
            appendLocalPanel(buf, cx, 268.0, 244.0, 96.0, 12.0, [0.16, 0.20, 0.30, 0.9], [0.30, 0.36, 0.48, 0.5]);
            appendSurfaceDisc(buf, cx - 76.0, 316.0, 22.0, theme.accentPrimary);
            appendLocalPanel(buf, cx + 40.0, 316.0, 130.0, 10.0, 5.0, [0.30, 0.34, 0.44, 0.9], [0.30, 0.34, 0.44, 0.9], 0.0);
            appendLocalPanel(buf, cx + 10.0, 380.0, 200.0, 44.0, 10.0, [0.13, 0.15, 0.21, 0.95], [0.24, 0.28, 0.38, 0.6]);
            appendLocalPanel(buf, cx + 10.0, 440.0, 200.0, 44.0, 10.0, [0.13, 0.15, 0.21, 0.95], [0.24, 0.28, 0.38, 0.6]);
            appendLocalPanel(buf, cx, 510.0, 244.0, 130.0, 12.0, [0.11, 0.13, 0.19, 0.95], [0.24, 0.28, 0.38, 0.5]);

            appendLocalText(
                buf, typeface, cx, 560.0, 12.5, kRecents[idx].caption,
                [0.72, 0.80, 0.92, 0.92], "center", 0.15);
        }

        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.OpenAppLauncherGrid, {
                centerX: 640.0, centerY: 598.0, widthPx: 200.0, heightPx: 42.0,
                labelText: "Home screen",
            }, theme);
    }

    encodeWalletFinancePage(buf, typeface, theme, reading, config)
    {
        GraphicalInterfaceWidgets.appendWindowHeader(
            buf, this.hitRegions, typeface, theme, 1280.0, "Wallet v1.0.0", "Frontier Pay  |  tiers & digital funds", false);

        const kSections = [
            { labelText: "Wallet",  command: HmiCommand.SelectWalletSection0 },
            { labelText: "Cards",   command: HmiCommand.SelectWalletSection1 },
            { labelText: "History", command: HmiCommand.SelectWalletSection2 },
        ];
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 640.0, 122.0, 540.0, 32.0,
            kSections, Math.min(config.walletSectionTab, 2), config.hoveredCommand);

        const kTierNames = ["Carbon", "Titanium", "Aurum", "Iridium"];

        // Frontier Pay plate visual
        GaugeComponents.appendRoundedPanel(buf, {
            centerX: 400.0, centerY: 290.0,
            widthPx: 560.0, heightPx: 240.0, cornerRadiusPx: 26.0,
            borderThicknessPx: 1.0, gradientMode: 1.0,
            primaryColor: [0.16, 0.18, 0.24, 0.99],
            secondaryColor: [0.30, 0.24, 0.42, 0.99],
        });
        appendLocalText(buf, typeface, 160.0, 216.0, 13.0, "FRONTIER PAY", [0.86, 0.88, 0.95, 0.95], "left", 0.24);
        appendLocalText(buf, typeface, 160.0, 268.0, 22.0, kTierNames[Math.min(config.walletTierSelection, 3)], [0.97, 0.98, 1.0, 1.0], "left", 0.10);
        appendLocalText(buf, typeface, 160.0, 330.0, 17.0, "5412  \u2022\u2022\u2022\u2022  \u2022\u2022\u2022\u2022  4471", [0.82, 0.85, 0.93, 0.95], "left", 0.14);
        appendLocalText(buf, typeface, 160.0, 396.0, 11.0, "VALID THRU 11/30  |  VRV KOVAC", [0.62, 0.66, 0.76, 0.92], "left", 0.10);
        appendRingStroke(buf, 660.0, 240.0, 34.0, 3.0, [1.0, 0.84, 0.35, 0.9]);
        appendRingStroke(buf, 700.0, 240.0, 34.0, 3.0, [0.90, 0.90, 0.95, 0.9]);

        // Tier selector
        const kTierOptions = [
            { labelText: "Carbon",   command: HmiCommand.SelectWalletTier0 },
            { labelText: "Titanium", command: HmiCommand.SelectWalletTier1 },
            { labelText: "Aurum",    command: HmiCommand.SelectWalletTier2 },
            { labelText: "Iridium",  command: HmiCommand.SelectWalletTier3 },
        ];
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 400.0, 440.0, 540.0, 34.0,
            kTierOptions, Math.min(config.walletTierSelection, 3), config.hoveredCommand);

        // Deposit capsule
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.WalletDepositDemoFunds, {
                centerX: 400.0, centerY: 506.0, widthPx: 540.0, heightPx: 48.0,
                labelText: "Deposit $500 Demo Funds", visualStyle: "contrast",
            }, theme);

        // Digital fund balances
        appendLocalPanel(
            buf, 990.0, 290.0, 500.0, 240.0, 18.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96],
            theme.borderHairline);
        appendLocalText(buf, typeface, 770.0, 196.0, 13.0, "Digital Funds", theme.textPrimary, "left", 0.08);

        const kFunds = [
            { centerY: 250.0, symbol: "Epic Coin", tint: [0.55, 0.36, 0.93, 1.0] },
            { centerY: 310.0, symbol: "Pigment",   tint: [0.24, 0.57, 1.00, 1.0] },
            { centerY: 370.0, symbol: "Voltcoin",  tint: [0.24, 0.86, 0.52, 1.0] },
            { centerY: 430.0, symbol: "Fiat",      tint: [1.00, 0.82, 0.25, 1.0] },
        ];
        const kFundAmounts = [
            `${config.walletEpicCoinBalance} EPC`,
            `${config.walletPigmentBalance} PGM`,
            `${(config.walletVoltCoinBalance ?? 0.0).toFixed(1)} VLT`,
            `$${(config.walletBalanceDollars ?? 0.0).toFixed(2)}`,
        ];
        for (let fund = 0; fund < kFunds.length; ++fund)
        {
            appendSurfaceDisc(buf, 800.0, kFunds[fund].centerY, 9.0, kFunds[fund].tint);
            appendLocalText(buf, typeface, 824.0, kFunds[fund].centerY, 12.5, kFunds[fund].symbol, theme.textPrimary, "left", 0.05);
            appendLocalText(buf, typeface, 1440.0, kFunds[fund].centerY, 13.5, kFundAmounts[fund], theme.textPrimary, "right", 0.04);
            if (fund + 1 < kFunds.length)
            {
                GaugeComponents.appendOrientedBar(
                    buf, 790.0, kFunds[fund].centerY + 26.0, 1170.0, kFunds[fund].centerY + 26.0, 1.0, theme.borderHairline, 0.5);
            }
        }

        // Account tier perks
        appendLocalPanel(
            buf, 990.0, 506.0, 500.0, 110.0, 18.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.078, 0.083, 0.098, 0.96],
            theme.borderHairline);
        appendLocalText(buf, typeface, 770.0, 468.0, 11.5, "Tier Perks", theme.textSecondary, "left", 0.08);
        appendLocalText(buf, typeface, 770.0, 500.0, 10.5, "Priority charging bays  |  Track-day insurance", theme.textMuted, "left", 0.04);
        appendLocalText(buf, typeface, 770.0, 528.0, 10.5, "Concierge detailing  |  Geo-fence valet", theme.textMuted, "left", 0.04);

        appendLocalText(
            buf, typeface, 640.0, 622.0, 12.0, `Household float  $${(config.walletBalanceDollars ?? 0.0).toFixed(2)}`,
            theme.accentSecondary, "center", 0.05);
    }

    encodeSettingsPreferencesPage(buf, typeface, theme, reading, config)
    {
        const accent = GraphicalInterfaceWidgets.queryAmbientAccentTint(config.cabinAmbientColorIndex);

        GraphicalInterfaceWidgets.appendWindowHeader(
            buf, this.hitRegions, typeface, theme, 1280.0, "Settings v3.7.2", "Graphite shell preferences  |  11 pages", false);

        // Left navigation rail (visual only, mirrors settingsPageIndex)
        appendLocalPanel(
            buf, 200.0, 400.0, 280.0, 480.0, 18.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96],
            theme.borderHairline);
        const kSettingsPages = ["Connection", "Display", "Wallpaper", "Sound", "Vehicle", "About"];
        for (let page = 0; page < kSettingsPages.length; ++page)
        {
            const rowCy = 176.0 + page * 62.0;
            const active = (page === Math.min(config.settingsPageIndex, 5));
            if (active)
            {
                appendLocalPanel(buf, 200.0, rowCy, 250.0, 48.0, 12.0, theme.surfaceElevated, theme.accentPrimary);
            }
            appendLocalText(
                buf, typeface, 200.0, rowCy, 13.0, kSettingsPages[page],
                active ? theme.textPrimary : theme.textSecondary, "center", 0.05);
        }

        // Theme selection cards: Graphite / Black OLED / Light Day
        appendLocalText(buf, typeface, 420.0, 166.0, 12.5, "System Theme", theme.textPrimary, "left", 0.08);
        const kThemeSwatches = [
            { centerX: 600.0,  name: "Graphite",   detail: "Soft dark shell",   command: HmiCommand.SelectAmbientSwatch0, accentTint: [0.055, 0.055, 0.065, 1.0] },
            { centerX: 900.0,  name: "Black OLED", detail: "True black canvas", command: HmiCommand.SelectAmbientSwatch1, accentTint: [0.000, 0.000, 0.000, 1.0] },
            { centerX: 1200.0, name: "Light Day",  detail: "High-key daylight", command: HmiCommand.SelectAmbientSwatch2, accentTint: [0.933, 0.933, 0.945, 1.0] },
        ];
        for (const readout of kThemeSwatches)
        {
            const active = (config.frontierThemeMode === (readout.command - HmiCommand.SelectAmbientSwatch0));
            appendLocalPanel(
                buf, readout.centerX, 240.0, 260.0, 110.0, 16.0,
                theme.lightAppearance ? [1.0, 1.0, 1.0, 0.97] : [0.088, 0.093, 0.108, 0.97],
                active ? theme.accentPrimary : theme.borderHairline);
            GraphicalInterfaceWidgets.registerInteractiveZone(
                this.hitRegions, readout.command, readout.centerX, 240.0, 260.0, 110.0);
            appendSurfaceDisc(buf, readout.centerX - 92.0, 240.0, 26.0, readout.accentTint);
            appendRingStroke(buf, readout.centerX - 92.0, 240.0, 30.0, 1.6, theme.borderHairline);
            appendLocalText(buf, typeface, readout.centerX + 20.0, 230.0, 14.0, readout.name, theme.textPrimary, "left", 0.05);
            appendLocalText(buf, typeface, readout.centerX + 20.0, 254.0, 9.6, readout.detail, theme.textMuted, "left", 0.04);
            if (active)
            {
                appendLocalText(buf, typeface, readout.centerX + 108.0, 286.0, 9.4, "Active", theme.accentSecondary, "left", 0.08);
            }
        }

        // Ambient accent swatches
        appendLocalText(buf, typeface, 420.0, 346.0, 12.5, "Ambient Accent", theme.textPrimary, "left", 0.08);
        for (let swatch = 0; swatch < 5; ++swatch)
        {
            const swatchCx = 470.0 + swatch * 78.0;
            const swatchCommand = HmiCommand.SelectAmbientSwatch0 + swatch;
            GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, swatchCommand, swatchCx, 386.0, 66.0, 66.0);
            appendSurfaceDisc(buf, swatchCx, 386.0, 20.0, GraphicalInterfaceWidgets.queryAmbientAccentTint(swatch));
            if (config.cabinAmbientColorIndex === swatch)
            {
                appendRingStroke(buf, swatchCx, 386.0, 27.0, 2.2, theme.textPrimary);
            }
        }

        // Preference switches
        const kPreferences = [
            { centerX: 640.0,  centerY: 470.0, title: "Welcome Carpet", command: HmiCommand.ToggleWelcomeCarpet,    engaged: config.welcomeLightCarpetActive },
            { centerX: 1040.0, centerY: 470.0, title: "Night Amber",    command: HmiCommand.ToggleDaytimeSignature, engaged: config.nightAmberTintActive },
            { centerX: 640.0,  centerY: 534.0, title: "Windshield HUD", command: HmiCommand.ToggleWindshieldHud,    engaged: config.windshieldHudEnabled },
            { centerX: 1040.0, centerY: 534.0, title: "Media Shuffle",  command: HmiCommand.ToggleMediaShuffle,     engaged: config.mediaShuffleEnabled },
        ];
        for (const pref of kPreferences)
        {
            appendLocalPanel(
                buf, pref.centerX, pref.centerY, 360.0, 52.0, 14.0,
                theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.10, 0.105, 0.122, 0.96],
                theme.borderHairline);
            appendLocalText(buf, typeface, pref.centerX - 160.0, pref.centerY, 12.0, pref.title, theme.textPrimary, "left", 0.04);
            GraphicalInterfaceWidgets.appendSwitchControl(
                buf, this.hitRegions, theme, pref.command, pref.centerX + 140.0, pref.centerY, pref.engaged,
                config.hoveredCommand === pref.command);
        }

        // Master volume slider + factory reset plate
        appendLocalText(buf, typeface, 420.0, 592.0, 11.5, "Master Volume", theme.textSecondary, "left", 0.08);
        GraphicalInterfaceWidgets.appendLabeledSlider(
            buf, this.hitRegions, typeface, theme,
            HmiCommand.StepVolumeDown, HmiCommand.StepVolumeUp,
            420.0, 626.0, 520.0, `${config.masterVolumePercent}`, "%",
            config.masterVolumePercent / 100.0, accent);

        appendLocalPanel(buf, 1120.0, 626.0, 240.0, 42.0, 14.0, theme.surfaceSubtle, theme.borderHairline);
        appendLocalText(buf, typeface, 1120.0, 620.0, 10.5, "FrontierOS 3.7.2", theme.textSecondary, "center", 0.06);
        appendLocalText(buf, typeface, 1120.0, 640.0, 8.8, "Build 2026.11.30-graphite", theme.textMuted, "center", 0.04);
    }

    encodeGalleryViewerPage(buf, typeface, theme, reading, config)
    {
        GraphicalInterfaceWidgets.appendWindowHeader(
            buf, this.hitRegions, typeface, theme, 1280.0, "Gallery v1.0.0", "Studio captures  |  vehicle photography", false);

        const kTiles = [
            { centerX: 240.0,  centerY: 220.0, caption: "Apex GT studio",   tintA: [0.14, 0.18, 0.30, 1.0], tintB: [0.30, 0.24, 0.48, 1.0] },
            { centerX: 560.0,  centerY: 220.0, caption: "Touge night run",   tintA: [0.10, 0.22, 0.26, 1.0], tintB: [0.16, 0.42, 0.48, 1.0] },
            { centerX: 880.0,  centerY: 220.0, caption: "Rim macro",         tintA: [0.24, 0.20, 0.14, 1.0], tintB: [0.52, 0.40, 0.22, 1.0] },
            { centerX: 1200.0, centerY: 220.0, caption: "Cabin ambient",     tintA: [0.26, 0.14, 0.24, 1.0], tintB: [0.52, 0.26, 0.44, 1.0] },
            { centerX: 240.0,  centerY: 440.0, caption: "Sunset silhouette", tintA: [0.32, 0.18, 0.12, 1.0], tintB: [0.72, 0.42, 0.20, 1.0] },
            { centerX: 560.0,  centerY: 440.0, caption: "Rain slick tarmac", tintA: [0.12, 0.14, 0.20, 1.0], tintB: [0.26, 0.32, 0.44, 1.0] },
            { centerX: 880.0,  centerY: 440.0, caption: "Brake glow",        tintA: [0.30, 0.10, 0.10, 1.0], tintB: [0.70, 0.26, 0.18, 1.0] },
            { centerX: 1200.0, centerY: 440.0, caption: "Welcome carpet",    tintA: [0.16, 0.12, 0.30, 1.0], tintB: [0.36, 0.26, 0.58, 1.0] },
        ];

        for (let tile = 0; tile < kTiles.length; ++tile)
        {
            const selectable = (tile < 5);
            const active = selectable && (config.storageSelectedIndex === tile);
            GaugeComponents.appendRoundedPanel(buf, {
                centerX: kTiles[tile].centerX,
                centerY: kTiles[tile].centerY,
                widthPx: 288.0, heightPx: 176.0, cornerRadiusPx: 18.0,
                borderThicknessPx: active ? 2.0 : 1.0, gradientMode: 1.0,
                primaryColor: kTiles[tile].tintA,
                secondaryColor: kTiles[tile].tintB,
            });

            if (selectable)
            {
                GraphicalInterfaceWidgets.registerInteractiveZone(
                    this.hitRegions, HmiCommand.StorageSelectSlot0 + tile,
                    kTiles[tile].centerX, kTiles[tile].centerY, 288.0, 176.0);
            }
            if (active)
            {
                appendRingStroke(buf, kTiles[tile].centerX, kTiles[tile].centerY, 96.0, 3.0, theme.accentPrimary);
            }

            // Backdrop edge + subject silhouette so each tile reads as a photograph
            GaugeComponents.appendOrientedBar(
                buf,
                kTiles[tile].centerX - 130.0, kTiles[tile].centerY + 18.0,
                kTiles[tile].centerX + 130.0, kTiles[tile].centerY + 18.0,
                1.4, [1.0, 1.0, 1.0, 0.28], 0.7);
            appendSurfaceDisc(buf, kTiles[tile].centerX + 84.0, kTiles[tile].centerY - 44.0, 16.0, [1.0, 0.92, 0.72, 0.85]);
            appendLocalText(
                buf, typeface, kTiles[tile].centerX, kTiles[tile].centerY + 58.0, 11.5, kTiles[tile].caption,
                [0.95, 0.96, 0.99, 0.96], "center", 0.05);
            appendLocalText(
                buf, typeface, kTiles[tile].centerX, kTiles[tile].centerY + 78.0, 9.2, "10:24  |  48 MP",
                [0.72, 0.76, 0.86, 0.85], "center", 0.06);
        }

        // Set-as-wallpaper command + count
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.ToggleWelcomeCarpet, {
                centerX: 400.0, centerY: 606.0, widthPx: 460.0, heightPx: 48.0,
                labelText: config.carHomeWallpaperActive ? "Home Wallpaper Assigned" : "Set Selected As Home Wallpaper",
                visualStyle: config.carHomeWallpaperActive ? "accent" : "contrast",
            }, theme);

        appendLocalText(buf, typeface, 900.0, 606.0, 12.0, "8 captures  |  synced to cloud", theme.textSecondary, "left", 0.05);
        appendLocalText(buf, typeface, 900.0, 632.0, 9.8, "Studio renders refresh after every Paint apply", theme.textMuted, "left", 0.04);
    }

    encodeExchangeConverterPage(buf, typeface, theme, reading, config)
    {
        GraphicalInterfaceWidgets.appendWindowHeader(
            buf, this.hitRegions, typeface, theme, 1280.0, "Exchange v1.0.0", "5-currency swap  |  live conversion keypad", false);

        const kCoinNames = ["EPC", "PGM", "PXL", "GRD", "VLT"];

        // Swap bar: sell chip -> swap -> buy chip
        appendLocalPanel(
            buf, 640.0, 190.0, 1160.0, 110.0, 20.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96],
            theme.borderHairline);

        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.CycleExchangeSellCoin, {
                centerX: 320.0, centerY: 190.0, widthPx: 340.0, heightPx: 64.0,
                labelText: kCoinNames[Math.min(config.exchangeSellCoinIndex, 4)],
                textScalePx: 17.0,
            }, theme);
        appendLocalText(buf, typeface, 320.0, 146.0, 10.0, "You sell", theme.textMuted, "center", 0.06);

        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.SwapExchangeCurrencies, {
                centerX: 640.0, centerY: 190.0, widthPx: 96.0, heightPx: 64.0,
                labelText: "Swap", visualStyle: "accent", textScalePx: 20.0,
            }, theme);

        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.CycleExchangeBuyCoin, {
                centerX: 960.0, centerY: 190.0, widthPx: 340.0, heightPx: 64.0,
                labelText: kCoinNames[Math.min(config.exchangeBuyCoinIndex, 4)],
                textScalePx: 17.0,
            }, theme);
        appendLocalText(buf, typeface, 960.0, 146.0, 10.0, "You buy", theme.textMuted, "center", 0.06);

        // Quantity readout + presets
        const quantityReadout =
            `${(config.exchangeInputQuantity ?? 0.0).toFixed(2)} ${kCoinNames[Math.min(config.exchangeSellCoinIndex, 4)]}`;
        appendLocalText(buf, typeface, 640.0, 288.0, 34.0, quantityReadout, theme.textPrimary, "center", 0.02);

        const kPresets = [
            { centerX: 260.0,  label: "25%",   command: HmiCommand.ExchangePresetQuarter },
            { centerX: 450.0,  label: "50%",   command: HmiCommand.ExchangePresetHalf },
            { centerX: 640.0,  label: "75%",   command: HmiCommand.ExchangePresetThreeQuarter },
            { centerX: 830.0,  label: "Max",   command: HmiCommand.ExchangePresetMaximum },
            { centerX: 1020.0, label: "Clear", command: HmiCommand.ExchangeClearInput },
        ];
        for (const preset of kPresets)
        {
            GraphicalInterfaceWidgets.appendCommandCapsule(
                buf, this.hitRegions, typeface, preset.command, {
                    centerX: preset.centerX, centerY: 340.0, widthPx: 150.0, heightPx: 38.0,
                    labelText: preset.label, visualStyle: "outline",
                }, theme);
        }

        // 3x2 conversion keypad
        const kKeypadKeys = [
            { centerX: 300.0, centerY: 430.0, label: "1",  command: HmiCommand.ExchangeDigit1 },
            { centerX: 500.0, centerY: 430.0, label: "2",  command: HmiCommand.ExchangeDigit2 },
            { centerX: 700.0, centerY: 430.0, label: "3",  command: HmiCommand.ExchangeDigit3 },
            { centerX: 300.0, centerY: 510.0, label: "4",  command: HmiCommand.ExchangeDigit4 },
            { centerX: 500.0, centerY: 510.0, label: "00", command: HmiCommand.None },
            { centerX: 700.0, centerY: 510.0, label: ".",  command: HmiCommand.ExchangeClearInput },
        ];
        for (const key of kKeypadKeys)
        {
            GraphicalInterfaceWidgets.appendCommandCapsule(
                buf, this.hitRegions, typeface, key.command, {
                    centerX: key.centerX, centerY: key.centerY, widthPx: 160.0, heightPx: 60.0,
                    labelText: key.label, textScalePx: 18.0,
                }, theme);
        }

        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.ExchangeExecuteSwap, {
                centerX: 940.0, centerY: 470.0, widthPx: 300.0, heightPx: 120.0,
                labelText: "Execute Swap", visualStyle: "contrast", textScalePx: 17.0,
            }, theme);

        // Live rainbow spectrum rate chart
        GaugeComponents.appendRoundedPanel(buf, {
            centerX: 940.0, centerY: 596.0,
            widthPx: 300.0, heightPx: 90.0, cornerRadiusPx: 14.0,
            borderThicknessPx: 0.0, gradientMode: 5.0, // BoxGradientDirection::RainbowSpectrum
            primaryColor: [1.0, 1.0, 1.0, 0.92],
            secondaryColor: [1.0, 1.0, 1.0, 0.92],
        });
        appendLocalText(buf, typeface, 940.0, 596.0, 12.0, "VLT / EPC  +2.41%", [0.05, 0.06, 0.09, 0.95], "center", 0.04);

        appendLocalText(buf, typeface, 300.0, 596.0, 11.0, "Rate feed", theme.textSecondary, "left", 0.08);
        appendLocalText(buf, typeface, 300.0, 624.0, 9.8, "CoinGecko mirror  |  15 s cadence", theme.textMuted, "left", 0.04);
        appendLocalText(buf, typeface, 300.0, 650.0, 9.8, "Settlement clears instantly on Frontier Ledger", theme.textMuted, "left", 0.04);
    }

    encodeMarketplacePage(buf, typeface, theme, reading, config)
    {
        GraphicalInterfaceWidgets.appendWindowHeader(
            buf, this.hitRegions, typeface, theme, 1280.0, "Marketplace v41.2.0", "Featured drops  |  automotive magazines", false);

        const kFilterChips = [
            { labelText: "All",     command: HmiCommand.MarketFilterAll },
            { labelText: "Driving", command: HmiCommand.MarketFilterDriving },
            { labelText: "Media",   command: HmiCommand.MarketFilterMedia },
        ];
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 640.0, 122.0, 480.0, 32.0,
            kFilterChips, Math.min(config.marketCategoryIndex, 2), config.hoveredCommand);

        // Featured hero plate (slot 0)
        GaugeComponents.appendRoundedPanel(buf, {
            centerX: 640.0, centerY: 212.0,
            widthPx: 1160.0, heightPx: 110.0, cornerRadiusPx: 18.0,
            borderThicknessPx: 0.0, gradientMode: 1.0,
            primaryColor: [0.13, 0.10, 0.28, 1.0],
            secondaryColor: [0.30, 0.14, 0.42, 1.0],
        });
        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.MarketTriggerSlot0, 640.0, 212.0, 1160.0, 110.0);
        appendLocalText(buf, typeface, 110.0, 184.0, 10.0, "FEATURED", theme.warningTint, "left", 0.20);
        appendLocalText(buf, typeface, 110.0, 216.0, 20.0, kMarketplaceSlots[0].title, [0.97, 0.98, 1.0, 1.0], "left", 0.03);
        const heroMeta = `${kMarketplaceSlots[0].publisher}  |  ${kMarketplaceSlots[0].sizeTag}  |  ${kMarketplaceSlots[0].priceTag}`;
        appendLocalText(buf, typeface, 110.0, 248.0, 11.0, heroMeta, [0.78, 0.80, 0.90, 0.95], "left", 0.04);

        if ((config.marketInstalledMask & 1) !== 0)
        {
            appendLocalText(buf, typeface, 1150.0, 216.0, 12.0, "Installed", theme.positiveTint, "right", 0.06);
        }
        else if (config.marketDownloadingSlot === 0)
        {
            appendLocalPanel(buf, 1000.0, 276.0, 300.0, 10.0, 5.0, [0.05, 0.05, 0.07, 0.7], [0.05, 0.05, 0.07, 0.7], 0.0);
            const heroProgress = Math.max(0.02, Math.min(1.0, config.marketDownloadProgress01 ?? 0.0));
            appendLocalPanel(
                buf, 850.0 + 150.0 * heroProgress, 276.0, 300.0 * heroProgress, 10.0, 5.0,
                theme.accentPrimary, theme.accentPrimary, 0.0);
        }
        else
        {
            appendLocalText(buf, typeface, 1150.0, 216.0, 12.0, "Install", theme.accentSecondary, "right", 0.06);
        }

        // 3 x 4 grid of marketplace cards (slots 1..5 rendered like the C++ bench)
        for (let slot = 1; slot < 6; ++slot)
        {
            const col = (slot - 1) % 3;
            const row = Math.floor((slot - 1) / 3);
            const cardCx = 240.0 + col * 400.0;
            const cardCy = 330.0 + row * 84.0;
            const installed = (config.marketInstalledMask & (1 << slot)) !== 0;
            const downloading = (config.marketDownloadingSlot === slot);

            appendLocalPanel(
                buf, cardCx, cardCy, 360.0, 76.0, 14.0,
                theme.lightAppearance ? [1.0, 1.0, 1.0, 0.97] : [0.088, 0.093, 0.108, 0.97],
                downloading ? theme.accentPrimary : theme.borderHairline);
            GraphicalInterfaceWidgets.registerInteractiveZone(
                this.hitRegions, HmiCommand.MarketTriggerSlot0 + slot, cardCx, cardCy, 360.0, 76.0);
            appendLocalText(buf, typeface, cardCx - 160.0, cardCy - 16.0, 12.0, kMarketplaceSlots[slot].title, theme.textPrimary, "left", 0.03);
            const cardMeta = `${kMarketplaceSlots[slot].publisher}  |  ${kMarketplaceSlots[slot].sizeTag}  |  ${kMarketplaceSlots[slot].priceTag}`;
            appendLocalText(buf, typeface, cardCx - 160.0, cardCy + 6.0, 9.4, cardMeta, theme.textMuted, "left", 0.03);

            if (installed)
            {
                appendLocalText(buf, typeface, cardCx + 150.0, cardCy + 24.0, 9.6, "Installed", theme.positiveTint, "right", 0.06);
            }
            else if (downloading)
            {
                appendLocalPanel(buf, cardCx, cardCy + 26.0, 200.0, 7.0, 3.5, theme.surfaceSubtle, theme.surfaceSubtle, 0.0);
                const progress = Math.max(0.03, Math.min(1.0, config.marketDownloadProgress01 ?? 0.0));
                appendLocalPanel(
                    buf, cardCx - 100.0 + 100.0 * progress, cardCy + 26.0, 200.0 * progress, 7.0, 3.5,
                    theme.accentPrimary, theme.accentPrimary, 0.0);
                appendLocalText(buf, typeface, cardCx + 150.0, cardCy - 16.0, 9.6, "Downloading", theme.accentSecondary, "right", 0.06);
            }
            else
            {
                appendLocalText(buf, typeface, cardCx + 150.0, cardCy + 24.0, 9.6, "Get", theme.accentSecondary, "right", 0.06);
            }
        }
    }

    encodePaintBenchPage(buf, typeface, theme, reading, config)
    {
        GraphicalInterfaceWidgets.appendWindowHeader(
            buf, this.hitRegions, typeface, theme, 1280.0, "Paint v2.3.0", "Skin library  |  8 zones  |  live turntable", false);

        GaugeComponents.appendStudioMeshViewport(buf, 560.0, 330.0, 760.0, 380.0, 24.0, false, 0.35);

        // Skin library column
        appendLocalText(buf, typeface, 60.0, 130.0, 12.0, "Skin Library", theme.textPrimary, "left", 0.08);
        const kSkinNames = ["Mirage", "Aurora", "Volcanic", "Midnight", "Verdant", "Solar", "Glacier"];
        const kSkinCommands = [
            HmiCommand.SelectPaintSkin0, HmiCommand.SelectPaintSkin1, HmiCommand.SelectPaintSkin2,
            HmiCommand.SelectPaintSkin3, HmiCommand.SelectPaintSkin4, HmiCommand.SelectPaintSkin5,
            HmiCommand.SelectPaintSkin6,
        ];
        for (let skin = 0; skin < kSkinNames.length; ++skin)
        {
            const rowCy = 168.0 + skin * 52.0;
            const active = (config.paintSkinIndex === skin);
            appendLocalPanel(
                buf, 165.0, rowCy, 210.0, 44.0, 12.0,
                active ? [0.195, 0.205, 0.235, 1.0]
                       : (theme.lightAppearance ? [0.96, 0.965, 0.975, 1.0] : [0.085, 0.090, 0.105, 1.0]),
                active ? theme.accentPrimary : theme.borderHairline);
            GraphicalInterfaceWidgets.registerInteractiveZone(
                this.hitRegions, kSkinCommands[skin], 165.0, rowCy, 210.0, 48.0);
            appendLocalText(
                buf, typeface, 165.0, rowCy, 11.5, kSkinNames[skin],
                active ? theme.textPrimary : theme.textSecondary, "center", 0.06);
        }

        // Night preview + camera presets
        appendLocalText(buf, typeface, 1000.0, 130.0, 12.0, "Studio View", theme.textPrimary, "left", 0.08);
        GraphicalInterfaceWidgets.appendSwitchControl(
            buf, this.hitRegions, theme, HmiCommand.TogglePaintNightPreview, 1180.0, 158.0,
            config.paintNightPreviewActive, config.hoveredCommand === HmiCommand.TogglePaintNightPreview);
        appendLocalText(buf, typeface, 1000.0, 158.0, 11.0, "Night Preview", theme.textSecondary, "left", 0.04);

        const kCameraOptions = [
            { labelText: "3/4",   command: HmiCommand.SelectCameraPreset0 },
            { labelText: "Side",  command: HmiCommand.SelectCameraPreset1 },
            { labelText: "Front", command: HmiCommand.SelectCameraPreset2 },
            { labelText: "Rear",  command: HmiCommand.SelectCameraPreset3 },
            { labelText: "Top",   command: HmiCommand.SelectCameraPreset4 },
        ];
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 1105.0, 200.0, 290.0, 30.0,
            kCameraOptions, Math.min(config.vehicleCameraAnglePreset, 4), config.hoveredCommand);

        // Zone chips + swatch wheel
        appendLocalText(buf, typeface, 60.0, 540.0, 12.0, "Zone", theme.textPrimary, "left", 0.08);
        const kZoneOptions = [
            { labelText: "Body",     command: HmiCommand.SelectPaintZone0 },
            { labelText: "Roof",     command: HmiCommand.SelectPaintZone1 },
            { labelText: "Aero",     command: HmiCommand.SelectPaintZone2 },
            { labelText: "Rims",     command: HmiCommand.SelectPaintZone3 },
            { labelText: "Calipers", command: HmiCommand.SelectPaintZone4 },
            { labelText: "Tint",     command: HmiCommand.SelectPaintZone5 },
        ];
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 385.0, 540.0, 560.0, 32.0,
            kZoneOptions, Math.min(config.paintZoneIndex, 5), config.hoveredCommand);

        appendLocalText(buf, typeface, 60.0, 616.0, 12.0, "Swatches", theme.textPrimary, "left", 0.08);
        const kPaintSwatches = [
            [0.847, 0.867, 0.890, 1.0], // 0  Glacier White
            [0.106, 0.114, 0.129, 1.0], // 1  Obsidian
            [0.243, 0.569, 1.000, 1.0], // 2  Cobalt
            [0.239, 0.863, 0.518, 1.0], // 3  Emerald
            [1.000, 0.824, 0.247, 1.0], // 4  Solar Amber
            [1.000, 0.231, 0.306, 1.0], // 5  Crimson
            [0.612, 0.361, 0.925, 1.0], // 6  Ultraviolet
            [0.055, 0.651, 0.910, 1.0], // 7  Electric Cyan
            [0.549, 0.361, 0.220, 1.0], // 8  Bronze Spice
            [0.557, 0.576, 0.604, 1.0], // 9  Titanium
        ];
        for (let swatch = 0; swatch < kPaintSwatches.length; ++swatch)
        {
            const swatchCx = 240.0 + swatch * 54.0;
            const swatchCommand = HmiCommand.SelectPaintSwatch0 + swatch;
            GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, swatchCommand, swatchCx, 616.0, 50.0, 50.0);
            appendSurfaceDisc(buf, swatchCx, 616.0, 16.0, kPaintSwatches[swatch]);
            if (config.paintSwatchIndex === swatch)
            {
                appendRingStroke(buf, swatchCx, 616.0, 22.0, 2.2, theme.textPrimary);
            }
        }

        // Live body color readout + apply
        const toHex2 = v => Math.round(Math.max(0, Math.min(1, v)) * 255.0).toString(16).padStart(2, "0").toUpperCase();
        const swatchReadout =
            `Body #${toHex2(config.paintBodyRed)}${toHex2(config.paintBodyGreen)}${toHex2(config.paintBodyBlue)}`;
        appendLocalText(buf, typeface, 830.0, 616.0, 11.0, swatchReadout, theme.textSecondary, "left", 0.04);

        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.ApplyPaintConfiguration, {
                centerX: 1150.0, centerY: 616.0, widthPx: 200.0, heightPx: 44.0,
                labelText: "Apply Paint", visualStyle: "contrast",
            }, theme);
    }

    encodeTelemetryDashboardPage(buf, typeface, theme, reading, config)
    {
        GraphicalInterfaceWidgets.appendWindowHeader(
            buf, this.hitRegions, typeface, theme, 1280.0, "Telemetry v2.0.4", "4-corner PSI  |  G-force  |  inclinometer", false);

        const kCameraOptions = [
            { labelText: "3/4",   command: HmiCommand.SelectCameraPreset0 },
            { labelText: "Side",  command: HmiCommand.SelectCameraPreset1 },
            { labelText: "Front", command: HmiCommand.SelectCameraPreset2 },
            { labelText: "Rear",  command: HmiCommand.SelectCameraPreset3 },
            { labelText: "Top",   command: HmiCommand.SelectCameraPreset4 },
        ];
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 640.0, 122.0, 560.0, 32.0,
            kCameraOptions, Math.min(config.vehicleCameraAnglePreset, 4), config.hoveredCommand);

        GaugeComponents.appendStudioMeshViewport(buf, 500.0, 350.0, 520.0, 340.0, 24.0, false, 0.30);

        // 4-corner tyre pressure & thermal cards
        const kCornerReadouts = [
            { centerX: 130.0, centerY: 200.0, label: "FL", cornerIndex: 0 },
            { centerX: 870.0, centerY: 200.0, label: "FR", cornerIndex: 1 },
            { centerX: 130.0, centerY: 500.0, label: "RL", cornerIndex: 2 },
            { centerX: 870.0, centerY: 500.0, label: "RR", cornerIndex: 3 },
        ];
        for (const readout of kCornerReadouts)
        {
            const corner = reading.corners?.[readout.cornerIndex] ?? {};
            appendLocalPanel(
                buf, readout.centerX, readout.centerY, 220.0, 130.0, 16.0,
                theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96],
                theme.borderHairline);
            appendLocalText(buf, typeface, readout.centerX - 96.0, readout.centerY - 44.0, 12.0, readout.label, theme.textPrimary, "left", 0.10);
            appendLocalText(buf, typeface, readout.centerX, readout.centerY - 12.0, 17.0,
                `${(corner.pressureBar ?? 2.35).toFixed(2)} bar`, theme.accentSecondary, "center", 0.03);
            appendLocalText(buf, typeface, readout.centerX, readout.centerY + 18.0, 9.6,
                `Tyre ${Math.round(corner.tyreSurfaceCelsius ?? 32)} C  |  Brake ${Math.round(corner.brakeRotorCelsius ?? 36)} C`,
                theme.textMuted, "center", 0.03);

            appendLocalPanel(buf, readout.centerX, readout.centerY + 44.0, 180.0, 10.0, 5.0, theme.surfaceSubtle, theme.surfaceSubtle, 0.0);
            const slipFill = Math.max(0.04, Math.min(1.0, corner.slipRatio01 ?? 0.0));
            appendLocalPanel(
                buf, readout.centerX - 90.0 + 90.0 * slipFill, readout.centerY + 44.0, 180.0 * slipFill, 10.0, 5.0,
                [theme.warningTint[0], theme.warningTint[1], theme.warningTint[2], 0.9],
                [theme.warningTint[0], theme.warningTint[1], theme.warningTint[2], 0.9], 0.0);
            appendLocalText(buf, typeface, readout.centerX, readout.centerY + 58.0, 8.8, "Combined slip", theme.textMuted, "center", 0.04);
        }

        // G-force collimated reticle
        appendLocalPanel(
            buf, 1120.0, 260.0, 300.0, 240.0, 16.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96],
            theme.borderHairline);
        appendLocalText(buf, typeface, 1120.0, 158.0, 12.0, "Lateral Load", theme.textPrimary, "center", 0.08);
        GaugeComponents.appendCollimatedReticle(
            buf, 1120.0, 260.0, 78.0, 1.6,
            Math.max(-1.6, Math.min(1.6, reading.lateralG ?? 0.0)) * 44.0,
            -Math.max(-1.6, Math.min(1.6, reading.longitudinalG ?? 0.0)) * 44.0,
            7.0, [0.35, 0.42, 0.55, 0.85], theme.accentPrimary);
        appendLocalText(buf, typeface, 1120.0, 356.0, 10.5,
            `Lat ${(reading.lateralG ?? 0.0).toFixed(2)} g  |  Long ${(reading.longitudinalG ?? 0.0).toFixed(2)} g`,
            theme.textSecondary, "center", 0.03);
        appendLocalText(buf, typeface, 1120.0, 380.0, 9.6,
            `Peak combined ${(Math.abs(reading.lateralG ?? 0.0) + Math.abs(reading.longitudinalG ?? 0.0)).toFixed(2)} g`,
            theme.textMuted, "center", 0.03);

        // Attitude inclinometer + speed arc
        appendLocalPanel(
            buf, 1120.0, 520.0, 300.0, 240.0, 16.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96],
            theme.borderHairline);
        appendLocalText(buf, typeface, 1120.0, 438.0, 12.0, "Attitude", theme.textPrimary, "center", 0.08);

        GaugeComponents.appendCircularArc(buf, {
            centerX: 1120.0, centerY: 540.0,
            innerRadiusPx: 52.0, outerRadiusPx: 72.0,
            startAngleRad: Math.PI * 0.75,
            sweepAngleRad: Math.PI * 1.5 * Math.max(0.02, Math.min(1.0, (reading.speedKph ?? 0.0) / 260.0)),
            roundCaps: false,
            startColor: theme.accentPrimary,
            endColor: theme.warningTint,
        });

        appendLocalText(buf, typeface, 1120.0, 534.0, 30.0, `${Math.round(reading.speedKph ?? 0.0)}`, theme.textPrimary, "center", 0.02);
        appendLocalText(buf, typeface, 1120.0, 566.0, 10.0, "km/h", theme.textMuted, "center", 0.10);

        const attitudeReadout =
            `Pitch ${(reading.chassisPitchDegrees ?? 0.0) >= 0 ? "+" : ""}${(reading.chassisPitchDegrees ?? 0.0).toFixed(1)}  ` +
            `Roll ${(reading.chassisRollDegrees ?? 0.0) >= 0 ? "+" : ""}${(reading.chassisRollDegrees ?? 0.0).toFixed(1)}  ` +
            `HDG ${Math.round(reading.headingDegrees ?? 0.0)}`;
        appendLocalText(buf, typeface, 1120.0, 630.0, 10.5, attitudeReadout, theme.textSecondary, "center", 0.03);

        // Ultrasonic proximity strip along the bottom of the viewport
        appendLocalText(buf, typeface, 500.0, 556.0, 11.0, "Ultrasonic Proximity", theme.textSecondary, "center", 0.08);
        for (let sensor = 0; sensor < 8; ++sensor)
        {
            const sensorCx = 320.0 + sensor * 52.0;
            const heat = Math.max(0.0, Math.min(1.0, 0.15 + (sensor % 3) * 0.30));
            appendSurfaceDisc(
                buf, sensorCx, 590.0, 14.0,
                [theme.criticalTint[0] * heat + 0.10,
                 theme.criticalTint[1] * (1.0 - heat) + 0.35,
                 theme.criticalTint[2] * (1.0 - heat) + 0.30, 0.92]);
            appendLocalText(buf, typeface, sensorCx, 618.0, 8.6, "S", theme.textMuted, "center", 0.04);
        }
        appendLocalText(
            buf, typeface, 500.0, 648.0, 9.6, "Front array active  |  Rear array standby",
            theme.textMuted, "center", 0.04);
    }

    encodeTuneBenchPage(buf, typeface, theme, reading, config)
    {
        const accent = GraphicalInterfaceWidgets.queryAmbientAccentTint(config.cabinAmbientColorIndex);

        GraphicalInterfaceWidgets.appendWindowHeader(
            buf, this.hitRegions, typeface, theme, 1280.0, "Tune v1.8.0", "831.4 hp dyno  |  8 tuning benches", false);

        const kTuneTabs = [
            { labelText: "Overview", command: HmiCommand.SelectTuneTab0 },
            { labelText: "Chassis",  command: HmiCommand.SelectTuneTab1 },
            { labelText: "Aero",     command: HmiCommand.SelectTuneTab2 },
            { labelText: "Brakes",   command: HmiCommand.SelectTuneTab3 },
            { labelText: "Tyres",    command: HmiCommand.SelectTuneTab4 },
            { labelText: "Power",    command: HmiCommand.SelectTuneTab5 },
            { labelText: "Driveline", command: HmiCommand.SelectTuneTab6 },
            { labelText: "Engine",   command: HmiCommand.SelectTuneTab7 },
        ];
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 640.0, 124.0, 900.0, 34.0,
            kTuneTabs, Math.min(config.tuneActiveTab, 7), config.hoveredCommand);

        // 3D ControlVehicle viewport with X-ray see-through capability
        GaugeComponents.appendStudioMeshViewport(buf, 640.0, 340.0, 700.0, 360.0, 24.0, false, 0.30);

        // Left bench: chassis switches
        appendLocalPanel(
            buf, 240.0, 340.0, 340.0, 360.0, 18.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96],
            theme.borderHairline);
        appendLocalText(buf, typeface, 90.0, 186.0, 12.5, "Chassis Control", theme.textPrimary, "left", 0.08);

        const kProfileOptions = [
            { labelText: "Comfort", command: HmiCommand.SelectDriveComfort },
            { labelText: "Sport",   command: HmiCommand.SelectDriveSport },
            { labelText: "Track",   command: HmiCommand.SelectDriveTrack },
            { labelText: "Drift",   command: HmiCommand.SelectDriveDrift },
        ];
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 240.0, 226.0, 310.0, 32.0,
            kProfileOptions, config.driveProfile, config.hoveredCommand);

        const kTuneSwitches = [
            { centerY: 280.0, title: "Stability ESC", detail: "Corner vectoring",   command: HmiCommand.ToggleStabilityEsc,         engaged: config.stabilityControlEnabled },
            { centerY: 330.0, title: "Traction TCS",  detail: "Wheelspin limit",    command: HmiCommand.ToggleTractionTcs,          engaged: config.tractionControlEnabled },
            { centerY: 380.0, title: "Active Aero",   detail: "Adaptive wing",      command: HmiCommand.ToggleAeroWing,             engaged: config.activeAeroEnabled },
            { centerY: 430.0, title: "Anti-Roll Bar", detail: config.antiRollFirmActive ? "Firm" : "Soft", command: HmiCommand.ToggleAntiRollBar, engaged: config.antiRollFirmActive },
            { centerY: 480.0, title: "Bounce Demo",   detail: "Pneumatic heave",    command: HmiCommand.ToggleSuspensionBounceDemo, engaged: config.suspensionBounceDemoActive },
        ];
        for (const row of kTuneSwitches)
        {
            appendLocalText(buf, typeface, 100.0, row.centerY - 7.0, 11.5, row.title, theme.textPrimary, "left", 0.04);
            appendLocalText(buf, typeface, 100.0, row.centerY + 9.0, 9.2, row.detail, theme.textMuted, "left", 0.04);
            GraphicalInterfaceWidgets.appendSwitchControl(
                buf, this.hitRegions, theme, row.command, 530.0, row.centerY, row.engaged,
                config.hoveredCommand === row.command);
        }

        // Suspension stiffness slider
        GraphicalInterfaceWidgets.appendLabeledSlider(
            buf, this.hitRegions, typeface, theme,
            HmiCommand.SuspensionSoften, HmiCommand.SuspensionStiffen,
            84.0, 556.0, 312.0, `${Math.round((config.suspensionStiffness01 ?? 0.5) * 100.0)}`, "%",
            config.suspensionStiffness01 ?? 0.5, accent);

        // See-through X-ray + revert / apply
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.ToggleTuneSeeThrough, {
                centerX: 240.0, centerY: 596.0, widthPx: 310.0, heightPx: 40.0,
                labelText: config.tuneSeeThroughActive ? "X-Ray See-Through: ON" : "X-Ray See-Through: OFF",
                visualStyle: config.tuneSeeThroughActive ? "accent" : "outline",
                accentTint: accent,
            }, theme);
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.RevertTuneConfiguration, {
                centerX: 150.0, centerY: 640.0, widthPx: 160.0, heightPx: 40.0,
                labelText: "Revert", visualStyle: "outline",
            }, theme);
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.ApplyTuneConfiguration, {
                centerX: 330.0, centerY: 640.0, widthPx: 160.0, heightPx: 40.0,
                labelText: "Apply Setup", visualStyle: "contrast",
            }, theme);

        // Right bench: live dyno readouts
        appendLocalPanel(
            buf, 1055.0, 340.0, 350.0, 360.0, 18.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96],
            theme.borderHairline);
        appendLocalText(buf, typeface, 905.0, 186.0, 12.5, "Dyno Telemetry", theme.textPrimary, "left", 0.08);

        appendLocalText(buf, typeface, 920.0, 232.0, 12.0, `Power     ${(reading.enginePowerKw ?? 0.0).toFixed(1).padStart(6)} hp`.replace(" hp", " hp"), theme.textPrimary, "left", 0.03);
        appendLocalText(buf, typeface, 920.0, 268.0, 12.0, `Torque    ${Math.round(reading.engineTorqueNm ?? 0.0).toString().padStart(6)} Nm`, theme.textPrimary, "left", 0.03);
        appendLocalText(buf, typeface, 920.0, 304.0, 12.0, `Rev       ${Math.round(reading.engineRpm ?? 0.0).toString().padStart(6)} rpm`, theme.accentSecondary, "left", 0.03);
        appendLocalText(buf, typeface, 920.0, 340.0, 12.0, `Boost     ${(reading.turboBoostBar ?? 0.0).toFixed(2).padStart(5)} bar`, theme.textPrimary, "left", 0.03);
        const slip01 = reading.corners?.[0]?.slipRatio01 ?? 0.0;
        appendLocalText(buf, typeface, 920.0, 376.0, 12.0, `Slip      ${(slip01 * 100.0).toFixed(1).padStart(5)} %`, theme.textPrimary, "left", 0.03);

        // Power bar visualisation
        appendLocalPanel(buf, 1055.0, 440.0, 310.0, 18.0, 9.0, theme.surfaceSubtle, theme.surfaceSubtle, 0.0);
        const powerFill = Math.max(0.05, Math.min(1.0, (reading.enginePowerKw ?? 0.0) / 620.0));
        appendLocalPanel(
            buf, 1055.0 - 155.0 + 155.0 * powerFill, 440.0, 310.0 * powerFill, 18.0, 9.0,
            [theme.accentPrimary[0], theme.accentPrimary[1], theme.accentPrimary[2], 0.85],
            [theme.accentPrimary[0], theme.accentPrimary[1], theme.accentPrimary[2], 0.85], 0.0);
        appendLocalText(buf, typeface, 920.0, 474.0, 10.0, "Live output envelope", theme.textMuted, "left", 0.04);

        appendLocalText(
            buf, typeface, 1055.0, 640.0, 10.5, "Setup changes preview on the 3D stage",
            theme.textMuted, "center", 0.04);
    }

    encodeLightingBenchPage(buf, typeface, theme, reading, config)
    {
        const accent = GraphicalInterfaceWidgets.queryAmbientAccentTint(config.cabinAmbientColorIndex);

        GraphicalInterfaceWidgets.appendWindowHeader(
            buf, this.hitRegions, typeface, theme, 1280.0, "Lighting v3.7.0", "7 light zones  |  6 scenes  |  4-zone climate", false);

        const kLightTabs = [
            { labelText: "Exterior", command: HmiCommand.ToggleLightingInteriorTab },
            { labelText: "Interior", command: HmiCommand.ToggleLightingInteriorTab },
        ];
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 640.0, 122.0, 360.0, 32.0,
            kLightTabs, config.lightingInteriorTab ? 1 : 0, config.hoveredCommand);

        GaugeComponents.appendStudioMeshViewport(buf, 640.0, 340.0, 720.0, 360.0, 24.0, false, 0.30);

        // Zone enable switch + zone chips
        const zoneBit = 1 << Math.min(config.lightingZoneIndex, 6);
        GraphicalInterfaceWidgets.appendSwitchControl(
            buf, this.hitRegions, theme, HmiCommand.ToggleLightingActiveZone, 1160.0, 148.0,
            (config.lightingZoneEnableMask & zoneBit) !== 0,
            config.hoveredCommand === HmiCommand.ToggleLightingActiveZone);
        appendLocalText(buf, typeface, 1000.0, 148.0, 11.0, "Zone Power", theme.textSecondary, "left", 0.04);

        const kZoneChips = [
            { labelText: "Headlights", command: HmiCommand.SelectLightingZone0 },
            { labelText: "DRL",        command: HmiCommand.SelectLightingZone1 },
            { labelText: "Fog",        command: HmiCommand.SelectLightingZone2 },
            { labelText: "Ambient",    command: HmiCommand.SelectLightingZone3 },
            { labelText: "Tail",       command: HmiCommand.SelectLightingZone4 },
            { labelText: "Puddle",     command: HmiCommand.SelectLightingZone5 },
            { labelText: "Badge",      command: HmiCommand.SelectLightingZone6 },
        ];
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 450.0, 552.0, 780.0, 32.0,
            kZoneChips, Math.min(config.lightingZoneIndex, 6), config.hoveredCommand);

        const kSceneChips = [
            { labelText: "Night Drive", command: HmiCommand.SelectLightingScene0 },
            { labelText: "Welcome",     command: HmiCommand.SelectLightingScene1 },
            { labelText: "Cinema",      command: HmiCommand.SelectLightingScene2 },
            { labelText: "Romance",     command: HmiCommand.SelectLightingScene3 },
            { labelText: "Party",       command: HmiCommand.SelectLightingScene4 },
            { labelText: "Sprint",      command: HmiCommand.SelectLightingScene5 },
        ];
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 450.0, 600.0, 780.0, 32.0,
            kSceneChips, Math.min(config.lightingSceneIndex, 5), config.hoveredCommand);

        // 4-zone climate steppers (left rail)
        appendLocalPanel(
            buf, 140.0, 340.0, 240.0, 360.0, 18.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96],
            theme.borderHairline);
        appendLocalText(buf, typeface, 140.0, 186.0, 12.0, "Cabin Thermal", theme.textPrimary, "center", 0.08);

        GraphicalInterfaceWidgets.appendLabeledSlider(
            buf, this.hitRegions, typeface, theme,
            HmiCommand.DriverTempDown, HmiCommand.DriverTempUp,
            42.0, 240.0, 200.0, `${(config.driverCabinCelsius ?? 20.5).toFixed(1)} C`, "",
            ((config.driverCabinCelsius ?? 20.5) - 16.0) / 10.0, accent);
        appendLocalText(buf, typeface, 140.0, 214.0, 10.0, "Driver", theme.textMuted, "center", 0.06);

        GraphicalInterfaceWidgets.appendLabeledSlider(
            buf, this.hitRegions, typeface, theme,
            HmiCommand.PassengerTempDown, HmiCommand.PassengerTempUp,
            42.0, 320.0, 200.0, `${(config.passengerCabinCelsius ?? 21.5).toFixed(1)} C`, "",
            ((config.passengerCabinCelsius ?? 21.5) - 16.0) / 10.0, accent);
        appendLocalText(buf, typeface, 140.0, 294.0, 10.0, "Passenger", theme.textMuted, "center", 0.06);

        // Seat heat levels (driver + right rear)
        const kHeatLabels = ["Off", "Level 1", "Level 2", "Level 3"];
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.ToggleSeatHeatLeft, {
                centerX: 140.0, centerY: 400.0, widthPx: 200.0, heightPx: 38.0,
                labelText: kHeatLabels[Math.min(config.driverSeatHeatLevel, 3)], visualStyle: "outline",
            }, theme);
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.ToggleSeatHeatRight, {
                centerX: 140.0, centerY: 452.0, widthPx: 200.0, heightPx: 38.0,
                labelText: kHeatLabels[Math.min(config.passengerSeatHeatLevel, 3)], visualStyle: "outline",
            }, theme);

        // Fan + AC row
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.FanSpeedStep, {
                centerX: 140.0, centerY: 524.0, widthPx: 200.0, heightPx: 38.0,
                labelText: `Cabin Fan ${config.blowerFanLevel} / 7`, visualStyle: "outline",
            }, theme);

        appendLocalText(buf, typeface, 140.0, 578.0, 10.0, "A/C ON  |  Recirc AUTO", theme.textSecondary, "center", 0.04);

        // Kelvin + scene caption
        appendLocalText(
            buf, typeface, 640.0, 640.0, 10.5, `${config.lightingColorKelvin} K ambient cal`,
            theme.textMuted, "center", 0.04);
    }

    encodeConnectPortalPage(buf, typeface, theme, reading, config)
    {
        GraphicalInterfaceWidgets.appendWindowHeader(
            buf, this.hitRegions, typeface, theme, 1280.0, "Connect v2.4.0", "EOS  |  Photon  |  GameLift  |  Dedicated", false);

        const kEndpoints = [
            { centerX: 400.0, centerY: 220.0, name: "EOS",       detail: "Epic Online Services  |  24 ms", command: HmiCommand.ConnectEndpointEos,      selectionIndex: 1 },
            { centerX: 880.0, centerY: 220.0, name: "Photon",    detail: "PUN2 relay  |  31 ms",           command: HmiCommand.ConnectEndpointPhoton,   selectionIndex: 2 },
            { centerX: 400.0, centerY: 350.0, name: "GameLift",  detail: "AWS fleet  |  46 ms",            command: HmiCommand.ConnectEndpointGameLift, selectionIndex: 3 },
            { centerX: 880.0, centerY: 350.0, name: "Dedicated", detail: "LAN server  |  4 ms",            command: HmiCommand.ConnectEndpointDedicated, selectionIndex: 4 },
        ];
        for (const endpoint of kEndpoints)
        {
            const active = (config.onlineServerSelection === endpoint.selectionIndex);
            appendLocalPanel(
                buf, endpoint.centerX, endpoint.centerY, 440.0, 106.0, 18.0,
                active ? [0.10, 0.16, 0.26, 0.98]
                       : (theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96]),
                active ? theme.accentPrimary : theme.borderHairline);
            GraphicalInterfaceWidgets.registerInteractiveZone(
                this.hitRegions, endpoint.command, endpoint.centerX, endpoint.centerY, 440.0, 106.0);
            appendLocalText(buf, typeface, endpoint.centerX - 196.0, endpoint.centerY - 22.0, 16.0, endpoint.name, theme.textPrimary, "left", 0.06);
            appendLocalText(buf, typeface, endpoint.centerX - 196.0, endpoint.centerY + 6.0, 10.5, endpoint.detail, theme.textMuted, "left", 0.04);
            if (active)
            {
                appendSurfaceDisc(buf, endpoint.centerX + 190.0, endpoint.centerY - 24.0, 7.0, theme.positiveTint);
                appendLocalText(buf, typeface, endpoint.centerX + 172.0, endpoint.centerY + 14.0, 10.0, "Linked", theme.positiveTint, "right", 0.06);
            }
            else
            {
                appendLocalText(buf, typeface, endpoint.centerX + 172.0, endpoint.centerY + 14.0, 10.0, "Link", theme.textMuted, "right", 0.06);
            }
        }

        // Lobby ready + disconnect
        appendLocalPanel(
            buf, 400.0, 480.0, 440.0, 78.0, 16.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96],
            theme.borderHairline);
        appendLocalText(buf, typeface, 230.0, 468.0, 12.0, "Lobby Ready", theme.textPrimary, "left", 0.06);
        appendLocalText(buf, typeface, 230.0, 494.0, 9.8, "Broadcast ready state to party", theme.textMuted, "left", 0.04);
        GraphicalInterfaceWidgets.appendSwitchControl(
            buf, this.hitRegions, theme, HmiCommand.ToggleOnlineReadyStatus, 790.0, 480.0,
            config.onlineLobbyReadyActive, config.hoveredCommand === HmiCommand.ToggleOnlineReadyStatus);

        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.DisconnectOnlineEndpoint, {
                centerX: 880.0, centerY: 480.0, widthPx: 440.0, heightPx: 62.0,
                labelText: "Disconnect Endpoint", visualStyle: "outline",
            }, theme);

        // Session statistics rail
        appendLocalPanel(
            buf, 640.0, 580.0, 1160.0, 118.0, 18.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.078, 0.083, 0.098, 0.96],
            theme.borderHairline);
        const kConnectStats = [
            { centerX: 190.0,  readout: "24 ms",   label: "Round trip" },
            { centerX: 430.0,  readout: "64 Hz",   label: "Server tick" },
            { centerX: 670.0,  readout: "0.0 %",   label: "Packet loss" },
            { centerX: 910.0,  readout: "EU-WEST", label: "Region" },
            { centerX: 1150.0, readout: "4 / 8",   label: "Party slots" },
        ];
        for (const stat of kConnectStats)
        {
            appendLocalText(buf, typeface, stat.centerX, 566.0, 16.0, stat.readout, theme.accentSecondary, "center", 0.04);
            appendLocalText(buf, typeface, stat.centerX, 594.0, 9.6, stat.label, theme.textMuted, "center", 0.08);
        }
    }

    encodeTeamRadioPage(buf, typeface, theme, reading, config)
    {
        GraphicalInterfaceWidgets.appendWindowHeader(
            buf, this.hitRegions, typeface, theme, 1280.0, "Team Radio v4.0.1", "Push-to-talk channels  |  squad roster", false);

        // Squad roster rail
        appendLocalPanel(
            buf, 220.0, 380.0, 320.0, 460.0, 18.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96],
            theme.borderHairline);
        appendLocalText(buf, typeface, 80.0, 176.0, 12.5, "Squad Roster", theme.textPrimary, "left", 0.08);

        const kRoster = [
            { name: "Okafor",    status: "Crew chief  |  linked",   ringTint: [0.24, 0.86, 0.52, 1.0] },
            { name: "Mara Voss", status: "Engineer  |  linked",     ringTint: [0.24, 0.57, 1.00, 1.0] },
            { name: "Niko",      status: "Rear gunner  |  linked",  ringTint: [0.24, 0.57, 1.00, 1.0] },
            { name: "Rae",       status: "Tyres  |  idle",          ringTint: [1.00, 0.82, 0.25, 1.0] },
            { name: "Pit Wall",  status: "Station 4  |  listening", ringTint: [0.55, 0.58, 0.62, 1.0] },
        ];
        for (let rosterIndex = 0; rosterIndex < kRoster.length; ++rosterIndex)
        {
            const rowCy = 230.0 + rosterIndex * 74.0;
            appendMessengerAvatarDisc(buf, 120.0, rowCy, 20.0, kRoster[rosterIndex].ringTint, theme.surfaceElevated);
            appendLocalText(buf, typeface, 158.0, rowCy - 9.0, 12.0, kRoster[rosterIndex].name, theme.textPrimary, "left", 0.04);
            appendLocalText(buf, typeface, 158.0, rowCy + 11.0, 9.4, kRoster[rosterIndex].status, theme.textMuted, "left", 0.04);
        }

        // Central push-to-talk platter
        appendLocalPanel(
            buf, 760.0, 330.0, 640.0, 460.0, 18.0,
            theme.lightAppearance ? [1.0, 1.0, 1.0, 0.96] : [0.085, 0.090, 0.105, 0.96],
            theme.borderHairline);

        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.TogglePushToTalk, 760.0, 300.0, 190.0, 190.0);
        const pttRing = config.pushToTalkTransmitting ? theme.positiveTint : theme.accentPrimary;
        appendRingStroke(buf, 760.0, 300.0, 88.0, 4.0, pttRing);
        appendSurfaceDisc(buf, 760.0, 300.0, 78.0, theme.surfaceElevated);
        if (config.pushToTalkTransmitting)
        {
            appendRingStroke(buf, 760.0, 300.0, 68.0, 2.0,
                [theme.positiveTint[0], theme.positiveTint[1], theme.positiveTint[2], 0.55]);
        }
        appendLocalText(
            buf, typeface, 760.0, 292.0, 15.0,
            config.pushToTalkTransmitting ? "LIVE" : "PTT",
            config.pushToTalkTransmitting ? theme.positiveTint : theme.textPrimary, "center", 0.10);
        appendLocalText(
            buf, typeface, 760.0, 322.0, 9.6,
            config.pushToTalkTransmitting ? "Transmitting" : "Hold to talk",
            theme.textMuted, "center", 0.06);

        // Live comms waveform strip (sampled channel 0)
        GaugeComponents.appendOscilloscopeStrip(
            buf, 760.0, 460.0, 560.0, 96.0, 0.125, 2.2, 0.35, 12.0,
            [theme.accentPrimary[0], theme.accentPrimary[1], theme.accentPrimary[2], 0.95],
            [theme.accentPrimary[0], theme.accentPrimary[1], theme.accentPrimary[2], 0.30]);
        appendLocalText(buf, typeface, 760.0, 404.0, 11.0, "Live Comms Waveform", theme.textSecondary, "center", 0.08);

        // Channel stepper
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.RadioStepStationDown, {
                centerX: 560.0, centerY: 560.0, widthPx: 120.0, heightPx: 40.0,
                labelText: "CH -", visualStyle: "outline",
            }, theme);
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.RadioStepStationUp, {
                centerX: 960.0, centerY: 560.0, widthPx: 120.0, heightPx: 40.0,
                labelText: "CH +", visualStyle: "outline",
            }, theme);

        const channelReadout =
            `Channel ${(config.radioChannelIndex ?? 0) + 1}  |  ${(151.800 + (config.radioChannelIndex ?? 0) * 0.700).toFixed(3)} MHz`;
        appendLocalText(buf, typeface, 760.0, 560.0, 13.0, channelReadout, theme.accentSecondary, "center", 0.04);

        appendLocalText(
            buf, typeface, 760.0, 634.0, 9.8,
            "Encrypted simplex  |  25 kHz  |  auto squelch",
            theme.textMuted, "center", 0.04);
    }

    encodeHomeLauncherPage(buf, typeface, theme, reading, config)
    {
        const accent = GraphicalInterfaceWidgets.queryAmbientAccentTint(config.cabinAmbientColorIndex);

        if (config.launcherAllAppsOpen)
        {
            // --- SCREEN B: UNCLUTTERED FULL-SCREEN ALL-APPS DRAWER, 7x2 CIRCULAR GRID ---
            appendLocalText(buf, typeface, 640.0, 56.0, 15.0, "All Applications", theme.textPrimary, "center", 0.10);

            // Search field capsule -> Marketplace search
            GraphicalInterfaceWidgets.registerInteractiveZone(
                this.hitRegions, HmiCommand.LaunchApplicationMarket, 640.0, 84.0, 440.0, 44.0);
            appendLocalPanel(
                buf, 640.0, 84.0, 440.0, 44.0, 22.0,
                theme.lightAppearance ? [0.93, 0.94, 0.96, 1.0] : [0.075, 0.080, 0.094, 1.0],
                theme.borderHairline);
            appendLocalText(buf, typeface, 640.0, 84.0, 11.0, "Search applications", theme.textMuted, "center", 0.04);

            for (let idx = 0; idx < kDrawerApplications.length; ++idx)
            {
                const col   = idx % 7;
                const row   = Math.floor(idx / 7);
                const iconCx = 140.0 + col * 176.0;
                const iconCy = 236.0 + row * 200.0;

                // Wide manual zone (>=140 px) so caption rows stay comfortably tappable
                GraphicalInterfaceWidgets.registerInteractiveZone(
                    this.hitRegions, kDrawerApplications[idx].launchCommand, iconCx, iconCy + 10.0, 140.0, 130.0);

                GraphicalInterfaceWidgets.appendCircularAppIcon(
                    buf, null, typeface, theme, kDrawerApplications[idx].launchCommand, {
                        centerX: iconCx, centerY: iconCy,
                        diameterPx: 84.0,
                        iconKind: kDrawerApplications[idx].iconKind,
                        captionText: kDrawerApplications[idx].caption,
                        hoveredFocus: config.hoveredCommand === kDrawerApplications[idx].launchCommand,
                        updateDotActive: false,
                    });
            }

            // Interactive page indicator dots above the navigation dock
            GraphicalInterfaceWidgets.registerInteractiveZone(
                this.hitRegions, HmiCommand.OpenAndroidHomeScreen, 624.0, 616.0, 32.0, 24.0);
            GraphicalInterfaceWidgets.registerInteractiveZone(
                this.hitRegions, HmiCommand.OpenAllAppsDrawer, 656.0, 616.0, 32.0, 24.0);
            appendLocalPanel(buf, 626.0, 616.0, 7.0, 7.0, 3.5, [0.52, 0.62, 0.78, 0.72], [0.52, 0.62, 0.78, 0.72]);
            appendLocalPanel(buf, 650.0, 616.0, 22.0, 6.0, 3.0, [0.94, 0.97, 1.00, 0.96], [0.94, 0.97, 1.00, 0.96]);
            return;
        }

        // --- SCREEN A: OBSIDIAN HOME WITH 3D CONTROLVEHICLE CENTERPIECE ---
        if (config.carHomeWallpaperActive)
        {
            GaugeComponents.appendRoundedPanel(buf, {
                centerX: 640.0, centerY: 268.0,
                widthPx: 1280.0, heightPx: 464.0, cornerRadiusPx: 0.0,
                borderThicknessPx: 0.0, gradientMode: 1.0,
                primaryColor: [0.075, 0.105, 0.180, 1.0],
                secondaryColor: [0.165, 0.120, 0.230, 1.0],
            });
        }

        GaugeComponents.appendStudioMeshViewport(buf, 640.0, 294.0, 1040.0, 412.0, 0.0, true, 0.0);

        // Top-left clock + barometric/elevation telemetry line
        appendLocalText(buf, typeface, 46.0, 74.0, 34.0, "10:24", [0.96, 0.97, 0.99, 1.0], "left", 0.04);
        appendLocalText(
            buf, typeface, 48.0, 104.0, 10.2, "Mon, Nov 30  |  97.5 kPa  |  36.4 M",
            [0.58, 0.60, 0.66, 0.90], "left", 0.04);

        // Top-right 2x2 Tyre TPMS & thermal telemetry plate (tap -> Tune bench)
        GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.SelectPageDynamics, 1114.0, 146.0, 282.0, 180.0);
        appendLocalPanel(
            buf, 1114.0, 146.0, 282.0, 180.0, 18.0,
            [0.070, 0.082, 0.105, 0.86], [0.30, 0.36, 0.46, 0.35]);
        appendLocalText(buf, typeface, 1000.0, 84.0, 11.5, "Tyre TPMS", [0.86, 0.90, 0.96, 0.96], "left", 0.08);
        appendLocalText(buf, typeface, 1244.0, 84.0, 10.0, "AWD", theme.accentSecondary, "right", 0.10);
        const kTpmsTags = ["FL  2.4 bar", "FR  2.4 bar", "RL  2.3 bar", "RR  2.5 bar"];
        const kTpmsCx = [1058.0, 1170.0, 1058.0, 1170.0];
        const kTpmsCy = [128.0, 128.0, 176.0, 176.0];
        for (let wheel = 0; wheel < 4; ++wheel)
        {
            appendLocalPanel(
                buf, kTpmsCx[wheel], kTpmsCy[wheel], 96.0, 40.0, 10.0,
                [0.055, 0.062, 0.080, 0.92], [0.24, 0.30, 0.40, 0.30]);
            appendLocalText(buf, typeface, kTpmsCx[wheel], kTpmsCy[wheel] - 7.0, 10.5, kTpmsTags[wheel], [0.82, 0.88, 0.95, 0.95], "center", 0.04);
            appendLocalText(buf, typeface, kTpmsCx[wheel], kTpmsCy[wheel] + 9.0, 8.6, "36 C  |  OK", theme.positiveTint, "center", 0.04);
        }

        // Minimal obsidian quick pills below the 3D ControlVehicle viewport
        const kBeamShort = ["Lights: Off", "Lights: Low", "Lights: Matrix", "Lights: Laser"];
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.CycleHeadlampMode, {
                centerX: 190.0, centerY: 498.0, widthPx: 136.0, heightPx: 30.0,
                labelText: kBeamShort[config.headlampMode % 4],
                visualStyle: config.headlampMode !== 0 ? "accent" : "outline",
                hoveredFocus: config.hoveredCommand === HmiCommand.CycleHeadlampMode,
                accentTint: accent, textScalePx: 10.0,
            }, theme);

        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.SelectPageDynamics, {
                centerX: 336.0, centerY: 498.0, widthPx: 136.0, heightPx: 30.0,
                labelText: "3D Wireframe", visualStyle: "outline",
                hoveredFocus: config.hoveredCommand === HmiCommand.SelectPageDynamics,
                accentTint: accent, textScalePx: 10.0,
            }, theme);

        const stageCaption = ((reading.speedKph ?? 0.0) < 0.5 && (reading.activeGear ?? 0) === 0)
            ? "ControlVehicle GT  |  Neutral  |  Drag 360 deg"
            : `ControlVehicle GT  |  ${Math.round(reading.speedKph ?? 0)} km/h  |  ${Math.round(reading.engineRpm ?? 0)} rpm`;
        appendLocalText(buf, typeface, 640.0, 498.0, 10.0, stageCaption, [0.58, 0.60, 0.66, 0.88], "center", 0.04);

        const climateMiniLabel =
            `Thermal  |  ${(config.driverCabinCelsius ?? 20.5).toFixed(1)} / ${(config.passengerCabinCelsius ?? 21.5).toFixed(1)} C`;
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.SelectPageClimate, {
                centerX: 1056.0, centerY: 498.0, widthPx: 196.0, heightPx: 30.0,
                labelText: climateMiniLabel, visualStyle: "outline",
                hoveredFocus: config.hoveredCommand === HmiCommand.SelectPageClimate,
                accentTint: accent, textScalePx: 9.8,
            }, theme);

        // Interactive Home / All-Apps page indicator dots (y = 538)
        GraphicalInterfaceWidgets.registerInteractiveZone(
            this.hitRegions, HmiCommand.OpenAndroidHomeScreen, 624.0, 538.0, 32.0, 24.0);
        GraphicalInterfaceWidgets.registerInteractiveZone(
            this.hitRegions, HmiCommand.OpenAllAppsDrawer, 656.0, 538.0, 32.0, 24.0);
        appendLocalPanel(buf, 628.0, 538.0, 22.0, 6.0, 3.0, [0.94, 0.97, 1.00, 0.96], [0.94, 0.97, 1.00, 0.96]);
        appendLocalPanel(buf, 652.0, 538.0, 7.0, 7.0, 3.5, [0.52, 0.62, 0.78, 0.72], [0.52, 0.62, 0.78, 0.72]);

        // Frosted favorites tray (5 favorite apps + 9-dot All-Apps launcher button)
        GaugeComponents.appendRoundedPanel(buf, {
            centerX: 640.0, centerY: 602.0,
            widthPx: 616.0, heightPx: 84.0, cornerRadiusPx: 30.0,
            borderThicknessPx: 1.0, gradientMode: 1.0,
            primaryColor: [0.092, 0.114, 0.168, 0.78],
            secondaryColor: [0.064, 0.080, 0.124, 0.86],
        });

        const kDockEntries = [
            { iconKind: FrontierAppIconKind.Connect,     command: HmiCommand.SelectPageNavigation,    centerX: 392.0, notify: false },
            { iconKind: FrontierAppIconKind.Tune,        command: HmiCommand.SelectPageDynamics,      centerX: 482.0, notify: false },
            { iconKind: FrontierAppIconKind.Paint,       command: HmiCommand.LaunchCarCustomizerApp,  centerX: 572.0, notify: false },
            { iconKind: FrontierAppIconKind.Messages,    command: HmiCommand.LaunchMessagingApp,      centerX: 662.0, notify: true  },
            { iconKind: FrontierAppIconKind.Telemetry,   command: HmiCommand.SelectPageCamera,        centerX: 752.0, notify: false },
            { iconKind: FrontierAppIconKind.Marketplace, command: HmiCommand.OpenAllAppsDrawer,       centerX: 876.0, notify: false },
        ];

        // Subtle dock divider before the All-Apps drawer button
        GaugeComponents.appendOrientedBar(buf, 816.0, 578.0, 816.0, 626.0, 1.0, [0.42, 0.52, 0.68, 0.36], 0.0);

        for (const entry of kDockEntries)
        {
            GraphicalInterfaceWidgets.appendCircularAppIcon(
                buf, this.hitRegions, typeface, theme, entry.command, {
                    centerX: entry.centerX, centerY: 602.0,
                    diameterPx: 58.0,
                    iconKind: entry.iconKind,
                    captionText: "",
                    hoveredFocus: config.hoveredCommand === entry.command,
                    updateDotActive: entry.notify,
                });
        }
    }

    encodeControlShadeOverlay(buf, typeface, theme, reading, config)
    {
        const accent = GraphicalInterfaceWidgets.queryAmbientAccentTint(config.cabinAmbientColorIndex);

        // Full-surface dismiss layer (registered first so every panel control wins the reverse scan)
        GraphicalInterfaceWidgets.registerInteractiveZone(
            this.hitRegions, HmiCommand.ToggleControlShade, 640.0, 360.0, 1280.0, 720.0);
        appendLocalPanel(buf, 640.0, 360.0, 1280.0, 720.0, 0.0, [0.0, 0.0, 0.0, 0.55], [0.0, 0.0, 0.0, 0.0], 0.0);

        appendLocalPanel(
            buf, 640.0, 300.0, 1160.0, 470.0, 34.0,
            theme.lightAppearance ? [0.97, 0.975, 0.985, 0.985] : [0.075, 0.080, 0.095, 0.985],
            theme.borderHairline);

        appendLocalText(buf, typeface, 100.0, 108.0, 17.0, "Control Centre", theme.textPrimary, "left", 0.08);
        appendLocalText(buf, typeface, 100.0, 134.0, 10.0, "Graphite 3.7.2  |  Live vehicle link", theme.textMuted, "left", 0.04);

        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.ToggleControlShade, {
                centerX: 1120.0, centerY: 114.0, widthPx: 120.0, heightPx: 36.0,
                labelText: "Close", visualStyle: "outline",
                hoveredFocus: config.hoveredCommand === HmiCommand.ToggleControlShade,
            }, theme);

        const kShadeToggles = [
            { cx: 240.0,  cy: 196.0, title: "Night Amber",    detail: "Glare reduction", command: HmiCommand.ToggleDaytimeSignature, engaged: config.nightAmberTintActive },
            { cx: 520.0,  cy: 196.0, title: "Windshield HUD", detail: "Speed projected", command: HmiCommand.ToggleWindshieldHud,     engaged: config.windshieldHudEnabled },
            { cx: 800.0,  cy: 196.0, title: "Media Mute",     detail: "All outputs",     command: HmiCommand.ToggleMediaMute,         engaged: config.mediaMuted },
            { cx: 1080.0, cy: 196.0, title: "Shuffle",        detail: "Queue order",     command: HmiCommand.ToggleMediaShuffle,      engaged: config.mediaShuffleEnabled },
            { cx: 240.0,  cy: 272.0, title: "Repeat",         detail: "Loop current",    command: HmiCommand.ToggleMediaRepeat,       engaged: config.mediaRepeatEnabled },
            { cx: 520.0,  cy: 272.0, title: "Welcome Carpet", detail: "Arrival glow",    command: HmiCommand.ToggleWelcomeCarpet,     engaged: config.welcomeLightCarpetActive },
            { cx: 800.0,  cy: 272.0, title: "Seat Heat L",    detail: "Level cycle",     command: HmiCommand.ToggleSeatHeatLeft,      engaged: config.driverSeatHeatLevel > 0 },
            { cx: 1080.0, cy: 272.0, title: "Seat Heat R",    detail: "Level cycle",     command: HmiCommand.ToggleSeatHeatRight,     engaged: config.passengerSeatHeatLevel > 0 },
        ];
        for (const toggle of kShadeToggles)
        {
            appendLocalSettingRow(
                buf, this.hitRegions, typeface, theme,
                toggle.cx, toggle.cy, 260.0,
                toggle.title, toggle.detail, toggle.command,
                toggle.engaged, true, toggle.command, accent);
        }

        // Theme quick picker: Graphite / Black OLED / Light Day
        appendLocalText(buf, typeface, 100.0, 336.0, 11.0, "Theme", theme.textSecondary, "left", 0.08);
        GraphicalInterfaceWidgets.appendSegmentedTrack(
            buf, this.hitRegions, typeface, theme, 400.0, 336.0, 520.0, 32.0,
            [
                { labelText: "Graphite", command: HmiCommand.SelectAmbientSwatch0 },
                { labelText: "Black",    command: HmiCommand.SelectAmbientSwatch1 },
                { labelText: "Light",    command: HmiCommand.SelectAmbientSwatch2 },
            ],
            Math.min(config.frontierThemeMode, 2), config.hoveredCommand);

        // Ambient accent swatch row (5 tint presets)
        appendLocalText(buf, typeface, 716.0, 336.0, 11.0, "Ambient", theme.textSecondary, "left", 0.08);
        for (let swatch = 0; swatch < 5; ++swatch)
        {
            const swatchCx = 830.0 + swatch * 58.0;
            const swatchCommand = HmiCommand.SelectAmbientSwatch0 + swatch;
            GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, swatchCommand, swatchCx, 336.0, 52.0, 52.0);
            const accentTint = GraphicalInterfaceWidgets.queryAmbientAccentTint(swatch);
            appendSurfaceDisc(buf, swatchCx, 336.0, 15.0, accentTint);
            if (config.cabinAmbientColorIndex === swatch)
            {
                appendRingStroke(buf, swatchCx, 336.0, 21.0, 2.0, theme.textPrimary);
            }
        }

        // Master volume slider
        appendLocalText(buf, typeface, 100.0, 406.0, 11.0, "Master Volume", theme.textSecondary, "left", 0.08);
        GraphicalInterfaceWidgets.appendLabeledSlider(
            buf, this.hitRegions, typeface, theme,
            HmiCommand.StepVolumeDown, HmiCommand.StepVolumeUp,
            100.0, 436.0, 640.0, `${config.masterVolumePercent}`, "%",
            config.masterVolumePercent / 100.0, accent);

        // Screen brightness readout (visual only, no step commands in the router)
        appendLocalText(buf, typeface, 800.0, 406.0, 11.0, "Screen Brightness", theme.textSecondary, "left", 0.08);
        GraphicalInterfaceWidgets.appendLabeledSlider(
            buf, null, typeface, theme,
            HmiCommand.None, HmiCommand.None,
            800.0, 436.0, 380.0, `${config.screenBrightnessPercent} %`, "",
            config.screenBrightnessPercent / 100.0, theme.textPrimary);

        // Bottom row: lock, clear notifications, push-to-talk
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.EngageLockScreen, {
                centerX: 240.0, centerY: 500.0, widthPx: 220.0, heightPx: 44.0,
                labelText: "Lock Screen",
            }, theme);
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.ClearNotificationList, {
                centerX: 520.0, centerY: 500.0, widthPx: 280.0, heightPx: 44.0,
                labelText: "Clear Notifications",
            }, theme);
        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.TogglePushToTalk, {
                centerX: 860.0, centerY: 500.0, widthPx: 240.0, heightPx: 44.0,
                labelText: config.pushToTalkTransmitting ? "Transmitting..." : "Push To Talk",
                visualStyle: config.pushToTalkTransmitting ? "accent" : null,
                accentTint: theme.positiveTint,
            }, theme);

        appendLocalText(
            buf, typeface, 640.0, 545.0, 9.6,
            "Tap the dimmed surface or Close to dismiss", theme.textMuted, "center", 0.04);
    }

    encodeLockScreenOverlay(buf, typeface, theme, reading, config)
    {
        GraphicalInterfaceWidgets.registerInteractiveZone(
            this.hitRegions, HmiCommand.DismissLockScreen, 640.0, 360.0, 1280.0, 720.0);
        appendLocalPanel(buf, 640.0, 360.0, 1280.0, 720.0, 0.0, [0.012, 0.013, 0.017, 0.985], [0.0, 0.0, 0.0, 0.0], 0.0);

        appendLocalText(buf, typeface, 640.0, 240.0, 96.0, "10:24", [0.97, 0.98, 1.00, 1.0], "center", 0.02);
        appendLocalText(buf, typeface, 640.0, 320.0, 16.0, "Monday, November 30", [0.78, 0.81, 0.87, 0.95], "center", 0.10);

        const lockTelemetry =
            `Range ${Math.round(reading.estimatedRangeKm ?? 0)} km  |  Cabin ${(config.driverCabinCelsius ?? 20.5).toFixed(1)} C  |  Parked lock armed`;
        appendLocalText(buf, typeface, 640.0, 366.0, 11.0, lockTelemetry, [0.55, 0.58, 0.65, 0.90], "center", 0.04);

        GraphicalInterfaceWidgets.appendCommandCapsule(
            buf, this.hitRegions, typeface, HmiCommand.DismissLockScreen, {
                centerX: 640.0, centerY: 470.0, widthPx: 240.0, heightPx: 48.0,
                labelText: "Unlock", visualStyle: "contrast",
            }, theme);

        appendLocalText(
            buf, typeface, 640.0, 540.0, 10.5, "Tap anywhere to unlock",
            [0.52, 0.55, 0.62, 0.85], "center", 0.08);
    }

    encodeSurface(buf, typeface, reading, config)
    {
        CenterConsoleHmiEncoder.ensureAppConfigDefaults(config);
        buf.resetCycle();
        this.hitRegions.length = 0;

        const dt = Math.max(0.001, Math.min(0.1, reading.deltaSeconds ?? (1.0 / 60.0)));
        this.arcadeLaneSpring.advance(config.arcadePlayerLane, dt);

        const theme = queryThemeScheme(config.frontierThemeMode, config.nightAmberTintActive);

        // Full-bleed backdrop plate
        appendLocalPanel(buf, 640.0, 360.0, 1280.0, 720.0, 0.0, theme.backdropTint, theme.backdropTint, 0.0);

        switch (config.activePage)
        {
            case HmiPageId.RouteNavigation:        this.encodeConnectPortalPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.VehicleDynamics:        this.encodeTuneBenchPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.CabinClimate:           this.encodeLightingBenchPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.CameraTelemetry:        this.encodeTelemetryDashboardPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.MediaAcoustics:         this.encodeTeamRadioPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.AppLauncherHome:        this.encodeHomeLauncherPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.VehicleCustomizerApp:   this.encodePaintBenchPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.EditorialFeedApp:       this.encodeExchangeConverterPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.ApplicationMarketApp:   this.encodeMarketplacePage(buf, typeface, theme, reading, config); break;
            case HmiPageId.ArcadeRacerApp:         this.encodeArcadeRacerPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.AppearanceThemeApp:     this.encodeSettingsPreferencesPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.TelemetryStorageApp:    this.encodeGalleryViewerPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.RecentAppsOverview:     this.encodeRecentOverviewPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.MessagingChatApp:       this.encodeMessagesThreadPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.CockpitClusterApp:      this.encodeCockpitClusterPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.EnergyPowertrainApp:    this.encodeEnergyPowertrainPage(buf, typeface, theme, reading, config); break;
            case HmiPageId.WalletFinanceApp:       this.encodeWalletFinancePage(buf, typeface, theme, reading, config); break;
            default:                               this.encodeHomeLauncherPage(buf, typeface, theme, reading, config); break;
        }

        // Heads-up notification banner (dismissed through its own zone)
        if (config.welcomeBannerVisible && !config.lockOverlayEngaged && !config.doNotDisturbActive)
        {
            GraphicalInterfaceWidgets.appendHeadsUpBanner(
                buf, this.hitRegions, typeface, theme, 640.0, 74.0,
                FrontierAppIconKind.Energy, "FrontierOS", "Graphite 3.7.2 is ready",
                "Night amber tint and new launcher applied", HmiCommand.DismissHeadsUpBanner);
        }

        // Status ribbon + navigation dock register AFTER page content so the reverse scan favors them
        GraphicalInterfaceWidgets.appendStatusRibbon(
            buf, this.hitRegions, typeface, theme, 1280.0,
            "10:24", "Graphite 3.7.2",
            Math.round(Math.max(0.0, Math.min(1.0, reading.fuelLevel01 ?? 0.0)) * 100.0),
            config.cloudSyncEnabled || config.onlineServerSelection !== 0,
            config.controlShadeVisible || config.activePage !== HmiPageId.AppLauncherHome);

        GraphicalInterfaceWidgets.appendNavigationDock(
            buf, this.hitRegions, typeface, theme, 1280.0, 720.0,
            config.launcherAllAppsOpen,
            config.activePage === HmiPageId.RecentAppsOverview,
            config.pushToTalkTransmitting,
            config.masterVolumePercent,
            config.hoveredCommand);

        // Transient overlays sit above every page zone
        if (config.controlShadeVisible && !config.lockOverlayEngaged)
        {
            this.encodeControlShadeOverlay(buf, typeface, theme, reading, config);
        }
        if (config.lockOverlayEngaged)
        {
            this.encodeLockScreenOverlay(buf, typeface, theme, reading, config);
        }
    }


}
