/**
 * A scripted driver, for the tests: takes the flatbed from one yard to
 * another by road, slowing for the bends and stopping on the mark. It drives
 * the same truck over the same roads, ground and trees as the game, by the
 * same controls a player has.
 */
import { clamp, wrapAngle } from '../../src/core/math';
import { stepHold, trimOf, type HoldSpec, type Item } from '../../src/freight/cargo';
import { footing } from '../../src/freight/field';
import { FLATBED, STOCK, bendSpeed, parkedTruck, stepTruck, type TruckEnv, type TruckEvent, type TruckState, type TruckTune } from '../../src/vehicle/truck';
import { Ground } from '../../src/world/ground';
import { getHeightField, getRoads } from '../../src/world/terrain';
import { PLACE_BY_ID, YARD_RADIUS, type PlaceId } from '../../src/world/worldData';
import { trees } from './pilot';

const hf = getHeightField();
export const ground = new Ground((x, z) => hf.sample(x, z), getRoads());

export function roadEnv(wet: number): TruckEnv {
  return { ground: (x, z) => footing(ground.at(x, z), wet), obstacle: (x, z) => trees().heightAt(x, z), rail: (x, z, clear) => ground.rail(x, z, clear) };
}

export const BED: HoldSpec = { rows: 4, cols: 2, rated: 2400, straps: 8, open: true, grip: 3.2 };

/** The way a truck points to set off from one yard for another. */
export function headingFor(from: PlaceId, to: PlaceId): number {
  const a = PLACE_BY_ID[from].yard!;
  const way = getRoads().route(a, PLACE_BY_ID[to].yard!, 24);
  const b = way[way.length - 1];
  return Math.atan2(-(b.x - a.x), -(b.z - a.z));
}

export interface DriveResult {
  truck: TruckState;
  arrived: boolean;
  seconds: number;
  events: TruckEvent[];
  lost: Item[];
  /** The most it leaned, as a share of what tips it, and the fastest it went (m/s). */
  lean: number;
  tip: number;
  top: number;
}

export interface DriveOpts {
  items?: Item[];
  hold?: HoldSpec;
  wet?: number;
  tune?: TruckTune;
  /** The fastest the driver lets it go (m/s), and the share of a bend's limit they take it at. */
  cruise?: number;
  nerve?: number;
  maxSeconds?: number;
}

export function drive(from: PlaceId, to: PlaceId, o: DriveOpts = {}): DriveResult {
  const roads = getRoads();
  const items = o.items ?? [];
  const hold = o.hold ?? BED;
  const wet = o.wet ?? 0;
  const env = roadEnv(wet);
  const tune = o.tune ?? STOCK;
  const cruise = o.cruise ?? 20;
  const nerve = o.nerve ?? 0.6;
  const start = PLACE_BY_ID[from].yard!;
  const goal = PLACE_BY_ID[to].yard!;
  let t = parkedTruck(start.x, start.z, headingFor(from, to), ground.height(start.x, start.z));
  const events: TruckEvent[] = [];
  const lost: Item[] = [];
  let lean = 0;
  let tip = 0;
  let top = 0;
  let seconds = 0;
  const dt = 1 / 60;
  const max = o.maxSeconds ?? 600;
  let still = 0;
  while (seconds < max && !t.wrecked) {
    const load = trimOf(hold, items, seconds);
    const way = roads.route(t, goal, 140);
    const left = roads.distance(t, goal);
    const v = Math.abs(t.speed);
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
    const near = Math.hypot(goal.x - t.x, goal.z - t.z);
    if (near < ahead) aim = { ...aim, x: goal.x, z: goal.z };
    const err = wrapAngle(Math.atan2(-(aim.x - t.x), -(aim.z - t.z)) - t.yaw);
    const steer = clamp(-err * 2.4, -1, 1);
    // as fast as the bends ahead and the stop at the end allow, braking gently
    const mu = env.ground(t.x, t.z).mu;
    let target = Math.min(cruise, Math.sqrt(2 * 1.5 * Math.max(0, near - 5)));
    run = 0;
    for (let i = 1; i < way.length; i++) {
      run += Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z);
      const bend = bendSpeed(FLATBED, load, mu, way[i].radius) * nerve;
      target = Math.min(target, Math.sqrt(bend * bend + 2 * 1.6 * run));
    }
    const arrivedNow = near < YARD_RADIUS - 6 && left < 60;
    if (arrivedNow && v < 2) target = 0;
    const inp = { steer, throttle: v < target - 0.4 ? clamp((target - v) * 0.5, 0.15, 1) : 0, brake: v > target + 0.4 ? clamp((v - target) * 0.3, 0.1, 0.85) : target === 0 ? 0.6 : 0, reverse: false };
    t = stepTruck(t, inp, dt, env, FLATBED, tune, load);
    if (t.event) events.push(t.event);
    for (const ev of stepHold(hold, items, { aLong: t.aLong, aLat: t.aLat, jolt: t.jolt, shake: t.shake, roll: t.roll }, dt)) if (ev.type === 'lost') lost.push(ev.item);
    lean = Math.max(lean, t.lean);
    tip = Math.max(tip, t.tip);
    top = Math.max(top, v);
    seconds += dt;
    still = v < 0.3 && near < YARD_RADIUS ? still + dt : 0;
    if (still > 0.7) break;
  }
  return { truck: t, arrived: !t.wrecked && still > 0.7, seconds, events, lost, lean, tip, top };
}
