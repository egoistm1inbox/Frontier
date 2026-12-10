/*============================================================================================================================================
                                    CENTERCONSOLEHMICODERJSVALIDATION.MJS
============================================================================================================================================*/
// 🧩 Headless Phase-4 WebGL2 validation for Workbench/Units/CenterConsoleHmiEncoder.js:
//    enum parity with Engine/Components/Instrumentation/VehicleInstrumentReading.h, consumer
//    command coverage, and 17-page primitive/zone emission (no DOM, no GPU).
//
//    Run: node Exhibits/CenterConsoleHmiEncoderJsValidation.mjs

import { CenterConsoleHmiEncoder, HmiCommand, HmiPageId, queryThemeScheme } from '../Workbench/Units/CenterConsoleHmiEncoder.js';
import { FrontierAppIconKind, GraphicalInterfaceWidgets } from '../Workbench/Runtime/GraphicalInterfaceWidgets.js';
import { InstrumentPrimitiveBuffer, ProceduralTypefaceSheet } from '../Workbench/Runtime/ProceduralTypefaceBuilder.js';

function verify(condition, message)
{
    if (!condition)
    {
        console.error(`[FAIL] ${message}`);
        process.exit(1);
    }
}

// 1. Commands the WebGL2 runtime references by name must exist after every enum sync.
const ConsumerCommandNames = [
    'CameraSourceBirdsEye', 'CameraSourceFront', 'CameraSourceRear',
    'MediaNextTrack', 'MediaPlayPause', 'MediaPrevTrack',
    'NavigationZoomIn', 'NavigationZoomOut',
    'SliderDamperScrub', 'SliderMediaProgressScrub', 'SliderRideHeightScrub',
    'SliderSeatReclineScrub', 'SliderSeatSlideScrub', 'SoundstagePadTouch',
    'MessengerChatScrollbarScrub', 'MessengerThreadScrollbarScrub',
    'OpenAllAppsDrawer', 'OpenRecentAppsOverview', 'LaunchMessagingApp',
    'ArcadePlayAgain', 'ArcadeTriggerBoost', 'ToggleControlShade',
];
for (const name of ConsumerCommandNames)
    verify(HmiCommand[name] !== undefined, `consumer command ${name} missing from HmiCommand`);

// 2. C++ uint8 parity for boundary-critical values.
const ParityExpectations = {
    ToggleControlShade: 148, DismissLockScreen: 149, EngageLockScreen: 150,
    DismissHeadsUpBanner: 151, LaunchCockpitClusterApp: 156,
    LaunchEnergyPowertrainApp: 157, LaunchWalletFinanceApp: 158,
    SelectAmbientSwatch0: 41, SelectAmbientSwatch4: 45, SelectRideHeightLow: 46,
    ExchangeDigit1: 251, ExchangeExecuteSwap: 255,
};
for (const [name, value] of Object.entries(ParityExpectations))
    verify(HmiCommand[name] === value, `parity: ${name} expected ${value}, got ${HmiCommand[name]}`);

// 3. JS-local extension stays beyond the C++ uint8 range.
for (const name of ['SliderDamperScrub', 'SliderRideHeightScrub', 'SoundstagePadTouch'])
    verify(HmiCommand[name] >= 256, `JS-local command ${name} must live at >= 256`);

// 4. Page identities 0..16 + Count.
verify(HmiPageId.Count === 17, `HmiPageId.Count expected 17, got ${HmiPageId.Count}`);
verify(HmiPageId.CockpitClusterApp === 14, 'CockpitClusterApp page id');
verify(HmiPageId.EnergyPowertrainApp === 15, 'EnergyPowertrainApp page id');
verify(HmiPageId.WalletFinanceApp === 16, 'WalletFinanceApp page id');

// 5. Every page encodes headless with primitives and registered touch zones.
const encoder = new CenterConsoleHmiEncoder();
const buffer = new InstrumentPrimitiveBuffer(8192);
buffer.configureSurface(1280, 720);
const typeface = new ProceduralTypefaceSheet();
typeface.initialize();
const reading = {
    deltaSeconds: 1.0 / 60.0, speedKph: 118.0, activeGear: 4,
    elapsedSeconds: 84.0, engineRpm: 3200.0,
};

for (let page = 0; page < HmiPageId.Count; ++page)
{
    encoder.encodeSurface(buffer, typeface, reading, { activePage: page });
    verify(buffer.count > 0, `page ${page} produced zero primitives`);
    verify(encoder.hitRegions.length > 0, `page ${page} registered zero touch zones`);
}

