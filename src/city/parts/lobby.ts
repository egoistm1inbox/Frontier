import { clamp } from '../../core/rng';
import type { BuildCtx } from './ctx';
import { C, Face, jitter } from './ctx';

/**
 * Double-height ground floor: structural piers, full-height storefront,
 * revolving door, canopy, reception, lounge, mezzanine and elevator bank.
 */
export function buildLobby(ctx: BuildCtx) {
  const { plan, b, rng, spec } = ctx;
  const vol = plan.volumes[0];
  const w = vol.w;
  const d = vol.d;
  const h = plan.levels[1];
  const f = vol.facade;
  const cut = plan.struct(0);
  const fit = plan.fitout(0);
  const glass = jitter(f.glass, rng, 0.02);
  const mull = jitter(f.mullion, rng, 0.02);
  const stone = jitter(C.wall, rng, 0.02);

  const faces: Face[] = [
    new Face('z', 1, w, d),
    new Face('z', -1, w, d),
    new Face('x', 1, w, d),
    new Face('x', -1, w, d),
  ];
  const entranceFace = 0; // +Z is the street side

  // polished lobby floor
  b.box('interior', 0, 0.07, 0, w - 1.2, 0.14, d - 1.2, 0, {
    cut: cut - 0.01,
    color: 0xbdb5a8,
    seed: rng.next(),
  });
  // stone plinth
  for (const face of faces) {
    face.boxAt(b, 'clad', 0, 0.16, face.len, 0.32, 0.45, 0.2, {
      cut,
      color: stone,
      seed: rng.next(),
    });
  }

  for (let fi = 0; fi < 4; fi++) {
    const face = faces[fi];
    const len = face.len;
    const isEntrance = fi === entranceFace;
    const portalW = isEntrance ? clamp(len * 0.42, 6, 12) : 0;

    // piers
    const spacing = clamp(len / Math.round(len / 5.4), 4.2, 6.4);
    const n = Math.round(len / spacing);
    const piers: number[] = [];
    for (let k = 0; k <= n; k++) piers.push(-len / 2 + (len / n) * k);
    for (const s of piers) {
      if (isEntrance && Math.abs(s) < portalW / 2 + 0.3) continue;
      face.boxAt(b, 'concrete', s, 0, 0.5, h, 0.62, 0.24, {
        cut,
        color: jitter(C.col, rng, 0.02),
        seed: rng.next(),
        pivot: 'bottom',
      });
    }

    // storefront glazing between piers
    for (let k = 0; k < piers.length - 1; k++) {
      const s0 = piers[k];
      const s1 = piers[k + 1];
      let a = s0;
      let bb = s1;
      if (isEntrance) {
        if (s1 <= -portalW / 2 || s0 >= portalW / 2) {
          // fully outside the portal, keep as is
        } else {
          continue; // covered by the entrance portal
        }
      }
      const width = bb - a - 0.5;
      if (width < 0.6) continue;
      const cx = (a + bb) / 2;
      face.panel(b, 'glass', cx, 0.4, width, h - 0.9, 0.2, {
        cut: plan.facade(0),
        color: glass,
        seed: rng.next(),
      });
      // transom + mid mullion
      face.boxAt(b, 'metal', cx, 2.95, width, 0.1, 0.2, 0.22, {
        cut: plan.facade(0),
        color: mull,
        seed: rng.next(),
      });
      face.boxAt(b, 'metal', cx, 0.4, 0.11, h - 0.9, 0.18, 0.22, {
        cut: plan.facade(0),
        color: mull,
        seed: rng.next(),
        pivot: 'bottom',
      });
    }

    // lobby head band / fascia
    face.boxAt(b, 'metal', 0, h - 0.34, len, 0.68, 0.42, 0.26, {
      cut,
      color: mull,
      seed: rng.next(),
    });
  }

  buildEntrance(ctx, faces[entranceFace], h, portalWFor(vol.w), cut, fit, glass, mull);
  buildLobbyInterior(ctx, h, cut, fit, rng);

  // mezzanine on the larger lobbies
  if (h > 6.8 && plan.floors > 8) {
    const mw = clamp(w * 0.42, 8, 18);
    const md = clamp(d * 0.34, 6, 14);
    const my = h * 0.52;
    b.box('concrete', 0, my, plan.core.z1 + md / 2 + 1.2, mw, 0.24, md, 0, {
      cut,
      color: jitter(C.slab, rng, 0.02),
      seed: rng.next(),
    });
    // glass balustrade
    const zEdge = plan.core.z1 + 1.2;
    b.panel('glass', 0, my + 0.55, zEdge, mw, 1.0, 'nz', {
      cut: cut + 0.02,
      color: 0xbcd2d8,
      seed: rng.next(),
    });
    b.box('metal', 0, my + 1.05, zEdge, mw, 0.06, 0.06, 0, { cut, color: C.rail, seed: rng.next() });
    // feature stair
    for (let k = 0; k < 6; k++) {
      b.box('concrete', -mw / 2 + 1.2 + k * 0.6, 0.35 + (k / 6) * (my - 0.4), zEdge - 1.1, 1.4, 0.2, 0.7, 0, {
        cut: cut + 0.02,
        color: jitter(C.stair, rng, 0.02),
        seed: rng.next(),
      });
    }
  }

  void spec;
}

