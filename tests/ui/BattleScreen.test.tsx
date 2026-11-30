// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { signal } from '@preact/signals';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import type { CardVM, EndlessSignals, HudSignals, LevelHudInfo } from '../../src/app/BattleController';
import { ADVENTURE } from '../../src/adventure/rewards';
import { PHONE_HUD_BAR, phoneHudFree, phoneTrayLayout, type Viewport } from '../../src/ui/hud/trayLayout';
import { DEFAULT_SETTINGS } from '../../src/app/settings';
import type { Faction, UnitKey } from '../../src/sim/types';
import { BANNER_MS, BattleScreen } from '../../src/ui/screens/BattleScreen';
import type { BattlePowers, BattleSessionLike } from '../../src/ui/screens/BattleScreen';

const renders = vi.hoisted(() => ({ tray: 0, clock: 0 }));

vi.mock('../../src/ui/hud/CardTray', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../src/ui/hud/CardTray')>();
  return {
    ...m,
    CardTray: (p: Parameters<typeof m.CardTray>[0]) => {
      renders.tray += 1;
      return m.CardTray(p);
    },
  };
});
vi.mock('../../src/ui/hud/TopBar', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../src/ui/hud/TopBar')>();
  return {
    ...m,
    TopBar: (p: Parameters<typeof m.TopBar>[0]) => {
      renders.clock += 1;
      return m.TopBar(p);
    },
  };
});

const card = (unit: UnitKey, rechargeFraction = 0): CardVM => ({
  unit, name: unit, price: 100, hotkey: '1', affordable: true, rechargeFraction,
});

function fakeSession(): BattleSessionLike & { begin: Mock<() => void>; dispose: Mock<() => void> } {
  const hud: HudSignals = {
    energy: signal(50),
    cards: signal([card('peashooter'), card('sunflower', 0.5)]),
    base: signal({ plants: { hp: 1000, max: 1000, safe: false }, zombies: { hp: 1000, max: 1000, safe: false } }),
    seconds: signal(0), suddenDeath: signal(false), paused: signal(false),
    selected: signal<UnitKey | null>(null), shovel: signal(false),
    result: signal<null | { winner: Faction | 'draw'; playerWon: boolean }>(null), denied: signal(0),
    hero: signal({ ready: false, fraction: 0 }),
    heroSelected: signal(false), spells: signal<HudSignals['spells']['value']>([]),
    spellSelected: signal<HudSignals['spellSelected']['value']>(null), boss: signal<HudSignals['boss']['value']>(null),
  };
  return {
    controller: {
      hud, playerFaction: 'plants',
      select: vi.fn((u: UnitKey | null) => { hud.selected.value = u; }),
      toggleShovel: vi.fn(),
      setPaused: vi.fn((p: boolean) => { hud.paused.value = p; }),
    },
    begin: vi.fn(), dispose: vi.fn(),
  };
}

let root: HTMLElement;
const onQuit = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  renders.tray = 0;
  renders.clock = 0;
  onQuit.mockReset();
  root = document.createElement('div');
  document.body.appendChild(root);
});

afterEach(() => {
  act(() => render(null, root));
  root.remove();
  vi.useRealTimers();
});

function mount(session: BattleSessionLike, powers?: BattlePowers): void {
  act(() => render(
    <BattleScreen
      session={session} powers={powers} settings={DEFAULT_SETTINGS} onSettingsChange={vi.fn()} onRestart={vi.fn()} onQuit={onQuit}
    />,
    root,
  ));
}
const need = (sel: string): HTMLElement => {
  const el = root.querySelector<HTMLElement>(sel);
  if (el === null) throw new Error(`missing ${sel}`);
  return el;
};

