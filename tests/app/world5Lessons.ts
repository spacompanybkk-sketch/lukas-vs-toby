import { levelById } from '../../src/adventure/levels';
import { TEACHES } from '../../src/adventure/levels/teaches';
import type { LevelDef, LevelTwist, TutorialStep } from '../../src/adventure/types';
import type { BattleController } from '../../src/app/BattleController';
import { lessonController } from './world2Lessons';
import { w4Save } from './world4Lessons';
import type { Save } from '../../src/progress/save';
import type { Faction } from '../../src/sim/types';

/**
 * A stand-in for the world-5 level that teaches the lava (p5-1): a world-1 level under the world-5 id
 * with a lava lawn and the lesson of `TEACHES`, so the lava pan is exercised on a plain level. The
 * zombies' Backyard (the real `z5.ts`) has no twist and so no lava lesson and no `TEACHES` row; the real
 * z5-1 is pinned to that in `twistLesson.test.ts`. Lava tiles index the whole lawn, `lane * 10 + col`.
 */
const LAVA_TILES = [1 * 10 + 3, 2 * 10 + 4, 3 * 10 + 6, 4 * 10 + 2];

function standIn(from: string, id: string, twist: LevelTwist, teaches: readonly TutorialStep[]): LevelDef {
  const def = levelById(from)!;
  return { ...def, id, world: 5, n: Number(id.split('-')[1]), twist, unlocks: null, teaches: [...teaches] };
}

export const W5: Record<string, LevelDef> = {
  'p5-1': standIn('p1-1', 'p5-1', { lavaTiles: LAVA_TILES }, TEACHES['p5-1'] ?? []),
};

/** A player who has every card of worlds 1-5 (so far) on `side`. */
export function w5Save(side: Faction): Save {
  return w4Save(side);
}

/** `def` played by `save`'s owner with the steps they have not done (all with `replay`). */
export function w5Controller(def: LevelDef, seed = 3, save: Save = w5Save(def.side), replay = false): BattleController {
  return lessonController(def, seed, save, replay);
}
