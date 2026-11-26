import { hitRecoil, zombieBite, zombieCheer, zombieIdle, zombieRise, zombieWalk } from '../../voxel/clips';
import type { Box, Clip, PartPose } from '../../voxel/types';
import { FX } from '../../fx/fxPalette';
import { bipedModel, facePlate, mirrorZ, zombieEyes } from '../zombies/biped';

// The Zombie King, the boss at the end of the plants' Dark Citadel: the Brain Titan's big-headed
// cousin who owns the crypt, built on the zombie biped and drawn at `BOSS_LOOK.zombieKing.scale`
// (3.2) times a unit's size by the battle view. Faces −X. Silly, never scary: a green square head
// with a gold crown of purple crystals (the very crystals that grow out of Toby's crypt, same two
// colours and the same glow), a wide gap-toothed grin, a bushy white ermine collar, a long purple
// cape with a gold hem, and a gold sceptre with a crystal on top in its near fist.
//
// Its one look (it is never merged): `singleLevel`. Parts the view drives:
//   crownGlow  built hidden: the crown's crystals blazing; shown from its first shield mark on
//              (`fx.phaseParts` by phase, index 1)
//   capeFire   built hidden: flames licking along the cape's hem, sides and collar; shown from its
//              second shield mark on (index 2)
// Its clips tell the child what it is about to do:
//   ability  the sceptre slam: the sceptre rises overhead for 1.5 s (trembling at the top), then smashes down
//   shoot    the lava pour (its strike): both arms and the sceptre thrown up, the head tipped back,
//            shaking, held through the wind-up, then a jolt as the lava comes down
//   cheer    the roar (arms up, a hop): its entrance, its summons and a win
//   die      it topples over backwards, arms flailing; the view breaks it into crystal chips

const DEG = Math.PI / 180;
const clamp01 = (u: number): number => (u < 0 ? 0 : u > 1 ? 1 : u);
const easeOutCubic = (u: number): number => 1 - (1 - u) ** 3;
const easeInQuad = (u: number): number => u * u;

/** The slam's wind-up (the simulation's `windupSeconds`) and the whole clip. */
export const KING_SLAM_WINDUP = 1.5;
const SLAM_STRIKE = 0.12;
const SLAM_SECONDS = 2;
/** The lava pour, as authored (the view draws it out over the strike's wind-up). */
export const POUR_SECONDS = 2;
const CALL_UP = 0.3;
const CALL_BURST = 0.25;
/** The topple, before the view breaks it. */
export const KING_TOPPLE_SECONDS = 1.1;

/** The crypt's crystals (bases.ts `shard`): the body in the deep violet, the tips in the light one. */
export const CROWN_BODY = FX.spireDeep;
export const CROWN_TIP = FX.spire;
/** The cape: a bright purple outside, the robe's deep purple inside and in the shade, a gold hem. */
const CAPE = '#6A35C9';
const CAPE_DARK = '#4B2A8F';
const ERMINE = '#F4EEE0';
const ERMINE_SPOT = '#2A2233';
const FLAME = '#FF7A1A';
const FLAME_TIP = '#FFD23F';

/**
 * A crystal standing on the crown's band at (x, z), `width` across, as three kinds of box: its shaft (`part` 'body', in the
 * head: the crypt's deep violet), its light tip (`part` 'tip', its own part so the head keeps the share of the height the
 * models test asks of a head) and, for the crown blazing, a fatter shaft of the same violet round it (`part` 'glow': half a
 * voxel wider on every side, lit hard, so it blooms violet and the crystal stays a crystal). Sizes and places are on the half voxel (a finer edge cuts every face into more cells, and a
 * model has a triangle budget).
 */
function crystal(part: 'body' | 'tip' | 'glow', x: number, z: number, height: number, width: number): Box[] {
  const body = height - 1;
  const y0 = 15;
  const inset = (width - 1) / 2;
  if (part === 'glow') return [{ at: [x - 0.5, y0 + 0.5, z - 0.5], size: [width + 1, body, width + 1], color: CROWN_BODY, emissive: 2.4 }];
  if (part === 'tip') return [{ at: [x + inset, y0 + body, z + inset], size: [1, 2, 1], color: CROWN_TIP, emissive: 1.5 }];
  return [{ at: [x, y0, z], size: [width, body, width], color: CROWN_BODY, emissive: 0.9 }];
}

