import { useCallback, useEffect, useMemo, useState } from "react";
import type { EditorView } from "@codemirror/view";
import { NotePencilIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Editor } from "@/editor/Editor";
import type { CursorInfo } from "@/editor/cursorInfo";
import { ReadingView } from "@/editor/ReadingView";
import { Toolbar } from "@/editor/Toolbar";
import { MobileHeader, type MobileNav, MobileViewItems, ViewHeader } from "@/editor/ViewHeader";
import type { EditMode } from "@/editor/viewMode";
import type { Note } from "@/notes/useNotes";
import { useSettings } from "@/settings/settings";
import { MobileDock } from "@/shell/MobileDock";
import { useKeyboardClosed } from "@/shell/useKeyboardClosed";

/** Per-note view settings. Each tab remembers its own. */
type ViewPrefs = { editMode: EditMode; reading: boolean };

type EditorPageProps = {
  note: Note | null;
  onNewNote: () => void;
  /** For the status bar. null while there's no cursor to show (reading view, no note). */
  onCursorChange: (cursor: CursorInfo | null) => void;
  /** Set on mobile only. */
  mobile?: MobileNav;
};

export function EditorPage({ note, onNewNote, onCursorChange, mobile }: EditorPageProps) {
  const [view, setView] = useState<EditorView | null>(null);
  const [prefs, setPrefs] = useState<Record<string, ViewPrefs>>({});
  const [editorFocused, setEditorFocused] = useState(false);
  const [toolbarMenuOpen, setToolbarMenuOpen] = useState(false);
  const [cursor, setCursor] = useState<CursorInfo | null>(null);

  const noteId = note?.id ?? null;
  const { defaultEditMode, openInReading } = useSettings();
  const defaults = useMemo<ViewPrefs>(
    () => ({ editMode: defaultEditMode, reading: openInReading }),
    [defaultEditMode, openInReading],
  );
  const { editMode, reading } = (noteId && prefs[noteId]) || defaults;

  // A note takes the defaults once, the first time it's shown. Changing a
  // default later only affects notes opened after that.
  useEffect(() => {
    if (noteId) setPrefs((all) => (all[noteId] ? all : { ...all, [noteId]: defaults }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId]);

  const updatePrefs = useCallback(
    (patch: Partial<ViewPrefs>) => {
      if (!noteId) return;
      setPrefs((all) => ({ ...all, [noteId]: { ...(all[noteId] ?? defaults), ...patch } }));
    },
    [noteId, defaults],
  );

  const toggleReading = useCallback(() => updatePrefs({ reading: !reading }), [updatePrefs, reading]);

  // Only report the cursor while the editor is actually showing
  const shownCursor = note && !reading ? cursor : null;
  useEffect(() => onCursorChange(shownCursor), [shownCursor, onCursorChange]);

  // Ctrl/Cmd+E toggles reading view from anywhere, like Obsidian
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return; // e.g. Vim uses Ctrl+E to scroll
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        toggleReading();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleReading]);

  // Closing the phone's keyboard leaves the editor focused. Blur it, so the
  // formatting toolbar makes way for the dock again.
  useKeyboardClosed(useCallback(() => view?.contentDOM.blur(), [view]));

  const viewState = {
    editMode,
    reading,
    onEditModeChange: (mode: EditMode) => updatePrefs({ editMode: mode }),
    onToggleReading: toggleReading,
  };
  const toolbarVisible = (!!note && !reading && editorFocused) || toolbarMenuOpen;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {mobile ? (
        <MobileHeader title={note?.title} nav={mobile}>
          {note && <MobileViewItems {...viewState} />}
        </MobileHeader>
      ) : (
        note && <ViewHeader title={note.title} {...viewState} />
      )}
      <main className="relative flex min-h-0 flex-1 flex-col">
        <Editor
          noteId={noteId}
          live={note?.live}
          editMode={editMode}
          hidden={!note || reading}
          autoFocus={!mobile}
          onReady={setView}
          onFocusChange={setEditorFocused}
          onCursorChange={setCursor}
        />
        {note && reading && <ReadingView markdown={note.doc} />}
        {!note && (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
            <p>No open notes</p>
            <Button variant="outline" onClick={onNewNote}>
              <NotePencilIcon />
              New note
            </Button>
          </div>
        )}
        <Toolbar view={view} visible={toolbarVisible} onMenuOpenChange={setToolbarMenuOpen} />
        {mobile && <MobileDock hidden={toolbarVisible} />}
      </main>
    </div>
  );
}
