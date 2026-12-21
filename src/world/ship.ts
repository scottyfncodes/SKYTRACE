/**
 * The ship at Port Varrow: the work the coast loads. She lies alongside the quay, riding light with her red
 * boot-topping showing, and settles a little with each of her four cargoes, which stand on her deck where
 * they were stowed. When the fourth is aboard she casts off and steams down the estuary for the sea, and the
 * next ship is at the quay in the morning. Two draw calls: her hull and everything fixed to it, and her cargo.
 * She is something to look at, not to run into: the scow's way in to the beach passes well outside her.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, lerp, smoothstep } from '../core/math';
import { WORK_BY_ID, type Works } from '../freight/works';
import { RIVER_LENGTH, riverAt, riverPoint } from './river';
import { PLACE_BY_ID } from './worldData';

/** Her length and beam (m). */
export const SHIP_LENGTH = 46;
export const SHIP_BEAM = 9;
/** How high her deck stands above the water riding light, and fully laden (m). */
export const FREEBOARD_LIGHT = 3.6;
export const FREEBOARD_LADEN = 2.1;
/** Her hull, from keel to deck (m). */
const DEPTH = 5.4;
/** The red boot-topping, from a little under her light waterline to her laden one: what the cargo puts under water (m, from her light waterline). */
export const BOOT = { low: -0.4, high: FREEBOARD_LIGHT - FREEBOARD_LADEN } as const;
/** Her rail, and the hatch coamings the cargo stands on (m). */
const RAIL = 0.5;
const HATCH = 0.6;
/** Where along her each of her four cargoes stands, from the bow (m). */
const DECK_X = [18, 11.5, 4, -4];
/** Steaming out: how fast she gets up to speed, how fast she goes, and how far she goes before she is gone (m/s, m). */
const SPEED = 5;
const GETTING_AWAY = 25;
export const OUT_OF_SIGHT = 1300;
/** How far down the estuary she follows the channel before she bears away for the open sea (m), and where she makes for. */
const CLEAR_OF_MOUTH = 560;
const OFFSHORE = { x: 3850, z: 2560 } as const;

/** The four cargoes, in the order they stand on her deck from the bow, and what each looks like stowed. */
export const STOWED: readonly { name: string; color: number; size: [number, number, number] }[] = [
  { name: 'Copper for the ship', color: 0xb5683a, size: [6, 1.3, 5.6] },
  { name: 'Harvest grain for the ship', color: 0xcdb27a, size: [6.4, 2, 6] },
  { name: 'The whole wool clip', color: 0xe6dfcd, size: [6.4, 2.4, 6.2] },
  { name: 'A summer of kelp ash', color: 0x6b6457, size: [5.6, 1.8, 5.6] },
];

/** Which of her cargoes are aboard the ship loading now. */
export function aboard(works: Works | undefined): boolean[] {
  const have = works?.ship?.have ?? {};
  return STOWED.map((s) => (have[s.name] ?? 0) >= (WORK_BY_ID.ship.needs[s.name] ?? 1));
}

/** How high her deck stands above the water with so many of her four cargoes aboard. */
export const freeboardOf = (n: number): number => lerp(FREEBOARD_LIGHT, FREEBOARD_LADEN, clamp(n / STOWED.length, 0, 1));

/** Where she lies: alongside the quay's sea face, bow down the estuary. */
export function berth(): { x: number; z: number; yaw: number; tx: number; tz: number } {
  const l = PLACE_BY_ID.port.landing!;
  const bx = -l.uz;
  const bz = l.ux;
  // the quay's middle, and its face to the water (the landing's own line runs up the beach: the water is behind it)
  const qx = l.x + bx * 62 + l.ux * 2;
  const qz = l.z + bz * 62 + l.uz * 2;
  const off = 8 + SHIP_BEAM / 2 + 0.6;
  const x = qx + bx * 2 - l.ux * off;
  const z = qz + bz * 2 - l.uz * off;
  // down the estuary is the way the river runs here
  const r = riverAt(x, z, 200)!;
  const down = riverPoint(Math.min(RIVER_LENGTH, r.s + 10));
  const here = riverPoint(r.s);
  const sign = Math.sign((down.x - here.x) * bx + (down.z - here.z) * bz) || 1;
  const tx = bx * sign;
  const tz = bz * sign;
  return { x, z, yaw: Math.atan2(-tz, tx), tx, tz };
}

