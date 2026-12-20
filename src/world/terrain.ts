import { clamp, fbm, lerp, polylineDist, smoothstep } from '../core/math';
import { carveWater, coastDist } from './river';
import { RoadNetwork } from './roads';
import { BADLANDS, BASIN_HALF, CANYON, CLEARINGS, DALE, FLATS, FORESTS, ISLANDS, LAKE, MESAS, MOOR, PEAK, RANGE, RIDGE, RIVER, ROADS, SHELF, STRIPS, SUMMITS, TARN, WASH, WORLD_HALF, WORLD_SIZE, depotPoint, stripCoords } from './worldData';

/** Raw (unflattened) terrain height. */
function rawHeight(x: number, z: number): number {
  const e1 = (fbm(x / 650, z / 650, 4) + 1) / 2;
  const e2 = (fbm(x / 160 + 7.3, z / 160 + 3.1, 3) + 1) / 2;
  let h = 8 + 70 * Math.pow(e1, 1.6) + 14 * e2;
  // ridge line
  const dr = polylineDist(x, z, RIDGE);
  const ridgeNoise = 0.8 + 0.3 * fbm(x / 300 + 11, z / 300 + 5, 2);
  h += 150 * Math.exp(-(dr * dr) / (240 * 240)) * ridgeNoise;
  // eastern hills behind the quarry
  const dq = Math.hypot(x - 1000, z - 420);
  h += 40 * Math.exp(-(dq * dq) / (330 * 330));
  // Mount Kell: a craggy peak on the ridge
  const dp = Math.hypot(x - PEAK.x, z - PEAK.z);
  const crag = 0.85 + 0.3 * fbm(x / 90 + 2.2, z / 90 - 4.1, 3);
  h += PEAK.h * Math.exp(-(dp * dp) / (PEAK.r * PEAK.r)) * crag;
  return h;
}

/** Distance from the canyon's centre line (m) and how far along it, 0 at the south mouth to 1 at the north end. */
export function canyonDist(x: number, z: number): { d: number; along: number } {
  const pts = CANYON.pts;
  let best = Infinity;
  let along = 0;
  let run = 0;
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const dx = pts[i + 1][0] - ax;
    const dz = pts[i + 1][1] - az;
    const l = Math.hypot(dx, dz);
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (l * l), 0, 1);
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) {
      best = d;
      along = (run + t * l) / total;
    }
    run += l;
  }
  return { d: best, along };
}

/** Cut Harrow Gorge into the plateau: a flat floor, steep walls, a raised rim. */
function carveCanyon(h: number, x: number, z: number): number {
  // cheap reject: the gorge lives in a box on the east side
  if (x < 560 || x > 940 || z < -480 || z > 420) return h;
  const { d, along } = canyonDist(x, z);
  if (d > CANYON.rim * 2.2) return h;
  // the floor leaves the quarry level with it and drops steadily toward the mine
  const floor = lerp(CANYON.mouth, CANYON.head, clamp((along - CANYON.rampFrom) / (CANYON.rampTo - CANYON.rampFrom), 0, 1));
  // the rim: a lip standing above the plateau, ragged
  const rim = CANYON.rimLift * Math.exp(-((d - CANYON.rim * 1.1) ** 2) / (34 * 34)) * (0.8 + 0.4 * fbm(x / 70 + 3.3, z / 70 - 1.7, 2));
  const walls = h + rim;
  // walls: steep, with a little rubble at the foot
  const k = smoothstep(CANYON.rim, CANYON.floor, d);
  const fade = smoothstep(1.06, 0.97, along);
  return lerp(h, lerp(walls, floor + 2 * fbm(x / 25, z / 25, 2), Math.pow(k, 0.8)), fade);
}

/**
 * 0 in the basin, rising to 1 a little way out of it: nothing that shapes the country beyond reaches into the valley.
 * Where the rise begins wanders, so the country meets the basin along a ragged line rather than a ruled one.
 */
