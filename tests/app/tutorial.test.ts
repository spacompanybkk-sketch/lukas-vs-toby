import { describe, expect, it } from 'vitest';
import { levelById } from '../../src/adventure/levels';
import { TEACHES } from '../../src/adventure/levels/teaches';
import { BattleController } from '../../src/app/BattleController';
import { levelOptions, prepareLevel } from '../../src/app/levelSession';
import { MISSING_HOLD_SECONDS, rememberTaught, stepsToTeach } from '../../src/app/tutorial';
import { seconds } from '../../src/data/balance';
import { MAX_TEACHED, newSave } from '../../src/progress/save';
import { W2 } from './world2Lessons';
import { CLUMP, W3, w3Controller, w3Save } from './world3Lessons';
import { W4, w4Controller } from './world4Lessons';
import { W5 } from './world5Lessons';
import { spawnUnit } from '../../src/sim/spawn';
import type { Save } from '../../src/progress/save';
import type { Faction } from '../../src/sim/types';

// Task 6: the tutorial — the glove's steps, the hold, the ignored taps, remembering.

function saveFor(side: Faction): Save {
  return newSave(side === 'plants' ? 'p01' : 'p02', 'Kid', 'peashooter', 0);
}

/** A level with its whole tutorial (a fresh save). */
function taught(id: string, seed = 3, save?: Save): BattleController {
  const def = levelById(id)!;
  const me = save ?? saveFor(def.side);
  return new BattleController(levelOptions({ ...prepareLevel(def, me, seed), teach: stepsToTeach(def.teaches, me) }));
}

const run = (c: BattleController, n: number): void => { for (let i = 0; i < n; i++) c.step(); };
const tick = (c: BattleController): number => c.match.state.tick;
const plantAt = (c: BattleController, lane: number, col: number) =>
  c.match.state.units.find((u) => u.faction === 'plants' && u.lane === lane && Math.floor(u.x) === col);

describe('the lessons', () => {
  it('levels 1–3 of each side teach from the start; level 2 the hero, level 4 the spells', () => {
    for (const id of ['p1-1', 'p1-2', 'p1-3', 'z1-1', 'z1-2', 'z1-3']) {
      expect(levelById(id)!.teaches?.[0]).toMatchObject({ show: 'card' });
      expect(levelById(id)!.teaches?.[0]?.after).toBeUndefined();
    }
    expect(levelById('p1-2')!.teaches?.at(-1)).toMatchObject({ show: 'hero', after: 'hero' });
    expect(levelById('z1-2')!.teaches?.at(-1)).toMatchObject({ show: 'hero', after: 'hero' });
    expect(levelById('p1-4')!.teaches).toEqual([expect.objectContaining({ show: 'spell', index: 0, after: 'spell' })]);
    expect(levelById('z1-4')!.teaches).toEqual([expect.objectContaining({ show: 'spell', index: 0, after: 'spell' })]);
    expect(levelById('p1-3')!.teaches?.at(-1)).toMatchObject({ show: 'unit', until: 'merged' });
    expect(levelById('z1-3')!.teaches?.at(-1)).toMatchObject({ show: 'unit', until: 'merged' });
    // The conveyor levels teach the belt: a belt card, then a tile.
    for (const id of ['p1-5', 'z1-5']) {
      expect(levelById(id)!.teaches?.map((t) => `${t.show} ${t.until}`), id).toEqual(['belt selected', 'belt-tile placed']);
    }
  });

  it('every step names a card its level deals, a tile on the lawn, an id unique across levels', () => {
    const ids = new Set<string>();
    for (const [id, steps] of Object.entries(TEACHES)) {
      // A world-2 or world-3 lesson written ahead of its level file is checked against its stand-in.
      const def = levelById(id) ?? W2[id] ?? W3[id] ?? W4[id] ?? W5[id]!;
      expect(def, id).toBeDefined();
      for (const s of steps) {
        expect(ids.has(s.id), s.id).toBe(false);
        ids.add(s.id);
        expect(s.id.length).toBeLessThanOrEqual(64);
        if (s.show === 'card' || s.show === 'tile' || s.show === 'unit') expect(def.cards).toContain(s.card);
        if (s.show === 'belt' || s.show === 'belt-tile') expect(def.kind, s.id).toBe('conveyor');
        if (s.show === 'tile' || s.show === 'belt-tile') {
          expect(s.lane).toBeGreaterThanOrEqual(0);
          expect(s.lane).toBeLessThan(5);
          expect(s.col).toBeLessThan(def.side === 'plants' ? 8 : 10);
        }
      }
    }
    expect(ids.size).toBeLessThan(MAX_TEACHED);
  });

  it('a step done once is not shown again; a replay or a guest sees them all', () => {
    const def = levelById('p1-1')!;
    const save = { ...saveFor('plants'), teached: ['p1-1.card'] };
    expect(stepsToTeach(def.teaches, save).map((s) => s.id)).toEqual(['p1-1.tile']);
    expect(stepsToTeach(def.teaches, save, true).map((s) => s.id)).toEqual(['p1-1.card', 'p1-1.tile']);
    expect(stepsToTeach(def.teaches, null).map((s) => s.id)).toEqual(['p1-1.card', 'p1-1.tile']);
    expect(stepsToTeach(null, save)).toEqual([]);
  });

  it('rememberTaught adds a step once and keeps the newest MAX_TEACHED', () => {
    const save = saveFor('plants');
    const once = rememberTaught(save, 'a');
    expect(once.teached).toEqual(['a']);
    expect(rememberTaught(once, 'a')).toBe(once);
    const full = { ...save, teached: Array.from({ length: MAX_TEACHED }, (_, i) => `s${i}`) };
    const more = rememberTaught(full, 'new');
    expect(more.teached).toHaveLength(MAX_TEACHED);
    expect(more.teached[0]).toBe('s1');
    expect(more.teached.at(-1)).toBe('new');
  });

  it('a level with every step done has no tutorial: it plays as before', () => {
    const save = { ...saveFor('plants'), teached: ['p1-1.card', 'p1-1.tile'] };
    const c = taught('p1-1', 3, save);
    expect(c.tutorial).toBeNull();
    expect(c.hud.selected.peek()).toBe('peashooter');
    run(c, 10);
    expect(tick(c)).toBe(10);
  });
});

