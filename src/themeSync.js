/**
 * Standalone-safe Cognotik Theme Sync helper for IsoMatch.
 * Integrates with `cognotik:theme` storage key and `cognotik:themechange` event bus.
 */

const SITE_STORAGE_KEY = 'cognotik:theme';

const SUPPORTED = new Set([
  'mainMenu',
  'newGame',
  'hardcoreMode',
  'synthwave',
  'hydroZone',
  'jungleBiome',
  'questLog',
  'powerUp',
  'sakura',
  'rosewood',
  'amber',
]);

const LIGHT_IDS = new Set(['newGame', 'questLog', 'powerUp', 'sakura', 'rainbowRoad']);

const ALIASES = {
  dark: 'mainMenu',
  slate: 'mainMenu',
  midnight: 'mainMenu',
  cosmic: 'mainMenu',
  light: 'newGame',
  paper: 'newGame',
  ivory: 'newGame',
  classic: 'newGame',
  highContrast: 'hardcoreMode',
  contrast: 'hardcoreMode',
  blueprint: 'hydroZone',
  forest: 'jungleBiome',
  terracotta: 'questLog',
  matcha: 'powerUp',
  neon: 'synthwave',
  saveRoom: 'hydroZone',
  voidRunner: 'mainMenu',
  finalBoss: 'synthwave',
  lavaLevel: 'synthwave',
  rainbowRoad: 'questLog',
};

function resolveTheme(choice) {
  const prefersDark =
    !window.matchMedia || window.matchMedia('(prefers-color-scheme: dark)').matches;
  let id =
    !choice || choice === 'auto' || choice === 'system'
      ? prefersDark
        ? 'mainMenu'
        : 'newGame'
      : choice;
  if (!SUPPORTED.has(id)) {
    id = ALIASES[id] || (LIGHT_IDS.has(id) ? 'newGame' : 'mainMenu');
  }
  const scheme = LIGHT_IDS.has(id) ? 'light' : 'dark';
  return { id, scheme };
}

export function initThemeSync({ gameId = 'iso-match', onApply } = {}) {
  const overrideKey = `cognotik:theme:game:${gameId}`;

  function apply(choice, source = 'init') {
    const { id, scheme } = resolveTheme(choice);
    const root = document.documentElement;
    root.setAttribute('data-theme', id);
    root.dataset.themeChoice = choice || 'auto';
    root.dataset.themeScheme = scheme;
    root.style.colorScheme = scheme;
    if (onApply) onApply(id, { choice, scheme, source });
  }

  function readInitial() {
    try {
      const urlTheme = new URLSearchParams(window.location.search).get('theme');
      if (urlTheme) return urlTheme;
      const override = localStorage.getItem(overrideKey);
      if (override && SUPPORTED.has(override)) return override;
      return localStorage.getItem(SITE_STORAGE_KEY) || 'auto';
    } catch {
      return 'auto';
    }
  }

  apply(readInitial(), 'init');

  const onThemeEvent = (e) => {
    const d = e && e.detail;
    if (!d || d.source === 'game') return;
    apply(d.theme || d.choice || 'auto', d.source || 'site');
  };

  const onStorage = (e) => {
    if (e.key === SITE_STORAGE_KEY) {
      apply(e.newValue || 'auto', 'storage');
    }
  };

  const mql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const onMedia = () => {
    if ((document.documentElement.dataset.themeChoice || 'auto') === 'auto') {
      apply('auto', 'system');
    }
  };

  document.addEventListener('cognotik:themechange', onThemeEvent);
  window.addEventListener('storage', onStorage);
  if (mql && mql.addEventListener) mql.addEventListener('change', onMedia);

  return {
    setTheme(choice) {
      try {
        localStorage.setItem(SITE_STORAGE_KEY, choice);
      } catch {
        /* ignore */
      }
      apply(choice, 'game');
      const { id, scheme } = resolveTheme(choice);
      document.dispatchEvent(
        new CustomEvent('cognotik:themechange', {
          detail: { choice, theme: id, scheme, source: 'game' },
        })
      );
    },
    getTheme() {
      return document.documentElement.getAttribute('data-theme') || 'mainMenu';
    },
    destroy() {
      document.removeEventListener('cognotik:themechange', onThemeEvent);
      window.removeEventListener('storage', onStorage);
      if (mql && mql.removeEventListener) mql.removeEventListener('change', onMedia);
    },
  };
}
