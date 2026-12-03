// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { levelById } from '../../src/adventure/levels';
import { ADVENTURE, starRule } from '../../src/adventure/rewards';
import { BattleController } from '../../src/app/BattleController';
import type { BeltCardVM } from '../../src/app/BattleController';
import { levelOptions, prepareLevel } from '../../src/app/levelSession';
import type { LevelOutcome } from '../../src/app/levelSession';
import { newSave } from '../../src/progress/save';
import { Belt } from '../../src/ui/hud/Belt';
import { phoneTrayLayout } from '../../src/ui/hud/trayLayout';
import { CLOCK_STEPS, ClockGoal, clockLeft } from '../../src/ui/hud/ClockGoal';
import { ResultOverlay, STAR_FIRST_MS, STAR_PITCH, STAR_STAGGER_MS } from '../../src/ui/hud/ResultOverlay';
import { WaveBar, waveProgress } from '../../src/ui/hud/WaveBar';
import { BattleScreen } from '../../src/ui/screens/BattleScreen';
import type { BattleSessionLike } from '../../src/ui/screens/BattleScreen';
import { setUiSound } from '../../src/ui/uiSound';
import { signal } from '@preact/signals';

let root: HTMLElement;
let sounds: string[];

beforeEach(() => {
  vi.useFakeTimers();
  sounds = [];
  setUiSound((n, o) => sounds.push(o?.pitch === undefined ? n : `${n}@${o.pitch}`));
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 650 });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  act(() => render(null, root));
  root.remove();
  setUiSound(null);
  vi.useRealTimers();
});

const q = (sel: string): HTMLElement | null => root.querySelector<HTMLElement>(sel);
const all = (sel: string): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(sel)];
const need = (sel: string): HTMLElement => {
  const el = q(sel);
  if (el === null) throw new Error(`missing ${sel}\n${root.innerHTML.slice(0, 800)}`);
  return el;
};
const show = (el: preact.ComponentChild): void => { act(() => render(el, root)); };
/** Lets `ms` pass in small steps, so each step's effects can start the next timers. */
const wait = (ms: number): void => { for (let t = 0; t < ms; t += 100) act(() => { vi.advanceTimersByTime(100); }); };

describe('ClockGoal', () => {
  it('drains in steps from full to empty, rounding up', () => {
    expect(clockLeft(0, 90)).toBe(1);
    expect(clockLeft(90, 90)).toBe(0);
    expect(clockLeft(1, 90)).toBe(1); // 89/90 rounds up to the full step
    expect(clockLeft(45, 90)).toBe(0.5);
    expect(clockLeft(45, 90) * CLOCK_STEPS % 1).toBe(0);
  });

  it('Survive: the clock picture and the bar, no star marks; red in the last quarter', () => {
    show(<ClockGoal seconds={30} goal={90} stars={false} />);
    expect(need('[data-hud="clock-goal"]').dataset.left).toBe('60');
    expect(need('.lvl-clock__fill').style.width).toBe(`${clockLeft(30, 90) * 100}%`);
    expect(all('[data-mark]')).toHaveLength(0);
    expect(need('[data-hud="clock-goal"]').classList.contains('is-low')).toBe(false);
    show(<ClockGoal seconds={80} goal={90} stars={false} />);
    expect(need('[data-hud="clock-goal"]').classList.contains('is-low')).toBe(true);
  });

  it('Breakthrough: the two star marks, each kept until the clock drains past it', () => {
    show(<ClockGoal seconds={30} goal={120} stars />);
    expect(all('[data-mark]').map((m) => `${m.dataset.mark} ${m.style.left} ${m.dataset.kept !== undefined}`))
      .toEqual([`2 ${ADVENTURE.clockStars.two * 100}% true`, `3 ${ADVENTURE.clockStars.three * 100}% true`]);
    show(<ClockGoal seconds={70} goal={120} stars />);
    expect(all('[data-mark]').map((m) => m.dataset.kept !== undefined)).toEqual([true, false]);
    // Exactly at the threshold: kept; a moment after: lost (not rounded up to the bar's steps).
    show(<ClockGoal seconds={60} goal={120} stars />);
    expect(all('[data-mark]').map((m) => m.dataset.kept !== undefined)).toEqual([true, true]);
    show(<ClockGoal seconds={61} goal={120} stars />);
    expect(all('[data-mark]').map((m) => m.dataset.kept !== undefined)).toEqual([true, false]);
    show(<ClockGoal seconds={100} goal={120} stars />);
    expect(all('[data-mark]').map((m) => m.dataset.kept !== undefined)).toEqual([false, false]);
  });
});

