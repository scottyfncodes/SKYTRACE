/**
 * The Varrow, as a boat meets it. The river swings down its valley; the deep
 * water runs on the outside of every bend and a bar builds on the inside, the
 * crossings between bends are shallower, one reach is a ford and one is the
 * Narrows. The lake drains to it down the Beck. This is where all of that is
 * cut into the land, and where the stream is read back. Pure: no rendering.
 */
import { clamp, lerp, smoothstep } from '../core/math';
import { resample } from './roads';
import { BECK, COAST, ESTUARY, LAKE, LANDINGS, RIVER_COURSE, type LandingDef, type Pt } from './worldData';

/** Half the river's width from bank to bank on an ordinary reach (m). */
export const HALF_WIDTH = 30;
/** The banks ease back into the land over this far beyond the water's edge (m). */
const BANK = 46;
/** The ground stands this high at the water's edge at the ordinary level (m). */
const LIP = 0.5;
/** Depth in the pool on the outside of a bend, at a crossing between two bends, and on top of a bar (m). */
const POOL = 3.7;
const CROSSING = 2.3;
const BAR = 0.95;
/** A bend this tight or tighter has a full bar on its inside (m). */
const BAR_RADIUS = 115;


/** The Beck is a cut: narrow, even, and deep enough. */
export const BECK_HALF = 18;
const BECK_DEPTH = 2.5;

export interface RiverPoint {
  x: number;
  z: number;
  /** Metres down the river from the top of the map. */
  s: number;
  /** Downstream, unit. */
  tx: number;
  tz: number;
  /** How hard it bends here (1/m): positive bends left, looking downstream. */
  k: number;
}

/** A curve through the points (Catmull-Rom), `n` steps to a span. */
function through(pts: readonly Pt[], n = 12): Pt[] {
  const p = [[2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]] as const, ...pts, [2 * pts[pts.length - 1][0] - pts[pts.length - 2][0], 2 * pts[pts.length - 1][1] - pts[pts.length - 2][1]] as const];
  const out: Pt[] = [];
  for (let i = 1; i < p.length - 2; i++) {
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const at = (c: 0 | 1): number => 0.5 * (2 * p[i][c] + (p[i + 1][c] - p[i - 1][c]) * t + (2 * p[i - 1][c] - 5 * p[i][c] + 4 * p[i + 1][c] - p[i + 2][c]) * t * t + (3 * p[i][c] - p[i - 1][c] - 3 * p[i + 1][c] + p[i + 2][c]) * t * t * t);
      out.push([at(0), at(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Stations are this far apart along the river (m). */
const STEP = 10;

/** Ease a line's corners: each point drawn toward its neighbours for `reach` stations either side. The ends stay put. */
function ease(line: readonly { x: number; z: number }[], reach: number): Pt[] {
  return line.map((p, i): Pt => {
    const r = Math.min(reach, i, line.length - 1 - i);
    let x = 0;
    let z = 0;
    for (let j = i - r; j <= i + r; j++) {
      x += line[j].x;
      z += line[j].z;
    }
    return r > 0 ? [x / (2 * r + 1), z / (2 * r + 1)] : [p.x, p.z];
  });
}

type Station = { x: number; z: number; s: number };

/** A smooth line through the points, a station every `STEP` metres: a curve through them, eased so a bend is an arc a boat can hold. */
const smooth = (pts: readonly Pt[]): Station[] => resample(ease(resample(ease(resample(through(pts), STEP), 3), STEP), 3), STEP);

/** Which way the river runs at each station, and how hard it turns there. */
function finish(line: readonly Station[]): RiverPoint[] {
  const out = line.map((p, i): RiverPoint => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: p.x, z: p.z, s: p.s, tx: (b.x - a.x) / l, tz: (b.z - a.z) / l, k: 0 };
  });
  // how hard it turns, over a boat length or two either side
  const span = 2;
  for (let i = span; i < out.length - span; i++) {
    const a = out[i - span];
    const b = out[i + span];
    // turning left on the map (x east, z south) is the tangent swinging from +x toward -z
    out[i].k = Math.atan2(-(a.tx * b.tz - a.tz * b.tx), a.tx * b.tx + a.tz * b.tz) / (b.s - a.s);
  }
  return out;
}

const build = (pts: readonly Pt[]): RiverPoint[] => finish(smooth(pts));

/** The nearest point to (x, z) on a run of stations. */
function onLine(line: readonly Station[], x: number, z: number): { x: number; z: number } {
  let best = { x: line[0].x, z: line[0].z };
  let bd = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i];
    const b = line[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < bd) {
      bd = d;
      best = { x: px, z: pz };
    }
  }
  return best;
}

