import {
  EditorSelection,
  type EditorState,
  type Line,
  type ChangeSpec,
} from "@codemirror/state";
import type { EditorView, Command, KeyBinding } from "@codemirror/view";
import { indentMore, indentLess } from "@codemirror/commands";
import { undo, redo } from "./collab";

// Inline wrapping: **bold**, *italic*, ~~strike~~, ==highlight==, `code`, [[wikilink]]

export const toggleWrap =
  (open: string, close: string = open): Command =>
  (view) => {
    const { state } = view;
    const o = open.length;
    const c = close.length;

    const tr = state.changeByRange((range) => {
      const { from, to } = range;

      // Case A: markers sit just outside the selection, so remove them
      if (
        from >= o &&
        to + c <= state.doc.length &&
        state.sliceDoc(from - o, from) === open &&
        state.sliceDoc(to, to + c) === close
      ) {
        return {
          changes: [
            { from: from - o, to: from },
            { from: to, to: to + c },
          ],
          range: EditorSelection.range(from - o, to - o),
        };
      }

      // Case B: the selection includes the markers, so remove them
      const text = state.sliceDoc(from, to);
      if (
        text.length >= o + c &&
        text.startsWith(open) &&
        text.endsWith(close)
      ) {
        return {
          changes: { from, to, insert: text.slice(o, text.length - c) },
          range: EditorSelection.range(from, to - o - c),
        };
      }

      // Case C: add them (with an empty selection the cursor lands between them)
      return {
        changes: [
          { from, insert: open },
          { from: to, insert: close },
        ],
        range: EditorSelection.range(from + o, to + o),
      };
    });

    view.dispatch(
      state.update(tr, { scrollIntoView: true, userEvent: "input.format" }),
    );
    view.focus();
    return true;
  };

// Line helpers

/** Every line touched by any selection range, without duplicates. */
function selectedLines(state: EditorState): Line[] {
  const lines: Line[] = [];
  let lastLine = -1;
  for (const r of state.selection.ranges) {
    let pos = r.from;
    while (pos <= r.to) {
      const line = state.doc.lineAt(pos);
      if (line.number > lastLine) {
        lines.push(line);
        lastLine = line.number;
      }
      pos = line.to + 1;
    }
  }
  return lines;
}

// Dispatch per-line changes, keeping cursors after inserted prefixes.
function dispatchLineChanges(view: EditorView, specs: ChangeSpec[]) {
  const { state } = view;
  const changes = state.changes(specs);
  view.dispatch({
    changes,
    // assoc = 1: a cursor exactly where we insert "- " moves to after it
    selection: state.selection.map(changes, 1),
    scrollIntoView: true,
    userEvent: "input.format",
  });
  view.focus();
}

// Line prefixes: lists, tasks, quotes

// group 1 = indentation, group 2 = an existing list/task/quote prefix (optional)
const LINE_PREFIX = /^(\s*)([-*+] \[[ xX]\] |[-*+] |\d+\. |> )?/;

export const toggleLinePrefix =
  (test: RegExp, make: (i: number) => string): Command =>
  (view) => {
    const lines = selectedLines(view.state);
    const removing = lines.every((l) => test.test(l.text));

    const specs = lines.map((line, i) => {
      const m = LINE_PREFIX.exec(line.text)!; // always matches: everything is optional
      const indent = m[1];
      const existing = m[2] ?? "";
      const from = line.from + indent.length;
      return {
        from,
        to: from + existing.length,
        insert: removing ? "" : make(i),
      };
    });

    dispatchLineChanges(view, specs);
    return true;
  };

export const toggleBullet = toggleLinePrefix(
  /^\s*[-*+] (?!\[[ xX]\] )/,
  () => "- ",
);
export const toggleTask = toggleLinePrefix(
  /^\s*[-*+] \[[ xX]\] /,
  () => "- [ ] ",
);
export const toggleNumbered = toggleLinePrefix(
  /^\s*\d+\. /,
  (i) => `${i + 1}. `,
);
export const toggleQuote = toggleLinePrefix(/^\s*> /, () => "> ");

