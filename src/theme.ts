import { useSyncExternalStore } from 'react';

/** What the user picked: follow the device, or always the same theme. */
export type ThemePreference = 'dispositivo' | 'chiaro' | 'scuro';
export type Theme = 'light' | 'dark';

// The inline script in index.html reads the same key and sets the same attribute before the first
// paint: change them together.
const STORAGE_KEY = 'htracker_theme';

const deviceDark = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

function readPreference(): ThemePreference {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw === 'chiaro' || raw === 'scuro' ? raw : 'dispositivo';
  } catch {
    return 'dispositivo';
  }
}

let preference = readPreference();

function resolve(): Theme {
  if (preference === 'dispositivo') return deviceDark.matches ? 'dark' : 'light';
  return preference === 'scuro' ? 'dark' : 'light';
}

let theme = resolve();

/** The attribute is set before anyone re-renders, because charts read their colours from the CSS. */
function apply() {
  theme = resolve();
  const root = document.documentElement;
  root.dataset.theme = theme;
  // Colour of the system status bar: always the page background
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--color-app').trim());
  listeners.forEach((l) => l());
}

export function setThemePreference(next: ThemePreference) {
  preference = next;
  try {
    if (next === 'dispositivo') window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // storage unavailable (private mode): the choice lasts until the app is closed
  }
  apply();
}

export function initTheme() {
  apply();
  deviceDark.addEventListener('change', apply);
  // Same choice in every open tab
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY && e.key !== null) return;
    preference = readPreference();
    apply();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useTheme = (): Theme => useSyncExternalStore(subscribe, () => theme);
export const useThemePreference = (): ThemePreference =>
  useSyncExternalStore(subscribe, () => preference);
