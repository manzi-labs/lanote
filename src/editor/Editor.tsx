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
import type { LiveNote } from "@/sync/liveNote";
import { anchorSelection, collab } from "./collab";
import { type CursorInfo, cursorInfo } from "./cursorInfo";
import { lanoteTheme } from "./theme";
import { type EditMode, modeExtensions } from "./viewMode";

const modeCompartment = new Compartment();
const settingsCompartment = new Compartment();
const vimCompartment = new Compartment();

type Parked = {
  state: EditorState;
  scroll: StateEffect<unknown>;
  live?: LiveNote;
  selection?: ReturnType<typeof anchorSelection>;
};

type EditorProps = {
  noteId: string | null;
  /** The document to edit. Changes with noteId. */
  live?: LiveNote;
  editMode: EditMode;
  hidden: boolean;
  /** Focus the editor when a note is shown. Off on mobile, where that wouldn't open the keyboard. */
  autoFocus: boolean;
  onReady: (view: EditorView | null) => void;
  onFocusChange: (focused: boolean) => void;
  onCursorChange: (cursor: CursorInfo) => void;
};

export function Editor({
  noteId,
  live,
  editMode,
  hidden,
  autoFocus,
  onReady,
  onFocusChange,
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
  const shownLive = useRef<LiveNote | undefined>(undefined);

  const callbacks = useRef({ onFocusChange, onCursorChange });
  useLayoutEffect(() => {
    callbacks.current = { onFocusChange, onCursorChange };
  });

  const createNodeState = (live?: LiveNote, selection?: { anchor: number; head: number }) =>
    EditorState.create({
      doc: live?.value ?? "",
      selection,
      extensions: [
        // First, so Vim sees keys before every other keymap
        vimCompartment.of(vimOn ? vimExtension : []),
        Prec.high(keymap.of(formatKeymap)),
        live ? collab(live) : [],
        lanoteSetup,
        lanoteTheme,
        markdown({ base: markdownLanguage, codeLanguages: languages }),
        modeCompartment.of(modeExtensions(editMode)),
        settingsCompartment.of(settingsExtensions(editorSettings)),
        EditorView.updateListener.of((update) => {
          if (update.focusChanged)
            callbacks.current.onFocusChange(update.view.hasFocus);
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
      state: createNodeState(live),
    });
    shownId.current = noteId;
    shownLive.current = live;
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
        live: shownLive.current,
        selection:
          shownLive.current && anchorSelection(shownLive.current, view.state.selection.main),
      });
    }

    const cached = parked.current.get(noteId);
    // Reuse the parked state (folds, Vim marks) unless the note changed meanwhile:
    // the binding expects the editor and the document to start out identical.
    const same = cached?.live === live;
    const saved = same && cached?.state.doc.toString() === live?.value ? cached : undefined;
    parked.current.delete(noteId);
    shownId.current = noteId;
    shownLive.current = live;
    view.setState(saved?.state ?? createNodeState(live, same ? cached?.selection?.() : undefined));
    if (saved) view.dispatch({ effects: saved.scroll });
    if (!hidden && autoFocus) view.focus();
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
      if (autoFocus) view.focus();
    }
    wasHidden.current = hidden;
  }, [hidden]);

  return (
    <div ref={hostRef} className={cn("min-h-0 flex-1", hidden && "hidden")} />
  );
}
