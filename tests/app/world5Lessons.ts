import { levelById } from '../../src/adventure/levels';
import { TEACHES } from '../../src/adventure/levels/teaches';
import type { LevelDef, LevelTwist } from '../../src/adventure/types';
import type { BattleController } from '../../src/app/BattleController';
import type { TutorialStep } from '../../src/adventure/types';
import { lessonController } from './world2Lessons';
import { w4Save } from './world4Lessons';
import type { Save } from '../../src/progress/save';
import type { Faction } from '../../src/sim/types';

/**
 * Stand-ins for the world-5 levels that teach the lava (p5-1, z5-1): the real `p5.ts` / `z5.ts` are
 * written by Task 6, so these are world-1 levels under the world-5 id with a lava lawn and the
 * lesson of `TEACHES` (p5-1) or the same step written here (z5-1: the zombies' Backyard has no lava
 * of its own, so its pan is checked through an injected lava lawn only; it has no `TEACHES` row).
 * Lava tiles index the whole lawn, `lane * 10 + col`.
 */
const LAVA_TILES = [1 * 10 + 3, 2 * 10 + 4, 3 * 10 + 6, 4 * 10 + 2];

const Z5_LAVA: readonly TutorialStep[] = [{ id: 'z5-1.lava', show: 'twist', until: 'tapped' }];

function standIn(from: string, id: string, twist: LevelTwist, teaches: readonly TutorialStep[]): LevelDef {
  const def = levelById(from)!;
  return { ...def, id, world: 5, n: Number(id.split('-')[1]), twist, unlocks: null, teaches: [...teaches] };
}

export const W5: Record<string, LevelDef> = {
  'p5-1': standIn('p1-1', 'p5-1', { lavaTiles: LAVA_TILES }, TEACHES['p5-1'] ?? []),
  'z5-1': standIn('z1-1', 'z5-1', { lavaTiles: LAVA_TILES }, Z5_LAVA),
};

/** A player who has every card of worlds 1-5 (so far) on `side`. */
export function w5Save(side: Faction): Save {
  return w4Save(side);
}

/** `def` played by `save`'s owner with the steps they have not done (all with `replay`). */
export function w5Controller(def: LevelDef, seed = 3, save: Save = w5Save(def.side), replay = false): BattleController {
  return lessonController(def, seed, save, replay);
}
