import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig, type FrameBox, type FrameView, type ScreenShares } from '../../src/render/CameraRig';
import { phoneHudFree, phoneTrayLayout, type Viewport } from '../../src/ui/hud/trayLayout';

// Mobile Task 11 (d): a lesson's close-up (the twist pan, `CameraRig.focus`) on a phone keeps out
// from under the phone HUD, as the lawn shot does; off phones it is today's close-up, bit for bit.

const SE: Viewport = { width: 667, height: 375, gutterX: 10, gutterBottom: 6, gutterTop: 6 };
const PRO_MAX: Viewport = { width: 932, height: 430, gutterX: 59, gutterBottom: 21, gutterTop: 6 };

/** The twist shows' shots (TwistTiles.ts): a lane strip, the racing lanes, a boulder. */
const SHOTS: [string, FrameBox, FrameView][] = [
  ['a lane strip', { x: [0, 10], y: [0, 1.4], z: [2, 3] }, { pitchDeg: 46 }],
  ['two lanes', { x: [1, 9], y: [0, 1.6], z: [1, 3] }, { pitchDeg: 44 }],
  ['a boulder', { x: [2.5, 4.5], y: [0, 1.2], z: [2, 3] }, { pitchDeg: 46 }],
];

/** A rig whose focus has eased all the way in (the ease runs on `update`). */
function focused(rig: CameraRig, camera: PerspectiveCamera, box: FrameBox, view: FrameView): void {
  rig.focus(box, view);
  for (let i = 0; i < 200; i++) rig.update(0.05);
  camera.updateMatrixWorld(true);
}

function corners(box: FrameBox): Vector3[] {
  const out: Vector3[] = [];
  for (const x of box.x) for (const y of box.y) for (const z of box.z) out.push(new Vector3(x, y, z));
  return out;
}

describe('a lesson close-up on a phone (CameraRig.focus after framePhoneLawn)', () => {
  for (const [name, view] of [['667x375', SE], ['932x430', PRO_MAX]] as const) {
    for (const side of ['plants', 'zombies'] as const) {
      for (const [shot, box, fv] of SHOTS) {
        it(`${name} ${side}: ${shot} stays inside the part of the screen the HUD leaves free`, () => {
          const camera = new PerspectiveCamera(30, 1, 2, 200);
          const rig = new CameraRig(camera);
          const hud: ScreenShares = phoneHudFree(view, phoneTrayLayout(10, view, { side }), 20);
          rig.framePhoneLawn(view.width / view.height, hud);
          focused(rig, camera, box, fv);
          for (const c of corners(box)) {
            const p = c.clone().project(camera);
            const x = (p.x + 1) / 2;
            const y = (1 - p.y) / 2;
            expect(y, `${c.toArray()} under the strip`).toBeGreaterThanOrEqual(hud.top - 1e-6);
            expect(y, `${c.toArray()} under the bar`).toBeLessThanOrEqual(1 - hud.bottom + 1e-6);
            expect(x, `${c.toArray()} under the left edge`).toBeGreaterThanOrEqual(hud.left - 1e-6);
            expect(x, `${c.toArray()} under the right edge`).toBeLessThanOrEqual(1 - hud.right + 1e-6);
          }
        });
      }
    }
  }

  it('a view that names its own margins keeps them on a phone', () => {
    const view = SE;
    const hud = phoneHudFree(view, phoneTrayLayout(10, view), 0);
    const a = new PerspectiveCamera(30, 1, 2, 200);
    const b = new PerspectiveCamera(30, 1, 2, 200);
    const ra = new CameraRig(a);
    const rb = new CameraRig(b);
    ra.framePhoneLawn(view.width / view.height, hud);
    rb.framePhoneLawn(view.width / view.height, hud);
    const box = SHOTS[0]![1];
    focused(ra, a, box, { pitchDeg: 46, side: 0.05, top: 0.06, bottom: 0.08 });
    focused(rb, b, box, { pitchDeg: 46 });
    expect(a.matrixWorld.toArray()).not.toEqual(b.matrixWorld.toArray());
  });

  it('off a phone (and after the phone shot is dropped) the close-up is today\'s, bit for bit', () => {
    const box = SHOTS[0]![1];
    const fresh = new PerspectiveCamera(30, 1, 2, 200);
    const plain = new CameraRig(fresh);
    plain.frameLawn(1024 / 704);
    focused(plain, fresh, box, { pitchDeg: 46 });

    const back = new PerspectiveCamera(30, 1, 2, 200);
    const rig = new CameraRig(back);
    rig.framePhoneLawn(1024 / 704, phoneHudFree(SE, phoneTrayLayout(10, SE), 20));
    rig.framePhoneLawn(1024 / 704, null);
    focused(rig, back, box, { pitchDeg: 46 });
    expect(back.matrixWorld.toArray()).toEqual(fresh.matrixWorld.toArray());
    expect(back.projectionMatrix.toArray()).toEqual(fresh.projectionMatrix.toArray());
  });
});
