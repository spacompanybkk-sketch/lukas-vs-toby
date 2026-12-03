import { Scene } from 'three';
import type { Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { AudioEngine, PlayOptions, SfxName } from '../../../src/audio/AudioEngine';
import { PRIORITY } from '../../../src/audio/AudioEngine';
import { playEventSounds } from '../../../src/audio/bindings';
import { SFX, SFX_NAMES } from '../../../src/audio/sfx';
import { Voice, makeNoise } from '../../../src/audio/synth';
import { BALANCE } from '../../../src/data/balance';
import { BOSS_LOOK } from '../../../src/data/bossLooks';
import { BattleView } from '../../../src/render/battle/BattleView';
import { POUR_SPLASH_SECONDS, throwsFrozenMelons, throwsNeedles, throwsSeeds, throwsSporeBombs } from '../../../src/render/battle/BossFx';
import { Effects } from '../../../src/render/fx/Effects';
import { kingSunflower } from '../../../src/render/models/bosses/kingSunflower';
import { CROWN_BODY, CROWN_TIP, zombieKing } from '../../../src/render/models/bosses/zombieKing';
import { FX } from '../../../src/render/fx/fxPalette';
import { SEED_SIZE, SEED_TRAIL, makeFrozenMelon, makeNeedle, makeSeed, makeSporeBomb } from '../../../src/render/models/props';
import { BOSS_MODELS, getModelDef } from '../../../src/render/models/registry';
import { buildParts, modelStats } from '../../../src/render/voxel/build';
import { bossDemoConfig, demoBalance } from '../../../src/scenes/bossScript';
import { Match } from '../../../src/sim/match';
import { BOSS_HALF_WIDTH, COLS } from '../../../src/sim/types';
import type { BossKey, SimEvent } from '../../../src/sim/types';
import { FakeAudioContext } from '../../audio/fakeAudioContext';
import { allocationsIn } from '../allocations';
import { DT, bossStage, digest, partShown, shown } from './stage';

// Step 5 (Dark Citadel and the Backyard finale) Task 2: the Zombie King and King Sunflower, their models, their shows on
// the lawn (the crystal dome and the petals, the lava pour and the sunbeam, the crown that lights at the first mark and
// the cape that burns at the second, the seeds), their four sounds and their first-use warm-up. Only what is new: the
// every-boss look and sound loops of bossLooks.test.ts and bossWorld3.test.ts already run over both keys. Driven by
// events, pinning no hp (the level tasks tune it).

const BOSS_TRIANGLES = 6000;
const hex = (m: MeshBasicMaterial | MeshStandardMaterial): string => `#${m.color.getHexString().toUpperCase()}`;

// ---- The eight shipped bosses are untouched -----------------------------------------------------------

const EIGHT: BossKey[] = ['brainTitan', 'elderOak', 'moonHowler', 'frostMelon', 'sandPharaoh', 'cactusKing', 'yeti', 'glowcap'];
const TIMES = [0.5, 8, 12, 19.5, 31, 33.5, 40, 43];
/**
 * The digests of each boss's demo, drawn through a real BattleView, taken on b7958ef before any worlds-5 edit of the
 * render code. (A digest depends on what the file drew before it, so this block stays first in the file.)
 */
const BEFORE: Record<string, number[]> = {
  brainTitan: [2125167906, 3340314198, 1030107703, 1092896766, 3775465591, 651114618, 3253778723, 2716850070],
  elderOak: [561615370, 2466221452, 1066614189, 925378744, 2809566728, 101283950, 2880029192, 808968268],
  moonHowler: [2571807504, 688994796, 4118321996, 1474787097, 642427923, 2067961248, 1728869907, 3105224938],
  frostMelon: [1230245384, 65215931, 2917376519, 2088806287, 929111358, 1632323742, 4034202958, 2403359597],
  sandPharaoh: [1989718499, 4026399781, 1292001004, 3877921155, 3032186215, 2135767900, 2200532351, 2432247023],
  cactusKing: [2508437125, 4223759406, 2497292081, 2601152051, 711633599, 1577839930, 1374800548, 826785118],
  yeti: [2255110833, 528863500, 3225517326, 533926737, 414705305, 1676488741, 4157110073, 3745096344],
  glowcap: [2963207607, 3358242413, 2958855784, 1917444921, 1705242044, 518494030, 3256835383, 400692345],
};

describe('the eight shipped bosses\' demo frames', () => {
  it.each(EIGHT)('%s: every frame (the scene\'s objects, matrices, colours and vertices) is as it was before the world-5 shows', (key) => {
    const s = bossStage(key);
    let at = 0;
    const got = TIMES.map((t) => {
      s.play(t - at);
      at = t;
      s.frames(2);
      return digest(s.scene);
    });
    expect(got).toEqual(BEFORE[key]);
  });
});

// ---- Their rows and sounds -----------------------------------------------------------------------------

const BOSS_KEYS = Object.keys(BOSS_HALF_WIDTH) as BossKey[];

describe('every boss has a complete row, a model and its sounds bound', () => {
  it.each(BOSS_KEYS)('%s: a look row, a model by that key, both sounds in the table at priority 3, every part its row names built', (key) => {
    const look = BOSS_LOOK[key];
    const def = BOSS_MODELS[key];
    expect(getModelDef(key)).toBe(def);
    expect(def.key).toBe(key);
    expect(look.face.length).toBeGreaterThan(3);
    expect(SFX_NAMES).toContain(look.call);
    expect(SFX_NAMES).toContain(look.defeat);
    expect(PRIORITY[look.call]).toBe(3);
    expect(PRIORITY[look.defeat]).toBe(3);
    const has = (name: string): boolean => def.parts.some((p) => p.name === name);
    const hidden = (name: string): boolean => def.parts.find((p) => p.name === name)?.hidden === true;
    const named = [...(look.fx.strikeParts ?? []), ...(look.fx.phaseParts ?? []), ...(look.fx.phasePartsBy ?? []).flat()];
    for (const name of named) expect(hidden(name), `${key} ${name}`).toBe(true);
    const plates = { bark: ['barkL', 'barkR'], ice: ['iceL', 'iceR'], cap: ['capL', 'capR'], petals: ['petalsL', 'petalsR'] } as const;
    const shield = look.fx.shield as string;
    if (Object.hasOwn(plates, shield)) for (const name of plates[shield as keyof typeof plates]) expect(hidden(name), `${key} ${name}`).toBe(true);
    if (look.fx.eyes === 'follow') expect(has('pupils'), `${key} pupils`).toBe(true);
    // `phaseParts` and `phasePartsBy` are never both set.
    expect(look.fx.phaseParts !== undefined && look.fx.phasePartsBy !== undefined, key).toBe(false);
  });
});

describe('the world-5 rows are their own', () => {
  it('the King is not the Yeti: its own look, face, bar, scale and sounds', () => {
    expect(BOSS_LOOK.zombieKing).not.toEqual(BOSS_LOOK.yeti);
    expect(BOSS_LOOK.zombieKing.face).not.toEqual(BOSS_LOOK.yeti.face);
    expect(BOSS_LOOK.zombieKing.bar).not.toEqual(BOSS_LOOK.yeti.bar);
    expect(BOSS_LOOK.zombieKing).toMatchObject({ scale: 3.2, call: 'kingRoar', defeat: 'kingDefeat' });
  });

  it('King Sunflower is not the Glowcap: its own look, face, bar, scale and sounds', () => {
    expect(BOSS_LOOK.kingSunflower).not.toEqual(BOSS_LOOK.glowcap);
    expect(BOSS_LOOK.kingSunflower.face).not.toEqual(BOSS_LOOK.glowcap.face);
    expect(BOSS_LOOK.kingSunflower.bar).not.toEqual(BOSS_LOOK.glowcap.bar);
    expect(BOSS_LOOK.kingSunflower).toMatchObject({ scale: 4, call: 'sunflowerBeam', defeat: 'sunflowerDefeat' });
  });

  it('the King\'s shield is the dome in crystal purple, its blow the lava pour, its parts per phase', () => {
    const king = BOSS_LOOK.zombieKing.fx;
    expect(king.shield).toBe('dome');
    expect(king.domeTint).toEqual({ glass: '#B58CFF', edge: '#7133E8', opacity: 0.26 });
    expect(king.strikeBlow).toBe('pour');
    expect(king.phasePartsBy).toEqual([[], ['crownGlow'], ['crownGlow', 'capeFire']]);
    expect(king.phaseParts).toBeUndefined();
    // No older row gained a tint, a pour or a per-phase list.
    for (const key of EIGHT) {
      expect(BOSS_LOOK[key].fx.domeTint, key).toBeUndefined();
      expect(BOSS_LOOK[key].fx.phasePartsBy, key).toBeUndefined();
      expect(BOSS_LOOK[key].fx.strikeBlow === 'pour', key).toBe(false);
    }
  });

  it('King Sunflower\'s shield is the petals and its barrage the seed; no older row has petals', () => {
    const sunflower = BOSS_LOOK.kingSunflower.fx;
    expect(sunflower.shield).toBe('petals');
    expect(sunflower.barrage).toBe('seed');
    expect(sunflower.strikeBlow).toBeUndefined(); // no new blow model: the sunbeam is the shared burn warning, a gold blow
    expect(sunflower.strikeWarnings?.burn?.blow).toBe('#FFD23D');
    expect(sunflower.domeTint).toBeUndefined();
    for (const key of EIGHT) expect(BOSS_LOOK[key].fx.shield === 'petals', key).toBe(false);
  });

  it('only King Sunflower throws seeds', () => {
    expect(throwsSeeds('kingSunflower')).toBe(true);
    for (const other of ['zombieKing', 'glowcap', 'yeti', 'frostMelon', 'cactusKing', 'elderOak', 'brainTitan', 'peashooter'] as const) {
      expect(throwsSeeds(other), other).toBe(false);
    }
    expect(throwsSporeBombs('kingSunflower')).toBe(false);
    expect(throwsFrozenMelons('kingSunflower')).toBe(false);
    expect(throwsNeedles('kingSunflower')).toBe(false);
    expect(throwsSeeds('elderOak')).toBe(false);
  });
});

describe('the four sounds', () => {
  const NAMES: SfxName[] = ['kingRoar', 'kingDefeat', 'sunflowerBeam', 'sunflowerDefeat'];

  function render(name: SfxName, pitch = 1): { length: number; peak: number; sources: number } {
    const ctx = new FakeAudioContext();
    const v = new Voice(ctx as unknown as BaseAudioContext, ctx.destination as unknown as AudioNode, makeNoise(ctx as unknown as BaseAudioContext));
    SFX[name](v, 1, pitch);
    const envelopes = ctx.params.filter((p) => p.name === 'gain' && p.events.length >= 3 && p.finalValue === 0);
    const peak = Math.max(0, ...envelopes.flatMap((p) => p.events.map((e) => e.value)));
    expect(ctx.allProblems(), name).toEqual([]);
    return { length: v.end - 1, peak, sources: ctx.sources().length };
  }

  it('exist, differ from each other and from every other sound, and take priority 3', () => {
    for (const name of NAMES) {
      expect(SFX_NAMES, name).toContain(name);
      expect(PRIORITY[name], name).toBe(3);
    }
    expect(new Set(NAMES).size).toBe(4);
    expect(new Set(NAMES.map((n) => SFX[n])).size).toBe(4);
    const others = SFX_NAMES.filter((n) => !NAMES.includes(n));
    for (const name of NAMES) for (const other of others) expect(SFX[name], `${name} / ${other}`).not.toBe(SFX[other]);
  });

  it.each(NAMES)('%s renders, is audible, under 1.5 s, with headroom, at any pitch', (name) => {
    for (const pitch of [0.94, 1, 1.06]) {
      const r = render(name, pitch);
      expect(r.sources).toBeGreaterThanOrEqual(1);
      expect(r.length).toBeGreaterThan(0.3);
      expect(r.length).toBeLessThan(1.5);
      expect(r.peak).toBeGreaterThan(0.04);
      expect(r.peak).toBeLessThanOrEqual(0.6);
    }
  });

  it.each([['zombieKing', 'kingRoar', 'kingDefeat', 'plants'], ['kingSunflower', 'sunflowerBeam', 'sunflowerDefeat', 'zombies']] as const)(
    '%s: its call on its patterns and as its strike winds up, its sting when beaten, none of the other bosses\'',
    (key, call, defeat, player) => {
      const m = new Match(bossDemoConfig(key, 1), demoBalance(key));
      const heard: SfxName[] = [];
      const others = ['titanRoar', 'titanDefeat', 'oakCreak', 'oakDefeat', 'howlerHowl', 'melonCrack', 'pharaohCall', 'cactusCreak', 'yetiRoar', 'glowcapPuff'];
      while (m.state.winner === null) {
        const events = m.step();
        const calls: SfxName[] = [];
        const audio = { play: (name: SfxName, _o?: PlayOptions) => calls.push(name) } as unknown as AudioEngine;
        playEventSounds(audio, events, player, { state: m.state });
        heard.push(...calls.filter((c) => c === call || c === defeat || c === 'strikeWindup' || others.includes(c)));
        if (events.some((e) => e.type === 'bossStrike' && e.windup)) {
          expect(calls).toContain('strikeWindup');
          expect(calls).toContain(call);
        }
      }
      expect(heard).toContain('strikeWindup');
      expect(heard.at(-1)).toBe(defeat);
      expect(heard.filter((c) => c === call).length).toBeGreaterThanOrEqual(5);
      for (const other of others) expect(heard, other).not.toContain(other);
    },
  );
});

// ---- The models ------------------------------------------------------------------------------------

describe('the Zombie King\'s model', () => {
  it(`builds, is the registry's, has one look and costs at most ${BOSS_TRIANGLES} triangles, its hidden parts counted`, () => {
    expect(() => buildParts(zombieKing, 1)).not.toThrow();
    expect(BOSS_MODELS.zombieKing).toBe(zombieKing);
    expect(getModelDef('zombieKing')).toBe(zombieKing);
    expect(zombieKing.key).toBe('zombieKing');
    expect(zombieKing.singleLevel).toBe(true);
    expect(modelStats(zombieKing, 1).triangles).toBeLessThanOrEqual(BOSS_TRIANGLES);
  });

  it('has the clips its shows play, a sceptre riding on the near arm and a cape, with the crown\'s blaze and the cape\'s fire built hidden', () => {
    for (const clip of ['idle', 'walk', 'melee', 'ability', 'shoot', 'cheer', 'die', 'hit', 'spawn'] as const) expect(zombieKing.clips[clip], clip).toBeDefined();
    for (const name of ['crownGlow', 'capeFire']) expect(zombieKing.parts.find((p) => p.name === name)?.hidden, name).toBe(true);
    expect(zombieKing.parts.find((p) => p.name === 'sceptre')?.parent).toBe('armL');
    expect(zombieKing.parts.find((p) => p.name === 'cape')?.parent).toBe('torso');
    // The strike's clip is the one the look names, a one-shot the view slows to fit the wind-up.
    expect(BOSS_LOOK.zombieKing.fx.strike).toBe('shoot');
    expect(zombieKing.clips.shoot?.loop).toBe(false);
  });

  it('its crown\'s crystals are the crypt\'s: the same violet body, the same light tip, glowing, and the sceptre\'s crystal is too', () => {
    expect(CROWN_BODY).toBe(FX.spireDeep);
    expect(CROWN_TIP).toBe(FX.spire);
    const crystals = (part: string): { color: string; emissive?: number }[] =>
      (zombieKing.parts.find((p) => p.name === part)?.boxes ?? []).filter((b) => b.color === CROWN_BODY || b.color === CROWN_TIP);
    const crown = [...crystals('head'), ...crystals('crownTips')];
    expect(crown.filter((b) => b.color === CROWN_BODY)).toHaveLength(3);
    expect(crown.filter((b) => b.color === CROWN_TIP)).toHaveLength(3);
    for (const b of crown) expect(b.emissive ?? 0).toBeGreaterThan(0);
    const sceptre = crystals('sceptre');
    expect(sceptre.length).toBeGreaterThanOrEqual(1);
    // The blaze is the same light colour, lit harder than any crystal of the crown.
    const glow = crystals('crownGlow');
    expect(glow).toHaveLength(3);
    const dimmest = Math.min(...glow.map((b) => b.emissive ?? 0));
    for (const b of crown) expect(dimmest).toBeGreaterThan(b.emissive ?? 0);
  });
});

describe('King Sunflower\'s model', () => {
  it(`builds, is the registry's, has one look and costs at most ${BOSS_TRIANGLES} triangles, its hidden parts counted`, () => {
    expect(() => buildParts(kingSunflower, 1)).not.toThrow();
    expect(BOSS_MODELS.kingSunflower).toBe(kingSunflower);
    expect(getModelDef('kingSunflower')).toBe(kingSunflower);
    expect(kingSunflower.key).toBe('kingSunflower');
    expect(kingSunflower.singleLevel).toBe(true);
    expect(modelStats(kingSunflower, 1).triangles).toBeLessThanOrEqual(BOSS_TRIANGLES);
  });

  it('has the parts the view drives (pupils that follow, two hidden plates of petals) and the clips its shows play', () => {
    for (const clip of ['idle', 'shoot', 'cheer', 'ability', 'die', 'hit', 'spawn'] as const) expect(kingSunflower.clips[clip], clip).toBeDefined();
    expect(kingSunflower.clips.cheer?.loop).toBe(true); // held through the sunbeam's wind-up
    for (const name of ['petalsL', 'petalsR']) expect(kingSunflower.parts.find((p) => p.name === name)?.hidden, name).toBe(true);
    expect(kingSunflower.parts.some((p) => p.name === 'pupils')).toBe(true);
    expect(BOSS_LOOK.kingSunflower.fx.strike).toBe('cheer');
  });

  it('wears a gold crown and a cape of leaves', () => {
    const colors = (part: string): string[] => (kingSunflower.parts.find((p) => p.name === part)?.boxes ?? []).map((b) => b.color);
    expect(colors('flower')).toContain('levelGold');
    expect(colors('cape').length).toBeGreaterThan(3);
    expect(colors('cape').every((c) => c.startsWith('leaf'))).toBe(true);
  });
});

// ---- The Zombie King on the lawn ----------------------------------------------------------------------

describe('the Zombie King on the lawn', () => {
  it('stands at the zombies\' edge over the Citadel\'s lava (the demo), its hp pinned, its patterns the shipped ones', () => {
    const c = bossDemoConfig('zombieKing', 1);
    expect(c.boss).toEqual({ key: 'zombieKing', faction: 'zombies', lane: 2 });
    const tiles = [[2, 4], [2, 5], [0, 6], [4, 6], [1, 3], [3, 3]].map(([lane, col]) => (lane as number) * COLS + (col as number));
    expect(c.lawn.lava?.tiles).toEqual(tiles);
    const row = demoBalance('zombieKing').bosses.zombieKing;
    expect(row.phases).toEqual(BALANCE.bosses.zombieKing.phases);
    expect(row.patterns).toEqual(BALANCE.bosses.zombieKing.patterns);
  });

  it('is drawn 3.2 times a unit\'s size, its crown\'s blaze and its cape\'s fire hidden as it comes on, no dome yet', () => {
    const s = bossStage('zombieKing');
    s.play(1);
    const id = s.boss().id;
    expect(s.view.unit(id)?.bulk).toBe(3.2);
    expect(partShown(s.view, id, 'crownGlow')).toBe(false);
    expect(partShown(s.view, id, 'capeFire')).toBe(false);
    expect(partShown(s.view, id, 'crownTips')).toBe(true);
    expect(shown(s.scene, 'boss-shield-dome')).toBe(0);
  });

  it('its first shield mark puts up the crystal dome: the shipped glass in crypt purple, gone with the shield, and a ping in its colour', () => {
    const s = bossStage('zombieKing');
    const glassOf = (): { fill: string; edge: string; opacity: number } => {
      let dome: Mesh | null = null;
      let edges: Mesh | null = null;
      s.scene.traverse((o) => {
        if (o.name === 'boss-shield-dome') dome = o as Mesh;
        if (o.name === 'boss-shield-edges') edges = o as Mesh;
      });
      const glass = (dome as unknown as Mesh).material as MeshStandardMaterial;
      return { fill: hex(glass), edge: hex((edges as unknown as Mesh).material as MeshBasicMaterial), opacity: glass.opacity };
    };
    s.until((e) => e.type === 'bossPhase');
    s.play(0.1);
    expect(s.view.bossFx.shielded).toBe(true);
    expect(s.view.bossFx.barkShut).toBe(false); // a dome, not plates
    expect(shown(s.scene, 'boss-shield-dome')).toBe(1);
    expect(glassOf()).toEqual({ fill: '#B58CFF', edge: '#7133E8', opacity: 0.26 });
    const sparkles = vi.spyOn(s.fx, 'sparkles');
    s.view.bossFx.ping(s.view.unit(s.boss().id)!.wrapper.position);
    expect(sparkles).toHaveBeenCalledWith(expect.anything(), 0xb58cff);
    const ring = vi.spyOn(s.fx, 'ring');
    s.until((e) => e.type === 'bossPhase');
    s.play(0.1);
    expect(ring.mock.calls.some((c) => c[1] === 0xb58cff)).toBe(true);
    s.play(7.2);
    expect(shown(s.scene, 'boss-shield-dome')).toBe(0);
  });

  it('a Titan\'s dome is still blue glass after a King has been drawn (the tint is the King\'s alone)', () => {
    const king = bossStage('zombieKing');
    king.until((e) => e.type === 'bossPhase');
    const s = bossStage('brainTitan');
    s.until((e) => e.type === 'bossPhase');
    s.play(0.1);
    let glass: MeshStandardMaterial | null = null;
    s.scene.traverse((o) => { if (o.name === 'boss-shield-dome') glass = (o as Mesh).material as MeshStandardMaterial; });
    expect(hex(glass!)).toBe('#9FE7FF');
    expect(glass!.opacity).toBe(0.14);
  });

  it('the crown lights from its first mark (phase 2) and the cape burns from its second (phase 3), as the state says', () => {
    const s = bossStage('zombieKing');
    s.play(1);
    const id = s.boss().id;
    const parts = (): [boolean, boolean] => [partShown(s.view, id, 'crownGlow'), partShown(s.view, id, 'capeFire')];
    expect(parts()).toEqual([false, false]);
    s.until((e) => e.type === 'bossPhase');
    s.play(0.1);
    expect(s.boss().phase).toBe(1);
    expect(parts()).toEqual([true, false]);
    s.until((e) => e.type === 'bossPhase');
    s.play(0.1);
    expect(s.boss().phase).toBe(2);
    expect(parts()).toEqual([true, true]);
  });

  it('both parts go out when it is beaten (mid fire, mid dome), and a restored earlier state puts out what its phase had not lit', () => {
    const s = bossStage('zombieKing');
    s.play(1);
    const id = s.boss().id;
    const early = s.match.snapshot();
    s.until((e) => e.type === 'bossPhase');
    s.play(0.5);
    const second = s.match.snapshot();
    s.until((e) => e.type === 'bossPhase');
    s.play(0.5);
    expect([partShown(s.view, id, 'crownGlow'), partShown(s.view, id, 'capeFire')]).toEqual([true, true]);
    // Back to phase 2: the cape's fire is out, the crown still lit.
    const phase2 = Match.restore(second, s.balance);
    s.view.applyEvents([], phase2.state);
    s.view.frame(phase2.state, 0.5, DT, 98);
    expect([partShown(s.view, id, 'crownGlow'), partShown(s.view, id, 'capeFire')]).toEqual([true, false]);
    // Back before any mark: neither.
    const first = Match.restore(early, s.balance);
    s.view.applyEvents([], first.state);
    s.view.frame(first.state, 0.5, DT, 99);
    expect([partShown(s.view, id, 'crownGlow'), partShown(s.view, id, 'capeFire')]).toEqual([false, false]);
    // Forward to phase 3 again, then beaten under the dome: both out, the dome gone, the fall plays.
    s.view.applyEvents([], s.match.state);
    s.frames(2);
    expect([partShown(s.view, id, 'crownGlow'), partShown(s.view, id, 'capeFire')]).toEqual([true, true]);
    expect(shown(s.scene, 'boss-shield-dome')).toBe(1);
    const boss = s.boss();
    boss.hp = 0;
    const events = s.match.step();
    s.view.applyEvents(events.filter((e) => e.type !== 'matchEnded'), s.match.state);
    s.frames(10);
    expect([partShown(s.view, id, 'crownGlow'), partShown(s.view, id, 'capeFire')]).toEqual([false, false]);
    expect(shown(s.scene, 'boss-shield-dome')).toBe(0);
    expect(s.view.unit(boss.id)?.model.clip).toBe('die');
  });

  it('a new view that joins in phase 3 shows the crown and the cape from the state', () => {
    const s = bossStage('zombieKing');
    s.until((e) => e.type === 'bossPhase');
    s.until((e) => e.type === 'bossPhase');
    s.play(0.5);
    const restored = Match.restore(s.match.snapshot(), s.balance);
    const lateScene = new Scene();
    const late = new BattleView(lateScene, s.camera, s.lawn, s.fx, 'plants', { balance: s.balance });
    late.applyEvents([], restored.state);
    late.frame(restored.state, 0.5, DT, 0);
    const id = restored.state.units.find((u) => u.key === 'zombieKing')!.id;
    expect([partShown(late, id, 'crownGlow'), partShown(late, id, 'capeFire')]).toEqual([true, true]);
    late.dispose();
  });

  it('the lava pour: three tiles are warned of in violet smoke while lava streams hang over them and its sceptre goes up (`shoot`); the blow splashes them, then the splashes go', () => {
    const s = bossStage('zombieKing');
    s.until((e) => e.type === 'bossPhase');
    const said = s.until((e) => e.type === 'bossStrike' && e.windup) as Extract<SimEvent, { type: 'bossStrike' }> | null;
    expect(said?.tiles).toHaveLength(3);
    s.play(0.3);
    const id = s.boss().id;
    expect(s.view.bossFx.striking).toBe(true);
    expect(shown(s.scene, 'boss-strike-tile')).toBe(3);
    expect(shown(s.scene, 'boss-pour-stream')).toBe(3);
    expect(shown(s.scene, 'boss-pour-splash')).toBe(0);
    expect(shown(s.scene, 'boss-boulder')).toBe(0);
    expect(s.view.unit(id)?.model.clip).toBe('shoot');
    let frame: MeshBasicMaterial | null = null;
    let fill: Mesh | null = null;
    s.scene.traverse((o) => {
      if (o.name === 'boss-strike-tile') frame = (o as unknown as { material: MeshBasicMaterial }).material;
      if (o.name === 'boss-strike-fill' && (o as Mesh).visible) fill = o as Mesh;
    });
    expect(hex(frame!)).toBe('#FFF1C9');
    expect(hex((fill as unknown as Mesh).material as MeshBasicMaterial)).toBe('#3B1170');
    const fx = s.view.bossFx as unknown as { ditherA: Mesh['geometry']; ditherB: Mesh['geometry'] };
    const seen = new Set<unknown>();
    for (let i = 0; i < 40; i++) {
      s.frames(3);
      seen.add((fill as unknown as Mesh).geometry);
    }
    expect([...seen].every((g) => g === fx.ditherA || g === fx.ditherB)).toBe(true);
    expect(seen.size).toBe(2);
    // The streams come lower as the blow nears.
    const stream = (): number => {
      let y = 0;
      s.scene.traverse((o) => { if (o.name === 'boss-pour-stream' && o.visible) y = o.position.y; });
      return y;
    };
    const high = stream();
    s.play(1);
    expect(stream()).toBeLessThan(high);
    const ring = vi.spyOn(s.fx, 'ring');
    s.until((e) => e.type === 'bossStrike' && !e.windup);
    expect(ring.mock.calls.filter((c) => c[1] === 0xff8a1f)).toHaveLength(3);
    s.play(0.1);
    expect(shown(s.scene, 'boss-strike-tile')).toBe(0);
    expect(shown(s.scene, 'boss-pour-stream')).toBe(0);
    expect(shown(s.scene, 'boss-pour-splash')).toBe(3);
    expect(s.match.state.units.some((u) => u.faction === 'plants' && u.burn > 0)).toBe(true);
    // The splash stays a moment and goes, a pour of its own length after.
    s.play(POUR_SPLASH_SECONDS + 0.2);
    expect(shown(s.scene, 'boss-pour-splash')).toBe(0);
  });

  it('a splash never stays on a tile: it goes with its time, with a restored earlier state, with the fall and with the end of the match', () => {
    const s = bossStage('zombieKing');
    s.play(1);
    const early = s.match.snapshot();
    s.until((e) => e.type === 'bossPhase');
    s.until((e) => e.type === 'bossStrike' && !e.windup);
    s.play(0.1);
    expect(shown(s.scene, 'boss-pour-splash')).toBe(3);
    // Restored to a state from before the pour: the splash goes at once.
    const restored = Match.restore(early, s.balance);
    s.view.applyEvents([], restored.state);
    s.view.frame(restored.state, 0.5, DT, 97);
    expect(shown(s.scene, 'boss-pour-splash')).toBe(0);
    expect(shown(s.scene, 'boss-pour-stream')).toBe(0);
    // The lane's pour of phase 3 splashes every tile of the lane, and is as gone when the boss falls under it.
    s.view.applyEvents([], s.match.state);
    s.until((e) => e.type === 'bossPhase');
    s.until((e) => e.type === 'bossStrike' && !e.windup);
    s.play(0.1);
    expect(shown(s.scene, 'boss-pour-splash')).toBe(COLS);
    const boss = s.boss();
    boss.hp = 0;
    const events = s.match.step();
    s.view.applyEvents(events.filter((e) => e.type !== 'matchEnded'), s.match.state);
    s.frames(4);
    expect(shown(s.scene, 'boss-pour-splash')).toBe(0);
    // A pour wound up when the match ended never lands and leaves nothing.
    const t = bossStage('zombieKing');
    t.until((e) => e.type === 'bossPhase');
    t.until((e) => e.type === 'bossStrike' && e.windup);
    t.play(0.3);
    expect(shown(t.scene, 'boss-pour-stream')).toBe(3);
    t.view.bossFx.clear();
    expect(shown(t.scene, 'boss-pour-stream')).toBe(0);
    expect(shown(t.scene, 'boss-pour-splash')).toBe(0);
  });

  it('falls in its pour\'s wind-up: no warning stays, its fall plays, and it breaks into crystal chips along its length', () => {
    const s = bossStage('zombieKing');
    s.until((e) => e.type === 'bossPhase');
    s.until((e) => e.type === 'bossStrike' && e.windup);
    s.play(0.3);
    expect(s.view.bossFx.striking).toBe(true);
    const boss = s.boss();
    boss.hp = 0;
    const events = s.match.step();
    s.view.applyEvents(events.filter((e) => e.type !== 'matchEnded'), s.match.state);
    s.frames(10);
    expect(s.view.bossFx.striking).toBe(false);
    expect(shown(s.scene, 'boss-strike-tile')).toBe(0);
    expect(shown(s.scene, 'boss-pour-stream')).toBe(0);
    expect(s.view.unit(boss.id)?.model.clip).toBe('die');
    const debris = vi.spyOn(s.fx, 'debris');
    s.frames(100);
    const colors = BOSS_LOOK.zombieKing.fx.shards!.map((c) => parseInt(c.slice(1), 16));
    expect(debris).toHaveBeenCalled();
    expect(debris.mock.calls[0]?.[1]).toEqual(colors);
    s.frames(60);
    expect(s.view.unit(boss.id)).toBeUndefined();
  });

  it('draws its dome, pour and splash frames without allocating', () => {
    const s = bossStage('zombieKing');
    s.until((e) => e.type === 'bossPhase');
    s.until((e) => e.type === 'bossStrike' && e.windup);
    s.play(0.3);
    expect(allocationsIn(() => {
      for (let i = 0; i < 20; i++) s.view.bossFx.update(DT);
    })).toEqual({});
    s.until((e) => e.type === 'bossStrike' && !e.windup);
    s.play(0.1);
    expect(allocationsIn(() => {
      for (let i = 0; i < 20; i++) s.view.bossFx.update(DT);
    })).toEqual({});
  });
});

// ---- King Sunflower on the lawn -----------------------------------------------------------------------

describe('King Sunflower on the lawn', () => {
  it('stands at the plant base on the Backyard\'s plain lawn (the demo), its hp pinned, its patterns the shipped ones', () => {
    const c = bossDemoConfig('kingSunflower', 1);
    expect(c.boss).toEqual({ key: 'kingSunflower', faction: 'plants', lane: 2 });
    expect(c.lawn.lava).toBeNull();
    expect(c.lawn.fog).toBeNull();
    expect(c.lawn.ice).toBeNull();
    expect(c.lawn.rocks).toEqual([]);
    const row = demoBalance('kingSunflower').bosses.kingSunflower;
    expect(row.phases).toEqual(BALANCE.bosses.kingSunflower.phases);
    expect(row.patterns).toEqual(BALANCE.bosses.kingSunflower.patterns);
  });

  it('is drawn four times a unit\'s size with its petals hidden as it comes on, no dome', () => {
    const s = bossStage('kingSunflower');
    s.play(1);
    const id = s.boss().id;
    expect(s.view.unit(id)?.bulk).toBe(4);
    for (const name of ['petalsL', 'petalsR']) expect(partShown(s.view, id, name), name).toBe(false);
    expect(shown(s.scene, 'boss-shield-dome')).toBe(0);
  });

  it('its shield is the petals (its own gold chips, no dome, no sand): shut from the state, hits throw chips, then gone', () => {
    const s = bossStage('kingSunflower');
    s.until((e) => e.type === 'bossPhase');
    s.play(0.1);
    const id = s.boss().id;
    expect(s.view.bossFx.shielded).toBe(true);
    expect(s.view.bossFx.barkShut).toBe(true);
    expect(partShown(s.view, id, 'petalsL')).toBe(true);
    expect(partShown(s.view, id, 'petalsR')).toBe(true);
    expect(shown(s.scene, 'boss-shield-dome')).toBe(0);
    expect(shown(s.scene, 'boss-sand-ring')).toBe(0);
    const burst = vi.spyOn(s.fx, 'burst');
    s.play(0.4); // the clap
    const chips = BOSS_LOOK.kingSunflower.fx.plateChips!.map((c) => parseInt(c.slice(1), 16));
    expect(burst.mock.calls.some((c) => c[1] !== undefined && (c[1] as number[]).every((v, i) => v === chips[i]))).toBe(true);
    s.play(8.2);
    expect(s.view.bossFx.shielded).toBe(false);
    expect(partShown(s.view, id, 'petalsL')).toBe(false);
    expect(partShown(s.view, id, 'petalsR')).toBe(false);
  });

  it('the petals open and close cleanly twice: shut at the first mark and the second, open between and after, the halves apart as they start', () => {
    const s = bossStage('kingSunflower');
    s.play(1);
    const id = (): number => s.boss().id;
    const shut = (): [boolean, boolean, boolean] => [partShown(s.view, id(), 'petalsL'), partShown(s.view, id(), 'petalsR'), s.view.bossFx.barkShut];
    expect(shut().every((v) => !v)).toBe(true);
    for (const phase of [1, 2]) {
      s.until((e) => e.type === 'bossPhase');
      s.play(0.02);
      expect(s.boss().phase).toBe(phase);
      expect(shut()).toEqual([true, true, true]);
      // The left half starts out beside the face (towards −z) and meets the right in the middle.
      const left = s.view.unit(id())!.model.root.getObjectByName('petalsL')!;
      const apart = left.position.z;
      s.play(0.5);
      expect(left.position.z).toBeGreaterThan(apart);
      // The demo's garden would beat it under its second shield: more health (still under the last mark) lets it run out.
      if (phase === 2) {
        s.boss().maxHp = 40000;
        s.boss().hp = 12800;
      }
      s.play(8.2);
      expect(shut()).toEqual([false, false, false]);
    }
  });

  it('the petals are gone when it is beaten mid shield, and after a snapshot from before the shield is restored into the view', () => {
    const s = bossStage('kingSunflower');
    s.play(1);
    const early = s.match.snapshot();
    s.until((e) => e.type === 'bossPhase');
    s.play(0.5);
    const id = s.boss().id;
    expect(partShown(s.view, id, 'petalsL')).toBe(true);
    const restored = Match.restore(early, s.balance);
    s.view.applyEvents([], restored.state);
    s.view.frame(restored.state, 0.5, DT, 99);
    expect(s.view.bossFx.shielded).toBe(false);
    expect(partShown(s.view, id, 'petalsL')).toBe(false);
    s.view.applyEvents([], s.match.state);
    s.frames(2);
    expect(partShown(s.view, id, 'petalsL')).toBe(true);
    const boss = s.boss();
    boss.hp = 0;
    const events = s.match.step();
    s.view.applyEvents(events.filter((e) => e.type !== 'matchEnded'), s.match.state);
    s.frames(10);
    expect(s.view.bossFx.shielded).toBe(false);
    expect(s.view.bossFx.barkShut).toBe(false);
    expect(partShown(s.view, id, 'petalsL')).toBe(false);
    expect(partShown(s.view, id, 'petalsR')).toBe(false);
    expect(s.view.unit(boss.id)?.model.clip).toBe('die');
  });

  it('a new view that joins mid shield shows the petals shut from the state', () => {
    const s = bossStage('kingSunflower');
    s.until((e) => e.type === 'bossPhase');
    s.play(0.5);
    const restored = Match.restore(s.match.snapshot(), s.balance);
    const lateScene = new Scene();
    const late = new BattleView(lateScene, s.camera, s.lawn, s.fx, 'zombies', { balance: s.balance });
    late.applyEvents([], restored.state);
    late.frame(restored.state, 0.5, DT, 0);
    expect(late.bossFx.shielded).toBe(true);
    late.dispose();
  });

  it('its barrage flies sunflower seeds, no acorns, each with a landing mark; they are pooled and trail gold dust', () => {
    const s = bossStage('kingSunflower');
    const seeds = (): Set<Object3D> => {
      const out = new Set<Object3D>();
      s.scene.traverse((o) => { if (o.name === 'projectile-seed') out.add(o); });
      return out;
    };
    s.until((e) => e.type === 'bossPattern' && e.kind === 'barrage');
    s.play(0.4);
    const flying = s.match.state.projectiles.filter((p) => p.kind === 'acorn').length;
    expect(flying).toBeGreaterThan(0);
    expect(shown(s.scene, 'projectile-seed')).toBe(flying);
    for (const other of ['projectile-acorn', 'projectile-needle', 'projectile-frozen-melon', 'projectile-spore-bomb']) expect(shown(s.scene, other), other).toBe(0);
    expect(shown(s.scene, 'boss-acorn-mark')).toBe(flying);
    const trail = vi.spyOn(s.fx, 'trail');
    s.frames(2);
    expect(trail.mock.calls.some((c) => c[1] === SEED_TRAIL)).toBe(true);
    const first = seeds();
    s.play(6);
    expect(shown(s.scene, 'projectile-seed')).toBe(0);
    s.until((e) => e.type === 'bossPattern' && e.kind === 'barrage');
    s.play(0.4);
    for (const o of seeds()) expect(first.has(o)).toBe(true);
  });

  it('the older barrages are as they were (melons, needles, spore bombs, no seeds)', () => {
    for (const [key, name] of [['frostMelon', 'projectile-frozen-melon'], ['cactusKing', 'projectile-needle'], ['glowcap', 'projectile-spore-bomb']] as const) {
      const s = bossStage(key);
      s.until((e) => e.type === 'bossPattern' && e.kind === 'barrage');
      s.play(0.4);
      expect(shown(s.scene, name), key).toBeGreaterThan(0);
      expect(shown(s.scene, 'projectile-seed'), key).toBe(0);
    }
  });

  it('the sunbeam: a whole lane is warned of in burn orange (the shared warning) while the flower swells (`cheer`), then lands in gold and burns', () => {
    const s = bossStage('kingSunflower');
    s.until((e) => e.type === 'bossPhase');
    const said = s.until((e) => e.type === 'bossStrike' && e.windup) as Extract<SimEvent, { type: 'bossStrike' }> | null;
    expect(said?.tiles).toHaveLength(COLS);
    expect(new Set(said!.tiles.map((t) => t.lane)).size).toBe(1);
    s.play(0.3);
    const id = s.boss().id;
    expect(s.view.bossFx.striking).toBe(true);
    expect(s.view.bossFx.strikeTileCount).toBe(COLS);
    expect(shown(s.scene, 'boss-strike-tile')).toBe(COLS);
    expect(shown(s.scene, 'boss-boulder')).toBe(0);
    expect(shown(s.scene, 'boss-pour-stream')).toBe(0);
    expect(s.view.unit(id)?.model.clip).toBe('cheer');
    let frame: MeshBasicMaterial | null = null;
    let fill: MeshBasicMaterial | null = null;
    s.scene.traverse((o) => {
      if (o.name === 'boss-strike-tile') frame = (o as unknown as { material: MeshBasicMaterial }).material;
      if (o.name === 'boss-strike-fill') fill = (o as unknown as { material: MeshBasicMaterial }).material;
    });
    expect(hex(frame!)).toBe('#FF6A00');
    expect(hex(fill!)).toBe('#FF6A00');
    expect((fill as unknown as MeshBasicMaterial).opacity).toBeCloseTo(0.38, 5);
    const fx = s.view.bossFx as unknown as { ditherA: unknown };
    expect(fx.ditherA).toBeNull(); // solid blinking tiles
    const ring = vi.spyOn(s.fx, 'ring');
    s.until((e) => e.type === 'bossStrike' && !e.windup);
    expect(ring.mock.calls.filter((c) => c[1] === 0xffd23d)).toHaveLength(COLS);
    s.play(0.1);
    expect(shown(s.scene, 'boss-strike-tile')).toBe(0);
    expect(s.match.state.units.some((u) => u.faction === 'zombies' && u.burn > 0)).toBe(true);
  });

  it('its pupils follow the nearest zombie across the lanes', () => {
    const s = bossStage('kingSunflower');
    s.play(1);
    const view = s.view.unit(s.boss().id)!;
    const shift = vi.spyOn(view, 'shiftPart');
    s.play(3);
    const pupils = shift.mock.calls.filter((c) => c[0] === 'pupils');
    expect(pupils.length).toBeGreaterThan(0);
    expect(pupils.some((c) => c[3] !== 0)).toBe(true);
  });

  it('falls drooping: its wilt plays and it breaks into petal, crown and leaf chips across its three lanes', () => {
    const s = bossStage('kingSunflower');
    s.play(2);
    const boss = s.boss();
    boss.hp = 0;
    const events = s.match.step();
    s.view.applyEvents(events.filter((e) => e.type !== 'matchEnded'), s.match.state);
    s.frames(10);
    expect(s.view.unit(boss.id)?.model.clip).toBe('die');
    const lanes: number[] = [];
    const original = s.fx.debris.bind(s.fx);
    const debris = vi.spyOn(s.fx, 'debris').mockImplementation((at, colors, count) => {
      lanes.push(at.z);
      original(at, colors, count);
    });
    s.frames(100);
    const colors = BOSS_LOOK.kingSunflower.fx.shards!.map((c) => parseInt(c.slice(1), 16));
    expect(debris.mock.calls[0]?.[1]).toEqual(colors);
    expect(Math.max(...lanes) - Math.min(...lanes)).toBeCloseTo(2, 5);
  });

  it('draws its petal and sunbeam frames without allocating', () => {
    const s = bossStage('kingSunflower');
    s.until((e) => e.type === 'bossPhase');
    s.until((e) => e.type === 'bossStrike' && e.windup);
    s.play(0.3);
    expect(allocationsIn(() => {
      for (let i = 0; i < 20; i++) s.view.bossFx.update(DT);
    })).toEqual({});
  });
});

// ---- First use: everything is warmed as the fight comes on ------------------------------------------

describe('nothing is drawn for the first time after the entrance', () => {
  function warmMeshes(scene: Scene): Mesh[] {
    const warm: Mesh[] = [];
    scene.traverse((o) => { if (o.name === 'boss-warm') warm.push(o as Mesh); });
    return warm;
  }

  function pieces(root: Object3D, name: string): Mesh[] {
    const out: Mesh[] = [];
    root.getObjectByName(name)!.traverse((o) => { if ((o as Mesh).isMesh) out.push(o as Mesh); });
    return out;
  }

  it('the King\'s warm-up draws the crystal dome\'s glass and edges, the dither pair, the pour\'s stream and splash, the crown\'s blaze and the cape\'s fire at no size', () => {
    const s = bossStage('zombieKing');
    s.play(1 / 30); // one step, two frames: it has come on, one warm frame is left
    const warm = warmMeshes(s.scene);
    const fx = s.view.bossFx as unknown as {
      domeGeometry: unknown; domeMaterial: unknown; edgeGeometry: unknown; edgeMaterial: unknown; ditherA: unknown; ditherB: unknown;
      strikeFillMaterial: unknown; pourStreamGeometry: unknown; pourSplashGeometry: unknown; pourMaterial: unknown; markGeometry: unknown; markMaterial: unknown;
    };
    const has = (geometry: unknown, material: unknown): boolean => warm.some((m) => m.geometry === geometry && m.material === material);
    expect(has(fx.domeGeometry, fx.domeMaterial)).toBe(true);
    expect(has(fx.edgeGeometry, fx.edgeMaterial)).toBe(true);
    expect(fx.ditherA).not.toBeNull();
    expect(has(fx.ditherA, fx.strikeFillMaterial)).toBe(true);
    expect(has(fx.ditherB, fx.strikeFillMaterial)).toBe(true);
    expect(fx.pourStreamGeometry).not.toBeNull();
    expect(has(fx.pourStreamGeometry, fx.pourMaterial)).toBe(true);
    expect(has(fx.pourSplashGeometry, fx.pourMaterial)).toBe(true);
    expect(has(fx.markGeometry, fx.markMaterial)).toBe(true);
    const root = s.view.unit(s.boss().id)!.model.root;
    for (const name of ['crownGlow', 'capeFire']) {
      const found = pieces(root, name);
      expect(found.length, name).toBeGreaterThan(0);
      for (const piece of found) expect(has(piece.geometry, piece.material), name).toBe(true);
    }
    for (const m of warm) expect(m.scale.x).toBe(0);
  });

  it('King Sunflower\'s warm-up draws the petal plates, the sunbeam\'s tiles, the landing marks and the seed (with the shots) at no size', () => {
    const s = bossStage('kingSunflower');
    // The view has just been made: the warm shots are still in the scene, the seed among them.
    const shots: Mesh[] = [];
    s.scene.traverse((o) => { if (o.name === 'projectile-warm') shots.push(o as Mesh); });
    expect(shots.some((m) => m.geometry === (makeSeed() as Mesh).geometry)).toBe(true);
    for (const m of shots) expect(m.scale.x).toBe(0);
    s.play(1 / 30);
    const warm = warmMeshes(s.scene);
    const fx = s.view.bossFx as unknown as { strikeFillMaterial: unknown; strikeFrameMaterial: unknown; fillGeometry: unknown; frameGeometry: unknown; markGeometry: unknown; markMaterial: unknown };
    const has = (geometry: unknown, material: unknown): boolean => warm.some((m) => m.geometry === geometry && m.material === material);
    expect(has(fx.fillGeometry, fx.strikeFillMaterial)).toBe(true);
    expect(has(fx.frameGeometry, fx.strikeFrameMaterial)).toBe(true);
    expect(has(fx.markGeometry, fx.markMaterial)).toBe(true);
    const root = s.view.unit(s.boss().id)!.model.root;
    for (const name of ['petalsL', 'petalsR']) {
      const found = pieces(root, name);
      expect(found.length, name).toBeGreaterThan(0);
      for (const piece of found) expect(has(piece.geometry, piece.material), name).toBe(true);
    }
    for (const m of warm) expect(m.scale.x).toBe(0);
  });

  it('the first floating number is warmed as the fight\'s view comes on (Effects.warmText, which effects.test.ts holds to its two hidden frames)', () => {
    const warm = vi.spyOn(Effects.prototype, 'warmText');
    try {
      for (const key of ['zombieKing', 'kingSunflower'] as const) {
        warm.mockClear();
        bossStage(key);
        expect(warm, key).toHaveBeenCalledTimes(1);
      }
    } finally {
      warm.mockRestore();
    }
  });

  it('BattleView.warmShots also draws the seed, at no size, then it goes', () => {
    const s = bossStage('kingSunflower');
    const warm: Mesh[] = [];
    s.scene.traverse((o) => { if (o.name === 'projectile-warm') warm.push(o as Mesh); });
    const geometries = new Set(warm.map((m) => m.geometry));
    for (const make of [makeFrozenMelon, makeNeedle, makeSporeBomb, makeSeed]) expect(geometries.has((make() as Mesh).geometry), make.name).toBe(true);
    s.play(0.2);
    let left = 0;
    s.scene.traverse((o) => { if (o.name === 'projectile-warm') left++; });
    expect(left).toBe(0);
  });

  /**
   * What is drawn now (every parent of the mesh visible, at any size) among the boss's own meshes (anything under its wrapper:
   * needing its geometry alone to be known, since a hit flash swaps a unit's material for a moment), its fight pieces (`boss-*`)
   * and the shots (`projectile-*`), each needing its geometry and material pair to be known. Each gives both.
   */
  function drawn(scene: Scene, bossId: number): { need: string; gives: string[]; name: string }[] {
    const out: { need: string; gives: string[]; name: string }[] = [];
    scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      for (let p: Object3D | null = m; p; p = p.parent) if (!p.visible) return;
      let onBoss = false;
      for (let p: Object3D | null = m; p && !onBoss; p = p.parent) if (p.name === `unit-${bossId}`) onBoss = true;
      const piece = o.name.startsWith('boss-') || o.name.startsWith('projectile-');
      if (!onBoss && !piece) return;
      const geometry = `g:${m.geometry.uuid}`;
      const pair = `p:${m.geometry.uuid}/${(m.material as { uuid: string }).uuid}`;
      out.push({ need: onBoss && !piece ? geometry : pair, gives: [geometry, pair], name: o.name || m.parent?.name || '?' });
    });
    return out;
  }

  it.each(['zombieKing', 'kingSunflower'] as const)('%s: from the end of its entrance to its fall, every geometry and material its fight draws was already drawn', (key) => {
    const s = bossStage(key);
    s.play(1 / 30);
    const bossId = s.boss().id;
    const known = new Set<string>();
    const learn = (): void => { for (const d of drawn(s.scene, bossId)) for (const k of d.gives) known.add(k); };
    // The entrance (1.5 s) and the warm frames go by: whatever is drawn here counts as drawn.
    learn();
    for (let i = 0; i < 5; i++) {
      s.play(1 / 30);
      learn();
    }
    s.play(1.7);
    learn();
    const late: string[] = [];
    for (let i = 0; i < 100 * 30 && s.match.state.winner === null; i++) {
      s.play(1 / 30);
      for (const d of drawn(s.scene, bossId)) {
        if (!known.has(d.need)) late.push(`${d.name} at ${(s.match.state.tick / 30).toFixed(2)} s`);
        for (const k of d.gives) known.add(k);
      }
    }
    expect(s.match.state.winner).not.toBeNull();
    expect(late).toEqual([]);
  });
});

