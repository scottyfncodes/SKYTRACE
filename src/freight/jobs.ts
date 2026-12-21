/**
 * The freight on offer: what each place sends, where it wants it, and what
 * it pays. Offers are drawn from each place's own trade with a seeded
 * shuffle, so the same visit always shows the same board. A load does not
 * care how it travels: some places have a strip, some a yard on the road,
 * some a beach on the water, and what one vehicle cannot take all the way
 * changes over to another. Pure, tested.
 */
import { rng } from '../core/math';
import { waterDistance } from '../world/river';
import { getRoads } from '../world/terrain';
import { PLACES, PLACE_BY_ID, STRIPS, type PlaceId, type StripId } from '../world/worldData';
import type { Item, Trait } from './cargo';
import { NEEDS, isProduct, isThriving, isWorking, suppliers, supplyOf, wantOf, type Thriving } from './stock';
import { forWork, workAt, type Work, type Works } from './works';

export type Vehicle = 'heron' | 'truck' | 'scow';
export const VEHICLES: readonly Vehicle[] = ['heron', 'truck', 'scow'];

export interface Goods {
  name: string;
  trait: Trait;
  mass: number;
  to: readonly PlaceId[];
  /** Standing needed before anyone trusts you with it. */
  standing: number;
  /** It spoils: a tip for getting it there quickly. */
  rush?: boolean;
}

const g = (name: string, trait: Trait, mass: number, to: readonly PlaceId[], standing = 1, rush = false): Goods => ({ name, trait, mass, to, standing, rush });

