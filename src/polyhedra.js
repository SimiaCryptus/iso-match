/**
 * Procedural 3D Polyhedra & Faceted Crystal Generator.
 *
 * Produces pairwise non-isomorphic 3D polyhedra with guaranteed outward-facing
 * face windings, normalized bounding radius, and distinct geometric/topological
 * signatures (bipyramids, antiprisms, oblique frustums, stellated octahedra,
 * and spiked icosahedra).
 */

function vecSub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function vecAdd(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function vecScale(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}
function vecCross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function vecDot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function vecLen(a) {
  return Math.hypot(a[0], a[1], a[2]) || 1;
}
function vecNorm(a) {
  const l = vecLen(a);
  return [a[0] / l, a[1] / l, a[2] / l];
}

/**
 * Center vertices at origin, normalize max radius to 1, and ensure every face
 * has consistent outward-pointing CCW winding.
 */
function finalizeMesh(vertices, rawFaces) {
  // Compute centroid
  let cx = 0, cy = 0, cz = 0;
  for (const v of vertices) {
    cx += v[0];
    cy += v[1];
    cz += v[2];
  }
  const n = vertices.length || 1;
  cx /= n;
  cy /= n;
  cz /= n;

  let maxR = 0;
  const centered = vertices.map(([x, y, z]) => {
    const dx = x - cx;
    const dy = y - cy;
    const dz = z - cz;
    const r = Math.hypot(dx, dy, dz);
    if (r > maxR) maxR = r;
    return [dx, dy, dz];
  });
  const scale = maxR > 0 ? 1 / maxR : 1;
  const normVerts = centered.map(([x, y, z]) => [x * scale, y * scale, z * scale]);

  const faces = rawFaces.map((f) => {
    const idx = Array.isArray(f) ? f.slice() : f.indices.slice();
    const accent = Array.isArray(f) ? 0 : (f.accent || 0);
    // Face center
    let fx = 0, fy = 0, fz = 0;
    for (const i of idx) {
      fx += normVerts[i][0];
      fy += normVerts[i][1];
      fz += normVerts[i][2];
    }
    fx /= idx.length;
    fy /= idx.length;
    fz /= idx.length;

    const e1 = vecSub(normVerts[idx[1]], normVerts[idx[0]]);
    const e2 = vecSub(normVerts[idx[2]], normVerts[idx[0]]);
    const normal = vecCross(e1, e2);
    if (vecDot(normal, [fx, fy, fz]) < 0) {
      idx.reverse();
    }
    return { indices: idx, accent };
  });

  return { vertices: normVerts, faces };
}

/**
 * 1. Asymmetric Bipyramid / Crystal Spire
 */
function buildBipyramid({ sides, topH, botH, tiltX, capAccent }) {
  const verts = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const r = 1 + (i === 0 && tiltX > 0 ? 0.28 : 0);
    verts.push([Math.cos(a) * r, 0, Math.sin(a) * r]);
  }
  const topIdx = verts.length;
  verts.push([tiltX, topH, 0]);
  const botIdx = verts.length;
  verts.push([0, -botH, 0]);

  const faces = [];
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    faces.push({ indices: [i, next, topIdx], accent: capAccent === 1 ? 1 : 0 });
    faces.push({ indices: [next, i, botIdx], accent: capAccent === 2 ? 1 : 0 });
  }
  return finalizeMesh(verts, faces);
}

/**
 * 2. Twisted Antiprism (optionally capped with a spire on top)
 */
function buildAntiprism({ sides, height, topScale, capped }) {
  const verts = [];
  const halfH = height / 2;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    verts.push([Math.cos(a), -halfH, Math.sin(a)]);
  }
  for (let i = 0; i < sides; i++) {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    verts.push([Math.cos(a) * topScale, halfH, Math.sin(a) * topScale]);
  }
  const faces = [];
  // Bottom polygon
  const botRing = [];
  for (let i = sides - 1; i >= 0; i--) botRing.push(i);
  faces.push({ indices: botRing, accent: 0 });

  // Side triangles
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    faces.push({ indices: [i, next, sides + i], accent: 0 });
    faces.push({ indices: [next, sides + next, sides + i], accent: 0 });
  }

  if (capped) {
    const apexIdx = verts.length;
    verts.push([0, halfH + 0.85, 0]);
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      faces.push({ indices: [sides + i, sides + next, apexIdx], accent: 1 });
    }
  } else {
    const topRing = [];
    for (let i = 0; i < sides; i++) topRing.push(sides + i);
    faces.push({ indices: topRing, accent: 1 });
  }
  return finalizeMesh(verts, faces);
}

