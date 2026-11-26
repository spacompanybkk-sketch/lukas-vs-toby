import { describe, expect, it } from 'vitest';
import { BALANCE, seconds } from '../../src/data/balance';
import { ALL_CARDS } from '../../src/data/units';
import { patternsOf } from '../../src/sim/boss';
import { Match, defaultConfig } from '../../src/sim/match';
import { COLS, PLANT_COLS } from '../../src/sim/types';
import type { BossConfig, Command, MatchConfig, SimEvent, Unit } from '../../src/sim/types';
import { place } from './helpers';

/**
 * The world-5 bosses' numbers (worlds-5 plan Task 4, content design §2, Rulings 3-4): the Zombie King
 * (p5-8, the zombies' boss, over its own lava) and King Sunflower (z5-8, the plants'). Like bossWorld4
 * these read the shipped rows, so the level tasks' hp tuning moves nothing here but the fights' lengths.
 */

const KING: BossConfig = { key: 'zombieKing', faction: 'zombies', lane: 2 };
const SUN: BossConfig = { key: 'kingSunflower', faction: 'plants', lane: 2 };
const king = BALANCE.bosses.zombieKing;
const sun = BALANCE.bosses.kingSunflower;
/** p5-8's lava as the content design lays it out ([lane, col] [2,4] [2,5] [0,6] [4,6] [1,3] [3,3]), as lawn tile indices. */
const LAVA = [[2, 4], [2, 5], [0, 6], [4, 6], [1, 3], [3, 3]].map(([lane, col]) => lane! * COLS + col!);

const SLAM = (everySeconds: number) => ({ kind: 'slam', everySeconds, windupSeconds: 1.5, damage: 400, sideDamage: 180, reach: 0.6 });

describe('the rows (content design §2, Ruling 4)', () => {
  it('the Zombie King: lane 2, speed 0.1, a crystal dome (x0.5, 7 s) that bounces straight shots at both marks', () => {
    expect([king.hp, king.speed, king.col, king.guardFactor]).toEqual([9000, 0.1, undefined, undefined]);
    expect(king.patterns.filter((p) => p.kind === 'shield')).toEqual([
      { kind: 'shield', everySeconds: 0, atHealth: [0.66, 0.33], seconds: 7, damageFactor: 0.5, bouncesStraight: true },
    ]);
    // The bare-hand blow is the Yeti's, chosen on purpose (the slam is the King's real attack).
    expect(king.melee).toEqual({ damage: 40, interval: 1.5, reach: 0.6 });
  });

  it('the Zombie King\'s three phases: brain eaters and a slam; the lava pour on tiles with a necromancer; on a lane with a trident zombie', () => {
    expect(king.phases).toHaveLength(3);
    expect(king.phases![0]).toEqual([
      { kind: 'summon', everySeconds: 8, unit: 'brainEater', count: 2, level: 2 },
      SLAM(11),
    ]);
    expect(king.phases![1]).toEqual([
      { kind: 'strike', everySeconds: 6, windupSeconds: 2.5, target: 'tiles', count: 3, damage: 60, status: { kind: 'burn', seconds: 4, dps: 20 } },
      { kind: 'summon', everySeconds: 8, unit: 'necromancer', count: 1, level: 1 },
      SLAM(8),
    ]);
    expect(king.phases![2]).toEqual([
      { kind: 'strike', everySeconds: 6, windupSeconds: 2.5, target: 'lanes', count: 1, damage: 120, status: { kind: 'burn', seconds: 4, dps: 20 } },
      { kind: 'summon', everySeconds: 7, unit: 'tridentZombie', count: 1, level: 1 },
      SLAM(6),
    ]);
  });

  it('King Sunflower: column 0, guard x0.5, petals (x0.5, 8 s, not straight-bouncing) at both marks', () => {
    expect([sun.hp, sun.speed, sun.col, sun.guardFactor]).toEqual([13000, 0, 0, 0.5]);
    expect(sun.patterns.filter((p) => p.kind === 'shield')).toEqual([
      { kind: 'shield', everySeconds: 0, atHealth: [0.66, 0.33], seconds: 8, damageFactor: 0.5, bouncesStraight: false },
    ]);
  });

  it('King Sunflower\'s phases: seeds and peashooters; a sunbeam on one lane with walnuts; on two lanes with pumpkins', () => {
    expect(sun.phases).toHaveLength(3);
    expect(sun.phases![0]).toEqual([
      { kind: 'barrage', everySeconds: 9, count: 3, damage: 200, splash: 0, speed: 5 },
      { kind: 'summon', everySeconds: 12, unit: 'peashooter', count: 2, level: 1, minCol: 1, maxCol: 4 },
    ]);
    expect(sun.phases![1]).toEqual([
      { kind: 'strike', everySeconds: 6, windupSeconds: 2.5, target: 'lanes', count: 1, damage: 100, status: { kind: 'burn', seconds: 3, dps: 15 } },
      { kind: 'barrage', everySeconds: 7, count: 4, damage: 200, splash: 0, speed: 5 },
      { kind: 'summon', everySeconds: 12, unit: 'walnutBomb', count: 2, level: 1, minCol: 2, maxCol: 5 },
    ]);
    expect(sun.phases![2]).toEqual([
      { kind: 'strike', everySeconds: 6, windupSeconds: 2.5, target: 'lanes', count: 2, damage: 100, status: { kind: 'burn', seconds: 3, dps: 15 } },
      { kind: 'barrage', everySeconds: 7, count: 4, damage: 200, splash: 0, speed: 5 },
      { kind: 'summon', everySeconds: 14, unit: 'pumpkinSquash', count: 1, level: 1, minCol: 2, maxCol: 5 },
    ]);
  });
});

