import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fitProblems, rulesFor } from './rules';
import type { AuditOptions, FitReading } from './rules';

export type { AuditOptions } from './rules';

// The phone fit audit (spec §12.1, the tap table of §6.4). Every screen task (plan Tasks 11–14)
// calls `auditFit` on each screen it owns, at 667×375 and at 932×430 with simulated notch insets.

/** What counts as something a finger taps (spec §12.1). */
export const AUDIT_SELECTOR = 'button, [role=button], .card, [data-hit]';
/** Pictures a child looks at (PixelIcon draws an svg); the 3D canvas `#game` is not one. */
export const PICTURE_SELECTOR = 'img, svg:not(svg svg), canvas:not(#game)';


/** Reads the screen as the audit sees it (runs in the page; self-contained). */
export function readFit(page: Page, options: AuditOptions = {}): Promise<FitReading> {
  const rules = rulesFor(options);
  const minSelectors = Object.keys(rules.min ?? {});
  const apartSelectors = [...new Set((rules.apart ?? []).flat())];
  return page.evaluate(([selector, pictures, mins, aparts, skipped]) => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const ui = document.getElementById('ui') ?? document.body;
    // The gutters as the HUD reads them (useViewport's probe): the tokens resolved to pixels.
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;'
      + 'padding:var(--gutter-top,0px) var(--gutter-x,0px) var(--gutter-bottom,0px)';
    document.body.appendChild(probe);
    const ps = getComputedStyle(probe);
    const gutterX = parseFloat(ps.paddingLeft) || 0;
    const gutterTop = parseFloat(ps.paddingTop) || 0;
    const gutterBottom = parseFloat(ps.paddingBottom) || 0;
    probe.remove();

    type B = { left: number; top: number; right: number; bottom: number };
    const rect = (el: Element): B => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    /** On screen and not switched off: a box, visible, not under `inert`, no ancestor at opacity 0. */
    const shown = (el: Element): boolean => {
      if (el.closest('[inert]')) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      if (getComputedStyle(el).visibility !== 'visible') return false;
      for (let e: Element | null = el; e !== null; e = e.parentElement) {
        if (parseFloat(getComputedStyle(e).opacity) === 0) return false;
      }
      return true;
    };
    const skippedEl = (el: Element): boolean => skipped.some((s) => el.closest(s) !== null);
    const name = (el: Element): string => {
      const e = el as HTMLElement;
      const data = ['action', 'hud', 'card', 'hero', 'home', 'play', 'side', 'player', 'key', 'stone', 'tab', 'screen']
        .map((k) => (e.dataset?.[k] !== undefined ? `[data-${k}="${e.dataset[k]}"]` : ''))
        .join('');
      const raw = e.getAttribute('class') ?? '';
      const cls = raw.trim() !== '' ? `.${raw.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
      const label = e.getAttribute('aria-label');
      return `${el.tagName.toLowerCase()}${data || cls}${label ? ` "${label}"` : ''}`;
    };
    /**
     * Text hidden on purpose for screen readers: a box of 1 px or less, `clip-path: inset(50%)`, or
     * `clip: rect(0 0 0 0)`. A decorative clip-path shape (a flag's polygon) is not hidden text.
     */
    const forReaders = (el: Element): boolean => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return r.width <= 1 || r.height <= 1
        || /inset\(\s*50%/.test(cs.clipPath)
        || /^rect\(\s*0(px)?[\s,]+0(px)?[\s,]+0(px)?[\s,]+0(px)?\s*\)$/.test(cs.clip);
    };
    /**
     * The part of `el` that shows through the ancestors that clip it, below `#ui` (overflow other
     * than visible, axis by axis, at their padding box). Only ancestors on its containing-block
     * chain clip it: a fixed box escapes all but a transformed one, an absolute box the static ones.
     */
    const seen = (el: Element): { box: B; visible: B | null; clippedBy: string | null } => {
      const box = rect(el);
      let v: B = { ...box };
      let clippedBy: string | null = null;
      let mode = getComputedStyle(el).position;
      for (let p = el.parentElement; p !== null && p !== ui && p !== document.documentElement; p = p.parentElement) {
        const pcs = getComputedStyle(p);
        const transformed = pcs.transform !== 'none';
        const contains = mode === 'fixed' ? transformed : mode === 'absolute' ? (pcs.position !== 'static' || transformed) : true;
        if (!contains) continue;
        mode = pcs.position;
        const clipX = pcs.overflowX !== 'visible';
        const clipY = pcs.overflowY !== 'visible';
        if (!clipX && !clipY) continue;
        const r = p.getBoundingClientRect();
        const pad = { left: r.left + p.clientLeft, top: r.top + p.clientTop, right: r.left + p.clientLeft + p.clientWidth, bottom: r.top + p.clientTop + p.clientHeight };
        const next = {
          left: clipX ? Math.max(v.left, pad.left) : v.left,
          right: clipX ? Math.min(v.right, pad.right) : v.right,
          top: clipY ? Math.max(v.top, pad.top) : v.top,
          bottom: clipY ? Math.min(v.bottom, pad.bottom) : v.bottom,
        };
        if (next.left !== v.left || next.right !== v.right || next.top !== v.top || next.bottom !== v.bottom) {
          const lost = (next.right - next.left) * (next.bottom - next.top) < (v.right - v.left) * (v.bottom - v.top);
          if (lost || clippedBy === null) clippedBy = name(p);
        }
        v = next;
        if (v.right - v.left <= 0.5 || v.bottom - v.top <= 0.5) return { box, visible: null, clippedBy };
      }
      return { box, visible: v, clippedBy };
    };

    // Tap targets: the audit selector, plus everything a `min` selector names.
    const counts: Record<string, number> = {};
    const found = new Set<Element>([...document.querySelectorAll(selector)].filter((el) => shown(el) && !skippedEl(el)));
    for (const s of mins) {
      const els = [...document.querySelectorAll(s)].filter((el) => shown(el) && !skippedEl(el));
      counts[s] = els.length;
      for (const el of els) found.add(el);
    }
    const targets = [...found].map((el) => ({ name: name(el), ...seen(el), matched: mins.filter((s) => el.matches(s)) }));

    const groups: Record<string, { name: string; box: B }[]> = {};
    for (const s of aparts) {
      const els = [...document.querySelectorAll(s)].filter(shown);
      counts[s] = els.length;
      groups[s] = els.map((el) => ({ name: name(el), box: rect(el) }));
    }

    // What a child reads or looks at, what clips its own text, and what scrolls inside.
    const readers = [];
    const clips = [];
    const scrollers = [];
    for (const el of ui.querySelectorAll('*')) {
      if (!shown(el) || skippedEl(el)) continue;
      const cs = getComputedStyle(el);
      const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
      if (own && !forReaders(el)) {
        readers.push({ name: name(el), ...seen(el), kind: 'text' as const });
        const clipX = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
        const clipY = cs.overflowY === 'hidden' || cs.overflowY === 'clip';
        if (clipX || clipY) {
          clips.push({
            name: name(el), clipX, clipY,
            scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight,
          });
        }
      } else if (el.matches(pictures)) {
        readers.push({ name: name(el), ...seen(el), kind: 'picture' as const });
      }
      const scrolls = (o: string): boolean => o === 'auto' || o === 'scroll';
      if (el.tagName !== 'CANVAS' && (scrolls(cs.overflowX) || scrolls(cs.overflowY))) {
        scrollers.push({
          name: name(el),
          scrollWidth: scrolls(cs.overflowX) ? el.scrollWidth : el.clientWidth, clientWidth: el.clientWidth,
          scrollHeight: scrolls(cs.overflowY) ? el.scrollHeight : el.clientHeight, clientHeight: el.clientHeight,
        });
      }
    }
    const root = document.documentElement;
    return {
      view: {
        width: w, height: h, gutterX, gutterTop, gutterBottom,
        scrollWidth: Math.max(root.scrollWidth, document.body.scrollWidth, ui.scrollWidth),
        scrollHeight: Math.max(root.scrollHeight, document.body.scrollHeight, ui.scrollHeight),
      },
      targets, readers, clips, scrollers, counts, groups,
    };
  }, [AUDIT_SELECTOR, PICTURE_SELECTOR, minSelectors, apartSelectors, options.skip ?? []] as const);
}

/**
 * The fit audit (spec §12.1, §5.5, §6.4, §6.5):
 * - every visible tap target inside the viewport and the gutters, not cut by a clipping ancestor,
 *   at least 44 on the short side of what shows, and at least each `min` / `primary` it matches;
 * - everything read or looked at inside the viewport and the gutters; no text cut off, by its own
 *   overflow or by an ancestor's;
 * - nothing scrolls, the page or a panel inside it;
 * - the `apart` pairs do not overlap.
 * Fails with one line per problem.
 */
export async function auditFit(page: Page, options: AuditOptions = {}): Promise<void> {
  const reading = await readFit(page, options);
  expect(fitProblems(reading, rulesFor(options)), `fit audit at ${reading.view.width}x${reading.view.height}`).toEqual([]);
}
