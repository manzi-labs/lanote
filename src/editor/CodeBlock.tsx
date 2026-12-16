import { type ComponentProps, type ReactNode, useEffect, useState } from "react";
import { LanguageDescription } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { highlightCode } from "@lezer/highlight";
import { lanoteHighlighter } from "./highlight";

/**
 * `code` for react-markdown. Fenced blocks with a known language (```ts) are
 * highlighted with the editor's parsers; everything else stays plain.
 */
export function CodeBlock({
  className,
  children,
  node: _node, // react-markdown's syntax tree node, not a DOM attribute
  ...rest
}: ComponentProps<"code"> & { node?: unknown }) {
  const lang = /language-([\w+#-]+)/.exec(className ?? "")?.[1];
  const text = typeof children === "string" ? children.replace(/\n$/, "") : null;
  const highlighted = useHighlighted(lang, text);
  return (
    <code className={className} {...rest}>
      {highlighted ?? children}
    </code>
  );
}

function useHighlighted(lang: string | undefined, text: string | null): ReactNode[] | null {
  const [result, setResult] = useState<{ key: string; nodes: ReactNode[] } | null>(null);
  const key = `${lang}\0${text}`;

  useEffect(() => {
    if (!lang || text === null) return;
    const desc = LanguageDescription.matchLanguageName(languages, lang, true);
    if (!desc) return; // unknown language: stays plain
    let cancelled = false;
    // Languages load on demand, as in the editor. Plain text until then.
    (desc.support ? Promise.resolve(desc.support) : desc.load())
      .then((support) => {
        if (cancelled) return;
        const tree = support.language.parser.parse(text);
        const nodes: ReactNode[] = [];
        highlightCode(
          text,
          tree,
          lanoteHighlighter,
          (piece, classes) =>
            nodes.push(classes ? <span key={nodes.length} className={classes}>{piece}</span> : piece),
          () => nodes.push("\n"),
        );
        setResult({ key, nodes });
      })
      .catch(() => {}); // failed to load: stays plain
    return () => {
      cancelled = true;
    };
  }, [key, lang, text]);

  // A result for older code doesn't count
  return result?.key === key ? result.nodes : null;
}