describe('p1-1 by the glove', () => {
  it('the glove points at the card; nothing is picked; the match holds after its first tick', () => {
    const c = taught('p1-1');
    expect(c.hud.selected.peek()).toBeNull();
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'card', card: 'peashooter' }, step: 'p1-1.card' });
    c.step(); // tick 0: the level's opening step runs (a prepared garden would come on)
    expect(tick(c)).toBe(1);
    run(c, seconds(30));
    expect(tick(c)).toBe(1);
    expect(c.hud.seconds.peek()).toBe(0);
    expect(c.tutorial!.glove.peek()?.holding).toBe(true);
  });

  it('wrong taps do nothing and make no buzz', () => {
    const c = taught('p1-1');
    run(c, 5);
    expect(c.click({ lane: 2, col: 1 }, null)).toBe('ignored');
    c.toggleShovel();
    expect(c.hud.shovel.peek()).toBe(false);
    c.selectHero(true);
    c.hotkey('Escape');
    c.hotkey('h');
    run(c, 5);
    expect(c.hud.denied.peek()).toBe(0);
    expect(c.match.state.units).toHaveLength(0);
    expect(tick(c)).toBe(1);
    expect(c.tutorial!.current?.id).toBe('p1-1.card');
  });

  it('the card, then the tile: the plant grows, the steps are done, the match goes on', () => {
    const c = taught('p1-1');
    run(c, 3);
    c.select('peashooter');
    expect(c.tutorial!.taught.peek()).toEqual(['p1-1.card']);
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'tile', lane: 2, col: 1 }, holding: true });
    expect(c.click({ lane: 2, col: 4 }, null)).toBe('ignored'); // not the marked tile
    expect(c.click({ lane: 0, col: 1 }, null)).toBe('ignored');
    expect(c.hud.denied.peek()).toBe(0);
    run(c, 10);
    expect(tick(c)).toBe(1);
    expect(c.click({ lane: 2, col: 1 }, null)).toBeNull();
    c.step(); // the tick that carries the tap
    expect(plantAt(c, 2, 1)?.key).toBe('peashooter');
    expect(c.tutorial!.taught.peek()).toEqual(['p1-1.card', 'p1-1.tile']);
    expect(c.tutorial!.glove.peek()).toBeNull();
    run(c, 30);
    expect(tick(c)).toBe(32);
  });

  it('a card not usable yet (recharging, too dear): no glove, no hold - the match runs; armed the moment it is usable', () => {
    const c = taught('p1-3');
    run(c, 2);
    c.select('peashooter');
    c.click({ lane: 2, col: 1 }, null);
    c.step();
    // 90 energy left and the card recharging: the merge card is not usable.
    expect(c.tutorial!.current?.id).toBe('p1-3.merge-card');
    expect(c.tutorial!.glove.peek()).toBeNull();
    expect(c.tutorial!.holding).toBe(false);
    const at = tick(c);
    run(c, 3);
    expect(tick(c)).toBe(at + 3);
    while (!c.tutorial!.holding) {
      expect(c.tutorial!.glove.peek()).toBeNull();
      c.step();
      expect(tick(c)).toBeLessThan(at + seconds(30));
    }
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'card', card: 'peashooter' }, holding: true });
    const held = tick(c);
    run(c, 20);
    expect(tick(c)).toBe(held);
  });

  it('an armed step whose action stops being possible lets go after MISSING_HOLD_SECONDS, then arms again', () => {
    const c = taught('p1-1');
    c.step();
    expect(c.tutorial!.holding).toBe(true);
    const energy = c.match.state.players.plants.energy;
    c.match.state.players.plants.energy = 0; // the card is too dear now (a test's hand: nothing in play does this while held)
    const at = tick(c);
    run(c, seconds(MISSING_HOLD_SECONDS) - 1);
    expect(tick(c)).toBe(at);
    run(c, 2);
    expect(c.tutorial!.holding).toBe(false);
    expect(c.tutorial!.glove.peek()).toBeNull();
    run(c, 3);
    expect(tick(c)).toBeGreaterThan(at);
    c.match.state.players.plants.energy = energy;
    c.step();
    expect(c.tutorial!.holding).toBe(true);
  });

  it('the tile step wants the marked tile: a plant elsewhere does not end it; a taken marked tile re-points in its lane', () => {
    const c = taught('p1-1');
    c.step();
    c.select('peashooter');
    // Not held for a moment (a test's hand): the child plants elsewhere.
    c.match.state.players.plants.energy = 0;
    run(c, seconds(MISSING_HOLD_SECONDS) + 1);
    c.match.state.players.plants.energy = 500;
    expect(c.tutorial!.holding).toBe(false);
    expect(c.click({ lane: 4, col: 3 }, null)).toBeNull();
    c.step();
    expect(plantAt(c, 4, 3)?.key).toBe('peashooter');
    expect(c.tutorial!.current?.id).toBe('p1-1.tile');
    // The marked tile (2, 1) taken: the glove points at the nearest free tile of lane 2.
    while ((c.match.state.players.plants.recharge.peashooter ?? 0) > 0) c.step();
    c.match.state.players.plants.energy = 500;
    spawnUnit(c.match.state, c.match.balance, 'walnutBomb', 2, 1.5);
    c.step();
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'tile', lane: 2, col: 0 }, holding: true });
    expect(c.click({ lane: 2, col: 1 }, null)).toBe('ignored');
    expect(c.click({ lane: 2, col: 0 }, null)).toBeNull();
    c.step();
    expect(c.tutorial!.current).toBeNull();
  });

  it('merging: the card, then the unit with the level-up arrow; done on the merge', () => {
    const c = taught('p1-3');
    run(c, 2);
    c.select('peashooter');
    c.click({ lane: 2, col: 1 }, null);
    c.step();
    run(c, seconds(25));
    expect(c.tutorial!.current?.id).toBe('p1-3.merge-card');
    c.select('peashooter');
    const pea = plantAt(c, 2, 1)!;
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'unit', unitId: pea.id }, holding: true });
    expect(c.mergeCue()).toBe('peashooter');
    expect(c.click({ lane: 2, col: 3 }, null)).toBe('ignored'); // a new plant elsewhere is not the step
    expect(c.click({ lane: 2, col: 1 }, pea.id)).toBeNull();
    c.step();
    expect(pea.level).toBe(2);
    expect(c.tutorial!.current).toBeNull();
    expect(c.tutorial!.taught.peek()).toEqual(['p1-3.card', 'p1-3.tile', 'p1-3.merge-card', 'p1-3.merge']);
  });

  it('z1-3: the Brain Eater card is still selected after the send, and tapping it again (the zombie tray re-selects, never deselects) ends merge-card', () => {
    const c = taught('z1-3');
    run(c, 2);
    c.select('brainEater');
    expect(c.click({ lane: 2, col: 9 }, null)).toBeNull();
    c.step();
    run(c, seconds(25));
    expect(c.hud.selected.peek()).toBe('brainEater');
    expect(c.tutorial!.current?.id).toBe('z1-3.merge-card');
    c.select('brainEater'); // the tray's click on the already-picked card
    c.step();
    expect(c.hud.selected.peek()).toBe('brainEater');
    expect(c.tutorial!.current?.id).toBe('z1-3.merge');
  });

  it('the held merge: a pointer on the plant\'s head or arrow over a free tile behind merges, and the preview shows the plant\'s tile', () => {
    const c = taught('p1-3');
    run(c, 2);
    c.select('peashooter');
    c.click({ lane: 2, col: 1 }, null);
    c.step();
    run(c, seconds(25));
    c.select('peashooter');
    const pea = plantAt(c, 2, 1)!;
    expect(c.tutorial!.holding).toBe(true);
    // The head (lane 1) and the arrow (lane 0) stand over free grass the card could take, but the step would ignore it there.
    for (const behind of [{ lane: 1, col: 1 }, { lane: 0, col: 1 }]) {
      expect(plantAt(c, behind.lane, behind.col)).toBeUndefined();
      expect(c.aimAt(pea.id, behind), `lane ${behind.lane}`).toEqual({ lane: 2, col: 1 });
      expect(c.hover({ lane: 2, col: 1 }, pea.id)).toMatchObject({ unit: 'peashooter', lane: 2, col: 1, ok: true, mergeTargetId: pea.id });
    }
    expect(c.click(c.aimAt(pea.id, { lane: 1, col: 1 }), pea.id)).toBeNull();
    c.step();
    expect(pea.level).toBe(2);
    expect(plantAt(c, 1, 1)).toBeUndefined();
    expect(c.hud.denied.peek()).toBe(0);
    expect(c.tutorial!.current).toBeNull();
    // Nothing held any more: the free tile behind wins again.
    while ((c.match.state.players.plants.recharge.peashooter ?? 0) > 0) c.step();
    c.match.state.players.plants.energy = 500;
    c.select('peashooter');
    expect(c.aimAt(pea.id, { lane: 1, col: 1 })).toBeNull();
  });
});

