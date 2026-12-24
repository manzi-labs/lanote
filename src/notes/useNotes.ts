import { useSyncExternalStore } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  ancestors,
  basename,
  defaults,
  destination,
  join,
  parent,
  parseSettings,
  remap,
  stem,
  suggest,
  type Entry,
  type FileSettings,
} from "./files.ts";
import { VaultEngine } from "../sync/engine.ts";
import { LiveNote } from "../sync/liveNote.ts";
import { applyText, toLf } from "../sync/text.ts";
import { fromBase64, toBase64 } from "lib0/buffer";
import { announceVaults, cursorUser, publishStatus, sendTo, startDevices } from "../sync/devices.ts";
import { setSyncStatus } from "../sync/syncStatus.ts";

export type Vault = { id: string; path: string };
type Registry = {
  vaults: Vault[];
  last: string | null;
  directory: string;
  reopen: boolean;
  restore: boolean;
  mobile: boolean;
};
export type Note = {
  id: string;
  path: string;
  title: string;
  /** The text now, and as last saved. Both use \n line endings. */
  doc: string;
  saved: string;
  failure?: string;
  /** The Yjs document behind this tab. Tabs of the same file share it. */
  live?: LiveNote;
};
type Draft = { dir: string; folder: boolean; original?: string; name: string; error?: string };
type Model = {
  registry: Registry;
  vault?: Vault;
  entries: Entry[];
  settings: FileSettings;
  expanded: string[];
  tabs: Note[];
  activeId: string | null;
  draft?: Draft;
  error?: string;
  ready: boolean;
  dialog?: "manage" | "create" | "open";
};
const empty = { entries: [], settings: defaults, expanded: [], tabs: [], activeId: null, draft: undefined };
let state: Model = {
  ...empty,
  registry: { vaults: [], directory: "", reopen: true, restore: true, last: null, mobile: false },
  ready: false,
};
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export const snapshot = () => state;
function patch(update: Partial<Model>) {
  state = { ...state, ...update };
  listeners.forEach((fn) => fn());
}
export function useNotes() {
  const s = useSyncExternalStore(subscribe, snapshot);
  return { ...s, active: s.tabs.find((t) => t.id === s.activeId) ?? null, actions };
}
const native = isTauri();
export const preview = !native;
const request = <T>(request: object) => invoke<T>("vault", { request });
const file = <T>(action: object, id = state.vault?.id) => request<T>({ op: "files", id, action });
const registry = (op: string, values: object = {}) => request<Registry>({ op, ...values });

// Serialize filesystem operations. Typing can continue while a write is in flight.
let queue = Promise.resolve();
function enqueue(task: () => Promise<void>) {
  const result = queue.then(task);
  queue = result.catch((error) => patch({ error: String(error) }));
  return result;
}
function run(task: () => Promise<void>) {
  const vault = state.vault?.id;
  void enqueue(async () => {
    if (vault !== state.vault?.id) return;
    await task();
  }).catch(() => {});
}
const makeNote = (live: LiveNote): Note => ({
  id: crypto.randomUUID(),
  path: live.path,
  title: stem(live.path),
  doc: live.value,
  saved: live.saved,
  live,
});