/** The crown's crystals: a tall one in the middle and one over each side of it (each [x, z, height, width]; the light tip stands a voxel above `height`). */
const CRYSTALS: readonly (readonly [x: number, z: number, height: number, width: number])[] = [
  [-2, -1, 5, 2],
  [-2, 1, 4, 2],
  [-2, -3, 4, 2],
];

const head: Box[] = [
  // A big square head, like the Titan's, its face a paler plate with a grin and one gap in the teeth.
  { at: [-5, 9, -3.5], size: [7, 5.5, 7], color: 'skin' },
  facePlate(-5, 10.5, 14, -3, 3, 'skinLight'),
  { at: [-5.5, 10, -2], size: [0.5, 0.5, 4], color: 'mouthDark' },
  { at: [-5.75, 10.5, -1.5], size: [0.5, 0.5, 1], color: 'tooth' },
  { at: [-5.75, 10.5, 0.5], size: [0.5, 0.5, 1], color: 'tooth' },
  // The crown: a gold ring round the top of the head with a ruby in front, purple velvet inside it, and the crystals standing on that.
  { at: [-5, 14.5, -3.5], size: [1, 1, 7], color: 'levelGold' },
  { at: [1, 14.5, -3.5], size: [1, 1, 7], color: 'levelGold' },
  { at: [-4, 14.5, 2.5], size: [5, 1, 1], color: 'levelGold' },
  { at: [-4, 14.5, -3.5], size: [5, 1, 1], color: 'levelGold' },
  { at: [-4, 14.5, -2.5], size: [5, 0.5, 5], color: 'clothPurple' },
  { at: [-5.5, 14.75, -0.5], size: [0.5, 0.5, 1], color: 'speedRed', emissive: 1.6 },
  ...CRYSTALS.flatMap(([x, z, h, w]) => crystal('body', x, z, h, w)),
];

/** The crystals' light tips: always showing. */
const crownTips: Box[] = CRYSTALS.flatMap(([x, z, h, w]) => crystal('tip', x, z, h, w));

/** The crown blazing: a fatter, harder-lit shaft round each crystal of the crown. */
const crownGlow: Box[] = CRYSTALS.flatMap(([x, z, h, w]) => crystal('glow', x, z, h, w));

const torso: Box[] = [
  // A robe in the deep purple with a gold clasp, a bushy white ermine collar.
  { at: [-3, 4.5, -4], size: [6, 4.5, 8], color: 'clothDark' },
  { at: [-3.5, 8.5, -4.5], size: [7, 1, 9], color: ERMINE },
  { at: [-3.5, 6, -1], size: [0.5, 1, 2], color: 'levelGold' },
];

/**
 * The cape, hanging from the shoulders down the king's back (+X): a bright purple slab with a darker stripe down it and
 * a gold hem. On the torso, so it leans and bobs with it.
 */
const cape: Box[] = [
  { at: [3, 2, -4], size: [1, 7, 8], color: CAPE },
  { at: [4, 3, -1], size: [0.5, 5, 2], color: CAPE_DARK },
  { at: [3, 1, -4.5], size: [1, 1, 9], color: 'levelGold' },
];

/**
 * The cape on fire, from the king's second shield mark: tongues of flame along the hem, up both edges and over the collar,
 * orange with yellow tips, lit hard so they bloom. The edge towards the lawn camera (+Z) and the top, which it sees, burn most.
 */
const capeFire: Box[] = (() => {
  const out: Box[] = [];
  const tongue = (x: number, y: number, z: number, h: number): void => {
    out.push({ at: [x, y, z], size: [2, h, 2], color: FLAME, emissive: 1.9 });
    out.push({ at: [x, y + h, z], size: [2, 1, 2], color: FLAME_TIP, emissive: 2.6 });
  };
  // The hem, just behind it.
  for (let i = 0; i < 3; i++) tongue(4.5, 0, -4 + i * 3, 2 + (i % 2));
  // Over the top of the cape, behind the collar (where the lawn camera looks down on it).
  for (let i = 0; i < 3; i++) tongue(3, 9.5, -4 + i * 3, 2 + ((i + 1) % 2));
  // Up the camera-side edge, just outside it, and the far one.
  tongue(3, 4, 4, 2);
  tongue(3, 4, -6, 2);
  return out;
})();

