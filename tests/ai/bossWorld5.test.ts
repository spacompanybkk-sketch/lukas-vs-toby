import { describe, expect, it } from 'vitest';
import { levelConfig } from '../../src/adventure/campaign';
import { LEVELS, levelById } from '../../src/adventure/levels';
import type { LevelDef } from '../../src/adventure/types';
import { standInSave } from '../../src/ai/levelChecks';
import { BOSS_ANSWER, createLevelStandIn } from '../../src/ai/levelStandIns';
import type { LevelStandIn } from '../../src/ai/levelStandIns';
import { Match } from '../../src/sim/match';
import { COLS } from '../../src/sim/types';
import type { Command } from '../../src/sim/types';

/**
 * What the stand-ins know about the world-5 bosses (worlds-5 plan Task 4, content design §2, §5): the
 * Zombie King's `recipe` (a Walnut Bomb at column 3, a Mango-pult at 1, a Kernel-pult at 2 of its
 * lane, on the p5-8 layout), and King Sunflower, whom only the expert's strike dodge knows. World 5's
 * levels do not exist yet (Task 6), so the boss levels here are world 1's with the world-5 boss and,
 * for p5-8, the lava the content design lays out.
 */

const P18 = levelById('p1-8')!;
const Z18 = levelById('z1-8')!;
/** p5-8's lava, [lane, col] [2,4] [2,5] [0,6] [4,6] [1,3] [3,3], as lawn tile indices (lane * COLS + col). */
const LAVA = [[2, 4], [2, 5], [0, 6], [4, 6], [1, 3], [3, 3]].map(([lane, col]) => lane! * COLS + col!);
/** p5-8 as the content design lays it out: lava over the King's lane, start energy 700. The hand is the recipe's three cards and a Sunflower, as the world-4 test does. */
const P58: LevelDef = {
  ...P18, id: 'p5-8', world: 5, n: 8, boss: { key: 'zombieKing', lane: 2 },
  cards: ['sunflower', 'walnutBomb', 'mangoPult', 'kernelPult'], startEnergy: 700, twist: { lavaTiles: LAVA },
};
/** The average player's hand has a Peashooter in it (the recipe's lean hand does not). */
const P58_FULL: LevelDef = { ...P58, cards: ['peashooter', 'sunflower', 'walnutBomb', 'potatoMine', 'kernelPult', 'mangoPult'] };
const SUN_LEVEL: LevelDef = { ...Z18, id: 'z5-8', world: 5, n: 8, boss: { key: 'kingSunflower', lane: 2 } };

interface Sent { tick: number; cmd: Command; struck: ReadonlySet<number> }

/** Plays `def` with a stand-in for `secs` seconds; every command it sent, with the lanes a strike was winding up on. */
function play(def: LevelDef, levels: readonly LevelDef[], who: LevelStandIn, seed: number, secs: number, phase2 = false): Sent[] {
  const m = new Match(levelConfig(def, standInSave(who, def, levels), seed));
  const bot = createLevelStandIn(who, def.side, seed);
  const out: Sent[] = [];
  for (let i = 0; i < secs * 30 && m.state.winner === null; i++) {
    const boss = m.state.units.find((u) => u.key === def.boss!.key);
    if (phase2 && boss !== undefined && boss.phase === 0) boss.hp = boss.maxHp * 0.5;
    const struck = new Set((boss?.strikeTiles ?? []).map((t) => Math.floor(t / COLS)));
    const cmds = bot.think(m);
    for (const cmd of cmds) out.push({ tick: m.state.tick, cmd, struck });
    m.step(cmds);
  }
  return out;
}

const placed = (sent: Sent[]) => sent.filter((s): s is Sent & { cmd: Extract<Command, { type: 'place' }> } => s.cmd.type === 'place');

describe('BOSS_ANSWER', () => {
  it('the earlier bosses\' entries are unchanged', () => {
    expect(BOSS_ANSWER.brainTitan).toEqual({ expert: { cards: ['kernelPult'], want: 2 }, average: { cards: ['peashooter'], want: 3 } });
    expect(BOSS_ANSWER.sandPharaoh!.expert.recipe).toEqual([['peashooter', 1], ['torchwood', 3]]);
    expect(BOSS_ANSWER.yeti!.expert.recipe).toEqual([['walnutBomb', 4], ['mangoPult', 2], ['pumpkinSquash', 3]]);
  });

  it('the Zombie King: the expert\'s recipe is a Walnut Bomb at 3, a Mango-pult at 1, a Kernel-pult at 2; the average three Peashooters; the beginner nothing', () => {
    expect(BOSS_ANSWER.zombieKing).toEqual({
      expert: { cards: ['walnutBomb', 'mangoPult', 'kernelPult'], want: 3, recipe: [['walnutBomb', 3], ['mangoPult', 1], ['kernelPult', 2]] },
      average: { cards: ['peashooter'], want: 3 },
    });
  });

  it('King Sunflower (a plant boss) has no entry: only the strike dodge knows it', () => {
    expect(BOSS_ANSWER.kingSunflower).toBeUndefined();
  });
});