/** Her way out: off the quay into the deep water, then down the middle of the estuary to the sea. A point every 10 m or so. */
export function wayOut(): { x: number; z: number }[] {
  const b = berth();
  const pts: { x: number; z: number }[] = [{ x: b.x, z: b.z }];
  const s0 = riverAt(b.x, b.z, 200)!.s;
  // down the estuary past the harbour light, then away east into open water, clear of the islands off the mouth
  for (let s = s0 + 60; s <= Math.min(RIVER_LENGTH, s0 + CLEAR_OF_MOUTH); s += 10) pts.push(riverPoint(s));
  const a = pts[pts.length - 1];
  const n = Math.ceil(Math.hypot(OFFSHORE.x - a.x, OFFSHORE.z - a.z) / 10);
  for (let k = 1; k <= n; k++) pts.push({ x: lerp(a.x, OFFSHORE.x, k / n), z: lerp(a.z, OFFSHORE.z, k / n) });
  return pts;
}

/** How far she has gone this many seconds after casting off (m): she gathers way over her first few lengths. */
export function sailedFor(sec: number): number {
  const gather = (2 * GETTING_AWAY) / SPEED;
  if (sec <= 0) return 0;
  return sec < gather ? (0.5 * SPEED * sec * sec) / gather : GETTING_AWAY + SPEED * (sec - gather);
}

/** The ship as the world shows her: loading at the quay with what is aboard, steaming out, or gone. */
export type ShipShows = { at: 'quay'; aboard: readonly boolean[] } | { at: 'sailing'; seconds: number } | { at: 'gone' };

export interface Ship {
  group: THREE.Group;
  update(t: number, level: number, shows: ShipShows): void;
}

const MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true });

function coloured(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  geo.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const n = geo.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/** Her plan: a fine bow, parallel sides, a round stern. x is along her (bow +), the second coordinate across her. */
function plan(inset = 0): THREE.Shape {
  const L = SHIP_LENGTH / 2 - inset;
  const B = SHIP_BEAM / 2 - inset;
  const s = new THREE.Shape();
  s.moveTo(-L + B * 0.7, -B);
  s.lineTo(L - 12, -B);
  s.quadraticCurveTo(L - 3, -B, L, 0);
  s.quadraticCurveTo(L - 3, B, L - 12, B);
  s.lineTo(-L + B * 0.7, B);
  s.quadraticCurveTo(-L, B, -L, 0);
  s.quadraticCurveTo(-L, -B, -L + B * 0.7, -B);
  return s;
}

/** A slab of her plan from `low` to `high` (m, from her waterline riding at nothing). */
function slab(low: number, high: number, hex: number, inset = 0): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(plan(inset), { depth: high - low, bevelEnabled: false, curveSegments: 6 });
  // the shape's plane is turned to lie flat, extruded upward
  g.rotateX(-Math.PI / 2).translate(0, low, 0);
  return coloured(g, hex);
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number): THREE.BufferGeometry {
  return coloured(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex);
}
function post(r: number, h: number, x: number, y: number, z: number, hex: number, seg = 8): THREE.BufferGeometry {
  return coloured(new THREE.CylinderGeometry(r, r, h, seg).translate(x, y + h / 2, z), hex);
}

/** Her hull, house, funnel, masts and hatches, in her own frame: y = 0 is her deck's height above the keel less `DEPTH`. */
export function hullGeometry(): THREE.BufferGeometry {
  const keel = -DEPTH + FREEBOARD_LIGHT;
  const deck = FREEBOARD_LIGHT;
  const parts = [
    slab(keel, BOOT.low, 0x3a3430),
    slab(BOOT.low, BOOT.high, 0xb0301b),
    slab(BOOT.high, deck - RAIL, 0x24292c),
    // her rail along the sheer, and her planked deck inside it
    slab(deck - RAIL, deck, 0x8f7d62),
    // the bridge house aft, and the funnel behind the wheelhouse in red with a black top: all of it under the cranes' hooks
    box(8, 2.6, 7, -14, deck, 0, 0xe8e1cf),
    box(4, 1.8, 5, -11.5, deck + 2.6, 0, 0xe8e1cf),
    box(4.4, 0.25, 5.4, -11.5, deck + 4.4, 0, 0x24292c),
    post(1.15, 2.9, -16, deck + 2.6, 0, 0xb0301b, 12),
    post(1.2, 0.6, -16, deck + 5.5, 0, 0x1e2428, 12),
    // the hatches the cargo stands on, and a mast between each pair
    ...DECK_X.map((x) => box(5, HATCH, 5.6, x, deck, 0, 0x4a4540)),
    post(0.2, 5.4, 0, deck, 0, 0x8a5a2e),
    post(0.2, 5.4, 15, deck, 0, 0x8a5a2e),
  ];
  // the shapes lie with their length along x and their breadth along z: x is forward, as the ship's frame has it
  return mergeGeometries(parts, false)!;
}

