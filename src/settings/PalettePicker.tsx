import type { CSSProperties } from "react";
import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { PALETTES, type PaletteId, paletteVars } from "@/editor/palettes";
import { cn } from "@/lib/utils";
import { setSetting, useSettings } from "./settings";
import { useIsDark } from "./useApplySettings";

const IDS = Object.keys(PALETTES) as PaletteId[];

/**
 * One preview card per palette, in the variant the mode picks. A
 * sample sets its palette's variables on itself, so the .syn-* classes inside use them.
 */
export function PalettePicker() {
  const { editorPalette } = useSettings();
  const dark = useIsDark();
  return (
    <div className="py-2">
      <ToggleGroup
        value={[editorPalette]}
        onValueChange={(v) => v.length > 0 && setSetting("editorPalette", v[0] as PaletteId)}
        aria-label="Colours"
        className="grid grid-cols-2 gap-2 sm:grid-cols-3"
      >
        {IDS.map((id) => (
          <Toggle
            key={id}
            value={id}
            className="group flex flex-col overflow-hidden border text-left outline-none focus-visible:ring-2 focus-visible:ring-ring data-[pressed]:border-primary data-[pressed]:ring-2 data-[pressed]:ring-primary"
          >
            <Sample id={id} dark={dark} />
            <span className="border-t bg-background px-2 py-1 text-xs text-muted-foreground group-data-[pressed]:text-foreground">
              {PALETTES[id].label}
            </span>
          </Toggle>
        ))}
      </ToggleGroup>
      <p className="mt-2 text-xs text-muted-foreground">
        Colours the whole app, notes included. Every palette has a light and a dark version, picked by the mode above.
      </p>
    </div>
  );
}

function Sample({ id, dark }: { id: PaletteId; dark: boolean }) {
  return (
    <pre
      aria-hidden
      className={cn("m-0 px-2 py-1.5 font-mono text-[11px] leading-snug", id === "lanote" && "lanote-colors")}
      style={
        {
          ...paletteVars(PALETTES[id][dark ? "dark" : "light"]),
          background: "var(--editor-bg)",
          color: "var(--editor-fg)",
        } as CSSProperties
      }
    >
      <span className="syn-heading"># Notes</span>
      {"\n"}
      <span className="syn-keyword">const</span> <span className="syn-variable">n</span>{" "}
      <span className="syn-operator">=</span> <span className="syn-number">42</span>
      {"\n"}
      <span className="syn-function">greet</span>(<span className="syn-string">"hi"</span>)
      {"\n"}
      <span className="syn-comment">// done</span>
    </pre>
  );
}
