import type { EditorState, Extension, Range } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import {
  defaultHighlightStyle,
  HighlightStyle,
  syntaxHighlighting,
  syntaxTree,
} from "@codemirror/language";
import { tags, type Tag } from "@lezer/highlight";

// Widgets: task checkboxes and bullets

class CheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }
  eq(other: CheckboxWidget) {
    return other.checked === this.checked;
  }
  toDOM(view: EditorView) {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = this.checked;
    box.className = "cm-lp-task";
    box.addEventListener("mousedown", (e) => {
      e.preventDefault(); // don't move the cursor / steal focus
      const pos = view.posAtDOM(box); // start of "[ ]" right now
      view.dispatch({
        changes: {
          from: pos + 1,
          to: pos + 2,
          insert: this.checked ? " " : "x",
        },
      });
    });
    return box;
  }
}

class BulletWidget extends WidgetType {
  eq() {
    return true; // all bullets look the same
  }
  toDOM() {
    const dot = document.createElement("span");
    dot.className = "cm-lp-bullet";
    dot.textContent = "•";
    return dot;
  }
}

// Decorations

const hide = Decoration.replace({});
const quoteLine = Decoration.line({ class: "cm-lp-quote" });

/** Line numbers touched by any selection range: their markup stays visible. */
function activeLines(state: EditorState): Set<number> {
  const lines = new Set<number>();
  for (const r of state.selection.ranges) {
    const first = state.doc.lineAt(r.from).number;
    const last = state.doc.lineAt(r.to).number;
    for (let n = first; n <= last; n++) lines.add(n);
  }
  return lines;
}

function buildDecorations(view: EditorView): DecorationSet {
  const { state } = view;
  // Unfocused editor: nothing is "being edited", so hide everything.
  const active = view.hasFocus ? activeLines(state) : new Set<number>();
  const onActiveLine = (pos: number) =>
    active.has(state.doc.lineAt(pos).number);
  // Include one following space, so "# Title" hides "# " and not just "#".
  const withSpace = (to: number) =>
    state.sliceDoc(to, to + 1) === " " ? to + 1 : to;

  const decos: Range<Decoration>[] = [];

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter: (node) => {
        // Styling that applies even on the active line
        if (node.name === "Blockquote") {
          for (let pos = node.from; pos <= node.to;) {
            const line = state.doc.lineAt(pos);
            decos.push(quoteLine.range(line.from));
            pos = line.to + 1;
          }
          return; // keep walking into the quote's children
        }

        if (onActiveLine(node.from)) return;

        const parent = node.node.parent?.name;
        switch (node.name) {
          case "HeaderMark":
          case "QuoteMark":
            decos.push(hide.range(node.from, withSpace(node.to)));
            break;
          case "EmphasisMark":
          case "StrikethroughMark":
            decos.push(hide.range(node.from, node.to));
            break;
          case "CodeMark":
            // only `inline code`; fenced ``` blocks keep their fences
            if (parent === "InlineCode")
              decos.push(hide.range(node.from, node.to));
            break;
          case "LinkMark":
          case "URL":
          case "LinkTitle":
            // Show [text](url) as just the text. Leave <autolinks> and images alone.
            if (parent === "Link") decos.push(hide.range(node.from, node.to));
            break;
          case "TaskMarker": {
            const checked =
              state.sliceDoc(node.from + 1, node.from + 2).toLowerCase() ===
              "x";
            decos.push(
              Decoration.replace({ widget: new CheckboxWidget(checked) }).range(
                node.from,
                node.to,
              ),
            );
            break;
          }
          case "ListMark": {
            const item = node.node.parent; // ListItem
            if (item?.getChild("Task")) {
              // Task items show only the checkbox, so hide the "- " too
              decos.push(hide.range(node.from, withSpace(node.to)));
            } else if (item?.parent?.name === "BulletList") {
              decos.push(
                Decoration.replace({ widget: new BulletWidget() }).range(
                  node.from,
                  node.to,
                ),
              );
            }
            break;
          }
        }
      },
    });
  }

  return Decoration.set(decos, true); // true = sort them for me
}

const livePreviewPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildDecorations(view);
    }
    update(u: ViewUpdate) {
      if (
        u.docChanged ||
        u.viewportChanged ||
        u.selectionSet ||
        u.focusChanged ||
        syntaxTree(u.startState) !== syntaxTree(u.state) // parser caught up
      ) {
        this.decorations = buildDecorations(u.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

// Styling

const ownSpecs = [
  { tag: tags.heading1, fontSize: "1.8em", fontWeight: "700" },
  { tag: tags.heading2, fontSize: "1.5em", fontWeight: "700" },
  { tag: tags.heading3, fontSize: "1.3em", fontWeight: "700" },
  { tag: tags.heading4, fontSize: "1.15em", fontWeight: "700" },
  { tag: tags.heading5, fontSize: "1.05em", fontWeight: "700" },
  { tag: tags.heading6, fontWeight: "700" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.link, color: "var(--primary)", textDecoration: "underline" },
  { tag: tags.monospace, backgroundColor: "var(--muted)", borderRadius: "3px" },
  { tag: tags.quote, color: "var(--muted-foreground)" },
];

// Keep the default colours for everything else (e.g. code inside ``` blocks),
// minus the rules we replace above.
const replaced = new Set<Tag>([
  tags.heading,
  tags.strong,
  tags.emphasis,
  tags.strikethrough,
  tags.link,
]);
const keptDefaults = defaultHighlightStyle.specs.filter(
  (spec) => ![spec.tag].flat().some((t) => replaced.has(t)),
);

const livePreviewStyle = syntaxHighlighting(
  HighlightStyle.define([...ownSpecs, ...keptDefaults]),
);

const livePreviewTheme = EditorView.baseTheme({
  ".cm-lp-quote": {
    borderLeft: "3px solid var(--border)",
    paddingLeft: "0.75em !important",
  },
  ".cm-lp-task": { margin: "0 0.4em 0 0", verticalAlign: "middle" },
  ".cm-lp-bullet": { color: "var(--muted-foreground)" },
});

export const livePreview: Extension = [
  livePreviewPlugin,
  livePreviewStyle,
  livePreviewTheme,
];
