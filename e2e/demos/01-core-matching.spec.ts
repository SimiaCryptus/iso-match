import { test, expect } from '@playwright/test';
import {
  clickTile,
  defineEpisode,
  demoClick,
  demoPressKey,
  getGameSnapshot,
  getMismatchPair,
  matchPair,
  showIntroSplash,
  showOutroSplash,
  waitForGameReady,
} from '../fixtures/demoHarness';

const NARRATION = {
  intro:
    'Welcome to IsoMatch — a face-up speed-matching game where every 3D sculpture is visible from the first second, rotated in plain sight.',
  matchCombo:
    'Spot two identical block clusters turned to different angles and click both tiles. Chaining quick matches builds your streak multiplier up to eight times.',
  mismatch:
    'Pick two non-matching sculptures and the tiles flash red, resetting your streak and docking twenty-five points.',
  hint:
    'If a stubborn pair hides in plain sight, press H or click Hint to glow a matching set — then clear it right off the board.',
  helpAndControls:
    'Open the help overlay anytime to review game modes, drag-to-spin inspection, and full keyboard shortcuts.',
  closing:
    'That is the core IsoMatch loop — zero hidden cards, pure spatial speed. Up next, hands-on 3D inspection and all four shape families.',
} as const;

defineEpisode(
  test,
  {
    slug: '01-core-matching',
    title: 'Episode 1 — Face-Up 3D Matching & Combos',
    testTitle: 'Episode 1: Core matching loop, combos, mismatch feedback, hints, and help',
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: 'Episode 1',
      title: 'Face-Up 3D Matching & Combos',
      subtitle: 'Spot rotated twins, chain streak multipliers, and master the HUD.',
      commands: ['Click Pair', 'H Hint', '? Help'],
    });

    await page.goto(`${appUrl}?family=voxels&mode=sprint&difficulty=grade-10&seed=4201&theme=mainMenu`);
    await waitForGameReady(page, 20);
    await expect(page.locator('#stat-pairs')).toHaveText('0/10');

    await narrator.say(page, NARRATION.intro);
    await demo.capture(
      page,
      'opening-board',
      'Opening Grade 10 Sprint board with 20 face-up, auto-tumbling 3D voxel sculptures.',
    );

    await narrator.speakDuring(page, NARRATION.matchCombo, async () => {
      await matchPair(page, paced, 0, 220);
      await matchPair(page, paced, 0, 220);
      await matchPair(page, paced, 0, 260);
    });

    const afterCombo = await getGameSnapshot(page);
    expect(afterCombo.matchedPairs).toBe(3);
    expect(afterCombo.streak).toBe(3);
    expect(afterCombo.score).toBeGreaterThan(0);
    await expect(page.locator('#stat-combo')).toHaveClass(/combo-hot/);
    await demo.capture(
      page,
      'combo-streak',
      'Three consecutive matches light up the ×3 hot combo badge and climb the score.',
    );

    await narrator.speakDuring(page, NARRATION.mismatch, async () => {
      const [badA, badB] = await getMismatchPair(page);
      await clickTile(page, badA, paced, 180);
      await clickTile(page, badB, paced, 420);
      await page.waitForFunction(
        () => document.querySelectorAll('#board .tile.is-mismatch').length === 0,
      );
    });

    const afterMiss = await getGameSnapshot(page);
    expect(afterMiss.misses).toBe(1);
    expect(afterMiss.streak).toBe(0);

    await narrator.speakDuring(page, NARRATION.hint, async () => {
      await demoClick(page, page.locator('#btn-hint'), paced, paced ? 450 : 60);
      await expect(page.locator('#board .tile.is-hint')).toHaveCount(2);
      await demo.capture(
        page,
        'hint-highlight',
        'Clicking Hint highlights a valid matching pair with a glowing outline.',
      );
      const hinted = await page.evaluate(() =>
        Array.from(document.querySelectorAll('#board .tile.is-hint')).map((el) =>
          Number((el as HTMLElement).dataset.index),
        ),
      );
      expect(hinted).toHaveLength(2);
      await clickTile(page, hinted[0], paced, 150);
      await clickTile(page, hinted[1], paced, 260);
    });

    await expect(page.locator('#stat-pairs')).toHaveText('4/10');

    await narrator.speakDuring(page, NARRATION.helpAndControls, async () => {
      await demoClick(page, page.locator('#btn-help'), paced, paced ? 450 : 60);
      await expect(page.locator('#modal-help')).toBeVisible();
      await demo.capture(
        page,
        'help-modal',
        'Help dialog summarizing drag-to-spin inspection, figure families, modes, and keyboard shortcuts.',
      );
      if (paced) await page.waitForTimeout(900);
      await demoPressKey(page, 'Escape', paced, paced ? 300 : 40);
      await expect(page.locator('#modal-help')).toBeHidden();
    });

    await narrator.say(page, NARRATION.closing);
    await showOutroSplash(page, narrator);
  },
);
