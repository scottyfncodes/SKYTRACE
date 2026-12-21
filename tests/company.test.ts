import { describe, expect, it } from 'vitest';
import type { Item } from '../src/freight/cargo';
import { SAVE_KEY, STANDING, START_CASH, UPGRADES, boatTuneOf, buy, canSwitch, holdOf, loadCompany, newCompany, nextUpgrade, opensAt, pickUp, saveCompany, setDown, shedAt, standingOf, standingTitle, switchVehicle, toNextStanding, truckTuneOf, tuneOf } from '../src/freight/company';
import { serves } from '../src/freight/jobs';
import { makeItem, TRADE } from '../src/freight/jobs';
import { STOCK } from '../src/vehicle/plane';
import { STOCK as STOCK_TRUCK } from '../src/vehicle/truck';

const crate = (to: 'quarry' | 'sands' | 'village' = 'quarry'): Item => makeItem(TRADE.airfield[0], 'airfield', to);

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
    expect(c.vehicle).toBe('heron');
    expect(tuneOf(c)).toEqual(STOCK);
    expect(holdOf(c)).toEqual({ rows: 3, cols: 2, rated: 400, straps: 1 });
    // and a stock flatbed in the yard: an open bed, two abreast and four deep, with three straps
    expect(truckTuneOf(c)).toEqual(STOCK_TRUCK);
    expect(holdOf(c, 'truck')).toEqual({ rows: 4, cols: 2, rated: 2400, straps: 3, open: true, sides: false, grip: 3.2 });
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

  it('opens the sawmill and the mine and the near country, then the shoulder and the far country, and the touchier freight', () => {
    expect(opensAt(2)).toEqual(['Keld Sawmill', 'Ashby Field', 'Port Varrow', 'Blackwater Mine', 'Lowmoor Farm', 'Force Foot', 'Fragile and heavy freight']);
    expect(opensAt(3)).toEqual(['Kell Shoulder', 'Tarn Dam', 'Redwater', 'Birk Camp', 'Livestock']);
    expect(opensAt(4)).toEqual(['Table Mesa', 'Skerry Light']);
    expect(opensAt(5)).toEqual(['High Corrie']);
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
    c.upgrades = { ...c.upgrades, engine: 2, gear: 2 };
    const t = tuneOf(c);
    expect(t.thrust).toBeGreaterThan(1.2);
    expect(t.soft).toBeLessThan(0.5);
    expect(t.gear).toBeGreaterThan(1.3);
  });

  it('makes a real difference to the flatbed', () => {
    const c = newCompany();
    c.upgrades = { ...c.upgrades, motor: 2, running: 2, bed: 2 };
    const t = truckTuneOf(c);
    expect(t.power).toBeGreaterThan(1.3);
    expect(t.grip).toBeGreaterThan(1.1);
    expect(t.brake).toBeGreaterThan(1.3);
    expect(holdOf(c, 'truck')).toMatchObject({ straps: 8, sides: true });
    // mud tyres come before air brakes
    c.upgrades.running = 1;
    expect(truckTuneOf(c)).toMatchObject({ grip: t.grip, brake: 1 });
  });

  it('keeps each vehicle its own tracks', () => {
    expect(UPGRADES.filter((u) => u.on === 'heron').map((u) => u.id)).toEqual(['engine', 'gear', 'hold']);
    expect(UPGRADES.filter((u) => u.on === 'truck').map((u) => u.id)).toEqual(['motor', 'running', 'bed']);
  });

  it('prices every step above the one before', () => {
    for (const u of UPGRADES) for (let i = 1; i < u.levels.length; i++) expect(u.levels[i].cost).toBeGreaterThan(u.levels[i - 1].cost);
  });
});

