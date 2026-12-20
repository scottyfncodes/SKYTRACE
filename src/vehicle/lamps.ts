/**
 * Running lamps. By day a lamp is a painted box like any other part; as the
 * light goes it is lit, and after dark it is how a vehicle is seen at all.
 */
import * as THREE from 'three';
import { clamp } from '../core/math';

export class Lamps {
  private readonly mats: THREE.MeshLambertMaterial[] = [];

  /** A lamp of this colour and size, fixed to `parent`. */
  add(parent: THREE.Object3D, w: number, h: number, d: number, color: number, x: number, y: number, z: number): void {
    const mat = new THREE.MeshLambertMaterial({ color, flatShading: true, emissive: color, emissiveIntensity: 0 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    this.mats.push(mat);
  }

  /** `night`: 0 in daylight to 1 in the dark. They are switched on as dusk falls, well before it is black. */
  set(night: number): void {
    const lit = clamp(night * 3, 0, 1) * 1.8;
    for (const m of this.mats) m.emissiveIntensity = lit;
  }
}
