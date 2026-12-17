/**
 * Procedural Web Audio SFX engine for IsoMatch.
 * Integrates with site-wide `cognotik:audio` via audioSync.js.
 */

import { createAudioSync } from './audioSync.js';

// Pentatonic frequencies (C5..A6) for ascending combo chimes
const COMBO_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

export function createSoundEngine({ onPrefsChange } = {}) {
  let ctx = null;
  let prefs = { muted: false, musicMuted: false, sfxMuted: false, volume: 1 };

  const sync = createAudioSync({
    onApply(nextPrefs) {
      prefs = nextPrefs;
      if (onPrefsChange) onPrefsChange(prefs);
    },
  });

  function isSfxEnabled() {
    return !prefs.muted && !prefs.sfxMuted && prefs.volume > 0;
  }

  function ensureContext() {
    if (!isSfxEnabled()) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, { type = 'sine', duration = 0.14, gain = 0.18, delay = 0, slideTo = null } = {}) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    const peak = Math.max(0.001, gain * prefs.volume);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    sync,
    getPrefs: () => prefs,
    toggleMute: () => sync.toggleMute(),
    select() {
      playTone(440, { type: 'triangle', duration: 0.07, gain: 0.12, slideTo: 520 });
    },
    deselect() {
      playTone(360, { type: 'triangle', duration: 0.06, gain: 0.09, slideTo: 300 });
    },
    match(streak = 1) {
      const idx = Math.min(COMBO_NOTES.length - 1, Math.max(0, streak - 1));
      const root = COMBO_NOTES[idx];
      playTone(root, { type: 'sine', duration: 0.18, gain: 0.16 });
      playTone(root * 1.25, { type: 'triangle', duration: 0.22, gain: 0.12, delay: 0.055 });
    },
    mismatch() {
      playTone(190, { type: 'sawtooth', duration: 0.11, gain: 0.11, slideTo: 150 });
      playTone(155, { type: 'sawtooth', duration: 0.14, gain: 0.1, delay: 0.08, slideTo: 120 });
    },
    hint() {
      playTone(698.46, { type: 'sine', duration: 0.15, gain: 0.11 });
      playTone(880, { type: 'sine', duration: 0.18, gain: 0.09, delay: 0.08 });
    },
    tick() {
      playTone(880, { type: 'triangle', duration: 0.045, gain: 0.07 });
    },
    clear() {
      const chord = [523.25, 659.25, 783.99, 1046.5];
      chord.forEach((f, i) => {
        playTone(f, { type: 'triangle', duration: 0.34, gain: 0.14, delay: i * 0.07 });
      });
    },
    destroy() {
      sync.destroy();
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}
