/**
 * The survey: everything about a piece of ground that takes working out, and
 * none of the drawing. A tile's heights, the colour and the lie (normal) of
 * every vertex, and what grows on it; or the same, every forty metres, for a
 * block of the country seen from afar. Pure, so the work can be done off the
 * main thread (survey.worker.ts) and checked in the tests, and the scene only
 * puts the numbers into meshes.
 */
import * as THREE from 'three';
import { clamp, fbm } from '../core/math';
import { tintFarmland } from './countryside';
import { plantsOf, type Plant, type TilePlants } from './plants';
import { COARSE, COARSE_N, GRID, SIDE, TILE, TILE_CELLS, TILES, badlandsAt, beyond, canyonDist, forestAt, getHeightField, rangeAt, washAt } from './terrain';
import { CANYON, STRIPS, WASH, WORLD_HALF, stripDistance, type StripDef, type Surface } from './worldData';

/** The country seen from afar is drawn in blocks of this many tiles a side. */
export const BLOCK = 4;
export const BLOCKS = Math.ceil(TILES / BLOCK);
/** Coarse cells to a tile's side. */
export const TILE_COARSE = TILE / COARSE;

/** What the ground looks like round a strip of each surface: how far it reaches (m), its colour, and how much of the grass it hides. */
const YARD: Record<Surface, { reach: number; color: number; cover: number }> = {
  tarmac: { reach: 26, color: 0x8fbf52, cover: 0.7 },
  gravel: { reach: 85, color: 0xc7b995, cover: 0.95 },
  grass: { reach: 22, color: 0x9cc457, cover: 0.75 },
  sand: { reach: 34, color: 0xe0d39f, cover: 0.9 },
};

const grassLow = new THREE.Color(0x5fa83a);
const meadow = new THREE.Color(0x92c24c);
const upland = new THREE.Color(0xb5b56a);
const rock = new THREE.Color(0xa0968a);
const crest = new THREE.Color(0x9c958d);
const snow = new THREE.Color(0xf7fafd);
const sand = new THREE.Color(0xe0d39f);
const forestFloor = new THREE.Color(0x3c7a32);
const marsh = new THREE.Color(0x5b7a44);
const cliffA = new THREE.Color(0xc0713f);
const cliffB = new THREE.Color(0xd99a5e);
const cliffC = new THREE.Color(0x9a5233);
const dust = new THREE.Color(0xc9ab7c);
const scratch = new THREE.Color();
// the far country's own ground: tawny fell grass and scree on the range, heather on the moor, the badlands' bands
const fell = new THREE.Color(0x9a8d5e);
const scree = new THREE.Color(0x8c8780);
const heather = new THREE.Color(0x7e6a5c);
const rust = new THREE.Color(0xa65a3a);
const ochre = new THREE.Color(0xc58f58);
const umber = new THREE.Color(0x8a6550);
const buff = new THREE.Color(0xd3ad7e);
const scrub = new THREE.Color(0x98884f);
const washFloor = new THREE.Color(0xcfb58a);
const sstep = (e0: number, e1: number, v: number): number => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * The colour of the ground at a point: its height, its slope (1 - the up part of its normal), and what grows or
 * stands there. `strips`: the strips near enough to colour it (all of them, if not given).
 */