/** What each place has to send. */
export const TRADE: Record<PlaceId, readonly Goods[]> = {
  airfield: [
    g('Mail sacks', 'rigid', 40, ['quarry', 'sands', 'sawmill', 'kell', 'village', 'mine', 'inn', 'lowmoor', 'birk']),
    g('Drill bits', 'rigid', 120, ['quarry', 'mine']),
    g('Groceries', 'rigid', 80, ['sands', 'sawmill', 'kell']),
    g('Outboard motor', 'rigid', 95, ['sands']),
    g('Saw blades', 'rigid', 110, ['sawmill']),
    g('Fuel drums', 'liquid', 180, ['quarry', 'sands', 'sawmill']),
    g('Beer kegs', 'liquid', 140, ['quarry', 'sands', 'sawmill', 'village']),
    g('Block ice', 'rigid', 150, ['sands'], 1, true),
    g('Cement', 'rigid', 600, ['village', 'quarry', 'sawmill', 'inn']),
    g('Roofing iron', 'rigid', 450, ['village', 'sawmill', 'sands']),
    g('Bar stock', 'liquid', 350, ['inn']),
    g('Boat timber', 'rigid', 700, ['sands', 'inn']),
    g('Smokehouse bricks', 'rigid', 900, ['sands']),
    g('Window glass', 'fragile', 90, ['quarry', 'sawmill', 'kell'], 2),
    g('Survey instruments', 'fragile', 60, ['quarry', 'kell'], 2),
    g('Generator', 'rigid', 260, ['quarry', 'sawmill', 'kell'], 2),
    g('Diesel tank', 'liquid', 800, ['mine', 'quarry', 'sawmill'], 2),
    g('Shop window', 'fragile', 320, ['village'], 2),
    g('Winding engine', 'rigid', 1400, ['mine'], 2),
    g('Seed potatoes', 'rigid', 500, ['lowmoor'], 2),
    g('Tractor', 'rigid', 1500, ['lowmoor'], 2),
    g('Upright piano', 'fragile', 280, ['inn'], 2),
    g('Water tank', 'liquid', 220, ['kell'], 3),
    g('Laying hens', 'live', 50, ['sands', 'sawmill'], 3),
    g('Ewes', 'live', 160, ['kell'], 3),
    g('Camp stores', 'rigid', 420, ['birk'], 3),
    g('Donkey engine', 'rigid', 1300, ['birk'], 3),
    g('Heifers', 'live', 700, ['lowmoor'], 3),
    g('Country mail', 'rigid', 35, ['ashby', 'tarn', 'redwater', 'port', 'forcefoot', 'mesa', 'skerry', 'corrie']),
    g('Firebricks', 'rigid', 900, ['redwater'], 3),
    g('Sluice gear', 'rigid', 650, ['tarn'], 3),
    g('Doctor\'s bag', 'fragile', 20, ['corrie', 'mesa', 'skerry', 'tarn'], 3, true),
    g('Theodolite', 'fragile', 70, ['mesa'], 4),
    g('Bothy stores', 'rigid', 160, ['corrie'], 5),
  ],
  quarry: [
    g('Core samples', 'rigid', 200, ['airfield']),
    g('Empty drums', 'rigid', 45, ['airfield']),
    g('Broken pump', 'rigid', 170, ['airfield']),
    g('Road gravel', 'rigid', 700, ['village', 'sawmill', 'inn']),
    g('Gravel sacks', 'rigid', 240, ['sands', 'sawmill', 'kell'], 2),
    g('Cut stone', 'rigid', 280, ['airfield', 'sands'], 2),
    g('Dressed stone', 'rigid', 1100, ['village', 'airfield', 'lowmoor'], 2),
    g('Fossil in plaster', 'fragile', 130, ['airfield'], 2),
    g('Blasting powder', 'fragile', 150, ['mine'], 2),
    g('Kerbstones', 'rigid', 900, ['ashby', 'port'], 2),
    g('Flux limestone', 'rigid', 1000, ['redwater'], 3),
  ],
  sands: [
    g('Trout on ice', 'rigid', 120, ['airfield', 'quarry', 'sawmill', 'inn'], 1, true),
    g('Smoked fish', 'rigid', 70, ['airfield', 'kell', 'village', 'inn']),
    g('Nets for mending', 'rigid', 60, ['airfield']),
    g('Live eels', 'liquid', 150, ['airfield', 'inn'], 1, true),
    g('Salt fish in barrels', 'rigid', 480, ['airfield', 'inn']),
    g('Water samples', 'fragile', 40, ['airfield'], 2),
    g('Fish meal', 'rigid', 650, ['lowmoor'], 2),
  ],
  sawmill: [
    g('Cedar shingles', 'rigid', 190, ['airfield', 'sands', 'kell']),
    g('Sawdust sacks', 'rigid', 100, ['sands', 'airfield']),
    g('Chainsaw for repair', 'rigid', 35, ['airfield']),
    g('Sawn timber', 'rigid', 950, ['village', 'airfield', 'inn']),
    g('Pit props', 'rigid', 800, ['mine'], 2),
    g('Fence posts', 'rigid', 600, ['lowmoor'], 2),
    g('Honey jars', 'fragile', 80, ['airfield', 'quarry', 'village'], 2),
    g('Billy goat', 'live', 70, ['kell', 'sands'], 3),
    g('Larch for boats', 'rigid', 850, ['forcefoot', 'port'], 2),
  ],
  kell: [
    g('Hut cheese', 'rigid', 90, ['airfield', 'sands', 'village']),
    g('Weather records', 'rigid', 20, ['airfield']),
    g('Empty water tank', 'rigid', 60, ['airfield']),
    g('Rock crystal', 'fragile', 50, ['airfield']),
    g('Telescope mirror', 'fragile', 110, ['airfield']),
    g('Rams', 'live', 180, ['airfield']),
  ],
  village: [
    g('Bread and pies', 'rigid', 60, ['quarry', 'sawmill', 'mine', 'inn'], 1, true),
    g('Cider barrels', 'liquid', 240, ['airfield', 'quarry', 'mine', 'inn', 'port']),
    g('Hay bales', 'rigid', 500, ['sawmill', 'airfield']),
    g('Wool blankets', 'rigid', 50, ['kell', 'sands']),
    g('Milk churns', 'liquid', 300, ['airfield', 'quarry'], 1, true),
    g('Organ pipes', 'fragile', 180, ['airfield'], 2),
    g('Prize sow', 'live', 220, ['airfield', 'sawmill'], 3),
  ],
  mine: [
    g('Ore sacks', 'rigid', 1200, ['redwater', 'airfield', 'quarry']),
    g('Copper ore', 'rigid', 1800, ['redwater'], 3),
    g('Broken winch', 'rigid', 650, ['airfield', 'village']),
    g('Empty diesel tank', 'rigid', 150, ['airfield', 'quarry']),
    g('Assay samples', 'fragile', 60, ['airfield']),
    g('Pit ponies', 'live', 420, ['village'], 3),
  ],
  inn: [
    g('Empty kegs', 'rigid', 130, ['airfield', 'village']),
    g('Hot dinners', 'rigid', 60, ['quarry', 'sands'], 1, true),
    g('Ale barrels', 'liquid', 320, ['sands', 'airfield', 'quarry']),
    g('Travellers\' trunks', 'rigid', 160, ['airfield', 'village']),
    g('Laundry hampers', 'rigid', 90, ['village', 'airfield']),
    g('Ale for the farm', 'liquid', 320, ['lowmoor'], 2),
    g('Wedding cake', 'fragile', 40, ['village', 'lowmoor'], 2),
    g('Brewing copper', 'rigid', 900, ['airfield'], 2),
    g('Whisky for the camp', 'liquid', 200, ['birk'], 3),
  ],
  lowmoor: [
    g('Potatoes', 'rigid', 900, ['inn', 'airfield']),
    g('Wool bales', 'rigid', 450, ['airfield', 'inn', 'port']),
    g('Milk churns', 'liquid', 300, ['inn', 'sands'], 1, true),
    g('Eggs in straw', 'fragile', 60, ['inn', 'airfield']),
    g('Cheeses', 'rigid', 180, ['inn', 'sands', 'airfield']),
    g('Bullocks', 'live', 900, ['inn'], 3),
  ],
  birk: [
    g('Birch logs', 'rigid', 1300, ['inn', 'airfield']),
    g('Charcoal sacks', 'rigid', 350, ['inn', 'sands']),
    g('Tar barrels', 'liquid', 400, ['sands', 'airfield']),
    g('Tanning bark', 'rigid', 500, ['airfield', 'inn']),
    g('Carved chairs', 'fragile', 120, ['inn', 'airfield']),
    g('Sled dogs', 'live', 180, ['airfield']),
    g('Oak crooks', 'rigid', 600, ['forcefoot', 'port'], 2),
  ],
  ashby: [
    g('Grain sacks', 'rigid', 600, ['airfield', 'village', 'port']),
    g('Market butter', 'rigid', 90, ['airfield', 'village', 'inn', 'tarn'], 1, true),
    g('Dale cheeses', 'rigid', 160, ['airfield', 'port', 'tarn']),
    g('Wool bales', 'rigid', 450, ['port', 'airfield']),
    g('Market post', 'rigid', 30, ['airfield', 'tarn', 'forcefoot', 'corrie']),
    g('Eggs in straw', 'fragile', 60, ['airfield', 'village', 'tarn'], 2),
    g('Long-case clock', 'fragile', 140, ['airfield', 'port'], 2),
    g('Fat lambs', 'live', 300, ['port', 'airfield'], 3),
    g('Winter hay', 'rigid', 280, ['corrie'], 5),
  ],
  tarn: [
    g('Water samples', 'fragile', 40, ['airfield', 'ashby']),
    g('Engineer\'s reports', 'rigid', 25, ['airfield', 'ashby']),
    g('Brown trout', 'rigid', 110, ['ashby', 'airfield', 'inn'], 1, true),
    g('Worn sluice gate', 'rigid', 700, ['ashby', 'airfield', 'port']),
    g('Empty cement drums', 'rigid', 120, ['airfield', 'ashby']),
    g('Turbine runner for repair', 'rigid', 950, ['port', 'airfield'], 3),
  ],
  corrie: [
    g('Fleeces', 'rigid', 200, ['airfield', 'ashby']),
    g('Bothy logbook', 'rigid', 15, ['airfield']),
    g('Ewe milk cheese', 'rigid', 90, ['ashby', 'airfield', 'village']),
    g('Rams', 'live', 180, ['ashby', 'airfield']),
    g('Sheepdog for the vet', 'live', 30, ['airfield', 'ashby'], 1, true),
  ],
  redwater: [
    g('Copper ingots', 'rigid', 1400, ['port', 'airfield']),
    g('Copper wire', 'rigid', 280, ['airfield', 'ashby', 'village', 'port']),
    g('Assay buttons', 'fragile', 30, ['airfield', 'mesa']),
    g('Burnt-out crucible', 'rigid', 260, ['airfield', 'quarry']),
    g('Empty ore sacks', 'rigid', 90, ['mine', 'airfield']),
    g('Acid carboys', 'fragile', 220, ['mine', 'quarry', 'port'], 3),
    g('Copper sheet', 'rigid', 700, ['ashby', 'forcefoot', 'port'], 3),
  ],
  mesa: [
    g('Drill cores', 'rigid', 260, ['airfield', 'redwater']),
    g('Survey sheets', 'fragile', 20, ['airfield']),
    g('Empty water drums', 'rigid', 60, ['redwater', 'airfield']),
    g('Broken theodolite', 'fragile', 35, ['airfield']),
    g('Fossil jaw in plaster', 'fragile', 120, ['airfield', 'port'], 4),
  ],
  port: [
    g('Tea chests', 'rigid', 120, ['airfield', 'ashby', 'village', 'inn', 'skerry']),
    g('Mail off the boat', 'rigid', 40, ['airfield', 'ashby', 'redwater', 'mesa', 'skerry']),
    g('Fresh fish', 'rigid', 140, ['airfield', 'ashby', 'redwater', 'inn'], 1, true),
    g('Ship\'s chandlery', 'rigid', 200, ['forcefoot', 'sands', 'skerry']),
    g('Coal sacks', 'rigid', 900, ['redwater', 'village', 'ashby', 'skerry']),
    g('Machine parts', 'rigid', 450, ['mine', 'quarry', 'redwater', 'tarn'], 2),
    g('Rum casks', 'liquid', 300, ['inn', 'village', 'ashby', 'redwater'], 2),
    g('Coke for the furnace', 'rigid', 1200, ['redwater'], 3),
    g('Lamp oil', 'liquid', 260, ['skerry'], 3),
    g('Lighthouse lens', 'fragile', 240, ['skerry'], 4),
  ],
  skerry: [
    g('Keeper\'s log', 'rigid', 15, ['airfield', 'port']),
    g('Lobsters in creels', 'live', 120, ['port', 'airfield', 'inn'], 1, true),
    g('Empty oil drums', 'rigid', 140, ['port']),
    g('Seabird eggs', 'fragile', 40, ['airfield', 'port']),
    g('Kelp ash', 'rigid', 400, ['port']),
  ],
  forcefoot: [
    g('Oars and rowlocks', 'rigid', 70, ['sands', 'port', 'ashby']),
    g('Mended nets', 'rigid', 90, ['sands', 'port']),
    g('Bilge pump for repair', 'rigid', 120, ['airfield', 'port']),
    g('Rowing boat', 'rigid', 380, ['sands', 'inn', 'port', 'ashby']),
    g('Clinker dinghy', 'rigid', 520, ['sands', 'port', 'lowmoor'], 2),
    g('Boatyard shavings', 'rigid', 150, ['ashby', 'airfield']),
  ],
};