/** Toggle task lines between "- [ ]" and "- [x]" (Ctrl+Enter, like Obsidian). */
export const toggleTaskDone: Command = (view) => {
  const specs: ChangeSpec[] = [];
  for (const line of selectedLines(view.state)) {
    const m = /^(\s*[-*+] \[)([ xX])\]/.exec(line.text);
    if (!m) continue;
    const pos = line.from + m[1].length;
    specs.push({ from: pos, to: pos + 1, insert: m[2] === " " ? "x" : " " });
  }
  if (specs.length === 0) return false; // not on a task: let other keybindings run
  dispatchLineChanges(view, specs);
  return true;
};

// Headings

const HEADING = /^(#{1,6}) /;

export const setHeading =
  (level: number): Command =>
  (view) => {
    const lines = selectedLines(view.state);
    const removing = lines.every(
      (l) => HEADING.exec(l.text)?.[1].length === level,
    );
    const hashes = "#".repeat(level) + " ";

    const specs = lines.map((line) => {
      const existing = HEADING.exec(line.text)?.[0] ?? "";
      return {
        from: line.from,
        to: line.from + existing.length,
        insert: removing ? "" : hashes,
      };
    });

    dispatchLineChanges(view, specs);
    return true;
  };

// Blocks: code block, horizontal rule, table

export const insertBlock =
  (text: string, cursorOffset: number = text.length): Command =>
  (view) => {
    const { state } = view;
    const tr = state.changeByRange((range) => {
      const line = state.doc.lineAt(range.to);
      const lead = line.length > 0 ? "\n" : "";
      const at = line.to;
      return {
        changes: { from: at, insert: lead + text },
        range: EditorSelection.cursor(at + lead.length + cursorOffset),
      };
    });
    view.dispatch(
      state.update(tr, { scrollIntoView: true, userEvent: "input.format" }),
    );
    view.focus();
    return true;
  };

// cursor right after ``` so you can type the language name
export const insertCodeBlock = insertBlock("```\n\n```", 3);
export const insertHr = insertBlock("---\n");
export const insertTable = insertBlock(
  "| Column | Column |\n| ------ | ------ |\n|        |        |\n",
  2,
);

// Links and images

const linkLike =
  (bang: string): Command =>
  (view) => {
    const { state } = view;
    const tr = state.changeByRange((range) => {
      const selected = state.sliceDoc(range.from, range.to);
      const label = selected || (bang ? "alt" : "text");
      const insert = `${bang}[${label}](url)`;
      const labelStart = range.from + bang.length + 1;
      const urlStart = labelStart + label.length + 2; // skip "]("
      return {
        changes: { from: range.from, to: range.to, insert },
        range: selected
          ? EditorSelection.range(urlStart, urlStart + 3) // select "url"
          : EditorSelection.range(labelStart, labelStart + label.length),
      };
    });
    view.dispatch(
      state.update(tr, { scrollIntoView: true, userEvent: "input.format" }),
    );
    view.focus();
    return true;
  };

export const insertLink = linkLike("");
export const insertImage = linkLike("!");

// The simple ones

export const toggleBold = toggleWrap("**");
export const toggleItalic = toggleWrap("*");
export const toggleStrike = toggleWrap("~~");
export const toggleHighlight = toggleWrap("==");
export const toggleCode = toggleWrap("`");
export const toggleWikilink = toggleWrap("[[", "]]");

// Re-export the built-ins so the toolbar only imports from one place
export { undo, redo, indentMore, indentLess };

// Keyboard shortcuts (Mod = Ctrl on Linux/Windows, Cmd on macOS)

export const formatKeymap: KeyBinding[] = [
  { key: "Mod-b", run: toggleBold },
  { key: "Mod-i", run: toggleItalic },
  { key: "Mod-Shift-x", run: toggleStrike },
  { key: "Mod-Shift-e", run: toggleCode },
  { key: "Mod-k", run: insertLink },
  { key: "Mod-Enter", run: toggleTaskDone },
];