describe('BattleScreen', () => {
  it('updates the HUD live when a signal changes', () => {
    const s = fakeSession();
    mount(s);
    const hud = s.controller.hud;
    act(() => {
      hud.energy.value = 175;
      hud.seconds.value = 61;
      hud.base.value = { plants: { hp: 400, max: 1000, safe: false }, zombies: { hp: 1000, max: 1000, safe: false } };
      hud.suddenDeath.value = true;
    });
    expect(need('[data-hud="energy"]').textContent).toContain('175');
    expect(need('[data-hud="topbar"]').textContent).toContain('1:01');
    expect(need('[data-hud="topbar"]').textContent).toContain('SUDDEN DEATH');
    expect(need('[data-hud="base-plants"] .hud-base__fill').style.width).toBe('40%');
    act(() => { hud.cards.value = [card('peashooter'), card('sunflower', 0.25)]; });
    expect(need('[data-card="sunflower"] .card__recharge').style.height).toBe('25%');
  });

  it('a clock tick does not re-render the tray, and a card recharge does not re-render the clock', () => {
    const s = fakeSession();
    mount(s);
    const hud = s.controller.hud;
    const tray0 = renders.tray;
    const clock0 = renders.clock;
    act(() => { hud.seconds.value = 1; });
    expect(renders.clock).toBe(clock0 + 1);
    expect(renders.tray).toBe(tray0);
    act(() => { hud.cards.value = [card('peashooter'), card('sunflower', 0.375)]; });
    expect(renders.tray).toBe(tray0 + 1);
    expect(renders.clock).toBe(clock0 + 1);
    act(() => { hud.energy.value = 75; });
    expect(renders.tray).toBe(tray0 + 1);
    expect(renders.clock).toBe(clock0 + 1);
  });

  it('the intro banners hold while paused and resume where they stopped', () => {
    const s = fakeSession();
    mount(s);
    act(() => { vi.advanceTimersByTime(300); });
    act(() => { s.controller.setPaused(true); });
    act(() => { vi.advanceTimersByTime(5000); });
    expect(need('[data-banner]').getAttribute('data-banner')).toBe('ready');
    expect(s.begin).not.toHaveBeenCalled();
    act(() => { s.controller.setPaused(false); });
    act(() => { vi.advanceTimersByTime(BANNER_MS - 300 - 10); });
    expect(need('[data-banner]').getAttribute('data-banner')).toBe('ready');
    act(() => { vi.advanceTimersByTime(20); });
    expect(need('[data-banner]').getAttribute('data-banner')).toBe('fight');
    act(() => { vi.advanceTimersByTime(BANNER_MS); });
    expect(root.querySelector('[data-banner]')).toBeNull();
    expect(s.begin).toHaveBeenCalledTimes(1);
  });

  it('Quit during the banners never begins the session', () => {
    const s = fakeSession();
    mount(s);
    act(() => { vi.advanceTimersByTime(BANNER_MS + 100); });
    act(() => need('[data-hud="pause"]').click());
    act(() => need('[data-action="quit"]').click());
    act(() => need('[data-action="quit"]').click()); // Quit takes two taps
    expect(onQuit).toHaveBeenCalledTimes(1);
    act(() => render(null, root)); // the app unmounts the battle on quit
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(s.begin).not.toHaveBeenCalled();
  });

  it('the banners wait for the opening camera move (session.intro)', async () => {
    const s = fakeSession();
    let land: () => void = () => {};
    s.intro = new Promise<void>((r) => { land = r; });
    mount(s);
    expect(root.querySelector('[data-banner]')).toBeNull();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(s.begin).not.toHaveBeenCalled();
    await act(async () => { land(); await Promise.resolve(); });
    expect(need('[data-banner]').getAttribute('data-banner')).toBe('ready');
    act(() => { vi.advanceTimersByTime(BANNER_MS + 5); });
    act(() => { vi.advanceTimersByTime(BANNER_MS + 5); });
    expect(s.begin).toHaveBeenCalledTimes(1);
  });

  it('shows no banners when the session has already begun (skipIntro)', () => {
    const s = fakeSession();
    s.skipIntro = true;
    mount(s);
    expect(root.querySelector('[data-banner]')).toBeNull();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(s.begin).not.toHaveBeenCalled();
  });

  it('the result panel waits for session.resultReady (the base falls first)', () => {
    const s = fakeSession();
    const ready = signal(false);
    s.resultReady = ready;
    mount(s);
    act(() => { s.controller.hud.result.value = { winner: 'plants', playerWon: true }; });
    expect(root.querySelector('[data-screen="result"]')).toBeNull();
    act(() => { ready.value = true; });
    expect(need('[data-screen="result"]').textContent).toContain('VICTORY!');
  });

  it('hides the card tray and the pause button once the match is decided', () => {
    const s = fakeSession();
    mount(s);
    expect(root.querySelector('[data-hud="tray"]')).not.toBeNull();
    act(() => { s.controller.hud.result.value = { winner: 'zombies', playerWon: false }; });
    expect(root.querySelector('[data-hud="tray"]')).toBeNull();
    expect(root.querySelector('[data-hud="pause"]')).toBeNull();
  });

  it('without powers the bottom holds the tray alone, as in phase 1', () => {
    mount(fakeSession());
    expect(root.querySelector('[data-hero]')).toBeNull();
    expect(root.querySelector('[data-spell]')).toBeNull();
    expect(root.querySelector('.battle__powers')).toBeNull();
  });

  it('with powers: the hero and spell buttons sit beside the tray, live, and call back', () => {
    const s = fakeSession();
    const hero = signal({ ready: false, fraction: 0.5 });
    const heroSelected = signal(false);
    const spells = signal([{ key: 'thunderbolt', ready: true, fraction: 1 }, { key: 'vines', ready: false, fraction: 0.2 }]);
    const spellSelected = signal<string | null>(null);
    const onHero = vi.fn();
    const onSpell = vi.fn();
    mount(s, { hero, heroSelected, onHero, spells, spellSelected, onSpell });
    const bottom = need('.battle__bottom');
    const slot = need('.battle__powers');
    expect(bottom.contains(slot)).toBe(true);
    expect(bottom.contains(need('[data-hud="tray"]'))).toBe(true);
    // Lukas's powers sit on his side (left of the tray).
    expect(bottom.firstElementChild).toBe(slot);
    expect(need('[data-hero]').getAttribute('data-hero')).toBe('plants');
    act(() => need('[data-hero]').click());
    expect(onHero).toHaveBeenCalledTimes(1);
    act(() => need('[data-spell="vines"]').click());
    expect(onSpell).toHaveBeenCalledWith('vines');
    act(() => { hero.value = { ready: true, fraction: 1 }; heroSelected.value = true; spellSelected.value = 'thunderbolt'; });
    expect(need('[data-hero]').classList.contains('is-ready')).toBe(true);
    expect(need('[data-hero]').getAttribute('aria-pressed')).toBe('true');
    expect(need('[data-spell="thunderbolt"]').classList.contains('is-selected')).toBe(true);
    act(() => { s.controller.hud.result.value = { winner: 'plants', playerWon: true }; });
    expect(root.querySelector('.battle__powers')).toBeNull();
  });

  it("Toby's powers sit to the right of the tray", () => {
    const s = fakeSession();
    (s.controller as { playerFaction: Faction }).playerFaction = 'zombies';
    mount(s, { hero: signal({ ready: true, fraction: 1 }), onHero: vi.fn() });
    const bottom = need('.battle__bottom');
    expect(bottom.lastElementChild).toBe(need('.battle__powers'));
    expect(need('[data-hero]').getAttribute('data-hero')).toBe('zombies');
    expect(root.querySelector('[data-spell]')).toBeNull();
  });
});

