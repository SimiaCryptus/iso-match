/**
 * Procedural Parametric SVG Figure Generator.
 *
 * Generates crisp, mathematically distinct 2D geometric glyphs (superformula
 * rosettes, hypotrochoid loops, notched astrolabes, asymmetric polygrams, and
 * nodal constellations). Each figure reports its rotational symmetry order so
 * matching twins are rotated to a genuinely non-trivial angle, and supports
 * optional chiral (mirror-image) decoys on high difficulties.
 */

const SVG_PALETTES = [
  { stroke: '#38bdf8', fill: 'rgba(56, 189, 248, 0.18)', accent: '#fbbf24' },
  { stroke: '#f472b6', fill: 'rgba(244, 114, 182, 0.18)', accent: '#34d399' },
  { stroke: '#34d399', fill: 'rgba(52, 211, 153, 0.18)', accent: '#fb7185' },
  { stroke: '#a78bfa', fill: 'rgba(167, 139, 250, 0.18)', accent: '#facc15' },
  { stroke: '#fb923c', fill: 'rgba(251, 146, 60, 0.18)', accent: '#38bdf8' },
  { stroke: '#22d3ee', fill: 'rgba(34, 211, 238, 0.18)', accent: '#f472b6' },
  { stroke: '#facc15', fill: 'rgba(250, 204, 21, 0.18)', accent: '#818cf8' },
  { stroke: '#fb7185', fill: 'rgba(251, 113, 133, 0.18)', accent: '#2dd4bf' },
];

function fmt(n) {
  return Number(n.toFixed(2));
}

/**
 * 1. Superformula rosette with optional asymmetric pointer notch
 */
function buildSuperformulaSvg({ m, n1, n2, n3, innerR, asymmetric, palette }) {
  const steps = 96;
  const pts = [];
  let maxR = 0;
  for (let i = 0; i < steps; i++) {
    const phi = (i / steps) * Math.PI * 2;
    const t1 = Math.pow(Math.abs(Math.cos((m * phi) / 4)), n2);
    const t2 = Math.pow(Math.abs(Math.sin((m * phi) / 4)), n3);
    let r = Math.pow(t1 + t2, -1 / n1);
    if (!Number.isFinite(r)) r = 1;
    // Slight harmonic asymmetry if chiral/asymmetric
    if (asymmetric) {
      r *= 1 + 0.16 * Math.cos(phi) + 0.11 * Math.sin(2 * phi);
    }
    if (r > maxR) maxR = r;
    pts.push([phi, r]);
  }
  const scale = 38 / (maxR || 1);
  const d =
    pts
      .map(([phi, r], i) => {
        const x = 50 + Math.cos(phi) * r * scale;
        const y = 50 + Math.sin(phi) * r * scale;
        return `${i === 0 ? 'M' : 'L'}${fmt(x)},${fmt(y)}`;
      })
      .join(' ') + ' Z';

  // Accent dot on one lobe to aid orientation reading
  const [phi0, r0] = pts[0];
  const ax = 50 + Math.cos(phi0) * r0 * scale * 0.65;
  const ay = 50 + Math.sin(phi0) * r0 * scale * 0.65;

  const innerMarkup =
    innerR > 0
      ? `<circle cx="50" cy="50" r="${fmt(innerR)}" fill="none" stroke="${palette.stroke}" stroke-width="2" stroke-dasharray="4 3"/>`
      : '';
  const asymMarkup = asymmetric
    ? `<circle cx="${fmt(ax)}" cy="${fmt(ay)}" r="4.2" fill="${palette.accent}"/>`
    : `<circle cx="50" cy="50" r="4" fill="${palette.accent}"/>`;

  return {
    markup: `<path d="${d}" fill="${palette.fill}" stroke="${palette.stroke}" stroke-width="2.6" stroke-linejoin="round"/>${innerMarkup}${asymMarkup}`,
    symmetryOrder: asymmetric ? 1 : m,
    chiral: asymmetric,
  };
}

