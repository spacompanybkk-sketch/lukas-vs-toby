import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fitProblems } from './rules';
import type { FitReading } from './rules';

// The phone fit audit (spec §12.1, the tap table of §6.4). Every screen task (plan Tasks 11–14)
// calls `auditFit` on each screen it owns, at 667×375 and at 932×430 with simulated notch insets.

/** What counts as something a finger taps (spec §12.1). */
export const AUDIT_SELECTOR = 'button, [role=button], .card, [data-hit]';

export interface AuditOptions {
  /** Selectors held to the kid rule (64 px on the short side): PLAY, START, ▶ next, tiles, stones… */
  primary?: string[];
  /** Selectors left out of the audit, each with the reason in the calling spec (keep this rare). */
  skip?: string[];
}

/** Reads the screen as the audit sees it (runs in the page; self-contained). */
export function readFit(page: Page, { primary = [], skip = [] }: AuditOptions = {}): Promise<FitReading> {
  return page.evaluate(([selector, primaries, skipped]) => {
    const w = window.innerWidth;
    const h = window.innerHeight;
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
    const name = (el: Element): string => {
      const e = el as HTMLElement;
      const data = ['action', 'hud', 'card', 'home', 'play', 'side', 'player', 'key', 'stone', 'tab']
        .map((k) => (e.dataset?.[k] !== undefined ? `[data-${k}="${e.dataset[k]}"]` : ''))
        .join('');
      const cls = typeof e.className === 'string' && e.className.trim() !== '' ? `.${e.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
      const label = e.getAttribute('aria-label');
      return `${el.tagName.toLowerCase()}${data || cls}${label ? ` "${label}"` : ''}`;
    };
    const skipMatch = (el: Element): boolean => skipped.some((s) => el.matches(s));
    const primaryEls = new Set<Element>();
    const primaryCounts: Record<string, number> = {};
    for (const s of primaries) {
      const els = [...document.querySelectorAll(s)].filter(shown);
      primaryCounts[s] = els.length;
      for (const el of els) primaryEls.add(el);
    }
    const seen = new Set<Element>([...document.querySelectorAll(selector)].filter((el) => shown(el) && !skipMatch(el)));
    for (const el of primaryEls) seen.add(el);
    const targets = [...seen].map((el) => {
      const r = el.getBoundingClientRect();
      return { name: name(el), box: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, primary: primaryEls.has(el) };
    });

    // Text an element clips itself: overflow hidden or clip on an axis, and text of its own. Text
    // hidden on purpose for screen readers (a 1 px box, or cut away by clip-path or clip, as the
    // card names on phones) is not clipped text: nobody is meant to see it.
    const forReaders = (el: Element, cs: CSSStyleDeclaration): boolean => {
      const r = el.getBoundingClientRect();
      return r.width <= 1 || r.height <= 1 || (cs.clipPath !== '' && cs.clipPath !== 'none') || (cs.clip !== '' && cs.clip !== 'auto');
    };
    const clips = [];
    const ui = document.getElementById('ui') ?? document.body;
    for (const el of ui.querySelectorAll('*')) {
      const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
      if (!own || !shown(el)) continue;
      const cs = getComputedStyle(el);
      const clipX = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
      const clipY = cs.overflowY === 'hidden' || cs.overflowY === 'clip';
      if ((!clipX && !clipY) || forReaders(el, cs)) continue;
      clips.push({
        name: name(el), clipX, clipY,
        scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight,
      });
    }
    const root = document.documentElement;
    return {
      view: {
        width: w, height: h, gutterX, gutterTop, gutterBottom,
        scrollWidth: Math.max(root.scrollWidth, document.body.scrollWidth),
        scrollHeight: Math.max(root.scrollHeight, document.body.scrollHeight),
      },
      targets, clips, primaryCounts,
    };
  }, [AUDIT_SELECTOR, primary, skip] as const);
}

/**
 * The fit audit (spec §12.1): every visible tap target inside the viewport and the gutters, at least
 * 44 on its short side, the listed primaries at least 64; the page does not scroll; no text is
 * clipped by its own overflow. Fails with one line per problem.
 */
export async function auditFit(page: Page, options: AuditOptions = {}): Promise<void> {
  const reading = await readFit(page, options);
  expect(fitProblems(reading), `fit audit at ${reading.view.width}x${reading.view.height}`).toEqual([]);
}
