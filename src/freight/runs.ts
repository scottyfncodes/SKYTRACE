/**
 * Regular runs: what the outfit's money buys once the workshop has nothing more to sell. Once you know a run
 * (you have carried loads along it), you can put your own lorry and driver on it (a boat, or an aeroplane, where no
 * road goes): every night its
 * supplier is working, it brings the place a day and a half of what it lives on. It costs the lorry up front
 * and a driver's wage every night after, on the ledger. One regular run to a place.
 *
 * It is how the money turns into the country running while you are elsewhere, carrying its big loads.
 */
import { PLACE_BY_ID, type PlaceId } from '../world/worldData';
import { TRADE, distance, journey, openPlaces, wayDistance, type Leg, type Vehicle } from './jobs';
import { NEEDS, isStaple, isWorking, laneKey } from './stock';

export interface Run {
  /** Where the lorry loads. */
  from: PlaceId;
  /** What it brings. */
  name: string;
  /** The day it was put on. */
  since: number;
}
/** The outfit's regular runs, by the place each one supplies. */
export type Runs = Partial<Record<PlaceId, Run>>;

/** Loads you must have carried along a lane (either way) before you can put a regular run on it. */
export const RUN_LANES = 3;
/** Days of what it needs a regular run brings a place each night its supplier is working. */
export const RUN_BRING = 1.5;

/** What the lorry costs to put on a run (to the $500), and its driver a night (to the $5), by how far it goes. */
export const runCost = (from: PlaceId, to: PlaceId): number => Math.round((3000 + 3 * distance(from, to)) / 500) * 500;
export const runWage = (from: PlaceId, to: PlaceId): number => Math.round((40 + distance(from, to) / 40) / 5) * 5;

/**
 * How a run goes: by road if a road joins the two places, else by water, else the quickest way there is (by air,
 * or changing over on the way). It is what goes on it, and what is seen on the way.
 */
export function runLegs(from: PlaceId, to: PlaceId): Leg[] {
  for (const by of ['truck', 'scow'] as const) if (Number.isFinite(wayDistance(by, from, to))) return [{ by, from, to }];
  return journey(from, to)?.legs ?? [];
}

const KIT: Record<Vehicle, { a: string; the: string; crew: string }> = {
  truck: { a: 'a lorry', the: 'the lorry', crew: 'driver' },
  scow: { a: 'a boat', the: 'the boat', crew: 'skipper' },
  heron: { a: 'an aeroplane', the: 'the aeroplane', crew: 'pilot' },
};
/** A run in words: what goes on it ("a lorry", "a lorry and a boat") and who works it ("driver", or "crew" for more than one). */
export function runKit(from: PlaceId, to: PlaceId): { a: string; the: string; crew: string } {
  const by = [...new Set(runLegs(from, to).map((l) => l.by))];
  if (by.length === 1) return KIT[by[0]];
  return { a: by.map((v) => KIT[v].a).join(' and '), the: by.map((v) => KIT[v].the).join(' and '), crew: 'crew' };
}

/** The start of a sentence saying what a run does: "A lorry and a driver bring", "A lorry and a boat, and their crews, bring". */
export function runWords(from: PlaceId, to: PlaceId): string {
  const k = runKit(from, to);
  const what = k.a[0].toUpperCase() + k.a.slice(1);
  return k.crew === 'crew' ? `${what}, and their crews, bring` : `${what} and a ${k.crew} bring`;
}

/** A run that could be put on to a place: where from, with what, and what it costs. */
export interface RunOffer {
  from: PlaceId;
  name: string;
  cost: number;
  wage: number;
  /** Loads carried along the lane so far: RUN_LANES or more and it can be put on. */
  carried: number;
}

/**
 * The run that could supply a place: from the place that sends it something it lives on that you have carried
 * the most along (the nearer on a tie), with the heaviest of what it lives on from there. Null: nothing could
 * (a place that needs nothing, or one not open to you).
 */
export function runOffer(to: PlaceId, lanes: Readonly<Record<string, number>>, standing: number): RunOffer | null {
  const open = new Set(openPlaces(standing));
  if (!NEEDS[to] || !open.has(to)) return null;
  let best: RunOffer | null = null;
  for (const from of open) {
    if (from === to) continue;
    const goods = TRADE[from].filter((g) => g.to.includes(to) && isStaple(to, g.name) && g.standing <= standing).sort((a, b) => b.mass - a.mass);
    if (!goods.length) continue;
    const carried = lanes[laneKey(from, to)] ?? 0;
    if (best && (carried < best.carried || (carried === best.carried && distance(from, to) >= distance(best.from, to)))) continue;
    best = { from, name: goods[0].name, cost: runCost(from, to), wage: runWage(from, to), carried };
  }
  return best;
}

