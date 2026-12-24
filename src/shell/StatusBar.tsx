import { useMemo, type ReactNode } from "react";
import { Progress } from "@base-ui/react/progress";
import { ArrowDownIcon, ArrowUpIcon } from "@phosphor-icons/react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { CursorInfo } from "@/editor/cursorInfo";
import { type VimMode, useVimMode } from "@/editor/vimMode";
import { cn } from "@/lib/utils";
import type { Note } from "@/notes/useNotes";
import { useSettings } from "@/settings/settings";
import { groupWidgets, columnTracks, sections, type Segment, type Widget } from "@/settings/statusLayout";
import {
  countDevices,
  deviceSummary,
  type DeviceStatus,
  type SyncState,
  type SyncStatus,
  type Transfer,
  useSyncStatus,
} from "@/sync/syncStatus";
import { useStatusColumns } from "./usePanelWidths";

const STATE_LABELS: Record<SyncState, string> = {
  synced: "synced",
  syncing: "syncing",
  unshared: "online, no shared vault",
  offline: "offline",
};

function dotColour(devices: DeviceStatus[], error: string | null) {
  if (error) return "bg-destructive";
  if (!devices.length) return "border border-muted-foreground";
  if (devices.some((d) => d.state === "syncing")) return "bg-amber-500";
  return devices.some((d) => d.state === "synced") ? "bg-emerald-500" : "bg-muted-foreground";
}