// ---------------------------------------------------------------------------------------------

/** A boss level with every card and plenty of energy; no heroes, spells, income or sudden death. */
function bossConfig(boss: BossConfig, patch: Partial<MatchConfig> = {}, seed = 1): MatchConfig {
  return {
    ...defaultConfig(seed, BALANCE), mode: 'boss', boss,
    heroes: { plants: false, zombies: false }, spells: { plants: 0, zombies: 0 },
    incomeMultiplier: { plants: 0, zombies: 0 }, startEnergy: { plants: 5000, zombies: 5000 },
    cards: { plants: [...ALL_CARDS.plants], zombies: [...ALL_CARDS.zombies] },
    suddenDeath: false, ...patch,
  };
}

function level(boss: BossConfig, patch: Partial<MatchConfig> = {}, seed = 1): { m: Match; boss: () => Unit } {
  const m = new Match(bossConfig(boss, patch, seed), BALANCE);
  m.step();
  return { m, boss: () => m.state.units.find((u) => u.key === boss.key)! };
}

type StrikeEvent = Extract<SimEvent, { type: 'bossStrike' }>;

function untilStrike(m: Match, windup: boolean, limit = 30 * 20): SimEvent[] {
  for (let i = 0; i < limit; i++) {
    const events = m.step();
    if (events.some((e) => e.type === 'bossStrike' && e.windup === windup)) return events;
  }
  throw new Error('no strike');
}

const everyLane = (unit: 'walnutBomb' | 'skeletonWarrior', x: number): NonNullable<MatchConfig['prepared']> =>
  [0, 1, 2, 3, 4].map((lane) => ({ unit, faction: unit === 'walnutBomb' ? 'plants' as const : 'zombies' as const, lane, x, level: 1 }));


const withLava = (seed = 1): Partial<MatchConfig> => ({
  lawn: { ...defaultConfig(seed, BALANCE).lawn, lava: { tiles: LAVA, dps: BALANCE.twists.lava.dps, burnTicks: seconds(BALANCE.twists.lava.burnSeconds) } },
});

