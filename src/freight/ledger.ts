/**
 * The paperwork: what an arrival was worth. A receipt for a delivery (each
 * load by its condition, the tip for the hurried ones, the bonus for an
 * arrival nobody felt and for a run of loaded legs, less fuel, repairs and
 * whatever fell off on the way), the bill for a wreck, and the ledger that
 * adds the day up at dusk. Pure, tested.
 */
import { RUINED, type Item } from './cargo';
import { noTally, opensAt, standingOf, type Company } from './company';
import { DAWN, KEEP } from './day';
import { TRADE, openPlaces, rushTip, type Vehicle } from './jobs';
import { crewsOf, runsOvernight, wagesOf } from './runs';
import { FULL, NEEDS, THRIVE, countMornings, isThriving, isWorking, laneKey, overnight, supply, supplyOf, wanting, type Thriving } from './stock';
import { COLD, CARTS, WARN, countCold, endWinter, firstWinter, keepsOf, nightOf, runsKept, seasonOf, type Night, type WinterPast } from './winter';
import { KEEP_BUILT, WORKS, credit, isBuilt, madeOn, type Credit, type WorkId } from './works';
import type { CrashWhy } from '../vehicle/plane';
import type { SinkWhy } from '../vehicle/boat';
import type { WreckWhy } from '../vehicle/truck';
import { PLACES, PLACE_BY_ID, type PlaceId } from '../world/worldData';

export type Grade = 'greaser' | 'smooth' | 'firm' | 'hard';
export const GRADE: Record<Grade, { stamp: string; line: string }> = {
  greaser: { stamp: 'GREASER', line: 'Nobody felt it' },
  smooth: { stamp: 'SMOOTH', line: 'A tidy arrival' },
  firm: { stamp: 'FIRM', line: 'They knew they had landed' },
  hard: { stamp: 'HARD', line: 'The legs will remember it' },
};

/** The same four grades, in a driver's words: how the truck was brought to a stop. */
export const GRADE_ROAD: Record<Grade, { stamp: string; line: string }> = {
  greaser: { stamp: 'EASED IN', line: 'Rolled to the mark' },
  smooth: { stamp: 'TIDY', line: 'Nothing moved' },
  firm: { stamp: 'SHARP', line: 'The load leaned on its ropes' },
  hard: { stamp: 'STOOD ON IT', line: 'Everything went forward' },
};
/** And in a boatman's: how she was put on the beach. */
export const GRADE_WATER: Record<Grade, { stamp: string; line: string }> = {
  greaser: { stamp: 'RAMP DRY', line: 'Ran her up and walked it off' },
  smooth: { stamp: 'ASHORE', line: 'A step through the shallows' },
  firm: { stamp: 'WADED', line: 'Short of the sand, or hard onto it' },
  hard: { stamp: 'HARD AGROUND', line: 'The beach will remember it' },
};
export const gradeWords = (vehicle: Vehicle, g: Grade): { stamp: string; line: string } => (vehicle === 'truck' ? GRADE_ROAD[g] : vehicle === 'scow' ? GRADE_WATER[g] : GRADE[g]);

/**
 * Grade a beaching by how fast she touched (m/s) and how far short of dry
 * sand the bow stopped (m). Too gently and the freight is carried through
 * the water; too hard and the beach stops her like a wall.
 */
export function beachGradeOf(touch: number, short: number): Grade {
  return touch <= 5 && short <= 3 ? 'greaser' : touch <= 6.5 && short <= 5 ? 'smooth' : touch <= 8 && short <= 8 ? 'firm' : 'hard';
}

/** Grade a stop by the hardest braking on the way into it (m/s²). */
export function stopGradeOf(decel: number): Grade {
  return decel < 2.2 ? 'greaser' : decel < 3.6 ? 'smooth' : decel < 5 ? 'firm' : 'hard';
}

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

/** A passage: seconds under way, how fast she touched the beach (null: she never left it), and how far short of dry sand she stopped (m). */
export interface WaterLog {
  runTime: number;
  touch: number | null;
  short: number;
}