describe('WaveBar', () => {
  it('the head marches along the script; a flag for each big wave drops once it has come', () => {
    show(<WaveBar seconds={0} last={112} flags={[60, 110]} enemy="zombies" />);
    expect(need('[data-head]').dataset.head).toBe('zombies');
    expect(need('[data-head]').style.left).toBe('0%');
    expect(all('[data-flag]').map((f) => f.dataset.passed !== undefined)).toEqual([false, false]);
    show(<WaveBar seconds={70} last={112} flags={[60, 110]} enemy="zombies" />);
    expect(need('[data-head]').style.left).toBe(`${waveProgress(70, 112) * 100}%`);
    expect(all('[data-flag]').map((f) => f.dataset.passed !== undefined)).toEqual([true, false]);
    show(<WaveBar seconds={200} last={112} flags={[60, 110]} enemy="plants" />);
    expect(need('[data-head]').style.left).toBe('100%');
    expect(need('[data-head]').dataset.head).toBe('plants');
  });
});

describe('Belt', () => {
  const cards: BeltCardVM[] = [{ card: 'peashooter', id: 4 }, { card: 'walnutBomb', id: 5 }];
  it('shows the waiting cards in order, picture only (no price), each with its slot; the belt fits its slots', () => {
    show(<Belt cards={cards} slots={5} selected={null} portraits={{}} side="plants" denied={0} onSelect={() => {}} />);
    expect(all('[data-belt]').map((c) => `${c.dataset.card} ${c.dataset.slot} ${c.dataset.belt}`)).toEqual(['peashooter 0 4', 'walnutBomb 1 5']);
    expect(q('.card__price')).toBeNull();
    expect(need('[data-hud="belt"]').style.getPropertyValue('--slots')).toBe('5');
  });

  it('pointer down picks a card (a drag can start from it); a tap on the picked card puts it down', () => {
    const picks: (number | null)[] = [];
    const view = (selected: number | null) => <Belt cards={cards} slots={5} selected={selected} portraits={{}} side="plants" denied={0} onSelect={(s) => picks.push(s)} />;
    show(view(null));
    const second = need('[data-slot="1"]');
    act(() => { second.dispatchEvent(new PointerEvent('pointerdown', { isPrimary: true, bubbles: true })); });
    act(() => { second.click(); });
    expect(picks).toEqual([1]);
    show(view(1));
    act(() => { need('[data-slot="1"]').click(); });
    expect(picks).toEqual([1, null]);
    expect(need('[data-slot="1"]').getAttribute('aria-pressed')).toBe('true');
  });

  it('the plants\' belt has the shovel', () => {
    const shovel = vi.fn();
    show(<Belt cards={[]} slots={5} selected={null} portraits={{}} side="plants" denied={0} onSelect={() => {}} onShovel={shovel} />);
    act(() => { need('[data-shovel]').click(); });
    expect(shovel).toHaveBeenCalled();
  });
});

function levelSession(id: string): { s: BattleSessionLike; c: BattleController } {
  const def = levelById(id)!;
  const save = newSave(def.side === 'plants' ? 'p01' : 'p02', 'Kid', 'peashooter', 0);
  const c = new BattleController(levelOptions(prepareLevel(def, save, 3)));
  return { c, s: { controller: c, begin() {}, dispose() {}, skipIntro: true } };
}

function screen(s: BattleSessionLike, extra: Partial<Parameters<typeof BattleScreen>[0]> = {}): void {
  show(
    <BattleScreen
      session={s} settings={{ music: 1, sfx: 1, muted: false, quality: 'high' } as never} onSettingsChange={() => {}}
      onRestart={() => {}} onQuit={() => {}} {...extra}
    />,
  );
}

