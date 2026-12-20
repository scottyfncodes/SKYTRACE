/**
 * The scow as she is drawn: a flat-bottomed landing craft, black above the
 * water and oxide red below it, a ramp for a bow, an open deck with whatever
 * is on it, and a cream wheelhouse aft. How much red shows is how light she
 * is. Built in code, like everything else in the valley.
 */
import * as THREE from 'three';
import { damp } from '../core/math';
import type { HoldSpec, Item } from '../freight/cargo';
import type { BoatState } from './boat';
import { bake } from '../world/bake';
import { DeckLoad } from './deckLoad';
import { Lamps } from './lamps';

const CREAM = 0xefe6cf;
const RED = 0xb9371f;
const HULL = 0x24292c;
const DARK = 0x1b1f21;
const GLASS = 0x2c4350;
const PLANK = 0x8a6a48;
const RAIL = 0x6d7275;

const lambert = (color: number): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color, flatShading: true });
const part = (w: number, h: number, d: number, color: number, x: number, y: number, z: number): THREE.Mesh => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
  m.position.set(x, y, z);
  return m;
};

/** Heights above the keel: the top of the red, the deck, the top of the side. */
const BOOT = 0.62;
const DECK = 0.95;
const SIDE = 1.55;
/** The deck's forward end (the bow is at -z), and the size of one place on it. */
const DECK_FRONT = -4.15;
const CELL_L = 1.5;
const CELL_W = 1.24;
const BEAM = 4.4;
/** The ramp: carried up under way, let down onto the sand. */
const RAMP_UP = 1.05;
const RAMP_DOWN = -0.16;

export class ScowMesh {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly ramp = new THREE.Group();
  private readonly bulwarks: THREE.Mesh[] = [];
  private readonly load: DeckLoad;
  private readonly lamps = new Lamps();
  private rampAt = RAMP_UP;