// 6. Direct exercise of the newly ported toolkit methods (catches missing imports/args).
const theme = queryThemeScheme(0, false);
const beforeToolkit = buffer.count;
GraphicalInterfaceWidgets.appendStatusRibbon(
    buffer, encoder.hitRegions, typeface, theme, 1280.0,
    '10:24', 'Graphite 3.7.2 is ready', 78, true, true);
GraphicalInterfaceWidgets.appendWindowHeader(
    buffer, encoder.hitRegions, typeface, theme, 1280.0,
    'Settings', 'Graphite surface preferences', false);
GraphicalInterfaceWidgets.appendSwitchControl(
    buffer, encoder.hitRegions, theme, HmiCommand.ToggleDayNight, 640.0, 360.0, true, false);
GraphicalInterfaceWidgets.appendSegmentedTrack(
    buffer, encoder.hitRegions, typeface, theme, 640.0, 400.0, 600.0, 34.0,
    [
        { labelText: 'Exterior', command: HmiCommand.ToggleLightingInteriorTab },
        { labelText: 'Interior', command: HmiCommand.ToggleLightingInteriorTab },
    ],
    0, HmiCommand.None);
GraphicalInterfaceWidgets.appendLabeledSlider(
    buffer, encoder.hitRegions, typeface, theme,
    HmiCommand.DriverTempDown, HmiCommand.DriverTempUp,
    100.0, 460.0, 500.0, '18.0', 'C', 0.5, [0.24, 0.57, 1.0, 1.0]);
verify(buffer.count > beforeToolkit, 'new toolkit methods produced zero primitives');

// 7. All 14 FrontierOS circular application icons + the heads-up banner.
const beforeIcons = buffer.count;
for (let kind = 0; kind < FrontierAppIconKind.Count; ++kind)
{
    GraphicalInterfaceWidgets.appendCircularAppIcon(
        buffer, encoder.hitRegions, typeface, theme, HmiCommand.OpenAllAppsDrawer,
        {
            centerX: 80.0 + (kind % 7) * 90.0, centerY: 560.0 + Math.floor(kind / 7) * 60.0,
            diameterPx: 78.0, iconKind: kind,
            captionText: kind === 0 ? 'Tune' : '',
            hoveredFocus: kind === 1, updateDotActive: kind === 2,
        });
}
GraphicalInterfaceWidgets.appendHeadsUpBanner(
    buffer, encoder.hitRegions, typeface, theme, 640.0, 74.0,
    FrontierAppIconKind.Settings, 'FrontierOS', 'Graphite 3.7.2 is ready',
    'Night amber tint and new launcher applied', HmiCommand.DismissHeadsUpBanner);
verify(buffer.count > beforeIcons, 'circular icons / heads-up banner produced zero primitives');

// 8. Overlay encoders render and the overlay touch vocabulary mutates configuration.
const themeDark = queryThemeScheme(0, false);
const overlayCfg = { activePage: HmiPageId.AppLauncherHome };
const beforeOverlays = buffer.count;
encoder.encodeControlShadeOverlay(buffer, typeface, themeDark, reading, overlayCfg);
encoder.encodeLockScreenOverlay(buffer, typeface, themeDark, reading, overlayCfg);
verify(buffer.count > beforeOverlays, 'overlay encoders produced zero primitives');

const shadeCfg = { activePage: HmiPageId.AppLauncherHome };
CenterConsoleHmiEncoder.applyTouchResult(HmiCommand.ToggleControlShade, shadeCfg);
verify(shadeCfg.controlShadeVisible === true, 'ToggleControlShade must raise the shade');
CenterConsoleHmiEncoder.applyTouchResult(HmiCommand.ToggleControlShade, shadeCfg);
verify(shadeCfg.controlShadeVisible === false, 'ToggleControlShade must lower the shade');
CenterConsoleHmiEncoder.applyTouchResult(HmiCommand.StepVolumeUp, shadeCfg);
verify(shadeCfg.masterVolumePercent === 75, 'StepVolumeUp must add 5 percent');
CenterConsoleHmiEncoder.applyTouchResult(HmiCommand.StepVolumeDown, shadeCfg);
CenterConsoleHmiEncoder.applyTouchResult(HmiCommand.StepVolumeDown, shadeCfg);
verify(shadeCfg.masterVolumePercent === 65, 'StepVolumeDown must subtract 5 percent');
CenterConsoleHmiEncoder.applyTouchResult(HmiCommand.SelectAmbientSwatch2, shadeCfg);
verify(shadeCfg.frontierThemeMode === 2 && shadeCfg.cabinAmbientColorIndex === 2,
    'swatch 2 must drive theme mode + ambient index');
