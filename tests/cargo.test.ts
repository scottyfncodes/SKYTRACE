import { describe, expect, it } from 'vitest';
import { GRIP, RUINED, freeCell, payload, settleHold, shiftTo, stepHold, stow, strapsUsed, toggleStrap, trimOf, trimState, trimWords, type HoldEvent, type HoldSpec, type Item, type Motion, type Trait } from '../src/freight/cargo';

const HOLD: HoldSpec = { rows: 3, cols: 2, rated: 400, straps: 2 };
let id = 1;
const item = (over: Partial<Item> = {}): Item => ({ id: id++, name: 'Crate', trait: 'rigid', mass: 100, to: 'quarry', from: 'airfield', pay: 100, rush: 0, age: 0, cell: 2, strapped: false, condition: 1, slide: 0, slideV: 0, sway: 0, swayV: 0, slosh: 0, sloshV: 0, stress: 0, ...over });
const STILL: Motion = { aLong: 0, jolt: 0, shake: 0, roll: 0 };
const run = (items: Item[], m: Partial<Motion>, seconds: number): string[] => {
  const seen: string[] = [];
  for (let i = 0; i < seconds * 60; i++) for (const e of stepHold(HOLD, items, { ...STILL, ...m }, 1 / 60)) seen.push(e.type);
  return seen;
};

describe('loading', () => {
  it('fills from the middle out, so the first load sits on the balance point', () => {
    const items: Item[] = [];
    expect(stow(HOLD, items, item())).toBe(true);
    expect(trimOf(HOLD, items).long).toBe(0);
    expect([2, 3]).toContain(items[0].cell);
  });

  it('ties down what there are straps for, and no more', () => {
    const items: Item[] = [];
    for (let i = 0; i < 3; i++) stow(HOLD, items, item());
    expect(items.map((i) => i.strapped)).toEqual([true, true, false]);
    expect(strapsUsed(items)).toBe(2);
    expect(toggleStrap(HOLD, items, items[2].id)).toBe(false);
    expect(toggleStrap(HOLD, items, items[0].id)).toBe(true);
    expect(toggleStrap(HOLD, items, items[2].id)).toBe(true);
    expect(items.map((i) => i.strapped)).toEqual([false, true, true]);
  });

  it('refuses a seventh load', () => {
    const items: Item[] = [];
    for (let i = 0; i < 6; i++) expect(stow(HOLD, items, item())).toBe(true);
    expect(freeCell(HOLD, items)).toBe(-1);
    expect(stow(HOLD, items, item())).toBe(false);
    expect(items).toHaveLength(6);
    expect(new Set(items.map((i) => i.cell)).size).toBe(6);
  });

  it('moves a load, changing places with whatever is there', () => {
    const a = item({ cell: 0 });
    const b = item({ cell: 5 });
    const items = [a, b];
    shiftTo(HOLD, items, a.id, 4);
    expect(a.cell).toBe(4);
    shiftTo(HOLD, items, a.id, 5);
    expect([a.cell, b.cell]).toEqual([5, 4]);
    shiftTo(HOLD, items, a.id, 9);
    expect(a.cell).toBe(5);
  });
});

describe('trim', () => {
  it('is where the weight sits: aft is tail-heavy, forward nose-heavy, one side heavy that way', () => {
    expect(trimOf(HOLD, [item({ cell: 4, mass: 200 })]).long).toBeCloseTo(0.5);
    expect(trimOf(HOLD, [item({ cell: 0, mass: 200 })]).long).toBeCloseTo(-0.5);
    expect(trimOf(HOLD, [item({ cell: 3, mass: 200 })]).lat).toBeCloseTo(0.5);
    expect(trimOf(HOLD, [item({ cell: 2, mass: 200 })]).lat).toBeCloseTo(-0.5);
    const even = trimOf(HOLD, [item({ cell: 0 }), item({ cell: 5 })]);
    expect(even.long).toBeCloseTo(0);
    expect(even.lat).toBeCloseTo(0);
    expect(payload([item({ mass: 120 }), item({ mass: 80 })])).toBe(200);
  });

  it('has words and a colour for it', () => {
    expect(trimWords({ long: 0, lat: 0 })).toBe('Balanced');
    expect(trimWords({ long: 0.4, lat: 0 })).toBe('Tail-heavy');
    expect(trimWords({ long: -0.7, lat: 0.5 })).toBe('Very nose-heavy, Heavy to the right');
    expect(trimState({ long: 0.1, lat: 0.2 })).toBe('ok');
    expect(trimState({ long: 0.4, lat: 0 })).toBe('off');
    expect(trimState({ long: 0, lat: -0.7 })).toBe('bad');
  });
});