describe('against the Zombie King (lane 2, lava at columns 4-5)', () => {
  it.each([1, 2, 3])('the expert plants W at [2,3], Mg at [2,1], K at [2,2], in that order, and nothing on lava (seed %i)', (seed) => {
    const sent = placed(play(P58, [...LEVELS, P58], 'expert', seed, 90));
    const lane2 = sent.filter((s) => s.cmd.lane === 2 && ['walnutBomb', 'mangoPult', 'kernelPult'].includes(s.cmd.unit));
    expect(lane2.length).toBeGreaterThanOrEqual(3);
    expect(lane2.slice(0, 3).map((s) => [s.cmd.unit, s.cmd.col])).toEqual([['walnutBomb', 3], ['mangoPult', 1], ['kernelPult', 2]]);
    const onLava = sent.filter((s) => LAVA.includes(s.cmd.lane * COLS + s.cmd.col));
    expect(onLava, `seed ${seed}`).toEqual([]);
  });

  it('the average player puts Peashooters in its lane', () => {
    for (const seed of [1, 2, 3]) {
      const sent = placed(play(P58_FULL, [...LEVELS, P58_FULL], 'average', seed, 200));
      expect(sent.filter((s) => s.cmd.unit === 'peashooter' && s.cmd.lane === 2).length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('against King Sunflower\'s sunbeam (the strike dodge)', () => {
  const intoStruck = (sent: Sent[]) => sent.filter((s) => (s.cmd.type === 'place' || s.cmd.type === 'belt') && s.struck.has(s.cmd.lane));

  it('the expert never sends a zombie into a lane with a sunbeam winding up; the average player, who has no dodge, does', () => {
    let averageInto = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const sent = play(SUN_LEVEL, LEVELS, 'expert', seed, 120, true);
      expect(intoStruck(sent), `seed ${seed}`).toEqual([]);
      averageInto += intoStruck(play(SUN_LEVEL, LEVELS, 'average', seed, 120, true)).length;
    }
    expect(averageInto, 'the sunbeam\'s lanes are lanes the zombies use').toBeGreaterThan(0);
  });
});

describe('every world 4 boss stand-in result is exactly as before Task 4', () => {
  const HAND = ['peashooter', 'sunflower', 'walnutBomb', 'potatoMine', 'kernelPult', 'mangoPult', 'avocadoBunker', 'torchwood', 'cherryBomber', 'pumpkinSquash'] as const;
  const P48: LevelDef = {
    ...P18, id: 'p4-8', world: 4, n: 8, boss: { key: 'yeti', lane: 2 }, cards: [...HAND],
    startEnergy: 600, twist: { iceLanes: [0, 2, 4] },
  };
  const PUMPKIN_UNLOCK: LevelDef = { ...levelById('p1-3')!, id: 'p4-5', world: 4, n: 5, unlocks: 'pumpkinSquash' };
  const GLOW_LEVEL: LevelDef = { ...Z18, id: 'z4-8', world: 4, n: 8, boss: { key: 'glowcap', lane: 2 } };
  /** Recorded on the base commit (a749140, before this task): winner (p/z) and the tick the fight ended, seeds 1-3. The worlds 1-3 table is in bossWorld4.test.ts. */
  const BEFORE: Record<string, string> = {
    'yeti/beginner/1': 'z3809',
    'yeti/beginner/2': 'z4756',
    'yeti/beginner/3': 'z4803',
    'yeti/average/1': 'z5221',
    'yeti/average/2': 'z5728',
    'yeti/average/3': 'z4437',
    'yeti/expert/1': 'p4889',
    'yeti/expert/2': 'p5251',
    'yeti/expert/3': 'z4717',
    'glowcap/beginner/1': 'z8557',
    'glowcap/beginner/2': 'z7122',
    'glowcap/beginner/3': 'z7434',
    'glowcap/average/1': 'z4408',
    'glowcap/average/2': 'z4362',
    'glowcap/average/3': 'z5418',
    'glowcap/expert/1': 'z4740',
    'glowcap/expert/2': 'z4417',
    'glowcap/expert/3': 'z4769'
  };
  it('the Yeti and Glowcap fights end with the same winner on the same tick', () => {
    const now: Record<string, string> = {};
    for (const [name, def, levels] of [['yeti', P48, [...LEVELS, PUMPKIN_UNLOCK, P48]], ['glowcap', GLOW_LEVEL, LEVELS]] as const) {
      for (const who of ['beginner', 'average', 'expert'] as const) {
        for (const seed of [1, 2, 3]) {
          const m = new Match(levelConfig(def, standInSave(who, def, levels), seed));
          const bot = createLevelStandIn(who, def.side, seed);
          while (m.state.winner === null && m.state.tick < 30 * 400) m.step(bot.think(m));
          now[`${name}/${who}/${seed}`] = `${m.state.winner![0]}${m.state.tick}`;
        }
      }
    }
    expect(now).toEqual(BEFORE);
  });
});