CenterConsoleHmiEncoder.applyTouchResult(HmiCommand.ToggleDaytimeSignature, shadeCfg);
verify(shadeCfg.nightAmberTintActive === shadeCfg.daytimeSignatureAmber,
    'daytime signature must mirror into night amber tint');
CenterConsoleHmiEncoder.applyTouchResult(HmiCommand.LaunchCockpitClusterApp, shadeCfg);
verify(shadeCfg.activePage === HmiPageId.CockpitClusterApp, 'cockpit launch must switch page');
CenterConsoleHmiEncoder.applyTouchResult(HmiCommand.TogglePushToTalk, shadeCfg);
verify(shadeCfg.pushToTalkTransmitting === true && shadeCfg.activePage === HmiPageId.MediaAcoustics,
    'PTT must transmit and open Team Radio');
CenterConsoleHmiEncoder.applyTouchResult(HmiCommand.EngageLockScreen, shadeCfg);
verify(shadeCfg.lockOverlayEngaged === true, 'EngageLockScreen must lock');
CenterConsoleHmiEncoder.applyTouchResult(HmiCommand.DismissLockScreen, shadeCfg);
verify(shadeCfg.lockOverlayEngaged === false, 'DismissLockScreen must unlock');
CenterConsoleHmiEncoder.applyTouchResult(HmiCommand.DismissHeadsUpBanner, shadeCfg);
verify(shadeCfg.welcomeBannerVisible === false, 'banner dismissal must hide the banner');

// 9. Home launcher touch contracts (mirror of the C++ harness probes).
encoder.hitRegions.length = 0;
encoder.encodeHomeLauncherPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.AppLauncherHome, launcherAllAppsOpen: false });
verify(encoder.resolveTouch(900.0 / 1280.0, 616.0 / 720.0).command === HmiCommand.OpenAllAppsDrawer,
    'home (900,616) must open the all-apps drawer');
verify(encoder.resolveTouch(662.0 / 1280.0, 602.0 / 720.0).command === HmiCommand.LaunchMessagingApp,
    'home (662,602) must launch Messenger');

encoder.hitRegions.length = 0;
encoder.encodeHomeLauncherPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.AppLauncherHome, launcherAllAppsOpen: true });
verify(encoder.resolveTouch(190.0 / 1280.0, 226.0 / 720.0).command === HmiCommand.LaunchCarCustomizerApp,
    'drawer (190,226) must be Paint at index 0');
verify(encoder.resolveTouch(190.0 / 1280.0, 412.0 / 720.0).command === HmiCommand.SelectPageClimate,
    'drawer (190,412) must be Lighting at index 7');

// 10. Connect portal + Team Radio pages register their contracts.
encoder.hitRegions.length = 0;
encoder.encodeConnectPortalPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.RouteNavigation });
verify(encoder.resolveTouch(400.0 / 1280.0, 220.0 / 720.0).command === HmiCommand.ConnectEndpointEos,
    'connect card (400,220) must select EOS');
verify(encoder.resolveTouch(880.0 / 1280.0, 350.0 / 720.0).command === HmiCommand.ConnectEndpointDedicated,
    'connect card (880,350) must select Dedicated');

encoder.hitRegions.length = 0;
encoder.encodeTeamRadioPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.MediaAcoustics });
verify(encoder.resolveTouch(760.0 / 1280.0, 300.0 / 720.0).command === HmiCommand.TogglePushToTalk,
    'PTT platter (760,300) must toggle push-to-talk');
verify(encoder.resolveTouch(560.0 / 1280.0, 560.0 / 720.0).command === HmiCommand.RadioStepStationDown,
    'CH - capsule must step the station down');

// 11. Tune + Lighting bench contracts.
encoder.hitRegions.length = 0;
encoder.encodeTuneBenchPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.VehicleDynamics });
verify(encoder.resolveTouch(225.0 / 1280.0, 556.0 / 720.0).command === HmiCommand.SuspensionSoften,
    'stiffness slider track-left half must soften suspension');
verify(encoder.resolveTouch(530.0 / 1280.0, 280.0 / 720.0).command === HmiCommand.ToggleStabilityEsc,
    'stability switch at (530,280) must toggle ESC');

encoder.hitRegions.length = 0;
encoder.encodeLightingBenchPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.CabinClimate });
verify(encoder.resolveTouch(138.0 / 1280.0, 240.0 / 720.0).command === HmiCommand.DriverTempDown,
    'driver slider track-left half must step temperature down');
