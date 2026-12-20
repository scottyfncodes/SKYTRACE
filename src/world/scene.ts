import * as THREE from 'three';
import { fbm, lerp, rng, smoothstep } from '../core/math';
import { COARSE, COARSE_N, getHeightField, type HeightField } from './terrain';
import { TerrainView } from './terrainView';
import { buildWater, type Water } from './water';
import { WORLD_HALF, type Pt } from './worldData';

export const PALETTE = {
  skyTop: 0x3f8fdc,
  skyHorizon: 0xd3ebf6,
  fog: 0xcfe3ee,
  sun: 0xfff0d8,
  earth: 0x6b5238,
};

export interface SceneBundle {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** The ground, the water and what grows on it, drawn in tiles round the camera. */
  terrain: TerrainView;
  heightField: HeightField;
  clouds: THREE.Group;
  /** The river, the Beck and the lake, at the day's level. */
  water: Water;
  /** Move the clouds and the water on, and bring the ground round `focus` (what the camera follows) up to date. */
  update(dt: number, t: number, focus: { x: number; z: number }, budget?: number): void;
  /** 1: a clear day; lower closes the haze in. `overcast` 0..1 greys the sky over and takes the sun off the ground, as rain does. */
  setVisibility(v: number, overcast?: number): void;
  /**
   * The hour: how much light there is, how low and warm the sun, how far into the night, and where the sun stands
   * (x east, y up, z south). Returns how bright anything that makes no light of its own should be drawn, 1 at noon.
   */
  setDaylight(d: { light: number; warm: number; night: number; sun: { x: number; y: number; z: number } }): number;
}

