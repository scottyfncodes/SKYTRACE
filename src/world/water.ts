/**
 * The water as it is drawn. Its colour is its depth: pale over a bar or a
 * ford, dark where a loaded boat will float, a thread of white where it
 * meets the land. It stands at the day's river level, so a low river shows
 * its sand. And the foam on it: the flecks the stream carries, which show
 * which way it runs and how fast, and the wake a boat leaves.
 */
import * as THREE from 'three';
import { clamp } from '../core/math';

export interface Water {
  material: THREE.ShaderMaterial;
  /** Stand the water at this height (m). */
  setLevel(level: number): void;
  /** `overcast` 0..1 takes the light off it; `chop` is the height of the waves on open water (m). */
  setSky(overcast: number, chop: number): void;
  /** How much of the day's light is on it, 1 at noon: water is only as bright as its sky. */
  setLight(k: number): void;
  update(t: number): void;
}

/**
 * The look of the water. It is drawn tile by tile where the land dips under it (`waterTile`), each vertex
 * carrying the height of the bed under it, and it stands at the day's level.
 */
export function buildWater(): Water {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        level: { value: 0 },
        t: { value: 0 },
        chop: { value: 0 },
        light: { value: 1 },
        deep: { value: new THREE.Color(0x1c6f9e) },
        shoal: { value: new THREE.Color(0x8fd0c4) },
        foam: { value: new THREE.Color(0xf2f6f2) },
      },
    ]),
    vertexShader: `
      attribute float bed; uniform float level;
      varying float vBed; varying vec2 vAt;
      #include <fog_pars_vertex>
      void main() {
        vec4 world = modelMatrix * vec4(position.x, position.y + level, position.z, 1.0);
        vAt = world.xz;
        vBed = bed;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float level; uniform float t; uniform float chop; uniform float light;
      uniform vec3 deep; uniform vec3 shoal; uniform vec3 foam;
      varying float vBed; varying vec2 vAt;
      #include <fog_pars_fragment>
      void main() {
        float depth = level - vBed;
        // thin water is pale: a boat's length of warning before a bar
        float k = smoothstep(0.25, 2.3, depth);
        vec3 c = mix(shoal, deep, k);
        // the surface is never quite still, and less so in a wind
        float r = sin(vAt.x * 0.55 + t * 1.3) * sin(vAt.y * 0.47 - t * 1.1) + 0.5 * sin((vAt.x + vAt.y) * 1.3 + t * 2.3);
        c += (0.012 + 0.07 * chop) * r;
        // a thread of white along the shore
        c = mix(c, foam, smoothstep(0.22, 0.02, depth) * 0.55);
        gl_FragColor = vec4(c * light, mix(0.5, 0.94, smoothstep(0.0, 1.2, depth)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const u = mat.uniforms;
  let cloud = 1;
  let hour = 1;
  return {
    material: mat,
    setLevel: (level) => {
      u.level.value = level;
    },
    setSky: (overcast, chop) => {
      cloud = 1 - 0.34 * clamp(overcast, 0, 1);
      u.light.value = cloud * hour;
      u.chop.value = chop;
    },
    setLight: (k) => {
      hour = k;
      u.light.value = cloud * hour;
    },
    update: (t) => {
      u.t.value = t;
    },
  };
}

/** Water over a square of ground: a grid of `n` cells a side from (x0, z0), `step` metres apart, the bed's height at each vertex. */
export function waterTile(x0: number, z0: number, n: number, step: number, bedAt: (i: number, j: number) => number, material: THREE.Material): THREE.Mesh {
  const v = n + 1;
  const pos = new Float32Array(v * v * 3);
  const bed = new Float32Array(v * v);
  for (let j = 0; j < v; j++)
    for (let i = 0; i < v; i++) {
      const k = j * v + i;
      pos[k * 3] = x0 + i * step;
      pos[k * 3 + 2] = z0 + j * step;
      bed[k] = bedAt(i, j);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('bed', new THREE.BufferAttribute(bed, 1));
  geo.setIndex(gridIndex(n));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'water';
  return mesh;
}

/** The triangles of an n-by-n grid of cells, facing up. */
export function gridIndex(n: number): THREE.BufferAttribute {
  const v = n + 1;
  const idx = new (v * v > 65535 ? Uint32Array : Uint16Array)(n * n * 6);
  let k = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * v + i;
      const b = a + 1;
      const c = a + v;
      const d = c + 1;
      idx[k++] = a;
      idx[k++] = c;
      idx[k++] = b;
      idx[k++] = b;
      idx[k++] = c;
      idx[k++] = d;
    }
  return new THREE.BufferAttribute(idx, 1);
}

interface Fleck {
  x: number;
  z: number;
  yaw: number;
  w: number;
  l: number;
  life: number;
  span: number;
  bright: number;
  /** A wake starts white and fades; a fleck on the stream comes up and goes down again. */
  wake: boolean;
  /** How fast it slides off to its own right (m/s): the arms of a wake open behind her. */
  out: number;
}

/** Foam lying on the water, carried by the stream. */
/** Broken water has no edges: brightest down the middle, gone by the sides and the ends. */
function streak(): THREE.DataTexture {
  const W = 16;
  const H = 32;
  const px = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const across = 1 - ((i + 0.5) / W * 2 - 1) ** 2;
      const along = Math.sin((Math.PI * (j + 0.5)) / H) ** 0.7;
      px.fill(Math.round(255 * across ** 1.5 * along), (j * W + i) * 4, (j * W + i) * 4 + 3);
      px[(j * W + i) * 4 + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(px, W, H);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class Foam {
  readonly mesh: THREE.InstancedMesh;
  private readonly flecks: Fleck[] = [];
  private next = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor(count = 150) {
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    // light added to the water under it: a fleck that has faded to black is not there
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, map: streak(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }), count);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    for (let i = 0; i < count; i++) {
      this.flecks.push({ x: 0, z: 0, yaw: 0, w: 0, l: 0, life: 0, span: 1, bright: 0, wake: false, out: 0 });
      this.mesh.setColorAt(i, this.c.setScalar(0));
      this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
    }
  }

  /** Lay one down: `w` across and `l` along the way it lies, for `span` seconds. */
  drop(x: number, z: number, yaw: number, w: number, l: number, span: number, bright: number, wake = false, out = 0): void {
    const f = this.flecks[this.next];
    this.next = (this.next + 1) % this.flecks.length;
    Object.assign(f, { x, z, yaw, w, l, life: span, span, bright, wake, out });
  }

  clear(): void {
    for (const f of this.flecks) f.life = 0;
  }

  /** Foam is no whiter than the light on it. */
  setLight(k: number): void {
    (this.mesh.material as THREE.MeshBasicMaterial).color.setScalar(k);
  }

  update(dt: number, level: number, stream: (x: number, z: number) => { x: number; z: number }): void {
    for (let i = 0; i < this.flecks.length; i++) {
      const f = this.flecks[i];
      if (f.life <= 0) {
        if (f.bright) {
          f.bright = 0;
          this.mesh.setColorAt(i, this.c.setScalar(0));
          this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
        }
        continue;
      }
      f.life -= dt;
      const st = stream(f.x, f.z);
      f.x += (st.x + Math.cos(f.yaw) * f.out) * dt;
      f.z += (st.z - Math.sin(f.yaw) * f.out) * dt;
      const k = clamp(f.life / f.span, 0, 1);
      // a wake spreads as it dies; a fleck lies along the stream that carries it
      const grow = f.wake ? 1 + (1 - k) * 1.1 : 1;
      if (!f.wake && Math.hypot(st.x, st.z) > 0.2) f.yaw = Math.atan2(-st.x, -st.z);
      this.q.setFromAxisAngle(this.up, f.yaw);
      this.m.compose(this.p.set(f.x, level + 0.06, f.z), this.q, this.s.set(f.w * grow, 1, f.l));
      this.mesh.setMatrixAt(i, this.m);
      this.mesh.setColorAt(i, this.c.setScalar(f.bright * (f.wake ? k * k : Math.sin(Math.PI * k))));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
