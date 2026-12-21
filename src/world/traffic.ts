/**
 * The country's traffic: lorries on the roads and boats on the water between
 * places that are working, and the outfit's own regular runs, in its own
 * cream and red, on the way they really go (an aeroplane where only an
 * aeroplane gets there). Nothing here is solid. A vehicle stops short of
 * yours rather than drive through it, and waits at an end rather than leave
 * while you are in its way.
 *
 * What is on the move comes from the same rules as the night: a country
 * lorry runs only between places the outfit can reach, from a supplier that
 * is working, never out of the airfield; a run of yours goes while its
 * supplier works and otherwise waits at its yard, empty. So a place that has
 * stopped is a quiet road, and a run that is waiting is a lorry parked.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, smoothstep } from '../core/math';
import { TRADE, wayDistance, type Vehicle } from '../freight/jobs';
import { runLegs, type Runs } from '../freight/runs';
import { NEEDS, isWorking, sources } from '../freight/stock';
import { DECK as TRUCK_DECK, TruckMesh } from '../vehicle/truckMesh';
import { ScowMesh } from '../vehicle/scowMesh';
import { HeronMesh } from '../vehicle/heronMesh';
import { GEAR } from '../vehicle/plane';
import { SCOW } from '../vehicle/boat';
import { flatten } from './bake';
import { passage } from './river';
import { getRoads, heightAt } from './terrain';
import { HOME, PLACE_BY_ID, stripPoint, onStrip, type PlaceId, type StripDef } from './worldData';

export type Kind = 'lorry' | 'boat' | 'plane';
const KIND: Record<Vehicle, Kind> = { truck: 'lorry', scow: 'boat', heron: 'plane' };

/** One vehicle going back and forth between two places: loaded from `from`, empty back. */
export interface Lane {
  key: string;
  ours: boolean;
  kind: Kind;
  from: PlaceId;
  to: PlaceId;
  /** Going: its supplier is working. A run that is not waits at `from`. */
  running: boolean;
}

/**
 * What is on the move: each leg of each of the outfit's runs, and for every
 * place open to the outfit that lives on something, one country lorry or boat
 * from its nearest working supplier that a lorry or a boat can come straight
 * from (never the airfield, as the carts overnight).
 */
export function lanesOf(runs: Runs, stock: Readonly<Record<PlaceId, number>>, open: ReadonlySet<PlaceId>): Lane[] {
  const out: Lane[] = [];
  for (const [to, run] of Object.entries(runs) as [PlaceId, NonNullable<Runs[PlaceId]>][]) {
    const legs = runLegs(run.from, to);
    const running = isWorking(stock, run.from);
    for (const l of legs) out.push({ key: `run:${to}:${l.from}>${l.to}`, ours: true, kind: KIND[l.by], from: l.from, to: l.to, running });
  }
  for (const to of open) {
    if (!NEEDS[to]) continue;
    let best: { from: PlaceId; by: Vehicle; d: number } | null = null;
    for (const s of sources(to, TRADE)) {
      if (s.from === HOME || !open.has(s.from) || !isWorking(stock, s.from)) continue;
      for (const by of ['truck', 'scow'] as const) {
        const d = wayDistance(by, s.from, to);
        if (Number.isFinite(d) && (!best || d < best.d)) best = { from: s.from, by, d };
      }
    }
    if (best) out.push({ key: `country:${to}`, ours: false, kind: KIND[best.by], from: best.from, to, running: true });
  }
  return out;
}

/** A way to go: points with a height and the speed to take each at, and how far along each is. */
export interface Path {
  x: number[];
  z: number[];
  h: number[];
  /** Metres from the start. */
  s: number[];
  /** The speed to go at here (m/s). */
  v: number[];
  /** In the air here (an aeroplane's way only). */
  air: boolean[];
  length: number;
}

function pathOf(pts: readonly { x: number; z: number; h: number; v: number; air?: boolean }[]): Path {
  const p: Path = { x: [], z: [], h: [], s: [], v: [], air: [], length: 0 };
  let s = 0;
  pts.forEach((q, i) => {
    if (i) s += Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z, q.h - pts[i - 1].h);
    p.x.push(q.x);
    p.z.push(q.z);
    p.h.push(q.h);
    p.s.push(s);
    p.v.push(q.v);
    p.air.push(!!q.air);
  });
  p.length = s;
  return p;
}