/** A drive: seconds the wheels were turning, and the hardest braking on the way into the stop (m/s²; null: it never went anywhere). */
export interface RoadLog {
  driveTime: number;
  stop: number | null;
}

export interface Receipt {
  place: PlaceId;
  vehicle: Vehicle;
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
  /** What it needs that this brought the place, and how many days it now has (absent: nothing it needs). */
  supplied?: { what: string; days: number };
  /** The place had run out, and this brought it back to work. */
  restored?: boolean;
  /** What the big loads in it did for the work here: counted in, or the work done. */
  works?: Credit[];
}

/** Fuel: dollars a second in the air, and a second on the road. */
export const FUEL = 0.3;
export const ROAD_FUEL = 0.12;
export const WATER_FUEL = 0.1;
/** A landing nobody felt: a share of the freight on top. */
export const GREASER_BONUS = 0.1;
/** Each loaded leg in a row after the first adds this much, up to `CHAIN_MAX` links. */
export const CHAIN_STEP = 0.1;
export const CHAIN_MAX = 5;
export const chainBonus = (streak: number): number => CHAIN_STEP * Math.min(CHAIN_MAX, Math.max(0, streak - 1));

/** What a load pays in the state it arrived in. */
export const worth = (it: Pick<Item, 'pay' | 'condition'>): number => (it.condition < RUINED ? 0 : Math.round(it.pay * it.condition));

const conditionNote = (c: number): string => (c < RUINED ? 'Ruined' : c >= 0.995 ? 'Perfect' : `${Math.round(c * 100)}% intact`);

/** What the arrival itself was: its grade, what the trip burned, and whether it counts as flown. */
interface Arrival {
  vehicle: Vehicle;
  grade: Grade | null;
  bounces: number;
  fuel: number;
  /** Long enough a trip for a perfect arrival to go on the record. */
  counted: boolean;
}

/**
 * Settle an arrival by air at a strip: hand over what was for here, pay for
 * the fuel and the wear. Updates the company; returns the receipt.
 */
export function settle(c: Company, log: FlightLog, at: PlaceId): Receipt {
  return handOver(c, at, { vehicle: 'heron', grade: log.worst ? gradeOf(log.worst.vs, log.worst.side) : null, bounces: log.bounces, fuel: Math.round(log.airTime * FUEL), counted: log.airTime > 5 });
}

/** Settle an arrival by road at a yard. */
export function settleRoad(c: Company, log: RoadLog, at: PlaceId): Receipt {
  return handOver(c, at, { vehicle: 'truck', grade: log.stop === null ? null : stopGradeOf(log.stop), bounces: 0, fuel: Math.round(log.driveTime * ROAD_FUEL), counted: log.driveTime > 20 });
}

/** Settle an arrival by water on a beach. */
export function settleWater(c: Company, log: WaterLog, at: PlaceId): Receipt {
  return handOver(c, at, { vehicle: 'scow', grade: log.touch === null ? null : beachGradeOf(log.touch, log.short), bounces: 0, fuel: Math.round(log.runTime * WATER_FUEL), counted: log.runTime > 20 });
}