/**
 * 2. Hypotrochoid / Epicycle loop
 */
function buildHypotrochoidSvg({ R, r, dParam, loops, palette }) {
  const steps = 140;
  const maxT = Math.PI * 2 * loops;
  const raw = [];
  let maxDist = 0;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * maxT;
    const x = (R - r) * Math.cos(t) + dParam * Math.cos(((R - r) / r) * t);
    const y = (R - r) * Math.sin(t) - dParam * Math.sin(((R - r) / r) * t);
    const dist = Math.hypot(x, y);
    if (dist > maxDist) maxDist = dist;
    raw.push([x, y]);
  }
  const scale = 39 / (maxDist || 1);
  const pathD =
    raw
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${fmt(50 + x * scale)},${fmt(50 + y * scale)}`)
      .join(' ') + ' Z';

  const startX = 50 + raw[0][0] * scale;
  const startY = 50 + raw[0][1] * scale;

  return {
    markup: `<path d="${pathD}" fill="${palette.fill}" stroke="${palette.stroke}" stroke-width="2.4" stroke-linejoin="round"/><circle cx="${fmt(startX)}" cy="${fmt(startY)}" r="3.8" fill="${palette.accent}"/><circle cx="50" cy="50" r="3.2" fill="${palette.stroke}"/>`,
    symmetryOrder: 1,
    chiral: false,
  };
}

/**
 * 3. Asymmetric Polygram Constellation (unique vertex radii + internal chords)
 */
function buildConstellationSvg({ radii, chordSkip, dotIdx, palette }) {
  const n = radii.length;
  const verts = radii.map((rad, i) => {
    const a = (i / n) * Math.PI * 2;
    return [50 + Math.cos(a) * rad, 50 + Math.sin(a) * rad];
  });
  const polyD =
    verts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${fmt(x)},${fmt(y)}`).join(' ') + ' Z';

  let chords = '';
  for (let i = 0; i < n; i++) {
    const j = (i + chordSkip) % n;
    chords += `<line x1="${fmt(verts[i][0])}" y1="${fmt(verts[i][1])}" x2="${fmt(verts[j][0])}" y2="${fmt(verts[j][1])}" stroke="${palette.stroke}" stroke-width="1.6" opacity="0.65"/>`;
  }

  let nodes = '';
  for (let i = 0; i < n; i++) {
    const isAccent = i === dotIdx;
    nodes += `<circle cx="${fmt(verts[i][0])}" cy="${fmt(verts[i][1])}" r="${isAccent ? 4.6 : 2.8}" fill="${isAccent ? palette.accent : palette.stroke}"/>`;
  }

  return {
    markup: `<path d="${polyD}" fill="${palette.fill}" stroke="${palette.stroke}" stroke-width="2.4" stroke-linejoin="round"/>${chords}${nodes}`,
    symmetryOrder: 1,
    chiral: true,
  };
}

/**
 * 4. Notched Astrolabe / Crescent Gear
 */