const portalWFor = (w: number) => clamp(w * 0.42, 6, 12);

function buildEntrance(
  ctx: BuildCtx,
  face: Face,
  h: number,
  portalW: number,
  cut: number,
  fit: number,
  glass: number,
  mull: number,
) {
  const { b, rng } = ctx;
  const out = 0.2;
  // portal jambs and header
  for (const side of [-1, 1]) {
    face.boxAt(b, 'clad', (side * portalW) / 2, 0, 0.6, h - 0.4, 1.1, 0.6, {
      cut,
      color: jitter(C.wall, rng, 0.02),
      seed: rng.next(),
      pivot: 'bottom',
    });
  }
  face.boxAt(b, 'clad', 0, h - 0.35, portalW + 0.6, 0.7, 1.2, 0.65, {
    cut,
    color: jitter(C.wall, rng, 0.02),
    seed: rng.next(),
  });

  // glazed entrance screens
  face.panel(b, 'glass', -portalW * 0.28, 0.25, portalW * 0.22, h - 1.1, 1.05, {
    cut: cut + 0.015,
    color: glass,
    seed: rng.next(),
  });
  face.panel(b, 'glass', portalW * 0.28, 0.25, portalW * 0.22, h - 1.1, 1.05, {
    cut: cut + 0.015,
    color: glass,
    seed: rng.next(),
  });

  // revolving door
  const r = 1.4;
  const dh = 2.55;
  const [rx, , rz] = face.pt(0, 0, 1.15);
  b.cyl('glass', rx, 0.05, rz, r, r, dh, 14, {
    cut: fit - 0.04,
    color: glass,
    seed: rng.next(),
    pivot: 'bottom',
  });
  b.cyl('metal', rx, 0.05 + dh, rz, r + 0.06, r + 0.06, 0.12, 14, {
    cut: fit - 0.04,
    color: mull,
    seed: rng.next(),
  });
  b.panel('glass', rx, 0.05 + dh / 2, rz, r * 2, dh, 'pz', { cut: fit - 0.04, color: glass, seed: rng.next() });
  b.panel('glass', rx, 0.05 + dh / 2, rz, r * 2, dh, 'px', { cut: fit - 0.04, color: glass, seed: rng.next() });

  // canopy
  const cy = h - 1.35;
  face.boxAt(b, 'metal', 0, cy, portalW + 3.6, 0.4, 4.6, 2.3, {
    cut: cut + 0.03,
    color: jitter(C.alu, rng, 0.02),
    seed: rng.next(),
  });
  face.boxAt(b, 'metal', 0, cy - 0.5, portalW + 2.2, 0.55, 3.0, 1.5, {
    cut: cut + 0.03,
    color: jitter(mull, rng, 0.02),
    seed: rng.next(),
  });
  // soffit lights
  for (let k = -2; k <= 2; k++) {
    face.boxAt(b, 'light', k * (portalW / 4.4), cy - 0.22, 0.22, 0.06, 2.8, 1.6, {
      cut: fit,
      color: 0xffe3b0,
      seed: rng.next(),
      fall: 0.3,
    });
  }
  // entry steps
  for (let k = 0; k < 2; k++) {
    face.boxAt(b, 'clad', 0, 0.06 + k * 0.15, portalW + 2.0, 0.3, 1.3 - k * 0.35, 1.2 + (1 - k) * 0.7, {
      cut,
      color: jitter(C.wall, rng, 0.03),
      seed: rng.next(),
    });
  }
  // bollards
  for (let k = -4; k <= 4; k++) {
    face.boxAt(b, 'metal', k * 1.7, 0, 0.18, 0.95, 0.18, 5.4, {
      cut: cut + 0.02,
      color: C.darkSteel,
      seed: rng.next(),
      pivot: 'bottom',
    });
  }
  void out;
}

