/**
 * 3D Voxel Cluster (Polycube) Generator & Exact SO(3) Isomorphism Checker.
 *
 * Uses all 24 proper rotations of the cube (octahedral rotation group) to
 * compute exact canonical signatures. This guarantees:
 *   1. No two distinct pairs on a board are accidentally congruent under 3D rotation.
 *   2. Mirror-image (chiral) clusters can be either excluded (standard modes)
 *      or intentionally introduced as high-difficulty chiral decoys.
 */

// All 24 proper 3x3 rotation matrices of the cube (det = +1)
function buildCubeRotations() {
  const mats = [];
  const perms = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];
  const signs = [-1, 1];
  for (const [p0, p1, p2] of perms) {
    for (const s0 of signs) {
      for (const s1 of signs) {
        for (const s2 of signs) {
          const m = [
            [0, 0, 0],
            [0, 0, 0],
            [0, 0, 0],
          ];
          m[0][p0] = s0;
          m[1][p1] = s1;
          m[2][p2] = s2;
          const det =
            m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
            m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
            m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
          if (det === 1) {
            mats.push(m);
          }
        }
      }
    }
  }
  return mats;
}

export const CUBE_ROTATIONS = buildCubeRotations(); // length 24

function applyRot(cells, m) {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  const out = new Array(cells.length);
  for (let i = 0; i < cells.length; i++) {
    const [x, y, z] = cells[i];
    const nx = m[0][0] * x + m[0][1] * y + m[0][2] * z;
    const ny = m[1][0] * x + m[1][1] * y + m[1][2] * z;
    const nz = m[2][0] * x + m[2][1] * y + m[2][2] * z;
    if (nx < minX) minX = nx;
    if (ny < minY) minY = ny;
    if (nz < minZ) minZ = nz;
    out[i] = [nx, ny, nz];
  }
  for (let i = 0; i < out.length; i++) {
    out[i][0] -= minX;
    out[i][1] -= minY;
    out[i][2] -= minZ;
  }
  out.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  return out;
}

function serializeCells(cells) {
  let s = '';
  for (let i = 0; i < cells.length; i++) {
    if (i > 0) s += ';';
    s += `${cells[i][0]},${cells[i][1]},${cells[i][2]}`;
  }
  return s;
}

/**
 * Exact canonical signature under the 24 proper 3D rotations (SO(3)).
 * Two voxel clusters are rotationally isomorphic iff their canonical signatures match.
 */
export function canonicalVoxelSignature(cells) {
  let best = null;
  for (let r = 0; r < CUBE_ROTATIONS.length; r++) {
    const sig = serializeCells(applyRot(cells, CUBE_ROTATIONS[r]));
    if (best === null || sig < best) best = sig;
  }
  return best;
}

/**
 * Mirror a voxel cluster across the X plane.
 */
export function mirrorVoxelCells(cells) {
  return cells.map(([x, y, z]) => [-x, y, z]);
}

/**
 * Canonical signature under O(3) (rotations + reflections).
 * Used to detect chiral pairs (mirror twins) and avoid them on lower difficulties.
 */
export function achiralVoxelSignature(cells) {
  const s1 = canonicalVoxelSignature(cells);
  const s2 = canonicalVoxelSignature(mirrorVoxelCells(cells));
  return s1 < s2 ? s1 : s2;
}

/**
 * Returns true if the cluster is chiral (distinct from its mirror image under 3D rotation).
 */
export function isChiralVoxelCluster(cells) {
  return canonicalVoxelSignature(cells) !== canonicalVoxelSignature(mirrorVoxelCells(cells));
}

const NEIGHBORS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/**
 * Generate a connected 3D voxel cluster of `size` cubes with genuine 3D extent
 * (at least 2 units along all 3 axes when size >= 5, for rich Shepard-Metzler shapes).
 */
function growCluster(rng, size, maxSpan = 4) {
  const occupied = new Set(['0,0,0']);
  const cells = [[0, 0, 0]];

  // Prefer growing along a snake/branching path so shapes are distinct and readable
  let guard = 0;
  while (cells.length < size && guard < 200) {
    guard++;
    // Bias toward picking recent cells (creates readable arms & elbows rather than dense blobs)
    const anchorIdx =
      rng.next() < 0.72
        ? cells.length - 1
        : Math.floor(rng.next() * cells.length);
    const [ax, ay, az] = cells[anchorIdx];
    const [dx, dy, dz] = rng.pick(NEIGHBORS);
    const nx = ax + dx;
    const ny = ay + dy;
    const nz = az + dz;
    const key = `${nx},${ny},${nz}`;
    if (occupied.has(key)) continue;

    // Check bounding box span so cluster stays compact in viewport
    let minX = nx, maxX = nx, minY = ny, maxY = ny, minZ = nz, maxZ = nz;
    for (const [cx, cy, cz] of cells) {
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
      if (cz < minZ) minZ = cz;
      if (cz > maxZ) maxZ = cz;
    }
    if (maxX - minX >= maxSpan || maxY - minY >= maxSpan || maxZ - minZ >= maxSpan) {
      continue;
    }

    // Avoid overly dense 2x2x2 clumps by limiting adjacent occupied neighbors to <= 2
    let adj = 0;
    for (const [ox, oy, oz] of NEIGHBORS) {
      if (occupied.has(`${nx + ox},${ny + oy},${nz + oz}`)) adj++;
    }
    if (adj > 2 && rng.next() < 0.85) continue;

    occupied.add(key);
    cells.push([nx, ny, nz]);
  }

  return cells;
}

