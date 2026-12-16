import { useEffect, useRef, useState } from "react";
import { Compartment, EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { cn } from "@/lib/utils";
import { formatKeymap } from "./commands";
import { lanoteTheme } from "./theme";
import { type EditMode, modeExtensions } from "./viewMode";

type EditorProps = {
  initialDoc: string;
  editMode: EditMode;
  hidden: boolean;
  onReady: (view: EditorView | null) => void;
  onFocusChange: (focused: boolean) => void;
};

export function Editor({
  initialDoc,
  editMode,
  hidden,
  onReady,
  onFocusChange,
}: EditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [modeCompartment] = useState(() => new Compartment());

  // 1. Create the view once.
  useEffect(() => {
    const view = new EditorView({
      parent: hostRef.current!,
      state: EditorState.create({
        doc: initialDoc,
        extensions: [
          Prec.high(keymap.of(formatKeymap)),
          basicSetup,
          lanoteTheme,
          markdown({ base: markdownLanguage, codeLanguages: languages }),
          EditorView.lineWrapping,
          modeCompartment.of(modeExtensions(editMode)),
          EditorView.updateListener.of((update) => {
            if (update.focusChanged) onFocusChange(update.view.hasFocus);
            if (update.docChanged) {
              // Save / Sync
            }
          }),
        ],
      }),
    });

    viewRef.current = view;
    onReady(view);
    return () => {
      viewRef.current = null;
      onReady(null);
      view.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Swap source / live preview without recreating the view.
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: modeCompartment.reconfigure(modeExtensions(editMode)),
    });
  }, [editMode, modeCompartment]);

  // 3. Coming back from reading view: re-measure and focus.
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
