import { clamp } from '../../core/rng';
import type { BuildCtx } from './ctx';
import { C, Face, jitter } from './ctx';

/** Roof plant, parapets, terraces, crown and facade-access equipment. */
export function buildRoof(ctx: BuildCtx) {
  const { b, plan, rng, spec } = ctx;
  const top = plan.volumes[plan.volumes.length - 1];
  const w = top.w;
  const d = top.d;
  const y = plan.topY;
  const cut = 0.82;
  const accent = jitter(spec.volumes[spec.volumes.length - 1].facade.accent, rng, 0.02);
  const mull = jitter(spec.volumes[spec.volumes.length - 1].facade.mullion, rng, 0.03);

  buildSetbackTerraces(ctx);

  // roof deck
  b.box('concrete', 0, y + 0.06, 0, w, 0.12, d, 0, {
    cut,
    color: jitter(0xa9a59d, rng, 0.03),
    seed: rng.next(),
  });

  // parapet + metal coping
  const ph = 1.15;
  const faces = [new Face('z', 1, w, d), new Face('z', -1, w, d), new Face('x', 1, w, d), new Face('x', -1, w, d)];
  for (const f of faces) {
    f.boxAt(b, 'concrete', 0, y + 0.12, f.len, ph, 0.3, 0.16, {
      cut,
      color: jitter(C.wall, rng, 0.02),
      seed: rng.next(),
      pivot: 'bottom',
    });
    f.boxAt(b, 'metal', 0, y + 0.12 + ph, f.len + 0.1, 0.1, 0.42, 0.2, {
      cut,
      color: mull,
      seed: rng.next(),
    });
  }

  // mechanical penthouse / stair + lift overrun
  const phw = clamp(w * 0.34, 7, 15);
  const phd = clamp(d * 0.3, 6, 13);
  const px = -w / 2 + phw / 2 + 4.5;
  const pz = -d / 2 + phd / 2 + 4;
  const phh = spec.roof.height;
  b.box('concrete', px, y + 0.1, pz, phw, phh, phd, 0, {
    cut: cut + 0.01,
    color: jitter(C.wall, rng, 0.02),
    seed: rng.next(),
    pivot: 'bottom',
  });
  b.box('concrete', px, y + 0.1 + phh, pz, phw + 0.4, 0.28, phd + 0.4, 0, {
    cut: cut + 0.015,
    color: jitter(C.slabEdge, rng, 0.02),
    seed: rng.next(),
  });
  // louvres
  const louvre = new Face('z', 1, phw, phd);
  for (let k = 0; k < 7; k++) {
    louvre.boxAt(b, 'metal', 0, y + 0.45 + k * (phh - 0.8) / 7, phw * 0.62, 0.18, 0.16, phd / 2 + 0.04, {
      cut: cut + 0.02,
      color: C.darkSteel,
      seed: rng.next(),
    });
  }
  // plant room door
  louvre.boxAt(b, 'metal', phw * 0.18, y + 0.1, 1.1, 2.2, 0.1, phd / 2 + 0.04, {
    cut: cut + 0.02,
    color: 0x5b6167,
    seed: rng.next(),
    pivot: 'bottom',
  });

  // cooling towers with fans
  const ct = clamp(w * 0.16, 2.2, 4.2);
  for (let k = 0; k < 2; k++) {
    const cx = w / 2 - ct - 2.6;
    const cz = -d / 2 + ct + 3 + k * (ct * 2.4);
    b.box('metal', cx, y + 0.1, cz, ct * 1.6, 0.3, ct * 1.6, 0, {
      cut: cut + 0.02,
      color: 0x6d757c,
      seed: rng.next(),
    });
    b.cyl('metal', cx, y + 0.25, cz, ct * 0.66, ct * 0.66, 2.1, 8, {
      cut: cut + 0.025,
      color: jitter(0xb9bec3, rng, 0.03),
      seed: rng.next(),
      pivot: 'bottom',
      caps: true,
    });
    b.disc('metal', cx, y + 2.3, cz, ct * 0.6, 10, {
      cut: cut + 0.03,
      color: 0x3a4046,
      seed: rng.next(),
    });
    for (let a = 0; a < 4; a++) {
      const ang = (a / 4) * Math.PI * 2;
      b.box('metal', cx + Math.cos(ang) * ct * 0.25, y + 2.36, cz + Math.sin(ang) * ct * 0.25, ct * 0.5, 0.06, 0.1, ang, {
        cut: cut + 0.032,
        color: 0x9aa1a7,
        seed: rng.next(),
      });
    }
  }

  // chillers / AHUs
  for (let k = 0; k < 2; k++) {
    const ax = w / 2 - 4.5 - k * 5.2;
    const az = d / 2 - 5.5;
    b.box('metal', ax, y + 0.7, az, 4.2, 1.4, 2.4, 0, {
      cut: cut + 0.02,
      color: jitter(0xb6bcc1, rng, 0.03),
      seed: rng.next(),
      pivot: 'bottom',
    });
    b.disc('metal', ax, y + 1.42, az, 0.85, 8, { cut: cut + 0.026, color: 0x50565c, seed: rng.next() });
  }

  // water tank on legs
  if (w > 20) {
    const tx = -w / 2 + 5.5;
    const tz = d / 2 - 6;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        b.box('metal', tx + sx * 1.4, y + 0.9, tz + sz * 1.4, 0.16, 1.8, 0.16, 0, {
          cut: cut + 0.022,
          color: C.steel,
          seed: rng.next(),
          pivot: 'bottom',
        });
      }
    }
    b.cyl('metal', tx, y + 2.9, tz, 2.1, 2.1, 3.2, 10, {
      cut: cut + 0.028,
      color: jitter(0xa9b0b5, rng, 0.03),
      seed: rng.next(),
      pivot: 'bottom',
      caps: true,
    });
    b.cyl('pipe', tx + 2.2, y + 0.9, tz, 0.1, 0.1, 2.4, 6, {
      cut: cut + 0.03,
      color: C.pipeWater,
      seed: rng.next(),
      pivot: 'bottom',
    });
  }

  // solar array
  const panels = Math.round(clamp(w / 4, 4, 10));
  for (let k = 0; k < panels; k++) {
    const sx = -w / 2 + 3 + (k % 3) * 3.2;
    const sz = d / 2 - 2.2 - Math.floor(k / 3) * 2.6;
    const tilt = 0.42;
    const half = 1.4;
    const p0: [number, number, number] = [sx - half, y + 0.5, sz - half * Math.cos(tilt)];
    const p1: [number, number, number] = [sx + half, y + 0.5, sz - half * Math.cos(tilt)];
    const p2: [number, number, number] = [sx + half, y + 0.5 + half * Math.sin(tilt) * 2, sz + half * Math.cos(tilt)];
    const p3: [number, number, number] = [sx - half, y + 0.5 + half * Math.sin(tilt) * 2, sz + half * Math.cos(tilt)];
    b.quadRaw('glass', [p0, p1, p2, p3], [0, Math.cos(tilt), Math.sin(tilt)], {
      cut: cut + 0.035,
      color: 0x2c3b48,
      seed: rng.next(),
    });
    b.box('metal', sx, y + 0.25, sz, 0.1, 0.5, 1.6, 0, { cut: cut + 0.033, color: 0x777e84, seed: rng.next() });
  }

  // antenna mast + aviation beacon
  if (plan.floors > 14) {
    const ax = w / 2 - 3;
    const az = -d / 2 + 3;
    const mh = clamp(plan.floors * 0.35, 6, 18);
    b.box('metal', ax, y + mh / 2, az, 0.22, mh, 0.22, 0, {
      cut: cut + 0.04,
      color: 0xb9c0c5,
      seed: rng.next(),
    });
    b.box('light', ax, y + mh + 0.15, az, 0.34, 0.34, 0.34, 0, {
      cut: cut + 0.045,
      color: 0xff3b2f,
      seed: rng.next(),
      fall: 0.05,
    });
    // microwave dishes
    for (let k = 0; k < 2; k++) {
      b.disc('metal', ax, y + mh * 0.55 + k * 1.6, az, 0.55, 8, { cut: cut + 0.042, color: 0xd4d8da, seed: rng.next() }, k % 2 === 0);
    }
  }

  // davit / facade access
  if (plan.floors > 16) {
    b.box('metal', 0, y + 0.2, d / 2 - 2.2, w - 6, 0.16, 0.16, 0, {
      cut: cut + 0.03,
      color: C.steel,
      seed: rng.next(),
    });
    b.box('metal', w / 2 - 4, y + 0.2, d / 2 - 2.2, 0.2, 1.5, 0.2, 0, {
      cut: cut + 0.032,
      color: C.steel,
      seed: rng.next(),
      pivot: 'bottom',
    });
    b.box('metal', w / 2 - 5.4, y + 1.65, d / 2 - 2.2, 3.0, 0.16, 0.16, 0, {
      cut: cut + 0.034,
      color: C.steel,
      seed: rng.next(),
    });
  }

  // helipad for the landmark
  if (spec.roof.helipad) {
    const hy = y + 0.2;
    b.disc('concrete', 0, hy, d / 2 - 10, 7.2, 20, { cut: cut + 0.02, color: 0x6f7478, seed: rng.next() });
    b.disc('metal', 0, hy + 0.02, d / 2 - 10, 6.4, 20, { cut: cut + 0.025, color: 0x5c6165, seed: rng.next() });
    b.box('metal', 0, hy + 0.04, d / 2 - 10, 3.4, 0.02, 0.5, 0, { cut: cut + 0.03, color: 0xe6e8e6, seed: rng.next() });
    b.box('metal', -1.5, hy + 0.04, d / 2 - 10, 0.5, 0.02, 2.2, 0, { cut: cut + 0.03, color: 0xe6e8e6, seed: rng.next() });
    b.box('metal', 1.5, hy + 0.04, d / 2 - 10, 0.5, 0.02, 2.2, 0, { cut: cut + 0.03, color: 0xe6e8e6, seed: rng.next() });
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      b.box('light', Math.cos(ang) * 7, hy + 0.15, d / 2 - 10 + Math.sin(ang) * 7, 0.2, 0.2, 0.2, 0, {
        cut: cut + 0.032,
        color: 0x63e0ff,
        seed: rng.next(),
        fall: 0.05,
      });
    }
  }

  // roof terrace
  if (spec.roof.terrace) {
    const tw = w * 0.5;
    const td = clamp(d * 0.35, 6, 14);
    const tz = d / 2 - td / 2 - 1.6;
    b.box('interior', w * 0.06, y + 0.14, tz, tw, 0.08, td, 0, {
      cut: cut + 0.015,
      color: 0x9d958a,
      seed: rng.next(),
    });
    // glass balustrade along the terrace edge
    b.panel('glass', w * 0.06, y + 0.7, tz + td / 2, tw, 1.05, 'pz', {
      cut: cut + 0.02,
      color: 0xb9ced4,
      seed: rng.next(),
    });
    b.box('metal', w * 0.06, y + 1.24, tz + td / 2, tw, 0.06, 0.06, 0, { cut, color: C.rail, seed: rng.next() });
    // planters + pergola
    for (let k = -1; k <= 1; k++) {
      const px2 = w * 0.06 + k * (tw / 3.2);
      b.box('interior', px2, y + 0.45, tz - td / 2 + 1.4, 1.4, 0.6, 1.4, 0, {
        cut: cut + 0.02,
        color: 0x565049,
        seed: rng.next(),
      });
      b.cyl('vege', px2, y + 0.75, tz - td / 2 + 1.4, 0.5, 0.75, 1.7, 7, {
        cut: cut + 0.03,
        color: C.green,
        seed: rng.next(),
        pivot: 'bottom',
        caps: true,
      });
    }
    for (const side of [-1, 1]) {
      b.box('metal', w * 0.06 + (side * tw) / 2.6, y + 1.5, tz - td / 2 + 1.2, 0.12, 2.8, 0.12, 0, {
        cut: cut + 0.024,
        color: C.wood,
        seed: rng.next(),
        pivot: 'bottom',
      });
    }
    for (let k = 0; k < 5; k++) {
      b.box('metal', w * 0.06, y + 2.92, tz - td / 2 + 1.2 - 0.9 + (k * 1.8) / 4, 4.2, 0.08, 0.1, 0, {
        cut: cut + 0.028,
        color: C.wood,
        seed: rng.next(),
      });
    }
  }

  // crown lighting for the landmark supertall
  if (spec.roof.type === 'crown') {
    const cw = w * 0.9;
    const cd = d * 0.9;
    for (let k = 0; k < 6; k++) {
      const yy = y + 1.2 + k * 0.5;
      b.box('light', 0, yy, cd / 2 + 0.1, cw, 0.1, 0.1, 0, {
        cut: cut + 0.05 + k * 0.004,
        color: accent,
        seed: rng.next(),
        fall: 0.06,
      });
      b.box('light', 0, yy, -cd / 2 - 0.1, cw, 0.1, 0.1, 0, {
        cut: cut + 0.05 + k * 0.004,
        color: accent,
        seed: rng.next(),
        fall: 0.06,
      });
      b.box('light', cw / 2 + 0.1, yy, 0, 0.1, 0.1, cd, 0, {
        cut: cut + 0.05 + k * 0.004,
        color: accent,
        seed: rng.next(),
        fall: 0.06,
      });
      b.box('light', -cw / 2 - 0.1, yy, 0, 0.1, 0.1, cd, 0, {
        cut: cut + 0.05 + k * 0.004,
        color: accent,
        seed: rng.next(),
        fall: 0.06,
      });
    }
  }
}

