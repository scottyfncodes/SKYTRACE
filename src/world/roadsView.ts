/**
 * The roads as they are drawn: each one a ribbon at its built height, with
 * shoulders that fall away to the ground it was cut into or banked up on;
 * wheel tracks worn into the gravel and the dirt, a broken centre line on the
 * sealed road; the bridge on its piers; and the yards where a truck loads,
 * each with a dock, a name board and a column of light when freight aboard
 * is going there.
 */
import * as THREE from 'three';
import { clamp } from '../core/math';
import type { Ground } from './ground';
import { bake } from './bake';
import { box, mat } from './props';
import { PIER, piersOf, type Road, type RoadNetwork, type Station } from './roads';
import { RATING_COLOR } from './strips';
import type { HeightField } from './terrain';
import { PLACES, YARD_RADIUS, type PlaceDef, type PlaceId, type RoadSurface } from './worldData';
import { addSolids, gatherSolids } from './solids';

const SURFACE_COLOR: Record<RoadSurface, number> = { sealed: 0x5a5d61, gravel: 0xab9f86, dirt: 0x86694a };
const SHOULDER_COLOR: Record<RoadSurface, number> = { sealed: 0x9c9072, gravel: 0x94895f, dirt: 0x7c7a4e };
const TRACK_COLOR: Record<RoadSurface, number> = { sealed: 0xe9e2c8, gravel: 0x978b72, dirt: 0x6c5239 };
const STEEL = 0x8a3324;
const CONCRETE = 0xb5afa0;
/** The road surface is drawn this far above its built height, so it never fights the ground under it (m). */
const LIFT = 0.04;
/** How far out the shoulder runs before it meets the ground (m). */
const SHOULDER = 2.6;

/** A strip of surface along a run of stations: `across` metres off the centre line, `width` wide, `lift` above the road. */
function strip(st: readonly Station[], across: number, width: number, lift: number, color: number, keep: (i: number) => boolean = () => true): THREE.Mesh | null {
  const verts: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < st.length; i++) {
    const s = st[i];
    // right of the direction of travel is (-tz, tx)
    for (const side of [across - width / 2, across + width / 2]) verts.push(s.x - s.tz * side, s.h + lift, s.z + s.tx * side);
    if (i < st.length - 1 && keep(i)) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  if (!idx.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: -1 - lift * 20, polygonOffsetUnits: -1 - lift * 20 });
  return new THREE.Mesh(geo, material);
}

