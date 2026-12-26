import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  DEFAULT_CALIBRATION_TIERS,
  DemoNarrator,
  DemoReport,
  DemoTimeline,
  SKILL_PROFILES,
  buildPlaytestConfigUrl,
  createSeededRng,
  createStagnationWatchdog,
  getDifficultyMeta,
  installDemoCursor,
  startStaticServer,
  summarizePlaytestTrials,
  writePlaytestArtifacts,
  type PlaytestConfigSnapshot,
  type PlaytestLiveMetrics,
  type PlaytestTrialRecord,
  type SkillProfileName,
  type TrialOutcome,
} from "@cognotik/e2e-demo-kit";
import {
  DEMO_ROOT,
  harness,
  showIntroSplash,
  showOutroSplash,
} from "../fixtures/demoHarness.ts";

const PLAYTEST_DIR = path.join(DEMO_ROOT, "playtest");
const TRIALS_PER_TIER = Math.max(
  1,
  Number.parseInt(process.env.PLAYTEST_TRIALS ?? "3", 10) || 3,
);
const TIERS = (process.env.PLAYTEST_TIERS ?? DEFAULT_CALIBRATION_TIERS.join(","))
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const MAX_TRIAL_MS = Math.max(
  6_000,
  Number.parseInt(process.env.PLAYTEST_MAX_TRIAL_MS ?? "14000", 10) || 14_000,
);

const NARRATION = {
  intro:
    "Welcome to the IsoMatch difficulty calibration report. A fair Playwright player matches rotated 3D polycube shapes using only visible voxel geometry and 3D rotational invariance, with human scanning latency and occasional chiral or visual slips.",
  grade3:
    "At Grade 3, six distinct-color 4-voxel pairs rotate gently so young learners can build 3D mental rotation confidence.",
  normal:
    "At Grade 10 Normal, ten paired-color 5-to-7-voxel shapes require distinguishing geometry beyond color cues.",
  insane:
    "At Insane difficulty, eighteen uniform-color 7-to-8-voxel shapes with mirror-image chiral decoys and brisk spin demand sharp spatial verification.",
  outro:
    "All trial statistics, difficulty curves, and clickable configuration links are captured in the companion HTML report.",
} as const;

interface VisibleTile {
  index: number;
  matched: boolean;
  selected: boolean;
  family: string;
  colorIndex: number;
  voxels: Array<[number, number, number]> | null;
  kind: string | null;
}

interface IsoMatchVisibleState {
  family: string;
  mode: string;
  cols: number;
  pairCount: number;
  selectedIndex: number | null;
  tiles: VisibleTile[];
}

// Generate the 24 proper 3D cube rotations (det = +1, no mirror reflection)
const PROPER_ROTATIONS: Array<(v: [number, number, number]) => [number, number, number]> = (() => {
  const perms: Array<[number, number, number, number]> = [
    [0, 1, 2, 1],
    [1, 2, 0, 1],
    [2, 0, 1, 1],
    [0, 2, 1, -1],
    [2, 1, 0, -1],
    [1, 0, 2, -1],
  ];
  const fns: Array<(v: [number, number, number]) => [number, number, number]> = [];
  for (const [p0, p1, p2, parity] of perms) {
    for (const s0 of [-1, 1]) {
      for (const s1 of [-1, 1]) {
        for (const s2 of [-1, 1]) {
          if (parity * s0 * s1 * s2 === 1) {
            fns.push((v) => [s0 * v[p0], s1 * v[p1], s2 * v[p2]]);
          }
        }
      }
    }
  }
  return fns;
})();

/** Canonical SO(3) rotational signature of a visible 3D voxel figure (distinguishes chiral mirrors). */
function canonicalVoxelSignature(voxels: Array<[number, number, number]>): string {
  let best = "";
  for (const rot of PROPER_ROTATIONS) {
    const pts = voxels.map(rot);
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    for (const [x, y, z] of pts) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
    }
    const norm = pts
      .map(([x, y, z]) => `${x - minX},${y - minY},${z - minZ}`)
      .sort()
      .join(";");
    if (!best || norm < best) best = norm;
  }
  return best;
}

/** Mirror-collapsed signature (O(3)) to find chiral decoys a human might confuse on hard tiers. */
function mirrorVoxelSignature(voxels: Array<[number, number, number]>): string {
  const a = canonicalVoxelSignature(voxels);
  const reflected = voxels.map(([x, y, z]): [number, number, number] => [-x, y, z]);
  const b = canonicalVoxelSignature(reflected);
  return a < b ? a : b;
}

