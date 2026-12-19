import { describe, expect, it } from 'vitest';
import type { Item } from '../src/freight/cargo';
import { SAVE_KEY, STANDING, START_CASH, UPGRADES, buy, holdOf, loadCompany, newCompany, nextUpgrade, opensAt, saveCompany, standingOf, standingTitle, toNextStanding, tuneOf } from '../src/freight/company';
import { makeItem, TRADE } from '../src/freight/jobs';
import { STOCK } from '../src/vehicle/plane';

function memory(initial?: string): { getItem(k: string): string | null; setItem(k: string, v: string): void; data: Map<string, string> } {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(SAVE_KEY, initial);
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('a new outfit', () => {
  it('starts at the airfield with a little cash, a stock aeroplane and one strap', () => {
    const c = newCompany();
    expect(c.cash).toBe(START_CASH);
    expect(c.at).toBe('airfield');
    expect(tuneOf(c)).toEqual(STOCK);
    expect(holdOf(c)).toEqual({ rows: 3, cols: 2, rated: 400, straps: 1 });
    expect(standingOf(c)).toBe(1);
    expect(standingTitle(1)).toBe('New in the valley');
  });
});

describe('standing', () => {
  it('rises with deliveries', () => {
    expect(standingOf({ standingPts: 3 })).toBe(1);
    expect(standingOf({ standingPts: 4 })).toBe(2);
    expect(standingOf({ standingPts: 10 })).toBe(3);
    expect(standingOf({ standingPts: 999 })).toBe(STANDING.length);
    expect(toNextStanding({ standingPts: 1 })).toBe(3);
    expect(toNextStanding({ standingPts: 999 })).toBe(0);
  });

  it('opens the sawmill, then the shoulder, and the touchier freight', () => {
    expect(opensAt(2)).toEqual(['Keld Sawmill', 'Fragile and heavy freight']);
    expect(opensAt(3)).toEqual(['Kell Shoulder', 'Livestock']);
    expect(opensAt(4)).toEqual([]);
  });
});

describe('the workshop', () => {
  it('fits what can be paid for, and takes the money', () => {
    const c = newCompany();
    expect(buy(c, 'engine')).toBe(false);
    c.cash = 1000;
    expect(nextUpgrade(c, 'hold')?.name).toBe('Second strap');
    expect(buy(c, 'hold')).toBe(true);
    expect(c.cash).toBe(750);
    expect(holdOf(c).straps).toBe(2);
    expect(buy(c, 'hold')).toBe(true);
    expect(holdOf(c).straps).toBe(4);
    expect(nextUpgrade(c, 'hold')).toBeNull();
    expect(buy(c, 'hold')).toBe(false);
    expect(c.cash).toBe(0);
  });

  it('makes a real difference to the aeroplane', () => {
    const c = newCompany();
    c.upgrades = { engine: 2, gear: 2, hold: 0 };
    const t = tuneOf(c);
    expect(t.thrust).toBeGreaterThan(1.2);
    expect(t.soft).toBeLessThan(0.5);
    expect(t.gear).toBeGreaterThan(1.3);
  });

  it('prices every step above the one before', () => {
    for (const u of UPGRADES) for (let i = 1; i < u.levels.length; i++) expect(u.levels[i].cost).toBeGreaterThan(u.levels[i - 1].cost);
  });
});

describe('the save', () => {
  it('comes back as it was left', () => {
    const c = newCompany();
    c.cash = 812;
    c.standingPts = 6;
    c.upgrades.gear = 1;
    c.at = 'quarry';
    c.visits.quarry = 3;
    c.taken = [1];
    c.legs = 9;
    c.streak = 2;
    c.told = ['first'];
    const it0: Item = { ...makeItem(TRADE.quarry[0], 'quarry', 'airfield'), cell: 2, strapped: true, condition: 0.8 };
    c.items = [it0];
    const s = memory();
    saveCompany(c, s);
    expect(loadCompany(s)).toEqual(c);
  });

  it('is a fresh outfit when there is nothing saved, or the save is rubbish', () => {
    expect(loadCompany(memory())).toEqual(newCompany());
    expect(loadCompany(memory('not json'))).toEqual(newCompany());
    expect(loadCompany(memory('null'))).toEqual(newCompany());
  });

  it('keeps only what is still valid', () => {
    const bad = { cash: 'lots', standingPts: -4, upgrades: { engine: 9, gear: -2 }, at: 'atlantis', legs: 2.6, items: [{ name: 'Ghost', to: 'nowhere', cell: 1, mass: 10 }, { name: 'A', to: 'quarry', cell: 1, mass: 10, id: 41 }, { name: 'B', to: 'quarry', cell: 1, mass: 10 }, { name: 'C', to: 'quarry', cell: 77, mass: 10 }], told: ['first', 7] };
    const c = loadCompany(memory(JSON.stringify(bad)));
    expect(c.cash).toBe(START_CASH);
    expect(c.standingPts).toBe(0);
    expect(c.upgrades).toEqual({ engine: 2, gear: 0, hold: 0 });
    expect(c.at).toBe('airfield');
    expect(c.legs).toBe(3);
    expect(c.items.map((i) => i.name)).toEqual(['A']);
    expect(c.told).toEqual(['first']);
    // and new loads never take the id of one already aboard
    expect(makeItem(TRADE.quarry[0], 'quarry', 'airfield').id).toBeGreaterThan(41);
  });

  it('survives storage that will not store', () => {
    expect(() => saveCompany(newCompany(), { getItem: () => null, setItem: () => { throw new Error('full'); } })).not.toThrow();
    expect(loadCompany({ getItem: () => { throw new Error('denied'); }, setItem: () => {} })).toEqual(newCompany());
  });
});