function buildAstrolabeSvg({ arcs, spokes, innerPoly, palette }) {
  let markup = '';
  // Outer segmented arcs
  for (const [startDeg, endDeg, r] of arcs) {
    const a1 = (startDeg * Math.PI) / 180;
    const a2 = (endDeg * Math.PI) / 180;
    const x1 = 50 + Math.cos(a1) * r;
    const y1 = 50 + Math.sin(a1) * r;
    const x2 = 50 + Math.cos(a2) * r;
    const y2 = 50 + Math.sin(a2) * r;
    const large = endDeg - startDeg > 180 ? 1 : 0;
    markup += `<path d="M${fmt(x1)},${fmt(y1)} A${r},${r} 0 ${large} 1 ${fmt(x2)},${fmt(y2)}" fill="none" stroke="${palette.stroke}" stroke-width="3.4" stroke-linecap="round"/>`;
  }
  // Spokes with end beads
  for (const deg of spokes) {
    const a = (deg * Math.PI) / 180;
    const x1 = 50 + Math.cos(a) * 14;
    const y1 = 50 + Math.sin(a) * 14;
    const x2 = 50 + Math.cos(a) * 35;
    const y2 = 50 + Math.sin(a) * 35;
    markup += `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="${palette.stroke}" stroke-width="2.2" stroke-linecap="round"/>`;
    markup += `<circle cx="${fmt(x2)}" cy="${fmt(y2)}" r="3.4" fill="${palette.accent}"/>`;
  }
  // Inner polygon
  if (innerPoly >= 3) {
    const pts = [];
    for (let i = 0; i < innerPoly; i++) {
      const a = (i / innerPoly) * Math.PI * 2;
      pts.push(`${fmt(50 + Math.cos(a) * 14)},${fmt(50 + Math.sin(a) * 14)}`);
    }
    markup += `<polygon points="${pts.join(' ')}" fill="${palette.fill}" stroke="${palette.stroke}" stroke-width="2.2"/>`;
  }
  return {
    markup,
    symmetryOrder: 1,
    chiral: true,
  };
}

// Curated bank of 26 visually distinct parametric SVG templates
const SVG_SPECS = [
  // Superformula rosettes
  { id: 'sf-3-sharp', type: 'sf', m: 3, n1: 0.4, n2: 1.7, n3: 1.7, innerR: 12, asymmetric: false },
  { id: 'sf-3-asym', type: 'sf', m: 3, n1: 0.7, n2: 1.4, n3: 1.4, innerR: 10, asymmetric: true },
  { id: 'sf-4-star', type: 'sf', m: 4, n1: 0.35, n2: 1.0, n3: 1.0, innerR: 14, asymmetric: false },
  { id: 'sf-5-petal', type: 'sf', m: 5, n1: 1.0, n2: 1.7, n3: 1.7, innerR: 11, asymmetric: false },
  { id: 'sf-5-asym', type: 'sf', m: 5, n1: 0.55, n2: 1.2, n3: 1.2, innerR: 0, asymmetric: true },
  { id: 'sf-6-burst', type: 'sf', m: 6, n1: 0.4, n2: 1.2, n3: 1.2, innerR: 15, asymmetric: false },
  { id: 'sf-7-crown', type: 'sf', m: 7, n1: 0.65, n2: 1.5, n3: 1.5, innerR: 12, asymmetric: true },
  { id: 'sf-4-shield', type: 'sf', m: 4, n1: 1.6, n2: 0.7, n3: 1.8, innerR: 12, asymmetric: true },

  // Hypotrochoids
  { id: 'hypo-3-2', type: 'hypo', R: 5, r: 3, dParam: 4.5, loops: 3 },
  { id: 'hypo-5-2', type: 'hypo', R: 5, r: 2, dParam: 3.4, loops: 2 },
  { id: 'hypo-7-3', type: 'hypo', R: 7, r: 3, dParam: 4.2, loops: 3 },
  { id: 'hypo-4-1', type: 'hypo', R: 4, r: 1, dParam: 2.2, loops: 1 },
  { id: 'hypo-7-2', type: 'hypo', R: 7, r: 2, dParam: 3.6, loops: 2 },
  { id: 'hypo-8-3', type: 'hypo', R: 8, r: 3, dParam: 4.4, loops: 3 },

  // Asymmetric Constellations
  { id: 'con-5-a', type: 'con', radii: [38, 22, 34, 18, 29], chordSkip: 2, dotIdx: 0 },
  { id: 'con-5-b', type: 'con', radii: [36, 36, 17, 30, 20], chordSkip: 2, dotIdx: 2 },
  { id: 'con-6-a', type: 'con', radii: [38, 19, 32, 37, 18, 26], chordSkip: 2, dotIdx: 0 },
  { id: 'con-6-b', type: 'con', radii: [36, 25, 16, 38, 28, 20], chordSkip: 3, dotIdx: 3 },
  { id: 'con-7-a', type: 'con', radii: [38, 20, 31, 22, 36, 18, 29], chordSkip: 3, dotIdx: 0 },
  { id: 'con-4-kite', type: 'con', radii: [40, 21, 31, 16], chordSkip: 2, dotIdx: 0 },

  // Notched Astrolabes
  { id: 'astro-a', type: 'astro', arcs: [[0, 210, 36], [245, 330, 36], [60, 260, 24]], spokes: [25, 145, 290], innerPoly: 3 },
  { id: 'astro-b', type: 'astro', arcs: [[15, 150, 36], [190, 340, 36], [120, 310, 23]], spokes: [80, 210, 320], innerPoly: 4 },
  { id: 'astro-c', type: 'astro', arcs: [[0, 250, 36], [290, 345, 36], [20, 170, 24]], spokes: [45, 195, 255, 315], innerPoly: 5 },
  { id: 'astro-d', type: 'astro', arcs: [[30, 130, 36], [160, 270, 36], [300, 355, 36]], spokes: [90, 220], innerPoly: 3 },
  { id: 'astro-e', type: 'astro', arcs: [[0, 190, 36], [220, 310, 36], [180, 350, 24]], spokes: [10, 110, 265], innerPoly: 6 },
  { id: 'astro-f', type: 'astro', arcs: [[20, 290, 36], [90, 240, 24]], spokes: [50, 165, 330], innerPoly: 4 },
];

