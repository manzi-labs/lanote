import { useSyncExternalStore } from "react";
import { ViewPlugin } from "@codemirror/view";
import { getCM, vim } from "@replit/codemirror-vim";

/** What the status bar shows. null = Vim is off. */
export type VimMode = "NORMAL" | "INSERT" | "VISUAL" | "V-LINE" | "V-BLOCK" | "REPLACE";

let mode: VimMode | null = null;
const listeners = new Set<() => void>();

function setVimMode(next: VimMode | null) {
  if (next === mode) return;
  mode = next;
  listeners.forEach((notify) => notify());
}

export function useVimMode() {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => mode,
  );
}

function label(e: { mode: string; subMode?: string }): VimMode {
  switch (e.mode) {
    case "insert":
      return "INSERT";
    case "replace":
      return "REPLACE";
    case "visual":
      return e.subMode === "linewise" ? "V-LINE" : e.subMode === "blockwise" ? "V-BLOCK" : "VISUAL";
    default:
      return "NORMAL";
  }
}

/**
 * Listens to the Vim plugin's mode changes. Must come *after* vim() in the
 * extensions, so the Vim plugin (and its CodeMirror 5 adapter) exists first.
 */
const vimModeReporter = ViewPlugin.define((view) => {
  const cm = getCM(view);
  const onChange = (e: { mode: string; subMode?: string }) => setVimMode(label(e));
  setVimMode("NORMAL"); // Vim always starts in normal mode
  cm?.on("vim-mode-change", onChange);
  return {
    destroy() {
      cm?.off("vim-mode-change", onChange);
      setVimMode(null);
    },
  };
});

// Created once: a new vim() on every reconfigure would reset Vim's state.
export const vimExtension = [vim(), vimModeReporter];