/**
 * The big loads: what a place sends only when it is thriving and everything it runs on is coming in. Each is
 * a season's worth of what another place lives on, more than the aeroplane lifts: a run for the flatbed or the
 * scow, and a place's best work. A place with more than one sends to whichever of them is lowest.
 */
export const BIG: Partial<Record<PlaceId, readonly Goods[]>> = {
  mine: [g('Rich ore for a full blast', 'rigid', 2200, ['redwater'], 3)],
  redwater: [g('Copper for the ship', 'rigid', 2400, ['port'], 3)],
  port: [g('Winter oil for the light', 'liquid', 1800, ['skerry'], 4), g('Coke for a season', 'rigid', 2400, ['redwater'], 3)],
  sawmill: [g('Props for a new level', 'rigid', 2000, ['mine'], 2)],
  quarry: [g('Stone for the new school', 'rigid', 2000, ['village'], 2)],
  birk: [g('Oak for a keel', 'rigid', 1800, ['forcefoot'], 3)],
  ashby: [g('Harvest grain for the ship', 'rigid', 2000, ['port'], 2)],
  lowmoor: [g('The whole wool clip', 'rigid', 1600, ['port'], 2)],
  sands: [g('Fish meal for the winter', 'rigid', 1500, ['lowmoor'], 2)],
  skerry: [g('A summer of kelp ash', 'rigid', 1600, ['port'], 4)],
  forcefoot: [g('A new fishing coble', 'rigid', 1700, ['sands'], 2)],
};
/** A big load pays this much over its weight and distance: it is the best work a place has. */
export const BIG_PAY = 1.5;

