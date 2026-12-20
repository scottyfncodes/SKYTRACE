/**
 * Reading the water before running it: how far, where it is thinnest and by
 * how much, what the stream adds and takes away, how tight the bends are.
 * And the water itself as a boat feels it, and a hired hand at the wheel.
 * Pure, tested.
 */
import { clamp, lerp, wrapAngle } from '../core/math';
import { draughtOf, topSpeed, turningCircle, type BoatEnv, type BoatInput, type BoatSpec, type BoatTune } from '../vehicle/boat';
import { BEACH_GRADE, BECK_HALF, BECK_MOUTH, HALF_WIDTH, NARROWS, SHALLOWS, WAY_UP, atSea, beckAt, exposure, halfWidth, onLake, openWater, riverAt, streamAt, ESTUARY_S } from '../world/river';
import { PIER, piersOf, type RoadNetwork } from '../world/roads';
import { chopHeight } from './weather';

/** The water a boat floats on today: the bottom, the level, the stream, the wind and its chop, and the piers of the bridge. */
export function waterEnv(bed: (x: number, z: number) => number, roads: RoadNetwork, level: number, wind: { x: number; z: number }): BoatEnv {
  const piers = roads.roads.flatMap((r) => piersOf(r).map((p) => ({ x: p.x, z: p.z, tx: p.tx, tz: p.tz, half: (r.def.width - PIER.inset) / 2 }))).filter((p) => bed(p.x, p.z) < level);
  const speed = Math.hypot(wind.x, wind.z);
  return {
    bed,
    level,
    stream: (x, z) => streamAt(x, z, level, level - bed(x, z)),
    wind,
    chop: (x, z) => chopHeight(speed, exposure(x, z)),
    pier: (x, z, clear) => {
      for (const p of piers) {
        const dx = x - p.x;
        const dz = z - p.z;
        if (Math.abs(dx * p.tx + dz * p.tz) <= PIER.thick / 2 + clear && Math.abs(-dx * p.tz + dz * p.tx) <= p.half + clear) return true;
      }
      return false;
    },
  };
}

/** How far the bow has stopped short of dry sand on a beach (m; 0: the ramp is on it). */
export function shortOf(b: { x: number; z: number; yaw: number }, env: BoatEnv, spec: BoatSpec): number {
  const depth = env.level - env.bed(b.x - Math.sin(b.yaw) * (spec.length / 2), b.z - Math.cos(b.yaw) * (spec.length / 2));
  return Math.max(0, depth / BEACH_GRADE);
}

/** The name of the water at a point, as a boatman would say it. */
export function reachName(x: number, z: number): string {
  if (onLake(x, z)) return 'the lake';
  if (atSea(x, z)) return 'the open sea';
  const r = riverAt(x, z, 80);
  if (r) {
    if (r.s > ESTUARY_S.from) return 'the estuary';
    if (Math.abs(r.s - SHALLOWS.s) < SHALLOWS.length / 2 + 40) return 'the ford';
    if (Math.abs(r.s - NARROWS.s) < NARROWS.length / 2 + 30) return 'the Narrows';
    if (Math.abs(r.s - BECK_MOUTH) < 30) return 'the Beck mouth';
    // out at the edge of the river it is the bank she has found; further in, a bar on the inside of a bend or a shoal between two
    if (Math.abs(r.d) > halfWidth(r.s) * 0.72) return 'the bank';
    return Math.abs(r.k) > 1 / 160 ? 'a bar' : 'a shoal';
  }
  return beckAt(x, z, 40) ? 'the Beck' : 'the shallows';
}

export interface Sounding {
  length: number;
  /** The thinnest water on the way (m), and what that place is called. */
  least: number;
  where: string;
  /** What that leaves under the keel with this aboard (m; negative: she will not float over it). */
  under: number;
  /** The most the stream sets against her and with her on the way (m/s). */
  against: number;
  fair: number;
  /** The tightest bend on it (m), and the fastest she can be going through the water and still hold it (m/s). */
  bend: number;
  bendSpeed: number;
  /** The worst chop on the way (m), the water it is on, and the deck edge above still water (m). */
  chop: number;
  rough: 'Lake' | 'Sea' | 'River';
  freeboard: number;
  /** Seconds a fair run takes. */
  time: number;
}

