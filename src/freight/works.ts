/**
 * The works: what the country builds with the big loads. A thriving place with the chain behind it whole sends
 * its best work (see BIG in jobs.ts); each of those loads is for something, and here that something gets built.
 * The school at the village from the quarry's stone, a new level at the mine from the sawmill's props, a keel at
 * Force Foot from Birk's oak, a coble for the fish camp, the furnace at Redwater on full blast, and the ship at
 * the port, filled from four places across the country.
 *
 * A built work is the place's for good: it keeps more of what it needs, so it rides out a bad night or two, stays
 * thriving more easily and sends its own best work more often, which builds the next. The ship is the one that
 * comes round again: when she sails full her hold is empty, and the next ship is loading.
 *
 * Nothing here is carried by the country's own carts: only the outfit builds. Pure, tested.
 */
import type { PlaceId } from '../world/worldData';
import { FULL } from './stock';

export type WorkId = 'school' | 'level' | 'keel' | 'coble' | 'blast' | 'ship';

export interface Work {
  id: WorkId;
  /** Where it is built. */
  place: PlaceId;
  /** As the chart and the paper say it: "The new school". */
  name: string;
  /** The big loads it takes, by name, and how many of each. */
  needs: Readonly<Record<string, number>>;
  /** What the paper says the day it is done. */
  done: string;
  /** Comes round again: done, its hold is emptied and it starts over. */
  again?: boolean;
}

export const WORKS: readonly Work[] = [
  { id: 'school', place: 'village', name: 'The new school', needs: { 'Stone for the new school': 3 }, done: 'The new school at Varrow Village is built.' },
  { id: 'level', place: 'mine', name: 'The new level', needs: { 'Props for a new level': 3 }, done: 'Blackwater Mine has opened its new level.' },
  { id: 'coble', place: 'sands', name: 'A new coble', needs: { 'A new fishing coble': 1 }, done: 'The fish camp has its new coble.' },
  { id: 'keel', place: 'forcefoot', name: 'The keel', needs: { 'Oak for a keel': 2 }, done: 'A keel is laid at Force Foot.' },
  { id: 'blast', place: 'redwater', name: 'The full blast', needs: { 'Rich ore for a full blast': 2, 'Coke for a season': 1 }, done: 'The furnace at Redwater is on full blast.' },
  {
    id: 'ship',
    place: 'port',
    name: 'The ship',
    needs: { 'Copper for the ship': 1, 'Harvest grain for the ship': 1, 'The whole wool clip': 1, 'A summer of kelp ash': 1 },
    done: 'The ship sails full from Port Varrow.',
    again: true,
  },
];
export const WORK_BY_ID = Object.fromEntries(WORKS.map((w) => [w.id, w])) as Record<WorkId, Work>;
/** The work at a place, if it has one. */
export const workAt = (place: PlaceId): Work | undefined => WORKS.find((w) => w.place === place);

/** How far a work has got. */
export interface WorkState {
  /** Loads of each kind in for it (this time round, for the ship). */
  have: Record<string, number>;
  /** The day it was first done (absent: not yet). */
  built?: number;
  /** Times it has been done: the ship's sailings. */
  times?: number;
}
export type Works = Partial<Record<WorkId, WorkState>>;

/** A place with its work done keeps this many days of what it needs. */
export const KEEP_BUILT = 9;

export const isBuilt = (works: Works | undefined, id: WorkId): boolean => !!works?.[id]?.built;

/** The most a place keeps (days): more once its work is done. */
export function keepOf(place: PlaceId, works: Works | undefined): number {
  const w = workAt(place);
  return w && isBuilt(works, w.id) ? KEEP_BUILT : FULL;
}
/** Every place's keep, for the overnight and the deliveries. */
export const keeps = (works: Works | undefined): Partial<Record<PlaceId, number>> =>
  Object.fromEntries(WORKS.filter((w) => isBuilt(works, w.id)).map((w) => [w.place, KEEP_BUILT]));

/** Still wanted for a work: any kind it needs more of. A one-off work once done wants nothing. */
export function wanted(works: Works | undefined, w: Work): string[] {
  const s = works?.[w.id];
  if (s?.built && !w.again) return [];
  return Object.entries(w.needs)
    .filter(([name, n]) => (s?.have[name] ?? 0) < n)
    .map(([name]) => name);
}

/** Is this big load still wanted for the work where it is going (or is it for a work already done)? */
export function forWork(works: Works | undefined, to: PlaceId, name: string): Work | undefined {
  const w = workAt(to);
  return w && name in w.needs && wanted(works, w).includes(name) ? w : undefined;
}

/** Which of a work's loads this one would be: "2 of 3" for the school's second stone, "3 of 4" for the ship. */
export function loadOf(works: Works | undefined, to: PlaceId, name: string): { n: number; of: number } | undefined {
  const w = forWork(works, to, name);
  if (!w) return undefined;
  const s = works?.[w.id];
  const of = Object.values(w.needs).reduce((a, b) => a + b, 0);
  const have = Object.entries(w.needs).reduce((a, [k, n]) => a + Math.min(n, s?.have[k] ?? 0), 0);
  return { n: have + 1, of };
}

