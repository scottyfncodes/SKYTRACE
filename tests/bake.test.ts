import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bake } from '../src/world/bake';

const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color, ...extra });
const meshes = (o: THREE.Object3D): THREE.Mesh[] => {
  const out: THREE.Mesh[] = [];
  o.traverse((x) => {
    if (x instanceof THREE.Mesh) out.push(x);
  });
  return out;
};
const corners = (o: THREE.Object3D): number => meshes(o).reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count), 0);

/** A shed: walls, a roof, two crates, a sign on legs, in a frame stood somewhere and turned. */
function shed(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(6, 3, 4), lambert(0x8a6a44)));
  const roof = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.3, 4.4), lambert(0x5a2a22));
  roof.position.y = 3;
  g.add(roof);
  for (const x of [-2, 2]) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), lambert(0xb08a55));
    crate.position.set(x, 0.5, 3);
    g.add(crate);
  }
  const sign = new THREE.Group();
  sign.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 0.1), lambert(0xefe6cf)));
  sign.position.set(4, 2, 0);
  g.add(sign);
  g.position.set(120, 4, -80);
  g.rotation.y = 0.7;
  return g;
}

describe('baking a place', () => {
  it('draws a shed in one call, with every triangle where it stood', () => {
    const root = new THREE.Group();
    root.add(shed());
    root.updateMatrixWorld(true);
    const before = new THREE.Box3().setFromObject(root);
    const triangles = corners(root);
    const went = bake(root);
    expect(went).toBe(5);
    expect(meshes(root)).toHaveLength(1);
    expect(corners(root)).toBe(triangles);
    const after = new THREE.Box3().setFromObject(root);
    expect(after.min.distanceTo(before.min)).toBeLessThan(1e-4);
    expect(after.max.distanceTo(before.max)).toBeLessThan(1e-4);
    // and the empty frame that held the sign is gone
    expect(root.children).toHaveLength(1);
  });

  it('keeps each colour in the vertices', () => {
    const root = new THREE.Group();
    root.add(shed());
    bake(root);
    const col = meshes(root)[0].geometry.getAttribute('color');
    const seen = new Set<string>();
    for (let i = 0; i < col.count; i++) seen.add(new THREE.Color(col.getX(i), col.getY(i), col.getZ(i)).getHexString());
    expect([...seen].sort()).toEqual(['5a2a22', '8a6a44', 'b08a55', 'efe6cf'].sort());
  });

  it('leaves alone what moves, what is see-through, and what is hidden', () => {
    const root = new THREE.Group();
    const s = shed();
    const sock = new THREE.Group();
    sock.add(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.3, 2), lambert(0xe8622a)));
    s.add(sock);
    const smoke = new THREE.Mesh(new THREE.SphereGeometry(1), lambert(0xcfc8bd, { transparent: true, opacity: 0.5 }));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 100), lambert(0xffa23a));
    beam.visible = false;
    root.add(s, smoke, beam);
    bake(root, [sock]);
    expect(sock.parent).toBe(s);
    expect(sock.children).toHaveLength(1);
    expect(smoke.parent).toBe(root);
    expect(beam.parent).toBe(root);
  });

  it('keeps places far apart in separate meshes, so each can be culled', () => {
    const root = new THREE.Group();
    const a = shed();
    const b = shed();
    b.position.set(2400, 0, 1800);
    root.add(a, b);
    bake(root);
    expect(meshes(root)).toHaveLength(2);
  });

  it('keeps paint apart from the ground it lies on', () => {
    const root = new THREE.Group();
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), lambert(0x4a4e54));
    const paint = new THREE.Mesh(new THREE.PlaneGeometry(1, 8), lambert(0xf2efe6, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    root.add(ground, paint);
    bake(root);
    const ms = meshes(root);
    expect(ms).toHaveLength(2);
    expect(ms.filter((m) => (m.material as THREE.Material).polygonOffset)).toHaveLength(1);
  });

  it('turns mirrored pieces back to face outward', () => {
    const root = new THREE.Group();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lambert(0x888888));
    m.scale.x = -1;
    root.add(m);
    bake(root);
    const g = meshes(root)[0].geometry;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    // the plane faces +z: its first triangle must still wind anticlockwise seen from +z, and its normal point that way
    const a = new THREE.Vector3().fromBufferAttribute(p, 0);
    const b = new THREE.Vector3().fromBufferAttribute(p, 1);
    const c = new THREE.Vector3().fromBufferAttribute(p, 2);
    const face = b.sub(a).cross(c.sub(a));
    expect(face.z).toBeGreaterThan(0);
    expect(n.getZ(0)).toBeGreaterThan(0);
  });
});

describe('small things far off', () => {
  it('bakes a crate apart from a hangar, and draws the crate only near', async () => {
    const { SMALL_REACH, nearOnly } = await import('../src/world/bake');
    const root = new THREE.Group();
    const hangar = new THREE.Mesh(new THREE.BoxGeometry(30, 10, 20), lambert(0x8a6a44));
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), lambert(0xb08a55));
    crate.position.set(20, 0.5, 0);
    root.add(hangar, crate);
    bake(root);
    const ms = meshes(root);
    expect(ms).toHaveLength(2);
    const small = ms.find((m) => m.userData.reach)!;
    const big = ms.find((m) => !m.userData.reach)!;
    expect(small.geometry.getAttribute('position').count).toBe(36);
    nearOnly(root, new THREE.Vector3(0, 50, SMALL_REACH - 100));
    expect(small.visible).toBe(true);
    nearOnly(root, new THREE.Vector3(0, 50, SMALL_REACH + 200));
    expect(small.visible).toBe(false);
    expect(big.visible).toBe(true);
  });
});
