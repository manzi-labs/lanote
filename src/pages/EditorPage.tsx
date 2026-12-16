import { useCallback, useEffect, useState } from "react";
import type { EditorView } from "@codemirror/view";
import { Editor } from "@/editor/Editor";
import { ReadingView } from "@/editor/ReadingView";
import { Toolbar } from "@/editor/Toolbar";
import { ViewHeader } from "@/editor/ViewHeader";
import type { EditMode } from "@/editor/viewMode";

const SAMPLE = `# Welcome to lanote

Some **bold**, *italic*, ~~struck~~ and \`inline code\`, plus a [link](https://example.com).

## Lists

- a bullet
- another

1. first
2. second

- [ ] a task
- [x] a done task

> a quote
> over two lines

\`\`\`ts
const answer: number = 42;
\`\`\`

| a | b |
| - | - |
| 1 | 2 |
`;

export function EditorPage() {
  const [view, setView] = useState<EditorView | null>(null);
  const [editMode, setEditMode] = useState<EditMode>("live");
  const [reading, setReading] = useState(false);
  const [snapshot, setSnapshot] = useState("");
  const [editorFocused, setEditorFocused] = useState(false);

  const toggleReading = useCallback(() => {
    if (!reading && view) setSnapshot(view.state.doc.toString());
    setReading(!reading);
  }, [reading, view]);

  // Ctrl/Cmd+E toggles reading view from anywhere, like Obsidian
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        toggleReading();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleReading]);

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <ViewHeader
        title="Welcome to lanote"
        editMode={editMode}
        reading={reading}
        onEditModeChange={setEditMode}
        onToggleReading={toggleReading}
      />
      <main className="relative flex min-h-0 flex-1 flex-col">
        <Editor
          initialDoc={SAMPLE}
          editMode={editMode}
          hidden={reading}
          onReady={setView}
          onFocusChange={setEditorFocused}
        />
        {reading && <ReadingView markdown={snapshot} />}
        <Toolbar view={view} active={!reading && editorFocused} />
      </main>
    </div>
  );
}
