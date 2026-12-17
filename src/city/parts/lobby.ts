import { clamp } from '../../core/rng';
import type { BuildCtx } from './ctx';
import { C, Face, jitter, shade } from './ctx';

/**
 * The ground floor. Two street faces get a proper storefront system (plinth,
 * piers, mullions, transom, spandrel band above), the back faces are solid
 * service walls with slot windows, and the entrance is a real portal with
 * doors, canopy, steps and bollards. Inside: raised stone floor, reception,
 * lift bank, lounge seating, ceiling coves.
 */
export function buildLobby(ctx: BuildCtx) {
  const { plan, b, rng } = ctx;
  const vol = plan.volumes[0];
  const w = vol.w;
  const d = vol.d;
  const h = plan.levels[1];
  const f = vol.facade;
  const cut = plan.struct(0);
  const glassCut = plan.facade(0);
  const fit = plan.fitout(0);

  const glass = jitter(f.glass, rng, 0.02);
  const mull = f.mullion;
  const stone = shade(f.panel, 0.94);
  const dark = 0x30363c;

  const frontTop = Math.min(h - 1.6, 4.35);
  const sillH = 0.26;

  const faces: Face[] = [
    new Face('z', 1, w, d), // entrance
    new Face('x', 1, w, d), // retail frontage
    new Face('z', -1, w, d), // service
    new Face('x', -1, w, d), // service
  ];

  // ---- base plinth all round
  for (const face of faces) {
    face.boxAt(b, 'clad', 0, 0.15, face.len - 0.02, 0.3, 0.34, 0.09, {
      cut,
      color: shade(stone, 0.82),
      seed: rng.next(),
    });
  }

  // ---- corner columns (drawn once, at the true building corners)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box('concrete', (sx * w) / 2, 0, (sz * d) / 2, 0.72, h, 0.72, 0, {
        cut,
        color: jitter(C.col, rng, 0.02),
        seed: rng.next(),
        pivot: 'bottom',
      });
    }
  }

  // ---- street faces: storefront + spandrel band
  for (const face of [faces[0], faces[1]]) {
    const len = face.len;
    const n = clamp(Math.round(len / 5.7), 2, 8);
    const bw = len / n;
    const portal = face === faces[0] ? entranceWidth(bw) : 0;

    // piers between bays
    for (let k = 1; k < n; k++) {
      const s = -len / 2 + k * bw;
      if (portal && Math.abs(s) < portal / 2 + 0.2) continue;
      face.boxAt(b, 'concrete', s, 0, 0.4, h, 0.52, 0.16, {
        cut,
        color: jitter(C.col, rng, 0.02),
        seed: rng.next(),
        pivot: 'bottom',
      });
    }

    for (let k = 0; k < n; k++) {
      const s = -len / 2 + (k + 0.5) * bw;
      if (portal && Math.abs(s) < portal / 2 + bw * 0.5) continue;
      storefrontBay(ctx, face, s, bw, h, frontTop, sillH, { cut, glassCut, fit, glass, mull, stone, dark });
    }

    // head band and the spandrel storey above the shopfront
    const bandY = (frontTop + h) / 2;
    const bandH = h - frontTop;
    if (bandH > 0.5) {
      face.boxAt(b, 'clad', 0, bandY, len, bandH, 0.3, 0.13, {
        cut,
        color: shade(stone, 0.88),
        seed: rng.next(),
      });
      // horizontal shadow reveals
      const ribs = Math.max(1, Math.min(4, Math.round(bandH / 0.9)));
      for (let r = 0; r < ribs; r++) {
        const ry = frontTop + (bandH * (r + 0.5)) / ribs;
        face.boxAt(b, 'metal', 0, ry, len - 0.3, 0.06, 0.16, 0.3, {
          cut,
          color: shade(stone, 0.62),
          seed: rng.next(),
        });
      }
      // signage zone on the entrance face
      if (face === faces[0]) {
        face.boxAt(b, 'metal', 0, bandY + 0.35, clamp(bw * 1.4, 3, 7), bandH * 0.45, 0.14, 0.3, {
          cut: fit,
          color: dark,
          seed: rng.next(),
        });
      }
    }
  }

  // ---- service faces: solid base wall, slot windows, service doors
  for (const face of [faces[2], faces[3]]) {
    const len = face.len;
    face.boxAt(b, 'clad', 0, h / 2, len, h, 0.44, 0.2, {
      cut,
      color: shade(stone, 0.78),
      seed: rng.next(),
    });
    const slots = clamp(Math.round(len / 4.6), 2, 7);
    for (let k = 0; k < slots; k++) {
      const s = -len / 2 + (len / slots) * (k + 0.5);
      face.boxAt(b, 'metal', s, 2.05, 1.1, 2.5, 0.1, 0.4, {
        cut,
        color: dark,
        seed: rng.next(),
      });
      face.panelOne(b, 'glass', s, 2.05, 0.94, 2.34, 0.46, {
        cut: glassCut,
        color: shade(glass, 0.7),
        seed: rng.next(),
      });
    }
    // service door
    face.boxAt(b, 'metal', len * 0.36, 1.15, 2.2, 2.3, 0.1, 0.42, {
      cut: cut + 0.02,
      color: 0x4b5157,
      seed: rng.next(),
    });
  }

  buildEntrance(ctx, faces[0], h, frontTop, { cut, glassCut, fit, glass, mull, stone, dark });
  buildInterior(ctx, h, frontTop, { cut, glassCut, fit, rng });
}

