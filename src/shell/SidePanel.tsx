import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { minPanelWidth, type Side } from "./panelWidths";

type SidePanelProps = {
  side: Side;
  title: string;
  width: number;
  max: number;
  onResize: (pixels: number) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** true = sit beside the editor (desktop); false = slide over it (mobile) */
  docked: boolean;
  children: ReactNode;
};

export function SidePanel({
  side,
  title,
  open,
  onOpenChange,
  docked,
  children,
  width,
  max,
  onResize,
}: SidePanelProps) {
  const [drag, setDrag] = useState<{ x: number; width: number } | null>(null);
  const direction = side === "left" ? 1 : -1;
  if (!docked) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        {/* shadcn's sheet: use the sidebar colours, drop its × (Escape or a
            tap on the backdrop closes it) */}
        <SheetContent side={side} showCloseButton={false} className="gap-0 bg-sidebar text-sidebar-foreground">
          <div className="flex h-9 shrink-0 items-center border-b px-3">
            <SheetTitle>{title}</SheetTitle>
          </div>
          {children}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <aside
      style={{ width: open ? width : 0 }}
      aria-label={title}
      inert={!open} // closed = unfocusable and hidden from screen readers
      className={cn(
        "relative flex shrink-0 overflow-hidden bg-sidebar text-sidebar-foreground",
        !drag && "transition-[width] duration-200 ease-out motion-reduce:transition-none",
        side === "left" ? "border-r" : "justify-end border-l",
        !open && "border-0",
      )}
    >
      {/* Keep the contents at their expanded width while the panel closes. */}
      <div style={{ width: width - 1 }} className="flex shrink-0 flex-col">
        <div className="flex h-9 shrink-0 items-center border-b px-3">
          <h2 className="text-sm font-medium">{title}</h2>
        </div>
        {children}
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={title + " width"}
        aria-valuenow={width}
        aria-valuemin={minPanelWidth}
        aria-valuemax={max}
        aria-valuetext={width + " px"}
        tabIndex={0}
        className={cn(
          "absolute inset-y-0 w-2 cursor-col-resize touch-none select-none hover:bg-primary/20 focus-visible:bg-primary/30",
          side === "left" ? "right-0" : "left-0",
        )}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDrag({ x: e.clientX, width });
        }}
        onPointerMove={(e) => {
          if (drag && e.currentTarget.hasPointerCapture(e.pointerId))
            onResize(drag.width + direction * (e.clientX - drag.x));
        }}
        onLostPointerCapture={() => setDrag(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          onResize(width + direction * (e.key === "ArrowLeft" ? -8 : 8));
        }}
      />
    </aside>
  );
}

/** The "nothing here yet" body both panels use for now. */
export function PanelPlaceholder({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-muted-foreground [&_svg]:size-6">
      {icon}
      <p>{children}</p>
    </div>
  );
}
