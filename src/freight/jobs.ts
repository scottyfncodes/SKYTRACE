/**
 * The freight on offer: what each place sends, where it wants it, and what
 * it pays. Offers are drawn from each strip's own trade with a seeded
 * shuffle, so the same visit always shows the same board. Pure, tested.
 */
import { rng } from '../core/math';
import { STRIP_BY_ID, STRIPS, type StripId } from '../world/worldData';
import type { Item, Trait } from './cargo';

export interface Goods {
  name: string;
  trait: Trait;
  mass: number;
  to: readonly StripId[];
  /** Standing needed before anyone trusts you with it. */
  standing: number;
  /** It spoils: a tip for getting it there quickly. */
  rush?: boolean;
}

const g = (name: string, trait: Trait, mass: number, to: readonly StripId[], standing = 1, rush = false): Goods => ({ name, trait, mass, to, standing, rush });

/** What each place has to send. */
export const TRADE: Record<StripId, readonly Goods[]> = {
  airfield: [
    g('Mail sacks', 'rigid', 40, ['quarry', 'sands', 'sawmill', 'kell']),
    g('Drill bits', 'rigid', 120, ['quarry']),
    g('Groceries', 'rigid', 80, ['sands', 'sawmill', 'kell']),
    g('Outboard motor', 'rigid', 95, ['sands']),
    g('Saw blades', 'rigid', 110, ['sawmill']),
    g('Fuel drums', 'liquid', 180, ['quarry', 'sands', 'sawmill']),
    g('Beer kegs', 'liquid', 140, ['quarry', 'sands', 'sawmill']),
    g('Block ice', 'rigid', 150, ['sands'], 1, true),
    g('Window glass', 'fragile', 90, ['quarry', 'sawmill', 'kell'], 2),
    g('Survey instruments', 'fragile', 60, ['quarry', 'kell'], 2),
    g('Generator', 'rigid', 260, ['quarry', 'sawmill', 'kell'], 2),
    g('Water tank', 'liquid', 220, ['kell'], 3),
    g('Laying hens', 'live', 50, ['sands', 'sawmill'], 3),
    g('Ewes', 'live', 160, ['kell'], 3),
  ],
  quarry: [
    g('Core samples', 'rigid', 200, ['airfield']),
    g('Empty drums', 'rigid', 45, ['airfield']),
    g('Broken pump', 'rigid', 170, ['airfield']),
    g('Gravel sacks', 'rigid', 240, ['sands', 'sawmill', 'kell'], 2),
    g('Cut stone', 'rigid', 280, ['airfield', 'sands'], 2),
    g('Fossil in plaster', 'fragile', 130, ['airfield'], 2),
  ],
  sands: [
    g('Trout on ice', 'rigid', 120, ['airfield', 'quarry', 'sawmill'], 1, true),
    g('Smoked fish', 'rigid', 70, ['airfield', 'kell']),
    g('Nets for mending', 'rigid', 60, ['airfield']),
    g('Live eels', 'liquid', 150, ['airfield'], 1, true),
    g('Water samples', 'fragile', 40, ['airfield'], 2),
  ],
  sawmill: [
    g('Cedar shingles', 'rigid', 190, ['airfield', 'sands', 'kell']),
    g('Sawdust sacks', 'rigid', 100, ['sands', 'airfield']),
    g('Chainsaw for repair', 'rigid', 35, ['airfield']),
    g('Honey jars', 'fragile', 80, ['airfield', 'quarry'], 2),
    g('Billy goat', 'live', 70, ['kell', 'sands'], 3),
  ],
  kell: [
    g('Hut cheese', 'rigid', 90, ['airfield', 'sands']),
    g('Weather records', 'rigid', 20, ['airfield']),
    g('Empty water tank', 'rigid', 60, ['airfield']),
    g('Rock crystal', 'fragile', 50, ['airfield']),
    g('Telescope mirror', 'fragile', 110, ['airfield']),
    g('Rams', 'live', 180, ['airfield']),
  ],
};

const TRAIT_PAY: Record<Trait, number> = { rigid: 1, liquid: 1.25, live: 1.4, fragile: 1.5 };

export const distance = (a: StripId, b: StripId): number => Math.hypot(STRIP_BY_ID[a].x - STRIP_BY_ID[b].x, STRIP_BY_ID[a].z - STRIP_BY_ID[b].z);

/** What a load pays, delivered whole: further, heavier, touchier and harder strips all pay more. */
export function payFor(goods: Pick<Goods, 'mass' | 'trait'>, from: StripId, to: StripId): number {
  const hard = Math.max(STRIP_BY_ID[from].rating, STRIP_BY_ID[to].rating);
  const raw = (30 + 0.05 * distance(from, to)) * (0.6 + goods.mass / 160) * TRAIT_PAY[goods.trait] * (1 + 0.18 * (hard - 1));
  return Math.round(raw / 5) * 5;
}

/** Seconds a hurried load allows, from wheels rolling. */
export const rushTime = (from: StripId, to: StripId): number => Math.round(distance(from, to) / 26 + 50);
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

export function makeItem(goods: Goods, from: StripId, to: StripId): Item {
  return { id: nextId++, name: goods.name, trait: goods.trait, mass: goods.mass, from, to, pay: payFor(goods, from, to), rush: goods.rush ? rushTime(from, to) : 0, age: 0, cell: -1, strapped: false, condition: 1, slide: 0, slideV: 0, slosh: 0, sloshV: 0, stress: 0 };
}

/** Strips this standing can fly freight to and from. */
export const openStrips = (standing: number): StripId[] => STRIPS.filter((s) => s.standing <= standing).map((s) => s.id);

/** How many loads a board shows. */
export const BOARD = 4;

/**
 * The loads waiting at a strip on this visit. Outstations always have
 * something for home (nobody flies back empty); the very first board at the
 * airfield is an easy one.
 */
export function offersAt(strip: StripId, visit: number, standing: number): Item[] {
  if (strip === 'airfield' && visit === 0) {
    const t = TRADE.airfield;
    return [makeItem(t[0], strip, 'quarry'), makeItem(t[1], strip, 'quarry'), makeItem(t[2], strip, 'sands')];
  }
  const r = rng(977 + visit * 7919 + strip.length * 131 + strip.charCodeAt(0) * 17);
  const open = new Set(openStrips(standing));
  const pool: { goods: Goods; to: StripId }[] = [];
  for (const goods of TRADE[strip]) {
    if (goods.standing > standing) continue;
    const dests = goods.to.filter((d) => open.has(d));
    if (dests.length) pool.push({ goods, to: dests[Math.floor(r() * dests.length)] });
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picked = pool.slice(0, BOARD);
  if (strip !== 'airfield' && !picked.some((p) => p.to === 'airfield')) {
    const home = pool.find((p) => p.goods.to.includes('airfield'));
    if (home) picked[picked.length - 1] = { goods: home.goods, to: 'airfield' };
  }
  return picked.map((p) => makeItem(p.goods, strip, p.to));
}