const entranceWidth = (bw: number) => clamp(bw * 1.9, 6.4, 10);

function storefrontBay(
  ctx: BuildCtx,
  face: Face,
  s: number,
  bw: number,
  h: number,
  frontTop: number,
  sillH: number,
  m: { cut: number; glassCut: number; fit: number; glass: number; mull: number; stone: number; dark: number },
) {
  const { b, rng } = ctx;
  const gw = bw - 0.44;
  const glassH = frontTop - sillH - 0.18;

  // sill / kick plate
  face.boxAt(b, 'clad', s, sillH / 2, gw + 0.1, sillH, 0.3, 0.08, {
    cut: m.cut,
    color: shade(m.stone, 0.7),
    seed: rng.next(),
  });
  // glazing
  face.panelOne(b, 'glass', s, sillH + 0.02 + glassH / 2, gw, glassH, 0.03, {
    cut: m.glassCut,
    color: m.glass,
    seed: rng.next(),
  });
  // mullions at the bay edges and one mid mullion
  for (const off of [-gw / 2, 0, gw / 2]) {
    face.boxAt(b, 'metal', s + off, sillH + glassH / 2, off === 0 ? 0.075 : 0.13, glassH, 0.2, 0.08, {
      cut: m.glassCut,
      color: m.mull,
      seed: rng.next(),
    });
  }
  // transom
  face.boxAt(b, 'metal', s, sillH + glassH * 0.72, gw, 0.075, 0.17, 0.07, {
    cut: m.glassCut,
    color: m.mull,
    seed: rng.next(),
  });
  // head
  face.boxAt(b, 'metal', s, frontTop - 0.09, bw, 0.2, 0.26, 0.1, {
    cut: m.glassCut,
    color: m.mull,
    seed: rng.next(),
  });
  // interior bulkhead above the shopfront, so the lobby never reads as a tank
  face.boxAt(b, 'clad', s, frontTop + 0.14, bw, 0.3, 0.34, 0.05, {
    cut: m.cut,
    color: shade(m.stone, 0.72),
    seed: rng.next(),
  });
  void h;
}

