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

export type Vault = { id: string; path: string };
type Registry = {
  vaults: Vault[];
  last: string | null;
  directory: string;
  reopen: boolean;
  restore: boolean;
  mobile: boolean;
};
export type Note = { id: string; path: string; title: string; doc: string; saved: string; failure?: string };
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
const makeNote = (path: string, doc: string): Note => ({
  id: crypto.randomUUID(),
  path,
  title: stem(path),
  doc,
  saved: doc,
});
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
    tab = makeNote(path, await file<string>({ kind: "read", path }));
    patch({ tabs: [...state.tabs, tab] });
  } else if (duplicate) {
    // All views of a file use the same buffer.
    tab = { ...tab, id: crypto.randomUUID() };
    patch({ tabs: [...state.tabs, tab] });
  }
  activate(tab.id);
  patch({ dialog: undefined });
}
async function refresh() {
  if (state.vault) patch({ entries: await file<Entry[]>({ kind: "tree" }) });
}
function changeBuffer(path: string, values: Partial<Note>) {
  patch({ tabs: state.tabs.map((t) => (t.path === path ? { ...t, ...values } : t)) });
}
const timers = new Map<string, number>();
function schedule(tab: Note) {
  clearTimeout(timers.get(tab.path));
  if (state.settings.auto && state.vault && tab.doc !== tab.saved) {
    const vault = state.vault.id;
    timers.set(
      tab.path,
      window.setTimeout(
        () =>
          run(async () => {
            if (state.vault?.id === vault) await save(tab.path);
          }),
        state.settings.delay,
      ),
    );
  }
}
async function save(path: string) {
  clearTimeout(timers.get(path));
  timers.delete(path);
  const tab = state.tabs.find((t) => t.path === path);
  if (!tab || tab.doc === tab.saved || !state.vault) return;
  try {
    const content = tab.saved.includes("\r\n") ? tab.doc.replace(/\r?\n/g, "\r\n") : tab.doc;
    await file({ kind: "save", path, previous: tab.saved, content });
    changeBuffer(path, {
      saved: content,
      failure: undefined,
      ...(state.tabs.find((t) => t.path === path)?.doc === tab.doc ? { doc: content } : {}),
    });
    const current = state.tabs.find((t) => t.path === path);
    if (current && current.saved !== current.doc) schedule(current);
    patch({ entries: state.entries.map((e) => (e.path === path ? { ...e, modified: Date.now() } : e)) });
  } catch (e) {
    changeBuffer(path, { failure: String(e) });
    throw new Error(path + " — " + String(e));
  }
}
async function flush() {
  for (const path of new Set(state.tabs.map((t) => t.path))) await save(path);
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
  if (vault) {
    const entries = await file<Entry[]>({ kind: "tree" }, vault.id);
    const settings = parseSettings(await file({ kind: "settings" }, vault.id));
    const layout = workspace(vault.id);
    const tabs: Note[] = [];
    if (r.restore)
      for (const path of layout.paths) {
        if (entries.some((e) => !e.folder && e.path === path)) {
          try {
            tabs.push(makeNote(path, await file<string>({ kind: "read", path }, vault.id)));
          } catch (e) {
            next.error = String(e);
          }
        }
      }
    const current = tabs.find((t) => t.path === layout.active) ?? tabs[0];
    const expanded = settings.remember ? layout.expanded : [];
    if (settings.reveal && current) expanded.push(...ancestors(current.path));
    Object.assign(next, {
      entries,
      settings,
      tabs,
      activeId: current?.id ?? null,
      expanded: [...new Set(expanded)],
    });
  }
  checkClean();
  patch(next);
}
let started = false;
export function start() {
  if (started) return;
  started = true;
  if (!native) {
    const tab = makeNote(
      "Preview.md",
      "# Lanote\n\nBrowser preview • Open the desktop app to use local vaults.",
    );
    patch({ tabs: [tab], activeId: tab.id, ready: true });
    return;
  }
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
    const tab = makeNote("Untitled.md", "");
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
  for (const t of state.tabs) schedule(t);
}
async function remapPaths(original: string, path: string) {
  const move = (p: string) => remap(p, original, path);
  patch({
    draft: undefined,
    tabs: state.tabs.map((t) => ({ ...t, path: move(t.path), title: stem(move(t.path)) })),
    entries: state.entries.map((e) => ({ ...e, path: move(e.path) })),
    expanded: state.expanded.map(move),
  });
  remember();
  for (const t of state.tabs) schedule(t);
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
  await save(path);
  await file({ kind: "move", path, directory });
  await remapPaths(path, target);
  expand(directory);
  await refresh();
  patch({ error: undefined });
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
  open: (path: string, duplicate = false) => run(() => open(path, duplicate)),
  refresh: () => run(refresh),
  save: () => {
    const tab = state.tabs.find((t) => t.id === state.activeId);
    if (tab) run(() => save(tab.path));
  },
  reload: (path: string) =>
    run(async () => {
      const previous = state.tabs.find((t) => t.path === path)?.doc;
      const disk = await file<string>({ kind: "read", path });
      if (previous !== state.tabs.find((t) => t.path === path)?.doc)
        throw new Error("File edited while reloading.");
      const active = state.tabs.find((t) => t.id === state.activeId);
      const tabs = state.tabs.map((t) => (t.path === path ? makeNote(path, disk) : t));
      patch({ tabs, activeId: active ? tabs[state.tabs.indexOf(active)].id : null, error: undefined });
    }),
  updateDoc: (id: string, doc: string) => {
    const tab = state.tabs.find((t) => t.id === id);
    if (!tab) return;
    if (!native) {
      patch({ tabs: state.tabs.map((t) => (t.id === id ? { ...t, doc, saved: doc } : t)) });
      return;
    }
    changeBuffer(tab.path, { doc, failure: undefined });
    schedule({ ...tab, doc });
  },
  close: (id: string) =>
    run(async () => {
      const index = state.tabs.findIndex((t) => t.id === id);
      if (index < 0) return;
      const path = state.tabs[index].path;
      await save(path);
      const tab = state.tabs.find((t) => t.id === id);
      if (tab && tab.saved !== tab.doc) throw new Error("Still editing. Retry close.");
      const tabs = state.tabs.filter((t) => t.id !== id);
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
  reveal: (path = "", id = state.vault?.id) =>
    run(async () => {
      await file({ kind: "reveal", path }, id);
    }),
};
export type NoteActions = typeof actions;