function handOver(c: Company, at: PlaceId, a: Arrival): Receipt {
  const before = standingOf(c);
  const here = c.items.filter((it) => it.to === at);
  const wasOut = !!NEEDS[at] && !isWorking(c.stock, at);
  const credits: Credit[] = [];
  c.items = c.items.filter((it) => it.to !== at);
  const { grade } = a;
  const lines: Line[] = [];
  let freight = 0;
  let tips = 0;
  let good = 0;
  for (const it of here) {
    const w = worth(it);
    freight += w;
    if (w > 0) tips += rushTip(w, it.rush, it.age);
    if (it.condition >= 0.5) {
      good++;
      // the country keeps count: what reached each place, and who has been carrying between them
      const from = it.from as PlaceId;
      // a big load for the work here counts toward it first: done, the place keeps more, and this load fills it
      const done = credit(c.works, at, it.name, c.day);
      if (done) {
        credits.push(done);
        if (done.done && !c.today.done.includes(done.work.id)) c.today.done.push(done.work.id);
      }
      if (supply(c.stock, at, it.name, it.mass, keepsOf(c.works, c.winter)) > 0) c.lastIn[at] = { day: c.day, name: it.name, from, by: a.vehicle };
      if (PLACE_BY_ID[from] && from !== at) c.lanes[laneKey(from, at)] = (c.lanes[laneKey(from, at)] ?? 0) + 1;
    }
    lines.push({ label: it.name, note: conditionNote(it.condition), amount: w });
  }
  if (tips > 0) lines.push({ label: 'Tip', note: 'On time', amount: tips });
  if (good > 0) c.streak++;
  // (the stamp already says how it went: this line says what that was worth)
  if (here.length && grade === 'greaser' && freight > 0) lines.push({ label: a.vehicle === 'truck' ? 'Eased in' : a.vehicle === 'scow' ? 'Ramp dry' : 'Greaser', note: `+${Math.round(GREASER_BONUS * 100)}%`, amount: Math.round(freight * GREASER_BONUS) });
  const chain = good > 0 ? chainBonus(c.streak) : 0;
  if (chain > 0) lines.push({ label: `Loaded run of ${c.streak}`, note: `+${Math.round(chain * 100)}%`, amount: Math.round(freight * chain) });
  for (const l of c.losses) lines.push({ label: l.label, note: LOST_NOTE[a.vehicle], amount: l.amount });
  if (a.fuel > 0) lines.push({ label: 'Fuel', amount: -a.fuel });
  const repairs = Math.round(c.wear);
  if (repairs > 0) lines.push({ label: 'Repairs', note: 'Wear and knocks', amount: -repairs });
  const total = lines.reduce((sum, l) => sum + l.amount, 0);
  // the day's ledger: what came in, and what each kind of cost took
  const day = c.today;
  day.legs++;
  day.loads += good;
  day.fuel += a.fuel;
  day.repairs += repairs;
  const lost = -c.losses.reduce((sum, l) => sum + l.amount, 0);
  day.lost += lost;
  day.freight += total + a.fuel + repairs + lost;
  c.cash += total;
  c.earned += Math.max(0, total);
  c.wear = 0;
  c.losses = [];
  c.delivered += good;
  c.standingPts += good;
  c.bestStreak = Math.max(c.bestStreak, c.streak);
  if (grade === 'greaser' && a.counted) c.greasers++;
  c.legs++;
  c.at = at;
  c.visits[at]++;
  c.taken = [];
  const standing = standingOf(c);
  const opened: string[] = [];
  for (let l = before + 1; l <= standing; l++) opened.push(...opensAt(l));
  const restored = wasOut && isWorking(c.stock, at);
  if (restored && !c.today.back.includes(at)) c.today.back.push(at);
  const need = NEEDS[at];
  const supplied = need && c.lastIn[at]?.day === c.day && here.some((it) => it.condition >= 0.5 && need.staples.includes(it.name)) ? { what: need.what, days: c.stock[at] } : undefined;
  return { place: at, vehicle: a.vehicle, grade, bounces: a.bounces, lines, total, delivered: here.length, streak: c.streak, standing, opened, ...(supplied ? { supplied } : {}), ...(restored ? { restored } : {}), ...(credits.length ? { works: credits } : {}) };
}

/** A load fell off the bed: it is paid for like any other lost freight, on the next piece of paper. */
export function loseLoad(c: Company, it: Pick<Item, 'name' | 'pay'>): void {
  c.losses.push({ label: it.name, amount: -Math.round(it.pay * LOSS) });
}

/** Where freight that left on the way went. */
const LOST_NOTE: Record<Vehicle, string> = { heron: 'Lost on the way', truck: 'Lost on the road', scow: 'Lost over the side' };

export type Why = CrashWhy | WreckWhy | SinkWhy;
export const WRECK_WORDS: Record<Why, string> = {
  hard: 'Flown into the ground',
  nose: 'Went in nose first',
  wing: 'Caught a wing',
  trees: 'Into the trees',
  building: 'Into a building',
  water: 'Into the water',
  slope: 'Ran into the hillside',
  rolled: 'Went over on its side',
  fell: 'Went off the edge',
  holed: 'Opened her bottom on the ground',
  capsized: 'Rolled her over',
  swamped: 'Filled over the side and went down',
  bridge: 'Into a pier of the bridge',
};

