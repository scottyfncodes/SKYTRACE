import { describe, expect, it } from 'vitest';
import type { Item } from '../src/freight/cargo';
import { START_CASH, newCompany, standingOf } from '../src/freight/company';
import { CHAIN_MAX, FUEL, GREASER_BONUS, LOSS, REBUILD, RECOVERY, TOW, chainBonus, gradeOf, settle, tow, worth, wreck, type FlightLog } from '../src/freight/ledger';

let id = 1;
const load = (over: Partial<Item> = {}): Item => ({ id: id++, name: 'Crate', trait: 'rigid', mass: 100, to: 'quarry', from: 'airfield', pay: 100, rush: 0, age: 60, cell: id % 6, strapped: true, condition: 1, slide: 0, slideV: 0, slosh: 0, sloshV: 0, stress: 0, ...over });
const flight = (over: Partial<FlightLog> = {}): FlightLog => ({ airTime: 60, worst: { vs: 1.2, side: 0 }, bounces: 0, ...over });
const amount = (r: { lines: { label: string; amount: number }[] }, label: string): number | undefined => r.lines.find((l) => l.label === label)?.amount;

describe('the arrival grade', () => {
  it('goes by how hard and how sideways', () => {
    expect(gradeOf(0.4, 0)).toBe('greaser');
    expect(gradeOf(1.2, 0)).toBe('smooth');
    expect(gradeOf(2.2, 0)).toBe('firm');
    expect(gradeOf(3.5, 0)).toBe('hard');
    expect(gradeOf(0.4, 4)).not.toBe('greaser');
  });
});

describe('a delivery', () => {
  it('pays each load by its condition, less fuel, and hands over only what was for here', () => {
    const c = newCompany();
    c.items = [load({ pay: 100 }), load({ pay: 80, condition: 0.5 }), load({ to: 'sands', pay: 60 })];
    const r = settle(c, flight(), 'quarry');
    expect(r.lines.slice(0, 2).map((l) => [l.amount, l.note])).toEqual([[100, 'Perfect'], [40, '50% intact']]);
    expect(amount(r, 'Fuel')).toBe(-Math.round(60 * FUEL));
    expect(r.total).toBe(100 + 40 - 18);
    expect(c.cash).toBe(START_CASH + r.total);
    expect(r.delivered).toBe(2);
    expect(c.items.map((i) => i.to)).toEqual(['sands']);
    expect(c.at).toBe('quarry');
    expect(c.delivered).toBe(2);
    expect(c.legs).toBe(1);
    expect(c.visits.quarry).toBe(1);
  });

  it('pays nothing for ruined freight, and it does not count toward standing', () => {
    const c = newCompany();
    c.items = [load({ condition: 0.1 })];
    const r = settle(c, flight(), 'quarry');
    expect(r.lines[0]).toMatchObject({ amount: 0, note: 'Ruined' });
    expect(worth({ pay: 100, condition: 0.1 })).toBe(0);
    expect(c.standingPts).toBe(0);
    expect(c.streak).toBe(0);
    expect(r.total).toBeLessThan(0);
  });

  it('adds a bonus for a landing nobody felt', () => {
    const c = newCompany();
    c.items = [load({ pay: 200 })];
    const r = settle(c, flight({ worst: { vs: 0.3, side: 0 } }), 'quarry');
    expect(r.grade).toBe('greaser');
    expect(amount(r, 'Greaser')).toBe(200 * GREASER_BONUS);
    expect(c.greasers).toBe(1);
  });

  it('tips a hurried load that made it, and not one that dawdled', () => {
    const quick = newCompany();
    quick.items = [load({ pay: 100, rush: 90, age: 80 })];
    expect(amount(settle(quick, flight(), 'quarry'), 'Tip')).toBe(40);
    const slow = newCompany();
    slow.items = [load({ pay: 100, rush: 90, age: 200 })];
    expect(amount(settle(slow, flight(), 'quarry'), 'Tip')).toBeUndefined();
  });

  it('charges for the wear, once', () => {
    const c = newCompany();
    c.wear = 37.4;
    c.items = [load()];
    expect(amount(settle(c, flight(), 'quarry'), 'Repairs')).toBe(-37);
    expect(c.wear).toBe(0);
  });

  it('builds a bonus over a run of loaded legs, up to a limit, and an empty leg leaves it alone', () => {
    expect(chainBonus(1)).toBe(0);
    expect(chainBonus(2)).toBeCloseTo(0.1);
    expect(chainBonus(99)).toBeCloseTo(0.1 * CHAIN_MAX);
    const c = newCompany();
    c.items = [load({ to: 'quarry' })];
    expect(settle(c, flight(), 'quarry').streak).toBe(1);
    c.items = [load({ to: 'airfield', pay: 100 })];
    const second = settle(c, flight(), 'airfield');
    expect(second.streak).toBe(2);
    expect(amount(second, 'Loaded run of 2')).toBe(10);
    // a positioning leg: nothing delivered, nothing lost
    const empty = settle(c, flight(), 'sands');
    expect(empty.delivered).toBe(0);
    expect(empty.streak).toBe(2);
    expect(empty.total).toBe(-18);
  });

  it('raises standing on the delivery that earns it, and says what that opened', () => {
    const c = newCompany();
    c.standingPts = 3;
    c.items = [load()];
    const r = settle(c, flight(), 'quarry');
    expect(standingOf(c)).toBe(2);
    expect(r.standing).toBe(2);
    expect(r.opened).toContain('Keld Sawmill');
    c.items = [load({ to: 'airfield' })];
    expect(settle(c, flight(), 'airfield').opened).toEqual([]);
  });

  it('clears the board for the next visit', () => {
    const c = newCompany();
    c.taken = [0, 2];
    settle(c, flight(), 'quarry');
    expect(c.taken).toEqual([]);
  });
});

describe('a wreck', () => {
  it('loses the freight and pays for it, the recovery and the rebuild, and ends the run', () => {
    const c = newCompany();
    c.streak = 3;
    c.wear = 20;
    c.items = [load({ pay: 100 }), load({ pay: 61 })];
    const b = wreck(c, 'trees');
    expect(b.lines.map((l) => l.amount)).toEqual([-100 * LOSS, -Math.round(61 * LOSS), -RECOVERY, -REBUILD]);
    expect(b.total).toBe(-50 - 31 - RECOVERY - REBUILD);
    expect(c.cash).toBe(START_CASH + b.total);
    expect(c.items).toEqual([]);
    expect(c.streak).toBe(0);
    expect(c.wear).toBe(0);
    expect(c.wrecks).toBe(1);
    expect(c.at).toBe('airfield');
    expect(c.legs).toBe(1);
    expect(b.lines[2].note).toBe('Trucked back to Varrow Airfield');
  });

  it('can put the outfit in debt, and it can still fly', () => {
    const c = newCompany();
    wreck(c, 'hard');
    expect(c.cash).toBeLessThan(0);
  });
});

describe('a tow', () => {
  it('costs its fee and keeps the freight and the run', () => {
    const c = newCompany();
    c.streak = 2;
    c.items = [load()];
    expect(tow(c)).toBe(TOW);
    expect(c.cash).toBe(START_CASH - TOW);
    expect(c.items).toHaveLength(1);
    expect(c.streak).toBe(2);
  });
});
