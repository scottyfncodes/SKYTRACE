import { describe, expect, it } from 'vitest';
import { GRIP, RUINED, freeCell, payload, settleHold, shiftTo, stepHold, stow, strapsUsed, toggleStrap, trimOf, trimState, trimWords, type HoldSpec, type Item, type Motion, type Trait } from '../src/freight/cargo';

const HOLD: HoldSpec = { rows: 3, cols: 2, rated: 400, straps: 2 };
let id = 1;
const item = (over: Partial<Item> = {}): Item => ({ id: id++, name: 'Crate', trait: 'rigid', mass: 100, to: 'quarry', from: 'airfield', pay: 100, rush: 0, age: 0, cell: 2, strapped: false, condition: 1, slide: 0, slideV: 0, slosh: 0, sloshV: 0, stress: 0, ...over });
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