describe('p1-2: the Sunflower pays', () => {
  it('the first Sunflower payout after its step pulses the energy counter once (sunPulse 0 -> 1)', () => {
    const c = taught('p1-2');
    c.step();
    c.select('sunflower');
    c.click({ lane: 1, col: 0 }, null);
    c.step();
    expect(c.tutorial!.sunPulse.peek()).toBe(0);
    c.select('peashooter');
    c.click({ lane: 1, col: 1 }, null);
    c.step();
    let paidAt = -1;
    for (let i = 0; i < seconds(40) && paidAt < 0; i++) {
      const ev = c.step();
      if (ev.some((e) => e.type === 'energyGained' && e.source === 'sunflower' && e.faction === 'plants')) paidAt = i;
    }
    expect(paidAt).toBeGreaterThanOrEqual(0);
    expect(c.tutorial!.sunPulse.peek()).toBe(1);
  });
});

describe('the conveyor levels by the glove', () => {
  it('p1-5: no glove until a card is on the belt; then the front belt card, then the tile; the plant grows', () => {
    const c = taught('p1-5');
    expect(c.tutorial!.glove.peek()).toBeNull(); // the belt is empty before the first tick
    c.step();
    const front = c.match.state.belt[0]!;
    expect(front).toBeDefined();
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'card', card: front }, step: 'p1-5.belt', holding: true });
    run(c, seconds(10));
    expect(tick(c)).toBe(1); // held: the belt does not move on
    expect(c.click({ lane: 2, col: 1 }, null)).toBe('ignored');
    c.selectBelt(0);
    expect(c.tutorial!.taught.peek()).toEqual(['p1-5.belt']);
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'tile', lane: 2, col: 1 }, step: 'p1-5.belt-tile', holding: true });
    expect(c.click({ lane: 3, col: 1 }, null)).toBe('ignored');
    expect(c.click({ lane: 2, col: 5 }, null)).toBe('ignored');
    expect(c.hud.denied.peek()).toBe(0);
    expect(c.click({ lane: 2, col: 1 }, null)).toBeNull();
    c.step();
    expect(plantAt(c, 2, 1)?.key).toBe(front);
    expect(c.tutorial!.taught.peek()).toEqual(['p1-5.belt', 'p1-5.belt-tile']);
    expect(c.tutorial!.current).toBeNull();
    run(c, 30);
    expect(tick(c)).toBe(32);
  });

  it('p1-5: the tile step alone (the belt step done) points at the front belt card first, then the tile', () => {
    const save = { ...saveFor('plants'), teached: ['p1-5.belt'] };
    const c = taught('p1-5', 3, save);
    c.step();
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'card', card: c.match.state.belt[0] }, step: 'p1-5.belt-tile' });
    c.selectBelt(0);
    expect(c.tutorial!.glove.peek()?.aim).toEqual({ kind: 'tile', lane: 2, col: 1 });
  });

  it('z1-5: a belt card down the marked lane (any tile of it)', () => {
    const c = taught('z1-5');
    c.step();
    const front = c.match.state.belt[0]!;
    c.selectBelt(0);
    expect(c.tutorial!.glove.peek()?.aim).toEqual({ kind: 'tile', lane: 2, col: 9 });
    expect(c.click({ lane: 1, col: 9 }, null)).toBe('ignored');
    expect(c.click({ lane: 2, col: 8 }, null)).toBeNull();
    c.step();
    expect(c.match.state.units.find((u) => u.faction === 'zombies')).toMatchObject({ key: front, lane: 2 });
    expect(c.tutorial!.current).toBeNull();
    expect(c.hud.denied.peek()).toBe(0);
  });
});

