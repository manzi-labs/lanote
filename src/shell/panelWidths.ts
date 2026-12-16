export type Side = "left" | "right";
export type PanelWidths = Record<Side, number>;
export const minPanelWidth = 160;
export const minEditorWidth = 256;

// Leave room for the editor with both panels open.
export function fitPanels(preferred: PanelWidths, viewport: number): PanelWidths {
  const budget = Math.max(2 * minPanelWidth, viewport - minEditorWidth);
  const { left, right } = preferred;
  if (left + right <= budget) return preferred;
  const scaled = Math.round((budget * left) / (left + right));
  const fitted = Math.max(minPanelWidth, Math.min(budget - minPanelWidth, scaled));
  return { left: fitted, right: budget - fitted };
}