export function beyond(x: number, z: number): number {
  const m = Math.max(Math.abs(x), Math.abs(z));
  if (m <= BASIN_HALF) return 0;
  if (m >= BASIN_HALF + 700) return 1;
  const start = BASIN_HALF + 400 * clamp(0.5 + 1.4 * fbm(x / 520 + 7.3, z / 520 - 2.1, 3), 0, 1);
  return smoothstep(start, start + 300, m);
}

/** How much of the Harrow Badlands a point is in (0..1). */
export const badlandsAt = (x: number, z: number): number => smoothstep(BADLANDS.west, BADLANDS.full, x) * smoothstep(BADLANDS.south, BADLANDS.south - 450, z);

/** How much of the Kell Range a point is in (0..1): the mountains lower to a high plateau toward the badlands. */
export function rangeAt(x: number, z: number): number {
  // the foot of the range wanders in and out along its length
  const front = 260 * fbm(x / 900 + 1.7, 3.9, 3);
  return smoothstep(RANGE.from + front, RANGE.full + front, z) * (1 - 0.7 * smoothstep(700, 2000, x));
}

/** Hard bands of rock, softened at the lip: the stepped walls of the badlands. */
function terrace(h: number, step: number): number {
  const t = h / step;
  const f = t - Math.floor(t);
  return (Math.floor(t) + smoothstep(0.62, 1, f)) * step;
}

/** How far a point is from the line of Redwater Wash (m), and the height of its floor there. */
export function washAt(x: number, z: number): { d: number; floor: number } {
  const pts = WASH.pts;
  let best = Infinity;
  let floor = WASH.floor[0];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const dx = pts[i + 1][0] - ax;
    const dz = pts[i + 1][1] - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) {
      best = d;
      floor = lerp(WASH.floor[i], WASH.floor[i + 1], t);
    }
  }
  return { d: best, floor };
}

/** How far into a mesa's top a point is (negative) or out from its rim (positive), in metres. */
function mesaDist(m: (typeof MESAS)[number], x: number, z: number): number {
  const c = Math.cos(m.turn);
  const sn = Math.sin(m.turn);
  const u = (x - m.x) * c + (z - m.z) * sn;
  const v = -(x - m.x) * sn + (z - m.z) * c;
  const e = Math.hypot(u / m.rx, v / m.rz);
  return (e - 1) * Math.min(m.rx, m.rz);
}

/** How far the shelf reaches into the land round it, in the direction of a point (by the compass, interpolated). */
function shelfBlend(x: number, z: number): number {
  const a = Math.atan2(x - SHELF.x, -(z - SHELF.z));
  const f = (((a / (Math.PI / 4)) % 8) + 8) % 8;
  const i = Math.floor(f);
  return lerp(SHELF.blend[i], SHELF.blend[(i + 1) % 8], f - i);
}

