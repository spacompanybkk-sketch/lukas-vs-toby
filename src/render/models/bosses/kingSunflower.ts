import { breathe, spawnRise } from '../../voxel/clips';
import type { Box, Clip, ColorRef, ModelDef, PartPose } from '../../voxel/types';
import { span } from '../plants/kit';

// King Sunflower, the boss at the end of the zombies' Backyard: the plants' Sunflower grown enormous and crowned,
// standing in front of the plant base across three lanes (before Lukas's treehouse). Faces +X. A big sunny
// know-it-all, never scary: a brown face ringed by two rows of golden petals, big eyes whose pupils follow the nearest
// zombie (`pupils`, shifted by the view), a wide toothy smile, a little gold crown and a cape of leaves round its
// neck. Its leaves reach out into the two outer lanes: that is where the zombies there bite it.
//
// Built at half resolution, like the Elder Oak: the battle view draws it at `BOSS_LOOK.kingSunflower.scale` (4) times
// a unit's size, so a voxel here is a quarter of a tile. The face is the plants' Sunflower's, tipped back and turned
// to the player the same way, so the lawn camera sees all of it.
//
// Parts the view drives:
//   pupils            shifted sideways towards the nearest zombie
//   flower            the flower's head, tipped back (it is not called `head`: the models test holds a part by that name to a share of the height, which a tipped flower on a stem does not keep)
//   petalsL, petalsR  built hidden: its shield, two big folds of petals that slide in from the sides and close over
//                     its face like a bud (`fx.shield: 'petals'`)
// Clips: shoot (the head tips back and spits its seeds), ability (the head shakes: a summon, and its roar), cheer
// (the head swells and shudders, looped: the sunbeam's wind-up), die (the head droops and the stem sags).

const DEG = Math.PI / 180;
const clamp01 = (u: number): number => (u < 0 ? 0 : u > 1 ? 1 : u);
const easeOutQuad = (u: number): number => 1 - (1 - u) * (1 - u);
const easeInQuad = (u: number): number => u * u;

/** How long it takes to droop when it is beaten. */
export const SUNFLOWER_DROOP_SECONDS = 1.2;

/** Where the head turns, and the face's centre above that: the plants' Sunflower's, a little smaller. */
const HEAD_Y = 4.5;
const CY = 8.5;
const MOUTH = '#3A1E0C';
const SEED = '#5E3A17';
const TEETH = '#FFF4DC';

type Span = [number, number, number, number];

/** Boxes in the layer from x0 to x1, one per [z0, z1, y0, y1] span, the y measured from the face centre. */
function layer(x0: number, x1: number, spans: Span[], color: ColorRef, extra: Partial<Box> = {}): Box[] {
  return spans.map(([z0, z1, y0, y1]) => ({ at: [x0, CY + y0, z0], size: [x1 - x0, y1 - y0, z1 - z0], color, ...extra }));
}

/** The spans as written (all on the near side, z > 0) and their mirror images on the far side. */
function bothSides(near: Span[]): Span[] {
  return [...near, ...near.map(([z0, z1, y0, y1]): Span => [-z1, -z0, y0, y1])];
}

// The front ring of petals, one every 30 degrees, written as the near half plus the two on the centre line.
const FRONT_NEAR: Span[] = [
  [1.5, 3, 2.5, 4],
  [2.5, 4, 1.5, 3],
  [2.5, 4, -1, 1],
  [2.5, 4, -3, -1.5],
  [1.5, 3, -4, -2.5],
];
const FRONT: Span[] = [[-1, 1, 3, 4.5], [-1, 1, -4.5, -3], ...bothSides(FRONT_NEAR)];
// The back ring's upper half (the half the camera sees: the face is tipped back), offset 15 degrees so each shows between two of the front ring, longer and a deeper gold.
const BACK: Span[] = bothSides([
  [0.5, 2, 3.5, 5.5],
  [3, 4.5, 3, 4.5],
  [3.5, 5.5, 0.5, 2],
]);
/** The raised middle of the face, where the eyes and the smile are. */
const PLATE: Span[] = [[-3, 3, -1.5, 1.5], [-2, 2, -2.5, 2.5], [-1.5, 1.5, -3, 3]];
/** Seeds: darker dots round the rim, outside the plate. */
const SEEDS: Span[] = [[-0.5, 0.5, 3, 3.5], ...bothSides([[3, 3.5, -0.5, 0.5]])];
/** The crown, worn on the top rim of the face in front of the petals: a band and three points. */
const CROWN: Span[] = [[-2, 2, 3, 3.5], [-0.5, 0.5, 3.5, 5], ...bothSides([[1.5, 2, 3.5, 4.5]])];
const CROWN_JEWELS: Span[] = [[-0.5, 0.5, 3, 3.5]];