  constructor() {
    this.group.rotation.order = 'YXZ';
    const b = this.body;
    // the hull: red to the boot top, black above it, square at the stern and cut away under the bow
    b.add(part(BEAM, BOOT, 9.4, RED, 0, BOOT / 2, 0.75));
    b.add(part(BEAM, SIDE - BOOT, 9.4, HULL, 0, (SIDE + BOOT) / 2, 0.75));
    const rake = part(BEAM, 0.16, 1.9, RED, 0, 0.42, -4.75);
    rake.rotation.x = -0.42;
    b.add(rake);
    for (const x of [-BEAM / 2 + 0.11, BEAM / 2 - 0.11]) b.add(part(0.22, SIDE - 0.2, 1.6, HULL, x, (SIDE + 0.2) / 2, -4.7));
    // a white line at the boot top: how deep she is can be read off it
    for (const x of [-BEAM / 2 - 0.01, BEAM / 2 + 0.01]) b.add(part(0.03, 0.07, 9.4, CREAM, x, BOOT + 0.03, 0.75));
    // the deck: planks inside a steel coaming
    b.add(part(BEAM - 0.4, 0.08, 5.3, PLANK, 0, DECK, -1.5));
    for (const x of [-BEAM / 2 + 0.1, BEAM / 2 - 0.1]) b.add(part(0.2, 0.12, 9.4, RAIL, x, SIDE + 0.06, 0.75));
    for (let i = 0; i < 4; i++) b.add(part(BEAM - 0.5, 0.05, 0.1, DARK, 0, DECK + 0.05, DECK_FRONT + 0.2 + i * 1.5));
    // bulwarks, shown once the yard has fitted them
    for (const x of [-BEAM / 2 + 0.1, BEAM / 2 - 0.1]) {
      const wall = part(0.1, 0.6, 5.2, CREAM, x, SIDE + 0.4, -1.5);
      wall.visible = false;
      this.bulwarks.push(wall);
      b.add(wall);
    }
    // tyres over the side for fenders
    const tyre = new THREE.TorusGeometry(0.3, 0.12, 6, 10).rotateY(Math.PI / 2);
    for (const x of [-BEAM / 2 - 0.1, BEAM / 2 + 0.1])
      for (const z of [-3, -0.4, 2.4]) {
        const f = new THREE.Mesh(tyre, lambert(DARK));
        f.position.set(x, SIDE - 0.42, z);
        b.add(f);
      }
    // the wheelhouse: cream over a red band, glass all round, a lip of roof
    b.add(part(3, 0.55, 2.2, RED, 0, SIDE + 0.27, 3.05));
    b.add(part(3, 0.5, 2.2, CREAM, 0, SIDE + 0.8, 3.05));
    b.add(part(2.9, 0.7, 2.1, GLASS, 0, SIDE + 1.4, 3.05));
    for (const x of [-1.42, 1.42]) for (const z of [2.02, 4.08]) b.add(part(0.14, 0.72, 0.14, CREAM, x, SIDE + 1.4, z));
    b.add(part(3.3, 0.12, 2.6, CREAM, 0, SIDE + 1.81, 3));
    // stack, mast and light, a lifebuoy on the wheelhouse side
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 1.5, 8), lambert(DARK));
    stack.position.set(1, SIDE + 2.5, 3.7);
    b.add(stack);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.3, 8), lambert(RED));
    band.position.set(1, SIDE + 2.75, 3.7);
    b.add(band);
    b.add(part(0.08, 1.7, 0.08, RAIL, -0.6, SIDE + 2.7, 2.6));
    this.lamps.add(b, 0.2, 0.2, 0.2, 0xf4e9b8, -0.6, SIDE + 3.6, 2.6);
    // sidelights on the wheelhouse roof (red to port, green to starboard) and a stern light
    this.lamps.add(b, 0.14, 0.16, 0.26, 0xc23a22, -1.6, SIDE + 1.95, 2.3);
    this.lamps.add(b, 0.14, 0.16, 0.26, 0x2f8a4c, 1.6, SIDE + 1.95, 2.3);
    this.lamps.add(b, 0.2, 0.14, 0.08, 0xf4e9b8, 0, SIDE + 0.95, 5.42);
    const buoy = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.1, 6, 12).rotateY(Math.PI / 2), lambert(0xe8622a));
    buoy.position.set(-1.53, SIDE + 0.75, 3.05);
    b.add(buoy);
    // the after deck: a rail across the stern, bollards
    b.add(part(BEAM - 0.3, 0.08, 1.2, RAIL, 0, DECK + 0.6, 4.85));
    b.add(part(BEAM - 0.3, 0.08, 0.08, RAIL, 0, SIDE + 0.75, 5.4));
    for (const x of [-1.9, 0, 1.9]) b.add(part(0.08, 0.75, 0.08, RAIL, x, SIDE + 0.4, 5.4));
    for (const x of [-1.6, 1.6]) b.add(part(0.22, 0.3, 0.22, DARK, x, SIDE + 0.25, -3.9));

    // the ramp: hinged at the deck's forward edge
    this.ramp.position.set(0, DECK + 0.02, DECK_FRONT - 0.55);
    this.ramp.add(part(BEAM - 0.5, 0.12, 2.5, RAIL, 0, 0, -1.25));
    for (let i = 0; i < 5; i++) this.ramp.add(part(BEAM - 0.7, 0.05, 0.1, DARK, 0, 0.08, -0.3 - i * 0.5));
    for (const x of [-BEAM / 2 + 0.3, BEAM / 2 - 0.3]) this.ramp.add(part(0.1, 0.34, 2.5, HULL, x, 0.16, -1.25));
    b.add(this.ramp);

    // the hull is drawn in one go, and the ramp in another (it swings; the bulwarks come and go; the freight, added after, moves)
    bake(this.ramp, [], Infinity);
    bake(b, [this.ramp, ...this.bulwarks], Infinity);
    this.load = new DeckLoad(b, 9);
    this.group.add(b);
  }

  /** `night`: 0 in daylight to 1 in the dark. */
  setLamps(night: number): void {
    this.lamps.set(night);
  }

  /** `beached`: lying on the sand with the ramp down. `sunk`: how far she has gone down (m). */
  sync(s: BoatState, hold: HoldSpec, items: readonly Item[], dt: number, beached = false, sunk = 0): void {
    const g = this.group;
    g.position.set(s.x, s.y - sunk, s.z);
    g.rotation.set(s.pitch, s.yaw, -s.roll);
    // she floats with her keel this far under the water
    this.body.position.y = -s.draught;
    this.rampAt = dt > 0 ? damp(this.rampAt, beached ? RAMP_DOWN : RAMP_UP, 3, dt) : beached ? RAMP_DOWN : RAMP_UP;
    this.ramp.rotation.x = this.rampAt;
    for (const w of this.bulwarks) w.visible = !!hold.sides;
    this.load.sync(hold, items, DECK + 0.04, (col, row) => ({ x: (col - (hold.cols - 1) / 2) * CELL_W, z: DECK_FRONT + (row + 0.5) * CELL_L }));
  }
}
