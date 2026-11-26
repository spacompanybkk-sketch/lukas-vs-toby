import { describe, expect, it } from 'vitest';
import { LEVELS, levelById } from '../../src/adventure/levels';
import { TEACHES } from '../../src/adventure/levels/teaches';
import { BattleController } from '../../src/app/BattleController';
import { TWIST_HINT_SECONDS, stepsToTeach, twistShown } from '../../src/app/tutorial';
import { NO_TWIST } from '../../src/sim/lawn';
import type { LevelDef } from '../../src/adventure/types';
import type { LawnConfig } from '../../src/sim/types';
import { seconds } from '../../src/data/balance';
import { hashState } from '../../src/sim/hash';
import { W2, lessonController, w2Save } from './world2Lessons';
import { W3, w3Controller, w3Save } from './world3Lessons';
import { W4, w4Controller, w4Save } from './world4Lessons';
import { W5, w5Controller, w5Save } from './world5Lessons';
import { COLS } from '../../src/sim/types';

// Step 2, Task 3: the twist lesson (`show: 'twist'`) and the four new-card glove lessons.

const run = (c: BattleController, n: number): void => { for (let i = 0; i < n; i++) c.step(); };
const tick = (c: BattleController): number => c.match.state.tick;

describe('the world-2 lessons in TEACHES (content design §3, Ruling 2)', () => {
  it('p2-1 and z2-1 show their twist and nothing else', () => {
    expect(TEACHES['p2-1']).toEqual([{ id: 'p2-1.fog', show: 'twist', until: 'tapped' }]);
    expect(TEACHES['z2-1']).toEqual([{ id: 'z2-1.ice', show: 'twist', until: 'tapped' }]);
  });

  it('the first level dealing each new card points at the card, then its tile', () => {
    const lesson = (id: string) => TEACHES[id]!.map((s) => (s.show === 'tile' ? `${s.show} ${s.card} ${s.lane},${s.col}` : s.show === 'card' ? `card ${s.card}` : s.show));
    expect(lesson('p2-4')).toEqual(['card mangoPult', 'tile mangoPult 2,2']);
    expect(lesson('p2-7')).toEqual(['card avocadoBunker', 'tile avocadoBunker 2,4']);
    expect(lesson('z2-4')).toEqual(['card hotTopic', 'tile hotTopic 0,9']);
    expect(lesson('z2-7')).toEqual(['card cowboyZombie', 'tile cowboyZombie 2,9']);
    // The unlock levels themselves teach nothing (the result's turntable shows the new unit).
    for (const id of ['p2-3', 'p2-6', 'z2-3', 'z2-6']) expect(TEACHES[id], id).toBeUndefined();
  });

  it('a lesson for a level id not in LEVELS is harmless: LEVELS carries only real levels, each with its own lesson', () => {
    for (const id of Object.keys(TEACHES)) {
      const def = levelById(id);
      if (def === null) continue;
      expect(def.teaches?.map((s) => s.id)).toEqual(TEACHES[id]!.map((s) => s.id));
    }
    expect(LEVELS.every((d) => d.teaches === null || d.teaches.every((s) => s.id.startsWith(`${d.id}.`)))).toBe(true);
  });
});

