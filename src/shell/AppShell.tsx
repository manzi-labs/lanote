import { useCallback, useEffect, useState } from "react";
import { FileBrowser } from "@/notes/FileBrowser";
import { VaultDialog, Welcome } from "@/notes/VaultDialog";
import { flushNotes, start, preview } from "@/notes/useNotes";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ListBulletsIcon } from "@phosphor-icons/react";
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
  const { tabs, active, actions, vault, draft, dialog, error } = useNotes();
  const [discard, setDiscard] = useState<string>();
  const [filesPage, setFilesPage] = useState(false);
  useEffect(() => {
    start();
    if (preview) return;
    const unlisten = getCurrentWindow().onCloseRequested(async (event) => {
      try {
        await flushNotes();
      } catch {
        event.preventDefault();
      }
    });
    const unwatch = listen<string>("vault-changed", actions.refresh);
    window.addEventListener("focus", actions.refresh);
    const background = () => {
      if (document.hidden) void flushNotes().catch(() => {});
    };
    document.addEventListener("visibilitychange", background);
    return () => {
      void unlisten.then((fn) => fn());
      void unwatch.then((fn) => fn());
      window.removeEventListener("focus", actions.refresh);
      document.removeEventListener("visibilitychange", background);
    };
  }, [actions]);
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

  const openFilesSettings = useCallback(() => {
    setDrawer(null);
    setFilesPage(true);
    setSettingsOpen(true);
  }, []);
  const openSettings = () => {
    setFilesPage(false);
    setSettingsOpen(true);
  };
  const togglePanel = (side: Side) => {
    if (isDesktop) setDocked((d) => ({ ...d, [side]: !d[side] }));
    else setDrawer((d) => (d === side ? null : side));
  };

  // Typing again takes back "Discard edits and reload?"
  useEffect(() => setDiscard(undefined), [active?.doc]);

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
  useEffect(() => {
    setDrawer(null);
    setDiscard(undefined);
  }, [active?.id]);

  useEffect(() => {
    if (draft) {
      if (isDesktop) setDocked((d) => ({ ...d, left: true }));
      else setDrawer("left");
    }
  }, [draft, isDesktop]);
  useEffect(() => {
    if (dialog) {
      setDrawer(null);
      setSettingsOpen(false);
    }
  }, [dialog]);
  // Let the editor handle its own shortcuts first.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return; // the editor already handled it
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (dialog || settingsOpen || draft) return;
      if ((key === "t" || key === "n") && !e.shiftKey) actions.newNote();
      else if (key === "s") actions.save();
      else if (key === "o" && !preview) actions.patch({ dialog: vault ? "open" : "manage" });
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

  const welcome = !vault && !preview;

  return (
    <PanelContext.Provider value={isDesktop ? panels.dimensions : null}>
      <div className="flex h-screen flex-col bg-background text-foreground">
        {(isDesktop || welcome) && (
          <TopBar
            isDesktop={isDesktop}
            onToggleLeft={() => togglePanel("left")}
            onToggleRight={() => togglePanel("right")}
            onOpenSettings={openSettings}
          />
        )}
        <div className="flex min-h-0 flex-1">
          <SidePanel title="Files" {...panelProps("left")}>
            <FileBrowser preferences={openFilesSettings} />
          </SidePanel>

          {/* The editor column: tabs on top (desktop), then the note */}
          <div className="flex min-w-0 flex-1 flex-col">
            {isDesktop && <TabRow tabs={tabs} activeId={active?.id ?? null} actions={actions} />}
            {error && !dialog && (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 border-b p-2 text-xs text-destructive"
              >
                <span className="break-all">{error}</span>
                <button onClick={() => actions.patch({ error: undefined })}>Dismiss</button>
              </div>
            )}
            {active && active.failure && (
              <div className="flex items-center gap-3 border-b px-3 py-1 text-xs">
                <span className="mr-auto text-muted-foreground">Save failed</span>
                <button
                  onClick={() => {
                    if (discard === active.id) {
                      actions.reload(active.path);
                      setDiscard(undefined);
                    } else setDiscard(active.id);
                  }}
                >
                  {discard === active.id ? "Discard edits and reload?" : "Reload from disk"}
                </button>
                <button onClick={actions.save}>Retry</button>
              </div>
            )}
            {welcome ? (
              <Welcome />
            ) : (
              <EditorPage
                key={vault?.id}
                note={active}
                onNewNote={actions.newNote}
                onCursorChange={setCursor}
                mobile={
                  isDesktop
                    ? undefined
                    : {
                        onOpenFiles: () => togglePanel("left"),
                        onOpenOutline: () => togglePanel("right"),
                        onOpenSettings: openSettings,
                      }
                }
              />
            )}
          </div>

          <SidePanel title="Outline" {...panelProps("right")}>
            <PanelPlaceholder icon={<ListBulletsIcon />}>
              Headings, backlinks and tags will go here.
            </PanelPlaceholder>
          </SidePanel>
        </div>
        <StatusBar note={active} cursor={cursor} />
        <SettingsDialog
          key={String(filesPage)}
          initialPage={filesPage ? "files" : undefined}
          open={settingsOpen}
          onOpenChange={(open) => {
            setSettingsOpen(open);
            if (!open) setFilesPage(false);
          }}
        />
        {dialog && <VaultDialog key={dialog} />}
      </div>
    </PanelContext.Provider>
  );
}
