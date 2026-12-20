/**
 * The flatbed as it is drawn: a cab-over six-wheeler in the outfit's cream
 * and oxide red, a plank bed with a headboard, and whatever is on it, where
 * it is, tied down or not. Built in code, like everything else in the valley.
 */
import * as THREE from 'three';
import { clamp } from '../core/math';
import type { HoldSpec, Item } from '../freight/cargo';
import { bake } from '../world/bake';
import { DeckLoad } from './deckLoad';
import { Lamps } from './lamps';
import type { TruckState } from './truck';

const CREAM = 0xefe6cf;
const RED = 0xb9371f;
const DARK = 0x23282b;
const GLASS = 0x2c4350;
const PLANK = 0x8a6a48;

const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
const part = (w: number, h: number, d: number, color: number, x: number, y: number, z: number): THREE.Mesh => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
  m.position.set(x, y, z);
  return m;
};

/** Wheel radius, and where the axles are along the truck (the nose is at -z). */
const WHEEL = 0.54;
const FRONT = -2.3;
const REAR = [1.5, 2.8] as const;
/** The bed: its deck height, where it starts behind the cab, and the size of one place on it. */
export const DECK = 1.3;
const BED_FRONT = -1.35;
const CELL_L = 1.24;
const CELL_W = 1.18;
const BED_W = 2.5;

export class TruckMesh {
  readonly group = new THREE.Group();
  /** Longest dimension, for the shadow under it. */
  readonly span = 7.6;
  private readonly body = new THREE.Group();
  private readonly wheels: { mesh: THREE.Group; front: boolean }[] = [];
  private readonly load: DeckLoad;
  private readonly sides: THREE.Mesh[] = [];
  private readonly lamps = new Lamps();
  private bounce = 0;
  private bounceV = 0;

