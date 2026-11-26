import { describe, expect, it } from 'vitest';
import { levelConfig } from '../../src/adventure/campaign';
import { LEVELS, levelsFor } from '../../src/adventure/levels';
import { Z5 } from '../../src/adventure/levels/z5';
import { playIdle, standInSave } from '../../src/ai/levelChecks';
import { BALANCE, seconds } from '../../src/data/balance';
import { ALL_CARDS, factionOf } from '../../src/data/units';
import { newSave } from '../../src/progress/save';
import { Match } from '../../src/sim/match';
import { checkLevel } from '../../src/sim/script';
import { LANES, PLANT_COLS } from '../../src/sim/types';

/**
 * The Backyard finale for the zombies (worlds-5 plan Task 7, content design §1 Step 5): kinds, all ten
 * zombie cards on every level (a conveyor its belt of ten), no twist, no unlocks, the clocks, the
 * growing garden of z5-5 and the regrowing one of z5-1, and King Sunflower at z5-8. The tuned numbers
 * (computer incomes, bases) are not pinned here: `tools/levels.ts --world 5` measures them.
 *
 * Clocks (pinned below): z5-3, z5-5 and z5-6 run 300, 330 and 300 s, not the designed 240, 270 and 240 s
 * (eased for a five-year-old, Michal 2026-11-25: the child stand-in is clock-bound there; recorded in the
 * spec's "Shipped values" table).
 */
const TABLE = [
  { kind: 'battle', seconds: null },
  { kind: 'battle', seconds: null },
  { kind: 'breakthrough', seconds: 300 },
  { kind: 'battle', seconds: null },
  { kind: 'conveyor', seconds: 330 },
  { kind: 'breakthrough', seconds: 300 },
  { kind: 'battle', seconds: null },
  { kind: 'boss', seconds: null },
] as const;

const tile = (lane: number, col: number) => `${lane},${col}`;

