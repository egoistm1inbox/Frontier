const { JSDOM } = require("jsdom");
const fs = require("fs");
const path = require("path");

const html = fs.readFileSync(
  path.join(__dirname, "..", "..", "..", "Experimental", "PixelReserve", "index.html"),
  "utf8"
);

const errors = [];
const dom = new JSDOM(html, {
  runScripts: "dangerously",
  pretendToBeVisual: true,
  url: "http://localhost:5177/",
  beforeParse(window) {
    const noop = () => {};
    const ctxProxy = new Proxy({}, {
      get(t, p) {
        if (p === "canvas") return { width: 0, height: 0 };
        if (p === "measureText") return () => ({ width: 10 });
        if (p === "createLinearGradient" || p === "createRadialGradient" || p === "createPattern")
          return () => ({ addColorStop: noop });
        if (p === "createConicGradient") return undefined; // coinArt feature-detects this
        if (p === "getImageData") return () => ({ data: new Uint8ClampedArray(4) });
        if (typeof p === "string") return typeof t[p] !== "undefined" ? t[p] : noop;
        return noop;
      },
      set() { return true; },
    });
    window.HTMLCanvasElement.prototype.getContext = () => ctxProxy;
    window.Path2D = class Path2D {
      constructor() {}
      moveTo(){} lineTo(){} arc(){} arcTo(){} closePath(){} rect(){} roundRect(){}
      ellipse(){} quadraticCurveTo(){} bezierCurveTo(){} addPath(){}
    };
    window.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,AAAA";
    window.onerror = (msg, src, line, col, err) => { errors.push("window.onerror: " + ((err && err.stack) || msg)); };
    window.addEventListener("error", e => errors.push("error event: " + ((e.error && e.error.stack) || e.message)));
    window.requestAnimationFrame = cb => setTimeout(() => cb(Date.now()), 0);
    window.cancelAnimationFrame = id => clearTimeout(id);
    window.IntersectionObserver = class { observe(){} unobserve(){} disconnect(){} };
    window.ResizeObserver = class { observe(){} unobserve(){} disconnect(){} };
    window.scrollTo = () => {};
    // <dialog> showModal/close (jsdom lacks them)
    if (window.HTMLDialogElement) {
      window.HTMLDialogElement.prototype.showModal = function(){ this.open = true; };
      window.HTMLDialogElement.prototype.close = function(){ this.open = false; };
    }
    // element animations
    window.Element.prototype.animate = function(){ return { finished: Promise.resolve(), cancel(){}, play(){}, pause(){} }; };
  },
});

const { window } = dom;
const { document } = window;
const results = [];

function step(name, fn) {
  try {
    const info = fn && fn();
    results.push(["OK", name, info || ""]);
    console.log("OK   " + name + (info ? " :: " + info : ""));
  } catch (e) {
    errors.push(`[${name}] ${e.stack}`);
    results.push(["FAIL", name, e.message]);
    console.log("FAIL " + name + " :: " + e.message);
  }
}
const ev = expr => window.eval(expr);
const $ = id => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el;
};
const pillCode = id => {
  const pill = $(id);
  const img = pill.querySelector("img");
  const code = pill.querySelectorAll("span")[1];
  return img ? `img alt="${img.alt}"` : `code ${code && code.textContent}`;
};

