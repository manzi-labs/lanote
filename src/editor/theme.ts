import { EditorView } from "@codemirror/view";

export const lanoteTheme = EditorView.theme({
  "&": {
    height: "100%",
    fontSize: "var(--editor-font-size, 16px)", // set by useApplySettings
    // --editor-* come from the palette (palettes.ts)
    backgroundColor: "var(--editor-bg, var(--background))",
    color: "var(--editor-fg, var(--foreground))",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: "var(--editor-font, inherit)", // set by useApplySettings
    lineHeight: "var(--editor-line-height, 1.6)",
  },
  ".cm-content": {
    maxWidth: "var(--editor-max-width, 800px)", // "none" when readable width is off
    margin: "0 auto",
    paddingBottom: "5rem", // room for the floating toolbar
    caretColor: "var(--editor-cursor, var(--foreground))",
  },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--editor-cursor, var(--foreground))" },
  ".cm-lineNumbers": { userSelect: "none", "-webkit-user-select": "none" },
  ".cm-gutters": {
    backgroundColor: "var(--editor-gutter-bg, var(--background))",
    color: "var(--editor-muted, var(--muted-foreground))",
    borderRight: "1px solid var(--editor-border, var(--border))",
  },
  ".cm-activeLine": {
    backgroundColor: "var(--editor-active-line, color-mix(in oklch, var(--muted) 50%, transparent))",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "var(--editor-active-line, var(--muted))",
    color: "var(--editor-fg, var(--foreground))",
  },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground":
    {
      backgroundColor: "var(--editor-selection, color-mix(in oklch, var(--primary) 25%, transparent))",
    },
});
