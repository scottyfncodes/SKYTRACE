/**
 * How a place looks while it works. Every place shows how well it is kept,
 * and the only thing that decides it is its stock: a place that is stocked
 * looks exactly as it always has, a place running short looks tired, a place
 * that has run out has stopped. Between the three it is graduated, and it
 * changes slowly enough to watch: the lamp at Skerry Light comes back up
 * over a few seconds when the oil is landed.
 *
 * Its vigour, 0..1, says how much: 1 only for a place the chart calls
 * stocked (or one the outfit cannot reach yet, which the chart does not
 * judge), 0 only for one it calls out, and a short place in between by how
 * many days it has left. Each thing that shows it reads the same number:
 * the smelter's smoke and its furnace, the cranes on the quay, the light's
 * beam, the generator at the mine and the lit windows in every place.
 *
 * The lit windows are one instanced mesh for the whole country, and the
 * cranes' jibs another: two draw calls between them.
 */
import * as THREE from 'three';
import { clamp, lerp } from '../core/math';
import { NEEDS, SHORT, isThriving, supplyOf, type Thriving } from '../freight/stock';
import { PLACES, type PlaceId } from './worldData';

/** The lowest and highest a short place shows: well clear of both stocked and out, so each state reads as itself. */
export const SHORT_LOW = 0.3;
export const SHORT_HIGH = 0.7;

/** How much a place is working, 0 (stopped) .. 1 (as it always was), from its days of stock. */
export function vigourOf(days: number, open = true): number {
  if (!open) return 1;
  const s = supplyOf(days);
  if (s === 'stocked') return 1;
  if (s === 'out') return 0;
  return lerp(SHORT_LOW, SHORT_HIGH, clamp((days - 0.5) / (SHORT - 0.5), 0, 1));
}

/** A thriving place is a little more than working: busier on the quay, more of its windows lit. */
export const THRIVING = 1.2;

/** Every place's vigour today. Home and the places that need nothing are always working. */
export function vigours(stock: Readonly<Record<PlaceId, number>>, open: ReadonlySet<PlaceId>, thriving?: Thriving): Record<PlaceId, number> {
  const out = {} as Record<PlaceId, number>;
  for (const p of PLACES) {
    const v = NEEDS[p.id] ? vigourOf(stock[p.id] ?? SHORT, open.has(p.id)) : 1;
    out[p.id] = v === 1 && open.has(p.id) && isThriving(thriving, p.id) ? THRIVING : v;
  }
  return out;
}

/** Seconds for what shows to get most of the way to what is so, as a place runs down. */
export const EASE = 1.4;
/** And as it comes back: slower, so a place brought back to work is watched coming up (the lamp catching, the windows coming on one by one). */
export const EASE_UP = 2.6;

/** What shows, a step `dt` closer to what is so: smooth, never past it, and there in a few seconds. */
export function easeTo(shown: number, target: number, dt: number): number {
  const next = shown + (target - shown) * (1 - Math.exp(-Math.max(dt, 0) / (target > shown ? EASE_UP : EASE)));
  return Math.abs(next - target) < 1e-3 ? target : next;
}

/** The share of windows lit after dark: most of a working place, fewer as it runs down, and a few even when it has stopped (people still live there). */
export const litShare = (v: number): number => 0.25 + 0.5 * clamp(v, 0, 1) + 0.75 * clamp(v - 1, 0, THRIVING - 1);

/** The share of a working chimney's smoke that still rises: thinner as it runs down, none once the fire is out. */
export const smokeShare = (v: number): number => (v <= 0 ? 0 : 0.25 + 0.75 * clamp(v, 0, 1));

/** How fast a crane slews, as a share of a working one's: slow when short, parked when there is no cargo to load. */
export const slewShare = (v: number): number => (v <= 0 ? 0 : 0.2 + 0.8 * clamp(v, 0, THRIVING));

/** How hot the smelter's furnace mouth glows, as a share of a working one's. */
export const furnaceShare = (v: number): number => clamp(v, 0, 1);
/** Redwater on full blast (its work done): the plume this much bigger and the furnace mouth this much hotter. */
export const BLAST = 1.8;
/** How much of the full blast shows: all of it while the furnace is stocked, going as it runs short, none when out or not built. */
export const blastOf = (v: number, built: boolean): number => (built ? 1 + (BLAST - 1) * clamp((v - 0.7) / 0.3, 0, 1) : 1);

/**
 * The light. A working light burns day and night: the lantern glows warm, and its beam sweeps the water
 * (faint by day, plain at night). Short of oil it burns low and unsteady; out of it, the lantern is dark
 * glass and there is no beam at all.
 */
export const BEAM_DAY = 0.1;
export const BEAM_NIGHT = 0.42;
/** How brightly the lamp burns, 0 (dark) .. 1: as much as it has oil for, and a lamp short of oil gutters, dipping and recovering, the deeper the lower it is. */
export function lanternOf(v: number, t: number): number {
  const vv = clamp(v, 0, 1);
  if (vv <= 0) return 0;
  return vv * (1 - (1 - vv) * 0.55 * (0.5 + 0.5 * Math.sin(t * 5.3) * Math.sin(t * 1.7 + 1)));
}
export function beamOf(v: number, night: number, t: number): number {
  return lerp(BEAM_DAY, BEAM_NIGHT, clamp((night - 0.15) / 0.5, 0, 1)) * lanternOf(v, t);
}
/** The lantern's glass: lit warm, or dark. */
export const LAMP_LIT = 0xffe9b0;
export const LAMP_DARK = 0x3a4448;

