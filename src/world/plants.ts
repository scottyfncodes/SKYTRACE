/**
 * What grows and lies on the land, tile by tile: the forest's trees, broadleaf
 * at the forest edges and along the hedges, the hedgerows round the fields,
 * boulders on the steep ground. Each is placed by a number drawn from where it
 * stands, so a tile is planted the same whenever it is first looked at and
 * felling in one place never moves a tree anywhere else. Pure: the scene draws
 * these lists, and an aeroplane hits the same trees the scene draws.
 */
import { clamp, rng } from '../core/math';
import { CELL_D, CELL_W, FIELD_ANGLE, isFarmland } from './countryside';
import { forestAt, getHeightField, getRoads, TILE, TILES } from './terrain';
import { STRIPS, WORLD_HALF, keepClear as clearOfStrips, stripCoords } from './worldData';

export interface Plant {
  x: number;
  z: number;
  /** Ground height under it (m). */
  y: number;
  /** Height and spread (m). */
  h: number;
  w: number;
  turn: number;
  /** 0..1, for its colour. */
  tint: number;
  /** How thick the forest is where it stands (trees), or 0. */
  d: number;
  autumn: boolean;
}

export interface TilePlants {
  trees: Plant[];
  broadleaf: Plant[];
  hedges: Plant[];
  boulders: Plant[];
}

/** A number for a point of a grid and a purpose, the same every time. */
const seed = (i: number, j: number, k: number): number => ((Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) >>> 0) + 1;

/** Nothing is planted or left lying on a strip, in the way in to one, or on a road. */
const keepClear = (x: number, z: number, side: number, lane: number): boolean => clearOfStrips(x, z, side, lane) || !!getRoads().nearest(x, z, 11);

/** The forest is a jittered grid this far apart (m). */
const SPACING = 12;
/** Trees thinner than this are not drawn: how thick a forest stands is how many of its trees grow. */
const THIN = 0.12;
const DENSITY = 0.86;

/**
 * Where a strip's approach was cut through a wood (a strip with its own `cut`), it is kept cut: a tree that would
 * stand above a one-in-ten climb from just inside the threshold, within the lane and a little past the felled
 * length, is not there.
 */
function inTheWay(x: number, z: number, top: number): boolean {
  for (const s of STRIPS) {
    if (s.cut === undefined) continue;
    const c = stripCoords(s, x, z);
    const out = Math.abs(c.along) - s.length / 2;
    if (out < 0 || out > s.cut + 120 || Math.abs(c.across) > s.width / 2 + 16) continue;
    const end = Math.sign(c.along);
    const threshold = s.alt + s.slope * end * (s.length / 2 - 22);
    if (top >= threshold + (out + 22) * 0.1 - 0.5) return true;
  }
  return false;
}

const done = new Map<number, TilePlants>();

/** The bounds of tile (ti, tj): its west and north edges. */
const origin = (ti: number, tj: number): { x0: number; z0: number } => ({ x0: -WORLD_HALF + ti * TILE, z0: -WORLD_HALF + tj * TILE });

