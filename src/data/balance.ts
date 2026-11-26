import { TICKS_PER_SECOND } from '../sim/types';
import type { BossKey, Faction, Flight, ProjectileKind, SpellKey, SpellSize, StatusKind, UnitKey } from '../sim/types';

/** A close-range attack. Interval in seconds, reach in tiles. */
export interface MeleeStats { damage: number; interval: number; reach: number }

/**
 * What a shot does to whomever it damages: `kind` for `seconds`, with `dps` damage a second for
 * poison and burn (times the shooter's special level curve). With `chance`, only that share of
 * shots carries it, rolled on the state rng at firing; a shot that does is of kind `altKind`
 * (Kernel-pult butter), and only a shot of that kind carries the status, so `chance` needs `altKind`.
 */
export interface ShotStatus { kind: StatusKind; seconds: number; dps?: number; chance?: number; altKind?: ProjectileKind }

/** A ranged attack. Interval in seconds, range in tiles, speed in tiles per second. */
export interface ShotStats {
  kind: ProjectileKind; damage: number; interval: number; range: number; speed: number;
  flight?: Flight; // default 'straight'
  splash?: number; // lobbed: radius hit at landing (0 = the target only)
  pierce?: number; // piercing: units passed through
  status?: ShotStatus;
  /**
   * Left where a lobbed shot lands, for `seconds`: each enemy standing within `radius` is poisoned
   * at `dps` for at least `poisonSeconds` (so it keeps losing health that long after it steps out).
   */
  puddle?: { seconds: number; radius: number; dps: number; poisonSeconds: number };
}

export interface UnitStats {
  recharge: number; hp: number; armor: number; speed: number; // seconds, tiles/s
  melee?: MeleeStats; shot?: ShotStats;
  /**
   * Makes `amount` energy every `interval` s. Hurt (any damage), it makes none for `pauseSeconds`:
   * its timer stands still that long and then carries on (see `Unit.hurt`).
   */
  sun?: { amount: number; interval: number; pauseSeconds: number };
  deathBlast?: { damage: number; radius: number };
  shield?: { interval: number };
  /**
   * A zombie that holds keeps its distance: while a standing plant is ahead within
   * `holdRange ?? shot.range` it does not walk. It is not `blocked` by that, so it still shoots.
   */
  holds?: boolean; holdRange?: number;
  /**
   * Potato Mine: armed `armSeconds` after it is planted; armed, it goes off when a standing zombie
   * is `reach` ahead in its lane: `damage` (special curve) to every zombie within `radius`.
   */
  mine?: { armSeconds: number; reach: number; damage: number; radius: number };
  /**
   * Torchwood: a plant pea that passes it does `factor` times its damage and sets whom it damages
   * burning, `burnDps` (special curve of the Torchwood's level) for `burnSeconds`.
   */
  ignite?: { factor: number; burnDps: number; burnSeconds: number };
  /** Cherry Bomber: goes off `seconds` after it is planted, `damage` (special curve) within `radius`. */
  fuse?: { seconds: number; damage: number; radius: number };
  /**
   * Pumpkin Squash: when ready, crushes a zombie up to `range` ahead: `damage` (damage curve) to
   * every zombie in the lane within `radius` of it, then `recoverSeconds` until it is ready again.
   */
  leap?: { range: number; damage: number; radius: number; recoverSeconds: number };
  /**
   * Hot Topic: each time its bite brings a plant to 0 it gains a stack, up to `maxStacks`; each
   * stack adds `hpShare` of its level-scaled base health to its health and max, and `damageShare`
   * of its level-scaled base bite to its bite.
   */
  grow?: { hpShare: number; damageShare: number; maxStacks: number };
  /** Cowboy Zombie: every `interval` s it ties the strongest plant up to `range` ahead for `seconds`. */
  lasso?: { interval: number; range: number; seconds: number };
  /**
   * Necromancer: every `interval` s every other standing zombie within `radius` (straight-line,
   * lanes one apart) gains `amount` (special curve) health, never above its max.
   */
  healAura?: { amount: number; interval: number; radius: number };
  /** Necromancer: every `interval` s it raises a `key` at its own level (see `Balance.minionCap`). */
  raise?: { key: 'boneMinion'; interval: number };
}

/**
 * A spell's numbers (spec 21): `cooldown` seconds after each cast until it is ready again, ready
 * `firstReady` seconds into the match, covering an area of `size` (see `SpellSize`). What else it
 * has depends on the spell: `damage` (Thunderbolt, Meteor), `seconds` of a status or of a rock's
 * life (Vines, Fog, Frenzy, Rock Wall), `amount` of energy or healing (Sun Shower, Brain Feast,
 * Healing Rain), Frenzy's speed `factor`, Grave Rise's `count` of minions.
 * `minCol`: an aimed spell may not be cast on a column below it (Grave Rise, kept away from the
 * plant base).
 */
export interface SpellStats {
  cooldown: number; firstReady: number; size: SpellSize;
  damage?: number; seconds?: number; amount?: number; factor?: number; count?: number;
  minCol?: number;
}

