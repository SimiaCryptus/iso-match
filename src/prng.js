/**
 * Seeded deterministic PRNG (Mulberry32) and 3D rotation utilities.
 */

export function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return seed >>> 0;
  }
  const str = String(seed ?? 'iso-match');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(seed) {
  let state = hashSeed(seed) || 0x9e3779b9;
  function next() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    int(min, max) {
      return min + Math.floor(next() * (max - min + 1));
    },
    range(min, max) {
      return min + next() * (max - min);
    },
    pick(arr) {
      return arr[Math.floor(next() * arr.length)];
    },
    shuffle(arr) {
      const copy = arr.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
  };
}

/**
 * Generate a pair of 3D orientation Euler angles (rx, ry, rz) that are guaranteed
 * to be well-separated in 3D orientation space so matching twins never appear
 * trivially aligned.
 */
export function randomOrientationPair(rng) {
  const a = {
    rx: rng.range(-0.9, 0.9),
    ry: rng.range(0, Math.PI * 2),
    rz: rng.range(-0.5, 0.5),
  };
  // Offset by a large, unmistakable rotation
  const dy = rng.range(1.1, Math.PI * 2 - 1.1);
  const dx = (rng.next() < 0.5 ? -1 : 1) * rng.range(0.55, 1.15);
  const dz = (rng.next() < 0.5 ? -1 : 1) * rng.range(0.35, 0.9);
  const b = {
    rx: a.rx + dx,
    ry: a.ry + dy,
    rz: a.rz + dz,
  };
  return [a, b];
}

/**
 * Generate a random 3D tumble angular velocity vector.
 */
export function randomSpinVelocity(rng, speed = 1) {
  const dirY = rng.next() < 0.5 ? -1 : 1;
  const dirX = rng.next() < 0.5 ? -1 : 1;
  return {
    vx: dirX * rng.range(0.14, 0.28) * speed,
    vy: dirY * rng.range(0.28, 0.52) * speed,
    vz: (rng.next() - 0.5) * 0.14 * speed,
  };
}
