import { LEVELS } from '../adventure/levels';
import { effect, signal } from '@preact/signals';
import { createRef, render } from 'preact';
import type { Skill } from '../ai/bot';
import { AudioEngine } from '../audio/AudioEngine';
import { createPortraitPainter, renderPortraits, setPortraitPainter } from '../render/portraits';
import { ALL_CARDS } from '../data/units';
import type { Faction } from '../sim/types';
import { App } from '../ui/App';
import type { BoyPortraits } from '../ui/hud/BaseBars';
import { flyToken } from '../ui/hud/tokenFlight';
import type { BattleSessionLike } from '../ui/screens/BattleScreen';
import type { BattleOptions } from './BattleController';
import { BattleSession } from './BattleSession';
import { installDebug, installVersusDebug, markReady } from './debug';
import { pageVersusFlow } from './pageVersus';
import { deviceDefaults, loadSettings } from './settings';
import { isPhoneDevice } from './device';
import type { Settings, Quality } from './settings';
import { board } from './board';
import { announceCloudMode } from './cloudMode';
import { session } from './session';
import { watchPending } from './levelSession';
import { Stage } from './Stage';
import { SAMPLE_LAWNS } from '../render/world/TwistTiles';
import { NO_TWIST } from '../sim/lawn';
import { defaultCloud, pageCloudMode } from '../cloud/restClient';
import { modeStorage } from '../cloud/modeStorage';
import { go, screen } from './store';
import { TitleDemo } from './TitleDemo';
import { AlmanacStage } from '../scenes/almanacStage';
import { MapStage } from '../scenes/mapStage';
import { playEnding, setEndingStage } from '../scenes/ending';
import { setUiSoundStop } from '../ui/uiSound';
import { mapLevels } from '../ui/screens/Map';
import { previewWorlds } from './previewWorlds';
import { TEACHES } from '../adventure/levels/teaches';
import { reloadForUnreadableSave } from './staleBuild';

/** CSS pixels a card portrait is drawn at (the card art is at most about 116 px wide). */
export const PORTRAIT_SIZE = 120;

const SIDES: readonly Faction[] = ['plants', 'zombies'];
const SKILLS: readonly Skill[] = ['easy', 'medium', 'hard'];

/** `?scene=battle&side=…&skill=…&seed=…` as battle options (defaults: plants, medium, 7). */
export function battleOptionsFrom(params: URLSearchParams): BattleOptions {
  const side = params.get('side') as Faction | null;
  const skill = params.get('skill') as Skill | null;
  const seed = Number(params.get('seed'));
  return {
    playerFaction: side !== null && SIDES.includes(side) ? side : 'plants',
    skill: skill !== null && SKILLS.includes(skill) ? skill : 'medium',
    seed: params.has('seed') && Number.isFinite(seed) ? Math.trunc(seed) >>> 0 : 7,
  };
}

/** When the browser takes the graphics away, the app shows "Graphics stopped" with a Reload button. */
export function watchContextLoss(renderer: { onContextLost?: () => void }): void {
  renderer.onContextLost = () => go({ name: 'unsupported', reason: 'context-lost' });
}

/**
 * The game itself: one stage (one WebGL context for the whole page) with the title's demo battle
 * on it, the Preact app over it, the sound, and the battles the app asks for.
 *
 * With `jumpIn`, the app opens straight on a battle that has already begun (`?scene=battle`).
 * With `fps` (`?fps`), a small corner readout shows fps, render scale and draw calls.
 */
