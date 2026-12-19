import { describe, expect, it } from 'vitest';
import { BOARD, TRADE, distance, makeItem, offersAt, openStrips, payFor, rushTime, rushTip } from '../src/freight/jobs';
import { STRIPS, STRIP_BY_ID, type StripId } from '../src/world/worldData';

describe('pay', () => {
  const crate = { mass: 100, trait: 'rigid' } as const;

  it('is more for further, heavier and touchier freight, and for harder strips', () => {
    expect(payFor(crate, 'airfield', 'quarry')).toBeGreaterThan(payFor(crate, 'airfield', 'sands') * 0.9);
    expect(payFor({ mass: 250, trait: 'rigid' }, 'airfield', 'quarry')).toBeGreaterThan(payFor(crate, 'airfield', 'quarry') * 1.5);
    expect(payFor({ mass: 100, trait: 'fragile' }, 'airfield', 'quarry')).toBeGreaterThan(payFor(crate, 'airfield', 'quarry') * 1.3);
    expect(payFor(crate, 'airfield', 'kell')).toBeGreaterThan(payFor(crate, 'airfield', 'sawmill'));
    expect(distance('airfield', 'quarry')).toBeGreaterThan(distance('airfield', 'sands'));
  });

  it('comes in fives', () => {
    for (const from of STRIPS) for (const goods of TRADE[from.id]) for (const to of goods.to) expect(payFor(goods, from.id, to) % 5).toBe(0);
  });

  it('tips a hurried load in full on time, less late, and nothing very late', () => {
    const rush = rushTime('sands', 'airfield');
    expect(rush).toBeGreaterThan(60);
    expect(rushTip(100, rush, rush - 1)).toBe(40);
    expect(rushTip(100, rush, rush * 1.3)).toBe(20);
    expect(rushTip(100, rush, rush * 1.7)).toBe(0);
    expect(rushTip(100, 0, 5)).toBe(0);
  });
});

describe('the trade', () => {
  it('only sends freight to other places that exist', () => {
    for (const s of STRIPS)
      for (const goods of TRADE[s.id]) {
        expect(goods.to.length, goods.name).toBeGreaterThan(0);
        for (const to of goods.to) {
          expect(STRIP_BY_ID[to], goods.name).toBeDefined();
          expect(to, goods.name).not.toBe(s.id);
        }
      }
  });

  it('never offers a single load heavier than the hold is rated for', () => {
    for (const s of STRIPS) for (const goods of TRADE[s.id]) expect(goods.mass, goods.name).toBeLessThanOrEqual(400);
  });

  it('gives every place something a newcomer may carry', () => {
    for (const s of STRIPS) expect(TRADE[s.id].some((g) => g.standing === 1), s.id).toBe(true);
  });
});

describe('the board', () => {
  it('starts with an easy one: two loads for the quarry and one for the sands', () => {
    const first = offersAt('airfield', 0, 1);
    expect(first.map((i) => [i.name, i.to])).toEqual([['Mail sacks', 'quarry'], ['Drill bits', 'quarry'], ['Groceries', 'sands']]);
    expect(first.every((i) => i.trait === 'rigid')).toBe(true);
  });

  it('shows the same loads on the same visit, and different ones on the next', () => {
    const sig = (visit: number): string => offersAt('airfield', visit, 3).map((i) => `${i.name}>${i.to}`).join('|');
    expect(sig(4)).toBe(sig(4));
    expect(new Set([1, 2, 3, 4, 5, 6].map(sig)).size).toBeGreaterThan(3);
  });

  it('only offers what this standing is trusted with, to strips it may use', () => {
    for (let visit = 1; visit < 30; visit++) {
      for (const standing of [1, 2, 3]) {
        const open = new Set(openStrips(standing));
        for (const from of open) {
          const offers = offersAt(from, visit, standing);
          expect(offers.length, `${from} ${visit}`).toBeGreaterThan(0);
          expect(offers.length).toBeLessThanOrEqual(BOARD);
          for (const it of offers) {
            expect(open.has(it.to as StripId), `${it.name} to ${it.to}`).toBe(true);
            expect(TRADE[from].find((g) => g.name === it.name)!.standing).toBeLessThanOrEqual(standing);
            expect(it.pay).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('always has something for home at an outstation', () => {
    for (let visit = 0; visit < 30; visit++) for (const from of ['quarry', 'sands'] as const) expect(offersAt(from, visit, 1).some((i) => i.to === 'airfield'), `${from} ${visit}`).toBe(true);
  });

  it('opens the harder strips with standing', () => {
    expect(openStrips(1)).toEqual(['airfield', 'quarry', 'sands']);
    expect(openStrips(2)).toContain('sawmill');
    expect(openStrips(2)).not.toContain('kell');
    expect(openStrips(3)).toContain('kell');
  });

  it('makes loads with their own ids, whole and unstowed', () => {
    const a = makeItem(TRADE.sands[0], 'sands', 'airfield');
    const b = makeItem(TRADE.sands[0], 'sands', 'airfield');
    expect(a.id).not.toBe(b.id);
    expect(a.condition).toBe(1);
    expect(a.cell).toBe(-1);
    expect(a.rush).toBe(rushTime('sands', 'airfield'));
  });
});