/** The near arm (camera side, the one that holds the sceptre): a deep purple sleeve and a long green forearm ending in a fist. */
const armL: Box[] = [
  { at: [-2, 6, 4], size: [3, 3, 3], color: 'clothDark' },
  { at: [-9, 5.5, 4], size: [7, 3, 3], color: 'skin' },
];

/** The sceptre: a gold shaft held upright in the fist with a great crystal on top, as the crown's, glowing. */
const sceptre: Box[] = [
  { at: [-9.5, 2.5, 5], size: [1, 7, 1.5], color: 'levelGold' },
  { at: [-9.5, 9.5, 5], size: [1.5, 2.5, 1.5], color: CROWN_BODY, emissive: 1.6 },
];

const legL: Box[] = [
  { at: [-2, 1.5, 0], size: [3, 2.5, 3], color: 'clothDark' },
  { at: [-4, 0, 0], size: [5, 1.5, 3], color: 'hatBrownDark' },
];

/**
 * The sceptre slam, `SLAM_SECONDS`: the near arm rises over `KING_SLAM_WINDUP` seconds to overhead with the sceptre held
 * upright above it, the body leaning back; the sceptre trembles at the top for the last third; then in `SLAM_STRIKE` it
 * smashes down in front, the body lunging, and it springs back.
 */
function sceptreSlam(): Clip {
  return {
    duration: SLAM_SECONDS,
    loop: false,
    parts: ['root', 'torso', 'head', 'armL', 'armR', 'sceptre'],
    sample(t, pose) {
      const p = (name: string): PartPose => pose[name] as PartPose;
      let up: number; // 1 arm overhead, 0 rest, negative smashed down
      if (t <= KING_SLAM_WINDUP) up = easeOutCubic(clamp01(t / KING_SLAM_WINDUP));
      else if (t <= KING_SLAM_WINDUP + SLAM_STRIKE) up = 1 - 1.4 * easeInQuad((t - KING_SLAM_WINDUP) / SLAM_STRIKE);
      else {
        const u = clamp01((t - KING_SLAM_WINDUP - SLAM_STRIKE) / (SLAM_SECONDS - KING_SLAM_WINDUP - SLAM_STRIKE));
        up = -0.4 * (1 - u) * (1 - u);
      }
      const shiver = t > KING_SLAM_WINDUP * 0.6 && t <= KING_SLAM_WINDUP ? (Math.floor(t * 20) % 2 === 0 ? 1 : -1) : 0;
      const raise = Math.max(0, up);
      const smash = Math.max(0, -up);
      p('armL').rz = DEG * (-100 * raise + 70 * smash + 4 * shiver);
      // The sceptre keeps upright while the arm rises (it turns back by what the arm turned), then follows the arm down.
      p('sceptre').rz = DEG * (100 * raise - 4 * shiver);
      p('armR').rz = DEG * (-30 * raise + 20 * smash);
      p('torso').rz = DEG * (-12 * raise + 20 * smash);
      p('head').rz = DEG * (-8 * raise + 10 * smash + 2 * shiver);
      p('root').py = 1 * raise - 1.5 * smash;
      p('root').sy = 1 - 0.08 * smash;
    },
  };
}

/**
 * The lava pour, `POUR_SECONDS` as authored: in `CALL_UP` both arms fly up with the sceptre held high and the head tips
 * back; it holds there shaking in hard steps; in the last `CALL_BURST` a jolt forward as the lava comes down, and it
 * settles back to rest.
 */
function lavaPour(): Clip {
  return {
    duration: POUR_SECONDS,
    loop: false,
    parts: ['root', 'torso', 'head', 'armL', 'armR', 'sceptre'],
    sample(t, pose) {
      const p = (name: string): PartPose => pose[name] as PartPose;
      const burstAt = POUR_SECONDS - CALL_BURST;
      let up: number; // 1 thrown up, 0 rest
      let jolt = 0;
      if (t < CALL_UP) up = easeOutCubic(t / CALL_UP);
      else if (t < burstAt) up = 1;
      else {
        const u = clamp01((t - burstAt) / CALL_BURST);
        up = 1 - easeOutCubic(u);
        jolt = Math.sin(Math.PI * u);
      }
      const shake = t >= CALL_UP && t < burstAt ? (Math.floor(t * 16) % 2 === 0 ? 1 : -1) : 0;
      p('armL').rz = DEG * (-100 * up + 40 * jolt + 3 * shake);
      p('sceptre').rz = DEG * (100 * up - 40 * jolt - 6 * shake);
      p('armR').rz = DEG * (-110 * up + 20 * jolt);
      p('head').rz = DEG * (-30 * up + 10 * jolt + 3 * shake);
      p('torso').rz = DEG * (-10 * up + 6 * jolt);
      p('root').py = 0.8 * up + 0.25 * shake * up;
      p('root').sy = 1 + 0.04 * up;
    },
  };
}

