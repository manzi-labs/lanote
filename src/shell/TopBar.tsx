import { GearSixIcon, SidebarSimpleIcon } from "@phosphor-icons/react";
import { BarButton } from "./BarButton";
import { SearchBar } from "./SearchBar";

type TopBarProps = {
  isDesktop: boolean;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onOpenSettings: () => void;
};

/** On mobile this only shows without a vault; the note's own header takes over after that. */
export function TopBar({ isDesktop, onToggleLeft, onToggleRight, onOpenSettings }: TopBarProps) {
  return (
    <header className="flex h-10 shrink-0 items-center gap-2 border-b bg-sidebar px-1">
      <BarButton label="Toggle left panel (Ctrl+\)" onClick={onToggleLeft}>
        <SidebarSimpleIcon />
      </BarButton>

      <div className="flex min-w-0 flex-1 justify-center">{isDesktop && <SearchBar />}</div>

      <BarButton label="Settings (Ctrl+,)" onClick={onOpenSettings}>
        <GearSixIcon />
      </BarButton>
      {isDesktop && (
        <BarButton label="Toggle right panel" onClick={onToggleRight}>
          <SidebarSimpleIcon className="-scale-x-100" />
        </BarButton>
      )}
    </header>
  );
}