describe('the warm-up\'s meshes are not left behind', () => {
  it('a second `enter` adds no duplicate boss-warm meshes, for either', () => {
    for (const key of ['zombieKing', 'kingSunflower'] as const) {
      const s = bossStage(key);
      s.play(1 / 30);
      const count = (): number => {
        let n = 0;
        s.scene.traverse((o) => { if (o.name === 'boss-warm') n++; });
        return n;
      };
      const once = count();
      expect(once, key).toBeGreaterThan(5);
      s.view.bossFx.enter(s.view.unit(s.boss().id)!, true);
      expect(count(), key).toBe(once);
      s.view.bossFx.enter(s.view.unit(s.boss().id)!, false);
      expect(count(), key).toBe(once);
      s.view.bossFx.update(DT);
      s.view.bossFx.update(DT);
      s.view.bossFx.update(DT);
      expect(count(), key).toBe(0);
    }
  });

  it('dispose takes the boss-warm meshes out of the scene, one by one, with the rest of what the boss fx added', () => {
    for (const key of ['zombieKing', 'kingSunflower'] as const) {
      const s = bossStage(key);
      s.play(1 / 30);
      const warm: Mesh[] = [];
      s.scene.traverse((o) => { if (o.name === 'boss-warm') warm.push(o as Mesh); });
      expect(warm.length, key).toBeGreaterThan(5);
      s.view.bossFx.dispose();
      for (const m of warm) expect(m.parent, key).toBeNull();
      s.view.dispose();
      expect([...s.scene.children], key).toEqual(s.before);
    }
  });

  it('dispose takes everything it added out of the scene, mid dome and mid pour, and with a splash showing', () => {
    const k = bossStage('zombieKing');
    k.until((e) => e.type === 'bossPhase');
    k.until((e) => e.type === 'bossStrike' && e.windup);
    k.play(0.3);
    expect(shown(k.scene, 'boss-pour-stream')).toBe(3);
    k.view.dispose();
    expect([...k.scene.children]).toEqual(k.before);
    const g = bossStage('zombieKing');
    g.until((e) => e.type === 'bossPhase');
    g.until((e) => e.type === 'bossStrike' && !e.windup);
    g.play(0.1);
    expect(shown(g.scene, 'boss-pour-splash')).toBe(3);
    g.view.dispose();
    expect([...g.scene.children]).toEqual(g.before);
  });

  it('dispose takes everything it added out of the scene, mid petals and mid sunbeam', () => {
    const f = bossStage('kingSunflower');
    f.until((e) => e.type === 'bossPhase');
    f.play(0.3);
    expect(f.view.bossFx.barkShut).toBe(true);
    f.until((e) => e.type === 'bossStrike' && e.windup);
    f.play(0.3);
    f.view.dispose();
    expect([...f.scene.children]).toEqual(f.before);
  });
});