/**
 * The Varrow from the falls to the sea. The reach through the basin was surveyed first, from where it came into the
 * valley to where it left: it is built exactly as it was, so every bend, bar and pool a boatman learned there is where
 * it always was. The water above and below is joined on to it out in the country, easing into it over a few stations.
 */
function buildRiver(pts: readonly Pt[]): { course: RiverPoint[]; above: number } {
  const find = (x: number, z: number): number => pts.findIndex((p) => p[0] === x && p[1] === z);
  const a = find(-1300, -420);
  const b = find(1298, 880);
  const core = smooth(pts.slice(a, b + 1));
  const head = smooth(pts.slice(0, a + 3));
  const tail = smooth(pts.slice(b - 2));
  // the joins: this many stations into the surveyed reach, eased over this many either side
  const SEAM = 6;
  const EASE_IN = 8;
  const near = (line: readonly Station[], p: Station): number => line.reduce((bi, q, i) => (Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(line[bi].x - p.x, line[bi].z - p.z) ? i : bi), 0);
  const into = core[SEAM];
  const outOf = core[core.length - 1 - SEAM];
  const h = near(head, into);
  const t = near(tail, outOf);
  const coreStart = core.slice(0, SEAM + 4);
  const coreEnd = core.slice(core.length - SEAM - 4);
  const line: { x: number; z: number }[] = [];
  for (let i = 0; i < h; i++) {
    const w = clamp((i - (h - EASE_IN)) / EASE_IN, 0, 1);
    const c = onLine(coreStart, head[i].x, head[i].z);
    line.push({ x: lerp(head[i].x, c.x, w), z: lerp(head[i].z, c.z, w) });
  }
  const first = line.length;
  for (let i = SEAM; i < core.length - SEAM; i++) line.push(core[i]);
  const last = line.length - 1;
  for (let i = t + 1; i < tail.length; i++) {
    const w = clamp((i - t - 1) / EASE_IN, 0, 1);
    const c = onLine(coreEnd, tail[i].x, tail[i].z);
    line.push({ x: lerp(c.x, tail[i].x, w), z: lerp(c.z, tail[i].z, w) });
  }
  // metres down: measured along the line, and through the surveyed reach exactly as surveyed
  const out: Station[] = [];
  let run = 0;
  for (let i = 0; i < line.length; i++) {
    if (i > 0) run += i > first && i <= last ? core[SEAM + i - first].s - core[SEAM + i - first - 1].s : Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z);
    out.push({ x: line[i].x, z: line[i].z, s: run });
  }
  // where the survey's own zero falls on the whole river
  return { course: finish(out), above: out[first].s - core[SEAM].s };
}

const river = buildRiver(RIVER_COURSE);
const course = river.course;
const beck = build(BECK);

/** The station nearest a point (a plain walk: used before the lookups below are ready). */
const stationNear = (line: readonly RiverPoint[], x: number, z: number): RiverPoint => line.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
/** How much river runs above where the basin's survey started, where the Varrow came into the valley. */
const ABOVE = river.above;
/** Metres down the river from the top, for a mark the basin's survey made. */
export const basinMile = (s: number): number => s + ABOVE;

/** The Narrows: rock on both sides, half the room and deep. Metres down the river, and how long. */
export const NARROWS = { s: basinMile(550), length: 90, half: 19, depth: 4.4 } as const;
/** The ford: gravel right across, the shallowest water on the river. */
export const SHALLOWS = { s: basinMile(2725), length: 60, depth: 1.3 } as const;
/** Where the river runs out into the estuary, and where the estuary meets the sea. */
export const ESTUARY_S = { from: stationNear(course, ...ESTUARY.from).s, mouth: stationNear(course, ...ESTUARY.mouth).s } as const;
/** The estuary opens to this half width by the mouth, and the channel beyond is buoyed this wide (m). */
const ESTUARY_HALF = 64;

/** The river from top to bottom, a station every ten metres. */
export const riverCourse = (): readonly RiverPoint[] => course;
export const beckCourse = (): readonly RiverPoint[] => beck;
export const RIVER_LENGTH = course[course.length - 1].s;