/** Everything that grows on a tile, worked out the first time it is asked for. */
export function plantsOf(ti: number, tj: number): TilePlants {
  const key = tj * TILES + ti;
  const seen = done.get(key);
  if (seen) return seen;
  const hf = getHeightField();
  const { x0, z0 } = origin(ti, tj);
  const out: TilePlants = { trees: [], broadleaf: [], hedges: [], boulders: [] };
  const slopeAt = (x: number, z: number): number => 1 - hf.normal(x, z)[1];
  const inside = (x: number, z: number): boolean => x >= x0 && x < x0 + TILE && z >= z0 && z < z0 + TILE;

  // the forest: one candidate to each grid square, kept or not by how thick the forest is there
  const g0 = Math.floor(x0 / SPACING);
  const h0 = Math.floor(z0 / SPACING);
  const n = Math.ceil(TILE / SPACING) + 1;
  for (let gj = h0; gj < h0 + n; gj++)
    for (let gi = g0; gi < g0 + n; gi++) {
      const r = rng(seed(gi, gj, 1));
      const x = (gi + r()) * SPACING;
      const z = (gj + r()) * SPACING;
      if (!inside(x, z)) continue;
      const grows = r();
      const h = 8 + r() * 9;
      const tree: Plant = { x, z, y: 0, h, w: 3 + r() * 2.2 + h * 0.12, turn: r() * Math.PI * 2, tint: r(), d: 0, autumn: r() < 0.12 };
      // a cheap look first: most of the country is not forest
      if (grows > 0.95 * DENSITY) continue;
      const y = hf.sample(x, z);
      tree.d = forestAt(x, z, y);
      if (tree.d <= THIN || grows >= tree.d * 0.95 * DENSITY || inTheWay(x, z, y + h * 0.85)) continue;
      tree.y = y;
      out.trees.push(tree);
    }

  // broadleaf softening the forest edges
  const B = 26;
  for (let gj = Math.floor(z0 / B); gj < Math.floor(z0 / B) + TILE / B + 1; gj++)
    for (let gi = Math.floor(x0 / B); gi < Math.floor(x0 / B) + TILE / B + 1; gi++) {
      const r = rng(seed(gi, gj, 2));
      const x = (gi + r()) * B;
      const z = (gj + r()) * B;
      if (!inside(x, z) || r() > 0.55) continue;
      const y = hf.sample(x, z);
      const f = forestAt(x, z, y);
      if (f < 0.02 || f > 0.5 || y < 3 || keepClear(x, z, 30, 220)) continue;
      const s = 6 + r() * 7;
      out.broadleaf.push({ x, z, y: y - 0.2, h: s, w: s * 0.8, turn: r() * 6, tint: r(), d: 0, autumn: r() < 0.15 });
    }

  // hedgerows: low bushes along the field edges that cross this tile, with a tree every so often
  const COS = Math.cos(FIELD_ANGLE);
  const SIN = Math.sin(FIELD_ANGLE);
  const corners = [
    [x0, z0],
    [x0 + TILE, z0],
    [x0, z0 + TILE],
    [x0 + TILE, z0 + TILE],
  ];
  const as = corners.map(([x, z]) => (x * COS + z * SIN) / CELL_W);
  const bs = corners.map(([x, z]) => (-x * SIN + z * COS) / CELL_D);
  for (let i = Math.floor(Math.min(...as)) - 1; i <= Math.ceil(Math.max(...as)); i++)
    for (let j = Math.floor(Math.min(...bs)) - 1; j <= Math.ceil(Math.max(...bs)); j++)
      for (const edge of [0, 1]) {
        const r = rng(seed(i, j, 3 + edge));
        // not every boundary is hedged: gaps and gates
        const gated = r() < 0.25;
        const len = edge === 0 ? CELL_W : CELL_D;
        for (let s = 0; s < len; s += 4.5) {
          const a = edge === 0 ? i * CELL_W + s : i * CELL_W;
          const b = edge === 0 ? j * CELL_D : j * CELL_D + s;
          const x = a * COS - b * SIN;
          const z = a * SIN + b * COS;
          const sx = r();
          const sy = r();
          const sz = r();
          const gap = r();
          const tree = r();
          const k = r();
          if (!inside(x, z) || gated || gap < 0.12) continue;
          const y = hf.sample(x, z);
          if (!isFarmland(x, z, y, slopeAt(x, z)) || keepClear(x, z, 8, 30)) continue;
          out.hedges.push({ x, z, y: y + 0.4, h: 1.6 + sy * 1.2, w: 3 + sx * 1.5, turn: sz * 6, tint: k, d: 0, autumn: false });
          if (tree < 0.08 && !keepClear(x, z, 30, 220)) {
            const t = 7 + k * 6;
            out.broadleaf.push({ x, z, y: y - 0.2, h: t, w: t * 0.75, turn: sz * 6, tint: sx, d: 0, autumn: false });
          }
        }
      }

  // boulders on the steep ground
  const R = 22;
  for (let gj = Math.floor(z0 / R); gj < Math.floor(z0 / R) + TILE / R + 1; gj++)
    for (let gi = Math.floor(x0 / R); gi < Math.floor(x0 / R) + TILE / R + 1; gi++) {
      const r = rng(seed(gi, gj, 5));
      const x = (gi + r()) * R;
      const z = (gj + r()) * R;
      if (!inside(x, z) || r() > 0.3) continue;
      const y = hf.sample(x, z);
      if (y < 8 || slopeAt(x, z) < 0.1) continue;
      if (forestAt(x, z, y) > 0.5 || keepClear(x, z, 20, 60)) continue;
      const s = 1.2 + r() * r() * 5;
      out.boulders.push({ x, z, y: y + s * 0.15, h: s * (0.5 + r() * 0.4), w: s * (0.8 + r() * 0.5), turn: r() * 6, tint: r(), d: 0, autumn: false });
    }
  done.set(key, out);
  return out;
}

/** Take a tile's plants worked out elsewhere (the survey's worker): the same plants, without the work. */
export function adoptPlants(ti: number, tj: number, p: TilePlants): void {
  const key = tj * TILES + ti;
  if (!done.has(key)) done.set(key, p);
}

/** Has this tile been planted yet? */
export const planted = (ti: number, tj: number): boolean => done.has(tj * TILES + ti);

/** The tile a point is on. */
export const tileOf = (x: number, z: number): { ti: number; tj: number } => ({
  ti: clamp(Math.floor((x + WORLD_HALF) / TILE), 0, TILES - 1),
  tj: clamp(Math.floor((z + WORLD_HALF) / TILE), 0, TILES - 1),
});

/** The top of the tallest tree over a point (0: open ground). An aeroplane that goes lower than this hits it. */
export function treeTop(x: number, z: number): number {
  let top = 0;
  const { ti, tj } = tileOf(x, z);
  // a tree's crown reaches a few metres from its trunk: the tile beside can hold the one that matters
  const fx = (x + WORLD_HALF) / TILE - ti;
  const fz = (z + WORLD_HALF) / TILE - tj;
  const near = 12 / TILE;
  for (let i = ti - (fx < near ? 1 : 0); i <= ti + (fx > 1 - near ? 1 : 0); i++)
    for (let j = tj - (fz < near ? 1 : 0); j <= tj + (fz > 1 - near ? 1 : 0); j++) {
      if (i < 0 || j < 0 || i >= TILES || j >= TILES) continue;
      for (const t of byCell(i, j, x, z)) if (t.h * 0.85 > top && Math.hypot(t.x - x, t.z - z) < t.w * 0.6) top = t.h * 0.85;
    }
  return top;
}

/** A tile's trees filed by sixteen-metre square, for the lookup above. */
const CELL = 16;
const files = new Map<number, Map<number, Plant[]>>();
function byCell(ti: number, tj: number, x: number, z: number): Plant[] {
  let f = files.get(tj * TILES + ti);
  if (!f) {
    f = new Map();
    for (const t of plantsOf(ti, tj).trees) {
      const k = Math.floor(t.x / CELL) * 4096 + Math.floor(t.z / CELL);
      const list = f.get(k);
      if (list) list.push(t);
      else f.set(k, [t]);
    }
    files.set(tj * TILES + ti, f);
  }
  const out: Plant[] = [];
  const ci = Math.floor(x / CELL);
  const cj = Math.floor(z / CELL);
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const t of f.get(i * 4096 + j) ?? []) out.push(t);
  return out;
}
