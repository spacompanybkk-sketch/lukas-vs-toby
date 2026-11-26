import { describe, expect, it } from 'vitest';
import { SFX, SFX_NAMES } from '../../src/audio/sfx';
import type { SfxName } from '../../src/audio/sfx';
import { Voice, makeNoise } from '../../src/audio/synth';
import { FakeAudioContext } from './fakeAudioContext';

const PHASE1: SfxName[] = [
  'place', 'spawnZombie', 'pea', 'brainThrow', 'hit', 'chomp', 'block', 'explode', 'merge', 'sun', 'bounty',
  'baseHit', 'click', 'deny', 'suddenDeath', 'win', 'lose', 'collapse', 'baseStrike',
];
const SHORT: SfxName[] = [
  'kernel', 'butter', 'mango', 'sand', 'arrow', 'bullet', 'trident', 'rot', 'stun', 'blind', 'lasso', 'poison',
  'burn', 'heal', 'raise', 'mineArm', 'mineBoom', 'fuse', 'cherryBoom', 'squash', 'grow', 'miss', 'heroReady',
  'spellReady', 'vines', 'sunShower', 'healingRain', 'rockWall', 'fog', 'brainFeast', 'frenzy', 'graveRise',
];
const LONG: SfxName[] = ['megaMower', 'boneStorm', 'thunderbolt', 'meteor'];
/** Phase 3's boss sounds: checked in bossSounds.test.ts. */
const BOSS: SfxName[] = [
  'titanRoar', 'titanDefeat', 'oakCreak', 'oakDefeat', 'howlerHowl', 'howlerDefeat', 'melonCrack', 'melonDefeat',
  'pharaohCall', 'pharaohDefeat', 'cactusCreak', 'cactusDefeat', 'yetiRoar', 'yetiDefeat', 'glowcapPuff', 'glowcapDefeat',
  'kingRoar', 'kingDefeat', 'sunflowerBeam', 'sunflowerDefeat',
];
/** Any boss's strike: checked in bossLooks.test.ts. */
const STRIKE: SfxName[] = ['strikeWindup', 'strikeImpact'];
/** Versus on two devices: an invite arriving. Checked below. */
const VERSUS: SfxName[] = ['chime'];
/** The campaign endings' tune (a long sting: checked in audio.test.ts). */
const ENDING: SfxName[] = ['ending'];

interface Render { length: number; peak: number; layered: number; sources: number }

/** Runs a recipe in the fake context at t = 1 and measures it. */
function render(name: SfxName, pitch = 1): Render {
  const ctx = new FakeAudioContext();
  const v = new Voice(ctx as unknown as BaseAudioContext, ctx.destination as unknown as AudioNode, makeNoise(ctx as unknown as BaseAudioContext));
  const start = 1;
  SFX[name](v, start, pitch);
  // envelopes only: gains that start and end at 0 (a vibrato's depth gain is in Hz, not a level)
  const envelopes = ctx.params.filter((p) => p.name === 'gain' && p.events.length >= 3 && p.finalValue === 0);
  const peak = Math.max(0, ...envelopes.flatMap((p) => p.events.map((e) => e.value)));
  // layered: the most envelope peaks that can sound at once (each envelope spans its first to last event)
  const spans = envelopes.map((p) => ({
    from: p.events[0]!.time, to: p.events[p.events.length - 1]!.time, peak: Math.max(...p.events.map((e) => e.value)),
  }));
  const layered = Math.max(0, ...spans.map((s) => spans.filter((o) => o.from <= s.from && o.to > s.from).reduce((a, o) => a + o.peak, 0)));
  expect(ctx.allProblems(), name).toEqual([]);
  return { length: v.end - start, peak, layered, sources: ctx.sources().length };
}

