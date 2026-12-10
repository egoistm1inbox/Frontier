/*============================================================================================================================================
                                    CENTERCONSOLEHIPARITYCOMPARE.MJS
============================================================================================================================================*/
// 🧩 Phase-5 parity report: pairs each C++ VehicleInstrumentationValidation render with its
//    JS WebGL2 screenshot (Exhibits/Images/VehicleInstrumentationJs) and reports the mean
//    absolute per-pixel difference on luma. The two engines rasterize independently (C++
//    software SDF rasterizer + software 3D studio vs SwiftShader WebGL2 + JS studio), so the
//    gate is a coarse structural-similarity threshold, not bit equality.
//
//    Run: node Exhibits/CenterConsoleHmiParityCompare.mjs

import { readFileSync, existsSync } from "node:fs";
import { PNG } from "pngjs";

const CPP_DIR = "Exhibits/Images/VehicleInstrumentation";
const JS_DIR  = "Exhibits/Images/VehicleInstrumentationJs";

const PAIRS = [
    ["HmiAndroidHomeRender.png",      "AndroidHome.png"],
    ["HmiAppLauncherGridRender.png",  "AppLauncherGrid.png"],
    ["HmiSensorsRadarRender.png",     "SensorsRadar.png"],
    ["HmiCarConfigLightingRender.png","CarConfigLighting.png"],
    ["HmiCarConfigSuspensionRender.png", "CarConfigSuspension.png"],
    ["HmiCarConfigSeatingRender.png", "CarConfigSeating.png"],
    ["HmiFeedMagazineRender.png",     "FeedExchange.png"],
    ["HmiAppMarketStoreRender.png",   "AppMarketStore.png"],
    ["HmiArcadeGameCenterRender.png", "ArcadeGameCenter.png"],
    ["HmiMessengerAppRender.png",     "MessengerApp.png"],
    ["HmiCockpitClusterRender.png",   "CockpitCluster.png"],
    ["HmiEnergyPowertrainRender.png", "EnergyPowertrain.png"],
    ["HmiWalletFinanceRender.png",    "WalletFinance.png"],
];

// Mean absolute luma difference in [0, 255]; 0 = identical. Threshold accounts for the
// independent 3D studio compositors and AA differences while catching layout/page errors.
const MAE_THRESHOLD = 46.0;

function lumaMae(a, b)
{
    if (a.width !== b.width || a.height !== b.height)
        return { mae: 255.0, note: `size mismatch ${a.width}x${a.height} vs ${b.width}x${b.height}` };
    let sum = 0;
    const n = a.width * a.height;
    for (let i = 0; i < n; i++)
    {
        const o = i * 4;
        const la = 0.2126 * a.data[o] + 0.7152 * a.data[o + 1] + 0.0722 * a.data[o + 2];
        const lb = 0.2126 * b.data[o] + 0.7152 * b.data[o + 1] + 0.0722 * b.data[o + 2];
        sum += Math.abs(la - lb);
    }
    return { mae: sum / n, note: "" };
}

let failures = 0;
let rows = 0;
for (const [cppName, jsName] of PAIRS)
{
    const cppPath = `${CPP_DIR}/${cppName}`;
    const jsPath  = `${JS_DIR}/${jsName}`;
    if (!existsSync(cppPath) || !existsSync(jsPath))
    {
        console.log(`[MISS] ${cppName} / ${jsName}`);
        failures++;
        continue;
    }
    const cpp = PNG.sync.read(readFileSync(cppPath));
    const js  = PNG.sync.read(readFileSync(jsPath));
    const { mae, note } = lumaMae(cpp, js);
    const ok = mae <= MAE_THRESHOLD;
    if (!ok) failures++;
    rows++;
    console.log(`${ok ? "[PASS]" : "[FAIL]"} ${jsName.padEnd(26)} vs ${cppName.padEnd(36)} lumaMAE=${mae.toFixed(2)}${note ? " (" + note + ")" : ""}`);
}
console.log(failures === 0
    ? `[PASS] WebGL2/Software rasterizer parity: ${rows}/${PAIRS.length} states within luma MAE <= ${MAE_THRESHOLD}`
    : `[FAIL] ${failures} state(s) outside parity threshold`);
process.exit(failures === 0 ? 0 : 1);