describe('p2-1: the fog pan', () => {
  it('holds the match from its first tick with no glove; the twist shows (fog); 3 s on the glove says "tap"', () => {
    const c = lessonController(W2['p2-1']!);
    const t = c.tutorial!;
    expect(t.current?.id).toBe('p2-1.fog');
    expect(t.glove.peek()).toBeNull();
    c.step(); // tick 0 runs as in every level
    expect(tick(c)).toBe(1);
    run(c, 2);
    expect(t.holding).toBe(true);
    expect(t.twist.peek()).toEqual({ step: 'p2-1.fog', kind: 'fog', holding: true });
    expect(t.glove.peek()).toBeNull();
    run(c, seconds(TWIST_HINT_SECONDS) - 5);
    expect(t.glove.peek()).toBeNull();
    run(c, 5);
    expect(t.glove.peek()).toEqual({ aim: { kind: 'tap' }, holding: true, step: 'p2-1.fog' });
    run(c, seconds(30));
    expect(tick(c)).toBe(1);
    expect(t.holding).toBe(true);
    expect(c.hud.seconds.peek()).toBe(0);
  });

  it('any tap ends it - the tap itself does nothing else; the step is remembered; the match runs on', () => {
    const taps: ((c: BattleController) => void)[] = [
      (c) => { c.click({ lane: 2, col: 1 }, null); },
      (c) => { c.click(null, null); },
      (c) => c.select('peashooter'),
      (c) => c.toggleShovel(),
      (c) => c.selectHero(true),
      (c) => c.hotkey('Escape'),
      (c) => c.tapTwist(),
    ];
    for (const tap of taps) {
      const c = lessonController(W2['p2-1']!);
      run(c, 4);
      const selected = c.hud.selected.peek();
      tap(c);
      expect(c.tutorial!.current).toBeNull();
      expect(c.tutorial!.taught.peek()).toEqual(['p2-1.fog']);
      expect(c.tutorial!.twist.peek()).toBeNull();
      expect(c.tutorial!.glove.peek()).toBeNull();
      expect(c.hud.selected.peek()).toBe(selected);
      expect(c.hud.shovel.peek()).toBe(false);
      expect(c.hud.heroSelected.peek()).toBe(false);
      expect(c.hud.denied.peek()).toBe(0);
      run(c, 30);
      expect(c.match.state.units.filter((u) => u.faction === 'plants')).toHaveLength(0);
      expect(tick(c)).toBe(31);
    }
  });

  it('a tap before the hold (the opening tick) does not end it: the pan is seen first', () => {
    const c = lessonController(W2['p2-1']!);
    c.tapTwist();
    expect(c.tutorial!.current?.id).toBe('p2-1.fog');
  });

  it('Pause works during the pan: the menu comes, and the pan (and its hint clock) waits under it', () => {
    const c = lessonController(W2['p2-1']!);
    run(c, 10);
    c.setPaused(true);
    expect(c.hud.paused.peek()).toBe(true);
    run(c, seconds(10));
    expect(c.tutorial!.glove.peek()).toBeNull(); // the hint clock did not run while paused
    c.tapTwist(); // a tap on the menu is no tap on the pan
    expect(c.tutorial!.current?.id).toBe('p2-1.fog');
    c.setPaused(false);
    expect(c.tutorial!.holding).toBe(true);
    c.tapTwist();
    expect(c.tutorial!.current).toBeNull();
  });

  it('while it holds, no tile is lit for the picked card', () => {
    const c = lessonController(W2['p2-1']!);
    run(c, 3);
    c.placeTiles();
    expect([...c.placeable].every((v) => v === 0)).toBe(true);
    c.tapTwist();
    c.placeTiles();
    expect([...c.placeable].some((v) => v === 1)).toBe(true);
  });

  it('shows once per player: a save that has it skips it; HELP (replay) shows it again', () => {
    const save = { ...w2Save('plants'), teached: ['p2-1.fog'] };
    expect(stepsToTeach(W2['p2-1']!.teaches, save)).toEqual([]);
    expect(lessonController(W2['p2-1']!, 3, save).tutorial).toBeNull();
    const again = lessonController(W2['p2-1']!, 3, save, true);
    expect(again.tutorial?.current?.id).toBe('p2-1.fog');
    run(again, 3);
    expect(again.tutorial!.twist.peek()?.kind).toBe('fog');
  });

  it('a twist step on a lawn without that twist is left out (nothing held)', () => {
    const plain = { ...W2['p2-1']!, twist: undefined };
    const c = lessonController(plain);
    expect(c.tutorial).not.toBeNull();
    expect(c.tutorial!.current).toBeNull();
    run(c, 10);
    expect(tick(c)).toBe(10);
  });

  it('the pan changes nothing in the match: held, tapped, played on - the same state as never shown', () => {
    const shown = lessonController(W2['p2-1']!, 11);
    run(shown, 1);
    run(shown, seconds(5)); // held
    shown.tapTwist();
    const plain = lessonController(W2['p2-1']!, 11, { ...w2Save('plants'), teached: ['p2-1.fog'] });
    run(plain, 1);
    run(shown, seconds(40));
    run(plain, seconds(40));
    expect(tick(shown)).toBe(tick(plain));
    expect(hashState(shown.match.state)).toBe(hashState(plain.match.state));
  });
});

describe('z2-1: the ice pan', () => {
  it('shows the ice, holds, ends on a tap', () => {
    const c = lessonController(W2['z2-1']!);
    run(c, 3);
    expect(c.tutorial!.twist.peek()).toEqual({ step: 'z2-1.ice', kind: 'ice', holding: true });
    expect(tick(c)).toBe(1);
    c.click({ lane: 2, col: 9 }, null);
    expect(c.tutorial!.current).toBeNull();
    expect(c.match.state.units.filter((u) => u.faction === 'zombies')).toHaveLength(0);
    run(c, 3);
    expect(tick(c)).toBe(4);
  });
});