describe('the seed', () => {
  it('is a small mesh of its own, SEED_SIZE long', () => {
    const mesh = makeSeed() as Mesh;
    expect(mesh.name).toBe('projectile-seed');
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!;
    expect(box.max.x - box.min.x).toBeCloseTo(SEED_SIZE, 2);
    expect(mesh.geometry).not.toBe((makeSporeBomb() as Mesh).geometry);
  });
});

describe('the bases\' hidden pieces are warmed too (the collapse at a fight\'s end was a 170-370 ms frame)', () => {
  const pieces = (scene: Scene): Object3D[] => {
    const out: Object3D[] = [];
    scene.traverse((o) => { if (o.name === 'ruins' || o.name === 'state-1' || o.name === 'state-3' || o.name === 'base-debris') out.push(o); });
    return out;
  };

  it('the ruins, the damaged looks and the debris are drawn at no size as the view comes on, then put back', () => {
    const s = bossStage('kingSunflower');
    const warm = pieces(s.scene);
    expect(warm).toHaveLength(8); // four pieces on each of the two bases
    for (const o of warm) {
      expect(o.visible, o.name).toBe(true);
      expect(o.scale.x, o.name).toBe(0);
    }
    s.play(0.2);
    for (const o of pieces(s.scene)) {
      expect(o.visible, o.name).toBe(false);
      expect(o.scale.x, o.name).toBe(1);
    }
  });
});