describe('three vehicles', () => {
  it('can be changed over only where more than one of them gets in, and only for one that does', () => {
    const c = newCompany();
    expect(canSwitch(c)).toBe(true);
    for (const at of ['kell', 'village', 'mine', 'lowmoor', 'birk'] as const) {
      c.at = at;
      c.vehicle = at === 'kell' ? 'heron' : at === 'lowmoor' || at === 'birk' ? 'scow' : 'truck';
      expect(canSwitch(c), at).toBe(false);
      for (const to of ['heron', 'truck', 'scow'] as const) expect(switchVehicle(c, to)).toBe(0);
      expect(serves(c.vehicle, at)).toBe(true);
    }
    // the sands has a strip and a beach and no road: the truck is not coming
    c.at = 'sands';
    c.vehicle = 'heron';
    expect(canSwitch(c)).toBe(true);
    switchVehicle(c, 'truck');
    expect(c.vehicle).toBe('heron');
    switchVehicle(c, 'scow');
    expect(c.vehicle).toBe('scow');
  });

  it('gives the scow a deck three abreast and three deep, open at the sides until the bulwarks go on, and shut aft', () => {
    const c = newCompany();
    const deck = holdOf(c, 'scow');
    expect([deck.rows, deck.cols, deck.rated, deck.straps]).toEqual([3, 3, 3600, 3]);
    expect([deck.open, deck.sides, deck.closedAft]).toEqual([true, false, true]);
    c.upgrades.deck = 2;
    expect(holdOf(c, 'scow').sides).toBe(true);
    expect(holdOf(c, 'scow').straps).toBe(9);
    c.upgrades.screw = 2;
    c.upgrades.hull = 1;
    expect(boatTuneOf(c).thrust).toBeGreaterThan(1.3);
    expect(boatTuneOf(c).hull).toBeGreaterThan(1.2);
  });

  it('moves the freight across, and ties down what the other has straps for', () => {
    const c = newCompany();
    const hold = holdOf(c);
    for (let i = 0; i < 4; i++) c.items.push({ ...crate(), cell: i, strapped: i === 0 });
    expect(hold.straps).toBe(1);
    expect(switchVehicle(c, 'truck')).toBe(0);
    expect(c.vehicle).toBe('truck');
    expect(c.items).toHaveLength(4);
    expect(new Set(c.items.map((i) => i.cell)).size).toBe(4);
    expect(c.items.filter((i) => i.strapped)).toHaveLength(3);
    expect(shedAt(c)).toEqual([]);
  });

  it('leaves in the shed what the aeroplane has no room for, to come back for', () => {
    const c = newCompany();
    c.vehicle = 'truck';
    for (let i = 0; i < 8; i++) c.items.push({ ...crate(), cell: i });
    expect(switchVehicle(c, 'heron')).toBe(2);
    expect(c.vehicle).toBe('heron');
    expect(c.items).toHaveLength(6);
    expect(shedAt(c)).toHaveLength(2);
    expect(shedAt(c).every((i) => i.cell === -1 && !i.strapped)).toBe(true);
    // the shed is the airfield's: nothing waits at the quarry
    c.at = 'quarry';
    expect(shedAt(c)).toEqual([]);
  });

  it('sets a load down and picks it up again, room permitting', () => {
    const c = newCompany();
    const a = { ...crate('village'), cell: 2 };
    c.items = [a];
    expect(setDown(c, a.id)).toBe(true);
    expect(setDown(c, a.id)).toBe(false);
    expect(c.items).toEqual([]);
    expect(shedAt(c)).toEqual([a]);
    for (let i = 0; i < 6; i++) c.items.push({ ...crate(), cell: i });
    expect(pickUp(c, a.id)).toBe(false);
    expect(shedAt(c)).toHaveLength(1);
    c.items.pop();
    expect(pickUp(c, a.id)).toBe(true);
    expect(shedAt(c)).toEqual([]);
    expect(c.items).toContain(a);
    expect(a.cell).toBeGreaterThanOrEqual(0);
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
    c.day = 3;
    c.clock = 14 * 60 + 20;
    c.today = { legs: 2, loads: 3, freight: 410, fuel: 31, repairs: 6, lost: 0, wrecks: 120, back: ['redwater'], done: ['school'] };
    c.works = { school: { have: { 'Stone for the new school': 3 }, built: 2, times: 1 }, ship: { have: { 'Copper for the ship': 1 }, built: 1, times: 2 } };
    c.thriving = { port: 4, mine: 1 };
    c.bestDay = 655;
    c.streak = 2;
    c.told = ['first'];
    const it0: Item = { ...makeItem(TRADE.quarry[0], 'quarry', 'airfield'), cell: 2, strapped: true, condition: 0.8 };
    c.items = [it0];
    c.vehicle = 'truck';
    c.upgrades.bed = 1;
    c.shed = { quarry: [{ ...makeItem(TRADE.quarry[1], 'quarry', 'airfield') }] };
    c.losses = [{ label: 'Core samples', amount: -98 }];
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
    expect(c.upgrades).toEqual({ engine: 2, gear: 0, hold: 0, motor: 0, running: 0, bed: 0, screw: 0, hull: 0, deck: 0 });
    expect(c.at).toBe('airfield');
    expect(c.legs).toBe(3);
    expect(c.items.map((i) => i.name)).toEqual(['A']);
    expect(c.told).toEqual(['first']);
    // and new loads never take the id of one already aboard
    expect(makeItem(TRADE.quarry[0], 'quarry', 'airfield').id).toBeGreaterThan(41);
  });

  it('reads an outfit saved before there was a truck: it has the aeroplane, and what it had aboard', () => {
    const old = { cash: 640, standingPts: 5, upgrades: { engine: 1, gear: 0, hold: 1 }, at: 'quarry', visits: { airfield: 3, quarry: 2 }, legs: 6, items: [{ id: 9, name: 'Core samples', trait: 'rigid', mass: 200, to: 'airfield', from: 'quarry', pay: 195, rush: 0, age: 0, cell: 3, strapped: true, condition: 1, slide: 0, slideV: 0, slosh: 0, sloshV: 0, stress: 0 }] };
    const c = loadCompany(memory(JSON.stringify(old)));
    expect(c.vehicle).toBe('heron');
    expect(c.cash).toBe(640);
    expect(c.upgrades).toEqual({ engine: 1, gear: 0, hold: 1, motor: 0, running: 0, bed: 0, screw: 0, hull: 0, deck: 0 });
    expect(c.visits).toMatchObject({ airfield: 3, quarry: 2, village: 0, mine: 0 });
    expect(c.items).toHaveLength(1);
    expect(c.items[0]).toMatchObject({ name: 'Core samples', cell: 3, sway: 0, swayV: 0 });
    expect(c.shed).toEqual({});
    expect(c.losses).toEqual([]);
    // and it wakes on the first morning of the first day it has ever had
    expect(c).toMatchObject({ day: 1, clock: 6 * 60, today: { legs: 0, loads: 0, freight: 0, fuel: 0, repairs: 0, lost: 0, wrecks: 0 }, bestDay: 0 });
  });

  it('never parks a vehicle where it cannot be', () => {
    expect(loadCompany(memory(JSON.stringify({ at: 'mine', vehicle: 'heron' }))).vehicle).toBe('truck');
    expect(loadCompany(memory(JSON.stringify({ at: 'sands', vehicle: 'truck' }))).vehicle).toBe('heron');
    expect(loadCompany(memory(JSON.stringify({ at: 'quarry', vehicle: 'truck' }))).vehicle).toBe('truck');
  });

  it('keeps what waits in the sheds, and throws out what could never have been there', () => {
    const saved = { at: 'airfield', shed: { quarry: [{ id: 70, name: 'Dressed stone', mass: 1100, to: 'village', cell: 5, strapped: true }, { name: 'Ghost', mass: 5, to: 'nowhere' }], atlantis: [{ name: 'A', mass: 5, to: 'quarry' }], sands: 'fish' }, losses: [{ label: 'Eggs', amount: -40 }, { label: 7 }, null] };
    const c = loadCompany(memory(JSON.stringify(saved)));
    expect(Object.keys(c.shed)).toEqual(['quarry']);
    expect(c.shed.quarry).toHaveLength(1);
    expect(c.shed.quarry![0]).toMatchObject({ name: 'Dressed stone', cell: -1, strapped: false });
    expect(c.losses).toEqual([{ label: 'Eggs', amount: -40 }]);
    // and new loads never take the id of one waiting in a shed
    expect(makeItem(TRADE.quarry[0], 'quarry', 'airfield').id).toBeGreaterThan(70);
  });

  it('does not trust a day or a clock it cannot make sense of', () => {
    const c = loadCompany(memory(JSON.stringify({ day: -4, clock: 'noon', today: { legs: -2, freight: 'lots' }, bestDay: -50 })));
    expect(c).toMatchObject({ day: 1, clock: 6 * 60, bestDay: 0 });
    expect(c.today).toEqual({ legs: 0, loads: 0, freight: 0, fuel: 0, repairs: 0, lost: 0, wrecks: 0, back: [], done: [] });
    // a clock from before dawn is dawn; one past dusk stands, because a leg can end after dark
    expect(loadCompany(memory(JSON.stringify({ clock: 120 }))).clock).toBe(6 * 60);
    expect(loadCompany(memory(JSON.stringify({ clock: 19 * 60 + 10 }))).clock).toBe(19 * 60 + 10);
  });

  it('survives storage that will not store', () => {
    expect(() => saveCompany(newCompany(), { getItem: () => null, setItem: () => { throw new Error('full'); } })).not.toThrow();
    expect(loadCompany({ getItem: () => { throw new Error('denied'); }, setItem: () => {} })).toEqual(newCompany());
  });
});