export function createScene(canvas: HTMLCanvasElement): SceneBundle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const fog = new THREE.Fog(PALETTE.fog, HAZE.near, HAZE.far);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(62, 1, 1.5, 9000);

  // sky dome: simple gradient shader with a warm sun glow
  const skyGeo = new THREE.SphereGeometry(8500, 24, 12);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(PALETTE.skyTop) },
      horizon: { value: new THREE.Color(PALETTE.skyHorizon) },
      sunDir: { value: new THREE.Vector3(-0.5, 0.55, 0.67).normalize() },
      sunColor: { value: new THREE.Color(0xfff2d0) },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunColor; varying vec3 vDir;
      void main(){ float h = clamp(vDir.y, -0.05, 1.0); float t = pow(smoothstep(-0.05, 0.7, h), 0.6);
        vec3 c = mix(horizon, top, t); float s = max(dot(normalize(vDir), sunDir), 0.0);
        c += sunColor * (pow(s, 24.0) * 0.5 + pow(s, 4.0) * 0.12); gl_FragColor = vec4(c, 1.0); }`,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  scene.add(sky);

  // lighting: warm low sun + hemisphere fill, no shadows (mobile)
  const hemi = new THREE.HemisphereLight(0xd6e8ff, 0x8a8560, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(PALETTE.sun, 1.65);
  sun.position.set(-500, 550, 670);
  scene.add(sun);

  const heightField = getHeightField();
  const water = buildWater();
  // the survey works on its own thread, so the game never stops to work out the ground ahead
  const worker = typeof Worker === 'undefined' ? undefined : new Worker(new URL('./survey.worker.ts', import.meta.url), { type: 'module' });
  const terrain = new TerrainView(heightField, water, worker);
  scene.add(terrain.group);
  scene.add(...buildBeyond(heightField, water.material));
  const clouds = buildClouds();
  scene.add(clouds);

  /** `budget`: milliseconds the ground may spend building this frame. */
  const update = (dt: number, t: number, focus: { x: number; z: number }, budget = 4): void => {
    water.update(t);
    terrain.update(focus.x, focus.z, budget);
    // the clouds drift east over a field that goes with the camera: one leaving it on one side comes back on the other
    for (const c of clouds.children) {
      c.position.x += dt * 2.2;
      if (c.position.x > camera.position.x + CLOUD_REACH) c.position.x -= CLOUD_REACH * 2;
      if (c.position.x < camera.position.x - CLOUD_REACH) c.position.x += CLOUD_REACH * 2;
      if (c.position.z > camera.position.z + CLOUD_REACH) c.position.z -= CLOUD_REACH * 2;
      if (c.position.z < camera.position.z - CLOUD_REACH) c.position.z += CLOUD_REACH * 2;
    }
    sky.position.copy(camera.position);
  };
  const cloudMat = (clouds.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
  const clearSky = new THREE.Color(PALETTE.skyHorizon);
  const clearTop = new THREE.Color(PALETTE.skyTop);
  const distance = new THREE.Color(0x8ea3b4);
  const sunGlow = new THREE.Color(0xfff2d0);
  const murk = new THREE.Color(0xb9c4cc);
  // a rain sky: slate overhead, a paler grey where it meets the hills
  const slate = new THREE.Color(0x77838c);
  const drizzle = new THREE.Color(0xa3adb4);
  // the first and last hours: a low sun, a peach horizon; then the night
  const lowSun = new THREE.Color(0xffb878);
  const lowGlow = new THREE.Color(0xffc48a);
  const peach = new THREE.Color(0xf2cfa6);
  const dayLight = new THREE.Color(PALETTE.sun);
  const moon = new THREE.Color(0x9db2d8);
  const nightTop = new THREE.Color(0x0a1424);
  const nightLow = new THREE.Color(0x263850);
  const nightFog = new THREE.Color(0x243347);
  const hemiSky = new THREE.Color(0xd6e8ff);
  const hemiNight = new THREE.Color(0x6f86b0);
  let k = 1;
  let o = 0;
  let hour = { light: 1, warm: 0, night: 0 };
  // one place where the weather and the hour meet: the haze and the rain set the day's colours, the hour takes them down
  const apply = (): void => {
    const { light, warm, night } = hour;
    const clear = 1 - o;
    fog.near = 90 + (HAZE.near - 90) * k;
    fog.far = 520 + (HAZE.far - 520) * k;
    skyMat.uniforms.horizon.value.copy(murk).lerp(clearSky, k).lerp(drizzle, o).lerp(peach, warm * 0.8 * clear).lerp(nightLow, night);
    // the haze is the horizon's own colour, a little bluer and darker: far hills fade toward the sky without turning to snow
    fog.color.copy(skyMat.uniforms.horizon.value).lerp(distance, 0.3 * clear * (1 - night)).lerp(nightFog, night * 0.5);
    skyMat.uniforms.top.value.copy(clearTop).lerp(slate, o).lerp(nightTop, night);
    skyMat.uniforms.sunColor.value.copy(sunGlow).lerp(lowGlow, warm).multiplyScalar(clear * (1 - night));
    sun.color.copy(dayLight).lerp(lowSun, warm).lerp(moon, night);
    sun.intensity = 1.65 * (1 - 0.5 * o) * light;
    hemi.color.copy(hemiSky).lerp(hemiNight, night);
    hemi.intensity = 1.15 * (1 - 0.1 * o) * (0.62 + 0.38 * light);
    renderer.toneMappingExposure = 1.05 * (0.8 + 0.2 * light);
    // what is drawn without the lights (the water, the clouds) takes the hour the same way
    water.setLight(unlit());
    cloudMat.color.setScalar(unlit()).lerp(lowGlow, warm * 0.5);
  };
  const unlit = (): number => 0.3 + 0.7 * ((hour.light - 0.2) / 0.8);
  const setVisibility = (v: number, overcast = 0): void => {
    k = Math.max(0, Math.min(1, v));
    o = Math.max(0, Math.min(1, overcast));
    apply();
  };
  const setDaylight: SceneBundle['setDaylight'] = (d) => {
    hour = d;
    sun.position.set(d.sun.x, d.sun.y, d.sun.z).normalize().multiplyScalar(1000);
    skyMat.uniforms.sunDir.value.copy(sun.position).normalize();
    apply();
    return unlit();
  };

  return { renderer, scene, camera, terrain, heightField, clouds, water, update, setVisibility, setDaylight };
}

/** How far the haze begins and closes in on a clear day (m). */
const HAZE = { near: 1100, far: 4600 } as const;
/** The rings of the country beyond the map: how far out each lies from its edge (m). */
const RINGS = [0, 30, 90, 200, 380, 650, 1050, 1650, 2500, 3700, 5200];

/**
 * The country goes on past the edge of the map: the range north, the moor west, the badlands east, the sea south
 * and east. A backdrop in the haze, never visited: rings of ground round the square, the first exactly the edge of
 * the map, the rest broadening and settling outward. The sea is water over all of it, hidden where land stands up.
 */
function buildBeyond(hf: HeightField, waterMaterial: THREE.Material): THREE.Mesh[] {
  const wide = hf.coarse();
  const n = COARSE_N - 1;
  // the edge of the map, once round, anticlockwise from the north-west corner
  const loop: { x: number; z: number; h: number; nx: number; nz: number }[] = [];
  const at = (i: number, j: number) => wide[j * COARSE_N + i];
  for (let t = 0; t < n; t++) loop.push({ x: -WORLD_HALF, z: -WORLD_HALF + t * COARSE, h: at(0, t), nx: -1, nz: 0 });
  for (let t = 0; t < n; t++) loop.push({ x: -WORLD_HALF + t * COARSE, z: WORLD_HALF, h: at(t, n), nx: 0, nz: 1 });
  for (let t = 0; t < n; t++) loop.push({ x: WORLD_HALF, z: WORLD_HALF - t * COARSE, h: at(n, n - t), nx: 1, nz: 0 });
  for (let t = 0; t < n; t++) loop.push({ x: WORLD_HALF - t * COARSE, z: -WORLD_HALF, h: at(n - t, 0), nx: 0, nz: -1 });
  // corners go out on the diagonal
  for (const c of [0, n, 2 * n, 3 * n]) {
    const p = loop[c];
    p.nx = Math.sign(p.x);
    p.nz = Math.sign(p.z);
  }
  const N = loop.length;
  const verts: number[] = [];
  const cols: number[] = [];
  const beds: number[] = [];
  const c = new THREE.Color();
  for (const out of RINGS) {
    // the further out, the broader the shapes: the edge's heights averaged over more of it
    const span = Math.round(out / 90);
    for (let k = 0; k < N; k++) {
      let sum = 0;
      for (let d = -span; d <= span; d++) sum += loop[(k + d + N) % N].h;
      const e = sum / (2 * span + 1);
      const p = loop[k];
      const x = p.x + p.nx * out;
      const z = p.z + p.nz * out;
      const settle = smoothstep(0, 600, out);
      let h: number;
      if (e < 0.5) h = lerp(p.h, -12, settle);
      else {
        const ridged = 1 - Math.abs(fbm(x / 1100 + 5.5, z / 1100 - 1.3, 3));
        const lift = e > 120 ? 0.9 : 0.35;
        h = lerp(p.h, e * (1 - 0.3 * smoothstep(0, 5200, out)) + e * lift * (ridged * ridged - 0.35), settle);
      }
      verts.push(x, h, z);
      beds.push(h);
      // colour by height and by which country it is: snow on the high range, red rock east, moor and fell, a strand
      if (h < 1.5) c.setHex(0xb9ae8a);
      else if (h > 330) c.setHex(0xe9edf0);
      else if (x > 1600 && z < 1200) c.setHex(0x9a6a48).lerp(new THREE.Color(0x7b6a4e), smoothstep(150, 320, h));
      else c.setHex(0x6d8446).lerp(new THREE.Color(0x7c7458), smoothstep(40, 180, h)).lerp(new THREE.Color(0x8a8379), smoothstep(200, 320, h));
      cols.push(c.r, c.g, c.b);
    }
  }
  const idx: number[] = [];
  for (let r = 0; r < RINGS.length - 1; r++)
    for (let k = 0; k < N; k++) {
      const a = r * N + k;
      const b = r * N + ((k + 1) % N);
      const a2 = a + N;
      const b2 = b + N;
      idx.push(a, a2, b, b, a2, b2);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const land = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  // the sea: a flat sheet at the water's level over the same rings, knowing how deep it stands everywhere
  const flat = verts.slice();
  for (let i = 1; i < flat.length; i += 3) flat[i] = 0;
  const sgeo = new THREE.BufferGeometry();
  sgeo.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
  sgeo.setAttribute('bed', new THREE.Float32BufferAttribute(beds, 1));
  sgeo.setIndex(idx);
  const sea = new THREE.Mesh(sgeo, waterMaterial);
  sea.frustumCulled = false;
  return [land, sea];
}

/** A strip of ground laid along a line and draped over the terrain (landing strips and their paint). */
export function ribbon(pts: readonly Pt[], width: number, hf: HeightField, lift: number, color: number, opacity = 1): THREE.Mesh {
  // subdivide the polyline so the ribbon drapes over terrain
  const samples: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(len / 8));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      samples.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  samples.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
  const verts: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < samples.length; i++) {
    const [x, z] = samples[i];
    const [px, pz] = samples[Math.max(0, i - 1)];
    const [nx, nz] = samples[Math.min(samples.length - 1, i + 1)];
    let dx = nx - px;
    let dz = nz - pz;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const ox = -dz * width * 0.5;
    const oz = dx * width * 0.5;
    verts.push(x + ox, hf.peek(x + ox, z + oz) + lift, z + oz, x - ox, hf.peek(x - ox, z - oz) + lift, z - oz);
    if (i < samples.length - 1) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
  return new THREE.Mesh(geo, mat);
}

function cloudTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const r = rng(99);
  for (let i = 0; i < 14; i++) {
    const x = 30 + r() * 68;
    const y = 40 + r() * 48;
    const rad = 18 + r() * 24;
    const grd = ctx.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, 'rgba(255,250,240,0.55)');
    grd.addColorStop(1, 'rgba(255,250,240,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** How far the clouds reach either way from the camera (m). */
const CLOUD_REACH = 2200;

function buildClouds(): THREE.Group {
  const g = new THREE.Group();
  const tex = cloudTexture();
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.85, fog: true });
  const r = rng(7);
  for (let i = 0; i < 22; i++) {
    const w = 220 + r() * 260;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.6), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set((r() - 0.5) * 2 * CLOUD_REACH, 430 + r() * 140, (r() - 0.5) * 2 * CLOUD_REACH);
    m.rotation.z = r() * Math.PI;
    g.add(m);
  }
  return g;
}