function buildFromSpec(spec, palette) {
  if (spec.type === 'sf') return buildSuperformulaSvg({ ...spec, palette });
  if (spec.type === 'hypo') return buildHypotrochoidSvg({ ...spec, palette });
  if (spec.type === 'con') return buildConstellationSvg({ ...spec, palette });
  return buildAstrolabeSvg({ ...spec, palette });
}

/**
 * Generate a pair of 2D angles (in degrees) guaranteed to be well separated
 * modulo the figure's rotational symmetry period.
 */
export function randomSvgAnglePair(rng, symmetryOrder = 1) {
  const period = 360 / Math.max(1, symmetryOrder);
  const a = rng.range(0, 360);
  const minOffset = period * 0.28;
  const maxOffset = period * 0.72;
  const delta = rng.range(minOffset, maxOffset);
  const b = (a + delta) % 360;
  return [a, b];
}

/**
 * Generate `count` pairwise non-isomorphic parametric SVG figures.
 */
export function generateSvgFigures(
  rng,
  count,
  { colorMode = 'distinct', allowChiralDecoys = false } = {}
) {
  const pool = rng.shuffle(SVG_SPECS);
  const paletteOrder = rng.shuffle(SVG_PALETTES);
  const uniformPalette = rng.pick(SVG_PALETTES);

  function paletteFor(index) {
    if (colorMode === 'uniform') return uniformPalette;
    if (colorMode === 'paired') return paletteOrder[Math.floor(index / 2) % paletteOrder.length];
    return paletteOrder[index % paletteOrder.length];
  }

  const figures = [];
  let poolIdx = 0;
  while (figures.length < count && poolIdx < pool.length) {
    const spec = pool[poolIdx++];
    const palette = paletteFor(figures.length);
    const built = buildFromSpec(spec, palette);

    figures.push({
      family: 'svg',
      signature: `svg:${spec.id}:+`,
      markup: built.markup,
      symmetryOrder: built.symmetryOrder,
      mirrored: false,
      palette,
    });

    if (allowChiralDecoys && built.chiral && figures.length < count && rng.next() < 0.35) {
      figures.push({
        family: 'svg',
        signature: `svg:${spec.id}:-`,
        markup: built.markup,
        symmetryOrder: built.symmetryOrder,
        mirrored: true,
        palette,
      });
    }
  }

  return figures;
}
