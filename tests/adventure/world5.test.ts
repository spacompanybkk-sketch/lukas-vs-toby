import { describe, expect, it } from 'vitest';
import { nextLevel } from '../../src/adventure/campaign';
import { LEVELS, levelsFor } from '../../src/adventure/levels';
import type { LevelDef } from '../../src/adventure/types';
import { BALANCE } from '../../src/data/balance';
import { BOSS_LOOK } from '../../src/data/bossLooks';
import { factionOf } from '../../src/data/units';
import { BOSSES } from '../../src/render/models/roster';
import { BOSS_MODELS } from '../../src/render/models/registry';
import { BOSS_HALF_WIDTH } from '../../src/sim/types';
import { newSave, parseSave } from '../../src/progress/save';
import type { Save } from '../../src/progress/save';
import { SAMPLE_BATTLE } from './sampleLevels';

// Worlds 5 plan, Task 1 (foundation): world 5 joining the campaign without disturbing a save from
// before it, the finale's end of the road, and the new boss keys.

/** A world-5 level for `side`, number `n`: just enough to stand on the map. */
function w5(side: 'plants' | 'zombies', n: number): LevelDef {
  const p = side === 'plants' ? 'p' : 'z';
  return { ...SAMPLE_BATTLE, id: `${p}5-${n}`, side, world: 5, n, teaches: null };
}

const T0 = 1_762_900_000_000;
const SIDES = ['plants', 'zombies'] as const;
const WORLD5: readonly LevelDef[] = SIDES.flatMap((side) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => w5(side, n)));
const WITH_W5: readonly LevelDef[] = [...LEVELS.filter((l) => l.world <= 4), ...WORLD5];

/** A save with every level of `levels` that `won` says yes to won. */
function saveWith(levels: readonly LevelDef[], won: (l: LevelDef) => boolean = () => true): Save {
  const s = newSave('p01', 'Lukas', 'peashooter', T0);
  const stars = (side: 'plants' | 'zombies'): Save['plants']['stars'] =>
    Object.fromEntries(levels.filter((l) => l.side === side && won(l)).map((l) => [l.id, 1 as const]));
  const raw = { ...s, plants: { stars: stars('plants'), unlocked: [] }, zombies: { stars: stars('zombies'), unlocked: [] } };
  const parsed = parseSave(JSON.parse(JSON.stringify(raw)));
  if (parsed === null) throw new Error('the save does not parse');
  return parsed;
}

describe('a save from before world 5', () => {
  it.each(SIDES)('%s: world 5\'s first level is next once worlds 1 to 4 are won', (side) => {
    expect(nextLevel(saveWith(WITH_W5, (l) => l.world <= 4), side, WITH_W5)?.id).toBe(side === 'plants' ? 'p5-1' : 'z5-1');
  });

  it.each(SIDES)('%s: with level 8 of world 4 unwon, world 5 is not next', (side) => {
    const save = saveWith(WITH_W5, (l) => l.world <= 4 && !(l.side === side && l.world === 4 && l.n === 8));
    expect(nextLevel(save, side, WITH_W5)?.id).toBe(side === 'plants' ? 'p4-8' : 'z4-8');
  });

  it.each(SIDES)('%s: with every level won there is no next level', (side) => {
    expect(nextLevel(saveWith(WITH_W5), side, WITH_W5)).toBeNull();
  });

  it('the shipped levels name a world 5 on both sides: the plants\' eight (p5-1..8) and the zombies\' eight (z5-1..8)', () => {
    expect(levelsFor('plants', 5).map((l) => l.id)).toEqual(Array.from({ length: 8 }, (_, i) => `p5-${i + 1}`));
    expect(levelsFor('plants', 5).every((l) => l.world === 5 && l.side === 'plants')).toBe(true);
    expect(levelsFor('zombies', 5).map((l) => l.id)).toEqual(Array.from({ length: 8 }, (_, i) => `z5-${i + 1}`));
    expect(levelsFor('zombies', 5).every((l) => l.world === 5 && l.side === 'zombies')).toBe(true);
  });

  it('with the real p5 on the map, the plants\' finale is p5-8 and nothing is next after it', () => {
    const plants = LEVELS.filter((l) => l.side === 'plants');
    expect(nextLevel(saveWith(plants, (l) => l.id !== 'p5-8'), 'plants', plants)?.id).toBe('p5-8');
    expect(nextLevel(saveWith(plants), 'plants', plants)).toBeNull();
  });

  it('with the real z5 on the map, the zombies\' finale is z5-8 and nothing is next after it', () => {
    const zombies = LEVELS.filter((l) => l.side === 'zombies');
    expect(zombies.at(-1)!.id).toBe('z5-8');
    expect(nextLevel(saveWith(zombies, (l) => l.id !== 'z5-8'), 'zombies', zombies)?.id).toBe('z5-8');
    expect(nextLevel(saveWith(zombies), 'zombies', zombies)).toBeNull();
  });
});

describe('the world-5 bosses', () => {
  it('the King walks one lane and the Sunflower stands as wide as the Oak', () => {
    expect(BOSS_HALF_WIDTH.zombieKing).toBe(0);
    expect(BOSS_HALF_WIDTH.kingSunflower).toBe(1);
  });

  it('fight for their sides', () => {
    expect(factionOf('zombieKing')).toBe('zombies');
    expect(factionOf('kingSunflower')).toBe('plants');
  });

  it('have their rows: three phases and shields at two marks', () => {
    for (const key of ['zombieKing', 'kingSunflower'] as const) {
      const row = BALANCE.bosses[key];
      expect(row.phases).toHaveLength(3);
      const shield = row.patterns.find((p) => p.kind === 'shield');
      expect(shield).toMatchObject({ atHealth: [0.66, 0.33] });
    }
    expect(BALANCE.bosses.zombieKing.hp).toBe(11000); // tuned in Task 6 (p5-8's base then 9000; it ships at 10500 since d67abcf)
    expect(BALANCE.bosses.kingSunflower.hp).toBe(13000);
    expect(BALANCE.bosses.kingSunflower.col).toBe(0);
    expect(BALANCE.bosses.kingSunflower.guardFactor).toBe(0.5);
  });

  it('have a look, a model and a roster entry', () => {
    for (const key of ['zombieKing', 'kingSunflower'] as const) {
      expect(BOSS_LOOK[key]).toBeDefined();
      expect(BOSS_MODELS[key]).toBeDefined();
      expect(BOSSES).toContain(key);
    }
  });
});