function buildEntrance(
  ctx: BuildCtx,
  face: Face,
  h: number,
  frontTop: number,
  m: { cut: number; glassCut: number; fit: number; glass: number; mull: number; stone: number; dark: number },
) {
  const { b, rng } = ctx;
  const portal = entranceWidth(face.len / Math.max(2, Math.round(face.len / 5.7)));
  const doorH = 2.55;

  // portal jambs and header
  for (const side of [-1, 1]) {
    face.boxAt(b, 'clad', (side * portal) / 2, h / 2, 0.5, h, 0.62, 0.24, {
      cut: m.cut,
      color: shade(m.stone, 1.02),
      seed: rng.next(),
    });
  }
  face.boxAt(b, 'clad', 0, frontTop + 0.05, portal + 0.5, h - frontTop + 0.1, 0.6, 0.24, {
    cut: m.cut,
    color: shade(m.stone, 1.02),
    seed: rng.next(),
  });

  // glazed entrance screen: two doors + sidelights
  face.panelOne(b, 'glass', 0, doorH / 2 + 0.02, portal - 1.0, doorH, 0.06, {
    cut: m.glassCut,
    color: m.glass,
    seed: rng.next(),
  });
  // door leaves
  for (const side of [-1, 1]) {
    face.boxAt(b, 'metal', side * 0.62, doorH / 2, 0.075, doorH - 0.12, 0.12, 0.12, {
      cut: m.fit,
      color: m.dark,
      seed: rng.next(),
    });
    // pull handle
    face.boxAt(b, 'metal', side * 0.22, 1.15, 0.05, 1.05, 0.1, 0.2, {
      cut: m.fit,
      color: 0xb9c0c6,
      seed: rng.next(),
    });
  }
  // door frame
  for (const side of [-1, 1]) {
    face.boxAt(b, 'metal', side * 1.02, doorH / 2, 0.1, doorH + 0.1, 0.18, 0.1, {
      cut: m.glassCut,
      color: m.mull,
      seed: rng.next(),
    });
  }
  face.boxAt(b, 'metal', 0, doorH + 0.16, 2.16, 0.16, 0.2, 0.1, {
    cut: m.glassCut,
    color: m.mull,
    seed: rng.next(),
  });

  // canopy
  const cw = portal + 3.2;
  const cy = frontTop + 0.16;
  face.boxAt(b, 'metal', 0, cy, cw, 0.26, 3.6, 1.5, {
    cut: m.cut + 0.02,
    color: shade(C.alu, 1.0),
    seed: rng.next(),
  });
  face.boxAt(b, 'clad', 0, cy - 0.22, cw, 0.34, 0.16, 3.3, {
    cut: m.cut + 0.02,
    color: shade(m.stone, 0.6),
    seed: rng.next(),
  });
  for (let k = -2; k <= 2; k++) {
    face.boxAt(b, 'light', (k * cw) / 5.4, cy - 0.14, 0.24, 0.04, 2.6, 1.2, {
      cut: m.fit,
      color: 0xffe6bb,
      seed: rng.next(),
      fall: 0.24,
    });
  }

  // entry step and threshold
  face.boxAt(b, 'clad', 0, 0.075, portal + 2.2, 0.15, 1.5, 1.05, {
    cut: m.cut,
    color: shade(m.stone, 0.9),
    seed: rng.next(),
  });
  face.boxAt(b, 'metal', 0, 0.17, 2.3, 0.04, 0.5, 0.35, {
    cut: m.cut,
    color: 0x9aa1a7,
    seed: rng.next(),
  });

  // bollards along the kerb line
  for (let k = -3; k <= 3; k++) {
    face.boxAt(b, 'metal', k * 1.9, 0, 0.13, 0.95, 0.13, 2.7, {
      cut: m.cut + 0.015,
      color: 0x50565c,
      seed: rng.next(),
      pivot: 'bottom',
    });
  }
}

