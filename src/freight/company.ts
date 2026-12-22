/**
 * The outfit: its cash, its standing, what the workshop has done to the
 * aeroplane, the truck and the boat, what is aboard, what is waiting in a
 * shed, and where it has got to. Saved in the browser. Pure, tested.
 */
import { clamp } from '../core/math';
import type { Tune } from '../vehicle/plane';
import type { BoatTune } from '../vehicle/boat';
import type { TruckTune } from '../vehicle/truck';
import { HOME, PLACES, PLACE_BY_ID, type PlaceId } from '../world/worldData';
import { cells, stow, type HoldSpec, type Item } from './cargo';
import { DAWN } from './day';
import { VEHICLES, seedIds, servedBy, serves, type Vehicle } from './jobs';
import { loadRuns, type Runs } from './runs';
import { freshStock, type LastIn, type Thriving } from './stock';
import { keepAt, loadWinter, type Winter } from './winter';
import { WORK_BY_ID, loadWorks, madeOn, type WorkId, type Works } from './works';

export const SAVE_KEY = 'skytrace.freight.v1';

export type UpgradeId = 'engine' | 'gear' | 'hold' | 'motor' | 'running' | 'bed' | 'screw' | 'hull' | 'deck';

export interface UpgradeDef {
  id: UpgradeId;
  /** Which of them it is fitted to. */
  on: Vehicle;
  title: string;
  levels: readonly { name: string; does: string; cost: number }[];
}

export const VEHICLE_NAME: Record<Vehicle, string> = { heron: 'Heron', truck: 'Flatbed', scow: 'Scow' };

export const UPGRADES: readonly UpgradeDef[] = [
  {
    id: 'engine',
    on: 'heron',
    title: 'Engine',
    levels: [
      { name: 'Climb prop', does: 'Shorter takeoff runs, better climb with a load.', cost: 450 },
      { name: 'Bored-out engine', does: 'A quarter more pull. Full loads off short strips.', cost: 1300 },
    ],
  },
  {
    id: 'gear',
    on: 'heron',
    title: 'Undercarriage',
    levels: [
      { name: 'Tundra tyres', does: 'Roll easier on sand and grass. Forgive a firmer arrival.', cost: 350 },
      { name: 'Long-travel legs', does: 'Soak up hard landings and rough ground.', cost: 1000 },
    ],
  },
  {
    id: 'hold',
    on: 'heron',
    title: 'Hold',
    levels: [
      { name: 'Second strap', does: 'Tie down two loads.', cost: 250 },
      { name: 'Cargo net', does: 'Tie down four loads.', cost: 750 },
    ],
  },
  {
    id: 'motor',
    on: 'truck',
    title: 'Engine',
    levels: [
      { name: 'Turbocharger', does: 'Holds its speed up the bank with a load on.', cost: 500 },
      { name: 'Big diesel', does: 'A full bed up anything that is not mud.', cost: 1400 },
    ],
  },
  {
    id: 'running',
    on: 'truck',
    title: 'Running gear',
    levels: [
      { name: 'Mud tyres', does: 'Grip on gravel, dirt and wet grass.', cost: 400 },
      { name: 'Air brakes', does: 'A full bed stops like half of one.', cost: 1100 },
    ],
  },
  {
    id: 'bed',
    on: 'truck',
    title: 'Bed',
    levels: [
      { name: 'Ratchet straps', does: 'Tie down five loads.', cost: 300 },
      { name: 'Drop sides', does: 'Tie down all eight. Nothing leaves over the side.', cost: 900 },
    ],
  },
  {
    id: 'screw',
    on: 'scow',
    title: 'Engine',
    levels: [
      { name: 'Coarse screw', does: 'Gets a full deck moving sooner, and stops her sooner astern.', cost: 500 },
      { name: 'Second diesel', does: 'A third more push. A full deck up the Narrows at high water.', cost: 1400 },
    ],
  },
  {
    id: 'hull',
    on: 'scow',
    title: 'Hull',
    levels: [
      { name: 'Steel shoe', does: 'Takes a harder knock from the bottom and the bank.', cost: 400 },
      { name: 'Double bottom', does: 'Shrugs off all but the worst of them.', cost: 1100 },
    ],
  },
  {
    id: 'deck',
    on: 'scow',
    title: 'Deck',
    levels: [
      { name: 'Chain binders', does: 'Tie down six loads.', cost: 300 },
      { name: 'Bulwarks', does: 'Tie down all nine. Nothing leaves over the side.', cost: 900 },
    ],
  },
];
export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u])) as Record<UpgradeId, UpgradeDef>;

