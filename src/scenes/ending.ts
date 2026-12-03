import { Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { BufferGeometry, Object3D } from 'three';
import type { Director, StageLike } from '../app/Stage';
import { ALL_CARDS } from '../data/units';
import { NO_TWIST } from '../sim/lawn';
import type { Save } from '../progress/save';
import type { Faction } from '../sim/types';
import { MATTE_PLASTIC } from '../render/look';
import { BaseView } from '../render/models/bases';
import { getModelDef } from '../render/models/registry';
import { PALETTE } from '../render/palette';
import { ModelInstance } from '../render/voxel/rig';
import { BoxBatch, seededRandom } from '../render/world/boxes';
import { stopUiSound, uiSound } from '../ui/uiSound';
import './ending.css';

// The campaign endings (worlds 5, content design section 3 "The campaign endings"). Pictures, music
// and the boys' portraits; never a word. Lukas's: Toby's crypt cracks and crumbles into crystal
// blocks, the ten plants cheer one after another, Lukas's portrait drops in a gold frame, confetti.
// Toby's: King Sunflower bows and shrinks to a seed, the ten zombies climb the treehouse ladder, a
// brain flag goes up on the roof with Toby's portrait, confetti. Each is a director on the app's one
// stage (no renderer of its own) with a small HTML layer over it: the HOME button (a house, 96 px)
// and the portrait. HOME leaves at any moment; any tap leaves once `TAP_AFTER_SECONDS` have passed
// (the house then pulses), so an ending can never freeze.

/** The level whose first win ends each side's campaign. */
export const FINALE: Readonly<Record<Faction, string>> = { plants: 'p5-8', zombies: 'z5-8' };

/** Any tap goes on from this long after the ending starts; HOME works at once. */
export const TAP_AFTER_SECONDS = 4;
/** The HOME button's side in CSS pixels (the kid minimum is 64). */
export const HOME_PX = 96;
/** The frames the pieces first shown later are drawn once at no size, so nothing hitches when they appear. */
const WARM_FRAMES = 3;

/** True only for the first win of a finale (`p5-8` / `z5-8`): a win with no stars on it before the match. */
export function firstFinaleWin(levelId: string, starsBefore: number, won: boolean): boolean {
  return won && starsBefore === 0 && (levelId === FINALE.plants || levelId === FINALE.zombies);
}

/** Whether `side`'s trophy stands on the map: its finale has stars on it (no save key of its own). */
export function trophyOn(save: Save, side: Faction): boolean {
  return (save[side].stars[FINALE[side]] ?? 0) > 0;
}

export interface EndingOptions {
  /** The ending is over (HOME, or a tap after 4 s): the caller goes on. Called once. */
  onDone(): void;
  /** The boy's portrait for the frame / flag (default: the app's own). */
  portrait?: string;
  /** Milliseconds, for the 4 s rule (tests pass their own). */
  clock?: () => number;
}

export interface EndingHandle {
  /** Takes the scene, the HTML layer and every timer out; safe to call twice, and after the end. */
  dispose(): void;
}

// ---- The stage -----------------------------------------------------------------------------

let stageRef: StageLike | null = null;

/** The app's stage, where an ending plays (the game sets it; with none, an ending is its HTML layer only). */
export function setEndingStage(stage: StageLike | null): void {
  stageRef = stage;
}

const DEFAULT_PORTRAIT: Record<Faction, string> = {
  plants: `${import.meta.env.BASE_URL}portraits/lukas.png`,
  zombies: `${import.meta.env.BASE_URL}portraits/toby.png`,
};

// ---- Geometry ------------------------------------------------------------------------------

const CONFETTI_AT = new Vector3();

/** A crystal block of the crypt's violet (a deep one and a light one), a fifth of a tile across. */
function crystalBlock(light: boolean): BufferGeometry {
  const b = new BoxBatch();
  b.box(-0.11, 0, -0.11, 0.22, 0.22, 0.22, light ? '#8A52F0' : '#7133E8', light ? '#C9A6FF' : '#A879FF');
  return b.build();
}

/** A sunflower seed standing on its end: a pale striped husk. */
function seedGeometry(): BufferGeometry {
  const b = new BoxBatch();
  b.boxOn(0, 0, 0, 0.44, 0.12, 0.26, '#3A2A1A');
  b.boxOn(0, 0.12, 0, 0.58, 0.22, 0.36, '#3A2A1A', '#F4EEE0');
  b.boxOn(0, 0.34, 0, 0.5, 0.22, 0.32, '#F4EEE0', '#FFFFFF');
  b.boxOn(0, 0.56, 0, 0.32, 0.18, 0.22, '#3A2A1A', '#6B5A48');
  return b.build();
}

/** A ladder leaning on the tree: two rails and rungs, `height` tall and `width` across (along z). */
function ladderGeometry(height: number, width: number): BufferGeometry {
  const b = new BoxBatch();
  for (const z of [-width / 2, width / 2]) b.boxOn(0, 0, z, 0.07, height, 0.07, PALETTE.walnutDark, PALETTE.walnut);
  for (let y = 0.2; y < height; y += 0.26) b.boxOn(0, y, 0, 0.05, 0.05, width, PALETTE.walnutDark, PALETTE.walnutLight);
  return b.build();
}

/** The brain flag: a pole and a pink cloth with a lighter brain (two lobes, a fold) on it. */
function brainFlagGeometry(): BufferGeometry {
  const b = new BoxBatch();
  const H = 1.9;
  b.boxOn(0, 0, 0, 0.08, H, 0.08, PALETTE.walnutDark, PALETTE.walnut);
  b.boxOn(0, H, 0, 0.13, 0.09, 0.13, PALETTE.petal);
  // The cloth flies towards the lawn (+x), a big pink flag with a pale brain on it.
  b.box(0.04, H - 0.86, -0.03, 1.1, 0.86, 0.06, '#B01C5C', '#D6307A');
  b.box(0.2, H - 0.7, -0.05, 0.36, 0.54, 0.1, '#FF9DBE', '#FFC4D8');
  b.box(0.6, H - 0.7, -0.05, 0.36, 0.54, 0.1, '#FF9DBE', '#FFC4D8');
  b.box(0.54, H - 0.7, -0.06, 0.06, 0.54, 0.12, '#D9648F');
  b.box(0.3, H - 0.56, -0.06, 0.14, 0.06, 0.12, '#D9648F');
  b.box(0.7, H - 0.56, -0.06, 0.14, 0.06, 0.12, '#D9648F');
  return b.build();
}

// ---- The scene ---------------------------------------------------------------------------

/** What the HTML layer lets the scene do. */
interface Layer {
  /** A moment of the ending, for the pictures over it (`data-beat`) and tests. */
  beat(name: string): void;
}

/** Things drawn at no size for the first frames, so their first real draw is not a hitch. */
class Warm {
  private frames = WARM_FRAMES;
  private readonly kept: { o: Object3D; visible: boolean; scale: number; at: Vector3 }[] = [];
  constructor(objects: readonly Object3D[]) {
    for (const o of objects) {
      this.kept.push({ o, visible: o.visible, scale: o.scale.x, at: o.position.clone() });
      o.visible = true;
      o.scale.setScalar(1e-4);
      o.position.set(5, 0, 2.5);
    }
  }

  /** Counts a frame; true while still warming. Puts everything back after the last one. */
  tick(): boolean {
    if (this.frames <= 0) return false;
    if (--this.frames > 0) return true;
    for (const k of this.kept) {
      k.o.visible = k.visible;
      k.o.scale.setScalar(k.scale);
      k.o.position.copy(k.at);
    }
    return false;
  }
}

const easeOut = (u: number): number => 1 - (1 - u) ** 3;
const clamp01 = (u: number): number => (u < 0 ? 0 : u > 1 ? 1 : u);
const sparkRandom = seededRandom(0xe17d);

/** The shared parts of both endings: the clock, the one-shot beats, the models, the warm-up and the clean-up. */
abstract class Scene implements Director {
  protected t = 0;
  protected readonly root = new Group();
  protected readonly material = new MeshStandardMaterial(MATTE_PLASTIC);
  protected readonly geometries: BufferGeometry[] = [];
  protected readonly models: ModelInstance[] = [];
  protected warm: Warm | null = null;
  private readonly fired = new Set<string>();
  private attached = false;

  constructor(protected readonly stage: StageLike, protected readonly layer: Layer) {
    this.root.name = 'ending';
  }

  /** Builds the scene and puts it on the stage. */
  open(): void {
    this.stage.show(this);
    this.stage.scene.add(this.root);
    this.attached = true;
    this.stage.rig.frameSubject({ x: [-1.8, 11.8], y: [0, 3.4], z: [-0.2, 5.2] }, { pitchDeg: 38, side: 0.02, top: 0.1, bottom: 0.08 });
    this.build();
  }

  protected abstract build(): void;
  protected abstract run(dt: number): void;
  protected abstract release(): void;

  /** Runs `fn` once, the first frame the clock reaches `at`. */
  protected at(name: string, at: number, fn: () => void): void {
    if (this.t < at || this.fired.has(name)) return;
    this.fired.add(name);
    this.layer.beat(name);
    fn();
  }

  protected mesh(geometry: BufferGeometry, name: string): Mesh {
    this.geometries.push(geometry);
    const mesh = new Mesh(geometry, this.material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    return mesh;
  }

  protected model(key: string, level = 1): ModelInstance {
    const m = new ModelInstance(getModelDef(key), level);
    this.models.push(m);
    this.root.add(m.root);
    return m;
  }

  /** A pop of confetti over `x`, `z` on the lawn. */
  protected confetti(x: number, y: number, z: number): void {
    this.stage.fx.confetti(CONFETTI_AT.set(x, y, z));
  }

  step(): void {}

  frame(_alpha: number, realDt: number): void {
    const dt = realDt > 0 ? Math.min(realDt, 0.1) : 0;
    if (this.warm !== null && this.warm.tick()) {
      for (const m of this.models) m.update(0);
      return;
    }
    this.warm = null;
    this.t += dt;
    this.run(dt);
    for (const m of this.models) m.update(dt);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    for (const m of this.models) m.dispose();
    this.models.length = 0;
    this.release();
    for (const g of this.geometries) g.dispose();
    this.geometries.length = 0;
    this.material.dispose();
    this.stage.scene.remove(this.root);
    this.root.clear();
    this.stage.rig.frameSubject(null);
  }

  /** A pop of confetti somewhere over the lawn every `every` seconds from `from` on. */
  protected rain(from: number, every: number, key: string): void {
    const n = Math.floor((this.t - from) / every);
    if (this.t < from || this.fired.has(`${key}${n}`)) return;
    this.fired.add(`${key}${n}`);
    this.confetti(1 + sparkRandom() * 8.6, 3.2, 1.2 + sparkRandom() * 2.6);
  }
}

/** Lukas's ending: the crypt cracks and crumbles into crystal blocks; the ten plants cheer in a row. */
class LukasEnding extends Scene {
  private crypt: BaseView | null = null;
  private plants: { m: ModelInstance; next: number }[] = [];
  private blocks: { mesh: Mesh; v: Vector3; landed: boolean }[] = [];
  private burst = false;

  protected build(): void {
    this.stage.setWorld('citadel', NO_TWIST);
    const crypt = new BaseView('zombies');
    crypt.warm(WARM_FRAMES);
    this.root.add(crypt.group);
    this.crypt = crypt;

    ALL_CARDS.plants.forEach((key, i) => {
      const m = this.model(key);
      m.root.position.set(i + 0.5, 0, 4.3);
      m.play('idle');
      this.plants.push({ m, next: 3.4 + i * 0.28 });
    });

    const geometries = [crystalBlock(false), crystalBlock(true)];
    const random = seededRandom(5);
    for (let i = 0; i < 44; i++) {
      const mesh = this.mesh(geometries[i % 2] as BufferGeometry, `ending-block-${i}`);
      mesh.scale.setScalar(1e-4);
      mesh.position.set(10.9, 0.8, 2.5);
      mesh.userData.spin = (random() - 0.5) * 8;
      this.blocks.push({ mesh, v: new Vector3(), landed: false });
    }
    this.warm = new Warm(this.blocks.map((b) => b.mesh));
    uiSound('ending');
  }

  protected run(dt: number): void {
    const crypt = this.crypt as BaseView;
    this.at('crack', 0.9, () => { crypt.hit(null); crypt.setHealth(0.2); });
    this.at('crack2', 1.4, () => crypt.hit(null));
    this.at('fall', 1.9, () => { void crypt.collapse(); uiSound('collapse'); });
    this.at('crystals', 2.5, () => this.crumble());
    this.at('cheer', 3.4, () => {});
    this.at('frame', 5.2, () => this.confetti(5, 3, 2.5));
    crypt.update(dt, this.t);
    this.fall(dt);
    for (const p of this.plants) {
      if (this.t < p.next) continue;
      p.next += 1.9;
      p.m.play('cheer');
      this.confetti(p.m.root.position.x, 1.2, p.m.root.position.z);
      uiSound('bounty', { pitch: 1 + 0.06 * this.plants.indexOf(p) });
    }
    this.rain(5.4, 0.6, 'rain');
  }

  /** The crypt's blocks fly up out of the rubble. */
  private crumble(): void {
    this.burst = true;
    for (const b of this.blocks) {
      b.mesh.scale.setScalar(1);
      b.mesh.position.set(10.9 + (sparkRandom() - 0.5) * 1.4, 0.7 + sparkRandom() * 0.8, 2.5 + (sparkRandom() - 0.5) * 2.2);
      b.v.set(-1.8 - sparkRandom() * 3.4, 3 + sparkRandom() * 3.6, (sparkRandom() - 0.5) * 3);
    }
  }

  private fall(dt: number): void {
    if (!this.burst) return;
    for (const b of this.blocks) {
      if (b.landed) continue;
      b.v.y -= 14 * dt;
      b.mesh.position.addScaledVector(b.v, dt);
      b.mesh.rotation.y += (b.mesh.userData.spin as number) * dt;
      if (b.mesh.position.y <= 0.02) {
        b.mesh.position.y = 0.02;
        b.landed = true;
        b.mesh.rotation.y = Math.round(b.mesh.rotation.y / (Math.PI / 4)) * (Math.PI / 4);
      }
    }
  }

  protected release(): void {
    if (this.crypt !== null) {
      this.root.remove(this.crypt.group);
      this.crypt.dispose();
      this.crypt = null;
    }
    this.plants = [];
    this.blocks = [];
  }
}

/** The treehouse ladder: where it stands on the lawn side, how high, and how far its top leans in. */
const LADDER = { x: -0.15, z: 2.5, h: 2.1, lean: 0.62, width: 1 } as const;
const ZOMBIE_SCALE = 0.85;
const CLIMB_SECONDS = 1.3;
const WALK_SPEED = 4.5;

/** Toby's ending: King Sunflower bows and shrinks to a seed; the ten zombies climb to the roof and raise the brain flag. */
class TobyEnding extends Scene {
  private tree: BaseView | null = null;
  private king: ModelInstance | null = null;
  private seed: Mesh | null = null;
  private flag: Mesh | null = null;
  private zombies: { m: ModelInstance; start: number; slot: number; top: boolean }[] = [];
  private lastTop = Infinity;

  protected build(): void {
    this.stage.setWorld('backyard', NO_TWIST);
    const tree = new BaseView('plants');
    tree.warm(WARM_FRAMES);
    this.root.add(tree.group);
    this.tree = tree;

    const king = this.model('kingSunflower');
    king.root.scale.setScalar(4);
    king.root.position.set(3.4, 0, 2.5);
    this.king = king;
    const seed = this.mesh(seedGeometry(), 'ending-seed');
    seed.position.set(3.4, 0, 2.5);
    seed.scale.setScalar(1e-4);
    this.seed = seed;

    const ladder = this.mesh(ladderGeometry(Math.hypot(LADDER.h, LADDER.lean), LADDER.width), 'ending-ladder');
    ladder.position.set(LADDER.x, 0, LADDER.z);
    ladder.rotation.z = Math.atan2(LADDER.lean, LADDER.h);

    const flag = this.mesh(brainFlagGeometry(), 'ending-flag');
    flag.position.set(-1.15, 2.0, 2.5);
    flag.scale.setScalar(1e-4);
    this.flag = flag;

    // The walkers wait drawn at no size mid lawn, every frame, never hidden: a model left out of the
    // drawing for a while costs the GPU double for its first ~0.3 s back (measured on the climb: 60
    // frames of 28 ms at DPR 2 with them hidden until their turn, 1 with them waiting drawn).
    ALL_CARDS.zombies.forEach((key, i) => {
      const m = this.model(key);
      m.root.scale.setScalar(1e-4);
      m.root.position.set(5, 0, 2.5);
      m.play('walk');
      this.zombies.push({ m, start: 3.0 + i * 0.28, slot: i, top: false });
    });
    this.warm = new Warm([seed, flag]);
    uiSound('ending');
  }

  protected run(dt: number): void {
    const king = this.king as ModelInstance;
    const seed = this.seed as Mesh;
    this.at('bow', 1.0, () => king.play('die'));
    this.at('seed', 2.4, () => uiSound('merge', { pitch: 0.8 }));
    if (this.t >= 2.4) {
      const u = easeOut(clamp01((this.t - 2.4) / 1.0));
      king.root.scale.setScalar(Math.max(1e-4, 4 * (1 - u)));
      seed.scale.setScalar(Math.max(1e-4, u));
      king.root.visible = u < 1;
    }
    this.at('climb', 3.0, () => uiSound('spawnZombie'));
    for (const z of this.zombies) this.walk(z);
    const flag = this.flag as Mesh;
    this.at('flag', this.lastTop + 0.2, () => this.confetti(-1.0, 3.4, 2.5));
    if (this.t >= this.lastTop + 0.2) flag.scale.setScalar(Math.max(1e-4, easeOut(clamp01((this.t - this.lastTop - 0.2) / 0.8))));
    (this.tree as BaseView).update(dt, this.t);
    if (this.t >= this.lastTop + 0.2) this.rain(this.lastTop + 1, 0.6, 'rain');
  }

  /** One zombie: walks in from the right along the lawn, climbs the ladder, takes its place on the roof and cheers. */
  private walk(z: { m: ModelInstance; start: number; slot: number; top: boolean }): void {
    const root = z.m.root;
    const lawnX = LADDER.x + 0.45;
    const walkSeconds = (11.4 - lawnX) / WALK_SPEED;
    const age = this.t - z.start;
    if (age < 0) return;
    root.scale.setScalar(ZOMBIE_SCALE);
    const lane = 2.5 + ((z.slot % 3) - 1) * 0.3;
    if (age < walkSeconds) {
      root.position.set(11.4 - age * WALK_SPEED, 0, 2.5 + (lane - 2.5) * (age / walkSeconds));
      return;
    }
    const climb = age - walkSeconds;
    if (climb < CLIMB_SECONDS) {
      const u = climb / CLIMB_SECONDS;
      root.position.set(lawnX - LADDER.lean * u, LADDER.h * u, lane);
      return;
    }
    // On the roof: five each side of the flag, the rows staggered in x so none hides another.
    const k = z.slot % 5;
    root.position.set(-0.7 - (k % 2) * 0.32, LADDER.h - 0.05, 2.5 + (z.slot < 5 ? -1 : 1) * (0.6 + k * 0.22));
    if (!z.top) {
      z.top = true;
      z.m.play('cheer');
      if (this.zombies.every((o) => o.top)) this.lastTop = this.t;
    }
  }

  protected release(): void {
    if (this.tree !== null) {
      this.root.remove(this.tree.group);
      this.tree.dispose();
      this.tree = null;
    }
    this.king = null;
    this.seed = null;
    this.flag = null;
    this.zombies = [];
  }
}

// ---- The HTML layer ----------------------------------------------------------------------

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: Element): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  parent?.appendChild(e);
  return e;
};