/** Why a place has no big load to send yet (or the one it has). */
export type BigState =
  | { kind: 'none' }
  | { kind: 'done'; work: Work }
  | { kind: 'locked'; goods: Goods }
  | { kind: 'thrive'; goods: Goods; mornings: number }
  | { kind: 'chain'; goods: Goods; stopped: PlaceId[] }
  | { kind: 'ready'; goods: Goods; to: PlaceId };

/**
 * Has a place a big load to send: it must be thriving, every place that sends it what it runs on must be working
 * (the chain behind it whole), and the outfit trusted with it and with where it goes.
 */
export function bigState(place: PlaceId, standing: number, stock: Readonly<Record<PlaceId, number>>, thriving: Thriving | undefined, works?: Works): BigState {
  const open = new Set(openPlaces(standing));
  const reach = (BIG[place] ?? []).filter((b) => open.has(b.to[0]));
  // a load for a work that is done is not sent again (the ship's are: there is always a next ship)
  const all = reach.filter((b) => !spent(works, b));
  const can = all.filter((b) => b.standing <= standing);
  if (!open.has(place) || !reach.length) return { kind: 'none' };
  if (!all.length) return { kind: 'done', work: workAt(reach[0].to[0])! };
  if (!can.length) return { kind: 'locked', goods: all[all.length - 1] };
  // the lowest of the places it could go to
  const goods = [...can].sort((a, b) => (stock[a.to[0]] ?? 0) - (stock[b.to[0]] ?? 0))[0];
  if (!isThriving(thriving, place)) return { kind: 'thrive', goods, mornings: thriving?.[place] ?? 0 };
  const stopped = suppliers(place, TRADE).filter((p) => !isWorking(stock, p));
  if (stopped.length) return { kind: 'chain', goods, stopped };
  return { kind: 'ready', goods, to: goods.to[0] };
}

