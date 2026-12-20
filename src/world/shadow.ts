import * as THREE from 'three';
import { clamp } from '../core/math';
import type { HeightField } from './terrain';

/**
 * A vehicle's shadow on the ground under it. With no shadow maps (they cost
 * too much on a phone) this is what tells you how high an aeroplane is: it
 * grows sharper and darker as the wheels come down to meet it. A truck's
 * simply keeps it on the road.
 */
export class GroundShadow {
  readonly mesh: THREE.Mesh;
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly n = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly spin = new THREE.Quaternion();

  constructor(span: number, shape: 'plane' | 'truck' = 'plane') {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d')!;
    // drawn off-canvas, so only the soft shadow of the shape lands on it
    ctx.shadowColor = 'rgba(0,0,0,1)';
    ctx.shadowBlur = 7;
    ctx.shadowOffsetX = 400;
    ctx.fillStyle = '#000';
    const X = -400;
    if (shape === 'plane') {
      ctx.fillRect(X + 8, 44, 112, 16); // wing
      ctx.fillRect(X + 57, 22, 14, 84); // fuselage
      ctx.fillRect(X + 44, 94, 40, 9); // tailplane
    } else {
      ctx.fillRect(X + 44, 10, 40, 30); // cab
      ctx.fillRect(X + 42, 42, 44, 76); // bed
    }
    const tex = new THREE.CanvasTexture(c);
    const geo = new THREE.PlaneGeometry(span * 1.14, span * 1.14);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.4, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    this.mesh.renderOrder = 2;
  }

  /** `on`: the height of what it falls on, where that is not the land itself (a road, a bridge deck). */
  update(x: number, z: number, agl: number, yaw: number, hf: HeightField, on?: number): void {
    const [nx, ny, nz] = hf.normal(x, z);
    this.n.set(nx, ny, nz);
    this.q.setFromUnitVectors(this.up, this.n);
    this.spin.setFromAxisAngle(this.up, yaw);
    this.mesh.quaternion.copy(this.q).multiply(this.spin);
    this.mesh.position.set(x, on !== undefined ? on + 0.12 : hf.sample(x, z) + 0.55, z);
    const k = clamp(agl / 140, 0, 1);
    this.mesh.scale.setScalar(1 + k * 0.5);
    (this.mesh.material as THREE.MeshBasicMaterial).opacity = 0.42 * (1 - k) ** 1.5;
  }
}