async function runIsoMatchTrial(
  page: Page,
  appUrl: string,
  difficultyId: string,
  seedNum: string,
  skill: SkillProfileName,
  options?: { maxMs?: number; captureMid?: (label: string) => Promise<void> },
): Promise<PlaytestTrialRecord> {
  const profile = SKILL_PROFILES[skill];
  const rng = createSeededRng(`${difficultyId}:${seedNum}:${skill}`);
  const maxMs = options?.maxMs ?? MAX_TRIAL_MS;
  const queryUrl = buildPlaytestConfigUrl(appUrl, {
    difficultyId,
    seed: seedNum,
  });

  await page.goto(queryUrl, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const pt = (window as any).__cognotikPlaytest;
    if (!pt) return false;
    const v = pt.getVisibleState();
    return Array.isArray(v?.tiles) && v.tiles.length > 0;
  });
  await page.waitForSelector("#board .tile");
  await page.waitForTimeout(140);

  const watchdog = createStagnationWatchdog({
    maxStagnantMs: 5_000,
    maxTotalMs: maxMs,
  });

  let outcome: TrialOutcome = "timeout";
  let capturedMid = false;

  while (true) {
    const snap = await page.evaluate(() => {
      const pt = (window as any).__cognotikPlaytest;
      if (!pt) return null;
      return {
        phase: pt.getPhase() as string,
        metrics: pt.getMetrics() as PlaytestLiveMetrics,
        visible: pt.getVisibleState() as IsoMatchVisibleState,
      };
    });
    if (!snap) break;

    if (snap.phase === "won") {
      outcome = "won";
      break;
    }
    if (snap.phase === "lost") {
      outcome = "lost";
      break;
    }

    const unmatched = snap.visible.tiles.filter((t) => !t.matched);
    if (unmatched.length < 2) {
      await page.waitForTimeout(120);
      continue;
    }

    // Group unmatched tiles strictly by visible geometry (SO(3) canonical signature + color)
    const bySig = new Map<string, number[]>();
    const byMirror = new Map<string, number[]>();
    for (const t of unmatched) {
      const sig = t.voxels
        ? `${t.colorIndex}:${canonicalVoxelSignature(t.voxels)}`
        : `${t.family}:${t.colorIndex}:${t.kind ?? t.index}`;
      const list = bySig.get(sig) ?? [];
      list.push(t.index);
      bySig.set(sig, list);

      if (t.voxels) {
        const msig = `${t.colorIndex}:${mirrorVoxelSignature(t.voxels)}`;
        const mlist = byMirror.get(msig) ?? [];
        mlist.push(t.index);
        byMirror.set(msig, mlist);
      }
    }

    const exactPairs: Array<[number, number]> = [];
    for (const indices of bySig.values()) {
      if (indices.length >= 2) {
        exactPairs.push([indices[0], indices[1]]);
      }
    }

    if (exactPairs.length === 0) {
      outcome = "softlock";
      break;
    }

    let pickA: number;
    let pickB: number;
    const chosenPair = exactPairs[Math.floor(rng() * exactPairs.length)];

    // Human-like mistake: occasionally misclick a chiral decoy or same-color tile
    if (rng() < profile.mistakeRate && unmatched.length >= 4) {
      pickA = chosenPair[0];
      const tileA = unmatched.find((t) => t.index === pickA)!;
      const decoyPool = unmatched.filter(
        (t) => t.index !== pickA && t.index !== chosenPair[1] && t.colorIndex === tileA.colorIndex,
      );
      if (decoyPool.length > 0) {
        pickB = decoyPool[Math.floor(rng() * decoyPool.length)].index;
      } else {
        pickB = chosenPair[1];
      }
    } else {
      pickA = chosenPair[0];
      pickB = chosenPair[1];
    }

    const tileLocA = page.locator(`#board .tile[data-index="${pickA}"]`);
    const tileLocB = page.locator(`#board .tile[data-index="${pickB}"]`);
    await tileLocA.click().catch(() => {});
    await page.waitForTimeout(55);
    await tileLocB.click().catch(() => {});
    // Visual scan time scales slightly with board density
    const scanPause = Math.min(260, 75 + unmatched.length * 4);
    await page.waitForTimeout(scanPause);

    if (!capturedMid && options?.captureMid && watchdog.elapsedMs() >= Math.min(2_000, maxMs * 0.4)) {
      capturedMid = true;
      await options.captureMid(`${difficultyId} (seed ${seedNum})`);
    }

    const fp = `${snap.metrics.score}:${snap.metrics.moves}:${unmatched.length}`;
    const status = watchdog.tick(fp);
    if (status !== "ok") {
      outcome = status;
      break;
    }
  }

  const finalSnap = await page.evaluate(() => {
    const pt = (window as any).__cognotikPlaytest;
    return {
      cfg: pt.getConfig() as PlaytestConfigSnapshot,
      metrics: pt.getMetrics() as PlaytestLiveMetrics,
    };
  });

  return {
    gameId: "iso-match",
    difficultyId,
    difficultyRank: getDifficultyMeta(difficultyId).rank,
    levelOrMode: finalSnap.cfg.levelOrMode ?? "voxels-sprint",
    seed: seedNum,
    skillProfile: skill,
    outcome,
    score: finalSnap.metrics.score,
    elapsedMs: Math.max(finalSnap.metrics.elapsedMs, watchdog.elapsedMs()),
    moves: finalSnap.metrics.moves ?? 0,
    progress: finalSnap.metrics.progress ?? 0,
    mistakes: finalSnap.metrics.mistakes ?? 0,
    configUrl: buildPlaytestConfigUrl("../../index.html", {
      difficultyId,
      seed: seedNum,
    }),
    params: finalSnap.cfg.params,
    custom: finalSnap.metrics.custom,
    timestamp: new Date().toISOString(),
  };
}