describe('the new-card glove lessons (card, then tile, as p1-2)', () => {
  for (const id of ['p2-4', 'p2-7', 'z2-4', 'z2-7']) {
    it(`${id}: the card, then its tile; the new unit stands there`, () => {
      const def = W2[id]!;
      const c = lessonController(def);
      const [cardStep, tileStep] = def.teaches!;
      if (cardStep?.show !== 'card' || tileStep?.show !== 'tile') throw new Error('card then tile');
      // Waits (nothing held) until the card is paid for, then holds on it.
      for (let i = 0; i < seconds(60) && !c.tutorial!.holding; i++) {
        expect(c.tutorial!.glove.peek()?.holding ?? false).toBe(false);
        c.step();
      }
      expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'card', card: cardStep.card }, holding: true, step: cardStep.id });
      c.select(cardStep.card);
      expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'tile', lane: tileStep.lane }, step: tileStep.id });
      const aim = c.tutorial!.glove.peek()!.aim;
      if (aim.kind !== 'tile') throw new Error('tile');
      expect(c.click({ lane: aim.lane, col: aim.col }, null)).toBeNull();
      c.step();
      expect(c.match.state.units.some((u) => u.key === cardStep.card && u.lane === tileStep.lane)).toBe(true);
      expect(c.tutorial!.current).toBeNull();
      expect(c.tutorial!.taught.peek()).toEqual([cardStep.id, tileStep.id]);
    });
  }

  it('a new-card lesson whose card the player does not hold is left out', () => {
    const c = lessonController(W2['p2-4']!, 3, { ...w2Save('plants'), plants: { ...w2Save('plants').plants, unlocked: ['potatoMine', 'kernelPult'] } });
    expect(c.tutorial).not.toBeNull();
    expect(c.tutorial!.current).toBeNull();
  });
});

// Worlds step 3, Task 3: the rocks pan (plan Rulings 7-8) and the world-3 lessons.
describe('twistShown with rocks (Ruling 7)', () => {
  const rocky = { ...NO_TWIST, rocks: [12, 21] };
  it('a lawn whose only twist is rocks shows rocks, whatever the step is called', () => {
    expect(twistShown(rocky, 'p3-1.rocks')).toBe('rocks');
    expect(twistShown(rocky, 'p3-1.twist')).toBe('rocks');
  });
  it('fog and ice keep their precedence; the id picks among several; no twist at all shows nothing', () => {
    expect(twistShown({ ...rocky, fog: 5 }, 'x.twist')).toBe('fog');
    expect(twistShown({ ...rocky, ice: { lanes: [1], speed: 1.6 } }, 'x.twist')).toBe('ice');
    expect(twistShown({ ...rocky, fog: 5 }, 'x.rocks')).toBe('rocks');
    expect(twistShown({ ...rocky, fog: 5 }, 'x.fog')).toBe('fog');
    expect(twistShown(NO_TWIST, 'x.rocks')).toBeNull();
    expect(twistShown({ ...NO_TWIST, fog: 7 }, 'p2-1.fog')).toBe('fog');
    expect(twistShown({ ...NO_TWIST, ice: { lanes: [2], speed: 1.6 } }, 'z2-1.ice')).toBe('ice');
  });
});

