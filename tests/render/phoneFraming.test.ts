import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig, PHONE_FOV_DEG, PHONE_PITCH_DEG, PHONE_LAWN_BOX, type ScreenShares } from '../../src/render/CameraRig';
import { pickTile } from '../../src/render/coords';
import { phoneHudFree, phoneLawnFrontY, phoneTrayLayout, type Viewport } from '../../src/ui/hud/trayLayout';
import type { Faction } from '../../src/sim/types';

/**
 * Today's lawn shot, recorded from `frameLawn` before the phone shot was added (mobile Task 9):
 * the camera's world and projection matrices with the Renderer's camera (fov 30, near 2, far 200),
 * signed zeros included.
 */
const BEFORE: { [size: string]: { world: number[]; proj: number[] } } = {"1024x768":{"world":[1,0,-0,0,-0,0.6156614753256583,-0.788010753606722,0,0,0.788010753606722,0.6156614753256583,0,5,18.90769985574885,17.543591538176678,1],"proj":[2.799038105676658,0,0,0,0,3.7320508075688776,0,0,0,0,-1.02020202020202,-1,0,0,-4.040404040404041,0]},"1024x704":{"world":[1,0,-0,0,-0,0.6156614753256583,-0.788010753606722,0,0,0.788010753606722,0.6156614753256583,0,5,17.59520276630432,16.442470885480866,1],"proj":[2.565784930203603,0,0,0,0,3.7320508075688776,0,0,0,0,-1.02020202020202,-1,0,0,-4.040404040404041,0]},"1440x900":{"world":[1,0,-0,0,-0,0.6156614753256583,-0.788010753606722,0,0,0.788010753606722,0.6156614753256583,0,5,16.282705676859795,15.34135023278505,1],"proj":[2.332531754730548,0,0,0,0,3.7320508075688776,0,0,0,0,-1.02020202020202,-1,0,0,-4.040404040404041,0]},"2560x1080":{"world":[1,0,-0,0,-0,0.6156614753256583,-0.788010753606722,0,0,0.788010753606722,0.6156614753256583,0,5,13.210447115293118,12.763876057970451,1],"proj":[1.5744589344431201,0,0,0,0,3.7320508075688776,0,0,0,0,-1.02020202020202,-1,0,0,-4.040404040404041,0]}};

const rendererCamera = (): PerspectiveCamera => new PerspectiveCamera(30, 1, 2, 200);

/**
 * The two phones of spec §6.3. Insets are `--safe-t, --safe-r, --safe-b, --safe-l`: an iPhone SE
 * has none; a landscape Pro Max reports 0 / 59 / 21 / 59 (no top inset), so gutter-x 59,
 * gutter-bottom 21 and gutter-top 6 (spec §5.5).
 */
const SE: Viewport = { width: 667, height: 375, gutterX: 10, gutterBottom: 6, gutterTop: 6 };
const PRO_MAX: Viewport = { width: 932, height: 430, gutterX: Math.max(10, 59, 59), gutterBottom: Math.max(6, 21), gutterTop: Math.max(6, 0) };

/** Spec §6.3 minimums (px): the back lane's tiles and the front lane's, width × depth. */
const MIN = new Map<Viewport, { back: [number, number]; front: [number, number] }>([
  [SE, { back: [36, 30], front: [42, 38] }],
  [PRO_MAX, { back: [44, 36], front: [50, 46] }],
]);

function phoneShot(view: Viewport, free: ScreenShares): { camera: PerspectiveCamera; rig: CameraRig } {
  const camera = rendererCamera();
  const rig = new CameraRig(camera);
  rig.framePhoneLawn(view.width / view.height, free);
  camera.updateMatrixWorld(true);
  return { camera, rig };
}

const toPx = (p: Vector3, v: Viewport): { x: number; y: number } => ({ x: (p.x + 1) / 2 * v.width, y: (1 - p.y) / 2 * v.height });
const project = (camera: PerspectiveCamera, v: Viewport, x: number, z: number): { x: number; y: number } =>
  toPx(new Vector3(x, 0, z).project(camera), v);

