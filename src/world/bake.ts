/**
 * Built pieces, baked. A place is put together from dozens of small meshes (a
 * shed's walls and roof, crates, drums, a sign and its legs, the paint on a
 * strip), and every one is a separate call to the GPU. A phone pays for each.
 * Once a place is built, its pieces that never move or change are merged into
 * one mesh per kind of surface, coloured by vertex, for each patch of ground
 * they stand on. A place still drops out of the picture when it is behind the
 * camera, because a patch is no bigger than a place.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** The side of a patch of ground whose pieces are merged together (m). */
const PATCH = 400;
/**
 * A piece no bigger than this (its bounding radius, m) is small: a crate, a drum, a sign, a shed. Small pieces are
 * merged apart from the big ones (a strip, a hangar, a road) and drawn only within `SMALL_REACH`: further off, a
 * shed is less than a pixel on a phone, and still a call to the GPU.
 */
const SMALL = 10;
export const SMALL_REACH = 2000;

/** Pieces that can be merged: plain, solid, untextured Lambert, seen and still. */
function bakeable(o: THREE.Object3D): o is THREE.Mesh {
  if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || !o.visible) return false;
  const m = o.material;
  return m instanceof THREE.MeshLambertMaterial && !m.transparent && !m.map && !m.emissiveMap && m.emissive.getHex() === 0 && m.opacity === 1;
}

/** What a merged mesh must keep from its pieces' material: the rest is in the vertex colours. */
function kindOf(m: THREE.MeshLambertMaterial): string {
  return [m.side, m.flatShading ? 1 : 0, m.polygonOffset ? `${m.polygonOffsetFactor},${m.polygonOffsetUnits}` : '-', m.depthWrite ? 1 : 0].join('|');
}

/** One piece in the root's frame, as plain triangles with a colour at every corner. */
export function flatten(mesh: THREE.Mesh, toRoot: THREE.Matrix4): THREE.BufferGeometry {
  const src = mesh.geometry;
  const g = src.index ? src.toNonIndexed() : src.clone();
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'color') g.deleteAttribute(name);
  g.morphAttributes = {};
  g.clearGroups();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const m = mesh.material as THREE.MeshLambertMaterial;
  const n = g.getAttribute('position').count;
  const had = m.vertexColors ? g.getAttribute('color') : undefined;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    col[i * 3] = m.color.r * (had ? had.getX(i) : 1);
    col[i * 3 + 1] = m.color.g * (had ? had.getY(i) : 1);
    col[i * 3 + 2] = m.color.b * (had ? had.getZ(i) : 1);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const at = new THREE.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld);
  g.applyMatrix4(at);
  // a mirroring turn reverses every triangle: put them back the right way round
  if (at.determinant() < 0)
    for (const name of ['position', 'normal', 'color']) {
      const a = g.getAttribute(name) as THREE.BufferAttribute;
      for (let t = 0; t < n; t += 3)
        for (let k = 0; k < a.itemSize; k++) {
          const s = a.getComponent(t + 1, k);
          a.setComponent(t + 1, k, a.getComponent(t + 2, k));
          a.setComponent(t + 2, k, s);
        }
    }
  return g;
}

/**
 * Merge every still, solid piece under `root` (except under `keep`: what moves or changes) into one mesh per
 * patch of ground, size and kind of surface, and take the pieces away. Returns how many pieces went. The small
 * pieces' meshes carry `userData.reach`, for `nearOnly`. `patch`: the side of a patch (m); Infinity for a thing that
 * moves about in one piece, such as a vehicle.
 */
