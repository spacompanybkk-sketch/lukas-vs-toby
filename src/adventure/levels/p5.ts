import { COLS } from '../../sim/types';
import type { CardKey } from '../../sim/types';
import type { LevelDef } from '../types';
import { flag, trickle } from './helpers';

/**
 * The Dark Citadel: the plants' fifth world (`p5-*`), lava, and the plant campaign's finale. Lava burns
 * whatever stands on it (both sides, the King too): never plant on it, let the zombies stand on it. Kinds,
 * lava tiles, ideas, opponents and cards follow the content design's §1 Step 5 table; the numbers (waves,
 * clocks, bases, incomes) are measured with `tools/levels.ts --world 5` against the level stand-ins
 * (worlds-5 plan Task 6 report). Heroes on and spells on everywhere. No unlocks. From p5-1 on the average
 * player's win band is a recorded miss (plan ruling 2, as world 4): the levels are tuned to the lowest
 * average win the expert floor allows.
 */

/** A level with nothing scripted; each entry below says only what differs. */
const base = (id: string, n: number): Omit<LevelDef, 'kind' | 'cards' | 'side'> => ({
  id, world: 5, n, opponent: null, waves: [], prepared: [], seconds: null, belt: null, boss: null,
  startEnergy: null, spells: true, unlocks: null, teaches: null,
});

const NINE: CardKey[] = ['peashooter', 'sunflower', 'walnutBomb', 'potatoMine', 'kernelPult', 'mangoPult', 'avocadoBunker', 'torchwood', 'cherryBomber'];
const TEN: CardKey[] = [...NINE, 'pumpkinSquash'];
/** P W K Mg T Av: Peashooter, Walnut Bomb, Kernel-pult, Mango-pult, Torchwood, Avocado Bunker. */
const BELT: CardKey[] = ['peashooter', 'walnutBomb', 'kernelPult', 'mangoPult', 'torchwood', 'avocadoBunker'];

/** Lava tiles `[lane, col]` over the ten lawn columns, as `LevelTwist.lavaTiles` indexes them (`lane * COLS + col`). */
const lava = (tiles: [number, number][]): number[] => tiles.map(([lane, col]) => lane * COLS + col);

const LAVA_2 = lava([[0, 5], [1, 6], [2, 5], [3, 6], [4, 5]]);
const LAVA_4 = lava([[0, 5], [1, 6], [2, 5], [3, 6], [4, 5], [1, 1], [3, 1], [2, 7]]);
const LAVA_7 = lava([[0, 5], [1, 6], [2, 5], [3, 6], [4, 5], [1, 1], [3, 1], [2, 7], [0, 3], [4, 3]]);
/** The King's own lane (2) has lava at columns 4-5; two more tiles at the outer lanes, two at its flanks. */
const LAVA_8 = lava([[2, 4], [2, 5], [0, 6], [4, 6], [1, 3], [3, 3]]);

const ZOMBIE_CARDS = ['brainEater', 'veryFastWalker', 'skeletonWarrior', 'desertZombie', 'skeletonArcher', 'hotTopic', 'cowboyZombie'] as const;

