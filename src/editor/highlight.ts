import { tagHighlighter, tags as t } from "@lezer/highlight";

/**
 * Tags syntax with class names (syn-keyword, …) rather than colours. App.css
 * colours them from the palette's --syn-* variables. Used by the editor and
 * the reading view.
 *
 * The most specific tag wins, so `function(variableName)` beats `variableName`.
 */
export const lanoteHighlighter = tagHighlighter([
  { tag: t.comment, class: "syn-comment" },
  { tag: t.keyword, class: "syn-keyword" },
  { tag: [t.string, t.regexp, t.character, t.special(t.string)], class: "syn-string" },
  { tag: [t.number, t.bool, t.null, t.atom, t.unit], class: "syn-number" },
  {
    tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName],
    class: "syn-function",
  },
  { tag: [t.variableName, t.labelName], class: "syn-variable" },
  { tag: [t.typeName, t.className, t.namespace, t.self], class: "syn-type" },
  { tag: t.propertyName, class: "syn-property" },
  { tag: [t.operator, t.escape], class: "syn-operator" },
  { tag: [t.tagName, t.angleBracket], class: "syn-tag" },
  { tag: t.attributeName, class: "syn-attribute" },
  { tag: t.heading, class: "syn-heading" },
  { tag: [t.link, t.url], class: "syn-link" },
  { tag: [t.meta, t.processingInstruction, t.annotation, t.documentMeta], class: "syn-meta" },
  { tag: t.invalid, class: "syn-invalid" },
  // Markdown (live preview adds heading sizes on top)
  { tag: t.strong, class: "syn-strong" },
  { tag: t.emphasis, class: "syn-emphasis" },
  { tag: t.strikethrough, class: "syn-strikethrough" },
  { tag: t.quote, class: "syn-quote" },
]);