function buildLobbyInterior(ctx: BuildCtx, h: number, cut: number, fit: number, _r: unknown) {
  const { b, rng, plan } = ctx;
  const c = plan.core;

  // reception desk facing the entrance
  const dz = c.z1 + 2.6;
  b.box('interior', 0, 0.75, dz, 5.2, 1.05, 1.05, 0, {
    cut: fit,
    color: 0x8a6a4c,
    seed: rng.next(),
  });
  b.box('interior', 0, 0.5, dz - 0.52, 5.2, 0.95, 0.12, 0, {
    cut: fit,
    color: 0x2f3438,
    seed: rng.next(),
  });
  // back wall + illuminated logo
  b.box('interior', 0, 1.9, c.z1 + 1.1, 6.4, 3.4, 0.2, 0, {
    cut: fit,
    color: 0xd7d1c6,
    seed: rng.next(),
  });
  b.box('light', 0, 2.6, c.z1 + 1.21, 2.4, 0.42, 0.05, 0, {
    cut: fit + 0.01,
    color: 0xfff0cf,
    seed: rng.next(),
    fall: 0.2,
  });

  // lounge seating
  const seatPositions: [number, number, number][] = [
    [-3.4, 0.0, c.z1 + 5.6],
    [3.4, 0.0, c.z1 + 5.6],
    [-5.0, 0.0, c.z1 + 3.4],
    [5.0, 0.0, c.z1 + 3.4],
  ];
  for (const [x, , z] of seatPositions) {
    b.box('interior', x, 0.42, z, 1.9, 0.36, 0.85, 0, { cut: fit + 0.005, color: C.fabric, seed: rng.next() });
    b.box('interior', x, 0.75, z - 0.36, 1.9, 0.62, 0.14, 0, {
      cut: fit + 0.005,
      color: jitter(C.fabric, rng, 0.05),
      seed: rng.next(),
    });
  }
  b.box('interior', 0, 0.3, c.z1 + 4.6, 1.5, 0.28, 1.5, 0, {
    cut: fit + 0.006,
    color: 0x6a6157,
    seed: rng.next(),
  });

  // planters
  for (const side of [-1, 1]) {
    const px = side * (plan.volumes[0].w / 2 - 2.2);
    const pz = c.z1 + 6.2;
    b.box('interior', px, 0.35, pz, 1.5, 0.7, 1.5, 0, {
      cut: fit + 0.004,
      color: 0x4d4a45,
      seed: rng.next(),
    });
    b.cyl('vege', px, 0.75, pz, 0.55, 0.75, 2.2, 7, {
      cut: fit + 0.01,
      color: C.green,
      seed: rng.next(),
      pivot: 'bottom',
      caps: true,
    });
  }

  // elevator bank on the core face
  for (let k = -1; k <= 1; k++) {
    b.box('metal', c.ox + k * 2.4, 1.3, c.z1 + 0.03, 1.5, 2.5, 0.1, 0, {
      cut: fit,
      color: 0xa8b0b6,
      seed: rng.next(),
    });
    b.box('metal', c.ox + k * 2.4, 2.62, c.z1 + 0.03, 1.9, 0.16, 0.16, 0, {
      cut: fit,
      color: 0x6d757c,
      seed: rng.next(),
    });
    b.box('light', c.ox + k * 2.4, 2.95, c.z1 + 0.06, 0.5, 0.14, 0.04, 0, {
      cut: fit + 0.01,
      color: 0xbcd6d8,
      seed: rng.next(),
      fall: 0.22,
    });
  }

  // security turnstiles
  for (let k = -1; k <= 1; k++) {
    b.box('metal', k * 1.6, 0.55, c.z1 + 8.2, 1.3, 1.05, 0.28, 0, {
      cut: fit + 0.008,
      color: 0x9aa1a7,
      seed: rng.next(),
    });
  }

  // ceiling light coves around the lobby
  const w0 = plan.volumes[0].w;
  const d0 = plan.volumes[0].d;
  const ly = h - 0.62;
  b.box('light', 0, ly, d0 / 2 - 1.6, w0 - 3.2, 0.09, 0.3, 0, {
    cut: fit + 0.012,
    color: 0xffe0ae,
    seed: rng.next(),
    fall: 0.26,
  });
  b.box('light', 0, ly, -d0 / 2 + 1.6, w0 - 3.2, 0.09, 0.3, 0, {
    cut: fit + 0.012,
    color: 0xffe0ae,
    seed: rng.next(),
    fall: 0.26,
  });
  b.box('light', w0 / 2 - 1.6, ly, 0, 0.3, 0.09, d0 - 3.2, 0, {
    cut: fit + 0.012,
    color: 0xffe0ae,
    seed: rng.next(),
    fall: 0.26,
  });
  b.box('light', -w0 / 2 + 1.6, ly, 0, 0.3, 0.09, d0 - 3.2, 0, {
    cut: fit + 0.012,
    color: 0xffe0ae,
    seed: rng.next(),
    fall: 0.26,
  });
  // pendant cluster
  for (let k = 0; k < 3; k++) {
    b.box('light', -2 + k * 2, h - 1.7 - k * 0.25, c.z1 + 5.5, 0.5, 0.5, 0.5, 0, {
      cut: fit + 0.014,
      color: 0xffedc4,
      seed: rng.next(),
      fall: 0.24,
    });
  }
  void cut;
}