describe.each([['Zombie King', KING, king, 'zombies'], ['King Sunflower', SUN, sun, 'plants']] as const)('%s passes two marks', (_name, boss, row, _side) => {
  it('at 66% the shield goes up and phase 2 opens; at 33% again, phase 3; the shield never re-arms at a passed mark', () => {
    const { m, boss: b } = level(boss);
    for (let i = 0; i < 30 * 3; i++) m.step();
    b().hp = b().maxHp * 0.66 + 1;
    expect(m.step().some((e) => e.type === 'bossPhase')).toBe(false);
    b().hp = b().maxHp * 0.66;
    expect(m.step()).toContainEqual({ type: 'bossPhase', unitId: b().id, phase: 1 });
    const secs = (row.patterns[0] as { seconds: number }).seconds;
    expect(b().shieldLeft).toBe(seconds(secs));
    expect([b().phase, b().pattern]).toEqual([1, 0]);
    expect(patternsOf(row, 1)[0]!.kind).toBe('strike');
    expect(b().patternTimer).toBe(seconds(6) - 1);
    // Healed back above the first mark and hurt again: no second phase change, no second shield.
    for (let i = 0; i < seconds(secs + 1); i++) m.step();
    expect(b().shieldLeft).toBe(0);
    b().hp = b().maxHp * 0.62;
    const events: SimEvent[] = [];
    for (let i = 0; i < 30; i++) events.push(...m.step());
    expect(events.some((e) => e.type === 'bossPhase')).toBe(false);
    expect([b().phase, b().shieldLeft]).toEqual([1, 0]);
    b().hp = b().maxHp * 0.33;
    expect(m.step()).toContainEqual({ type: 'bossPhase', unitId: b().id, phase: 2 });
    expect(b().shieldLeft).toBe(seconds(secs));
    expect(patternsOf(row, 2)[0]!.kind).toBe('strike');
    for (let i = 0; i < seconds(secs + 1); i++) m.step();
    b().hp = b().maxHp * 0.1;
    expect(m.step().some((e) => e.type === 'bossPhase')).toBe(false);
    expect(b().shieldLeft).toBe(0);
  });
});

describe('the lava pour: announced, then struck', () => {
  /** Plants on a scatter of tiles (lanes 0-4, columns 2 and 5 only; Walnut Bombs, so they survive the fight's slam). */
  const scatter = (): NonNullable<MatchConfig['prepared']> =>
    [0, 1, 2, 3, 4].flatMap((lane) => [2.5, 5.5].map((x) => ({ unit: 'walnutBomb' as const, faction: 'plants' as const, lane, x, level: 1 })));

  it('phase 2 picks only tiles with plants, says so 2.5 s before, then hits 3 of them: 60 damage and 4 s of burn at 20 dps', () => {
    for (const seed of [1, 2, 3]) {
      const { m, boss } = level(KING, { prepared: scatter(), ...withLava(seed) }, seed);
      boss().hp = boss().maxHp * 0.6;
      m.step();
      const said = untilStrike(m, true).find((e): e is StrikeEvent => e.type === 'bossStrike')!;
      const announcedAt = m.state.tick;
      expect(said.tiles).toHaveLength(3);
      expect(new Set(said.tiles.map((t) => `${t.lane},${t.col}`)).size).toBe(3);
      for (const t of said.tiles) {
        const there = m.state.units.some((u) => u.faction === 'plants' && u.lane === t.lane && Math.floor(u.x) === t.col);
        expect([seed, t.lane, t.col, there]).toEqual([seed, t.lane, t.col, true]);
      }
      const struck = new Set(said.tiles.map((t) => `${t.lane},${t.col}`));
      let onTiles = new Set<number>();
      let blow: SimEvent[] = [];
      for (let i = 0; i < seconds(2.5) + 5 && blow.length === 0; i++) {
        onTiles = new Set(m.state.units.filter((u) => u.faction === 'plants' && struck.has(`${u.lane},${Math.floor(u.x)}`)).map((u) => u.id));
        const events = m.step();
        if (events.some((e) => e.type === 'bossStrike' && !e.windup)) blow = events;
      }
      expect(m.state.tick - announcedAt).toBe(seconds(2.5));
      expect(onTiles.size).toBeGreaterThan(0);
      for (const id of onTiles) {
        const u = m.state.units.find((x) => x.id === id)!;
        expect(blow.some((e) => e.type === 'statusApplied' && e.unitId === id && e.status === 'burn' && e.ticks === seconds(4)), `seed ${seed}`).toBe(true);
        expect([seed, u.burnDps, u.burn >= seconds(4) - 1 && u.burn <= seconds(4)]).toEqual([seed, 20, true]);
        const dmg = blow.find((e): e is Extract<SimEvent, { type: 'unitDamaged' }> => e.type === 'unitDamaged' && e.unitId === id && e.amount >= 20);
        expect(dmg?.amount).toBe(60 - u.armor);
      }
    }
  });

  it('phase 3 pours down a whole lane: ten tiles, 120 damage and the same burn', () => {
    const { m, boss } = level(KING, { prepared: everyLane('walnutBomb', 1.5), ...withLava() }, 1);
    boss().hp = boss().maxHp * 0.3;
    m.step();
    const said = untilStrike(m, true).find((e): e is StrikeEvent => e.type === 'bossStrike')!;
    const lanes = [...new Set(said.tiles.map((t) => t.lane))];
    expect(lanes).toHaveLength(1);
    expect(said.tiles).toHaveLength(10);
    const hit = untilStrike(m, false);
    for (const u of m.state.units.filter((x) => x.key === 'walnutBomb')) {
      const struck = lanes.includes(u.lane);
      expect([u.lane, u.maxHp - u.hp > 0]).toEqual([u.lane, struck]);
      expect(hit.some((e) => e.type === 'statusApplied' && e.unitId === u.id && e.status === 'burn' && e.ticks === seconds(4))).toBe(struck);
      if (struck) expect(hit.find((e) => e.type === 'unitDamaged' && e.unitId === u.id && e.amount >= 20)).toMatchObject({ amount: 120 - u.armor });
    }
  });
});

