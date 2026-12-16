import { useState, useRef, useEffect, type KeyboardEvent, type PointerEvent } from "react";
import { ArrowUpIcon, ArrowDownIcon, DotsSixVerticalIcon, GearSixIcon, XIcon } from "@phosphor-icons/react";
import { StatusBarPreview } from "@/shell/StatusBar";
import { useStatusColumns } from "@/shell/usePanelWidths";
import { SettingSwitch } from "./controls";
import { useSettings, setSetting } from "./settings";
import {
  widgets,
  columnTracks,
  dragSection,
  type StatusBarLayout,
  equalWidth,
  minWidth,
  totalWidth,
  resizeColumn,
  resetWidths,
  sections,
  segmentLabels,
  placeWidget,
  alternate,
  type Section,
  type Widget,
} from "./statusLayout";

const SECTION_OPTIONS = sections.map((value) => ({
  value,
  label: { left: "Left", center: "Centre", right: "Right" }[value],
}));
const ACTION_CLASS = "grid size-8 shrink-0 place-items-center hover:bg-muted disabled:opacity-25";

function Order({
  index,
  count,
  section,
  label,
  move,
}: {
  index: number;
  count: number;
  section?: Section;
  label: string;
  move: (to: number) => void;
}) {
  return (
    <>
      <button
        className={ACTION_CLASS}
        aria-label={`Move ${label} up`}
        disabled={!index && (!section || section === "left")}
        onClick={() => move(index - 1)}
      >
        <ArrowUpIcon />
      </button>
      <button
        className={ACTION_CLASS}
        aria-label={`Move ${label} down`}
        disabled={index === count - 1 && (!section || section === "right")}
        onClick={() => move(index + 1)}
      >
        <ArrowDownIcon />
      </button>
    </>
  );
}

function SegmentEditor() {
  const { vimStatusLineSegments: segments } = useSettings();
  function move(from: number, to: number) {
    const next = [...segments];
    next.splice(to, 0, ...next.splice(from, 1));
    setSetting("vimStatusLineSegments", next);
  }
  return (
    <fieldset className="my-2 border bg-sidebar p-2">
      <legend className="px-1 font-medium">Neovim segments</legend>
      {segments.map(({ id, enabled }, index) => (
        <div key={id} className="flex items-center gap-1 py-1">
          <span id={`segment-${id}`} className="flex-1">
            {segmentLabels[id]}
          </span>
          <Order label={segmentLabels[id]} index={index} count={segments.length} move={(to) => move(index, to)} />
          <SettingSwitch
            labelledBy={`segment-${id}`}
            checked={enabled}
            onCheckedChange={(checked) =>
              setSetting(
                "vimStatusLineSegments",
                segments.map((s) => (s.id === id ? { ...s, enabled: checked } : s)),
              )
            }
          />
        </div>
      ))}
    </fieldset>
  );
}

type Drop = { section: Section; index: number };

// The handle captures the pointer, so find the row under it by position.
function destination(e: PointerEvent): Drop | null {
  const group = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-zone]");
  if (!group) return null;
  const rows = Array.from(group.querySelectorAll("[data-widget]"));
  const index = rows.findIndex((row) => {
    const rect = row.getBoundingClientRect();
    return e.clientY < rect.top + rect.height / 2;
  });
  return { section: group.dataset.zone as Section, index: index < 0 ? rows.length : index };
}

function percent(width: number) {
  return ((width * 100) / totalWidth).toFixed(1) + "%";
}

type WidthDrag = {
  key: Section;
  handle: boolean;
  start: number;
  layout: StatusBarLayout;
};