// One engine per vault. Vaults that aren't open sync too while a device is connected.
const engines = new Map<string, VaultEngine>();
const isOpen = (vault: string) => state.vault?.id === vault;
const current = () => {
  const engine = state.vault && engines.get(state.vault.id);
  if (!engine) throw new Error("Open a vault first.");
  return engine;
};
function createEngine(vault: string) {
  const engine: VaultEngine = new VaultEngine(vault, {
    file: (action) => file(action, vault),
    loadState: async (key) => {
      const data = await request<string | null>({ op: "state", id: vault, key });
      return data ? fromBase64(data) : null;
    },
    storeState: (key, data) => request({ op: "state", id: vault, key, data: toBase64(data) }),
    run: (task) => void enqueue(task).catch(() => {}),
    changed: (note) => {
      changeBuffer(note, { doc: note.value, saved: note.saved, failure: undefined });
      schedule(note, engine);
    },
    replaced: (note, next) => {
      if (isOpen(vault)) replaceTabs(engine, note, next);
    },
    moved: (from, to) => {
      if (isOpen(vault)) relabel(from, to);
    },
    filesChanged: () => {
      if (isOpen(vault))
        run(async () => {
          await readTree();
        });
    },
    send: sendTo,
    synced: publishStatus,
    progress: (done, total) =>
      setSyncStatus({ transfer: done < total ? { direction: "upload", done, total } : null }),
    error: (error) => patch({ error }),
  });
  engine.user = cursorUser();
  return engine;
}
/** Call from the queue. */
async function ensureEngine(vault: string) {
  let engine = engines.get(vault);
  if (!engine) {
    engine = createEngine(vault);
    await engine.start();
    engines.set(vault, engine);
  }
  return engine;
}
/** An engine for a vault that another device wants to sync, whether or not it's open here. */
async function engineFor(vault: string) {
  let engine: VaultEngine | undefined;
  await enqueue(async () => {
    const known = engines.get(vault);
    engine = known ?? (await ensureEngine(vault));
    if (!known) await engine.refresh(await file<Entry[]>({ kind: "tree" }, vault));
  });
  return engine!;
}
function workspace(id: string) {
  try {
    const raw = JSON.parse(localStorage.getItem("workspace:" + id) ?? "{}");
    const strings = (a: unknown) =>
      Array.isArray(a) ? a.filter((p): p is string => typeof p === "string") : [];
    return { paths: strings(raw.paths), expanded: strings(raw.expanded), active: raw.active };
  } catch {
    return { paths: [], expanded: [], active: null };
  }
}
function remember() {
  if (!state.vault) return;
  try {
    localStorage.setItem(
      "workspace:" + state.vault.id,
      JSON.stringify({
        paths: state.tabs.map((t) => t.path),
        active: state.tabs.find((t) => t.id === state.activeId)?.path,
        expanded: state.settings.remember ? state.expanded : [],
      }),
    );
  } catch {
    patch({ error: "Could not store the tab layout." });
  }
}
function expand(dir: string) {
  patch({ expanded: [...new Set([...state.expanded, ...ancestors(join(dir, "_"))])] });
  remember();
}
function activate(id: string) {
  const tab = state.tabs.find((t) => t.id === id);
  if (!tab) return;
  patch({ activeId: id, draft: undefined });
  if (state.settings.reveal) expand(parent(tab.path));
  remember();
}
async function open(path: string, duplicate = false) {
  let tab = state.tabs.find((t) => t.path === path);
  if (!tab) {
    if (!current().has(path)) await refresh();
    tab = makeNote(await current().open(path));
    patch({ tabs: [...state.tabs, tab] });
  } else if (duplicate) {
    // All views of a file use the same document.
    if (tab.live) current().retain(tab.live);
    tab = { ...tab, id: crypto.randomUUID() };
    patch({ tabs: [...state.tabs, tab] });
  }
  activate(tab.id);
  patch({ dialog: undefined });
}
async function readTree() {
  const entries = state.vault ? await file<Entry[]>({ kind: "tree" }) : [];
  patch({ entries });
  return entries;
}
async function refresh() {
  if (state.vault) await current().refresh(await readTree());
}
function changeBuffer(live: LiveNote, values: Partial<Note>) {
  if (state.tabs.some((t) => t.live === live))
    patch({ tabs: state.tabs.map((t) => (t.live === live ? { ...t, ...values } : t)) });
}
/** A note was deleted, or turned out to be the same as one from another device. */
function replaceTabs(engine: VaultEngine, live: LiveNote, next: LiveNote | null) {
  const affected = state.tabs.filter((t) => t.live === live);
  if (!affected.length) return;
  const active = state.tabs.findIndex((t) => t.id === state.activeId);
  const tabs = state.tabs.flatMap((t) => {
    if (t.live !== live) return [t];
    engine.release(live);
    if (!next) return [];
    engine.retain(next);
    return [makeNote(next)]; // a new tab ID makes the editor load the other document
  });
  const lost = !next && affected.some((t) => t.id === state.activeId);
  patch({
    tabs,
    activeId: lost ? ((tabs[active] ?? tabs.at(-1))?.id ?? null) : next ? (tabs[active]?.id ?? null) : state.activeId,
    ...(next || removing.has(live.path) ? {} : { error: live.path + " was deleted outside this window." }),
  });
  remember();
}
/** Paths being deleted from this window. */
const removing = new Set<string>();

