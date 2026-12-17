import { test, expect } from '@playwright/test';
import {
  clickTile,
  defineEpisode,
  demoClick,
  demoSelect,
  getGameSnapshot,
  getUnmatchedPairs,
  inspectTileByDrag,
  matchPair,
  showIntroSplash,
  showOutroSplash,
  waitForGameReady,
} from '../fixtures/demoHarness';

const NARRATION = {
  intro:
    'Every 3D tile in IsoMatch renders live in real time — and you are never stuck guessing from a single awkward angle.',
  dragInspect:
    'Pause auto-spin with the Spin toggle, then click and drag right on any sculpture to turn it freely in your hands before locking in the match.',
  crystals:
    'Switch the figure family to Crystals for sharp, faceted polyhedra with crisp directional shading. Dragging any gem lets you inspect its faces from every side.',
  geometric:
    'Geometric mode deals flat parametric vector medallions that spin smoothly in two dimensions, training fast rotational symmetry spotting.',
  mixed:
    'Want everything at once? Mixed mode blends 3D blocks, faceted crystals, and geometric emblems onto a single lively board.',
  closing:
    'Four visual worlds, one unified matching engine. Next, we put a stopwatch on it with Sprint, Blitz, Zen, and mirror-image decoys.',
} as const;

defineEpisode(
  test,
  {
    slug: '02-3d-inspection-and-families',
    title: 'Episode 2 — 3D Inspection & Four Shape Families',
    testTitle: 'Episode 2: Pause auto-spin, drag-to-inspect tiles, and cycle all four figure families',
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: 'Episode 2',
      title: '3D Inspection & Shape Families',
      subtitle: 'Grab and spin any sculpture, then explore Blocks, Crystals, Geometric, and Mixed.',
      commands: ['R Spin', 'Drag Tile', '4 Families'],
    });

    await page.goto(`${appUrl}?family=voxels&mode=sprint&difficulty=grade-8&seed=7712&theme=mainMenu`);
    await waitForGameReady(page, 16);

    await narrator.say(page, NARRATION.intro);

    await narrator.speakDuring(page, NARRATION.dragInspect, async () => {
      await demoClick(page, page.locator('#btn-spin'), paced, paced ? 300 : 40);
      await expect(page.locator('#btn-spin')).toHaveAttribute('aria-pressed', 'false');

      const [pairA, pairB] = (await getUnmatchedPairs(page))[0];
      await inspectTileByDrag(page, pairA, paced, [0.22, 0.55], [0.85, 0.30]);
      await inspectTileByDrag(page, pairA, paced, [0.82, 0.35], [0.25, 0.72]);
      await demo.capture(
        page,
        'drag-inspect-voxels',
        'Auto-spin paused to manually grab and rotate a 3D voxel cluster in place.',
      );

      await clickTile(page, pairA, paced, 150);
      await clickTile(page, pairB, paced, 240);
      // Re-enable auto-spin so upcoming families tumble gracefully
      await demoClick(page, page.locator('#btn-spin'), paced, paced ? 240 : 40);
      await expect(page.locator('#btn-spin')).toHaveAttribute('aria-pressed', 'true');
    });

    await narrator.speakDuring(page, NARRATION.crystals, async () => {
      await demoSelect(page, page.locator('#select-family'), 'polyhedra', paced, paced ? 350 : 60);
      await waitForGameReady(page, 16);
      const snap = await getGameSnapshot(page);
      expect(snap.family).toBe('polyhedra');

      const [cA, cB] = (await getUnmatchedPairs(page))[0];
      await inspectTileByDrag(page, cA, paced, [0.2, 0.5], [0.82, 0.42]);
      await demo.capture(
        page,
        'crystals-family',
        'Faceted Crystals mode featuring rotating 3D polyhedra with directional lighting.',
      );
      await clickTile(page, cA, paced, 140);
      await clickTile(page, cB, paced, 220);
    });

    await narrator.speakDuring(page, NARRATION.geometric, async () => {
      await demoSelect(page, page.locator('#select-family'), 'svg', paced, paced ? 350 : 60);
      await waitForGameReady(page, 16);
      const snap = await getGameSnapshot(page);
      expect(snap.family).toBe('svg');
      await demo.capture(
        page,
        'geometric-family',
        'Geometric mode with crisp parametric SVG medallions spinning in 2D.',
      );
      await matchPair(page, paced, 0, 220);
    });

    await narrator.speakDuring(page, NARRATION.mixed, async () => {
      await demoSelect(page, page.locator('#select-family'), 'mixed', paced, paced ? 350 : 60);
      await waitForGameReady(page, 16);
      const snap = await getGameSnapshot(page);
      expect(snap.family).toBe('mixed');
      await demo.capture(
        page,
        'mixed-family',
        'Mixed mode combining 3D Blocks, Faceted Crystals, and Geometric shapes on one grid.',
      );
      await matchPair(page, paced, 0, 180);
      await matchPair(page, paced, 0, 220);
    });

    await narrator.say(page, NARRATION.closing);
    await showOutroSplash(page, narrator);
  },
);
