import type { EditorView } from "@codemirror/view";
import { CaretDownIcon, TextHIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { setHeading } from "./commands";

type HeadingMenuProps = {
  view: EditorView | null;
  onOpenChange?: (open: boolean) => void;
};

export function HeadingMenu({ view, onOpenChange }: HeadingMenuProps) {
  return (
    <DropdownMenu onOpenChange={(open) => onOpenChange?.(open)}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full"
            disabled={!view}
            aria-label="Heading"
          />
        }
      >
        <TextHIcon />
        <CaretDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" finalFocus={() => view?.contentDOM ?? false}>
        {[1, 2, 3, 4, 5, 6].map((level) => (
          <DropdownMenuItem
            key={level}
            onClick={() => {
              if (view) setHeading(level)(view);
            }}
          >
            Heading {level}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
