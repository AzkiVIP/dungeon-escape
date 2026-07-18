/**
 * settings.js
 * Centralized user-preference store for theme, audio, controls, graphics,
 * and accessibility options. Persists to sessionStorage ONLY (cleared when
 * the browser tab/session ends) so it never doubles as a save-game system —
 * game progression (health, coins, floor) is never written here.
 */

window.DE = window.DE || {};

DE.Settings = (function () {
  const STORAGE_KEY = 'dungeonEscape.settings.v1';

  // These defaults match the <additional_changes> spec: dark theme,
  // gentler joystick sensitivity, 60% joystick opacity, 70% volume,
  // screen shake + enemy idle animation both on by default.
  const DEFAULTS = Object.freeze({
    theme: 'dark',              // 'dark' | 'light'
    joystickSensitivity: 0.7,   // 0.5x - 2.0x
    joystickOpacity: 60,        // 20 - 100 (%)
    masterVolume: 70,           // 0 - 100 (%)
    sfxEnabled: true,
    screenShake: true,
    enemyIdleAnimation: true,
    canvasQuality: 'high',      // 'low' | 'medium' | 'high'
    largerUI: false,
  });

  let state = { ...DEFAULTS };

  function load() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state = { ...DEFAULTS, ...parsed };
      }
    } catch (err) {
      // Corrupt or inaccessible storage — fall back to defaults silently.
      state = { ...DEFAULTS };
    }
    return { ...state };
  }

  function save() {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      // Storage may be unavailable (private browsing, quota, etc). The
      // game still functions fully in-memory for the rest of the session.
    }
  }

  function get(key) {
    return state[key];
  }

  function set(key, value) {
    state[key] = value;
    save();
  }

  function getAll() {
    return { ...state };
  }

  function reset() {
    state = { ...DEFAULTS };
    save();
    return { ...state };
  }

  /** Applies the current theme to the document immediately (no reflow flash). */
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme === 'light' ? 'light' : 'dark');
  }

  /** Maps the canvas-quality setting to a device-pixel-ratio ceiling. */
  function getDprCap() {
    switch (state.canvasQuality) {
      case 'low': return 1;
      case 'medium': return 1.5;
      case 'high':
      default: return 2;
    }
  }

  return {
    DEFAULTS,
    load,
    save,
    get,
    set,
    getAll,
    reset,
    applyTheme,
    getDprCap,
  };
})();
