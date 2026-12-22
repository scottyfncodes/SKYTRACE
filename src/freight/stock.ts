/**
 * What keeps the country going. Every place but home lives on one thing it
 * cannot make for itself, its need: the smelter on coke and coal, the light
 * on lamp oil, the logging camp on stores. A place keeps a few days of it,
 * uses a day's worth every night, and only freight brings more: the
 * country's own carts and boats now and then, and whatever the outfit
 * carries. A place running short pays more for what it needs, and a place
 * that has run out has stopped working: it makes nothing that another place
 * runs on, so the shortage travels down the chain (no ore from the mine, no
 * copper from the smelter, no cargo for the ship). Pure, tested.
 */
import { rng } from '../core/math';
import { HOME, PLACES, type PlaceId } from '../world/worldData';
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
  sands: { what: 'Ice and boat gear', staples: ['Block ice', 'Fuel drums', 'Outboard motor', 'Mended nets', 'Ship\'s chandlery', 'Oars and rowlocks', 'Boat timber', 'A new fishing coble'] },
  sawmill: { what: 'Saw blades and fuel', staples: ['Saw blades', 'Fuel drums', 'Diesel tank', 'Generator', 'Groceries', 'Bread and pies'] },
  kell: { what: 'Food and water', staples: ['Groceries', 'Water tank', 'Smoked fish', 'Wool blankets'] },
  village: { what: 'Building materials', staples: ['Cement', 'Roofing iron', 'Sawn timber', 'Road gravel', 'Dressed stone', 'Shop window', 'Stone for the new school'] },
  mine: { what: 'Pit props and diesel', staples: ['Pit props', 'Diesel tank', 'Drill bits', 'Blasting powder', 'Machine parts', 'Winding engine', 'Props for a new level'] },
  inn: { what: 'Food and drink', staples: ['Bar stock', 'Trout on ice', 'Smoked fish', 'Bread and pies', 'Cider barrels', 'Potatoes', 'Milk churns', 'Cheeses', 'Fresh fish', 'Rum casks', 'Market butter'] },
  lowmoor: { what: 'Seed and fencing', staples: ['Seed potatoes', 'Fence posts', 'Fish meal', 'Tractor', 'Heifers', 'Fish meal for the winter'] },
  birk: { what: 'Camp stores', staples: ['Camp stores', 'Whisky for the camp', 'Donkey engine', 'Mail sacks'] },
  ashby: { what: 'Coal and tea for the market', staples: ['Coal sacks', 'Tea chests', 'Fresh fish', 'Rum casks', 'Copper wire'] },
  forcefoot: { what: 'Boat timber', staples: ['Larch for boats', 'Oak crooks', 'Copper sheet', 'Ship\'s chandlery', 'Oak for a keel'] },
  tarn: { what: 'Food and spares for the dam', staples: ['Sluice gear', 'Machine parts', 'Market butter', 'Dale cheeses', 'Eggs in straw', 'Market post'] },
  corrie: { what: 'Winter hay and stores', staples: ['Winter hay', 'Bothy stores', 'Market post'] },
  redwater: { what: 'Ore and fuel for the furnace', staples: ['Coke for the furnace', 'Coal sacks', 'Ore sacks', 'Copper ore', 'Flux limestone', 'Firebricks', 'Rich ore for a full blast', 'Coke for a season'] },
  mesa: { what: 'Post and instruments', staples: ['Country mail', 'Mail off the boat', 'Theodolite', 'Assay buttons', 'Doctor\'s bag'] },
  port: { what: 'Cargo for the next ship', staples: ['Copper ingots', 'Copper sheet', 'Wool bales', 'Grain sacks', 'Kerbstones', 'Larch for boats', 'Oak crooks', 'Kelp ash', 'Copper for the ship', 'Harvest grain for the ship', 'The whole wool clip', 'A summer of kelp ash'] },
  skerry: { what: 'Lamp oil and coal', staples: ['Lamp oil', 'Coal sacks', 'Ship\'s chandlery', 'Tea chests', 'Lighthouse lens', 'Winter oil for the light'] },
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

/** Days of keep a load brings: about a day for a sack of mail, three for 800 kg, five for a tonne and a half of coke. */
export const daysIn = (mass: number): number => 1 + Math.min(mass, 1600) / 400;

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
  by: Vehicle | 'others' | 'run';
}

/** How much each place keeps, where a work done there lets it keep more than FULL (absent: FULL). */
export type Keeps = Partial<Record<PlaceId, number>>;

/** A load of what a place needs, arrived: its stock goes up. Returns the days it brought (0: not a staple). */
export function supply(stock: Record<PlaceId, number>, to: PlaceId, name: string, mass: number, keeps?: Keeps): number {
  if (!isStaple(to, name)) return 0;
  const before = stock[to] ?? 0;
  stock[to] = Math.min(keeps?.[to] ?? FULL, before + daysIn(mass));
  return stock[to] - before;
}

type Trade = Readonly<Record<PlaceId, readonly { name: string; to: readonly PlaceId[] }[]>>;

/** Is this load something another place runs on (a product), rather than an empty, a return or a repair? */
export const isProduct = (goods: { name: string; to: readonly PlaceId[] }): boolean => goods.to.some((d) => isStaple(d, goods.name));

/** Is a place working: anything without a need, or with some of it left. */
export const isWorking = (stock: Readonly<Record<PlaceId, number>>, place: PlaceId): boolean => !NEEDS[place] || supplyOf(stock[place] ?? FULL) !== 'out';