function DevicesStatus({ devices, error }: Pick<SyncStatus, "devices" | "error">) {
  const summary = error ? "Sync error" : deviceSummary(devices);
  const { total, online } = countDevices(devices);
  const details = error
    ? [error]
    : total
      ? devices.map((d) => `${d.name}: ${STATE_LABELS[d.state]}`)
      : ["Notes are only stored on this device. Pair another in Settings, under Devices."];
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={[summary, ...details].join(". ")}
            className="flex h-full min-w-0 items-center gap-1.5 px-2 tabular-nums hover:bg-muted"
          />
        }
      >
        <span className={cn("size-2 shrink-0 rounded-full", dotColour(devices, error))} />
        <span className="hidden truncate @min-[15rem]:inline">{summary}</span>
        {!error && total > 0 && (
          <span className="@min-[15rem]:hidden">
            {online}/{total}
          </span>
        )}
      </TooltipTrigger>
      <TooltipContent side="top">
        <div>
          {details.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

function TransferProgress({ transfer }: { transfer: Transfer }) {
  const known = transfer.total > 0;
  const verb = transfer.direction === "upload" ? "Uploading" : "Downloading";
  const DirIcon = transfer.direction === "upload" ? ArrowUpIcon : ArrowDownIcon;
  return (
    <Progress.Root
      value={known ? transfer.done : null} // null = indeterminate
      max={known ? transfer.total : 100}
      getAriaValueText={() => (known ? `${verb} ${transfer.done} of ${transfer.total}` : `${verb}…`)}
      className="flex items-center gap-1 px-1"
    >
      <DirIcon className="size-3 shrink-0" aria-hidden />
      <Progress.Label className="sr-only">{verb}</Progress.Label>
      <Progress.Track className="relative h-1 w-8 overflow-hidden bg-muted @min-[20rem]:w-16">
        <Progress.Indicator className="bg-primary transition-[width] duration-200 data-[indeterminate]:w-1/3 data-[indeterminate]:animate-pulse" />
      </Progress.Track>
      {known && (
        <span className="hidden tabular-nums @min-[24rem]:inline">
          {transfer.done}/{transfer.total}
        </span>
      )}
    </Progress.Root>
  );
}

const VIM_COLOURS: Record<VimMode, string> = {
  NORMAL: "bg-primary text-primary-foreground",
  INSERT: "bg-emerald-600 text-white",
  VISUAL: "bg-amber-500 text-black",
  "V-LINE": "bg-amber-500 text-black",
  "V-BLOCK": "bg-amber-500 text-black",
  REPLACE: "bg-destructive text-white",
};

function VimModeBadge({ mode }: { mode: VimMode }) {
  return (
    <span
      aria-live="polite"
      aria-label={`Vim ${mode.toLowerCase()} mode`}
      className={cn("flex shrink-0 items-center px-2 font-semibold tracking-wide", VIM_COLOURS[mode])}
    >
      {mode}
    </span>
  );
}

function position(cursor: CursorInfo) {
  return `Ln ${cursor.line}, Col ${cursor.col}`;
}

function selectionText(cursor: CursorInfo) {
  const parts = [];
  if (cursor.selections > 1) parts.push(`${cursor.selections} selections`);
  if (cursor.selectedChars > 0) {
    if (cursor.selectedLines > 1) parts.push(`${cursor.selectedLines} lines`);
    parts.push(`${cursor.selectedChars} selected`);
  }
  return parts.join(", ");
}

function VimLine({
  mode,
  note,
  cursor,
  segments,
}: {
  mode: VimMode;
  note: Note;
  cursor: CursorInfo;
  segments: Segment[];
}) {
  const countWords = segments.some((s) => s.enabled && s.id === "words");
  const words = useMemo(() => (countWords ? (note.doc.match(/\S+/gu)?.length ?? 0) : 0), [countWords, note.doc]);
  const values = {
    title: note.title,
    type: "Markdown",
    progress: Math.round((100 * cursor.line) / cursor.totalLines) + "%",
    position: position(cursor),
    words: words + (words === 1 ? " word" : " words"),
    characters: note.doc.length + (note.doc.length === 1 ? " char" : " chars"),
  };
  return (
    <div className="flex min-w-0 items-stretch tabular-nums">
      {segments.map(({ id, enabled }) => {
        if (!enabled) return null;
        if (id === "mode") return <VimModeBadge key={id} mode={mode} />;
        return (
          <span
            key={id}
            title={values[id]}
            className={cn(
              "flex items-center bg-muted px-1.5 odd:bg-primary/10",
              id === "title" ? "min-w-0 text-foreground" : "shrink-0",
              id === "position" && "select-none",
              id === "type" && "hidden @min-[12rem]:flex",
            )}
          >
            <span className="truncate">{values[id]}</span>
          </span>
        );
      })}
    </div>
  );
}

type EditorStatus = { cursor: CursorInfo | null; note: Note | null | undefined };
type BarProps = EditorStatus & SyncStatus & { mode: VimMode | null; preview?: boolean };

function Bar({ cursor, note, devices, error, transfer, mode, preview }: BarProps) {
  const { vimStatusLineSegments, widgetFloats } = useSettings();
  const { layout: statusBarLayout, tracks } = useStatusColumns();
  const selection = cursor && selectionText(cursor);
  const content: Record<Widget, ReactNode> = {
    connection: <DevicesStatus devices={devices} error={error} />,
    transfer: transfer && <TransferProgress transfer={transfer} />,
    vimMode: mode && cursor && <VimModeBadge mode={mode} />,
    vimLine: mode && cursor && note && vimStatusLineSegments.some((s) => s.enabled) && (
      <VimLine mode={mode} cursor={cursor} note={note} segments={vimStatusLineSegments} />
    ),
    cursor: cursor && (
      <span aria-live="polite" className="flex items-center px-2 tabular-nums select-none">
        {position(cursor)}
      </span>
    ),
    selection: selection && (
      <span aria-live="polite" className="flex min-w-0 items-center px-2 tabular-nums" title={selection}>
        <span className="truncate">{selection}</span>
      </span>
    ),
  };
  return (
    <div
      style={{ gridTemplateColumns: !preview && tracks ? tracks : columnTracks(statusBarLayout) }}
      className={cn(
        "grid h-6 min-h-[20px] bg-sidebar text-[11px] leading-none whitespace-nowrap text-muted-foreground",
        preview && "divide-x border",
      )}
    >
      {sections.map((section) => {
        const { widgets } = statusBarLayout[section];
        const groups = groupWidgets(
          widgets.filter((id) => !!content[id]),
          widgetFloats,
        );
        const mixed = sections.filter((side) => groups[side].length).length > 1;
        return (
          <div
            key={section}
            data-section={section}
            className={cn(
              "@container min-w-0 overflow-x-auto [scrollbar-width:none]",
              mixed ? "grid grid-cols-[1fr_auto_1fr]" : "flex",
            )}
          >
            {sections.map((side) => {
              if (!mixed && !groups[side].length) return null;
              return (
                <div
                  key={side}
                  className={cn(
                    "flex items-stretch",
                    !mixed && "w-full min-w-0",
                    side === "center" && "justify-center-safe",
                    side === "right" && "justify-end-safe",
                  )}
                >
                  {groups[side].map((id) => (
                    <div
                      key={id}
                      data-status-widget={id}
                      className={cn(
                        "flex items-stretch",
                        id === "vimLine"
                          ? "max-w-full shrink-0 overflow-x-auto [scrollbar-width:none]"
                          : id === "selection"
                            ? "min-w-16"
                            : "shrink-0",
                      )}
                    >
                      {content[id]}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export function StatusBarPreview() {
  return (
    <div className="overflow-x-auto" aria-label="Status bar preview">
      <div className="md:[zoom:0.8]">
        <Bar
          preview
          mode="NORMAL"
          note={{ id: "preview", path:"Ideas.md",saved:"", title: "Ideas", doc: "# Ideas\nDraft text\n\nMore\nLines" }}
          cursor={{ line: 2, col: 4, totalLines: 5, selections: 1, selectedChars: 5, selectedLines: 1 }}
          devices={[
            { name: "Laptop", state: "synced" },
            { name: "Phone", state: "offline" },
          ]}
          error={null}
          transfer={{ direction: "upload", done: 2, total: 3 }}
        />
      </div>
    </div>
  );
}

export function StatusBar({ cursor, note }: EditorStatus) {
  const sync = useSyncStatus();
  const mode = useVimMode();
  return (
    <footer className="shrink-0 border-t">
      <Bar cursor={cursor} note={note} mode={mode} {...sync} />
    </footer>
  );
}