export function groundColour(x: number, z: number, h: number, slope: number, c: THREE.Color, strips: readonly StripDef[] = STRIPS): THREE.Color {
  const f = forestAt(x, z, h);
  const v = fbm(x / 90, z / 90, 2) * 0.5 + 0.5;
  const out = beyond(x, z);
  // the salt marsh is a narrow band along the shore out on the coast, where the flats run down to it
  if (h < 2.5) c.copy(sand);
  else if (h < 7 - 2.8 * out) c.copy(marsh).lerp(sand, 0.3);
  else {
    const t = clamp((h - 7) / 110, 0, 1);
    c.copy(grassLow).lerp(meadow, clamp(v * 1.4, 0, 1)).lerp(upland, Math.pow(t, 1.3));
    if (h > 150) c.lerp(crest, clamp((h - 150) / 80, 0, 1));
  }
  const bad = out > 0 ? badlandsAt(x, z) * out : 0;
  // the patchwork of fields on the open lowland (none in the badlands)
  if (h >= 7 && bad < 0.6) tintFarmland(x, z, h, slope, c, scratch, f);
  if (out > 0) {
    // the range: tawny fell grass going to scree; the moor: heather
    const range = rangeAt(x, z) * out;
    if (range > 0 && h > 120) c.lerp(scratch.copy(fell).lerp(scree, clamp((h - 260) / 120, 0, 1) * (0.6 + 0.4 * v)), range * clamp((h - 120) / 90, 0, 1));
    const moor = clamp((-x - 3150) / 500, 0, 1) * out;
    if (moor > 0) c.lerp(heather, moor * (0.45 + 0.35 * v));
    if (bad > 0) {
      // banded rock where the ground stands steep, a dry scrub on the benches, pale sand along the wash
      const band = Math.sin(h * 0.37 + fbm(x / 60, z / 60, 2) * 1.6);
      scratch.copy(band > 0.55 ? rust : band > 0 ? ochre : band > -0.5 ? umber : buff);
      const wall = clamp((slope - 0.08) * 5, 0, 1);
      c.lerp(scrub, bad * 0.75).lerp(scratch, bad * Math.max(wall, 0.25));
      const w = washAt(x, z);
      c.lerp(washFloor, bad * clamp((WASH.half + 30 - w.d) / 60, 0, 1) * (1 - wall) * 0.8);
    }
  }
  c.lerp(rock, clamp((slope - 0.12) * 3.2, 0, 1) * (1 - 0.5 * bad));
  // snow on the peaks, thinning on the steepest crags. The basin's own Kell wears it lower than the range's tops
  const snowline = 320 + out * (95 + 25 * fbm(x / 300, z / 300, 2));
  if (h > snowline) c.lerp(snow, clamp((h - snowline) / 45, 0, 1) * (1 - clamp((slope - 0.45) * 2, 0, 0.35)));
  c.lerp(forestFloor, f * 0.8);
  // Harrow Gorge: banded sandstone walls and a dusty floor, so the canyon reads from anywhere
  if (x > 560 && x < 940 && z > -480 && z < 420) {
    const cd = canyonDist(x, z).d;
    if (cd < CANYON.rim * 1.35) {
      const band = Math.sin(h * 0.42 + fbm(x / 40, z / 40, 2) * 2.2);
      scratch.copy(band > 0.35 ? cliffA : band > -0.3 ? cliffB : cliffC);
      const wall = clamp((slope - 0.06) * 6, 0, 1) * sstep(CANYON.rim * 1.35, CANYON.floor, cd);
      c.lerp(scratch, wall);
      if (cd < CANYON.floor + 4) c.lerp(dust, 0.75);
    }
  }
  // the worn ground round a strip: the quarry's yard, the beach at the sands, mown grass elsewhere
  for (const st of strips) {
    const yard = YARD[st.surface];
    const d = stripDistance(st, x, z);
    if (d > yard.reach + 30) continue;
    const ragged = yard.reach * (0.75 + 0.5 * v);
    // out in the country a strip is worn into the ground it lies on, not a lawn laid over it
    c.lerp(scratch.setHex(yard.color).lerp(c, 0.55 * out), sstep(ragged, ragged * 0.45, d) * yard.cover);
  }
  // gentle valley shading for a diorama feel
  return c.multiplyScalar(0.92 + 0.12 * clamp(h / 120, 0, 1));
}

/** The colour and lie of a grid of ground. */
export interface Ground {
  /** (nx+1) x (nz+1) vertices, row by row from the north-west corner: r, g, b. */
  colours: Float32Array;
  /** The same vertices' normals: x, y, z. */
  normals: Float32Array;
}

/**
 * Colour a grid of `nx` by `nz` cells from (x0, z0), `step` metres apart, its heights read by `height(i, j)` (which
 * must answer one sample past every edge, for the normals). Coarse ground reads its slopes over a longer run, so
 * a mountainside seen from afar is as rocky as it is close to.
 */
