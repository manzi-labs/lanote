import {
  type Icon,
  LinkSimpleIcon, CodeIcon, BookOpenIcon,
  PushPinIcon, BookmarkSimpleIcon,
  PencilLineIcon, FolderSimpleIcon, GitMergeIcon, ListPlusIcon,
  MagnifyingGlassIcon, SwapIcon,
  CopyIcon, ClockCounterClockwiseIcon, ArrowSquareOutIcon, ShareNetworkIcon, FilePdfIcon,
  TrashIcon,
} from "@phosphor-icons/react";

export type ViewMenuItem = {
  id: string;
  label: string;
  icon: Icon;
  /** "action" (default) = a plain click, see itemActions in ViewHeader; the others have their own state. */
  kind?: "action" | "source-mode" | "reading-view";
  /** Desktop has a header button for this, so only the mobile menu lists it. */
  mobileOnly?: boolean;
  destructive?: boolean;
};

export const viewMenuGroups: ViewMenuItem[][] = [
  [
    { id: "backlinks",       label: "Backlinks in document",   icon: LinkSimpleIcon },
    { id: "source-mode",     label: "Source mode",             icon: CodeIcon,     kind: "source-mode" },
    { id: "reading-view",    label: "Reading view",            icon: BookOpenIcon, kind: "reading-view", mobileOnly: true },
  ],
  [
    { id: "pin",             label: "Pin",                     icon: PushPinIcon },
    { id: "bookmark",        label: "Bookmark…",               icon: BookmarkSimpleIcon },
  ],
  [
    { id: "rename",          label: "Rename…",                 icon: PencilLineIcon },
    { id: "move",            label: "Move file to…",           icon: FolderSimpleIcon },
    { id: "merge",           label: "Merge entire file with…", icon: GitMergeIcon },
    { id: "add-property",    label: "Add file property",       icon: ListPlusIcon },
  ],
  [
    { id: "find",            label: "Find…",                   icon: MagnifyingGlassIcon },
    { id: "replace",         label: "Replace…",                icon: SwapIcon },
  ],
  [
    { id: "copy-path",       label: "Copy path",               icon: CopyIcon },
    { id: "version-history", label: "Open version history",    icon: ClockCounterClockwiseIcon },
    { id: "linked-view",     label: "Open linked view",        icon: ArrowSquareOutIcon },
    { id: "share",           label: "Share",                   icon: ShareNetworkIcon },
    { id: "export-pdf",      label: "Export to PDF…",          icon: FilePdfIcon },
  ],
  [
    { id: "delete",          label: "Delete file",             icon: TrashIcon, destructive: true },
  ],
];