function buildInterior(
  ctx: BuildCtx,
  h: number,
  frontTop: number,
  m: { cut: number; glassCut: number; fit: number; rng: unknown },
) {
  const { b, rng, plan } = ctx;
  const c = plan.core;
  const vol = plan.volumes[0];
  const w = vol.w;
  const d = vol.d;
  const fit = m.fit;
  const ceilY = frontTop - 0.22;

  // raised stone floor
  b.box('interior', c.ox, 0.15, c.oz, w - 1.4, 0.3, d - 1.4, 0, {
    cut: m.cut - 0.01,
    color: 0xb6ae9f,
    seed: rng.next(),
  });
  // lobby ceiling over the front third
  const cd = Math.min(d * 0.45, 12);
  b.box('interior', c.ox, ceilY, d / 2 - cd / 2 - 0.4, w - 2.2, 0.16, cd, 0, {
    cut: fit,
    color: 0xcac4b8,
    seed: rng.next(),
  });
  // ceiling coves
  for (const sx of [-1, 1]) {
    b.box('light', c.ox + (sx * (w - 2.2)) / 2, ceilY - 0.1, d / 2 - cd / 2 - 0.4, 0.26, 0.05, cd - 0.6, 0, {
      cut: fit + 0.01,
      color: 0xffe2b4,
      seed: rng.next(),
      fall: 0.24,
    });
  }

  // tenancy walls behind the two street frontages so the podium never reads
  // straight through to the far side of the plate
  const inset = Math.min(9.5, Math.min(w, d) * 0.3);
  const segW = (w - 4.5) / 2;
  for (const sxn of [-1, 1]) {
    b.box('interior', sxn * (segW / 2 + 2.25), 2.1, -d / 2 + inset, segW, 4.2, 0.26, 0, {
      cut: fit + 0.002,
      color: 0xb3ada2,
      seed: rng.next(),
    });
  }
  const segD = (d - 4.5) / 2;
  for (const szn of [-1, 1]) {
    b.box('interior', w / 2 - inset, 2.1, szn * (segD / 2 + 2.25), 0.26, 4.2, segD, 0, {
      cut: fit + 0.002,
      color: 0xb3ada2,
      seed: rng.next(),
    });
  }
  // retail counters along the secondary frontage
  for (let k = -1; k <= 1; k++) {
    b.box('interior', w / 2 - inset + 2.4, 0.55, c.oz + k * 4.6, 0.9, 1.0, 3.2, 0, {
      cut: fit + 0.006,
      color: 0x6d5f4e,
      seed: rng.next(),
    });
    b.box('interior', w / 2 - inset + 2.4, 1.1, c.oz + k * 4.6, 1.0, 0.08, 3.3, 0, {
      cut: fit + 0.007,
      color: 0xcfc6b6,
      seed: rng.next(),
    });
  }

  // reception: back wall, counter, lit logo
  const backZ = Math.min(d / 2 - cd - 0.6, c.z1 + 1.2);
  b.box('interior', c.ox, 2.1, backZ, Math.min(w * 0.5, 11), 4.2, 0.24, 0, {
    cut: fit,
    color: 0xcfc8bb,
    seed: rng.next(),
  });
  b.box('interior', c.ox, 0.72, backZ + 1.9, 4.8, 0.36, 1.0, 0, {
    cut: fit + 0.004,
    color: 0x8a6a4c,
    seed: rng.next(),
  });
  b.box('interior', c.ox, 0.95, backZ + 1.9, 4.9, 0.08, 1.08, 0, {
    cut: fit + 0.005,
    color: 0xd8d2c6,
    seed: rng.next(),
  });
  b.box('interior', c.ox, 0.18, backZ + 2.5, 4.8, 0.36, 0.18, 0, {
    cut: fit + 0.004,
    color: 0x3a3f44,
    seed: rng.next(),
  });
  b.box('light', c.ox, 3.1, backZ + 0.14, 2.6, 0.5, 0.04, 0, {
    cut: fit + 0.012,
    color: 0xfff1d2,
    seed: rng.next(),
    fall: 0.2,
  });

  // lounge pods
  for (const side of [-1, 1]) {
    const px = c.ox + side * 3.6;
    const pz = backZ + 4.2;
    b.box('interior', px, 0.42, pz, 2.0, 0.38, 0.9, 0, { cut: fit + 0.006, color: C.fabric, seed: rng.next() });
    b.box('interior', px, 0.78, pz - 0.38, 2.0, 0.66, 0.16, 0, {
      cut: fit + 0.006,
      color: jitter(C.fabric, rng, 0.05),
      seed: rng.next(),
    });
  }
  // low table
  b.box('interior', c.ox, 0.42, backZ + 4.4, 1.4, 0.1, 0.8, 0, {
    cut: fit + 0.008,
    color: 0x7d6a55,
    seed: rng.next(),
  });

  // planters flanking the doors
  for (const side of [-1, 1]) {
    const px = c.ox + side * 3.1;
    const pz = d / 2 - 2.6;
    b.box('interior', px, 0.55, pz, 1.3, 0.7, 1.3, 0, { cut: fit + 0.004, color: 0x4a4742, seed: rng.next() });
    b.cyl('vege', px, 0.9, pz, 0.45, 0.72, 2.3, 7, {
      cut: fit + 0.01,
      color: C.green,
      seed: rng.next(),
      pivot: 'bottom',
      caps: true,
    });
  }

  // lift bank on the core face
  const zs = c.z1 + 0.04;
  for (let k = -1; k <= 1; k++) {
    const lx = c.ox + k * 2.5;
    b.box('metal', lx, 1.35, zs, 1.55, 2.5, 0.12, 0, { cut: fit, color: 0x9ba3a9, seed: rng.next() });
    b.box('metal', lx, 2.68, zs, 1.95, 0.14, 0.18, 0, { cut: fit, color: 0x6d757c, seed: rng.next() });
    b.box('light', lx, 3.0, zs + 0.02, 0.5, 0.12, 0.05, 0, {
      cut: fit + 0.01,
      color: 0xbcd6d8,
      seed: rng.next(),
      fall: 0.22,
    });
  }

  // security turnstiles between reception and lifts
  for (let k = -1; k <= 1; k++) {
    b.box('metal', c.ox + k * 1.7, 0.6, backZ + 2.9, 1.35, 1.0, 0.3, 0, {
      cut: fit + 0.009,
      color: 0x9aa1a7,
      seed: rng.next(),
    });
  }
  void h;
}
