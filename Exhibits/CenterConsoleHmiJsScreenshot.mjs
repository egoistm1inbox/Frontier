/*============================================================================================================================================
                                    CENTERCONSOLEHMIJSSCREENSHOT.MJS
============================================================================================================================================*/
// 🧩 Phase-5 WebGL2 screenshot harness for Workbench/Runtime/TabletHmiStandaloneApp.js:
//    boots the standalone tablet demo headless (SwiftShader WebGL2), drives it through
//    URL states that mirror the C++ VehicleInstrumentationValidation render configs, and
//    captures the live canvas to Exhibits/Images/VehicleInstrumentationJs/*.png.
//
//    Run: node Exhibits/CenterConsoleHmiJsScreenshot.mjs
//    Deps (already vendored --no-save): playwright-core, @sparticuz/chromium

import { spawn } from "node:child_process";
import { mkdirSync, existsSync, rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import chromium from "@sparticuz/chromium";
import { chromium as pw } from "playwright-core";

const PORT = Number(process.env.HMI_SHOT_PORT || 8123);
const OUT_DIR = "Exhibits/Images/VehicleInstrumentationJs";
const BASE = `http://127.0.0.1:${PORT}/TabletHmi.html`;

// State name -> query string (mirrors the C++ harness render configs where params allow).
const STATES = [
    ["AndroidHome",       "app=5"],
    ["AppLauncherGrid",   "app=5&drawer=1"],
    ["SensorsRadar",      "app=3"],
    ["CarConfigLighting", "app=6&sub=0"],
    ["CarConfigSuspension", "app=6&sub=1"],
    ["CarConfigSeating",  "app=6&sub=2"],
    ["FeedExchange",      "app=7"],
    ["AppMarketStore",    "app=8"],
    ["ArcadeGameCenter",  "app=9&game=0"],
    ["MessengerApp",      "app=13"],
    ["CockpitCluster",    "app=14"],
    ["EnergyPowertrain",  "app=15"],
    ["WalletFinance",     "app=16"],
    ["ControlShadeOverlay", "app=5&shade=1"],
    ["LockScreenOverlay",   "app=5&lock=1"],
];

// HMI_SHOT_ONLY=Name1,Name2 limits the run to a subset (for resuming interrupted runs).
const ONLY = (process.env.HMI_SHOT_ONLY || "").split(",").map(v => v.trim()).filter(Boolean);
const ACTIVE_STATES = ONLY.length > 0 ? STATES.filter(([name]) => ONLY.includes(name)) : STATES;

function startServer()
{
    const proc = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], {
        cwd: process.cwd(),
        stdio: "ignore",
    });
    return proc;
}

async function main()
{
    mkdirSync(OUT_DIR, { recursive: true });
    const server = startServer();
    await sleep(700);
    const exe = await chromium.executablePath();
    const browser = await pw.launch({
        executablePath: exe,
        env: { ...process.env, LD_LIBRARY_PATH: "/tmp/al2023/lib" },
        args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    // SwiftShader frames are expensive and a perpetually-animating canvas never lets CDP
    // screenshot settle: auto-pause the rAF loop ~3s after each navigation.
    await page.addInitScript(() => {
        const orig = window.requestAnimationFrame.bind(window);
        window.__rafGate = true;
        window.requestAnimationFrame = cb => (window.__rafGate ? orig(cb) : 0);
        setTimeout(() => { window.__rafGate = false; }, 3000);
        // Force preserveDrawingBuffer so the live WebGL surface can be read back with
        // toDataURL (CDP page capture deadlocks against the SwiftShader compositor).
        const origGetContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, attrs) {
            if (type === "webgl2" || type === "webgl") {
                attrs = Object.assign({}, attrs, { preserveDrawingBuffer: true });
            }
            return origGetContext.call(this, type, attrs);
        };
    });
    let failures = 0;
    try
    {
        for (const [name, query] of ACTIVE_STATES)
        {
            await page.goto(`${BASE}?${query}`, { waitUntil: "load", timeout: 30000 });
            // Let the Outfit typeface bake + a few animation frames settle.
            await page.waitForSelector("#TabletHmiCanvas", { timeout: 15000 });
            await sleep(3400);
            const dataUrl = await page.evaluate(() => document.getElementById("TabletHmiCanvas").toDataURL("image/png"));
            const shot = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
            const { writeFileSync } = await import("node:fs");
            writeFileSync(`${OUT_DIR}/${name}.png`, shot);
            console.log(`[SHOT] ${name}.png  (${(shot.length / 1024).toFixed(0)} KB)`);
        }
    }
    catch (error)
    {
        console.error(`[FAIL] ${error.message}`);
        failures = 1;
    }
    finally
    {
        await browser.close();
        server.kill("SIGTERM");
    }
    console.log(failures === 0
        ? `[PASS] Captured ${ACTIVE_STATES.length} WebGL2 HMI screenshots to ${OUT_DIR}/`
        : "[FAIL] Screenshot harness failed");
    process.exit(failures);
}

main();