/** The smallest tile of a lane on screen: its far edge's width and its depth down either side. */
function laneTiles(camera: PerspectiveCamera, v: Viewport, lane: number): [number, number] {
  let w = Infinity;
  let h = Infinity;
  for (let col = 0; col < 10; col++) {
    const a = project(camera, v, col, lane);
    const b = project(camera, v, col + 1, lane);
    const c = project(camera, v, col, lane + 1);
    const d = project(camera, v, col + 1, lane + 1);
    w = Math.min(w, b.x - a.x, d.x - c.x);
    h = Math.min(h, c.y - a.y, d.y - b.y);
  }
  return [w, h];
}

/** Every case of the plan: both phones, both sides (column left, column right), full and 64 px hands, boss bar off and on. */
type Case = [string, Viewport, Faction, number, number, boolean];
const CASES: Case[] = [];
for (const [name, v] of [['667x375', SE], ['932x430', PRO_MAX]] as const) {
  for (const side of ['plants', 'zombies'] as const) {
    for (const hand of [8, 10]) {
      for (const bars of [0, 20]) CASES.push([`${name} ${side} hand ${hand} bars ${bars}`, v, side, hand, bars, false]);
    }
    // A boss level as the phone HUD builds it since Task 11: its wave bar and boss bar side by side
    // in one 20 px row (p1-8 deals 5 cards; later boss levels up to 10).
    for (const hand of [5, 6, 7, 9]) CASES.push([`${name} ${side} boss level hand ${hand} bars 20 (one row)`, v, side, hand, 20, false]);
  }
}

/**
 * Accepted shortfall (spec §6.3, Task 9 fix round 1, controller ruling (c)): HUDs that miss the
 * minimums with the camera as built, held to these floors instead (the measured sizes rounded
 * down to 0.1 px, never under 90% of the minimum):
 * - a conveyor level: the belt (5 slots, 14 px taller than the tray) and its wave bar (20 px).
 *   Still built; accepted (Michal's option (c)).
 * - the wave bar and the boss bar stacked (40 px). Since Task 11 a phone boss level puts them side
 *   by side in one 20 px row (full minimums, CASES above); the stack is kept as a floor only, so a
 *   HUD that stacks them again is still held to it.
 */
const BELT_SLOTS = 5;
const ACCEPTED = new Map<string, Map<Viewport, { back: [number, number]; front: [number, number] }>>([
  ['belt + wave bar', new Map([
    // Raised in Task 11 fix round 1 (the phone belt 4 px shorter): was 36.3×29.5 / 40.5×36.8 and 44.1×35.6 / 49.5×45.0.
    [SE, { back: [37.0, 30.1], front: [41.4, 37.7] }],
    [PRO_MAX, { back: [44.8, 36.2], front: [50.4, 45.9] }],
  ])],
  ['wave bar + boss bar', new Map([
    [SE, { back: [34.9, 28.8], front: [38.8, 35.6] }],
    [PRO_MAX, { back: [42.7, 34.9], front: [47.8, 43.8] }],
  ])],
]);
const SHORT: [...Case, string][] = [];
for (const [name, v] of [['667x375', SE], ['932x430', PRO_MAX]] as const) {
  for (const side of ['plants', 'zombies'] as const) {
    SHORT.push([`${name} ${side} belt bars 20`, v, side, BELT_SLOTS, 20, true, 'belt + wave bar']);
    for (const hand of [8, 10]) SHORT.push([`${name} ${side} hand ${hand} bars 40`, v, side, hand, 40, false, 'wave bar + boss bar']);
  }
}
/** Every HUD above, minimums met or not: the lawn on screen and pickTile hold for all of them. */
const ALL: Case[] = [...CASES, ...SHORT.map((c): Case => [c[0], c[1], c[2], c[3], c[4], c[5]])];

