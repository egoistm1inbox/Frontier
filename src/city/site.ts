import { Geo } from '../core/geo';
import { HERO, TOP_Y, levelY } from '../hero';

const R = (a: number, b: number) => a + Math.random() * (b - a);

/** site establishment: hoarding, offices, plant, materials */
export function buildSite(g: Geo) {
  const R2 = 52;
  // ---- hoarding
  for (const s of [-1, 1]) {
    for (let t = -R2; t < R2; t += 3) {
      g.box('site', t + 1.5, 0, s * R2, 3, 2.45, 0.12, 0, { cut: 0.02, color: 0xd8d6cd, pivot: 'bottom' });
      g.box('site', t, 0, s * R2, 0.12, 2.6, 0.2, 0, { cut: 0.02, color: 0x8d9296, pivot: 'bottom' });
      g.box('site', t + 1.5, 2.52, s * R2, 3, 0.1, 0.2, 0, { cut: 0.02, color: 0x9aa0a4 });
      // printed banner band on the front run only
      if (s > 0) g.box('site', t + 1.5, 1.2, s * R2 + 0.08, 2.96, 0.9, 0.04, 0, { cut: 0.02, color: 0x2f4d63 });
    }
    for (let t = -R2; t < R2; t += 3) {
      g.box('site', s * R2, 0, t + 1.5, 0.12, 2.45, 3, 0, { cut: 0.02, color: 0xd8d6cd, pivot: 'bottom' });
      g.box('site', s * R2, 0, t, 0.2, 2.6, 0.12, 0, { cut: 0.02, color: 0x8d9296, pivot: 'bottom' });
    }
  }
  // gate opening — a gap of panels with gate leaves
  for (const s of [-1, 1]) {
    g.box('site', -6 + s * 3, 0, R2 - 0.6, 6, 2.2, 0.08, 0, { cut: 0.02, color: 0x6f7f74, pivot: 'bottom' });
  }
  g.box('site', 0, 0, R2 + 0.9, 1.1, 3.2, 1.1, 0, { cut: 0.02, color: 0xd9c23c, pivot: 'bottom' });

  // ---- stacked site offices (containers)
  for (let k = 0; k < 3; k++) {
    g.box('site', -40 + k * 6.2, 0.35, -42, 6, 2.6, 2.5, 0, {
      cut: 0.05,
      color: k === 1 ? 0xdcd8cd : 0xcfd4d2,
      pivot: 'bottom',
    });
    g.box('site', -40 + k * 6.2, 0.0, -42, 6.2, 0.35, 2.6, 0, { cut: 0.05, color: 0x6d7276 });
    g.box('site', -40 + k * 6.2, 1.35, -41.2, 0.9, 0.8, 0.1, 0, { cut: 0.05, color: 0x7b9aa4 });
    g.box('site', -40 + k * 6.2, 3.0, -42, 6.1, 0.12, 2.6, 0, { cut: 0.05, color: 0xa8a49a });
  }
  g.box('site', -46, 0.35, -38, 2.6, 2.6, 6, 0, { cut: 0.05, color: 0xd2cfc6, pivot: 'bottom' });
  g.box('site', -46, 3.1, -38, 2.7, 0.1, 6.1, 0, { cut: 0.05, color: 0x9aa0a4 });
  // stair
  for (let k = 0; k < 4; k++) {
    g.box('steel', -35.2, k * 0.34, -41, 0.5, 0.08, 2.4, 0, { cut: 0.05, color: 0x8d9397 });
  }

  // ---- materials laydown
  // rebar bundles
  for (let k = 0; k < 7; k++) {
    const x = 30 + (k % 3) * 2.4;
    const z = 34 + Math.floor(k / 3) * 1.9;
    g.box('site', x, 0.35 + (k % 2) * 0.55, z, 11, 0.5, 1.5, 0.02 * k, {
      cut: 0.06,
      color: 0x8a5a45 + (k % 3) * 0x040302,
    });
    g.box('timber', x, 0.12, z, 11.05, 0.16, 1.6, 0.02 * k, { cut: 0.06, color: 0x8a6a44 });
  }
  // brick pallets
  for (let k = 0; k < 6; k++) {
    const x = -30 + (k % 3) * 2.2;
    const z = 40 + Math.floor(k / 3) * 2.2;
    g.box('timber', x, 0.09, z, 1.9, 0.18, 1.2, 0, { cut: 0.07, color: 0x9a7a4c });
    g.box('site', x, 0.18, z, 1.8, 0.9, 1.1, 0, { cut: 0.07, color: 0x9c6a52, pivot: 'bottom' });
  }
  // scaffold tubes and boards stacked
  for (let k = 0; k < 10; k++) {
    g.beam('steel', [-14 + k * 0.12, 0.08 + Math.floor(k / 5) * 0.11, 44], [14 + k * 0.12, 0.08 + Math.floor(k / 5) * 0.11, 44], 0.05, {
      cut: 0.08,
      color: 0xb0b5b9,
    });
  }
  for (let k = 0; k < 8; k++) {
    g.box('timber', 24, 0.1 + k * 0.11, 42, 9, 0.1, 1.5, 0, { cut: 0.08, color: 0x9d7b4b });
  }
  // pipe stack
  for (let k = 0; k < 12; k++) {
    const row = Math.floor(k / 4);
    const col = k % 4;
    g.cyl('site', -44 + col * 0.9, 0.45 + row * 0.86, 34, 0.42, 6.5, 10, {
      cut: 0.07,
      color: 0x8f8f88,
      caps: true,
    });
  }
  // cement silo + batching
  g.cyl('site', 44, 0.4, -18, 1.9, 9, 14, { cut: 0.05, color: 0xd8d5cc, caps: true });
  g.cyl('site', 44, 9.4, -18, 1.9, 1.5, 14, { cut: 0.05, color: 0xc3c0b6, rTop: 0.6 });
  for (let k = 0; k < 4; k++) {
    g.beam('steel', [44 + Math.cos(k * 1.57) * 1.6, 0, -18 + Math.sin(k * 1.57) * 1.6], [44 + Math.cos(k * 1.57) * 1.6, 0.5, -18 + Math.sin(k * 1.57) * 1.6], 0.16, { cut: 0.05, color: 0x8d9397 });
  }
  // generator + compressor + water tank
  g.box('site', 38, 0.1, -6, 3.4, 1.5, 1.8, 0, { cut: 0.06, color: 0xd9b23c, pivot: 'bottom' });
  g.box('steel', 38, 0.1, -6, 3.5, 0.1, 1.9, 0, { cut: 0.06, color: 0x6d7276 });
  g.box('site', 41.5, 0.1, -6, 2.2, 1.2, 1.5, 0, { cut: 0.06, color: 0x8d9397, pivot: 'bottom' });
  for (let k = 0; k < 3; k++) {
    g.cyl('site', -46, 0.1, 4 + k * 2.2, 0.92, 2.3, 12, { cut: 0.06, color: 0xe4e2da, caps: true });
  }
  // skips & drums
  g.box('site', 26, 0.1, -30, 4.4, 1.5, 2.1, 0.2, { cut: 0.05, color: 0x4f6f52, pivot: 'bottom' });
  g.box('site', 26, 1.4, -30, 4.5, 0.15, 2.2, 0.2, { cut: 0.05, color: 0x6f8f72 });
  for (let k = 0; k < 6; k++) {
    g.cyl('site', 20 + (k % 3) * 0.7, 0.1, -26 + Math.floor(k / 3) * 0.7, 0.3, 0.9, 10, {
      cut: 0.06,
      color: k % 2 ? 0x2f4d63 : 0xb4552f,
      caps: true,
    });
  }
  // portaloo
  g.box('site', 14, 0.05, 24, 1.2, 2.2, 1.2, 0, { cut: 0.06, color: 0x3d6d8a, pivot: 'bottom' });
  // tower crane base block already drawn by the crane

  // ---- temporary lighting masts
  for (const [x, z] of [[-44, 46], [46, 46], [46, -44], [-44, -44]] as const) {
    g.cyl('steel', x, 0, z, 0.12, 9, 8, { cut: 0.05, color: 0x9aa0a4, pivot: 'bottom' });
    g.box('steel', x, 9, z, 0.7, 0.5, 0.9, 0, { cut: 0.05, color: 0x6d7276 });
    g.box('light', x, 8.95, z, 0.5, 0.12, 0.6, 0, { cut: 0.05, color: 0xfff0c0 });
  }
}

