import { Fragment, useRef, useState } from "react";
import type { EditorView } from "@codemirror/view";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toolbarGroups, type ToolbarItem } from "./toolbarItems";
import { HeadingMenu } from "./HeadingMenu";

gsap.registerPlugin(useGSAP);

function ToolbarButton({ item, view }: { item: ToolbarItem; view: EditorView | null }) {
  const ItemIcon = item.icon;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="rounded-full"
            aria-label={item.title}
            disabled={!view}
            onMouseDown={(e) => {
              e.preventDefault(); // keep focus + selection in the editor
              if (view) item.run(view);
            }}
            onClick={(e) => {
              if (e.detail === 0 && view) item.run(view); // keyboard activation
            }}
          />
        }
      >
        <ItemIcon />
      </TooltipTrigger>
      <TooltipContent side="top">{item.title}</TooltipContent>
    </Tooltip>
  );
}

type ToolbarProps = {
  view: EditorView | null;
  /** true while the editor has focus (and we're not in reading view) */
  active: boolean;
};

export function Toolbar({ view, active }: ToolbarProps) {
  const capsuleRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const visible = active || menuOpen;

  useGSAP(
    () => {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      gsap.to(capsuleRef.current, {
        autoAlpha: visible ? 1 : 0, // opacity + visibility
        y: visible ? 0 : 12,
        duration: reduceMotion ? 0 : 0.18,
        delay: visible || reduceMotion ? 0 : 0.08, // ignore blink-length blurs
        ease: "power2.out",
        overwrite: true, // kill a still-running show/hide first
      });
    },
    { dependencies: [visible] },
  );

  return (
    // Full-width, click-through strip that only centres the capsule
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center px-4">
      <div
        ref={capsuleRef}
        role="toolbar"
        aria-label="Formatting"
        className="pointer-events-auto invisible flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border bg-popover/90 px-2 py-1 opacity-0 shadow-lg backdrop-blur"
      >
        <HeadingMenu view={view} onOpenChange={setMenuOpen} />
        {toolbarGroups.map((group, gi) => (
          <Fragment key={gi}>
            <Separator orientation="vertical" className="mx-1 h-5 self-center" />
            {group.map((item) => (
              <ToolbarButton key={item.id} item={item} view={view} />
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
