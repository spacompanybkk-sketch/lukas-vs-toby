import { useEffect, useState } from 'preact/hooks';
import { PerspectiveCamera, Vector3 } from 'three';
import { CameraRig } from '../../render/CameraRig';
import { isPhoneDevice } from '../../app/device';
import type { Faction } from '../../sim/types';

/**
 * Sizes for the bottom bar (card tray, hero button, spell buttons), worked out from the window:
 * the bar must fit across between the side gutters and stay below the near edge of lanes 0–4 as
 * the battle camera frames the lawn for this window. Real iPad Safari windows (address bar
 * showing) are shorter than the screen, so both limits matter.
 *
 * The numbers here are the CSS lengths the bar is drawn with (they go in as custom properties),
 * so the fit computed is the fit drawn.
 */
export interface TrayLayout {
  rows: 1 | 2;
  cols: number;
  /** Card width in CSS px (height is CARD_ASPECT times this). */
  card: number;
  /** Gap between cards. */
  gap: number;
  hero: number;
  spell: number;
  /** Gap between the tray and the powers. */
  barGap: number;
}

export interface Viewport {
  width: number;
  height: number;
  /** Side and bottom gutters (safe areas included). */
  gutterX: number;
  gutterBottom: number;
  /** Phones only: the top gutter (safe area included), read by the camera's free top; 6 when absent. */
  gutterTop?: number;
}

export const CARD_ASPECT = 1.27;
const ROW_MAX = 5;
const CARD_MAX = 124;
/** Never smaller than this, whatever the window: a card stays 64 x 81, a spell 44 square. */
export const CARD_MIN = 64;
export const SPELL_MIN = 44;
/** The tray's padding left and right (bevel + 10 px each side) and top and bottom (bevel + 8). */
const TRAY_PAD_X = 28;
const TRAY_PAD_Y = 24;
const LIP = 5;
/** Two rows sit this far apart (room for a raised card in the lower one). */
const ROW_GAP = 12;
/** The selected card rises by this share of its height, and its outline reaches this far out. */
const LIFT = [0, 0.14, 0.08] as const;
const OUTLINE = 7;
/** The shovel is this share of a card wide, and sits two gaps from the cards. */
const SHOVEL = 0.9;
/** The bar's bottom sits one ink line above the bottom gutter. */
const BOTTOM_LINE = 3;
/** Kept clear between the bar's top and the near edge of the lanes. */
const LAWN_MARGIN = 8;
/** Rounding slack across the width. */
const SLACK_X = 4;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function heroFor(rows: 1 | 2, card: number): number {
  return rows === 1 ? CARD_ASPECT * card + TRAY_PAD_Y : 2 * card;
}

function widthFor(rows: 1 | 2, count: number, card: number, gap: number, barGap: number, powers: boolean): number {
  const cols = Math.max(1, Math.ceil(count / rows));
  const tray = cols * card + (cols - 1) * gap + SHOVEL * card + 2 * gap + TRAY_PAD_X;
  if (!powers) return tray;
  const hero = heroFor(rows, card);
  const spell = (hero - gap - LIP) / 2;
  return tray + barGap + hero + gap + spell;
}

/** A selected hero or spell rises by this share of its size, with its outline this far out. */
const POWER_LIFT = 0.08;
const POWER_OUTLINE = 12;

function heightFor(rows: 1 | 2, card: number, powers: boolean): number {
  const h = CARD_ASPECT * card;
  const tray = rows * (h + LIP) + (rows - 1) * ROW_GAP + TRAY_PAD_Y;
  // A raised card's outline may poke above the tray's top edge.
  const poke = Math.max(0, LIFT[rows] * h + OUTLINE - TRAY_PAD_Y / 2);
  if (!powers) return tray + poke;
  const hero = heroFor(rows, card);
  return Math.max(tray + poke, hero + LIP + POWER_LIFT * hero + POWER_OUTLINE);
}

/** The y (CSS px from the top) of the near edge of lanes 0–4, as the battle camera frames them. */
export function lawnFrontY(width: number, height: number): number {
  if (!(width > 0 && height > 0)) return height * 0.66;
  // CameraRig sets the field of view itself (the battle camera's), and near/far do not move
  // where a point lands on screen, so a default camera frames the lawn exactly as the battle's.
  const camera = new PerspectiveCamera();
  new CameraRig(camera).frameLawn(width / height);
  camera.updateMatrixWorld(true);
  let y = 0;
  for (const x of [0, 10]) {
    const p = new Vector3(x, 0, 5).project(camera);
    y = Math.max(y, (0.5 - p.y * 0.5) * height);
  }
  return y;
}

