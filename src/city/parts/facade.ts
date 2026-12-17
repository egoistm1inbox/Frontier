import { clamp } from '../../core/rng';
import type { FacadeSpec } from '../spec';
import type { BuildCtx } from './ctx';
import { C, Face, jitter, shade } from './ctx';

/**
 * Modern facade systems. Each storey builds four planes; the mullion grid is
 * drawn by the glass shader (cheap + crisp at any distance), while real
 * geometry is reserved for things that need depth: spandrels, fins, transoms,
 * balconies, baguettes and the corner blades.
 */
export function buildFacade(ctx: BuildCtx) {
  const { plan, b, rng, spec } = ctx;
  const floors = plan.floors;

  for (let i = 1; i < floors; i++) {
    const vol = plan.vol(i);
    const f = vol.facade;
    const y0 = plan.levels[i];
    const y1 = plan.levels[i + 1];
    const fh = y1 - y0;
    const cut = plan.facade(i);
    const isTop = i === floors - 1;

    const glass = jitter(f.glass, rng, 0.02);
    const panel = jitter(f.panel, rng, 0.02);
    const mull = jitter(f.mullion, rng, 0.02);

    const faces: Face[] = [
      new Face('z', 1, vol.w, vol.d),
      new Face('z', -1, vol.w, vol.d),
      new Face('x', 1, vol.w, vol.d),
      new Face('x', -1, vol.w, vol.d),
    ];

    for (const face of faces) {
      const len = face.len;
      if (isTop) {
        buildSkyLounge(ctx, face, y0, y1, cut, glass, mull);
      } else if (f.style === 'grid' || f.style === 'stone' || f.style === 'screen' || f.style === 'louvre') {
        buildPunched(ctx, face, y0, y1, cut, f, glass, panel, mull);
      } else {
        buildCurtain(ctx, face, y0, y1, cut, f, glass, panel, mull, i);
      }
      // safety netting trailing the facade installation
      face.panel(b, 'site', 0, y0 + 0.75, len - 0.4, 1.5, 0.5, {
        cut,
        fall: cut + 0.032,
        color: 0xd8a13a,
        seed: rng.next(),
      });
    }

    // corner blades
    const cornerW = f.style === 'stone' ? 0.7 : f.style === 'grid' ? 0.45 : 0.28;
    const accent = jitter(f.accent, rng, 0.03);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        b.box('mullion', (sx * vol.w) / 2, y0, (sz * vol.d) / 2, cornerW, fh, cornerW, 0, {
          cut,
          color: f.style === 'fins' ? accent : mull,
          seed: rng.next(),
          pivot: 'bottom',
        });
      }
    }
  }

  // facade of the top volume where the lobby sits (ground storey is glazed in lobby.ts)
  void spec;
}