describe('the world-3 lessons in TEACHES (content design §3)', () => {
  it('the rocks pans, and each new card points at its card, then its tile', () => {
    expect(TEACHES['p3-1']).toEqual([{ id: 'p3-1.rocks', show: 'twist', until: 'tapped' }]);
    expect(TEACHES['z3-1']).toEqual([{ id: 'z3-1.rocks', show: 'twist', until: 'tapped' }]);
    const lesson = (id: string) => TEACHES[id]!.map((s) => (s.show === 'tile' ? `${s.show} ${s.card} ${s.lane},${s.col}${s.after ? ` after ${s.after}` : ''}` : s.show === 'card' ? `card ${s.card}` : s.show));
    expect(lesson('p3-4')).toEqual(['card torchwood', 'tile torchwood 2,2']);
    expect(lesson('p3-7')).toEqual(['card cherryBomber', 'tile cherryBomber 2,4 after foe']);
    expect(lesson('z3-4')).toEqual(['card necromancer', 'tile necromancer 2,9']);
    expect(lesson('z3-7')).toEqual(['card tridentZombie', 'tile tridentZombie 1,9']);
    expect(TEACHES['p3-4']!.map((s) => s.id)).toEqual(['p3-4.torch-card', 'p3-4.torch-tile']);
    expect(TEACHES['p3-7']!.map((s) => s.id)).toEqual(['p3-7.cherry-card', 'p3-7.cherry-tile']);
    expect(TEACHES['z3-4']!.map((s) => s.id)).toEqual(['z3-4.necro-card', 'z3-4.necro-lane']);
    expect(TEACHES['z3-7']!.map((s) => s.id)).toEqual(['z3-7.trident-card', 'z3-7.trident-lane']);
    // The unlock levels teach nothing (the result's turntable shows the new unit).
    for (const id of ['p3-3', 'p3-6', 'z3-3', 'z3-6']) expect(TEACHES[id], id).toBeUndefined();
  });

  it('no glove tile is a rock (the stand-ins\' rocks, checked with match.check)', () => {
    for (const id of ['p3-4', 'p3-7', 'z3-4', 'z3-7']) {
      const def = W3[id]!;
      const c = w3Controller(def);
      const tile = def.teaches!.find((s) => s.show === 'tile');
      if (tile?.show !== 'tile') throw new Error('a tile step');
      const side = def.side;
      expect(c.match.check({ type: 'place', faction: side, unit: tile.card, lane: tile.lane, col: tile.col }), id).toBeNull();
    }
  });
});

describe.each([['p3-1', 'plants'], ['z3-1', 'zombies']] as const)('%s: the rocks pan', (id, side) => {
  const def = W3[id]!;

  it('holds the match from its first tick with no glove; the twist shows (rocks); 3 s on the glove says "tap"; Pause waits', () => {
    const c = w3Controller(def);
    const t = c.tutorial!;
    expect(t.current?.id).toBe(`${id}.rocks`);
    c.step();
    run(c, 2);
    expect(t.holding).toBe(true);
    expect(t.twist.peek()).toEqual({ step: `${id}.rocks`, kind: 'rocks', holding: true });
    expect(t.glove.peek()).toBeNull();
    run(c, seconds(TWIST_HINT_SECONDS) - 5);
    expect(t.glove.peek()).toBeNull();
    run(c, 5);
    expect(t.glove.peek()).toEqual({ aim: { kind: 'tap' }, holding: true, step: `${id}.rocks` });
    run(c, seconds(30));
    expect(tick(c)).toBe(1);
    c.setPaused(true);
    run(c, seconds(5));
    c.tapTwist(); // a tap on the menu is no tap on the pan
    expect(t.current?.id).toBe(`${id}.rocks`);
    c.setPaused(false);
    expect(t.holding).toBe(true);
  });

  it('any tap ends it - the tap itself does nothing else; the match runs on', () => {
    const taps: ((c: BattleController) => void)[] = [
      (c) => { c.click({ lane: 0, col: 3 }, null); }, // on a rock
      (c) => { c.click({ lane: 2, col: side === 'plants' ? 1 : 9 }, null); },
      (c) => { c.click(null, null); },
      (c) => c.select(side === 'plants' ? 'peashooter' : 'brainEater'),
      (c) => c.tapTwist(),
    ];
    for (const tap of taps) {
      const c = w3Controller(def);
      run(c, 4);
      tap(c);
      expect(c.tutorial!.current).toBeNull();
      expect(c.tutorial!.taught.peek()).toEqual([`${id}.rocks`]);
      expect(c.tutorial!.twist.peek()).toBeNull();
      expect(c.hud.denied.peek()).toBe(0);
      run(c, 30);
      expect(c.match.state.units.filter((u) => u.faction === side)).toHaveLength(0);
      expect(tick(c)).toBe(31);
    }
  });

  it('afterwards a tap on a rock buzzes, shakes and places nothing', () => {
    const c = w3Controller(def);
    run(c, 4);
    c.tapTwist();
    const card = side === 'plants' ? 'peashooter' : 'brainEater';
    c.select(card);
    if (side === 'zombies') return; // zombies choose a lane, not a tile: nothing of theirs sits on a rock
    expect(c.click({ lane: 0, col: 3 }, null)).toBe('rock');
    expect(c.hud.denied.peek()).toBe(1);
    run(c, 3);
    expect(c.match.state.units.filter((u) => u.faction === 'plants')).toHaveLength(0);
  });

  it('shows once per player; HELP (replay) shows it again', () => {
    const save = { ...w3Save(side), teached: [`${id}.rocks`] };
    expect(w3Controller(def, 3, save).tutorial).toBeNull();
    const again = w3Controller(def, 3, save, true);
    run(again, 3);
    expect(again.tutorial!.twist.peek()?.kind).toBe('rocks');
  });
});