/**
 * One of a boss's patterns (see `src/sim/boss.ts`). The timed ones (`everySeconds` above 0) take
 * turns in table order, never two at once: `everySeconds` is the gap AFTER the previous pattern
 * went off (the first's: after the boss arrives). So a pattern comes round once per the sum of
 * all the gaps (the Titan's slam every 12 + 6 = 18 s, the Oak's barrage every 10 + 6 = 16 s). A
 * shield is not timed (`everySeconds` 0): it goes up as the boss's health falls to each of
 * `atHealth` (shares of its max, highest first).
 *
 * - slam: winds up for its last `windupSeconds` (standing still, not biting), then hits the plant
 *   on the tile in front of it (`reach` tiles ahead of its x) for `damage` and the plants on that
 *   column in the lanes beside for `sideDamage`.
 * - summon: `count` of `unit` at `level`; a zombie in as many different random lanes at the spawn
 *   edge, a plant on as many random free tiles in columns `minCol`..`maxCol` (a plant summon needs them).
 * - barrage: `count` acorns, lobbed at `speed` (tiles/s) into as many random lanes that have a
 *   zombie, each at that lane's foremost one: `damage`, and the same within `splash` of it.
 * - shield: for `seconds`, all damage times `damageFactor`; with `bouncesStraight`, straight shots
 *   bounce off (lobbed shots, blasts, heroes and spells still hurt).
 * - strike: as its wind-up starts (its last `windupSeconds`) it picks its tiles with the state rng
 *   and says which (`bossStrike`, `windup` true): `count` whole lanes (`target` 'lanes'), or `count`
 *   tiles that have an enemy standing on them (`target` 'tiles'). Then every enemy standing on one
 *   of those tiles takes `damage`, and `status` for `seconds` (`dps` for poison and burn): freeze
 *   (stun), fog breath (blind), lava pour (burn), rockfall (damage alone). Generic: any boss may have it.
 */
export type BossPattern =
  | { kind: 'slam'; everySeconds: number; windupSeconds: number; damage: number; sideDamage: number; reach: number }
  | { kind: 'summon'; everySeconds: number; unit: UnitKey; count: number; level: number; minCol?: number; maxCol?: number }
  | { kind: 'barrage'; everySeconds: number; count: number; damage: number; splash: number; speed: number }
  | { kind: 'shield'; everySeconds: 0; atHealth: readonly number[]; seconds: number; damageFactor: number; bouncesStraight: boolean }
  | {
    kind: 'strike'; everySeconds: number; windupSeconds: number;
    target: 'lanes' | 'tiles'; count: number; damage: number;
    status?: { kind: StatusKind; seconds: number; dps?: number };
  };

/**
 * A boss's numbers: a unit's (`hp`, `speed`, a bite, …; `recharge` is a placeholder nothing reads)
 * and its patterns, plus:
 * - `maxStunSeconds`: a stun on it lasts at most this long (it cannot be tied or blinded at all);
 * - `stunFalloff`, `stunWindowSeconds`: stun resistance. Each stun in the last `stunWindowSeconds`
 *   takes `stunFalloff` of `maxStunSeconds` off the next one (0.5: the second 0.5 s, the third
 *   none), so several Kernel-pults cannot keep it stunned (and its patterns frozen);
 * - `hitCap`: a hero power or a blast (Thunderbolt, Meteor, a mine, a Cherry, a Walnut) takes at
 *   most this share of its max health per hit;
 * - `col`: a boss that stands still stands on this column's middle (the Elder Oak); a walker
 *   comes on at the spawn edge;
 * - `guardFactor`: while it stands, its side's base cannot be hurt; whatever would hurt the base
 *   (a bite, a shot, sudden death) hurts the boss instead, times this (the Oak's roots);
 * - `phases`: per-phase lists of timed patterns. Phase i (after i shield marks) takes turns through
 *   `phases[i]`, or through `patterns` when there is none (see `patternsOf`); passing a mark starts
 *   the new list from its first timed pattern. The shield itself (its marks) is always read from
 *   `patterns`. A boss without phases (the Titan, the Oak) plays `patterns` throughout.
 */
export type BossStats = UnitStats & {
  patterns: readonly BossPattern[];
  phases?: readonly (readonly BossPattern[])[];
  maxStunSeconds: number; stunFalloff: number; stunWindowSeconds: number; hitCap: number;
  col?: number; guardFactor?: number;
};