/** The carriageway and its shoulders, as one mesh coloured by vertex. */
function carriageway(r: Road, hf: HeightField): THREE.Mesh {
  const half = r.def.width / 2;
  const verts: number[] = [];
  const cols: number[] = [];
  const idx: number[] = [];
  const top = new THREE.Color(SURFACE_COLOR[r.def.surface]);
  const edge = new THREE.Color(SHOULDER_COLOR[r.def.surface]);
  for (let i = 0; i < r.st.length; i++) {
    const s = r.st[i];
    const at = (across: number): [number, number] => [s.x - s.tz * across, s.z + s.tx * across];
    // the foot of each shoulder is on the ground, wherever that is: below the road on a bank, level with it in a cutting
    const foot = (across: number): number => (s.bridge ? s.h - 0.5 : Math.min(s.h - 0.1, hf.peek(...at(across)) - 0.25));
    const out = half + SHOULDER;
    const pts: [number, number, THREE.Color][] = [
      [-out, foot(-out), edge],
      [-half, s.h + LIFT, edge],
      [-half, s.h + LIFT, top],
      [half, s.h + LIFT, top],
      [half, s.h + LIFT, edge],
      [out, foot(out), edge],
    ];
    for (const [across, y, c] of pts) {
      const [x, z] = at(across);
      verts.push(x, y, z);
      cols.push(c.r, c.g, c.b);
    }
    if (i < r.st.length - 1) {
      const a = i * 6;
      // left shoulder, the road, right shoulder (the doubled edge vertices keep the colours from bleeding)
      for (const k of [0, 2, 4]) idx.push(a + k, a + k + 1, a + k + 6, a + k + 1, a + k + 7, a + k + 6);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
}

/** Boxes, all of one colour, each given by its centre, size and heading. */
interface Box {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  yaw: number;
}

function boxes(items: readonly Box[], color: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(color), items.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  items.forEach((b, i) => {
    q.setFromAxisAngle(up, b.yaw);
    m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.w, b.h, b.d));
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** The bridge: a deck slab, a steel rail down each side, and concrete piers to the river bed. */
function bridge(r: Road, hf: HeightField): THREE.Group {
  const g = new THREE.Group();
  const span = r.st.filter((s) => s.bridge);
  if (span.length < 2) return g;
  const half = r.def.width / 2;
  const slab: Box[] = [];
  const rail: Box[] = [];
  const post: Box[] = [];
  const pier: Box[] = [];
  for (let i = 0; i < span.length - 1; i++) {
    const a = span[i];
    const b = span[i + 1];
    const x = (a.x + b.x) / 2;
    const z = (a.z + b.z) / 2;
    const len = Math.hypot(b.x - a.x, b.z - a.z) + 0.05;
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    slab.push({ x, y: a.h - 0.45, z, w: r.def.width + 0.9, h: 0.9, d: len, yaw });
    for (const side of [-1, 1]) {
      const ox = -a.tz * side * (half + 0.2);
      const oz = a.tx * side * (half + 0.2);
      rail.push({ x: x + ox, y: a.h + 1.05, z: z + oz, w: 0.22, h: 0.22, d: len, yaw });
      rail.push({ x: x + ox, y: a.h + 0.55, z: z + oz, w: 0.14, h: 0.14, d: len, yaw });
      if (i % 2 === 0) post.push({ x: a.x + ox, y: a.h + 0.55, z: a.z + oz, w: 0.26, h: 1.2, d: 0.26, yaw });
    }
  }
  for (const a of piersOf(r)) {
    const yaw = Math.atan2(a.tx, a.tz);
    const foot = Math.min(hf.peek(a.x, a.z), 0) - 2;
    const top = a.h - 0.9;
    if (top - foot > 1) pier.push({ x: a.x, y: (top + foot) / 2, z: a.z, w: r.def.width - PIER.inset, h: top - foot, d: PIER.thick, yaw });
    // and a steel cross-head under the deck on top of it
    rail.push({ x: a.x, y: a.h - 1.15, z: a.z, w: r.def.width + 1.6, h: 0.5, d: 2.3, yaw });
  }
  g.add(boxes(slab, CONCRETE), boxes(rail, STEEL), boxes(post, STEEL), boxes(pier, CONCRETE));
  return g;
}

export function buildRoads(net: RoadNetwork, hf: HeightField): THREE.Group {
  const g = new THREE.Group();
  for (const r of net.roads) {
    g.add(carriageway(r, hf));
    if (r.def.surface === 'sealed') {
      // a broken centre line: eight metres on, eight off
      const line = strip(r.st, 0, 0.28, LIFT + 0.03, TRACK_COLOR.sealed, (i) => Math.floor(r.st[i].s / 8) % 2 === 0);
      if (line) g.add(line);
    } else {
      for (const side of [-1, 1]) {
        const track = strip(r.st, side * 1.05, 0.7, LIFT + 0.03, TRACK_COLOR[r.def.surface]);
        if (track) g.add(track);
      }
    }
    g.add(bridge(r, hf));
  }
  bake(g);
  return g;
}

// ---------------------------------------------------------------- yards

export function nameBoard(p: PlaceDef): THREE.Group {
  const sign = new THREE.Group();
  for (const x of [-1.1, 1.1]) {
    const leg = box(0.16, 3, 0.16, 0x6b5a45);
    leg.position.x = x;
    sign.add(leg);
  }
  const board = box(3, 1.5, 0.12, 0xf2efe6);
  board.position.y = 2.2;
  sign.add(board);
  // the same marks the strips wear: how hard the way in is
  const ink = mat(RATING_COLOR[p.rating]);
  const add = (m: THREE.Mesh, x: number): void => {
    m.position.set(x, 2.95, 0.08);
    sign.add(m);
  };
  if (p.rating === 1) add(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 18).rotateX(Math.PI / 2), ink), 0);
  else if (p.rating === 2) add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.06), ink), 0);
  else
    for (const x of p.rating === 3 ? [0] : [-0.5, 0.5]) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.64, 0.06), ink);
      d.rotation.z = Math.PI / 4;
      add(d, x);
    }
  return sign;
}

/** The loading dock: a timber platform at bed height with freight on it, and the name board beside it. */
function dock(p: PlaceDef): THREE.Group {
  const g = new THREE.Group();
  const deck = box(7, 1.25, 3.4, 0x7a6348);
  g.add(deck);
  for (const x of [-3.2, 0, 3.2]) {
    const pile = box(0.3, 1.25, 3.5, 0x5c4a36);
    pile.position.x = x;
    g.add(pile);
  }
  const stack = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, rot = 0): void => {
    const c = box(w, h, d, color);
    c.position.set(x, 1.25 + y, z);
    c.rotation.y = rot;
    g.add(c);
  };
  stack(1.5, 1.1, 1.3, 0xb08a55, -2.1, 0, 0.2, 0.15);
  stack(1.2, 0.9, 1.2, 0xc09a62, -2, 1.1, 0.1, -0.2);
  stack(1.7, 1, 1.4, 0xa67f4c, 0.1, 0, -0.3, -0.1);
  for (let i = 0; i < 2; i++) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.05, 8), mat(i ? 0x35607a : 0x9a3b2f));
    drum.position.set(2 + i * 0.95, 1.25 + 0.52, 0.3 - i * 0.5);
    g.add(drum);
  }
  const sign = nameBoard(p);
  sign.position.set(5.4, 0, 0.6);
  g.add(sign);
  return g;
}

