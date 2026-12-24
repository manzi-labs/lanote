import type { Extension } from "@codemirror/state";
import {
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightSpecialChars,
  keymap,
  rectangularSelection,
} from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import {
  bracketMatching,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
} from "@codemirror/language";
import { defaultKeymap } from "@codemirror/commands";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import { autocompletion, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { lanoteHighlighter } from "./highlight";

/**
 * Our own version of `basicSetup` from the `codemirror` package. Same pieces,
 * minus the ones settings switch on and off (see editorSettings.ts):
 * the gutter (line numbers + fold arrows), active-line highlight, line
 * wrapping and bracket auto-closing. Undo isn't here either: it belongs to the
 * note's Yjs document (see collab.ts), so it never undoes another device's typing.
 */
export const lanoteSetup: Extension = [
  highlightSpecialChars(),
  drawSelection(),
  dropCursor(),
  EditorState.allowMultipleSelections.of(true),
  indentOnInput(),
  // Classes only; colours come from the palette (see highlight.ts)
  syntaxHighlighting(lanoteHighlighter),
  bracketMatching(),
  autocompletion(),
  rectangularSelection(),
  crosshairCursor(),
  highlightSelectionMatches(),
  keymap.of([
    ...closeBracketsKeymap,
    ...defaultKeymap,
    ...searchKeymap,
    ...foldKeymap,
    ...completionKeymap,
  ]),
];