/** Every tunable number of the game. The simulation reads these and nothing else. */
export interface Balance {
  units: Partial<Record<UnitKey, UnitStats>>;
  trickle: Record<Faction, number>; // energy per second
  bountyShare: Record<Faction, number>; // share of the victim's `spent` paid to this side
  baseShotFactor: number; // plant shots reaching the zombie base
  hitRadius: number; // projectile vs unit, tiles
  /**
   * What a merged unit's numbers are multiplied by, index = level (index 0 unused, level 1 is 1):
   * `hp` for its health and `damage` for its bites and shots, each per side, and `special` for
   * what is not a fight (Sun output, blast damage). A merged unit gains health and damage at once
   * and keeps its whole bite or volley until it falls, so equal multipliers would make a level-N
   * unit worth well over N separate ones; the curves are set so that it is worth about N (spec
   * 6.3: 1.00-1.15 × N, measured by `src/ai/duels.ts`). They differ per side because the two
   * sides fight differently: a stack of zombies loses bites as each one falls, a row of plants
   * makes each zombie walk on to the next.
   */
  levelCurves: {
    hp: Record<Faction, readonly number[]>;
    damage: Record<Faction, readonly number[]>;
    special: readonly number[];
  };
  suddenDeath: { startSeconds: number; baseRate: number; growthPerSecond: number };
  startEnergy: number; baseHp: number;
  /**
   * The plant base strikes a zombie biting it: `damage` per strike, at most one strike per lane
   * every `interval` seconds. Damage 0 switches it off.
   */
  /**
   * `paysBounty`: whether the plants get a bounty for a zombie the strike itself brings to 0 (a
   * zombie that got past the defences should not pay the defender; when false it dies with cause
   * `'base'` and pays nothing).
   */
  baseDefense: { damage: number; interval: number; paysBounty: boolean };
  /** A zombie shoots the plant base only from this close (x <= this), whatever its shot's range. */
  zombieBaseShotRange: number;
  /** At most this many of a Necromancer's raised minions stand at once. */
  minionCap: number;
  /**
   * Each side's hero power (Mega Mower, Bone Storm): `damage` to every standing enemy unit in the
   * lane it is aimed at, armor and shields ignored; ready `firstChargeSeconds` into the match and
   * `chargeSeconds` after each use.
   */
  hero: Record<Faction, { damage: number; chargeSeconds: number; firstChargeSeconds: number }>;
  spells: Record<SpellKey, SpellStats>;
  /**
   * What one Marketplace level adds (spec 9), per side: a unit at upgrade level n has `1 + hp × n`
   * times its health and `1 + damage × n` times its bite and shot damage (see `upgradeScale`).
   */
  upgradeStep: Record<Faction, { hp: number; damage: number }>;
  /** The bosses (see `BossStats`). Starting numbers; the level-tuning task adjusts them. */
  bosses: Record<BossKey, BossStats>;
  /**
   * Free Play (see `src/sim/endless.ts`). Wave (or garden) w is bought with `budgetBase +
   * budgetStep × w` energy, its units at level `1 + floor((w − 1) / levelEvery)` (at most 5); every
   * `bossEvery`-th also brings one level-5 unit of its priciest card (the big one). Survive: a wave
   * starts every `gapSeconds` and its units walk on over its first `spreadSeconds`. Breakthrough: the
   * clock starts at `clockSeconds` and gains `clockBonusSeconds` per garden broken; garden g's plant
   * base has `gardenBaseHp × (1 + gardenHpStep × (g − 1))` health (not the setup's base); plants stand in columns
   * `gardenMinCol`..`gardenMaxCol`.
   */
  endless: {
    budgetBase: number; budgetStep: number; gapSeconds: number; levelEvery: number; bossEvery: number;
    clockSeconds: number; clockBonusSeconds: number; gardenBaseHp: number; gardenHpStep: number;
    spreadSeconds: number; gardenMinCol: number; gardenMaxCol: number;
  };
  /**
   * The lawn twists of worlds 2–5 (see `LawnConfig`, built by `levelConfig` from a level's
   * `twist`): fog lets a shot reach `reach` tiles; ice makes zombies walk `speed` times as fast;
   * lava burns whoever stands on it for `dps` a second, lasting `burnSeconds` after they step off.
   */
  twists: { fog: { reach: number }; ice: { speed: number }; lava: { dps: number; burnSeconds: number } };
}

/** `T` with every property, nested ones and array elements included, read-only. */
export type DeepReadonly<T> =
  T extends readonly (infer U)[] ? readonly DeepReadonly<U>[]
  : T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
  : T;

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function deepCopy<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => deepCopy(item)) as T;
  if (typeof value === 'object' && value !== null) {
    const copy: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) copy[key] = deepCopy(child);
    return copy as T;
  }
  return value;
}

/** A plain, unfrozen deep copy of a balance table: the way a test (or a tuning tool) gets numbers of its own. */
export function cloneBalance(b: Balance): Balance {
  return deepCopy(b);
}

