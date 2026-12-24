import * as Y from "yjs";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import { fromBase64, toBase64 } from "lib0/buffer";
import { applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import { basename, type Entry } from "../notes/files.ts";
import { LiveNote } from "./liveNote.ts";
import { applyText, contentOf, docFrom, isNewer, textOf, toDisk, toLf, usesCrlf } from "./text.ts";

/** What the engine needs from the app. Tests pass an in-memory one. */
export type Host = {
  file<T>(action: object): Promise<T>;
  loadState(key: string): Promise<Uint8Array | null>;
  storeState(key: string, data: Uint8Array): Promise<void>;
  /** Run a task after the filesystem operations already queued. */
  run(task: () => Promise<void>): void;
  /** Text changed. The host decides when to save. */
  changed(note: LiveNote): void;
  /** The file now belongs to `next`, or is gone if null. */
  replaced(note: LiveNote, next: LiveNote | null): void;
  moved(from: string, to: string): void;
  /** Files changed on disk because of another device. */
  filesChanged(): void;
  /** Resolves once the message has left this device. */
  send(peer: string, message: Uint8Array): void | Promise<void>;
  /** A device has caught up with this vault. */
  synced(): void;
  progress(done: number, total: number): void;
  error(message: string): void;
};

/** Update origins. Anything else (a Peer, CodeMirror) is an edit that can be sent at once. */
const DISK = "disk";
const LOCAL = "local";
class Peer {
  readonly id: string;
  /** Awareness clients seen from this device, per note, to clear when it disconnects. */
  readonly clients = new Map<string, Set<number>>();
  /** Everything the other side was missing has been sent, and the reverse. */
  sent = false;
  received = false;
  constructor(id: string) {
    this.id = id;
  }
}

const Message = { state: 0, update: 1, done: 2, awareness: 3 } as const;
const INDEX = "index";
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const IDLE_MS = 30_000;
const SETTLE_MS = 100;

type Meta = Y.Map<string>;

const fold = (path: string) => path.normalize("NFC").toLowerCase();
const validPath = (path: unknown): path is string =>
  typeof path === "string" &&
  /\.md$/i.test(path) &&
  path.length < 1024 &&
  // Rust checks the path again before touching the disk.
  path.split("/").every((part) => part && part !== "." && part !== ".." && !/[\\:*?"<>|\0]/.test(part));
const withSuffix = (path: string, suffix: string) => path.replace(/(\.md)$/i, ` (${suffix})$1`);

/**
 * Keeps one vault's files, their Yjs documents and the other devices in step.
 *
 * `notes` is the shared index: note ID -> path, or a deletion mark. `placed` is
 * this device's own record of which file holds which note. Comparing `placed`
 * with the disk finds local changes; comparing it with `notes` finds what other
 * devices changed.
 *
 * Methods that return a promise touch the disk: call them from the host's queue.
 */
export class VaultEngine {
  readonly vault: string;
  private readonly host: Host;
  private readonly index = new Y.Doc();
  private readonly notes = this.index.getMap<Meta>("notes");
  private readonly placed = new Map<string, string>();
  private readonly live = new Map<string, LiveNote>();
  private readonly peers = new Map<string, Peer>();
  private readonly modified = new Map<string, number>();
  /** Notes to check for an edit that should undo a deletion. */
  private readonly touched = new Set<string>();
  private indexUnstored = false;
  private remoteIndex = false;
  private settleTimer?: ReturnType<typeof setTimeout>;
  private sweepTimer?: ReturnType<typeof setTimeout>;
  private closed = false;
  user = { name: "This device", color: "#3b82f6", colorLight: "#3b82f633" };

  constructor(vault: string, host: Host) {
    this.vault = vault;
    this.host = host;
  }

  async start() {
    const record = await this.host.loadState(INDEX);
    if (record) {
      const d = decoding.createDecoder(record);
      Y.applyUpdate(this.index, decoding.readVarUint8Array(d));
      const placed = JSON.parse(decoding.readVarString(d)) as Record<string, string>;
      for (const [id, path] of Object.entries(placed)) this.placed.set(id, path);
    }
    this.index.on("update", (update: Uint8Array, origin: unknown) => {
      this.indexUnstored = true;
      this.broadcast(this.encodeUpdate(INDEX, update), origin);
    });
    this.notes.observeDeep((events, transaction) => {
      for (const event of events) {
        if (event.path.length) this.touched.add(String(event.path[0]));
        else for (const id of event.keys.keys()) this.touched.add(id);
      }
      if (transaction.origin instanceof Peer) {
        this.remoteIndex = true;
        this.scheduleSettle();
      }
    });
  }
  close() {
    this.closed = true;
    clearTimeout(this.settleTimer);
    clearTimeout(this.sweepTimer);
    for (const note of this.live.values()) note.destroy();
    this.live.clear();
    this.index.destroy();
  }

  // --- Notes -------------------------------------------------------------

  private idAt(path: string) {
    for (const [id, p] of this.placed) if (p === path) return id;
  }
  loaded() {
    return [...this.live.values()];
  }
  has(path: string) {
    return this.idAt(path) !== undefined;
  }
  /** Load a note for a tab. Call `release` when the tab closes. */
  async open(path: string) {
    const id = this.idAt(path);
    if (!id) throw new Error(path + " is not in this vault.");
    const note = await this.load(id);
    this.retain(note);
    return note;
  }
  retain(note: LiveNote) {
    note.pins++;
    if (note.hasAwareness && !note.awareness.getLocalState())
      note.awareness.setLocalState({ user: this.user });
  }
  release(note: LiveNote) {
    note.pins = Math.max(0, note.pins - 1);
    note.used = Date.now();
    if (!note.pins && note.hasAwareness) note.awareness.setLocalState(null);
    this.scheduleSweep();
  }

  private async load(id: string) {
    const known = this.live.get(id);
    if (known) {
      known.used = Date.now();
      return known;
    }
    const path = this.placed.get(id);
    const note = new LiveNote(id, path ?? "");
    const record = await this.host.loadState(id);
    const raw = path === undefined ? null : await this.host.file<string>({ kind: "read", path });
    if (record) {
      const d = decoding.createDecoder(record);
      const state = decoding.readVarUint8Array(d);
      Y.applyUpdate(note.doc, state);
      while (decoding.hasContent(d)) {
        const base = decoding.readVarUint8Array(d);
        note.bases.push(base.length ? base : state);
      }
    }
    if (raw !== null) {
      if (note.available) await this.mergeDisk(note, raw);
      else {
        // First time Yjs sees this file. Store it before anyone else can see it:
        // seeding the same text twice would double the note.
        note.raw = raw;
        note.saved = toLf(raw);
        note.seed(note.saved, DISK);
        note.bases = [note.state];
        await this.store(note);
        this.broadcast(this.encodeUpdate(id, note.state));
      }
    }
    note.doc.on("update", (update: Uint8Array, origin: unknown) => {
      note.unstored = true;
      // Disk edits are sent after they are stored (see mergeDisk).
      if (origin !== DISK) this.broadcast(this.encodeUpdate(id, update), origin);
      if (origin instanceof Peer) {
        this.touched.add(id);
        if (!this.placed.has(id) || this.notes.get(id)?.get("deleted")) this.scheduleSettle();
      }
      if (this.placed.has(id)) this.host.changed(note);
    });
    note.onAwareness = (awareness) => {
      awareness.setLocalStateField("user", this.user);
      awareness.on(
        "update",
        (change: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
          const clients = [...change.added, ...change.updated, ...change.removed];
          if (origin instanceof Peer) {
            const seen = origin.clients.get(id) ?? new Set();
            for (const client of clients) if (client !== awareness.clientID) seen.add(client);
            origin.clients.set(id, seen);
          }
          this.broadcast(this.encodeAwareness(id, encodeAwarenessUpdate(awareness, clients)), origin);
        },
      );
    };
    this.live.set(id, note);
    this.scheduleSweep();
    if (this.placed.has(id) && note.dirty) this.host.changed(note);
    return note;
  }

  /** Take in the file's current content, merging edits made outside Lanote. */
  private async mergeDisk(note: LiveNote, raw: string) {
    const disk = toLf(raw);
    note.raw = raw;
    note.saved = disk;
    // We wrote this ourselves; our document may simply be ahead of it.
    const base = note.bases.find((state) => textOf(state) === disk);
    if (base) {
      note.bases = [base];
      return;
    }
    if (disk === note.value) note.bases = [note.state];
    else {
      // Replay the outside edit on the version it was made from, then merge.
      const doc = docFrom(note.bases.at(-1) ?? note.state);
      const before = Y.encodeStateVector(doc);
      applyText(contentOf(doc), disk, DISK);
      const update = Y.encodeStateAsUpdate(doc, before);
      note.bases = [Y.encodeStateAsUpdate(doc)];
      doc.destroy();
      Y.applyUpdate(note.doc, update, DISK);
      // Store first: after a crash, the same edit must not be found and sent again.
      await this.store(note);
      this.broadcast(this.encodeUpdate(note.id, update));
      return;
    }
    await this.store(note);
  }

  async store(note: LiveNote) {
    const state = note.state;
    const e = encoding.createEncoder();
    encoding.writeVarUint8Array(e, state);
    for (const base of note.bases) {
      const same = base.length === state.length && base.every((byte, i) => byte === state[i]);
      encoding.writeVarUint8Array(e, same ? new Uint8Array() : base);
    }
    note.unstored = false;
    try {
      await this.host.storeState(note.id, encoding.toUint8Array(e));
    } catch (error) {
      note.unstored = true;
      throw error;
    }
  }

  /** Write a note to its file. Typing can continue meanwhile. */
  async save(note: LiveNote) {
    for (let attempt = 0; ; attempt++) {
      const text = note.value;
      if (!this.placed.has(note.id)) return;
      if (text === note.saved) {
        if (note.unstored) await this.store(note);
        return;
      }
      const content = toDisk(text, usesCrlf(note.raw));
      const state = note.state;
      // Record both possible disk versions first, so a crash at any point is
      // never mistaken for an outside edit.
      note.bases = [note.bases.at(-1) ?? state, state];
      await this.store(note);
      try {
        await this.host.file({ kind: "save", path: note.path, previous: note.raw, content });
      } catch (error) {
        const raw = await this.host.file<string>({ kind: "read", path: note.path }).catch(() => note.raw);
        if (raw === note.raw || attempt >= 3) throw error;
        // `state` never reached the disk: the outside edit started from the older base.
        note.bases = note.bases.slice(0, 1);
        await this.mergeDisk(note, raw);
        continue;
      }
      note.raw = content;
      note.saved = text;
      note.bases = [state];
      return;
    }
  }
  /** Drop this device's unsaved edits in favour of the file. */
  async reload(note: LiveNote) {
    const raw = await this.host.file<string>({ kind: "read", path: note.path });
    note.raw = raw;
    note.saved = toLf(raw);
    applyText(note.text, note.saved, LOCAL);
    note.bases = [note.state];
    await this.store(note);
  }
  async flush() {
    for (const note of this.loaded()) if (note.dirty || note.unstored) await this.save(note);
    await this.storeIndex();
  }

  private async storeIndex() {
    if (!this.indexUnstored) return;
    const e = encoding.createEncoder();
    encoding.writeVarUint8Array(e, Y.encodeStateAsUpdate(this.index));
    encoding.writeVarString(e, JSON.stringify(Object.fromEntries(this.placed)));
    this.indexUnstored = false;
    try {
      await this.host.storeState(INDEX, encoding.toUint8Array(e));
    } catch (error) {
      this.indexUnstored = true;
      throw error;
    }
  }
  private place(id: string, path: string | null) {
    this.indexUnstored = true;
    const note = this.live.get(id);
    if (path === null) this.placed.delete(id);
    else {
      this.placed.set(id, path);
      if (note) note.path = path;
    }
  }

  // --- Local file changes -> index -----------------------------------------

  /** The app renamed or moved a file or folder. */
  async moved(from: string, to: string) {
    this.index.transact(() => {
      for (const [id, path] of [...this.placed]) {
        if (path !== from && !path.startsWith(from + "/")) continue;
        const next = to + path.slice(from.length);
        this.place(id, next);
        this.notes.get(id)?.set("path", next);
      }
    }, LOCAL);
    await this.storeIndex();
  }

  /** Compare the vault's files with what we knew, then bring in other devices' changes. */
  async refresh(entries: Entry[]) {
    await this.scan(entries);
    await this.settle();
  }
  private async scan(entries: Entry[]) {
    const files = new Map(entries.filter((e) => !e.folder).map((e) => [e.path, e]));
    const missing = new Map([...this.placed].filter(([, path]) => !files.has(path)));
    const known = new Set(this.placed.values());
    const fresh = [...files.keys()].filter((path) => !known.has(path));
    const added: string[] = [];
    const announced = new Map<string, string[]>();
    if (fresh.length)
      for (const [id, meta] of this.notes) {
        const path = meta.get("path");
        if (path && !this.placed.has(id) && !meta.get("deleted"))
          announced.set(path, [...(announced.get(path) ?? []), id]);
      }
    const texts = new Map<string, string | null>();
    if (fresh.length) for (const id of missing.keys()) texts.set(id, await this.diskText(id));

    for (const path of fresh) {
      // A file that moved outside Lanote keeps its identity if its text still matches.
      let id: string | undefined;
      const waiting = announced.get(path) ?? [];
      if (missing.size || waiting.length) {
        const text = toLf(await this.host.file<string>({ kind: "read", path }).catch(() => "\0"));
        for (const [candidate, old] of missing) {
          const before = texts.get(candidate);
          if (before !== text || (!text && basename(old) !== basename(path))) continue;
          id = candidate;
          missing.delete(candidate);
          this.place(id, path);
          this.notes.get(id)?.set("path", path);
          this.host.moved(old, path);
          break;
        }
        // Written for another device just before a crash: the index already has it.
        for (const candidate of id ? [] : waiting) {
          const note = await this.load(candidate);
          if (!note.available || note.value !== text) continue;
          id = candidate;
          this.place(id, path);
          note.raw = await this.host.file<string>({ kind: "read", path });
          note.saved = text;
          note.bases = [note.state];
          await this.store(note);
          if (note.dirty) this.host.changed(note);
          break;
        }
      }
      if (!id) {
        id = crypto.randomUUID();
        this.place(id, path);
        added.push(id);
      }
    }
    if (added.length)
      this.index.transact(() => {
        for (const id of added) {
          const meta = new Y.Map<string>();
          meta.set("path", this.placed.get(id)!);
          this.notes.set(id, meta);
        }
      }, LOCAL);

    for (const [id] of missing) {
      const note = this.live.get(id);
      this.place(id, null);
      if (note?.dirty) continue; // unsaved edits win: settle() writes the file again
      this.notes.get(id)?.set("deleted", toBase64(await this.vectorOf(id)));
      if (note) this.host.replaced(note, null);
    }

    // Outside edits. Unloaded notes are compared when they are next loaded, but
    // connected devices should hear about them now.
    for (const [id, path] of [...this.placed]) {
      const time = files.get(path)?.modified ?? 0;
      const changed = this.modified.get(id) !== time;
      this.modified.set(id, time);
      if (!changed) continue;
      const note = this.live.get(id);
      try {
        if (note) {
          const raw = await this.host.file<string>({ kind: "read", path });
          if (raw !== note.raw) {
            await this.mergeDisk(note, raw);
            this.host.changed(note);
          }
        } else if (this.peers.size) await this.load(id);
      } catch (error) {
        // One unreadable file must not stop the rest of the vault.
        this.host.error(path + " — " + String(error));
      }
    }
    await this.storeIndex();
  }
  /** The text last known to be in a note's file, without reading the file. */
  private async diskText(id: string) {
    const note = this.live.get(id);
    if (note) return note.saved;
    const record = await this.host.loadState(id);
    if (!record) return null;
    const d = decoding.createDecoder(record);
    const state = decoding.readVarUint8Array(d);
    let base = state;
    while (decoding.hasContent(d)) {
      const next = decoding.readVarUint8Array(d);
      base = next.length ? next : state;
    }
    return textOf(base);
  }
  private async vectorOf(id: string) {
    const note = this.live.get(id);
    if (note) return note.vector;
    const record = await this.host.loadState(id);
    if (!record) return Y.encodeStateVector(new Y.Doc());
    return Y.encodeStateVectorFromUpdate(decoding.readVarUint8Array(decoding.createDecoder(record)));
  }

  // --- Index -> local files --------------------------------------------------

  private scheduleSettle() {
    if (this.closed) return;
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => {
      this.settleTimer = undefined;
      this.host.run(async () => {
        if (!this.closed) await this.settle();
      });
    }, SETTLE_MS);
  }
  /** Make the files match the index. Every device reaches the same result on its own. */
  private async settle() {
    let wrote = false;
    for (let round = 0; round < 5; round++) {
      await this.revive();
      if (this.remoteIndex) {
        this.remoteIndex = false; // may be set again while we wait
        if (!(await this.resolveNames())) this.remoteIndex = true;
      }
      const result = await this.apply();
      wrote ||= result.wrote;
      if (!result.again && !this.touched.size) break;
    }
    for (const note of this.loaded()) if (note.unstored && !this.placed.has(note.id)) await this.store(note);
    await this.storeIndex();
    if (wrote) this.host.filesChanged();
  }
  /** An edit that the deleting device hadn't seen brings the note back. */
  private async revive() {
    const ids = [...this.touched];
    this.touched.clear();
    for (const id of ids) {
      const meta = this.notes.get(id);
      const mark = meta?.get("deleted");
      if (!meta || !mark) continue;
      const note = await this.load(id);
      if (note.available && isNewer(note.vector, fromBase64(mark))) {
        this.index.transact(() => meta.delete("deleted"), LOCAL);
        this.remoteIndex = true; // its old name may be taken by now
      }
    }
  }
  /** Two notes with one path: merge identical ones, rename the others. False = a note hasn't arrived yet. */
  private async resolveNames() {
    const paths = new Map<string, string[]>();
    for (const [id, meta] of this.notes) {
      const path = meta.get("path");
      if (meta.get("deleted") || typeof path !== "string") continue;
      const key = fold(path);
      paths.set(key, [...(paths.get(key) ?? []), id]);
    }
    let complete = true;
    for (const ids of paths.values()) {
      if (ids.length < 2) continue;
      const group = await Promise.all(ids.sort().map((id) => this.load(id)));
      if (!group.every((note) => note.available)) {
        complete = false;
        continue;
      }
      this.index.transact(() => {
        for (const note of group.slice(1)) {
          const meta = this.notes.get(note.id)!;
          // Names differing only in case can be two real files here: never merge those.
          const same = meta.get("path") === this.notes.get(group[0].id)!.get("path");
          if (same && note.value === group[0].value) meta.set("deleted", toBase64(note.vector));
          else meta.set("path", withSuffix(meta.get("path")!, "conflict " + note.id.slice(0, 4)));
        }
      }, LOCAL);
    }
    return complete;
  }
  private async apply() {
    let wrote = false;
    let again = false;
    const unplaced = () =>
      [...this.notes].filter(([id, meta]) => !this.placed.has(id) && !meta.get("deleted"));

    for (const [id, path] of [...this.placed]) {
      const mark = this.notes.get(id)?.get("deleted");
      if (!mark) continue;
      const note = await this.load(id); // also merges outside edits we hadn't seen
      if (isNewer(note.vector, fromBase64(mark))) {
        this.touched.add(id);
        again = true;
        continue;
      }
      const heir = unplaced().find(([, meta]) => meta.get("path") === path);
      const next = heir && (await this.load(heir[0]));
      if (next?.available && next.value === note.saved) {
        // Both devices had this file. It stays; only its identity changes.
        this.place(id, null);
        this.place(next.id, path);
        next.raw = note.raw;
        next.saved = note.saved;
        next.bases = [next.state];
        await this.store(next);
        this.host.replaced(note, next);
        if (next.dirty) this.host.changed(next);
      } else {
        await this.host.file({ kind: "trash", path });
        this.place(id, null);
        this.host.replaced(note, null);
        wrote = true;
      }
    }

    let moves = [...this.placed].filter(([id, path]) => {
      const target = this.notes.get(id)?.get("path");
      return target !== undefined && target !== path && this.usable(target);
    });
    for (;;) {
      const taken = new Set([...this.placed.values()].map(fold));
      const moving = new Set(moves.map(([id]) => id));
      const fixed = new Set([...this.placed].filter(([id]) => !moving.has(id)).map(([, path]) => fold(path)));
      // Blocked by a note that stays put: resolveNames() renames one of them later.
      moves = moves.filter(([id]) => !fixed.has(fold(this.notes.get(id)!.get("path")!)));
      if (!moves.length) break;
      const free = moves.filter(([id, path]) => {
        const target = fold(this.notes.get(id)!.get("path")!);
        return !taken.has(target) || target === fold(path);
      });
      // Notes swapping names: park one under a temporary name first.
      const parking = !free.length;
      for (const [id, path] of parking ? moves.slice(0, 1) : free) {
        const to = parking ? withSuffix(path, "moving " + id.slice(0, 4)) : this.notes.get(id)!.get("path")!;
        try {
          await this.host.file({ kind: "relocate", from: path, to });
        } catch (error) {
          this.host.error(path + " — " + String(error));
          moves = moves.filter(([other]) => other !== id);
          continue;
        }
        this.place(id, to);
        this.host.moved(path, to);
        wrote = true;
      }
      const left = new Set(moves.map(([id]) => id));
      moves = [...this.placed].filter(
        ([id, path]) => left.has(id) && this.notes.get(id)!.get("path") !== path,
      );
    }

    const taken = new Set([...this.placed.values()].map(fold));
    for (const [id, meta] of unplaced()) {
      const path = meta.get("path");
      if (!this.usable(path) || taken.has(fold(path))) continue;
      const note = await this.load(id);
      if (!note.available) continue; // its text is still on the way
      const text = note.value;
      const state = note.state;
      note.bases = [state];
      await this.store(note);
      try {
        await this.host.file({ kind: "place", path, content: text });
      } catch (error) {
        this.host.error(path + " — " + String(error));
        continue;
      }
      taken.add(fold(path));
      note.raw = note.saved = text;
      this.place(id, path);
      if (note.dirty) this.host.changed(note); // edited while we were writing
      wrote = true;
    }
    return { wrote, again };
  }
  private usable(path: unknown): path is string {
    return validPath(path);
  }

  private scheduleSweep() {
    if (this.sweepTimer || this.closed) return;
    this.sweepTimer = setTimeout(() => {
      this.sweepTimer = undefined;
      this.host.run(async () => {
        for (const [id, note] of this.live) {
          if (note.pins || Date.now() - note.used < IDLE_MS || note.unstored) continue;
          if (this.placed.has(id) && note.dirty) continue;
          this.live.delete(id);
          note.destroy();
        }
        if (this.live.size) this.scheduleSweep();
      });
    }, IDLE_MS);
    // Node only: don't keep a finished test running.
    (this.sweepTimer as { unref?: () => void }).unref?.();
  }

  // --- Other devices -----------------------------------------------------------

  private encode(type: number, write: (e: encoding.Encoder) => void) {
    const e = encoding.createEncoder();
    encoding.writeVarString(e, this.vault);
    encoding.writeVarUint(e, type);
    write(e);
    return encoding.toUint8Array(e);
  }
  private encodeUpdate(id: string, update: Uint8Array) {
    return this.encode(Message.update, (e) => {
      encoding.writeVarString(e, id);
      encoding.writeVarUint8Array(e, update);
    });
  }
  private encodeAwareness(id: string, update: Uint8Array) {
    return this.encode(Message.awareness, (e) => {
      encoding.writeVarString(e, id);
      encoding.writeVarUint8Array(e, update);
    });
  }
  /** Passing updates on lets two devices sync through a third that can reach both. */
  private broadcast(message: Uint8Array, origin?: unknown) {
    for (const peer of this.peers.values()) if (peer !== origin) this.host.send(peer.id, message);
  }

  /**
   * A paired device that also has this vault is reachable. Tell it what we
   * have. One side starts with `ask`, and the other answers with its own state.
   */
  async connect(id: string, ask = true) {
    const peer = this.peers.get(id) ?? new Peer(id);
    const known: [string, Uint8Array][] = [];
    for (const note of this.notes.keys()) {
      try {
        // Loading compares the file too, so edits made while offline are included.
        known.push([note, (await this.load(note)).vector]);
      } catch (error) {
        this.host.error((this.placed.get(note) ?? note) + " — " + String(error));
      }
    }
    peer.sent = peer.received = false;
    // From here on, live updates go to this device.
    this.peers.set(id, peer);
    this.host.send(
      id,
      this.encode(Message.state, (e) => {
        encoding.writeVarUint(e, ask ? 1 : 0);
        encoding.writeVarUint8Array(e, Y.encodeStateVector(this.index));
        encoding.writeVarUint(e, known.length);
        for (const [note, vector] of known) {
          encoding.writeVarString(e, note);
          encoding.writeVarUint8Array(e, vector);
        }
      }),
    );
  }
  disconnect(id: string) {
    const peer = this.peers.get(id);
    this.peers.delete(id);
    for (const [noteId, clients] of peer?.clients ?? []) {
      const note = this.live.get(noteId);
      if (note?.hasAwareness) removeAwarenessStates(note.awareness, [...clients], "disconnect");
    }
  }
  isConnected(id: string) {
    return this.peers.has(id);
  }
  isSynced(id: string) {
    const peer = this.peers.get(id);
    return !!peer && peer.sent && peer.received;
  }

  /** Messages come from a paired device, but may still be malformed. */
  receive(from: string, d: decoding.Decoder) {
    const type = decoding.readVarUint(d);
    if (type === Message.state) {
      const asked = decoding.readVarUint(d) === 1;
      const indexVector = decoding.readVarUint8Array(d);
      const vectors = new Map<string, Uint8Array>();
      for (let left = decoding.readVarUint(d); left > 0; left--)
        vectors.set(decoding.readVarString(d), decoding.readVarUint8Array(d));
      this.host.run(async () => {
        if (asked) await this.connect(from, false);
        await this.sendMissing(from, indexVector, vectors);
      });
      return;
    }
    const peer = this.peers.get(from);
    if (type === Message.done) {
      this.scheduleSettle();
      // Updates to notes that weren't loaded are still in the queue.
      this.host.run(async () => {
        if (peer) this.finish(peer, "received");
      });
      return;
    }
    const id = decoding.readVarString(d);
    const update = decoding.readVarUint8Array(d);
    if (type === Message.awareness) {
      const note = this.live.get(id);
      if (peer && note?.pins) applyAwarenessUpdate(note.awareness, update, peer);
    } else if (type === Message.update) {
      const origin = peer ?? new Peer(from);
      if (id === INDEX) Y.applyUpdate(this.index, update, origin);
      else if (ID.test(id)) {
        const note = this.live.get(id);
        if (note) Y.applyUpdate(note.doc, update, origin);
        else
          this.host.run(async () => {
            Y.applyUpdate((await this.load(id)).doc, update, origin);
          });
      }
    }
  }
  private async sendMissing(to: string, indexVector: Uint8Array, vectors: Map<string, Uint8Array>) {
    const peer = this.peers.get(to);
    if (!peer) return;
    this.host.send(to, this.encodeUpdate(INDEX, Y.encodeStateAsUpdate(this.index, indexVector)));
    const ids = [...this.notes.keys()];
    let done = 0;
    for (const id of ids) {
      if (!this.peers.has(to)) return;
      try {
        const note = await this.load(id);
        const vector = vectors.get(id);
        const update = Y.encodeStateAsUpdate(note.doc, vector);
        // Two bytes: no new text and nothing deleted.
        if (update.length > 2) this.host.send(to, this.encodeUpdate(id, update));
        if (note.pins && note.hasAwareness)
          this.host.send(
            to,
            this.encodeAwareness(id, encodeAwarenessUpdate(note.awareness, [note.awareness.clientID])),
          );
      } catch (error) {
        this.host.error((this.placed.get(id) ?? id) + " — " + String(error));
      }
      this.host.progress(++done, ids.length);
    }
    const sent = this.host.send(
      to,
      this.encode(Message.done, () => {}),
    );
    void Promise.resolve(sent).then(() => this.finish(peer, "sent"));
  }
  private finish(peer: Peer, side: "sent" | "received") {
    peer[side] = true;
    if (this.isSynced(peer.id)) this.host.synced();
  }
}