/** A load for a work, landed in good order. */
export interface Credit {
  work: Work;
  /** Done with this load: built, or sailed. */
  done: boolean;
  /** What the paper says: "The new school: 2 of 3 loads of stone in." or the work's own words when done. */
  line: string;
}

/** Count a big load in toward the work where it landed. Returns nothing if it was not for one, or not wanted. */
export function credit(works: Works, to: PlaceId, name: string, day: number): Credit | undefined {
  const w = forWork(works, to, name);
  if (!w) return undefined;
  const s = (works[w.id] ??= { have: {} });
  s.have[name] = (s.have[name] ?? 0) + 1;
  if (wanted(works, w).length) return { work: w, done: false, line: `${w.name}: ${progressWords(works, w)}.` };
  s.built ??= day;
  s.times = (s.times ?? 0) + 1;
  if (w.again) s.have = {};
  return { work: w, done: true, line: w.done };
}

/** "2 of 3 loads of stone in", or for the ship "copper and grain aboard; the wool clip and kelp ash to come". */
export function progressWords(works: Works | undefined, w: Work): string {
  const s = works?.[w.id];
  const kinds = Object.entries(w.needs);
  if (kinds.length === 1) {
    const [name, n] = kinds[0];
    const have = Math.min(n, s?.have[name] ?? 0);
    return n === 1 ? (have ? 'in' : `waiting on ${name.toLowerCase()}`) : `${have} of ${n} loads in`;
  }
  const short = (name: string): string => SHORT_NAME[name] ?? name.toLowerCase();
  const list = (names: string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]);
  const inNow = kinds.filter(([name]) => (s?.have[name] ?? 0) > 0).map(([name, n]) => (n > 1 ? `${s!.have[name]} of ${n} ${short(name)}` : short(name)));
  const toCome = wanted(works, w).map(short);
  if (!inNow.length) return `${list(toCome)} wanted`;
  return toCome.length ? `${list(inNow)} in; ${list(toCome)} to come` : `${list(inNow)} in`;
}
/** How the ship's manifest and the blast's stores are said in a line. */
const SHORT_NAME: Record<string, string> = {
  'Copper for the ship': 'copper',
  'Harvest grain for the ship': 'grain',
  'The whole wool clip': 'the wool clip',
  'A summer of kelp ash': 'kelp ash',
  'Rich ore for a full blast': 'rich ore',
  'Coke for a season': 'coke',
};

/** The chart's line for a place's work: how far it has got, or that it is done and what it bought. */
export function workWords(works: Works | undefined, w: Work, today: number): string {
  const s = works?.[w.id];
  const keep = `keeps ${KEEP_BUILT} days now`;
  if (w.again && s?.times) {
    const sailed = s.times === 1 ? 'sailed full once' : `sailed full ${s.times} times`;
    return `${sailed}, ${keep}. The next: ${progressWords(works, w)}`;
  }
  if (s?.built) return `built ${s.built >= today ? 'today' : s.built === today - 1 ? 'yesterday' : `on day ${s.built}`}, ${keep}`;
  return `${progressWords(works, w)}. ${w.again ? 'Once she sails' : 'Built'}, it keeps ${KEEP_BUILT} days`;
}

/** Read the works out of a save: known works, known loads, whole counts; anything else is dropped. */
export function loadWorks(raw: unknown): Works {
  const out: Works = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const w of WORKS) {
    const s = (raw as Record<string, unknown>)[w.id] as Partial<WorkState> | undefined;
    if (!s || typeof s !== 'object') continue;
    const have: Record<string, number> = {};
    for (const [name, n] of Object.entries(w.needs)) {
      const k = Math.round(Number(s.have?.[name]));
      if (Number.isFinite(k) && k > 0) have[name] = Math.min(k, n);
    }
    const built = Math.round(Number(s.built));
    const times = Math.round(Number(s.times));
    const state: WorkState = { have };
    if (Number.isFinite(built) && built >= 1) {
      state.built = built;
      state.times = Number.isFinite(times) && times >= 1 ? times : 1;
      if (!w.again) state.have = { ...w.needs };
    }
    if (state.built || Object.keys(have).length) out[w.id] = state;
  }
  return out;
}

/** The day the last work was first done, once every one has been (0: not yet): the country made. */
export function madeOn(works: Works | undefined): number {
  if (!WORKS.every((w) => isBuilt(works, w.id))) return 0;
  return Math.max(...WORKS.map((w) => works![w.id]!.built!));
}

/** The works done so far, and all of them: for the chart's heading. */
export const builtCount = (works: Works | undefined): number => WORKS.filter((w) => isBuilt(works, w.id)).length;