/** The biggest cards (up to the usual size) that fit, in one row or two; a tie keeps one row. */
export function trayLayout(count: number, view: Viewport, frontY = lawnFrontY(view.width, view.height), powers = true): TrayLayout {
  const { width, height } = view;
  const gap = clamp(width * 0.006, 4, 10);
  const barGap = clamp(width * 0.014, 10, 18);
  const base = clamp(Math.min(width * 0.066, height * 0.104), 64, CARD_MAX);
  const availW = width - 2 * view.gutterX - SLACK_X;
  const availH = height - view.gutterBottom - BOTTOM_LINE - frontY - LAWN_MARGIN;

  const fits = (rows: 1 | 2, card: number): boolean =>
    widthFor(rows, count, card, gap, barGap, powers) <= availW && heightFor(rows, card, powers) <= availH;
  /** The widest card (to 0.1 px, at most `base`) that fits in this many rows; 0 if none does. */
  const best = (rows: 1 | 2): number => {
    if (fits(rows, base)) return Math.floor(base * 10) / 10;
    let lo = 0;
    let hi = base;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (fits(rows, mid)) lo = mid;
      else hi = mid;
    }
    return Math.floor(lo * 10) / 10;
  };

  const one = best(1);
  const two = count > ROW_MAX ? best(2) : -Infinity;
  let rows: 1 | 2 = two > one ? 2 : 1;
  let card = rows === 2 ? two : one;
  if (card < CARD_MIN) {
    // A window smaller than the supported range: keep everything tappable and let the bar reach
    // up over the lawn's front lip instead. One row if it fits across at the minimum, else two.
    card = CARD_MIN;
    const oneFitsAcross = widthFor(1, count, CARD_MIN, gap, barGap, powers) <= availW;
    rows = oneFitsAcross || count <= ROW_MAX ? 1 : 2;
  }
  const hero = Math.floor(heroFor(rows, card));
  const spell = Math.max(SPELL_MIN, Math.floor((hero - gap - LIP) / 2));
  return {
    rows, cols: Math.max(1, Math.ceil(count / rows)), card, gap, hero: Math.max(hero, spell), spell, barGap,
  };
}

/**
 * The phone battle bar (spec §6.2): always one row of square cards (art and price; up to 64,
 * never under 52), the shovel a square at its end, and the hero and spells in a column on the
 * player's own screen edge, centred between the top strip and the bar. Unlike the iPad's, the bar
 * does not shrink to keep off the lawn: the phone camera frames the lawn around the HUD instead
 * (`phoneHudFree`). Same rule as `trayLayout`: these are the lengths drawn (custom properties).
 */
export interface PhoneTrayLayout extends TrayLayout {
  rows: 1;
  phone: true;
  /** The bar (tray or belt): its top in CSS px from the top of the window, and its height. */
  bar: { top: number; height: number };
  /** Kept clear between the column's bottom and the bar's top (a raised card's outline and a margin). */
  barClear: number;
  /** The powers column: its screen edge, its width, and its top and bottom in CSS px from the top of the window. */
  column: { side: 'left' | 'right'; width: number; top: number; bottom: number };
}

export interface PhoneTrayOptions {
  /** The player's side: the column's edge (plants left, zombies right), and plants have the shovel. */
  side?: Faction;
  /** A conveyor-belt level: the belt is the bar (14 px taller than the tray, for its rubber). */
  belt?: boolean;
}

export const PHONE_CARD_MAX = 64;
export const PHONE_CARD_MIN = 52;
export const PHONE_HERO = 64;
export const PHONE_SPELL = 48;
/** Gap between cards; between the hero and the spells. */
const PHONE_GAP = 4;
const PHONE_COLUMN_GAP = 8;
/** The phone column holds the hero and the two spells a battle deals (sim `match.ts`). */
const PHONE_SPELLS = 2;
/** The tray's padding on every side: bevel + 8. */
const PHONE_PAD = 4 + 8;
/**
 * The phone belt's track is this much taller than a card and its lip, for the rubber (level.css
 * phone block: a 14 px rubber, the cards standing 8 px up on it; the iPad's is 14 and 18 / 12).
 */
const BELT_EXTRA = 10;
/** The top strip: the phone `--hud-h` and its lip. */
const PHONE_HUD_H = 44;
/** The phone `--gutter-top` with no safe area. */
const PHONE_GUTTER_TOP = 6;
/** Kept clear between the column and the bar, and between the column and the lawn beside it. */
const PHONE_CLEAR = 8;
/**
 * How far a picked hero's or spell's outline reaches past its box (hud.css phone block: outline
 * --px-line 3 at an offset of 3): the column keeps that far under the strip (Task 11 review M1).
 */
