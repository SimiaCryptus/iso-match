/**
 * Core IsoMatch Game Engine (pure logic, DOM-independent for easy testing).
 *
 * Manages difficulty calibration, deterministic board generation across all
 * figure families (voxels, polyhedra, svg, mixed), match evaluation, combo
 * scoring, and Blitz/Sprint/Zen mode rules.
 */

import { createRng, randomOrientationPair, randomSpinVelocity } from './prng.js';
import { generateVoxelFigures } from './voxels.js';
import { generatePolyhedraFigures } from './polyhedra.js';
import { generateSvgFigures, randomSvgAnglePair } from './parametricSvg.js';

export const FAMILIES = Object.freeze(['voxels', 'polyhedra', 'svg', 'mixed']);
export const MODES = Object.freeze(['sprint', 'blitz', 'zen']);

export const BLITZ_START_SECONDS = 60;
export const BLITZ_CLEAR_BONUS_SECONDS = 10;

/**
 * Map canonical Cognotik difficulty IDs ('grade-3' .. 'insane') to board and
 * figure complexity parameters.
 */
export function getDifficultyConfig(diffId = 'grade-10') {
  switch (diffId) {
    case 'grade-3':
      return { pairs: 6, cols: 4, minVoxels: 4, maxVoxels: 4, colorMode: 'distinct', allowChiralDecoys: false, spinSpeed: 0.45, label: 'Grade 3' };
    case 'grade-4':
      return { pairs: 6, cols: 4, minVoxels: 4, maxVoxels: 5, colorMode: 'distinct', allowChiralDecoys: false, spinSpeed: 0.55, label: 'Grade 4' };
    case 'grade-5':
      return { pairs: 6, cols: 4, minVoxels: 4, maxVoxels: 5, colorMode: 'distinct', allowChiralDecoys: false, spinSpeed: 0.65, label: 'Grade 5' };
    case 'grade-6':
      return { pairs: 8, cols: 4, minVoxels: 5, maxVoxels: 5, colorMode: 'distinct', allowChiralDecoys: false, spinSpeed: 0.72, label: 'Grade 6' };
    case 'grade-7':
      return { pairs: 8, cols: 4, minVoxels: 5, maxVoxels: 6, colorMode: 'distinct', allowChiralDecoys: false, spinSpeed: 0.8, label: 'Grade 7' };
    case 'grade-8':
      return { pairs: 8, cols: 4, minVoxels: 5, maxVoxels: 6, colorMode: 'paired', allowChiralDecoys: false, spinSpeed: 0.88, label: 'Grade 8' };
    case 'grade-9':
      return { pairs: 10, cols: 5, minVoxels: 5, maxVoxels: 6, colorMode: 'paired', allowChiralDecoys: false, spinSpeed: 0.94, label: 'Grade 9' };
    case 'grade-10':
      return { pairs: 10, cols: 5, minVoxels: 5, maxVoxels: 7, colorMode: 'paired', allowChiralDecoys: false, spinSpeed: 1.0, label: 'Grade 10 (Normal)' };
    case 'hard':
      return { pairs: 12, cols: 6, minVoxels: 6, maxVoxels: 7, colorMode: 'uniform', allowChiralDecoys: false, spinSpeed: 1.15, label: 'Hard' };
    case 'very-hard':
      return { pairs: 15, cols: 6, minVoxels: 6, maxVoxels: 8, colorMode: 'uniform', allowChiralDecoys: true, spinSpeed: 1.3, label: 'Very Hard' };
    case 'insane':
      return { pairs: 18, cols: 6, minVoxels: 7, maxVoxels: 8, colorMode: 'uniform', allowChiralDecoys: true, spinSpeed: 1.45, label: 'Insane' };
    default:
      return { pairs: 10, cols: 5, minVoxels: 5, maxVoxels: 7, colorMode: 'paired', allowChiralDecoys: false, spinSpeed: 1.0, label: 'Grade 10 (Normal)' };
  }
}

/**
 * Generate a complete board of `2 * pairs` tiles.
 * Every figure appears exactly twice with distinct orientations.
 */