describe('z1-1 by the glove', () => {
  it('the Brain Eater down the marked lane (any tile of it)', () => {
    const c = taught('z1-1');
    c.step();
    expect(c.match.state.units.filter((u) => u.faction === 'plants')).toHaveLength(2); // the garden came on at tick 0
    c.select('brainEater');
    expect(c.tutorial!.glove.peek()?.aim).toEqual({ kind: 'tile', lane: 2, col: 9 });
    expect(c.click({ lane: 1, col: 9 }, null)).toBe('ignored');
    expect(c.click({ lane: 2, col: 6 }, null)).toBeNull();
    c.step();
    expect(c.match.state.units.find((u) => u.faction === 'zombies')).toMatchObject({ key: 'brainEater', lane: 2 });
    expect(c.tutorial!.current).toBeNull();
    expect(c.hud.denied.peek()).toBe(0);
  });
});

describe('powers', () => {
  it('p1-2: the hero step waits (nothing held) until the hero is ready, then the button, then a lane', () => {
    const c = taught('p1-2');
    c.step();
    c.select('sunflower');
    c.click({ lane: 1, col: 0 }, null);
    c.step();
    run(c, seconds(1));
    c.select('peashooter');
    c.click({ lane: 1, col: 1 }, null);
    c.step();
    expect(c.tutorial!.current?.id).toBe('p1-2.hero');
    expect(c.tutorial!.glove.peek()).toBeNull();
    const at = tick(c);
    run(c, seconds(20));
    expect(tick(c)).toBe(at + seconds(20)); // not held while the hero charges
    while (!c.hud.hero.peek().ready) c.step();
    c.step();
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'hero' }, holding: true });
    const held = tick(c);
    run(c, 10);
    expect(tick(c)).toBe(held);
    c.selectHero(true);
    const aim = c.tutorial!.glove.peek()!.aim;
    expect(aim.kind).toBe('tile');
    if (aim.kind !== 'tile') return;
    expect(c.click({ lane: aim.lane, col: aim.col }, null)).toBeNull();
    const events = c.step();
    expect(events.some((e) => e.type === 'heroUsed')).toBe(true);
    expect(c.tutorial!.current).toBeNull();
  });

  it('p1-4: the first spell, once it is ready', () => {
    const c = taught('p1-4');
    expect(c.tutorial!.current?.id).toBe('p1-4.spell');
    while (c.hud.spells.peek()[0]?.ready !== true) c.step();
    c.step();
    const key = c.hud.spells.peek()[0]!.key;
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'spell', index: 0, key }, holding: true });
    const other = c.hud.spells.peek()[1]?.key;
    if (other !== undefined) {
      c.selectSpell(other);
      expect(c.hud.spellSelected.peek()).toBeNull();
    }
    c.selectSpell(key);
    const aim = c.tutorial!.glove.peek()?.aim;
    if (aim?.kind === 'tile') expect(c.click({ lane: aim.lane, col: aim.col }, null)).toBeNull();
    const events = c.step();
    expect(events.some((e) => e.type === 'spellCast')).toBe(true);
    expect(c.tutorial!.current).toBeNull();
    expect(c.hud.denied.peek()).toBe(0);
  });
});

