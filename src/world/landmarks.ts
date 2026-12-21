/**
 * The far country's buildings and landmarks: Ashby's church tower and mill,
 * the dam on Kell Tarn and the falls below it, the bothy in High Corrie, the
 * smelter chimney at Redwater, the survey camp on Table Mesa, the cranes at
 * Port Varrow, Skerry Light, the boatyard at Force Foot, the cottages at
 * Harrow Cross and the buoys down the channel. Each is something to steer
 * by, so each stands where it can be seen from a long way off.
 *
 * Every place is one mesh (its pieces baked together, coloured by vertex),
 * so the whole country costs a dozen draw calls. What moves is kept apart:
 * the mill's sails, the smoke, the falling water, the light's beam, the
 * cranes' jibs. What shows how a place is doing (life.ts) moves with it:
 * the smelter's smoke and furnace, the cranes, the light.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, rng, smoothstep } from '../core/math';
import { type HeightField, getRoads } from './terrain';
import { FORCE, PLACE_BY_ID, RIVER_COURSE, STRIP_BY_ID, TARN, keepClear, stripPoint, type PlaceId, type StripDef } from './worldData';
import { addSolids, solidsOf, type Piece } from './solids';
import { LAMP_DARK, LAMP_LIT, addWindows, beamOf, blastOf, lanternOf, furnaceShare, slewShare, smokeShare, windowsOf, type Window } from './life';

/** A place's pieces, gathered to be baked into one mesh. */
class Kit {
  private parts: THREE.BufferGeometry[] = [];
  private readonly c = new THREE.Color();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  /** What could not stand where it was asked to, and why: kept for the tests. */
  readonly refused: string[] = [];
  /** Every piece as something to run into, read off before they are merged. */
  readonly pieces: Piece[] = [];
  /** The windows of every house built, to be lit. */
  readonly windows: Window[] = [];

  constructor(private readonly hf: HeightField) {}

  /** The ground under a point, a little sunk so nothing floats on a slope. */
  ground(x: number, z: number, sink = 0.3): number {
    return this.hf.peek(x, z) - sink;
  }

  /** May something this big stand here: off every strip and its lanes, off the roads, and out of the water? */
  free(x: number, z: number, r: number, what: string, lane = 60): boolean {
    const road = getRoads().nearest(x, z, r + 8);
    const wet = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([ox, oz]) => this.hf.peek(x + ox, z + oz) < 1);
    const why = keepClear(x, z, r + 4, lane) ? 'a strip' : road && Math.abs(road.d) < road.road.def.width / 2 + r + 2 ? `the ${road.road.def.name}` : wet ? 'the water' : null;
    if (why) this.refused.push(`${what} at ${Math.round(x)}, ${Math.round(z)}: on ${why}`);
    return !why;
  }

  /** A piece, placed: `geo` is in the piece's own frame (y up from its foot), turned by `ry` and stood at (x, y, z). */
  put(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, ry = 0): void {
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const lx = (bb.min.x + bb.max.x) / 2;
    const lz = (bb.min.z + bb.max.z) / 2;
    const hx = (bb.max.x - bb.min.x) / 2;
    const hz = (bb.max.z - bb.min.z) / 2;
    const round = geo.type === 'CylinderGeometry';
    // local x runs along (cos, -sin) on the ground, local z along (sin, cos)
    this.pieces.push({ x: x + lx * c + lz * s, z: z - lx * s + lz * c, hx: round ? Math.max(hx, hz) : hx, hz: round ? Math.max(hx, hz) : hz, c, s, round, low: y + bb.min.y, high: y + bb.max.y, mound: (geo.type === 'ConeGeometry' || geo.type === 'SphereGeometry') && Math.max(hx, hz) > bb.max.y - bb.min.y });
    const g = (geo.index ? geo.toNonIndexed() : geo).clone();
    g.deleteAttribute('uv');
    this.q.setFromAxisAngle(this.up, ry);
    this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(this.m);
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    this.c.setHex(color);
    for (let i = 0; i < n; i++) col.set([this.c.r, this.c.g, this.c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
  }

  /** A box `w` wide (x), `h` high, `d` deep (z), its foot at local (lx, ly, lz) of a frame at (x, z) turned by `ry`. */
  box(x: number, z: number, ry: number, w: number, h: number, d: number, color: number, lx = 0, ly = 0, lz = 0, y?: number): void {
    const geo = new THREE.BoxGeometry(w, h, d).translate(lx, ly + h / 2, lz);
    this.put(geo, color, x, y ?? this.ground(x, z), z, ry);
  }

  /** A roof ridge along local x: `w` long, `h` high, over a span `d` deep, standing on `ly`. */
  gable(x: number, z: number, ry: number, w: number, h: number, d: number, color: number, ly: number, lx = 0, lz = 0, y?: number): void {
    const shape = new THREE.Shape();
    shape.moveTo(-d / 2, 0);
    shape.lineTo(d / 2, 0);
    shape.lineTo(0, h);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
    geo.rotateY(Math.PI / 2);
    geo.translate(-w / 2 + lx, ly, lz);
    this.put(geo, color, x, y ?? this.ground(x, z), z, ry);
  }

  /** A round thing: a post, a tank, a tower, a chimney (`top` < `bottom` tapers it). */
  round(x: number, z: number, top: number, bottom: number, h: number, color: number, ly = 0, seg = 10, y?: number): void {
    const geo = new THREE.CylinderGeometry(top, bottom, h, seg).translate(0, ly + h / 2, 0);
    this.put(geo, color, x, y ?? this.ground(x, z), z);
  }

  cone(x: number, z: number, r: number, h: number, color: number, ly = 0, seg = 8, ry = 0, y?: number): void {
    const geo = new THREE.ConeGeometry(r, h, seg).translate(0, ly + h / 2, 0);
    this.put(geo, color, x, y ?? this.ground(x, z), z, ry);
  }

  /** A house: walls and a pitched roof. Skipped if it would stand on a strip or a road. */
  house(x: number, z: number, ry: number, w: number, d: number, h: number, wall: number, roof: number, what = 'house'): boolean {
    if (!this.free(x, z, Math.max(w, d) / 2, what)) return false;
    const y = this.ground(x, z, 0.6);
    this.box(x, z, ry, w, h + 0.6, d, wall, 0, 0, 0, y);
    this.windows.push(...windowsOf(x, y + 0.6, z, ry, w, d, h));
    this.gable(x, z, ry, w + 0.6, h * 0.55, d + 0.8, roof, h + 0.6, 0, 0, y);
    return true;
  }

  mesh(name: string): THREE.Mesh {
    const geo = mergeGeometries(this.parts, false)!;
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, KIT_MATERIAL);
    m.name = name;
    for (const p of this.parts) p.dispose();
    this.parts = [];
    return m;
  }
}