// ---------------- windows ----------------

/** A window: where it is, which way it looks (the turn about the vertical that takes a pane looking along +z to look out), and the place whose house it is in. */
export interface Window {
  x: number;
  y: number;
  z: number;
  yaw: number;
  place: PlaceId | null;
  /** Its turn to go dark as the place runs down: the window lit only when the place's lit share is over it. */
  rank: number;
}

/** A house belongs to the place it stands in: the nearest within this (m), or to nobody (always lived in). */
export const HOUSE_REACH = 420;

export function placeOfHouse(x: number, z: number): PlaceId | null {
  let best: PlaceId | null = null;
  let d = HOUSE_REACH;
  for (const p of PLACES) {
    const e = Math.hypot(p.x - x, p.z - z);
    if (e < d) {
      d = e;
      best = p.id;
    }
  }
  return best;
}

/** A small hash: the same house always has the same windows lit. */
const rankAt = (x: number, z: number, k: number): number => {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * The windows of a house `w` long (its own x) by `d` deep, walls `h` high from `y`, standing at (x, z) turned by
 * `ry` (its own x runs along (cos, -sin) on the ground, its own z along (sin, cos)): a row along each long wall.
 */
export function windowsOf(x: number, y: number, z: number, ry: number, w: number, d: number, h: number): Window[] {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const n = Math.max(1, Math.min(4, Math.floor(w / 3.4)));
  const place = placeOfHouse(x, z);
  const out: Window[] = [];
  const wy = y + Math.min(h * 0.55, 2.4);
  for (const side of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const lx = (i - (n - 1) / 2) * (w / (n + 0.4));
      const lz = side * (d / 2 + 0.06);
      // a window in the house's +z wall looks out along its +z; one in the other wall, the other way
      out.push({ x: x + lx * c + lz * s, y: wy, z: z - lx * s + lz * c, yaw: ry + (side > 0 ? 0 : Math.PI), place, rank: rankAt(x, z, i + side * 7) });
    }
  }
  return out;
}

const all: Window[] = [];
/** File windows to be lit. */
export function addWindows(list: readonly Window[]): void {
  all.push(...list);
}
export const windows = (): readonly Window[] => all;
/** Forget them all (for tests, and before the world is built again). */
export function clearWindows(): void {
  all.length = 0;
}

/** Houses built from props' `house()` carry their size: read the windows off them, wherever they were put. */
export function windowsIn(root: THREE.Object3D): Window[] {
  root.updateWorldMatrix(true, true);
  const out: Window[] = [];
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const e = new THREE.Euler();
  root.traverse((o) => {
    const hs = o.userData.house as { w: number; d: number; h: number } | undefined;
    if (!hs) return;
    o.matrixWorld.decompose(p, q, sc);
    e.setFromQuaternion(q, 'YXZ');
    out.push(...windowsOf(p.x, p.y, p.z, e.y, hs.w, hs.d, hs.h));
  });
  return out;
}

const PANE = new THREE.Color(0x2c3236);
const GLOW = new THREE.Color(0xffc978);

/** Is this window lit, at this vigour of its place? */
export const isLit = (w: Pick<Window, 'rank'>, v: number): boolean => w.rank < litShare(v);

export interface WindowView {
  mesh: THREE.InstancedMesh;
  /** Light them for the hour and for how each place is doing. */
  update(vig: Readonly<Record<PlaceId, number>>, night: number): void;
}

/** Every filed window as one mesh: a dark pane by day, and after dark the lit ones glow. */
export function buildWindows(list: readonly Window[] = all): WindowView {
  const geo = new THREE.PlaneGeometry(1.1, 1.3);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }), Math.max(1, list.length));
  mesh.name = 'windows';
  mesh.count = list.length;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  list.forEach((w, i) => {
    // a plane looks along +z, and is seen from the front only
    q.setFromAxisAngle(up, w.yaw);
    m.compose(new THREE.Vector3(w.x, w.y, w.z), q, one);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, PANE);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  const col = new THREE.Color();
  const shown = new Map<PlaceId, number>();
  let lastGlow = -1;
  return {
    mesh,
    update(vig, night) {
      const glow = clamp((night - 0.1) / 0.5, 0, 1);
      // most frames nothing has changed: only paint when the hour or a place has
      let changed = Math.abs(glow - lastGlow) > 0.01;
      for (const p of PLACES) {
        const v = vig[p.id] ?? 1;
        if (Math.abs((shown.get(p.id) ?? -1) - v) > 0.004) {
          shown.set(p.id, v);
          changed = true;
        }
      }
      if (!changed) return;
      lastGlow = glow;
      list.forEach((w, i) => {
        const lit = isLit(w, w.place ? vig[w.place] ?? 1 : 1);
        col.copy(PANE).lerp(GLOW, lit ? glow : 0);
        mesh.setColorAt(i, col);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}
