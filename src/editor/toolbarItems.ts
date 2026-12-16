import type { Command } from "@codemirror/view";
import {
  type Icon,
  TextBIcon, TextItalicIcon, TextStrikethroughIcon, HighlighterIcon, CodeIcon,
  QuotesIcon, CodeBlockIcon, MinusIcon,
  ListBulletsIcon, ListNumbersIcon, ListChecksIcon, TextOutdentIcon, TextIndentIcon,
  LinkIcon, BracketsSquareIcon, ImageIcon, TableIcon,
  ArrowCounterClockwiseIcon, ArrowClockwiseIcon,
} from "@phosphor-icons/react";
import * as cmd from "./commands";

export type ToolbarItem = {
  id: string;
  icon: Icon;
  title: string; // tooltip text, include the shortcut
  run: Command;
};

export const toolbarGroups: ToolbarItem[][] = [
  // Inline formatting
  [
    { id: "bold",      icon: TextBIcon,             title: "Bold (Ctrl+B)",                run: cmd.toggleBold },
    { id: "italic",    icon: TextItalicIcon,        title: "Italic (Ctrl+I)",              run: cmd.toggleItalic },
    { id: "strike",    icon: TextStrikethroughIcon, title: "Strikethrough (Ctrl+Shift+X)", run: cmd.toggleStrike },
    { id: "highlight", icon: HighlighterIcon,       title: "Highlight",                    run: cmd.toggleHighlight },
    { id: "code",      icon: CodeIcon,              title: "Inline code (Ctrl+Shift+E)",         run: cmd.toggleCode },
  ],
  // Blocks (headings live in HeadingMenu)
  [
    { id: "quote",     icon: QuotesIcon,            title: "Quote",                        run: cmd.toggleQuote },
    { id: "codeblock", icon: CodeBlockIcon,         title: "Code block",                   run: cmd.insertCodeBlock },
    { id: "hr",        icon: MinusIcon,             title: "Horizontal rule",              run: cmd.insertHr },
  ],
  // Lists & tasks
  [
    { id: "bullet",    icon: ListBulletsIcon,       title: "Bullet list",                  run: cmd.toggleBullet },
    { id: "numbered",  icon: ListNumbersIcon,       title: "Numbered list",                run: cmd.toggleNumbered },
    { id: "task",      icon: ListChecksIcon,        title: "Task list (Ctrl+Enter to check)", run: cmd.toggleTask },
    { id: "outdent",   icon: TextOutdentIcon,       title: "Outdent (Shift+Tab)",          run: cmd.indentLess },
    { id: "indent",    icon: TextIndentIcon,        title: "Indent (Tab)",                 run: cmd.indentMore },
  ],
  // Insert
  [
    { id: "link",      icon: LinkIcon,              title: "Link (Ctrl+K)",                run: cmd.insertLink },
    { id: "wikilink",  icon: BracketsSquareIcon,    title: "Internal link [[ ]]",          run: cmd.toggleWikilink },
    { id: "image",     icon: ImageIcon,             title: "Image",                        run: cmd.insertImage },
    { id: "table",     icon: TableIcon,             title: "Table",                        run: cmd.insertTable },
  ],
  // History
  [
    { id: "undo",      icon: ArrowCounterClockwiseIcon, title: "Undo (Ctrl+Z)",            run: cmd.undo },
    { id: "redo",      icon: ArrowClockwiseIcon,        title: "Redo (Ctrl+Shift+Z)",      run: cmd.redo },
  ],
];
