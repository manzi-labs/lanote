import { useLayoutEffect } from "react";
import { useMediaQuery } from "@/shell/useMediaQuery";
import { appVars, PALETTES, paletteVars } from "@/editor/palettes";
import { fontStack } from "./fonts";
import { useSettings } from "./settings";
import { colorSystemBars } from "./systemBars";

/** Whether the app is dark right now: the theme setting, or the OS for "system". */
export function useIsDark() {
  const { theme } = useSettings();
  const systemDark = useMediaQuery("(prefers-color-scheme: dark)");
  return theme === "dark" || (theme === "system" && systemDark);
}

/** Applies the settings that are pure CSS to <html>. Call once, in AppShell. */
export function useApplySettings() {
  const s = useSettings();
  const dark = useIsDark();
  const uiFont = fontStack(s.uiFont, s.uiFontCustom);
  const editorFont = fontStack(s.editorFont, s.editorFontCustom);

  // Layout effect: runs before the browser paints, so no flash of the wrong theme.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", dark);
    root.style.colorScheme = dark ? "dark" : "light"; // native scrollbars, inputs
    // Tailwind sizes are in rem, so the root font size scales the whole interface
    root.style.fontSize = `${s.uiSize}px`;
    root.style.setProperty("--ui-font", uiFont);
    root.style.setProperty("--editor-font", editorFont);
    root.style.setProperty("--editor-font-size", `${s.fontSize}px`);
    root.style.setProperty("--editor-line-height", String(s.lineHeight));
    root.style.setProperty("--editor-max-width", s.readableWidth ? "800px" : "none");
  }, [dark, uiFont, editorFont, s.uiSize, s.fontSize, s.lineHeight, s.readableWidth]);

  // The palette, in the light or dark variant
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    const colors = PALETTES[s.editorPalette][dark ? "dark" : "light"];
    const vars = { ...paletteVars(colors), ...appVars(s.editorPalette, dark) };
    for (const [name, value] of Object.entries(vars)) style.setProperty(name, value);
    colorSystemBars(dark);
    // The default palette sets no app colours, so don't leave the old ones behind
    return () => Object.keys(vars).forEach((name) => style.removeProperty(name));
  }, [s.editorPalette, dark]);
}