/** A lorry's way: the road from one yard to the other, slower round the bends. */
export const LORRY = { speed: 12, bend: 2.6 } as const;
export function roadPath(from: PlaceId, to: PlaceId): Path | null {
  const a = PLACE_BY_ID[from].yard;
  const b = PLACE_BY_ID[to].yard;
  if (!a || !b) return null;
  const way = getRoads().route(a, b);
  if (way.length < 2) return null;
  return pathOf(way.map((st) => ({ x: st.x, z: st.z, h: st.h, v: Math.min(LORRY.speed, Math.sqrt(LORRY.bend * st.radius)) })));
}

/** A boat's way: off one beach, by the deep water, and in to the other, its bow at the water's edge. */
export const BOAT = { speed: 4.5, edge: 5 } as const;
export function waterPath(from: PlaceId, to: PlaceId): Path | null {
  const a = PLACE_BY_ID[from].landing;
  const b = PLACE_BY_ID[to].landing;
  if (!a || !b) return null;
  const way = passage(a, b).slice(0, -1);
  const pts = [{ x: a.x - a.ux * BOAT.edge, z: a.z - a.uz * BOAT.edge }, ...way, { x: b.x - b.ux * BOAT.edge, z: b.z - b.uz * BOAT.edge }];
  return pathOf(pts.map((q, i) => ({ ...q, h: 0, v: i === 0 || i === pts.length - 1 ? 1.5 : BOAT.speed })));
}

/** An aeroplane's way: from the shed, a take-off, up and over, an approach in line with the other strip, a landing, and in to its shed. */
export const PLANE = { taxi: 6, roll: 26, cruise: 42, climbOut: 320, approach: 520, glide: 0.08, clear: 110 } as const;
const stripH = (s: StripDef, along: number): number => s.alt + s.slope * along;
export function airPath(from: PlaceId, to: PlaceId): Path | null {
  const A = PLACE_BY_ID[from].strip;
  const B = PLACE_BY_ID[to].strip;
  if (!A || !B) return null;
  const bx = B.x - A.x;
  const bz = B.z - A.z;
  // out of a one-way strip downhill, into one uphill; otherwise the way that faces where it is going
  const dirA = A.oneWay ? (A.slope > 0 ? -1 : 1) : Math.sign(bx * A.dx + bz * A.dz) || 1;
  const dirB = B.oneWay ? (B.slope > 0 ? 1 : -1) : Math.sign(bx * B.dx + bz * B.dz) || 1;
  const at = (s: StripDef, along: number, up: number, v: number, air = false): { x: number; z: number; h: number; v: number; air: boolean } => ({ ...stripPoint(s, along), h: stripH(s, clamp(along, -s.length / 2, s.length / 2)) + up, v, air });
  const shed = (s: StripDef): { x: number; z: number; h: number; v: number } => {
    const d = stripPoint(s, s.depot.along, s.depot.across * 0.6);
    return { ...d, h: heightAt(d.x, d.z), v: 2 };
  };
  const hA = A.length / 2;
  const hB = B.length / 2;
  const ground = [shed(A), at(A, -dirA * (hA - 12), 0, PLANE.taxi), at(A, dirA * (hA - 30), 0, PLANE.roll)];
  const landed = [at(B, -dirB * (hB - 12), 0, PLANE.roll), at(B, dirB * (hB - 40), 0, PLANE.taxi), shed(B)];
  const lift = ground[2];
  const touch = landed[0];
  const climb = at(A, dirA * (hA + PLANE.climbOut), 45, PLANE.cruise, true);
  const final = at(B, -dirB * (hB + PLANE.approach), PLANE.approach * PLANE.glide, PLANE.cruise, true);
  const short = at(B, -dirB * (hB + 160), 160 * PLANE.glide, PLANE.cruise * 0.8, true);
  const away = at(A, dirA * (hA + 60), 6, PLANE.cruise * 0.8, true);
  for (let cruise = 0; cruise < 600; cruise += 40) {
    // over the highest ground between, by a margin, and raised till the whole way clears it
    let top = 0;
    for (let k = 0; k <= 40; k++) top = Math.max(top, heightAt(lerp(climb.x, final.x, k / 40), lerp(climb.z, final.z, k / 40)));
    const mid = { x: (climb.x + final.x) / 2, z: (climb.z + final.z) / 2, h: top + PLANE.clear + cruise, v: PLANE.cruise, air: true };
    const c = Math.max(climb.h, mid.h - 10);
    const curve = new THREE.CatmullRomCurve3([lift, away, { ...climb, h: Math.min(c, climb.h + 80) }, mid, { ...final, h: Math.max(final.h, Math.min(mid.h, final.h + 60)) }, short, touch].map((q) => new THREE.Vector3(q.x, q.h, q.z)), false, 'centripetal');
    const n = Math.ceil(curve.getLength() / 12);
    const air = curve.getSpacedPoints(n).map((v, i) => ({ x: v.x, z: v.z, h: v.y, v: lerp(PLANE.roll, PLANE.cruise, smoothstep(0, 8, Math.min(i, n - i))), air: i > 0 && i < n }));
    const path = pathOf([ground[0], ground[1], ...air, landed[1], landed[2]]);
    if (clearance(path) >= 0) return path;
  }
  return null;
}