/** The country beyond the basin: the Kell Range, the Dale, the badlands and their mesas, the coast and the Skerries. */
function country(h: number, x: number, z: number): number {
  const k = beyond(x, z);
  if (k <= 0) return h;
  let c = h;
  // the Kell Range: a ridged mass, and its summits
  const north = rangeAt(x, z);
  if (north > 0) {
    const ridged = 1 - Math.abs(fbm(x / 720 + 4.1, z / 720 - 2.3, 4));
    c += RANGE.h * north * (0.3 + 1.1 * ridged ** 2.2);
    for (const m of SUMMITS) {
      const d = Math.hypot(x - m.x, z - m.z);
      if (d > m.r * 2.6) continue;
      c += m.h * Math.exp(-(d * d) / (m.r * m.r)) * (0.85 + 0.3 * fbm(x / 110 - m.x, z / 110 + m.z, 3)) * smoothstep(-900, -1600, z);
    }
  }
  // the Dale: broad and low, farmed from side to side
  const dale = smoothstep(DALE.east, DALE.west, x) * smoothstep(DALE.north - 500, DALE.north, z) * smoothstep(DALE.south + 600, DALE.south, z);
  if (dale > 0) c = lerp(c, 16 + Math.max(0, c - 8) * 0.38, dale);
  // the Westmoor: the Dale's far side, a long rise to open moor
  const moor = smoothstep(MOOR.from, MOOR.full, x + 180 * fbm(4.4, z / 700 - 2.6, 2));
  if (moor > 0) c += MOOR.h * moor * (0.75 + 0.5 * fbm(x / 400 - 6.1, z / 400 + 3.3, 3));
  // the badlands: a plateau cut into terraces, gullied, with mesas standing out of it
  const bad = badlandsAt(x, z);
  if (bad > 0) {
    const gully = smoothstep(0.1, 0, Math.abs(fbm(x / 380 + 9.2, z / 380 - 4.4, 3)));
    const plateau = BADLANDS.plateau + 42 * fbm(x / 520 - 3.7, z / 520 + 1.9, 3) - 55 * gully;
    c = lerp(c, terrace(Math.max(plateau, 12), 17), bad);
  }
  // Redwater Wash, cut through the terraces
  if (x > 1700 && z < 800) {
    const w = washAt(x, z);
    if (w.d < WASH.half + WASH.blend) c = lerp(c, w.floor + 1.5 * fbm(x / 40, z / 40, 2), smoothstep(WASH.half + WASH.blend, WASH.half, w.d) ** 0.8);
  }
  for (const m of MESAS) {
    if (Math.abs(x - m.x) > m.rx + m.blend + 10 || Math.abs(z - m.z) > m.rx + m.blend + 10) continue;
    const d = mesaDist(m, x, z);
    if (d < m.blend) c = lerp(c, m.alt + (d < 0 ? 0 : 3 * fbm(x / 30, z / 30, 2)), smoothstep(m.blend, 0, d) ** 0.7);
  }
  // the coast: a low plain running down to the sea, and the sea floor beyond
  const sd = coastDist(x, z);
  if (sd > -1100) {
    c = lerp(c, Math.min(c, 3 + Math.max(0, -sd) * 0.05), smoothstep(-1100, -150, sd));
    c = lerp(c, -9, smoothstep(-30, 180, sd));
  }
  for (const i of ISLANDS) {
    const d = Math.hypot(x - i.x, z - i.z);
    if (d > i.r * 1.4) continue;
    const top = i.h * (0.75 + 0.35 * fbm(x / 60 + i.x, z / 60 - i.z, 3));
    c = Math.max(c, lerp(-9, top, smoothstep(i.r * 1.35, i.r * 0.5, d)));
  }
  // the Kell Shelf, and the tarn on it
  const ds = Math.hypot(x - SHELF.x, z - SHELF.z);
  const reach = SHELF.r + 400;
  if (ds < reach) {
    const b = shelfBlend(x, z);
    c = lerp(c, SHELF.alt, smoothstep(SHELF.r + b, SHELF.r, ds));
    const dt = Math.hypot(x - TARN.x, z - TARN.z);
    c = lerp(c, TARN.alt - 6, smoothstep(TARN.r + 30, TARN.r - 35, dt));
  }
  return lerp(h, c, k);
}

/** The land as it lies: hills, the gorge, the lake, the river valley, and the levelled places. */
function landAt(x: number, z: number): number {
  let h = country(carveCanyon(rawHeight(x, z), x, z), x, z);
  // lake
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  h = lerp(h, -6, smoothstep(LAKE.r + 60, LAKE.r - 30, dl));
  // river valley
  const dRiver = polylineDist(x, z, RIVER);
  h = lerp(h, h * 0.5, smoothstep(340, 70, dRiver)); // broad valley
  // flat regions
  for (const f of FLATS) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < f.r + f.blend) {
      const target = flatTarget(f);
      h = lerp(h, target, smoothstep(f.r + f.blend, f.r, d));
    }
  }
  // the water last: the river in its bends, the Beck, the beaches. A levelled place ends at the bank.
  return carveWater(h, x, z);
}

