import type { EditorState } from "@codemirror/state";

/** What the status bar shows about the cursor and selection. */
export type CursorInfo = {
  totalLines: number;
  line: number; // 1-based, of the main cursor
  col: number; // 1-based
  selections: number; // > 1 with multiple cursors (Ctrl+click, Ctrl+D…)
  selectedChars: number; // summed over every selection range
  selectedLines: number;
};

export function cursorInfo(state: EditorState): CursorInfo {
  const { doc, selection } = state;
  const head = selection.main.head;
  const line = doc.lineAt(head);

  let selectedChars = 0;
  let selectedLines = 0;
  for (const range of selection.ranges) {
    if (range.empty) continue;
    selectedChars += range.to - range.from;
    selectedLines += doc.lineAt(range.to).number - doc.lineAt(range.from).number + 1;
  }

  return {
    totalLines: doc.lines,
    line: line.number,
    col: head - line.from + 1,
    selections: selection.ranges.length,
    selectedChars,
    selectedLines,
  };
}