/** How far the lowest point of an aeroplane's way in the air (away from either strip) is above the margin it should keep (m). */
export function clearance(p: Path): number {
  let worst = Infinity;
  const up = p.s[p.air.indexOf(true)];
  const down = p.s[p.air.lastIndexOf(true)];
  for (let i = 0; i < p.x.length; i++) {
    if (!p.air[i]) continue;
    // (from where it lifts off, and to where it touches down)
    const near = Math.min(p.s[i] - up, down - p.s[i]);
    // close in, a strip's own approach: the ground there is what a pilot lands over
    const margin = near < 250 ? -0.5 : near < 650 ? 12 : 40;
    worst = Math.min(worst, p.h[i] - heightAt(p.x[i], p.z[i]) - margin);
  }
  return worst;
}

const cache = new Map<string, Path | null>();
export function wayFor(kind: Kind, from: PlaceId, to: PlaceId): Path | null {
  const k = `${kind}:${from}>${to}`;
  if (!cache.has(k)) cache.set(k, kind === 'lorry' ? roadPath(from, to) : kind === 'boat' ? waterPath(from, to) : airPath(from, to));
  return cache.get(k)!;
}

/** Where a vehicle is `d` metres along a way. */
export function along(p: Path, d: number): { x: number; z: number; h: number; v: number; air: boolean } {
  const s = clamp(d, 0, p.length);
  let lo = 0;
  let hi = p.s.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (p.s[m] <= s) lo = m;
    else hi = m;
  }
  const k = p.s[hi] > p.s[lo] ? (s - p.s[lo]) / (p.s[hi] - p.s[lo]) : 0;
  return { x: lerp(p.x[lo], p.x[hi], k), z: lerp(p.z[lo], p.z[hi], k), h: lerp(p.h[lo], p.h[hi], k), v: lerp(p.v[lo], p.v[hi], k), air: p.air[lo] && p.air[hi] };
}

/** How long a vehicle stands at each end (s). */
export const DWELL: Record<Kind, number> = { lorry: 25, boat: 35, plane: 40 };
/** A vehicle on the ground or the water stops if yours is this near where it is about to be (m). */
export const GIVE_WAY = 11;

/** Where one vehicle has got to. */
export interface Going {
  d: number;
  dir: 1 | -1;
  wait: number;
  /** Which way it faces (drawn): it comes round to a new heading rather than snap to it. */
  yaw?: number;
}

/** A first place for a vehicle, spread along its way so the country is not all setting out at once. */
export function startOf(key: string, p: Path): Going {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const u = ((h >>> 0) % 10007) / 10007;
  return { d: (u * 2 % 1) * p.length, dir: u < 0.5 ? 1 : -1, wait: 0 };
}

/**
 * On by `dt` seconds: along the way at its speed, a stand at each end, and
 * home to wait while it is not running. Held where it is while `blocked`.
 */
export function step(g: Going, p: Path, dt: number, kind: Kind, running: boolean, blocked: (d: number, dir: 1 | -1) => boolean): void {
  if (g.wait > 0) {
    g.wait -= dt;
    // it does not set out (for an aeroplane, does not taxi out) while it is not running or something is in its way
    if (g.wait <= 0 && ((!running && g.d <= 0) || blocked(g.d, g.dir))) g.wait = 1;
    return;
  }
  if (!running && g.d <= 0) {
    g.wait = 1;
    return;
  }
  const here = along(p, g.d);
  // a lorry or a boat stops short; an aeroplane already in the air cannot
  if (!here.air && blocked(g.d, g.dir)) return;
  // (a little faster than the point's own speed lets a vehicle get away from a stand)
  g.d += g.dir * Math.max(1, here.v) * dt;
  if (g.d >= p.length || g.d <= 0) {
    g.d = clamp(g.d, 0, p.length);
    // back empty; and home, if it is not running, to wait there
    g.dir = g.d >= p.length ? -1 : 1;
    g.wait = DWELL[kind];
  }
}