/**
 * The nearest big load ready elsewhere that a work still wants: what the board names, so a player at any place
 * knows where the best work in the country is waiting. Null: none (or the only one is here).
 */
export function bigWaiting(here: PlaceId, standing: number, stock: Readonly<Record<PlaceId, number>>, thriving: Thriving | undefined, works?: Works): { from: PlaceId; goods: Goods; to: PlaceId } | null {
  let best: { from: PlaceId; goods: Goods; to: PlaceId; time: number } | null = null;
  for (const from of Object.keys(BIG) as PlaceId[]) {
    if (from === here) continue;
    const b = bigState(from, standing, stock, thriving, works);
    if (b.kind !== 'ready' || !forWork(works, b.to, b.goods.name)) continue;
    const time = journey(here, from)?.time ?? Infinity;
    if (!best || time < best.time) best = { from, goods: b.goods, to: b.to, time };
  }
  return best && { from: best.from, goods: best.goods, to: best.to };
}

/** A big load for a work that wants no more of it. */
const spent = (works: Works | undefined, b: Goods): boolean => {
  const w = workAt(b.to[0]);
  return !!w && b.name in w.needs && !forWork(works, b.to[0], b.name);
};

const TRAIT_PAY: Record<Trait, number> = { rigid: 1, liquid: 1.25, live: 1.4, fragile: 1.5 };

export const distance = (a: PlaceId, b: PlaceId): number => Math.hypot(PLACE_BY_ID[a].x - PLACE_BY_ID[b].x, PLACE_BY_ID[a].z - PLACE_BY_ID[b].z);

/** How far it is by road between two places with yards (m). Infinity: one of them has none. */
export function roadDistance(a: PlaceId, b: PlaceId): number {
  const ya = PLACE_BY_ID[a].yard;
  const yb = PLACE_BY_ID[b].yard;
  return ya && yb ? getRoads().distance(ya, yb) : Infinity;
}

