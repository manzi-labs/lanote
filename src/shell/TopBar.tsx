import { GearSixIcon, PlusIcon, SidebarSimpleIcon } from "@phosphor-icons/react";
import type { Note, NoteActions } from "@/notes/useNotes";
import { BarButton } from "./BarButton";
import { SearchBar } from "./SearchBar";
import { TabSwitcher } from "./TabSwitcher";

type TopBarProps = {
  isDesktop: boolean;
  tabs: Note[];
  activeId: string | null;
  actions: NoteActions;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onOpenSettings: () => void;
};

export function TopBar({
  isDesktop,
  tabs,
  activeId,
  actions,
  onToggleLeft,
  onToggleRight,
  onOpenSettings,
}: TopBarProps) {
  return (
    <header className="flex h-10 shrink-0 items-center gap-2 border-b bg-sidebar px-1">
      <BarButton label="Toggle left panel (Ctrl+\)" onClick={onToggleLeft}>
        <SidebarSimpleIcon />
      </BarButton>

      {isDesktop ? (
        <div className="flex min-w-0 flex-1 justify-center">
          <SearchBar />
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-end gap-1">
          <BarButton label="New note" onClick={actions.newNote}>
            <PlusIcon />
          </BarButton>
          <TabSwitcher tabs={tabs} activeId={activeId} actions={actions} />
        </div>
      )}

      <BarButton label="Settings (Ctrl+,)" onClick={onOpenSettings}>
        <GearSixIcon />
      </BarButton>
      <BarButton label="Toggle right panel" onClick={onToggleRight}>
        <SidebarSimpleIcon className="-scale-x-100" />
      </BarButton>
    </header>
  );
}