setTimeout(() => {
  const w = window;

  step("app booted on home", () => {
    if (!document.getElementById("stage")) throw new Error("no home stage");
    return "balance=" + (document.querySelector(".balance-number strong") || {}).textContent;
  });

  step("tabs helper present + exchange renders with shared tabs/heading", () => {
    w.openExchange(0);
    if (!document.querySelector(".page-heading h1")) throw new Error("no page heading");
    const tabs = document.querySelectorAll(".tabs button");
    if (tabs.length !== 3) throw new Error("tabs: " + tabs.length);
    if (!tabs[0].classList.contains("active")) throw new Error("swap tab not active");
    if (document.querySelector(".ex-tabs")) throw new Error("old ex-tabs still present");
    if (!$("exPickFrom").querySelector("img")) throw new Error("sell pill has no coin art");
    return pillCode("exPickFrom");
  });

  step("home Exchange uses current carousel coin", () => {
    w.showHome();
    // default homeIdx = selected = 3 (Gold)
    $("exchange").click();
    if (document.querySelector(".page-heading h1").textContent !== "Exchange") throw new Error("not on exchange");
    return pillCode("exPickFrom");
  });

  step("home Exchange follows the carousel after a swipe", () => {
    w.showHome();
    const before = ev("homeIdx");
    w.moveCoin(1);
    const after = ev("homeIdx");
    if (after === before) throw new Error("carousel did not advance");
    $("exchange").click();
    const item = ev(`HOME_ITEMS[${after}]`);
    if (item.isOriginal) {
      const alt = $("exPickFrom").querySelector("img").alt;
      if (alt !== item.name) throw new Error(`pill ${alt} != carousel ${item.name}`);
      return "pill follows carousel: " + alt;
    }
    return "landed on unassigned item " + item.name;
  });

  step("home Send/Buy entry points", () => {
    w.showHome();
    $("send").click();
    if (!$("exSendQty")) throw new Error("send form missing");
    const sendCoin = pillCode("exPickFrom");
    w.showHome();
    $("buy").click();
    if (!$("exPayUsd")) throw new Error("buy form missing");
    return "send=" + sendCoin + " buyRecv=" + pillCode("exPickTo");
  });

  step("coin detail Send is scoped to that coin", () => {
    w.showCoin(5); // Ruby
    $("coinSend").click();
    if (!$("exSendQty")) throw new Error("not on send");
    const p = pillCode("exPickFrom");
    if (!p.includes("Ruby")) throw new Error("expected Ruby, got " + p);
    return p;
  });

  step("Back from coin-scoped exchange returns to coin detail", () => {
    $("back").click();
    const h1 = document.querySelector(".detail-title h1");
    if (!h1 || h1.textContent !== "Ruby") throw new Error("got " + (h1 && h1.textContent));
    return h1.textContent;
  });

  step("coin detail Exchange scoped + back label", () => {
    w.showCoin(4); // Sapphire
    $("coinExchange").click();
    const p = pillCode("exPickFrom");
    if (!p.includes("Sapphire")) throw new Error("expected Sapphire, got " + p);
    const back = $("back").textContent;
    if (!back.includes("Sapphire")) throw new Error("back label: " + back);
    $("back").click();
    const h1 = document.querySelector(".detail-title h1");
    if (!h1 || h1.textContent !== "Sapphire") throw new Error("back went to " + (h1 && h1.textContent));
    return "scoped+back OK";
  });

  step("swap tabs switch via shared .tabs (bindTabs)", () => {
    w.openExchange(0);
    const sendTab = document.querySelectorAll(".tabs button")[1];
    sendTab.click();
    if (!$("exSendQty")) throw new Error("send tab did not switch");
    const sendTabActive = document.querySelectorAll(".tabs button")[1].classList.contains("active");
    if (!sendTabActive) throw new Error("send tab not active");
    return "tab switch OK";
  });

  step("swap: qty + submit conserves value, receipt routes", () => {
    w.openExchange(0);
    const before = ev("state").counts.slice();
    const from = 3, to = 0; // defaults exFrom=3 exTo=0 unless changed by earlier steps
    // pin explicitly through picker flow
    $("exPickFrom").click();
    document.querySelectorAll("#sheet [data-pick]")[3].click();
    $("exPickTo").click();
    document.querySelectorAll("#sheet [data-pick]")[0].click();
    const f = ev("state").counts[3], t = ev("state").counts[0];
    $("exSellQty").value = "2";
    $("exSellQty").dispatchEvent(new window.Event("input"));
    $("exSubmit").click();
    if (!$("rcptDone")) throw new Error("no receipt");
    const df = ev("state").counts[3] - f, dt = ev("state").counts[0] - t;
    if (df !== -2) throw new Error("sell delta " + df);
    if (dt !== 200) throw new Error("buy delta " + dt); // 2 gold (200 PXC) -> 200 copper
    const route = document.querySelector(".rcpt-code");
    return "delta " + df + "/" + dt + " routeTo=" + (document.querySelectorAll(".rcpt-code")[1] || {}).textContent;
  });

  step("receipt Done returns to origin (home)", () => {
    $("rcptDone").click();
    if (!document.getElementById("stage")) throw new Error("not home after receipt");
    return "home OK";
  });

  step("send: recipient + submit deducts coins", () => {
    w.openExchange(1, 3); // send Gold
    const f = ev("state").counts[3];
    $("exRecipient").value = "@tester";
    $("exSendQty").value = "1";
    $("exSubmit").click();
    if (!$("rcptDone")) throw new Error("no receipt");
    if (ev("state").counts[3] !== f - 1) throw new Error("gold delta " + (ev("state").counts[3] - f));
    $("rcptDone").click();
    return "sent 1 Gold";
  });

  step("send validation: empty recipient blocked", () => {
    w.openExchange(1, 3);
    const f = ev("state").counts[3];
    $("exSendQty").value = "1";
    $("exSubmit").click();
    if (!$("exErr").textContent) throw new Error("no error shown");
    if (ev("state").counts[3] !== f) throw new Error("coins deducted anyway");
    const msg = $("exErr").textContent;
    w.showHome();
    return msg;
  });

  step("buy: exact whole-coin delivery into chosen denomination", () => {
    w.openExchange(2, 3); // receive Gold (100 PXC)
    const f = ev("state").counts[3];
    const total0 = ev("total()");
    $("exPayUsd").value = "10";
    $("exPayUsd").dispatchEvent(new window.Event("input"));
    if ($("exErr").textContent) throw new Error("unexpected err: " + $("exErr").textContent);
    $("exSubmit").click();
    if (!$("rcptDone")) throw new Error("no receipt");
    const d = ev("state").counts[3] - f;
    if (d !== 100) throw new Error("gold delta " + d); // 10,000 PXC -> 100 Gold coins
    if (ev("total()") - total0 !== 10000) throw new Error("value delta " + (ev("total()") - total0));
    const codes = document.querySelectorAll(".rcpt-code");
    if (codes[1].textContent !== "GLD") throw new Error("receipt toCode " + codes[1].textContent);
    $("rcptDone").click();
    return "100 Gold coins credited";
  });

  step("buy: non-whole amount for denomination is rejected", () => {
    w.openExchange(2, 5); // Ruby 500 PXC
    const total0 = ev("total()");
    $("exPayUsd").value = "6.3"; // 6,300 PXC -> not a whole number of 500-value coins
    $("exPayUsd").dispatchEvent(new window.Event("input"));
    if (!$("exErr").textContent.includes("Whole")) throw new Error("expected whole-coin error, got: " + $("exErr").textContent);
    $("exSubmit").click();
    if (ev("total()") !== total0) throw new Error("value changed despite error");
    const msg = $("exErr").textContent;
    w.showHome();
    return msg;
  });

  step("buy: amount snaps to whole coins of the chosen coin on render", () => {
    w.openExchange(2, 10); // Black Opal 25,000; exUsd 6.3 -> 6,300 -> snap to 25,000
    const v = Number($("exPayUsd").value);
    const pxc = Math.round(v / 0.001);
    if (pxc % 25000 !== 0) throw new Error("not whole: " + pxc);
    return "$" + v + " = " + pxc + " PXC";
  });

  step("coin picker lists all 12 coins with coin art", () => {
    w.openExchange(0);
    $("exPickFrom").click();
    const rows = document.querySelectorAll("#sheet [data-pick]");
    if (rows.length !== 12) throw new Error("rows " + rows.length);
    const withArt = [...rows].filter(r => r.querySelector(".ex-picker-dot img")).length;
    if (withArt !== 12) throw new Error("rows without art " + (12 - withArt));
    rows[5].click();
    const p = pillCode("exPickFrom");
    if (!p.includes("Ruby")) throw new Error("pick failed: " + p);
    return p;
  });

  step("flip direction swaps the two coin pills", () => {
    w.openExchange(0);
    const a = pillCode("exPickFrom"), b = pillCode("exPickTo");
    $("exFlipBtn").click();
    const a2 = pillCode("exPickFrom"), b2 = pillCode("exPickTo");
    if (a2 !== b || b2 !== a) throw new Error(`${a}->${a2}, ${b}->${b2}`);
    return "flipped";
  });

  step("vault Coins trays still render", () => {
    w.showVault(0);
    const trays = document.querySelectorAll(".tray .coin-grid .tray-slot");
    if (trays.length !== 12) throw new Error("tray slots " + trays.length);
    return trays.length + " coin slots";
  });

  step("vault Buy returns to vault via Back", () => {
    w.showVault(0);
    $("vaultAcquire").click();
    if (!$("exPayUsd")) throw new Error("not on buy");
    if (!$("back").textContent.includes("Vault")) throw new Error("back label " + $("back").textContent);
    $("back").click();
    if (!document.getElementById("vault3dCanvas")) throw new Error("not back on vault");
    return "vault round-trip OK";
  });

  step("other screens still render", () => {
    w.showMarket(0); w.showHistory(); w.showSettings(); w.showMembership(); w.showGarage(0); w.showArcade();
    return "all pages OK";
  });

  console.log("\n==== ERRORS (" + errors.length + ") ====");
  errors.forEach(e => console.log(e + "\n---"));
  const fails = results.filter(r => r[0] === "FAIL").length;
  console.log(`\n${results.length - fails}/${results.length} steps passed`);
  process.exit(errors.length || fails ? 1 : 0);
}, 400);