describe('the world-3 glove lessons (card, then tile, as p1-2)', () => {
  for (const id of ['p3-4', 'z3-4', 'z3-7']) {
    it(`${id}: the card, then its tile; the new unit stands there`, () => {
      const def = W3[id]!;
      const c = w3Controller(def);
      const [cardStep, tileStep] = def.teaches!;
      if (cardStep?.show !== 'card' || tileStep?.show !== 'tile') throw new Error('card then tile');
      for (let i = 0; i < seconds(60) && !c.tutorial!.holding; i++) c.step();
      expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'card', card: cardStep.card }, holding: true, step: cardStep.id });
      c.select(cardStep.card);
      const aim = c.tutorial!.glove.peek()!.aim;
      if (aim.kind !== 'tile') throw new Error('tile');
      expect(aim.lane).toBe(tileStep.lane);
      expect(c.click({ lane: aim.lane, col: aim.col }, null)).toBeNull();
      c.step();
      expect(c.match.state.units.some((u) => u.key === cardStep.card && u.lane === tileStep.lane)).toBe(true);
      expect(c.tutorial!.taught.peek()).toEqual([cardStep.id, tileStep.id]);
    });
  }
});

// ---- Worlds step 4, Task 3: the ice pan for the plants, the fog pan for the zombies, two glove lessons ----

describe('the world-4 lessons in TEACHES (content design §3)', () => {
  it('p4-1 and z4-1 show their twist and nothing else; p4-4 and z4-4 are card then tile', () => {
    expect(TEACHES['p4-1']).toEqual([{ id: 'p4-1.ice', show: 'twist', until: 'tapped' }]);
    expect(TEACHES['z4-1']).toEqual([{ id: 'z4-1.fog', show: 'twist', until: 'tapped' }]);
    expect(TEACHES['p4-4']).toEqual([
      { id: 'p4-4.squash-card', show: 'card', card: 'pumpkinSquash', until: 'selected' },
      { id: 'p4-4.squash-tile', show: 'tile', card: 'pumpkinSquash', lane: 1, col: 3, until: 'placed', after: 'foe' },
    ]);
    expect(TEACHES['z4-4']).toEqual([
      { id: 'z4-4.rot-card', show: 'card', card: 'brainRot', until: 'selected' },
      { id: 'z4-4.rot-lane', show: 'tile', card: 'brainRot', lane: 2, col: 9, until: 'placed' },
    ]);
    // The unlock levels teach nothing (the result's turntable shows the new unit).
    for (const id of ['p4-3', 'p4-6', 'z4-3', 'z4-6']) expect(TEACHES[id], id).toBeUndefined();
  });

  it('the glove tiles are checked with match.check: the Squash on its iced lane, Brain Rot down its lane', () => {
    for (const id of ['p4-4', 'z4-4']) {
      const def = W4[id]!;
      const c = w4Controller(def);
      const tile = def.teaches!.find((s) => s.show === 'tile');
      if (tile?.show !== 'tile') throw new Error('a tile step');
      expect(c.match.check({ type: 'place', faction: def.side, unit: tile.card, lane: tile.lane, col: tile.col }), id).toBeNull();
    }
    expect(W4['p4-4']!.twist!.iceLanes).toContain(1);
  });
});

