import { createHash } from 'node:crypto';

/**
 * A small CSS reader for the phone-scope guard (plan Task 6, spec §11): it splits a stylesheet into
 * its top-level items by brace matching (comments and strings skipped), so the guard can find every
 * `:root[data-device='phone']` rule, strip them, and hash what is left.
 */

export const PHONE = ":root[data-device='phone']";

export interface CssItem {
  /** 'rule' for `selector { … }`, 'at' for `@media … { … }` / `@import …;`, 'text' for what is left (whitespace, comments). */
  kind: 'rule' | 'at' | 'text';
  /** The item's whole source, prelude included. */
  src: string;
  /** For 'rule' and 'at': the prelude with comments removed and whitespace collapsed. */
  prelude: string;
  /** For blocks: the text between the outer braces. */
  body: string;
}

const stripComments = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, ' ');
const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** Index just past a comment or string starting at `i`, or `i` when there is neither. */
function skip(css: string, i: number): number {
  if (css.startsWith('/*', i)) {
    const end = css.indexOf('*/', i + 2);
    if (end < 0) throw new Error(`unclosed comment at ${i}`);
    return end + 2;
  }
  const q = css.charAt(i);
  if (q === '"' || q === "'") {
    let j = i + 1;
    while (j < css.length && css.charAt(j) !== q) j += css.charAt(j) === '\\' ? 2 : 1;
    if (j >= css.length) throw new Error(`unclosed string at ${i}`);
    return j + 1;
  }
  return i;
}

/** The top-level items of a stylesheet, in order; their `src` joined gives the sheet back exactly. */
export function parseCss(css: string): CssItem[] {
  const items: CssItem[] = [];
  let start = 0;
  let i = 0;
  while (i < css.length) {
    const next = skip(css, i);
    if (next !== i) { i = next; continue; }
    const ch = css.charAt(i);
    if (ch === '}') throw new Error(`unbalanced } at ${i}`);
    if (ch === ';' || ch === '{') {
      const raw = css.slice(start, i);
      // Leading whitespace and comments before the prelude stay a 'text' item of their own.
      let lead = 0;
      for (;;) {
        while (lead < raw.length && /\s/.test(raw.charAt(lead))) lead++;
        if (!raw.startsWith('/*', lead)) break;
        lead = skip(raw, lead);
      }
      if (lead > 0) items.push({ kind: 'text', src: raw.slice(0, lead), prelude: '', body: '' });
      const prelude = squash(stripComments(raw.slice(lead)));
      if (ch === ';') {
        items.push({ kind: prelude.startsWith('@') ? 'at' : 'rule', src: css.slice(start + lead, i + 1), prelude, body: '' });
        i += 1;
      } else {
        let depth = 1;
        let j = i + 1;
        while (j < css.length && depth > 0) {
          const after = skip(css, j);
          if (after !== j) { j = after; continue; }
          if (css.charAt(j) === '{') depth++;
          else if (css.charAt(j) === '}') depth--;
          j++;
        }
        if (depth !== 0) throw new Error(`unclosed { at ${i}`);
        items.push({
          kind: prelude.startsWith('@') ? 'at' : 'rule',
          src: css.slice(start + lead, j),
          prelude,
          body: css.slice(i + 1, j - 1),
        });
        i = j;
      }
      start = i;
      continue;
    }
    i += 1;
  }
  if (start < css.length) {
    const rest = css.slice(start);
    if (squash(stripComments(rest)) !== '') throw new Error(`trailing text without a block: ${squash(rest)}`);
    items.push({ kind: 'text', src: rest, prelude: '', body: '' });
  }
  return items;
}

/** True when every selector in the list starts with the phone prefix. */
export function isPhoneRule(item: CssItem): boolean {
  if (item.kind !== 'rule') return false;
  return item.prelude.split(',').every((sel) => {
    const s = sel.trim();
    return s === PHONE || (s.startsWith(PHONE) && /^[\s.:#[>+~]/.test(s.slice(PHONE.length)));
  });
}

/** The sheet without its comments (each becomes a space); strings, even ones holding a slash-star, are kept. */
export function withoutComments(css: string): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const next = skip(css, i);
    if (next === i) { out += css.charAt(i); i += 1; continue; }
    out += css.startsWith('/*', i) ? ' ' : css.slice(i, next);
    i = next;
  }
  return out;
}

/**
 * The sheet with every phone rule removed, comments removed and whitespace collapsed: comments and
 * whitespace never change a pixel, so a section note may sit anywhere without touching the hash.
 */
export function stripPhone(css: string): string {
  return squash(withoutComments(parseCss(css).filter((it) => !isPhoneRule(it)).map((it) => it.src).join('')));
}

/** Problems with phone scoping in one sheet: a data-device mention outside a phone rule, or a phone rule before a non-phone one. */
export function scopeProblems(file: string, css: string): string[] {
  const out: string[] = [];
  let seenPhone = false;
  for (const it of parseCss(css)) {
    if (it.kind === 'text') continue;
    const code = stripComments(it.src);
    if (isPhoneRule(it)) {
      seenPhone = true;
      if (/data-device/.test(stripComments(it.body))) out.push(`${file}: data-device inside a phone rule's body: ${it.prelude}`);
      continue;
    }
    if (/data-device/.test(code)) {
      out.push(it.kind === 'at'
        ? `${file}: data-device inside an at-rule: ${it.prelude}`
        : `${file}: a data-device selector that does not start with ${PHONE}: ${it.prelude}`);
    }
    if (seenPhone) out.push(`${file}: non-phone ${it.kind} after a phone rule (phone blocks go at the end): ${it.prelude}`);
  }
  return out;
}

/**
 * The frozen fingerprint of the iPad and desktop CSS: each sheet with its phone rules stripped, in
 * sorted path order, as `path\ncontent\n`; a sheet that is empty once stripped (a phone-only sheet)
 * adds nothing.
 */
export function nonPhoneHash(sheets: ReadonlyArray<{ path: string; css: string }>): string {
  const h = createHash('sha256');
  for (const { path, css } of [...sheets].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    const rest = stripPhone(css);
    if (rest === '') continue;
    h.update(`${path}\n${rest}\n`);
  }
  return h.digest('hex');
}
