/**
 * The Heron as it is drawn: a high-wing taildragger on fat tyres, in freight
 * cream with an oxide-red nose, wingtips and tail. Built in code, like
 * everything else in the valley.
 */
import * as THREE from 'three';
import { bake } from '../world/bake';
import { Lamps } from './lamps';
import { GEAR, type PlaneState } from './plane';

const CREAM = 0xefe6cf;
const RED = 0xb9371f;
const DARK = 0x23282b;
const GLASS = 0x2c4350;

const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

/** A body lofted through cross-sections along the nose-to-tail line (z; the nose is at -z). Each is [z, width, height, centre y]. */
function loft(sections: readonly (readonly [number, number, number, number])[], color: number): THREE.Mesh {
  // an eight-sided section: a box with its corners taken off
  const ring = (w: number, h: number): [number, number][] => {
    const c = 0.28;
    return [
      [-w / 2 + w * c, h / 2],
      [w / 2 - w * c, h / 2],
      [w / 2, h / 2 - h * c],
      [w / 2, -h / 2 + h * c],
      [w / 2 - w * c, -h / 2],
      [-w / 2 + w * c, -h / 2],
      [-w / 2, -h / 2 + h * c],
      [-w / 2, h / 2 - h * c],
    ];
  };
  const verts: number[] = [];
  const idx: number[] = [];
  sections.forEach(([z, w, h, y]) => {
    for (const [px, py] of ring(w, h)) verts.push(px, py + y, z);
  });
  for (let s = 0; s < sections.length - 1; s++)
    for (let i = 0; i < 8; i++) {
      const a = s * 8 + i;
      const b = s * 8 + ((i + 1) % 8);
      const c = a + 8;
      const d = b + 8;
      idx.push(a, b, c, b, d, c);
    }
  // close the ends
  for (const s of [0, sections.length - 1]) {
    const base = s * 8;
    for (let i = 1; i < 7; i++) s === 0 ? idx.push(base, base + i + 1, base + i) : idx.push(base, base + i, base + i + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();
  return new THREE.Mesh(flat, lambert(color));
}

function slab(w: number, h: number, d: number, color: number, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
  m.position.set(x, y, z);
  return m;
}

/** A thin strut between two points. */
function strut(a: THREE.Vector3, b: THREE.Vector3, r: number, color: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 5), lambert(color));
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}

export class HeronMesh {
  readonly group = new THREE.Group();
  /** Wingspan as drawn (m), for the shadow. */
  readonly span: number;
  private readonly prop = new THREE.Group();
  private readonly disc: THREE.Mesh;
  private readonly wheels: THREE.Mesh[] = [];
  private readonly lamps = new Lamps();
  private spin = 0;

  constructor() {
    const body = new THREE.Group();
    // drawn a little larger than life so it reads on a phone
    const SCALE = 1.18;
    body.scale.setScalar(SCALE);
    this.span = 11.2 * SCALE;
    const wheelY = (-GEAR + 0.44 * SCALE) / SCALE;

    // fuselage: cowl, cabin, and the long taper to the tail
    body.add(
      loft(
        [
          [-3.45, 0.8, 0.85, -0.05],
          [-3.1, 1.12, 1.15, -0.03],
          [-2.2, 1.22, 1.25, 0],
        ],
        RED,
      ),
    );
    body.add(
      loft(
        [
          [-2.2, 1.22, 1.25, 0],
          [-1.5, 1.34, 1.62, 0.16],
          [0.7, 1.3, 1.6, 0.16],
          [2.4, 0.8, 0.95, 0.2],
          [4.3, 0.22, 0.42, 0.3],
        ],
        CREAM,
      ),
    );
    // the cheat line down each side, and the freight door
    for (const side of [-1, 1]) {
      body.add(slab(0.03, 0.16, 3.4, RED, side * 0.668, 0.02, -0.5));
      body.add(slab(0.03, 0.78, 0.95, 0xdfd4b6, side * 0.662, -0.28, 0.2));
    }
    // glass: windscreen and the side windows
    const screen = slab(1.12, 0.62, 0.05, GLASS, 0, 0.6, -1.62);
    screen.rotation.x = -0.5;
    body.add(screen);
    for (const side of [-1, 1]) body.add(slab(0.04, 0.44, 1.5, GLASS, side * 0.662, 0.58, -0.62));

    // the wing on top, red at the tips
    const wingY = 1.02;
    const wingZ = -0.85;
    body.add(slab(9.4, 0.17, 1.72, CREAM, 0, wingY, wingZ));
    for (const side of [-1, 1]) {
      body.add(slab(0.9, 0.175, 1.72, RED, side * 5.15, wingY, wingZ));
      body.add(strut(new THREE.Vector3(side * 0.62, -0.42, -1.25), new THREE.Vector3(side * 2.9, wingY - 0.08, -1.2), 0.05, DARK));
      body.add(strut(new THREE.Vector3(side * 0.62, -0.42, -0.35), new THREE.Vector3(side * 2.9, wingY - 0.08, -0.5), 0.05, DARK));
    }

    // navigation lamps: red on the port tip, green on the starboard, white at the tail, a landing lamp under the nose
    this.lamps.add(body, 0.2, 0.26, 0.5, 0xc23a22, -5.7, wingY, wingZ - 0.2);
    this.lamps.add(body, 0.2, 0.26, 0.5, 0x2f8a4c, 5.7, wingY, wingZ - 0.2);
    this.lamps.add(body, 0.16, 0.16, 0.12, 0xf4e9b8, 0, 0.36, 4.4);
    this.lamps.add(body, 0.22, 0.12, 0.06, 0xf4e9b8, 0, -0.3, -3.47);

    // tail: plane and fin
    body.add(slab(3.7, 0.1, 1.0, CREAM, 0, 0.36, 3.85));
    const fin = new THREE.Shape();
    fin.moveTo(0, 0);
    fin.lineTo(1.5, 0);
    fin.lineTo(1.5, 1.35);
    fin.lineTo(0.95, 1.45);
    fin.closePath();
    const finMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(fin, { depth: 0.1, bevelEnabled: false }), lambert(RED));
    finMesh.rotation.y = -Math.PI / 2;
    finMesh.position.set(0.05, 0.45, 2.85);
    body.add(finMesh);