verify(encoder.resolveTouch(140.0 / 1280.0, 400.0 / 720.0).command === HmiCommand.ToggleSeatHeatLeft,
    'driver heat pill must cycle seat heating');

// 12. Paint + Telemetry bench contracts.
encoder.hitRegions.length = 0;
encoder.encodePaintBenchPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.VehicleCustomizerApp });
verify(encoder.resolveTouch(165.0 / 1280.0, 168.0 / 720.0).command === HmiCommand.SelectPaintSkin0,
    'first skin row (165,168) must select Mirage');
verify(encoder.resolveTouch(1150.0 / 1280.0, 616.0 / 720.0).command === HmiCommand.ApplyPaintConfiguration,
    'apply pill (1150,616) must commit the paint setup');

encoder.hitRegions.length = 0;
encoder.encodeTelemetryDashboardPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.CameraTelemetry });
verify(encoder.resolveTouch(416.0 / 1280.0, 122.0 / 720.0).command === HmiCommand.SelectCameraPreset0,
    'camera track first segment must pick the 3/4 preset');

// 13. Exchange + Marketplace contracts.
encoder.hitRegions.length = 0;
encoder.encodeExchangeConverterPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.EditorialFeedApp });
verify(encoder.resolveTouch(940.0 / 1280.0, 470.0 / 720.0).command === HmiCommand.ExchangeExecuteSwap,
    'execute pill (940,470) must run the swap');
verify(encoder.resolveTouch(300.0 / 1280.0, 430.0 / 720.0).command === HmiCommand.ExchangeDigit1,
    'keypad key (300,430) must be digit 1');

encoder.hitRegions.length = 0;
encoder.encodeMarketplacePage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.ApplicationMarketApp });
verify(encoder.resolveTouch(640.0 / 1280.0, 212.0 / 720.0).command === HmiCommand.MarketTriggerSlot0,
    'hero plate (640,212) must trigger slot 0');
verify(encoder.resolveTouch(240.0 / 1280.0, 330.0 / 720.0).command === HmiCommand.MarketTriggerSlot1,
    'first grid card (240,330) must trigger slot 1');

// 14. Settings + Gallery contracts.
encoder.hitRegions.length = 0;
encoder.encodeSettingsPreferencesPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.AppearanceThemeApp });
verify(encoder.resolveTouch(600.0 / 1280.0, 240.0 / 720.0).command === HmiCommand.SelectAmbientSwatch0,
    'theme card (600,240) must select Graphite');
verify(encoder.resolveTouch(470.0 / 1280.0, 386.0 / 720.0).command === HmiCommand.SelectAmbientSwatch0,
    'first ambient swatch must select swatch 0');

encoder.hitRegions.length = 0;
encoder.encodeGalleryViewerPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.TelemetryStorageApp });
verify(encoder.resolveTouch(240.0 / 1280.0, 220.0 / 720.0).command === HmiCommand.StorageSelectSlot0,
    'first gallery tile must select storage slot 0');
verify(encoder.resolveTouch(400.0 / 1280.0, 606.0 / 720.0).command === HmiCommand.ToggleWelcomeCarpet,
    'wallpaper pill must toggle the home wallpaper');

// 15. Recent overview + Wallet contracts.
encoder.hitRegions.length = 0;
encoder.encodeRecentOverviewPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.RecentAppsOverview });
verify(encoder.resolveTouch(186.0 / 1280.0, 338.0 / 720.0).command === HmiCommand.LaunchCarCustomizerApp,
    'first recent card (186,338) must relaunch Paint');
verify(encoder.resolveTouch(640.0 / 1280.0, 598.0 / 720.0).command === HmiCommand.OpenAppLauncherGrid,
    'home pill must return to the launcher');

encoder.hitRegions.length = 0;
encoder.encodeWalletFinancePage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.WalletFinanceApp });
verify(encoder.resolveTouch(400.0 / 1280.0, 506.0 / 720.0).command === HmiCommand.WalletDepositDemoFunds,
    'deposit pill (400,506) must add demo funds');
verify(encoder.resolveTouch(460.0 / 1280.0, 122.0 / 720.0).command === HmiCommand.SelectWalletSection0,
    'first wallet section segment must select the Wallet tab');

// 16. Energy + Cockpit contracts.
encoder.hitRegions.length = 0;
encoder.encodeEnergyPowertrainPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.EnergyPowertrainApp });
verify(encoder.resolveTouch(1080.0 / 1280.0, 516.0 / 720.0).command === HmiCommand.TriggerChargingSession,
    'session pill (1080,516) must toggle charging');