export interface RiverHit extends RiverPoint {
  /** Metres off the middle of the river: positive to the left, looking downstream. */
  d: number;
}

/** Stations filed by where they are, so a lookup reads only the few near it. */
const FILE = 80;
const filed = new WeakMap<readonly RiverPoint[], Map<number, number[]>>();
const fileKey = (i: number, j: number): number => (i + 1024) * 2048 + (j + 1024);
function cabinet(line: readonly RiverPoint[]): Map<number, number[]> {
  let m = filed.get(line);
  if (m) return m;
  m = new Map();
  line.forEach((p, n) => {
    const k = fileKey(Math.floor(p.x / FILE), Math.floor(p.z / FILE));
    const list = m!.get(k);
    if (list) list.push(n);
    else m!.set(k, [n]);
  });
  filed.set(line, m);
  return m;
}

function nearestOn(line: readonly RiverPoint[], x: number, z: number, reach: number): RiverHit | null {
  let best = reach * reach;
  let at = -1;
  const files = cabinet(line);
  const r = Math.ceil(reach / FILE);
  const ci = Math.floor(x / FILE);
  const cj = Math.floor(z / FILE);
  for (let i = ci - r; i <= ci + r; i++)
    for (let j = cj - r; j <= cj + r; j++) {
      const list = files.get(fileKey(i, j));
      if (!list) continue;
      for (const n of list) {
        const dx = x - line[n].x;
        const dz = z - line[n].z;
        const d = dx * dx + dz * dz;
        // (the first of two at the same distance, as a walk from the top would find)
        if (d < best || (d === best && n < at)) {
          best = d;
          at = n;
        }
      }
    }
  if (at < 0) return null;
  // between this station and whichever neighbour the point lies toward
  const p = line[at];
  const fwd = (x - p.x) * p.tx + (z - p.z) * p.tz;
  const j = clamp(at + (fwd >= 0 ? 1 : -1), 0, line.length - 1);
  const a = j > at ? p : line[j];
  const b = j > at ? line[j] : p;
  const l = b.s - a.s;
  const t = l > 0 ? clamp(((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / (Math.hypot(b.x - a.x, b.z - a.z) ** 2 || 1), 0, 1) : 0;
  const cx = lerp(a.x, b.x, t);
  const cz = lerp(a.z, b.z, t);
  let tx = lerp(a.tx, b.tx, t);
  let tz = lerp(a.tz, b.tz, t);
  const tl = Math.hypot(tx, tz) || 1;
  tx /= tl;
  tz /= tl;
  // left of downstream, on a map with north up: the tangent turned a quarter anticlockwise
  return { x: cx, z: cz, s: lerp(a.s, b.s, t), tx, tz, k: lerp(a.k, b.k, t), d: (x - cx) * tz - (z - cz) * tx };
}

/** Where a point is on the river, if it is within `reach` metres of the middle of it. */
export const riverAt = (x: number, z: number, reach = 120): RiverHit | null => nearestOn(course, x, z, reach);
export const beckAt = (x: number, z: number, reach = 90): RiverHit | null => nearestOn(beck, x, z, reach);

/** Where `s` metres down the river falls among its stations: a station's index, and how far on to the next. */
function stationAt(s: number): number {
  let lo = 0;
  let hi = course.length - 1;
  if (s <= course[0].s) return 0;
  if (s >= course[hi].s) return hi - 0.001;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (course[mid].s <= s) lo = mid;
    else hi = mid;
  }
  return lo + (s - course[lo].s) / (course[hi].s - course[lo].s);
}

/** The point `s` metres down the river and `d` metres left of the middle of it. */
export function riverPoint(s: number, d = 0): { x: number; z: number; tx: number; tz: number } {
  const f = clamp(stationAt(s), 0, course.length - 1.001);
  const i = Math.floor(f);
  const a = course[i];
  const b = course[i + 1];
  const t = f - i;
  const tx = lerp(a.tx, b.tx, t);
  const tz = lerp(a.tz, b.tz, t);
  const l = Math.hypot(tx, tz) || 1;
  return { x: lerp(a.x, b.x, t) + (tz / l) * d, z: lerp(a.z, b.z, t) - (tx / l) * d, tx: tx / l, tz: tz / l };
}

const bump = (s: number, f: { s: number; length: number }, ease: number): number => smoothstep(f.length / 2 + ease, f.length / 2, Math.abs(s - f.s));

/** Half the river's width `s` metres down it (m). */
export const halfWidth = (s: number): number => lerp(lerp(HALF_WIDTH, NARROWS.half, bump(s, NARROWS, 40)), ESTUARY_HALF, smoothstep(ESTUARY_S.from, ESTUARY_S.mouth, s));

/**
 * How deep the river is cut at a point across it (m below the ordinary level,
 * 0 at the banks). `u` runs -1 at the right bank to 1 at the left.
 */
export function sectionDepth(s: number, u: number, k: number): number {
  const bend = clamp(Math.abs(k) * BAR_RADIUS, 0, 1);
  // toward the outside of the bend: a left bend throws the deep water to the right bank
  const out = -u * Math.sign(k);
  const narrows = bump(s, NARROWS, 40);
  const pool = lerp(lerp(CROSSING, POOL, bend), NARROWS.depth, narrows);
  // the bar: the inside half of a bend is a shelf of gravel
  const shelf = lerp(1, smoothstep(-0.2, 0.45, out), bend * (1 - narrows));
  let depth = (1 - u * u) * lerp(BAR, pool, shelf);
  const ford = bump(s, SHALLOWS, 40);
  if (ford > 0) depth = Math.min(depth, lerp(depth, SHALLOWS.depth * (1 - u ** 4), ford));
  return depth;
}

/** What a stretch of water wants the ground to be, and how firmly (0 leaves the land alone, 1 is in the water). */
interface Cut {
  h: number;
  w: number;
}

function riverCut(x: number, z: number): Cut | null {
  const r = riverAt(x, z, HALF_WIDTH + BANK + 4);
  if (!r) return null;
  const half = halfWidth(r.s);
  const off = Math.abs(r.d);
  if (off >= half) return { h: LIP, w: smoothstep(half + BANK, half, off) };
  const u = r.d / half;
  return { h: LIP * u ** 6 - sectionDepth(r.s, u, r.k), w: 1 };
}

function beckCut(x: number, z: number): Cut | null {
  const r = beckAt(x, z, BECK_HALF + BANK + 4);
  if (!r) return null;
  // it stops where it meets the river: nothing is cut beyond its mouth
  const mouth = beck[beck.length - 1];
  if ((x - mouth.x) * mouth.tx + (z - mouth.z) * mouth.tz > 0) return null;
  const off = Math.abs(r.d);
  if (off >= BECK_HALF) return { h: LIP, w: smoothstep(BECK_HALF + BANK, BECK_HALF, off) };
  const u = off / BECK_HALF;
  return { h: LIP * u ** 6 - BECK_DEPTH * (1 - u ** 4), w: 1 };
}

/** A beach is graded this gently (rise per metre), this far to each side of its mark and this far up and out (m). */
export const BEACH_GRADE = 1 / 8;
const BEACH_HALF = 17;
const BEACH_UP = 22;
const BEACH_OUT = 14;
const BEACH_EASE = 18;
/** Behind a beach the bank is cut back to a cove: no steeper than this (rise per metre), from this far off the middle of the beach (m). */
const COVE_GRADE = 0.28;
const COVE_FLOOR = 26;

/** Where a point is on a landing's beach: metres up it from the water's edge, and along the shore. */
export function beachCoords(l: { x: number; z: number; ux: number; uz: number }, x: number, z: number): { up: number; along: number } {
  const rx = x - l.x;
  const rz = z - l.z;
  return { up: rx * l.ux + rz * l.uz, along: -rx * l.uz + rz * l.ux };
}

/** The land with the water cut into it: the river and its bars, the Beck, and a beach at every landing. */
export function carveWater(h: number, x: number, z: number): number {
  // a cut only ever lowers the land, so where two waters meet neither dams the other
  const r = riverCut(x, z);
  if (r) h = Math.min(h, lerp(h, r.h, r.w));
  const b = beckCut(x, z);
  if (b) h = Math.min(h, lerp(h, b.h, b.w));
  for (const l of LANDINGS) {
    if (Math.abs(x - l.x) + Math.abs(z - l.z) > 260) continue;
    const c = beachCoords(l, x, z);
    if (c.up > 0) h = Math.min(h, BEACH_UP * BEACH_GRADE + COVE_GRADE * Math.max(0, Math.hypot(c.up - BEACH_UP / 2, c.along) - COVE_FLOOR));
    const d = Math.hypot(Math.max(0, Math.abs(c.along) - BEACH_HALF), Math.max(0, c.up - BEACH_UP, -c.up - BEACH_OUT));
    if (d >= BEACH_EASE) continue;
    h = lerp(h, clamp(c.up, -BEACH_OUT, BEACH_UP) * BEACH_GRADE, smoothstep(BEACH_EASE, 0, d));
  }
  return h;
}

/** A boat within this of a beach's mark along the shore, and no further out than this, is at the landing (m). */
export const LANDING_HALF = BEACH_HALF + 5;
export const LANDING_OUT = 30;

/** The landing a point is at, if any: on its beach or in the water off it. */
export function landingAt(x: number, z: number): LandingDef | null {
  for (const l of LANDINGS) {
    const c = beachCoords(l, x, z);
    if (Math.abs(c.along) <= LANDING_HALF && c.up >= -LANDING_OUT && c.up <= BEACH_UP) return l;
  }
  return null;
}

/** How fast the middle of an ordinary reach runs at this river level (m/s). */
export const streamSpeed = (level: number): number => 1 + 1.1 * clamp(level + 0.4, 0, 1.3);

/**
 * The stream at a point, given how much water is over the ground there: down
 * the river, quicker where it is deep and where it is squeezed, slack in the
 * lake. Metres a second.
 */
export function streamAt(x: number, z: number, level: number, depth: number): { x: number; z: number } {
  if (depth <= 0) return { x: 0, z: 0 };
  const deep = clamp(depth / 2.4, 0, 1) ** 0.6;
  const r = riverAt(x, z, ESTUARY_HALF + 6);
  if (r) {
    const half = halfWidth(r.s);
    if (Math.abs(r.d) <= half + 4) {
      // the stream spends itself in the estuary: past the mouth the sea is slack
      const v = streamSpeed(level) * (HALF_WIDTH / half) * deep * smoothstep(ESTUARY_S.mouth + 120, ESTUARY_S.mouth - 60, r.s);
      return { x: r.tx * v, z: r.tz * v };
    }
  }
  const b = beckAt(x, z, BECK_HALF + 4);
  if (b && Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r) {
    const v = 0.45 * streamSpeed(level) * deep;
    return { x: b.tx * v, z: b.tz * v };
  }
  return { x: 0, z: 0 };
}

/** Is this out on the lake? */
export const onLake = (x: number, z: number): boolean => Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 20;

/** How far a point is from the coast (m): positive out to sea, negative inland. */
export function coastDist(x: number, z: number): number {
  let best = Infinity;
  let side = 1;
  for (let i = 0; i < COAST.length - 1; i++) {
    const [ax, az] = COAST[i];
    const dx = COAST[i + 1][0] - ax;
    const dz = COAST[i + 1][1] - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) {
      best = d;
      // the coast runs from the south edge north-east: the sea is on its right
      side = (x - ax) * dz - (z - az) * dx < 0 ? 1 : -1;
    }
  }
  return best * side;
}