function WidthBar({ expanded }: { expanded: boolean }) {
  const { statusBarLayout: layout } = useSettings();
  const [drag, setDrag] = useState<WidthDrag | null>(null);
  function controls(key: Section, handle: boolean) {
    function adjust(base: StatusBarLayout, delta: number) {
      const next = key === "left" ? "center" : "right";
      const resized = handle
        ? resizeColumn(base, key, base[key].width + delta, next)
        : dragSection(base, key, delta);
      setSetting("statusBarLayout", resized);
    }
    return {
      onPointerDown(e: PointerEvent<HTMLElement>) {
        if (!e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag({ key, handle, start: e.clientX, layout });
      },
      onPointerMove(e: PointerEvent<HTMLElement>) {
        if (drag?.key !== key || drag.handle !== handle || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const pixels = e.currentTarget.parentElement!.getBoundingClientRect().width;
        if (pixels) adjust(drag.layout, ((e.clientX - drag.start) * totalWidth) / pixels);
      },
      onLostPointerCapture() {
        setDrag(null);
      },
      onKeyDown(e: KeyboardEvent<HTMLElement>) {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        adjust(layout, (totalWidth / 100) * (e.key === "ArrowLeft" ? -1 : 1));
      },
    };
  }
  return (
    <div className="relative grid" style={expanded ? { gridTemplateColumns: columnTracks(layout) } : undefined}>
      {expanded ? (
        SECTION_OPTIONS.map(({ label, value }) => (
          <div
            key={value}
            {...controls(value, false)}
            title={label + " " + percent(layout[value].width)}
            className={`@container flex h-12 min-w-0 cursor-grab touch-none items-center justify-center overflow-hidden select-none active:cursor-grabbing ${value === "center" ? "bg-primary/15" : "bg-muted"}`}
          >
            <span className="hidden @min-[5rem]:inline">{label}</span>
            <span className="@min-[5rem]:hidden">{label[0]}</span>
          </div>
        ))
      ) : (
        <StatusBarPreview />
      )}
      {(["left", "center"] as const).map((key) => {
        const next = key === "left" ? "center" : "right";
        const offset = key === "left" ? layout.left.width : totalWidth - layout.right.width;
        return (
          <div
            key={key}
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label={key === "left" ? "Left and centre columns" : "Centre and right columns"}
            aria-valuemin={offset - layout[key].width + minWidth}
            aria-valuemax={offset + layout[next].width - minWidth}
            aria-valuenow={offset}
            aria-valuetext={percent(offset)}
            {...controls(key, true)}
            className="absolute -inset-y-1 flex w-5 -translate-x-1/2 cursor-col-resize touch-none items-center justify-center select-none"
            style={{ left: percent(offset) }}
          >
            <span className="h-full w-1 rounded-full bg-primary ring-1 ring-background" />
          </div>
        );
      })}
    </div>
  );
}

function WidthEditor({ selected, close }: { selected: Section; close: () => void }) {
  const { statusBarLayout: layout } = useSettings();
  const [draft, setDraft] = useState<{ key: Section; text: string } | null>(null);
  const inputs = useRef<Partial<Record<Section, HTMLInputElement>>>({});
  useEffect(() => {
    inputs.current[selected]?.focus();
    inputs.current[selected]?.select();
  }, [selected]);
  return (
    <section id="width-editor" aria-label="Resize status bar sections" className="mt-3 border p-3">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-medium">Section widths</h3>
        <button className="bg-primary px-3 py-1 text-primary-foreground" onClick={close}>
          Done
        </button>
      </div>
      <WidthBar expanded />
      <div className="mt-3 grid grid-cols-3 gap-2">
        {SECTION_OPTIONS.map(({ value, label }) => (
          <label key={value} className="min-w-0">
            {label}
            <span className="mt-1 flex items-center border px-1 focus-within:border-primary">
              <input
                type="number"
                min={10}
                max={80}
                step={0.1}
                inputMode="decimal"
                aria-label={label + " width in percent"}
                ref={(node) => {
                  inputs.current[value] = node ?? undefined;
                }}
                className="h-8 w-full min-w-0 bg-transparent px-1 tabular-nums outline-none"
                value={draft?.key === value ? draft.text : percent(layout[value].width).slice(0, -1)}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setDraft({ key: value, text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={(e) => {
                  const n = e.target.valueAsNumber;
                  if (draft?.key === value && Number.isFinite(n)) {
                    setSetting("statusBarLayout", resizeColumn(layout, value, (n * totalWidth) / 100));
                  }
                  setDraft(null);
                }}
              />
              <span className="text-muted-foreground">%</span>
            </span>
          </label>
        ))}
      </div>
      <p className="mt-2 text-muted-foreground">
        Drag the edges to resize, or drag Centre to move it. Enter a width from 10% to 80%.
      </p>
    </section>
  );
}

function ColumnPreview({ selected, close }: { selected: Section | null; close: () => void }) {
  const { layout, linked } = useStatusColumns();
  const { matchSidePanels } = useSettings();

  return (
    <div className="sticky top-0 z-10 border-b bg-background pb-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-2">
          <SettingSwitch
            labelledBy="match-panels"
            checked={matchSidePanels}
            onCheckedChange={(checked) => setSetting("matchSidePanels", checked)}
          />
          <span id="match-panels" className="font-medium">
            Match side panels
          </span>
        </span>
        {!linked && (
          <button
            className="px-2 py-1 hover:bg-muted disabled:opacity-40"
            disabled={sections.every((key) => layout[key].width === equalWidth)}
            onClick={() => setSetting("statusBarLayout", resetWidths(layout))}
          >
            Reset widths
          </button>
        )}
      </div>
      {linked || selected ? <StatusBarPreview /> : <WidthBar expanded={false} />}
      {!linked && selected ? (
        <WidthEditor selected={selected} close={close} />
      ) : (
        <p className="mt-3 text-muted-foreground">
          {linked
            ? "Resize Files or Outline to adjust the columns. Collapsing a panel keeps its width."
            : "Select a percentage to edit all three widths, or drag a preview divider."}
        </p>
      )}
    </div>
  );
}

export function StatusBarPage() {
  const { layout, linked } = useStatusColumns();
  const { statusBarLayout: manual, widgetFloats } = useSettings();
  const [selected, setSelected] = useState<Section | null>(null);
  const triggers = useRef<Partial<Record<Section, HTMLButtonElement>>>({});
  useEffect(() => {
    if (linked) setSelected(null);
  }, [linked]);
  const [expanded, setExpanded] = useState(false);
  const [drag, setDrag] = useState<Widget | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const active = sections.flatMap((section) => layout[section].widgets);
  const available = (Object.keys(widgets) as Widget[]).filter((id) => !active.includes(id));
  function place(id: Widget, section?: Section, index?: number) {
    setSetting("statusBarLayout", placeWidget(manual, id, section, index));
  }
  function marker(section: Section, index: number) {
    return drop?.section === section && drop.index === index ? (
      <div className="relative">
        <div className="absolute inset-x-0 h-0.5 bg-primary" />
      </div>
    ) : null;
  }
  return (
    <div className="text-xs">
      <ColumnPreview
        selected={selected}
        close={() => {
          if (selected) triggers.current[selected]?.focus();
          setSelected(null);
        }}
      />
      <p className="mt-3 text-muted-foreground">
        Drag or use the arrows to move widgets between sections. Use Float to position each widget within its
        section.
      </p>
      {SECTION_OPTIONS.map(({ value: section, label }) => {
        const group = layout[section];
        return (
          <section key={section} data-zone={section} className="border-b py-3">
            <div className="mb-2 flex items-center gap-3">
              <h3 className="flex-1 text-sm font-medium">{label}</h3>
              {linked ? (
                <span className="tabular-nums">{percent(group.width)}</span>
              ) : (
                <button
                  ref={(node) => {
                    triggers.current[section] = node ?? undefined;
                  }}
                  aria-label={`Edit ${label} width, ${percent(group.width)}`}
                  aria-expanded={selected === section}
                  aria-controls={selected ? "width-editor" : undefined}
                  className="h-8 px-2 tabular-nums underline decoration-dotted underline-offset-4 hover:bg-muted aria-expanded:bg-muted"
                  onClick={() => setSelected(selected === section ? null : section)}
                >
                  {percent(group.width)}
                </button>
              )}
              {!linked && (
                <button
                  aria-label={"Reset " + label + " column width"}
                  disabled={group.width === equalWidth}
                  className="h-8 px-2 hover:bg-muted disabled:opacity-40"
                  onClick={() => setSetting("statusBarLayout", resizeColumn(layout, section, equalWidth))}
                >
                  Reset
                </button>
              )}
            </div>
            {group.widgets.map((id, index) => (
              <div key={id}>
                {marker(section, index)}
                <div
                  data-widget={id}
                  className={`flex flex-wrap items-center py-1 ${drag === id ? "bg-muted" : ""}`}
                >
                  <span
                    className="grid h-8 w-6 cursor-grab touch-none place-items-center text-muted-foreground active:cursor-grabbing"
                    onPointerDown={(e) => {
                      if (e.button !== 0 || !e.isPrimary) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDrag(id);
                    }}
                    onPointerMove={(e) => {
                      if (drag !== id) return;
                      const scroller = e.currentTarget.closest(".overflow-y-auto");
                      if (scroller) {
                        const bounds = scroller.getBoundingClientRect();
                        if (e.clientY < bounds.top + 85) scroller.scrollBy(0, -12);
                        if (e.clientY > bounds.bottom - 35) scroller.scrollBy(0, 12);
                      }
                      setDrop(destination(e));
                    }}
                    onPointerUp={(e) => {
                      const target = destination(e);
                      setDrag(null);
                      setDrop(null);
                      if (drag === id && target) place(id, target.section, target.index);
                    }}
                    onLostPointerCapture={() => {
                      setDrag(null);
                      setDrop(null);
                    }}
                  >
                    <DotsSixVerticalIcon size={16} />
                  </span>
                  <span className="min-w-20 flex-1">{widgets[id]}</span>
                  {id === "vimLine" && (
                    <button
                      className={ACTION_CLASS}
                      aria-label="Configure Neovim status line"
                      aria-expanded={expanded}
                      onClick={() => setExpanded(!expanded)}
                    >
                      <GearSixIcon />
                    </button>
                  )}
                  <label className="flex items-center gap-1 text-muted-foreground">
                    Float
                    <select
                      className="h-8 border bg-background px-1 text-foreground"
                      aria-label={`Float ${widgets[id]} within ${label}`}
                      value={widgetFloats[id]}
                      onChange={(e) =>
                        setSetting("widgetFloats", { ...widgetFloats, [id]: e.target.value as Section })
                      }
                    >
                      {SECTION_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Order
                    index={index}
                    section={section}
                    count={group.widgets.length}
                    label={widgets[id]}
                    move={(to) => {
                      const current = sections.indexOf(section);
                      if (to < 0) place(id, sections[current - 1]);
                      else if (to === group.widgets.length) place(id, sections[current + 1], 0);
                      else place(id, section, to > index ? to + 1 : to);
                    }}
                  />
                  <button className={ACTION_CLASS} aria-label={`Remove ${widgets[id]}`} onClick={() => place(id)}>
                    <XIcon />
                  </button>
                </div>
                {id === "vimLine" && expanded && <SegmentEditor />}
              </div>
            ))}
            {marker(section, group.widgets.length)}
            <select
              className="mt-1 h-8 max-w-full bg-background text-muted-foreground hover:text-foreground"
              aria-label={`Add widget to ${label}`}
              value=""
              onChange={(e) => place(e.target.value as Widget, section)}
            >
              <option value="" disabled>
                + Add widget
              </option>
              {available.map((id) => {
                const other = alternate(id);
                return (
                  <option key={id} value={id}>
                    {widgets[id]}
                    {other && active.includes(other) ? ` (replaces ${widgets[other]})` : ""}
                  </option>
                );
              })}
            </select>
          </section>
        );
      })}
    </div>
  );
}