export function paint(x0: number, z0: number, nx: number, nz: number, step: number, height: (i: number, j: number) => number): Ground {
  const v = nx + 1;
  const colours = new Float32Array(v * (nz + 1) * 3);
  const normals = new Float32Array(v * (nz + 1) * 3);
  const c = new THREE.Color();
  // only the strips that come near this piece of ground
  const reach = (st: StripDef): number => st.length / 2 + YARD[st.surface].reach + 40;
  const strips = STRIPS.filter((st) => st.x + reach(st) > x0 && st.x - reach(st) < x0 + nx * step && st.z + reach(st) > z0 && st.z - reach(st) < z0 + nz * step);
  // (a slope over 80 m reads gentler than the same ground over 20 m: steepen the far ground to match)
  const rough = step > GRID ? 1.35 : 1;
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const k = (j * v + i) * 3;
      const h = height(i, j);
      const hx = height(i + 1, j) - height(i - 1, j);
      const hz = height(i, j + 1) - height(i, j - 1);
      const l = Math.hypot(hx, 2 * step, hz);
      normals[k] = -hx / l;
      normals[k + 1] = (2 * step) / l;
      normals[k + 2] = -hz / l;
      groundColour(x0 + i * step, z0 + j * step, h, Math.min(1, (1 - (2 * step) / l) * rough), c, strips);
      colours[k] = c.r;
      colours[k + 1] = c.g;
      colours[k + 2] = c.b;
    }
  return { colours, normals };
}

/** Everything about one tile. */
export interface TileSurvey {
  ti: number;
  tj: number;
  /** SIDE x SIDE heights, one sample past every edge (as HeightField keeps them). */
  heights: Float32Array;
  ground: Ground;
  plants: TilePlants;
}

export function surveyTile(ti: number, tj: number): TileSurvey {
  const hf = getHeightField();
  const heights = hf.tile(ti, tj);
  const at = (i: number, j: number): number => heights[(j + 1) * SIDE + (i + 1)];
  const ground = paint(-WORLD_HALF + ti * TILE, -WORLD_HALF + tj * TILE, TILE_CELLS, TILE_CELLS, GRID, at);
  return { ti, tj, heights, ground, plants: plantsOf(ti, tj) };
}

/** The coarse cells along a block's side (fewer at the country's edge, if the tiles do not divide into blocks). */
export const blockCells = (b: number): number => (Math.min(TILES, (b + 1) * BLOCK) - b * BLOCK) * TILE_COARSE;

/** A block of the country, every forty metres. */
export function surveyBlock(bi: number, bj: number): Ground {
  const wide = getHeightField().coarse();
  const ci = bi * BLOCK * TILE_COARSE;
  const cj = bj * BLOCK * TILE_COARSE;
  const at = (i: number, j: number): number => wide[clamp(cj + j, 0, COARSE_N - 1) * COARSE_N + clamp(ci + i, 0, COARSE_N - 1)];
  return paint(-WORLD_HALF + ci * COARSE, -WORLD_HALF + cj * COARSE, blockCells(bi), blockCells(bj), COARSE, at);
}

// ---------------- plants, packed for the trip between threads
const FIELDS = 9;
const pack = (list: readonly Plant[]): Float32Array => {
  const out = new Float32Array(list.length * FIELDS);
  list.forEach((p, i) => out.set([p.x, p.z, p.y, p.h, p.w, p.turn, p.tint, p.d, p.autumn ? 1 : 0], i * FIELDS));
  return out;
};
const unpack = (a: Float32Array): Plant[] => {
  const out: Plant[] = [];
  for (let k = 0; k < a.length; k += FIELDS) out.push({ x: a[k], z: a[k + 1], y: a[k + 2], h: a[k + 3], w: a[k + 4], turn: a[k + 5], tint: a[k + 6], d: a[k + 7], autumn: a[k + 8] > 0.5 });
  return out;
};
export type PackedPlants = Record<keyof TilePlants, Float32Array>;
export const packPlants = (p: TilePlants): PackedPlants => ({ trees: pack(p.trees), broadleaf: pack(p.broadleaf), hedges: pack(p.hedges), boulders: pack(p.boulders) });
export const unpackPlants = (p: PackedPlants): TilePlants => ({ trees: unpack(p.trees), broadleaf: unpack(p.broadleaf), hedges: unpack(p.hedges), boulders: unpack(p.boulders) });