/** What a place that has run out has stopped sending, by name. */
export const stoppedSending = (place: PlaceId, trade: Trade): string[] => [...new Set(trade[place].filter(isProduct).map((g) => g.name))];

/** Every load in the country's trade that keeps a place going, and where it comes from. */
export function sources(to: PlaceId, trade: Trade): { from: PlaceId; name: string }[] {
  const need = NEEDS[to];
  if (!need) return [];
  return PLACES.flatMap((p) => (p.id === to ? [] : trade[p.id].filter((g) => g.to.includes(to) && need.staples.includes(g.name)).map((g) => ({ from: p.id, name: g.name }))));
}

/** The places that send what a place needs. */
export const suppliers = (to: PlaceId, trade: Trade): PlaceId[] => [...new Set(sources(to, trade).map((s) => s.from))];

/** How often the country's own carts and boats get through to a place on a given night, from a supplier that is working. */
export const OTHERS = 0.24;
/** What they bring when they do (days). */
export const OTHERS_BRING = 3;
/** When every supplier has stopped, a little still gets through now and then, out of what was put by. */
export const TRICKLE = 0.15;
export const TRICKLE_BRING = 1.5;

/**
 * Overnight: every open place uses a day of what it needs, and the
 * country's own carts and boats get through to some of them, but only from a
 * place that is working: a mine that has stopped sends no ore. When all of a
 * place's suppliers have stopped, a little still gets through now and then,
 * so nothing is lost for good. Who gets what is fixed by the day, so a night
 * always goes the same way. Returns the deliveries made by others, for the
 * record.
 */
export function overnight(stock: Record<PlaceId, number>, day: number, open: ReadonlySet<PlaceId>, trade: Trade, keeps?: Keeps, cold?: { use: number; carts: number }): { to: PlaceId; from: PlaceId; name: string }[] {
  // who is working is read before anyone uses tonight's day: a cart sets out with what was there
  const working = new Set(PLACES.filter((p) => isWorking(stock, p.id)).map((p) => p.id));
  const brought: { to: PlaceId; from: PlaceId; name: string }[] = [];
  const r = rng(7121 + day * 613);
  for (const p of PLACES) {
    const need = NEEDS[p.id];
    const roll = r();
    const pick = r();
    if (!need || !open.has(p.id)) continue;
    // (a winter night uses more, and the carts get through less: see winter.ts)
    stock[p.id] = Math.max(0, (stock[p.id] ?? 0) - (cold?.use ?? 1));
    // the country's carts go between its own places: what comes in through the airfield comes only if the outfit carries it
    const all = sources(p.id, trade).filter((s) => s.from !== HOME);
    const live = all.filter((s) => working.has(s.from));
    if (live.length) {
      if (roll < OTHERS * (cold?.carts ?? 1)) {
        stock[p.id] = Math.min(keeps?.[p.id] ?? FULL, stock[p.id] + OTHERS_BRING);
        brought.push({ to: p.id, ...live[Math.floor(pick * live.length)] });
      }
    } else if (roll < TRICKLE * (cold?.carts ?? 1)) {
      // (what was put by, from nobody in particular: not on the record)
      stock[p.id] = Math.min(keeps?.[p.id] ?? FULL, stock[p.id] + TRICKLE_BRING);
    }
  }
  return brought;
}

/** Mornings in a row a place has to wake stocked before it is thriving. */
export const THRIVE = 3;

/** Mornings in a row each place has woken stocked (absent: none). */
export type Thriving = Partial<Record<PlaceId, number>>;

/** Is a place thriving: open, and stocked every morning for the last few. */
export const isThriving = (thriving: Thriving | undefined, place: PlaceId): boolean => (thriving?.[place] ?? 0) >= THRIVE;

/**
 * A new morning: a place that woke stocked has one more morning in a row, any other starts again from none.
 * Only the places open to the outfit are counted (the rest use nothing, and are nobody's work yet).
 */
export function countMornings(thriving: Thriving, stock: Readonly<Record<PlaceId, number>>, open: ReadonlySet<PlaceId>): void {
  for (const p of PLACES) {
    if (!NEEDS[p.id] || !open.has(p.id)) {
      delete thriving[p.id];
      continue;
    }
    if (supplyOf(stock[p.id] ?? 0) === 'stocked') thriving[p.id] = (thriving[p.id] ?? 0) + 1;
    else delete thriving[p.id];
  }
}

/** How the places open to the outfit stand this morning: the country line on the chart. */
export interface CountryLine {
  /** Open places that need anything. */
  places: number;
  thriving: number;
  /** Stocked, but not yet thriving. */
  stocked: number;
  short: number;
  out: number;
}
export function countryLine(stock: Readonly<Record<PlaceId, number>>, thriving: Thriving | undefined, open: ReadonlySet<PlaceId>): CountryLine {
  const line: CountryLine = { places: 0, thriving: 0, stocked: 0, short: 0, out: 0 };
  for (const p of PLACES) {
    if (!NEEDS[p.id] || !open.has(p.id)) continue;
    line.places++;
    const s = supplyOf(stock[p.id] ?? 0);
    if (s === 'out') line.out++;
    else if (s === 'short') line.short++;
    else if (isThriving(thriving, p.id)) line.thriving++;
    else line.stocked++;
  }
  return line;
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