/** The landing strips: graded ground (level, or a steady slope), eased back into the terrain around it. */
function gradeStrips(h: number, x: number, z: number): number {
  for (const s of STRIPS) {
    if (Math.abs(x - s.x) + Math.abs(z - s.z) > s.length + s.blend + 60) continue;
    const c = stripCoords(s, x, z);
    const half = s.length / 2 + STRIP_APRON;
    const d = Math.hypot(Math.max(0, Math.abs(c.along) - half), Math.max(0, Math.abs(c.across) - s.width / 2 - STRIP_APRON));
    if (d >= s.blend) continue;
    h = lerp(h, s.alt + s.slope * clamp(c.along, -half, half), smoothstep(s.blend, 0, d));
  }
  return h;
}

/** The ground is levelled this far beyond a road's edge, a little below the road surface (m). */
export const ROAD_SHOULDER = 16;
/** ...and eased back to the lie of the land over this much more (m). */
export const ROAD_BATTER = 14;
/** The levelled ground sits this far under the road surface, so the road is always the top (m). */
export const ROAD_BED = 0.35;

let network: RoadNetwork | null = null;
/** The roads as built: engineered over the land as it lay before them. */
export function getRoads(): RoadNetwork {
  if (!network) network = new RoadNetwork(ROADS, landBeforeRoads);
  return network;
}

/** The ground as it lay before the roads were cut into it. */
export function landBeforeRoads(x: number, z: number): number {
  return gradeStrips(landAt(x, z), x, z);
}

/** Cuttings and embankments: the ground along a road is brought to the road's height. Nothing is done under a bridge. */
function gradeRoads(h: number, x: number, z: number): number {
  const bed = getRoads().bed(x, z, ROAD_SHOULDER, ROAD_BATTER);
  if (!bed) return h;
  return lerp(h, bed.h - ROAD_BED, smoothstep(ROAD_SHOULDER + ROAD_BATTER, ROAD_SHOULDER, bed.edge));
}

export function heightAt(x: number, z: number): number {
  // the strips first, then the roads: a road is built up to a strip's apron, not buried by it
  return gradeRoads(gradeStrips(landAt(x, z), x, z), x, z);
}

/** The graded ground runs this far past the edges of a strip's surface (m). */
export const STRIP_APRON = 15;
/** Trees are felled this far beyond each end of a strip, along its line (m). */
export const STRIP_CUT = 70;

/** 1 where trees may stand, 0 on a strip and in the lane felled beyond each end of it. */
function stripClearing(x: number, z: number): number {
  let k = 1;
  for (const s of STRIPS) {
    const cut = s.cut ?? STRIP_CUT;
    if (Math.abs(x - s.x) + Math.abs(z - s.z) > s.length + cut * 2 + 80) continue;
    const c = stripCoords(s, x, z);
    const d = Math.hypot(Math.max(0, Math.abs(c.along) - s.length / 2 - cut), Math.max(0, Math.abs(c.across) - s.width / 2 - 10));
    k = Math.min(k, smoothstep(4, 20, d));
    // and round the freight shed beside it
    const p = depotPoint(s);
    k = Math.min(k, smoothstep(16, 28, Math.hypot(x - p.x, z - p.z)));
  }
  return k;
}

const flatCache = new Map<string, number>();
function flatTarget(f: { x: number; z: number; alt?: number }): number {
  if (f.alt !== undefined) return f.alt;
  const key = `${f.x},${f.z}`;
  let v = flatCache.get(key);
  if (v === undefined) {
    let h = rawHeight(f.x, f.z);
    const dRiver = polylineDist(f.x, f.z, RIVER);
    h = lerp(h, h * 0.55, smoothstep(320, 80, dRiver));
    v = Math.max(h, 6);
    flatCache.set(key, v);
  }
  return v;
}

