import { useMemo, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { FileTextIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { parent, searchNotes, stem } from "@/notes/files";
import { useNotes } from "@/notes/useNotes";

const MAX_RESULTS = 50;

function Results({ query, onPick }: { query: string; onPick: (path: string) => void }) {
  const { entries, settings } = useNotes();
  const notes = useMemo(
    () => searchNotes(entries, query, settings.hidden).slice(0, MAX_RESULTS),
    [entries, query, settings.hidden],
  );
  if (!notes.length) return <p className="p-4 text-center text-sm text-muted-foreground">No notes found</p>;
  return (
    <ul className="min-h-0 flex-1 overflow-y-auto py-1">
      {notes.map(({ path }) => (
        <li key={path}>
          <button
            type="button"
            onClick={() => onPick(path)}
            className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted"
          >
            <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0">
              <span className="block truncate text-sm">{stem(path)}</span>
              {parent(path) && <span className="block truncate text-xs text-muted-foreground">{parent(path)}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Mobile: finds notes by name or folder. An empty search lists the latest ones. */
export function SearchSheet() {
  const { actions } = useNotes();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const pick = (path: string) => {
    actions.open(path);
    setOpen(false);
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setQuery("");
        setOpen(next);
      }}
    >
      <Dialog.Trigger
        render={<Button variant="ghost" size="icon-lg" className="rounded-full" aria-label="Search notes" />}
      >
        <MagnifyingGlassIcon />
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Popup
          className={cn(
            "fixed inset-0 z-50 flex flex-col bg-sidebar text-sidebar-foreground outline-none",
            "transition-[opacity,scale] duration-200 ease-out motion-reduce:transition-none",
            "data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0",
          )}
        >
          <Dialog.Title className="sr-only">Search notes</Dialog.Title>
          <header className="flex h-12 shrink-0 items-center gap-2 border-b pr-2 pl-4">
            <MagnifyingGlassIcon className="size-4 shrink-0 text-muted-foreground" />
            <input
              type="search"
              autoFocus
              aria-label="Search notes"
              placeholder="Search notes…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
            />
            <Dialog.Close render={<Button variant="ghost">Cancel</Button>} />
          </header>
          <Results query={query} onPick={pick} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
