import type { Extension } from "@codemirror/state";
import { EditorView, highlightActiveLine, highlightActiveLineGutter, lineNumbers } from "@codemirror/view";
import { closeBrackets } from "@codemirror/autocomplete";
import { foldGutter } from "@codemirror/language";
import type { Settings } from "@/settings/settings";
import { relativeLineNumbers } from "./relativeLineNumbers";

// Every extension is created once, at module level. Reconfiguring a
// compartment with the *same* extension objects lets CodeMirror keep the
// existing plugins instead of tearing them down and rebuilding them.
const absoluteNumbers = lineNumbers();
// The fold arrows are a second gutter. They come and go with the line numbers,
// so turning line numbers off hides the whole gutter. (Folding still works from
// the keyboard: Ctrl+Shift+[ and Ctrl+Shift+].)
const foldArrows = foldGutter();
const activeLine = [highlightActiveLine(), highlightActiveLineGutter()];
const autoPair = closeBrackets();
const spellcheckOn = EditorView.contentAttributes.of({ spellcheck: "true", autocorrect: "on" });

export type EditorSettings = Pick<
  Settings,
  "lineNumbers" | "relativeLineNumbers" | "wrapLines" | "highlightActiveLine" | "autoPair" | "spellcheck"
>;

/** The settings that change CodeMirror's configuration (fonts and sizes are CSS). */
export function settingsExtensions(s: EditorSettings): Extension {
  return [
    s.lineNumbers ? [s.relativeLineNumbers ? relativeLineNumbers : absoluteNumbers, foldArrows] : [],
    s.wrapLines ? EditorView.lineWrapping : [],
    s.highlightActiveLine ? activeLine : [],
    s.autoPair ? autoPair : [],
    s.spellcheck ? spellcheckOn : [],
  ];
}