describe('the battle screen in a level', () => {
  it('Survive: ONE bar, the clock, carrying the waves (head on the draining edge, the big wave\'s flag); the tray as usual', () => {
    const { s } = levelSession('p1-6');
    screen(s);
    expect(need('[data-hud="level"]').dataset.mode).toBe('survive');
    expect(need('[data-hud="clock-goal"]').dataset.left).toBe('150');
    expect(q('[data-hud="wave-bar"]')).toBeNull();
    expect(all('[data-hud="clock-goal"] [data-flag]').map((f) => `${f.dataset.flag} ${f.style.left}`)).toEqual([`120 ${(30 / 150) * 100}%`]);
    expect(need('[data-hud="clock-goal"] [data-head]').dataset.head).toBe('zombies');
    expect(need('[data-hud="clock-goal"] [data-head]').style.left).toBe('100%');
    expect(q('[data-hud="tray"]')).not.toBeNull();
    expect(q('[data-hud="belt"]')).toBeNull();
    expect(q('[data-hud="energy"]')).not.toBeNull();
  });

  it('one picture of time: a level with a clock bar (survive, conveyor, breakthrough) has no count-up clock; a battle keeps it', () => {
    for (const id of ['p1-6', 'p1-5', 'z1-3', 'z1-5']) {
      const { s } = levelSession(id);
      screen(s);
      expect(q('[data-hud="clock-goal"]'), id).not.toBeNull();
      expect(q('[data-hud="topbar"]'), id).toBeNull();
      expect(q('[data-hud="pause"]'), id).not.toBeNull();
    }
    const { s } = levelSession('p1-4');
    screen(s);
    expect(q('[data-hud="topbar"]')).not.toBeNull();
  });

  it('no hero button before the level that teaches it (p1-1, z1-1); there from that level on', () => {
    for (const [id, shown] of [['p1-1', false], ['z1-1', false], ['p1-2', true], ['z1-2', true]] as const) {
      const { s } = levelSession(id);
      screen(s);
      expect(q('[data-hero]') !== null, id).toBe(shown);
    }
  });

  it('a boss level has no count-up clock (the boss comes at once: it would read 0:00 when he arrives)', () => {
    for (const id of ['p1-8', 'z1-8']) {
      const { s, c } = levelSession(id);
      screen(s);
      act(() => { c.step(); });
      expect(q('[data-hud="topbar"]'), id).toBeNull();
      expect(q('[data-hud="pause"]'), id).not.toBeNull();
    }
  });

  it('a script with no clock (the boss level): the wave bar alone', () => {
    const { s } = levelSession('p1-8');
    screen(s);
    expect(q('[data-hud="clock-goal"]')).toBeNull();
    expect(need('[data-hud="wave-bar"] [data-head]')).toBeDefined();
  });

  it('Breakthrough: the clock with its two star marks; no wave bar without a script', () => {
    const { s } = levelSession('z1-3');
    screen(s);
    expect(all('[data-mark]')).toHaveLength(2);
    expect(q('[data-hud="wave-bar"]')).toBeNull();
  });

  it('Conveyor: the belt replaces the tray; a card that arrives slides in, a tap picks it', () => {
    const { s, c } = levelSession('p1-5');
    screen(s);
    expect(q('[data-hud="tray"]')).toBeNull();
    expect(need('[data-hud="belt"]')).toBeDefined();
    expect(q('[data-hud="energy"]')).toBeNull(); // no energy in a conveyor level
    expect(all('[data-belt]')).toHaveLength(0);
    act(() => { c.step(); });
    expect(all('[data-belt]')).toHaveLength(1);
    act(() => { need('[data-slot="0"]').click(); });
    expect(c.levelHud.beltSlot.peek()).toBe(0);
  });

  it('a battle level has neither (and a Quick Battle shows nothing new)', () => {
    // p1-4: a battle with nothing scripted (p1-1's and p1-2's scripted Brain Eaters get the wave bar).
    const { s } = levelSession('p1-4');
    screen(s);
    expect(q('[data-hud="level"]')).toBeNull();
    const quick = new BattleController({ playerFaction: 'plants', skill: 'easy', seed: 1 });
    screen({ controller: quick, begin() {}, dispose() {}, skipIntro: true });
    expect(q('[data-hud="level"]')).toBeNull();
    expect(q('[data-hud="tray"]')).not.toBeNull();
  });

  it('a big wave cues each of its lanes at the lane\'s end, then the cue goes', () => {
    const { s, c } = levelSession('p1-6');
    const at = vi.fn((lane: number, col: number) => ({ x: col * 10, y: lane * 100 }));
    screen({ ...s, tileToClient: at });
    act(() => { c.levelHud.incoming.value = { lane: 3, side: 'zombies', n: 1 }; });
    const cue = need('[data-incoming="1"]');
    expect(cue.style.top).toBe('300px');
    expect(at).toHaveBeenCalledWith(3, 9);
    act(() => { vi.advanceTimersByTime(1600); });
    expect(q('[data-incoming]')).toBeNull();
  });

  it('the bosses task\'s bar goes in the one slot', () => {
    const { s } = levelSession('p1-8');
    screen(s, { bossBar: <i data-test-boss /> });
    expect(need('[data-hud-slot="boss"] [data-test-boss]')).toBeDefined();
  });

  it('the boss bar goes with the rest of the top HUD once the level\'s result (or the campaign ending) is up', () => {
    const { s, c } = levelSession('p5-8');
    const ready = signal(false);
    const sess = { ...s, resultReady: ready };
    const out: LevelOutcome = { levelId: 'p5-8', won: true, stars: 2, coins: 60, newStars: 2, unlocked: null, next: null, starsBefore: 0 };
    screen(sess, { level: out, onMap: () => {} });
    act(() => { c.hud.boss.value = { key: 'zombieKing', hp: 10, max: 100, shield: false, notches: [] }; });
    expect(q('[data-hud="boss"]')).not.toBeNull();
    // The match is decided but the base is still falling: the bar stays with the top HUD.
    act(() => { c.hud.boss.value = { key: 'zombieKing', hp: 0, max: 100, shield: false, notches: [] }; c.hud.result.value = { winner: 'plants', playerWon: true }; });
    expect(q('[data-hud="boss"]')).not.toBeNull();
    // The result is up (a first finale win: the ending plays first): no boss bar over it.
    act(() => { ready.value = true; });
    expect(document.querySelector('.ending')).not.toBeNull();
    expect(q('[data-hud-slot="boss"]')).toBeNull();
    expect(q('[data-hud="boss"]')).toBeNull();
    // Nor over the stars and coins after it.
    act(() => { document.querySelector<HTMLElement>('[data-action="ending-home"]')?.click(); });
    expect(document.querySelector('.ending')).toBeNull();
    expect(q('.lresult')).not.toBeNull();
    expect(q('[data-hud-slot="boss"]')).toBeNull();
  });

  it('the pause menu has one way out (Quit), in a level as in a Quick Battle: no separate map button', () => {
    const { s: sess } = levelSession('p1-1');
    screen(sess);
    act(() => { sess.controller.setPaused(true); });
    expect(q('[data-screen="pause"] [data-action="quit"]')).not.toBeNull();
    expect(q('[data-screen="pause"] [data-action="map"]')).toBeNull();
    // In a level Quit leads to the map, and shows the map's picture, not the house.
    expect(q('[data-screen="pause"] [data-action="quit"] [data-quit-to="map"]')).not.toBeNull();
    const quick = new BattleController({ playerFaction: 'plants', skill: 'easy', seed: 1 });
    screen({ controller: quick, begin() {}, dispose() {}, skipIntro: true });
    act(() => { quick.setPaused(true); });
    expect(q('[data-screen="pause"] [data-action="quit"] [data-quit-to="home"]')).not.toBeNull();
  });
});

