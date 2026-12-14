// Safe wrappers: private browsing or blocked storage must never crash the game.
export function loadJSON(key, fallback) {
  try {
    const raw = globalThis.localStorage && globalThis.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

export function saveJSON(key, value) {
  try {
    if (globalThis.localStorage) globalThis.localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    // not saved; the game keeps working for this session
  }
}