function buildCurtain(
  ctx: BuildCtx,
  face: Face,
  y0: number,
  y1: number,
  cut: number,
  f: FacadeSpec,
  glass: number,
  panel: number,
  mull: number,
  floorIndex: number,
) {
  const { b, rng } = ctx;
  const fh = y1 - y0;
  const len = face.len;
  const style = f.style;

  // The spandrel caps the floor slab, so the glass ribbon runs uninterrupted
  // between the structural bands — the read of a modern unitised facade.
  const spandrelH = style === 'band' ? 1.1 : style === 'baguette' ? 0.55 : 0.72;
  const top = y1 - 0.02;
  const glassTop = top - spandrelH;
  const glassBottom = y0 + 0.06;
  const glassH = Math.max(0.8, glassTop - glassBottom);

  face.boxAt(b, 'clad', 0, top - spandrelH / 2, len, spandrelH, 0.16, 0.05, {
    cut,
    color: shade(panel, 0.88),
    seed: rng.next(),
  });
  const bays = Math.max(1, Math.round(len / f.bayW));
  const bw = len / bays;
  for (let k = 0; k < bays; k++) {
    face.panelOne(b, 'glass', -len / 2 + bw * (k + 0.5), glassBottom + glassH / 2, bw - 0.05, glassH, 0.055, {
      cut,
      color: glass,
      seed: rng.next(),
    });
  }
  // extruded metal sill at the spandrel base
  face.boxAt(b, 'metal', 0, glassTop + 0.015, len, 0.075, 0.22, 0.1, {
    cut,
    color: mull,
    seed: rng.next(),
  });

  if (style === 'fins') {
    const n = clamp(Math.round(len / 13), 1, 4);
    const depth = f.finDepth;
    for (let k = 0; k < n; k++) {
      const s = n === 1 ? 0 : -len / 2 + (len / (n + 1)) * (k + 1);
      face.boxAt(b, 'metal', s, y0 + 0.06, 0.14, glassH, depth, 0.08 + depth / 2, {
        cut,
        color: mull,
        seed: rng.next(),
        pivot: 'bottom',
      });
    }
  } else if (style === 'baguette') {
    // horizontal terracotta baguettes in front of the glass
    for (let k = 0; k < 3; k++) {
      const ty = glassBottom + (glassH * (k + 0.5)) / 3;
      face.boxAt(b, 'clad', 0, ty, len - 0.25, 0.16, 0.2, 0.22, {
        cut,
        color: jitter(f.accent, rng, 0.04),
        seed: rng.next(),
      });
    }
  } else if (style === 'band') {
    face.boxAt(b, 'clad', 0, top - spandrelH + 0.14, len, 0.28, 0.3, 0.11, {
      cut,
      color: jitter(f.accent, rng, 0.02),
      seed: rng.next(),
    });
    if (f.balcony && floorIndex % 2 === 0 && face.axis === 'z') {
      buildBalcony(ctx, face, y0, fh, cut, panel, glass);
    }
  }

  // a few real vertical mullions for close-up depth
  const nM = len > 26 ? 2 : 1;
  for (let k = 0; k < nM; k++) {
    const s = nM === 1 ? 0 : k === 0 ? -len / 4 : len / 4;
    face.boxAt(b, 'metal', s, glassBottom, 0.1, glassH, 0.18, 0.09, {
      cut,
      color: mull,
      seed: rng.next(),
      pivot: 'bottom',
    });
  }
}

function buildBalcony(ctx: BuildCtx, face: Face, y0: number, fh: number, cut: number, panel: number, glass: number) {
  const { b, rng } = ctx;
  const bw = 3.1;
  const bd = 1.45;
  const n = Math.max(1, Math.floor((face.len - 2) / (bw * 2.4)));
  for (let k = 0; k < n; k++) {
    const s = n === 1 ? 0 : -face.len / 2 + (face.len / (n + 1)) * (k + 1);
    face.boxAt(b, 'concrete', s, y0 + 0.08, bw, 0.16, bd, bd / 2, {
      cut,
      color: C.slab,
      seed: rng.next(),
    });
    face.panel(b, 'glass', s, y0 + 0.75, bw + 0.1, 1.0, bd + 0.02, {
      cut,
      color: glass,
      seed: rng.next(),
    });
    // side rails
    for (const side of [-1, 1]) {
      face.boxAt(b, 'mullion', s + (side * bw) / 2, y0 + 0.3, 0.05, 1.0, bd, bd / 2, {
        cut,
        color: C.rail,
        seed: rng.next(),
      });
    }
  }
  void fh;
}

