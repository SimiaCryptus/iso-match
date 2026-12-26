/**
 * IsoMatch Main UI Controller & Animation Loop.
 *
 * Wires together:
 *  - Cognotik Theme Sync, Audio Sync, Difficulty Sync, and URL Settings
 *  - Responsive tile grid with 60fps Canvas 3D + SVG rendering
 *  - Click-to-match AND drag-to-spin 3D inspection on any tile
 *  - Full keyboard navigation (Arrows/WASD, Enter/Space, H, R, N, P, Esc)
 *  - LocalStorage personal bests & End-of-Round summary modal
 */

import { initThemeSync } from './themeSync.js';
import { createUrlSettings } from './urlSettings.js';
import { createDifficultySync } from './difficultySync.js';
import { createSoundEngine } from './audio.js';
import {
  FAMILIES,
  MODES,
  createGameSession,
} from './game.js';
import {
  render3DFigure,
  createSvgTileElement,
  applySvgTransform,
} from './renderer.js';

const BEST_STORAGE_KEY = 'isomatch:best:v1';

const prefersReducedMotion =
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// DOM refs
const boardEl = document.getElementById('board');
const pairsValEl = document.getElementById('stat-pairs');
const timerValEl = document.getElementById('stat-timer');
const scoreValEl = document.getElementById('stat-score');
const comboBadgeEl = document.getElementById('stat-combo');
const chiralBannerEl = document.getElementById('chiral-banner');

const familySelect = document.getElementById('select-family');
const modeSelect = document.getElementById('select-mode');
const diffSelect = document.getElementById('select-difficulty');

const btnClassic = document.getElementById('btn-classic');
const btnSpin = document.getElementById('btn-spin');
const btnHint = document.getElementById('btn-hint');
const btnNew = document.getElementById('btn-new');
const btnSound = document.getElementById('btn-sound');
const btnHelp = document.getElementById('btn-help');

const summaryModal = document.getElementById('modal-summary');
const summaryTitle = document.getElementById('summary-title');
const summarySub = document.getElementById('summary-sub');
const summaryStats = document.getElementById('summary-stats');
const btnPlayAgain = document.getElementById('btn-play-again');
const btnShareSetup = document.getElementById('btn-share-setup');
const btnCloseSummary = document.getElementById('btn-close-summary');

const helpModal = document.getElementById('modal-help');
const btnCloseHelp = document.getElementById('btn-close-help');
const toastEl = document.getElementById('toast');

let toastTimer = null;
function showToast(msg) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 2200);
}

// URL settings (preserves ?theme=, ?mute=, etc.)
const urlSettings = createUrlSettings({
  schema: {
    family: {
      default: 'voxels',
      parse: (v) => (FAMILIES.includes(v) ? v : 'voxels'),
    },
    mode: {
      default: 'sprint',
      parse: (v) => (MODES.includes(v) ? v : 'sprint'),
    },
    classic: {
      key: 'classic',
      default: false,
      parse: (v) => v === '1' || v === 'true',
      serialize: (v) => (v ? '1' : null),
    },
    spin: {
      default: !prefersReducedMotion,
      parse: (v) => v !== '0' && v !== 'false',
      serialize: (v) => (v ? '1' : '0'),
    },
    seed: {
      default: null,
      parse: (v) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.floor(n) : null;
      },
      serialize: (v) => (v == null ? null : String(v)),
    },
  },
});

const initialUrl = urlSettings.read();

const app = {
  family: initialUrl.family,
  mode: initialUrl.mode,
  diffId: 'grade-10',
  classicMode: initialUrl.classic,
  spin: initialUrl.classic ? false : initialUrl.spin,
  seed: initialUrl.seed,
  isLightTheme: false,
  session: null,
  tileViews: [],
  focusIndex: 0,
  lastFrameTime: 0,
  lastBlitzSec: 60,
  rafId: null,
};

// Sync theme
const themeSync = initThemeSync({
  gameId: 'iso-match',
  onApply(_id, { scheme }) {
    app.isLightTheme = scheme === 'light';
    renderAllTilesOnce();
  },
});