/** The river is wider than the line down it: at its full width she can hold a bend this much wider than the line's and stay in the deep water. */
const ROOM = 1.6;

/** The room for a turn that begins at one point and ends at another: what the narrower of the two waters gives her. */
const roomFor = (a: { x: number; z: number }, c: { x: number; z: number }): number => Math.min(roomAt(a.x, a.z), roomAt(c.x, c.z));

/** How much wider than the line through a point her turn can be there: all of `ROOM` on the open river, none of it in the Beck or the Narrows. */
function roomAt(x: number, z: number): number {
  if (openWater(x, z)) return ROOM;
  const r = riverAt(x, z, HALF_WIDTH);
  const half = r && Math.abs(r.d) <= halfWidth(r.s) ? halfWidth(r.s) : BECK_HALF;
  return lerp(1, ROOM, clamp((half - BECK_HALF) / (HALF_WIDTH - BECK_HALF), 0, 1));
}

/** A beach is shallow by design: the first and last of a way are not sounded (m). */
const APPROACH = 46;

/** What a way by water asks of a boat with this aboard today. */
export function sound(way: readonly { x: number; z: number }[], env: BoatEnv, spec: BoatSpec, tune: BoatTune, mass: number): Sounding | null {
  if (way.length < 2) return null;
  const at: number[] = [0];
  for (let i = 1; i < way.length; i++) at.push(at[i - 1] + Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z));
  const length = at[at.length - 1];
  const top = topSpeed(spec, tune, mass);
  // the widest turn the tightest place on it has room for (m)
  let widest = Infinity;
  const s: Sounding = { length, least: Infinity, where: '', under: 0, against: 0, fair: 0, bend: Infinity, bendSpeed: top, chop: 0, rough: 'River', freeboard: spec.sideHeight - draughtOf(spec, mass), time: 0 };
  for (let i = 1; i < way.length; i++) {
    const p = way[i];
    const len = at[i] - at[i - 1];
    if (len < 0.01) continue;
    const tx = (p.x - way[i - 1].x) / len;
    const tz = (p.z - way[i - 1].z) / len;
    const st = env.stream(p.x, p.z);
    const set = st.x * tx + st.z * tz;
    s.against = Math.max(s.against, -set);
    s.fair = Math.max(s.fair, set);
    const chop = env.chop(p.x, p.z);
    if (chop > s.chop) {
      s.chop = chop;
      s.rough = atSea(p.x, p.z) ? 'Sea' : onLake(p.x, p.z) ? 'Lake' : 'River';
    }
    s.time += len / Math.max(1, top * 0.85 + set);
    if (at[i] < APPROACH || at[i] > length - APPROACH) continue;
    const depth = env.level - env.bed(p.x, p.z);
    if (depth < s.least) {
      s.least = depth;
      s.where = reachName(p.x, p.z);
    }
    // the bend through this point, from the points three either side of it
    const a = way[Math.max(0, i - 3)];
    const c = way[Math.min(way.length - 1, i + 3)];
    const ux = p.x - a.x;
    const uz = p.z - a.z;
    const vx = c.x - p.x;
    const vz = c.z - p.z;
    const turn = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz));
    if (turn > 0.05) {
      const radius = (Math.hypot(ux, uz) + Math.hypot(vx, vz)) / 2 / turn;
      s.bend = Math.min(s.bend, radius);
      widest = Math.min(widest, radius * roomFor(a, c));
    }
  }
  s.under = s.least - draughtOf(spec, mass);
  // the fastest she can go and still turn inside the tightest of them
  let v = top;
  while (v > 1 && turningCircle(spec, mass, v) > widest) v -= 0.25;
  s.bendSpeed = v;
  return s;
}