const roots: Box[] = [
  // A mound of soil, and two big leaves lying out into lanes 0 and 4 with a lighter rib down each.
  span(-3.5, 3, 0, 0.5, -4, 4, 'soil'),
  span(-2, -0.5, 0, 0.75, 3.5, 7.5, 'leafDark'),
  span(-2, -0.5, 0, 0.75, -7.5, -3.5, 'leafDark'),
  span(-1.5, -1, 0.75, 1, 4, 7, 'leafLight'),
  span(-1.5, -1, 0.75, 1, -7, -4, 'leafLight'),
  span(2.5, 3.5, 0, 0.5, -2, -1, 'leafDark'),
  span(2.5, 3.5, 0, 0.5, 1, 2, 'leafDark'),
];

const stem: Box[] = [
  // A thick green stem flaring at the foot.
  span(-2, 2, 0.5, 1.5, -2, 2, 'leafDark'),
  span(-1.5, 1.5, 1.5, HEAD_Y + 0.25, -1.5, 1.5, 'stem'),
];

/**
 * The cape of leaves: a ruff of two broad layers round the neck under the head, leaf-points drooping out of it on every
 * side, and a long leaf hanging down its back with a rib, so the lawn camera sees it from above and from the side.
 */
const cape: Box[] = [
  span(-3.5, 3.5, 3.5, 4.25, -3.5, 3.5, 'leafDark'),
  span(-2.75, 2.75, 4.25, 5, -2.75, 2.75, 'leaf'),
  span(3.5, 4.5, 2.5, 3.5, -1, 1, 'leafDark'),
  span(-4.5, -3.5, 2.5, 3.5, -1, 1, 'leafDark'),
  span(-2, 2, 2, 3.5, 3.5, 5, 'leaf'),
  span(-2, 2, 2, 3.5, -5, -3.5, 'leaf'),
  span(-3.75, -2.75, 1.5, 4.25, -2.5, 2.5, 'leaf'),
  span(-3.85, -3.75, 1.75, 4, -0.25, 0.25, 'leafLight'),
];

const head: Box[] = [
  // The neck and the calyx, the green behind the petals.
  { at: [-0.5, HEAD_Y, -1], size: [1.5, 1.5, 2], color: 'stem' },
  ...layer(0.5, 1.5, [[-2.5, 2.5, -1.5, 1.5], [-1.5, 1.5, -2.5, 2.5]], 'leafDark'),
  // The face: a stepped disc seven across, its rim dotted with seeds, a lighter plate standing half a voxel proud.
  ...layer(2.5, 3.5, [[-3.5, 3.5, -1.5, 1.5], [-2.5, 2.5, -2.5, 2.5], [-1.5, 1.5, -3.5, 3.5]], 'sunflowerFace'),
  ...layer(3, 3.5, SEEDS, SEED),
  ...layer(3.5, 4, PLATE, 'walnutLight'),
  // A wide smile, turned up at the corners, with a row of teeth along its top and a tongue filling it.
  ...layer(3.5, 4, [[-2, 2, -2.5, -1], [2, 2.5, -2, -0.5], [-2.5, -2, -2, -0.5]], MOUTH),
  ...layer(3.5, 4, [[-2, 2, -1.5, -1]], TEETH),
  ...layer(3.5, 4, [[-1.5, 1.5, -2.5, -1.5]], 'terracotta'),
  ...layer(3, 3.5, [[3, 3.5, -1.5, -0.5], [-3.5, -3, -1.5, -0.5]], 'petalDark'),
  // The crown: gold, with a ruby in the band.
  ...layer(3.5, 4.5, CROWN, 'levelGold'),
  ...layer(4, 4.5, CROWN_JEWELS, 'speedRed', { emissive: 1.4 }),
];