describe('cost while the glove waits (iPad)', () => {
  it('a held step re-checks nothing while nothing relevant changes; a pick, energy or a new unit re-checks at once', () => {
    for (const id of ['p1-1', 'p1-3', 'z1-1']) {
      const c = taught(id);
      run(c, 5);
      expect(c.tutorial!.holding, id).toBe(true);
      const match = c.match;
      const check = match.check.bind(match);
      let checks = 0;
      match.check = (cmd) => { checks += 1; return check(cmd); };
      run(c, 90); // three seconds of a child looking at the glove
      expect(checks, `${id}: checks while held`).toBe(0);
      // The step's card picked: the glove moves to the tile at once (a re-check).
      const card = c.tutorial!.glove.value!.aim;
      expect(card.kind).toBe('card');
      if (card.kind !== 'card') throw new Error('not a card');
      c.select(card.card);
      expect(c.tutorial!.glove.value!.aim.kind).toBe('tile');
      run(c, 1); // the tick after a change works the step out once
      checks = 0;
      run(c, 30);
      expect(checks, `${id}: checks while held on the tile`).toBe(0);
      // Energy changing under it (a test poke): the next tick re-checks.
      match.state.players[c.playerFaction].energy += 1;
      run(c, 1);
      expect(checks).toBeGreaterThan(0);
      match.check = check;
    }
  });
});