  constructor() {
    this.group.rotation.order = 'YXZ';
    const b = this.body;
    // chassis rails and cross-members
    for (const x of [-0.55, 0.55]) b.add(part(0.2, 0.3, 7, DARK, x, 0.86, 0.3));
    b.add(part(2.3, 0.26, 0.3, DARK, 0, 0.7, -3.52)); // bumper
    // the cab: cream above, a red band below the windows
    b.add(part(2.36, 0.72, 1.95, RED, 0, 1.24, -2.55));
    b.add(part(2.36, 0.24, 1.95, CREAM, 0, 1.72, -2.55));
    b.add(part(2.3, 0.82, 1.85, CREAM, 0, 2.2, -2.5));
    b.add(part(2.4, 0.12, 2.02, CREAM, 0, 2.66, -2.5)); // roof lip
    // glass: the windscreen and a window each side
    b.add(part(2.06, 0.62, 0.06, GLASS, 0, 2.2, -3.44));
    for (const x of [-1.16, 1.16]) b.add(part(0.06, 0.56, 1.1, GLASS, x, 2.22, -2.75));
    // grille, lamps, mirrors
    b.add(part(1.3, 0.42, 0.06, DARK, 0, 1.24, -3.54));
    for (const x of [-0.92, 0.92]) this.lamps.add(b, 0.3, 0.24, 0.06, 0xf4e9b8, x, 1.2, -3.55);
    for (const x of [-1.42, 1.42]) b.add(part(0.08, 0.42, 0.22, DARK, x, 2.2, -3.3));
    // exhaust stack and fuel tank
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.9, 6), lambert(DARK));
    stack.position.set(-0.98, 2.2, -1.48);
    b.add(stack);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.1, 8).rotateX(Math.PI / 2), lambert(0x6d7275));
    tank.position.set(1.02, 0.78, -0.55);
    b.add(tank);
    // the bed: planks on bearers, a headboard, a red rub rail down each side
    const bedLen = CELL_L * 4 + 0.2;
    const bedMid = BED_FRONT + bedLen / 2;
    b.add(part(BED_W, 0.12, bedLen, PLANK, 0, DECK - 0.06, bedMid));
    for (let i = 0; i < 5; i++) b.add(part(BED_W - 0.1, 0.16, 0.14, DARK, 0, DECK - 0.2, BED_FRONT + 0.25 + i * ((bedLen - 0.5) / 4)));
    for (const x of [-BED_W / 2, BED_W / 2]) b.add(part(0.08, 0.16, bedLen, RED, x, DECK - 0.06, bedMid));
    b.add(part(BED_W, 1.05, 0.1, CREAM, 0, DECK + 0.52, BED_FRONT - 0.02));
    for (const x of [-0.8, 0, 0.8]) b.add(part(0.1, 1.05, 0.14, DARK, x, DECK + 0.52, BED_FRONT - 0.06));
    // drop sides, shown once the workshop has fitted them
    for (const x of [-BED_W / 2, BED_W / 2]) {
      const side = part(0.07, 0.5, bedLen, PLANK, x, DECK + 0.25, bedMid);
      side.visible = false;
      this.sides.push(side);
      b.add(side);
    }
    // tail lamps and mudguards
    for (const x of [-1.05, 1.05]) this.lamps.add(b, 0.26, 0.14, 0.06, 0xb0301b, x, DECK - 0.3, BED_FRONT + bedLen + 0.02);
    for (const x of [-1.12, 1.12]) {
      b.add(part(0.5, 0.08, 1.5, DARK, x, 1.16, FRONT));
      b.add(part(0.5, 0.08, 2.7, DARK, x, 1.16, (REAR[0] + REAR[1]) / 2));
    }
    this.group.add(b);

    // six wheels: tyre, hub
    const tyre = new THREE.CylinderGeometry(WHEEL, WHEEL, 0.4, 12).rotateZ(Math.PI / 2);
    const hub = new THREE.CylinderGeometry(0.24, 0.24, 0.44, 8).rotateZ(Math.PI / 2);
    const spoke = new THREE.BoxGeometry(0.46, 0.1, 0.62);
    for (const z of [FRONT, ...REAR])
      for (const x of [-1.08, 1.08]) {
        const w = new THREE.Group();
        w.add(new THREE.Mesh(tyre, lambert(0x1b1d1f)), new THREE.Mesh(hub, lambert(z === FRONT ? CREAM : RED)), new THREE.Mesh(spoke, lambert(0x6d7275)));
        w.position.set(x, WHEEL, z);
        w.rotation.order = 'YXZ';
        bake(w, [], Infinity);
        this.wheels.push({ mesh: w, front: z === FRONT });
        this.group.add(w);
      }

    // the body is drawn in one go (the sides come and go, and the freight is added after: it moves)
    bake(b, this.sides, Infinity);
    this.load = new DeckLoad(b, 8);
  }

  /** `night`: 0 in daylight to 1 in the dark. */
  setLamps(night: number): void {
    this.lamps.set(night);
  }

  sync(t: TruckState, hold: HoldSpec, items: readonly Item[], dt: number): void {
    const g = this.group;
    // the springs: a knock sets the body bouncing on them
    this.bounceV += (-this.bounce * 90 - this.bounceV * 9 - t.jolt * 14) * Math.min(dt, 0.033);
    this.bounce = clamp(this.bounce + this.bounceV * Math.min(dt, 0.033), -0.16, 0.16);
    // going over, it turns about the wheels still on the ground, not about its middle
    const over = Math.abs(Math.sin(t.roll)) * 1.05;
    g.position.set(t.x, t.y + over, t.z);
    g.rotation.set(t.pitch, t.yaw, -t.roll);
    this.body.position.y = this.bounce + t.shake * 0.02 * Math.sin(t.odo * 9);
    const spin = t.odo / WHEEL + (t.spin > 0.2 ? performance.now() * 0.02 * t.spin : 0);
    for (const w of this.wheels) {
      w.mesh.rotation.x = -spin * Math.sign(t.speed || 1);
      w.mesh.rotation.y = w.front ? -t.steer : 0;
    }
    for (const s of this.sides) s.visible = !!hold.sides;
    this.load.sync(hold, items, DECK, (col, row) => ({ x: (col - (hold.cols - 1) / 2) * CELL_W, z: BED_FRONT + 0.12 + (row + 0.5) * CELL_L }));
  }
}
