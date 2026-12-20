# PixelReserve Wallet Exchange Coherence Checks

## Claim

The `Experimental/PixelReserve/index.html` Swap/Send/Buy exchange and boarding-pass receipt rebuilt on the
wallet's shared design system behave coherently: entry points open the exchange on the coin the user is
actually looking at, Back returns to the origin screen, the receipt routes match what was moved, Buy
credits exactly the chosen denomination, and no screen in the app throws at runtime.

## Reproduction

```bash
npm install jsdom                      # anywhere on NODE_PATH, e.g. a temp directory
NODE_PATH=<dir>/node_modules node Exhibits/PixelReserveWalletExchange/Code/run.js
```

`run.js` loads the single-file app in jsdom (canvas, WebGL, `dialog`, `Path2D`, and animation stubs —
the app's own code paths run unmodified), then drives it through 21 steps: boot, Home carousel entry
(including after a swipe), coin-detail scoped Send/Exchange with round-trip Back, shared tab switching,
swap/send/buy submits with value-conservation and exact-credit assertions, validation errors, the coin
picker, and the Vault round-trip. It exits non-zero on any app error or failed step.

## Environment

- Node 20+, `jsdom` (npm registry), Linux sandbox, no browser (see Limitations).
- Results recorded in `Results/jsdom-checks.txt`: **21/21 steps passed, 0 runtime errors** at
  `Experimental/PixelReserve/index.html` of this revision (branch `arena/98ceb51d-frontier`,
  continuing `arena/e6fa901f-frontier` @ `592260f`).

## Limitations

- jsdom does not render: no screenshot, layout, colour, or WebGL evidence is claimed here. Visual
  confirmation of the design-system rebuild belongs to the live preview
  (`python3 -m http.server 5177 --bind 0.0.0.0 --directory Experimental/PixelReserve`).
- Playwright's browser download is blocked in this sandbox, so automated browser capture was not run.
- Three.js `reserve-stage.js` scenes are stubbed out by the module loader failing under jsdom; the app's
  own fallback paths handle that and are part of what the steps exercise.