/** 0..1 forest density. */
export function forestAt(x: number, z: number, ground?: number): number {
  let m = 0;
  for (const f of FORESTS) {
    const d = Math.hypot(x - f.x, z - f.z);
    // (the ragged edge never reaches past 1.1 times the radius)
    if (d >= f.r * 1.1) continue;
    const edge = f.r * (0.85 + 0.25 * fbm(x / 120 + f.x, z / 120 + f.z, 2));
    m = Math.max(m, f.s * smoothstep(edge, edge * 0.6, d));
  }
  // (most of the country is not forest: nothing below can make it so)
  if (m <= 0.001) return 0;
  for (const c of CLEARINGS) {
    const d = Math.hypot(x - c.x, z - c.z);
    m *= smoothstep(c.r * 0.7, c.r * 1.15, d);
  }
  const dRiver = polylineDist(x, z, RIVER);
  m *= smoothstep(25, 60, dRiver);
  if (x > 560 && x < 940 && z > -480 && z < 420) m *= smoothstep(40, 90, canyonDist(x, z).d);
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  m *= smoothstep(LAKE.r + 10, LAKE.r + 50, dl);
  m *= stripClearing(x, z);
  if (m <= 0.001) return 0;
  // felled along the roads
  const road = getRoads().nearest(x, z, 30);
  if (road) m *= smoothstep(road.road.def.width / 2 + 4, road.road.def.width / 2 + 11, Math.abs(road.d));
  if (m <= 0.001) return 0;
  const h = ground ?? heightAt(x, z);
  if (h <= 3) return 0;
  // thin out above the ridge crest
  m *= 1 - smoothstep(170, 230, h);
  return clamp(m, 0, 1);
}

/**
 * The ground as a grid, for fast lookups at runtime (the vehicles, the props, the map). The country is far too
 * big to work out in one go on a phone, so the grid is kept in tiles, each worked out the first time anything
 * asks for a height on it. Its samples sit on the drawn terrain's vertices, so wheels meet the ground that is drawn.
 */
/** Metres between samples. */
export const GRID = 10;
/** A tile is this many metres across, this many samples to a side (and one more to close it). */
export const TILE = 400;
export const TILE_CELLS = TILE / GRID;
/** Tiles to a side of the country. */
export const TILES = WORLD_SIZE / TILE;
/** The coarse grid the whole country is drawn from at a distance, and painted on the map from (m between samples). */
export const COARSE = 40;
export const COARSE_N = WORLD_SIZE / COARSE + 1;
/** A tile's heights carry one sample more all round than the tile needs, so its edges have neighbours. */
export const SIDE = TILE_CELLS + 3;

export class HeightField {
  readonly step = GRID;
  /** Samples to a side of the whole country. */
  readonly n = WORLD_SIZE / GRID + 1;
  private readonly tiles: (Float32Array | undefined)[] = new Array(TILES * TILES);
  private wide: Float32Array | null = null;
  /** How many tiles have been worked out so far. */
  worked = 0;

  /** Has this tile been worked out yet? */
  has(ti: number, tj: number): boolean {
    return !!this.tiles[tj * TILES + ti];
  }

