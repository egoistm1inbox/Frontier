// Collision.js — 2D (top-down) capsule-vs-circle solver for root segments vs the vehicle.
// Roots are horizontal-ish tubes: each spine segment becomes a capsule (segment + radius)
// in the XZ plane. The car is two circles (front/rear axle). Pure functions, no three.js
// scene access — mirrors the future C++ CollisionComponent.

import { SNAP_RADIUS } from './RootField.js';

// Resolve car circles against collider capsules.
// car: { circles: [{x,z,r}], vx, vz }  (velocity mutated on impact)
// Returns impact events: { nx, nz, strength, snappedRoot|null }
export function resolveCollisions(car, colliders, events) {
  events.length = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (const c of car.circles) {
      for (const seg of colliders) {
        // Closest point on segment to circle center
        const dx = seg.x2 - seg.x1, dz = seg.z2 - seg.z1;
        const len2 = dx * dx + dz * dz || 1e-6;
        let t = ((c.x - seg.x1) * dx + (c.z - seg.z1) * dz) / len2;
        t = Math.max(0, Math.min(1, t));
        const px = seg.x1 + dx * t, pz = seg.z1 + dz * t;
        let nx = c.x - px, nz = c.z - pz;
        const dist = Math.hypot(nx, nz);
        const minDist = c.r + seg.r;
        if (dist >= minDist || dist < 1e-5) continue;
        nx /= dist; nz /= dist;
        const penetration = minDist - dist;

        // Approach speed along the contact normal
        const vn = car.vx * nx + car.vz * nz;
        const approach = -vn; // > 0 when moving into the root

        if (seg.trample) {
          // Ground root under the wheels: thin ones snap, but NOTHING pushes the car.
          if (approach > 2.2 && seg.strand) {
            seg.strand.snap();
            events.push({ nx, nz, strength: approach * 0.15, snappedRoot: seg.root });
          }
          continue;
        }

        if (seg.thin && approach > 2.2 && seg.strand) {
          // Thin strand snaps off its parent instead of blocking the car.
          seg.strand.snap();
          events.push({ nx, nz, strength: approach * 0.25, snappedRoot: seg.root });
          continue;
        }

        // Push the whole car out (both circles share the body translation)
        car.x += nx * penetration;
        car.z += nz * penetration;
        c.x += nx * penetration;
        c.z += nz * penetration;

        if (vn < 0) {
          // Kill inward velocity, keep tangential slide (weave along the root)
          car.vx -= vn * nx;
          car.vz -= vn * nz;
          if (approach > 3.0) events.push({ nx, nz, strength: approach, snappedRoot: null });
        }
      }
    }
    // Recompute circle centers from the corrected car position for pass 2
    car.syncCircles();
  }
  return events;
}

export { SNAP_RADIUS };
