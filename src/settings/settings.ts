import { useSyncExternalStore } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { load, type Store } from "@tauri-apps/plugin-store";
import type { EditMode } from "@/editor/viewMode";
import { PALETTES, type PaletteId } from "@/editor/palettes";
import { FONT_PRESETS, type FontPreset } from "./fonts";
import {
  defaultFloats,
  defaultLayout,
  defaultSegments,
  readFloats,
  readLayout,
  readSegments,
  type Segment,
  type StatusBarLayout,
  type WidgetFloats,
} from "./statusLayout";

export type Theme = "system" | "light" | "dark";

export type Settings = {
  // Status bar
  widgetFloats: WidgetFloats;
  matchSidePanels: boolean;
  statusBarLayout: StatusBarLayout;
  vimStatusLineSegments: Segment[];
  // General
  defaultEditMode: EditMode;
  openInReading: boolean;
  // Editor
  lineNumbers: boolean;
  relativeLineNumbers: boolean;
  wrapLines: boolean;
  highlightActiveLine: boolean;
  autoPair: boolean; // close brackets, quotes, ** and the like
  readableWidth: boolean;
  spellcheck: boolean;
  vim: boolean;
  // Appearance
  theme: Theme; // also picks the palette's light or dark variant
  editorPalette: PaletteId; // colours the whole app; named before it did
  uiFont: FontPreset;
  uiFontCustom: string;
  uiSize: number; // px, the root font size: scales the whole interface
  editorFont: FontPreset;
  editorFontCustom: string;
  fontSize: number; // px, editor text
  lineHeight: number; // editor text
};

export const DEFAULTS: Settings = {
  widgetFloats: defaultFloats,
  matchSidePanels: false,
  statusBarLayout: defaultLayout,
  vimStatusLineSegments: defaultSegments,
  defaultEditMode: "live",
  openInReading: false,
  lineNumbers: true,
  relativeLineNumbers: false,
  wrapLines: true,
  highlightActiveLine: true,
  autoPair: true,
  readableWidth: true,
  spellcheck: false,
  vim: false,
  theme: "system",
  editorPalette: "lanote",
  uiFont: "jetbrains",
  uiFontCustom: "",
  uiSize: 16,
  editorFont: "jetbrains",
  editorFontCustom: "",
  fontSize: 16,
  lineHeight: 1.6,
};

/** Settings that only allow certain values. typeof alone would accept any string. */
const ALLOWED: Partial<Record<keyof Settings, readonly unknown[]>> = {
  defaultEditMode: ["live", "source"],
  theme: ["system", "light", "dark"],
  editorPalette: Object.keys(PALETTES),
  uiFont: Object.keys(FONT_PRESETS),
  editorFont: Object.keys(FONT_PRESETS),
};

const FILE = "settings.json"; // lives in the app data folder
const BROWSER_KEY = "lanote:settings"; // fallback for `npm run dev` in a browser

let settings: Settings = DEFAULTS;
let store: Store | null = null;
const listeners = new Set<() => void>();

function update(next: Settings) {
  settings = next;
  listeners.forEach((notify) => notify());
}

/** Keep only keys we know, with values of the right type (and allowed, for choices). */
function sanitize(saved: Record<string, unknown>): Partial<Settings> {
  const clean: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    if (typeof saved[key] !== typeof DEFAULTS[key]) continue;
    if (ALLOWED[key] && !ALLOWED[key].includes(saved[key])) continue;
    if (key === "statusBarLayout") clean[key] = readLayout(saved[key]);
    else if (key === "widgetFloats") clean[key] = readFloats(saved[key]);
    else if (key === "vimStatusLineSegments") clean[key] = readSegments(saved[key]);
    else clean[key] = saved[key];
  }
  return clean as Partial<Settings>;
}

/** Call once, before the first render. Never throws: worst case, defaults. */
export async function loadSettings() {
  try {
    if (isTauri()) {
      store = await load(FILE, { autoSave: 200 }); // save 200ms after the last change
      update({ ...DEFAULTS, ...sanitize(Object.fromEntries(await store.entries())) });
      // Changed from elsewhere (another window, the Rust side): follow along.
      await store.onChange((key, value) => {
        const patch = sanitize({ [key]: value });
        if (Object.keys(patch).length) update({ ...settings, ...patch });
      });
    } else {
      const saved = JSON.parse(localStorage.getItem(BROWSER_KEY) ?? "{}");
      update({ ...DEFAULTS, ...sanitize(saved) });
    }
  } catch (err) {
    console.error("Couldn't load settings, using defaults", err);
  }
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  if (settings[key] === value) return;
  update({ ...settings, [key]: value }); // the UI updates right away…
  // …and saving happens in the background.
  if (store) store.set(key, value).catch((err) => console.error("Couldn't save setting", err));
  else localStorage.setItem(BROWSER_KEY, JSON.stringify(settings));
}

/** Put the given settings back to their defaults. */
export function resetSettings(keys: readonly (keyof Settings)[]) {
  for (const key of keys) setSetting(key, DEFAULTS[key]);
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export function useSettings() {
  return useSyncExternalStore(subscribe, () => settings);
}