// Worlds step 3, Task 3 (plan Ruling 6): a step with `after: 'foe'` waits for an enemy in front of its tile.
describe('the foe wait (p3-7: the Cherry Bomber lands on the clump)', () => {
  const cherry = { ...W3['p3-7']!, waves: [] };
  const TILE = { lane: 2, col: 4 };

  /** The Cherry Bomber card step done (picked), the tile step waiting; nothing on the lawn but what a test puts there. */
  function waiting(def = cherry, seed = 3): BattleController {
    const c = w3Controller(def, seed);
    c.step();
    c.select('cherryBomber');
    expect(c.tutorial!.current?.id).toBe('p3-7.cherry-tile');
    return c;
  }
  const foe = (c: BattleController, lane: number, x: number, key: 'brainEater' | 'rock' = 'brainEater') =>
    spawnUnit(c.match.state, c.match.balance, key, lane, x);

  it('the lesson is the card, then the tile with `after: foe`', () => {
    expect(TEACHES['p3-7']).toEqual([
      { id: 'p3-7.cherry-card', show: 'card', card: 'cherryBomber', until: 'selected' },
      { id: 'p3-7.cherry-tile', show: 'tile', card: 'cherryBomber', lane: 2, col: 4, until: 'placed', after: 'foe' },
    ]);
  });

  it('unarmed with no foe: no glove, nothing held, the match runs on', () => {
    const c = waiting();
    const at = tick(c);
    run(c, seconds(20));
    expect(tick(c)).toBe(at + seconds(20));
    expect(c.tutorial!.holding).toBe(false);
    expect(c.tutorial!.glove.peek()).toBeNull();
    expect(c.tutorial!.actionPossible).toBe(false);
  });

  it('a foe outside the window does not arm it: behind the tile, past 2 tiles, another lane, a rock', () => {
    const c = waiting();
    foe(c, 2, 4.2); // behind the tile's middle (4.5)
    foe(c, 2, 7.5); // 3 tiles in front
    foe(c, 1, 5.5); // in front, but another lane
    foe(c, 2, 5.5, 'rock'); // no one to blast
    run(c, 2);
    expect(c.tutorial!.glove.peek()).toBeNull();
    expect(c.tutorial!.holding).toBe(false);
  });

  it('a foe at the edge of the window (2 tiles in front) arms it: the glove points at the tile and the match is held', () => {
    const c = waiting();
    foe(c, 2, 6.5);
    c.step();
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'tile', ...TILE }, holding: true, step: 'p3-7.cherry-tile' });
    const at = tick(c);
    run(c, 30);
    expect(tick(c)).toBe(at);
    expect(c.click(TILE, null)).toBeNull();
    c.step();
    expect(c.match.state.units.some((u) => u.key === 'cherryBomber' && u.lane === 2)).toBe(true);
    expect(c.tutorial!.current).toBeNull();
    expect(c.tutorial!.taught.peek()).toEqual(['p3-7.cherry-card', 'p3-7.cherry-tile']);
  });

  it('the clump of the real level walking lane 2 arms it on arrival (not at the start)', () => {
    const c = w3Controller(W3['p3-7']!);
    c.step();
    c.select('cherryBomber');
    let armedAt = -1;
    for (let i = 0; i < seconds(120) && armedAt < 0; i++) {
      c.step();
      if (c.tutorial!.glove.peek() !== null) armedAt = tick(c);
    }
    expect(armedAt).toBeGreaterThanOrEqual(seconds(CLUMP[0]!.at));
    const near = c.match.state.units.filter((u) => u.faction === 'zombies' && u.lane === 2 && u.x - 4.5 >= 0 && u.x - 4.5 <= 2);
    expect(near.length).toBeGreaterThan(0);
  });

  it('a foe that dies before the step arms sends it back to waiting; the next foe arms it', () => {
    const c = waiting();
    c.match.state.players.plants.energy = 0; // started by the foe, but not armed: the bomb cannot be paid for
    const first = foe(c, 2, 5.5);
    c.step();
    expect(c.tutorial!.glove.peek()).toBeNull();
    c.match.state.players.plants.energy = 500;
    first.hp = 0; // it dies before the step armed
    c.match.state.units = c.match.state.units.filter((u) => u !== first);
    c.step();
    expect(c.tutorial!.glove.peek()).toBeNull();
    expect(c.tutorial!.holding).toBe(false);
    run(c, 10);
    expect(c.tutorial!.glove.peek()).toBeNull();
    foe(c, 2, 5.5);
    c.step();
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'tile', ...TILE }, holding: true });
  });

  it('a foe that is down (0 health) does not arm it', () => {
    const c = waiting();
    foe(c, 2, 5.5).hp = 0;
    c.tutorial!.tick();
    expect(c.tutorial!.glove.peek()).toBeNull();
  });

  it('the foe dying after the step armed does not unarm it: the child is held with the glove up until he places the bomb', () => {
    const c = waiting();
    const f = foe(c, 2, 5.5);
    c.step();
    expect(c.tutorial!.holding).toBe(true);
    c.match.state.units = c.match.state.units.filter((u) => u !== f);
    run(c, 10);
    expect(c.tutorial!.holding).toBe(true);
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'tile', ...TILE } });
    expect(c.click(TILE, null)).toBeNull();
    c.step();
    expect(c.tutorial!.current).toBeNull();
  });

  it('lets go after MISSING_HOLD_SECONDS when its action stops being possible, then waits to arm again', () => {
    const c = waiting();
    foe(c, 2, 5.5);
    c.step();
    expect(c.tutorial!.holding).toBe(true);
    c.match.state.players.plants.energy = 0; // the held match cannot earn it back: the action is gone
    const at = tick(c);
    run(c, seconds(MISSING_HOLD_SECONDS) - 2);
    expect(c.tutorial!.holding).toBe(true);
    expect(tick(c)).toBe(at);
    run(c, 4);
    expect(c.tutorial!.holding).toBe(false);
    expect(c.tutorial!.glove.peek()).toBeNull();
    run(c, 5);
    expect(tick(c)).toBeGreaterThan(at);
    c.match.state.players.plants.energy = 500; // and if it comes back while the foe is still there, it arms again
    c.step();
    c.step();
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'tile', ...TILE } });
  });

  it('never shows if the match ends first', () => {
    const c = waiting();
    c.match.state.winner = 'zombies';
    foe(c, 2, 5.5);
    run(c, 5);
    expect(c.tutorial!.glove.peek()).toBeNull();
    expect(c.tutorial!.holding).toBe(false);
    expect(c.tutorial!.current?.id).toBe('p3-7.cherry-tile');
  });

  it('Pause and HELP replay work while it waits and while it holds', () => {
    const c = waiting();
    c.setPaused(true);
    run(c, 5);
    c.setPaused(false);
    foe(c, 2, 5.5);
    c.step();
    expect(c.tutorial!.holding).toBe(true);
    c.setPaused(true);
    expect(c.hud.paused.peek()).toBe(true);
    c.setPaused(false);
    expect(c.tutorial!.holding).toBe(true);
    // HELP: a new battle with every step again, the foe wait included.
    const done = { ...w3Save('plants'), teached: ['p3-7.cherry-card', 'p3-7.cherry-tile'] };
    expect(w3Controller(cherry, 3, done).tutorial).toBeNull();
    const again = w3Controller(cherry, 3, done, true);
    expect(again.tutorial!.current?.id).toBe('p3-7.cherry-card');
    again.step();
    again.select('cherryBomber');
    run(again, 5);
    expect(again.tutorial!.holding).toBe(false); // waiting for a foe again
  });
});