/** What the board says once a run is known and has not yet been looked at: the nearest such place to `here`. */
export function runNewlyKnown(c: { runs: Runs; lanes: Readonly<Record<string, number>>; told: readonly string[] }, here: PlaceId, standing: number): (RunOffer & { to: PlaceId }) | null {
  let best: (RunOffer & { to: PlaceId }) | null = null;
  for (const to of openPlaces(standing)) {
    if (c.runs[to] || c.told.includes(`run:${to}`)) continue;
    const o = runOffer(to, c.lanes, standing);
    if (!o || o.carried < RUN_LANES) continue;
    if (!best || distance(here, to) < distance(here, best.to)) best = { ...o, to };
  }
  return best;
}

/** Put a regular run on to a place: only one known well enough, only one to a place, and only with the cash for the lorry. */
export function hireRun(c: { cash: number; runs: Runs; lanes: Readonly<Record<string, number>>; day: number }, to: PlaceId, standing: number): boolean {
  const o = runOffer(to, c.lanes, standing);
  if (!o || c.runs[to] || o.carried < RUN_LANES || c.cash < o.cost) return false;
  c.cash -= o.cost;
  c.runs[to] = { from: o.from, name: o.name, since: c.day };
  return true;
}

/** Take a regular run off: the crew is paid off and the vehicle sold for nothing (no refund). */
export function endRun(c: { runs: Runs }, to: PlaceId): boolean {
  if (!c.runs[to]) return false;
  delete c.runs[to];
  return true;
}

/** Who works the runs, for the ledger: "1 driver", "3 skippers", or "4 crews" when they are not all one kind. */
export function crewsOf(runs: Runs): string {
  const list = Object.entries(runs).filter(([, r]) => r) as [PlaceId, Run][];
  const kinds = new Set(list.map(([to, r]) => runKit(r.from, to).crew));
  const crew = kinds.size === 1 ? [...kinds][0] : 'crew';
  return `${list.length} ${crew}${list.length === 1 ? '' : 's'}`;
}

/** What the crews are paid a night. */
export const wagesOf = (runs: Runs): number => Object.entries(runs).reduce((sum, [to, r]) => sum + (r ? runWage(r.from, to as PlaceId) : 0), 0);

/**
 * Overnight, after the country has used its day: each regular run whose supplier is working brings its place a
 * day and a half, as far as the place keeps. Returns what came, for the record.
 */
export function runsOvernight(runs: Runs, stock: Record<PlaceId, number>, open: ReadonlySet<PlaceId>, keeps: Partial<Record<PlaceId, number>>, full: number, kept: readonly PlaceId[] = []): { to: PlaceId; from: PlaceId; name: string }[] {
  const out: { to: PlaceId; from: PlaceId; name: string }[] = [];
  for (const [to, r] of Object.entries(runs) as [PlaceId, Run | undefined][]) {
    // (`kept`: runs the weather keeps in tonight, in winter)
    if (!r || kept.includes(to) || !open.has(to) || !open.has(r.from) || !isWorking(stock, r.from)) continue;
    stock[to] = Math.min(keeps[to] ?? full, (stock[to] ?? 0) + RUN_BRING);
    out.push({ to, from: r.from, name: r.name });
  }
  return out;
}

/** Read the runs out of a save: real places, a supplier that really sends it what it lives on; anything else is dropped. */
export function loadRuns(raw: unknown): Runs {
  const out: Runs = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [to, r] of Object.entries(raw as Record<string, unknown>)) {
    if (!PLACE_BY_ID[to as PlaceId] || !NEEDS[to as PlaceId] || !r || typeof r !== 'object') continue;
    const { from, name, since } = r as Partial<Run>;
    if (typeof from !== 'string' || !PLACE_BY_ID[from as PlaceId] || typeof name !== 'string') continue;
    if (!TRADE[from as PlaceId].some((g) => g.name === name && g.to.includes(to as PlaceId) && isStaple(to as PlaceId, name))) continue;
    out[to as PlaceId] = { from: from as PlaceId, name, since: typeof since === 'number' && Number.isFinite(since) ? Math.max(1, Math.round(since)) : 1 };
  }
  return out;
}
