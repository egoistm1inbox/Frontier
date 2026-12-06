// Colour coding for the X-ray view: every mechanical system has its own colour so the drivetrain, gearbox,
// tyres, brakes, suspension and engine read apart at a glance. Shared by the WGSL shader (baked in as constants),
// the Canvas fallback and the Tune legend, so all three always agree.
import { PART } from './carMesh.js';

export const SYSTEM_COLORS = [
  { id: 'engine', label: 'Engine', color: '#ff5c63', parts: [PART.ENGINE, PART.COOLING, PART.EXHAUST] },
  { id: 'gearbox', label: 'Gearbox', color: '#ffc93d', parts: [PART.GEARBOX] },
  { id: 'drivetrain', label: 'Drivetrain', color: '#3ee08a', parts: [PART.DRIVESHAFT, PART.DIFF, PART.AXLE] },
  { id: 'suspension', label: 'Suspension', color: '#b58cff', parts: [PART.SUSPENSION] },
  { id: 'tires', label: 'Tyres', color: '#4c9dff', parts: [PART.TIRE, PART.RIM] },
  { id: 'brakes', label: 'Brakes', color: '#3fd8ff', parts: [PART.CALIPER, PART.DISC] },
];
/** part id -> '#rrggbb' (undefined for body / chassis parts, which keep the theme's x-ray tint) */
export const PART_COLOR = Object.fromEntries(SYSTEM_COLORS.flatMap((s) => s.parts.map((p) => [p, s.color])));
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** WGSL `switch` body mapping part -> colour; default falls back to the theme x-ray colour. */
export function wgslPalette() {
  return SYSTEM_COLORS.map((s) => { const [r, g, b] = rgb(s.color); return `    case ${s.parts.map((p) => p + 'u').join(', ')}: { return vec3<f32>(${r.toFixed(3)}, ${g.toFixed(3)}, ${b.toFixed(3)}); }`; }).join('\n');
}
