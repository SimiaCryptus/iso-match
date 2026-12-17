/**
 * Lightweight 3D Software Renderer (Canvas 2D) for Voxel Clusters & Polyhedra,
 * plus Parametric SVG tile rendering.
 *
 * Designed for crisp, high-DPI, 60fps rendering of 12–36 simultaneous rotating
 * 3D sculptures with zero external dependencies.
 */

// Six cube face definitions: [normal, 4 CCW vertices around unit cube centered at 0]
const CUBE_FACES = [
  { n: [1, 0, 0], v: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
  { n: [-1, 0, 0], v: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
  { n: [0, 1, 0], v: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
  { n: [0, -1, 0], v: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
  { n: [0, 0, 1], v: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
  { n: [0, 0, -1], v: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
];

/**
 * Build an optimized exterior face mesh from a voxel cluster (culling internal
 * shared faces between adjacent cubes). Cached on the figure object.
 */
export function getVoxelMesh(figure) {
  if (figure._mesh) return figure._mesh;
  const occupied = new Set(figure.cells.map(([x, y, z]) => `${x},${y},${z}`));
  const vertices = [];
  const faces = [];
  const invScale = 1.65 / Math.max(2.2, figure.span);

  for (let i = 0; i < figure.cells.length; i++) {
    const [gx, gy, gz] = figure.cells[i];
    const [cx, cy, cz] = figure.centered[i];
    for (const f of CUBE_FACES) {
      const [nx, ny, nz] = f.n;
      if (occupied.has(`${gx + nx},${gy + ny},${gz + nz}`)) continue;
      const base = vertices.length;
      for (const [vx, vy, vz] of f.v) {
        vertices.push([
          (cx + vx) * invScale,
          (cy + vy) * invScale,
          (cz + vz) * invScale,
        ]);
      }
      faces.push({
        indices: [base, base + 1, base + 2, base + 3],
        normal: f.n,
        accent: 0,
      });
    }
  }
  figure._mesh = { vertices, faces };
  return figure._mesh;
}

/**
 * Compute 3x3 rotation matrix from Euler angles (rx, ry, rz).
 */
function rotationMatrix(rx, ry, rz) {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);

  // R = Rz * Ry * Rx
  return [
    cy * cz, cz * sx * sy - cx * sz, cx * cz * sy + sx * sz,
    cy * sz, cx * cz + sx * sy * sz, cx * sy * sz - cz * sx,
    -sy,     cy * sx,                cx * cy,
  ];
}

// Key light and rim light directions (normalized)
const LIGHT_KEY = [0.42, 0.68, 0.60];
const LIGHT_RIM = [-0.55, -0.35, 0.75];

/**
 * Render a 3D figure (voxel cluster or polyhedron) onto a Canvas 2D context.
 */
export function render3DFigure(ctx, width, height, figure, rot, isLightTheme = false) {
  ctx.clearRect(0, 0, width, height);

  const mesh = figure.family === 'voxels' ? getVoxelMesh(figure) : figure.mesh;
  const m = rotationMatrix(rot.rx, rot.ry, rot.rz);
  const verts = mesh.vertices;
  const nVerts = verts.length;

  const tVerts = new Array(nVerts);
  const proj = new Array(nVerts);
  const fov = 3.4;
  const scale = Math.min(width, height) * 0.37;
  const halfW = width * 0.5;
  const halfH = height * 0.5;

  for (let i = 0; i < nVerts; i++) {
    const [x, y, z] = verts[i];
    const tx = m[0] * x + m[1] * y + m[2] * z;
    const ty = m[3] * x + m[4] * y + m[5] * z;
    const tz = m[6] * x + m[7] * y + m[8] * z;
    tVerts[i] = [tx, ty, tz];
    const persp = fov / (fov - tz);
    proj[i] = [halfW + tx * scale * persp, halfH - ty * scale * persp];
  }

  const drawList = [];
  const faces = mesh.faces;

  for (let i = 0; i < faces.length; i++) {
    const face = faces[i];
    const idx = face.indices;
    const p0 = proj[idx[0]];
    const p1 = proj[idx[1]];
    const p2 = proj[idx[2]];

    // 2D backface culling (canvas Y points down, so CCW front face has negative signed area)
    const cross2D = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
    if (cross2D >= 0) continue;

    // Transformed normal for lighting
    let nx, ny, nz;
    if (face.normal) {
      const [fx, fy, fz] = face.normal;
      nx = m[0] * fx + m[1] * fy + m[2] * fz;
      ny = m[3] * fx + m[4] * fy + m[5] * fz;
      nz = m[6] * fx + m[7] * fy + m[8] * fz;
    } else {
      const v0 = tVerts[idx[0]];
      const v1 = tVerts[idx[1]];
      const v2 = tVerts[idx[2]];
      const ax = v1[0] - v0[0], ay = v1[1] - v0[1], az = v1[2] - v0[2];
      const bx = v2[0] - v0[0], by = v2[1] - v0[1], bz = v2[2] - v0[2];
      nx = ay * bz - az * by;
      ny = az * bx - ax * bz;
      nz = ax * by - ay * bx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
    }

    // Average Z for painter's sort
    let avgZ = 0;
    for (let k = 0; k < idx.length; k++) {
      avgZ += tVerts[idx[k]][2];
    }
    avgZ /= idx.length;

    drawList.push({ face, avgZ, nx, ny, nz });
  }

  // Sort back-to-front
  drawList.sort((a, b) => a.avgZ - b.avgZ);

  const pal = figure.palette;
  const edgeStroke = isLightTheme ? 'rgba(15, 23, 42, 0.32)' : 'rgba(255, 255, 255, 0.24)';

  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1, Math.min(width, height) * 0.0085);

  for (let i = 0; i < drawList.length; i++) {
    const { face, nx, ny, nz } = drawList[i];
    const idx = face.indices;

    const keyDot = Math.max(0, nx * LIGHT_KEY[0] + ny * LIGHT_KEY[1] + nz * LIGHT_KEY[2]);
    const rimDot = Math.max(0, nx * LIGHT_RIM[0] + ny * LIGHT_RIM[1] + nz * LIGHT_RIM[2]);
    const spec = Math.pow(Math.max(0, nz * 0.8 + keyDot * 0.2), 6) * 14;

    const hue = face.accent && pal.accentHue !== undefined ? pal.accentHue : pal.hue;
    const sat = pal.sat;
    const baseL = isLightTheme ? pal.light - 6 : pal.light;
    const light = Math.max(22, Math.min(88, baseL - 18 + keyDot * 32 + rimDot * 8 + spec));

    ctx.beginPath();
    const first = proj[idx[0]];
    ctx.moveTo(first[0], first[1]);
    for (let k = 1; k < idx.length; k++) {
      const pt = proj[idx[k]];
      ctx.lineTo(pt[0], pt[1]);
    }
    ctx.closePath();

    ctx.fillStyle = `hsl(${hue}, ${sat}%, ${light.toFixed(1)}%)`;
    ctx.fill();
    ctx.strokeStyle = edgeStroke;
    ctx.stroke();
  }
}

/**
 * Create an inline SVG element for a parametric SVG tile.
 */
export function createSvgTileElement(figure, angleDeg) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('class', 'tile-svg');
  svg.setAttribute('aria-hidden', 'true');

  const g = document.createElementNS(ns, 'g');
  g.setAttribute('class', 'tile-svg-group');
  g.innerHTML = figure.markup;
  applySvgTransform(g, angleDeg, figure.mirrored);
  svg.appendChild(g);
  return { svg, group: g };
}

export function applySvgTransform(groupEl, angleDeg, mirrored = false) {
  const mirrorStr = mirrored ? ' translate(50 50) scale(-1 1) translate(-50 -50)' : '';
  groupEl.setAttribute('transform', `rotate(${angleDeg.toFixed(2)} 50 50)${mirrorStr}`);
}
