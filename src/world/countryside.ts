import * as THREE from 'three';
import { bake } from './bake';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, fbm } from '../core/math';
import { forestAt, getRoads, type HeightField } from './terrain';
import { BASE, FLATS, PLACE_BY_ID, keepClear as clearOfStrips } from './worldData';
import { addSolids, gatherSolids } from './solids';

const ASHBY = PLACE_BY_ID.ashby.yard!;

/**
 * The lived-in land between the landmarks: the patchwork of fields (which the
 * ground's colours and the hedgerows in plants.ts both read), and the
 * telegraph poles down the main road.
 */

// ---------------- fields (pure: terrain colouring and hedge placement read the same layout)
export const FIELD_ANGLE = 0.38;
export const CELL_W = 120;
export const CELL_D = 85;
const COS = Math.cos(FIELD_ANGLE);
const SIN = Math.sin(FIELD_ANGLE);

export type FieldKind = 'wheat' | 'pasture' | 'ploughed' | 'fallow' | 'rapeseed';
export const FIELD_KINDS: readonly FieldKind[] = ['wheat', 'pasture', 'ploughed', 'fallow', 'rapeseed', 'pasture', 'wheat'] as const;
export const FIELD_COLOR: Record<FieldKind, number> = { wheat: 0xc9b36a, pasture: 0x7ea446, ploughed: 0x7d6142, fallow: 0x9ea45c, rapeseed: 0xd8c84a };

/** Field-grid coordinates: cell indices and position inside the cell (0..1). */
export function fieldCell(x: number, z: number): { i: number; j: number; u: number; v: number } {
  const a = (x * COS + z * SIN) / CELL_W;
  const b = (-x * SIN + z * COS) / CELL_D;
  const i = Math.floor(a);
  const j = Math.floor(b);
  return { i, j, u: a - i, v: b - j };
}

const hash = (i: number, j: number) => {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Is this ground farmed? Low, gentle, open land away from the airfield and the landmarks. */
export function isFarmland(x: number, z: number, h: number, slope: number, forest = forestAt(x, z, h)): boolean {
  if (h < 6 || h > 72 || slope > 0.05) return false;
  if (forest > 0.06) return false;
  if (Math.hypot(x - BASE.x, z - BASE.z) < 230) return false;
  for (const f of FLATS.slice(1)) if (Math.hypot(x - f.x, z - f.z) < f.r * 0.8) return false;
  // farms come in clusters, not wall to wall, and gather round the market town
  const town = Math.hypot(x - ASHBY.x, z - ASHBY.z);
  return fbm(x / 520 + 3.1, z / 520 - 1.7, 2) > -0.08 - 0.5 * clamp((1100 - town) / 500, 0, 1);
}

/** Which crop a cell grows (null: not farmland). */
export function fieldAt(x: number, z: number, h: number, slope: number, forest?: number): FieldKind | null {
  if (!isFarmland(x, z, h, slope, forest)) return null;
  const c = fieldCell(x, z);
  return FIELD_KINDS[Math.floor(hash(c.i, c.j) * FIELD_KINDS.length)];
}

/** Terrain colour for a farmed vertex: the crop, a little furrow banding, per-field brightness. */
export function fieldTint(x: number, z: number, kind: FieldKind, out: THREE.Color): THREE.Color {
  const c = fieldCell(x, z);
  out.setHex(FIELD_COLOR[kind]);
  const furrow = kind === 'ploughed' || kind === 'wheat' ? 0.94 + 0.06 * Math.sin(c.u * CELL_W * 0.9) : 1;
  return out.multiplyScalar(furrow * (0.9 + 0.2 * hash(c.j, c.i)));
}

// ---------------- instanced props
function instanced(geo: THREE.BufferGeometry, material: THREE.Material, items: { x: number; y: number; z: number; s: [number, number, number]; r: number; c: THREE.Color }[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, items.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  items.forEach((it, i) => {
    q.setFromAxisAngle(up, it.r);
    m.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(...it.s));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, it.c);
  });
  mesh.count = items.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

export interface Countryside {
  group: THREE.Group;
  counts: { poles: number };
}

/** The telegraph line down the valley road. (The hedges, the broadleaf and the boulders are planted tile by tile: see plants.ts.) */
export function buildCountryside(hf: HeightField): Countryside {
  const g = new THREE.Group();
  // telegraph poles and wires down the valley road, from the airfield as far as the bridge
  const poles: Parameters<typeof instanced>[2] = [];
  // (null: a break in the line, where it stops short of a landing strip)
  const tops: (THREE.Vector3 | null)[] = [];
  let next = 24;
  for (const st of getRoads().road('valley').st) {
    if (st.bridge) break;
    if (st.s < next) continue;
    next += 48;
    // nine metres off the right-hand edge
    const x = st.x - st.tz * 9;
    const z = st.z + st.tx * 9;
    const h = hf.peek(x, z);
    // no poles or wires beside a strip or across the way in to one
    if (clearOfStrips(x, z, 60, 260)) {
      tops.push(null);
      continue;
    }
    poles.push({ x, y: h, z, s: [1, 1, 1], r: Math.atan2(st.tx, st.tz), c: new THREE.Color(0x5b4632) });
    tops.push(new THREE.Vector3(x, h + 9.4, z));
  }
  const pole = mergeGeometries([new THREE.CylinderGeometry(0.16, 0.22, 10, 6).translate(0, 5, 0), new THREE.BoxGeometry(2.4, 0.18, 0.18).translate(0, 9.4, 0)], false);
  if (!pole) throw new Error('pole geometry failed to merge');
  g.add(instanced(pole, new THREE.MeshLambertMaterial(), poles));
  const wire: number[] = [];
  for (let k = 0; k < tops.length - 1; k++) {
    const a = tops[k];
    const b = tops[k + 1];
    if (!a || !b) continue;
    for (const off of [-1, 1]) {
      // a gentle sag between poles
      let prev: THREE.Vector3 | null = null;
      for (let t = 0; t <= 1.0001; t += 0.25) {
        const p = new THREE.Vector3().lerpVectors(a, b, t);
        p.x += off * 1.1;
        p.y -= Math.sin(t * Math.PI) * 1.2;
        if (prev) wire.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        prev = p;
      }
    }
  }
  const wires = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)), new THREE.LineBasicMaterial({ color: 0x2a2a28, transparent: true, opacity: 0.6 }));
  g.add(wires);

  addSolids(gatherSolids(g, (x, z) => hf.peek(x, z)));
  bake(g);
  return { group: g, counts: { poles: poles.length } };
}

/** Terrain vertex colour hook: farmed ground takes its crop's colour, mostly. */
export function tintFarmland(x: number, z: number, h: number, slope: number, base: THREE.Color, scratch: THREE.Color, forest?: number): void {
  const kind = fieldAt(x, z, h, slope, forest);
  if (!kind) return;
  base.lerp(fieldTint(x, z, kind, scratch), clamp(0.72 - slope * 6, 0, 0.72));
}
