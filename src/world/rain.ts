import * as THREE from 'three';

/** Streaks kept in a box this wide and this tall around the eye (m). */
const BOX = 56;
const TALL = 34;
const COUNT = 520;
/** How fast it falls (m/s), and how long a streak is (s of fall). */
const FALL = 26;
const STREAK = 0.045;

/** A flake: a soft round dot, so snow reads as snow and not as square pixels. */
function flake(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  if (!g) return null;
  const r = g.createRadialGradient(8, 8, 0, 8, 8, 8);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 16, 16);
  return new THREE.CanvasTexture(c);
}

/** Snow comes down slowly, and drifts more with the wind than rain does (m/s). */
const SETTLE = 2.2;

/**
 * Rain: streaks falling past the camera, slanted by the wind. They live in a
 * box that travels with the eye, so there is rain wherever you look and
 * nothing is spent on rain you cannot see.
 */
export class Rain {
  readonly mesh: THREE.LineSegments;
  /** In winter the same box falls as flakes: points, slow, turning in the wind. */
  readonly flakes: THREE.Points;
  private readonly at = new Float32Array(COUNT * 3);
  private readonly pos: THREE.BufferAttribute;
  private readonly flakePos: THREE.BufferAttribute;
  private t = 0;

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
    this.flakePos = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3);
    this.flakePos.setUsage(THREE.DynamicDrawUsage);
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', this.flakePos);
    this.flakes = new THREE.Points(fg, new THREE.PointsMaterial({ color: 0xf4f7fa, size: 0.2, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false, map: flake() }));
    this.flakes.frustumCulled = false;
    this.flakes.visible = false;
  }

  /** `amount` 0 dry .. 1 pouring; `snow`: it falls as snow. */
  update(dt: number, amount: number, eye: THREE.Vector3, wind: { x: number; z: number }, snow = false): void {
    this.mesh.visible = amount > 0.02 && !snow;
    this.flakes.visible = amount > 0.02 && snow;
    if (this.flakes.visible) return this.fall(dt, amount, eye, wind);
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

  private fall(dt: number, amount: number, eye: THREE.Vector3, wind: { x: number; z: number }): void {
    this.t += dt;
    const n = Math.round(COUNT * Math.min(1, 0.3 + amount));
    this.flakes.geometry.setDrawRange(0, n);
    const out = this.flakePos.array as Float32Array;
    const wrap = (v: number, size: number): number => ((v % size) + size) % size;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      // each flake wanders a little on its own as it comes down
      const sway = Math.sin(this.t * 1.3 + i * 2.39) * 0.6;
      this.at[k] += (wind.x * 0.8 + sway) * dt;
      this.at[k + 1] -= SETTLE * dt;
      this.at[k + 2] += (wind.z * 0.8 + Math.cos(this.t * 1.1 + i * 1.7) * 0.6) * dt;
      out[k] = eye.x - BOX / 2 + wrap(this.at[k] - eye.x, BOX);
      out[k + 1] = eye.y - TALL * 0.4 + wrap(this.at[k + 1] - eye.y, TALL);
      out[k + 2] = eye.z - BOX / 2 + wrap(this.at[k + 2] - eye.z, BOX);
    }
    this.flakePos.needsUpdate = true;
  }
}
