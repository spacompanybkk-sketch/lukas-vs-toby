import type { CardKey } from '../../sim/types';
import type { LevelDef, Spawn } from '../types';
import { garden, growing, regrow } from './helpers';

/**
 * The Backyard finale: the zombies' fifth world (`z5-*`), no twist. The road home to Lukas's treehouse:
 * world 1's lawn with every zombie card and every kind of level. Kinds, ideas, gardens, cards and the
 * boss follow the content design's §1 Step 5 table; the numbers (computer incomes, clocks, bases) are
 * measured with `tools/levels.ts --world 5` against the level stand-ins (worlds-5 plan Task 7 report).
 * Heroes on and spells on everywhere. No unlocks. Short and forgiving: these are the younger player's levels.
 *
 * Eased for a five-year-old (Michal 2026-11-25, plan Ruling 1): the child stand-in (`tools/levels.ts --who child --pace 6`)
 * wins at least 60% of z5-1..3 and 40% of z5-4..8 on every block, so the zombie bases are 6000 on the battles, the
 * computers' incomes are lower (x1.5, x1.0, x1.4), the breakthroughs run 300 s, the belt 330 s and z5-5's garden grows
 * slowly (every 28 s, 9 tiles). Every value that differs from the content design is in its "Shipped values" table.
 */

/** A level with nothing scripted; each entry below says only what differs. */
const base = (id: string, n: number): Omit<LevelDef, 'kind' | 'cards' | 'side'> => ({
  id, world: 5, n, opponent: null, waves: [], prepared: [], seconds: null, belt: null, boss: null,
  startEnergy: null, spells: true, unlocks: null, teaches: null,
});

/** All ten zombie cards. */
const TEN: CardKey[] = ['brainEater', 'veryFastWalker', 'skeletonWarrior', 'desertZombie', 'skeletonArcher', 'hotTopic', 'cowboyZombie', 'necromancer', 'tridentZombie', 'brainRot'];

/** The computer's cards: P S W M K Pu (z5-2), then every plant card (z5-4, z5-7). */
const SIX_PLANTS: CardKey[] = ['peashooter', 'sunflower', 'walnutBomb', 'mangoPult', 'kernelPult', 'pumpkinSquash'];
const ALL_PLANTS: CardKey[] = ['peashooter', 'sunflower', 'walnutBomb', 'potatoMine', 'kernelPult', 'mangoPult', 'avocadoBunker', 'torchwood', 'cherryBomber', 'pumpkinSquash'];

/** z5-5's starting garden (as z4-5's), and its growth order: lanes 1, 3, 0, 4, 2; columns 1, 0, 4, 5, 2, 3, 6, 7. */
const BELT_GARDEN: [number, number][] = [[1, 2], [3, 2], [2, 3]];

/** z5-5's garden grows as z4-5's does: a Peashooter on the next free tile, never one the garden already holds. */
const growingGarden = (): Spawn[] =>
  growing('peashooter', BELT_GARDEN, [1, 3, 0, 4, 2], [1, 0, 4, 5, 2, 3, 6, 7], { every: 28, count: 9 });

export const Z5: LevelDef[] = [
  {
    // The one idea: all ten zombies, the road to the treehouse. No computer: a Peashooter, Torchwood and
    // Avocado Bunker garden that regrows every 40 s.
    ...base('z5-1', 1), side: 'zombies', kind: 'battle', cards: TEN,
    baseHp: { plants: 6000, zombies: 8000 },
    prepared: [...garden('peashooter', [[1, 1], [3, 1]]), ...garden('torchwood', [[2, 2]]), ...garden('avocadoBunker', [[2, 4]])],
    waves: [
      ...regrow('peashooter', [[40, 2, 1], [160, 1, 3]]),
      ...regrow('torchwood', [[80, 1, 2], [200, 3, 2]]),
      ...regrow('avocadoBunker', [[120, 3, 4], [240, 1, 5]]),
    ],
  },
  {
    // The one idea: a Pumpkin Squash leaps on the first zombie, so send a cheap Walker ahead.
    ...base('z5-2', 2), side: 'zombies', kind: 'battle', cards: TEN,
    baseHp: { plants: 5000, zombies: 6000 },
    opponent: { skill: 'easy', cards: SIX_PLANTS, incomeScale: 1.5 },
  },
  {
    // The one idea: mines and Squashes - Walkers first, then the big ones. A Potato Mine at column 6 in
    // every lane, Pumpkin Squashes at [1,4] [3,4], Peashooters behind.
    ...base('z5-3', 3), side: 'zombies', kind: 'breakthrough', cards: TEN,
    seconds: 300, baseHp: { plants: 9000, zombies: 14000 },
    prepared: [
      ...garden('potatoMine', [[0, 6], [1, 6], [2, 6], [3, 6], [4, 6]]),
      ...garden('pumpkinSquash', [[1, 4], [3, 4]]),
      ...garden('peashooter', [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]]),
    ],
  },
  {
    // The one idea: Torchwood fire lanes - lasso the Torchwood.
    ...base('z5-4', 4), side: 'zombies', kind: 'battle', cards: TEN,
    baseHp: { plants: 5000, zombies: 6000 },
    opponent: { skill: 'easy', cards: ALL_PLANTS, incomeScale: 1.0 },
  },
  {
    // The one idea: the belt with all ten, against a garden that grows.
    ...base('z5-5', 5), side: 'zombies', kind: 'conveyor', cards: TEN,
    belt: { everySeconds: 5, cards: TEN },
    seconds: 330, baseHp: { plants: 11500, zombies: 16000 },
    prepared: garden('peashooter', BELT_GARDEN),
    waves: growingGarden(),
  },
  {
    // The one idea: the treehouse wall. An Avocado Bunker at column 5 in every lane, a Torchwood and a
    // Peashooter behind it in lanes 1-3; the Trident pierces, the Brain Rot melts.
    ...base('z5-6', 6), side: 'zombies', kind: 'breakthrough', cards: TEN,
    seconds: 300, baseHp: { plants: 9500, zombies: 14000 },
    prepared: [
      ...garden('avocadoBunker', [[0, 5], [1, 5], [2, 5], [3, 5], [4, 5]]),
      ...garden('torchwood', [[1, 3], [2, 3], [3, 3]]),
      ...garden('peashooter', [[1, 1], [2, 1], [3, 1]]),
    ],
  },
  {
    // The one idea: the last battle before the treehouse.
    ...base('z5-7', 7), side: 'zombies', kind: 'battle', cards: TEN,
    baseHp: { plants: 5000, zombies: 6000 },
    opponent: { skill: 'easy', cards: ALL_PLANTS, incomeScale: 1.4 },
  },
  {
    // Boss: King Sunflower at the treehouse, on the middle lane. Prepared Peashooters at [0,3] [4,3] and
    // Torchwoods at [0,2] [4,2].
    ...base('z5-8', 8), side: 'zombies', kind: 'boss', cards: TEN,
    boss: { key: 'kingSunflower', lane: 2 }, baseHp: { zombies: 12000 },
    prepared: [...garden('peashooter', [[0, 3], [4, 3]]), ...garden('torchwood', [[0, 2], [4, 2]])],
  },
];