const THRUST = [1, 1.12, 1.25];
const SOFT = [1, 0.62, 0.45];
const GEARS = [1, 1.18, 1.4];
const STRAPS = [1, 2, 4];
const POWER = [1, 1.18, 1.38];
const LOOSE_GRIP = [1, 1.18, 1.18];
const BRAKES = [1, 1, 1.45];
const BED_STRAPS = [3, 5, 8];
const PUSH = [1, 1.15, 1.34];
const HULL = [1, 1.3, 1.7];
const DECK_STRAPS = [3, 6, 9];

export interface Company {
  cash: number;
  /** Loads delivered in fair condition: what the valley thinks of you. */
  standingPts: number;
  upgrades: Record<UpgradeId, number>;
  /** Where the outfit has got to, and which of its vehicles is loading there. */
  at: PlaceId;
  vehicle: Vehicle;
  /** Times each place's board has been opened (seeds what is on it). */
  visits: Record<PlaceId, number>;
  /** Which of this visit's offers have been taken (by position on the board). */
  taken: number[];
  /** Legs run, by anything: a newcomer's weather is kind for the first few. */
  legs: number;
  /** The working day, counted from 1, and the minute of it (after midnight). */
  day: number;
  clock: number;
  /** What today has brought in and cost so far: the ledger at dusk adds it up. */
  today: Tally;
  /** The best day's takings so far, after everything (0: no day closed in the black yet). */
  bestDay: number;
  /** Deliveries in a row without flying a leg empty. */
  streak: number;
  /** What is aboard. */
  items: Item[];
  /** Freight set down to wait for another vehicle, by the place it is waiting at. */
  shed: Partial<Record<PlaceId, Item[]>>;
  /** Loads that fell off on the way: named on the next piece of paper. */
  losses: { label: string; amount: number }[];
  /** Repairs owed: wear from hard arrivals and rough ground. */
  wear: number;
  delivered: number;
  wrecks: number;
  earned: number;
  bestStreak: number;
  greasers: number;
  /** One-time hints already shown. */
  told: string[];
  /** Days of what it needs each place has left. */
  stock: Record<PlaceId, number>;
  /** The last load of what it needs to reach each place. */
  lastIn: Partial<Record<PlaceId, LastIn>>;
  /** Loads the outfit has delivered between each pair of places (by laneKey). */
  lanes: Record<string, number>;
  /** Mornings in a row each place has woken stocked: three and it is thriving. */
  thriving: Thriving;
  /** What the big loads have built so far, and the ship's sailings. */
  works: Works;
  /** The regular runs the outfit pays for, by the place each supplies. */
  runs: Runs;
  /** The winters, once the country is made: when the next is due, how this one is going, the stores built. */
  winter?: Winter;
}

/** A day's work as the ledger counts it. Costs are kept as positive sums. */
export interface Tally {
  legs: number;
  loads: number;
  /** What the freight paid, with its tips and bonuses. */
  freight: number;
  fuel: number;
  repairs: number;
  /** Freight lost on the way or in a wreck, paid for. */
  lost: number;
  /** Recoveries, rebuilds and tows. */
  wrecks: number;
  /** Places the outfit brought back to work today, in the order it did. */
  back: PlaceId[];
  /** Works done today: built, or the ship sailed. */
  done: WorkId[];
}
export const noTally = (): Tally => ({ legs: 0, loads: 0, freight: 0, fuel: 0, repairs: 0, lost: 0, wrecks: 0, back: [], done: [] });