/** Can this vehicle get in and out of this place? */
export const serves = (v: Vehicle, place: PlaceId): boolean => {
  const p = PLACE_BY_ID[place];
  return v === 'heron' ? !!p.strip : v === 'truck' ? !!p.yard : !!p.landing;
};
/** The vehicles that can get in and out of a place. */
export const servedBy = (place: PlaceId): Vehicle[] => VEHICLES.filter((v) => serves(v, place));
/** Places more than one vehicle can reach: freight changes vehicles there. */
export const INTERCHANGES: readonly PlaceId[] = PLACES.filter((p) => servedBy(p.id).length > 1).map((p) => p.id);

/** How far it is by water between two places with landings (m). Infinity: one of them has none. */
export function waterDistanceBetween(a: PlaceId, b: PlaceId): number {
  const la = PLACE_BY_ID[a].landing;
  const lb = PLACE_BY_ID[b].landing;
  return la && lb ? waterDistance(la, lb) : Infinity;
}

/** How far a vehicle has to go from one place to another, its own way (m). Infinity: it cannot. */
export function wayDistance(v: Vehicle, a: PlaceId, b: PlaceId): number {
  if (!serves(v, a) || !serves(v, b)) return Infinity;
  return v === 'heron' ? distance(a, b) : v === 'truck' ? roadDistance(a, b) : waterDistanceBetween(a, b);
}

/** Past this a load is more than the aeroplane was built for (kg). */
export const HEAVY = 300;

/** What a load pays, delivered whole: further, heavier, touchier and harder places all pay more. */
export function payFor(goods: Pick<Goods, 'mass' | 'trait'>, from: PlaceId, to: PlaceId): number {
  const hard = Math.max(PLACE_BY_ID[from].rating, PLACE_BY_ID[to].rating);
  // weight pays by the kilo up to what an aeroplane lifts, and by the tonne after
  const weight = 0.6 + Math.min(goods.mass, HEAVY) / 160 + Math.max(0, goods.mass - HEAVY) / 900;
  const raw = (30 + 0.05 * distance(from, to)) * weight * TRAIT_PAY[goods.trait] * (1 + 0.18 * (hard - 1));
  return Math.round(raw / 5) * 5;
}

/** Seconds a fair run takes each of them, by how far it is its own way. */
const PACE: Record<Vehicle, (d: number) => number> = { heron: (d) => d / 26 + 50, truck: (d) => d / 11 + 60, scow: (d) => d / 7 + 70 };
/** Seconds a fair run takes a vehicle between two places it serves. */
export const fairRun = (v: Vehicle, a: PlaceId, b: PlaceId): number => PACE[v](wayDistance(v, a, b));
/** Moving freight from one vehicle to another costs this long (s). */
const CHANGE = 30;

export interface Leg {
  by: Vehicle;
  from: PlaceId;
  to: PlaceId;
}

/**
 * The quickest way to get a load from one place to another: by one vehicle
 * if one can do it, changing over where it has to. `first` holds it to
 * setting out in that vehicle. Null: there is no way.
 */
export function journey(from: PlaceId, to: PlaceId, first?: Vehicle): { time: number; legs: Leg[] } | null {
  if (from === to) return { time: 0, legs: [] };
  // every place, by each vehicle that could have brought the load there: the valley is small enough to settle them all
  type Node = { time: number; legs: Leg[] };
  const best = new Map<string, Node>();
  const key = (p: PlaceId, v: Vehicle): string => `${p}/${v}`;
  const open: { p: PlaceId; v: Vehicle | null; n: Node }[] = [{ p: from, v: null, n: { time: 0, legs: [] } }];
  let found: Node | null = null;
  while (open.length) {
    open.sort((a, b) => a.n.time - b.n.time);
    const cur = open.shift()!;
    if (cur.p === to) {
      found = cur.n;
      break;
    }
    for (const v of VEHICLES) {
      if (!serves(v, cur.p) || v === cur.v || (cur.v === null && first && v !== first)) continue;
      for (const q of PLACES) {
        if (q.id === cur.p) continue;
        const d = wayDistance(v, cur.p, q.id);
        if (!Number.isFinite(d)) continue;
        const time = cur.n.time + PACE[v](d) + (cur.v === null ? 0 : CHANGE);
        const k = key(q.id, v);
        const seen = best.get(k);
        if (seen && seen.time <= time) continue;
        const n = { time, legs: [...cur.n.legs, { by: v, from: cur.p, to: q.id }] };
        best.set(k, n);
        open.push({ p: q.id, v, n });
      }
    }
  }
  return found;
}