const timers = new Map<LiveNote, ReturnType<typeof setTimeout>>();
function schedule(live: LiveNote, engine: VaultEngine) {
  clearTimeout(timers.get(live));
  timers.delete(live);
  if (!live.dirty && !live.unstored) return;
  // With autosave off, keep open notes' edits in the app data, so a crash can't lose them.
  const inTab = isOpen(engine.vault) && live.pins > 0;
  const write = !inTab || state.settings.auto;
  timers.set(
    live,
    setTimeout(
      () => {
        timers.delete(live);
        void enqueue(() => (write ? save(live, engine) : engine.store(live))).catch(() => {});
      },
      inTab ? state.settings.delay : 500,
    ),
  );
}
async function save(live: LiveNote, engine: VaultEngine) {
  clearTimeout(timers.get(live));
  timers.delete(live);
  const wrote = live.dirty;
  try {
    await engine.save(live);
  } catch (e) {
    changeBuffer(live, { failure: String(e) });
    throw new Error(live.path + " — " + String(e));
  }
  changeBuffer(live, { doc: live.value, saved: live.saved, failure: undefined });
  if (live.dirty) schedule(live, engine);
  if (wrote && isOpen(engine.vault))
    patch({
      entries: state.entries.map((e) => (e.path === live.path ? { ...e, modified: Date.now() } : e)),
    });
}
async function flush() {
  for (const engine of engines.values()) {
    try {
      for (const live of engine.loaded()) if (live.dirty || live.unstored) await save(live, engine);
      await engine.flush();
    } catch (error) {
      // A problem in another vault must not block this one.
      if (isOpen(engine.vault)) throw error;
      console.error(error);
    }
  }
  checkClean();
}
function checkClean() {
  if (state.vault && state.tabs.some((t) => t.doc !== t.saved))
    throw new Error("Edits are still pending. Retry once saved.");
}
export function flushNotes() {
  return enqueue(flush);
}

async function switchTo(r: Registry, id: string | null) {
  const vault = r.vaults.find((v) => v.id === id);
  const next: Partial<Model> = {
    ...empty,
    vault,
    registry: r,
    ready: true,
    dialog: undefined,
    error: undefined,
  };
  const opened: LiveNote[] = [];
  if (vault) {
    const engine = await ensureEngine(vault.id);
    await engine.refresh(await file<Entry[]>({ kind: "tree" }, vault.id));
    // Read again: other devices' changes may have been applied just now.
    const entries = await file<Entry[]>({ kind: "tree" }, vault.id);
    const settings = parseSettings(await file({ kind: "settings" }, vault.id));
    const layout = workspace(vault.id);
    const tabs: Note[] = [];
    if (r.restore)
      for (const path of layout.paths) {
        if (entries.some((e) => !e.folder && e.path === path)) {
          try {
            const live = await engine.open(path);
            opened.push(live);
            tabs.push(makeNote(live));
          } catch (e) {
            next.error = String(e);
          }
        }
      }
    const active = tabs.find((t) => t.path === layout.active) ?? tabs[0];
    const expanded = settings.remember ? layout.expanded : [];
    if (settings.reveal && active) expanded.push(...ancestors(active.path));
    Object.assign(next, {
      entries,
      settings,
      tabs,
      activeId: active?.id ?? null,
      expanded: [...new Set(expanded)],
    });
  }
  const previous = state.vault && engines.get(state.vault.id);
  try {
    checkClean();
  } catch (error) {
    for (const live of opened) if (vault) engines.get(vault.id)?.release(live);
    throw error;
  }
  for (const tab of state.tabs) if (tab.live) previous?.release(tab.live);
  patch(next);
  announceVaults();
  if (!r.mobile)
    await invoke("watch", { id: vault?.id ?? null }).catch((error) =>
      // Not fatal: files are also checked when the window gains focus.
      console.warn("Not watching for outside changes:", error),
    );
}
/** The browser preview has no files, just documents in memory. */
function previewNote(path: string, doc: string) {
  const live = new LiveNote(crypto.randomUUID(), path);
  live.seed(doc, "disk");
  live.saved = doc;
  live.doc.on("update", () => {
    live.saved = live.value;
    changeBuffer(live, { doc: live.value, saved: live.value });
  });
  return makeNote(live);
}
let started = false;
export function start() {
  if (started) return;
  started = true;
  if (!native) {
    const tab = previewNote(
      "Preview.md",
      "# Lanote\n\nBrowser preview • Open the desktop app to use local vaults.",
    );
    patch({ tabs: [tab], activeId: tab.id, ready: true });
    return;
  }
  startDevices({
    vaults: () => state.registry.vaults.map((v) => ({ id: v.id, name: basename(v.path) })),
    engine: engineFor,
    engines: () => [...engines.values()],
    run: (task) => void enqueue(task).catch(() => {}),
    error: (error) => patch({ error }),
  });
  run(async () => {
    try {
      const r = await registry("list");
      patch({ registry: r });
      await switchTo(r, r.reopen ? r.last : null);
    } catch (e) {
      patch({ ready: true, dialog: "manage", error: String(e) });
    }
  });
}

