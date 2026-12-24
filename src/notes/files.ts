export type Entry = { path: string; folder: boolean; created: number; modified: number };
export type FileSettings = {
  location: "root" | "current" | "specific";
  folder: string;
  name: string;
  auto: boolean;
  delay: number;
  extensions: boolean;
  hidden: boolean;
  sort: "name" | "created" | "modified";
  descending: boolean;
  foldersFirst: boolean;
  reveal: boolean;
  remember: boolean;
};
export const defaults: FileSettings = {
  location: "root",
  folder: "",
  name: "Untitled",
  auto: true,
  delay: 1000,
  extensions: false,
  hidden: false,
  sort: "name",
  descending: false,
  foldersFirst: true,
  reveal: true,
  remember: true,
};
export function parseSettings(raw: unknown) {
  const result = { ...defaults };
  if (!raw || typeof raw !== "object") return result;
  for (const k of Object.keys(defaults) as (keyof FileSettings)[]) {
    const v = (raw as FileSettings)[k];
    if (typeof v === typeof defaults[k]) Object.assign(result, { [k]: v });
  }
  if (!["name", "created", "modified"].includes(result.sort)) result.sort = "name";
  if (!["root", "current", "specific"].includes(result.location)) result.location = "root";
  if (![250, 500, 1000, 2000, 5000].includes(result.delay)) result.delay = 1000;
  return result;
}
export const parent = (path: string) => path.substring(0, path.lastIndexOf("/"));
export const basename = (path: string) => path.split(/[\\/]/).pop() ?? "";
export const stem = (path: string) => basename(path).replace(/\.md$/i, "");
export const join = (dir: string, name: string) => (dir ? dir + "/" + name : name);
export const remap = (p: string, from: string, to: string) =>
  p === from || p.startsWith(from + "/") ? to + p.slice(from.length) : p;
export function ancestors(path: string) {
  const parts = path.split("/");
  parts.pop();
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}
export function destination(settings: FileSettings, active: string, explicit?: string) {
  return (
    explicit ??
    (settings.location === "current"
      ? parent(active)
      : settings.location === "specific"
        ? settings.folder
        : "")
  );
}
export function suggest(entries: Entry[], dir: string, base: string, folder: boolean) {
  const taken = new Set(entries.map((e) => e.path.toLowerCase()));
  let candidate = base;
  for (let i = 1; taken.has(join(dir, candidate + (folder ? "" : ".md")).toLowerCase()); i++)
    candidate = base + " " + i;
  return candidate;
}
export function compareEntries(s: FileSettings) {
  return (a: Entry, b: Entry) => {
    if (s.foldersFirst && a.folder !== b.folder) return a.folder ? -1 : 1;
    const diff = s.sort === "name" ? 0 : a[s.sort] - b[s.sort];
    return (
      (s.descending ? -1 : 1) *
      (diff || a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: "base" }))
    );
  };
}
/** Notes whose path has every word of the query: matching names first, then the most recent. */
export function searchNotes(entries: Entry[], query: string, hidden = false) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  return entries
    .filter((e) => !e.folder && (hidden || !/(^|\/)\./.test(e.path)) && has(e.path.replace(/\.md$/i, "")))
    .sort((a, b) => Number(has(stem(b.path))) - Number(has(stem(a.path))) || b.modified - a.modified);
}
