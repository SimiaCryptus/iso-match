import { test, expect } from '@playwright/test';
import {
  applyGameTheme,
  defineEpisode,
  demoClick,
  demoPressKey,
  getGameSnapshot,
  matchPair,
  showIntroSplash,
  showOutroSplash,
  waitForGameReady,
} from '../fixtures/demoHarness';

const NARRATION = {
  intro:
    'Beyond speed modes and shape families, IsoMatch includes a purist Classic mode, live perceptual themes, and full keyboard accessibility.',
  classicMode:
    'Toggle Classic mode with the C key to strip away color hints and freeze auto-spin — turning every board into a pure monochrome mental-rotation test.',
  themesLight:
    'IsoMatch syncs with the site-wide theme palette. Switch to the bright New Game light theme and every 3D canvas immediately re-renders for crisp daylight contrast.',
  themesSynthAndJungle:
    'Jump to Synthwave for glowing arcade energy, or Jungle Biome for deep emerald calm — all powered by perceptual color tokens.',
  audioAndKeyboard:
    'Toggle procedural audio with the sound button, navigate tiles with arrow keys, or deal a fresh board anytime by pressing N.',
  closing:
    'That wraps our tour of IsoMatch — zero installs, shareable seeds, and endless 3D spatial puzzles right in your browser.',
} as const;

defineEpisode(
  test,
  {
    slug: '04-classic-themes-and-audio',
    title: 'Episode 4 — Classic Mode, Themes & Keyboard Flow',
    testTitle: 'Episode 4: Classic monochrome mode, live Cognotik themes, audio toggle, and keyboard shortcuts',
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: 'Episode 4',
      title: 'Classic Mode, Themes & Audio',
      subtitle: 'Monochrome spatial purism, live perceptual palettes, and keyboard control.',
      commands: ['C Classic', 'Themes', 'N New Board'],
    });

    await page.goto(`${appUrl}?family=voxels&mode=sprint&difficulty=grade-8&seed=9042&theme=mainMenu`);
    await waitForGameReady(page, 16);

    await narrator.say(page, NARRATION.intro);

    await narrator.speakDuring(page, NARRATION.classicMode, async () => {
      await demoClick(page, page.locator('#btn-classic'), paced, paced ? 350 : 60);
      await waitForGameReady(page, 16);
      await expect(page.locator('#btn-classic')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#btn-spin')).toHaveAttribute('aria-pressed', 'false');
      const snap = await getGameSnapshot(page);
      expect(snap.classic).toBe(true);
      await demo.capture(
        page,
        'classic-monochrome',
        'Classic mode removes color cues and pauses spin for pure monochrome mental rotation.',
      );
      await matchPair(page, paced, 0, 240);
      // Exit classic mode & restore spin for colorful theme showcase
      await demoClick(page, page.locator('#btn-classic'), paced, paced ? 220 : 40);
      await waitForGameReady(page, 16);
      await demoClick(page, page.locator('#btn-spin'), paced, paced ? 220 : 40);
    });

    await narrator.speakDuring(page, NARRATION.themesLight, async () => {
      await applyGameTheme(page, 'newGame');
      if (paced) await page.waitForTimeout(500);
      await demo.capture(
        page,
        'theme-newgame-light',
        'New Game light theme with high-contrast daylight canvas rendering.',
      );
      await matchPair(page, paced, 0, 220);
    });

    await narrator.speakDuring(page, NARRATION.themesSynthAndJungle, async () => {
      await applyGameTheme(page, 'synthwave');
      if (paced) await page.waitForTimeout(700);
      await demo.capture(
        page,
        'theme-synthwave',
        'Synthwave theme with vibrant neon accents and dark stage backdrop.',
      );
      await applyGameTheme(page, 'jungleBiome');
      if (paced) await page.waitForTimeout(700);
      await demo.capture(
        page,
        'theme-jungle-biome',
        'Jungle Biome theme re-coloring both UI chrome and 3D lighting.',
      );
    });

    await narrator.speakDuring(page, NARRATION.audioAndKeyboard, async () => {
      await applyGameTheme(page, 'mainMenu');
      await demoClick(page, page.locator('#btn-sound'), paced, paced ? 260 : 40);
      await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'false');
      await demoClick(page, page.locator('#btn-sound'), paced, paced ? 220 : 40);
      await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');

      await demoPressKey(page, 'ArrowRight', paced, paced ? 200 : 30);
      await demoPressKey(page, 'ArrowDown', paced, paced ? 200 : 30);
      await demoPressKey(page, 'n', paced, paced ? 300 : 50);
      await waitForGameReady(page, 16);
      await expect(page.locator('#stat-pairs')).toHaveText('0/8');
    });

    await narrator.say(page, NARRATION.closing);
    await showOutroSplash(page, narrator);
  },
);