test.describe("IsoMatch — Fair Playtest & Difficulty Calibration", () => {
  test("runs multi-seed difficulty benchmark and builds narrated HTML analysis report", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const server = await (harness.config.startServer
      ? harness.config.startServer()
      : startStaticServer({
          rootDir: harness.config.repoRoot,
          ...(harness.config.server ?? {}),
        }));

    const timeline = new DemoTimeline({
      slug: "playtest",
      title: "IsoMatch — Difficulty Playtest & Calibration",
    });
    const report = new DemoReport({
      demoDir: PLAYTEST_DIR,
      demoRoot: DEMO_ROOT,
      slug: "playtest",
      title: "IsoMatch — Difficulty Playtest & Calibration Report",
      projectName: "IsoMatch",
      tokensCssPath: harness.config.tokensCssPath,
      timeline,
    });
    const narrator = new DemoNarrator({
      demoDir: PLAYTEST_DIR,
      ...(harness.config.narrator ?? {}),
    });

    report.init();
    await installDemoCursor(page);
    await narrator.prerender(Object.values(NARRATION));
    narrator.start();

    const trials: PlaytestTrialRecord[] = [];

    try {
      await showIntroSplash(page, narrator, {
        badge: "Playtest Analysis",
        title: "IsoMatch",
        subtitle: "Fair Simulated Player · Empirical Difficulty Calibration",
        commands: ["playtest:bench", "playtest:report"],
      });

      report.startSection("Empirical Benchmark Sweep");
      report.logNarration(NARRATION.intro);

      const showcaseTiers = new Set(["grade-3", "grade-10", "insane"]);
      for (const tier of TIERS) {
        for (let i = 0; i < TRIALS_PER_TIER; i += 1) {
          const seedNum = String(1001 + i);
          const isShowcase = i === 0 && showcaseTiers.has(tier);
          const rec = await runIsoMatchTrial(page, server.url, tier, seedNum, "average", {
            captureMid: isShowcase
              ? async (label) => {
                  await report.capture(
                    page,
                    `mid-${tier}`,
                    `Live fair-bot 3D matching at ${label}.`,
                  );
                }
              : undefined,
          });
          trials.push(rec);
        }
      }
      report.endSection("passed");

      report.startSection("Difficulty Contrast Showcase");
      for (const [tier, line] of [
        ["grade-3", NARRATION.grade3],
        ["grade-10", NARRATION.normal],
        ["insane", NARRATION.insane],
      ] as const) {
        report.logNarration(line);
        await narrator.speakDuring(page, line, async () => {
          await runIsoMatchTrial(page, server.url, tier, "9001", "average", {
            maxMs: narrator.enabled ? 6_500 : 2_500,
          });
        });
        await report.capture(
          page,
          `showcase-${tier}`,
          `End-of-clip state at ${getDifficultyMeta(tier).label}.`,
        );
      }
      report.endSection("passed");

      const summary = summarizePlaytestTrials(trials, {
        gameId: "iso-match",
        gameTitle: "IsoMatch",
        archetype: "Puzzle & Math · 3D Spatial Rotation Matching",
        scoringMode: "completion-time",
        notes: [
          `Fair 3D-geometry matching bot (average profile: SO(3) rotational canonicalization on visible voxels, ${Math.round(SKILL_PROFILES.average.mistakeRate * 100)}% decoy slip rate, zero pairId peeking).`,
          `Tested ${TRIALS_PER_TIER} seeded boards across ${TIERS.length} difficulty tiers.`,
        ],
      });
      writePlaytestArtifacts(PLAYTEST_DIR, trials, summary);
      report.attachPlaytestSummary(summary);

      report.startSection("Calibration Summary");
      report.logNarration(NARRATION.outro);
      await narrator.say(page, NARRATION.outro);
      await showOutroSplash(page, narrator);
      report.endSection("passed");

      expect(trials.length).toBeGreaterThan(0);
    } finally {
      const video = page.video();
      await page.close().catch(() => {});
      const rawVideoPath = video ? await video.path().catch(() => undefined) : undefined;
      if (narrator.enabled && rawVideoPath) {
        const composed = narrator.composeVideo(rawVideoPath);
        if (composed) {
          report.setVideo(composed);
        }
      }
      report.write();
      await server.stop();
    }
  });
});
