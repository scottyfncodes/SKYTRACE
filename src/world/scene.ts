import * as THREE from 'three';
import { rng } from '../core/math';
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
  update(dt: number, t: number, focus: { x: number; z: number }): void;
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
  const fog = new THREE.Fog(PALETTE.fog, 700, 2600);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(62, 1, 1, 4200);

  // sky dome: simple gradient shader with a warm sun glow
  const skyGeo = new THREE.SphereGeometry(3800, 24, 12);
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
  scene.add(buildSkirt(heightField));
  const clouds = buildClouds();
  scene.add(clouds);

  const update = (dt: number, t: number, focus: { x: number; z: number }): void => {
    water.update(t);
    terrain.update(focus.x, focus.z);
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
  const clearFog = new THREE.Color(PALETTE.fog);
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
    fog.near = 90 + 610 * k;
    fog.far = 520 + 2080 * k;
    fog.color.copy(murk).lerp(clearFog, k).lerp(drizzle, o).lerp(peach, warm * 0.45 * clear).lerp(nightFog, night);
    skyMat.uniforms.horizon.value.copy(murk).lerp(clearSky, k).lerp(drizzle, o).lerp(peach, warm * 0.8 * clear).lerp(nightLow, night);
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

/** The cut edge of the country, like a diorama table, read off the coarse grid. */
function buildSkirt(hf: HeightField): THREE.Mesh {
  const wide = hf.coarse();
  const n = COARSE_N - 1;
  const verts: number[] = [];
  const idx: number[] = [];
  const edge = (at: (t: number) => [number, number]) => {
    const base = verts.length / 3;
    for (let t = 0; t <= n; t++) {
      const [i, j] = at(t);
      const x = -WORLD_HALF + i * COARSE;
      const z = -WORLD_HALF + j * COARSE;
      verts.push(x, wide[j * COARSE_N + i] + 0.2, z, x, -90, z);
    }
    for (let t = 0; t < n; t++) {
      const a = base + t * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  };
  edge((t) => [t, 0]);
  edge((t) => [n, t]);
  edge((t) => [n - t, n]);
  edge((t) => [0, n - t]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ color: PALETTE.earth, side: THREE.DoubleSide });
  return new THREE.Mesh(geo, mat);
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