describe.each([
  ['p4-1', 'plants', 'ice', 'peashooter'],
  ['z4-1', 'zombies', 'fog', 'brainEater'],
] as const)('%s: the %s pan', (id, side, kind, card) => {
  const def = W4[id]!;
  const step = `${id}.${kind}`;

  it(`the lawn shows ${kind}`, () => {
    expect(twistShown(prepareLawn(def), step)).toBe(kind);
  });

  it(`holds the match from its first tick with no glove; the twist shows (${kind}); 3 s on the glove says "tap"; Pause waits`, () => {
    const c = w4Controller(def);
    const t = c.tutorial!;
    expect(t.current?.id).toBe(step);
    c.step();
    run(c, 2);
    expect(t.holding).toBe(true);
    expect(t.twist.peek()).toEqual({ step, kind, holding: true });
    expect(t.glove.peek()).toBeNull();
    run(c, seconds(TWIST_HINT_SECONDS) - 5);
    expect(t.glove.peek()).toBeNull();
    run(c, 5);
    expect(t.glove.peek()).toEqual({ aim: { kind: 'tap' }, holding: true, step });
    run(c, seconds(30));
    expect(tick(c)).toBe(1);
    c.setPaused(true);
    run(c, seconds(5));
    c.tapTwist(); // a tap on the menu is no tap on the pan
    expect(t.current?.id).toBe(step);
    c.setPaused(false);
    expect(t.holding).toBe(true);
  });

  it('any tap ends it - the tap itself does nothing else; the match runs on', () => {
    const taps: ((c: BattleController) => void)[] = [
      (c) => { c.click({ lane: 0, col: 3 }, null); },
      (c) => { c.click({ lane: 2, col: side === 'plants' ? 1 : 9 }, null); },
      (c) => { c.click(null, null); },
      (c) => c.select(card),
      (c) => c.select(card), // zombies: a re-tap of a selected card is a tap too
      (c) => c.toggleShovel(),
      (c) => c.tapTwist(),
    ];
    for (const tap of taps) {
      const c = w4Controller(def);
      run(c, 4);
      tap(c);
      expect(c.tutorial!.current).toBeNull();
      expect(c.tutorial!.taught.peek()).toEqual([step]);
      expect(c.tutorial!.twist.peek()).toBeNull();
      expect(c.hud.denied.peek()).toBe(0);
      run(c, 30);
      expect(c.match.state.units.filter((u) => u.faction === side)).toHaveLength(0);
      expect(tick(c)).toBe(31);
    }
  });

  it('a tap on the card after it was already selected (a re-tap) still ends the pan on the zombies\' side', () => {
    const c = w4Controller(def);
    run(c, 4);
    c.hud.selected.value = card; // already in hand
    c.select(card);
    expect(c.tutorial!.current).toBeNull();
    expect(c.hud.selected.peek()).toBe(card);
  });

  it('shows once per player; HELP (replay) shows it again', () => {
    const save = { ...w4Save(side), teached: [step] };
    expect(w4Controller(def, 3, save).tutorial).toBeNull();
    const again = w4Controller(def, 3, save, true);
    run(again, 3);
    expect(again.tutorial!.twist.peek()?.kind).toBe(kind);
  });
});

describe('the world-4 glove lessons (card, then tile)', () => {
  for (const id of ['z4-4']) {
    it(`${id}: the card, then its lane; the new unit stands there`, () => {
      const def = W4[id]!;
      const c = w4Controller(def);
      const [cardStep, tileStep] = def.teaches!;
      if (cardStep?.show !== 'card' || tileStep?.show !== 'tile') throw new Error('card then tile');
      for (let i = 0; i < seconds(60) && !c.tutorial!.holding; i++) c.step();
      expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'card', card: cardStep.card }, holding: true, step: cardStep.id });
      c.select(cardStep.card);
      const aim = c.tutorial!.glove.peek()!.aim;
      if (aim.kind !== 'tile') throw new Error('tile');
      expect(aim.lane).toBe(tileStep.lane);
      expect(c.click({ lane: aim.lane, col: aim.col }, null)).toBeNull();
      c.step();
      expect(c.tutorial!.taught.peek()).toEqual([cardStep.id, tileStep.id]);
    });

    it(`${id}: a re-tap of the selected card keeps it selected, still advances the lesson, and the lane then sends`, () => {
      const def = W4[id]!;
      const c = w4Controller(def);
      const [cardStep, tileStep] = def.teaches!;
      if (cardStep?.show !== 'card' || tileStep?.show !== 'tile') throw new Error('card then tile');
      c.step();
      // Toby picked Brain Rot before it was usable (no energy for it): nothing held, the pick stays.
      c.match.state.players.zombies.energy = 0;
      c.hud.selected.value = cardStep.card;
      run(c, 3);
      expect(c.tutorial!.current?.id).toBe(cardStep.id);
      c.match.state.players.zombies.energy = 500;
      run(c, 3);
      expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'card', card: cardStep.card }, holding: true });
      c.select(cardStep.card); // the re-tap
      expect(c.hud.selected.peek()).toBe(cardStep.card);
      expect(c.tutorial!.current?.id).toBe(tileStep.id);
      expect(c.tutorial!.glove.peek()?.aim).toMatchObject({ kind: 'tile', lane: tileStep.lane });
      expect(c.click({ lane: tileStep.lane, col: tileStep.col }, null)).toBeNull();
      c.step();
      expect(c.tutorial!.current).toBeNull();
      expect(c.tutorial!.taught.peek()).toEqual([cardStep.id, tileStep.id]);
    });
  }

  it('p4-4: the Squash card is picked first, then the tile steps wait for a foe (tutorial.test.ts has the wait)', () => {
    const def = W4['p4-4']!;
    const c = w4Controller(def);
    for (let i = 0; i < seconds(60) && !c.tutorial!.holding; i++) c.step();
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'card', card: 'pumpkinSquash' }, holding: true, step: 'p4-4.squash-card' });
    c.select('pumpkinSquash');
    expect(c.tutorial!.current?.id).toBe('p4-4.squash-tile');
  });
});

