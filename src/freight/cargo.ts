/**
 * Cargo and the hold it rides in. Every item has a weight, a limit on the
 * knocks it will take, and one trait:
 *
 *   rigid    a crate: it sits there.
 *   fragile  breaks at a third of the knock a crate shrugs off.
 *   liquid   sloshes fore and aft, strapped down or not.
 *   live     gets frightened by rough handling, and moves about when it is.
 *
 * An item that is not strapped slides: aft when the vehicle accelerates or
 * points uphill, forward when it brakes. Where the weight sits is the trim
 * the vehicle feels. The model knows nothing about aeroplanes: any vehicle
 * reports what its floor is doing (`Motion`) and reads back the trim.
 * Pure, deterministic.
 */
import { clamp } from '../core/math';

export type Trait = 'rigid' | 'fragile' | 'liquid' | 'live';

export const TRAIT: Record<Trait, { label: string; warn: string; jolt: number; shake: number }> = {
  rigid: { label: 'Crated', warn: '', jolt: 2.2, shake: 1.5 },
  liquid: { label: 'Liquid', warn: 'Sloshes', jolt: 1.9, shake: 1.2 },
  live: { label: 'Livestock', warn: 'Fly it gently', jolt: 1.3, shake: 0.7 },
  fragile: { label: 'Fragile', warn: 'Breaks easily', jolt: 0.75, shake: 0.45 },
};

export interface HoldSpec {
  rows: number;
  cols: number;
  /** What it is built to carry (kg). It will take more; the vehicle pays for it. */
  rated: number;
  straps: number;
}

export interface Item {
  id: number;
  name: string;
  trait: Trait;
  mass: number;
  /** Where it is going, where it came from, and what it pays delivered whole. */
  to: string;
  from: string;
  pay: number;
  /** Seconds from departure inside which it earns its tip (0: no hurry). */
  rush: number;
  /** Seconds it has been travelling. */
  age: number;
  /** Which cell of the hold: row * cols + col (row 0 is the front). */
  cell: number;
  strapped: boolean;
  /** 1 as loaded .. 0 ruined. */
  condition: number;
  /** How far it has slid within its cell, in rows (positive: aft), and how fast. */
  slide: number;
  slideV: number;
  /** Liquid: the slosh, in rows, and its speed. */
  slosh: number;
  sloshV: number;
  /** Livestock: 0 calm .. 1 panicking. */
  stress: number;
}

/** What the floor of the vehicle is doing. */
export interface Motion {
  /** Along the floor: positive throws cargo aft (m/s²). */
  aLong: number;
  /** A single knock this step (g), and continuous shaking (g). */
  jolt: number;
  shake: number;
  /** How far it is leaned over (rad). */
  roll: number;
}

export type HoldEvent = { type: 'shift'; id: number; aft: boolean } | { type: 'thump'; id: number } | { type: 'broken'; id: number };

/** Below this along the floor, friction holds a loose item (m/s²). */
export const GRIP = 1.6;
const SLIDE_DRAG = 1.0;
/** Under this it is not worth delivering. */
export const RUINED = 0.25;

export const rowOf = (h: HoldSpec, cell: number): number => Math.floor(cell / h.cols);
export const colOf = (h: HoldSpec, cell: number): number => cell % h.cols;
export const cells = (h: HoldSpec): number => h.rows * h.cols;

export const itemAt = (items: readonly Item[], cell: number): Item | undefined => items.find((i) => i.cell === cell);
export const freeCell = (h: HoldSpec, items: readonly Item[]): number => {
  // load from the middle out, so the first things aboard sit on the balance point
  const order = [...Array(cells(h)).keys()].sort((a, b) => Math.abs(rowOf(h, a) - (h.rows - 1) / 2) - Math.abs(rowOf(h, b) - (h.rows - 1) / 2) || a - b);
  return order.find((c) => !itemAt(items, c)) ?? -1;
};
export const strapsUsed = (items: readonly Item[]): number => items.filter((i) => i.strapped).length;
export const payload = (items: readonly Item[]): number => items.reduce((a, i) => a + i.mass, 0);

/** Put a load aboard in the first free place, tied down if there is a strap for it. False: the hold is full. */
export function stow(h: HoldSpec, items: Item[], it: Item): boolean {
  const cell = freeCell(h, items);
  if (cell < 0) return false;
  it.cell = cell;
  it.strapped = strapsUsed(items) < h.straps;
  items.push(it);
  return true;
}

/** Move a load to another place in the hold; if something is there, they change places. */
export function shiftTo(h: HoldSpec, items: Item[], id: number, cell: number): void {
  const it = items.find((i) => i.id === id);
  if (!it || cell < 0 || cell >= cells(h) || it.cell === cell) return;
  const other = itemAt(items, cell);
  if (other) other.cell = it.cell;
  it.cell = cell;
}

/** Tie a load down, or untie it. False: every strap is in use. */
export function toggleStrap(h: HoldSpec, items: Item[], id: number): boolean {
  const it = items.find((i) => i.id === id);
  if (!it) return false;
  if (!it.strapped && strapsUsed(items) >= h.straps) return false;
  it.strapped = !it.strapped;
  return true;
}

/** How far out of balance, for a colour: fine, noticeable, or dangerous. */
export const trimState = (trim: { long: number; lat: number }): 'ok' | 'off' | 'bad' => {
  const worst = Math.max(Math.abs(trim.long), Math.abs(trim.lat));
  return worst > 0.6 ? 'bad' : worst > 0.3 ? 'off' : 'ok';
};