const KIT_MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true });

// a country's worth of building colours: limestone and render in the Dale, brick and iron at the smelter, whitewash by the sea
const WALL = [0xcbbfa3, 0xb9a98a, 0xd8cfb4, 0xc2b395];
const SLATE = [0x5a5652, 0x4e4a46, 0x6b5a4a];
const STONE = 0xa49d8e;
const BRICK = 0x8c4a35;
const IRON = 0x4e5256;
const TIMBER = 0x6f5640;
const WHITE = 0xeeeae0;
const TARRED = 0x2f3236;

export interface Landmarks {
  group: THREE.Group;
  /** What could not be built where it was placed (empty when the country is laid out right). */
  refused: readonly string[];
  /** Where the cranes on the quay stand and how far their jibs reach as they slew (for the tests). */
  cranes: readonly { x: number; z: number; reach: number }[];
  /**
   * Move what moves: the sails, the smoke, the falls, the beam, the cranes, the buoys on the day's water,
   * each place's as much as it is working (`vig`, life.ts), over `dt` seconds.
   */
  update(t: number, level: number, vig?: Readonly<Partial<Record<PlaceId, number>>>, dt?: number, blast?: boolean): void;
  /** 0 by day .. 1 at night: the light and the furnace show. */
  setNight(night: number): void;
}