export const START_CASH = 150;

export function newCompany(): Company {
  const visits = Object.fromEntries(PLACES.map((p) => [p.id, 0])) as Record<PlaceId, number>;
  return { cash: START_CASH, standingPts: 0, upgrades: { engine: 0, gear: 0, hold: 0, motor: 0, running: 0, bed: 0, screw: 0, hull: 0, deck: 0 }, at: HOME, vehicle: 'heron', visits, taken: [], legs: 0, day: 1, clock: DAWN, today: noTally(), bestDay: 0, streak: 0, items: [], shed: {}, losses: [], wear: 0, delivered: 0, wrecks: 0, earned: 0, bestStreak: 0, greasers: 0, told: [], stock: freshStock(), lastIn: {}, lanes: {}, thriving: {}, works: {}, runs: {} };
}

/** Deliveries needed for each standing, and what the valley calls you at it. */
export const STANDING = [
  { at: 0, title: 'New in the valley' },
  { at: 4, title: 'Bush pilot' },
  { at: 10, title: 'Mountain pilot' },
  { at: 20, title: 'Trusted hand' },
  { at: 34, title: 'Old hand' },
] as const;

export function standingOf(c: Pick<Company, 'standingPts'>): number {
  let n = 1;
  for (let i = 0; i < STANDING.length; i++) if (c.standingPts >= STANDING[i].at) n = i + 1;
  return n;
}
export const standingTitle = (level: number): string => STANDING[clamp(level, 1, STANDING.length) - 1].title;
/** Deliveries still to go for the next standing (0: at the top). */
export const toNextStanding = (c: Pick<Company, 'standingPts'>): number => {
  const next = STANDING[standingOf(c)];
  return next ? next.at - c.standingPts : 0;
};
/** What a standing opens that the one before did not. */
export function opensAt(level: number): string[] {
  const out = PLACES.filter((p) => p.standing === level).map((p) => p.name);
  if (level === 2) out.push('Fragile and heavy freight');
  if (level === 3) out.push('Livestock');
  return out;
}

export const tuneOf = (c: Pick<Company, 'upgrades'>): Tune => ({ thrust: THRUST[c.upgrades.engine], soft: SOFT[c.upgrades.gear], gear: GEARS[c.upgrades.gear] });
export const truckTuneOf = (c: Pick<Company, 'upgrades'>): TruckTune => ({ power: POWER[c.upgrades.motor], grip: LOOSE_GRIP[c.upgrades.running], brake: BRAKES[c.upgrades.running] });
export const boatTuneOf = (c: Pick<Company, 'upgrades'>): BoatTune => ({ thrust: PUSH[c.upgrades.screw], hull: HULL[c.upgrades.hull] });
/**
 * What the freight rides in. The Heron's hold: two abreast, three deep. The flatbed's bed: two abreast, four deep,
 * and open. The scow's deck: three abreast, three deep, open to both sides, the wheelhouse across the after end.
 */
export function holdOf(c: Pick<Company, 'upgrades' | 'vehicle'>, vehicle: Vehicle = c.vehicle): HoldSpec {
  if (vehicle === 'heron') return { rows: 3, cols: 2, rated: 400, straps: STRAPS[c.upgrades.hold] };
  if (vehicle === 'truck') return { rows: 4, cols: 2, rated: 2400, straps: BED_STRAPS[c.upgrades.bed], open: true, sides: c.upgrades.bed >= 2, grip: 3.2 };
  return { rows: 3, cols: 3, rated: 3600, straps: DECK_STRAPS[c.upgrades.deck], open: true, sides: c.upgrades.deck >= 2, closedAft: true, grip: 3 };
}

/** Can another vehicle be brought round here? Only where more than one can get in. */
export const canSwitch = (c: Pick<Company, 'at'>): boolean => servedBy(c.at).length > 1;