const PHONE_PICK = 6;
/**
 * A bar under the phone strip (a level's clock or wave bar, the boss bar): spec §6.2 caps each at
 * 20 px, and the camera's free top counts them at that (`phoneHudFree`'s `bars`).
 */
export const PHONE_HUD_BAR = 20;

/** The strip's bottom edge (CSS px from the top of the window). */
function phoneStripBottom(view: Viewport): number {
  return (view.gutterTop ?? PHONE_GUTTER_TOP) + PHONE_HUD_H + LIP;
}

export function phoneTrayLayout(count: number, view: Viewport, options: PhoneTrayOptions = {}): PhoneTrayLayout {
  const side = options.side ?? 'plants';
  const shovel = side === 'plants';
  const n = Math.max(1, count);
  const availW = view.width - 2 * view.gutterX - SLACK_X;
  // n cards and their gaps, then (plants) two gaps and a shovel as wide as a card, then the padding.
  const fixed = (n - 1) * PHONE_GAP + (shovel ? 2 * PHONE_GAP : 0) + 2 * PHONE_PAD;
  const across = (availW - fixed) / (n + (shovel ? 1 : 0));
  const card = clamp(Math.floor(across * 10) / 10, PHONE_CARD_MIN, PHONE_CARD_MAX);

  const barHeight = PHONE_PAD * 2 + card + LIP + (options.belt === true ? BELT_EXTRA : 0);
  const barTop = view.height - view.gutterBottom - BOTTOM_LINE - barHeight;
  // A raised card's outline may poke above the tray's top edge. A raised belt card stays inside the
  // belt: it stands 7 px down in the track, under the padding, and rises 10% of a card plus its
  // 7 px outline (at most 13.4 px for a 64 card).
  const poke = options.belt === true ? 0 : Math.max(0, LIFT[1] * card + OUTLINE - PHONE_PAD);
  const barClear = PHONE_CLEAR + poke;
  const columnH = PHONE_HERO + LIP + PHONE_SPELLS * (PHONE_COLUMN_GAP + PHONE_SPELL + LIP);
  // The band starts a picked power's outline under the strip.
  const strip = phoneStripBottom(view) + PHONE_PICK;
  // Centred in the band between the strip and the bar. A band too short for it (never at the
  // sizes of spec §6.2) keeps the column off the bar, where the cards are, rather than the strip.
  const top = Math.min(Math.max(strip, Math.floor((strip + barTop - barClear - columnH) / 2)), barTop - barClear - columnH);
  return {
    rows: 1, cols: n, card, gap: PHONE_GAP, hero: PHONE_HERO, spell: PHONE_SPELL, barGap: PHONE_COLUMN_GAP,
    phone: true,
    bar: { top: barTop, height: barHeight },
    barClear,
    column: { side: side === 'plants' ? 'left' : 'right', width: PHONE_HERO, top, bottom: top + columnH },
  };
}

/** Whether a bar layout is the phone one. */
export const isPhoneLayout = (l: TrayLayout): l is PhoneTrayLayout => (l as Partial<PhoneTrayLayout>).phone === true;

/**
 * The share of the window the phone HUD takes on each side, for the camera's lawn shot: the
 * strip (and `bars` px of boss or wave bar under it) at the top, the bar at the bottom, the
 * powers column (and a margin) on the player's edge, and the gutter on the other.
 */
export function phoneHudFree(view: Viewport, layout: PhoneTrayLayout, bars = 0): { top: number; bottom: number; left: number; right: number } {
  const column = (view.gutterX + layout.column.width + PHONE_CLEAR) / view.width;
  const gutter = view.gutterX / view.width;
  return {
    top: (phoneStripBottom(view) + bars) / view.height,
    bottom: (view.height - layout.bar.top) / view.height,
    left: layout.column.side === 'left' ? column : gutter,
    right: layout.column.side === 'right' ? column : gutter,
  };
}

/**
 * The phone twin of `lawnFrontY` (spec §6.3): the y (CSS px from the top) of the near edge of
 * lanes 0–4 as the phone camera frames them around this HUD (`CameraRig.framePhoneLawn` with
 * `phoneHudFree`), so the tray and the camera agree. Always on or above `layout.bar.top`.
 */
