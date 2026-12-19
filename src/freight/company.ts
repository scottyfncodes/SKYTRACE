/**
 * The outfit: its cash, its standing, what the workshop has done to the
 * aeroplane, what is aboard and where it is parked. Saved in the browser.
 * Pure, tested.
 */
import { clamp } from '../core/math';
import type { Tune } from '../vehicle/plane';
import { HOME, STRIP_BY_ID, STRIPS, type StripId } from '../world/worldData';
import type { HoldSpec, Item } from './cargo';
import { seedIds } from './jobs';

export const SAVE_KEY = 'skytrace.freight.v1';

export type UpgradeId = 'engine' | 'gear' | 'hold';

export interface UpgradeDef {
  id: UpgradeId;
  title: string;
  levels: readonly { name: string; does: string; cost: number }[];
}

export const UPGRADES: readonly UpgradeDef[] = [
  {
    id: 'engine',
    title: 'Engine',
    levels: [
      { name: 'Climb prop', does: 'Shorter takeoff runs, better climb with a load.', cost: 450 },
      { name: 'Bored-out engine', does: 'A quarter more pull. Full loads off short strips.', cost: 1300 },
    ],
  },
  {
    id: 'gear',
    title: 'Undercarriage',
    levels: [
      { name: 'Tundra tyres', does: 'Roll easier on sand and grass. Forgive a firmer arrival.', cost: 350 },
      { name: 'Long-travel legs', does: 'Soak up hard landings and rough ground.', cost: 1000 },
    ],
  },
  {
    id: 'hold',
    title: 'Hold',
    levels: [
      { name: 'Second strap', does: 'Tie down two loads.', cost: 250 },
      { name: 'Cargo net', does: 'Tie down four loads.', cost: 750 },
    ],
  },
];
export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u])) as Record<UpgradeId, UpgradeDef>;

const THRUST = [1, 1.12, 1.25];
const SOFT = [1, 0.62, 0.45];
const GEARS = [1, 1.18, 1.4];
const STRAPS = [1, 2, 4];

export interface Company {
  cash: number;
  /** Loads delivered in fair condition: what the valley thinks of you. */
  standingPts: number;
  upgrades: Record<UpgradeId, number>;
  /** Where the aeroplane is parked. */
  at: StripId;
  /** Times each strip's board has been opened (seeds what is on it). */
  visits: Record<StripId, number>;
  /** Which of this visit's offers have been taken (by position on the board). */
  taken: number[];
  /** Legs flown: the weather moves on with each. */
  legs: number;
  /** Deliveries in a row without flying a leg empty. */
  streak: number;
  /** What is aboard. */
  items: Item[];
  /** Repairs owed: wear from hard arrivals and rough ground. */
  wear: number;
  delivered: number;
  wrecks: number;
  earned: number;
  bestStreak: number;
  greasers: number;
  /** One-time hints already shown. */
  told: string[];
}

export const START_CASH = 150;

export function newCompany(): Company {
  const visits = Object.fromEntries(STRIPS.map((s) => [s.id, 0])) as Record<StripId, number>;
  return { cash: START_CASH, standingPts: 0, upgrades: { engine: 0, gear: 0, hold: 0 }, at: HOME, visits, taken: [], legs: 0, streak: 0, items: [], wear: 0, delivered: 0, wrecks: 0, earned: 0, bestStreak: 0, greasers: 0, told: [] };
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
  const out = STRIPS.filter((s) => s.standing === level).map((s) => s.name);
  if (level === 2) out.push('Fragile and heavy freight');
  if (level === 3) out.push('Livestock');
  return out;
}

export const tuneOf = (c: Pick<Company, 'upgrades'>): Tune => ({ thrust: THRUST[c.upgrades.engine], soft: SOFT[c.upgrades.gear], gear: GEARS[c.upgrades.gear] });
/** The Heron's hold: two abreast, three deep. */
export const holdOf = (c: Pick<Company, 'upgrades'>): HoldSpec => ({ rows: 3, cols: 2, rated: 400, straps: STRAPS[c.upgrades.hold] });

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
    c.at = p.at && STRIP_BY_ID[p.at] ? p.at : HOME;
    for (const st of STRIPS) c.visits[st.id] = Math.max(0, Math.round(num(p.visits?.[st.id], 0)));
    c.taken = Array.isArray(p.taken) ? p.taken.filter((n) => Number.isInteger(n)) : [];
    c.legs = Math.max(0, Math.round(num(p.legs, 0)));
    c.streak = Math.max(0, Math.round(num(p.streak, 0)));
    const hold = holdOf(c);
    const seen = new Set<number>();
    c.items = (Array.isArray(p.items) ? p.items : []).filter((it) => {
      const ok = it && typeof it.name === 'string' && STRIP_BY_ID[it.to as StripId] && Number.isInteger(it.cell) && it.cell >= 0 && it.cell < hold.rows * hold.cols && !seen.has(it.cell) && num(it.mass, 0) > 0;
      if (ok) seen.add(it.cell);
      return ok;
    });
    seedIds(c.items.reduce((a, it) => Math.max(a, num(it.id, 0)), 0) + 1);
    c.wear = Math.max(0, num(p.wear, 0));
    c.delivered = Math.max(0, num(p.delivered, 0));
    c.wrecks = Math.max(0, num(p.wrecks, 0));
    c.earned = num(p.earned, 0);
    c.bestStreak = Math.max(0, num(p.bestStreak, 0));
    c.greasers = Math.max(0, num(p.greasers, 0));
    c.told = Array.isArray(p.told) ? p.told.filter((t) => typeof t === 'string') : [];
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