/**
 * Bring another vehicle round and move the freight across. What it has no
 * room for waits in the shed here. Returns how many loads were left behind.
 */
export function switchVehicle(c: Company, to: Vehicle): number {
  if (to === c.vehicle || !serves(to, c.at)) return 0;
  c.vehicle = to;
  const hold = holdOf(c);
  const aboard = c.items;
  c.items = [];
  let left = 0;
  for (const it of aboard) {
    it.strapped = false;
    if (!stow(hold, c.items, it)) {
      setAside(c, it);
      left++;
    }
  }
  return left;
}

function setAside(c: Company, it: Item): void {
  it.cell = -1;
  it.strapped = false;
  (c.shed[c.at] ??= []).push(it);
}

/** What is waiting in the shed here. */
export const shedAt = (c: Pick<Company, 'shed' | 'at'>): Item[] => c.shed[c.at] ?? [];

/** Set a load down in the shed here, to come back for. */
export function setDown(c: Company, id: number): boolean {
  const it = c.items.find((x) => x.id === id);
  if (!it) return false;
  c.items = c.items.filter((x) => x !== it);
  setAside(c, it);
  return true;
}

/** Take a load from the shed here. False: no room aboard. */
export function pickUp(c: Company, id: number): boolean {
  const here = shedAt(c);
  const it = here.find((x) => x.id === id);
  if (!it || !stow(holdOf(c), c.items, it)) return false;
  c.shed[c.at] = here.filter((x) => x !== it);
  return true;
}

/** The next thing the workshop can do on a track (null: nothing left). */
export const nextUpgrade = (c: Company, id: UpgradeId) => UPGRADE_BY_ID[id].levels[c.upgrades[id]] ?? null;

/** Have the workshop do it. False: cannot afford it, or nothing left to fit. */
export function buy(c: Company, id: UpgradeId): boolean {
  const next = nextUpgrade(c, id);
  if (!next || c.cash < next.cost) return false;
  c.cash -= next.cost;
  c.upgrades[id]++;
  return true;
}