describe('in motion', () => {
  it('a strapped load stays where it was put', () => {
    const it0 = item({ strapped: true });
    run([it0], { aLong: 4 }, 3);
    expect(it0.cell).toBe(2);
    expect(it0.slide).toBe(0);
  });

  it('a loose load holds until the floor pushes harder than friction, then slides aft under power', () => {
    const it0 = item();
    expect(run([it0], { aLong: GRIP - 0.1 }, 2)).toEqual([]);
    expect(it0.slide).toBe(0);
    const seen = run([it0], { aLong: 3 }, 3);
    expect(seen).toContain('shift');
    expect(it0.cell).toBe(4);
    expect(trimOf(HOLD, [it0]).long).toBeGreaterThan(0.2);
  });

  it('slides forward under braking, and thumps into whatever is in the way', () => {
    const loose = item({ cell: 2 });
    const wall = item({ cell: 0, strapped: true });
    const seen = run([loose, wall], { aLong: -4 }, 3);
    expect(seen).toContain('thump');
    expect(loose.cell).toBe(2);
    expect(loose.slide).toBeCloseTo(-0.5);
  });

  it('liquid sloshes even when it is tied down, and settles again', () => {
    const drum = item({ trait: 'liquid', strapped: true });
    run([drum], { aLong: 3 }, 0.6);
    expect(Math.abs(drum.slosh)).toBeGreaterThan(0.03);
    const pushed = Math.abs(trimOf(HOLD, [drum]).long);
    expect(pushed).toBeGreaterThan(0);
    run([drum], {}, 30);
    expect(Math.abs(drum.slosh)).toBeLessThan(0.01);
  });

  it('a knock breaks fragile freight that a crate shrugs off', () => {
    const hit = (trait: Trait): Item => {
      const it0 = item({ trait, strapped: true });
      stepHold(HOLD, [it0], { ...STILL, jolt: 1.6 }, 1 / 60);
      return it0;
    };
    expect(hit('rigid').condition).toBe(1);
    expect(hit('fragile').condition).toBeLessThan(0.7);
  });

  it('a loose load takes a knock worse than a tied one', () => {
    const hit = (strapped: boolean): number => {
      const it0 = item({ trait: 'fragile', strapped });
      stepHold(HOLD, [it0], { ...STILL, jolt: 1.4 }, 1 / 60);
      return it0.condition;
    };
    expect(hit(false)).toBeLessThan(hit(true));
  });

  it('says so, once, when something is ruined', () => {
    const glass = item({ trait: 'fragile', strapped: true });
    const first = stepHold(HOLD, [glass], { ...STILL, jolt: 3 }, 1 / 60);
    expect(first).toEqual([{ type: 'broken', id: glass.id }]);
    expect(glass.condition).toBeLessThan(RUINED);
    expect(stepHold(HOLD, [glass], { ...STILL, jolt: 3 }, 1 / 60)).toEqual([]);
  });

  it('rough ground wears on freight over time', () => {
    const glass = item({ trait: 'fragile', strapped: true });
    run([glass], { shake: 1.2 }, 5);
    expect(glass.condition).toBeLessThan(0.5);
    expect(glass.condition).toBeGreaterThan(0);
  });

  it('livestock is frightened by rough handling, moves about, and calms down flown gently', () => {
    const ewe = item({ trait: 'live', strapped: true, cell: 2, mass: 160 });
    run([ewe], { roll: 1.1, shake: 0.5 }, 4);
    expect(ewe.stress).toBeGreaterThan(0.6);
    const a = trimOf(HOLD, [ewe], 1).lat;
    const b = trimOf(HOLD, [ewe], 3.4).lat;
    expect(Math.abs(a - b)).toBeGreaterThan(0.05);
    run([ewe], {}, 20);
    expect(ewe.stress).toBe(0);
  });

  it('counts the seconds each load has been travelling', () => {
    const it0 = item();
    run([it0], {}, 10);
    expect(it0.age).toBeCloseTo(10, 1);
  });

  it('is squared away between legs', () => {
    const drum = item({ trait: 'liquid', slide: 0.3, slideV: 1, slosh: 0.2, sloshV: 0.4, stress: 0.5 });
    settleHold([drum]);
    expect([drum.slide, drum.slideV, drum.slosh, drum.sloshV, drum.stress]).toEqual([0, 0, 0, 0, 0]);
  });
});