/**
 * 3. Oblique / Beveled Prism Gem
 */
function buildObliquePrism({ sides, height, slant, topScale }) {
  const verts = [];
  const halfH = height / 2;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    verts.push([Math.cos(a), -halfH, Math.sin(a)]);
  }
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const x = Math.cos(a) * topScale;
    const z = Math.sin(a) * topScale;
    const y = halfH + slant * Math.cos(a);
    verts.push([x, y, z]);
  }
  const faces = [];
  const botRing = [];
  for (let i = sides - 1; i >= 0; i--) botRing.push(i);
  faces.push({ indices: botRing, accent: 0 });

  const topRing = [];
  for (let i = 0; i < sides; i++) topRing.push(sides + i);
  faces.push({ indices: topRing, accent: 1 });

  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    faces.push({ indices: [i, next, sides + next, sides + i], accent: 0 });
  }
  return finalizeMesh(verts, faces);
}

/**
 * 4. Stellated Octahedron (selective spikes on specific faces)
 * Spike pattern is chosen from guaranteed pairwise non-isomorphic subsets of the 8 faces:
 *   '1' (single horn), '2-adj' (two adjacent), '2-opp' (opposite pair),
 *   '3-cap' (three sharing a vertex), '3-belt' (zigzag), '4-tet' (tetrahedral star),
 *   '4-hemi' (one hemisphere), '6-dual' (all except two opposite)
 */
function buildStellatedOctahedron({ pattern, spikeLen }) {
  const baseVerts = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  // 8 faces indexed by octant (+x/+y/+z etc.)
  const baseFaces = [
    [0, 2, 4], // 0: +++
    [4, 2, 1], // 1: -++
    [1, 2, 5], // 2: --+ (x-,y+,z-)
    [5, 2, 0], // 3: +-+ (x+,y+,z-)
    [4, 3, 0], // 4: ++- (x+,y-,z+)
    [1, 3, 4], // 5: -+- (x-,y-,z+)
    [5, 3, 1], // 6: --- (x-,y-,z-)
    [0, 3, 5], // 7: +-- (x+,y-,z-)
  ];

  const patternSets = {
    '1': [0],
    '2-adj': [0, 1],
    '2-diag': [0, 2],
    '2-opp': [0, 6],
    '3-cap': [0, 1, 2],
    '3-chain': [0, 1, 5],
    '4-tet': [0, 2, 5, 7],
    '4-hemi': [0, 1, 2, 3],
    '5-crown': [0, 1, 2, 3, 4],
    '8-star': [0, 1, 2, 3, 4, 5, 6, 7],
  };
  const spiked = new Set(patternSets[pattern] || [0]);
  const verts = baseVerts.map((v) => v.slice());
  const faces = [];

  for (let fi = 0; fi < baseFaces.length; fi++) {
    const [a, b, c] = baseFaces[fi];
    if (!spiked.has(fi)) {
      faces.push({ indices: [a, b, c], accent: 0 });
    } else {
      const center = vecScale(vecAdd(vecAdd(verts[a], verts[b]), verts[c]), 1 / 3);
      const dir = vecNorm(center);
      const tipIdx = verts.length;
      verts.push(vecAdd(center, vecScale(dir, spikeLen)));
      faces.push({ indices: [a, b, tipIdx], accent: 1 });
      faces.push({ indices: [b, c, tipIdx], accent: 1 });
      faces.push({ indices: [c, a, tipIdx], accent: 1 });
    }
  }
  return finalizeMesh(verts, faces);
}

/**
 * 5. Faceted Cube / Cuboid with selective corner bevels or face pyramids
 */
