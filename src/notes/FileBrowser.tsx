import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { ContextMenu as Menu } from "@base-ui/react/context-menu";
import {
  CaretDownIcon,
  CaretRightIcon,
  FileTextIcon,
  FolderIcon,
  FilePlusIcon,
  FolderPlusIcon,
  ArrowsInLineVerticalIcon,
  ArrowsOutLineVerticalIcon,
  DotsThreeIcon,
  CaretUpDownIcon,
  FolderOpenIcon,
} from "@phosphor-icons/react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { BarButton } from "@/shell/BarButton";
import { actions, useNotes, preview } from "./useNotes";
import { basename, stem, parent, compareEntries, ancestors, type Entry } from "./files";

function dropDirectory(target: EventTarget) {
  return target instanceof Element
    ? (target.closest<HTMLElement>("[data-drop-dir]")?.dataset.dropDir ?? "")
    : "";
}

function InlineName() {
  const { draft } = useNotes();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.select();
      input.current?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [draft]);
  if (!draft) return null;
  return (
    <form
      className="p-1"
      onSubmit={(e) => {
        e.preventDefault();
        actions.commit(input.current!.value);
      }}
    >
      <input
        key={draft.name}
        ref={input}
        aria-label={draft.folder ? "Folder name" : "Note name"}
        className="w-full border border-primary bg-background px-1 py-1 outline-none"
        defaultValue={draft.name}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            actions.patch({ draft: undefined });
          }
        }}
      />
      {draft.error && (
        <p role="alert" className="break-words text-destructive">
          {draft.error}
        </p>
      )}
      <div className="flex gap-3 py-1 text-xs">
        <button type="submit">{draft.original ? "Rename" : "Create"}</button>
        <button
          type="button"
          className="text-muted-foreground"
          onClick={() => actions.patch({ draft: undefined })}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function FileMenu({ entry, children, mobile }: { entry?: Entry; children?: ReactNode; mobile: boolean }) {
  const path = entry?.path ?? "";
  const items: [string, () => void][] = [];
  if (!entry || entry.folder)
    items.push(
      ["New note", () => actions.begin(false, path)],
      ["New folder", () => actions.begin(true, path)],
    );
  else items.push(["Open", () => actions.open(path)], ["Open in new tab", () => actions.open(path, true)]);
  if (entry)
    items.push(
      ["Rename", () => actions.begin(entry.folder, undefined, path)],
      ["Copy relative path", () => actions.copyPath(path, true)],
      ["Copy absolute path", () => actions.copyPath(path)],
    );
  if (entry) items.push(["Move to trash", () => actions.remove(path)]);
  if (!mobile) items.push(["Reveal in file manager", () => actions.reveal(path)]);
  if (!entry || entry.folder) items.push(["Refresh", actions.refresh]);
  return (
    <Menu.Root>
      <Menu.Trigger
        className={entry ? "" : "min-h-12 flex-1"}
        tabIndex={entry ? undefined : 0}
        aria-label={entry ? undefined : "Vault root"}
        onKeyDown={(e) => {
          if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
            e.preventDefault();
            const box = e.currentTarget.getBoundingClientRect();
            e.currentTarget.dispatchEvent(
              new MouseEvent("contextmenu", {
                bubbles: true,
                cancelable: true,
                clientX: box.left + 8,
                clientY: box.top + 8,
              }),
            );
          }
        }}
      >
        {children}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="z-[80]">
          <Menu.Popup
            finalFocus={false}
            className="max-h-(--available-height) min-w-44 overflow-y-auto border bg-popover p-1 text-sm text-popover-foreground shadow-lg outline-none"
          >
            {items.map(([label, click]) => (
              <Menu.Item
                key={label}
                className="cursor-default px-3 py-1.5 outline-none data-highlighted:bg-accent"
                onClick={click}
              >
                {label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function FileBrowser({ preferences }: { preferences: () => void }) {
  const { vault, registry, entries, active, settings: s, draft, expanded } = useNotes();
  return (
    <BrowserTree
      vault={vault}
      registry={registry}
      entries={entries}
      pathSelected={active?.path}
      settings={s}
      draft={draft}
      expanded={expanded}
      preferences={preferences}
    />
  );
}

type BrowserProps = Pick<
  ReturnType<typeof useNotes>,
  "vault" | "registry" | "entries" | "settings" | "draft" | "expanded"
> & { pathSelected?: string; preferences: () => void };
const BrowserTree = memo(function BrowserTree({
  vault,
  registry,
  entries,
  pathSelected,
  settings: s,
  draft,
  expanded,
  preferences,
}: BrowserProps) {
  const selected = useRef<HTMLButtonElement>(null);
  const dragged = useRef<string | null>(null);
  const [destination, setDestination] = useState<string | null>(null);
  useEffect(() => {
    // Prevent a file dropped outside the tree from navigating the webview away.
    function guard(event: DragEvent) {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    }
    window.addEventListener("dragover", guard);
    window.addEventListener("drop", guard);
    return () => {
      window.removeEventListener("dragover", guard);
      window.removeEventListener("drop", guard);
    };
  }, []);
  useEffect(() => {
    dragged.current = null;
    setDestination(null);
  }, [vault?.id]);
  useEffect(() => {
    if (s.reveal) selected.current?.scrollIntoView({ block: "nearest" });
  }, [pathSelected, s.reveal]);
  if (preview)
    return <p className="p-4 text-sm text-muted-foreground">Local vaults require the Lanote app.</p>;
  const expandedSet = new Set(expanded);
  const groups = new Map<string, Entry[]>();
  const forced = ancestors((draft?.dir ?? "") + "/_");
  for (const e of entries) {
    if (
      !s.hidden &&
      basename(e.path).startsWith(".") &&
      !forced.includes(e.path) &&
      draft?.original !== e.path
    )
      continue;
    const dir = parent(e.path),
      group = groups.get(dir) ?? [];
    group.push(e);
    groups.set(dir, group);
  }
  const menu = { mobile: registry.mobile };
  function tree(dir: string): ReactNode {
    return (
      <div className={dir ? "ml-3 border-l pl-1" : ""}>
        {draft?.dir === dir && !draft.original && <InlineName />}
        {groups
          .get(dir)
          ?.sort(compareEntries(s))
          .map((e) => {
            const path = e.path;
            if (draft?.original === path) return <InlineName key={path} />;
            const isOpen = expandedSet.has(path),
              current = pathSelected === path;
            const toggle = () => {
              if (isOpen && draft && (draft.dir === path || draft.dir.startsWith(path + "/")))
                actions.patch({ draft: undefined });
              actions.expand(isOpen ? expanded.filter((p) => p !== path) : [...expanded, path]);
            };
            return (
              <div key={path}>
                <FileMenu entry={e} {...menu}>
                  <button
                    ref={current ? selected : null}
                    data-drop-dir={e.folder ? path : dir}
                    data-target={(e.folder && destination === path) || undefined}
                    draggable={!e.folder && !draft}
                    onDragStart={(event) => {
                      if (e.folder || draft) {
                        event.preventDefault();
                        return;
                      }
                      dragged.current = path;
                      event.dataTransfer.setData("application/x-lanote-note", path);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => {
                      dragged.current = null;
                      setDestination(null);
                    }}
                    className="flex w-full items-center gap-1.5 px-1 py-1 text-left hover:bg-muted aria-current:bg-accent data-[target]:bg-accent data-[target]:ring-1 data-[target]:ring-inset data-[target]:ring-primary [&_svg]:size-4 [&_svg]:shrink-0"
                    title={path}
                    aria-current={current}
                    aria-expanded={e.folder ? isOpen : undefined}
                    onKeyDown={(event) => {
                      if (event.key === "F2") actions.begin(e.folder, undefined, path);
                    }}
                    onClick={() => (e.folder ? toggle() : actions.open(path))}
                  >
                    {e.folder ? (
                      <>
                        {isOpen ? <CaretDownIcon /> : <CaretRightIcon />}
                        <FolderIcon />
                      </>
                    ) : (
                      <FileTextIcon className="ml-5 text-muted-foreground" />
                    )}
                    <span className="truncate">{e.folder || s.extensions ? basename(path) : stem(path)}</span>
                  </button>
                </FileMenu>
                {e.folder && isOpen && tree(path)}
              </div>
            );
          })}
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col text-sm">
      {vault && (
        <>
          <div className="flex flex-wrap items-center gap-0.5 border-b px-1 py-1">
            <BarButton label="New note" onClick={actions.newNote}>
              <FilePlusIcon />
            </BarButton>
            <BarButton label="New folder" onClick={() => actions.begin(true)}>
              <FolderPlusIcon />
            </BarButton>
            <BarButton
              label="Expand all"
              onClick={() => actions.expand(entries.filter((e) => e.folder).map((e) => e.path))}
            >
              <ArrowsOutLineVerticalIcon />
            </BarButton>
            <BarButton
              label="Collapse all"
              onClick={() => {
                actions.patch({ draft: undefined });
                actions.expand([]);
              }}
            >
              <ArrowsInLineVerticalIcon />
            </BarButton>
            <DropdownMenu>
              <DropdownMenuTrigger className="p-1" aria-label="File options">
                <DotsThreeIcon size={20} />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {(["name", "created", "modified"] as const).map((sort) => (
                  <DropdownMenuItem key={sort} onClick={() => actions.configure({ sort })}>
                    {s.sort === sort ? "✓ " : ""}Sort by {sort}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuItem onClick={() => actions.configure({ descending: !s.descending })}>
                  {s.descending ? "Sort ascending" : "Sort descending"}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={actions.refresh}>Refresh</DropdownMenuItem>
                <DropdownMenuItem onClick={preferences}>Files and links</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div
            className="flex min-h-0 flex-1 flex-col overflow-auto px-1 py-2 select-none data-[root-target]:bg-accent/40 data-[root-target]:ring-1 data-[root-target]:ring-primary data-[root-target]:ring-inset"
            data-root-target={destination === "" || undefined}
            onDragOver={(event) => {
              if (!dragged.current && !event.dataTransfer.types.includes("Files")) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = dragged.current ? "move" : "copy";
              setDestination(dropDirectory(event.target));
            }}
            onDragLeave={(event) => {
              if (
                !(event.relatedTarget instanceof Node) ||
                !event.currentTarget.contains(event.relatedTarget)
              )
                setDestination(null);
            }}
            onDrop={(event) => {
              event.preventDefault();
              const directory = dropDirectory(event.target);
              const source = dragged.current;
              dragged.current = null;
              setDestination(null);
              if (source) actions.moveNote(source, directory);
              else if (event.dataTransfer.files.length)
                actions.importNotes(directory, Array.from(event.dataTransfer.files));
            }}
          >
            {tree("")}
            <FileMenu {...menu}>
              {!entries.length && !draft && (
                <p className="p-3 text-xs text-muted-foreground">
                  Drop Markdown files here, or right-click or hold to create a note or folder.
                </p>
              )}
            </FileMenu>
          </div>
        </>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger className="mt-auto flex w-full items-center gap-2 border-t p-3 font-medium hover:bg-muted">
          <FolderOpenIcon />
          <span className="flex-1 truncate text-left">{vault ? basename(vault.path) : "Choose vault"}</span>
          <CaretUpDownIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" className="min-w-48">
          {registry.vaults.map((v) => (
            <DropdownMenuItem
              key={v.id}
              title={v.path}
              onClick={() => actions.manage("select", { id: v.id })}
            >
              {v.id === vault?.id ? "✓ " : ""}
              {basename(v.path)}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onClick={() => actions.patch({ dialog: "create" })}>
            Create new vault
          </DropdownMenuItem>
          {!registry.mobile && (
            <DropdownMenuItem onClick={() => pickVault()}>Open folder as vault</DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => actions.patch({ dialog: "manage" })}>
            Manage vaults
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
});
export async function pickVault() {
  try {
    const path = await actions.pick();
    if (path) actions.manage("register", { path });
  } catch (e) {
    actions.patch({ error: String(e) });
  }
}
