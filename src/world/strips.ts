/**
 * The landing strips as they are drawn: the surface, the paint and markers
 * that show where it starts and stops, a windsock that tells the truth about
 * the wind, a freight shed with the strip's rating on a board, and a column
 * of light over the strips today's freight is going to.
 */
import * as THREE from 'three';
import { clamp } from '../core/math';
import type { Wind } from '../freight/weather';
import { bake } from './bake';
import { box, mat, place } from './props';
import { ribbon } from './scene';
import { type HeightField, beyond, rangeAt } from './terrain';
import { STRIPS, depotPoint, stripPoint, type StripDef, type StripId, type Surface } from './worldData';
import { addSolids, gatherSolids } from './solids';

const SURFACE_COLOR: Record<Surface, number> = { tarmac: 0x4a4e54, gravel: 0xa39a88, grass: 0x86b651, sand: 0xe3d3a0 };
const PAINT = 0xf2efe6;
const MARKER = 0xe8622a;
/** The colours the ratings are known by: green circle, blue square, black diamond. */
export const RATING_COLOR: Record<StripDef['rating'], number> = { 1: 0x2f8f4a, 2: 0x2a63b8, 3: 0x1a1d20, 4: 0x1a1d20 };

export interface StripView {
  group: THREE.Group;
  /** `wanted`: the strips freight aboard is going to. `eye`: where the camera is. */
  update(t: number, wind: Wind, wanted: ReadonlySet<StripId>, eye: THREE.Vector3): void;
}

/** A painted or laid mark on a strip: from `a0` to `a1` metres along it, `width` wide, centred `across` metres off the line. */
function mark(s: StripDef, hf: HeightField, a0: number, a1: number, across: number, width: number, color: number, lift: number): THREE.Mesh {
  const p0 = stripPoint(s, a0, across);
  const p1 = stripPoint(s, a1, across);
  const m = ribbon([[p0.x, p0.z], [p1.x, p1.z]], width, hf, lift, color);
  const material = m.material as THREE.MeshLambertMaterial;
  material.polygonOffset = true;
  material.polygonOffsetFactor = -2 - lift * 4;
  material.polygonOffsetUnits = -2 - lift * 4;
  return m;
}

function surface(s: StripDef, hf: HeightField): THREE.Group {
  const g = new THREE.Group();
  const half = s.length / 2;
  const w = s.width;
  // grass up on the range is fell grass, cropped short: a strip there is greener than the hill, not a lawn
  const fell = s.surface === 'grass' ? clamp(rangeAt(s.x, s.z) * beyond(s.x, s.z), 0, 1) : 0;
  const colour = new THREE.Color(SURFACE_COLOR[s.surface]).lerp(new THREE.Color(0x8c9152), fell * 0.85).getHex();
  g.add(mark(s, hf, -half, half, 0, w, colour, 0.3));
  if (s.surface === 'tarmac') {
    // edge lines, a dashed centre line, and piano keys at each end
    for (const side of [-1, 1]) g.add(mark(s, hf, -half + 2, half - 2, side * (w / 2 - 0.9), 0.5, PAINT, 0.4));
    for (let a = -half + 34; a < half - 34; a += 22) g.add(mark(s, hf, a, a + 11, 0, 0.7, PAINT, 0.4));
    for (const end of [-1, 1]) for (let i = 0; i < 6; i++) g.add(mark(s, hf, end * (half - 5), end * (half - 19), (i - 2.5) * (w / 7.2), 1.6, PAINT, 0.4));
  } else {
    // a bush strip: a whitewashed board across each end, and the wheel tracks worn down the middle
    for (const end of [-1, 1]) g.add(mark(s, hf, end * (half - 3), end * (half - 5.5), 0, w - 2, PAINT, 0.4));
    const worn = s.surface === 'grass' ? (fell > 0.5 ? 0x75704a : 0x9a9a5c) : s.surface === 'sand' ? 0xcfbd88 : 0x8f8676;
    for (const side of [-1, 1]) g.add(mark(s, hf, -half + 10, half - 10, side * 1.5, 1.1, worn, 0.4));
  }
  return g;
}

