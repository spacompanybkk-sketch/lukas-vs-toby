import { useEffect, useRef, useState } from 'preact/hooks';
import { BOYS, session } from '../../app/session';
import { factionOf } from '../../data/units';
import type { Roster, RosterEntry } from '../../app/session';
import { go } from '../../app/store';
import type { Slot } from '../../progress/save';
import { PixelIcon } from '../hud/PixelIcon';
import { frameColor } from '../frameColor';
import { uiSound } from '../uiSound';
import { PinPad } from './PinPad';
import type { PadAnswer } from './PinPad';
import { FakeBadge } from './FakeBadge';
import { GuestPlay, PlayerPicture } from './PlayerPicture';
import { CLOUD_OFF, HOURGLASS, LOCK, PLUS } from './pictures';
import './players.css';
import { BackButton } from '../BackButton';
import { isPhoneDevice } from '../../app/device';

/** Hold the small lock this long to reach the grown-up gate. */
export const GROWN_UP_HOLD_MS = 2000;
/** The biggest a picture tile gets (few players), in CSS pixels. */
const MAX_TILE = 220;
const GAP = 12;
/** A tile is this much taller than wide (the name under the picture). */
const TILE_RATIO = 1.22;

/** Columns and tile width that make `n` tiles as big as they can be in a `w` × `h` area. */
export function gridLayout(n: number, w: number, h: number): { cols: number; size: number } {
  let best = { cols: 1, size: 0 };
  for (let cols = 1; cols <= Math.max(1, n); cols++) {
    const rows = Math.ceil(n / cols);
    const size = Math.floor(Math.min((w - (cols - 1) * GAP) / cols, (h - (rows - 1) * GAP) / rows / TILE_RATIO, MAX_TILE));
    if (size > best.size) best = { cols, size };
  }
  return best;
}

/** Phones (spec §6.4): the back button's height (the phone --btn-h) and the gap under it. */
const PHONE_TOP = 52 + 12;
/** Phones: room under the grid for the lock (and the fake-cloud badge); offline, for the guest Play too. */
const PHONE_BOTTOM = 64;
const PHONE_OFFLINE_EXTRA = 24;
/** Phones: room each side for the ring of the player last used (outline and offset) and its pulse. */
const PHONE_RING = 10;

/**
 * The area the tiles may fill on a phone: the screen inside the gutters (a notch in landscape),
 * under the back button, over the lock (offline also over the guest Play), less room for the ring.
 */
export function phoneGridArea(
  v: { w: number; h: number }, g: { x: number; top: number; bottom: number }, offline: boolean,
): { w: number; h: number } {
  return {
    w: v.w - 2 * g.x - 2 * PHONE_RING,
    h: v.h - (g.top + PHONE_TOP) - (g.bottom + PHONE_BOTTOM + (offline ? PHONE_OFFLINE_EXTRA : 0)) - 2 * PHONE_RING,
  };
}

/** The gutter tokens in pixels (phones only; read with each layout, which a resize triggers). */
function phoneGutters(): { x: number; top: number; bottom: number } {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;'
    + 'padding:var(--gutter-top,6px) var(--gutter-x,10px) var(--gutter-bottom,6px)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const g = { x: parseFloat(cs.paddingLeft) || 10, top: parseFloat(cs.paddingTop) || 6, bottom: parseFloat(cs.paddingBottom) || 6 };
  probe.remove();
  return g;
}

