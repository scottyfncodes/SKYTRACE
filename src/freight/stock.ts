/**
 * What keeps the country going. Every place but home lives on one thing it
 * cannot make for itself, its need: the smelter on coke and coal, the light
 * on lamp oil, the logging camp on stores. A place keeps a few days of it,
 * uses a day's worth every night, and only freight brings more: the
 * country's own carts and boats now and then, and whatever the outfit
 * carries. A place running short pays more for what it needs, and a place
 * that has run out sends less, because it has stopped working. Pure, tested.
 */
import { rng } from '../core/math';
import { PLACES, type PlaceId } from '../world/worldData';
import type { Vehicle } from './jobs';

export interface Need {
  /** What it runs on, as the chart says it. */
  what: string;
  /** The freight that brings it, by name: other loads are welcome, and do not keep it going. */
  staples: readonly string[];
}

/** What each place lives on. Home has everything brought to it, and needs nothing. */
export const NEEDS: Partial<Record<PlaceId, Need>> = {
  quarry: { what: 'Fuel and drill steel', staples: ['Fuel drums', 'Diesel tank', 'Drill bits', 'Generator', 'Machine parts'] },
  sands: { what: 'Ice and boat gear', staples: ['Block ice', 'Fuel drums', 'Outboard motor', 'Mended nets', 'Ship\'s chandlery', 'Oars and rowlocks', 'Boat timber'] },
  sawmill: { what: 'Saw blades and fuel', staples: ['Saw blades', 'Fuel drums', 'Generator', 'Groceries'] },
  kell: { what: 'Food and water', staples: ['Groceries', 'Water tank', 'Smoked fish', 'Wool blankets'] },
  village: { what: 'Building materials', staples: ['Cement', 'Roofing iron', 'Sawn timber', 'Road gravel', 'Dressed stone', 'Shop window'] },
  mine: { what: 'Pit props and diesel', staples: ['Pit props', 'Diesel tank', 'Drill bits', 'Blasting powder', 'Machine parts', 'Winding engine'] },
  inn: { what: 'Food and drink', staples: ['Bar stock', 'Trout on ice', 'Smoked fish', 'Bread and pies', 'Cider barrels', 'Potatoes', 'Milk churns', 'Cheeses', 'Fresh fish', 'Rum casks', 'Market butter'] },
  lowmoor: { what: 'Seed and fencing', staples: ['Seed potatoes', 'Fence posts', 'Fish meal', 'Tractor', 'Heifers'] },
  birk: { what: 'Camp stores', staples: ['Camp stores', 'Whisky for the camp', 'Donkey engine', 'Mail sacks'] },
  ashby: { what: 'Coal and tea for the market', staples: ['Coal sacks', 'Tea chests', 'Fresh fish', 'Rum casks', 'Copper wire'] },
  forcefoot: { what: 'Boat timber', staples: ['Larch for boats', 'Oak crooks', 'Copper sheet', 'Ship\'s chandlery'] },
  tarn: { what: 'Food and spares for the dam', staples: ['Sluice gear', 'Machine parts', 'Market butter', 'Dale cheeses', 'Eggs in straw', 'Market post'] },
  corrie: { what: 'Winter hay and stores', staples: ['Winter hay', 'Bothy stores', 'Market post'] },
  redwater: { what: 'Ore and fuel for the furnace', staples: ['Coke for the furnace', 'Coal sacks', 'Ore sacks', 'Copper ore', 'Flux limestone', 'Firebricks'] },
  mesa: { what: 'Post and instruments', staples: ['Country mail', 'Mail off the boat', 'Theodolite', 'Assay buttons', 'Doctor\'s bag'] },
  port: { what: 'Cargo for the next ship', staples: ['Copper ingots', 'Copper sheet', 'Wool bales', 'Grain sacks', 'Kerbstones', 'Larch for boats', 'Oak crooks', 'Kelp ash'] },
  skerry: { what: 'Lamp oil and coal', staples: ['Lamp oil', 'Coal sacks', 'Ship\'s chandlery', 'Tea chests', 'Lighthouse lens'] },
};

/** The most a place will keep (days). */
export const FULL = 6;
/** Under this a place is short (days). */
export const SHORT = 2;

export type Supply = 'out' | 'short' | 'stocked';
export const supplyOf = (days: number): Supply => (days < 0.5 ? 'out' : days < SHORT ? 'short' : 'stocked');

/** What a load of what a place needs pays over the odds, by how badly it needs it. */
export const WANT_PAY: Record<Supply, number> = { out: 0.5, short: 0.25, stocked: 0 };