// Sync audio
const sound = createSoundEngine({
  onPrefsChange(prefs) {
    if (!btnSound) return;
    const muted = prefs.muted || prefs.sfxMuted;
    btnSound.setAttribute('aria-pressed', String(!muted));
    btnSound.title = muted ? 'Sound Off (click to unmute)' : 'Sound On (click to mute)';
    btnSound.textContent = muted ? '🔇' : '🔊';
  },
});

// Sync difficulty
const diffSync = createDifficultySync({
  onApply(info, { source }) {
    app.diffId = info.id;
    if (diffSelect) diffSelect.value = info.id;
    if (source !== 'boot' && source !== 'url') {
      startNewGame({ keepSeed: false });
    }
  },
});
if (diffSelect) {
  diffSync.populateSelect(diffSelect);
  diffSelect.value = diffSync.get();
}

// Sync initial control states
if (familySelect) familySelect.value = app.family;
if (modeSelect) modeSelect.value = app.mode;
updateSpinButton();
updateClassicButton();

function updateClassicButton() {
  if (!btnClassic) return;
  btnClassic.setAttribute('aria-pressed', String(app.classicMode));
  document.documentElement.dataset.classicMode = app.classicMode ? '1' : '0';
}

function updateSpinButton() {
  if (!btnSpin) return;
  btnSpin.setAttribute('aria-pressed', String(app.spin));
  btnSpin.textContent = app.spin ? '⟳ Spin' : '⏸ Still';
  btnSpin.title = app.spin ? 'Auto-spin On (R)' : 'Auto-spin Off (R)';
}

