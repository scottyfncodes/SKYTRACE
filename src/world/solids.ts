/**
 * The buildings, as something to run into. Every place is built from boxes,
 * gables and cylinders; once built, the pieces that stand on the ground and
 * rise more than head height (walls, sheds, hangars, towers, chimneys) are
 * read off as footprints: a turned rectangle, or a circle for a round tower,
 * with the height of the highest thing standing on it (a roof, a chimney).
 * Fences, walls a truck could see over, posts, signs, poles, crates, paint
 * and anything held up in the air (a crane's jib, a conveyor) are left out,
 * so nothing stops a vehicle that the eye would let past. Read once when the
 * world is built, before the pieces are merged; looked up by position.
 */
import * as THREE from 'three';

export interface Solid {
  /** The middle of the footprint, and its half sizes along its own axes (m). */
  x: number;
  z: number;
  hx: number;
  hz: number;
  /** Its own x axis, as a direction on the ground. */
  c: number;
  s: number;
  /** A round one: `hx` is its radius. */
  round: boolean;
  /** The ground under it and the top of the highest thing on it (world heights, m). */
  base: number;
  top: number;
}

/** Lower than this above the ground, a truck sees over it (m). */
export const SOLID_HEIGHT = 2;
/** Thinner than this, it is a post or a pole, not a building (m). */
export const SOLID_THICK = 1.2;
/** Wider than this, it is ground work, not a building (m). */
const SOLID_WIDE = 60;
/** A piece whose foot is further than this off the ground is held up by something else (m). */
const FOOT = 1.2;

const corner = new THREE.Vector3();
const box = new THREE.Box3();
const rel = new THREE.Matrix4();
const inv = new THREE.Matrix4();

/** A built piece as a turned box: where it stands, how big along its own axes, and how low and high it reaches. */
export interface Piece {
  x: number;
  z: number;
  hx: number;
  hz: number;
  c: number;
  s: number;
  round: boolean;
  low: number;
  high: number;
  /** A heap or a mound: broad and low, it slopes up from the ground rather than standing on it. */
  mound?: boolean;
}

/** Is a frame upright (turned about the vertical only)? Gives its turn as a direction on the ground. */
function upright(m: THREE.Matrix4): { c: number; s: number; sx: number; sz: number } | null {
  const e = m.elements;
  const sx = Math.hypot(e[0], e[1], e[2]);
  const sz = Math.hypot(e[8], e[9], e[10]);
  if (sx < 1e-6 || sz < 1e-6 || Math.abs(e[1] / sx) > 0.05 || Math.abs(e[9] / sz) > 0.05) return null;
  return { c: e[0] / sx, s: -e[2] / sx, sx, sz };
}

/** A heap, a hill or a boulder: built as a cone broader than it is high, or a ball. Ground, not a building. */
const moundy = (g: THREE.BufferGeometry, w: number, h: number): boolean => g.type === 'SphereGeometry' || g.type === 'DodecahedronGeometry' || g.type === 'IcosahedronGeometry' || (g.type === 'ConeGeometry' && w > h);

/** A mesh as a piece, in the frame of `frame` (its own when it has no frame of its own to share). */
function pieceIn(m: THREE.Mesh, frame: THREE.Object3D): Piece | null {
  const g = m.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const bb = g.boundingBox!;
  if (bb.isEmpty()) return null;
  const turn = upright(frame.matrixWorld);
  if (!turn) return null;
  inv.copy(frame.matrixWorld).invert();
  rel.multiplyMatrices(inv, m.matrixWorld);
  box.copy(bb).applyMatrix4(rel);
  const world = box.clone().applyMatrix4(frame.matrixWorld);
  corner.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2).applyMatrix4(frame.matrixWorld);
  const hx = ((box.max.x - box.min.x) / 2) * turn.sx;
  const hz = ((box.max.z - box.min.z) / 2) * turn.sz;
  const round = frame === m && g.type === 'CylinderGeometry';
  return { x: corner.x, z: corner.z, hx: round ? Math.max(hx, hz) : hx, hz: round ? Math.max(hx, hz) : hz, c: turn.c, s: turn.s, round, low: world.min.y, high: world.max.y, mound: moundy(g, 2 * Math.max(hx, hz), world.max.y - world.min.y) };
}

/** Is a point on the ground inside a footprint, grown by `pad` metres? */
export function inside(f: Pick<Solid, 'x' | 'z' | 'hx' | 'hz' | 'c' | 's' | 'round'>, x: number, z: number, pad = 0): boolean {
  const dx = x - f.x;
  const dz = z - f.z;
  if (f.round) return Math.hypot(dx, dz) <= f.hx + pad;
  // into its own frame: x along (c, -s), z along (s, c)
  const u = dx * f.c - dz * f.s;
  const v = dx * f.s + dz * f.c;
  return Math.abs(u) <= f.hx + pad && Math.abs(v) <= f.hz + pad;
}

/**
 * One building from its pieces, all in one frame: its footprint is what of it
 * stands on the ground (walls, posts, a tower), and its height is the highest
 * thing over that footprint (a roof on posts, a chimney). Null: nothing here
 * a vehicle would be stopped by.
 */