// Worlds step 4, Task 3 (plan Ruling 12): p4-4's Squash tile [1,3] waits for a foe in the window x in [3.5, 5.5].
describe('the foe wait (p4-4: the Pumpkin Squash lands on a zombie, on an iced lane)', () => {
  const bare = { ...W4['p4-4']!, waves: [] };
  const TILE = { lane: 1, col: 3 };

  /** The Squash card picked, the tile step waiting; nothing on the lawn but what a test puts there. */
  function waiting(def = bare, seed = 3): BattleController {
    const c = w4Controller(def, seed);
    for (let i = 0; i < seconds(60) && !c.tutorial!.holding; i++) c.step();
    c.match.state.players.plants.energy = 500;
    c.select('pumpkinSquash');
    expect(c.tutorial!.current?.id).toBe('p4-4.squash-tile');
    return c;
  }
  const foe = (c: BattleController, lane: number, x: number, key: 'brainEater' | 'veryFastWalker' = 'brainEater') =>
    spawnUnit(c.match.state, c.match.balance, key, lane, x);

  it('never holds without a foe: no glove, nothing held, the match runs on', () => {
    const c = waiting();
    const at = tick(c);
    run(c, seconds(30));
    expect(tick(c)).toBe(at + seconds(30));
    expect(c.tutorial!.holding).toBe(false);
    expect(c.tutorial!.glove.peek()).toBeNull();
  });

  it('a foe in another lane or behind the tile does not arm it', () => {
    const c = waiting();
    foe(c, 2, 4.5);
    foe(c, 1, 3.2);
    run(c, 2);
    expect(c.tutorial!.glove.peek()).toBeNull();
    expect(c.tutorial!.holding).toBe(false);
  });

  it('a fast foe crossing the window in under a second (it runs the iced lane) still arms it, and the match is held for good', () => {
    const c = waiting();
    const f = foe(c, 1, 8, 'veryFastWalker');
    let armedAt = -1;
    const startX = f.x;
    for (let i = 0; i < seconds(10) && armedAt < 0; i++) {
      c.step();
      if (c.tutorial!.glove.peek() !== null) armedAt = i;
    }
    expect(armedAt, 'armed while it crossed the window').toBeGreaterThanOrEqual(0);
    expect(f.x).toBeLessThan(startX);
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'tile', ...TILE }, holding: true, step: 'p4-4.squash-tile' });
    // The foe is gone past the window by now, as far as it matters: the step stays armed and held.
    const at = tick(c);
    run(c, seconds(5));
    expect(tick(c)).toBe(at);
    expect(c.click(TILE, null)).toBeNull();
    c.step();
    expect(c.match.state.units.some((u) => u.key === 'pumpkinSquash' && u.lane === 1)).toBe(true);
    expect(c.tutorial!.current).toBeNull();
  });

  it('a foe that dies before the step arms sends it back to waiting; the next foe arms it', () => {
    const c = waiting();
    c.match.state.players.plants.energy = 0; // started by the foe, but not armed: it cannot be paid for
    const first = foe(c, 1, 5);
    c.step();
    expect(c.tutorial!.glove.peek()).toBeNull();
    c.match.state.players.plants.energy = 500;
    c.match.state.units = c.match.state.units.filter((u) => u !== first);
    c.step();
    expect(c.tutorial!.glove.peek()).toBeNull();
    expect(c.tutorial!.holding).toBe(false);
    run(c, 10);
    expect(c.tutorial!.glove.peek()).toBeNull();
    foe(c, 1, 5);
    c.step();
    expect(c.tutorial!.glove.peek()).toMatchObject({ aim: { kind: 'tile', ...TILE }, holding: true });
  });

  it('the scripted trickle (a Brain Eater down lane 1) arms the step on arrival, within a minute of the card being picked', () => {
    const c = w4Controller(W4['p4-4']!);
    for (let i = 0; i < seconds(60) && !c.tutorial!.holding; i++) c.step();
    c.match.state.players.plants.energy = 500;
    c.select('pumpkinSquash');
    let armedAt = -1;
    for (let i = 0; i < seconds(60) && armedAt < 0; i++) {
      c.step();
      if (c.tutorial!.glove.peek() !== null) armedAt = tick(c);
    }
    expect(armedAt).toBeGreaterThan(0);
    const near = c.match.state.units.filter((u) => u.faction === 'zombies' && u.lane === 1 && u.x - 3.5 >= 0 && u.x - 3.5 <= 2);
    expect(near.length).toBeGreaterThan(0);
  });
});
