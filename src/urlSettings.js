/**
 * Standalone-safe Cognotik Linkable URL Settings helper.
 * Copy into `games/<game>/src/urlSettings.js` (zero external dependencies).
 *
 * Reads, validates, and persists game configuration in URL query params (or
 * hash params) via `history.replaceState` / `history.pushState`, while:
 *   - Omitting default values to keep URLs clean
 *   - Preserving unrelated params (e.g., `?theme=`, `?mute=`, UTM params)
 *   - Working seamlessly with `<cognotik-game-bar>`'s Share button
 */

/**
 * @template {Record<string, unknown>} T
 * @param {object} options
 * @param {Record<keyof T, {
 *   key?: string,
 *   default: unknown,
 *   parse?: (raw: string) => unknown,
 *   serialize?: (val: unknown) => string | null | undefined,
 *   equals?: (a: unknown, b: unknown) => boolean
 * }>} options.schema
 * @param {'search' | 'hash'} [options.mode='search'] - Where to store params
 */
export function createUrlSettings({ schema, mode = 'search' }) {
  const entries = Object.entries(schema).map(([prop, def]) => ({
    prop,
    key: def.key || prop,
    defaultVal: def.default,
    parse: def.parse || ((raw) => raw),
    serialize: def.serialize || ((val) => String(val)),
    equals: def.equals || ((a, b) => a === b),
  }));

  function readParams() {
    if (mode === 'hash') {
      const rawHash = window.location.hash.replace(/^#/, '');
      return new URLSearchParams(rawHash);
    }
    return new URLSearchParams(window.location.search);
  }

  /** Read and validate all schema settings from the current URL. */
  function read() {
    const params = readParams();
    const out = {};
    for (const f of entries) {
      if (!params.has(f.key)) {
        out[f.prop] = f.defaultVal;
        continue;
      }
      try {
        const parsed = f.parse(params.get(f.key));
        out[f.prop] = parsed === undefined || parsed === null ? f.defaultVal : parsed;
      } catch {
        out[f.prop] = f.defaultVal;
      }
    }
    return out;
  }

  /** Returns true if the URL currently carries any schema parameter. */
  function hasAny() {
    const params = readParams();
    return entries.some((f) => params.has(f.key));
  }

  /**
   * Persist settings to the URL without clobbering unrelated params.
   * @param {Partial<T>} values
   * @param {{ push?: boolean }} [opts]
   */
  function write(values, { push = false } = {}) {
    const params = readParams();
    for (const f of entries) {
      if (!(f.prop in values)) continue;
      const val = values[f.prop];
      if (val === undefined || val === null || f.equals(val, f.defaultVal)) {
        params.delete(f.key);
      } else {
        const serialized = f.serialize(val);
        if (serialized === undefined || serialized === null || serialized === '') {
          params.delete(f.key);
        } else {
          params.set(f.key, serialized);
        }
      }
    }

    const encoded = params.toString();
    let nextUrl;
    if (mode === 'hash') {
      nextUrl = `${window.location.pathname}${window.location.search}${encoded ? `#${encoded}` : ''}`;
    } else {
      nextUrl = `${window.location.pathname}${encoded ? `?${encoded}` : ''}${window.location.hash}`;
    }

    const curUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl === curUrl) return nextUrl;

    try {
      if (push) window.history.pushState(null, '', nextUrl);
      else window.history.replaceState(null, '', nextUrl);
    } catch {
      /* restricted history API (e.g. file:// origin) */
    }
    return nextUrl;
  }

  /** Subscribe to browser back/forward navigation (`popstate` / `hashchange`). */
  function onNavigate(callback) {
    const handler = () => callback(read());
    const evName = mode === 'hash' ? 'hashchange' : 'popstate';
    window.addEventListener(evName, handler);
    return () => window.removeEventListener(evName, handler);
  }

  return { read, write, hasAny, onNavigate };
}

/** Common parameter parsers for game settings schemas. */
export const parsers = {
  int: (min, max, fallback) => (raw) => {
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  },
  float: (min, max, fallback) => (raw) => {
    const n = Number.parseFloat(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  },
  bool: (raw) => raw === '1' || raw === 'true',
  enumOf: (allowed, fallback) => {
    const set = new Set(allowed);
    return (raw) => (set.has(raw) ? raw : fallback);
  },
};