/** Seconds a hurried load allows, from setting out: by the quickest way there is. */
export const rushTime = (from: PlaceId, to: PlaceId): number => Math.round(journey(from, to)?.time ?? 0);

/** The vehicles that can take a load the whole way. */
export const directWays = (from: PlaceId, to: PlaceId): Vehicle[] => VEHICLES.filter((v) => serves(v, from) && serves(v, to));

/**
 * Where a vehicle should take a load next: to where it is going if the
 * vehicle can get in there, otherwise to the place to change over that makes
 * the whole journey quickest. Where the load is better off changing vehicles
 * before it goes anywhere, it stays where it is.
 */
export function nextStop(v: Vehicle, from: PlaceId, to: PlaceId): PlaceId {
  if (serves(v, to) && serves(v, from)) return to;
  const best = journey(from, to);
  if (best && best.legs[0]?.by === v) return best.legs[0].to;
  const mine = journey(from, to, v);
  return mine && best && mine.time < best.time + CHANGE ? mine.legs[0].to : from;
}

/** The first place a vehicle is bound for with these loads aboard, leaving from `at`: the nearest stop its own way (null: none of them goes anywhere by it). */
export function firstStop(v: Vehicle, items: readonly Pick<Item, 'to'>[], at: PlaceId): PlaceId | null {
  let best: PlaceId | null = null;
  for (const it of items) {
    const stop = nextStop(v, at, it.to as PlaceId);
    if (stop !== at && (!best || wayDistance(v, at, stop) < wayDistance(v, at, best))) best = stop;
  }
  return best;
}
/** The first place the truck is bound for by road. */
export const roadStop = (items: readonly Pick<Item, 'to'>[], at: PlaceId): PlaceId | null => firstStop('truck', items, at);

/** The tip for making it: a share of the pay, fading to nothing at 1.6 times the allowance. */
export const RUSH_TIP = 0.4;
export function rushTip(pay: number, rush: number, age: number): number {
  if (rush <= 0) return 0;
  const k = age <= rush ? 1 : Math.max(0, 1 - (age - rush) / (rush * 0.6));
  return Math.round((pay * RUSH_TIP * k) / 5) * 5;
}

let nextId = 1;
/** Ids only have to be unique among what is aboard and on offer; a save restores the counter past them. */
export const seedIds = (min: number): void => {
  nextId = Math.max(nextId, min);
};

/** A load on a board. `want`: what it pays over the odds because the place it is going to is short of it. */
export function makeItem(goods: Goods, from: PlaceId, to: PlaceId, want = 0): Item {
  const pay = want > 0 ? Math.round((payFor(goods, from, to) * (1 + want)) / 5) * 5 : payFor(goods, from, to);
  return { id: nextId++, name: goods.name, trait: goods.trait, mass: goods.mass, from, to, pay, ...(want > 0 ? { want } : {}), rush: goods.rush ? rushTime(from, to) : 0, age: 0, cell: -1, strapped: false, condition: 1, slide: 0, slideV: 0, sway: 0, swayV: 0, slosh: 0, sloshV: 0, stress: 0 };
}

/** Places this standing can carry freight to and from. */
export const openPlaces = (standing: number): PlaceId[] => PLACES.filter((p) => p.standing <= standing).map((p) => p.id);
/** The strips among them. */
export const openStrips = (standing: number): StripId[] => STRIPS.filter((s) => s.standing <= standing).map((s) => s.id);

/** How many loads a board shows: one more for each other way out of the place. */
export const BOARD = 4;
export const boardSize = (place: PlaceId): number => BOARD + servedBy(place).length - 1;

/** A place that has run out of what it needs has stopped working: it has less to send, and nothing another place runs on. */
export const isIdle = (place: PlaceId, stock?: Readonly<Record<PlaceId, number>>): boolean => !!stock && !!NEEDS[place] && supplyOf(stock[place]) === 'out';

