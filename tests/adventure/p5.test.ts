import { describe, expect, it } from 'vitest';
import { levelConfig } from '../../src/adventure/campaign';
import { LEVELS, levelById, levelsFor } from '../../src/adventure/levels';
import { P5 } from '../../src/adventure/levels/p5';
import { playIdle, standInSave } from '../../src/ai/levelChecks';
import { createLevelStandIn } from '../../src/ai/levelStandIns';
import { BALANCE, seconds } from '../../src/data/balance';
import { ALL_CARDS, factionOf } from '../../src/data/units';
import { newSave } from '../../src/progress/save';
import { Match } from '../../src/sim/match';
import { checkLevel } from '../../src/sim/script';
import { twistShown } from '../../src/app/tutorial';
import { W5, w5Controller } from '../app/world5Lessons';
import { COLS } from '../../src/sim/types';

/**
 * The Dark Citadel (worlds-5 plan Task 6, content design §1 Step 5): kind, lava tiles, the cards dealt
 * (all ten plant cards; the conveyor its belt P W K Mg T Av), and the Zombie King's lane. The tuned
 * numbers (waves, clocks, bases, incomes) are not pinned here: `tools/levels.ts --world 5` measures them.
 */
const T = (tiles: [number, number][]): number[] => tiles.map(([lane, col]) => lane * COLS + col);
const FIVE: [number, number][] = [[0, 5], [1, 6], [2, 5], [3, 6], [4, 5]];
const FOUR: [number, number][] = [...FIVE, [1, 1], [3, 1], [2, 7]];
const TABLE = [
  { kind: 'survive', lava: T([[1, 5], [2, 6], [3, 5]]) },
  { kind: 'battle', lava: T(FIVE) },
  { kind: 'conveyor', lava: T([...FIVE, [2, 2]]) },
  { kind: 'battle', lava: T(FOUR) },
  { kind: 'survive', lava: T(FOUR) },
  { kind: 'battle', lava: T(FOUR) },
  { kind: 'survive', lava: T([...FOUR, [0, 3], [4, 3]]) },
  { kind: 'boss', lava: T([[2, 4], [2, 5], [0, 6], [4, 6], [1, 3], [3, 3]]) },
] as const;

describe('the Dark Citadel (p5-1 … p5-8)', () => {
  const levels = levelsFor('plants', 5);

  it('has p5-1 … p5-8 in order, all plants in world 5', () => {
    expect(levels.map((l) => l.id)).toEqual(Array.from({ length: 8 }, (_, i) => `p5-${i + 1}`));
    expect(P5.every((l) => l.world === 5 && l.side === 'plants')).toBe(true);
  });

  it('follows the table: kinds, lava, cards, no unlocks, spells everywhere', () => {
    levels.forEach((l, i) => {
      const row = TABLE[i]!;
      expect(l.kind, l.id).toBe(row.kind);
      expect([...(l.twist?.lavaTiles ?? [])].sort((a, b) => a - b), l.id).toEqual([...row.lava].sort((a, b) => a - b));
      expect(Object.keys(l.twist ?? {}), l.id).toEqual(['lavaTiles']);
      if (l.kind === 'conveyor') {
        expect(l.cards, l.id).toEqual(l.belt?.cards);
        expect(l.cards, l.id).toEqual(['peashooter', 'walnutBomb', 'kernelPult', 'mangoPult', 'torchwood', 'avocadoBunker']);
      } else {
        expect(l.cards, l.id).toEqual(ALL_CARDS.plants.slice(0, 10));
      }
      expect(l.unlocks, l.id).toBeNull();
      expect(l.spells, l.id).toBe(true);
      expect(l.boss !== null, l.id).toBe(l.kind === 'boss');
      for (const s of l.waves) expect(factionOf(s.unit), `${l.id} ${s.unit}`).toBe('zombies');
    });
  });

  it('base health: a battle sets the zombie base, the others the plants\'; p5-8 starts on 700 energy', () => {
    for (const l of levels) {
      const side = l.kind === 'battle' ? 'zombies' as const : 'plants' as const;
      expect(Number.isInteger(l.baseHp?.[side]) && l.baseHp![side]! >= 1, `${l.id} ${side}`).toBe(true);
      if (l.kind !== 'battle') expect(l.baseHp?.zombies, `${l.id} zombies`).toBeUndefined();
    }
    expect(levels.map((l) => l.startEnergy)).toEqual([null, null, null, null, null, null, null, 700]);
    expect(levels.every((l) => l.prepared.length === 0)).toBe(true);
  });

  it('p5-1 carries the lava lesson; no level of world 5 carries a glove tile on lava', () => {
    expect(levelById('p5-1')!.teaches).toEqual([{ id: 'p5-1.lava', show: 'twist', until: 'tapped' }]);
    for (const l of LEVELS.filter((x) => x.world === 5 && x.side === 'plants')) {
      for (const s of l.teaches ?? []) {
        if (s.show === 'tile') expect(l.twist?.lavaTiles ?? [], `${l.id} ${s.id}`).not.toContain(s.lane * COLS + s.col);
        if (s.show === 'belt-tile') expect(l.twist?.lavaTiles ?? [], `${l.id} ${s.id}`).not.toContain(s.lane * COLS + s.col);
      }
    }
  });

  it('p5-8: the King stands in lane 2 and that lane has lava at columns 4 and 5; Brain Eaters come down the outer lanes', () => {
    const l = levels[7]!;
    expect(l.boss).toEqual({ key: 'zombieKing', lane: 2 });
    expect(l.twist?.lavaTiles).toEqual(expect.arrayContaining([2 * COLS + 4, 2 * COLS + 5]));
    expect(new Set(l.waves.map((s) => s.lane))).toEqual(new Set([0, 4]));
    expect(l.waves.every((s) => s.unit === 'brainEater')).toBe(true);
    const c = levelConfig(l, standInSave('average', l), 1);
    expect(c.boss).toMatchObject({ key: 'zombieKing', lane: 2 });
    expect(c.lawn?.lava?.tiles).toEqual(expect.arrayContaining([2 * COLS + 4, 2 * COLS + 5]));
  });

  it('every level passes checkLevel for a fresh player, the one who reaches it, and one holding every card', () => {
    for (const l of levels) {
      const fresh = newSave('p01', 'Kid', 'peashooter', 0);
      const all = { ...fresh, plants: { ...fresh.plants, unlocked: [...ALL_CARDS.plants] } };
      for (const save of [fresh, standInSave('average', l), all]) {
        const c = levelConfig(l, save, 3);
        expect(() => checkLevel(c, BALANCE), l.id).not.toThrow();
        expect(() => new Match(c), l.id).not.toThrow();
      }
      expect(levelConfig(l, standInSave('beginner', l), 3).cards.plants, l.id).toEqual(l.cards);
    }
  });

  it('the hold-outs have no computer and an unhittable zombie base; battles and the boss a hittable one', () => {
    for (const l of levels) {
      const holdOut = l.kind === 'survive' || l.kind === 'conveyor';
      if (holdOut) expect(l.opponent, l.id).toBeNull();
      expect(levelConfig(l, standInSave('average', l), 1).invulnerableBase, l.id).toBe(holdOut ? 'zombies' : null);
    }
  });
});

