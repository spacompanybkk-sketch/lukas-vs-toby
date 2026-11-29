import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PHONE, isPhoneRule, nonPhoneHash, parseCss, scopeProblems, stripPhone } from './cssScope';

/**
 * The phone-scope guard (plan Task 6, spec §11 guard 1): every phone difference in CSS sits in a
 * `:root[data-device='phone']` rule at the end of its sheet, and the rest of the CSS (what the iPad
 * and desktop see) is frozen.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return cssFiles(p);
    return e.name.endsWith('.css') ? [p] : [];
  });
}

const SHEETS = cssFiles(path.join(ROOT, 'src'))
  .map((p) => ({ path: path.relative(ROOT, p).split(path.sep).join('/'), css: readFileSync(p, 'utf8') }))
  .sort((a, b) => (a.path < b.path ? -1 : 1));

/**
 * sha256 of the non-phone CSS, recorded with this same function on the 1c83ae4 sheets minus
 * src/ui/phone.css (the old phone notice's own sheet, loaded only on phones and deleted in Task 2;
 * with it the 1c83ae4 value is 29c32236…). The current tree before any Task 6 edit gave the same.
 */
const FROZEN = 'd63c723de770299901e33cc9b4df948583ab2236556150c756356943c04cd3c6';

describe('the CSS reader', () => {
  it('splits every sheet losslessly', () => {
    expect(SHEETS.length).toBeGreaterThan(10);
    for (const s of SHEETS) expect(parseCss(s.css).map((i) => i.src).join(''), s.path).toBe(s.css);
  });

  it('finds phone rules, keeping comments with braces inside a rule body', () => {
    const css = `.a { color: red; }\n${PHONE} .b { /* } { */ color: blue; }\n${PHONE} { --x: 1px; }\n`;
    const items = parseCss(css).filter((i) => i.kind !== 'text');
    expect(items.map((i) => isPhoneRule(i))).toEqual([false, true, true]);
    expect(stripPhone(css)).toBe('.a { color: red; }');
  });

  it('flags a data-device rule without the prefix, one inside @media, a mixed list and a non-phone rule after a phone one', () => {
    expect(scopeProblems('x', `:root[data-device="phone"] .a { color: red; }`)).toHaveLength(1);
    expect(scopeProblems('x', `@media (max-width: 1px) { ${PHONE} .a { color: red; } }`)).toHaveLength(1);
    expect(scopeProblems('x', `${PHONE} .a, .b { color: red; }`)).toHaveLength(1);
    expect(scopeProblems('x', `${PHONE}.a { color: red; }`)).toHaveLength(0);
    expect(scopeProblems('x', `${PHONE}x .a { color: red; }`)).toHaveLength(1);
    expect(scopeProblems('x', `${PHONE} .a { color: red; }\n.b { color: blue; }`)).toHaveLength(1);
    expect(scopeProblems('x', `${PHONE} .a { color: red; }\n@keyframes k { to { opacity: 0; } }`)).toHaveLength(1);
    expect(scopeProblems('x', `.b { color: blue; }\n${PHONE} .a { color: red; }\n/* end */\n`)).toEqual([]);
  });

  it('a non-phone edit changes the hash; a phone rule, whitespace or a phone-only sheet does not', () => {
    const base = [{ path: 'a.css', css: '.a { color: red; }\n' }];
    const h = nonPhoneHash(base);
    expect(nonPhoneHash([{ path: 'a.css', css: `.a {  color: red; }\n\n${PHONE} .a { color: blue; }\n` }])).toBe(h);
    expect(nonPhoneHash([...base, { path: 'b.css', css: `${PHONE} .b { color: blue; }` }])).toBe(h);
    expect(nonPhoneHash([{ path: 'a.css', css: '.a { color: blue; }\n' }])).not.toBe(h);
    expect(nonPhoneHash([...base, { path: 'b.css', css: '.b { color: blue; }' }])).not.toBe(h);
  });
});

describe('phone scope', () => {
  it('every data-device rule starts with the phone prefix, sits outside @media and after the sheet\'s other rules', () => {
    expect(SHEETS.flatMap((s) => scopeProblems(s.path, s.css))).toEqual([]);
  });

  it('the iPad and desktop CSS is the CSS of 1c83ae4', () => {
    expect(nonPhoneHash(SHEETS)).toBe(FROZEN);
  });
});