function formatTime(ms) {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const tenths = Math.floor((totalSec % 1) * 10);
  if (mins > 0) {
    return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  return `${secs}.${tenths}s`;
}

function loadBests() {
  try {
    return JSON.parse(localStorage.getItem(BEST_STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveBest(key, entry) {
  const all = loadBests();
  all[key] = entry;
  try {
    localStorage.setItem(BEST_STORAGE_KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

function updateHud() {
  const s = app.session.state;
  if (pairsValEl) {
    if (s.mode === 'blitz') {
      pairsValEl.textContent = `${s.totalPairsCleared}`;
    } else {
      pairsValEl.textContent = `${s.matchedPairs}/${s.pairCount}`;
    }
  }
  if (timerValEl) {
    if (s.mode === 'blitz') {
      timerValEl.textContent = formatTime(s.remainingMs);
      timerValEl.classList.toggle('timer-urgent', s.remainingMs <= 10000 && s.started && !s.finished);
    } else {
      timerValEl.textContent = formatTime(s.elapsedMs);
      timerValEl.classList.remove('timer-urgent');
    }
  }
  if (scoreValEl) {
    scoreValEl.textContent = String(s.score);
  }
  if (comboBadgeEl) {
    const mult = Math.min(8, Math.max(1, s.streak));
    comboBadgeEl.textContent = `×${mult}`;
    comboBadgeEl.classList.toggle('combo-hot', s.streak >= 3);
  }
  if (chiralBannerEl) {
    chiralBannerEl.hidden = !s.config.allowChiralDecoys;
  }
}

function buildBoardDom() {
  const s = app.session.state;
  boardEl.innerHTML = '';
  boardEl.style.setProperty('--grid-cols', String(s.cols));
  const rows = Math.ceil(s.tiles.length / s.cols);
  boardEl.style.setProperty('--grid-rows', String(rows));

  app.tileViews = [];

  s.tiles.forEach((tile, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tile';
    btn.dataset.index = String(idx);
    btn.setAttribute('aria-label', `Figure tile ${idx + 1}`);

    const view = {
      index: idx,
      tile,
      el: btn,
      canvas: null,
      ctx: null,
      svgGroup: null,
      dragging: false,
    };

    if (tile.figure.family === 'svg') {
      const { svg, group } = createSvgTileElement(tile.figure, tile.angle);
      btn.appendChild(svg);
      view.svgGroup = group;
    } else {
      const canvas = document.createElement('canvas');
      canvas.className = 'tile-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      btn.appendChild(canvas);
      view.canvas = canvas;
      view.ctx = canvas.getContext('2d');
    }

    // Pointer interaction: quick click selects; drag rotates 3D/SVG for inspection!
    let pointerDown = false;
    let dragged = false;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;

    btn.addEventListener('pointerdown', (e) => {
      if (tile.matched) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      pointerDown = true;
      dragged = false;
      startX = lastX = e.clientX;
      startY = lastY = e.clientY;
      btn.setPointerCapture(e.pointerId);
    });

    btn.addEventListener('pointermove', (e) => {
      if (!pointerDown || tile.matched) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (!dragged && Math.hypot(e.clientX - startX, e.clientY - startY) > 7) {
        dragged = true;
        view.dragging = true;
        btn.classList.add('is-inspecting');
      }
      if (dragged) {
        if (tile.figure.family === 'svg') {
          tile.angle = (tile.angle + dx * 0.9) % 360;
          applySvgTransform(view.svgGroup, tile.angle, tile.figure.mirrored);
        } else {
          tile.rot.ry += dx * 0.016;
          tile.rot.rx += dy * 0.016;
          renderTileCanvas(view);
        }
      }
      lastX = e.clientX;
      lastY = e.clientY;
    });

    const endPointer = (e) => {
      if (!pointerDown) return;
      pointerDown = false;
      view.dragging = false;
      btn.classList.remove('is-inspecting');
      try {
        btn.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (!dragged) {
        handleTileSelect(idx);
      }
    };

    btn.addEventListener('pointerup', endPointer);
    btn.addEventListener('pointercancel', endPointer);

    // Keyboard activation (Enter / Space)
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleTileSelect(idx);
      }
    });

    boardEl.appendChild(btn);
    app.tileViews.push(view);
  });

  sizeAllCanvases();
  renderAllTilesOnce();
}

function sizeAllCanvases() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  for (const v of app.tileViews) {
    if (!v.canvas) continue;
    const rect = v.el.getBoundingClientRect();
    const w = Math.max(60, Math.round(rect.width * dpr));
    const h = Math.max(60, Math.round(rect.height * dpr));
    if (v.canvas.width !== w || v.canvas.height !== h) {
      v.canvas.width = w;
      v.canvas.height = h;
    }
  }
}

function renderTileCanvas(view) {
  if (!view.canvas || !view.ctx || view.tile.matched) return;
  render3DFigure(
    view.ctx,
    view.canvas.width,
    view.canvas.height,
    view.tile.figure,
    view.tile.rot,
    app.isLightTheme
  );
}

function renderAllTilesOnce() {
  for (const v of app.tileViews) {
    if (v.tile.matched) continue;
    if (v.canvas) {
      renderTileCanvas(v);
    } else if (v.svgGroup) {
      applySvgTransform(v.svgGroup, v.tile.angle, v.tile.figure.mirrored);
    }
  }
}

function handleTileSelect(idx) {
  const res = app.session.selectTile(idx);
  if (res.action === 'ignored') return;

  // Clear any active hint highlights
  for (const v of app.tileViews) {
    v.el.classList.remove('is-hint');
  }

  if (res.action === 'select') {
    app.tileViews[res.index].el.classList.add('is-selected');
    sound.select();
  } else if (res.action === 'deselect') {
    app.tileViews[res.index].el.classList.remove('is-selected');
    sound.deselect();
  } else if (res.action === 'match') {
    sound.match(res.streak);
    const [a, b] = res.indices;
    for (const i of [a, b]) {
      const el = app.tileViews[i].el;
      el.classList.remove('is-selected');
      el.classList.add('is-matched');
      el.disabled = true;
      el.setAttribute('aria-hidden', 'true');
    }
    if (res.boardCleared) {
      sound.clear();
      if (app.session.state.mode === 'blitz') {
        showToast('Board Cleared! +10s Bonus');
        setTimeout(() => {
          if (!app.session.state.finished) {
            app.session.nextBlitzBoard();
            buildBoardDom();
            updateHud();
          }
        }, 420);
      } else {
        setTimeout(() => showSummaryModal(), 360);
      }
    }
  } else if (res.action === 'mismatch') {
    sound.mismatch();
    const [a, b] = res.indices;
    for (const i of [a, b]) {
      const el = app.tileViews[i].el;
      el.classList.remove('is-selected');
      el.classList.add('is-mismatch');
      setTimeout(() => el.classList.remove('is-mismatch'), 380);
    }
  }

  updateHud();
}

function showSummaryModal() {
  const s = app.session.state;
  const accuracy = app.session.getAccuracy();
  const bestKey = `${s.family}:${s.mode}:${s.diffId}`;
  const bests = loadBests();
  const prev = bests[bestKey];
  let isNewBest = false;

  if (s.mode === 'sprint') {
    if (!prev || s.elapsedMs < prev.timeMs) {
      isNewBest = true;
      saveBest(bestKey, { timeMs: s.elapsedMs, score: s.score });
    }
  } else if (s.mode === 'blitz') {
    if (!prev || s.score > prev.score) {
      isNewBest = true;
      saveBest(bestKey, { pairs: s.totalPairsCleared, score: s.score });
    }
  }

  summaryTitle.textContent =
    s.mode === 'blitz'
      ? 'Time Up!'
      : isNewBest
        ? 'Board Cleared — New Best!'
        : 'Board Cleared!';

  summarySub.textContent =
    s.mode === 'blitz'
      ? `Matched ${s.totalPairsCleared} pairs across ${s.boardsCleared} full board${s.boardsCleared === 1 ? '' : 's'}.`
      : `Cleared ${s.pairCount} isomorphic pairs in ${formatTime(s.elapsedMs)}.`;

  summaryStats.innerHTML = `
    <div class="summary-stat"><span>Score</span><strong>${s.score}</strong></div>
    <div class="summary-stat"><span>${s.mode === 'blitz' ? 'Pairs' : 'Time'}</span><strong>${s.mode === 'blitz' ? s.totalPairsCleared : formatTime(s.elapsedMs)}</strong></div>
    <div class="summary-stat"><span>Accuracy</span><strong>${accuracy}%</strong></div>
    <div class="summary-stat"><span>Best Streak</span><strong>×${Math.min(8, Math.max(1, s.maxStreak))}</strong></div>
  `;

  summaryModal.hidden = false;
  btnPlayAgain.focus();
}

function closeModals() {
  summaryModal.hidden = true;
  helpModal.hidden = true;
}

function startNewGame({ keepSeed = false } = {}) {
  closeModals();
  const seed = keepSeed && app.seed != null ? app.seed : Math.floor(Math.random() * 1e9);
  app.seed = keepSeed ? app.seed : null;
  app.session = createGameSession({
    family: app.family,
    mode: app.mode,
    diffId: app.diffId,
    seed,
    classic: app.classicMode,
  });
  app.lastBlitzSec = 60;

  urlSettings.write({
    family: app.family,
    mode: app.mode,
    classic: app.classicMode,
    spin: app.spin,
    seed: app.seed,
  });

  buildBoardDom();
  updateHud();
}

function triggerHint() {
  const pair = app.session.getHintPair();
  if (!pair) return;
  sound.hint();
  for (const idx of pair) {
    app.tileViews[idx].el.classList.add('is-hint');
  }
  updateHud();
}

function animate(now) {
  app.rafId = requestAnimationFrame(animate);
  if (!app.lastFrameTime) {
    app.lastFrameTime = now;
    return;
  }
  const dtMs = Math.min(64, now - app.lastFrameTime);
  const dtSec = dtMs / 1000;
  app.lastFrameTime = now;

  const s = app.session.state;

  // Timer tick
  if (s.started && !s.finished && !s.paused) {
    const { timeUp } = app.session.tick(dtMs);
    if (s.mode === 'blitz') {
      const secCeil = Math.ceil(s.remainingMs / 1000);
      if (secCeil <= 5 && secCeil > 0 && secCeil < app.lastBlitzSec) {
        sound.tick();
      }
      app.lastBlitzSec = secCeil;
      if (timeUp) {
        sound.clear();
        showSummaryModal();
      }
    }
    updateHud();
  }

  // Rotate figures smoothly when spin is enabled
  if (app.spin && !s.paused && !s.finished) {
    for (const v of app.tileViews) {
      if (v.tile.matched || v.dragging) continue;
      if (v.tile.figure.family === 'svg') {
        v.tile.angle = (v.tile.angle + v.tile.angleVel * dtSec) % 360;
        applySvgTransform(v.svgGroup, v.tile.angle, v.tile.figure.mirrored);
      } else {
        v.tile.rot.rx += v.tile.vel.vx * dtSec;
        v.tile.rot.ry += v.tile.vel.vy * dtSec;
        v.tile.rot.rz += v.tile.vel.vz * dtSec;
        renderTileCanvas(v);
      }
    }
  }
}

// Event listeners
familySelect?.addEventListener('change', () => {
  app.family = familySelect.value;
  startNewGame({ keepSeed: false });
});

modeSelect?.addEventListener('change', () => {
  app.mode = modeSelect.value;
  startNewGame({ keepSeed: false });
});

diffSelect?.addEventListener('change', () => {
  diffSync.set(diffSelect.value);
});

btnClassic?.addEventListener('click', () => {
  app.classicMode = !app.classicMode;
  if (app.classicMode) {
    app.spin = false;
    updateSpinButton();
  }
  updateClassicButton();
  startNewGame({ keepSeed: false });
});

btnSpin?.addEventListener('click', () => {
  app.spin = !app.spin;
  updateSpinButton();
  urlSettings.write({ spin: app.spin });
});

btnHint?.addEventListener('click', triggerHint);
btnNew?.addEventListener('click', () => startNewGame({ keepSeed: false }));
btnSound?.addEventListener('click', () => sound.toggleMute());
btnHelp?.addEventListener('click', () => {
  helpModal.hidden = false;
  btnCloseHelp.focus();
});
btnCloseHelp?.addEventListener('click', () => {
  helpModal.hidden = true;
});
btnCloseSummary?.addEventListener('click', () => {
  summaryModal.hidden = true;
});
btnPlayAgain?.addEventListener('click', () => startNewGame({ keepSeed: false }));

btnShareSetup?.addEventListener('click', async () => {
  // Include current seed so friends race the exact same board!
  urlSettings.write({
    family: app.family,
    mode: app.mode,
    spin: app.spin,
    seed: app.session.state.seed,
  });
  try {
    await navigator.clipboard.writeText(window.location.href);
    showToast('Board link copied!');
  } catch {
    showToast('URL updated — copy from address bar');
  }
});

// Close modal when clicking backdrop
for (const modal of [summaryModal, helpModal]) {
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) modal.hidden = true;
  });
}

// Keyboard shortcuts & grid navigation
document.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;

  if (e.key === 'Escape') {
    if (!summaryModal.hidden || !helpModal.hidden) {
      closeModals();
      return;
    }
    const sel = app.session.state.selectedIndex;
    if (sel !== null) {
      app.session.selectTile(sel);
      app.tileViews[sel]?.el.classList.remove('is-selected');
      sound.deselect();
    }
    return;
  }

  if (!summaryModal.hidden || !helpModal.hidden) return;

  const key = e.key.toLowerCase();
  if (key === 'r') {
    app.spin = !app.spin;
    updateSpinButton();
    urlSettings.write({ spin: app.spin });
  } else if (key === 'c') {
    app.classicMode = !app.classicMode;
    if (app.classicMode) {
      app.spin = false;
      updateSpinButton();
    }
    updateClassicButton();
    startNewGame({ keepSeed: false });
  } else if (key === 'h') {
    triggerHint();
  } else if (key === 'n') {
    startNewGame({ keepSeed: false });
  } else if (e.key === '?' || key === 'i') {
    helpModal.hidden = false;
  } else if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd'].includes(key)) {
    const cols = app.session.state.cols;
    const total = app.tileViews.length;
    let next = app.focusIndex;
    if (key === 'arrowright' || key === 'd') next = (next + 1) % total;
    if (key === 'arrowleft' || key === 'a') next = (next - 1 + total) % total;
    if (key === 'arrowdown' || key === 's') next = (next + cols) % total;
    if (key === 'arrowup' || key === 'w') next = (next - cols + total) % total;
    app.focusIndex = next;
    app.tileViews[next]?.el.focus();
  }
});

