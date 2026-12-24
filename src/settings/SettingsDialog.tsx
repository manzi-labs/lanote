import { FilesPage, VaultsPage } from "./VaultPages";
import { FilesIcon, FolderOpenIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Tabs } from "@base-ui/react/tabs";
import {
  CaretLeftIcon,
  CaretRightIcon,
  DevicesIcon,
  GearSixIcon,
  InfoIcon,
  PaletteIcon,
  RowsIcon,
  TextAaIcon,
  XIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useIsDesktop } from "@/shell/useMediaQuery";
import { AboutPage, AppearancePage, EditorSettingsPage, GeneralPage } from "./pages";
import { DevicesPage } from "./DevicesPage";
import { StatusBarPage } from "./StatusBarPage";
import { type Settings, resetSettings } from "./settings";

// The pages, in order. Add one here and it appears in both layouts.
const PAGES = [
  {
    id: "general",
    label: "General",
    icon: GearSixIcon,
    Page: GeneralPage,
    keys: ["defaultEditMode", "openInReading"],
  },
  {
    id: "editor",
    label: "Editor",
    icon: TextAaIcon,
    Page: EditorSettingsPage,
    keys: [
      "lineNumbers",
      "relativeLineNumbers",
      "highlightActiveLine",
      "wrapLines",
      "readableWidth",
      "autoPair",
      "spellcheck",
      "vim",
    ],
  },
  {
    id: "files",
    label: "Files and links",
    icon: FilesIcon,
    Page: FilesPage,
    keys: [],
  },
  { id: "vaults", label: "Vaults", icon: FolderOpenIcon, Page: VaultsPage, keys: [] },
  { id: "devices", label: "Devices", icon: DevicesIcon, Page: DevicesPage, keys: [] },
  {
    id: "appearance",
    label: "Appearance",
    icon: PaletteIcon,
    Page: AppearancePage,
    keys: [
      "theme",
      "editorPalette",
      "uiFont",
      "uiFontCustom",
      "uiSize",
      "editorFont",
      "editorFontCustom",
      "fontSize",
      "lineHeight",
    ],
  },
  {
    id: "status",
    label: "Status bar",
    icon: RowsIcon,
    Page: StatusBarPage,
    keys: ["statusBarLayout", "vimStatusLineSegments", "matchSidePanels", "widgetFloats"],
  },
  { id: "about", label: "About", icon: InfoIcon, Page: AboutPage, keys: [] },
] as const;

function ResetButton({ keys }: { keys: readonly (keyof Settings)[] }) {
  if (keys.length === 0) return null;
  return (
    <div className="flex justify-end pt-4">
      <Button variant="outline" size="sm" onClick={() => resetSettings(keys)}>
        Reset to defaults
      </Button>
    </div>
  );
}

type PageId = (typeof PAGES)[number]["id"];

type SettingsDialogProps = {
  initialPage?: PageId;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function SettingsDialog({ initialPage, open, onOpenChange }: SettingsDialogProps) {
  const isDesktop = useIsDesktop();
  const [page, setPage] = useState<PageId>(initialPage ?? "general");
  const [mobileShowsPage, setMobileShowsPage] = useState(!!initialPage); // mobile: list or page?

  const handleOpenChange = (next: boolean) => {
    if (!next) setMobileShowsPage(false); // mobile reopens on the list
    onOpenChange(next);
  };

  const current = PAGES.find((p) => p.id === page)!;

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup
          className={cn(
            "fixed z-50 flex overflow-hidden bg-background text-foreground shadow-xl outline-none",
            "transition-[opacity,scale] duration-200 ease-out motion-reduce:transition-none",
            "data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0",
            isDesktop
              ? "top-1/2 left-1/2 h-[min(560px,85vh)] w-[min(760px,92vw)] -translate-x-1/2 -translate-y-1/2 border"
              : "inset-0 flex-col",
          )}
        >
          {isDesktop ? (
            <Tabs.Root
              orientation="vertical"
              value={page}
              onValueChange={(v) => setPage(v as PageId)}
              className="flex min-w-0 flex-1"
            >
              <div className="flex w-48 shrink-0 flex-col overflow-auto border-r bg-sidebar p-2">
                <Dialog.Title className="px-2 py-2 text-xs font-medium text-muted-foreground uppercase">
                  Settings
                </Dialog.Title>
                <Tabs.List className="flex flex-col gap-0.5">
                  {PAGES.map(({ id, label, icon: Icon }) => (
                    <Tabs.Tab
                      key={id}
                      value={id}
                      className="flex items-center gap-2 px-2 py-1.5 text-left text-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring data-[active]:bg-muted data-[active]:text-foreground"
                    >
                      <Icon className="size-4" />
                      {label}
                    </Tabs.Tab>
                  ))}
                </Tabs.List>
              </div>
              {PAGES.map(({ id, label, Page, keys }) => (
                <Tabs.Panel
                  key={id}
                  value={id}
                  className="min-w-0 flex-1 overflow-y-auto px-6 py-4 outline-none"
                >
                  <h2 className="mb-2 text-base font-medium">{label}</h2>
                  <Page />
                  <ResetButton keys={keys} />
                </Tabs.Panel>
              ))}
            </Tabs.Root>
          ) : (
            <>
              <header className="flex h-12 shrink-0 items-center gap-1 border-b px-2">
                {mobileShowsPage && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="All settings"
                    onClick={() => setMobileShowsPage(false)}
                  >
                    <CaretLeftIcon />
                  </Button>
                )}
                <Dialog.Title className="flex-1 px-2 text-sm font-medium">
                  {mobileShowsPage ? current.label : "Settings"}
                </Dialog.Title>
              </header>
              <div className="flex-1 overflow-y-auto">
                {mobileShowsPage ? (
                  <div className="px-4 py-2">
                    <current.Page />
                    <ResetButton keys={current.keys} />
                  </div>
                ) : (
                  <nav aria-label="Settings pages">
                    {PAGES.map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setPage(id);
                          setMobileShowsPage(true);
                        }}
                        className="flex w-full items-center gap-3 border-b px-4 py-3 text-left text-sm"
                      >
                        <Icon className="size-5 text-muted-foreground" />
                        <span className="flex-1">{label}</span>
                        <CaretRightIcon className="size-4 text-muted-foreground" />
                      </button>
                    ))}
                  </nav>
                )}
              </div>
            </>
          )}
          <Dialog.Close
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Close settings"
                className="absolute top-2 right-2"
              />
            }
          >
            <XIcon />
          </Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