    // undercarriage: main legs out to fat tyres just ahead of the balance point, and a tailwheel
    const tyre = new THREE.CylinderGeometry(0.44, 0.44, 0.34, 12).rotateZ(Math.PI / 2);
    const hub = new THREE.CylinderGeometry(0.17, 0.17, 0.36, 8).rotateZ(Math.PI / 2);
    for (const side of [-1, 1]) {
      const wx = side * 1.28;
      body.add(strut(new THREE.Vector3(side * 0.55, -0.5, -0.75), new THREE.Vector3(wx - side * 0.1, wheelY, -0.55), 0.075, DARK));
      body.add(strut(new THREE.Vector3(side * 0.55, -0.5, -0.1), new THREE.Vector3(wx - side * 0.1, wheelY, -0.55), 0.06, DARK));
      const wheel = new THREE.Mesh(tyre, lambert(0x1b1d1f));
      wheel.position.set(wx, wheelY, -0.55);
      wheel.add(new THREE.Mesh(hub, lambert(CREAM)));
      body.add(wheel);
      this.wheels.push(wheel);
    }
    body.add(strut(new THREE.Vector3(0, 0.12, 4.0), new THREE.Vector3(0, -0.34, 4.12), 0.045, DARK));
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 8).rotateZ(Math.PI / 2), lambert(0x1b1d1f));
    tail.position.set(0, -0.36, 4.14);
    body.add(tail);

    // propeller: two blades, and the disc they blur into
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 8).rotateX(-Math.PI / 2), lambert(CREAM));
    spinner.position.z = -3.64;
    body.add(spinner);
    const blade = slab(0.17, 2.3, 0.05, DARK, 0, 0, 0);
    this.prop.add(blade);
    this.prop.position.set(0, -0.05, -3.58);
    body.add(this.prop);
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(1.15, 20), new THREE.MeshBasicMaterial({ color: 0x1b1d1f, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    this.disc.position.set(0, -0.05, -3.6);
    body.add(this.disc);
    // every part that never moves is drawn in one go: a phone pays for each call, and the aeroplane is always on screen
    bake(body, [this.prop, this.disc, ...this.wheels], Infinity);

    this.group.add(body);
    this.group.rotation.order = 'YXZ';
  }

  /** `night`: 0 in daylight to 1 in the dark. */
  setLamps(night: number): void {
    this.lamps.set(night);
  }

  sync(p: PlaneState, dt: number): void {
    this.group.position.set(p.x, p.y, p.z);
    this.group.rotation.set(p.pitch, p.yaw, -p.roll);
    // the propeller: ticking over at idle, a blur with the lever up
    const rate = p.crashed ? 0 : 10 + p.throttle * 60;
    this.spin += rate * dt;
    this.prop.rotation.z = this.spin;
    const blur = p.crashed ? 0 : Math.min(1, 0.25 + p.throttle);
    (this.disc.material as THREE.MeshBasicMaterial).opacity = 0.16 * blur;
    this.prop.visible = blur < 0.8;
    if (p.onGround) for (const w of this.wheels) w.rotation.x -= (p.gs / 0.52) * dt;
  }
}
