import path from 'node:path';
import type { Page } from '@playwright/test';
import {
  createDemoHarness,
  demoClick,
  demoClickCanvas,
  demoClickPoint,
  demoDragCanvas,
  demoHoverPoint,
  demoPressKey,
  demoSelect,
  demoSetRange,
  demoType,
  installDemoCursor,
  type EpisodeContext,
} from '@cognotik/e2e-demo-kit';

export {
  demoClick,
  demoClickCanvas,
  demoClickPoint,
  demoDragCanvas,
  demoHoverPoint,
  demoPressKey,
  demoSelect,
  demoSetRange,
  demoType,
  installDemoCursor,
  type EpisodeContext,
};

const E2E_ROOT = path.resolve(import.meta.dirname, '..');
const REPO_ROOT = path.resolve(E2E_ROOT, '..');

export const harness = createDemoHarness({
  projectName: 'IsoMatch',
  brandLabel: 'IsoMatch · 3D Spatial Matching',
  repoRoot: REPO_ROOT,
  repoUrl: 'https://games.cognotik.com/games/iso-match/',
  installCmd: 'python3 -m http.server 8766',
  tokensCssPath: path.join(REPO_ROOT, 'tokens.css'),
  defaultTheme: 'mainMenu',
});

export const {
  DEMO_ROOT,
  SERIES_DIR,
  setupEpisode,
  defineEpisode,
  showIntroSplash,
  showOutroSplash,
  buildSeriesIndex,
} = harness;

/* ---------------- IsoMatch-specific helpers ---------------- */

export interface IsoMatchSnapshot {
  family: string;
  mode: string;
  diffId: string;
  classic: boolean;
  seed: number;
  pairCount: number;
  matchedPairs: number;
  totalPairsCleared: number;
  boardsCleared: number;
  score: number;
  streak: number;
  maxStreak: number;
  misses: number;
  finished: boolean;
  allowChiralDecoys: boolean;
}

/**
 * Wait until IsoMatch has booted, built its board DOM, and rendered at least
 * two animation frames.
 */
export async function waitForGameReady(page: Page, expectedTiles?: number): Promise<void> {
  await page.waitForFunction(() => {
    const api = (window as any).__isoMatch;
    const state = api?.getState?.();
    return Boolean(state && Array.isArray(state.tiles) && state.tiles.length > 0);
  });
  await page.waitForSelector('#board .tile');
  if (expectedTiles !== undefined) {
    await page.waitForFunction(
      (n) => document.querySelectorAll('#board .tile').length === n,
      expectedTiles,
    );
  }
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

/** Read a compact snapshot of the live IsoMatch session state. */
export async function getGameSnapshot(page: Page): Promise<IsoMatchSnapshot> {
  return page.evaluate(() => {
    const s = (window as any).__isoMatch?.getState?.();
    if (!s) throw new Error('IsoMatch session not initialized');
    return {
      family: s.family,
      mode: s.mode,
      diffId: s.diffId,
      classic: Boolean(s.classic),
      seed: s.seed,
      pairCount: s.pairCount,
      matchedPairs: s.matchedPairs,
      totalPairsCleared: s.totalPairsCleared,
      boardsCleared: s.boardsCleared,
      score: s.score,
      streak: s.streak,
      maxStreak: s.maxStreak,
      misses: s.misses,
      finished: Boolean(s.finished),
      allowChiralDecoys: Boolean(s.config?.allowChiralDecoys),
    };
  });
}

/** Return all currently unmatched [indexA, indexB] tile index pairs. */
export async function getUnmatchedPairs(page: Page): Promise<Array<[number, number]>> {
  return page.evaluate(() => {
    const pairs = (window as any).__isoMatch?.getUnmatchedPairs?.() ?? [];
    return pairs as Array<[number, number]>;
  });
}

/** Return two unmatched tile indices that are guaranteed NOT to match. */
export async function getMismatchPair(page: Page): Promise<[number, number]> {
  const pairs = await getUnmatchedPairs(page);
  if (pairs.length < 2) {
    throw new Error('Need at least 2 unmatched pairs to construct a mismatch');
  }
  return [pairs[0][0], pairs[1][0]];
}

/** Click a specific board tile by its 0-based index with visible cursor glide. */
export async function clickTile(
  page: Page,
  index: number,
  paced: boolean,
  postPauseMs = 180,
): Promise<void> {
  const tile = page.locator(`#board .tile[data-index="${index}"]`);
  const box = await tile.boundingBox();
  if (!box) throw new Error(`Tile ${index} is not visible`);
  await demoClickPoint(page, box.x + box.width / 2, box.y + box.height / 2, paced, {
    postPauseMs: paced ? postPauseMs : 0,
  });
}

/** Match an unmatched pair by rank (0 = first unmatched pair) and wait for clear. */
export async function matchPair(
  page: Page,
  paced: boolean,
  pairOffset = 0,
  postPauseMs = 240,
): Promise<[number, number]> {
  const pairs = await getUnmatchedPairs(page);
  if (pairs.length === 0) throw new Error('No unmatched pairs remaining');
  const pair = pairs[Math.min(pairOffset, pairs.length - 1)];
  await clickTile(page, pair[0], paced, 150);
  await clickTile(page, pair[1], paced, postPauseMs);
  await page.waitForFunction(
    ([a, b]) => {
      const elA = document.querySelector(`#board .tile[data-index="${a}"]`);
      const elB = document.querySelector(`#board .tile[data-index="${b}"]`);
      return Boolean(elA?.classList.contains('is-matched') && elB?.classList.contains('is-matched'));
    },
    pair,
  );
  return pair;
}

/** Clear every remaining unmatched pair on the active board. */
export async function clearRemainingBoard(page: Page, paced: boolean): Promise<void> {
  const pairs = await getUnmatchedPairs(page);
  for (let i = 0; i < pairs.length; i++) {
    const [a, b] = pairs[i];
    await clickTile(page, a, paced, 90);
    await clickTile(page, b, paced, 120);
  }
}

/**
 * Drag across a tile to demonstrate interactive 3D / SVG rotation inspection.
 * Moves smoothly past the 7px drag threshold without triggering selection.
 */
export async function inspectTileByDrag(
  page: Page,
  index: number,
  paced: boolean,
  fromNorm: [number, number] = [0.22, 0.52],
  toNorm: [number, number] = [0.84, 0.34],
): Promise<void> {
  const selector = `#board .tile[data-index="${index}"]`;
  await demoDragCanvas(page, selector, fromNorm, toNorm, paced, {
    steps: paced ? 22 : 6,
    stepDelayMs: paced ? 24 : 5,
    postPauseMs: paced ? 280 : 40,
  });
}

/** Switch IsoMatch's active Cognotik theme via its synced theme controller. */
export async function applyGameTheme(page: Page, themeId: string): Promise<void> {
  await page.evaluate((id) => {
    (window as any).__isoMatch?.setTheme?.(id);
  }, themeId);
  await page.waitForFunction(
    (id) => document.documentElement.getAttribute('data-theme') === id,
    themeId,
  );
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}
