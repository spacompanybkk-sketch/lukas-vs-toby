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
 * sha256 of the non-phone CSS (comments and whitespace removed), recorded with this same function on
 * the 1c83ae4 sheets minus src/ui/phone.css (the old phone notice's own sheet, loaded only on phones
 * and deleted in Task 2; with it the 1c83ae4 value is eea182bc…). The tree at 66c29f0 gave the same.
 * Before comments were left out (Task 6 fix round 1) the recorded value was d63c723d…, also equal
 * between 1c83ae4-minus-phone.css and the tree, so dropping comments hid no CSS change.
 */
const FROZEN = '2013dd339f0b069db6737de9d55944b71c4200024dfede4c62db24ff724a4d46';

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

  it('comments never change the hash (they draw nothing), but text in a string that looks like one does', () => {
    const base = [{ path: 'a.css', css: '/* top */\n.a { color: red; } /* tail */\n' }];
    const h = nonPhoneHash(base);
    expect(nonPhoneHash([{ path: 'a.css', css: '/* a new section note */\n.a { /* why */ color: red; }\n' }])).toBe(h);
    expect(nonPhoneHash([{ path: 'a.css', css: '.a { color: red; }' }])).toBe(h);
    const str = nonPhoneHash([{ path: 'a.css', css: `.a::before { content: '/* x */'; }` }]);
    expect(nonPhoneHash([{ path: 'a.css', css: `.a::before { content: '/* y */'; }` }])).not.toBe(str);
    // A sheet holding only comments once its phone rules are gone adds nothing.
    expect(nonPhoneHash([...base, { path: 'b.css', css: `/* phone only */\n${PHONE} .b { color: blue; }` }])).toBe(h);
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

/** The declarations of the theme's bare `:root[data-device='phone']` rule. */
function phoneTokens(): Map<string, string> {
  const theme = SHEETS.find((s) => s.path === 'src/ui/theme.css');
  const rule = parseCss(theme?.css ?? '').find((i) => i.kind === 'rule' && i.prelude === PHONE);
  const out = new Map<string, string>();
  for (const decl of (rule?.body ?? '').replace(/\/\*[\s\S]*?\*\//g, '').split(';')) {
    const at = decl.indexOf(':');
    if (at > 0) out.set(decl.slice(0, at).trim(), decl.slice(at + 1).trim().replace(/\s+/g, ' '));
  }
  return out;
}

describe('phone tokens (spec §6.1, §5.5)', () => {
  it('sets the size tokens to the phone values', () => {
    const t = phoneTokens();
    expect({
      hud: t.get('--hud-h'), btn: t.get('--btn-h'), big: t.get('--btn-big-h'),
      pad: t.get('--panel-pad'), fsBig: t.get('--fs-big'), fsHuge: t.get('--fs-huge'),
    }).toEqual({ hud: '44px', btn: '52px', big: '64px', pad: '12px', fsBig: '26px', fsHuge: '40px' });
  });

  it('reads the gutters through the four safe-area tokens', () => {
    const t = phoneTokens();
    expect(t.get('--safe-t')).toBe('env(safe-area-inset-top, 0px)');
    expect(t.get('--safe-r')).toBe('env(safe-area-inset-right, 0px)');
    expect(t.get('--safe-b')).toBe('env(safe-area-inset-bottom, 0px)');
    expect(t.get('--safe-l')).toBe('env(safe-area-inset-left, 0px)');
    expect(t.get('--gutter-x')).toBe('max(10px, var(--safe-l), var(--safe-r))');
    expect(t.get('--gutter-top')).toBe('max(6px, var(--safe-t))');
    expect(t.get('--gutter-bottom')).toBe('max(6px, var(--safe-b))');
  });

  it('adds no 100vh', () => {
    for (const s of SHEETS) {
      for (const it of parseCss(s.css)) if (isPhoneRule(it)) expect(it.body, `${s.path} ${it.prelude}`).not.toMatch(/100d?vh/);
    }
  });
});

describe('the turn-your-phone picture (spec §5.6)', () => {
  const screens = SHEETS.find((s) => s.path === 'src/ui/screens/screens.css')?.css ?? '';
  const rule = (sel: string) => parseCss(screens).find((i) => i.kind === 'rule' && i.prelude === `${PHONE} ${sel}`);

  it('draws the tablet as a phone: narrower and taller than the tablet, in whole pixels', () => {
    const body = rule('.rotate__tablet')?.body ?? '';
    expect(body).toMatch(/width:\s*clamp\(/);
    expect(body).toMatch(/height:\s*clamp\(/);
    // Narrower than the tablet's 26vw, and about twice as tall as wide (the tablet is 37/26).
    const [, wMin, wVw, wMax] = /width:\s*clamp\((\d+)px,\s*(\d+)vw,\s*(\d+)px\)/.exec(body) ?? [];
    const [, hMin, hVw, hMax] = /height:\s*clamp\((\d+)px,\s*(\d+)vw,\s*(\d+)px\)/.exec(body) ?? [];
    expect(Number(wVw)).toBeLessThan(26);
    for (const [h, w] of [[hMin, wMin], [hVw, wVw], [hMax, wMax]]) expect(Number(h) / Number(w)).toBeGreaterThanOrEqual(1.9);
  });

  it('keeps the turned phone clear of the arrow: side margins of (height - width) / 2 at every clamp point', () => {
    // The picture turns -90° about its centre; transform does not move the layout, so the phone would
    // stick out sideways by (h - w) / 2 over the gap and cover part of the turn arrow.
    const body = rule('.rotate__tablet')?.body ?? '';
    const clamp = (prop: string) => (new RegExp(`(?:^|[;\\s])${prop}:\\s*clamp\\((\\d+)px,\\s*(\\d+)vw,\\s*(\\d+)px\\)`).exec(body) ?? []).slice(1).map(Number);
    const w = clamp('width');
    const h = clamp('height');
    const m = clamp('margin-inline');
    expect(m).toHaveLength(3);
    expect(m).toEqual(h.map((hv, i) => (hv - (w[i] ?? 0)) / 2));
  });

  it('gives the phone a notch block: a flat ink bar at the top of its screen', () => {
    expect(rule('.rotate__screen')?.body ?? '').toMatch(/position:\s*relative/);
    const notch = rule('.rotate__screen::before')?.body ?? '';
    expect(notch).toMatch(/content:\s*''/);
    expect(notch).toMatch(/background:\s*var\(--ink\)/);
    expect(notch).not.toMatch(/radius|gradient|blur/);
  });
});
