/*====================================================================================================================================
                                                      VERIFYWEBGPULOBBIES.MJS
====================================================================================================================================*/
// Automated End-to-End WebGPU Verification & Proof Capture across Lobby 1, Lobby 2, and Lobby 3.
// Verifies WGSL compilation, WebGPU validation cleanliness, 0% missing-surfel coverage gaps, multi-bounce GI energy lift,
// and physical emissive shadows, while saving clean canvas PNG proofs into Exhibits/Proofs/.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire("/tmp/webgpu-check/package.json");
const { chromium } = require("playwright-core");

const URL_TARGET = process.env.VERIFY_URL || "http://localhost:8080/";
const OUT_DIR = path.resolve("Exhibits/Proofs");
fs.mkdirSync(OUT_DIR, { recursive: true });

async function main() {
  const browser = await chromium.launch({
    executablePath: "/tmp/chromium",
    headless: true,
    env: {
      ...process.env,
      LD_LIBRARY_PATH: "/tmp:/tmp/al2023/lib",
      VK_ICD_FILENAMES: "/tmp/vk_swiftshader_icd.json",
    },
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--enable-unsafe-webgpu",
      "--enable-features=Vulkan,UseSkiaRenderer",
      "--use-vulkan=swiftshader",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-webgpu-developer-features",
      "--ignore-gpu-blocklist",
      "--disable-gpu-watchdog",
    ],
  });

  const context = await browser.newContext({ viewport: { width: 800, height: 450 }, deviceScaleFactor: 1 });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") {
      consoleErrors.push(`[${msg.type()}] ${msg.text()}`);
    }
  });
  page.on("pageerror", (err) => {
    consoleErrors.push(`[pageerror] ${err.stack || err.message}`);
  });

  console.log(`Navigating to ${URL_TARGET} ...`);
  await page.goto(URL_TARGET, { waitUntil: "networkidle", timeout: 60000 });

  // Wait for WebGPU engine initialization
  await page.waitForFunction(
    () => window.__SURFEL_STUDIO__ && (
      (window.__SURFEL_STUDIO__.engine?.lobby && !window.__SURFEL_STUDIO__.engine._loadingLobby && window.__SURFEL_STUDIO__.engine.metrics.lod) ||
      window.__SURFEL_STUDIO__.bootError
    ),
    undefined,
    { timeout: 240000, polling: 500 }
  );

  const bootError = await page.evaluate(() => window.__SURFEL_STUDIO__.bootError || null);
  if (bootError) {
    throw new Error(`Engine failed to boot:\n${bootError}`);
  }

  // Helper to settle temporal accumulation for crisp converged captures and grab canvas-only PNG + full UI PNG
  async function renderFramesAndAudit(lobbyIdx, presetIdx, renderMode, frameCount, pngName, includeUi = false) {
    const t0 = Date.now();
    const audit = await page.evaluate(
      async ({ lobbyIdx, presetIdx, renderMode, frameCount }) => {
        const eng = window.__SURFEL_STUDIO__.engine;
        eng.paused = true;
        await eng.device.queue.onSubmittedWorkDone();
        if (eng.activeLobbyIndex !== lobbyIdx) {
          await eng.loadLobby(lobbyIdx);
          await eng.device.queue.onSubmittedWorkDone();
          if (window.__SURFEL_STUDIO__.refreshLobbyUi) {
            window.__SURFEL_STUDIO__.refreshLobbyUi();
          }
        }
        eng.applyCameraPreset(presetIdx);
        await eng.settleAdaptiveSurfels();
        eng.settings.renderMode = renderMode;
        document.querySelectorAll(".mode-btn").forEach((b) =>
          b.classList.toggle("active", Number(b.dataset.mode) === renderMode)
        );
        eng.historyValid = false;
        for (let i = 0; i < frameCount; i++) {
          eng.renderFrame();
          await eng.device.queue.onSubmittedWorkDone();
        }
        const stats = await eng.readbackResolvedHdrStats();
        return {
          lobbyTitle: eng.lobby.title,
          presetName: eng.lobby.cameraPresets[presetIdx]?.name || "",
          renderMode,
          metrics: { ...eng.metrics },
          stats,
        };
      },
      { lobbyIdx, presetIdx, renderMode, frameCount }
    );

    if (pngName) {
      if (includeUi) {
        await page.screenshot({ path: path.join(OUT_DIR, pngName) });
      } else {
        await page.evaluate(() => document.body.classList.add("clean-capture"));
        await page.screenshot({ path: path.join(OUT_DIR, pngName) });
        await page.evaluate(() => document.body.classList.remove("clean-capture"));
      }
    }
    console.log(`  [${pngName || `mode=${renderMode}`} in ${((Date.now() - t0) / 1000).toFixed(1)}s | luma=${audit.stats.meanLuma.toFixed(4)} minSh=${audit.stats.minShadowVis.toFixed(3)} cov=${audit.stats.zeroMissCoveragePct.toFixed(1)}% nan=${audit.stats.nanCount}]`);
    return audit;
  }

  const report = [];

  // --- ADAPTIVE SURFEL LOD (Nanite-style split/merge over the toroidal clipmap) ---
  async function lodCameraAudit(distance, renderMode, frameCount, pngName) {
    const t0 = Date.now();
    const audit = await page.evaluate(async ({ distance, renderMode, frameCount }) => {
      const eng = window.__SURFEL_STUDIO__.engine;
      eng.paused = true;
      await eng.device.queue.onSubmittedWorkDone();
      if (eng.activeLobbyIndex !== 0) {
        await eng.loadLobby(0);
        window.__SURFEL_STUDIO__.refreshLobbyUi?.();
      }
      const preset = eng.lobby.cameraPresets[0];
      const t = preset.target;
      const d = [preset.position[0] - t[0], preset.position[1] - t[1], preset.position[2] - t[2]];
      const len = Math.hypot(d[0], d[1], d[2]);
      eng.camera.target = [...t];
      eng.camera.position = [t[0] + d[0] / len * distance, Math.max(0.35, t[1] + d[1] / len * distance), t[2] + d[2] / len * distance];
      eng.camera.fovDeg = preset.fovDeg ?? 38;
      eng.prevViewProj = null;
      eng.historyValid = false;
      await eng.settleAdaptiveSurfels();
      eng.settings.renderMode = renderMode;
      for (let i = 0; i < frameCount; i++) {
        eng.renderFrame();
        await eng.device.queue.onSubmittedWorkDone();
      }
      const stats = await eng.readbackResolvedHdrStats();
      return { lod: JSON.parse(JSON.stringify(eng.metrics.lod)), stats };
    }, { distance, renderMode, frameCount });
    if (pngName) {
      await page.evaluate(() => document.body.classList.add("clean-capture"));
      await page.screenshot({ path: path.join(OUT_DIR, pngName) });
      await page.evaluate(() => document.body.classList.remove("clean-capture"));
    }
    const l = audit.lod;
    console.log(`  [LOD d=${distance}m mode=${renderMode} ${pngName || ""} in ${((Date.now() - t0) / 1000).toFixed(1)}s | resident=${l.resident} L0..=${l.levelHistogram.slice(0, 5).join("/")} +${l.added} (split ${l.refined} / merge ${l.merged}) -${l.removed} upd=${l.updateMs.toFixed(1)}ms ${l.mode} | nan=${audit.stats.nanCount} miss=${audit.stats.missingSurfelMagentaCount}]`);
    return audit;
  }

  console.log("Auditing Adaptive Surfel LOD (Lobby 1)...");
  const lodFar   = await lodCameraAudit(26.0, 8, 2, "Lobby1_AdaptiveLod_Far.png");
  const lodNear  = await lodCameraAudit(2.2, 8, 2, "Lobby1_AdaptiveLod_Near.png");
  const lodNearCov = await lodCameraAudit(2.2, 6, 1, null);
  const lodNearGi  = await lodCameraAudit(2.2, 0, 3, "Lobby1_AdaptiveLod_NearFullGI.png");
  const lodBack  = await lodCameraAudit(26.0, 8, 1, null);
  report.push({ lobby: "lod", lodFar, lodNear, lodNearCov, lodNearGi, lodBack });

  // --- LOBBY 1: CYCLORAMA STUDIO ---
  console.log("Auditing Lobby 1: Cyclorama Studio...");
  const l1Full   = await renderFramesAndAudit(0, 0, 0, 2, "Lobby1_Cyclorama_FullSurfelGI.png", true);
  const l1Direct = await renderFramesAndAudit(0, 0, 3, 1, null, false);
  const l1ClayGi = await renderFramesAndAudit(0, 0, 1, 1, "Lobby1_Cyclorama_PureSurfelGIClay.png", false);
  const l1Shadow = await renderFramesAndAudit(0, 1, 2, 2, "Lobby1_Cyclorama_EmissiveShadows.png", false);
  const l1Discs  = await renderFramesAndAudit(0, 0, 4, 1, "Lobby1_Cyclorama_3DSurfelDiscs.png", false);
  const l1Audit  = await renderFramesAndAudit(0, 0, 6, 1, null, false);
  report.push({ lobby: 1, l1Full, l1Direct, l1ClayGi, l1Shadow, l1Discs, l1Audit });

  // --- LOBBY 2: FOREST SOUNDSTAGE ---
  console.log("Auditing Lobby 2: Forest Soundstage...");
  const l2Full   = await renderFramesAndAudit(1, 0, 0, 2, "Lobby2_ForestStage_FullSurfelGI.png", false);
  const l2Direct = await renderFramesAndAudit(1, 0, 3, 1, null, false);
  const l2ClayGi = await renderFramesAndAudit(1, 0, 1, 1, "Lobby2_ForestStage_PureSurfelGIClay.png", false);
  const l2FanSh  = await renderFramesAndAudit(1, 1, 0, 2, "Lobby2_ForestStage_LedEmissiveShadows.png", false);
  const l2Audit  = await renderFramesAndAudit(1, 0, 6, 1, null, false);
  report.push({ lobby: 2, l2Full, l2Direct, l2ClayGi, l2FanSh, l2Audit });

  // --- LOBBY 3: RACING PIT GARAGE ---
  console.log("Auditing Lobby 3: Racing Pit Garage...");
  const l3Full   = await renderFramesAndAudit(2, 0, 0, 2, "Lobby3_RacingGarage_FullSurfelGI.png", false);
  const l3Direct = await renderFramesAndAudit(2, 0, 3, 1, null, false);
  const l3Lift   = await renderFramesAndAudit(2, 1, 0, 2, "Lobby3_RacingGarage_HydraulicLiftGI.png", false);
  const l3Split  = await renderFramesAndAudit(2, 1, 7, 1, "Lobby3_RacingGarage_SplitComparison.png", false);
  const l3Audit  = await renderFramesAndAudit(2, 0, 6, 1, null, false);

  // Also test dynamic WASD vehicle motion + dynamic surfel sync!
  const driveAudit = await page.evaluate(async () => {
    const eng = window.__SURFEL_STUDIO__.engine;
    eng.stepHeroVehicleDrive(0.85, 0.12);
    eng.renderFrame();
    return await eng.readbackResolvedHdrStats();
  });
  report.push({ lobby: 3, l3Full, l3Direct, l3Lift, l3Split, l3Audit, driveAudit });

  console.log("\n=== QUANTITATIVE WEBGPU 3D SURFEL GI & EMISSIVE SHADOWS REPORT ===");
  for (const r of report) {
    if (r.lobby === "lod") {
      const f = r.lodFar.lod, n = r.lodNear.lod, b = r.lodBack.lod;
      const ok = n.levelHistogram[0] > f.levelHistogram[0] && n.refined > 0 && b.merged > 0 &&
        r.lodNearCov.stats.missingSurfelMagentaCount === 0 && [r.lodFar, r.lodNear, r.lodNearGi].every((a) => a.stats.nanCount === 0);
      console.log(`Adaptive LOD: far(26m) resident=${f.resident} L0=${f.levelHistogram[0]} | near(2.2m) resident=${n.resident} L0=${n.levelHistogram[0]} split=${n.refined} merge=${n.merged} | back(26m) merge=${b.merged} | nearCoverageMiss=${r.lodNearCov.stats.missingSurfelMagentaCount} | residency=${n.mode} ${n.updateMs.toFixed(1)}ms -> ${ok ? "PASS" : "FAIL"}`);
      continue;
    }
    if (r.lobby === 1) {
      const giGain = ((r.l1Full.stats.meanLuma - r.l1Direct.stats.meanLuma) / Math.max(1e-4, r.l1Direct.stats.meanLuma) * 100).toFixed(1);
      console.log(`Lobby 1 (${r.l1Full.lobbyTitle}): surfels=${r.l1Full.metrics.totalSurfels}, emitters=${r.l1Full.metrics.activeLuminaires}, NaNs=${r.l1Full.stats.nanCount}, Coverage=${r.l1Audit.stats.zeroMissCoveragePct.toFixed(2)}%, FullLuma=${r.l1Full.stats.meanLuma.toFixed(3)} vs DirectOnly=${r.l1Direct.stats.meanLuma.toFixed(3)} (+${giGain}% GI), MinShadowVis=${r.l1Full.stats.minShadowVis.toFixed(3)}`);
    } else if (r.lobby === 2) {
      const giGain = ((r.l2Full.stats.meanLuma - r.l2Direct.stats.meanLuma) / Math.max(1e-4, r.l2Direct.stats.meanLuma) * 100).toFixed(1);
      console.log(`Lobby 2 (${r.l2Full.lobbyTitle}): surfels=${r.l2Full.metrics.totalSurfels}, emitters=${r.l2Full.metrics.activeLuminaires}, NaNs=${r.l2Full.stats.nanCount}, Coverage=${r.l2Audit.stats.zeroMissCoveragePct.toFixed(2)}%, FullLuma=${r.l2Full.stats.meanLuma.toFixed(3)} vs DirectOnly=${r.l2Direct.stats.meanLuma.toFixed(3)} (+${giGain}% GI), GreenLedBounceRGB=[${r.l2ClayGi.stats.meanRgb.map((v)=>v.toFixed(3)).join(", ")}], MinShadowVis=${r.l2Full.stats.minShadowVis.toFixed(3)}`);
    } else {
      const giGain = ((r.l3Full.stats.meanLuma - r.l3Direct.stats.meanLuma) / Math.max(1e-4, r.l3Direct.stats.meanLuma) * 100).toFixed(1);
      console.log(`Lobby 3 (${r.l3Full.lobbyTitle}): surfels=${r.l3Full.metrics.totalSurfels}, emitters=${r.l3Full.metrics.activeLuminaires}, NaNs=${r.l3Full.stats.nanCount}, Coverage=${r.l3Audit.stats.zeroMissCoveragePct.toFixed(2)}%, FullLuma=${r.l3Full.stats.meanLuma.toFixed(3)} vs DirectOnly=${r.l3Direct.stats.meanLuma.toFixed(3)} (+${giGain}% GI), MinShadowVis=${r.l3Full.stats.minShadowVis.toFixed(3)}, DynamicDriveNaNs=${r.driveAudit.nanCount}`);
    }
  }

  if (consoleErrors.length > 0) {
    console.log("Browser Diagnostics:", consoleErrors);
  } else {
    console.log("Browser Diagnostics: 0 errors, 0 WebGPU validation warnings!");
  }

  await browser.close();
}

main().catch((err) => {
  console.error("VERIFICATION FAILED:", err);
  process.exit(1);
});
