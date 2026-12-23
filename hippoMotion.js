// Hippos generally use near-diagonal footfalls at both slow and fast speeds:
// Hutchinson & Pringle (2024), PeerJ 12:e17675, https://peerj.com/articles/17675/
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
export const HIPPO_PHASES = [0, 0.5, 0.5, 0];
export const HIPPO_WALK_SPEED = 1.08;
export const HIPPO_CHARGE_SPEED = 2.4;

export function hippoDriveStep(state, input, dt) {
  const fast = input.fast && input.forward > 0;
  const target = input.forward * (fast ? HIPPO_CHARGE_SPEED : HIPPO_WALK_SPEED * (input.forward < 0 ? 0.55 : 1));
  let speed = state.speed + (target - state.speed) * (1 - Math.exp(-3.5 * dt));
  if (Math.abs(speed) < 0.012 && !input.forward) speed = 0;
  let steer = state.steer + (input.turn - state.steer) * (1 - Math.exp(-5 * dt));
  if (!input.turn && Math.abs(steer) < 0.012) steer = 0;
  const direction = speed ? Math.sign(speed) : (state.direction || 1);
  const turning = speed === 0 && steer !== 0 && input.forward === 0;
  const turnRate = turning ? 0.55 : 0.65 * Math.min(1, Math.abs(speed) / 0.35);
  const heading = state.heading + steer * turnRate * dt * (turning ? 1 : direction);
  const middle = (state.heading + heading) / 2;
  const activityTarget = turning ? Math.abs(steer) : clamp(Math.abs(speed) / 0.35, 0, 1);
  const activity = state.activity + (activityTarget - state.activity) * (1 - Math.exp(-4 * dt));
  const chargeTarget = fast ? clamp(Math.abs(speed) / HIPPO_WALK_SPEED - 0.5, 0, 1) : 0;
  const charge = state.charge + (chargeTarget - state.charge) * (1 - Math.exp(-3 * dt));
  const turnTarget = turning ? steer : 0;
  const turn = (state.turn || 0) + (turnTarget - (state.turn || 0)) * (1 - Math.exp(-4 * dt));
  return { speed, steer, heading, direction, activity, charge, turning, turn,
    dx: -Math.cos(middle) * speed * dt, dz: Math.sin(middle) * speed * dt };
}

export function hippoMouthStep(amount, open, dt) {
  return amount + ((open ? 1 : 0) - amount) * (1 - Math.exp(-5 * dt));
}

// Stance travels linearly backwards in world space; the swing has matching
// endpoint velocities, so hooves do not stop abruptly at lift-off/touchdown.
export function hippoFootPose(cycle, leg, options = {}) {
  const { stance = 0.64, stride = 1.08, scale = 0.057, activity = 1, direction = 1, charge = 0 } = options;
  const q = ((cycle + HIPPO_PHASES[leg]) % 1 + 1) % 1;
  const f = clamp((q - stance) / (1 - stance), 0, 1);
  const swing = Math.sin(Math.PI * f) ** 2;
  return {
    dx: direction * (q - stance / 2 - smooth(f)) * stride / scale * activity,
    lift: swing * (1.57 + 0.65 * charge) * activity,
    roll: (0.29 - 0.08 * charge) * Math.sin(2 * Math.PI * f) * Math.sin(Math.PI * f) * activity,
    knee: (leg < 2 ? 1 : -1) * swing * 1.86 * activity,
    grounded: q < stance, phase: q, swingPhase: f,
  };
}

// Keep planted hoof centers fixed in world space; blend any difference
// between the planted and procedural positions away during swing.
export function hippoContactStep(nominal, plant, offset, grounded, swingPhase, dt) {
  let anchor = plant, swingOffset = offset;
  const target = nominal.clone();
  if (grounded) {
    if (dt) swingOffset = null;
    if (dt && !anchor) anchor = target.clone();
    if (anchor) target.copy(anchor);
  } else {
    if (dt && anchor) { swingOffset = anchor.clone().sub(target); anchor = null; }
    if (swingOffset) target.addScaledVector(swingOffset, 1 - smooth(swingPhase / 0.4));
  }
  return { target, plant: anchor, offset: swingOffset };
}

// Body and legs approach the target, hold for the bite, then step back.
// Position is in world units; velocity is its time derivative. The same curve
// is deterministic when the timeline is scrubbed.
export function hippoBiteApproach(u, live = false) {
  const distance = live ? 0.26 : 0.55;
  const begin = live ? 0 : -1.55, arrive = live ? 0.95 : 0.90;
  const retreat = live ? 2.40 : 2.45, done = live ? 3.50 : 3.65;
  const forward = smooth((u - begin) / (arrive - begin));
  const backward = smooth((u - retreat) / (done - retreat));
  const derivative = (t, a, b) => {
    const f = clamp((t - a) / (b - a), 0, 1);
    return 6 * f * (1 - f) / (b - a);
  };
  return {
    x: -distance * (forward - backward),
    velocity: -distance * (derivative(u, begin, arrive) - derivative(u, retreat, done)),
    travel: distance * (forward + backward),
  };
}
