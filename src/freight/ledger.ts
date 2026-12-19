/**
 * The paperwork: what an arrival was worth. A receipt for a delivery (each
 * load by its condition, the tip for the hurried ones, the bonus for a
 * landing nobody felt and for a run of loaded legs, less fuel and repairs),
 * and the bill for a wreck. Pure, tested.
 */
import { RUINED, type Item } from './cargo';
import { opensAt, standingOf, type Company } from './company';
import { rushTip } from './jobs';
import type { CrashWhy } from '../vehicle/plane';
import { STRIP_BY_ID, type StripId } from '../world/worldData';

export type Grade = 'greaser' | 'smooth' | 'firm' | 'hard';
export const GRADE: Record<Grade, { stamp: string; line: string }> = {
  greaser: { stamp: 'GREASER', line: 'Nobody felt it' },
  smooth: { stamp: 'SMOOTH', line: 'A tidy arrival' },
  firm: { stamp: 'FIRM', line: 'They knew they had landed' },
  hard: { stamp: 'HARD', line: 'The undercarriage will remember it' },
};

/** Grade an arrival by how fast it met the ground (m/s) and how far sideways it was going. */
export function gradeOf(vs: number, side: number): Grade {
  const v = vs + side * 0.25;
  return v < 0.9 ? 'greaser' : v < 1.7 ? 'smooth' : v < 2.7 ? 'firm' : 'hard';
}

export interface FlightLog {
  /** Seconds off the ground. */
  airTime: number;
  /** The hardest the wheels met the ground on the way in (null: never left it). */
  worst: { vs: number; side: number } | null;
  bounces: number;
}

export interface Line {
  label: string;
  note?: string;
  amount: number;
}

export interface Receipt {
  strip: StripId;
  grade: Grade | null;
  bounces: number;
  lines: Line[];
  total: number;
  /** Loads handed over. */
  delivered: number;
  /** Deliveries in a row, after this one. */
  streak: number;
  /** Standing after, and what reaching it opened (empty: no change). */
  standing: number;
  opened: string[];
}

/** Fuel: dollars a second in the air. */
export const FUEL = 0.3;
/** A landing nobody felt: a share of the freight on top. */
export const GREASER_BONUS = 0.1;
/** Each loaded leg in a row after the first adds this much, up to `CHAIN_MAX` links. */
export const CHAIN_STEP = 0.1;
export const CHAIN_MAX = 5;
export const chainBonus = (streak: number): number => CHAIN_STEP * Math.min(CHAIN_MAX, Math.max(0, streak - 1));

/** What a load pays in the state it arrived in. */
export const worth = (it: Pick<Item, 'pay' | 'condition'>): number => (it.condition < RUINED ? 0 : Math.round(it.pay * it.condition));

const conditionNote = (c: number): string => (c < RUINED ? 'Ruined' : c >= 0.995 ? 'Perfect' : `${Math.round(c * 100)}%`);

/**
 * Settle an arrival at a strip: hand over what was for here, pay for the
 * fuel and the wear. Updates the company; returns the receipt.
 */
export function settle(c: Company, log: FlightLog, at: StripId): Receipt {
  const before = standingOf(c);
  const here = c.items.filter((it) => it.to === at);
  c.items = c.items.filter((it) => it.to !== at);
  const grade = log.worst ? gradeOf(log.worst.vs, log.worst.side) : null;
  const lines: Line[] = [];
  let freight = 0;
  let tips = 0;
  let good = 0;
  for (const it of here) {
    const w = worth(it);
    freight += w;
    if (w > 0) tips += rushTip(w, it.rush, it.age);
    if (it.condition >= 0.5) good++;
    lines.push({ label: it.name, note: conditionNote(it.condition), amount: w });
  }
  if (tips > 0) lines.push({ label: 'Tip', note: 'On time', amount: tips });
  if (good > 0) c.streak++;
  if (here.length && grade === 'greaser' && freight > 0) lines.push({ label: 'Greaser', note: GRADE.greaser.line, amount: Math.round(freight * GREASER_BONUS) });
  const chain = good > 0 ? chainBonus(c.streak) : 0;
  if (chain > 0) lines.push({ label: `Loaded run of ${c.streak}`, note: `+${Math.round(chain * 100)}%`, amount: Math.round(freight * chain) });
  const fuel = Math.round(log.airTime * FUEL);
  if (fuel > 0) lines.push({ label: 'Fuel', amount: -fuel });
  const repairs = Math.round(c.wear);
  if (repairs > 0) lines.push({ label: 'Repairs', note: 'Wear and knocks', amount: -repairs });
  const total = lines.reduce((a, l) => a + l.amount, 0);
  c.cash += total;
  c.earned += Math.max(0, total);
  c.wear = 0;
  c.delivered += good;
  c.standingPts += good;
  c.bestStreak = Math.max(c.bestStreak, c.streak);
  if (grade === 'greaser' && log.airTime > 5) c.greasers++;
  c.legs++;
  c.at = at;
  c.visits[at]++;
  c.taken = [];
  const standing = standingOf(c);
  const opened: string[] = [];
  for (let l = before + 1; l <= standing; l++) opened.push(...opensAt(l));
  return { strip: at, grade, bounces: log.bounces, lines, total, delivered: here.length, streak: c.streak, standing, opened };
}

export const WRECK_WORDS: Record<CrashWhy, string> = {
  hard: 'Flown into the ground',
  nose: 'Went in nose first',
  wing: 'Caught a wing',
  trees: 'Into the trees',
  water: 'Into the water',
  slope: 'Ran into the hillside',
};

export const RECOVERY = 150;
export const REBUILD = 220;
/** Lost freight is paid for at this share of what it was worth. */
export const LOSS = 0.5;

export interface Bill {
  why: CrashWhy;
  lines: Line[];
  total: number;
}

/** A wreck: the freight aboard is lost and paid for, the aeroplane is trucked back to the strip it left and rebuilt. */
export function wreck(c: Company, why: CrashWhy): Bill {
  const lines: Line[] = c.items.map((it) => ({ label: it.name, note: 'Lost', amount: -Math.round(it.pay * LOSS) }));
  lines.push({ label: 'Recovery', note: `Trucked back to ${STRIP_BY_ID[c.at].name}`, amount: -RECOVERY });
  lines.push({ label: 'Rebuild', amount: -REBUILD });
  const total = lines.reduce((a, l) => a + l.amount, 0);
  c.cash += total;
  c.items = [];
  c.streak = 0;
  c.wear = 0;
  c.wrecks++;
  c.legs++;
  return { why, lines, total };
}


/** Stuck in a field: towed back to the strip you left, freight aboard. */
export const TOW = 120;
export function tow(c: Company): number {
  c.cash -= TOW;
  c.legs++;
  return TOW;
}