function begin(folder = false, explicit?: string, original?: string) {
  if (!native) {
    const tab = previewNote("Untitled.md", "");
    patch({ tabs: [...state.tabs, tab], activeId: tab.id });
    return;
  }
  if (!state.vault) {
    patch({ dialog: "manage" });
    return;
  }
  const current = state.tabs.find((t) => t.id === state.activeId)?.path ?? "";
  const dir = original
    ? parent(original)
    : folder
      ? (explicit ?? "")
      : destination(state.settings, current, explicit);
  if (dir && !state.entries.some((e) => e.folder && e.path === dir)) {
    patch({ error: "The chosen folder is missing. Check Files and links." });
    return;
  }
  const name = original
    ? folder
      ? basename(original)
      : stem(original)
    : suggest(state.entries, dir, folder ? "New folder" : stem(state.settings.name) || "Untitled", folder);
  patch({ draft: { dir, folder, original, name }, dialog: undefined, error: undefined });
  expand(dir);
}
async function configure(settings: FileSettings) {
  await file({ kind: "configure", settings });
  patch({ settings });
  remember();
  for (const t of state.tabs) if (t.live) schedule(t.live, current());
}
function relabel(original: string, path: string) {
  const move = (p: string) => remap(p, original, path);
  patch({
    tabs: state.tabs.map((t) => ({ ...t, path: move(t.path), title: stem(move(t.path)) })),
    entries: state.entries.map((e) => ({ ...e, path: move(e.path) })),
    expanded: state.expanded.map(move),
  });
  remember();
}
async function remapPaths(original: string, path: string) {
  const move = (p: string) => remap(p, original, path);
  await current().moved(original, path);
  patch({ draft: undefined });
  relabel(original, path);
  if (move(state.settings.folder) !== state.settings.folder)
    await configure({ ...state.settings, folder: move(state.settings.folder) });
}

async function importNotes(directory: string, files: File[]) {
  const errors: string[] = [];
  let copied = 0;
  for (const source of files) {
    try {
      if (!/^.+\.md$/i.test(source.name) || /[\\/]/.test(source.name))
        throw new Error("Only Markdown files (.md) can be imported.");
      const bytes = await source.arrayBuffer();
      const content = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
      await file({ kind: "import", path: join(directory, source.name), content });
      copied++;
    } catch (error) {
      errors.push(source.name + " — " + String(error));
    }
  }
  if (copied) {
    expand(directory);
    await refresh();
  }
  patch({ error: errors.length ? errors.join(" · ") : undefined });
}

async function moveNote(path: string, directory: string) {
  if (parent(path) === directory) return;
  const target = join(directory, basename(path));
  if (state.tabs.some((t) => t.path === target)) throw new Error("A note at that path is already open.");
  const live = state.tabs.find((t) => t.path === path)?.live;
  if (live) await save(live, current());
  await file({ kind: "move", path, directory });
  await remapPaths(path, target);
  expand(directory);
  await refresh();
  patch({ error: undefined });
}

/** Move a note or folder to the vault's trash, here and on other devices. */
async function removePath(path: string) {
  const inside = state.tabs.filter((t) => t.path === path || t.path.startsWith(path + "/"));
  for (const t of inside) {
    if (t.live) await save(t.live, current());
    removing.add(t.path);
  }
  try {
    await file({ kind: "trash", path });
    await refresh();
  } finally {
    for (const t of inside) removing.delete(t.path);
  }
}