/** Is this out at sea, past the estuary mouth? */
export const atSea = (x: number, z: number): boolean => coastDist(x, z) > 0;
/** Is this open water, where the wind has room to raise a chop? The lake is, and the sea more so. */
export const openWater = (x: number, z: number): boolean => onLake(x, z) || atSea(x, z);
/** How much room the wind has to raise a chop here: a ripple under the river banks, a chop on the lake, a sea outside. */
export const exposure = (x: number, z: number): number => (atSea(x, z) ? 1.6 : onLake(x, z) ? 1 : 0.3);

/**
 * The span of the road bridge a boat goes through: how far down the river
 * it stands, and where the middle of the opening is across it (m, as
 * `riverAt` measures `d`). One pier stands almost in mid-stream.
 */
export const SPAN = { s: basinMile(2051), d: 7, length: 20 } as const;

/** Where the deep water runs at each station: metres left of the middle of the river. */
const thalweg: number[] = (() => {
  const raw = course.map((p) => {
    const half = halfWidth(p.s);
    let best = 0;
    let deepest = -1;
    for (let u = -0.8; u <= 0.801; u += 0.1) {
      const d = sectionDepth(p.s, u, p.k);
      if (d > deepest + 1e-6) {
        deepest = d;
        best = u * half;
      }
    }
    return best;
  });
  // a boat does not jink from side to side: the line a pilot holds is that, eased,
  // and lined up in good time for the middle of the opening under the bridge
  return raw.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - 3); j <= Math.min(raw.length - 1, i + 3); j++) {
      sum += raw[j];
      n++;
    }
    return lerp(sum / n, SPAN.d, bump(course[i].s, SPAN, 70));
  });
})();

