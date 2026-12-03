// @vitest-environment happy-dom
import { PerspectiveCamera, Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Stage } from '../../src/app/Stage';
import { CameraRig, PHONE_FOV_DEG } from '../../src/render/CameraRig';

/** A Renderer without WebGL: a real scene, camera and rig, and nothing drawn. */
vi.mock('../../src/render/Renderer', () => {
  class FakeRenderer {
    readonly scene = new Scene();
    readonly camera = new PerspectiveCamera(30, 1, 2, 200);
    readonly rig = new CameraRig(this.camera);
    constructor() {
      this.rig.frameLawn(667 / 375);
    }
    resize(): void {}
    render(): void {}
    setQuality(): void {}
    setLook(): void {}
    dispose(): void {}
  }
  return { Renderer: FakeRenderer };
});

const stages: Stage[] = [];
afterEach(() => {
  for (const s of stages.splice(0)) s.dispose();
});

function build(options?: { phone?: boolean }): Stage {
  const s = new Stage(document.createElement('canvas'), 'low', options);
  stages.push(s);
  return s;
}

const hud = { top: 55 / 375, bottom: 102 / 375, left: 82 / 667, right: 10 / 667 };

describe('a built Stage takes the phone flag from its options for fitPhoneHud (mobile Task 9)', () => {
  it('phone: true frames the phone lawn shot', () => {
    const s = build({ phone: true });
    s.fitPhoneHud(hud);
    expect(s.camera.fov).toBe(PHONE_FOV_DEG);
  });

  it('no flag, or phone: false, leaves the camera exactly where it was', () => {
    for (const s of [build(), build({ phone: false })]) {
      const before = s.camera.matrixWorld.elements.slice();
      s.fitPhoneHud(hud);
      expect(s.camera.fov).toBe(30);
      expect(s.camera.matrixWorld.elements).toEqual(before);
    }
  });
});