describe('an open bed', () => {
  const BED: HoldSpec = { rows: 4, cols: 2, rated: 2400, straps: 3, open: true, sides: false, grip: 3.2 };
  const ride = (hold: HoldSpec, items: Item[], m: Partial<Motion>, seconds: number): HoldEvent[] => {
    const seen: HoldEvent[] = [];
    for (let i = 0; i < seconds * 60; i++) seen.push(...stepHold(hold, items, { ...STILL, ...m }, 1 / 60));
    return seen;
  };

  it('has planks that hold a loose load against what a hold\'s metal floor lets slide', () => {
    const push = { aLong: (GRIP + 3.2) / 2 };
    const inHold = item({ cell: 2 });
    const onBed = item({ cell: 2 });
    expect(ride(HOLD, [inHold], push, 1).some((e) => e.type === 'shift')).toBe(true);
    expect(ride(BED, [onBed], push, 1)).toEqual([]);
    expect(onBed.slide).toBe(0);
  });

  it('loses a loose load off the tail when the truck is driven away from under it', () => {
    const crate = item({ cell: 6, name: 'Roofing iron' });
    const other = item({ cell: 0, strapped: true });
    const items = [crate, other];
    const seen = ride(BED, items, { aLong: 4.6 }, 3);
    const lost = seen.find((e) => e.type === 'lost');
    expect(lost).toMatchObject({ type: 'lost', id: crate.id });
    expect(lost && lost.type === 'lost' && lost.item).toBe(crate);
    expect(items).toEqual([other]);
    // it went once, and said it was moving first
    expect(seen.filter((e) => e.type === 'lost')).toHaveLength(1);
    expect(seen[0]).toMatchObject({ type: 'shift', aft: true });
  });

  it('slides the length of the bed before it goes: from the front it passes through every empty row', () => {
    const crate = item({ cell: 0 });
    const items = [crate];
    const cells: number[] = [];
    for (let i = 0; i < 60 * 6 && items.length; i++) {
      stepHold(BED, items, { ...STILL, aLong: 4.6 }, 1 / 60);
      if (items.length && cells[cells.length - 1] !== crate.cell) cells.push(crate.cell);
    }
    expect(cells).toEqual([0, 2, 4, 6]);
    expect(items).toEqual([]);
  });

  it('stops a load thrown forward against the headboard: braking never loses freight, it breaks it', () => {
    const glass = item({ cell: 0, trait: 'fragile' });
    const items = [glass];
    const seen = ride(BED, items, { aLong: -6.5 }, 2);
    expect(items).toEqual([glass]);
    expect(seen.some((e) => e.type === 'thump')).toBe(true);
    expect(glass.slide).toBe(-0.5);
    expect(glass.condition).toBeLessThan(1);
  });

  it('throws a loose load across the bed in a bend: into the next cell if it is empty, over the side if there is none', () => {
    const inner = item({ cell: 2 });
    const a = [inner];
    const first = ride(BED, a, { aLat: 4.6 }, 0.9);
    expect(first[0]).toMatchObject({ type: 'shift', side: 'right' });
    expect(inner.cell).toBe(3);
    const b = [inner];
    inner.sway = 0;
    inner.swayV = 0;
    const seen = ride(BED, b, { aLat: 4.6 }, 2);
    expect(seen.some((e) => e.type === 'lost')).toBe(true);
    expect(b).toEqual([]);
    // and the other way in a left-hander
    const left = item({ cell: 2 });
    const c = [left];
    expect(ride(BED, c, { aLat: -4.6 }, 2).some((e) => e.type === 'lost')).toBe(true);
  });

  it('keeps it aboard with the sides up: it fetches up against them instead', () => {
    const crate = item({ cell: 3 });
    const items = [crate];
    const seen = ride({ ...BED, sides: true }, items, { aLat: 4.6 }, 2);
    expect(items).toEqual([crate]);
    expect(seen.some((e) => e.type === 'thump')).toBe(true);
    expect(crate.sway).toBe(0.5);
    // the tail is still open
    expect(ride({ ...BED, sides: true }, [item({ cell: 6 })], { aLong: 4.6 }, 3).some((e) => e.type === 'lost')).toBe(true);
  });

  it('a scow\'s wheelhouse stops what slides aft, and her open sides still let it over', () => {
    const DECK: HoldSpec = { rows: 3, cols: 3, rated: 3600, straps: 3, open: true, closedAft: true, grip: 3 };
    const aft = item({ cell: 7 });
    const items = [aft];
    const seen = ride(DECK, items, { aLong: 5 }, 3);
    expect(items).toEqual([aft]);
    expect(seen.some((e) => e.type === 'lost')).toBe(false);
    expect(seen.some((e) => e.type === 'thump')).toBe(true);
    expect(ride(DECK, [item({ cell: 5 })], { aLat: 5 }, 3).some((e) => e.type === 'lost')).toBe(true);
    // bulwarks, when the yard has fitted them, keep it aboard
    expect(ride({ ...DECK, sides: true }, [item({ cell: 5 })], { aLat: 5 }, 3).some((e) => e.type === 'lost')).toBe(false);
  });

  it('says which end is heavy in the words of the vehicle', () => {
    expect(trimWords({ long: 0.5, lat: 0 })).toBe('Tail-heavy');
    expect(trimWords({ long: 0.5, lat: 0 }, 'bow', 'stern')).toBe('Stern-heavy');
    expect(trimWords({ long: -0.8, lat: 0.5 }, 'bow', 'stern')).toBe('Very bow-heavy, Heavy to the right');
    expect(trimWords({ long: 0, lat: 0 }, 'bow', 'stern')).toBe('Balanced');
  });

  it('loses nothing that is tied down, whatever the truck does', () => {
    const items = [item({ cell: 6, strapped: true }), item({ cell: 7, strapped: true })];
    expect(ride(BED, items, { aLong: 6, aLat: 6 }, 3)).toEqual([]);
    expect(items).toHaveLength(2);
  });

  it('stops a sliding load against the one behind it', () => {
    const front = item({ cell: 4 });
    const back = item({ cell: 6, strapped: true });
    const items = [front, back];
    const seen = ride(BED, items, { aLong: 4.6 }, 2);
    expect(items).toHaveLength(2);
    expect(front.cell).toBe(4);
    expect(seen.some((e) => e.type === 'thump')).toBe(true);
  });

  it('is squared away between legs, sideways too', () => {
    const crate = item({ sway: 0.3, swayV: 0.8 });
    settleHold([crate]);
    expect([crate.sway, crate.swayV]).toEqual([0, 0]);
  });

  it('calls its front the cab', () => {
    expect(trimWords({ long: -0.4, lat: 0 }, 'cab')).toBe('Cab-heavy');
    expect(trimWords({ long: -0.7, lat: 0.4 }, 'cab')).toBe('Very cab-heavy, Heavy to the right');
    expect(trimWords({ long: -0.4, lat: 0 })).toBe('Nose-heavy');
  });
});
