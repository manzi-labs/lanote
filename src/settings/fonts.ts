/** Font choices. "custom" means: the font family name the user typed. */
export const FONT_PRESETS = {
  jetbrains: { label: "JetBrains Mono", stack: '"JetBrains Mono Variable", ui-monospace, monospace' },
  sans: { label: "System sans-serif", stack: 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif' },
  serif: { label: "Serif", stack: 'Charter, "Iowan Old Style", "Noto Serif", Georgia, serif' },
  mono: { label: "System monospace", stack: 'ui-monospace, "SF Mono", "Cascadia Code", "DejaVu Sans Mono", monospace' },
  custom: { label: "Custom…", stack: "" },
} as const;

export type FontPreset = keyof typeof FONT_PRESETS;

/** The CSS font-family for a choice, falling back to the default font. */
export function fontStack(preset: FontPreset, custom: string) {
  if (preset !== "custom") return FONT_PRESETS[preset].stack;
  const name = custom.replace(/["\;{}]/g, "").trim(); // a bare family name, nothing else
  return name ? `"${name}", ${FONT_PRESETS.jetbrains.stack}` : FONT_PRESETS.jetbrains.stack;
}