/** Exposed terraces wherever a volume steps back. */
function buildSetbackTerraces(ctx: BuildCtx) {
  const { b, plan, rng } = ctx;
  for (let vi = 1; vi < plan.volumes.length; vi++) {
    const lower = plan.volumes[vi - 1];
    const upper = plan.volumes[vi];
    const y = upper.baseY;
    const dw = (lower.w - upper.w) / 2;
    const dd = (lower.d - upper.d) / 2;
    if (dw < 0.6 && dd < 0.6) continue;
    const cut = plan.struct(upper.startFloor - 1) + 0.004;

    // transfer beams under the tower legs
    for (const s of [-1, 1]) {
      b.box('concrete', 0, y - plan.slab - 0.35, (s * upper.d) / 2, upper.w + 0.8, 0.7, 0.5, 0, {
        cut,
        color: jitter(C.beam, rng, 0.02),
        seed: rng.next(),
      });
      b.box('concrete', (s * upper.w) / 2, y - plan.slab - 0.35, 0, 0.5, 0.7, upper.d + 0.8, 0, {
        cut,
        color: jitter(C.beam, rng, 0.02),
        seed: rng.next(),
      });
    }
    // railing around the exposed roof
    const zEdge = lower.d / 2 - 0.25;
    const xEdge = lower.w / 2 - 0.25;
    if (dd > 0.5) {
      b.panel('glass', 0, y + 0.75, zEdge, lower.w - 0.6, 1.1, 'pz', {
        cut: cut + 0.01,
        color: 0xb9ced4,
        seed: rng.next(),
      });
      b.panel('glass', 0, y + 0.75, -zEdge, lower.w - 0.6, 1.1, 'nz', {
        cut: cut + 0.01,
        color: 0xb9ced4,
        seed: rng.next(),
      });
    }
    if (dw > 0.5) {
      b.panel('glass', xEdge, y + 0.75, 0, lower.d - 0.6, 1.1, 'px', {
        cut: cut + 0.01,
        color: 0xb9ced4,
        seed: rng.next(),
      });
      b.panel('glass', -xEdge, y + 0.75, 0, lower.d - 0.6, 1.1, 'nx', {
        cut: cut + 0.01,
        color: 0xb9ced4,
        seed: rng.next(),
      });
    }
    // terrace planting
    if (dd > 1.4) {
      for (const s of [-1, 1]) {
        b.box('interior', s * (upper.w / 2 + dw / 2 + 0.4), y + 0.3, dd / 2, 1.6, 0.6, 1.4, 0, {
          cut: cut + 0.012,
          color: 0x565049,
          seed: rng.next(),
        });
        b.cyl('vege', s * (upper.w / 2 + dw / 2 + 0.4), y + 0.6, dd / 2, 0.5, 0.8, 2.0, 7, {
          cut: cut + 0.016,
          color: C.green,
          seed: rng.next(),
          pivot: 'bottom',
          caps: true,
        });
      }
    }
  }
}

/** Parapet cap line + roof perimeter lighting used at night. */
export function buildRoofLights(ctx: BuildCtx) {
  const { b, plan, rng } = ctx;
  const top = plan.volumes[plan.volumes.length - 1];
  const y = plan.topY + 1.4;
  const w = top.w;
  const d = top.d;
  b.box('light', 0, y, d / 2 + 0.32, w, 0.08, 0.08, 0, {
    cut: 0.9,
    color: 0xfff1cf,
    seed: rng.next(),
    fall: 0.08,
  });
  b.box('light', 0, y, -d / 2 - 0.32, w, 0.08, 0.08, 0, {
    cut: 0.9,
    color: 0xfff1cf,
    seed: rng.next(),
    fall: 0.08,
  });
}