describe('the campaign ending after a finale', () => {
  const finale = (id: 'p5-8' | 'z5-8', over: Partial<LevelOutcome> = {}): LevelOutcome => ({
    levelId: id, won: true, stars: 2, coins: 60, newStars: 2, unlocked: null, next: null, starsBefore: 0, ...over,
  });
  const lukas = { result: { winner: 'plants' as const, playerWon: true }, playerFaction: 'plants' as const, seconds: 90, onPlayAgain: () => {}, onMenu: () => {} };
  const toby = { ...lukas, result: { winner: 'zombies' as const, playerWon: true }, playerFaction: 'zombies' as const };
  const ending = (): HTMLElement | null => document.querySelector<HTMLElement>('.ending');

  afterEach(() => { document.querySelectorAll('.ending').forEach((e) => e.remove()); });

  it('the first win of p5-8 plays Lukas\'s ending first, with the result held back; HOME then shows the result', () => {
    show(<ResultOverlay {...lukas} level={finale('p5-8')} onMap={() => {}} />);
    expect(ending()?.dataset.ending).toBe('plants');
    expect(q('.lresult')).toBeNull();
    expect(need('[data-screen="result"]').hasAttribute('hidden')).toBe(true);
    expect(sounds).toContain('ending');
    act(() => { document.querySelector<HTMLElement>('[data-action="ending-home"]')?.click(); });
    expect(ending()).toBeNull();
    expect(need('[data-level-result]').dataset.stars).toBe('2');
    expect(q('.lresult__stars')).not.toBeNull();
    // no next-level button after the finale
    expect(q('[data-action="next-level"]')).toBeNull();
  });

  it('the first win of z5-8 plays Toby\'s ending', () => {
    show(<ResultOverlay {...toby} level={finale('z5-8')} onMap={() => {}} />);
    expect(ending()?.dataset.ending).toBe('zombies');
    expect(document.querySelector('[data-portrait="toby"]')).not.toBeNull();
  });

  it('any tap after 4 s goes on to the result', () => {
    show(<ResultOverlay {...lukas} level={finale('p5-8')} onMap={() => {}} />);
    act(() => { ending()?.click(); });
    expect(ending()).not.toBeNull(); // too early
    act(() => { vi.advanceTimersByTime(4100); });
    act(() => { ending()?.click(); });
    expect(ending()).toBeNull();
    expect(q('.lresult')).not.toBeNull();
  });

  it('a replayed win (stars before), a loss, an unknown "before" and every other level go straight to the result', () => {
    for (const out of [finale('p5-8', { starsBefore: 1 }), finale('p5-8', { won: false, stars: 0, newStars: 0 }), finale('p5-8', { starsBefore: undefined }), { ...finale('p5-8'), levelId: 'p5-7' }]) {
      show(<ResultOverlay {...lukas} level={out} onMap={() => {}} />);
      expect(ending(), out.levelId).toBeNull();
      expect(q('.lresult'), out.levelId).not.toBeNull();
      act(() => render(null, root));
    }
  });

  it('leaving the result in the middle of the ending takes the ending away', () => {
    show(<ResultOverlay {...lukas} level={finale('p5-8')} onMap={() => {}} />);
    expect(ending()).not.toBeNull();
    act(() => render(null, root));
    expect(ending()).toBeNull();
  });
});