/** the same footprint after the event */
export function buildRubble(g: Geo) {
  const v0 = HERO.volumes[0];
  const R2 = Math.max(v0.w, v0.d) / 2;
  const pick = (arr: number[]) => arr[Math.floor(R(0, arr.length)) % arr.length];

  // ---- heaps against the base: big slab chunks stacked up the facade
  const heap = 320;
  for (let k = 0; k < heap; k++) {
    const a = R(0, Math.PI * 2);
    const r = R2 + Math.pow(R(0, 1), 0.65) * 16;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = 0.15 + Math.pow(R(0, 1), 1.7) * 13.5;
    const s1 = R(0.8, 3.4);
    const s2 = R(0.6, 2.6);
    const yaw = R(0, Math.PI);
    const tilt = R(-1.1, 1.1);
    const u: [number, number, number] = [Math.cos(yaw) * s1, Math.sin(tilt) * s1 * 0.3, -Math.sin(yaw) * s1];
    const v: [number, number, number] = [Math.sin(yaw) * s2, Math.cos(tilt) * s2 * 0.55, Math.cos(yaw) * s2];
    g.plate3('rubble', [x, y, z], u, v, R(0.12, 0.5), {
      fall: R(0.02, 0.35),
      color: pick([0x9a958b, 0x8b877e, 0xa8a196, 0x7d7a72, 0x6f6b64]),
    });
  }
  // ---- a few huge fallen floor plates leaning on the tower
  for (let k = 0; k < 26; k++) {
    const a = R(0, Math.PI * 2);
    const r = R2 + R(1, 9);
    const yaw = a + R(-0.5, 0.5);
    const u: [number, number, number] = [Math.cos(yaw) * R(3.5, 7), R(0.4, 1.4), -Math.sin(yaw) * R(3.5, 7)];
    const v: [number, number, number] = [Math.sin(yaw) * R(2.5, 5), R(2.5, 9), Math.cos(yaw) * R(2.5, 5)];
    g.plate3('rubble', [Math.cos(a) * r, R(0.6, 2.2), Math.sin(a) * r], u, v, R(0.25, 0.45), {
      fall: R(0.05, 0.3),
      color: 0x9c9689,
    });
  }
  // ---- debris field out to the hoarding line
  for (let k = 0; k < 420; k++) {
    const a = R(0, Math.PI * 2);
    const r = R2 + 14 + Math.pow(R(0, 1), 1.3) * 42;
    const s = R(0.3, 1.5);
    const yaw = R(0, Math.PI);
    g.plate3(
      'rubble',
      [Math.cos(a) * r, R(0.03, 0.5), Math.sin(a) * r],
      [Math.cos(yaw) * s, 0, -Math.sin(yaw) * s],
      [Math.sin(yaw) * s * 0.8, R(-0.2, 0.2), Math.cos(yaw) * s * 0.8],
      R(0.06, 0.22),
      { fall: R(0.05, 0.75), color: pick([0x9a958b, 0x87837a, 0xa39c90, 0x6e6a63]) },
    );
  }
  // ---- dust skirt, thin and wide
  for (let k = 0; k < 30; k++) {
    const a = R(0, Math.PI * 2);
    const r = R2 + R(2, 30);
    g.plate3(
      'rubble',
      [Math.cos(a) * r, R(0.01, 0.16), Math.sin(a) * r],
      [Math.cos(a + 1.57) * R(3, 9), 0, Math.sin(a + 1.57) * R(3, 9)],
      [Math.cos(a) * R(3, 9), 0, Math.sin(a) * R(3, 9)],
      0.04,
      { fall: R(0.02, 0.4), color: 0x9f988b },
    );
  }
  // ---- exposed rebar cages and torn scaffold tube
  for (let k = 0; k < 150; k++) {
    const a = R(0, Math.PI * 2);
    const r = R2 + R(0, 16);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y0 = R(0.1, 3.2);
    const len = R(1.4, 6.5);
    g.beam('rubble', [x, y0, z], [x + R(-0.7, 0.7) * len, y0 + R(-0.4, 2.6), z + R(-0.7, 0.7) * len], 0.035, {
      fall: R(0.05, 0.45),
      color: 0x7a4e3c,
    });
  }
  for (let k = 0; k < 60; k++) {
    const a = R(0, Math.PI * 2);
    const r = R2 + R(1, 22);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    g.beam('rubble', [x, 0.15, z], [x + R(-4, 4), R(0.3, 2.4), z + R(-4, 4)], 0.05, {
      fall: R(0.03, 0.4),
      color: 0xa8aeb2,
    });
  }
  // ---- burst glazing and fallen cladding sheets
  for (let k = 0; k < 110; k++) {
    const a = R(0, Math.PI * 2);
    const r = R2 + R(0, 26);
    const yaw = R(0, Math.PI);
    g.plate3(
      'rubble',
      [Math.cos(a) * r, R(0.04, 0.55), Math.sin(a) * r],
      [Math.cos(yaw) * R(0.5, 1.6), R(-0.1, 0.1), -Math.sin(yaw) * R(0.5, 1.6)],
      [Math.sin(yaw) * R(0.35, 1.1), 0, Math.cos(yaw) * R(0.35, 1.1)],
      0.04,
      { fall: R(0.1, 0.7), color: k % 5 === 0 ? 0x7f9aa2 : 0xb6b3aa },
    );
  }
  // ---- scorch marks on the hardstanding
  for (let k = 0; k < 22; k++) {
    const a = R(0, Math.PI * 2);
    const r = R2 + R(0, 26);
    g.plate3(
      'rubble',
      [Math.cos(a) * r, 0.022, Math.sin(a) * r],
      [R(1.5, 5), 0, R(-0.8, 0.8)],
      [R(-0.8, 0.8), 0, R(1.5, 5)],
      0.02,
      { fall: R(0.02, 0.25), color: 0x3a3630 },
    );
  }
  void TOP_Y;
  void levelY;
}