/**
 * The trim: the weight aboard and where it sits. A rated load all in the rear
 * row is +1 fore-and-aft; a rated load all down one side is 1 across.
 */
export function trimOf(h: HoldSpec, items: readonly Item[], t = 0): { mass: number; long: number; lat: number } {
  const mid = (h.rows - 1) / 2;
  let mass = 0;
  let long = 0;
  let lat = 0;
  for (const it of items) {
    const side = h.cols === 1 ? 0 : (colOf(h, it.cell) / (h.cols - 1)) * 2 - 1;
    // frightened animals do not stand still
    const wander = it.trait === 'live' ? Math.sin(t * 1.3 + it.id * 2.1) * 0.8 * it.stress : 0;
    mass += it.mass;
    long += it.mass * (rowOf(h, it.cell) - mid + it.slide + it.slosh);
    lat += it.mass * clamp(side + wander, -1, 1);
  }
  return { mass, long: clamp(long / h.rated, -1.5, 1.5), lat: clamp(lat / h.rated, -1.5, 1.5) };
}

/** In words, for the loading plan and the panel. */
export function trimWords(trim: { long: number; lat: number }): string {
  const parts: string[] = [];
  if (trim.long > 0.3) parts.push(trim.long > 0.6 ? 'Very tail-heavy' : 'Tail-heavy');
  else if (trim.long < -0.3) parts.push(trim.long < -0.6 ? 'Very nose-heavy' : 'Nose-heavy');
  if (Math.abs(trim.lat) > 0.3) parts.push(trim.lat > 0 ? 'Heavy to the right' : 'Heavy to the left');
  return parts.length ? parts.join(', ') : 'Balanced';
}

function hurt(it: Item, amount: number, ev: HoldEvent[]): void {
  if (amount <= 0 || it.condition <= 0) return;
  const was = it.condition;
  it.condition = Math.max(0, it.condition - amount);
  if (was >= RUINED && it.condition < RUINED) ev.push({ type: 'broken', id: it.id });
}

/** One step of the hold. Mutates the items; returns what happened. */
export function stepHold(h: HoldSpec, items: Item[], m: Motion, dt: number): HoldEvent[] {
  const ev: HoldEvent[] = [];
  dt = clamp(dt, 0, 0.05);
  for (const it of items) {
    it.age += dt;
    const lim = TRAIT[it.trait];
    // knocks and shaking: over its limit, it breaks; loose, it rattles
    const loose = it.strapped ? 1 : 1.3;
    if (m.jolt > lim.jolt) hurt(it, (m.jolt - lim.jolt) * 0.45 * loose, ev);
    if (m.shake > lim.shake) hurt(it, (m.shake - lim.shake) * 0.22 * loose * dt, ev);

    if (it.trait === 'liquid') {
      // a mass on a spring, pushed by whatever the floor does
      const w = 2.2;
      it.sloshV += (-w * w * it.slosh - 2 * 0.12 * w * it.sloshV + 0.13 * m.aLong) * dt;
      it.slosh = clamp(it.slosh + it.sloshV * dt, -0.45, 0.45);
    }
    if (it.trait === 'live') {
      const fright = m.shake * 0.8 + Math.max(0, Math.abs(m.roll) - 0.6) * 0.7 + m.jolt * 0.5;
      it.stress = clamp(it.stress + (fright - 0.05) * dt, 0, 1);
      if (it.stress > 0.6) hurt(it, (it.stress - 0.6) * 0.06 * dt, ev);
    }
    if (it.strapped) continue;

    // loose: it slides when the floor pushes harder than friction holds
    const moving = Math.abs(it.slideV) > 0.02;
    if (!moving && Math.abs(m.aLong) <= GRIP) {
      it.slideV = 0;
      continue;
    }
    if (!moving) ev.push({ type: 'shift', id: it.id, aft: m.aLong > 0 });
    const dir = moving ? Math.sign(it.slideV) : Math.sign(m.aLong);
    it.slideV += (m.aLong - dir * SLIDE_DRAG) * dt;
    if (moving && Math.sign(it.slideV) !== dir) it.slideV = 0;
    it.slide += it.slideV * dt;
    // past the edge of its cell: into the next one if it is empty, or up against whatever is there
    const step = it.slide > 0.5 ? 1 : it.slide < -0.5 ? -1 : 0;
    if (step !== 0) {
      const row = rowOf(h, it.cell) + step;
      const next = row * h.cols + colOf(h, it.cell);
      if (row >= 0 && row < h.rows && !itemAt(items, next)) {
        it.cell = next;
        it.slide -= step;
      } else {
        it.slide = 0.5 * step;
        if (Math.abs(it.slideV) > 0.35) {
          ev.push({ type: 'thump', id: it.id });
          hurt(it, Math.max(0, Math.abs(it.slideV) * 0.9 - lim.jolt) * 0.45, ev);
        }
        it.slideV = 0;
      }
    }
  }
  return ev;
}

/** Tidy the hold for the next leg: everything square in its cell, the animals calm. */
export function settleHold(items: Item[]): void {
  for (const it of items) {
    it.slide = 0;
    it.slideV = 0;
    it.slosh = 0;
    it.sloshV = 0;
    it.stress = 0;
  }
}
