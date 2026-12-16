import { useEffect, useState } from "react";
import { FilesIcon, ListBulletsIcon } from "@phosphor-icons/react";
import { EditorPage } from "@/pages/EditorPage";
import { useNotes } from "@/notes/useNotes";
import type { CursorInfo } from "@/editor/cursorInfo";
import { SettingsDialog } from "@/settings/SettingsDialog";
import { useApplySettings } from "@/settings/useApplySettings";
import type { Side } from "./panelWidths";
import { PanelPlaceholder, SidePanel } from "./SidePanel";
import { TabRow } from "./TabBar";
import { StatusBar } from "./StatusBar";
import { TopBar } from "./TopBar";
import { useIsDesktop } from "./useMediaQuery";
import { PanelContext, usePanelWidths } from "./usePanelWidths";

const PANELS_KEY = "lanote:panels";

export function AppShell() {
  const { tabs, active, actions } = useNotes();
  const isDesktop = useIsDesktop();
  const panels = usePanelWidths();
  const [settingsOpen, setSettingsOpen] = useState(false);
  useApplySettings();
  const [cursor, setCursor] = useState<CursorInfo | null>(null);

  // Two separate pieces of state: docked panels remember their own
  // open/closed setting, and at most one mobile drawer is open at a time.
  const [docked, setDocked] = useState<Record<Side, boolean>>(() => {
    const fallback = { left: true, right: false };
    try {
      return { ...fallback, ...JSON.parse(localStorage.getItem(PANELS_KEY) ?? "{}") };
    } catch {
      return fallback; // corrupt value: ignore it
    }
  });
  useEffect(() => localStorage.setItem(PANELS_KEY, JSON.stringify(docked)), [docked]);
  const [drawer, setDrawer] = useState<Side | null>(null);

  const togglePanel = (side: Side) => {
    if (isDesktop) setDocked((d) => ({ ...d, [side]: !d[side] }));
    else setDrawer((d) => (d === side ? null : side));
  };

  const panelProps = (side: Side) => ({
    ...panels.controls(side),
    side,
    docked: isDesktop,
    open: isDesktop ? docked[side] : drawer === side,
    onOpenChange: (open: boolean) => {
      if (isDesktop) setDocked((d) => ({ ...d, [side]: open }));
      else setDrawer(open ? side : null);
    },
  });

  // On mobile, close the drawer after switching notes
  useEffect(() => setDrawer(null), [active?.id]);

  // Let the editor handle its own shortcuts first.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return; // the editor already handled it
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "t" && !e.shiftKey) actions.newNote();
      else if (key === "w" && !e.shiftKey) {
        if (active) actions.close(active.id);
      } else if (key === "tab") actions.cycle(e.shiftKey ? -1 : 1);
      else if (key === "\\") togglePanel("left");
      else if (key === ",") setSettingsOpen(true);
      else return; // not ours: let it through
      e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <PanelContext.Provider value={isDesktop ? panels.dimensions : null}>
      <div className="flex h-screen flex-col bg-background text-foreground">
        <TopBar
          isDesktop={isDesktop}
          tabs={tabs}
          activeId={active?.id ?? null}
          actions={actions}
          onToggleLeft={() => togglePanel("left")}
          onToggleRight={() => togglePanel("right")}
          onOpenSettings={() => setSettingsOpen(true)}
        />
        <div className="flex min-h-0 flex-1">
          <SidePanel title="Files" {...panelProps("left")}>
            <PanelPlaceholder icon={<FilesIcon />}>Your vault's files will show up here.</PanelPlaceholder>
          </SidePanel>

          {/* The editor column: tabs on top (desktop), then the note */}
          <div className="flex min-w-0 flex-1 flex-col">
            {isDesktop && <TabRow tabs={tabs} activeId={active?.id ?? null} actions={actions} />}
            <EditorPage
              note={active}
              onDocChange={actions.updateDoc}
              onNewNote={actions.newNote}
              onCursorChange={setCursor}
            />
          </div>

          <SidePanel title="Outline" {...panelProps("right")}>
            <PanelPlaceholder icon={<ListBulletsIcon />}>
              Headings, backlinks and tags will go here.
            </PanelPlaceholder>
          </SidePanel>
        </div>
        <StatusBar note={active} cursor={cursor} />
        <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      </div>
    </PanelContext.Provider>
  );
}