export function buildLandmarks(hf: HeightField, water: THREE.ShaderMaterial): Landmarks {
  const group = new THREE.Group();
  const kit = new Kit(hf);
  const r = rng(4049);
  const smokes: { mesh: THREE.Mesh; base: THREE.Vector3; phase: number; rate: number; size: number; peak: number; place?: PlaceId; rank: number }[] = [];
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  // smoke is lit like anything else; spray is lit from within, or it reads as dirt
  // `place`: the smoke is that place's fire, and thins as it runs down (the falls' spray is nobody's)
  const smoke = (x: number, y: number, z: number, n: number, rate: number, size: number, spray = false, place?: PlaceId): void => {
    for (let i = 0; i < n; i++) {
      const opts = { transparent: true, opacity: 0.5, depthWrite: false };
      const puff = new THREE.Mesh(puffGeo, spray ? new THREE.MeshBasicMaterial({ color: 0xf4f8f8, ...opts }) : new THREE.MeshLambertMaterial({ color: 0xcfc8bd, ...opts }));
      group.add(puff);
      // (the puffs go out in an order spread round the column, so a thinning plume stays a plume)
      smokes.push({ mesh: puff, base: new THREE.Vector3(x, y, z), phase: i / n, rate, size, peak: spray ? 0.32 : 0.5, place, rank: (i * 0.618034) % 1 });
    }
  };
  const at = (s: StripDef, along: number, across: number): { x: number; z: number } => stripPoint(s, along, across);
  const yawOf = (s: StripDef): number => Math.atan2(-s.dz, s.dx);

  // ---- Ashby: a market town round its square, the church tower over it, a mill on the rise to the south ----
  {
    const y = PLACE_BY_ID.ashby.yard!;
    const homes: [number, number, number][] = [
      [-2655, 468, 0.2], [-2690, 492, 0.1], [-2728, 470, -0.15], [-2762, 452, 0.3], [-2640, 520, 1.5],
      [-2700, 548, 1.4], [-2742, 520, 0.05], [-2795, 490, 0.4], [-2610, 470, 1.2], [-2668, 590, 0.2],
      [-2760, 380, 1.6], [-2735, 350, 1.4],
    ];
    homes.forEach(([x, z, ry], i) => kit.house(x, z, ry, 8 + r() * 4, 6 + r() * 2, 3.2 + r() * 1.4, WALL[i % 4], SLATE[i % 3], 'Ashby house'));
    // the market hall on the square, open below
    if (kit.free(y.x + 26, y.z + 34, 9, 'market hall')) {
      const mx = y.x + 26;
      const mz = y.z + 34;
      const gy = kit.ground(mx, mz, 0.4);
      for (const [px, pz] of [[-6, -3.5], [6, -3.5], [-6, 3.5], [6, 3.5], [0, -3.5], [0, 3.5]]) kit.box(mx, mz, 0.15, 0.7, 3.4, 0.7, STONE, px, 0, pz, gy);
      kit.box(mx, mz, 0.15, 13.5, 2.2, 8.5, WALL[2], 0, 3.4, 0, gy);
      kit.gable(mx, mz, 0.15, 14.5, 3.2, 9.5, SLATE[0], 5.6, 0, 0, gy);
    }
    // St Kentigern's: nave and a square tower, the tallest thing in the Dale
    const cx = -2722;
    const cz = 596;
    if (kit.free(cx, cz, 14, 'Ashby church')) {
      const gy = kit.ground(cx, cz, 0.8);
      kit.box(cx, cz, 0.08, 18, 7.5, 9, STONE, 3, 0, 0, gy);
      kit.gable(cx, cz, 0.08, 18.6, 4.8, 9.8, SLATE[1], 7.5, 3, 0, gy);
      kit.box(cx, cz, 0.08, 6, 21, 6, STONE, -9, 0, 0, gy);
      // battlements and a short lead spike
      for (const [px, pz] of [[-11.4, -2.4], [-6.6, -2.4], [-11.4, 2.4], [-6.6, 2.4]]) kit.box(cx, cz, 0.08, 1.2, 1.6, 1.2, STONE, px, 21, pz, gy);
      kit.cone(cx + Math.cos(0.08) * -9, cz + Math.sin(0.08) * 9, 1.9, 5, SLATE[1], 21, 4, Math.PI / 4, gy);
    }
  }
  // the mill: a stone tower with a cap, its sails turned by whatever wind there is
  const mill = { x: -2560, z: 640 };
  const sails = new THREE.Group();
  if (kit.free(mill.x, mill.z, 6, 'Ashby mill')) {
    const gy = kit.ground(mill.x, mill.z, 0.5);
    kit.round(mill.x, mill.z, 3.2, 4.4, 13, WALL[3], 0, 12, gy);
    kit.cone(mill.x, mill.z, 3.8, 3.4, TIMBER, 13, 12, 0, gy);
    const arm = new THREE.BoxGeometry(0.5, 11, 0.2).translate(0, 5.5, 0);
    const sail = new THREE.BoxGeometry(2.4, 8, 0.1).translate(1.45, 6.5, 0);
    const blade = mergeGeometries([arm, sail], false)!;
    const bm = new THREE.MeshLambertMaterial({ color: 0xe3dccb });
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(blade, bm);
      b.rotation.z = (i * Math.PI) / 2;
      sails.add(b);
    }
    // facing the prevailing wind, out of the west
    sails.position.set(mill.x - 4.2, gy + 13.2, mill.z);
    sails.rotation.y = Math.PI / 2;
    group.add(sails);
  }

  // ---- Kell Tarn: the dam across its outfall, the valve tower, the waterworks huts by the yard ----
  const toFalls = Math.atan2(FORCE[0][1] - TARN.z, FORCE[0][0] - TARN.x);
  const dam = { x: TARN.x + Math.cos(toFalls) * (TARN.r + 18), z: TARN.z + Math.sin(toFalls) * (TARN.r + 18) };
  {
    const dx = Math.cos(toFalls);
    const dz = Math.sin(toFalls);
    const damX = dam.x;
    const damZ = dam.z;
    // the wall runs across the outflow; the crest a little above the water
    const ry = Math.atan2(-dz, dx) + Math.PI / 2;
    for (let k = -4; k <= 4; k++) {
      const px = damX - dz * k * 9;
      const pz = damZ + dx * k * 9;
      const foot = hf.peek(px, pz);
      kit.box(px, pz, ry, 9.4, TARN.alt + 2.2 - foot + 3, 4.5, k === 0 ? 0x9b958a : STONE, 0, 0, 0, foot - 3);
    }
    kit.round(TARN.x + dx * (TARN.r - 14), TARN.z + dz * (TARN.r - 14), 2.6, 2.8, 9, STONE, 0, 10, TARN.alt - 4);
    kit.cone(TARN.x + dx * (TARN.r - 14), TARN.z + dz * (TARN.r - 14), 3.2, 2, SLATE[0], 5, 10, 0, TARN.alt);
    const y = PLACE_BY_ID.tarn.yard!;
    kit.house(y.x - 30, y.z - 24, 0.1, 14, 8, 3.6, 0xb7b09f, SLATE[2], 'waterworks shed');
    kit.house(y.x + 26, y.z - 34, 0.1, 8, 6, 3, WALL[0], SLATE[0], 'engineer\'s hut');
  }
  // the tarn itself, at its own height: a disc out to the shore and the dam, no further, so it never stands over the shelf's edge
  {
    const rings = 10;
    const segs = 56;
    const pos: number[] = [TARN.x, 0, TARN.z];
    const bed: number[] = [hf.peek(TARN.x, TARN.z) - TARN.alt];
    for (let j = 1; j <= rings; j++)
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const d = ((TARN.r + 21) * j) / rings;
        const x = TARN.x + Math.cos(a) * d;
        const z = TARN.z + Math.sin(a) * d;
        pos.push(x - TARN.x, 0, z - TARN.z);
        bed.push(hf.peek(x, z) - TARN.alt);
      }
    pos[0] = 0;
    pos[2] = 0;
    const idx: number[] = [];
    for (let i = 0; i < segs; i++) idx.push(0, 1 + ((i + 1) % segs), 1 + i);
    for (let j = 1; j < rings; j++)
      for (let i = 0; i < segs; i++) {
        const a = 1 + (j - 1) * segs + i;
        const b = 1 + (j - 1) * segs + ((i + 1) % segs);
        idx.push(a, b, a + segs, b, b + segs, a + segs);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('bed', new THREE.Float32BufferAttribute(bed, 1));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const tarn = new THREE.Mesh(geo, water);
    tarn.position.set(TARN.x, TARN.alt, TARN.z);
    tarn.name = 'tarn';
    group.add(tarn);
  }
  // Kell Force: white water down the cliff from the dam to the pool at the head of the river
  const falls = buildFalls(hf, dam);
  group.add(falls.group);
  smoke(falls.foot.x, falls.foot.y, falls.foot.z, 7, 0.45, 5, true);

  // ---- High Corrie: the shepherds' bothy and the fold, and the flock on the grass ----
  {
    const s = STRIP_BY_ID.corrie;
    const b = at(s, 38, -52);
    kit.house(b.x, b.z, yawOf(s), 9, 5.5, 2.4, 0x8f8a7e, 0x5b6a3e, 'bothy');
    const f = at(s, -10, -50);
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      if (k === 4) continue;
      kit.box(f.x + Math.cos(a) * 11, f.z + Math.sin(a) * 11, -a, 4, 1.2, 0.9, 0x8a857a);
    }
    for (let k = 0; k < 14; k++) {
      const a = r() * Math.PI * 2;
      const d = 6 + r() * 60;
      const p = at(s, -40 + Math.cos(a) * d, -50 + Math.sin(a) * d * 0.7 - 10);
      if (keepClear(p.x, p.z, 2, 30)) continue;
      kit.box(p.x, p.z, a, 1.3, 0.75, 0.6, 0xe8e2d2, 0, 0.35);
      kit.box(p.x, p.z, a, 0.4, 0.4, 0.35, 0x2d2a27, 0.75, 0.7);
    }
  }

  // ---- Redwater: the smelter, its chimney, the slag, and the rows the smelters live in ----
  const stack = { x: 0, y: 0, z: 0 };
  const furnace = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 0.3), new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0 }));
  {
    const s = STRIP_BY_ID.redwater;
    const ry = yawOf(s);
    const c = at(s, 10, 118);
    if (kit.free(c.x, c.z, 4, 'smelter chimney')) {
      const gy = kit.ground(c.x, c.z, 0.5);
      kit.round(c.x, c.z, 2.1, 3.4, 58, BRICK, 0, 12, gy);
      kit.round(c.x, c.z, 2.5, 2.5, 1.6, 0x5b3326, 58, 12, gy);
      Object.assign(stack, { x: c.x, y: gy + 60, z: c.z });
    }
    const h = at(s, -30, 100);
    if (kit.free(h.x, h.z, 14, 'furnace house')) {
      const gy = kit.ground(h.x, h.z, 0.6);
      kit.box(h.x, h.z, ry, 26, 11, 16, BRICK, 0, 0, 0, gy);
      kit.gable(h.x, h.z, ry, 27, 5, 17, IRON, 11, 0, 0, gy);
      kit.box(h.x, h.z, ry, 8, 6, 8, 0x6b3a2b, -15, 0, 0, gy);
      furnace.position.set(h.x - Math.sin(ry) * -8.2, gy + 2.2, h.z - Math.cos(ry) * -8.2);
      furnace.rotation.y = ry;
      group.add(furnace);
    }
    const bins = at(s, -88, 92);
    if (kit.free(bins.x, bins.z, 10, 'ore bins')) for (let k = 0; k < 3; k++) kit.box(bins.x, bins.z, ry, 5.5, 7, 6, 0x6a5d50, (k - 1) * 6.2, 0, 0);
    for (const [al, ac, rr] of [[55, 128, 14], [80, 150, 10], [100, 124, 8]]) {
      const p = at(s, al, ac);
      if (kit.free(p.x, p.z, rr, 'slag heap')) kit.cone(p.x, p.z, rr, rr * 0.55, 0x2f2a28, 0, 9, r());
    }
    for (let k = 0; k < 6; k++) {
      const p = at(s, -175 + k * 11, 96);
      kit.house(p.x, p.z, ry, 9.5, 6, 3, k % 2 ? 0xa85e45 : 0x9c5440, SLATE[0], 'smelters\' row');
    }
  }
  smoke(stack.x, stack.y, stack.z, 9, 0.11, 7, false, 'redwater');

  // ---- Table Mesa: the survey camp on top ----
  {
    const s = STRIP_BY_ID.mesa;
    const ry = yawOf(s);
    for (const [al, ac] of [[-40, 34], [-24, 38], [-8, 33], [30, -34]]) {
      const p = at(s, al, ac);
      if (!kit.free(p.x, p.z, 3, 'tent')) continue;
      kit.gable(p.x, p.z, ry + Math.PI / 2, 4.5, 2.4, 3.6, al > 0 ? 0xc9a24a : 0xd9cfae, 0);
    }
    const trig = at(s, 82, -36);
    kit.box(trig.x, trig.z, ry, 1.2, 1.5, 1.2, WHITE);
    kit.round(trig.x, trig.z, 0.1, 0.1, 9, IRON, 1.5, 5);
    kit.box(trig.x, trig.z, ry, 1.6, 1, 0.06, 0xb0301b, 0.8, 9);
    const tank = at(s, 6, 40);
    if (kit.free(tank.x, tank.z, 3, 'water tank')) kit.round(tank.x, tank.z, 2, 2, 3, 0x6f7a72, 1.6);
    const rig = at(s, -78, 38);
    if (kit.free(rig.x, rig.z, 4, 'drill rig')) {
      const gy = kit.ground(rig.x, rig.z);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        const leg = new THREE.CylinderGeometry(0.14, 0.14, 10.5, 5).translate(0, 5.1, 0).rotateZ(0.32).rotateY(a).translate(Math.cos(a) * 1.6, 0, -Math.sin(a) * 1.6);
        kit.put(leg, IRON, rig.x, gy, rig.z);
      }
    }
  }

  // ---- Port Varrow: the quay on the estuary, its cranes and sheds, the harbour houses ----
  const cranes: { x: number; y: number; z: number; yaw: number; phase: number }[] = [];
  {
    const l = PLACE_BY_ID.port.landing!;
    // along the bank: across the beach's own line
    const bx = -l.uz;
    const bz = l.ux;
    const ry = Math.atan2(-bz, bx);
    for (const side of [1]) {
      const qx = l.x + bx * side * 62 + l.ux * 2;
      const qz = l.z + bz * side * 62 + l.uz * 2;
      kit.box(qx, qz, ry, 70, 8, 16, 0x8f887a, 0, 0, 0, -6);
      kit.box(qx, qz, ry, 70, 0.5, 1, 0x3d3a36, 0, 2, -7.6, 0);
      for (const k of [-20, 14]) {
        const cx = qx + bx * k + l.ux * 2;
        const cz = qz + bz * k + l.uz * 2;
        const gy = 2;
        for (const [px, pz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) kit.box(cx, cz, ry, 0.5, 13, 0.5, 0x9a5b2a, px, 0, pz, gy);
        kit.box(cx, cz, ry, 5, 3, 5, 0xb0702f, 0, 13, 0, gy);
        // the jib turns on the cab: it is not baked with the rest
        cranes.push({ x: cx, y: gy, z: cz, yaw: ry + Math.PI / 2 + (k > 0 ? 0.5 : -0.4), phase: k > 0 ? 0 : 2.1 });
      }
    }
    for (const [ox, oz, w, d] of [[72, 34, 30, 14], [106, 30, 24, 12]]) {
      const px = l.x + bx * ox + l.ux * oz;
      const pz = l.z + bz * ox + l.uz * oz;
      if (!kit.free(px, pz, Math.max(w, d) / 2, 'warehouse')) continue;
      const gy = kit.ground(px, pz, 0.5);
      kit.box(px, pz, ry, w, 6.5, d, 0x7b6f63, 0, 0, 0, gy);
      kit.gable(px, pz, ry, w + 0.6, 3, d + 0.6, 0x5f6466, 6.5, 0, 0, gy);
    }
    const harbour: [number, number][] = [[-30, 60], [-48, 72], [-14, 86], [-62, 52], [12, 110], [-36, 104]];
    harbour.forEach(([ox, oz], i) => kit.house(l.x + bx * ox + l.ux * oz, l.z + bz * ox + l.uz * oz, ry + (i % 2) * 0.12, 8 + r() * 3, 6, 3.4 + r(), i % 2 ? WHITE : 0xd9d2c0, SLATE[i % 3], 'harbour house'));
    // the harbour light on the point at the mouth
    kit.round(2700, 2430, 1.4, 1.8, 9, WHITE, 0, 10);
    kit.round(2700, 2430, 1.6, 1.6, 1.2, 0xb0301b, 9, 10);
  }

  // ---- Skerry Light: the tower on the island, and the keeper's house in its lee ----
  const lampLit = new THREE.Color();
  // the lantern's glass, lit from within: warm while the lamp burns, dark once it has no oil
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 2.8, 10), new THREE.MeshBasicMaterial({ color: LAMP_LIT }));
  lamp.name = 'lantern';
  // the beam: brightest at the lantern, gone by its far end (it is added to what is behind it, so black is nothing)
  const beamGeo = new THREE.ConeGeometry(16, 220, 16, 6, true).rotateZ(Math.PI / 2).translate(110, 0, 0);
  {
    const pos = beamGeo.getAttribute('position');
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) col.fill((1 - clamp(pos.getX(i) / 220, 0, 1)) ** 1.6, i * 3, i * 3 + 3);
    beamGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xfff0c8, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
  {
    const s = STRIP_BY_ID.skerry;
    const p = at(s, 30, 78);
    const gy = kit.ground(p.x, p.z, 0.6);
    kit.round(p.x, p.z, 2.4, 3.4, 22, WHITE, 0, 14, gy);
    kit.round(p.x, p.z, 2.55, 2.85, 3, 0xb0301b, 9, 14, gy);
    kit.round(p.x, p.z, 3.4, 3.4, 0.6, TARRED, 22, 14, gy);
    // the glass the cap stands on (a building to run into, as ever), just inside the lantern drawn lit over it
    kit.round(p.x, p.z, 1.8, 1.8, 2.8, 0xd9e4e6, 22.6, 10, gy);
    kit.cone(p.x, p.z, 2.4, 2, 0xb0301b, 25.4, 10, 0, gy);
    const k = at(s, 10, 62);
    kit.house(k.x, k.z, yawOf(s), 10, 6.5, 3.2, WHITE, SLATE[0], 'keeper\'s house');
    lamp.position.set(p.x, gy + 24, p.z);
    beam.position.copy(lamp.position);
    group.add(lamp, beam);
  }

  // ---- Force Foot: the boatyard under the falls ----
  {
    const l = PLACE_BY_ID.forcefoot.landing!;
    const bx = -l.uz;
    const bz = l.ux;
    const ry = Math.atan2(-l.uz, l.ux);
    const shed = { x: l.x + l.ux * 44 + bx * 30, z: l.z + l.uz * 44 + bz * 30 };
    if (kit.free(shed.x, shed.z, 12, 'boat shed')) {
      const gy = kit.ground(shed.x, shed.z, 0.5);
      kit.box(shed.x, shed.z, ry, 20, 7, 0.5, TIMBER, 0, 0, -7, gy);
      kit.box(shed.x, shed.z, ry, 0.5, 7, 14, TIMBER, 10, 0, 0, gy);
      kit.box(shed.x, shed.z, ry, 0.5, 7, 14, TIMBER, -10, 0, 0, gy);
      kit.gable(shed.x, shed.z, ry + Math.PI / 2, 15, 4, 21, 0x4f4740, 7, 0, 0, gy);
      // a hull on the stocks inside
      kit.box(shed.x, shed.z, ry, 2.6, 1.4, 9, 0x355a6a, 0, 1.2, 0, gy);
    }
    for (const [ox, up] of [[-26, 30], [-34, 42]]) {
      const p = { x: l.x + l.ux * up + bx * ox, z: l.z + l.uz * up + bz * ox };
      if (!kit.free(p.x, p.z, 4, 'hull on trestles')) continue;
      kit.box(p.x, p.z, ry, 1, 1, 0.4, TIMBER, 0, 0, -2);
      kit.box(p.x, p.z, ry, 1, 1, 0.4, TIMBER, 0, 0, 2);
      kit.box(p.x, p.z, ry, 2.2, 0.9, 7.5, ox < -30 ? 0x8a3b2c : 0x2f5a46, 0, 1, 0);
    }
    const timber = { x: l.x + l.ux * 60 - bx * 20, z: l.z + l.uz * 60 - bz * 20 };
    if (kit.free(timber.x, timber.z, 5, 'timber stack')) for (let k = 0; k < 4; k++) kit.box(timber.x, timber.z, ry, 9, 0.6, 3.4, 0xa07b52, 0, k * 0.62, 0);
    kit.house(l.x + l.ux * 74 + bx * 34, l.z + l.uz * 74 + bz * 34, ry, 8, 6, 3, WALL[1], SLATE[2], 'boatwright\'s house');
  }

  // ---- Harrow Cross: a smithy and two cottages where the roads meet ----
  for (const [x, z, ry, what] of [[1890, 699, -0.6, 'smithy'], [1808, 760, -0.2, 'cottage'], [1902, 648, 0.4, 'cottage']] as const) kit.house(x, z, ry, what === 'smithy' ? 12 : 8, 7, 3.2, what === 'smithy' ? 0x9a8f80 : WALL[0], SLATE[1], what);

  group.add(kit.mesh('landmarks'));
  addWindows(kit.windows);

  // ---- the cranes' jibs, a cable and a hook on each: one mesh for both, slewing as the quay is worked ----
  const jibGeo = (() => {
    const c = new THREE.Color();
    const parts = [
      [new THREE.BoxGeometry(22, 0.8, 0.8).translate(8, 15.5, 0).rotateZ(0.32), 0xc27a33],
      [new THREE.BoxGeometry(0.12, 10.6, 0.12).translate(12.95, 15.3, 0), 0x2a2a28],
      [new THREE.BoxGeometry(0.9, 0.8, 0.9).translate(12.95, 9.6, 0), 0x3d3a36],
    ] as const;
    const geos = parts.map(([g, hex]) => {
      const n = g.getAttribute('position').count;
      const col = new Float32Array(n * 3);
      c.setHex(hex);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.deleteAttribute('uv');
      return g;
    });
    return mergeGeometries(geos, false)!;
  })();
  const jibs = new THREE.InstancedMesh(jibGeo, KIT_MATERIAL, cranes.length);
  jibs.name = 'cranes';
  // how far a jib reaches from its crane, on the ground
  jibGeo.computeBoundingBox();
  const reach = Math.hypot(Math.max(-jibGeo.boundingBox!.min.x, jibGeo.boundingBox!.max.x), 0.5);
  const jm = new THREE.Matrix4();
  const jq = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const ONE3 = new THREE.Vector3(1, 1, 1);
  const SLEW = 0.55;
  const SWING = 0.75;
  const setJibs = (): void => {
    cranes.forEach((k, i) => {
      jq.setFromAxisAngle(UP, k.yaw + SWING * Math.sin(k.phase));
      jm.compose(new THREE.Vector3(k.x, k.y, k.z), jq, ONE3);
      jibs.setMatrixAt(i, jm);
    });
    jibs.instanceMatrix.needsUpdate = true;
  };
  setJibs();
  jibs.computeBoundingSphere();
  // (the jib's bounding sphere is for every way it can turn)
  if (jibs.boundingSphere) jibs.boundingSphere.radius += reach;
  group.add(jibs);

  // ---- the channel to the Skerries: buoys either side, red to port going out ----
  const buoys = new THREE.Group();
  {
    const red = new THREE.MeshLambertMaterial({ color: 0xb0301b });
    const green = new THREE.MeshLambertMaterial({ color: 0x2b6a3a });
    const can = new THREE.CylinderGeometry(1.1, 1.1, 2.4, 10).translate(0, 0.6, 0);
    const pts = RIVER_COURSE.slice(RIVER_COURSE.findIndex((p) => p[0] === 2760));
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const tx = (bx - ax) / len;
      const tz = (bz - az) / len;
      for (let d = 40; d < len; d += 120) {
        const x = lerp(ax, bx, d / len);
        const z = lerp(az, bz, d / len);
        // looking down the channel, left is (tz, -tx)
        const port = new THREE.Mesh(can, red);
        port.position.set(x + tz * 46, 0, z - tx * 46);
        const star = new THREE.Mesh(can, green);
        star.position.set(x - tz * 46, 0, z + tx * 46);
        buoys.add(port, star);
      }
    }
  }
  group.add(buoys);
  // what stands on the land: the buoys bob and the sails turn, and are never in the way
  addSolids(solidsOf(kit.pieces, (x, z) => hf.peek(x, z)));

  let night = 0;
  return {
    group,
    refused: kit.refused,
    cranes: cranes.map((k) => ({ x: k.x, z: k.z, reach })),
    update(t, level, vig = {}, dt = 0, blast = false) {
      // the full blast: Redwater's plume bigger and higher, and its furnace hotter, while there is coke to burn
      const full = blastOf(vig.redwater ?? 1, blast);
      sails.rotation.x = t * 0.9;
      falls.update(t);
      buoys.position.y = level - 0.3;
      buoys.children.forEach((b, i) => {
        b.rotation.x = Math.sin(t * 1.3 + i) * 0.08;
        b.rotation.z = Math.sin(t * 1.1 + i * 1.7) * 0.08;
      });
      for (const s of smokes) {
        const v = s.place ? vig[s.place] ?? 1 : 1;
        const share = s.place ? smokeShare(v) : 1;
        s.mesh.visible = s.rank < share;
        if (!s.mesh.visible) continue;
        const u = (((t * s.rate + s.phase) % 1) + 1) % 1;
        const size = s.size * (s.place === 'redwater' ? full : 1);
        s.mesh.position.set(s.base.x + u * size * 2.2 + Math.sin(t * 0.5 + s.phase * 6) * 1.5, s.base.y + u * size * 3.5, s.base.z + u * size * 0.6);
        const sc = size * (0.4 + u * 1.3);
        s.mesh.scale.setScalar(sc);
        const dense = s.place === 'redwater' ? 1 + (full - 1) * 0.5 : 1;
        (s.mesh.material as THREE.MeshLambertMaterial).opacity = Math.min(1, s.peak * dense * (1 - u) * (1 - 0.6 * night) * (s.place ? lerp(0.35, 1, Math.min(v, 1)) : 1));
      }
      // the light: the lantern as lit as it has oil to burn, the beam sweeping if it burns at all
      const sv = vig.skerry ?? 1;
      beam.rotation.y = t * 0.8;
      const bo = beamOf(sv, night, t);
      beam.visible = bo > 0.004;
      (beam.material as THREE.MeshBasicMaterial).opacity = bo;
      (lamp.material as THREE.MeshBasicMaterial).color.setHex(LAMP_DARK).lerp(lampLit.setHex(LAMP_LIT), lanternOf(sv, t));
      // the furnace mouth, as hot as there is coke to burn
      const fo = Math.min(1, (0.35 + 0.6 * night) * furnaceShare(vig.redwater ?? 1) * full);
      furnace.visible = fo > 0.01;
      (furnace.material as THREE.MeshBasicMaterial).opacity = fo;
      // the cranes swing between the hold and the quay, as fast as there is cargo to load
      const slew = slewShare(vig.port ?? 1);
      if (slew > 0 && dt > 0) {
        for (const k of cranes) k.phase += dt * SLEW * slew;
        setJibs();
      }
    },
    setNight(n) {
      night = n;
    },
  };
}

