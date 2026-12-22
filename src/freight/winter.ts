/**
 * The winter: what comes after the country is made. The night the last work is built the ledger says when the
 * first snow is due, and from then the outfit has a few days to get the country ready. Through the winter every
 * night is cold, so every place uses more of what it lives on; the country's own carts get through half as often;
 * and on a night of gales the boats stay in, and on a night of snow nothing flies to the high strips, so a regular
 * run by water or by air does not come. The lorries keep going.
 *
 * What the outfit can do about it: put runs on, carry, and buy a winter store at a place, which lets it keep more
 * of what it needs. A store is only room: it is filled by freight, the outfit's own and the runs', like any other
 * stock. The winter is kept if no place runs out before spring. Spring comes whether or not it is; the ledger says
 * how it went, and the next winter comes round later in the year.
 *
 * Every number here is read from the weather the country already has, and the day: nothing is random. Pure, tested.
 */
import { HOME, PLACES, PLACE_BY_ID, type PlaceId } from '../world/worldData';
import { DUSK, skyAt } from './day';
import { distance } from './jobs';
import { runLegs, type Runs } from './runs';
import { FULL, NEEDS, isWorking } from './stock';
import { keeps, type Works } from './works';

/** Days between the country made and the first snow: the time there is to get ready. */
export const WARN = 10;
/** Nights a winter lasts. */
export const LENGTH = 8;
/** Days from one spring to the next winter. */
export const REST = 20;
/** Days of what it lives on a place uses on a winter night (one on any other). */
export const COLD = 1.5;
/** How much of the time the country's own carts get through in winter, against the rest of the year. */
export const CARTS = 0.5;
/** Days more a place with a winter store keeps. */
export const STORE = 7;

/** A winter gone: the day it began, and the places that ran out in it (none: kept). */
export interface WinterPast {
  from: number;
  cold: PlaceId[];
}
/** The outfit's winters: absent until the country is made. */
export interface Winter {
  /** The day the next (or this) winter begins. */
  next: number;
  /** Places that have run out in this winter so far. */
  cold: PlaceId[];
  /** Winters gone, first first. */
  past: WinterPast[];
  /** Places with a winter store. */
  stores: PlaceId[];
}

/** The winter that begins when the country is made, on the night of `day`. */
export const firstWinter = (day: number): Winter => ({ next: day + WARN, cold: [], past: [], stores: [] });

export type Season =
  | { kind: 'none' }
  /** The snow is due in `in` days, on day `from`. */
  | { kind: 'coming'; in: number; from: number }
  /** This is the `night`th night of the winter, `left` more after it, spring on day `spring`. */
  | { kind: 'winter'; night: number; left: number; spring: number };

/** Where the year stands on `day` (the night that closes it counts). */
export function seasonOf(w: Winter | undefined, day: number): Season {
  if (!w) return { kind: 'none' };
  if (day < w.next) return { kind: 'coming', in: w.next - day, from: w.next };
  const night = day - w.next + 1;
  return { kind: 'winter', night, left: LENGTH - night, spring: w.next + LENGTH };
}
export const isWinter = (w: Winter | undefined, day: number): boolean => seasonOf(w, day).kind === 'winter';

/** The weather on the night that closes `day`: gales keep the boats in, snow keeps the aeroplanes off the high strips. */
export interface Night {
  gale: boolean;
  snow: boolean;
}
export function nightOf(day: number): Night {
  const sky = skyAt(day, DUSK, Infinity);
  return { gale: sky.speed > 6.5, snow: sky.rain > 0.05 };
}

/** Does this place's regular run get through tonight? Lorries always do; boats not in a gale; aeroplanes not in snow. */
export function runGoes(to: PlaceId, from: PlaceId, night: Night): boolean {
  return runLegs(from, to).every((l) => !(l.by === 'scow' && night.gale) && !(l.by === 'heron' && night.snow));
}
/** The runs that stay in tonight, by the place each supplies. */
export const runsKept = (runs: Runs, night: Night): PlaceId[] => (Object.entries(runs) as [PlaceId, Runs[PlaceId]][]).filter(([to, r]) => r && !runGoes(to, r.from, night)).map(([to]) => to);
/** What a run goes by that a night can stop: the words for the sheet ("by boat, not in a gale"). */
export function runWeather(to: PlaceId, from: PlaceId): '' | 'gale' | 'snow' | 'both' {
  const by = new Set(runLegs(from, to).map((l) => l.by));
  return by.has('scow') && by.has('heron') ? 'both' : by.has('scow') ? 'gale' : by.has('heron') ? 'snow' : '';
}