/** Where the Beck meets the river, in metres down it. */
export const BECK_MOUTH = riverAt(beck[beck.length - 1].x, beck[beck.length - 1].z, 60)!.s;
const BECK_LENGTH = beck[beck.length - 1].s;
/** A boat stands off a beach this far before she runs in, and is put afloat this far off it (m). */
export const OFFING = 34;
/** A way ends this far up the sand, so the last of it is steered for the beach and not for the water's edge (m). */
export const WAY_UP = 6;

/** A landing is on the river (so many metres down it) or on the lake. */
const riverMile = (l: LandingDef): number | null => riverAt(l.x, l.z, HALF_WIDTH + 20)?.s ?? null;
const offing = (l: LandingDef): { x: number; z: number } => ({ x: l.x - l.ux * OFFING, z: l.z - l.uz * OFFING });

/** How far it is by water from one landing to another (m). */
export function waterDistance(a: LandingDef, b: LandingDef): number {
  if (a === b) return 0;
  const sa = riverMile(a);
  const sb = riverMile(b);
  const lake = (l: LandingDef): number => Math.hypot(offing(l).x - beck[0].x, offing(l).z - beck[0].z) + BECK_LENGTH;
  if (sa !== null && sb !== null) return Math.abs(sa - sb) + 2 * OFFING;
  if (sa === null && sb === null) return Math.hypot(a.x - b.x, a.z - b.z);
  return lake(sa === null ? a : b) + Math.abs((sa ?? sb)! - BECK_MOUTH) + OFFING;
}