describe('CameraRig.frameLawn is today\'s shot, byte for byte', () => {
  it.each(Object.entries(BEFORE))('at %s', (size, before) => {
    const [w = 0, h = 1] = size.split('x').map(Number);
    const camera = rendererCamera();
    new CameraRig(camera).frameLawn(w / h);
    expect(camera.matrixWorld.elements).toEqual(before.world);
    expect(camera.projectionMatrix.elements).toEqual(before.proj);
  });

  it('framePhoneLawn(aspect, null) goes back to exactly that shot', () => {
    const camera = rendererCamera();
    const rig = new CameraRig(camera);
    rig.framePhoneLawn(1024 / 704, { top: 0.15, bottom: 0.27, left: 0.12, right: 0.02 });
    rig.framePhoneLawn(1024 / 704, null);
    expect(camera.matrixWorld.elements).toEqual(BEFORE['1024x704']?.world);
    expect(camera.projectionMatrix.elements).toEqual(BEFORE['1024x704']?.proj);
    expect(camera.fov).toBe(30);
  });
});

describe('the phone lawn shot (spec §6.3)', () => {
  it('stays within the spec bounds: pitch 55–65°, field of view 24–30°, box cropped to x [−0.6, 10.6]', () => {
    expect(PHONE_PITCH_DEG).toBeGreaterThanOrEqual(55);
    expect(PHONE_PITCH_DEG).toBeLessThanOrEqual(65);
    expect(PHONE_FOV_DEG).toBeGreaterThanOrEqual(24);
    expect(PHONE_FOV_DEG).toBeLessThanOrEqual(30);
    expect(PHONE_LAWN_BOX.x).toEqual([-0.6, 10.6]);
    const v = SE;
    const { camera } = phoneShot(v, phoneHudFree(v, phoneTrayLayout(8, v)));
    expect(camera.fov).toBe(PHONE_FOV_DEG);
    const forward = camera.getWorldDirection(new Vector3());
    expect(MathUtils.radToDeg(Math.asin(-forward.y))).toBeCloseTo(PHONE_PITCH_DEG, 6);
    expect(forward.x).toBeCloseTo(0, 10);
  });

  it.each(CASES)('%s: every tile meets the minimums', (_name, v, side, hand, bars, belt) => {
    const { camera } = phoneShot(v, phoneHudFree(v, phoneTrayLayout(hand, v, { side, belt }), bars));
    const min = MIN.get(v)!;
    const back = laneTiles(camera, v, 0);
    const front = laneTiles(camera, v, 4);
    expect(back[0]).toBeGreaterThanOrEqual(min.back[0]);
    expect(back[1]).toBeGreaterThanOrEqual(min.back[1]);
    expect(front[0]).toBeGreaterThanOrEqual(min.front[0]);
    expect(front[1]).toBeGreaterThanOrEqual(min.front[1]);
  });

  it.each(SHORT)('%s: accepted shortfall, every tile meets the floor for its HUD', (_name, v, side, hand, bars, belt, hud) => {
    const floor = ACCEPTED.get(hud)?.get(v);
    const min = MIN.get(v);
    if (floor === undefined || min === undefined) throw new Error(`no floor for ${hud}`);
    // A floor is never under 90% of the spec minimum.
    for (const k of ['back', 'front'] as const) {
      for (const i of [0, 1] as const) expect(floor[k][i]).toBeGreaterThanOrEqual(0.9 * min[k][i]);
    }
    const { camera } = phoneShot(v, phoneHudFree(v, phoneTrayLayout(hand, v, { side, belt }), bars));
    const back = laneTiles(camera, v, 0);
    const front = laneTiles(camera, v, 4);
    expect(back[0]).toBeGreaterThanOrEqual(floor.back[0]);
    expect(back[1]).toBeGreaterThanOrEqual(floor.back[1]);
    expect(front[0]).toBeGreaterThanOrEqual(floor.front[0]);
    expect(front[1]).toBeGreaterThanOrEqual(floor.front[1]);
  });

  it.each(ALL)('%s: the whole lawn is inside the free rectangle', (_name, v, side, hand, bars, belt) => {
    const layout = phoneTrayLayout(hand, v, { side, belt });
    const free = phoneHudFree(v, layout, bars);
    const { camera } = phoneShot(v, free);
    for (const x of [0, 10]) {
      for (const z of [0, 5]) {
        const p = project(camera, v, x, z);
        expect(p.x).toBeGreaterThanOrEqual(free.left * v.width - 1e-6);
        expect(p.x).toBeLessThanOrEqual(v.width * (1 - free.right) + 1e-6);
        expect(p.y).toBeGreaterThanOrEqual(free.top * v.height - 1e-6);
        expect(p.y).toBeLessThanOrEqual(layout.bar.top + 1e-6);
      }
    }
  });

  it.each(ALL)('%s: pickTile agrees with the drawn tile at its centre and 1 px inside each corner', (_name, v, side, hand, bars, belt) => {
    const { camera } = phoneShot(v, phoneHudFree(v, phoneTrayLayout(hand, v, { side, belt }), bars));
    const ndc = (p: { x: number; y: number }): [number, number] => [p.x / v.width * 2 - 1, 1 - p.y / v.height * 2];
    for (let lane = 0; lane < 5; lane++) {
      for (let col = 0; col < 10; col++) {
        const c = project(camera, v, col + 0.5, lane + 0.5);
        expect(pickTile(...ndc(c), camera)).toEqual({ lane, col });
        for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
          const k = project(camera, v, col + dx, lane + dz);
          const inside = { x: k.x + Math.sign(c.x - k.x), y: k.y + Math.sign(c.y - k.y) };
          expect(pickTile(...ndc(inside), camera)).toEqual({ lane, col });
        }
      }
    }
  });

  it('keeps the lawn off the powers column: the column side has more room on the other side', () => {
    const v = SE;
    const plants = phoneShot(v, phoneHudFree(v, phoneTrayLayout(8, v, { side: 'plants' }))).camera;
    const zombies = phoneShot(v, phoneHudFree(v, phoneTrayLayout(8, v, { side: 'zombies' }))).camera;
    const mid = (cam: PerspectiveCamera): number => (project(cam, v, 0, 5).x + project(cam, v, 10, 5).x) / 2;
    expect(mid(plants)).toBeGreaterThan(v.width / 2);
    expect(mid(zombies)).toBeLessThan(v.width / 2);
    expect(mid(plants) + mid(zombies)).toBeCloseTo(v.width, 6);
  });

  it('a resize (frameLawn) and frameSubject(null) keep the phone shot', () => {
    const v = SE;
    const free = phoneHudFree(v, phoneTrayLayout(8, v));
    const { camera, rig } = phoneShot(v, free);
    const fresh = (aspect: number): number[] => {
      const c = rendererCamera();
      new CameraRig(c).framePhoneLawn(aspect, free);
      return c.matrixWorld.elements;
    };
    rig.frameLawn(932 / 430);
    expect(camera.matrixWorld.elements).toEqual(fresh(932 / 430));
    rig.frameSubject({ x: [2, 4], y: [0, 1], z: [1, 2] });
    rig.frameSubject(null);
    expect(camera.matrixWorld.elements).toEqual(fresh(932 / 430));
    expect(camera.fov).toBe(PHONE_FOV_DEG);
  });

  it('a scene that has taken the camera keeps it: the battle screen closing does not snap it back to the lawn', () => {
    const v = SE;
    const free = phoneHudFree(v, phoneTrayLayout(8, v));
    const aspect = v.width / v.height;
    const { camera, rig } = phoneShot(v, free);
    // The map (or the ending) frames its own subject before the battle screen unmounts...
    rig.frameSubject({ x: [1, 9], y: [0, 2], z: [-3, 1] }, { pitchDeg: 40 });
    const map = camera.matrixWorld.elements.slice();
    // ...whose unmount then puts today's lawn back: the map's shot must not move.
    rig.framePhoneLawn(aspect, null);
    expect(camera.matrixWorld.elements).toEqual(map);
    // A phone fit while the map is up changes only the lawn the map returns to.
    rig.framePhoneLawn(aspect, free);
    expect(camera.matrixWorld.elements).toEqual(map);
    rig.frameSubject(null);
    const fresh = rendererCamera();
    new CameraRig(fresh).framePhoneLawn(aspect, free);
    expect(camera.matrixWorld.elements).toEqual(fresh.matrixWorld.elements);
  });

  it('punch, shake, intro and focus return to the phone shot after reset()', () => {
    const v = PRO_MAX;
    const { camera, rig } = phoneShot(v, phoneHudFree(v, phoneTrayLayout(10, v, { side: 'zombies' }), 20));
    const home = camera.matrixWorld.elements.slice();
    rig.punch(0.05, 0.3, 2.5);
    rig.shake(1, 0.4);
    void rig.playIntro(1.2);
    rig.focus({ x: [3, 5], y: [0, 1], z: [1, 2] });
    rig.setParallax(0.5, -0.5);
    for (let i = 0; i < 6; i++) rig.update(1 / 60);
    expect(camera.matrixWorld.elements).not.toEqual(home);
    rig.reset();
    camera.updateMatrixWorld(true);
    const after = camera.matrixWorld.elements;
    for (let i = 0; i < 16; i++) expect(after[i]).toBeCloseTo(home[i] ?? Number.NaN, 9);
    expect(camera.fov).toBe(PHONE_FOV_DEG);
  });

  it('a focus on a phone is framed at the phone field of view, and eases back to the phone shot', () => {
    const v = SE;
    const { camera, rig } = phoneShot(v, phoneHudFree(v, phoneTrayLayout(8, v)));
    const home = camera.position.clone();
    const box = { x: [3, 5], y: [0, 1], z: [1, 2] } as const;
    rig.focus(box, { side: 0.05, top: 0.06, bottom: 0.08 });
    for (let t = 0; t < 1.2; t += 1 / 60) rig.update(1 / 60);
    camera.updateMatrixWorld(true);
    for (const x of box.x) for (const y of box.y) for (const z of box.z) {
      const p = new Vector3(x, y, z).project(camera);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(1);
    }
    rig.focus(null);
    for (let t = 0; t < 1.2; t += 1 / 60) rig.update(1 / 60);
    expect(camera.position.distanceTo(home)).toBeLessThan(1e-9);
  });

  it('ignores a broken measurement: a non-finite or huge share still frames the lawn on screen', () => {
    const v = SE;
    const { camera } = phoneShot(v, { top: Number.NaN, bottom: 0.9, left: -1, right: Infinity });
    for (const x of [0, 10]) for (const z of [0, 5]) {
      const p = new Vector3(x, 0, z).project(camera);
      expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(1);
    }
  });
});

describe('phoneLawnFrontY: the near edge of the lanes as the phone camera frames them', () => {
  it.each(ALL)('%s: the same y as the shot, and on or above the bar', (_name, v, side, hand, bars, belt) => {
    const layout = phoneTrayLayout(hand, v, { side, belt });
    const { camera } = phoneShot(v, phoneHudFree(v, layout, bars));
    const y = Math.max(project(camera, v, 0, 5).y, project(camera, v, 10, 5).y);
    expect(phoneLawnFrontY(v, layout, bars)).toBeCloseTo(y, 6);
    expect(phoneLawnFrontY(v, layout, bars)).toBeLessThanOrEqual(layout.bar.top + 1e-6);
    // The lawn fills the room down to the bar (the shot is as close as it can be).
    expect(phoneLawnFrontY(v, layout, bars)).toBeGreaterThan(layout.bar.top - 40);
  });
});
