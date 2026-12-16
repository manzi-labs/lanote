import { actions, preview, useNotes } from "@/notes/useNotes";
import { Fragment } from "react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BookOpenIcon,
  DotsThreeVerticalIcon,
  ListIcon,
  PencilSimpleIcon,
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
  const click = item.id === "rename" ? actions.renameActive :
    item.id === "copy-path" ? () => actions.copyPath() : undefined;
  return (
    <DropdownMenuItem disabled={!click || preview} onClick={click} variant={item.destructive ? "destructive" : "default"}>
      <ItemIcon />
      {item.label}
    </DropdownMenuItem>
  );
}

function ViewMenu({ mobile, ...state }: ViewState & { mobile: boolean }) {
  const TriggerIcon = mobile ? ListIcon : DotsThreeVerticalIcon;
  const label = mobile ? "Menu" : "More options";
  const groups = viewMenuGroups
    .map((group) => group.filter((item) => mobile || !item.mobileOnly))
    .filter((group) => group.length > 0);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} />}>
        <TriggerIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {groups.map((group, gi) => (
          <Fragment key={gi}>
            {gi > 0 && <DropdownMenuSeparator />}
            {group.map((item) => (
              <ViewMenuEntry key={item.id} item={item} {...state} />
            ))}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ViewHeader({ title, ...state }: ViewState & { title: string }) {
  const { active } = useNotes();
  const ToggleIcon = state.reading ? PencilSimpleIcon : BookOpenIcon;
  const toggleLabel = state.reading
    ? "Switch to editing view (Ctrl+E)"
    : "Switch to reading view (Ctrl+E)";

  return (
    <header className="flex h-10 shrink-0 items-center gap-1 border-b px-2">
      {/* Left: back/forward on desktop, back only on mobile (placeholders) */}
      <Button variant="ghost" size="icon-sm" disabled aria-label="Navigate back">
        <ArrowLeftIcon />
      </Button>
      <Button variant="ghost" size="icon-sm" disabled aria-label="Navigate forward" className="hidden md:inline-flex">
        <ArrowRightIcon />
      </Button>

      <h1 className="min-w-0 flex-1 truncate text-center text-sm font-medium">{title}</h1>

      {active && active.saved !== active.doc && (
        <Button variant="ghost" size="sm" onClick={actions.save} title="Unsaved changes (Ctrl/Cmd+S)">
          ● Save
        </Button>
      )}

      {/* Right, desktop: reading toggle and more-options menu */}
      <div className="hidden items-center md:flex">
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
        <ViewMenu mobile={false} {...state} />
      </div>

      {/* Right, mobile: hamburger with everything */}
      <div className="md:hidden">
        <ViewMenu mobile {...state} />
      </div>
    </header>
  );
}