interface Store {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Read the save, keeping only what is still valid: anything missing or odd falls back to a fresh outfit's value. */
export function loadCompany(s: Store): Company {
  const fresh = newCompany();
  try {
    const raw = s.getItem(SAVE_KEY);
    if (!raw) return fresh;
    const p = JSON.parse(raw) as Partial<Company>;
    const c: Company = { ...fresh };
    c.cash = Math.round(num(p.cash, fresh.cash));
    c.standingPts = Math.max(0, num(p.standingPts, 0));
    for (const u of UPGRADES) c.upgrades[u.id] = clamp(Math.round(num(p.upgrades?.[u.id], 0)), 0, u.levels.length);
    c.at = p.at && PLACE_BY_ID[p.at] ? p.at : HOME;
    // an outfit saved before the truck has the aeroplane; nothing is ever parked where it cannot be
    c.vehicle = VEHICLES.includes(p.vehicle as Vehicle) ? (p.vehicle as Vehicle) : 'heron';
    if (!serves(c.vehicle, c.at)) c.vehicle = servedBy(c.at)[0];
    for (const pl of PLACES) c.visits[pl.id] = Math.max(0, Math.round(num(p.visits?.[pl.id], 0)));
    c.taken = Array.isArray(p.taken) ? p.taken.filter((n) => Number.isInteger(n)) : [];
    c.legs = Math.max(0, Math.round(num(p.legs, 0)));
    // an outfit saved before there were days starts one now, at dawn
    c.day = Math.max(1, Math.round(num(p.day, 1)));
    c.clock = clamp(Math.round(num(p.clock, DAWN)), DAWN, DAWN + 1440);
    for (const k of Object.keys(c.today) as (keyof Tally)[]) if (k !== 'back' && k !== 'done') c.today[k] = Math.max(0, Math.round(num(p.today?.[k], 0)));
    c.today.done = Array.isArray(p.today?.done) ? [...new Set(p.today.done.filter((id) => WORK_BY_ID[id as WorkId]))] : [];
    c.today.back = Array.isArray(p.today?.back) ? [...new Set(p.today.back.filter((id) => PLACE_BY_ID[id as PlaceId]))] : [];
    c.bestDay = Math.max(0, Math.round(num(p.bestDay, 0)));
    c.streak = Math.max(0, Math.round(num(p.streak, 0)));
    const hold = holdOf(c);
    const seen = new Set<number>();
    const sound = (it: Item): boolean => !!it && typeof it.name === 'string' && !!PLACE_BY_ID[it.to as PlaceId] && num(it.mass, 0) > 0;
    const mend = (it: Item): Item => ({ ...it, sway: num(it.sway, 0), swayV: num(it.swayV, 0) });
    c.items = (Array.isArray(p.items) ? p.items : [])
      .filter((it) => {
        const ok = sound(it) && Number.isInteger(it.cell) && it.cell >= 0 && it.cell < cells(hold) && !seen.has(it.cell);
        if (ok) seen.add(it.cell);
        return ok;
      })
      .map(mend);
    c.shed = {};
    for (const pl of PLACES) {
      const waiting = p.shed?.[pl.id];
      if (Array.isArray(waiting) && waiting.some(sound)) c.shed[pl.id] = waiting.filter(sound).map((it) => ({ ...mend(it), cell: -1, strapped: false }));
    }
    c.losses = (Array.isArray(p.losses) ? p.losses : []).filter((l) => l && typeof l.label === 'string' && Number.isFinite(l.amount));
    const all = [...c.items, ...Object.values(c.shed).flat()];
    seedIds(all.reduce((a, it) => Math.max(a, num(it.id, 0)), 0) + 1);
    c.wear = Math.max(0, num(p.wear, 0));
    c.delivered = Math.max(0, num(p.delivered, 0));
    c.wrecks = Math.max(0, num(p.wrecks, 0));
    c.earned = num(p.earned, 0);
    c.bestStreak = Math.max(0, num(p.bestStreak, 0));
    c.greasers = Math.max(0, num(p.greasers, 0));
    c.told = Array.isArray(p.told) ? p.told.filter((t) => typeof t === 'string') : [];
    // (read first: a place with its work done keeps more)
    c.works = loadWorks(p.works);
    // an outfit saved before the country kept stock wakes to the first morning's
    // (and a made country has its winters: an outfit saved before them is given the full warning from now)
    c.winter = loadWinter(p.winter, madeOn(c.works), c.day);
    for (const pl of PLACES) c.stock[pl.id] = clamp(num(p.stock?.[pl.id], c.stock[pl.id]), 0, keepAt(pl.id, c.works, c.winter));
    c.lastIn = {};
    for (const pl of PLACES) {
      const l = p.lastIn?.[pl.id];
      if (l && typeof l.name === 'string' && PLACE_BY_ID[l.from] && (l.by === 'others' || l.by === 'run' || VEHICLES.includes(l.by))) c.lastIn[pl.id] = { day: Math.max(1, Math.round(num(l.day, 1))), name: l.name, from: l.from, by: l.by };
    }
    c.runs = loadRuns(p.runs);
    c.lanes = {};
    if (p.lanes && typeof p.lanes === 'object') for (const [k, n] of Object.entries(p.lanes)) if (/^[a-z]+\|[a-z]+$/.test(k) && k.split('|').every((id) => PLACE_BY_ID[id as PlaceId])) c.lanes[k] = Math.max(0, Math.round(num(n, 0)));
    // an outfit saved before places could thrive starts counting from tomorrow morning
    c.thriving = {};
    for (const pl of PLACES) {
      const n = Math.round(num(p.thriving?.[pl.id], 0));
      if (n > 0) c.thriving[pl.id] = n;
    }
    return c;
  } catch {
    return fresh;
  }
}

export function saveCompany(c: Company, s: Store): void {
  try {
    s.setItem(SAVE_KEY, JSON.stringify(c));
  } catch {
    /* private mode: the outfit lives for this session */
  }
}
