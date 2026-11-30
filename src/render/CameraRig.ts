import { Euler, MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { LAWN_COLS, LAWN_LANES, PLANT_BASE_X, ZOMBIE_BASE_X } from './coords';
import type { Faction } from './types';

const FOV_DEG = 30;

/** A box in world space that a shot must keep on screen. */
export interface FrameBox {
  readonly x: readonly [number, number];
  readonly y: readonly [number, number];
  readonly z: readonly [number, number];
}

/** How a box is looked at. Anything left out is as for the lawn. */
export interface FrameView {
  /** Degrees the camera is tipped down (default 52). */
  pitchDeg?: number;
  /** Degrees the camera is swung round the box towards +X (default 0, straight on). */
  yawDeg?: number;
  /** Shares of the screen kept clear at each side, at the top and at the bottom. */
  side?: number;
  top?: number;
  bottom?: number;
}

/** What is being framed: the box, the angles (radians) and the free part of the screen (NDC). */
interface Subject {
  box: FrameBox;
  pitch: number;
  yaw: number;
  freeX: number;
  freeTop: number;
  freeBottom: number;
  /**
   * Phones only: different free room on the left and the right (NDC), for the powers column on
   * one edge. When either is absent the sides are `freeX` both, by today's symmetric maths.
   */
  freeLeft?: number;
  freeRight?: number;
  /** Phones only: the field of view (degrees); absent, `FOV_DEG`. */
  fovDeg?: number;
}

/** Shares of the screen (0..1) a HUD takes at each edge: what a phone lawn shot keeps clear. */
export interface ScreenShares {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/**
 * Pulled in by a hair so rounding never puts a corner outside the free part of the screen.
 */
const HAIR = 1e-6;
const free = (share: number): number => 1 - 2 * share - HAIR;

/**
 * The lawn shot (art bible section 4): pitched 52° down, no yaw. What must stay on screen
 * is the lawn, both bases and the tallest thing standing on them. The HUD leaves 3% side
 * margins; the top 9% is the top bar and the bottom 22% the card tray.
 */
const LAWN: Subject = {
  box: { x: [-1.9, 11.9], y: [0, 2.4], z: [-0.3, 5.3] },
  pitch: MathUtils.degToRad(52),
  yaw: 0,
  freeX: free(0.03),
  freeTop: free(0.09),
  freeBottom: free(0.22),
};
/**
 * The phone lawn shot (spec §6.3): steeper and narrower than the iPad's. The frame box is the
 * lawn itself (z 0–5) with 0.6 either side across, so the bases go partly off screen while the
 * lawn never does, and 0.8 of height: a short unit on the back lane stays clear of the top strip,
 * a tall one reaches up behind it. With the iPad's 2.4 of height and its lips, no pitch or field
 * of view within the spec's bounds (55–65°, 24–30°) reaches §6.3's tile minimums under the phone
 * HUD. Of those bounds, 59° and 29° give the biggest smallest tile for this box (Task 9 ruling).
 */
export const PHONE_PITCH_DEG = 59;
export const PHONE_FOV_DEG = 29;
export const PHONE_LAWN_BOX: FrameBox = { x: [-0.6, 10.6], y: [0, 0.8], z: [0, 5] };
/** A share no HUD edge takes more of, so a broken measurement never leaves no room at all. */
const PHONE_SHARE_MAX = 0.45;
const share = (v: number): number => (Number.isFinite(v) ? MathUtils.clamp(v, 0, PHONE_SHARE_MAX) : 0);

/** The phone lawn shot for a HUD taking `hud` of the screen. */
function phoneSubject(hud: ScreenShares): Subject {
  const left = free(share(hud.left));
  const right = free(share(hud.right));
  return {
    box: PHONE_LAWN_BOX,
    pitch: MathUtils.degToRad(PHONE_PITCH_DEG),
    yaw: 0,
    freeX: Math.min(left, right),
    freeTop: free(share(hud.top)),
    freeBottom: free(share(hud.bottom)),
    freeLeft: left,
    freeRight: right,
    fovDeg: PHONE_FOV_DEG,
  };
}

/** The subject framing `box` the way `view` says. */
function subjectOf(box: FrameBox, view: FrameView): Subject {
  return {
    box,
    pitch: view.pitchDeg === undefined ? LAWN.pitch : MathUtils.degToRad(MathUtils.clamp(view.pitchDeg, -89, 89)),
    yaw: MathUtils.degToRad(view.yawDeg ?? 0),
    freeX: free(view.side ?? 0.03),
    freeTop: free(view.top ?? 0.09),
    freeBottom: free(view.bottom ?? 0.22),
  };
}

/** Below this pitch the view never meets the ground near the box, so the camera orbits the box itself. */
const MIN_GROUND_PITCH = MathUtils.degToRad(12);

/** A camera placement: orbiting `pivot` at `distance`, turned by `yaw` and tipped down by `pitch`. */
interface Orbit {
  pivot: Vector3;
  yaw: number;
  pitch: number;
  distance: number;
}

const easeInOutCubic = (u: number): number => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const easeOutCubic = (u: number): number => 1 - Math.pow(1 - u, 3);

/** Smooth, repeatable wobble in −1..1 for the shake (no random numbers, so replays match). */
const wobble = (t: number, seed: number): number =>
  (Math.sin(t * 61.7 + seed) + 0.6 * Math.sin(t * 97.3 + seed * 2.3) + 0.3 * Math.sin(t * 151.1 + seed * 4.1)) / 1.9;

const euler = new Euler(0, 0, 0, 'YXZ');
const scratch = new Vector3();
/** A punch with a focus leans this share of the way towards its lane. */
const PUNCH_LEAN = 0.4;

/** A focus (`focus`) eases in, and back to the framed shot, over this long. */
export const FOCUS_SECONDS = 0.8;

/** The victory shot's pitch (degrees down) and distance (share of the framed shot's). */
const VICTORY_PITCH_DEG = 52;
const VICTORY_DISTANCE = 0.62;

/** Frames the lawn for any window shape and layers intro, parallax, punch, shake and the victory orbit on top. */
export class CameraRig {
  private readonly camera: PerspectiveCamera;

  /** The lawn shot: today's, or the phone's once `framePhoneLawn` set it. */
  private lawn: Subject = LAWN;
  /** What `frameLawn` frames: the lawn, unless `frameSubject` named something else. */
  private subject: Subject = LAWN;
  /** The framed shot every motion starts from and returns to. */
  private readonly home: Orbit = { pivot: new Vector3(), yaw: 0, pitch: LAWN.pitch, distance: 30 };
  private readonly pose: Orbit = { pivot: new Vector3(), yaw: 0, pitch: LAWN.pitch, distance: 30 };

  private parallaxTarget = { x: 0, y: 0 };
  private parallax = { x: 0, y: 0 };

  private shakeStrength = 0;
  private shakeSeconds = 0;
  private shakeLeft = 0;
  private shakeClock = 0;

  private punchAmount = 0;
  private punchSeconds = 0;
  private punchLeft = 0;
  /** The lane line (world z) a punch leans towards, or NaN for straight in. */
  private punchFocusZ = Number.NaN;

  private introSeconds = 0;
  private introLeft = 0;
  private introDone: (() => void) | null = null;

  /** What `focus` looks at (null: back to the framed shot), its shot, and how far in it is (0..1). */
  private focusSubject: Subject | null = null;
  private readonly focusOrbit: Orbit = { pivot: new Vector3(), yaw: 0, pitch: LAWN.pitch, distance: 30 };
  private focusWeight = 0;

  private victory: Faction | null = null;
  private victoryClock = 0;
  /** Where the victory shot looks, along the lawn (see `orbitVictory`). */
  private victoryPivotX = 0;

  constructor(camera: PerspectiveCamera) {
    this.camera = camera;
    this.frameLawn(camera.aspect);
  }

  /**
   * Sets the camera for a window of this aspect ratio: field of view 30°, pitched 52° down,
   * no yaw, as close as it can be with the whole frame box inside the HUD-free rectangle.
   * The renderer calls this on every resize. A scene that has named another subject with
   * `frameSubject` keeps that subject: it is re-fitted to the new shape instead.
   */
  frameLawn(aspect: number): void {
    this.fitSubject(aspect);
  }

  /**
   * Frames `box` instead of the lawn, from now on and through every resize; `null` goes back
   * to the lawn. For scenes that show something other than a match, such as the model gallery.
   */
  frameSubject(box: FrameBox | null, view: FrameView = {}): void {
    this.subject = box ? subjectOf(box, view) : this.lawn;
    this.fitSubject(this.camera.aspect);
  }

  /**
   * Phones: the lawn shot from now on is the phone's (`PHONE_PITCH_DEG`, `PHONE_FOV_DEG`,
   * `PHONE_LAWN_BOX`), fitted into the part of the screen `hud` leaves free, with the powers
   * column's edge free of it. It lasts through resizes, `reset` and `frameSubject(null)`; `null`
   * goes back to today's lawn shot. A scene framing another subject keeps it (the lawn it returns
   * to changes). Every motion layers on top as on the lawn shot.
   */
  framePhoneLawn(aspect: number, hud: ScreenShares | null): void {
    const onLawn = this.subject === this.lawn;
    this.lawn = hud === null ? LAWN : phoneSubject(hud);
    if (onLawn) this.subject = this.lawn;
    this.fitSubject(aspect);
  }

  /**
   * Eases over `FOCUS_SECONDS` from the framed shot to one of `box` (as `frameSubject` would frame
   * it), and stays on it; `null` eases back to the framed shot, exactly. Called again with another
   * box while focused, the camera follows the new box from where it is (a pan). Kept through
   * resizes; `reset` drops it at once. For a short look at something during a match (the twist
   * lesson), where the framed shot must come back untouched.
   */
  focus(box: FrameBox | null, view: FrameView = {}): void {
    this.focusSubject = box ? this.underHud(subjectOf(box, view), view) : null;
    if (this.focusSubject !== null) this.fit(this.focusSubject, this.focusOrbit);
    this.apply();
  }

  /**
   * Phones (a phone lawn shot is on): a close-up that names none of its margins keeps out from
   * under the phone HUD, with the lawn shot's free room on each edge and its field of view, in
   * place of the iPad HUD's shares. Anywhere else `subject` as it is.
   */
  private underHud(subject: Subject, view: FrameView): Subject {
    const lawn = this.lawn;
    if (lawn.freeLeft === undefined || lawn.freeRight === undefined) return subject;
    if (view.side !== undefined || view.top !== undefined || view.bottom !== undefined) return subject;
    return {
      ...subject,
      freeX: lawn.freeX,
      freeTop: lawn.freeTop,
      freeBottom: lawn.freeBottom,
      freeLeft: lawn.freeLeft,
      freeRight: lawn.freeRight,
    };
  }

  /** A focus is on, or still easing back. */
  get focusing(): boolean {
    return this.focusSubject !== null || this.focusWeight > 0;
  }

  /**
   * Places the camera, for a window of this aspect ratio, as close as it can be with the
   * current subject's box inside the part of the screen left free, at the subject's angles.
   */
  private fitSubject(aspect: number): void {
    const camera = this.camera;
    camera.fov = this.subject.fovDeg ?? FOV_DEG;
    camera.aspect = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
    camera.updateProjectionMatrix();
    this.fit(this.subject, this.home);
    if (this.focusSubject !== null) this.fit(this.focusSubject, this.focusOrbit);
    this.apply();
  }

  /** The shot of `subject` for the camera's current aspect, into `out` (nothing else changes). */
  private fit(subject: Subject, out: Orbit): void {
    const camera = this.camera;
    const { box, pitch, yaw, freeX, freeTop, freeBottom, freeLeft, freeRight } = subject;
    // The camera's own field of view: FOV_DEG, or the phone lawn shot's (`fitSubject` set it).
    const tanY = Math.tan(MathUtils.degToRad(camera.fov) / 2);
    const tanX = tanY * camera.aspect;
    // Camera axes at this pitch and yaw. With no yaw, right is +X and `up` and `fwd` lie in
    // the YZ plane.
    const sinYaw = Math.sin(yaw);
    const cosYaw = Math.cos(yaw);
    const sinPitch = Math.sin(pitch);
    const cosPitch = Math.cos(pitch);
    const rightX = cosYaw;
    const rightZ = -sinYaw;
    const upX = -sinPitch * sinYaw;
    const upY = cosPitch;
    const upZ = -sinPitch * cosYaw;
    const fwdX = -cosPitch * sinYaw;
    const fwdY = -sinPitch;
    const fwdZ = -cosPitch * cosYaw;

    // Work relative to the box centre: the camera sits at centre − fwd·D + up·s + right·r.
    // A corner then has view x = a − r, view y = b − s and depth d + D, so every
    // screen-edge limit is linear in D, s and r.
    const cx = (box.x[0] + box.x[1]) / 2;
    const cy = (box.y[0] + box.y[1]) / 2;
    const cz = (box.z[0] + box.z[1]) / 2;
    const corners: { a: number; b: number; d: number }[] = [];
    for (const x of box.x) {
      for (const y of box.y) {
        for (const z of box.z) {
          corners.push({
            a: (x - cx) * rightX + (z - cz) * rightZ,
            b: (x - cx) * upX + (y - cy) * upY + (z - cz) * upZ,
            d: (x - cx) * fwdX + (y - cy) * fwdY + (z - cz) * fwdZ,
          });
        }
      }
    }

    // Smallest D that leaves some r with every corner between the side margins, and some s
    // with every corner between the top bar and the tray.
    const sides = freeLeft !== undefined && freeRight !== undefined;
    let distance = 0;
    for (const hi of corners) {
      for (const lo of corners) {
        distance = Math.max(
          distance,
          sides
            // A phone: `hi` right of the free part's right edge, `lo` left of its left edge, as up and down.
            ? (hi.a - lo.a - freeRight * tanX * hi.d - freeLeft * tanX * lo.d) / ((freeLeft + freeRight) * tanX)
            : (hi.a - lo.a) / (2 * (freeX * tanX)) - (hi.d + lo.d) / 2,
          (hi.b - lo.b - freeTop * tanY * hi.d - freeBottom * tanY * lo.d) / ((freeTop + freeBottom) * tanY),
        );
      }
    }
    // Centre the box in whatever room is left, across and up.
    const toRight = sides ? freeRight : freeX;
    const toLeft = sides ? freeLeft : freeX;
    let rMin = -Infinity;
    let rMax = Infinity;
    let sMin = -Infinity;
    let sMax = Infinity;
    for (const c of corners) {
      rMin = Math.max(rMin, c.a - toRight * tanX * (c.d + distance));
      rMax = Math.min(rMax, c.a + toLeft * tanX * (c.d + distance));
      sMin = Math.max(sMin, c.b - freeTop * tanY * (c.d + distance));
      sMax = Math.min(sMax, c.b + freeBottom * tanY * (c.d + distance));
    }
    const r = (rMin + rMax) / 2;
    const s = (sMin + sMax) / 2;

    const eyeX = cx - fwdX * distance + upX * s + rightX * r;
    const eyeY = cy - fwdY * distance + upY * s;
    const eyeZ = cz - fwdZ * distance + upZ * s + rightZ * r;
    // Store the shot as an orbit around the point on the ground the camera looks at (or,
    // for a view too level to meet the ground nearby, the point level with the box centre).
    const grounded = pitch >= MIN_GROUND_PITCH && eyeY > 0;
    const reach = grounded ? eyeY / sinPitch : distance;
    out.pivot.set(eyeX + fwdX * reach, grounded ? 0 : eyeY + fwdY * reach, eyeZ + fwdZ * reach);
    out.yaw = yaw;
    out.pitch = pitch;
    out.distance = reach;
  }

  /** Mouse position across the window, −1..1 on each axis; the camera leans a little towards it. */
  setParallax(nx: number, ny: number): void {
    this.parallaxTarget.x = Number.isFinite(nx) ? MathUtils.clamp(nx, -1, 1) : 0;
    this.parallaxTarget.y = Number.isFinite(ny) ? MathUtils.clamp(ny, -1, 1) : 0;
  }

  /** Shakes the picture; `strength` 1 is a heavy blow. Fades out over `seconds`. */
  shake(strength: number, seconds: number): void {
    if (!(strength > 0) || !(seconds > 0)) return;
    const current = this.shakeSeconds > 0 ? this.shakeStrength * (this.shakeLeft / this.shakeSeconds) ** 2 : 0;
    if (strength < current) return;
    this.shakeStrength = strength;
    this.shakeSeconds = seconds;
    this.shakeLeft = seconds;
  }

  /** A brief zoom towards the lawn: `amount` is the share of the distance, 0.04 is plenty. */
  punch(amount: number, seconds: number, focusZ?: number): void {
    if (!(amount > 0) || !(seconds > 0)) return;
    this.punchFocusZ = focusZ !== undefined && Number.isFinite(focusZ) ? focusZ : Number.NaN;
    this.punchAmount = amount;
    this.punchSeconds = seconds;
    this.punchLeft = seconds;
  }

  /** Starts from a wide establishing shot and eases into the frame; resolves when it lands. */
  playIntro(seconds: number): Promise<void> {
    this.finishIntro();
    if (!(seconds > 0)) return Promise.resolve();
    this.introSeconds = seconds;
    this.introLeft = seconds;
    const done = new Promise<void>((resolve) => {
      this.introDone = resolve;
    });
    this.apply();
    return done;
  }

  /**
   * Swings round to the winner's side and keeps drifting about it. The shot takes in the winner's
   * base and, when `focusX` (world x) says where the winners stand, them too, looking down onto
   * the lawn so it fills the frame rather than the sky beyond the island's edge.
   */
  orbitVictory(side: Faction, focusX?: number): void {
    this.finishIntro();
    this.victory = side;
    this.victoryClock = 0;
    const range = side === 'plants' ? PLANT_BASE_X : ZOMBIE_BASE_X;
    const baseX = (range[0] + range[1]) / 2;
    const inward = side === 'plants' ? 1 : -1;
    // Most of the way from the base to the winners, but always some way onto the lawn and never past half
    // of it, so the base stays in the shot.
    const toward = focusX === undefined || !Number.isFinite(focusX) ? baseX + inward * 2.4 : focusX;
    const reach = Math.min(LAWN_COLS / 2, Math.max(1.6, ((toward - baseX) * inward) * 0.6));
    this.victoryPivotX = baseX + inward * reach;
  }

  /**
   * Back to the plain framed shot: no victory orbit, shake, punch, parallax or intro (a pending
   * intro resolves). For a scene that hands the same camera to the next match.
   */
  reset(): void {
    this.finishIntro();
    this.victory = null;
    this.victoryClock = 0;
    this.focusSubject = null;
    this.focusWeight = 0;
    this.shakeLeft = 0;
    this.shakeSeconds = 0;
    this.punchLeft = 0;
    this.parallaxTarget.x = this.parallaxTarget.y = 0;
    this.parallax.x = this.parallax.y = 0;
    this.apply();
  }

  update(dtSeconds: number): void {
    const dt = dtSeconds > 0 ? Math.min(dtSeconds, 0.25) : 0;

    const follow = 1 - Math.exp(-dt * 5);
    this.parallax.x += (this.parallaxTarget.x - this.parallax.x) * follow;
    this.parallax.y += (this.parallaxTarget.y - this.parallax.y) * follow;
    if (Math.abs(this.parallax.x) < 1e-7 && this.parallaxTarget.x === 0) this.parallax.x = 0;
    if (Math.abs(this.parallax.y) < 1e-7 && this.parallaxTarget.y === 0) this.parallax.y = 0;

    this.shakeClock += dt;
    this.shakeLeft = Math.max(0, this.shakeLeft - dt);
    this.punchLeft = Math.max(0, this.punchLeft - dt);
    if (this.victory) this.victoryClock += dt;
    const towards = this.focusSubject !== null ? 1 : 0;
    if (this.focusWeight !== towards) {
      const stepBy = dt / FOCUS_SECONDS;
      this.focusWeight = towards > this.focusWeight ? Math.min(1, this.focusWeight + stepBy) : Math.max(0, this.focusWeight - stepBy);
    }

    if (this.introDone) {
      this.introLeft = Math.max(0, this.introLeft - dt);
      if (this.introLeft === 0) this.finishIntro();
    }

    this.apply();
  }

  private finishIntro(): void {
    this.introLeft = 0;
    const done = this.introDone;
    this.introDone = null;
    done?.();
  }

  /** Writes the camera transform for the current state. */
  private apply(): void {
    const { home, pose, camera } = this;
    pose.pivot.copy(home.pivot);
    pose.yaw = home.yaw;
    pose.pitch = home.pitch;
    pose.distance = home.distance;

    if (this.introDone) {
      // 1 at the opening shot, 0 on the frame.
      const k = 1 - easeInOutCubic(1 - this.introLeft / this.introSeconds);
      pose.yaw += MathUtils.degToRad(-24) * k;
      pose.pitch += MathUtils.degToRad(-22) * k;
      pose.distance *= 1 + 0.8 * k;
      pose.pivot.y -= 1.2 * k;
    }

    if (this.focusWeight > 0) {
      // Towards the focused shot (`focus`), eased; at 0 the framed shot is untouched.
      const k = easeInOutCubic(this.focusWeight);
      const f = this.focusOrbit;
      pose.pivot.lerp(f.pivot, k);
      pose.yaw = MathUtils.lerp(pose.yaw, f.yaw, k);
      pose.pitch = MathUtils.lerp(pose.pitch, f.pitch, k);
      pose.distance = MathUtils.lerp(pose.distance, f.distance, k);
    }

    if (this.victory) {
      const sign = this.victory === 'plants' ? -1 : 1;
      const k = easeInOutCubic(Math.min(this.victoryClock / 1.8, 1));
      // Look down at the winners' side from the lawn and sway gently about it: steep enough that
      // the lawn, not the sky past the island's edge, fills the frame.
      const yaw = -sign * MathUtils.degToRad(10 + 6 * Math.sin(this.victoryClock * 0.5));
      scratch.set(this.victoryPivotX, 0.5, LAWN_LANES / 2);
      pose.pivot.lerp(scratch, k);
      pose.yaw = MathUtils.lerp(pose.yaw, yaw, k);
      pose.pitch = MathUtils.lerp(pose.pitch, MathUtils.degToRad(VICTORY_PITCH_DEG), k);
      pose.distance = MathUtils.lerp(pose.distance, home.distance * VICTORY_DISTANCE, k);
    }

    pose.yaw += MathUtils.degToRad(1.4) * this.parallax.x;
    pose.pitch += MathUtils.degToRad(0.7) * this.parallax.y;

    if (this.punchLeft > 0) {
      const u = 1 - this.punchLeft / this.punchSeconds;
      const swell = u < 0.25 ? easeOutCubic(u / 0.25) : 1 - easeInOutCubic((u - 0.25) / 0.75);
      pose.distance *= 1 - this.punchAmount * swell;
      if (!Number.isNaN(this.punchFocusZ)) pose.pivot.z += (this.punchFocusZ - pose.pivot.z) * PUNCH_LEAN * swell;
    }

    euler.set(-pose.pitch, pose.yaw, 0);
    camera.quaternion.setFromEuler(euler);
    // Back away from the pivot along the view direction.
    camera.position.set(0, 0, pose.distance).applyQuaternion(camera.quaternion).add(pose.pivot);

    if (this.shakeLeft > 0) {
      const fade = (this.shakeLeft / this.shakeSeconds) ** 2;
      const reach = 0.16 * this.shakeStrength * fade;
      scratch.set(wobble(this.shakeClock, 1.3) * reach, wobble(this.shakeClock, 7.9) * reach, 0);
      camera.position.add(scratch.applyQuaternion(camera.quaternion));
    }

    camera.updateMatrixWorld(true);
  }
}