export function mountGame(
  canvas: HTMLCanvasElement, ui: HTMLElement, jumpIn: BattleOptions | null, { fps = false }: { fps?: boolean } = {},
): () => void {
  const lvt = installDebug();
  const audio = new AudioEngine();
  // The players' session on this page's cloud (the fake unless the build says live). Its clock can
  // be moved on by tests (`__lvt.skipClock(ms)`), so a 30 s lock-out need not be waited out.
  let skew = 0;
  // The leaderboard reads the same cloud (one fake database for the page).
  const cloud = defaultCloud();
  // Each cloud keeps its own device keys (lvt2_ live, lvt2f_ fake, lvt2t_ test).
  const mode = pageCloudMode();
  announceCloudMode(mode);
  let local: Storage | undefined;
  try {
    local = typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    local = undefined;
  }
  // A save this (older, cached) build cannot read, at the pin pad of a device with no copy of the
  // player: reload once for the current build.
  session.configure({
    cloud, mode, now: () => Date.now() + skew,
    staleBuild: () => { reloadForUnreadableSave({ session: browserSession(), online: () => navigator.onLine !== false, reload: () => location.reload() }); },
  });
  board.configure({ cloud, ...(local ? { storage: modeStorage(local, mode) as Storage } : {}) });
  lvt.board = board;
  lvt.skipClock = (ms: number) => { skew += ms; };
  lvt.players = session;
  // Two-device Versus: one flow for the page; it follows the player's log-ins and log-outs itself.
  const versus = pageVersusFlow();
  const stopVersusDebug = installVersusDebug(versus, () => session.deviceStorage());
  // A level result still on the device (the page went away before it reached the save) goes in
  // first, at start and at every log-in.
  const stopPending = watchPending(session);
  lvt.go = go;
  lvt.levels = LEVELS;
  let stage: Stage | null = null;
  // Phones start at Low and may render down to half resolution; the App reads the same defaults.
  const phone = isPhoneDevice();
  try {
    stage = new Stage(canvas, loadSettings(undefined, deviceDefaults(phone)).quality, { phone });
  } catch (e) {
    if (!(e instanceof Error && e.message === 'webgl2-unavailable')) throw e;
  }

  const boys: BoyPortraits = {
    lukas: `${import.meta.env.BASE_URL}portraits/lukas.png`,
    toby: `${import.meta.env.BASE_URL}portraits/toby.png`,
  };
  const portraits = signal<Record<string, string>>({});
  /** One card picture is ready: it goes on its card now, not when all twenty are. */
  const showPortrait = (key: string, url: string): void => {
    if (portraits.peek()[key] !== url) portraits.value = { ...portraits.peek(), [key]: url };
  };
  const energyRef = createRef<HTMLDivElement>();
  let current: BattleSession | null = null;
  let firstSession = jumpIn !== null;

  const demo = stage ? new TitleDemo(stage) : null;
  // The Almanac's turntable takes the same stage (no second renderer or context).
  const almanac = stage ? new AlmanacStage(stage) : null;
  lvt.almanac = almanac;
  // The Adventure map's board, on the same stage too.
  const map = stage ? new MapStage(stage) : null;
  lvt.map = map;
  // The campaign endings play on this stage too (the result after a finale's first win, the map's trophy).
  setEndingStage(stage);
  lvt.playEnding = playEnding;
  // The map e2e and screenshots: stand-in worlds (2 and 3 unless `worlds` says) on the map, copies
  // of world 1 with their arena's twist; the twist e2e plays them. Only on the debug hooks.
  // With `lessons`, the stand-ins carry the world-2 lessons written ahead of their levels (`TEACHES`).
  // `fog` gives the foggy stand-ins that reach (tiles) instead of the balance's.
  // A world with real levels (the Moonlit Meadow) is never copied over, and its levels keep their own fog.
  lvt.previewWorlds = (on = true, worlds?: (2 | 3 | 4 | 5)[], lessons = false, fog?: number): void => {
    const more = previewWorlds(LEVELS, worlds, lessons ? TEACHES : undefined);
    const real = new Set(LEVELS.map((d) => d.id));
    mapLevels.value = !on ? LEVELS : fog === undefined ? more
      : more.map((d) => (!real.has(d.id) && d.twist?.fog !== undefined ? { ...d, twist: { ...d.twist, fog } } : d));
  };
  if (stage) {
    const s = stage;
    document.body.classList.add('has-stage');
    watchContextLoss(s.renderer);
    s.onFirstFrames = markReady;
    const paint = createPortraitPainter(s.renderer);
    let paintMs = 0;
    setPortraitPainter((key, size) => {
      const t = performance.now();
      try {
        return paint(key, size);
      } finally {
        paintMs += performance.now() - t;
        lvt.portraitPaintMs = Math.round(paintMs); // drawing time alone, for the report
      }
    });
    // Every card a battle deals (all ten a side). A battle jumped straight into gets its own side
    // first; each picture goes onto its card as soon as it is drawn.
    const first: Faction = jumpIn?.playerFaction ?? 'plants';
    const second: Faction = first === 'plants' ? 'zombies' : 'plants';
    const startedAt = performance.now();
    lvt.portraits = renderPortraits([...ALL_CARDS[first], ...ALL_CARDS[second]], PORTRAIT_SIZE, showPortrait).then(() => {
      lvt.portraitMs = Math.round(performance.now() - startedAt);
    });
    lvt.renderer = s.renderer;
    lvt.lawn = s.lawn;
    lvt.stage = s;
    // Any world's look and twist tiles on the lawn now, until the next hand-over (the levels of
    // worlds 2–5 do not exist yet). `lawn` defaults to that world's sample twist.
    lvt.setWorld = (world, lawn) => {
      s.setWorld(world, lawn === undefined ? SAMPLE_LAWNS[world] : { ...NO_TWIST, ...lawn });
      s.applyWorld();
    };
  } else {
    lvt.portraits = Promise.resolve();
    requestAnimationFrame(() => markReady());
  }

  const createSession = (options: BattleOptions): BattleSessionLike => {
    if (stage === null) throw new Error('webgl2-unavailable');
    const session = new BattleSession(stage, audio, options, {
      onToken: (from, side) => flyToken(ui, from, energyRef.current, side),
    });
    // The cards of this battle before any other (already drawn ones cost nothing), and any that
    // failed get another try.
    void renderPortraits(ALL_CARDS[options.playerFaction], PORTRAIT_SIZE, showPortrait);
    if (firstSession) {
      firstSession = false;
      session.skipIntro = true;
      session.begin();
    } else {
      void session.start();
    }
    current = session;
    const dispose = session.dispose.bind(session);
    session.dispose = () => {
      dispose();
      if (current === session) current = null;
    };
    return session;
  };

  // Hooks for tools and end-to-end tests.
  Object.defineProperty(lvt, 'session', { configurable: true, get: () => current });
  lvt.demo = demo;
  lvt.tileToClient = (lane: number, col: number) => current?.tileToClient(lane, col) ?? null;
  lvt.lawnCorners = () => current?.lawnCorners() ?? null;
  lvt.fastForward = (ticks: number) => current?.fastForward(ticks);
  lvt.damageBase = (side: Faction, amount: number) => current?.damageBase(side, amount);
  lvt.audio = audio;
  // The screen the app is on (battle options included), for end-to-end tests.
  Object.defineProperty(lvt, 'screen', { configurable: true, get: () => screen.value });

  if (jumpIn) go({ name: 'battle', options: jumpIn });
  // The menus have the demo battle behind them and their own tune; the map plays the tune of the
  // island it shows (`onMusic`).
  const stopScreens = effect(() => {
    const s = screen.value;
    if (s.name !== 'battle' && s.name !== 'unsupported' && s.name !== 'almanac' && s.name !== 'map') {
      demo?.show();
      audio.startMusic('menu');
    }
  });

  // Two-device Versus renders at Low whatever the player chose: both screens wait for the slower
  // one, so frame rate is lag. The saved choice is untouched and comes back after the match.
  let chosenQuality: Quality = loadSettings(undefined, deviceDefaults(phone)).quality;
  const applyQuality = (): void => {
    const s = screen.peek();
    stage?.setQuality(s.name === 'battle' && s.options.online !== undefined ? 'low' : chosenQuality);
  };
  const stopQuality = effect(() => { screen.value; applyQuality(); });
  const onSettingsChange = (s: Settings): void => {
    audio.setVolume('music', s.music);
    audio.setVolume('sfx', s.sfx);
    audio.setMuted(s.muted);
    chosenQuality = s.quality;
    applyQuality();
  };
  // Every gesture: cheap while audio runs, and the way back after Safari suspends or interrupts it.
  const onGesture = (): boolean | Promise<boolean> =>
    audio.needsGesture ? audio.unlock().then(() => !audio.needsGesture) : true;

  setUiSoundStop((name) => audio.stop(name));
  const playUi = (name: Parameters<AudioEngine['play']>[0], opts?: { pitch?: number }): void => audio.play(name, opts);
  const playMusic = (theme: Parameters<AudioEngine['startMusic']>[0]): void => audio.startMusic(theme);

  const renderer = stage?.renderer;
  renderer?.countDrawCalls(fps);
  const fpsSource = fps && renderer !== undefined ? () => renderer.stats : undefined;

  const Root = () => (
    <App
      createSession={createSession} portraits={portraits.value} boys={boys}
      onSettingsChange={onSettingsChange} onGesture={onGesture} energyRef={energyRef} fpsSource={fpsSource}
      onSound={playUi} onMusic={playMusic} almanac={almanac ?? undefined} map={map ?? undefined} versus={versus}
    />
  );
  render(<Root />, ui);

  return () => {
    stopScreens();
    stopQuality();
    stopPending();
    setEndingStage(null);
    setUiSoundStop(null);
    render(null, ui);
    stopVersusDebug();
    versus.dispose();
    session.dispose();
    current?.dispose();
    stage?.dispose();
    audio.stopMusic(0);
  };
}

/** `sessionStorage`, or undefined where there is none or touching it throws (Safari private mode). */
function browserSession(): Storage | undefined {
  try {
    return typeof sessionStorage === 'undefined' ? undefined : sessionStorage;
  } catch {
    return undefined;
  }
}