function useViewport(): { w: number; h: number } {
  const read = (): { w: number; h: number } => ({ w: window.innerWidth, h: window.innerHeight });
  const [v, setV] = useState(read);
  useEffect(() => {
    const on = (): void => setV(read());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return v;
}

/** The roster: what this device knows at once, then the cloud's answer (again when back online). */
function useRoster(): Roster | null {
  // What this device knows at once; the cloud's list replaces it when it comes (up to 5 s).
  const [roster, setRoster] = useState<Roster | null>(() => session.deviceRoster());
  useEffect(() => {
    let alive = true;
    const load = (): void => {
      void session.roster().then((r) => { if (alive) setRoster(r); }, (e: unknown) => console.error('roster failed', e));
    };
    load();
    window.addEventListener('online', load);
    return () => {
      alive = false;
      window.removeEventListener('online', load);
    };
  }, []);
  return roster;
}

/** Re-renders every second while any player is locked, so the hourglasses go away on time. */
function useLockTicks(slots: readonly Slot[]): void {
  const [, setTick] = useState(0);
  const anyLocked = slots.some((s) => session.lockedUntil(s) > 0);
  useEffect(() => {
    if (!anyLocked) return undefined;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [anyLocked]);
}

export interface PlayersProps {
  portraits?: Record<string, string>;
  /** The player whose number pad is open. */
  login?: Slot;
}

/**
 * Log-in: a grid of up to 30 pictures with their names (the player last used on this device
 * first, pulsing), a "+" tile while there is room, and a small lock that a grown-up holds for two
 * seconds. Tapping a picture opens the number pad; Lukas and Toby, before they have a number,
 * go to choosing one.
 */
export function Players({ portraits = {}, login }: PlayersProps) {
  const roster = useRoster();
  if (login !== undefined) {
    const known = roster?.players.find((p) => p.slot === login);
    const boy = (BOYS as Record<string, { name: string; picture: RosterEntry['picture'] } | undefined>)[login];
    const who = known ?? (boy ? { slot: login, name: boy.name, picture: boy.picture, exists: true } : null);
    if (who === null) return null; // a player not known yet: the roster is on its way
    return <LoginPad who={who} portraits={portraits} />;
  }
  return <PlayerGrid roster={roster} portraits={portraits} />;
}

function PlayerGrid({ roster, portraits }: { roster: Roster | null; portraits: Record<string, string> }) {
  const view = useViewport();
  const players = roster?.players ?? [];
  useLockTicks(players.map((p) => p.slot));
  const room = roster !== null && !roster.full;
  const n = players.length + (room ? 1 : 0);
  // The area between the top buttons and the lock: what the tiles may fill.
  const top = Math.max(56, Math.min(88, view.h * 0.09)) + 28;
  // Offline the "play anyway" button sits under the grid.
  const offline = roster !== null && !roster.online && roster.pending !== true;
  const area = isPhoneDevice()
    ? phoneGridArea(view, phoneGutters(), offline)
    : { w: view.w - 40, h: view.h - top - (offline ? 190 : 80) };
  const { cols, size } = gridLayout(Math.max(1, n), area.w, area.h);
  const lastFirst = roster?.players[0];
  const pulse = lastFirst !== undefined && lastFirst.exists && session.lastUsed() === lastFirst.slot;

  const tap = (p: RosterEntry): void => {
    uiSound('click');
    go(p.exists ? { name: 'players', login: p.slot } : { name: 'create', boy: p.slot });
  };

  return (
    <div data-screen="players" class={`layer layer--menu players${offline ? ' players--offline' : ''}`}>
      <BackButton data-action="back" class="screen-back" onClick={() => go({ name: 'title' })} />
      {offline && (
        <span class="players__offline px pal-stone" data-offline aria-label="No connection">
          <PixelIcon art={CLOUD_OFF} class="players__offline-icon" />
        </span>
      )}
      {offline && <GuestPlay />}
      <FakeBadge />
      <div class="players__grid" style={{ gridTemplateColumns: `repeat(${cols}, ${size}px)`, '--tile': `${size}px` }}>
        {players.map((p, i) => {
          const locked = session.lockedUntil(p.slot) > 0;
          return (
            <button
              key={p.slot} type="button" data-player={p.slot} aria-label={p.name}
              class={`ptile px pal-side side-${sideOf(p)}${i === 0 && pulse ? ' is-last' : ''}${p.exists ? '' : ' is-new'}${locked ? ' is-locked' : ''}`}
              onClick={() => tap(p)}
            >
              <PlayerPicture picture={p.picture} portraits={portraits} class="ptile__pic" frame={frameColor(p.slot)} />
              <span class="ptile__name inked">{p.name}</span>
              {locked && <span class="ptile__badge px pal-slate" data-locked><PixelIcon art={HOURGLASS} /></span>}
            </button>
          );
        })}
        {room && (
          <button type="button" data-action="new-player" aria-label="New player" class="ptile ptile--plus px pal-leaf" onClick={() => { uiSound('click'); go({ name: 'create' }); }}>
            <span class="ptile__plus"><PixelIcon art={PLUS} /></span>
          </button>
        )}
      </div>
      <GrownUpLock />
    </div>
  );
}

const sideOf = (p: RosterEntry): 'plants' | 'zombies' => factionOf(p.picture);

/** The small lock: held for two seconds it opens the grown-up gate. A short tap does nothing. */
function GrownUpLock() {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const start = (e: PointerEvent): void => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    clearTimeout(timer.current);
    setHolding(true);
    timer.current = setTimeout(() => {
      setHolding(false);
      go({ name: 'grownup' });
    }, GROWN_UP_HOLD_MS);
  };
  const stop = (): void => {
    clearTimeout(timer.current);
    setHolding(false);
  };
  return (
    <button
      type="button" data-action="grownup" aria-label="Grown-ups (hold)"
      class={`players__lock px pal-stone${holding ? ' is-holding' : ''}`}
      onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      <PixelIcon art={LOCK} class="players__lock-icon" />
      <span class="players__lock-fill" aria-hidden="true" />
    </button>
  );
}

function LoginPad({ who, portraits }: { who: RosterEntry; portraits: Record<string, string> }) {
  // Backed out (or the pad went away) while the number was being checked: stay where the child went.
  const left = useRef(false);
  useEffect(() => () => { left.current = true; }, []);
  const back = (): void => {
    left.current = true;
    go({ name: 'players' });
  };
  const onCode = async (pin: string): Promise<PadAnswer> => {
    const r = await session.login(who.slot, pin);
    if (left.current) {
      if (typeof r === 'object') session.logout();
      return 'ok';
    }
    if (typeof r === 'object') {
      uiSound('merge');
      go({ name: 'home' });
      return 'ok';
    }
    if (r === 'locked') return 'locked';
    if (r === 'offline') return 'offline';
    // Only a wrong number shakes as wrong; any other refusal is the retry cue.
    return r === 'wrong-pin' ? 'wrong' : 'failed';
  };
  return (
    <PinPad
      head={<PadHead who={who} portraits={portraits} frame={frameColor(who.slot)} />}
      onCode={onCode} onBack={back}
      lockedUntil={() => session.lockedUntil(who.slot)} now={() => session.now()}
    />
  );
}

/** The player's picture, big, with the name under it. */
export function PadHead({ who, portraits, frame }: { who: { name: string; picture: RosterEntry['picture'] }; portraits: Record<string, string>; frame?: string }) {
  return (
    <div class="pad-head">
      <PlayerPicture picture={who.picture} portraits={portraits} class="pad-head__pic px" frame={frame} />
      <span class="pad-head__name inked">{who.name}</span>
    </div>
  );
}