// ---- how they are drawn ----------------------------------------------------------------------------------------------

/** The outfit's own cream and red; the country's lorries and boats in working colours, none of them the outfit's. */
const OURS = { body: 0xefe6cf, band: 0xb9371f };
const COUNTRY: readonly { body: number; band: number }[] = [
  { body: 0x4f5e45, band: 0x2f3a2a },
  { body: 0x45566a, band: 0x2a3644 },
  { body: 0x76593c, band: 0x4a3624 },
  { body: 0x7d7b70, band: 0x4c4a43 },
  { body: 0x5b4652, band: 0x3a2c34 },
];

/** Paint: 0 its own colour, 1 the body (tinted), 2 the band, 3 the load (there only going out). */
function painted(g: THREE.BufferGeometry, hex: number, kind: 0 | 1 | 2 | 3): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  geo.deleteAttribute('uv');
  const n = geo.getAttribute('position').count;
  const c = new THREE.Color(hex);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('paint', new THREE.BufferAttribute(new Float32Array(n).fill(kind), 1));
  return geo;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, kind: 0 | 1 | 2 | 3 = 0): THREE.BufferGeometry =>
  painted(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex, kind);

/**
 * A vehicle drawn as the outfit's own is: the same model, in one piece, its cream painted as the body and its red as
 * the band, so a run of yours looks like your own and a country one like the same make in other colours. `load` is
 * the sheeted freight on it going out; `lift` raises the model to where the way's height puts it (the aeroplane's
 * wheels, the scow's keel).
 */
function modelOf(root: THREE.Object3D, load: { w: number; h: number; d: number; x: number; y: number; z: number } | null, lift: number, span: number): { geo: THREE.BufferGeometry; load: THREE.Vector3; span: number } {
  root.updateWorldMatrix(true, true);
  const toRoot = root.matrixWorld.clone().invert();
  const cream = new THREE.Color(OURS.body);
  const red = new THREE.Color(OURS.band);
  const near = (r: number, g: number, b: number, c: THREE.Color): boolean => Math.abs(r - c.r) + Math.abs(g - c.g) + Math.abs(b - c.b) < 0.02;
  const parts: THREE.BufferGeometry[] = [];
  root.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshLambertMaterial) || o.material.transparent) return;
    const g = flatten(o, toRoot);
    const col = g.getAttribute('color');
    const paint = new Float32Array(col.count);
    for (let i = 0; i < col.count; i++) {
      const [r, gg, b] = [col.getX(i), col.getY(i), col.getZ(i)];
      // the body is tinted from white; the band is painted outright
      if (near(r, gg, b, cream)) {
        paint[i] = 1;
        col.setXYZ(i, 1, 1, 1);
      } else if (near(r, gg, b, red)) paint[i] = 2;
    }
    g.setAttribute('paint', new THREE.BufferAttribute(paint, 1));
    parts.push(g);
  });
  if (load) parts.push(box(load.w, load.h, load.d, load.x, load.y, load.z, 0x6f6a4c, 3));
  const geo = mergeGeometries(parts, false)!;
  geo.translate(0, lift, 0);
  return { geo, load: new THREE.Vector3(load?.x ?? 0, (load?.y ?? 0) + lift, load?.z ?? 0), span };
}

const lorryModel = (): ReturnType<typeof modelOf> => modelOf(new TruckMesh().group, { w: 2.3, h: 1.05, d: 4.7, x: 0, y: TRUCK_DECK, z: 1.25 }, 0, 7.6);
const boatModel = (): ReturnType<typeof modelOf> => modelOf(new ScowMesh().group, { w: 3.5, h: 0.95, d: 5.6, x: 0, y: 0.95, z: -1.1 }, -SCOW.draught, 11);
function planeModel(): ReturnType<typeof modelOf> {
  const h = new HeronMesh();
  // (its propeller is a blur in the air: drawn, it would stand still)
  (h as unknown as { prop: THREE.Object3D }).prop.visible = false;
  return modelOf(h.group, null, GEAR, 11);
}