verify(encoder.resolveTouch(385.0 / 1280.0, 122.0 / 720.0).command === HmiCommand.SelectPowertrainGas,
    'first powertrain segment must select Gas');

encoder.hitRegions.length = 0;
encoder.encodeCockpitClusterPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.CockpitClusterApp });
verify(encoder.resolveTouch(1000.0 / 1280.0, 260.0 / 720.0).command === HmiCommand.ThemeSelectCluster0,
    'first cluster theme row must select Sport Chrono');
verify(encoder.resolveTouch(1000.0 / 1280.0, 616.0 / 720.0).command === HmiCommand.ThemeCycleDashWidgets,
    'dash pill must cycle widget layouts');

// 17. Messages thread contracts.
encoder.hitRegions.length = 0;
encoder.encodeMessagesThreadPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.MessagingChatApp });
verify(encoder.resolveTouch(279.0 / 1280.0, 360.0 / 720.0).command === HmiCommand.MessengerThreadScrollbarScrub,
    'thread scrubber (279,360) must drag the list');
verify(encoder.resolveTouch(150.0 / 1280.0, 616.0 / 720.0).command === HmiCommand.MessengerSendQuickMessage,
    'quick send FAB (150,616) must send');
verify(encoder.resolveTouch(1048.0 / 1280.0, 234.0 / 720.0).command === HmiCommand.MessengerToggleVoiceCall,
    'voice button must toggle the call');

// 18. Arcade contracts (mirrors the C++ boot-sweep probes).
encoder.hitRegions.length = 0;
encoder.encodeArcadeRacerPage(buffer, typeface, themeDark, reading, { activePage: HmiPageId.ArcadeRacerApp });
verify(encoder.resolveTouch(190.0 / 1280.0, 140.0 / 720.0).command === HmiCommand.ArcadeSelectGameOutrun,
    'first game chip (190,140) must select Outrun');
verify(encoder.resolveTouch(360.0 / 1280.0, 396.0 / 720.0).command === HmiCommand.ArcadeSelectLane0,
    'left lane column (360,396) must select lane 0');
verify(encoder.resolveTouch(640.0 / 1280.0, 636.0 / 720.0).command === HmiCommand.ArcadeTriggerBoost,
    'boost capsule (640,636) must trigger boost');

// 19. Full encodeSurface dispatch: dock contracts + overlay gating.
const surfaceCfg = { activePage: HmiPageId.AppLauncherHome };
encoder.hitRegions.length = 0;
encoder.encodeSurface(buffer, typeface, reading, surfaceCfg);
verify(encoder.resolveTouch(510.0 / 1280.0, 690.0 / 720.0).command === HmiCommand.OpenAllAppsDrawer,
    'dock apps (510,690) must open the drawer');
verify(encoder.resolveTouch(588.0 / 1280.0, 690.0 / 720.0).command === HmiCommand.AndroidNavigateBack,
    'dock back (588,690) must navigate back');
verify(encoder.resolveTouch(678.0 / 1280.0, 690.0 / 720.0).command === HmiCommand.OpenAndroidHomeScreen,
    'dock home (678,690) must go home');
verify(encoder.resolveTouch(748.0 / 1280.0, 690.0 / 720.0).command === HmiCommand.OpenRecentAppsOverview,
    'dock recents (748,690) must open recents');
verify(encoder.resolveTouch(1090.0 / 1280.0, 690.0 / 720.0).command === HmiCommand.TogglePushToTalk,
    'dock mic (1090,690) must toggle push-to-talk');

surfaceCfg.controlShadeVisible = true;
encoder.hitRegions.length = 0;
encoder.encodeSurface(buffer, typeface, reading, surfaceCfg);
verify(encoder.resolveTouch(640.0 / 1280.0, 360.0 / 720.0).command === HmiCommand.ToggleControlShade,
    'open shade must own the center hit test');
surfaceCfg.controlShadeVisible = false;
surfaceCfg.lockOverlayEngaged = true;
encoder.hitRegions.length = 0;
encoder.encodeSurface(buffer, typeface, reading, surfaceCfg);
verify(encoder.resolveTouch(640.0 / 1280.0, 360.0 / 720.0).command === HmiCommand.DismissLockScreen,
    'lock screen must own the center hit test');
surfaceCfg.lockOverlayEngaged = false;

console.log(`[PASS] WebGL2 HMI encoder: ${HmiPageId.Count} pages, ${Object.keys(HmiCommand).length} commands, C++ parity verified`);
