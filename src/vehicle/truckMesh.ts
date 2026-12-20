/**
 * The flatbed as it is drawn: a cab-over six-wheeler in the outfit's cream
 * and oxide red, a plank bed with a headboard, and whatever is on it, where
 * it is, tied down or not. Built in code, like everything else in the valley.
 */
import * as THREE from 'three';
import { clamp } from '../core/math';
import { RUINED, colOf, rowOf, type HoldSpec, type Item, type Trait } from '../freight/cargo';
import type { TruckState } from './truck';

const CREAM = 0xefe6cf;
const RED = 0xb9371f;
const DARK = 0x23282b;
const GLASS = 0x2c4350;
const PLANK = 0x8a6a48;
const STRAP = 0x1e2428;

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

const CRATE: Record<Trait, number> = { rigid: 0xb08a55, liquid: 0x35607a, live: 0x8f7a4f, fragile: 0xd9cfae };

interface Slot {
  group: THREE.Group;
  body: THREE.Mesh;
  drum: THREE.Mesh;
  mark: THREE.Mesh;
  straps: THREE.Mesh[];
}

export class TruckMesh {
  readonly group = new THREE.Group();
  /** Longest dimension, for the shadow under it. */
  readonly span = 7.6;
  private readonly body = new THREE.Group();
  private readonly wheels: { mesh: THREE.Group; front: boolean }[] = [];
  private readonly slots: Slot[] = [];
  private readonly sides: THREE.Mesh[] = [];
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
    for (const x of [-0.92, 0.92]) b.add(part(0.3, 0.24, 0.06, 0xf4e9b8, x, 1.2, -3.54));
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
    for (const x of [-1.05, 1.05]) b.add(part(0.26, 0.14, 0.06, 0xb0301b, x, DECK - 0.3, BED_FRONT + bedLen + 0.02));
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
        this.wheels.push({ mesh: w, front: z === FRONT });
        this.group.add(w);
      }

    // places for the freight: a crate or a drum each, with straps to throw over it
    const drumGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), lambert(CRATE.rigid));
      const drum = new THREE.Mesh(drumGeo, lambert(CRATE.liquid));
      const mark = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.16, 1.02), lambert(RED));
      const straps = [-0.24, 0.24].map((z) => {
        const s = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.04, 0.07), lambert(STRAP));
        s.position.z = z;
        return s;
      });
      g.add(body, drum, mark, ...straps);
      g.visible = false;
      this.slots.push({ group: g, body, drum, mark, straps });
      b.add(g);
    }
  }

  /** How big a load looks: heavier is bigger, up to what fits its place on the bed. */
  static size(it: Pick<Item, 'mass' | 'trait'>): { w: number; h: number; d: number } {
    const k = clamp(Math.cbrt(it.mass / 300), 0.5, 1.25);
    const flat = it.mass > 600 ? 0.8 : 1;
    return { w: clamp(0.8 * k, 0.45, CELL_W - 0.12), h: clamp(0.85 * k * flat, 0.4, 1.15), d: clamp(0.9 * k, 0.5, CELL_L - 0.1) };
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
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const it = items[i];
      slot.group.visible = !!it;
      if (!it) continue;
      const { w, h, d } = TruckMesh.size(it);
      const liquid = it.trait === 'liquid';
      slot.body.visible = !liquid;
      slot.drum.visible = liquid;
      slot.body.scale.set(w, h, d);
      slot.drum.scale.set(w, h, w);
      const ruined = it.condition < RUINED;
      const tint = (liquid ? slot.drum : slot.body).material as THREE.MeshLambertMaterial;
      tint.color.setHex(ruined ? 0x4a4640 : CRATE[it.trait]);
      // fragile freight wears a red band, so it can be told from the road
      slot.mark.visible = it.trait === 'fragile' && !ruined;
      slot.mark.scale.set(w, 1, d);
      slot.mark.position.y = h * 0.2;
      for (const s of slot.straps) {
        s.visible = it.strapped;
        s.scale.set(liquid ? w : w, h, 1);
        s.position.z = Math.sign(s.position.z) * d * 0.27;
      }
      const x = (colOf(hold, it.cell) - (hold.cols - 1) / 2 + it.sway) * CELL_W;
      const z = BED_FRONT + 0.12 + (rowOf(hold, it.cell) + 0.5 + it.slide) * CELL_L;
      slot.group.position.set(x, DECK + h / 2, z);
      // a load that has let go sits a little askew
      slot.group.rotation.y = it.strapped ? 0 : (it.slide + it.sway) * 0.5 + (ruined ? 0.3 : 0);
    }
  }
}