export const RECOVERY = 150;
export const REBUILD = 220;
/** Putting a truck back on its wheels and straightening it costs less than rebuilding an aeroplane. */
export const RIGHTING = 160;
/** Raising a boat and patching her. */
export const SALVAGE = 190;
/** Lost freight is paid for at this share of what it was worth. */
export const LOSS = 0.5;

export interface Bill {
  why: Why;
  vehicle: Vehicle;
  lines: Line[];
  total: number;
}

/** A wreck: the freight aboard is lost and paid for, and the vehicle is brought back to the place it left and put right. */
export function wreck(c: Company, why: Why, vehicle: Vehicle = 'heron'): Bill {
  const lines: Line[] = c.items.map((it) => ({ label: it.name, note: 'Lost', amount: -Math.round(it.pay * LOSS) }));
  for (const l of c.losses) lines.push({ label: l.label, note: LOST_NOTE[vehicle], amount: l.amount });
  const home = PLACE_BY_ID[c.at].name;
  lines.push({ label: 'Recovery', note: vehicle === 'truck' ? `Winched out, towed to ${home}` : vehicle === 'scow' ? `Raised, towed to ${home}` : `Trucked back to ${home}`, amount: -RECOVERY });
  lines.push(vehicle === 'truck' ? { label: 'Repairs', note: 'Cab, bed and springs', amount: -RIGHTING } : vehicle === 'scow' ? { label: 'Repairs', note: 'Hull, deck and engine', amount: -SALVAGE } : { label: 'Rebuild', amount: -REBUILD });
  const total = lines.reduce((a, l) => a + l.amount, 0);
  const put = RECOVERY + (vehicle === 'truck' ? RIGHTING : vehicle === 'scow' ? SALVAGE : REBUILD);
  c.today.legs++;
  c.today.wrecks += put;
  c.today.lost += -total - put;
  c.cash += total;
  c.items = [];
  c.losses = [];
  c.streak = 0;
  c.wear = 0;
  c.wrecks++;
  c.legs++;
  return { why, vehicle, lines, total };
}


/** Stuck in a field: towed back to the place you left, freight aboard. */
export const TOW = 120;
export function tow(c: Company): number {
  c.cash -= TOW;
  c.legs++;
  c.today.legs++;
  c.today.wrecks += TOW;
  return TOW;
}

/** The day added up, as it goes on the ledger at dusk. */
export interface DayLedger {
  day: number;
  legs: number;
  loads: number;
  lines: Line[];
  /** What the day came to after everything. */
  net: number;
  /** Better than any day before it. */
  best: boolean;
  /** Open places short of what they need by the next morning, worst first. */
  short: PlaceId[];
  /** Places the outfit brought back to work today. */
  back: PlaceId[];
  /** Works done today: built, or the ship sailed. */
  done: WorkId[];
  /** Places that wake thriving tomorrow for the first time in this run of mornings. */
  thriving: PlaceId[];
  /** What the country reached today for the first time: at most one a day, the next waiting for the next ledger. */
  marks: Mark[];
  /** The winter, once there is one: how tonight went, or how long until the snow. */
  winter?: WinterNight;
}

/** What the ledger says about the winter at the close of a day. */
export interface WinterNight {
  /** The snow is due in this many days (absent: it is winter, or past). */
  coming?: number;
  /** A winter night: which night it was of how many, its weather, and the runs it kept in. */
  night?: number;
  weather?: Night;
  kept?: PlaceId[];
  /** Places that ran out this winter for the first time this morning. */
  cold?: PlaceId[];
  /** That was the last night: the winter as it went. */
  spring?: WinterPast;
  /** Which winter it was (1: the first). */
  count?: number;
}

/** A milestone: something the country is, reached once and put on the ledger the day it was. */
export interface Mark {
  id: string;
  stamp: string;
  line: string;
}

/** The places of the copper road: ore to the smelter, copper to the ship. */
const COPPER: readonly PlaceId[] = ['mine', 'redwater', 'port'];
/** A thriving country: at least this many places open to the outfit, and half of them thriving. */
const MANY = 8;