const petals: Box[] = [...layer(1.5, 2.5, FRONT, 'petal'), ...layer(0.5, 1.5, BACK, 'petalDark')];

/** The eyes: two white ovals above the smile, and in them the pupils, black with a glint (`pupils`, which look about). */
const eyeWhites: Box[] = layer(4, 4.25, [[0.75, 2.75, 0, 2.5], [-2.75, -0.75, 0, 2.5]], 'bone');
const pupils: Box[] = [
  ...layer(4.25, 4.5, [[1.25, 2.25, 0.25, 2.25], [-2.25, -1.25, 0.25, 2.25]], 'eye'),
  ...layer(4.25, 4.5, [[1.25, 1.75, 1.5, 2.25], [-1.75, -1.25, 1.5, 2.25]], 'eyeGlint'),
];

/**
 * The petals closing: two big folds of gold petals with a darker rim and midrib that slide in from the sides and close
 * like a bud over the whole face, the eyes and the crown. Each is half a disc (rows of petals, wide in the middle and
 * narrow at the ends, the colour alternating row by row) standing in front of everything on the head.
 */
function petalHalf(sign: 1 | -1): Box[] {
  const z = (a: number, b: number): [number, number] => (sign > 0 ? [a, b] : [-b, -a]);
  const radius = 4.5;
  const row = 1.5;
  const out: Box[] = [];
  for (let y = -radius, n = 0; y < radius; y += row, n++) {
    const mid = Math.abs(y + row / 2);
    const half = Math.max(1, Math.round(Math.sqrt(Math.max(0, radius * radius - mid * mid)) * 2) / 2);
    const [z0, z1] = z(0, half);
    out.push(span(4.75, 5.5, CY + y, CY + y + row, z0, z1, n % 2 === 0 ? 'petal' : 'petalDark'));
  }
  // The midrib where the two meet, standing a little proud, and a point at the top.
  const [s0, s1] = z(0, 0.5);
  out.push(span(5.5, 5.75, CY - radius, CY + radius, s0, s1, 'petalLight'));
  const [t0, t1] = z(0, 1);
  out.push(span(4.75, 5.5, CY + radius, CY + radius + 1, t0, t1, 'petal'));
  return out;
}
const petalsL: Box[] = petalHalf(-1);
const petalsR: Box[] = petalHalf(1);

/** The barrage, 0.7 s: the head tips back, then snaps forward and spits its seeds. */
function headSpit(): Clip {
  return {
    duration: 0.7,
    loop: false,
    parts: ['flower', 'stem'],
    sample(t, pose) {
      const headPose = pose.flower as PartPose;
      const stemPose = pose.stem as PartPose;
      let lean: number; // 1 back, −1 forward
      if (t < 0.18) lean = easeOutQuad(t / 0.18);
      else if (t < 0.3) lean = 1 - 2 * easeInQuad((t - 0.18) / 0.12);
      else lean = -(1 - easeOutQuad(clamp01((t - 0.3) / 0.4)));
      headPose.rz = DEG * 12 * lean;
      headPose.py = 0.3 * Math.abs(lean);
      headPose.s = 1 + 0.08 * Math.max(0, lean);
      stemPose.rz = DEG * 3 * lean;
      stemPose.sy = 1 - 0.05 * Math.abs(lean);
    },
  };
}

/** The summon (and its roar), 0.6 s: the head shakes side to side in hard steps and puffs up, the stem bounces. */
function headShake(): Clip {
  return {
    duration: 0.6,
    loop: false,
    parts: ['flower', 'stem'],
    sample(t, pose) {
      const u = clamp01(t / 0.6);
      const fade = 1 - u;
      const step = Math.floor(t * 16) % 2 === 0 ? 1 : -1;
      (pose.flower as PartPose).ry = DEG * 8 * step * fade;
      (pose.flower as PartPose).s = 1 + 0.08 * Math.sin(Math.PI * u);
      (pose.stem as PartPose).py = 0.25 * Math.sin(Math.PI * u);
    },
  };
}