describe('the level result', () => {
  const win: LevelOutcome = { levelId: 'p1-3', won: true, stars: 3, coins: 90, newStars: 3, unlocked: 'potatoMine', next: levelById('p1-4') };
  const base = { result: { winner: 'plants' as const, playerWon: true }, playerFaction: 'plants' as const, seconds: 90, onPlayAgain: () => {}, onMenu: () => {} };

  it('the stars pop in one by one with the merge sound rising; then the coins; then the unlock on the turntable with a burst', () => {
    const turntable = { open: vi.fn(), close: vi.fn() };
    show(<ResultOverlay {...base} level={win} turntable={turntable} onNext={() => {}} onMap={() => {}} />);
    expect(need('[data-level-result]').dataset.step).toBe('stars');
    expect(need('.lresult__stars').dataset.lit).toBe('0');
    expect(q('[data-coins-earned]')).toBeNull();
    act(() => { vi.advanceTimersByTime(STAR_FIRST_MS); });
    expect(need('.lresult__stars').dataset.lit).toBe('1');
    act(() => { vi.advanceTimersByTime(STAR_STAGGER_MS * 2); });
    expect(need('.lresult__stars').dataset.lit).toBe('3');
    expect(sounds.filter((n) => n.startsWith('merge'))).toEqual(STAR_PITCH.map((p) => `merge@${p}`));
    act(() => { vi.advanceTimersByTime(STAR_STAGGER_MS); });
    expect(need('[data-coins-earned]').dataset.coinsEarned).toBe('90');
    expect(turntable.open).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1300); });
    expect(need('[data-unlock]').dataset.unlock).toBe('potatoMine');
    expect(need('.lresult__burst')).toBeDefined();
    expect(turntable.open).toHaveBeenCalledWith('potatoMine', 1, 'reveal');
    expect(need('[data-screen="result"]').classList.contains('has-turntable')).toBe(true);
    act(() => render(null, root));
    expect(turntable.close).toHaveBeenCalled();
  });

  it('without a turntable the unlocked unit shows as its card picture', () => {
    show(<ResultOverlay {...base} level={win} cards={{ potatoMine: 'data:mine' }} />);
    wait(5000);
    expect(need('[data-unlock] img').getAttribute('src')).toBe('data:mine');
  });

  it('the unlock step shows the unit name and its trait chips (picture + word); the slot is held from the start so the buttons do not move', () => {
    const turntable = { open: vi.fn(), close: vi.fn() };
    show(<ResultOverlay {...base} level={win} turntable={turntable} onNext={() => {}} onMap={() => {}} />);
    expect(need('[data-traits]').classList.contains('is-hidden')).toBe(true);
    wait(5000);
    const traits = need('[data-traits="potatoMine"]');
    expect(traits.classList.contains('is-hidden')).toBe(false);
    expect(traits.querySelector('.lresult__name')?.textContent).toBe('Potato Mine');
    const chips = all('[data-trait]');
    expect(chips.length).toBeGreaterThanOrEqual(2);
    expect(chips.length).toBeLessThanOrEqual(3);
    expect(chips[0]?.dataset.trait).toBe('Trap');
    for (const c of chips) {
      expect(c.querySelector('svg')).not.toBeNull();
      expect(c.textContent?.trim()).toBe(c.dataset.trait);
    }
  });

  it('without a turntable the chips sit with the card picture', () => {
    show(<ResultOverlay {...base} level={win} cards={{ potatoMine: 'data:mine' }} />);
    wait(5000);
    expect(all('[data-unlock] [data-trait]').length).toBeGreaterThanOrEqual(2);
  });

  it('picture buttons: next level (to the open one), replay, map', () => {
    const onNext = vi.fn();
    const onPlayAgain = vi.fn();
    const onMap = vi.fn();
    show(<ResultOverlay {...base} onPlayAgain={onPlayAgain} level={win} onNext={onNext} onMap={onMap} />);
    expect(need('[data-action="next-level"]').dataset.next).toBe('p1-4');
    act(() => { need('[data-action="next-level"]').click(); });
    act(() => { need('[data-action="replay"]').click(); });
    act(() => { need('[data-action="map"]').click(); });
    expect([onNext.mock.calls.length, onPlayAgain.mock.calls.length, onMap.mock.calls.length]).toEqual([1, 1, 1]);
    expect(q('[data-action="play-again"]')).toBeNull();
  });

  it('a loss: grey stars, the consolation coins at once, replay and map only', () => {
    const lost: LevelOutcome = { levelId: 'p1-1', won: false, stars: 0, coins: ADVENTURE.loss, newStars: 0, unlocked: null, next: null };
    show(<ResultOverlay {...base} result={{ winner: 'zombies', playerWon: false }} level={lost} onNext={() => {}} onMap={() => {}} />);
    expect(need('[data-coins-earned]').dataset.coinsEarned).toBe(String(ADVENTURE.loss));
    expect(all('[data-star][data-on]')).toHaveLength(0);
    expect(q('[data-action="next-level"]')).toBeNull();
    expect(q('[data-action="replay"]')).not.toBeNull();
    expect(q('[data-action="map"]')).not.toBeNull();
    wait(5000);
    expect(sounds.filter((n) => n.startsWith('merge'))).toEqual([]);
  });

  it('why a star was lost: the base bar filled to what was kept, a star mark at each share the rule asks; a mark not reached stays grey', () => {
    const rule = starRule(levelById('p1-3')!);
    show(<ResultOverlay {...base} level={{ ...win, stars: 2, share: 0.62 }} onMap={() => {}} />);
    const meter = need('[data-star-meter]');
    expect(meter.dataset.starMeter).toBe('base');
    expect(need('[data-star-meter] .lmeter__fill').style.width).toBe('62%');
    expect(all('[data-star-meter] [data-mark]').map((m) => `${m.dataset.mark} ${m.style.left} ${m.dataset.reached !== undefined}`))
      .toEqual([`2 ${rule.two * 100}% true`, `3 ${rule.three * 100}% false`]);
    expect(meter.textContent?.trim()).toBe(''); // pictures only
    expect(q('[data-star-meter] svg')).not.toBeNull();
  });

  it('a Breakthrough measures the clock left (its own rule), drawn with the clock', () => {
    const rule = starRule(levelById('z1-3')!);
    expect(rule.measure).toBe('clock');
    const z: LevelOutcome = { levelId: 'z1-3', won: true, stars: 3, coins: 0, newStars: 0, unlocked: null, next: null, share: 0.7 };
    show(<ResultOverlay {...base} playerFaction="zombies" result={{ winner: 'zombies', playerWon: true }} level={z} onMap={() => {}} />);
    expect(need('[data-star-meter]').dataset.starMeter).toBe('clock');
    expect(all('[data-star-meter] [data-mark]').map((m) => m.style.left)).toEqual([`${rule.two * 100}%`, `${rule.three * 100}%`]);
    expect(all('[data-star-meter] [data-mark][data-reached]')).toHaveLength(2);
  });

  it('no meter on a loss (losing is the reason), nor when the share is not known (a record from before)', () => {
    const lost: LevelOutcome = { levelId: 'p1-1', won: false, stars: 0, coins: ADVENTURE.loss, newStars: 0, unlocked: null, next: null, share: 0 };
    show(<ResultOverlay {...base} result={{ winner: 'zombies', playerWon: false }} level={lost} />);
    expect(q('[data-star-meter]')).toBeNull();
    show(<ResultOverlay {...base} level={win} />);
    expect(q('[data-star-meter]')).toBeNull();
  });

  it('a replayed win already paid shows no coins', () => {
    show(<ResultOverlay {...base} level={{ ...win, coins: 0, newStars: 0, unlocked: null }} />);
    wait(5000);
    expect(q('[data-coins-earned]')).toBeNull();
  });
});