describe('the sunbeam: announced, then struck', () => {
  it('phase 2 takes one whole lane, 2.5 s after the warning: 100 damage and 3 s of burn at 15 dps', () => {
    for (const seed of [1, 2, 3]) {
      const { m, boss } = level(SUN, { prepared: everyLane('skeletonWarrior', 2.5) }, seed);
      boss().hp = boss().maxHp * 0.6;
      m.step();
      const said = untilStrike(m, true).find((e): e is StrikeEvent => e.type === 'bossStrike')!;
      const announcedAt = m.state.tick;
      const lanes = [...new Set(said.tiles.map((t) => t.lane))];
      expect(lanes).toHaveLength(1);
      expect(said.tiles).toHaveLength(10);
      const hit = untilStrike(m, false);
      expect(m.state.tick - announcedAt).toBe(seconds(2.5));
      for (const u of m.state.units.filter((x) => x.key === 'skeletonWarrior')) {
        const struck = lanes.includes(u.lane);
        expect(hit.some((e) => e.type === 'statusApplied' && e.unitId === u.id && e.status === 'burn' && e.ticks === seconds(3)), `seed ${seed} lane ${u.lane}`).toBe(struck);
        if (struck) {
          expect(u.burnDps).toBe(15);
          expect(hit.find((e) => e.type === 'unitDamaged' && e.unitId === u.id && e.amount >= 20)).toMatchObject({ amount: 100 - u.armor });
        }
      }
    }
  });

  it('phase 3 takes two lanes at once', () => {
    const { m, boss } = level(SUN, { prepared: everyLane('skeletonWarrior', 2.5) }, 1);
    boss().hp = boss().maxHp * 0.3;
    m.step();
    const said = untilStrike(m, true).find((e): e is StrikeEvent => e.type === 'bossStrike')!;
    expect(new Set(said.tiles.map((t) => t.lane)).size).toBe(2);
    expect(said.tiles).toHaveLength(20);
  });
});

