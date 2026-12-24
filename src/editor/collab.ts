import { type Extension, Facet } from "@codemirror/state";
import { type EditorView, keymap } from "@codemirror/view";
import { CodeMirror } from "@replit/codemirror-vim";
import * as Y from "yjs";
import { yCollab, yUndoManagerKeymap } from "y-codemirror.next";
import type { LiveNote } from "@/sync/liveNote";

const shown = Facet.define<LiveNote, LiveNote | undefined>({ combine: (notes) => notes[0] });

/** Ties an editor state to a note: typing, undo and other devices' cursors. */
export function collab(live: LiveNote): Extension {
  return [
    shown.of(live),
    keymap.of(yUndoManagerKeymap),
    yCollab(live.text, live.awareness, { undoManager: live.undo }),
  ];
}

export function undo(view: EditorView) {
  view.state.facet(shown)?.undo.undo();
  return true;
}
export function redo(view: EditorView) {
  view.state.facet(shown)?.undo.redo();
  return true;
}
// Vim's u and Ctrl+R use CodeMirror's history, which this editor doesn't have.
CodeMirror.commands.undo = (cm: { cm6: EditorView }) => void undo(cm.cm6);
CodeMirror.commands.redo = (cm: { cm6: EditorView }) => void redo(cm.cm6);

/** A selection that stays with its text while other devices edit the note. */
export function anchorSelection(live: LiveNote, { anchor, head }: { anchor: number; head: number }) {
  const at = (index: number) => Y.createRelativePositionFromTypeIndex(live.text, index);
  const [start, end] = [at(anchor), at(head)];
  return () => {
    const find = (position: Y.RelativePosition) =>
      Y.createAbsolutePositionFromRelativePosition(position, live.doc)?.index ?? 0;
    return { anchor: find(start), head: find(end) };
  };
}