export const P5: LevelDef[] = [
  {
    // The one idea: lava burns, so don't plant on it; zombies burn walking over it. Brain Eaters and
    // Desert Zombies trickle down lanes 1-3 (past the lava); a flag at 105 s.
    ...base('p5-1', 1), side: 'plants', kind: 'survive', cards: TEN,
    seconds: 150, baseHp: { plants: 4200 }, twist: { lavaTiles: lava([[1, 5], [2, 6], [3, 5]]) },
    waves: [
      ...trickle('brainEater', 20, 4.1, 20, [1, 2, 3]),
      ...trickle('desertZombie', 35, 10, 9, [2, 1, 3]),
      ...flag('brainEater', 105, [1, 2, 3]), ...flag('desertZombie', 107, [2, 1, 3]),
    ],
  },
  {
    // The one idea: a wall just behind the lava holds the zombies on it while it burns them.
    ...base('p5-2', 2), side: 'plants', kind: 'battle', cards: TEN,
    baseHp: { zombies: 2200 }, twist: { lavaTiles: LAVA_2 },
    opponent: { skill: 'medium', cards: [...ZOMBIE_CARDS], incomeScale: 0.72 },
  },
  {
    // The one idea: belt walls go behind the lava, never on it. Scripted waves, Hot Topics and Necromancers.
    ...base('p5-3', 3), side: 'plants', kind: 'conveyor', cards: BELT,
    belt: { everySeconds: 5, cards: BELT },
    seconds: 160, baseHp: { plants: 8000 }, twist: { lavaTiles: lava([[0, 5], [1, 6], [2, 5], [3, 6], [4, 5], [2, 2]]) },
    waves: [
      ...trickle('brainEater', 15, 3.1, 29, [0, 1, 2, 3, 4]),
      ...trickle('hotTopic', 40, 10, 9, [1, 3, 2, 0, 4]),
      ...trickle('necromancer', 55, 18, 6, [2, 1, 3, 0]),
      ...flag('brainEater', 110, [0, 1, 2, 3, 4]),
    ],
  },
  {
    // The one idea: fewer safe tiles, so choose them. Necromancers and Tridents join the computer's hand.
    ...base('p5-4', 4), side: 'plants', kind: 'battle', cards: TEN,
    baseHp: { zombies: 2400 }, twist: { lavaTiles: LAVA_4 },
    opponent: { skill: 'medium', cards: [...ZOMBIE_CARDS, 'necromancer', 'tridentZombie'], incomeScale: 0.85 },
  },
  {
    // The one idea: Necromancers heal faster than lava burns, so Cherry them. Necromancer and Skeleton
    // Warrior flags at 70 s and 130 s; Brain Rot trickles.
    ...base('p5-5', 5), side: 'plants', kind: 'survive', cards: TEN,
    seconds: 180, baseHp: { plants: 7500 }, twist: { lavaTiles: LAVA_4 },
    waves: [
      ...trickle('brainRot', 25, 10, 15, [1, 3, 2, 0, 4]),
      ...flag('necromancer', 70, [1, 2, 3]), ...flag('skeletonWarrior', 72, [0, 1, 2, 3, 4]),
      ...flag('necromancer', 130, [1, 2, 3]), ...flag('skeletonWarrior', 132, [0, 1, 2, 3, 4]),
    ],
  },
  {
    // The one idea: the crypt's whole army, all ten zombie cards.
    ...base('p5-6', 6), side: 'plants', kind: 'battle', cards: TEN,
    baseHp: { zombies: 2600 }, twist: { lavaTiles: LAVA_4 },
    opponent: { skill: 'medium', cards: [...ZOMBIE_CARDS, 'necromancer', 'tridentZombie', 'brainRot'], incomeScale: 0.85 },
  },
  {
    // The one idea: the last stand. Trident Zombie and Brain Rot flags at 60, 120 and 170 s.
    ...base('p5-7', 7), side: 'plants', kind: 'survive', cards: TEN,
    seconds: 200, baseHp: { plants: 8000 }, twist: { lavaTiles: LAVA_7 },
    waves: [
      ...trickle('brainEater', 20, 3.4, 49, [1, 2, 3, 0, 4]),
      ...flag('tridentZombie', 60, [0, 1, 2, 3, 4]), ...flag('brainRot', 62, [1, 2, 3]),
      ...flag('tridentZombie', 120, [0, 1, 2, 3, 4]), ...flag('brainRot', 122, [1, 2, 3]),
      ...flag('tridentZombie', 170, [0, 1, 2, 3, 4]), ...flag('brainRot', 172, [1, 2, 3]),
    ],
  },
  {
    // Boss: the Zombie King walks lane 2 over its own lava (columns 4-5); Brain Eaters trickle down lanes 0 and 4.
    // 700 start energy.
    ...base('p5-8', 8), side: 'plants', kind: 'boss', cards: TEN,
    boss: { key: 'zombieKing', lane: 2 }, baseHp: { plants: 10500 }, startEnergy: 700,
    twist: { lavaTiles: LAVA_8 },
    waves: trickle('brainEater', 30, 14, 8, [0, 4]),
  },
];
