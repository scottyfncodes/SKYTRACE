/**
 * Reading a road before driving it: how far, how steep, what it is made of,
 * how tight its bends are, and so how fast a truck with this load can be
 * going and still make what is ahead. Pure, tested.
 */
import { clamp, lerp, wrapAngle } from '../core/math';
import { G, bendSpeed, climb, stoppingDistance, type Load, type Stall, type TruckInput, type TruckSpec, type TruckTune } from '../vehicle/truck';
import type { RoadNetwork, Station } from '../world/roads';
import type { RoadSurface } from '../world/worldData';
import { FOOTING } from './field';

export interface Stretch {
  /** Metres from the start of the way to the end of this stretch. */
  at: number;
  surface: RoadSurface;
  /** Rise per metre the way it is driven (negative: downhill). */
  grade: number;
  /** Radius of the bend (m; Infinity on a straight). */
  radius: number;
}

/** The bend through a point of a way, from the points a couple of stations either side of it (m). */
function bendAt(way: readonly Station[], i: number): number {
  const a = way[Math.max(0, i - 2)];
  const b = way[i];
  const c = way[Math.min(way.length - 1, i + 2)];
  const ux = b.x - a.x;
  const uz = b.z - a.z;
  const vx = c.x - b.x;
  const vz = c.z - b.z;
  const run = Math.hypot(ux, uz) + Math.hypot(vx, vz);
  if (run < 6) return Infinity;
  const turn = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz));
  // a road's own bends are known better than this; the turn from one road onto another is not known at all otherwise
  return Math.min(way[i].radius, turn < 0.05 ? Infinity : run / turn);
}

/** A way (the stations to pass, in order) as the stretches a driver meets. */
export function stretches(roads: RoadNetwork, way: readonly Station[]): Stretch[] {
  const out: Stretch[] = [];
  let at = 0;
  for (let i = 1; i < way.length; i++) {
    const a = way[i - 1];
    const b = way[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    at += len;
    // the step from one road onto another is no hill
    const grade = len < 2 ? 0 : (b.h - a.h) / len;
    out.push({ at, surface: roads.roadOf(b).def.surface, grade, radius: bendAt(way, i) });
  }
  return out;
}

const grip = (surface: RoadSurface, wet: number): number => lerp(FOOTING[surface].dry, FOOTING[surface].wet, wet);
const foot = (surface: RoadSurface, wet: number): { mu: number; roll: number; sink: number } => ({ mu: grip(surface, wet), roll: FOOTING[surface].roll, sink: FOOTING[surface].sink * wet });

export interface Survey {
  length: number;
  /** The surface with the least grip today. */
  worst: RoadSurface;
  /** The steepest climb and the steepest descent on it (rise per metre, both positive). */
  up: number;
  down: number;
  /** The slowest any bend on it must be taken (m/s). */
  bend: number;
  /** The longest it would take to stop from `from` anywhere on it (m). */
  stop: number;
  /** The slowest it would hold a climb on any part of it (m/s; 0: somewhere it will not), and what gives out there. */
  climb: number;
  stall: Stall | null;
}

/** What a way asks of a truck with this load in this weather. `from`: the speed stopping is measured from (m/s). */
export function survey(way: readonly Stretch[], spec: TruckSpec, tune: TruckTune, load: Load, wet: number, from = 60 / 3.6): Survey | null {
  if (!way.length) return null;
  const s: Survey = { length: way[way.length - 1].at, worst: way[0].surface, up: 0, down: 0, bend: Infinity, stop: 0, climb: Infinity, stall: null };
  for (const w of way) {
    const f = foot(w.surface, wet);
    const mu = f.mu * (w.surface === 'sealed' ? 1 : tune.grip);
    if (grip(w.surface, wet) < grip(s.worst, wet)) s.worst = w.surface;
    s.up = Math.max(s.up, w.grade);
    s.down = Math.max(s.down, -w.grade);
    s.bend = Math.min(s.bend, bendSpeed(spec, load, mu, w.radius));
    s.stop = Math.max(s.stop, stoppingDistance(spec, tune, load, { ...f, mu }, from, w.grade));
    if (w.grade > 0.02) {
      const up = climb(spec, tune, load, { ...f, mu }, w.grade);
      s.climb = Math.min(s.climb, up.speed);
      // too heavy is the one to hear about: no run at it cures that
      if (up.stall && s.stall !== 'pull') s.stall = up.stall;
    }
  }
  return s;
}

/** Braking a driver can count on without throwing the load forward (m/s²). */
export const EASY_BRAKE = 2.4;

/**
 * The fastest the truck can be going now and still take every bend in the
 * way ahead, slowing for each at an easy rate (m/s). Infinity: nothing ahead
 * needs slowing for.
 */
export function bendLimit(way: readonly Stretch[], spec: TruckSpec, load: Load, wet: number, gripTune = 1, ahead = 160): number {
  let limit = Infinity;
  for (const w of way) {
    if (w.at > ahead) break;
    if (w.radius === Infinity) continue;
    const mu = grip(w.surface, wet) * (w.surface === 'sealed' ? 1 : gripTune);
    const bend = bendSpeed(spec, load, mu, w.radius);
    // downhill the brakes have the hill to hold back as well
    const slow = Math.max(0.8, EASY_BRAKE + G * Math.min(0, w.grade));
    limit = Math.min(limit, Math.sqrt(bend * bend + 2 * slow * w.at));
  }
  return limit;
}

/**
 * A hired hand at the wheel: follows the way to a point by road, slowing for
 * the bends at a share (`nerve`) of what they allow, and stops on it. `limit`
 * is `bendLimit` for the way ahead.
 */
export function chauffeur(t: { x: number; z: number; yaw: number; speed: number; throttle?: number; spin?: number }, way: readonly { x: number; z: number }[], goal: { x: number; z: number }, limit: number, stopWithin: number, nerve = 0.6, cruise = 20): TruckInput {
  const v = Math.abs(t.speed);
  const near = Math.hypot(goal.x - t.x, goal.z - t.z);
  // steer for a point a little way up the road
  const ahead = clamp(7 + v * 0.8, 8, 24);
  let aim = way[way.length - 1] ?? goal;
  let run = 0;
  for (let i = 1; i < way.length; i++) {
    run += Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z);
    if (run >= ahead) {
      aim = way[i];
      break;
    }
  }
  if (near < ahead) aim = goal;
  const err = wrapAngle(Math.atan2(-(aim.x - t.x), -(aim.z - t.z)) - t.yaw);
  const want = near < stopWithin && v < 2 ? 0 : Math.min(cruise, limit * nerve, Math.sqrt(2 * 1.5 * Math.max(0, near - 5)));
  let throttle = v < want - 0.4 ? clamp((want - v) * 0.5, 0.15, 1) : 0;
  // a careful foot: when the wheels go it eases off till they bite, and it feeds the power back in, not all at once
  // (on mud the difference between a spinning wheel and one that holds is the difference between up and stuck)
  if (throttle > 0 && t.throttle !== undefined && t.spin !== undefined) throttle = Math.min(throttle, t.spin > 0.02 ? Math.max(0.08, t.throttle * (1 - 0.4 * t.spin)) : t.throttle + 0.02);
  return { steer: clamp(-err * 2.4, -1, 1), throttle, brake: v > want + 0.4 ? clamp((v - want) * 0.3, 0.1, 0.85) : want === 0 ? 0.6 : 0, reverse: false };
}