// The lava lesson on the real p5-1 (the stand-in in `world5Lessons.ts` stays for z5-1 and the lesson-machinery
// tests): the pan shows lava, holds the match, and the stand-in agrees with the real level's lesson and lava.
describe('p5-1 teaches the lava through the real level', () => {
  const real = levelById('p5-1')!;

  it('the pan shows lava on the real lawn and holds the match until a tap', () => {
    const c = w5Controller(real);
    expect(twistShown(c.match.state.config.lawn, 'p5-1.lava')).toBe('lava');
    for (let i = 0; i < seconds(2); i++) c.step();
    expect(c.tutorial!.holding).toBe(true);
    expect(c.tutorial!.twist.peek()).toEqual({ step: 'p5-1.lava', kind: 'lava', holding: true });
  });

  it('the stand-in\'s lesson is the real level\'s, and the real level\'s lava is not on a rock', () => {
    expect(W5['p5-1']!.teaches).toEqual(real.teaches);
    expect(real.twist?.rocks).toBeUndefined();
  });
});

// Task 4's carry: the Zombie King's recipe (Walnut Bomb 3, Mango-pult 1, Kernel-pult 2) on the real,
// ten-card p5-8 hand. The Walnut Bomb wall and the Mango-pult always stand in lane 2. On the lean hand the
// Kernel-pult took column 2; on the full hand the expert's ordinary play puts a Potato Mine there first and
// `recipeStep` skips a tile another plant holds, so column 2 is held by some plant instead (the recipe is
// unchanged: the expert wins 95.5-97% of p5-8 with it, seeds 1, 1001, 2001).
describe('the expert on the real p5-8', () => {
  it.each([1, 2, 3, 4, 5, 6])('plants the King\'s wall and Mango-pult in lane 2 (seed %i)', (seed) => {
    const def = levelById('p5-8')!;
    const m = new Match(levelConfig(def, standInSave('expert', def, LEVELS), seed));
    const bot = createLevelStandIn('expert', def.side, seed);
    const lane2: string[] = [];
    for (let i = 0; i < seconds(120) && m.state.winner === null; i++) {
      const cmds = bot.think(m);
      for (const c of cmds) if (c.type === 'place' && c.lane === 2) lane2.push(`${c.unit}@${c.col}`);
      m.step(cmds);
    }
    for (const r of ['walnutBomb@3', 'mangoPult@1']) expect(lane2, r).toContain(r);
    expect(lane2.some((p) => p.endsWith('@2')), 'column 2 of the King\'s lane is planted').toBe(true);
  });
});

// A child who does nothing loses every level of the Citadel, with the computer and without it.
describe('an idle player in the Citadel', () => {
  it('loses every level (20 seeds)', () => {
    for (const l of levelsFor('plants', 5)) {
      const results = Array.from({ length: 20 }, (_, k) => playIdle(l, k + 1));
      expect(results.every((r) => r.end !== 'none'), `${l.id} ends`).toBe(true);
      expect(results.filter((r) => r.won).length, l.id).toBe(0);
    }
  }, 240_000);

  it('still loses every level with the opponent removed (10 seeds)', () => {
    for (const l of levelsFor('plants', 5)) {
      const bare = { ...l, opponent: null };
      const results = Array.from({ length: 10 }, (_, k) => playIdle(bare, k + 1));
      expect(results.every((r) => r.end !== 'none'), `${l.id} ends`).toBe(true);
      expect(results.filter((r) => r.won).length, l.id).toBe(0);
    }
  }, 240_000);
});