export function phoneLawnFrontY(view: Viewport, layout: PhoneTrayLayout, bars = 0): number {
  const { width, height } = view;
  if (!(width > 0 && height > 0)) return layout.bar.top;
  const camera = new PerspectiveCamera();
  new CameraRig(camera).framePhoneLawn(width / height, phoneHudFree(view, layout, bars));
  camera.updateMatrixWorld(true);
  let y = 0;
  for (const x of [0, 10]) {
    const p = new Vector3(x, 0, 5).project(camera);
    y = Math.max(y, (0.5 - p.y * 0.5) * height);
  }
  return y;
}

/** One shared reading of the window (size and gutters) for every bar that lays itself out. */
let current: Viewport | null = null;
const listeners = new Set<(v: Viewport) => void>();

function measure(): Viewport {
  let gutterX = 12;
  let gutterBottom = 10;
  // Phones only (spec §5.5): the top gutter too, for the camera's free top. Elsewhere the viewport
  // has no `gutterTop`, exactly as before.
  let gutterTop: number | undefined;
  if (typeof document !== 'undefined' && document.body !== null) {
    const phone = isPhoneDevice();
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-left:var(--gutter-x);padding-bottom:var(--gutter-bottom)'
      + (phone ? ';padding-top:var(--gutter-top)' : '');
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    const px = parseFloat(cs.paddingLeft);
    const pb = parseFloat(cs.paddingBottom);
    if (px > 0) gutterX = px;
    if (pb > 0) gutterBottom = pb;
    if (phone) {
      const pt = parseFloat(cs.paddingTop);
      // Unset or unreadable: undefined, which every reader takes as the phone's 6 px.
      if (pt > 0) gutterTop = pt;
    }
    probe.remove();
  }
  const view: Viewport = { width: window.innerWidth, height: window.innerHeight, gutterX, gutterBottom };
  if (gutterTop !== undefined) view.gutterTop = gutterTop;
  return view;
}

function onResize(): void {
  const next = measure();
  const prev = current;
  if (prev !== null && prev.width === next.width && prev.height === next.height
    && prev.gutterX === next.gutterX && prev.gutterBottom === next.gutterBottom && prev.gutterTop === next.gutterTop) return;
  current = next;
  for (const l of listeners) l(next);
}

/** Whether the first user added the phone-only listeners, so the last removes exactly those. */
let phoneListening = false;

/** The window as the bottom bar sees it; every user shares one resize listener. */
export function useViewport(): Viewport {
  const [view, setView] = useState<Viewport>(() => current ?? (current = measure()));
  useEffect(() => {
    if (listeners.size === 0) {
      // Safari's bars sliding in and out change the visual viewport without a window resize.
      window.addEventListener('resize', onResize);
      window.addEventListener('orientationchange', onResize);
      window.visualViewport?.addEventListener('resize', onResize);
      // Phones only: the bars can also move the visual viewport by scrolling it, and Android
      // entering or leaving full screen re-sizes the page (spec §5.2).
      phoneListening = isPhoneDevice();
      if (phoneListening) {
        window.visualViewport?.addEventListener('scroll', onResize);
        document.addEventListener('fullscreenchange', onResize);
      }
    }
    listeners.add(setView);
    onResize();
    if (current !== null) setView(current);
    return () => {
      listeners.delete(setView);
      if (listeners.size === 0) {
        window.removeEventListener('resize', onResize);
        window.removeEventListener('orientationchange', onResize);
        window.visualViewport?.removeEventListener('resize', onResize);
        if (phoneListening) {
          window.visualViewport?.removeEventListener('scroll', onResize);
          document.removeEventListener('fullscreenchange', onResize);
        }
      }
    };
  }, []);
  return view;
}

/** Layout results by window and count, so the tray and the bar beside it share one computation. */
const memo = new Map<string, TrayLayout>();

/**
 * `trayLayout(count)` for the current window; on a phone (`isPhoneDevice`), `phoneTrayLayout`
 * with `options` (which nothing else reads).
 */
export function useTrayLayout(count: number, options: PhoneTrayOptions = {}): TrayLayout {
  const v = useViewport();
  const phone = isPhoneDevice();
  const key = phone
    ? `phone|${options.side ?? 'plants'}|${options.belt === true}|${count}|${v.width}|${v.height}|${v.gutterX}|${v.gutterBottom}|${v.gutterTop ?? ''}`
    : `${count}|${v.width}|${v.height}|${v.gutterX}|${v.gutterBottom}`;
  let layout = memo.get(key);
  if (layout === undefined) {
    if (memo.size > 32) memo.clear();
    layout = phone ? phoneTrayLayout(count, v, options) : trayLayout(count, v);
    memo.set(key, layout);
  }
  return layout;
}