describe('BattleScreen powers from the controller (wiring B)', () => {
  /** A fake session whose controller has the real power methods' shape: a charging hero refuses. */
  function powered() {
    const s = fakeSession();
    const hud = s.controller.hud;
    hud.hero.value = { ready: false, fraction: 0.4 };
    hud.spells.value = [{ key: 'thunderbolt', ready: true, fraction: 1 }, { key: 'sunShower', ready: false, fraction: 0.3 }];
    const ctl = s.controller as BattleSessionLike['controller'];
    ctl.toggleHero = vi.fn(() => { hud.denied.value += 1; });
    ctl.selectSpell = vi.fn((k) => {
      if (k === 'sunShower') hud.denied.value += 1;
      else hud.spellSelected.value = hud.spellSelected.peek() === k ? null : k;
    });
    const banner = signal<{ side: Faction; n: number } | null>(null);
    (s as { heroBanner?: typeof banner }).heroBanner = banner;
    return { s, hud, ctl, banner };
  }

  it('builds the hero and spell buttons from the controller\'s signals and presses them', () => {
    const { s, ctl, hud } = powered();
    mount(s);
    expect(need('[data-hero]').classList.contains('is-charging')).toBe(true);
    act(() => need('[data-spell="thunderbolt"]').click());
    expect(ctl.selectSpell).toHaveBeenCalledWith('thunderbolt');
    expect(need('[data-spell="thunderbolt"]').classList.contains('is-selected')).toBe(true);
    act(() => need('[data-hero]').click());
    expect(ctl.toggleHero).toHaveBeenCalledTimes(1);
    act(() => { hud.hero.value = { ready: true, fraction: 1 }; });
    expect(need('[data-hero]').classList.contains('is-ready')).toBe(true);
  });

  it('a refused press shakes that button only, not the tray', () => {
    const { s } = powered();
    mount(s);
    act(() => need('[data-hero]').click());
    expect(need('[data-hero]').classList.contains('is-denied')).toBe(true);
    expect(need('[data-hud="tray"]').classList.contains('is-denied')).toBe(false);
    act(() => need('[data-spell="sunShower"]').click());
    expect(need('[data-spell="sunShower"]').classList.contains('is-denied')).toBe(true);
    act(() => { vi.advanceTimersByTime(400); });
    expect(root.querySelector('.is-denied')).toBeNull();
  });

  it('a hero power used shows that boy\'s banner across the screen for 0.6 s', () => {
    const { s, banner } = powered();
    act(() => render(
      <BattleScreen
        session={s} boys={{ lukas: 'lukas.png', toby: 'toby.png' }} settings={DEFAULT_SETTINGS}
        onSettingsChange={vi.fn()} onRestart={vi.fn()} onQuit={onQuit}
      />,
      root,
    ));
    expect(root.querySelector('.hero-banner')).toBeNull();
    act(() => { banner.value = { side: 'zombies', n: 1 }; });
    const shown = need('.hero-banner');
    expect(shown.classList.contains('side-zombies')).toBe(true);
    expect(shown.querySelector('img')?.getAttribute('src')).toBe('toby.png');
    act(() => { vi.advanceTimersByTime(650); });
    expect(root.querySelector('.hero-banner')).toBeNull();
    act(() => { banner.value = { side: 'plants', n: 2 }; });
    expect(need('.hero-banner').querySelector('img')?.getAttribute('src')).toBe('lukas.png');
  });
});