/** The shipped numbers. Deeply frozen: change them here, or `cloneBalance` for a variant. */
export const BALANCE: DeepReadonly<Balance> = deepFreeze<Balance>({
  units: {
    peashooter: {
      recharge: 5, hp: 300, armor: 0, speed: 0,
      shot: { kind: 'pea', damage: 25, interval: 1.5, range: 10, speed: 6 },
    },
    sunflower: {
      recharge: 5, hp: 200, armor: 0, speed: 0,
      sun: { amount: 25, interval: 10, pauseSeconds: 2 },
    },
    walnutBomb: {
      recharge: 15, hp: 1200, armor: 0, speed: 0,
      deathBlast: { damage: 150, radius: 1.5 },
    },
    brainEater: {
      recharge: 5, hp: 400, armor: 0, speed: 0.35,
      melee: { damage: 40, interval: 1.0, reach: 0.6 },
      shot: { kind: 'brain', damage: 15, interval: 2.0, range: 3.5, speed: 4 },
    },
    veryFastWalker: {
      recharge: 3, hp: 180, armor: 0, speed: 1.3,
      melee: { damage: 15, interval: 0.7, reach: 0.6 },
    },
    skeletonWarrior: {
      recharge: 10, hp: 800, armor: 0, speed: 0.3,
      melee: { damage: 45, interval: 1.2, reach: 0.6 },
      shield: { interval: 4 },
    },
    // Phase 2 plants: starting numbers, tuned in phase 3.
    potatoMine: {
      recharge: 20, hp: 150, armor: 0, speed: 0,
      mine: { armSeconds: 12, reach: 0.6, damage: 450, radius: 0.75 },
    },
    kernelPult: {
      recharge: 5, hp: 300, armor: 0, speed: 0,
      shot: {
        kind: 'kernel', damage: 13, interval: 1.0, range: 10, speed: 7, flight: 'lobbed',
        status: { kind: 'stun', seconds: 2, chance: 0.3, altKind: 'butter' },
      },
    },
    mangoPult: {
      recharge: 7, hp: 300, armor: 0, speed: 0,
      shot: { kind: 'mango', damage: 45, interval: 3.0, range: 10, speed: 5, flight: 'lobbed', splash: 0.75 },
    },
    avocadoBunker: {
      recharge: 20, hp: 2000, armor: 8, speed: 0,
    },
    torchwood: {
      recharge: 10, hp: 500, armor: 0, speed: 0,
      ignite: { factor: 2, burnDps: 10, burnSeconds: 3 },
    },
    cherryBomber: {
      recharge: 30, hp: 300, armor: 0, speed: 0,
      fuse: { seconds: 1, damage: 600, radius: 1.6 },
    },
    pumpkinSquash: {
      recharge: 15, hp: 900, armor: 0, speed: 0,
      leap: { range: 3, damage: 350, radius: 0.5, recoverSeconds: 6 },
    },
    // Phase 2 zombies: starting numbers, tuned in phase 3.
    desertZombie: {
      recharge: 6, hp: 380, armor: 0, speed: 0.35,
      melee: { damage: 30, interval: 1.0, reach: 0.6 },
      shot: { kind: 'sand', damage: 10, interval: 2.5, range: 4, speed: 5, status: { kind: 'blind', seconds: 2 } },
    },
    skeletonArcher: {
      recharge: 6, hp: 220, armor: 0, speed: 0.4,
      melee: { damage: 15, interval: 1.0, reach: 0.6 },
      shot: { kind: 'arrow', damage: 28, interval: 1.6, range: 6, speed: 8 },
      holds: true,
    },
    hotTopic: {
      recharge: 6, hp: 300, armor: 0, speed: 0.5,
      melee: { damage: 25, interval: 0.5, reach: 0.6 },
      grow: { hpShare: 0.03, damageShare: 0.2, maxStacks: 5 },
    },
    cowboyZombie: {
      recharge: 10, hp: 450, armor: 0, speed: 0.35,
      melee: { damage: 30, interval: 1.0, reach: 0.6 },
      shot: { kind: 'bullet', damage: 22, interval: 1.5, range: 4.5, speed: 10 },
      lasso: { interval: 9, range: 5, seconds: 3 },
    },
    necromancer: {
      recharge: 15, hp: 400, armor: 0, speed: 0.3,
      melee: { damage: 15, interval: 1.2, reach: 0.6 },
      holds: true, holdRange: 4,
      healAura: { amount: 40, interval: 2, radius: 1.5 },
      raise: { key: 'boneMinion', interval: 10 },
    },
    tridentZombie: {
      recharge: 12, hp: 400, armor: 0, speed: 0.2,
      melee: { damage: 40, interval: 1.2, reach: 0.6 },
      shot: { kind: 'trident', damage: 40, interval: 4, range: 10, speed: 6, flight: 'piercing', pierce: 3 },
    },
    brainRot: {
      recharge: 15, hp: 450, armor: 0, speed: 0.25,
      melee: { damage: 20, interval: 1.2, reach: 0.6 },
      shot: {
        kind: 'rot', damage: 30, interval: 4, range: 6, speed: 4, flight: 'lobbed',
        puddle: { seconds: 4, radius: 0.75, dps: 15, poisonSeconds: 1 },
      },
      holds: true,
    },
    // Never a card, so never played: its recharge is a placeholder that nothing reads.
    boneMinion: {
      recharge: 1, hp: 150, armor: 0, speed: 0.6,
      melee: { damage: 20, interval: 0.8, reach: 0.6 },
    },
    // Rock Wall's rock: never a card. Its health is set here and nowhere else; it only stands.
    rock: { recharge: 1, hp: 2500, armor: 0, speed: 0 },
  },
  trickle: { plants: 2.5, zombies: 14 },
  bountyShare: { plants: 0.5, zombies: 0.5 },
  baseShotFactor: 0.3,
  hitRadius: 0.35,
  levelCurves: {
    hp: { plants: [0, 1, 2, 3, 4, 5], zombies: [0, 1, 1.87, 2.69, 3.48, 4.26] },
    damage: { plants: [0, 1, 2.1, 3.2, 4.3, 5.4], zombies: [0, 1, 1.87, 2.69, 3.48, 4.26] },
    special: [0, 1, 2, 3, 4, 5],
  },
  suddenDeath: { startSeconds: 360, baseRate: 0.005, growthPerSecond: 0.0001 },
  startEnergy: 190,
  baseHp: 6000,
  baseDefense: { damage: 100, interval: 2, paysBounty: false },
  zombieBaseShotRange: 3.5,
  minionCap: 3,
  hero: {
    plants: { damage: 400, chargeSeconds: 60, firstChargeSeconds: 45 }, // Mega Mower
    zombies: { damage: 250, chargeSeconds: 60, firstChargeSeconds: 45 }, // Bone Storm
  },
  spells: {
    // Task 8b: felt and equal. Each one, alone against a side with none, gives its side about +12
    // points of Medium v Medium (band 8-16, 600 seeds); rarer and big rather than frequent and tiny.
    thunderbolt: { cooldown: 150, firstReady: 45, size: 2, damage: 300 },
    vines: { cooldown: 60, firstReady: 45, size: 2, seconds: 10 },
    sunShower: { cooldown: 90, firstReady: 45, size: 0, amount: 50 },
    healingRain: { cooldown: 90, firstReady: 45, size: 3, amount: 150 },
    rockWall: { cooldown: 60, firstReady: 45, size: 1, seconds: 15 }, // the rock's health: units.rock
    meteor: { cooldown: 180, firstReady: 90, size: 2, damage: 150 },
    fog: { cooldown: 90, firstReady: 45, size: 2, seconds: 7 },
    brainFeast: { cooldown: 90, firstReady: 45, size: 0, amount: 100 },
    frenzy: { cooldown: 75, firstReady: 45, size: 3, seconds: 10, factor: 2.5 },
    graveRise: { cooldown: 120, firstReady: 45, size: 1, count: 2, minCol: 4 },
  },
  // Task 5 follow-up, measured (200 seeds, every unit at the level, the adult stand-ins v Hard; at
  // level 0 they win 22% / 29%). A step per side, because the sides answer differently. Any health
  // step adds a whole extra hit to units whose health the attacks divide exactly (400 / 25 a pea),
  // a cliff at level 1, so the zombies (which it helps most) get none.
  //   plants  +0.5% health, +5% damage: fortress plants v Hard 49.5% / 70.5% at levels 5 / 10
  //   zombies +3% damage:                steady zombies v Hard 45.5% / 60%   at levels 5 / 10
  upgradeStep: {
    plants: { hp: 0.005, damage: 0.05 },
    zombies: { hp: 0, damage: 0.03 },
  },
  bosses: {
    brainTitan: {
      recharge: 0, hp: 3800, armor: 0, speed: 0.1,
      melee: { damage: 40, interval: 1.5, reach: 0.6 },
      maxStunSeconds: 1, stunFalloff: 0.5, stunWindowSeconds: 10, hitCap: 0.1,
      patterns: [
        { kind: 'slam', everySeconds: 12, windupSeconds: 1.5, damage: 400, sideDamage: 200, reach: 0.6 },
        { kind: 'summon', everySeconds: 6, unit: 'veryFastWalker', count: 2, level: 1 },
        { kind: 'shield', everySeconds: 0, atHealth: [0.66, 0.33], seconds: 6, damageFactor: 1, bouncesStraight: true },
      ],
    },
    elderOak: {
      recharge: 0, hp: 4200, armor: 0, speed: 0,
      maxStunSeconds: 1, stunFalloff: 0.5, stunWindowSeconds: 10, hitCap: 0.1, col: 0, guardFactor: 0.5,
      patterns: [
        { kind: 'barrage', everySeconds: 10, count: 3, damage: 230, splash: 0.75, speed: 5 },
        { kind: 'summon', everySeconds: 10, unit: 'peashooter', count: 2, level: 1, minCol: 1, maxCol: 4 },
        { kind: 'shield', everySeconds: 0, atHealth: [0.5], seconds: 8, damageFactor: 0.5, bouncesStraight: false },
      ],
    },
    // The world-2 bosses (step-2 plan Task 4, content design §2). Tunable start values: the level
    // tasks tune hp (Howler 4800-7000, Melon 5000-7500). `everySeconds` is the gap after the previous
    // timed pattern and the timed patterns take turns, so phase 1 has one attack every 8-11 s as the
    // design reads ("slam every 11 s, summon every 8 s": the pups 8 s after the slam, the slam 11 s
    // after the pups; a cycle of 19-21 s, as the Titan's 18 and the Oak's 20). Phase 2 is faster: three
    // patterns, one every 6-7 s. Each phase opens with its first pattern: the pups / the barrage first,
    // and phase 2 with the howl / the freeze, as the shield goes down. A probe on world-1 boss levels
    // with world-2 rows: a 10-11 s phase-1 cycle (each gap 4-6 s) left the Melon unwinnable (0% for
    // every stand-in at hp 3000-6000; its Peashooters win the base race), so the gaps stay at 8-12 s.
    moonHowler: {
      recharge: 0, hp: 5500, armor: 0, speed: 0.1,
      melee: { damage: 40, interval: 1.5, reach: 0.6 },
      maxStunSeconds: 1, stunFalloff: 0.5, stunWindowSeconds: 10, hitCap: 0.1,
      patterns: [
        { kind: 'shield', everySeconds: 0, atHealth: [0.5], seconds: 7, damageFactor: 1, bouncesStraight: true }, // the moon dome: pults answer it
      ],
      phases: [
        [
          { kind: 'summon', everySeconds: 8, unit: 'veryFastWalker', count: 2, level: 1 },
          { kind: 'slam', everySeconds: 11, windupSeconds: 1.5, damage: 350, sideDamage: 150, reach: 0.6 },
        ],
        [
          { kind: 'strike', everySeconds: 6, windupSeconds: 2, target: 'lanes', count: 1, damage: 60, status: { kind: 'blind', seconds: 4 } }, // the howl: wind-up 2 s, blinds a lane 4 s
          { kind: 'summon', everySeconds: 5, unit: 'brainEater', count: 2, level: 2 },
          { kind: 'slam', everySeconds: 7, windupSeconds: 1.5, damage: 350, sideDamage: 150, reach: 0.6 },
        ],
      ],
    },
    frostMelon: {
      recharge: 0, hp: 10500, armor: 0, speed: 0,
      maxStunSeconds: 1, stunFalloff: 0.5, stunWindowSeconds: 10, hitCap: 0.1, col: 0, guardFactor: 0.5,
      patterns: [
        { kind: 'shield', everySeconds: 0, atHealth: [0.5], seconds: 8, damageFactor: 0.5, bouncesStraight: false }, // the ice plates
      ],
      phases: [
        [
          { kind: 'barrage', everySeconds: 9, count: 3, damage: 200, splash: 0.75, speed: 5 },
          { kind: 'summon', everySeconds: 12, unit: 'peashooter', count: 2, level: 1, minCol: 1, maxCol: 4 },
        ],
        [
          { kind: 'strike', everySeconds: 6, windupSeconds: 2.5, target: 'lanes', count: 2, damage: 80, status: { kind: 'stun', seconds: 2 } }, // the freeze
          { kind: 'barrage', everySeconds: 7, count: 4, damage: 200, splash: 0.75, speed: 5 },
          { kind: 'summon', everySeconds: 12, unit: 'walnutBomb', count: 2, level: 1, minCol: 2, maxCol: 5 },
        ],
      ],
    },
    // The world-3 bosses (step-3 plan Task 4, content design §2), the world-2 cadence: phase 1 one
    // attack every 9-12 s, phase 2 opens with its strike (the sandstorm / the rockfall) and runs
    // three patterns. Tunable start values: the level tasks tune hp (Pharaoh 5500-8000, Cactus 9000-13000 planned; 6200 shipped for the Cactus King, see the level ruling).
    sandPharaoh: {
      recharge: 0, hp: 7000, armor: 0, speed: 0.1,
      melee: { damage: 40, interval: 1.5, reach: 0.6 },
      maxStunSeconds: 1, stunFalloff: 0.5, stunWindowSeconds: 10, hitCap: 0.1,
      patterns: [
        { kind: 'shield', everySeconds: 0, atHealth: [0.5], seconds: 7, damageFactor: 0.5, bouncesStraight: false }, // the sand swirl
      ],
      phases: [
        [
          { kind: 'summon', everySeconds: 9, unit: 'desertZombie', count: 2, level: 1 },
          { kind: 'slam', everySeconds: 11, windupSeconds: 1.5, damage: 380, sideDamage: 160, reach: 0.6 },
        ],
        [
          { kind: 'strike', everySeconds: 6, windupSeconds: 2, target: 'tiles', count: 3, damage: 50, status: { kind: 'blind', seconds: 3 } }, // the sandstorm: three plants, wind-up 2 s
          { kind: 'summon', everySeconds: 5, unit: 'skeletonWarrior', count: 2, level: 2 }, // wrapped as mummies
          { kind: 'slam', everySeconds: 7, windupSeconds: 1.5, damage: 380, sideDamage: 160, reach: 0.6 },
        ],
      ],
    },
    cactusKing: {
      recharge: 0, hp: 6200, armor: 0, speed: 0,
      maxStunSeconds: 1, stunFalloff: 0.5, stunWindowSeconds: 10, hitCap: 0.1, col: 0, guardFactor: 0.5,
      patterns: [
        { kind: 'shield', everySeconds: 0, atHealth: [0.5], seconds: 8, damageFactor: 0.5, bouncesStraight: false }, // the spine armour
      ],
      phases: [
        [
          { kind: 'barrage', everySeconds: 9, count: 3, damage: 200, splash: 0.75, speed: 5 },
          { kind: 'summon', everySeconds: 12, unit: 'kernelPult', count: 2, level: 1, minCol: 1, maxCol: 4 },
        ],
        [
          { kind: 'strike', everySeconds: 6, windupSeconds: 2.5, target: 'tiles', count: 3, damage: 220 }, // the rockfall: boulders on three zombie tiles
          { kind: 'barrage', everySeconds: 7, count: 4, damage: 200, splash: 0.75, speed: 5 },
          { kind: 'summon', everySeconds: 12, unit: 'walnutBomb', count: 2, level: 1, minCol: 2, maxCol: 5 },
        ],
      ],
    },
    // The world-4 bosses (worlds-4 plan Task 4, content design §2, Rulings 8-9), the world-2/3
    // cadence: phase 1 one attack every 8-12 s, then each mark opens its phase with the strike (the
    // avalanche / the spore cloud). Tunable start values: the level tasks tune hp (Yeti 6500-9000,
    // Glowcap 10000-14000 planned).
    yeti: {
      // hp 10000, tuned from the stub's 7500 (guide 6500-9000): the expert's Yeti fight runs 2.5-2.7 min (the 2.5-5 target) at 10000, 1.8 min at 7500.
      recharge: 0, hp: 10000, armor: 0, speed: 0.1,
      melee: { damage: 40, interval: 1.5, reach: 0.6 },
      maxStunSeconds: 1, stunFalloff: 0.5, stunWindowSeconds: 10, hitCap: 0.1,
      patterns: [
        { kind: 'shield', everySeconds: 0, atHealth: [0.66, 0.33], seconds: 6, damageFactor: 0.5, bouncesStraight: true }, // the snow fort: pults answer it
      ],
      phases: [
        [
          { kind: 'summon', everySeconds: 8, unit: 'veryFastWalker', count: 3, level: 1 }, // snow pups
          { kind: 'slam', everySeconds: 11, windupSeconds: 1.5, damage: 380, sideDamage: 160, reach: 0.6 },
        ],
        [
          { kind: 'strike', everySeconds: 6, windupSeconds: 2, target: 'lanes', count: 1, damage: 80, status: { kind: 'stun', seconds: 2 } }, // the avalanche: one lane, wind-up 2 s
          { kind: 'summon', everySeconds: 5, unit: 'veryFastWalker', count: 2, level: 2 },
          { kind: 'slam', everySeconds: 7, windupSeconds: 1.5, damage: 380, sideDamage: 160, reach: 0.6 },
        ],
        [
          { kind: 'strike', everySeconds: 6, windupSeconds: 2, target: 'lanes', count: 2, damage: 80, status: { kind: 'stun', seconds: 2 } }, // two lanes
          { kind: 'summon', everySeconds: 5, unit: 'skeletonWarrior', count: 2, level: 2 },
          { kind: 'slam', everySeconds: 6, windupSeconds: 1.5, damage: 380, sideDamage: 160, reach: 0.6 },
        ],
      ],
    },
    glowcap: {
      // hp 19000, tuned from 12000 (guide 10000-14000): the expert's Glowcap fight runs 2.2 min at 14000 and 2.5-2.6 min at 19000 (the 2.5-5 target); the average player's fight 2.8 min.
      recharge: 0, hp: 19000, armor: 0, speed: 0,
      maxStunSeconds: 1, stunFalloff: 0.5, stunWindowSeconds: 10, hitCap: 0.1, col: 0, guardFactor: 0.5,
      patterns: [
        { kind: 'shield', everySeconds: 0, atHealth: [0.5], seconds: 8, damageFactor: 0.5, bouncesStraight: false }, // the cap plates
      ],
      phases: [
        [
          { kind: 'barrage', everySeconds: 9, count: 3, damage: 180, splash: 1.0, speed: 5 }, // spore bombs
          { kind: 'summon', everySeconds: 12, unit: 'peashooter', count: 2, level: 1, minCol: 1, maxCol: 4 },
        ],
        [
          { kind: 'strike', everySeconds: 6, windupSeconds: 2.5, target: 'tiles', count: 4, damage: 40, status: { kind: 'poison', seconds: 4, dps: 20 } }, // the spore cloud: four zombie tiles
          { kind: 'barrage', everySeconds: 7, count: 4, damage: 180, splash: 1.0, speed: 5 },
          { kind: 'summon', everySeconds: 14, unit: 'avocadoBunker', count: 1, level: 1, minCol: 2, maxCol: 5 },
        ],
      ],
    },
    // The world-5 bosses (worlds-5 plan Task 4, content design §2, Ruling 4): the spec's table numbers, the
    // plan's open pattern numbers. Tunable in Tasks 6-7 with hp (King 8000-11000, Sunflower 11000-15000).
    zombieKing: {
      recharge: 0, hp: 9000, armor: 0, speed: 0.1,
      // The same bare-hand blow as every walking boss (Titan, Yeti): its slam is the real attack; the stub's copy of the Yeti's block is kept on purpose.
      melee: { damage: 40, interval: 1.5, reach: 0.6 },
      maxStunSeconds: 1, stunFalloff: 0.5, stunWindowSeconds: 10, hitCap: 0.1,
      patterns: [
        { kind: 'shield', everySeconds: 0, atHealth: [0.66, 0.33], seconds: 7, damageFactor: 0.5, bouncesStraight: true }, // the crystal dome
      ],
      phases: [
        [
          { kind: 'summon', everySeconds: 8, unit: 'brainEater', count: 2, level: 2 },
          { kind: 'slam', everySeconds: 11, windupSeconds: 1.5, damage: 400, sideDamage: 180, reach: 0.6 }, // the scepter
        ],
        [
          { kind: 'strike', everySeconds: 6, windupSeconds: 2.5, target: 'tiles', count: 3, damage: 60, status: { kind: 'burn', seconds: 4, dps: 20 } }, // the lava pour: three tiles with plants
          { kind: 'summon', everySeconds: 8, unit: 'necromancer', count: 1, level: 1 },
          { kind: 'slam', everySeconds: 8, windupSeconds: 1.5, damage: 400, sideDamage: 180, reach: 0.6 },
        ],
        [
          { kind: 'strike', everySeconds: 6, windupSeconds: 2.5, target: 'lanes', count: 1, damage: 120, status: { kind: 'burn', seconds: 4, dps: 20 } }, // the lava pour: a whole lane
          { kind: 'summon', everySeconds: 7, unit: 'tridentZombie', count: 1, level: 1 },
          { kind: 'slam', everySeconds: 6, windupSeconds: 1.5, damage: 400, sideDamage: 180, reach: 0.6 },
        ],
      ],
    },
    kingSunflower: {
      recharge: 0, hp: 13000, armor: 0, speed: 0,
      maxStunSeconds: 1, stunFalloff: 0.5, stunWindowSeconds: 10, hitCap: 0.1, col: 0, guardFactor: 0.5,
      patterns: [
        { kind: 'shield', everySeconds: 0, atHealth: [0.66, 0.33], seconds: 8, damageFactor: 0.5, bouncesStraight: false }, // the petals
      ],
      phases: [
        [
          { kind: 'barrage', everySeconds: 9, count: 3, damage: 200, splash: 0, speed: 5 }, // the seed barrage
          { kind: 'summon', everySeconds: 12, unit: 'peashooter', count: 2, level: 1, minCol: 1, maxCol: 4 },
        ],
        [
          { kind: 'strike', everySeconds: 6, windupSeconds: 2.5, target: 'lanes', count: 1, damage: 100, status: { kind: 'burn', seconds: 3, dps: 15 } }, // the sunbeam: one lane
          { kind: 'barrage', everySeconds: 7, count: 4, damage: 200, splash: 0, speed: 5 },
          { kind: 'summon', everySeconds: 12, unit: 'walnutBomb', count: 2, level: 1, minCol: 2, maxCol: 5 },
        ],
        [
          { kind: 'strike', everySeconds: 6, windupSeconds: 2.5, target: 'lanes', count: 2, damage: 100, status: { kind: 'burn', seconds: 3, dps: 15 } }, // the sunbeam: two lanes
          { kind: 'barrage', everySeconds: 7, count: 4, damage: 200, splash: 0, speed: 5 },
          { kind: 'summon', everySeconds: 14, unit: 'pumpkinSquash', count: 1, level: 1, minCol: 2, maxCol: 5 },
        ],
      ],
    },
  },
  endless: {
    // Task 8, measured (tools/levels.ts --free, 200 seeds, four blocks): survive, the wave reached
    // by the beginner / average / expert 7 / 10-11 / 27-33; breakthrough, gardens broken about 3 for
    // every stand-in (garden 1 at 1500, not the battle's 6000: the review found it unbreakable).
    budgetBase: 250, budgetStep: 65, gapSeconds: 20, levelEvery: 5, bossEvery: 10,
    clockSeconds: 90, clockBonusSeconds: 45, gardenBaseHp: 1500, gardenHpStep: 0.15,
    spreadSeconds: 6, gardenMinCol: 1, gardenMaxCol: 7,
  },
  // Worlds machinery rulings 3, 5, 6: fog 5 tiles, ice ×1.6, lava 15 dps with a 2 s refreshing burn.
  twists: { fog: { reach: 5 }, ice: { speed: 1.6 }, lava: { dps: 15, burnSeconds: 2 } },
});

/** Seconds to whole ticks. */
export function seconds(s: number): number {
  return Math.round(s * TICKS_PER_SECOND);
}
