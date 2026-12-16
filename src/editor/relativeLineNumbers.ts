import { gutter, GutterMarker } from "@codemirror/view";

class NumberMarker extends GutterMarker {
  constructor(readonly text: string) {
    super();
  }
  eq(other: NumberMarker) {
    return other.text === this.text;
  }
  toDOM() {
    return document.createTextNode(this.text);
  }
}

/**
 * Vim-style "hybrid" line numbers: the cursor's line shows its real number,
 * every other line shows how far away it is (so `5j` jumps to the line marked 5).
 *
 * The built-in lineNumbers() can't do this: it only redraws when the document
 * changes, and these numbers also change whenever the cursor moves.
 */
export const relativeLineNumbers = gutter({
  class: "cm-lineNumbers", // reuse the built-in line-number styling
  lineMarker(view, line) {
    const { doc, selection } = view.state;
    const n = doc.lineAt(line.from).number;
    const current = doc.lineAt(selection.main.head).number;
    return new NumberMarker(String(n === current ? n : Math.abs(n - current)));
  },
  lineMarkerChange: (update) => update.selectionSet || update.docChanged,
  // Reserve room for the widest number so the gutter doesn't jump
  initialSpacer: (view) => new NumberMarker(String(view.state.doc.lines)),
  updateSpacer: (spacer, update) =>
    update.docChanged ? new NumberMarker(String(update.state.doc.lines)) : spacer,
});
