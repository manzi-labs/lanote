import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  Compartment,
  EditorState,
  Prec,
  type StateEffect,
} from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { cn } from "@/lib/utils";
import { useSettings } from "@/settings/settings";
import { formatKeymap } from "./commands";
import { type EditorSettings, settingsExtensions } from "./editorSettings";
import { lanoteSetup } from "./setup";
import { vimExtension } from "./vimMode";
import { type CursorInfo, cursorInfo } from "./cursorInfo";
import { lanoteTheme } from "./theme";
import { type EditMode, modeExtensions } from "./viewMode";

const modeCompartment = new Compartment();
const settingsCompartment = new Compartment();
const vimCompartment = new Compartment();

type Parked = { state: EditorState; scroll: StateEffect<unknown> };

type EditorProps = {
  noteId: string | null;
  initialDoc: string;
  editMode: EditMode;
  hidden: boolean;
  onReady: (view: EditorView | null) => void;
  onFocusChange: (focused: boolean) => void;
  onDocChange: (noteId: string, doc: string) => void;
  onCursorChange: (cursor: CursorInfo) => void;
};

export function Editor({
  noteId,
  initialDoc,
  editMode,
  hidden,
  onReady,
  onFocusChange,
  onDocChange,
  onCursorChange,
}: EditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const parked = useRef(new Map<string, Parked>());
  const s = useSettings();
  // Only the editor-related settings, so changing e.g. the theme doesn't
  // reconfigure CodeMirror
  const editorSettings = useMemo<EditorSettings>(
    () => ({
      lineNumbers: s.lineNumbers,
      relativeLineNumbers: s.relativeLineNumbers,
      wrapLines: s.wrapLines,
      highlightActiveLine: s.highlightActiveLine,
      autoPair: s.autoPair,
      spellcheck: s.spellcheck,
    }),
    [s.lineNumbers, s.relativeLineNumbers, s.wrapLines, s.highlightActiveLine, s.autoPair, s.spellcheck],
  );
  const vimOn = s.vim;
  const shownId = useRef<string | null>(null);

  const callbacks = useRef({ onFocusChange, onDocChange, onCursorChange });
  useLayoutEffect(() => {
    callbacks.current = { onFocusChange, onDocChange, onCursorChange };
  });

  const createNodeState = (doc: string) =>
    EditorState.create({
      doc,
      extensions: [
        // First, so Vim sees keys before every other keymap
        vimCompartment.of(vimOn ? vimExtension : []),
        Prec.high(keymap.of(formatKeymap)),
        lanoteSetup,
        lanoteTheme,
        markdown({ base: markdownLanguage, codeLanguages: languages }),
        modeCompartment.of(modeExtensions(editMode)),
        settingsCompartment.of(settingsExtensions(editorSettings)),
        EditorView.updateListener.of((update) => {
          if (update.focusChanged)
            callbacks.current.onFocusChange(update.view.hasFocus);
          if (update.docChanged && shownId.current) {
            // Save / Sync
            callbacks.current.onDocChange(
              shownId.current,
              update.state.doc.toString(),
            );
          }
          if (update.selectionSet || update.docChanged) {
            callbacks.current.onCursorChange(cursorInfo(update.state));
          }
        }),
      ],
    });

  // Create view
  useEffect(() => {
    const view = new EditorView({
      parent: hostRef.current!,
      state: createNodeState(initialDoc),
    });
    shownId.current = noteId;
    viewRef.current = view;
    callbacks.current.onCursorChange(cursorInfo(view.state));
    onReady(view);
    return () => {
      viewRef.current = null;
      onReady(null);
      view.destroy();
    };
  }, []);

  // Switch notes: park old state, introduce new state
  useEffect(() => {
    const view = viewRef.current;
    if (!view || noteId === null || noteId === shownId.current) return;

    if (shownId.current !== null) {
      parked.current.set(shownId.current, {
        state: view.state,
        scroll: view.scrollSnapshot(),
      });
    }

    const cached = parked.current.get(noteId);
    const saved = cached?.state.doc.toString() === initialDoc.replace(/\r\n?/g, "\n") ? cached : undefined;
    parked.current.delete(noteId);
    shownId.current = noteId;
    view.setState(saved?.state ?? createNodeState(initialDoc));
    if (saved) view.dispatch({ effects: saved.scroll });
    if (!hidden) view.focus();
    // setState fires no update listener, so report the new cursor ourselves
    callbacks.current.onCursorChange(cursorInfo(view.state));
  }, [noteId]);

  // Apply editor settings. Also on note switch: a parked state still has the
  // settings from when it was parked.
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: settingsCompartment.reconfigure(settingsExtensions(editorSettings)),
    });
  }, [editorSettings, noteId]);

  // Vim on/off. Its own compartment: reconfiguring it resets Vim's state, so
  // only touch it when the Vim setting itself changes (or the note does).
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: vimCompartment.reconfigure(vimOn ? vimExtension : []),
    });
  }, [vimOn, noteId]);

  // Swap source / live preview without recreating view
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: modeCompartment.reconfigure(modeExtensions(editMode)),
    });
  }, [editMode, noteId]);

  const wasHidden = useRef(hidden);
  useEffect(() => {
    const view = viewRef.current;
    if (view && wasHidden.current && !hidden) {
      view.requestMeasure();
      view.focus();
    }
    wasHidden.current = hidden;
  }, [hidden]);

  return (
    <div ref={hostRef} className={cn("min-h-0 flex-1", hidden && "hidden")} />
  );
}
