import * as THREE from 'three';

/** Streaks kept in a box this wide and this tall around the eye (m). */
const BOX = 56;
const TALL = 34;
const COUNT = 520;
/** How fast it falls (m/s), and how long a streak is (s of fall). */
const FALL = 26;
const STREAK = 0.045;

/**
 * Rain: streaks falling past the camera, slanted by the wind. They live in a
 * box that travels with the eye, so there is rain wherever you look and
 * nothing is spent on rain you cannot see.
 */
export class Rain {
  readonly mesh: THREE.LineSegments;
  private readonly at = new Float32Array(COUNT * 3);
  private readonly pos: THREE.BufferAttribute;

  constructor() {
    for (let i = 0; i < COUNT * 3; i += 3) {
      this.at[i] = Math.random() * BOX;
      this.at[i + 1] = Math.random() * TALL;
      this.at[i + 2] = Math.random() * BOX;
    }
    this.pos = new THREE.BufferAttribute(new Float32Array(COUNT * 6), 3);
    this.pos.setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.pos);
    this.mesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xe6eef2, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** `amount` 0 dry .. 1 pouring. */
  update(dt: number, amount: number, eye: THREE.Vector3, wind: { x: number; z: number }): void {
    this.mesh.visible = amount > 0.02;
    if (!this.mesh.visible) return;
    const n = Math.round(COUNT * Math.min(1, 0.25 + amount));
    this.mesh.geometry.setDrawRange(0, n * 2);
    (this.mesh.material as THREE.LineBasicMaterial).opacity = 0.16 + 0.3 * amount;
    const out = this.pos.array as Float32Array;
    const wrap = (v: number, size: number): number => ((v % size) + size) % size;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      this.at[k] += wind.x * dt;
      this.at[k + 1] -= FALL * dt;
      this.at[k + 2] += wind.z * dt;
      // each streak keeps its place in the box as the box moves with the eye
      const x = eye.x - BOX / 2 + wrap(this.at[k] - eye.x, BOX);
      const y = eye.y - TALL * 0.4 + wrap(this.at[k + 1] - eye.y, TALL);
      const z = eye.z - BOX / 2 + wrap(this.at[k + 2] - eye.z, BOX);
      const o = i * 6;
      out[o] = x;
      out[o + 1] = y;
      out[o + 2] = z;
      out[o + 3] = x - wind.x * STREAK;
      out[o + 4] = y + FALL * STREAK;
      out[o + 5] = z - wind.z * STREAK;
    }
    this.pos.needsUpdate = true;
  }
}