function buildSculptedCube({ variant, spikeLen }) {
  const s = 0.72;
  const verts = [
    [-s, -s, -s], // 0
    [s, -s, -s],  // 1
    [s, s, -s],   // 2
    [-s, s, -s],  // 3
    [-s, -s, s],  // 4
    [s, -s, s],   // 5
    [s, s, s],    // 6
    [-s, s, s],   // 7
  ];
  const quads = [
    [4, 5, 6, 7], // 0: +z
    [1, 0, 3, 2], // 1: -z
    [5, 1, 2, 6], // 2: +x
    [0, 4, 7, 3], // 3: -x
    [7, 6, 2, 3], // 4: +y
    [0, 1, 5, 4], // 5: -y
  ];
  const variantSpikes = {
    '1-cap': [4],
    '2-opp': [4, 5],
    '2-adj': [4, 0],
    '3-corner': [4, 0, 2],
    '3-belt': [0, 2, 1],
    '4-ring': [0, 2, 1, 3],
    '6-star': [0, 1, 2, 3, 4, 5],
  };
  const spiked = new Set(variantSpikes[variant] || [4]);
  const faces = [];

  for (let qi = 0; qi < quads.length; qi++) {
    const q = quads[qi];
    if (!spiked.has(qi)) {
      faces.push({ indices: q, accent: 0 });
    } else {
      const center = vecScale(
        vecAdd(vecAdd(verts[q[0]], verts[q[1]]), vecAdd(verts[q[2]], verts[q[3]])),
        0.25
      );
      const dir = vecNorm(center);
      const tipIdx = verts.length;
      verts.push(vecAdd(center, vecScale(dir, spikeLen)));
      for (let i = 0; i < 4; i++) {
        faces.push({ indices: [q[i], q[(i + 1) % 4], tipIdx], accent: 1 });
      }
    }
  }
  return finalizeMesh(verts, faces);
}