/** The lawn config a level plays on (its twist, as the match builds it). */
function prepareLawn(def: LevelDef): LawnConfig {
  return w4Controller(def).match.state.config.lawn;
}

// Worlds step 5, Task 3 (plan Ruling 7): the lava pan on stand-in levels (`world5Lessons.ts`).
describe('p5-1 in TEACHES: the Citadel lesson', () => {
  it('is one twist step, tapped away; the real z5-1 has no row and no twist (the zombies\' Backyard has no lava of its own)', () => {
    expect(TEACHES['p5-1']).toEqual([{ id: 'p5-1.lava', show: 'twist', until: 'tapped' }]);
    expect(TEACHES['z5-1']).toBeUndefined();
    const real = levelById('z5-1')!;
    expect(real.twist).toBeUndefined();
    expect(real.teaches).toBeNull();
    expect(w5Controller(real).tutorial).toBeNull();
    expect(w5Controller(real).match.state.config.lawn.lava?.tiles ?? []).toHaveLength(0);
  });

  it('twistShown picks lava on a lava lawn by the step id, and by default after fog, ice and rocks', () => {
    const lava = w5Controller(W5['p5-1']!).match.state.config.lawn;
    expect(twistShown(lava, 'p5-1.lava')).toBe('lava');
    expect(twistShown(lava, 'anything')).toBe('lava');
    expect(twistShown(NO_TWIST, 'p5-1.lava')).toBeNull();
    expect(twistShown({ ...lava, lava: { ...lava.lava!, tiles: [] } }, 'p5-1.lava')).toBeNull();
    const rocks = { ...lava, rocks: [3] };
    expect(twistShown(rocks, 'x.rocks')).toBe('rocks');
    expect(twistShown(rocks, 'x.lava')).toBe('lava');
    expect(twistShown(rocks, 'x')).toBe('rocks');
    expect(twistShown({ ...lava, fog: 5 }, 'x')).toBe('fog');
    expect(twistShown({ ...lava, ice: { lanes: [1], speed: 1.6 } }, 'x')).toBe('ice');
  });

  it('the fog, ice and rocks steps still pick their own twists on a lava lawn too', () => {
    const lava = w5Controller(W5['p5-1']!).match.state.config.lawn;
    const all = { ...lava, fog: 5, rocks: [3], ice: { lanes: [1], speed: 1.6 } };
    expect(twistShown(all, 'a.fog')).toBe('fog');
    expect(twistShown(all, 'a.ice')).toBe('ice');
    expect(twistShown(all, 'a.rocks')).toBe('rocks');
    expect(twistShown(all, 'a.lava')).toBe('lava');
  });
});