export function generateBoard({
  family = 'voxels',
  diffId = 'grade-10',
  seed = Date.now(),
  classic = false,
} = {}) {
  const cfg = getDifficultyConfig(diffId);
  const colorMode = classic ? 'uniform' : cfg.colorMode;
  const rng = createRng(seed);
  const count = cfg.pairs;

  let figures = [];
  if (family === 'voxels') {
    figures = generateVoxelFigures(rng, count, {
      minSize: cfg.minVoxels,
      maxSize: cfg.maxVoxels,
      colorMode,
      allowChiralDecoys: cfg.allowChiralDecoys,
    });
  } else if (family === 'polyhedra') {
    figures = generatePolyhedraFigures(rng, count, {
      colorMode,
    });
  } else if (family === 'svg') {
    figures = generateSvgFigures(rng, count, {
      colorMode,
      allowChiralDecoys: cfg.allowChiralDecoys,
    });
  } else {
    // Mixed: balanced split across all 3 families
    const nVox = Math.ceil(count / 3);
    const nPoly = Math.ceil((count - nVox) / 2);
    const nSvg = count - nVox - nPoly;
    figures = [
      ...generateVoxelFigures(rng, nVox, {
        minSize: cfg.minVoxels,
        maxSize: cfg.maxVoxels,
        colorMode,
        allowChiralDecoys: cfg.allowChiralDecoys,
      }),
      ...generatePolyhedraFigures(rng, nPoly, {
        colorMode,
      }),
      ...generateSvgFigures(rng, nSvg, {
        colorMode,
        allowChiralDecoys: cfg.allowChiralDecoys,
      }),
    ];
  }

  // Create two tiles per figure with distinct orientations
  const tiles = [];
  for (let pairId = 0; pairId < figures.length; pairId++) {
    const fig = figures[pairId];
    if (fig.family === 'svg') {
      const [angA, angB] = randomSvgAnglePair(rng, fig.symmetryOrder);
      const speedA = (rng.next() < 0.5 ? -1 : 1) * rng.range(10, 22) * cfg.spinSpeed;
      const speedB = (rng.next() < 0.5 ? -1 : 1) * rng.range(10, 22) * cfg.spinSpeed;
      tiles.push({
        id: pairId * 2,
        pairId,
        figure: fig,
        angle: angA,
        angleVel: speedA,
        matched: false,
      });
      tiles.push({
        id: pairId * 2 + 1,
        pairId,
        figure: fig,
        angle: angB,
        angleVel: speedB,
        matched: false,
      });
    } else {
      const [rotA, rotB] = randomOrientationPair(rng);
      tiles.push({
        id: pairId * 2,
        pairId,
        figure: fig,
        rot: rotA,
        vel: randomSpinVelocity(rng, cfg.spinSpeed),
        matched: false,
      });
      tiles.push({
        id: pairId * 2 + 1,
        pairId,
        figure: fig,
        rot: rotB,
        vel: randomSpinVelocity(rng, cfg.spinSpeed),
        matched: false,
      });
    }
  }

  const shuffled = rng.shuffle(tiles);
  return {
    tiles: shuffled,
    pairCount: figures.length,
    cols: cfg.cols,
    config: cfg,
    seed,
  };
}

/**
 * Create a mutable game session controller.
 */