/** Marker cones down both sides, closer together at the ends so the threshold reads from the air. */
function markers(hf: HeightField): THREE.InstancedMesh {
  const spots: { x: number; z: number }[] = [];
  for (const s of STRIPS) {
    const half = s.length / 2;
    const n = Math.round(s.length / 30);
    for (let i = 0; i <= n; i++)
      for (const side of [-1, 1]) spots.push(stripPoint(s, -half + (i / n) * s.length, side * (s.width / 2 + 1.2)));
  }
  const geo = new THREE.ConeGeometry(0.55, 1.5, 6);
  geo.translate(0, 0.75, 0);
  const mesh = new THREE.InstancedMesh(geo, mat(MARKER), spots.length);
  const m = new THREE.Matrix4();
  spots.forEach((p, i) => {
    m.makeTranslation(p.x, hf.peek(p.x, p.z), p.z);
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

interface Sock {
  pivot: THREE.Group;
  sleeve: THREE.Group;
  phase: number;
}

function windsock(s: StripDef, hf: HeightField, g: THREE.Group): Sock {
  const at = stripPoint(s, -s.length * 0.28, -Math.sign(s.depot.across) * (s.width / 2 + 9));
  const post = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 7.5, 6), mat(0xd9d5c8));
  pole.position.y = 3.75;
  post.add(pole);
  const pivot = new THREE.Group();
  pivot.position.y = 7.4;
  const sleeve = new THREE.Group();
  // banded orange and white, widest at the mouth
  for (let i = 0; i < 4; i++) {
    const r0 = 0.62 - i * 0.1;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r0 - 0.1, r0, 1, 8, 1, true), mat(i % 2 ? PAINT : MARKER, { side: THREE.DoubleSide }));
    band.rotation.x = -Math.PI / 2;
    band.position.z = -0.5 - i;
    sleeve.add(band);
  }
  pivot.add(sleeve);
  post.add(pivot);
  g.add(place(post, hf, at.x, at.z, 0, 0));
  return { pivot, sleeve, phase: s.x * 0.01 };
}

function ratingBoard(s: StripDef): THREE.Group {
  const sign = new THREE.Group();
  for (const x of [-1.3, 1.3]) {
    const leg = box(0.18, 3.4, 0.18, 0x6b5a45);
    leg.position.x = x;
    sign.add(leg);
  }
  const board = box(3.4, 2.2, 0.14, PAINT);
  board.position.y = 2.3;
  sign.add(board);
  const ink = mat(RATING_COLOR[s.rating]);
  const add = (m: THREE.Mesh, x: number) => {
    m.position.set(x, 3.4, 0.09);
    sign.add(m);
  };
  if (s.rating === 1) add(new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.06, 20).rotateX(Math.PI / 2), ink), 0);
  else if (s.rating === 2) add(new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 0.06), ink), 0);
  else
    for (const x of s.rating === 3 ? [0] : [-0.72, 0.72]) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.06), ink);
      d.rotation.z = Math.PI / 4;
      add(d, x);
    }
  return sign;
}

function crate(w: number, h: number, d: number, color: number, x: number, y: number, z: number, rot = 0): THREE.Mesh {
  const c = box(w, h, d, color);
  c.position.set(x, y + h / 2, z);
  c.rotation.y = rot;
  return c;
}