describe('a conveyor level on a phone (mobile Task 8)', () => {
  // The window size as it was before each test here, put back after it, so a block added below
  // this one never runs at a phone's size (Task 8 review, Minor 4).
  let innerW: PropertyDescriptor | undefined;
  let innerH: PropertyDescriptor | undefined;
  beforeEach(() => {
    innerW = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    innerH = Object.getOwnPropertyDescriptor(window, 'innerHeight');
  });
  afterEach(() => {
    delete document.documentElement.dataset.device;
    if (innerW) Object.defineProperty(window, 'innerWidth', innerW);
    if (innerH) Object.defineProperty(window, 'innerHeight', innerH);
  });

  it('the belt is the bar: the column keeps clear of the taller belt, from the same layout as the belt\'s cards', () => {
    document.documentElement.dataset.device = 'phone';
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 667 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 375 });
    const { s } = levelSession('p1-5');
    screen(s);
    const belt = need('[data-hud="belt"]');
    // happy-dom loads no CSS, so the gutters read as the defaults (12 / 10).
    const l = phoneTrayLayout(ADVENTURE.beltSlots, { width: 667, height: 375, gutterX: 12, gutterBottom: 10 }, { side: 'plants', belt: true });
    expect(belt.style.getPropertyValue('--card-w')).toBe(`${l.card}px`);
    const bottom = need('.battle__bottom');
    expect(parseFloat(bottom.style.getPropertyValue('--col-lift'))).toBeCloseTo(l.bar.top - l.column.bottom, 5);
    const css = readFileSync(`${process.cwd()}/src/ui/hud/level.css`, 'utf8');
    expect(css).toMatch(/:root\[data-device='phone'\] \.hud-belt \{[^}]*--card-h: var\(--card-w\);/);
  });
});