describe('the Backyard finale for the zombies (z5-1 … z5-8)', () => {
  const levels = levelsFor('zombies', 5);

  it('has z5-1 … z5-8 in order, all zombies in world 5; z5-8 is the zombies\' last level', () => {
    expect(levels.map((l) => l.id)).toEqual(Array.from({ length: 8 }, (_, i) => `z5-${i + 1}`));
    expect(Z5.every((l) => l.world === 5 && l.side === 'zombies')).toBe(true);
    const zombies = LEVELS.filter((l) => l.side === 'zombies');
    expect(zombies.at(-1)!.id).toBe('z5-8');
  });

  it('follows the table: kinds, all ten cards, clocks, no twist, no unlocks, spells everywhere', () => {
    levels.forEach((l, i) => {
      const row = TABLE[i]!;
      expect(l.kind, l.id).toBe(row.kind);
      expect(l.twist, l.id).toBeUndefined();
      expect(l.cards, l.id).toEqual(ALL_CARDS.zombies);
      if (l.kind === 'conveyor') expect(l.belt?.cards, l.id).toEqual(ALL_CARDS.zombies);
      expect(l.seconds, l.id).toBe(row.seconds);
      expect(l.unlocks, l.id).toBeNull();
      expect(l.spells, l.id).toBe(true);
      expect(l.boss !== null, l.id).toBe(l.kind === 'boss');
    });
  });

  it('is the Backyard\'s plain lawn: no fog, rocks, ice or lava reach the match', () => {
    for (const l of levels) {
      const lawn = levelConfig(l, standInSave('average', l), 1).lawn;
      expect(lawn?.fog ?? null, l.id).toBeNull();
      expect(lawn?.rocks ?? [], l.id).toHaveLength(0);
      expect(lawn?.ice ?? null, l.id).toBeNull();
      expect(lawn?.lava?.tiles ?? [], l.id).toHaveLength(0);
    }
  });

  it('everything scripted is a plant on a plant tile; no two prepared plants share a tile', () => {
    for (const l of levels) {
      for (const s of [...l.waves, ...l.prepared]) {
        expect(factionOf(s.unit), `${l.id} ${s.unit}`).toBe('plants');
        expect(s.lane >= 0 && s.lane < LANES, `${l.id} lane ${s.lane}`).toBe(true);
        expect(s.col !== undefined && s.col >= 0 && s.col < PLANT_COLS, `${l.id} col ${String(s.col)}`).toBe(true);
      }
      const tiles = l.prepared.map((s) => tile(s.lane, s.col!));
      expect(new Set(tiles).size, l.id).toBe(tiles.length);
    }
  });

  it('regrowth (z5-1, z5-5) asks for every tile once and never lands on the starting garden', () => {
    for (const l of levels) {
      const tiles = [...l.prepared, ...l.waves].map((s) => tile(s.lane, s.col!));
      expect(tiles.filter((t, i) => tiles.indexOf(t) !== i), l.id).toEqual([]);
    }
  });

  it('z5-1: a Peashooter, Torchwood and Avocado Bunker garden that regrows every 40 s', () => {
    const l = levels[0]!;
    expect(new Set(l.prepared.map((s) => s.unit))).toEqual(new Set(['peashooter', 'torchwood', 'avocadoBunker']));
    expect(l.opponent).toBeNull();
    expect([...l.waves].map((s) => s.at).sort((a, b) => a - b)).toEqual([40, 80, 120, 160, 200, 240]);
    expect(new Set(l.waves.map((s) => s.unit))).toEqual(new Set(['peashooter', 'torchwood', 'avocadoBunker']));
  });

  it('z5-5 grows as z4-5 does: Peashooters from 20 s on the next free tile, all arriving before the clock', () => {
    const l = levels[4]!;
    expect(l.prepared.map((s) => tile(s.lane, s.col!))).toEqual(['1,2', '3,2', '2,3']);
    expect(l.waves.length).toBeGreaterThan(0);
    expect(l.waves.every((s) => s.unit === 'peashooter')).toBe(true);
    const at = l.waves.map((s) => s.at);
    expect(at[0]).toBe(20);
    expect(at.every((t, i) => i === 0 || t > at[i - 1]!)).toBe(true);
    expect(at.at(-1)!).toBeLessThan(l.seconds!);
    expect(l.waves.slice(0, 7).map((s) => tile(s.lane, s.col!))).toEqual(['1,1', '1,0', '1,4', '1,5', '1,3', '1,6', '1,7']);
  });

  it('z5-5 plays out: every wave arrives on a free tile (none skipped) with no zombie in the way', () => {
    // A huge zombie base lets the whole clock run (the garden's stray shots end an idle match early).
    const l = { ...levels[4]!, baseHp: { ...levels[4]!.baseHp, zombies: 1_000_000 } };
    const m = new Match(levelConfig(l, standInSave('average', l), 1));
    let spawned = 0;
    let skipped = 0;
    for (let i = 0; i < seconds(l.seconds!) - 1; i++) {
      for (const e of m.step()) {
        if (e.type === 'waveSpawned') spawned++;
        if (e.type === 'waveSkipped') skipped++;
      }
    }
    expect([spawned, skipped]).toEqual([l.waves.length, 0]);
  });

  it('z5-3 and z5-6 are the walls: mines at column 6 with Squashes, Bunkers at column 5 with fire behind', () => {
    const z53 = levels[2]!;
    expect(z53.prepared.filter((s) => s.unit === 'potatoMine').map((s) => tile(s.lane, s.col!))).toEqual([0, 1, 2, 3, 4].map((lane) => tile(lane, 6)));
    expect(z53.prepared.filter((s) => s.unit === 'pumpkinSquash').map((s) => tile(s.lane, s.col!))).toEqual(['1,4', '3,4']);
    const z56 = levels[5]!;
    expect(z56.prepared.filter((s) => s.unit === 'avocadoBunker').map((s) => tile(s.lane, s.col!))).toEqual([0, 1, 2, 3, 4].map((lane) => tile(lane, 5)));
    const behind = (unit: string) => z56.prepared.filter((s) => s.unit === unit).map((s) => s.lane).sort();
    expect(behind('torchwood')).toEqual([1, 2, 3]);
    expect(behind('peashooter')).toEqual([1, 2, 3]);
  });

  it('every level passes checkLevel for a fresh player, the one who reaches it, and one holding every card', () => {
    for (const l of levels) {
      const fresh = newSave('p02', 'Kid', 'brainEater', 0);
      const all = { ...fresh, zombies: { ...fresh.zombies, unlocked: [...ALL_CARDS.zombies] } };
      for (const save of [fresh, standInSave('average', l), all]) {
        const c = levelConfig(l, save, 3);
        expect(() => checkLevel(c, BALANCE), l.id).not.toThrow();
        expect(() => new Match(c), l.id).not.toThrow();
      }
      expect(levelConfig(l, standInSave('beginner', l), 3).cards.zombies, l.id).toEqual(l.cards);
    }
  });

  it('the plant base can be hurt on every level (the zombies\' hold-outs are races)', () => {
    for (const l of levels) expect(levelConfig(l, standInSave('average', l), 1).invulnerableBase, l.id).toBeNull();
  });

  it('a level\'s own base health is a whole number from 1 and reaches the match', () => {
    for (const l of levels) {
      const c = levelConfig(l, standInSave('average', l), 1);
      for (const side of ['plants', 'zombies'] as const) {
        const hp = l.baseHp?.[side];
        if (hp !== undefined) expect(Number.isInteger(hp) && hp >= 1, `${l.id} ${hp}`).toBe(true);
        expect(c.baseHp[side], `${l.id} ${side}`).toBe(hp ?? BALANCE.baseHp);
      }
    }
  });

  it('the computers play the plants\' cards only (the Squash too); a battle has one on z5-2, 4 and 7, the others none', () => {
    for (const l of levels) {
      expect(l.opponent !== null, l.id).toBe(l.n === 2 || l.n === 4 || l.n === 7);
      if (l.opponent !== null) {
        expect(l.opponent.skill, l.id).toBe('easy');
        for (const k of l.opponent.cards) expect(factionOf(k), `${l.id} ${k}`).toBe('plants');
        expect(l.opponent.cards.includes('pumpkinSquash'), l.id).toBe(true);
      }
    }
    expect(levels[3]!.opponent!.cards).toEqual(ALL_CARDS.plants);
    expect(levels[6]!.opponent!.cards).toEqual(ALL_CARDS.plants);
  });

  it('z5-8: King Sunflower stands in lane 2; Peashooters at [0,3] [4,3], Torchwoods at [0,2] [4,2]', () => {
    const l = levels[7]!;
    expect(l.boss).toEqual({ key: 'kingSunflower', lane: 2 });
    const c = levelConfig(l, standInSave('average', l), 1);
    expect(c.boss).toMatchObject({ key: 'kingSunflower', lane: 2 });
    expect(l.prepared.filter((s) => s.unit === 'peashooter').map((s) => tile(s.lane, s.col!))).toEqual(['0,3', '4,3']);
    expect(l.prepared.filter((s) => s.unit === 'torchwood').map((s) => tile(s.lane, s.col!))).toEqual(['0,2', '4,2']);
    expect(l.baseHp?.plants).toBeUndefined();
  });

  // A child who does nothing loses every level of the Backyard.
  it('an idle player loses every level (20 seeds)', () => {
    for (const l of levels) {
      const results = Array.from({ length: 20 }, (_, k) => playIdle(l, k + 1));
      expect(results.every((r) => r.end !== 'none'), `${l.id} ends`).toBe(true);
      expect(results.filter((r) => r.won).length, l.id).toBe(0);
    }
  }, 240_000);
});