function buildPunched(
  ctx: BuildCtx,
  face: Face,
  y0: number,
  y1: number,
  cut: number,
  f: FacadeSpec,
  glass: number,
  panel: number,
  mull: number,
) {
  const { b, rng } = ctx;
  const fh = y1 - y0;
  const len = face.len;
  const stone = f.style === 'stone';
  const screen = f.style === 'screen';
  const louvre = f.style === 'louvre';
  const pierW = screen ? 0.3 : stone ? 0.62 : 0.34;
  const spandrelH = screen ? 0.62 : stone ? 0.85 : 1.0;
  const top = y1 - 0.02;
  const glassTop = top - spandrelH;
  const winH = Math.max(0.9, glassTop - (y0 + 0.28));
  const n = Math.max(2, Math.round(len / (f.bayW * 1.55)));
  const out = 0.16;
  const panelCol = jitter(panel, rng, 0.02);

  const bays = Math.max(1, Math.round(len / f.bayW));
  const bw = len / bays;
  for (let k = 0; k < bays; k++) {
    face.panelOne(b, 'glass', -len / 2 + bw * (k + 0.5), y0 + 0.28 + winH / 2, bw - 0.03, winH, 0.03, {
      cut,
      color: glass,
      seed: rng.next(),
    });
  }
  face.boxAt(b, 'clad', 0, top - spandrelH / 2, len, spandrelH, 0.44, out, {
    cut,
    color: screen ? jitter(f.accent, rng, 0.03) : panelCol,
    seed: rng.next(),
  });
  for (let k = 0; k <= n; k++) {
    const s = -len / 2 + (len / n) * k;
    face.boxAt(b, 'clad', s, y0 + 0.28, pierW, winH, 0.44, out, {
      cut,
      color: jitter(screen ? f.accent : panelCol, rng, 0.025),
      seed: rng.next(),
      pivot: 'bottom',
    });
    // the reference look: a deep terracotta blade in front of every pier
    if (screen && k < n) {
      face.boxAt(b, 'clad', s, y0 + 0.28, 0.26, winH, f.finDepth, out + f.finDepth / 2, {
        cut,
        color: jitter(f.accent, rng, 0.04),
        seed: rng.next(),
        pivot: 'bottom',
      });
      face.boxAt(b, 'clad', s, y0 + 0.14, 0.5, 0.28, 0.3, out + 0.12, {
        cut,
        color: shade(jitter(f.accent, rng, 0.03), 0.88),
        seed: rng.next(),
      });
    }
  }
  if (screen) {
    // reveal shadow behind each blade
    for (let k = 0; k < n; k++) {
      const s = -len / 2 + (len / n) * (k + 0.5);
      face.boxAt(b, 'clad', s, y0 + 0.28, len / n - 0.6, winH, 0.06, out + 0.02, {
        cut,
        color: shade(jitter(f.accent, rng, 0.02), 0.72),
        seed: rng.next(),
      });
    }
  }
  if (louvre) {
    // horizontal louvre screen carried by vertical rails in front of the wall
    const slats = Math.max(3, Math.round(winH / 0.45));
    const rails = Math.max(2, Math.round(len / 3.2));
    for (let k = 0; k <= rails; k++) {
      const rs = -len / 2 + (len / rails) * k;
      face.boxAt(b, 'clad', rs, y0 + 0.28, 0.12, winH, 0.34, out + 0.17, {
        cut,
        color: shade(jitter(f.accent, rng, 0.03), 0.8),
        seed: rng.next(),
        pivot: 'bottom',
      });
    }
    for (let k = 0; k < slats; k++) {
      face.boxAt(b, 'clad', 0, y0 + 0.28 + (winH * (k + 0.5)) / slats, len - 0.2, 0.16, 0.12, out + 0.28, {
        cut,
        color: jitter(f.accent, rng, 0.05),
        seed: rng.next(),
      });
    }
  }
  // sill course
  face.boxAt(b, 'clad', 0, y0 + 0.2, len, 0.4, 0.5, out + 0.04, {
    cut,
    color: jitter(stone ? C.wall : panelCol, rng, 0.03),
    seed: rng.next(),
  });
  void mull;
}

/** Top storey: a sky lounge behind full-height glass. */
function buildSkyLounge(
  ctx: BuildCtx,
  face: Face,
  y0: number,
  y1: number,
  cut: number,
  glass: number,
  mull: number,
) {
  const { b, rng } = ctx;
  const fh = y1 - y0;
  const len = face.len;
  face.panel(b, 'glass', 0, y0 + fh * 0.52, len - 0.02, fh - 0.85, 0.035, {
    cut,
    color: glass,
    seed: rng.next(),
  });
  face.boxAt(b, 'mullion', 0, y1 - 0.22, len, 0.28, 0.24, 0.12, {
    cut,
    color: mull,
    seed: rng.next(),
  });
  const n = clamp(Math.round(len / 3.4), 3, 12);
  for (let k = 0; k <= n; k++) {
    const s = -len / 2 + (len / n) * k;
    face.boxAt(b, 'mullion', s, y0 + fh * 0.5, 0.1, fh - 0.6, 0.16, 0.09, {
      cut,
      color: mull,
      seed: rng.next(),
      pivot: 'bottom',
    });
  }
  // interior bar / lounge glow
  face.boxAt(b, 'light', 0, y0 + fh - 0.45, len - 1.2, 0.12, 0.3, -0.35, {
    cut: cut + 0.04,
    color: 0xffd9a0,
    seed: rng.next(),
    fall: 0.25,
  });
}