export function solidOf(pieces: readonly Piece[], height: (x: number, z: number) => number): Solid | null {
  const standing = pieces.filter((p) => !p.mound && p.low <= height(p.x, p.z) + FOOT && p.high - p.low >= 1);
  if (!standing.length) return null;
  const { c, s } = standing[0];
  // the footprint: what stands, in the frame they share
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const p of standing) {
    const u = p.x * c - p.z * s;
    const v = p.x * s + p.z * c;
    u0 = Math.min(u0, u - p.hx);
    u1 = Math.max(u1, u + p.hx);
    v0 = Math.min(v0, v - p.hz);
    v1 = Math.max(v1, v + p.hz);
  }
  const um = (u0 + u1) / 2;
  const vm = (v0 + v1) / 2;
  const round = standing.length === 1 && standing[0].round;
  const f: Solid = { x: um * c + vm * s, z: -um * s + vm * c, hx: (u1 - u0) / 2, hz: (v1 - v0) / 2, c, s, round, base: 0, top: -Infinity };
  if (round) f.hz = f.hx;
  const thin = Math.min(f.hx, f.hz) * 2;
  const wide = Math.max(f.hx, f.hz) * 2;
  if (thin < SOLID_THICK || wide > SOLID_WIDE) return null;
  f.base = height(f.x, f.z);
  for (const p of pieces) if (!p.mound && inside(f, p.x, p.z, 0.5)) f.top = Math.max(f.top, p.high);
  return f.top - f.base >= SOLID_HEIGHT ? f : null;
}

/**
 * Buildings from loose pieces, each standing on its own (a wall, a tank, a
 * tower), raised by whatever is set on top of them (a roof, a lantern).
 */
export function solidsOf(pieces: readonly Piece[], height: (x: number, z: number) => number): Solid[] {
  const out: Solid[] = [];
  for (const p of pieces) {
    const f = solidOf([p], height);
    if (!f) continue;
    for (let more = true; more; ) {
      more = false;
      for (const q of pieces) if (!q.mound && q.high > f.top && q.low <= f.top + 0.5 && inside(f, q.x, q.z, 0.5)) (f.top = q.high), (more = true);
    }
    out.push(f);
  }
  return out;
}

/** Below this a group is one building; past it, a place made of several (m across). */
const ONE = 40;

/**
 * The solid things in a built place, read off its meshes before they are
 * merged: each group small enough to be one building is one, and a piece
 * standing on its own is one. `height`: the ground at a point.
 */
export function gatherSolids(root: THREE.Object3D, height: (x: number, z: number) => number): Solid[] {
  root.updateWorldMatrix(true, true);
  const out: Solid[] = [];
  const seen = (o: THREE.Object3D): boolean => {
    if (!o.visible) return false;
    if (o instanceof THREE.Mesh) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      return !(o instanceof THREE.InstancedMesh) && !mats.some((m) => m.transparent || !m.visible);
    }
    return true;
  };
  const meshes = (o: THREE.Object3D): THREE.Mesh[] => {
    const all: THREE.Mesh[] = [];
    const walk = (n: THREE.Object3D): void => {
      if (!seen(n)) return;
      if (n instanceof THREE.Mesh) all.push(n);
      n.children.forEach(walk);
    };
    walk(o);
    return all;
  };
  const visit = (o: THREE.Object3D): void => {
    if (!seen(o)) return;
    if (o instanceof THREE.Mesh) {
      const p = pieceIn(o, o);
      const f = p && solidOf([p], height);
      if (f) out.push(f);
      return;
    }
    if (o !== root && upright(o.matrixWorld)) {
      box.setFromObject(o);
      if (!box.isEmpty() && Math.max(box.max.x - box.min.x, box.max.z - box.min.z) <= ONE) {
        const pieces = meshes(o).map((m) => pieceIn(m, o)).filter((p): p is Piece => !!p);
        const f = solidOf(pieces, height);
        if (f) out.push(f);
        return;
      }
    }
    o.children.forEach(visit);
  };
  visit(root);
  return out;
}

/** The footprints, filed by square for the lookup. */
const CELL = 32;
/** The widest search the lookup answers: a footprint is filed this much beyond its edge. */
const FILE_PAD = 2;
/** How far a flatbed's bed reaches either side of its middle: a wall meets its corner, not only its nose. */
export const BODY = 1.1;
const filed = new Map<number, Solid[]>();
const all: Solid[] = [];
const key = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);

/** Put footprints where the lookup will find them. */
export function addSolids(list: readonly Solid[]): void {
  for (const f of list) {
    all.push(f);
    const r = (f.round ? f.hx : Math.hypot(f.hx, f.hz)) + FILE_PAD;
    for (let i = Math.floor((f.x - r) / CELL); i <= Math.floor((f.x + r) / CELL); i++)
      for (let j = Math.floor((f.z - r) / CELL); j <= Math.floor((f.z + r) / CELL); j++) {
        const k = key(i, j);
        const cell = filed.get(k);
        if (cell) cell.push(f);
        else filed.set(k, [f]);
      }
  }
}

/** Forget them all (for tests). */
export function clearSolids(): void {
  filed.clear();
  all.length = 0;
}

/** Every footprint known. */
export const solids = (): readonly Solid[] => all;

/** The building over a point, if there is one: the highest. */
export function solidAt(x: number, z: number, pad = 0): Solid | null {
  pad = Math.min(pad, FILE_PAD);
  let best: Solid | null = null;
  const cell = filed.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (!cell) return null;
  for (const f of cell) if ((!best || f.top > best.top) && inside(f, x, z, pad)) best = f;
  return best;
}

/** How high a building stands over the ground at a point, or within `pad` of it (0: none there). What a vehicle runs into. */
export function solidTop(x: number, z: number, ground: number, pad = 0): number {
  const f = solidAt(x, z, pad);
  return f ? Math.max(0, f.top - ground) : 0;
}