describe('BattleScreen on a phone: the powers column (mobile Task 8)', () => {
  const setViewport = (width: number, height: number): void => {
    act(() => {
      (window as unknown as { happyDOM: { setViewport(v: { width: number; height: number }): void } }).happyDOM.setViewport({ width, height });
      window.dispatchEvent(new Event('resize'));
    });
  };
  afterEach(() => {
    delete document.documentElement.dataset.device;
    setViewport(1024, 768);
  });

  for (const side of ['plants', 'zombies'] as const) {
    it(`${side}: the column sits on the player's edge above the bar, with the phone hero and spell sizes`, () => {
      document.documentElement.dataset.device = 'phone';
      setViewport(667, 375);
      const s = fakeSession();
      (s.controller as { playerFaction: Faction }).playerFaction = side;
      mount(s, {
        hero: signal({ ready: true, fraction: 1 }), onHero: vi.fn(),
        spells: signal([{ key: 'thunderbolt', ready: true, fraction: 1 }]), spellSelected: signal<string | null>(null), onSpell: vi.fn(),
      });
      const bottom = need('.battle__bottom');
      const col = need('.battle__powers');
      expect(bottom.contains(col)).toBe(true);
      expect(col.classList.contains(`side-${side}`)).toBe(true);
      expect(bottom.style.getPropertyValue('--bar-hero')).toBe('64px');
      expect(bottom.style.getPropertyValue('--bar-spell')).toBe('48px');
      // The column's bottom sits this far above the bar's top (phoneTrayLayout: bar.top - column.bottom).
      const lift = parseFloat(bottom.style.getPropertyValue('--col-lift'));
      expect(lift).toBeGreaterThanOrEqual(8);
      expect(bottom.style.getPropertyValue('--col-w')).toBe('64px');
    });
  }

  it('without the phone mark the bar carries no column properties', () => {
    setViewport(667, 375);
    mount(fakeSession(), { hero: signal({ ready: true, fraction: 1 }), onHero: vi.fn() });
    const bottom = need('.battle__bottom');
    expect(bottom.style.getPropertyValue('--col-lift')).toBe('');
    expect(bottom.style.getPropertyValue('--col-w')).toBe('');
  });

  describe('fits the camera around the phone HUD (mobile Task 9)', () => {
    /** The window as useViewport reads it in happy-dom: no gutter tokens, so the probe's defaults. */
    const at = (width: number, height: number): Viewport => ({ width, height, gutterX: 12, gutterBottom: 10 });
    const fitted = (s: BattleSessionLike & { fitPhoneHud: Mock }): unknown[] => s.fitPhoneHud.mock.calls.map(([h]) => h);
    const withFit = (): BattleSessionLike & { fitPhoneHud: Mock } => Object.assign(fakeSession(), { fitPhoneHud: vi.fn() });
    const level = (over: Partial<LevelHudInfo>): LevelHudInfo => ({
      mode: 'battle', goalSeconds: null, clockStars: false, lastWave: 0, flags: [], enemy: 'zombies',
      belt: false, noEnergy: false, heroHidden: false, ...over,
    });

    for (const side of ['plants', 'zombies'] as const) {
      it(`${side}: hands the session the HUD's free shares for this window and hand`, () => {
        document.documentElement.dataset.device = 'phone';
        setViewport(667, 375);
        const s = withFit();
        (s.controller as { playerFaction: Faction }).playerFaction = side;
        mount(s);
        expect(fitted(s).at(-1)).toEqual(phoneHudFree(at(667, 375), phoneTrayLayout(2, at(667, 375), { side, belt: false })));
      });
    }

    it('re-fits when the window changes and when the hand changes', () => {
      document.documentElement.dataset.device = 'phone';
      setViewport(667, 375);
      const s = withFit();
      mount(s);
      setViewport(932, 430);
      expect(fitted(s).at(-1)).toEqual(phoneHudFree(at(932, 430), phoneTrayLayout(2, at(932, 430))));
      act(() => {
        s.controller.hud.cards.value = Array.from({ length: 10 }, () => card('peashooter'));
      });
      expect(fitted(s).at(-1)).toEqual(phoneHudFree(at(932, 430), phoneTrayLayout(10, at(932, 430))));
    });

    it('counts the bar row under the strip: 20 px for a goal bar, a boss bar or both (side by side on phones, Task 11)', () => {
      document.documentElement.dataset.device = 'phone';
      setViewport(667, 375);
      const view = at(667, 375);
      const free = (bars: number): unknown => phoneHudFree(view, phoneTrayLayout(2, view), bars);
      const cases: [LevelHudInfo | null, number][] = [
        [null, 0],
        [level({ goalSeconds: 90 }), PHONE_HUD_BAR],
        [level({ lastWave: 3 }), PHONE_HUD_BAR],
        [level({ mode: 'boss' }), PHONE_HUD_BAR],
        [level({ mode: 'boss', lastWave: 2 }), PHONE_HUD_BAR],
      ];
      expect(PHONE_HUD_BAR).toBe(20);
      for (const [info, bars] of cases) {
        const s = withFit();
        (s.controller as { level?: LevelHudInfo | null }).level = info;
        mount(s);
        expect(fitted(s).at(-1)).toEqual(free(bars));
        act(() => render(null, root));
      }
    });

    for (const mode of ['survive', 'breakthrough'] as const) {
      it(`a Free Play ${mode} run counts its flag counter's row under the strip (Task 11)`, () => {
        document.documentElement.dataset.device = 'phone';
        setViewport(667, 375);
        const view = at(667, 375);
        const s = withFit();
        (s.controller as { endless?: EndlessSignals | null }).endless = {
          mode, cards: ['peashooter'], wave: signal(3), nextWave: signal(6), clock: signal(80), banner: signal(null), bonus: signal(0), quit: signal(false),
        };
        mount(s);
        expect(fitted(s).at(-1)).toEqual(phoneHudFree(view, phoneTrayLayout(2, view), PHONE_HUD_BAR));
      });
    }

    it('a conveyor level fits the camera around the belt (5 slots, taller than the tray) and its wave bar', () => {
      document.documentElement.dataset.device = 'phone';
      setViewport(667, 375);
      const view = at(667, 375);
      const s = withFit();
      (s.controller as { level?: LevelHudInfo | null }).level = level({ mode: 'conveyor', belt: true, lastWave: 3 });
      mount(s);
      const belt = phoneTrayLayout(ADVENTURE.beltSlots, view, { side: 'plants', belt: true });
      expect(belt.bar.top).toBeLessThan(phoneTrayLayout(ADVENTURE.beltSlots, view, { side: 'plants' }).bar.top);
      expect(fitted(s).at(-1)).toEqual(phoneHudFree(view, belt, PHONE_HUD_BAR));
    });

    it('counts a boss bar passed in (the bosses task slot) too', () => {
      document.documentElement.dataset.device = 'phone';
      setViewport(667, 375);
      const view = at(667, 375);
      const s = withFit();
      act(() => render(
        <BattleScreen session={s} bossBar={<i />} settings={DEFAULT_SETTINGS} onSettingsChange={vi.fn()} onRestart={vi.fn()} onQuit={onQuit} />,
        root,
      ));
      expect(fitted(s).at(-1)).toEqual(phoneHudFree(view, phoneTrayLayout(2, view), PHONE_HUD_BAR));
    });

    it('puts the plain shot back when the battle screen goes', () => {
      document.documentElement.dataset.device = 'phone';
      setViewport(667, 375);
      const s = withFit();
      mount(s);
      act(() => render(null, root));
      expect(fitted(s).at(-1)).toBeNull();
    });

    it('without the phone mark never touches the camera', () => {
      setViewport(667, 375);
      const s = withFit();
      mount(s);
      setViewport(932, 430);
      act(() => render(null, root));
      expect(s.fitPhoneHud).not.toHaveBeenCalled();
    });
  });

  it('hud.css places the column on the player edge, phone-scoped', () => {
    const css = readFileSync(`${process.cwd()}/src/ui/hud/hud.css`, 'utf8');
    expect(css).toMatch(/:root\[data-device='phone'\] \.battle__powers \{[^}]*position: absolute;[^}]*bottom: calc\(100% \+ var\(--col-lift\)\);[^}]*flex-direction: column;/);
    expect(css).toMatch(/:root\[data-device='phone'\] \.battle__powers\.side-zombies \{[^}]*right: 0;/);
  });
});