/** The roar: the unit's cheer (arms up, a hop), the sceptre turned back so it stays upright in the raised fist. */
function roar(): Clip {
  const cheer = zombieCheer();
  return {
    ...cheer,
    parts: [...(cheer.parts ?? []), 'sceptre'],
    sample(t, pose) {
      cheer.sample(t, pose);
      (pose.sceptre as PartPose).rz = -(pose.armL as PartPose).rz;
    },
  };
}

/** Toppling over backwards, `KING_TOPPLE_SECONDS`: slowly, then all at once, arms flailing, the sceptre flying. */
function topple(): Clip {
  return {
    duration: KING_TOPPLE_SECONDS,
    loop: false,
    parts: ['root', 'head', 'armL', 'armR', 'sceptre', 'legL', 'legR'],
    sample(t, pose) {
      const p = (name: string): PartPose => pose[name] as PartPose;
      const u = clamp01(t / KING_TOPPLE_SECONDS);
      const fall = easeInQuad(u);
      p('root').rz = -82 * DEG * fall;
      p('root').px = 3 * fall;
      p('armL').rz = DEG * (-110 * Math.min(1, u * 3) + 10 * Math.sin(u * 20));
      p('sceptre').rz = DEG * (60 * Math.min(1, u * 3));
      p('armR').rz = DEG * (-95 * Math.min(1, u * 3) - 10 * Math.sin(u * 20));
      p('head').rz = DEG * 10 * Math.sin(u * 12);
      p('legL').rz = -20 * DEG * fall;
      p('legR').rz = 15 * DEG * fall;
    },
  };
}

export const zombieKing = bipedModel({
  key: 'zombieKing',
  skin: 'skin',
  cloth: 'clothDark',
  clothDark: 'clothDark',
  head,
  torso,
  armL,
  armR: mirrorZ(armL),
  legL,
  legR: mirrorZ(legL),
  hips: [{ at: [-2.5, 3.75, -3.5], size: [5, 0.75, 7], color: 'clothDark' }],
  joints: { torso: [0, 5, 0], head: [-1.5, 9, 0], armL: [-0.5, 8, 4.5], armR: [-0.5, 8, -4.5], legL: [0, 4, 1.75], legR: [0, 4, -1.75] },
  // As the Titan's and the Yeti's: at three times the size the camera sees plenty of the face.
  headRot: [0, 40, -14],
  extra: [
    {
      name: 'eyes',
      parent: 'head',
      pivot: [-5.25, 12.5, 0],
      boxes: zombieEyes({ face: -5, y: 11.25, near: [2.75, 2.25], far: [2, 1.75], gap: 1 }),
    },
    { name: 'sceptre', parent: 'armL', pivot: [-9, 7.5, 5.5], boxes: sceptre },
    { name: 'crownTips', parent: 'head', pivot: [-1.5, 15, 0], boxes: crownTips },
    { name: 'crownGlow', parent: 'head', pivot: [-1.5, 15, 0], hidden: true, boxes: crownGlow },
    { name: 'cape', parent: 'torso', pivot: [2.5, 9, 0], boxes: cape },
    { name: 'capeFire', parent: 'cape', pivot: [2.5, 9, 0], hidden: true, boxes: capeFire },
  ],
  trim: [],
  eyes: ['eyes'],
  stepSeconds: 1.3,
  walk: { legs: 18, arms: 10, bob: 1, roll: 4 },
  sway: ['cape'],
  envelope: [30, 24, 18],
  clips: {
    idle: zombieIdle(['cape']),
    walk: zombieWalk(1.3, { legs: 18, arms: 10, bob: 1, roll: 4 }),
    melee: zombieBite({ duration: 0.7 }),
    ability: sceptreSlam(),
    shoot: lavaPour(),
    cheer: roar(),
    spawn: zombieRise(),
    hit: hitRecoil('root', 1),
    die: topple(),
  },
});
zombieKing.singleLevel = true;