function has3DExtent(cells) {
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (const [x, y, z] of cells) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return maxX > minX && maxY > minY && maxZ > minZ;
}

/**
 * Center a voxel cluster around (0, 0, 0) for clean 3D rotation.
 */
function centerCells(cells) {
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (const [x, y, z] of cells) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;
  const span = Math.max(maxX - minX + 1, maxY - minY + 1, maxZ - minZ + 1);
  return {
    centered: cells.map(([x, y, z]) => [x - cx, y - cy, z - cz]),
    span,
  };
}

// Vibrant, perceptually balanced accent hues for voxel clusters
const VOXEL_PALETTES = [
  { hue: 210, sat: 72, light: 60 }, // cobalt
  { hue: 35, sat: 84, light: 60 },  // amber
  { hue: 155, sat: 66, light: 54 }, // emerald
  { hue: 338, sat: 76, light: 62 }, // rose
  { hue: 268, sat: 72, light: 66 }, // violet
  { hue: 186, sat: 74, light: 56 }, // cyan
  { hue: 14, sat: 82, light: 60 },  // coral
  { hue: 88, sat: 64, light: 56 },  // lime
];

/**
 * Generate `count` pairwise non-isomorphic voxel cluster figures.
 *
 * @param {object} rng - Seeded PRNG from createRng()
 * @param {number} count - Number of unique figures (pairs) to generate
 * @param {object} opts
 * @param {number} [opts.minSize=5] - Minimum cubes per cluster
 * @param {number} [opts.maxSize=7] - Maximum cubes per cluster
 * @param {'distinct'|'paired'|'uniform'} [opts.colorMode='distinct']
 * @param {boolean} [opts.allowChiralDecoys=false] - If true, deliberately injects some chiral mirror pairs as separate non-matching figures
 */
export function generateVoxelFigures(
  rng,
  count,
  { minSize = 5, maxSize = 7, colorMode = 'distinct', allowChiralDecoys = false } = {}
) {
  const figures = [];
  const usedRotSigs = new Set();
  const usedAchiralSigs = new Set();
  const paletteOrder = rng.shuffle(VOXEL_PALETTES);
  const uniformPalette = rng.pick(VOXEL_PALETTES);

  function paletteFor(index) {
    if (colorMode === 'uniform') return uniformPalette;
    if (colorMode === 'paired') return paletteOrder[Math.floor(index / 2) % paletteOrder.length];
    return paletteOrder[index % paletteOrder.length];
  }

  let attempts = 0;
  while (figures.length < count && attempts < count * 80) {
    attempts++;
    const size = rng.int(minSize, maxSize);
    const raw = growCluster(rng, size, size >= 7 ? 4 : 4);
    if (raw.length < minSize) continue;
    if (size >= 5 && !has3DExtent(raw)) continue;

    const rotSig = canonicalVoxelSignature(raw);
    const achiralSig = achiralVoxelSignature(raw);

    if (usedRotSigs.has(rotSig)) continue;
    if (!allowChiralDecoys && usedAchiralSigs.has(achiralSig)) continue;

    usedRotSigs.add(rotSig);
    usedAchiralSigs.add(achiralSig);

    const { centered, span } = centerCells(raw);
    const pal = paletteFor(figures.length);

    figures.push({
      family: 'voxels',
      signature: rotSig,
      cells: raw,
      centered,
      span,
      palette: pal,
      chiral: isChiralVoxelCluster(raw),
    });

    // On high difficulty, occasionally add the mirror twin as a distinct non-matching decoy!
    if (
      allowChiralDecoys &&
      figures.length < count &&
      isChiralVoxelCluster(raw) &&
      rng.next() < 0.35
    ) {
      const mirrored = mirrorVoxelCells(raw);
      const mirrorSig = canonicalVoxelSignature(mirrored);
      if (!usedRotSigs.has(mirrorSig)) {
        usedRotSigs.add(mirrorSig);
        const { centered: mCentered, span: mSpan } = centerCells(mirrored);
        figures.push({
          family: 'voxels',
          signature: mirrorSig,
          cells: mirrored,
          centered: mCentered,
          span: mSpan,
          palette: pal, // same palette so only true 3D geometry distinguishes them!
          chiral: true,
        });
      }
    }
  }

  return figures;
}