/** The freight shed: open-fronted, tin-roofed, with what is waiting stacked outside and the rating board facing the strip. */
function depot(s: StripDef, hf: HeightField): THREE.Object3D {
  const g = new THREE.Group();
  const wall = s.id === 'kell' ? 0x8d877c : s.id === 'sands' ? 0x9bb0b4 : s.id === 'airfield' ? 0xc9c2ac : 0x8a6f52;
  const roof = s.id === 'sands' ? 0x7a3b30 : 0x59605f;
  if (s.id !== 'airfield') {
    const back = box(9, 3.6, 0.3, wall);
    back.position.z = -3;
    g.add(back);
    for (const x of [-4.5, 4.5]) {
      const side = box(0.3, 3.6, 6, wall);
      side.position.x = x;
      g.add(side);
    }
    const top = box(10.4, 0.25, 7.6, roof);
    top.position.set(0, 3.7, 0.3);
    top.rotation.x = 0.1;
    g.add(top);
  }
  // freight waiting on the apron
  g.add(crate(1.6, 1.3, 1.6, 0xb08a55, -2.4, 0, 4.6, 0.2), crate(1.3, 1.1, 1.3, 0xc09a62, -2.2, 1.3, 4.5, -0.3), crate(1.8, 1.2, 1.4, 0xa67f4c, -0.2, 0, 5, -0.1));
  for (let i = 0; i < 3; i++) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.1, 8), mat(i === 1 ? 0x35607a : 0x9a3b2f));
    drum.position.set(2 + i * 1.05, 0.55, 4.4 + (i % 2) * 0.5);
    g.add(drum);
  }
  if (s.id === 'sawmill') {
    // sawn logs, and the mill itself
    for (let i = 0; i < 6; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 7, 7).rotateZ(Math.PI / 2), mat(0x8a6a44));
      log.position.set(11, 0.42 + Math.floor(i / 3) * 0.8, 1 + (i % 3) * 0.9 + Math.floor(i / 3) * 0.45);
      g.add(log);
    }
    const mill = box(12, 5, 7, 0x7a5f45);
    mill.position.set(-13, 0, -1);
    const lid = box(13, 0.3, 8.4, 0x59605f);
    lid.position.set(-13, 5, -1);
    g.add(mill, lid);
  }
  if (s.id === 'sands') {
    // boats pulled up and turned over
    for (let i = 0; i < 2; i++) {
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 4.6, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), mat(i ? 0x7a3b30 : 0x35607a));
      hull.position.set(-9 - i * 2.6, 0, 3 + i);
      hull.rotation.y = 0.3 - i * 0.5;
      g.add(hull);
    }
  }
  if (s.id === 'kell') {
    const cairn = new THREE.Mesh(new THREE.ConeGeometry(1.4, 2.6, 6), mat(0x8d877c));
    cairn.position.set(8, 1.3, 2);
    g.add(cairn);
  }
  const sign = ratingBoard(s);
  sign.position.set(s.id === 'airfield' ? 0 : 6.6, 0, 6.4);
  g.add(sign);
  // the open front and the board face the strip
  const p = depotPoint(s);
  const toward = Math.atan2(s.x + s.dx * s.depot.along - p.x, s.z + s.dz * s.depot.along - p.z);
  return place(g, hf, p.x, p.z, toward, 0.05);
}

function beaconTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grd = ctx.createLinearGradient(0, 128, 0, 0);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
}

export function buildStrips(hf: HeightField): StripView {
  const group = new THREE.Group();
  const socks: Sock[] = [];
  const beacons = new Map<StripId, THREE.Mesh>();
  const tex = beaconTexture();
  for (const s of STRIPS) {
    group.add(surface(s, hf));
    socks.push(windsock(s, hf, group));
    group.add(depot(s, hf));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 260, 12, 1, true), new THREE.MeshBasicMaterial({ map: tex, color: 0xffa23a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    beam.position.set(s.x, hf.peek(s.x, s.z) + 130, s.z);
    beam.visible = false;
    beacons.set(s.id, beam);
    group.add(beam);
  }
  group.add(markers(hf));
  // the socks swing (each sleeve all of a piece); the rest stands still
  addSolids(gatherSolids(group, (x, z) => hf.peek(x, z)));
  for (const k of socks) bake(k.sleeve);
  bake(group, socks.map((k) => k.pivot));

  const update = (t: number, wind: Wind, wanted: ReadonlySet<StripId>, eye: THREE.Vector3): void => {
    // the sock swings to point where the air is going, and lifts as it freshens
    const yaw = Math.atan2(-wind.x, -wind.z);
    const lift = clamp(wind.speed / 8, 0, 1);
    for (const k of socks) {
      k.pivot.rotation.y = yaw + Math.sin(t * 1.1 + k.phase) * 0.12 * (1.2 - lift);
      k.sleeve.rotation.x = -(1 - lift) * 1.35 + Math.sin(t * 6.3 + k.phase) * 0.05 * lift;
    }
    for (const s of STRIPS) {
      const beam = beacons.get(s.id)!;
      // it fades as you close on it: by then you can see the strip
      const d = Math.hypot(eye.x - s.x, eye.z - s.z);
      const o = wanted.has(s.id) ? clamp((d - 180) / 320, 0, 1) * (0.5 + 0.08 * Math.sin(t * 2.4)) : 0;
      beam.visible = o > 0.01;
      (beam.material as THREE.MeshBasicMaterial).opacity = o;
    }
  };
  return { group, update };
}