export function bake(root: THREE.Object3D, keep: Iterable<THREE.Object3D> = [], patch = PATCH): number {
  const kept = new Set(keep);
  root.updateWorldMatrix(true, true);
  const toRoot = root.matrixWorld.clone().invert();
  const centre = new THREE.Vector3();
  const piles = new Map<string, { kind: THREE.MeshLambertMaterial; parts: THREE.BufferGeometry[] }>();
  const gone: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D): void => {
    if (kept.has(o)) return;
    if (bakeable(o)) {
      const geo = o.geometry;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      centre.copy(geo.boundingSphere!.center).applyMatrix4(o.matrixWorld);
      const m = o.material as THREE.MeshLambertMaterial;
      const small = geo.boundingSphere!.radius * o.matrixWorld.getMaxScaleOnAxis() < SMALL;
      const key = `${Math.floor(centre.x / patch)},${Math.floor(centre.z / patch)},${small ? 's' : 'b'}|${kindOf(m)}`;
      let pile = piles.get(key);
      if (!pile) piles.set(key, (pile = { kind: m, parts: [] }));
      pile.parts.push(flatten(o, toRoot));
      gone.push(o);
    }
    for (const c of o.children) walk(c);
  };
  walk(root);

  const materials = new Map<string, THREE.MeshLambertMaterial>();
  for (const [key, { kind, parts }] of piles) {
    const k = key.slice(key.indexOf('|') + 1);
    let material = materials.get(k);
    if (!material) {
      material = new THREE.MeshLambertMaterial({ vertexColors: true, side: kind.side, flatShading: kind.flatShading, depthWrite: kind.depthWrite });
      if (kind.polygonOffset) Object.assign(material, { polygonOffset: true, polygonOffsetFactor: kind.polygonOffsetFactor, polygonOffsetUnits: kind.polygonOffsetUnits });
      materials.set(k, material);
    }
    const merged = new THREE.Mesh(mergeGeometries(parts, false)!, material);
    merged.name = 'baked';
    merged.matrixAutoUpdate = false;
    merged.geometry.computeBoundingSphere();
    if (key.includes(',s|')) merged.userData.reach = SMALL_REACH;
    root.add(merged);
    for (const p of parts) p.dispose();
  }
  // (their geometry is left alone: a kept piece may share it)
  for (const o of gone) o.removeFromParent();
  // and the frames that held nothing but the pieces (deepest first, so a frame of empty frames goes too)
  const frames: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o !== root && o.type === 'Group' && !kept.has(o)) frames.push(o);
  });
  for (const f of frames.reverse()) if (f.children.length === 0) f.removeFromParent();
  return gone.length;
}

/**
 * Each builder bakes its own pieces, so a patch with a strip, a yard, a road and a farm on it ends up with a mesh of
 * each kind from each of them. Merge the baked meshes under all of `roots` again, patch by patch and kind by kind,
 * into `into` (in the world's frame), on patches `patch` metres a side. Returns how many fewer meshes there are.
 */
export function rebake(roots: readonly THREE.Object3D[], into: THREE.Object3D, patch = PATCH): number {
  const piles = new Map<string, { kind: THREE.MeshLambertMaterial; reach: number | undefined; parts: THREE.BufferGeometry[] }>();
  const centre = new THREE.Vector3();
  let gone = 0;
  for (const root of roots) {
    root.updateWorldMatrix(true, false);
    for (const c of [...root.children]) {
      if (c.name !== 'baked' || !(c instanceof THREE.Mesh)) continue;
      const m = c.material as THREE.MeshLambertMaterial;
      c.updateWorldMatrix(false, false);
      centre.copy(c.geometry.boundingSphere!.center).applyMatrix4(c.matrixWorld);
      const reach = c.userData.reach as number | undefined;
      const key = `${Math.floor(centre.x / patch)},${Math.floor(centre.z / patch)},${reach ? 's' : 'b'}|${kindOf(m)}`;
      let pile = piles.get(key);
      if (!pile) piles.set(key, (pile = { kind: m, reach, parts: [] }));
      pile.parts.push(c.geometry.clone().applyMatrix4(c.matrixWorld));
      c.geometry.dispose();
      c.removeFromParent();
      gone++;
    }
  }
  into.updateWorldMatrix(true, false);
  const toInto = into.matrixWorld.clone().invert();
  for (const { kind, reach, parts } of piles.values()) {
    const merged = new THREE.Mesh(parts.length > 1 ? mergeGeometries(parts, false)! : parts[0], kind);
    merged.geometry.applyMatrix4(toInto);
    merged.name = 'baked';
    merged.matrixAutoUpdate = false;
    merged.geometry.computeBoundingSphere();
    if (reach) merged.userData.reach = reach;
    into.add(merged);
    if (parts.length > 1) for (const p of parts) p.dispose();
  }
  return gone - piles.size;
}

const seen = new THREE.Vector3();
/** Show the small baked pieces under `root` that are within their reach of the eye, and hide the rest. */
export function nearOnly(root: THREE.Object3D, eye: THREE.Vector3): void {
  for (const c of root.children) {
    const reach = c.userData.reach as number | undefined;
    if (!reach || !(c instanceof THREE.Mesh)) continue;
    const sphere = c.geometry.boundingSphere!;
    seen.copy(sphere.center).applyMatrix4(c.matrixWorld);
    c.visible = seen.distanceTo(eye) - sphere.radius < reach;
  }
}