/** hardstanding, haul roads and the dirty apron around the tower */
export function buildGroundworks(g: Geo) {
  for (let i = -4; i <= 4; i++) {
    for (let j = -4; j <= 4; j++) {
      if (Math.abs(i) === 4 && Math.abs(j) === 4) continue;
      const tone = 0x8e8b83 + ((((i * 5 + j * 3) % 5) + 5) % 5) * 0x030303;
      g.plate('ground', i * 8, 0.012, j * 8, 7.9, 7.9, { color: tone });
    }
  }
  g.box('asphalt', 0, 0.006, 62, 180, 0.02, 9, 0, { color: 0x3e4145 });
  g.box('asphalt', -62, 0.006, 0, 9, 0.02, 180, 0, { color: 0x404347 });
  for (const s of [-1, 1]) {
    g.box('ground', 0, 0.07, 62 + s * 4.7, 180, 0.14, 0.5, 0, { color: 0x9a968b });
    g.box('ground', -62 + s * 4.7, 0.07, 0, 0.5, 0.14, 180, 0, { color: 0x9a968b });
  }
  for (let k = 0; k < 90; k++) {
    const a = R(0, Math.PI * 2);
    const r = R(28, 52);
    g.plate('ground', Math.cos(a) * r, 0.008, Math.sin(a) * r, R(3, 11), R(3, 11), {
      color: [0x8a8478, 0x9c9587, 0x7d786d][k % 3],
    });
  }
  for (let k = 0; k < 16; k++) {
    const a = R(0, Math.PI * 2);
    const r = R(18, 44);
    g.plate('asphalt', Math.cos(a) * r, 0.016, Math.sin(a) * r, R(1.4, 4), R(1.4, 4), {
      color: 0x33373a,
    });
  }
}