  /** A tile's heights, row by row from its north-west corner, with the extra sample all round (SIDE x SIDE). */
  tile(ti: number, tj: number): Float32Array {
    const k = tj * TILES + ti;
    let t = this.tiles[k];
    if (t) return t;
    t = new Float32Array(SIDE * SIDE);
    const x0 = -WORLD_HALF + ti * TILE - GRID;
    const z0 = -WORLD_HALF + tj * TILE - GRID;
    for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) t[j * SIDE + i] = heightAt(x0 + i * GRID, z0 + j * GRID);
    this.tiles[k] = t;
    this.worked++;
    return t;
  }

  /** Take a tile's heights worked out elsewhere (the survey's worker): the same numbers, without the work. */
  adopt(ti: number, tj: number, heights: Float32Array): void {
    const k = tj * TILES + ti;
    if (this.tiles[k] || heights.length !== SIDE * SIDE) return;
    this.tiles[k] = heights;
    this.worked++;
  }

  /**
   * A height for putting something on the ground at a point, without working out a tile for it: from the grid
   * where the tile is in hand, otherwise straight from the land.
   */
  peek(x: number, z: number): number {
    const ti = clamp(Math.floor((x + WORLD_HALF) / TILE), 0, TILES - 1);
    const tj = clamp(Math.floor((z + WORLD_HALF) / TILE), 0, TILES - 1);
    return this.has(ti, tj) ? this.sample(x, z) : heightAt(x, z);
  }

  /** The height at sample (i, j) of the whole country's grid. */
  at(i: number, j: number): number {
    const ti = clamp(Math.floor(i / TILE_CELLS), 0, TILES - 1);
    const tj = clamp(Math.floor(j / TILE_CELLS), 0, TILES - 1);
    return this.tile(ti, tj)[(j - tj * TILE_CELLS + 1) * SIDE + (i - ti * TILE_CELLS + 1)];
  }

  sample(x: number, z: number): number {
    const fx = clamp((x + WORLD_HALF) / GRID, 0, this.n - 1.001);
    const fz = clamp((z + WORLD_HALF) / GRID, 0, this.n - 1.001);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const ti = Math.min(Math.floor(i / TILE_CELLS), TILES - 1);
    const tj = Math.min(Math.floor(j / TILE_CELLS), TILES - 1);
    const t = this.tile(ti, tj);
    const k = (j - tj * TILE_CELLS + 1) * SIDE + (i - ti * TILE_CELLS + 1);
    return lerp(lerp(t[k], t[k + 1], tx), lerp(t[k + SIDE], t[k + SIDE + 1], tx), tz);
  }

  /** Approximate surface normal (y-up) via central differences. */
  normal(x: number, z: number): [number, number, number] {
    const e = this.step;
    const hx = this.sample(x + e, z) - this.sample(x - e, z);
    const hz = this.sample(x, z + e) - this.sample(x, z - e);
    const nx = -hx;
    const ny = 2 * e;
    const nz = -hz;
    const l = Math.hypot(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  }

  /** Take the coarse grid worked out elsewhere. */
  adoptCoarse(w: Float32Array): void {
    if (!this.wide && w.length === COARSE_N * COARSE_N) this.wide = w;
  }

  /** The whole country every forty metres (COARSE_N x COARSE_N), worked out once. */
  coarse(): Float32Array {
    if (this.wide) return this.wide;
    const w = new Float32Array(COARSE_N * COARSE_N);
    for (let j = 0; j < COARSE_N; j++) for (let i = 0; i < COARSE_N; i++) w[j * COARSE_N + i] = heightAt(-WORLD_HALF + i * COARSE, -WORLD_HALF + j * COARSE);
    this.wide = w;
    return w;
  }

  /** A height from the coarse grid: good enough at a distance, and it never works out a tile. */
  coarseSample(x: number, z: number): number {
    const w = this.coarse();
    const fx = clamp((x + WORLD_HALF) / COARSE, 0, COARSE_N - 1.001);
    const fz = clamp((z + WORLD_HALF) / COARSE, 0, COARSE_N - 1.001);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const k = j * COARSE_N + i;
    return lerp(lerp(w[k], w[k + 1], fx - i), lerp(w[k + COARSE_N], w[k + COARSE_N + 1], fx - i), fz - j);
  }
}

let shared: HeightField | null = null;
export function getHeightField(): HeightField {
  if (!shared) shared = new HeightField();
  return shared;
}