/** How fast a vehicle on the ground or the water comes round (rad/s). */
const TURN = 0.9;
/** Up to this many of a kind at once. */
const CAP = 40;
/** Drawn out to this far from the eye (m). */
const SEEN: Record<Kind, number> = { lorry: 1500, boat: 1800, plane: 3200 };

interface Fleet {
  mesh: THREE.InstancedMesh;
  body: THREE.InstancedBufferAttribute;
  band: THREE.InstancedBufferAttribute;
  load: THREE.InstancedBufferAttribute;
  span: number;
}

function fleet(kind: Kind): Fleet {
  const { geo, load, span } = kind === 'lorry' ? lorryModel() : kind === 'boat' ? boatModel() : planeModel();
  const body = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
  const band = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
  const loaded = new THREE.InstancedBufferAttribute(new Float32Array(CAP), 1);
  for (const a of [body, band, loaded]) a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aBody', body);
  geo.setAttribute('aBand', band);
  geo.setAttribute('aLoad', loaded);
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const v = (x: number): string => x.toFixed(2);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float paint;\nattribute vec3 aBody;\nattribute vec3 aBand;\nattribute float aLoad;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nif (paint > 2.5) transformed = mix(vec3(${v(load.x)}, ${v(load.y)}, ${v(load.z)}), transformed, aLoad);`)
      .replace('#include <color_vertex>', '#include <color_vertex>\nif (paint > 0.5 && paint < 1.5) vColor.rgb *= aBody;\nelse if (paint > 1.5 && paint < 2.5) vColor.rgb = aBand;');
  };
  m.customProgramCacheKey = () => `traffic-${kind}`;
  const mesh = new THREE.InstancedMesh(geo, m, CAP);
  mesh.name = `traffic: ${kind}`;
  mesh.count = 0;
  mesh.visible = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.boundingSphere = new THREE.Sphere();
  return { mesh, body, band, load: loaded, span };
}

export interface TrafficView {
  /** Your own vehicle, to give way to; null when there is nothing to give way to. */
  you: { x: number; z: number } | null;
  eye: THREE.Vector3;
  level: number;
  t: number;
}

export class Traffic {
  readonly group = new THREE.Group();
  private readonly fleets: Record<Kind, Fleet> = { lorry: fleet('lorry'), boat: fleet('boat'), plane: fleet('plane') };
  private lanes: Lane[] = [];
  private readonly going = new Map<string, Going>();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly c = new THREE.Color();
  private readonly pos = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);

  constructor() {
    this.group.name = 'traffic';
    for (const f of Object.values(this.fleets)) this.group.add(f.mesh);
  }

  /** What is on the move now. A vehicle already going keeps its place. */
  setLanes(lanes: Lane[]): void {
    this.lanes = lanes.filter((l) => wayFor(l.kind, l.from, l.to));
    const keep = new Set(this.lanes.map((l) => l.key));
    for (const k of [...this.going.keys()]) if (!keep.has(k)) this.going.delete(k);
  }

  /** How many are drawn, by kind (for the tests and the perf overlay). */
  get shown(): Record<Kind, number> {
    return { lorry: this.fleets.lorry.mesh.count, boat: this.fleets.boat.mesh.count, plane: this.fleets.plane.mesh.count };
  }

  update(dt: number, view: TrafficView): void {
    const counts: Record<Kind, number> = { lorry: 0, boat: 0, plane: 0 };
    const lo: Record<Kind, THREE.Vector3> = { lorry: new THREE.Vector3(Infinity, Infinity, Infinity), boat: new THREE.Vector3(Infinity, Infinity, Infinity), plane: new THREE.Vector3(Infinity, Infinity, Infinity) };
    const hi: Record<Kind, THREE.Vector3> = { lorry: new THREE.Vector3(-Infinity, -Infinity, -Infinity), boat: new THREE.Vector3(-Infinity, -Infinity, -Infinity), plane: new THREE.Vector3(-Infinity, -Infinity, -Infinity) };
    for (const lane of this.lanes) {
      const p = wayFor(lane.kind, lane.from, lane.to)!;
      let g = this.going.get(lane.key);
      if (!g) {
        g = startOf(lane.key, p);
        this.going.set(lane.key, g);
      }
      const you = view.you;
      const blocked = (d: number, dir: 1 | -1): boolean => {
        if (!you) return false;
        if (lane.kind === 'plane') {
          // an aeroplane waits in its shed while you are on either strip
          for (const id of [lane.from, lane.to]) {
            const s = PLACE_BY_ID[id].strip;
            if (s && onStrip(s, you.x, you.z, 25)) return true;
          }
          return false;
        }
        for (const ahead of [0, 6, 12, 18]) {
          const q = along(p, d + dir * ahead);
          if (Math.hypot(q.x - you.x, q.z - you.z) < GIVE_WAY) return true;
        }
        return false;
      };
      // heading and slope from a little behind to a little ahead, the way it is going; on the ground or the water it
      // comes round to a new heading at a turning pace, and turns before it sets off
      const ahead = (): number => {
        const b = along(p, g.d - g.dir * 4);
        const a = along(p, g.d + g.dir * 4);
        return Math.atan2(-(a.x - b.x), -(a.z - b.z));
      };
      let want = ahead();
      if (g.yaw === undefined) g.yaw = want;
      let turn = Math.atan2(Math.sin(want - g.yaw), Math.cos(want - g.yaw));
      const aloft = along(p, g.d).air;
      if (aloft || Math.abs(turn) < 0.35 || g.wait > 0) step(g, p, dt, lane.kind, lane.running, blocked);
      want = ahead();
      turn = Math.atan2(Math.sin(want - g.yaw), Math.cos(want - g.yaw));
      g.yaw = aloft ? want : g.yaw + clamp(turn, -TURN * dt, TURN * dt);
      const f = this.fleets[lane.kind];
      const i = counts[lane.kind];
      const here = along(p, g.d);
      if (i >= CAP || Math.hypot(here.x - view.eye.x, here.z - view.eye.z) > SEEN[lane.kind]) continue;
      const back = along(p, g.d - g.dir * 4);
      const fore = along(p, g.d + g.dir * 4);
      const fx = fore.x - back.x;
      const fz = fore.z - back.z;
      const flat = Math.hypot(fx, fz) || 1;
      const yaw = g.yaw;
      let pitch = Math.atan2(fore.h - back.h, flat);
      let roll = 0;
      let x = here.x;
      let z = here.z;
      let y = here.h;
      if (lane.kind === 'lorry') {
        // it keeps to the left of the road
        x += -Math.cos(yaw) * 1.8;
        z += Math.sin(yaw) * 1.8;
        y += 0.02;
      } else if (lane.kind === 'boat') {
        y = view.level + Math.sin(view.t * 0.8 + i) * 0.05;
        pitch = Math.sin(view.t * 0.6 + i * 1.7) * 0.015;
        roll = Math.sin(view.t * 0.5 + i) * 0.02;
      } else if (!here.air) {
        // on its wheels it sits tail down, as yours does
        pitch += 0.15;
      } else {
        // banked into its turns
        const far = along(p, g.d + g.dir * 30);
        const near = along(p, g.d - g.dir * 30);
        const turn = Math.atan2(-(far.x - here.x), -(far.z - here.z)) - Math.atan2(-(here.x - near.x), -(here.z - near.z));
        roll = clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) * 1.4, -0.45, 0.45);
      }
      this.e.set(pitch, yaw, roll);
      this.q.setFromEuler(this.e);
      this.pos.set(x, y, z);
      f.mesh.setMatrixAt(i, this.m.compose(this.pos, this.q, this.one));
      const paint = lane.ours ? OURS : COUNTRY[hashOf(lane.key) % COUNTRY.length];
      this.c.setHex(paint.body);
      f.body.setXYZ(i, this.c.r, this.c.g, this.c.b);
      this.c.setHex(paint.band);
      f.band.setXYZ(i, this.c.r, this.c.g, this.c.b);
      // loaded going out, empty coming back
      f.load.setX(i, g.dir === 1 && lane.running ? 1 : 0);
      lo[lane.kind].min(this.pos);
      hi[lane.kind].max(this.pos);
      counts[lane.kind] = i + 1;
    }
    for (const k of Object.keys(this.fleets) as Kind[]) {
      const f = this.fleets[k];
      f.mesh.count = counts[k];
      f.mesh.visible = counts[k] > 0;
      if (!counts[k]) continue;
      f.mesh.instanceMatrix.needsUpdate = true;
      f.body.needsUpdate = f.band.needsUpdate = f.load.needsUpdate = true;
      // one sphere round every one of them drawn this frame
      const s = f.mesh.boundingSphere!;
      s.center.copy(lo[k]).add(hi[k]).multiplyScalar(0.5);
      s.radius = lo[k].distanceTo(hi[k]) / 2 + f.span;
    }
  }
}

function hashOf(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h;
}