describe('phase 2 sound effects', () => {
  it('the name list is exactly the phase 1 names plus the new ones', () => {
    expect([...SFX_NAMES].sort()).toEqual([...PHASE1, ...SHORT, ...LONG, ...BOSS, ...STRIKE, ...VERSUS, ...ENDING].sort());
    expect(new Set(SFX_NAMES).size).toBe(SFX_NAMES.length);
    expect(SHORT).toHaveLength(32);
  });

  it.each([...SHORT, ...LONG])('%s renders, schedules sources, stays short, is audible, and no envelope or stack of overlapping layers is too loud', (name) => {
    const r = render(name);
    console.info(`[sfx] ${name.padEnd(12)} ${r.length.toFixed(3)} s  peak ${r.peak.toFixed(2)}  layered ${r.layered.toFixed(2)}  sources ${r.sources}`);
    expect(r.sources).toBeGreaterThanOrEqual(1);
    expect(r.length).toBeGreaterThan(0.03);
    expect(r.length).toBeLessThan(LONG.includes(name) ? 1.5 : 0.6);
    expect(r.peak).toBeGreaterThan(0.04); // not silent
    expect(r.peak).toBeLessThanOrEqual(0.6); // every single envelope leaves headroom
    expect(r.layered).toBeLessThanOrEqual(1.5); // layers sounding together stay within explode's level
  });

  it('renders at other pitches too, within the same length limits', () => {
    for (const name of [...SHORT, ...LONG]) {
      for (const pitch of [0.94, 1.06]) {
        const r = render(name, pitch);
        expect(r.sources, `${name} @${pitch}`).toBeGreaterThan(0);
        expect(r.length, `${name} @${pitch}`).toBeLessThan(LONG.includes(name) ? 1.5 : 0.6);
        expect(r.layered, `${name} @${pitch}`).toBeLessThanOrEqual(1.5);
      }
    }
  });

  it('heroReady and spellReady are different two-note calls', () => {
    const notes = (name: SfxName): number[] => {
      const ctx = new FakeAudioContext();
      const v = new Voice(ctx as unknown as BaseAudioContext, ctx.destination as unknown as AudioNode, makeNoise(ctx as unknown as BaseAudioContext));
      SFX[name](v, 1, 1);
      const starts = ctx.sources().filter((s) => s.kind === 'oscillator').map((s) => s.startTime!);
      return [...new Set(starts.map((s) => s.toFixed(3)))].map(Number);
    };
    expect(notes('heroReady')).toHaveLength(2);
    expect(notes('spellReady')).toHaveLength(2);
    const freqs = (name: SfxName): number[] => {
      const ctx = new FakeAudioContext();
      const v = new Voice(ctx as unknown as BaseAudioContext, ctx.destination as unknown as AudioNode, makeNoise(ctx as unknown as BaseAudioContext));
      SFX[name](v, 1, 1);
      return ctx.params.filter((p) => p.name === 'frequency').map((p) => p.events[0]!.value);
    };
    expect(Math.min(...freqs('spellReady'))).toBeGreaterThan(Math.max(...freqs('heroReady')));
  });

  it('chime: two square notes a rising fifth apart, under 400 ms, audible with headroom', () => {
    for (const pitch of [1, 0.94, 1.06]) {
      const r = render('chime', pitch);
      expect(r.length).toBeGreaterThan(0.1);
      expect(r.length).toBeLessThan(0.4);
      expect(r.peak).toBeGreaterThan(0.04);
      expect(r.peak).toBeLessThanOrEqual(0.6);
    }
    const ctx = new FakeAudioContext();
    const v = new Voice(ctx as unknown as BaseAudioContext, ctx.destination as unknown as AudioNode, makeNoise(ctx as unknown as BaseAudioContext));
    SFX.chime(v, 1, 1);
    const oscs = ctx.sources().filter((s) => s.kind === 'oscillator');
    expect(oscs).toHaveLength(2);
    expect(oscs.map((o) => (o as unknown as { type: string }).type)).toEqual(['square', 'square']);
    expect(oscs[1]!.startTime!).toBeGreaterThan(oscs[0]!.startTime!);
    const freqs = ctx.params.filter((p) => p.name === 'frequency' && p.events.length > 0 && p.events[0]!.value > 100).map((p) => p.events[0]!.value);
    expect(freqs).toHaveLength(2);
    expect(freqs[1]! / freqs[0]!).toBeCloseTo(1.5, 2);
  });
});