/** What a winter store costs at a place: the further from the airfield, the dearer the building of it ($500s). */
export const storeCost = (place: PlaceId): number => Math.round((2000 + distance(HOME, place)) / 500) * 500;
/** Can a store be built here: a place that lives on something, without one, once the country is made. */
export const canStore = (w: Winter | undefined, place: PlaceId): boolean => !!w && !!NEEDS[place] && !w.stores.includes(place);

/** How much every place keeps: more with its work built, more again with a winter store. */
export function keepsOf(works: Works | undefined, w: Winter | undefined): Partial<Record<PlaceId, number>> {
  const out: Partial<Record<PlaceId, number>> = { ...keeps(works) };
  for (const p of w?.stores ?? []) out[p] = (out[p] ?? FULL) + STORE;
  return out;
}
/** The most one place keeps. */
export const keepAt = (place: PlaceId, works: Works | undefined, w: Winter | undefined): number => keepsOf(works, w)[place] ?? FULL;

/**
 * A winter morning is counted: any open place that has run out goes on the winter's list. Returns the places that
 * went cold this morning for the first time this winter.
 */
export function countCold(w: Winter, stock: Readonly<Record<PlaceId, number>>, open: ReadonlySet<PlaceId>): PlaceId[] {
  const now = PLACES.filter((p) => NEEDS[p.id] && open.has(p.id) && !isWorking(stock, p.id) && !w.cold.includes(p.id)).map((p) => p.id);
  w.cold.push(...now);
  return now;
}

/** The last night of a winter is over: it goes on the record, and the next one is due after the summer. */
export function endWinter(w: Winter): WinterPast {
  const past = { from: w.next, cold: [...w.cold] };
  w.past.push(past);
  w.next += LENGTH + REST;
  w.cold = [];
  return past;
}

/** Places short or out on a winter morning, for the board: what will not see the night through. */
export const atRisk = (stock: Readonly<Record<PlaceId, number>>, open: ReadonlySet<PlaceId>): PlaceId[] =>
  PLACES.filter((p) => NEEDS[p.id] && open.has(p.id) && (stock[p.id] ?? 0) < COLD).sort((a, b) => (stock[a.id] ?? 0) - (stock[b.id] ?? 0)).map((p) => p.id);

/** Read the winter out of a save. A made country with no winter yet gets its first from `day`; anything unsound is dropped. */
export function loadWinter(raw: unknown, made: number, day: number): Winter | undefined {
  if (!made) return undefined;
  const r = raw as Partial<Winter> | undefined;
  const places = (a: unknown): PlaceId[] => (Array.isArray(a) ? [...new Set(a.filter((id) => typeof id === 'string' && PLACE_BY_ID[id as PlaceId] && NEEDS[id as PlaceId]))] as PlaceId[] : []);
  const next = Math.round(Number(r?.next));
  if (!r || !Number.isFinite(next) || next < 1) return firstWinter(day);
  const past = Array.isArray(r.past) ? r.past.filter((p) => p && Number.isFinite(Number(p.from))).map((p) => ({ from: Math.round(Number(p.from)), cold: places(p.cold) })) : [];
  return { next, cold: places(r.cold), past, stores: places(r.stores) };
}

/** "Kept": no place ran out. The words for a winter gone. */
export const keptOf = (p: WinterPast): boolean => p.cold.length === 0;

/** Build a winter store at a place, with the cash in hand. False: it cannot be built (none due, one there, or short). */
export function buildStore(c: { cash: number; winter?: Winter }, place: PlaceId): boolean {
  if (!canStore(c.winter, place) || c.cash < storeCost(place)) return false;
  c.cash -= storeCost(place);
  c.winter!.stores.push(place);
  return true;
}