describe('the Zombie King on its lava', () => {
  it('standing on [2,4] it burns, shield up or not; off the lava it burns no more', () => {
    const { m, boss } = level(KING, withLava());
    boss().x = 4.5;
    m.step();
    expect(boss().burn).toBeGreaterThan(0);
    const before = boss().hp;
    for (let i = 0; i < 30; i++) m.step();
    expect(boss().hp).toBeLessThan(before);
    // With the dome up the burn is still on it (and the flames still show: the status is what the view reads).
    boss().hp = boss().maxHp * 0.6;
    m.step();
    expect(boss().shieldLeft).toBeGreaterThan(0);
    expect(boss().burn).toBeGreaterThan(0);
    boss().x = 7.5;
    for (let i = 0; i < seconds(BALANCE.twists.lava.burnSeconds) + 5; i++) m.step();
    expect(boss().burn).toBe(0);
  });

  it('with no lava on the lawn it does not burn at [2,4]', () => {
    const { m, boss } = level(KING);
    boss().x = 4.5;
    for (let i = 0; i < 30; i++) m.step();
    expect(boss().burn).toBe(0);
  });
});

describe('the summons never land on an occupied tile', () => {
  it('King Sunflower\'s Walnut Bombs and Pumpkin Squashes skip plants and rocks', () => {
    const rocks: number[] = [];
    for (const lane of [0, 4]) for (let col = 2; col <= 4; col++) rocks.push(lane * PLANT_COLS + col);
    const prepared: NonNullable<MatchConfig['prepared']> = [1, 2, 3].flatMap((lane) =>
      [2, 3, 4].map((c) => ({ unit: 'sunflower' as const, faction: 'plants' as const, lane, x: c + 0.5, level: 1 })));
    for (const [hpFraction, key] of [[0.6, 'walnutBomb'], [0.3, 'pumpkinSquash']] as const) {
      for (const seed of [1, 2, 3, 4]) {
        const { m, boss } = level(SUN, { prepared, lawn: { ...defaultConfig(seed, BALANCE).lawn, rocks } }, seed);
        boss().hp = boss().maxHp * hpFraction;
        m.step();
        const occupied = new Set(m.state.units.filter((u) => u.faction === 'plants' && u.key !== 'kingSunflower').map((u) => `${u.lane},${Math.floor(u.x)}`));
        const landed: { lane: number; col: number }[] = [];
        for (let i = 0; i < seconds(70); i++) {
          boss().hp = Math.max(boss().hp, boss().maxHp * (hpFraction - 0.02)); // stay in the phase
          for (const e of m.step()) if (e.type === 'unitSpawned' && e.key === key) landed.push({ lane: e.lane, col: Math.floor(e.x) });
        }
        expect(landed.length, `${key} seed ${seed}`).toBeGreaterThan(0);
        for (const l of landed) {
          expect([key, seed, l.lane, l.col, occupied.has(`${l.lane},${l.col}`) || rocks.includes(l.lane * PLANT_COLS + l.col)]).toEqual([key, seed, l.lane, l.col, false]);
          occupied.add(`${l.lane},${l.col}`);
        }
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Scripted fights: a fixed list of commands (no bot, so no AI change can move them).

function commandsFor(boss: BossConfig): (t: number) => Command[] {
  if (boss.faction === 'zombies') {
    return (t) => {
      const out: Command[] = [];
      const k = (t / 100) | 0;
      if (t % 100 === 10) out.push(place('plants', k % 3 === 2 ? 'mangoPult' : k % 3 === 1 ? 'kernelPult' : 'peashooter', (k * 2) % 5, (t / 500 | 0) % 4));
      if (t % 450 === 40) out.push(place('plants', 'sunflower', (t / 450 | 0) % 5, 4));
      if (t % 600 === 300) out.push(place('plants', 'walnutBomb', 2, 6 - ((t / 600) | 0) % 2));
      return out;
    };
  }
  return (t) => {
    const out: Command[] = [];
    if (t % 60 === 20) out.push(place('zombies', (t / 60 | 0) % 3 === 0 ? 'skeletonWarrior' : 'brainEater', (t / 60 | 0) % 5, 0));
    if (t % 200 === 77) out.push(place('zombies', 'veryFastWalker', (t / 200 | 0) % 5, 0));
    return out;
  };
}

function fightConfig(boss: BossConfig, seed: number): MatchConfig {
  const c: MatchConfig = {
    ...defaultConfig(seed, BALANCE), mode: 'boss', boss, spells: { plants: 0, zombies: 0 }, heroes: { plants: false, zombies: false },
    startEnergy: { plants: 600, zombies: 400 },
  };
  // The scripted fight is a fixed list of commands, not a defence: with a boss's tuned hp the fight runs long
  // enough that the zombie base (default hp) falls before the second mark, so both bases are large enough for the boss's hp to decide it.
  if (boss.faction === 'zombies') { c.baseHp = { plants: 40_000, zombies: 40_000 }; c.lawn = { ...c.lawn, ...withLava(seed).lawn }; }
  if (boss.faction === 'plants') {
    c.incomeMultiplier = { ...c.incomeMultiplier, zombies: 2 };
    c.baseHp = { ...c.baseHp, zombies: 20_000 };
    c.prepared = [
      { unit: 'peashooter', faction: 'plants', lane: 0, x: 3.5, level: 1 },
      { unit: 'peashooter', faction: 'plants', lane: 4, x: 3.5, level: 1 },
    ];
  }
  return c;
}

interface Fight { m: Match; phases: number; strikes: number; snapAt: number; snapshot: string | null }

/** Plays the scripted fight to its end; snapshots at tick `at`, or at the 10th step of the first strike wind-up (`at` 'windup'), or at the first step the shield is up (`at` 'shield'). */
function fight(boss: BossConfig, seed: number, at: number | 'windup' | 'shield', from?: Match): Fight {
  const m = from ?? new Match(fightConfig(boss, seed), BALANCE);
  const commandsAt = commandsFor(boss);
  let phases = 0;
  let strikes = 0;
  let snapshot: string | null = null;
  let snapAt = -1;
  let windupSeen = -1;
  while (m.state.winner === null && m.state.tick < 14_400) {
    for (const e of m.step(commandsAt(m.state.tick))) {
      if (e.type === 'bossPhase') phases += 1;
      if (e.type === 'bossStrike' && !e.windup) strikes += 1;
      if (e.type === 'bossStrike' && e.windup && windupSeen < 0) windupSeen = m.state.tick;
    }
    const shielded = m.state.units.some((u) => u.key === boss.key && u.shieldLeft > 0);
    const due = at === 'windup' ? windupSeen >= 0 && m.state.tick === windupSeen + 10 : at === 'shield' ? shielded : m.state.tick === at;
    if (snapshot === null && due && from === undefined) {
      snapshot = JSON.stringify(m.snapshot());
      snapAt = m.state.tick;
    }
  }
  return { m, phases, strikes, snapAt, snapshot };
}

describe('scripted fights end, pass the marks, and restore from a snapshot to the same end', () => {
  it.each([
    ['zombieKing', 1, KING, 2], ['zombieKing', 2, KING, 2], ['kingSunflower', 1, SUN, 2], ['kingSunflower', 2, SUN, 2],
  ] as const)('%s, seed %i', (key, seed, boss, marks) => {
    for (const at of [1500, 'windup', 'shield'] as const) {
      const a = fight(boss, seed, at);
      expect(a.m.state.winner, `${key} ${seed} ends`).not.toBeNull();
      expect(a.phases).toBe(marks);
      expect(a.strikes).toBeGreaterThan(0);
      expect(a.snapshot, `${key} ${seed} snapshot at ${String(at)}`).not.toBeNull();
      const restored = Match.restore(JSON.parse(a.snapshot!), BALANCE);
      expect(restored.state.tick).toBe(a.snapAt);
      if (at === 'windup') expect(restored.state.units.find((u) => u.key === key)!.strikeTiles.length).toBeGreaterThan(0);
      if (at === 'shield') expect(restored.state.units.find((u) => u.key === key)!.shieldLeft).toBeGreaterThan(0);
      const b = fight(boss, seed, at, restored);
      expect([b.m.state.tick, b.m.state.winner, b.m.hash()]).toEqual([a.m.state.tick, a.m.state.winner, a.m.hash()]);
    }
  });
});
