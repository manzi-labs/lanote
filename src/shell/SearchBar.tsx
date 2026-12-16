import { MagnifyingGlassIcon } from "@phosphor-icons/react";

/** The search field in the top bar. Not wired up yet: it needs the vault. */
export function SearchBar() {
  return (
    <form role="search" className="relative flex h-7 w-full max-w-md items-center" onSubmit={(e) => e.preventDefault()}>
      <MagnifyingGlassIcon className="pointer-events-none absolute left-2 size-3.5 text-muted-foreground" />
      <input
        type="search"
        aria-label="Search notes"
        placeholder="Search notes…"
        className="h-full w-full border bg-background pr-2 pl-7 text-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
      />
    </form>
  );
}