/**
 * The milestones: few, each a thing the country is rather than a count of work done, each reached once. In order
 * of how far into a game they come: a place brought back, a place thriving, the copper road running, half the
 * country thriving, and every place in the country open and stocked.
 */
export function marksReached(c: Pick<Company, 'told' | 'stock' | 'thriving' | 'today' | 'standingPts' | 'works' | 'day' | 'delivered'>): Mark[] {
  const open = openPlaces(standingOf(c));
  const needy = open.filter((id) => NEEDS[id]);
  const thriving = needy.filter((id) => isThriving(c.thriving, id));
  const name = (id: PlaceId): string => PLACE_BY_ID[id].name;
  const works = WORKS.filter((w) => isBuilt(c.works, w.id)).map((w) => ({
    id: `work:${w.id}`,
    stamp: w.again ? 'Sailed full' : 'Built',
    line: `${w.done} ${name(w.place)} keeps ${KEEP_BUILT} days of what it needs now.`,
    now: true,
  }));
  const all: (Mark & { now: boolean })[] = [
    // the end of the story, if not of the game: every work built (the ship among them, so she has sailed)
    {
      id: 'made',
      stamp: 'The country made',
      line: `Every work in the country is built, on day ${c.day}, with ${c.delivered} ${c.delivered === 1 ? 'load' : 'loads'} delivered by you.`,
      now: WORKS.every((w) => isBuilt(c.works, w.id)),
    },
    ...works,
    { id: 'back', stamp: 'Brought back', line: c.today.back.length ? `The first place you have brought back to work: ${name(c.today.back[0])}.` : '', now: c.today.back.length > 0 },
    { id: 'thrive', stamp: 'Thriving', line: thriving.length ? `${name(thriving[0])} is thriving: it has woken stocked three mornings running, and has more work on its board.` : '', now: thriving.length > 0 },
    { id: 'copper', stamp: 'The copper road', line: 'Ore to the smelter, copper to the ship: the mine, Redwater and the port are all thriving.', now: COPPER.every((id) => thriving.includes(id)) },
    { id: 'half', stamp: 'In good heart', line: `Half the places open to you are thriving: ${thriving.length} of ${needy.length}.`, now: needy.length >= MANY && thriving.length * 2 >= needy.length },
    { id: 'whole', stamp: 'Country running', line: 'Every place in the country is open to you, working and stocked.', now: needy.length === PLACES.filter((p) => NEEDS[p.id]).length && needy.every((id) => supplyOf(c.stock[id]) === 'stocked') },
  ];
  return all.filter((m) => m.now && !c.told.includes(`mark:${m.id}`)).map(({ id, stamp, line }) => ({ id, stamp, line }));
}

/** A list in words: "Kell", "Kell and Birk", "Kell, Birk and Skerry Light". */
export const andList = (names: readonly string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] ?? '');

/** The stamp the first morning of spring takes: the winter kept, or how it went. `n`: which winter it was. */
export function springMark(p: WinterPast, n: number): Mark {
  const which = n === 1 ? 'the winter' : `winter ${n}`;
  if (!p.cold.length) return { id: 'spring', stamp: 'The winter kept', line: `Spring. Not one place in the country ran out all through ${which}.` };
  const names = andList(p.cold.map((id) => PLACE_BY_ID[id].name));
  const count = ['', 'One place', 'Two places', 'Three places', 'Four places', 'Five places', 'Six places', 'Seven places', 'Eight places', 'Nine places'][p.cold.length] ?? `${p.cold.length} places`;
  return { id: 'spring', stamp: 'Spring', line: `The winter is over. ${count} ran out in it: ${names}.` };
}

/**
 * Close the day: charge its keep, add it up, and turn to the next dawn. The
 * outfit sleeps where it stopped with what it has aboard; every board in the
 * valley has fresh freight by morning.
 */