/**
 * Kell Force: the beck runs from the dam across the shelf, white down the scarp where it steepens,
 * across the bench, and then leaves the rock at the head of the river and falls sheer to the pool.
 * The fall is found, not placed: it starts wherever the ground drops away beneath the water.
 */
function buildFalls(hf: HeightField, dam: { x: number; z: number }): { group: THREE.Group; foot: THREE.Vector3; update(t: number): void } {
  const line: (readonly [number, number])[] = [[dam.x, dam.z], ...FORCE];
  type P = { x: number; y: number; z: number; w: number; v: number; ux: number; uz: number; white: number };
  const ribbon = (pts: P[], tint: boolean): THREE.BufferGeometry => {
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const blue = new THREE.Color(0x5d93aa);
    const c = new THREE.Color();
    pts.forEach((p, i) => {
      pos.push(p.x - p.uz * p.w, p.y, p.z + p.ux * p.w, p.x + p.uz * p.w, p.y, p.z - p.ux * p.w);
      uv.push(0, p.v, 1, p.v);
      c.copy(blue).lerp(new THREE.Color(1, 1, 1), tint ? p.white : 1);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      if (i) idx.push((i - 1) * 2, i * 2, (i - 1) * 2 + 1, (i - 1) * 2 + 1, i * 2, i * 2 + 1);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    return geo;
  };
  const streaks = (n: number): THREE.CanvasTexture => {
    const cv = document.createElement('canvas');
    cv.width = 64;
    cv.height = 128;
    const g = cv.getContext('2d')!;
    g.fillStyle = '#d6e6ea';
    g.fillRect(0, 0, 64, 128);
    const rr = rng(11);
    for (let i = 0; i < n; i++) {
      g.fillStyle = `rgba(255,255,255,${0.4 + rr() * 0.6})`;
      g.fillRect(rr() * 64, rr() * 128, 1 + rr() * 3, 10 + rr() * 30);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  // the beck, in 2 m steps down its line, until the ground drops sheer away beneath it
  const STEP = 2;
  const beck: P[] = [];
  let lip: P | null = null;
  let v = 0;
  let prev = hf.peek(dam.x, dam.z);
  for (let k = 0; k < line.length - 1 && !lip; k++) {
    const [ax, az] = line[k];
    const [bx, bz] = line[k + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / len;
    const uz = (bz - az) / len;
    for (let d = k ? STEP : 0; d <= len; d += STEP) {
      const x = ax + ux * d;
      const z = az + uz * d;
      const g = hf.peek(x, z);
      const ahead = hf.peek(x + ux * STEP, z + uz * STEP);
      const drop = Math.max(0, prev - g);
      prev = g;
      const p: P = { x, y: g + 0.25, z, w: 1.8 + Math.min(1.6, drop * 0.25), v, ux, uz, white: smoothstep(0.2, 0.9, drop / STEP) };
      v += STEP / 12;
      beck.push(p);
      if (g - ahead > 6) {
        lip = p;
        break;
      }
    }
  }
  const tex = streaks(40);
  const mat = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide });
  const group = new THREE.Group();
  const run = new THREE.Mesh(ribbon(beck, true), mat);
  run.name = 'beck';
  group.add(run);
  const end = lip ?? beck[beck.length - 1];

  // the fall: off the lip with a little way on it, then down, clear of the rock wherever the rock stands out
  const fall: P[] = [];
  const pool = 0.2;
  const top = end.y;
  const n = 16;
  for (let k = 0; k <= n && lip; k++) {
    const y = lerp(top, pool - 0.8, k / n);
    const drop = top - y;
    let s = 2.4 * Math.sqrt((2 * drop) / 9.8);
    while (s < 25 && hf.peek(end.x + end.ux * s, end.z + end.uz * s) > y - 0.6) s += 0.5;
    fall.push({ x: end.x + end.ux * s, y, z: end.z + end.uz * s, w: end.w + 1 + 2.5 * (k / n), v: drop / 9, ux: end.ux, uz: end.uz, white: 1 });
  }
  const fallTex = streaks(46);
  if (fall.length) {
    const curtain = new THREE.Mesh(ribbon(fall, false), new THREE.MeshBasicMaterial({ map: fallTex, vertexColors: true, transparent: true, opacity: 0.94, side: THREE.DoubleSide, depthWrite: false }));
    curtain.name = 'falls';
    group.add(curtain);
  }
  const foot = fall.length ? fall[fall.length - 1] : end;
  return {
    group,
    foot: new THREE.Vector3(foot.x, pool, foot.z),
    update(t) {
      tex.offset.y = -t * 1.1;
      fallTex.offset.y = -t * 2.4;
    },
  };
}