export function buildShip(): Ship {
  const group = new THREE.Group();
  group.name = 'ship';
  const b = berth();
  const way = wayOut();
  const along: number[] = [0];
  for (let i = 1; i < way.length; i++) along.push(along[i - 1] + Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z));

  const hull = new THREE.Mesh(hullGeometry(), MATERIAL);
  hull.name = 'hull';
  const cargoGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  cargoGeo.deleteAttribute('uv');
  const cargo = new THREE.InstancedMesh(cargoGeo, MATERIAL, STOWED.length);
  cargo.name = 'deck cargo';
  // (one white per instance: the instance colour is the cargo's)
  cargoGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cargoGeo.getAttribute('position').count * 3).fill(1), 3));
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  const Q = new THREE.Quaternion();
  const stow = (i: number, on: boolean): void => {
    cargo.setMatrixAt(i, on ? m.compose(new THREE.Vector3(DECK_X[i], FREEBOARD_LIGHT + HATCH, 0), Q, new THREE.Vector3(...STOWED[i].size)) : m.makeScale(0, 0, 0));
  };
  STOWED.forEach((s, i) => {
    stow(i, true);
    cargo.setColorAt(i, c.setHex(s.color));
  });
  const ship = new THREE.Group();
  ship.add(hull, cargo);
  group.add(ship);
  // whatever is aboard, her cargo is somewhere on her deck: one sphere round the deck does for all of it, wherever she goes
  cargo.boundingSphere = new THREE.Sphere(new THREE.Vector3(7, FREEBOARD_LIGHT + 2, 0), 17);

  /** Where along her way out she is after `d` metres, and which way she heads. */
  const pose = (d: number): { x: number; z: number; yaw: number } => {
    if (d <= 0) return { x: b.x, z: b.z, yaw: b.yaw };
    let i = 1;
    while (i < along.length - 1 && along[i] < d) i++;
    const k = clamp((d - along[i - 1]) / (along[i] - along[i - 1]), 0, 1);
    const x = lerp(way[i - 1].x, way[i].x, k);
    const z = lerp(way[i - 1].z, way[i].z, k);
    // she looks a little ahead of where she is, and comes round from the quay's line gradually
    const j = Math.min(along.length - 1, i + 3);
    const ahead = Math.atan2(-(way[j].z - z), way[j].x - x);
    let turn = ahead - b.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    return { x, z, yaw: b.yaw + turn * smoothstep(0, 80, d) };
  };

  return {
    group,
    update(t, level, shows) {
      group.visible = shows.at !== 'gone';
      if (shows.at === 'gone') return;
      let n = STOWED.length;
      let p = pose(0);
      if (shows.at === 'quay') {
        n = 0;
        shows.aboard.forEach((on, i) => {
          stow(i, on);
          if (on) n++;
        });
      } else {
        const d = sailedFor(shows.seconds);
        group.visible = d < OUT_OF_SIGHT;
        p = pose(d);
        STOWED.forEach((_, i) => stow(i, true));
      }
      cargo.instanceMatrix.needsUpdate = true;
      // she rides as high as her cargo lets her, and moves a little on the water
      ship.position.set(p.x, level + freeboardOf(n) - FREEBOARD_LIGHT + Math.sin(t * 0.7) * 0.06, p.z);
      ship.rotation.set(Math.sin(t * 0.53) * 0.012, p.yaw, Math.sin(t * 0.41 + 1) * 0.02, 'YXZ');
    },
  };
}
