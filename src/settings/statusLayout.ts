export const sections = ["left", "center", "right"] as const;
export type Section = (typeof sections)[number];

export const widgets = {
  vimLine: "Neovim status line",
  vimMode: "Vim mode badge",
  connection: "Connection status",
  transfer: "Transfer progress",
  cursor: "Cursor position",
  selection: "Selection information",
};
export type Widget = keyof typeof widgets;
export type WidgetFloats = Record<Widget, Section>;
export const defaultFloats: WidgetFloats = {
  vimLine: "left",
  vimMode: "left",
  connection: "left",
  transfer: "right",
  cursor: "right",
  selection: "right",
};

export function readFloats(value: unknown): WidgetFloats {
  const result = { ...defaultFloats };
  if (record(value)) {
    for (const id of Object.keys(widgets) as Widget[]) {
      result[id] = sections.find((side) => side === value[id]) ?? defaultFloats[id];
    }
  }
  return result;
}

export function groupWidgets(ids: Widget[], floats: WidgetFloats) {
  const groups: Record<Section, Widget[]> = { left: [], center: [], right: [] };
  for (const id of ids) groups[floats[id]].push(id);
  return groups;
}

export type StatusBarLayout = Record<Section, { width: number; widgets: Widget[] }>;

// Store widths in whole units so three equal columns add up exactly.
export const equalWidth = 1000;
export const totalWidth = equalWidth * sections.length;
export const minWidth = totalWidth / 10;
export const maxWidth = totalWidth - 2 * minWidth;

export const defaultLayout: StatusBarLayout = {
  left: { width: equalWidth, widgets: ["connection"] },
  center: { width: equalWidth, widgets: ["vimLine"] },
  right: { width: equalWidth, widgets: ["transfer", "cursor", "selection"] },
};

export function columnTracks(layout: StatusBarLayout) {
  return sections.map((key) => `minmax(0, ${layout[key].width}fr)`).join(" ");
}

export function resetWidths(layout: StatusBarLayout) {
  const next = { ...layout };
  for (const key of sections) next[key] = { ...layout[key], width: equalWidth };
  return next;
}

// A divider affects its two neighbours. Typing a width or resetting it resizes all three.
export function resizeColumn(layout: StatusBarLayout, key: Section, requested: number, neighbour?: Section) {
  const [other, last] = sections.filter((section) => section !== key);
  const width = Math.max(minWidth, Math.min(maxWidth, Math.round(requested)));
  const remaining = totalWidth - width;
  if (neighbour) {
    const pair = layout[key].width + layout[neighbour].width;
    const bounded = Math.min(width, pair - minWidth);
    return {
      ...layout,
      [key]: { ...layout[key], width: bounded },
      [neighbour]: { ...layout[neighbour], width: pair - bounded },
    };
  }
  const share = Math.round((remaining * layout[other].width) / (layout[other].width + layout[last].width));
  const adjusted = Math.max(minWidth, Math.min(remaining - minWidth, share));
  return {
    ...layout,
    [key]: { ...layout[key], width },
    [other]: { ...layout[other], width: adjusted },
    [last]: { ...layout[last], width: remaining - adjusted },
  };
}

export const segmentLabels = {
  mode: "Vim mode",
  title: "Note title",
  type: "File type",
  progress: "Document progress",
  position: "Cursor position",
  words: "Word count",
  characters: "Character count",
};
type SegmentId = keyof typeof segmentLabels;
export type Segment = { id: SegmentId; enabled: boolean };
export const defaultSegments: Segment[] = (Object.keys(segmentLabels) as SegmentId[]).map((id) => ({
  id,
  enabled: ["mode", "title", "type", "progress"].includes(id),
}));

export function alternate(id: Widget) {
  return id === "vimLine" ? "vimMode" : id === "vimMode" ? "vimLine" : undefined;
}

// The insertion index refers to the list before the source is removed.
export function placeWidget(layout: StatusBarLayout, id: Widget, target?: Section, index = Infinity) {
  const next = { ...layout };
  for (const section of sections) {
    const group = layout[section];
    const keep = (item: Widget) => item !== id && item !== alternate(id);
    const items = group.widgets.filter(keep);
    if (section === target) items.splice(group.widgets.slice(0, index).filter(keep).length, 0, id);
    next[section] = { ...group, widgets: items };
  }
  return next;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function readLayout(value: unknown): StatusBarLayout {
  if (!record(value)) return defaultLayout;
  const result = { ...defaultLayout };
  const used = new Set<Widget>();
  for (const section of sections) {
    const group = value[section];
    if (!record(group) || !Array.isArray(group.widgets)) return defaultLayout;
    const width = typeof group.width === "number" ? group.width : 0;
    const items: Widget[] = [];
    for (const item of group.widgets) {
      if (typeof item !== "string" || !Object.prototype.hasOwnProperty.call(widgets, item)) continue;
      const id = item as Widget;
      if (used.has(id)) continue;
      items.push(id);
      used.add(id);
      used.add(alternate(id) ?? id);
    }
    result[section] = { width, widgets: items };
  }
  const widths = sections.map((key) => result[key].width);
  if (widths.some((w) => !Number.isInteger(w) || w < minWidth) || widths.reduce((a, b) => a + b) !== totalWidth) {
    return resetWidths(result);
  }
  return result;
}

export function readSegments(value: unknown): Segment[] {
  if (!Array.isArray(value)) return defaultSegments;
  const remaining = new Map(defaultSegments.map((segment) => [segment.id, segment]));
  const result: Segment[] = [];
  for (const item of value) {
    if (!record(item) || typeof item.enabled !== "boolean") continue;
    const id = item.id as SegmentId;
    if (remaining.delete(id)) result.push({ id, enabled: item.enabled });
  }
  return [...result, ...remaining.values()];
}

// Moving the centre keeps its width fixed and transfers space between the outside columns.
export function dragSection(layout: StatusBarLayout, section: Section, delta: number) {
  if (section === "center") return resizeColumn(layout, "left", layout.left.width + delta, "right");
  return resizeColumn(layout, section, layout[section].width + (section === "left" ? delta : -delta));
}