// Resize observer for crisp HiDPI canvases
let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    sizeAllCanvases();
    renderAllTilesOnce();
  }, 80);
});

// Boot!
startNewGame({ keepSeed: initialUrl.seed != null });
app.rafId = requestAnimationFrame(animate);

// Minimal read-only inspection hook for automated E2E demos & tests
window.__isoMatch = {
  getState: () => app.session?.state ?? null,
  getUnmatchedPairs: () => {
    const tiles = app.session?.state?.tiles ?? [];
    const byPair = new Map();
    const pairs = [];
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      if (t.matched) continue;
      if (byPair.has(t.pairId)) {
        pairs.push([byPair.get(t.pairId), i]);
      } else {
        byPair.set(t.pairId, i);
      }
    }
    return pairs;
  },
  setTheme: (choice) => themeSync.setTheme(choice),
};

// Standardized read-only playtest observation adapter (visible geometry only; NO pairId leak)
window.__cognotikPlaytest = Object.freeze({
  version: 1,
  gameId: 'iso-match',
  getConfig() {
    const s = app.session?.state;
    const diffId = s?.diffId || app.diffId || 'grade-10';
    const cfg = s?.config || {};
    const params = new URLSearchParams();
    if (diffId && diffId !== 'grade-10') params.set('difficulty', diffId);
    if (app.family && app.family !== 'voxels') params.set('family', app.family);
    if (app.mode && app.mode !== 'sprint') params.set('mode', app.mode);
    if (app.classicMode) params.set('classic', '1');
    if (s?.seed != null) params.set('seed', String(s.seed));
    const qs = params.toString();
    return {
      difficultyId: diffId,
      levelOrMode: `${app.family}-${app.mode}`,
      seed: s?.seed != null ? String(s.seed) : undefined,
      params: {
        pairs: cfg.pairs,
        cols: cfg.cols,
        minVoxels: cfg.minVoxels,
        maxVoxels: cfg.maxVoxels,
        colorMode: cfg.colorMode,
        allowChiralDecoys: Boolean(cfg.allowChiralDecoys),
        spinSpeed: cfg.spinSpeed,
      },
      shareUrl: qs ? `../../index.html?${qs}` : '../../index.html',
    };
  },
  getPhase() {
    const s = app.session?.state;
    if (!s) return 'title';
    if (s.finished) {
      if (s.mode === 'blitz' && s.matchedPairs < s.pairCount && s.boardsCleared === 0) return 'lost';
      return 'won';
    }
    if (!helpModal.hidden) return 'paused';
    return 'playing';
  },
  getMetrics() {
    const s = app.session?.state;
    const pairs = s?.pairCount ?? 1;
    const matched = s?.matchedPairs ?? 0;
    const progress = s?.finished ? 1 : Math.max(0, Math.min(1, matched / Math.max(1, pairs)));
    return {
      score: s?.score ?? 0,
      elapsedMs: Math.round(s?.elapsedMs ?? 0),
      moves: (s?.totalPairsCleared ?? matched) + (s?.misses ?? 0),
      progress,
      mistakes: s?.misses ?? 0,
      custom: {
        matchedPairs: matched,
        pairCount: pairs,
        maxStreak: s?.maxStreak ?? 0,
        boardsCleared: s?.boardsCleared ?? 0,
      },
    };
  },
  getVisibleState() {
    const s = app.session?.state;
    const tiles = (s?.tiles ?? []).map((t, index) => {
      const fig = t.figure || {};
      return {
        index,
        matched: Boolean(t.matched),
        selected: s.selectedIndex === index,
        family: fig.family || 'voxels',
        colorIndex: fig.palette?.name ?? fig.colorIndex ?? '',
        voxels: Array.isArray(fig.cells) ? fig.cells.map((v) => [v[0], v[1], v[2]]) : null,
        kind: fig.kind ?? null,
      };
    });
    return {
      family: s?.family ?? app.family,
      mode: s?.mode ?? app.mode,
      cols: s?.cols ?? 4,
      pairCount: s?.pairCount ?? 0,
      selectedIndex: s?.selectedIndex ?? null,
      tiles,
    };
  },
});
