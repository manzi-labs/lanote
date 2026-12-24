import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { contentOf } from "./text.ts";

/**
 * A note in memory: its Yjs document plus what we know about its file.
 * Tabs, the editor and the network all share one LiveNote per note.
 */
export class LiveNote {
  readonly id: string;
  path: string;
  readonly doc = new Y.Doc();
  readonly text = contentOf(this.doc);
  /** The file's exact content when last read or written, and the same with \n line endings. */
  raw = "";
  saved = "";
  /**
   * Yjs states whose text may be what's on disk. Outside edits are diffed
   * against the last one. There are two while a write is in flight.
   */
  bases: Uint8Array[] = [];
  /** Open tabs. A pinned note is never unloaded. */
  pins = 0;
  used = Date.now();
  /** The Yjs state has changes that aren't in the app data folder yet. */
  unstored = false;
  private ownAwareness?: Awareness;
  private ownUndo?: Y.UndoManager;
  onAwareness?: (awareness: Awareness) => void;

  constructor(id: string, path: string) {
    this.id = id;
    this.path = path;
  }
  get value() {
    return this.text.toString();
  }
  get dirty() {
    return this.value !== this.saved;
  }
  /** A peer can announce a note before sending it. Every real note has this mark, even an empty one. */
  get available() {
    return this.doc.getMap("meta").get("ready") === true;
  }
  get state() {
    return Y.encodeStateAsUpdate(this.doc);
  }
  get vector() {
    return Y.encodeStateVector(this.doc);
  }
  /** Cursors of everyone editing this note. Created on first use, because it runs a timer. */
  get awareness() {
    if (!this.ownAwareness) {
      this.ownAwareness = new Awareness(this.doc);
      this.onAwareness?.(this.ownAwareness);
    }
    return this.ownAwareness;
  }
  get hasAwareness() {
    return !!this.ownAwareness;
  }
  /** Undoes this device's typing only, and survives switching tabs. */
  get undo() {
    return (this.ownUndo ??= new Y.UndoManager(this.text, { trackedOrigins: new Set() }));
  }
  seed(text: string, origin: unknown) {
    this.doc.transact(() => {
      this.doc.getMap("meta").set("ready", true);
      if (text) this.text.insert(0, text);
    }, origin);
  }
  destroy() {
    this.ownUndo?.destroy();
    this.ownAwareness?.destroy();
    this.doc.destroy();
  }
}
