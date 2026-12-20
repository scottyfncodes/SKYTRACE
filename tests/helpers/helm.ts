/**
 * The hired helmsman, for the tests: the game's own takes the scow from one
 * beach to another over the same river bed, in the same stream, by the same
 * controls a player has.
 */
import { stepHold, trimOf, type HoldSpec, type Item } from '../../src/freight/cargo';
import { helmsman, shortOf, waterEnv } from '../../src/freight/pilotage';
import { SCOW, STOCK, afloat, stepBoat, type BoatEnv, type BoatEvent, type BoatState, type BoatTune } from '../../src/vehicle/boat';
import { OFFING, landingAt, passage } from '../../src/world/river';
import { getHeightField, getRoads } from '../../src/world/terrain';
import { PLACE_BY_ID, type PlaceId } from '../../src/world/worldData';

const hf = getHeightField();
export const bed = (x: number, z: number): number => hf.sample(x, z);

export const water = (level = 0, wind: { x: number; z: number } = { x: 0, z: 0 }): BoatEnv => waterEnv(bed, getRoads(), level, wind);

export const DECK: HoldSpec = { rows: 3, cols: 3, rated: 3600, straps: 3, open: true, closedAft: true, grip: 3 };

/** Afloat off a beach, pointed down the way to another. */
export function cast(from: PlaceId, to: PlaceId, level = 0): { boat: BoatState; way: { x: number; z: number }[] } {
  const a = PLACE_BY_ID[from].landing!;
  const way = passage(a, PLACE_BY_ID[to].landing!);
  const p = way[Math.min(4, way.length - 1)];
  return { boat: afloat(a.x - a.ux * OFFING, a.z - a.uz * OFFING, Math.atan2(-(p.x - way[0].x), -(p.z - way[0].z)), level), way };
}

export interface RunResult {
  boat: BoatState;
  arrived: boolean;
  seconds: number;
  events: BoatEvent[];
  lost: Item[];
  /** How fast she touched the beach, and how far short of dry sand she stopped. */
  touch: number;
  short: number;
  /** The least water she had under her on the way, the most she leaned, the fastest she went over the ground. */
  keel: number;
  roll: number;
  top: number;
}

export interface RunOpts {
  items?: Item[];
  hold?: HoldSpec;
  level?: number;
  wind?: { x: number; z: number };
  tune?: BoatTune;
  touch?: number;
  nerve?: number;
  maxSeconds?: number;
}

export function run(from: PlaceId, to: PlaceId, o: RunOpts = {}): RunResult {
  const items = o.items ?? [];
  const hold = o.hold ?? DECK;
  const env = water(o.level ?? 0, o.wind);
  const tune = o.tune ?? STOCK;
  const { boat, way } = cast(from, to, env.level);
  const events: BoatEvent[] = [];
  const lost: Item[] = [];
  let keel = Infinity;
  let roll = 0;
  let top = 0;
  let seconds = 0;
  let still = 0;
  const dt = 1 / 60;
  const max = o.maxSeconds ?? 900;
  while (seconds < max && !boat.wrecked) {
    const load = trimOf(hold, items, seconds);
    const inp = helmsman(boat, way, SCOW, load.mass, o.touch, o.nerve);
    stepBoat(boat, inp, dt, env, SCOW, tune, load);
    if (boat.event) events.push(boat.event);
    for (const ev of stepHold(hold, items, { aLong: boat.aLong, aLat: boat.aLat, jolt: boat.jolt, shake: boat.shake, roll: boat.roll }, dt)) if (ev.type === 'lost') lost.push(ev.item);
    seconds += dt;
    const here = landingAt(boat.x - Math.sin(boat.yaw) * (SCOW.length / 2), boat.z - Math.cos(boat.yaw) * (SCOW.length / 2));
    if (!here || here.id !== to) keel = Math.min(keel, boat.keel);
    roll = Math.max(roll, Math.abs(boat.roll));
    top = Math.max(top, boat.made);
    still = boat.aground && boat.made < 0.15 ? still + dt : 0;
    if (still > 0.7 && here?.id === to) break;
    if (still > 6) break;
  }
  const here = landingAt(boat.x - Math.sin(boat.yaw) * (SCOW.length / 2), boat.z - Math.cos(boat.yaw) * (SCOW.length / 2));
  return { boat, arrived: !boat.wrecked && still > 0.7 && here?.id === to, seconds, events, lost, touch: boat.touch, short: shortOf(boat, env, SCOW), keel, roll, top };
}