/** How a place is kept going through a winter night, in words for its sheet. */
export function winterWay(place: PlaceId, runs: Runs): string {
  const r = runs[place];
  if (!r) return 'No run of yours: only what you carry, and the carts now and then';
  const w = runWeather(place, r.from);
  if (w === 'gale') return 'Its run comes by water: not on a night of gales';
  if (w === 'snow') return 'Its run comes by air: not on a night of snow';
  if (w === 'both') return 'Its run comes by water and air: not in gales or snow';
  return 'Its run comes by road, every night';
}

/** What tonight's weather does, in a line ("" when it stops nothing). */
export function nightWords(n: Night): string {
  if (n.gale && n.snow) return 'Gales and snow tonight: no boats, and no flights to the high strips';
  if (n.gale) return 'Gales tonight: the boats stay in';
  if (n.snow) return 'Snow tonight: no flights to the high strips';
  return '';
}

/** Days in hand, said short: "a day", "3 days", "none". */
const daysIn = (d: number): string => (d < 0.5 ? 'nothing' : d < 1.5 ? 'a day' : `${Math.floor(d)} days`);

/**
 * The board's note through the warning and the winter: what is coming, and the place least ready for it. A place
 * is weighed by what it has and what keeps it going (a lorry run is safe; anything else is exposed).
 */
export function winterNote(w: Winter | undefined, day: number, stock: Readonly<Record<PlaceId, number>>, runs: Runs, open: ReadonlySet<PlaceId>): { head: string; sub: string; place: PlaceId | null } | null {
  const s = seasonOf(w, day);
  if (s.kind === 'none' || (s.kind === 'coming' && s.in > WARN)) return null;
  const exposed = (p: PlaceId): number => (!runs[p] ? 1 : runWeather(p, runs[p]!.from) ? 0.5 : 0);
  const places = PLACES.filter((p) => NEEDS[p.id] && open.has(p.id)).map((p) => p.id);
  // the worst first: least in hand, for how exposed it is
  const worst = places.filter((p) => exposed(p) > 0 || stock[p] < COLD).sort((a, b) => stock[a] / (0.5 + exposed(a)) - stock[b] / (0.5 + exposed(b)))[0];
  const name = worst ? PLACE_BY_ID[worst].name : '';
  if (s.kind === 'coming') {
    const head = s.in === 1 ? 'Snow due tomorrow' : `Snow due in ${s.in} days`;
    return { head, sub: worst ? `${name} has ${daysIn(stock[worst])} in hand` : 'Every place is ready', place: worst ?? null };
  }
  const tonight = nightWords(nightOf(day));
  const head = `Winter, night ${s.night} of ${LENGTH}${tonight ? `. ${tonight.split(':')[0]}` : ''}`;
  const risk = places.filter((p) => stock[p] < COLD).sort((a, b) => stock[a] - stock[b])[0];
  const sub = risk ? `${PLACE_BY_ID[risk].name} has ${daysIn(stock[risk])} in hand` : worst ? `${name} has ${daysIn(stock[worst])} in hand` : 'Every place will see tonight through';
  return { head, sub, place: risk ?? worst ?? null };
}

/** The chart's winter line: when the snow is due, how far through it is, or how the winters have gone. */
export function winterLine(w: Winter | undefined, day: number): string {
  const s = seasonOf(w, day);
  if (s.kind === 'none') return '';
  const record = w!.past.length ? ` Winters kept: ${w!.past.filter(keptOf).length} of ${w!.past.length}.` : '';
  if (s.kind === 'winter') return `Winter: night ${s.night} of ${LENGTH}, spring on day ${s.spring}. ${w!.cold.length ? `${w!.cold.length} ${w!.cold.length === 1 ? 'place has' : 'places have'} run out.` : 'Nothing has run out.'}${record}`;
  return `Snow due on day ${s.from}, in ${s.in === 1 ? 'a day' : `${s.in} days`}. A winter night uses ${COLD} days of what a place needs.${record}`;
}