/** Struck, 0.25 s: the stem shudders a little (it is big; a unit's recoil would throw it half a tile). */
function sunflowerHit(): Clip {
  return {
    duration: 0.25,
    loop: false,
    parts: ['stem', 'flower'],
    sample(t, pose) {
      const u = clamp01(t / 0.25);
      const k = (1 - u) * (Math.floor(t * 24) % 2 === 0 ? 1 : -1);
      (pose.stem as PartPose).rz = DEG * 2 * k;
      (pose.flower as PartPose).ry = DEG * 3 * k;
    },
  };
}

/**
 * The sunbeam's call, a 0.8 s loop: the head swells and shrinks in hard steps like the sun gathering in its face,
 * shuddering, the stem hopping.
 */
function gather(): Clip {
  return {
    duration: 0.8,
    loop: true,
    parts: ['stem', 'flower'],
    sample(t, pose) {
      const u = (((t % 0.8) + 0.8) % 0.8) / 0.8;
      const beat = 2 * Math.PI * u;
      const big = Math.floor(u * 4) % 2 === 0 ? 1 : 0;
      (pose.stem as PartPose).py = 0.5 * Math.max(0, Math.sin(beat));
      (pose.flower as PartPose).s = 1 + 0.1 * big;
      (pose.flower as PartPose).rz = DEG * 3 * Math.sin(beat * 2);
    },
  };
}

/** Beaten, `SUNFLOWER_DROOP_SECONDS`: the head droops forward and shrinks, the stem bows and sags, like a flower that has wilted. */
function droop(): Clip {
  return {
    duration: SUNFLOWER_DROOP_SECONDS,
    loop: false,
    parts: ['flower', 'stem', 'cape'],
    sample(t, pose) {
      const u = clamp01(t / SUNFLOWER_DROOP_SECONDS);
      const fall = easeInQuad(u);
      const headPose = pose.flower as PartPose;
      headPose.rz = -DEG * 55 * fall;
      headPose.py = -3 * fall;
      headPose.s = 1 - 0.2 * fall;
      headPose.rx = DEG * 5 * Math.sin(u * 9) * (1 - u);
      const stemPose = pose.stem as PartPose;
      stemPose.sy = 1 - 0.25 * fall;
      stemPose.rz = -6 * DEG * fall;
      (pose.cape as PartPose).sy = 1 - 0.3 * fall;
    },
  };
}

export const kingSunflower: ModelDef = {
  key: 'kingSunflower',
  singleLevel: true,
  trim: [],
  eyes: ['eyes'],
  envelope: [14, 16, 16],
  // Where its seeds leave: the face.
  muzzle: { part: 'flower', at: [4, CY, 0] },
  parts: [
    { name: 'root', pivot: [0, 0, 0], boxes: roots },
    { name: 'stem', parent: 'root', pivot: [0, 0.5, 0], boxes: stem },
    { name: 'cape', parent: 'stem', pivot: [0, HEAD_Y, 0], boxes: cape },
    // The flower, tipped back and turned to the player as the plants' Sunflower is.
    { name: 'flower', parent: 'stem', pivot: [0.5, HEAD_Y, 0], rot: [0, -14, 45], boxes: head, shadedBy: ['eyes', 'petals'] },
    { name: 'petals', parent: 'flower', pivot: [2, CY, 0], boxes: petals },
    { name: 'eyes', parent: 'flower', pivot: [4.1, CY + 1, 0], boxes: eyeWhites, shadedBy: ['flower'] },
    { name: 'pupils', parent: 'eyes', pivot: [4.35, CY + 1, 0], boxes: pupils },
    { name: 'petalsL', parent: 'flower', pivot: [4.9, CY, -1], hidden: true, boxes: petalsL },
    { name: 'petalsR', parent: 'flower', pivot: [4.9, CY, 1], hidden: true, boxes: petalsR },
  ],
  clips: {
    idle: breathe({ body: 'stem', sway: ['flower', 'cape'] }),
    shoot: headSpit(),
    ability: headShake(),
    cheer: gather(),
    spawn: spawnRise('root'),
    hit: sunflowerHit(),
    die: droop(),
  },
};