/**
 * The loads waiting at a place on this visit. Outstations always have
 * something for home (nobody goes back empty), a place more than one
 * vehicle reaches has a choice of work for each where its trade allows, and
 * the very first board at the airfield is an easy one. With the country's
 * stock: a load that can go to a place that has run out of it goes there,
 * there is always one load for a place that is short where the trade has one,
 * and a place that has run out itself has one load fewer to send, and of what
 * other places run on only the last of what it made before it stopped.
 */
export function offersAt(place: PlaceId, visit: number, standing: number, stock?: Readonly<Record<PlaceId, number>>, thriving?: Thriving, works?: Works): Item[] {
  if (place === 'airfield' && visit === 0) {
    const t = TRADE.airfield;
    return [makeItem(t[0], place, 'quarry'), makeItem(t[1], place, 'quarry'), makeItem(t[2], place, 'sands')];
  }
  const r = rng(977 + visit * 7919 + place.length * 131 + place.charCodeAt(0) * 17);
  const open = new Set(openPlaces(standing));
  const pool: { goods: Goods; to: PlaceId }[] = [];
  for (const goods of TRADE[place]) {
    if (goods.standing > standing) continue;
    const dests = goods.to.filter((d) => open.has(d));
    if (!dests.length) continue;
    let to = dests[Math.floor(r() * dests.length)];
    const starved = dests.find((d) => wantOf(stock, d, goods.name) >= 0.5);
    if (starved && wantOf(stock, to, goods.name) < 0.5) to = starved;
    pool.push({ goods, to });
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const idle = isIdle(place, stock);
  if (idle) {
    // stopped: the empties and the repairs still go, and the last of what it made, and nothing more of it
    const last = pool.findIndex((p) => isProduct(p.goods));
    for (let i = pool.length - 1; i >= 0; i--) if (i !== last && isProduct(pool[i].goods)) pool.splice(i, 1);
  }
  // a thriving place has one more to send: its big load, when the chain behind it is whole
  const thrives = !!stock && isThriving(thriving, place);
  const big = stock && thrives ? bigState(place, standing, stock, thriving, works) : null;
  const size = boardSize(place) - (idle ? 1 : 0) + (thrives && big?.kind !== 'ready' ? 1 : 0);
  const picked = pool.slice(0, size);
  const rest = pool.slice(size);
  // swap loads off the end of the board for ones that fit a need, never taking a place another need is counting on
  const held = new Set<number>();
  const ensure = (has: (p: { goods: Goods; to: PlaceId }) => boolean, n: number): void => {
    let have = picked.filter(has).length;
    for (let i = picked.length - 1; i >= 0 && have < n; i--) {
      if (held.has(i) || has(picked[i])) continue;
      const j = rest.findIndex(has);
      if (j < 0) break;
      picked[i] = rest.splice(j, 1)[0];
      have++;
    }
    let keep = n;
    for (let i = 0; i < picked.length && keep > 0; i++) {
      if (!has(picked[i])) continue;
      held.add(i);
      keep--;
    }
  };
  // where there is more than one way out there is a choice of work for each
  const ways = servedBy(place);
  if (ways.length > 1) for (const v of ways) ensure((p) => serves(v, p.to) && (v !== 'heron' || p.goods.mass <= HEAVY), 2);
  ensure((p) => wantOf(stock, p.to, p.goods.name) > 0, 1);
  if (place !== 'airfield' && !picked.some((p) => p.to === 'airfield')) {
    // (a place that has stopped sends an empty home, not more of what it no longer makes)
    const home = pool.find((p) => p.goods.to.includes('airfield') && !(idle && isProduct(p.goods))) ?? pool.find((p) => p.goods.to.includes('airfield'));
    let slot = picked.length - 1;
    while (slot >= 0 && held.has(slot)) slot--;
    if (home && slot >= 0) picked[slot] = { goods: home.goods, to: 'airfield' };
  }
  const board = picked.map((p) => makeItem(p.goods, place, p.to, wantOf(stock, p.to, p.goods.name)));
  if (big?.kind === 'ready') {
    const it = makeItem(big.goods, place, big.to, wantOf(stock, big.to, big.goods.name));
    it.pay = Math.round((it.pay * BIG_PAY) / 5) * 5;
    it.big = true;
    board.unshift(it);
  }
  return board;
}