async function commit(d: Draft, value: string) {
  const { folder, dir, original } = d;
  if (value.trim() !== value || /[. ]$/.test(value))
    throw new Error("Remove leading or trailing spaces and trailing dots.");
  const base = folder ? value : value.replace(/\.md$/i, "");
  if (!base.trim() || base === "." || base === ".." || /[\\/]/.test(base))
    throw new Error("Enter a valid name.");
  if (base.trim() !== base || base.endsWith("."))
    throw new Error("Remove spaces or dots from the end of the name.");
  const name = base + (folder ? "" : ".md"),
    path = join(dir, name);
  if (path === original) {
    patch({ draft: undefined });
    return;
  }
  if (original) {
    await flush();
    await file({ kind: "rename", path: original, name });
    await remapPaths(original, path);
  } else {
    await file({ kind: "new", path, folder });
    patch({ draft: undefined });
    if (folder) expand(path);
    else await open(path);
  }
  await refresh();
}
export const actions = {
  patch,
  begin,
  activate,
  renameActive: () => {
    const t = state.tabs.find((t) => t.id === state.activeId);
    if (t && state.vault) begin(false, undefined, t.path);
  },
  copyPath: async (path?: string, relative = false) => {
    const p = path ?? state.tabs.find((t) => t.id === state.activeId)?.path;
    const root = state.vault?.path;
    if (!p || !root) return;
    const absolute = root.includes("\\") ? root + "\\" + p.split("/").join("\\") : root + "/" + p;
    try {
      await navigator.clipboard.writeText(relative ? p : absolute);
    } catch (e) {
      patch({ error: String(e) });
    }
  },
  newNote: () => begin(),
  importNotes: (directory: string, files: File[]) => run(() => importNotes(directory, files)),
  moveNote: (path: string, directory: string) => run(() => moveNote(path, directory)),
  commit: (value: string) => {
    const d = state.draft;
    if (!d) return;
    run(async () => {
      if (state.draft !== d) return;
      try {
        await commit(d, value);
      } catch (e) {
        if (state.draft === d) patch({ draft: { ...d, name: value, error: String(e) } });
        else throw e;
      }
    });
  },
  remove: (path: string) => run(() => removePath(path)),
  open: (path: string, duplicate = false) => run(() => open(path, duplicate)),
  refresh: () => run(refresh),
  save: () => {
    const tab = state.tabs.find((t) => t.id === state.activeId);
    const live = tab?.live;
    if (live && native) run(() => save(live, current()));
  },
  /** Drop unsaved edits and take the file's version. */
  reload: (path: string) =>
    run(async () => {
      const live = state.tabs.find((t) => t.path === path)?.live;
      if (!live) return;
      await current().reload(live);
      changeBuffer(live, { doc: live.value, saved: live.saved, failure: undefined });
      patch({ error: undefined });
    }),
  updateDoc: (id: string, doc: string) => {
    const live = state.tabs.find((t) => t.id === id)?.live;
    if (live) applyText(live.text, toLf(doc), "edit");
  },
  close: (id: string) =>
    run(async () => {
      const index = state.tabs.findIndex((t) => t.id === id);
      if (index < 0) return;
      const live = state.tabs[index].live;
      if (live && native) await save(live, current());
      const tab = state.tabs.find((t) => t.id === id);
      if (tab && tab.saved !== tab.doc) throw new Error("Still editing. Retry close.");
      const tabs = state.tabs.filter((t) => t.id !== id);
      if (live && native) current().release(live);
      patch({
        tabs,
        activeId: id === state.activeId ? ((tabs[index] ?? tabs[index - 1])?.id ?? null) : state.activeId,
      });
      remember();
    }),
  cycle: (dir: 1 | -1) => {
    const tabs = state.tabs;
    if (tabs.length)
      activate(tabs[(tabs.findIndex((t) => t.id === state.activeId) + dir + tabs.length) % tabs.length].id);
  },
  expand: (expanded: string[]) => {
    patch({ expanded });
    remember();
  },
  configure: (values: Partial<FileSettings>) => run(() => configure({ ...state.settings, ...values })),
  preferences: (values: Partial<Registry>) =>
    run(async () => {
      const { directory, reopen, restore } = { ...state.registry, ...values };
      patch({ registry: await registry("preferences", { directory, reopen, restore }) });
    }),
  pick: () => invoke<string | null>("pick_directory"),
  renameVault: (id: string, name: string) =>
    enqueue(async () => {
      await flush();
      const r = await registry("renameVault", { id, name });
      announceVaults();
      patch({ registry: r, vault: r.vaults.find((v) => v.id === state.vault?.id), error: undefined });
    }),
  manage: (
    op: "select" | "register" | "create",
    values: { id?: string; path?: string; directory?: string; name?: string } = {},
  ) =>
    run(async () => {
      await flush();
      const r = await registry(op, values);
      patch({ registry: r });
      await switchTo(r, r.last);
    }),
  /** Make a local folder for another device's vault. Its notes arrive over the connection. */
  join: (id: string, name: string) =>
    enqueue(async () => {
      await flush();
      const r = await registry("join", { id, name });
      patch({ registry: r });
      await switchTo(r, r.last);
    }),
  reveal: (path = "", id = state.vault?.id) =>
    run(async () => {
      await file({ kind: "reveal", path }, id);
    }),
};
export type NoteActions = typeof actions;
