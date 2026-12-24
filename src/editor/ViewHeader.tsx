import { actions, preview, useNotes } from "@/notes/useNotes";
import { Fragment, type ReactNode } from "react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BookOpenIcon,
  DotsThreeVerticalIcon,
  GearSixIcon,
  ListBulletsIcon,
  ListIcon,
  PencilSimpleIcon,
  SidebarSimpleIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { EditMode } from "./viewMode";
import { viewMenuGroups, type ViewMenuItem } from "./viewMenuItems";

type ViewState = {
  editMode: EditMode;
  reading: boolean;
  onEditModeChange: (mode: EditMode) => void;
  onToggleReading: () => void;
};

/** What the mobile header opens, since there's no top bar there. */
export type MobileNav = {
  onOpenFiles: () => void;
  onOpenOutline: () => void;
  onOpenSettings: () => void;
};

/** Menu items that do something so far. The rest are placeholders. */
const itemActions: Record<string, () => void> = {
  rename: actions.renameActive,
  "copy-path": () => actions.copyPath(),
};

function ViewMenuEntry({ item, editMode, reading, onEditModeChange, onToggleReading }: ViewState & { item: ViewMenuItem }) {
  if (item.kind === "source-mode") {
    const ItemIcon = item.icon;
    return (
      <DropdownMenuCheckboxItem
        checked={editMode === "source"}
        onCheckedChange={(checked) => onEditModeChange(checked ? "source" : "live")}
      >
        <ItemIcon />
        {item.label}
      </DropdownMenuCheckboxItem>
    );
  }

  if (item.kind === "reading-view") {
    const ItemIcon = reading ? PencilSimpleIcon : BookOpenIcon;
    return (
      <DropdownMenuItem onClick={onToggleReading}>
        <ItemIcon />
        {reading ? "Editing view" : "Reading view"}
      </DropdownMenuItem>
    );
  }

  const ItemIcon = item.icon;
  const click = itemActions[item.id];
  return (
    <DropdownMenuItem disabled={!click || preview} onClick={click} variant={item.destructive ? "destructive" : "default"}>
      <ItemIcon />
      {item.label}
    </DropdownMenuItem>
  );
}

function ViewMenuGroups({ groups, ...state }: ViewState & { groups: ViewMenuItem[][] }) {
  return groups.map((group, gi) => (
    <Fragment key={gi}>
      {gi > 0 && <DropdownMenuSeparator />}
      {group.map((item) => (
        <ViewMenuEntry key={item.id} item={item} {...state} />
      ))}
    </Fragment>
  ));
}

const desktopGroups = viewMenuGroups.map((group) => group.filter((item) => !item.mobileOnly));
// Mobile leaves the placeholders out
const mobileGroups = viewMenuGroups
  .map((group) => group.filter((item) => item.kind || itemActions[item.id]))
  .filter((group) => group.length > 0);

function ViewMenu(state: ViewState) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="More options" />}>
        <DotsThreeVerticalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <ViewMenuGroups groups={desktopGroups} {...state} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SaveButton() {
  const { active } = useNotes();
  if (!active || active.saved === active.doc) return null;
  return (
    <Button variant="ghost" size="sm" onClick={actions.save} title="Unsaved changes (Ctrl/Cmd+S)">
      ● Save
    </Button>
  );
}

/** Mobile: the only bar. One menu holds the note's options and the app's. */
export function MobileHeader({ title, nav, children }: { title?: string; nav: MobileNav; children?: ReactNode }) {
  return (
    <header className="flex h-11 shrink-0 items-center gap-1 border-b px-1">
      <Button variant="ghost" size="icon-lg" aria-label="Files" onClick={nav.onOpenFiles}>
        <SidebarSimpleIcon />
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-center text-sm font-medium">{title}</h1>
      <SaveButton />
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-lg" aria-label="Menu" />}>
          <ListIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {children}
          <DropdownMenuItem onClick={nav.onOpenOutline}>
            <ListBulletsIcon />
            Outline
          </DropdownMenuItem>
          <DropdownMenuItem onClick={nav.onOpenSettings}>
            <GearSixIcon />
            Settings
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}

/** The note's part of the mobile menu. */
export function MobileViewItems(state: ViewState) {
  return (
    <>
      <ViewMenuGroups groups={mobileGroups} {...state} />
      <DropdownMenuSeparator />
    </>
  );
}

export function ViewHeader({ title, ...state }: ViewState & { title: string }) {
  const ToggleIcon = state.reading ? PencilSimpleIcon : BookOpenIcon;
  const toggleLabel = state.reading
    ? "Switch to editing view (Ctrl+E)"
    : "Switch to reading view (Ctrl+E)";

  return (
    <header className="flex h-10 shrink-0 items-center gap-1 border-b px-2">
      {/* Left: back/forward (placeholders) */}
      <Button variant="ghost" size="icon-sm" disabled aria-label="Navigate back">
        <ArrowLeftIcon />
      </Button>
      <Button variant="ghost" size="icon-sm" disabled aria-label="Navigate forward">
        <ArrowRightIcon />
      </Button>

      <h1 className="min-w-0 flex-1 truncate text-center text-sm font-medium">{title}</h1>

      <SaveButton />

      {/* Right: reading toggle and more-options menu */}
      <div className="flex items-center">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button variant="ghost" size="icon-sm" aria-label={toggleLabel} onClick={state.onToggleReading} />
            }
          >
            <ToggleIcon />
          </TooltipTrigger>
          <TooltipContent side="bottom">{toggleLabel}</TooltipContent>
        </Tooltip>
        <ViewMenu {...state} />
      </div>
    </header>
  );
}