export function closeDay(c: Company): DayLedger {
  const t = c.today;
  const lines: Line[] = [{ label: 'Freight', note: t.legs ? `${t.loads} ${t.loads === 1 ? 'load' : 'loads'}, ${t.legs} ${t.legs === 1 ? 'leg' : 'legs'}` : 'Nothing carried', amount: t.freight }];
  if (t.fuel) lines.push({ label: 'Fuel', amount: -t.fuel });
  if (t.repairs) lines.push({ label: 'Repairs', note: 'Wear and knocks', amount: -t.repairs });
  if (t.lost) lines.push({ label: 'Freight lost', note: 'Paid for', amount: -t.lost });
  if (t.wrecks) lines.push({ label: 'Wrecks and tows', amount: -t.wrecks });
  lines.push({ label: 'Yard and wages', note: 'Every day', amount: -KEEP });
  const n = Object.keys(c.runs).length;
  const wages = wagesOf(c.runs);
  if (n) lines.push({ label: 'Regular runs', note: crewsOf(c.runs), amount: -wages });
  const net = lines.reduce((sum, l) => sum + l.amount, 0);
  c.cash -= KEEP + wages;
  const best = net > c.bestDay && net > 0;
  if (best) c.bestDay = net;
  // overnight the country uses a day of everything (two in winter), and its own carts and boats get through to some of it
  const open = new Set(openPlaces(standingOf(c)));
  const season = seasonOf(c.winter, c.day);
  const cold = season.kind === 'winter';
  const weather = cold ? nightOf(c.day) : undefined;
  const kept = weather ? runsKept(c.runs, weather) : [];
  const keep = keepsOf(c.works, c.winter);
  for (const b of overnight(c.stock, c.day, open, TRADE, keep, cold ? { use: COLD, carts: CARTS } : undefined)) c.lastIn[b.to] = { day: c.day, name: b.name, from: b.from, by: 'others' };
  // and the outfit's own regular runs get through wherever what they carry is being made, unless the weather keeps them in
  for (const b of runsOvernight(c.runs, c.stock, open, keep, FULL, kept)) c.lastIn[b.to] = { day: c.day, name: b.name, from: b.from, by: 'run' };
  // and the morning counts: a place that wakes stocked has one more morning in a row
  const before: Thriving = { ...c.thriving };
  countMornings(c.thriving, c.stock, open);
  const thriving = [...open].filter((id) => (c.thriving[id] ?? 0) === THRIVE && (before[id] ?? 0) < THRIVE);
  // the winter: who went cold this morning, and whether that was the last night of it
  let winter: WinterNight | undefined;
  if (c.winter && season.kind === 'winter') {
    winter = { night: season.night, weather, kept, cold: countCold(c.winter, c.stock, open), count: c.winter.past.length + 1 };
    if (season.left === 0) winter.spring = endWinter(c.winter);
  }
  // one a day at most: the paper has room for one, and the next is still there tomorrow; spring takes it from any other
  const spring = winter?.spring ? springMark(winter.spring, c.winter!.past.length) : undefined;
  const marks = spring ? [spring] : marksReached(c).slice(0, 1);
  for (const m of marks) c.told.push(`mark:${m.id}`);
  // the country made says every work at once: none of them is stamped on its own after it
  if (marks[0]?.id === 'made') for (const w of WORKS) if (!c.told.includes(`mark:work:${w.id}`)) c.told.push(`mark:work:${w.id}`);
  // and once it is made, the first winter is due
  if (!c.winter && madeOn(c.works)) c.winter = firstWinter(c.day);
  // (counted as the board counted it this morning: "in a day" is tomorrow, the first winter day)
  const ahead = seasonOf(c.winter, c.day);
  if (ahead.kind === 'coming' && ahead.in <= WARN && !winter) winter = { coming: ahead.in, count: c.winter!.past.length + 1 };
  const ledger: DayLedger = { day: c.day, legs: t.legs, loads: t.loads, lines, net, best: best && c.day > 1, short: wanting(c.stock, open), back: [...t.back], done: [...t.done], thriving, marks, ...(winter ? { winter } : {}) };
  c.day++;
  c.clock = DAWN;
  c.today = noTally();
  for (const p of PLACES) c.visits[p.id]++;
  c.taken = [];
  return ledger;
}