/**
 * Plays `side`'s campaign ending: on the stage when the game has set one (`setEndingStage`), with its
 * HTML layer over it either way. `onDone` is called once: from HOME at any time, or from any tap
 * after `TAP_AFTER_SECONDS`. The caller disposes the handle (or leaves it to the end: it frees itself then).
 */
export function playEnding(side: Faction, opts: EndingOptions): EndingHandle {
  const now = opts.clock ?? ((): number => performance.now());
  const started = now();
  // The battle's win sting (about 4 s) starts in the same frame as a finale's ending: fade it out,
  // so the ending's own tune is the only fanfare.
  stopUiSound('win');
  const root = el('div', `ending ending--${side}`);
  root.dataset.ending = side;
  root.setAttribute('role', 'dialog');
  const stage = stageRef;
  let scene: Scene | null = null;
  let over = false;
  let disposed = false;
  let late: ReturnType<typeof setTimeout> | null = null;

  const portrait = opts.portrait ?? DEFAULT_PORTRAIT[side];
  if (side === 'plants') {
    // Lukas's portrait drops in a gold frame.
    const frame = el('div', 'ending__frame', root);
    frame.dataset.portrait = 'lukas';
    const img = el('img', 'ending__face', frame);
    img.src = portrait;
    img.alt = '';
    img.draggable = false;
  } else {
    // A brain flag with Toby's portrait on it goes up.
    const flag = el('div', 'ending__flag', root);
    flag.dataset.portrait = 'toby';
    const img = el('img', 'ending__face', flag);
    img.src = portrait;
    img.alt = '';
    img.draggable = false;
    el('span', 'ico ico--brain ending__brain', flag).setAttribute('aria-hidden', 'true');
  }
  const home = el('button', 'btn btn--big pal-cream ending__home', root);
  home.type = 'button';
  home.dataset.action = 'ending-home';
  home.setAttribute('aria-label', 'Home');
  home.style.width = `${HOME_PX}px`;
  home.style.height = `${HOME_PX}px`;
  home.style.minWidth = `${HOME_PX}px`;
  home.style.minHeight = `${HOME_PX}px`;
  el('span', 'ico ico--home', home).setAttribute('aria-hidden', 'true');

  const finish = (): void => {
    if (over || disposed) return;
    over = true;
    opts.onDone();
  };
  home.addEventListener('click', (e) => {
    e.stopPropagation();
    uiSound('click');
    finish();
  });
  root.addEventListener('click', () => {
    if (now() - started >= TAP_AFTER_SECONDS * 1000) finish();
  });
  // After 4 s the house pulses: "tap to go on", as a picture.
  late = setTimeout(() => { root.classList.add('is-ready'); late = null; }, TAP_AFTER_SECONDS * 1000);

  const layer: Layer = {
    beat(name) {
      root.dataset.beat = name;
      root.classList.add(`is-${name}`);
    },
  };
  if (stage !== null) {
    scene = side === 'plants' ? new LukasEnding(stage, layer) : new TobyEnding(stage, layer);
    scene.open();
  } else {
    uiSound('ending');
  }
  document.body.appendChild(root);

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      if (late !== null) clearTimeout(late);
      late = null;
      root.remove();
      stopUiSound('ending'); // the 8.6 s tune does not play on over the result or the map
      if (scene !== null && stage !== null) stage.release(scene);
      scene = null;
    },
  };
}