/** Does this load keep that place going? */
export const isStaple = (to: PlaceId, name: string): boolean => !!NEEDS[to]?.staples.includes(name);

/** What a load of what a place needs pays over the odds there today (a share of its pay; 0: nothing extra). */
export function wantOf(stock: Readonly<Record<PlaceId, number>> | undefined, to: PlaceId, name: string): number {
  if (!stock || !isStaple(to, name)) return 0;
  return WANT_PAY[supplyOf(stock[to] ?? FULL)];
}

/** Days of keep a load brings: half a day for a mail sack, three for a tonne and a quarter of coke. */
export const daysIn = (mass: number): number => 0.5 + Math.min(mass, 1600) / 500;

/** Every place's stock on the first morning: some places are already getting low. */
export function freshStock(): Record<PlaceId, number> {
  const out = {} as Record<PlaceId, number>;
  const r = rng(4049);
  for (const p of PLACES) out[p.id] = NEEDS[p.id] ? 1 + Math.floor(r() * 4) : FULL;
  return out;
}

/** Who brought a place its last load of what it needs, and when. */
export interface LastIn {
  day: number;
  name: string;
  from: PlaceId;
  /** The outfit's vehicle, or the country's own carts and boats. */
  by: Vehicle | 'others';
}

/** A load of what a place needs, arrived: its stock goes up. Returns the days it brought (0: not a staple). */
export function supply(stock: Record<PlaceId, number>, to: PlaceId, name: string, mass: number): number {
  if (!isStaple(to, name)) return 0;
  const before = stock[to] ?? 0;
  stock[to] = Math.min(FULL, before + daysIn(mass));
  return stock[to] - before;
}

type Trade = Readonly<Record<PlaceId, readonly { name: string; to: readonly PlaceId[] }[]>>;

/** Every load in the country's trade that keeps a place going, and where it comes from. */
export function sources(to: PlaceId, trade: Trade): { from: PlaceId; name: string }[] {
  const need = NEEDS[to];
  if (!need) return [];
  return PLACES.flatMap((p) => (p.id === to ? [] : trade[p.id].filter((g) => g.to.includes(to) && need.staples.includes(g.name)).map((g) => ({ from: p.id, name: g.name }))));
}

/** The places that send what a place needs. */
export const suppliers = (to: PlaceId, trade: Trade): PlaceId[] => [...new Set(sources(to, trade).map((s) => s.from))];

/** How often the country's own carts and boats get through to a place on a given night. */
export const OTHERS = 0.3;
/** What they bring when they do (days). */
export const OTHERS_BRING = 3;

/**
 * Overnight: every open place uses a day of what it needs, and the
 * country's own carts and boats get through to some of them. Who gets what is
 * fixed by the day, so a night always goes the same way. Returns the
 * deliveries made by others, for the record.
 */
export function overnight(stock: Record<PlaceId, number>, day: number, open: ReadonlySet<PlaceId>, trade: Trade): { to: PlaceId; from: PlaceId; name: string }[] {
  const brought: { to: PlaceId; from: PlaceId; name: string }[] = [];
  const r = rng(7121 + day * 613);
  for (const p of PLACES) {
    const need = NEEDS[p.id];
    const roll = r();
    const pick = r();
    if (!need || !open.has(p.id)) continue;
    stock[p.id] = Math.max(0, (stock[p.id] ?? 0) - 1);
    if (roll < OTHERS) {
      stock[p.id] = Math.min(FULL, stock[p.id] + OTHERS_BRING);
      const all = sources(p.id, trade);
      if (all.length) brought.push({ to: p.id, ...all[Math.floor(pick * all.length)] });
    }
  }
  return brought;
}

/** The places open to the outfit that are short or out, worst first. */
export function wanting(stock: Readonly<Record<PlaceId, number>>, open: ReadonlySet<PlaceId>): PlaceId[] {
  return PLACES.filter((p) => NEEDS[p.id] && open.has(p.id) && supplyOf(stock[p.id] ?? FULL) !== 'stocked')
    .sort((a, b) => (stock[a.id] ?? 0) - (stock[b.id] ?? 0))
    .map((p) => p.id);
}

/** "2 days", "a day", "half a day", "none": what a place has left, as you would say it. */
export function daysWord(days: number): string {
  if (days < 0.5) return 'none left';
  if (days < 1) return 'less than a day left';
  const n = Math.floor(days);
  return n === 1 ? 'a day left' : `${n} days left`;
}

/** The key a pair of places is counted under: one lane each way round. */
export const laneKey = (a: PlaceId, b: PlaceId): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