describe.each([
  ['p5-1', 'plants', 'peashooter'],
] as const)('%s: the %s lava pan', (id, side, card) => {
  const def = W5[id]!;
  const step = `${id}.lava`;

  it('holds the match from its first tick with no glove; the lava twist shows; 3 s on the glove says "tap"; Pause waits', () => {
    const c = w5Controller(def);
    const t = c.tutorial!;
    expect(t.current?.id).toBe(step);
    c.step();
    run(c, 2);
    expect(t.holding).toBe(true);
    expect(t.twist.peek()).toEqual({ step, kind: 'lava', holding: true });
    expect(t.glove.peek()).toBeNull();
    run(c, seconds(TWIST_HINT_SECONDS) - 5);
    expect(t.glove.peek()).toBeNull();
    run(c, 5);
    expect(t.glove.peek()).toEqual({ aim: { kind: 'tap' }, holding: true, step });
    run(c, seconds(30));
    expect(tick(c)).toBe(1);
    c.setPaused(true);
    run(c, seconds(5));
    c.tapTwist(); // a tap on the menu is no tap on the pan
    expect(t.current?.id).toBe(step);
    c.setPaused(false);
    expect(t.holding).toBe(true);
  });

  it('any tap ends it - the tap itself does nothing else; the match runs on', () => {
    const taps: ((c: BattleController) => void)[] = [
      (c) => { c.click({ lane: 0, col: 3 }, null); },
      (c) => { c.click({ lane: 2, col: side === 'plants' ? 1 : 9 }, null); },
      (c) => { c.click(null, null); },
      (c) => c.select(card),
      (c) => c.toggleShovel(),
      (c) => c.tapTwist(),
    ];
    for (const tap of taps) {
      const c = w5Controller(def);
      run(c, 4);
      tap(c);
      expect(c.tutorial!.current).toBeNull();
      expect(c.tutorial!.taught.peek()).toEqual([step]);
      expect(c.tutorial!.twist.peek()).toBeNull();
      expect(c.hud.denied.peek()).toBe(0);
      run(c, 30);
      expect(c.match.state.units.filter((u) => u.faction === side)).toHaveLength(0);
      expect(tick(c)).toBe(31);
    }
  });

  it('shows once per player; HELP (replay) shows it again', () => {
    const save = { ...w5Save(side), teached: [step] };
    expect(w5Controller(def, 3, save).tutorial).toBeNull();
    const again = w5Controller(def, 3, save, true);
    run(again, 3);
    expect(again.tutorial!.twist.peek()?.kind).toBe('lava');
  });
});

describe('the hot-tile mark and placing on lava (Review Focus 2)', () => {
  const lit = (c: BattleController): number[] => {
    c.placeTiles();
    const out: number[] = [];
    for (let i = 0; i < c.placeable.length; i++) if (c.placeable[i] === 1) out.push(i);
    return out;
  };
  const afterPan = (def: LevelDef): BattleController => {
    const c = w5Controller(def);
    run(c, 3);
    c.tapTwist();
    c.match.state.players[def.side].energy = 1000;
    return c;
  };
  const lavaTiles = W5['p5-1']!.twist!.lavaTiles!;

  it('plants: a held plant card lights every lava tile of a plant column (the place mark the lawn draws hot); the pan shows none', () => {
    const c = w5Controller(W5['p5-1']!);
    run(c, 3);
    c.match.state.players.plants.energy = 1000;
    expect(lit(c)).toEqual([]); // the pan holds: nothing is lit
    c.tapTwist();
    c.select('peashooter');
    const now = lit(c);
    for (const t of lavaTiles) if (t % COLS < 8) expect(now, String(t)).toContain(t);
  });

  it('the marks clear on release and on Pause', () => {
    const c = afterPan(W5['p5-1']!);
    c.select('peashooter');
    expect(lit(c).length).toBeGreaterThan(0);
    c.select(null);
    expect(lit(c)).toEqual([]);
    c.select('peashooter');
    expect(lit(c).length).toBeGreaterThan(0);
    c.setPaused(true);
    expect(lit(c)).toEqual([]);
    c.setPaused(false);
    expect(lit(c).length).toBeGreaterThan(0);
  });

  it('a plant placed on lava is accepted (and it burns); a rock is still refused', () => {
    const def: LevelDef = { ...W5['p5-1']!, twist: { lavaTiles, rocks: [0 * 8 + 5] } };
    const c = afterPan(def);
    const lane = Math.floor(lavaTiles[0]! / COLS);
    const col = lavaTiles[0]! % COLS;
    expect(c.match.check({ type: 'place', faction: 'plants', unit: 'peashooter', lane, col })).toBeNull();
    expect(c.match.check({ type: 'place', faction: 'plants', unit: 'peashooter', lane: 0, col: 5 })).toBe('rock');
    c.select('peashooter');
    const now = lit(c);
    expect(now).toContain(lavaTiles[0]!);
    expect(now).not.toContain(0 * COLS + 5);
    expect(c.click({ lane, col }, null)).toBeNull();
    run(c, 3);
    expect(c.match.state.units.some((u) => u.faction === 'plants' && u.lane === lane)).toBe(true);
  });
});
