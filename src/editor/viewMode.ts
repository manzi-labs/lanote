import type { Extension } from "@codemirror/state";
import { livePreview } from "./livePreview";

/** The two *editing* modes. Reading view is a separate on/off switch. */
export type EditMode = "source" | "live";

/** The extensions that differ between source mode and live preview. */
export function modeExtensions(mode: EditMode): Extension {
  return mode === "live" ? livePreview : [];
}