/**
 * The way by water from anywhere afloat to a landing: down (or up) the deep
 * water, through the Beck where the lake is one end of it, and in to the
 * beach. A point every ten metres or so.
 */
export function passageFrom(x: number, z: number, b: LandingDef): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [{ x, z }];
  const sb = riverMile(b);
  const reach = (from: number, to: number): void => {
    const dir = to >= from ? 1 : -1;
    // join and leave the deep water a boat length or two along, not square across the stream
    for (let s = from + dir * 30; dir * (to - dir * 30 - s) >= 0; s += dir * STEP) {
      const i = clamp(Math.round(stationAt(s)), 0, course.length - 1);
      const p = course[i];
      out.push({ x: p.x + p.tz * thalweg[i], z: p.z - p.tx * thalweg[i] });
    }
  };
  const cut = (from: number, down: boolean): void => {
    for (let i = from; down ? i < beck.length : i >= 0; i += down ? 1 : -1) out.push({ x: beck[i].x, z: beck[i].z });
  };
  const lake = onLake(x, z);
  const r = lake ? null : riverAt(x, z, HALF_WIDTH + 20);
  const k = lake ? null : beckAt(x, z, BECK_HALF + 20);
  const i = k ? clamp(Math.round(k.s / STEP), 0, beck.length - 1) : 0;
  if (sb === null) {
    // bound for the lake. Once she is a length or two up the Beck she keeps on up it, though the river is still close astern
    if (k && (!r || k.s < BECK_LENGTH - 25)) cut(Math.max(0, i - 1), false);
    else if (r) {
      reach(r.s, BECK_MOUTH);
      cut(beck.length - 1, false);
    }
  } else if (r) reach(r.s, sb);
  else {
    cut(k ? Math.min(beck.length - 1, i + 1) : 0, true);
    reach(BECK_MOUTH, sb);
  }
  out.push(offing(b), { x: b.x + b.ux * WAY_UP, z: b.z + b.uz * WAY_UP });
  return out;
}

/** The way by water from one landing to another, from the water off the first. */
export const passage = (a: LandingDef, b: LandingDef): { x: number; z: number }[] => passageFrom(offing(a).x, offing(a).z, b);

/** How far it is along a way (m). */
export const wayLength = (way: readonly { x: number; z: number }[]): number => {
  let d = 0;
  for (let i = 1; i < way.length; i++) d += Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z);
  return d;
};
