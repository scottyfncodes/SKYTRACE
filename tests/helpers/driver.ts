/**
 * The hired driver, for the tests: the game's own chauffeur takes the flatbed
 * from one yard to another by road, slowing for the bends and stopping on the
 * mark, over the same roads, ground and trees as the game, by the same
 * controls a player has.
 */
import { stepHold, trimOf, type HoldSpec, type Item } from '../../src/freight/cargo';
import { footing } from '../../src/freight/field';
import { bendLimit, chauffeur, stretches } from '../../src/freight/route';
import { FLATBED, STOCK, parkedTruck, stepTruck, type TruckEnv, type TruckEvent, type TruckState, type TruckTune } from '../../src/vehicle/truck';
import { Ground } from '../../src/world/ground';
import { getHeightField, getRoads } from '../../src/world/terrain';
import { PLACE_BY_ID, YARD_RADIUS, type PlaceId } from '../../src/world/worldData';
import { BODY } from '../../src/world/solids';
import { trees } from './pilot';

const hf = getHeightField();
export const ground = new Ground((x, z) => hf.sample(x, z), getRoads());

export function roadEnv(wet: number): TruckEnv {
  const things = trees(BODY);
  return { ground: (x, z) => footing(ground.at(x, z), wet), obstacle: (x, z) => things.heightAt(x, z), rail: (x, z, clear) => ground.rail(x, z, clear) };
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
  /** Where it came nearest tipping, how fast it was going, and what the bends there allowed (m/s). */
  tipAt: { x: number; z: number; v: number; limit: number };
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
  let tipAt = { x: 0, z: 0, v: 0, limit: 0 };
  let top = 0;
  let seconds = 0;
  const dt = 1 / 60;
  const max = o.maxSeconds ?? 600;
  let still = 0;
  while (seconds < max && !t.wrecked) {
    const load = trimOf(hold, items, seconds);
    // the game's own hired hand, told what the game tells it
    const way = roads.route(t, goal);
    const v = Math.abs(t.speed);
    const near = Math.hypot(goal.x - t.x, goal.z - t.z);
    const limit = bendLimit(stretches(roads, way), FLATBED, load, wet, tune.grip);
    const inp = chauffeur(t, way, goal, limit, YARD_RADIUS - 8, nerve, cruise);
    t = stepTruck(t, inp, dt, env, FLATBED, tune, load);
    if (t.event) events.push(t.event);
    for (const ev of stepHold(hold, items, { aLong: t.aLong, aLat: t.aLat, jolt: t.jolt, shake: t.shake, roll: t.roll }, dt)) if (ev.type === 'lost') lost.push(ev.item);
    lean = Math.max(lean, t.lean);
    if (t.tip > tip) tipAt = { x: Math.round(t.x), z: Math.round(t.z), v: +v.toFixed(1), limit: +limit.toFixed(1) };
    tip = Math.max(tip, t.tip);
    top = Math.max(top, v);
    seconds += dt;
    still = v < 0.3 && near < YARD_RADIUS ? still + dt : 0;
    if (still > 0.7) break;
  }
  return { truck: t, arrived: !t.wrecked && still > 0.7, seconds, events, lost, lean, tip, tipAt, top };
}
