import * as Y from "yjs";
import fastDiff from "fast-diff";

/** Y.Text always holds \n line endings, like CodeMirror does. */
export const toLf = (raw: string) => raw.replace(/\r\n?/g, "\n");
export const usesCrlf = (raw: string) => raw.includes("\r\n");
export const toDisk = (text: string, crlf: boolean) => (crlf ? text.replace(/\n/g, "\r\n") : text);

const CONTENT = "content";
export const contentOf = (doc: Y.Doc) => doc.getText(CONTENT);

/** A throwaway document holding `state`. The caller destroys it. */
export function docFrom(state: Uint8Array) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  return doc;
}
export function textOf(state: Uint8Array) {
  const doc = docFrom(state);
  const text = contentOf(doc).toString();
  doc.destroy();
  return text;
}

const isHigh = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLow = (code: number) => code >= 0xdc00 && code <= 0xdfff;
// A precise diff is quadratic at worst. Past this, replace the changed middle.
const DIFF_LIMIT = 1e8;

/** Change `text` into `next` with small edits, so concurrent edits elsewhere survive. */
export function applyText(text: Y.Text, next: string, origin: unknown) {
  const old = text.toString();
  if (old === next) return;
  let start = 0;
  const shortest = Math.min(old.length, next.length);
  while (start < shortest && old.charCodeAt(start) === next.charCodeAt(start)) start++;
  // Never cut a surrogate pair in half: Yjs would corrupt the character.
  if (start && isHigh(old.charCodeAt(start - 1))) start--;
  let end = 0;
  while (
    end < shortest - start &&
    old.charCodeAt(old.length - 1 - end) === next.charCodeAt(next.length - 1 - end)
  )
    end++;
  if (end && isLow(old.charCodeAt(old.length - end))) end--;
  const before = old.slice(start, old.length - end);
  const after = next.slice(start, next.length - end);
  const parts: [number, string][] =
    before.length * after.length > DIFF_LIMIT
      ? [
          [-1, before],
          [1, after],
        ]
      : fastDiff(before, after);
  const apply = () => {
    let at = start;
    for (const [kind, value] of parts) {
      if (kind === -1) text.delete(at, value.length);
      else {
        if (kind === 1 && value) text.insert(at, value);
        at += value.length;
      }
    }
  };
  if (text.doc) text.doc.transact(apply, origin);
  else apply();
}

/** Does state vector `a` contain insertions that `b` has not seen? */
export function isNewer(a: Uint8Array, b: Uint8Array) {
  const seen = Y.decodeStateVector(b);
  for (const [client, clock] of Y.decodeStateVector(a)) if (clock > (seen.get(client) ?? 0)) return true;
  return false;
}
