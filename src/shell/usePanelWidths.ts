import { createContext, useContext, useEffect, useState } from "react";
import { useSettings } from "@/settings/settings";
import { sections, totalWidth } from "@/settings/statusLayout";
import { fitPanels, minPanelWidth, minEditorWidth, type PanelWidths, type Side } from "./panelWidths";

const PANEL_WIDTHS_KEY = "lanote:panelWidths";
export const PanelContext = createContext<(PanelWidths & { viewport: number }) | null>(null);

function loadWidths(): Partial<PanelWidths> {
  try {
    const saved = JSON.parse(localStorage.getItem(PANEL_WIDTHS_KEY) ?? "{}");
    const valid = (width: number) => (Number.isSafeInteger(width) && width >= minPanelWidth ? width : undefined);
    return { left: valid(saved.left), right: valid(saved.right) };
  } catch {
    return {};
  }
}

export function usePanelWidths() {
  const { uiSize } = useSettings();
  const [preferred, setPreferred] = useState(loadWidths);
  const [viewport, setViewport] = useState(window.innerWidth);
  useEffect(() => {
    const measure = () => setViewport(window.innerWidth);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => localStorage.setItem(PANEL_WIDTHS_KEY, JSON.stringify(preferred)), 150);
    return () => clearTimeout(timer);
  }, [preferred]);
  const fallback = 16 * uiSize;
  const widths = fitPanels({ left: preferred.left ?? fallback, right: preferred.right ?? fallback }, viewport);
  function controls(side: Side) {
    const other = side === "left" ? "right" : "left";
    const max = Math.max(minPanelWidth, viewport - minEditorWidth - widths[other]);
    return {
      width: widths[side],
      max,
      onResize: (pixels: number) => {
        setPreferred((previous) => {
          const current = fitPanels(
            { left: previous.left ?? fallback, right: previous.right ?? fallback },
            viewport,
          );
          const limit = viewport - minEditorWidth - current[other];
          const width = Math.max(minPanelWidth, Math.min(limit, Math.round(pixels)));
          return { ...current, [side]: width };
        });
      },
    };
  }
  return { controls, dimensions: { ...widths, viewport } };
}

// Use expanded panel widths so closing a panel leaves the footer in place.
export function useStatusColumns() {
  const { matchSidePanels, statusBarLayout } = useSettings();
  const panels = useContext(PanelContext);
  if (!matchSidePanels || !panels) return { layout: statusBarLayout, linked: false };
  const { left, right, viewport } = panels;
  const pixels = { left, right, center: viewport - left - right };
  const layout = { ...statusBarLayout };
  for (const key of sections) layout[key] = { ...layout[key], width: (totalWidth * pixels[key]) / viewport };
  return { layout, linked: true, tracks: `${left}px minmax(0, 1fr) ${right}px` };
}
