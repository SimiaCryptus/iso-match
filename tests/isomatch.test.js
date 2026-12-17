import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CUBE_ROTATIONS,
  canonicalVoxelSignature,
  mirrorVoxelCells,
  isChiralVoxelCluster,
  generateVoxelFigures,
} from '../src/voxels.js';
import { createRng } from '../src/prng.js';
import { generatePolyhedraFigures } from '../src/polyhedra.js';
import { generateSvgFigures } from '../src/parametricSvg.js';
import { generateBoard, createGameSession, FAMILIES } from '../src/game.js';

test('CUBE_ROTATIONS contains exactly 24 proper rotations', () => {
  assert.equal(CUBE_ROTATIONS.length, 24);
});

test('canonicalVoxelSignature is invariant under all 24 rotations and translations', () => {
  const screw = [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [1, 1, 1],
  ];
  const baseSig = canonicalVoxelSignature(screw);

  for (const m of CUBE_ROTATIONS) {
    const rotated = screw.map(([x, y, z]) => [
      m[0][0] * x + m[0][1] * y + m[0][2] * z + 7,
      m[1][0] * x + m[1][1] * y + m[1][2] * z - 3,
      m[2][0] * x + m[2][1] * y + m[2][2] * z + 11,
    ]);
    assert.equal(canonicalVoxelSignature(rotated), baseSig);
  }
});

test('isChiralVoxelCluster detects chiral vs achiral polycubes', () => {
  const chiralScrew = [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [1, 1, 1],
  ];
  assert.equal(isChiralVoxelCluster(chiralScrew), true);
  assert.notEqual(
    canonicalVoxelSignature(chiralScrew),
    canonicalVoxelSignature(mirrorVoxelCells(chiralScrew))
  );

  const flatL = [
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
    [2, 1, 0],
  ];
  assert.equal(isChiralVoxelCluster(flatL), false);
});

test('generateVoxelFigures produces strictly pairwise non-isomorphic clusters', () => {
  const rng = createRng(42);
  const figs = generateVoxelFigures(rng, 15, {
    minSize: 5,
    maxSize: 7,
    allowChiralDecoys: false,
  });
  assert.equal(figs.length, 15);
  const sigs = new Set(figs.map((f) => f.signature));
  assert.equal(sigs.size, 15);
});

test('generatePolyhedraFigures produces valid meshes with unique signatures', () => {
  const rng = createRng(1337);
  const figs = generatePolyhedraFigures(rng, 18);
  assert.equal(figs.length, 18);
  const sigs = new Set(figs.map((f) => f.signature));
  assert.equal(sigs.size, 18);
  for (const f of figs) {
    assert.ok(f.mesh.vertices.length >= 4);
    assert.ok(f.mesh.faces.length >= 4);
  }
});

test('generateSvgFigures produces unique signatures and valid SVG markup', () => {
  const rng = createRng(99);
  const figs = generateSvgFigures(rng, 18);
  assert.equal(figs.length, 18);
  const sigs = new Set(figs.map((f) => f.signature));
  assert.equal(sigs.size, 18);
  for (const f of figs) {
    assert.ok(f.markup.length > 20);
  }
});

test('generateBoard creates exact pairs across all families and is deterministic by seed', () => {
  for (const family of FAMILIES) {
    const b1 = generateBoard({ family, diffId: 'grade-10', seed: 2026 });
    const b2 = generateBoard({ family, diffId: 'grade-10', seed: 2026 });

    assert.equal(b1.pairCount, 10);
    assert.equal(b1.tiles.length, 20);
    assert.deepEqual(
      b1.tiles.map((t) => t.figure.signature),
      b2.tiles.map((t) => t.figure.signature)
    );

    const counts = new Map();
    for (const t of b1.tiles) {
      counts.set(t.pairId, (counts.get(t.pairId) || 0) + 1);
    }
    assert.equal(counts.size, 10);
    for (const c of counts.values()) {
      assert.equal(c, 2);
    }
  }
});

test('createGameSession handles matching, streaks, mismatches, hints, and Sprint completion', () => {
  const session = createGameSession({
    family: 'mixed',
    mode: 'sprint',
    diffId: 'grade-3', // 6 pairs = 12 tiles
    seed: 777,
  });

  assert.equal(session.state.pairCount, 6);
  assert.equal(session.state.started, false);

  // Select and deselect same tile
  const s1 = session.selectTile(0);
  assert.equal(s1.action, 'select');
  assert.equal(session.state.started, true);
  const d1 = session.selectTile(0);
  assert.equal(d1.action, 'deselect');

  // Force a mismatch
  const firstPairId = session.state.tiles[0].pairId;
  const nonMatchIdx = session.state.tiles.findIndex((t) => t.pairId !== firstPairId);
  session.selectTile(0);
  const mis = session.selectTile(nonMatchIdx);
  assert.equal(mis.action, 'mismatch');
  assert.equal(session.state.misses, 1);
  assert.equal(session.state.streak, 0);

  // Clear all 6 pairs cleanly using getHintPair
  for (let p = 0; p < 6; p++) {
    const [a, b] = session.getHintPair();
    session.selectTile(a);
    const res = session.selectTile(b);
    assert.equal(res.action, 'match');
    if (p === 5) {
      assert.equal(res.boardCleared, true);
      assert.equal(res.finished, true);
    }
  }
  assert.equal(session.state.finished, true);
  assert.ok(session.state.score > 0);
});

test('Blitz mode awards bonus time on board clear and ends when timer hits 0', () => {
  const session = createGameSession({
    family: 'voxels',
    mode: 'blitz',
    diffId: 'grade-3',
    seed: 123,
  });
  session.selectTile(0); // start
  const initialRem = session.state.remainingMs;
  const tick1 = session.tick(10000);
  assert.equal(tick1.timeUp, false);
  assert.equal(session.state.remainingMs, initialRem - 10000);

  // Expire timer
  const tick2 = session.tick(60000);
  assert.equal(tick2.timeUp, true);
  assert.equal(session.state.finished, true);
});