export function createGameSession({
  family = 'voxels',
  mode = 'sprint',
  diffId = 'grade-10',
  seed = null,
  classic = false,
} = {}) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1e9);
  const board = generateBoard({ family, diffId, seed: actualSeed, classic });

  const state = {
    family,
    mode,
    diffId,
    classic,
    seed: actualSeed,
    cols: board.cols,
    config: board.config,
    tiles: board.tiles,
    pairCount: board.pairCount,
    matchedPairs: 0,
    totalPairsCleared: 0,
    boardsCleared: 0,
    selectedIndex: null,
    attempts: 0,
    misses: 0,
    streak: 0,
    maxStreak: 0,
    score: 0,
    hintsUsed: 0,
    elapsedMs: 0,
    remainingMs: mode === 'blitz' ? BLITZ_START_SECONDS * 1000 : 0,
    started: false,
    finished: false,
    paused: false,
    lastMatchTimeMs: 0,
  };

  function selectTile(index) {
    if (state.finished || state.paused) return { action: 'ignored' };
    const tile = state.tiles[index];
    if (!tile || tile.matched) return { action: 'ignored' };

    if (!state.started) {
      state.started = true;
    }

    // Clicking the already selected tile deselects it
    if (state.selectedIndex === index) {
      state.selectedIndex = null;
      return { action: 'deselect', index };
    }

    // First tile of a pair
    if (state.selectedIndex === null) {
      state.selectedIndex = index;
      return { action: 'select', index };
    }

    // Second tile — evaluate isomorphism match!
    const firstIdx = state.selectedIndex;
    const firstTile = state.tiles[firstIdx];
    state.selectedIndex = null;
    state.attempts++;

    if (firstTile.pairId === tile.pairId && firstTile.id !== tile.id) {
      firstTile.matched = true;
      tile.matched = true;
      state.matchedPairs++;
      state.totalPairsCleared++;
      state.streak++;
      if (state.streak > state.maxStreak) state.maxStreak = state.streak;

      // Speed bonus if matched within 3.5s of previous match
      const deltaMs = state.lastMatchTimeMs > 0 ? state.elapsedMs - state.lastMatchTimeMs : 2500;
      state.lastMatchTimeMs = state.elapsedMs;
      const speedBonus = deltaMs < 3500 ? Math.round(((3500 - deltaMs) / 3500) * 60) : 0;
      const multiplier = Math.min(8, state.streak);
      const points = (100 + speedBonus) * multiplier;
      state.score += points;

      const boardCleared = state.matchedPairs >= state.pairCount;
      if (boardCleared) {
        state.boardsCleared++;
        if (state.mode === 'blitz') {
          state.remainingMs += BLITZ_CLEAR_BONUS_SECONDS * 1000;
          state.score += 300;
        } else {
          // Sprint / Zen finishes on board clear
          state.finished = true;
        }
      }

      return {
        action: 'match',
        indices: [firstIdx, index],
        points,
        streak: state.streak,
        boardCleared,
        finished: state.finished,
      };
    }

    // Mismatch
    state.misses++;
    state.streak = 0;
    state.score = Math.max(0, state.score - 25);
    return {
      action: 'mismatch',
      indices: [firstIdx, index],
    };
  }

  /**
   * Load the next board in Blitz mode while preserving score, streak, and timer.
   */
  function nextBlitzBoard() {
    const nextSeed = (state.seed + 104729 * (state.boardsCleared + 1)) >>> 0;
    const nextBoard = generateBoard({
      family: state.family,
      diffId: state.diffId,
      seed: nextSeed,
      classic: state.classic,
    });
    state.tiles = nextBoard.tiles;
    state.pairCount = nextBoard.pairCount;
    state.cols = nextBoard.cols;
    state.matchedPairs = 0;
    state.selectedIndex = null;
    return state.tiles;
  }

  /**
   * Find an unmatched pair for a hint.
   */
  function getHintPair() {
    if (state.finished || state.paused) return null;
    const byPair = new Map();
    for (let i = 0; i < state.tiles.length; i++) {
      const t = state.tiles[i];
      if (t.matched) continue;
      if (byPair.has(t.pairId)) {
        state.hintsUsed++;
        state.streak = 0;
        return [byPair.get(t.pairId), i];
      }
      byPair.set(t.pairId, i);
    }
    return null;
  }

  function tick(dtMs) {
    if (!state.started || state.finished || state.paused) return { timeUp: false };
    state.elapsedMs += dtMs;
    if (state.mode === 'blitz') {
      state.remainingMs = Math.max(0, state.remainingMs - dtMs);
      if (state.remainingMs <= 0) {
        state.finished = true;
        return { timeUp: true };
      }
    }
    return { timeUp: false };
  }

  function getAccuracy() {
    if (state.attempts === 0) return 100;
    return Math.round(((state.attempts - state.misses) / state.attempts) * 100);
  }

  return {
    state,
    selectTile,
    nextBlitzBoard,
    getHintPair,
    tick,
    getAccuracy,
  };
}