export interface YardView {
  group: THREE.Group;
  /** `wanted`: the places freight aboard is going to by road. `eye`: where the camera is. */
  update(t: number, wanted: ReadonlySet<PlaceId>, eye: THREE.Vector3): void;
}

export function beaconTexture(): THREE.CanvasTexture {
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

/** How much room a dock leaves the nearest road (m from the edge of the carriageway). */
const DOCK_ROOM = 3;
/** The room between a dock at (x, z), its back to (nx, nz), and the nearest road. */
function dockRoom(ground: Ground, x: number, z: number, nx: number, nz: number): number {
  let room = Infinity;
  for (const along of [-5.5, -2.75, 0, 2.75, 5.5])
    for (const out of [-1.8, 0, 1.8]) {
      const px = x + -nz * along + nx * out;
      const pz = z + nx * along + nz * out;
      const hit = ground.roads.nearest(px, pz, 30);
      if (hit) room = Math.min(room, Math.abs(hit.d) - hit.road.def.width / 2);
    }
  return room;
}

export function buildYards(ground: Ground): YardView {
  const group = new THREE.Group();
  const beams = new Map<PlaceId, THREE.Mesh>();
  const tex = beaconTexture();
  const gravel = new THREE.MeshLambertMaterial({ color: SURFACE_COLOR.gravel, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -0.5 });
  const kerb = mat(SHOULDER_COLOR.gravel, { side: THREE.DoubleSide });
  for (const p of PLACES) {
    if (!p.yard) continue;
    const { x, z } = p.yard;
    const h = ground.height(x, z);
    // the pad: level, a little proud of the ground, with a sloped edge down to it
    const pad = new THREE.Mesh(new THREE.CircleGeometry(YARD_RADIUS - 1.5, 28).rotateX(-Math.PI / 2), gravel);
    pad.position.set(x, h + 0.02, z);
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(YARD_RADIUS - 1.5, YARD_RADIUS + 1.5, 1.6, 28, 1, true), kerb);
    edge.position.set(x, h + 0.02 - 0.8, z);
    group.add(pad, edge);
    // the dock stands at the edge of the pad, on the side away from the road, facing in
    const hit = ground.roads.nearest(x, z, 12);
    const side = p.strip ? Math.sign((p.strip.x - x) * -(hit?.tz ?? 0) + (p.strip.z - z) * (hit?.tx ?? 1)) || 1 : 1;
    // and clear of every road that comes in: where another runs past that side, it goes round the pad until it is
    let nx = -(hit?.tz ?? 0) * side;
    let nz = (hit?.tx ?? 1) * side;
    for (let k = 0; k < 24 && dockRoom(ground, x + nx * (YARD_RADIUS - 6), z + nz * (YARD_RADIUS - 6), nx, nz) < DOCK_ROOM; k++) {
      const turn = (Math.ceil((k + 1) / 2) * (k % 2 ? -1 : 1) * Math.PI) / 12;
      const bx = -(hit?.tz ?? 0) * side;
      const bz = (hit?.tx ?? 1) * side;
      nx = bx * Math.cos(turn) - bz * Math.sin(turn);
      nz = bx * Math.sin(turn) + bz * Math.cos(turn);
    }
    const d = dock(p);
    d.position.set(x + nx * (YARD_RADIUS - 6), h, z + nz * (YARD_RADIUS - 6));
    d.rotation.y = Math.atan2(-nx, -nz);
    group.add(d);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 200, 12, 1, true), new THREE.MeshBasicMaterial({ map: tex, color: 0xffa23a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    beam.position.set(x, h + 100, z);
    beam.visible = false;
    beams.set(p.id, beam);
    group.add(beam);
  }
  const update = (t: number, wanted: ReadonlySet<PlaceId>, eye: THREE.Vector3): void => {
    for (const p of PLACES) {
      const beam = beams.get(p.id);
      if (!beam || !p.yard) continue;
      // it fades as you close on it: by then you can see the yard
      const d = Math.hypot(eye.x - p.yard.x, eye.z - p.yard.z);
      const o = wanted.has(p.id) ? clamp((d - 60) / 200, 0, 1) * (0.5 + 0.08 * Math.sin(t * 2.4)) : 0;
      beam.visible = o > 0.01;
      (beam.material as THREE.MeshBasicMaterial).opacity = o;
    }
  };
  addSolids(gatherSolids(group, (x, z) => ground.height(x, z)));
  bake(group);
  return { group, update };
}