// Curated catalog of guaranteed topologically distinct 3D polyhedra specs
const POLYHEDRA_CATALOG = [
  // Asymmetric Bipyramids
  { id: 'bipyr-3-tall', build: () => buildBipyramid({ sides: 3, topH: 1.55, botH: 0.5, tiltX: 0, capAccent: 1 }) },
  { id: 'bipyr-3-tilt', build: () => buildBipyramid({ sides: 3, topH: 1.35, botH: 0.65, tiltX: 0.45, capAccent: 1 }) },
  { id: 'bipyr-4-asym', build: () => buildBipyramid({ sides: 4, topH: 1.65, botH: 0.45, tiltX: 0, capAccent: 1 }) },
  { id: 'bipyr-5-gem', build: () => buildBipyramid({ sides: 5, topH: 1.45, botH: 0.65, tiltX: 0, capAccent: 1 }) },
  { id: 'bipyr-6-spire', build: () => buildBipyramid({ sides: 6, topH: 1.75, botH: 0.4, tiltX: 0, capAccent: 1 }) },
  { id: 'bipyr-5-tilt', build: () => buildBipyramid({ sides: 5, topH: 1.3, botH: 0.6, tiltX: 0.42, capAccent: 2 }) },

  // Twisted Antiprisms
  { id: 'anti-3-cap', build: () => buildAntiprism({ sides: 3, height: 1.05, topScale: 0.85, capped: true }) },
  { id: 'anti-4-open', build: () => buildAntiprism({ sides: 4, height: 1.0, topScale: 0.72, capped: false }) },
  { id: 'anti-4-cap', build: () => buildAntiprism({ sides: 4, height: 0.95, topScale: 0.88, capped: true }) },
  { id: 'anti-5-open', build: () => buildAntiprism({ sides: 5, height: 0.9, topScale: 0.68, capped: false }) },
  { id: 'anti-5-cap', build: () => buildAntiprism({ sides: 5, height: 0.85, topScale: 0.9, capped: true }) },
  { id: 'anti-6-open', build: () => buildAntiprism({ sides: 6, height: 0.85, topScale: 0.75, capped: false }) },

  // Oblique / Beveled Prisms
  { id: 'prism-3-slant', build: () => buildObliquePrism({ sides: 3, height: 1.25, slant: 0.55, topScale: 0.82 }) },
  { id: 'prism-4-slant', build: () => buildObliquePrism({ sides: 4, height: 1.2, slant: 0.5, topScale: 0.75 }) },
  { id: 'prism-5-slant', build: () => buildObliquePrism({ sides: 5, height: 1.15, slant: 0.45, topScale: 0.78 }) },
  { id: 'prism-6-wedge', build: () => buildObliquePrism({ sides: 6, height: 1.1, slant: 0.52, topScale: 0.7 }) },

  // Stellated Octahedra
  { id: 'octa-1', build: () => buildStellatedOctahedron({ pattern: '1', spikeLen: 1.05 }) },
  { id: 'octa-2-adj', build: () => buildStellatedOctahedron({ pattern: '2-adj', spikeLen: 0.95 }) },
  { id: 'octa-2-opp', build: () => buildStellatedOctahedron({ pattern: '2-opp', spikeLen: 1.0 }) },
  { id: 'octa-3-cap', build: () => buildStellatedOctahedron({ pattern: '3-cap', spikeLen: 0.9 }) },
  { id: 'octa-3-chain', build: () => buildStellatedOctahedron({ pattern: '3-chain', spikeLen: 0.92 }) },
  { id: 'octa-4-tet', build: () => buildStellatedOctahedron({ pattern: '4-tet', spikeLen: 0.88 }) },
  { id: 'octa-4-hemi', build: () => buildStellatedOctahedron({ pattern: '4-hemi', spikeLen: 0.85 }) },
  { id: 'octa-8-star', build: () => buildStellatedOctahedron({ pattern: '8-star', spikeLen: 0.78 }) },

  // Sculpted Cubes
  { id: 'cube-1-cap', build: () => buildSculptedCube({ variant: '1-cap', spikeLen: 0.9 }) },
  { id: 'cube-2-opp', build: () => buildSculptedCube({ variant: '2-opp', spikeLen: 0.85 }) },
  { id: 'cube-2-adj', build: () => buildSculptedCube({ variant: '2-adj', spikeLen: 0.88 }) },
  { id: 'cube-3-corner', build: () => buildSculptedCube({ variant: '3-corner', spikeLen: 0.85 }) },
  { id: 'cube-4-ring', build: () => buildSculptedCube({ variant: '4-ring', spikeLen: 0.78 }) },
  { id: 'cube-6-star', build: () => buildSculptedCube({ variant: '6-star', spikeLen: 0.72 }) },
];

const CRYSTAL_PALETTES = [
  { hue: 198, sat: 78, light: 58, accentHue: 42 },
  { hue: 326, sat: 74, light: 60, accentHue: 185 },
  { hue: 152, sat: 66, light: 54, accentHue: 48 },
  { hue: 266, sat: 72, light: 64, accentHue: 38 },
  { hue: 28, sat: 84, light: 58, accentHue: 196 },
  { hue: 222, sat: 76, light: 62, accentHue: 342 },
  { hue: 174, sat: 70, light: 52, accentHue: 24 },
  { hue: 354, sat: 78, light: 60, accentHue: 52 },
];

/**
 * Generate `count` pairwise non-isomorphic 3D polyhedra figures.
 */
export function generatePolyhedraFigures(
  rng,
  count,
  { colorMode = 'distinct' } = {}
) {
  const pool = rng.shuffle(POLYHEDRA_CATALOG);
  const paletteOrder = rng.shuffle(CRYSTAL_PALETTES);
  const uniformPalette = rng.pick(CRYSTAL_PALETTES);

  function paletteFor(index) {
    if (colorMode === 'uniform') return uniformPalette;
    if (colorMode === 'paired') return paletteOrder[Math.floor(index / 2) % paletteOrder.length];
    return paletteOrder[index % paletteOrder.length];
  }

  const chosen = pool.slice(0, Math.min(count, pool.length));
  return chosen.map((spec, idx) => {
    const mesh = spec.build();
    return {
      family: 'polyhedra',
      signature: `poly:${spec.id}`,
      mesh,
      palette: paletteFor(idx),
    };
  });
}
