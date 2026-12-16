// Run with node --experimental-strip-types --test tests/statusLayout.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { fitPanels } from "../src/shell/panelWidths.ts";
import {
  defaultLayout,
  dragSection,
  defaultFloats,
  readFloats,
  groupWidgets,
  defaultSegments,
  placeWidget,
  readLayout,
  readSegments,
  sections,
  resizeColumn,
  resetWidths,
  totalWidth,
  minWidth,
  equalWidth,
} from "../src/settings/statusLayout.ts";

function widths(layout) {
  return sections.map((key) => layout[key].width);
}

test("old alignment preferences migrate without moving widgets", () => {
  const previous = {
    left: { alignment: "right", widgets: ["cursor", "connection"] },
    center: { alignment: "left", widgets: [] },
    right: { alignment: "center", widgets: ["vimMode"] },
  };
  const restored = readLayout(previous);
  assert.deepEqual(widths(restored), [1000, 1000, 1000]);
  for (const key of sections) assert.deepEqual(restored[key].widgets, previous[key].widgets);
});

test("a wider column takes space from both others and widths survive reload", () => {
  for (const key of sections) {
    const layout = resizeColumn(defaultLayout, key, 1500);
    assert.deepEqual(
      widths(layout),
      sections.map((id) => (id === key ? 1500 : 750)),
    );
    assert.deepEqual(readLayout(JSON.parse(JSON.stringify(layout))), layout);
    assert.deepEqual(resizeColumn(layout, key, equalWidth), defaultLayout);
  }
});

test("a divider keeps the opposite column fixed and both neighbours visible", () => {
  const moved = resizeColumn(defaultLayout, "left", 2200, "center");
  assert.deepEqual(widths(moved), [1700, 300, 1000]);
  assert.deepEqual(widths(resizeColumn(moved, "center", 900, "right")), [1700, 900, 400]);
  const custom = placeWidget(moved, "cursor", "left");
  assert.deepEqual(resetWidths(custom), placeWidget(defaultLayout, "cursor", "left"));
});

test("repeated resizes respect limits and corrupt widths recover independently of content", () => {
  let layout = defaultLayout;
  for (const width of [0, 501, 1593, 3000, 1021, 400, 1350]) {
    for (const key of sections) {
      layout = resizeColumn(layout, key, width);
      assert.equal(
        widths(layout).reduce((a, b) => a + b),
        totalWidth,
      );
      assert(widths(layout).every((w) => w >= minWidth));
    }
  }
  assert.deepEqual(readLayout({ ...layout, left: { ...layout.left, width: -1 } }), defaultLayout);
});

test("moving down accounts for removal of the original row", () => {
  const moved = placeWidget(defaultLayout, "transfer", "right", 2);
  assert.deepEqual(moved.right.widgets, ["cursor", "transfer", "selection"]);
  assert.deepEqual(placeWidget(moved, "transfer", "right", 0), defaultLayout);
});

test("switching Vim presentation frees the previous section", () => {
  const compact = placeWidget(defaultLayout, "vimMode", "left");
  assert.deepEqual(compact.center.widgets, []);
  assert.deepEqual(compact.left.widgets, ["connection", "vimMode"]);
  assert.deepEqual(placeWidget(compact, "vimLine", "center"), defaultLayout);
});

test("empty groups survive reload and invalid layouts fall back safely", () => {
  let empty = defaultLayout;
  for (const section of sections) {
    for (const id of defaultLayout[section].widgets) empty = placeWidget(empty, id);
  }
  assert.deepEqual(readLayout(empty), empty);
  assert.deepEqual(readLayout({ left: null }), defaultLayout);
  const broken = {
    ...defaultLayout,
    left: { alignment: "up", widgets: ["connection", "constructor", "cursor", "cursor", "vimMode"] },
  };
  const fixed = readLayout(broken);
  assert.deepEqual(fixed.left, { width: equalWidth, widgets: ["connection", "cursor", "vimMode"] });
  assert.deepEqual(fixed.center.widgets, []);
  assert.deepEqual(fixed.right.widgets, ["transfer", "selection"]);
});

test("segment order and disabled flags survive reload, missing entries are restored", () => {
  const saved = [
    { id: "words", enabled: true },
    { id: "mode", enabled: false },
  ];
  const restored = readSegments([...saved, null, { id: "unknown", enabled: true }, ...defaultSegments]);
  assert.deepEqual(restored.slice(0, 2), saved);
  assert.equal(restored.length, defaultSegments.length);
  assert.deepEqual(readSegments(restored), restored);
});

test("panel widths fit a smaller desktop without losing preferred widths", () => {
  const preferred = { left: 480, right: 320 };
  assert.deepEqual(fitPanels(preferred, 896), { left: 384, right: 256 });
  assert.deepEqual(fitPanels(preferred, 1280), preferred);
  assert.deepEqual(fitPanels({ left: 900, right: 160 }, 768), { left: 352, right: 160 });
});

test("floating a widget never changes its section or the order of its neighbours", () => {
  const layout = placeWidget(placeWidget(defaultLayout, "cursor", "center"), "connection", "center");
  const ids = layout.center.widgets;
  for (const side of sections) {
    const floats = readFloats(JSON.parse(JSON.stringify({ ...defaultFloats, vimLine: side })));
    const grouped = groupWidgets(ids, floats);
    assert.equal(grouped[side][0], "vimLine");
    assert(grouped.left.includes("connection"));
    assert(grouped.right.includes("cursor"));
    assert.deepEqual(ids, ["vimLine", "cursor", "connection"]);
  }
});

test("missing and invalid floats default to a left-aligned Neovim line", () => {
  assert.equal(defaultFloats.vimLine, "left");
  assert.deepEqual(readFloats(null), defaultFloats);
  assert.deepEqual(readFloats({ vimLine: "start", cursor: "center", unknown: "left" }), {
    ...defaultFloats,
    cursor: "center",
  });
});

test("moving the centre transfers space while preserving its width and widget positions", () => {
  const layout = placeWidget(defaultLayout, "connection", "center");
  const moved = dragSection(layout, "center", 300);
  assert.deepEqual(widths(moved), [1300, 1000, 700]);
  assert.deepEqual(moved.center.widgets, layout.center.widgets);
  assert.deepEqual(widths(dragSection(moved, "center", -4000)), [300, 1000, 1700]);
  assert.deepEqual(dragSection(moved, "center", -300), layout);
});

test("dragging outer sections shares the remaining space and respects both limits", () => {
  assert.deepEqual(widths(dragSection(defaultLayout, "left", 500)), [1500, 750, 750]);
  assert.deepEqual(widths(dragSection(defaultLayout, "right", -500)), [750, 750, 1500]);
  assert.deepEqual(widths(dragSection(defaultLayout, "right", -5000)), [300, 300, 2400]);
  assert.deepEqual(widths(dragSection(defaultLayout, "left", -5000)), [300, 1350, 1350]);
});
