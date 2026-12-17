import { test, expect } from '@playwright/test';
import {
  clearRemainingBoard,
  defineEpisode,
  demoClick,
  demoSelect,
  getGameSnapshot,
  matchPair,
  showIntroSplash,
  showOutroSplash,
  waitForGameReady,
} from '../fixtures/demoHarness';

const NARRATION = {
  intro:
    'IsoMatch scales from relaxed elementary puzzles to relentless mirror-image gauntlets across three distinct play modes.',
  sprintClear:
    'In Sprint mode, race the stopwatch to clear every pair on the board. Chain all six pairs on Grade three for a clean sweep and a shareable seed summary.',
  blitzBonus:
    'Switch to Blitz sixty seconds for arcade pressure. Clearing a full board flashes a ten-second time bonus and deals a fresh grid without breaking your streak.',
  zenMode:
    'Need a breather? Zen mode removes the countdown entirely so you can inspect shapes and match at your own pace.',
  chiralDecoys:
    'Crank difficulty up to Very Hard or Insane and IsoMatch activates mirror decoys — uniform shading and left-handed reflections that never match their twins.',
  closing:
    'Whether you want a thirty-second sprint or a chiral brain-bender, every setup is one click away. Up next, Classic monochrome mode and site-wide themes.',
} as const;

defineEpisode(
  test,
  {
    slug: '03-modes-difficulty-and-chiral',
    title: 'Episode 3 — Modes, Difficulty & Mirror Decoys',
    testTitle: 'Episode 3: Sprint completion, Blitz +10s bonus, Zen mode, and chiral decoy difficulty',
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: 'Episode 3',
      title: 'Modes, Difficulty & Mirror Decoys',
      subtitle: 'Race Sprint & Blitz 60s, unwind in Zen, and brave chiral reflections.',
      commands: ['Sprint', 'Blitz 60s', 'Very Hard'],
    });

    await page.goto(`${appUrl}?family=voxels&mode=sprint&difficulty=grade-3&seed=303&theme=mainMenu`);
    await waitForGameReady(page, 12);

    await narrator.say(page, NARRATION.intro);

    await narrator.speakDuring(page, NARRATION.sprintClear, async () => {
      await clearRemainingBoard(page, paced);
      await expect(page.locator('#modal-summary')).toBeVisible({ timeout: 5000 });
      await expect(page.locator('#summary-title')).toContainText('Board Cleared');
      await demo.capture(
        page,
        'sprint-summary',
        'Sprint completion summary showing score, clear time, 100% accuracy, and Share Board.',
      );
      if (paced) await page.waitForTimeout(700);
      await demoClick(page, page.locator('#btn-close-summary'), paced, paced ? 220 : 40);
      await expect(page.locator('#modal-summary')).toBeHidden();
    });

    await narrator.speakDuring(page, NARRATION.blitzBonus, async () => {
      await demoSelect(page, page.locator('#select-mode'), 'blitz', paced, paced ? 300 : 50);
      await waitForGameReady(page, 12);
      await clearRemainingBoard(page, paced);
      await expect(page.locator('#toast')).toContainText('+10s Bonus', { timeout: 5000 });
      await demo.capture(
        page,
        'blitz-bonus-toast',
        'Blitz 60s awards a +10s Bonus toast and immediately deals the next board.',
      );
      await page.waitForFunction(() => {
        const s = (window as any).__isoMatch?.getState?.();
        return Boolean(s && s.boardsCleared >= 1 && s.matchedPairs === 0);
      });
      await matchPair(page, paced, 0, 220);
    });

    const blitzSnap = await getGameSnapshot(page);
    expect(blitzSnap.boardsCleared).toBeGreaterThanOrEqual(1);
    expect(blitzSnap.totalPairsCleared).toBeGreaterThanOrEqual(7);

    await narrator.speakDuring(page, NARRATION.zenMode, async () => {
      await demoSelect(page, page.locator('#select-mode'), 'zen', paced, paced ? 300 : 50);
      await waitForGameReady(page, 12);
      await matchPair(page, paced, 0, 220);
      await demo.capture(
        page,
        'zen-mode',
        'Zen mode removes the countdown pressure for relaxed untimed matching.',
      );
    });

    await narrator.speakDuring(page, NARRATION.chiralDecoys, async () => {
      await demoSelect(page, page.locator('#select-difficulty'), 'very-hard', paced, paced ? 350 : 60);
      await waitForGameReady(page, 30);
      await expect(page.locator('#chiral-banner')).toBeVisible();
      const hardSnap = await getGameSnapshot(page);
      expect(hardSnap.allowChiralDecoys).toBe(true);
      await page.waitForFunction(
        () => !document.getElementById('toast')?.classList.contains('visible'),
      );
      await page.waitForTimeout(300);
      await demo.capture(
        page,
        'chiral-very-hard',
        'Very Hard difficulty enables the Mirror Decoys banner and uniform-shaded 30-tile board.',
      );
      await matchPair(page, paced, 0, 220);
    });

    await narrator.say(page, NARRATION.closing);
    await showOutroSplash(page, narrator);
  },
);