/** Where a boat is on a way: the point of it she is nearest, how far is left of it, and a point a few lengths on to steer for. */
export function onWay(b: { x: number; z: number; made: number }, way: readonly { x: number; z: number }[]): { at: number; left: number; aim: { x: number; z: number } } {
  let at = 0;
  let best = Infinity;
  for (let i = 0; i < way.length; i++) {
    const d = (way[i].x - b.x) ** 2 + (way[i].z - b.z) ** 2;
    if (d < best) {
      best = d;
      at = i;
    }
  }
  let left = 0;
  for (let i = at + 1; i < way.length; i++) left += Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z);
  // a few lengths ahead, further the faster she is going
  const ahead = clamp(14 + b.made * 2.4, 16, 42);
  // (a point that far along the way itself, not the next corner of it: the last of a way is two long legs,
  // out to the offing and square in from there, and a boat that steers for the corners cuts them)
  const end = way[way.length - 1];
  let aim = end;
  let run = 0;
  for (let i = at + 1; i < way.length; i++) {
    const len = Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z);
    if (run + len >= ahead && len > 0) {
      const k = (ahead - run) / len;
      aim = { x: lerp(way[i - 1].x, way[i].x, k), z: lerp(way[i - 1].z, way[i].z, k) };
      break;
    }
    run += len;
  }
  // on the last of it what matters is how far off the sand is, not how far round by the offing
  if (left < 160) left = Math.min(left, Math.hypot(end.x - b.x, end.z - b.z));
  // close in, the beach itself is the mark: the stream sets her down on it while she turns, so steer for the sand
  if (left < 70) aim = end;
  return { at, left, aim };
}

/** The water takes her way off at about this, with the engine helping astern (m/s²). */
const EASE = 0.5;

/**
 * The fastest she can be going now and still be slow enough to turn inside
 * every bend in the next stretch of a way, from point `at` of it (m/s).
 * `nerve` is the share of what each bend allows that she is willing to use.
 */
export function waterLimit(way: readonly { x: number; z: number }[], at: number, spec: BoatSpec, mass: number, nerve = 1, cruise = 11): number {
  let want = Infinity;
  let far = 0;
  for (let i = at + 1; i < way.length - 3 && far < 140; i++) {
    far += Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z);
    const a = way[Math.max(0, i - 3)];
    const p = way[i];
    const c = way[i + 3];
    const ux = p.x - a.x;
    const uz = p.z - a.z;
    const vx = c.x - p.x;
    const vz = c.z - p.z;
    const turn = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz));
    if (turn < 0.06) continue;
    const radius = (Math.hypot(ux, uz) + Math.hypot(vx, vz)) / 2 / turn;
    let v = cruise;
    // (the helmsman keeps a little of that room in hand)
    while (v > 2 && turningCircle(spec, mass, v) > radius * (roomFor(a, c) - 0.1)) v -= 0.5;
    if (v >= cruise) continue;
    want = Math.min(want, Math.sqrt((v * nerve) ** 2 + 2 * EASE * far));
  }
  return want;
}

/**
 * A hired hand at the wheel: follows a way by water, easing her down for the
 * bends because the water will not do it for her, carries her way onto the
 * beach at the end of it at `touch` m/s, and keeps the screw turning until
 * she is on. `nerve` is the share of full speed she is allowed.
 */
export function helmsman(b: { x: number; z: number; yaw: number; vx: number; vz: number; made: number; aground: boolean }, way: readonly { x: number; z: number }[], spec: BoatSpec, mass: number, touch = 4.6, nerve = 0.8, cruise = 11): BoatInput {
  const { at, left, aim } = onWay(b, way);
  const bearing = Math.atan2(-(aim.x - b.x), -(aim.z - b.z));
  // she goes where the water takes her, not where she points: lay off for the set
  const course = b.made > 1.2 ? Math.atan2(-b.vx, -b.vz) : b.yaw;
  const err = wrapAngle(bearing + clamp(wrapAngle(bearing - course), -0.6, 0.6) - b.yaw);

  // how fast: slow enough to turn inside every bend ahead, given how long she takes to lose way
  let want = Math.min(cruise * nerve, waterLimit(way, at, spec, mass, nerve, cruise));
  // and onto the beach at the pace asked for: her bow finds the sand this far short of the end of the way, further out the deeper she floats
  const sand = WAY_UP + spec.length / 2 + 3 + draughtOf(spec, mass) / BEACH_GRADE;
  if (left < 120) want = Math.min(want, Math.sqrt(touch * touch + 2 * EASE * Math.max(0, left - sand)));
  if (b.aground && left < 30) return { helm: 0, lever: b.made > 0.2 ? 0.5 : 0 };
  const lever = b.made < want - 0.3 ? clamp((want - b.made) * 0.6, 0.2, 1) : b.made > want + 0.3 ? -clamp((b.made - want) * 0.6, 0.15, 1) : 0.25;
  return { helm: clamp(-err * 2.2, -1, 1), lever };
}
