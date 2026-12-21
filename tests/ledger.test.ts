import { describe, expect, it } from 'vitest';
import type { Item } from '../src/freight/cargo';
import { START_CASH, newCompany, noTally, standingOf } from '../src/freight/company';
import { DAWN, KEEP } from '../src/freight/day';
import { CHAIN_MAX, FUEL, GRADE, closeDay, GRADE_ROAD, GRADE_WATER, GREASER_BONUS, LOSS, REBUILD, RECOVERY, RIGHTING, ROAD_FUEL, SALVAGE, TOW, WATER_FUEL, WRECK_WORDS, beachGradeOf, chainBonus, gradeOf, gradeWords, loseLoad, settle, settleRoad, settleWater, stopGradeOf, tow, worth, wreck, type FlightLog } from '../src/freight/ledger';

let id = 1;
const load = (over: Partial<Item> = {}): Item => ({ id: id++, name: 'Crate', trait: 'rigid', mass: 100, to: 'quarry', from: 'airfield', pay: 100, rush: 0, age: 60, cell: id % 6, strapped: true, condition: 1, slide: 0, slideV: 0, sway: 0, swayV: 0, slosh: 0, sloshV: 0, stress: 0, ...over });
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

describe('a delivery by road', () => {
  it('grades the stop by the hardest braking on the way into it, in a driver\'s words', () => {
    expect(stopGradeOf(1.5)).toBe('greaser');
    expect(stopGradeOf(3)).toBe('smooth');
    expect(stopGradeOf(4.5)).toBe('firm');
    expect(stopGradeOf(7)).toBe('hard');
    expect(gradeWords('truck', 'greaser')).toBe(GRADE_ROAD.greaser);
    expect(gradeWords('heron', 'greaser')).toBe(GRADE.greaser);
    expect(GRADE_ROAD.greaser.stamp).not.toBe(GRADE.greaser.stamp);
  });

  it('pays the same freight the same money, burns less fuel a second, and says how it came', () => {
    const c = newCompany();
    c.vehicle = 'truck';
    c.items = [load({ pay: 100, to: 'village' }), load({ pay: 300, to: 'quarry' })];
    const r = settleRoad(c, { driveTime: 100, stop: 3 }, 'village');
    expect(r.vehicle).toBe('truck');
    expect(r.place).toBe('village');
    expect(r.grade).toBe('smooth');
    expect(r.delivered).toBe(1);
    expect(amount(r, 'Fuel')).toBe(-Math.round(100 * ROAD_FUEL));
    expect(ROAD_FUEL).toBeLessThan(FUEL);
    expect(r.total).toBe(100 - 12);
    expect(c.at).toBe('village');
    expect(c.visits.village).toBe(1);
    expect(c.items.map((i) => i.to)).toEqual(['quarry']);
  });

  it('adds a bonus for a stop nobody felt, and records it only after a real drive', () => {
    const c = newCompany();
    c.items = [load({ pay: 200, to: 'village' })];
    const r = settleRoad(c, { driveTime: 90, stop: 1.2 }, 'village');
    expect(amount(r, 'Eased in')).toBe(200 * GREASER_BONUS);
    expect(c.greasers).toBe(1);
    // rolling across the yard is not a drive
    c.items = [load({ pay: 200, to: 'airfield' })];
    settleRoad(c, { driveTime: 8, stop: 0.5 }, 'airfield');
    expect(c.greasers).toBe(1);
  });

  it('charges for what fell off on the way, once, on the next piece of paper', () => {
    const c = newCompany();
    c.items = [load({ pay: 100, to: 'village' })];
    loseLoad(c, { name: 'Roofing iron', pay: 181 });
    expect(c.losses).toEqual([{ label: 'Roofing iron', amount: -Math.round(181 * LOSS) }]);
    const r = settleRoad(c, { driveTime: 50, stop: 3 }, 'village');
    expect(r.lines.find((l) => l.label === 'Roofing iron')).toMatchObject({ note: 'Lost on the road', amount: -91 });
    expect(r.total).toBe(100 - 91 - 6);
    expect(c.losses).toEqual([]);
    // what fell off was never handed over: it earns no standing
    expect(c.standingPts).toBe(1);
  });

  it('an arrival with nothing for here still pays for the fuel and the wear', () => {
    const c = newCompany();
    c.wear = 12;
    c.items = [load({ to: 'quarry' })];
    const r = settleRoad(c, { driveTime: 100, stop: null }, 'village');
    expect(r.delivered).toBe(0);
    expect(r.grade).toBeNull();
    expect(r.total).toBe(-12 - 12);
    expect(c.items).toHaveLength(1);
  });
});

describe('a delivery by water', () => {
  it('grades the beaching by how fast she touched and how far short of dry sand she stopped, in a boatman\'s words', () => {
    expect(beachGradeOf(4.5, 0)).toBe('greaser');
    expect(beachGradeOf(6, 0)).toBe('smooth');
    expect(beachGradeOf(7.5, 0)).toBe('firm');
    expect(beachGradeOf(9, 0)).toBe('hard');
    // too gently is no better: the freight is carried through the water
    expect(beachGradeOf(2, 4)).toBe('smooth');
    expect(beachGradeOf(1.5, 7)).toBe('firm');
    expect(beachGradeOf(1, 12)).toBe('hard');
    expect(gradeWords('scow', 'greaser')).toBe(GRADE_WATER.greaser);
    expect(new Set([GRADE.greaser.stamp, GRADE_ROAD.greaser.stamp, GRADE_WATER.greaser.stamp]).size).toBe(3);
  });

  it('pays the same freight the same money, burns the least fuel a second, and says how it came', () => {
    const c = newCompany();
    c.vehicle = 'scow';
    c.items = [load({ pay: 100, to: 'sands' }), load({ pay: 300, to: 'lowmoor' })];
    const r = settleWater(c, { runTime: 120, touch: 5.5, short: 0 }, 'sands');
    expect(r.vehicle).toBe('scow');
    expect(r.place).toBe('sands');
    expect(r.grade).toBe('smooth');
    expect(r.delivered).toBe(1);
    expect(amount(r, 'Fuel')).toBe(-Math.round(120 * WATER_FUEL));
    expect(WATER_FUEL).toBeLessThan(ROAD_FUEL);
    expect(r.total).toBe(100 - 12);
    expect(c.at).toBe('sands');
    expect(c.items.map((i) => i.to)).toEqual(['lowmoor']);
  });

  it('adds a bonus for a ramp put down on dry sand, and records it only after a real passage', () => {
    const c = newCompany();
    c.vehicle = 'scow';
    c.items = [load({ pay: 200, to: 'sands' })];
    const r = settleWater(c, { runTime: 120, touch: 4.2, short: 0.5 }, 'sands');
    expect(r.grade).toBe('greaser');
    expect(amount(r, 'Ramp dry')).toBe(200 * GREASER_BONUS);
    expect(c.greasers).toBe(1);
    c.items = [load({ pay: 200, to: 'sands' })];
    settleWater(c, { runTime: 5, touch: 4.2, short: 0.5 }, 'sands');
    expect(c.greasers).toBe(1);
  });

  it('charges for what went over the side, and has no grade for a boat that never left the beach', () => {
    const c = newCompany();
    c.vehicle = 'scow';
    loseLoad(c, { name: 'Fence wire', pay: 80 });
    const r = settleWater(c, { runTime: 90, touch: null, short: 0 }, 'inn');
    expect(r.grade).toBeNull();
    const line = r.lines.find((l) => l.label === 'Fence wire');
    expect(line).toMatchObject({ note: 'Lost over the side', amount: -Math.round(80 * LOSS) });
    expect(c.losses).toEqual([]);
  });
});

describe('a wreck', () => {
  it('on the water costs the freight, the raising and the repairs, and goes back to the beach she left', () => {
    const c = newCompany();
    c.at = 'sands';
    c.vehicle = 'scow';
    c.streak = 3;
    c.items = [load({ pay: 300 })];
    const b = wreck(c, 'holed', 'scow');
    expect(b.vehicle).toBe('scow');
    expect(b.lines.map((l) => [l.label, l.amount])).toEqual([['Crate', -150], ['Recovery', -RECOVERY], ['Repairs', -SALVAGE]]);
    expect(b.lines[1].note).toBe('Raised, towed to Varrow Sands');
    expect(SALVAGE).toBeGreaterThan(RIGHTING);
    expect(SALVAGE).toBeLessThan(REBUILD);
    expect(c.at).toBe('sands');
    expect(c.items).toEqual([]);
    expect(c.streak).toBe(0);
    for (const why of ['holed', 'capsized', 'swamped', 'bridge'] as const) expect(WRECK_WORDS[why].length).toBeGreaterThan(8);
  });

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

  it('on the road costs the freight, the winch and the repairs, less than an aeroplane, and goes back to the yard it left', () => {
    const c = newCompany();
    c.at = 'quarry';
    c.vehicle = 'truck';
    c.streak = 2;
    c.items = [load({ pay: 300 })];
    loseLoad(c, { name: 'Empty drums', pay: 95 });
    const b = wreck(c, 'rolled', 'truck');
    expect(b.vehicle).toBe('truck');
    expect(b.lines.map((l) => [l.label, l.amount])).toEqual([['Crate', -150], ['Empty drums', -48], ['Recovery', -RECOVERY], ['Repairs', -RIGHTING]]);
    expect(b.lines[2].note).toBe('Winched out, towed to Harrow Quarry');
    expect(RIGHTING).toBeLessThan(REBUILD);
    expect(c.at).toBe('quarry');
    expect(c.items).toEqual([]);
    expect(c.losses).toEqual([]);
    expect(c.streak).toBe(0);
    expect(c.vehicle).toBe('truck');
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

describe('the ledger at dusk', () => {
  it('keeps a tally of the day as the paperwork is written', () => {
    const c = newCompany();
    c.items = [load({ pay: 200 }), load({ pay: 80, condition: 0.5 })];
    loseLoad(c, { name: 'Timber', pay: 60 });
    c.wear = 12;
    const r = settle(c, flight({ worst: { vs: 0.3, side: 0 } }), 'quarry');
    const fuel = Math.round(60 * FUEL);
    expect(c.today).toEqual({ legs: 1, loads: 2, freight: 200 + 40 + 240 * GREASER_BONUS, fuel, repairs: 12, lost: 60 * LOSS, wrecks: 0, back: [], done: [] });
    // the tally is the receipt, sorted by kind
    expect(c.today.freight - c.today.fuel - c.today.repairs - c.today.lost).toBe(r.total);
  });

  it('counts a wreck as a leg, its lost freight, and what it cost to put right', () => {
    const c = newCompany();
    c.items = [load({ pay: 100 })];
    const bill = wreck(c, 'trees');
    expect(c.today).toEqual({ ...noTally(), legs: 1, lost: 100 * LOSS, wrecks: RECOVERY + REBUILD });
    expect(-c.today.lost - c.today.wrecks).toBe(bill.total);
    tow(c);
    expect(c.today.wrecks).toBe(RECOVERY + REBUILD + TOW);
    expect(c.today.legs).toBe(2);
  });

  it('adds the day up, charges its keep, and turns to the next dawn', () => {
    const c = newCompany();
    c.clock = 17 * 60;
    c.items = [load({ pay: 300 })];
    settle(c, flight(), 'quarry');
    c.taken = [0, 2];
    const cash = c.cash;
    const visits = { ...c.visits };
    const l = closeDay(c);
    const fuel = Math.round(60 * FUEL);
    expect(l.lines).toEqual([
      { label: 'Freight', note: '1 load, 1 leg', amount: 300 },
      { label: 'Fuel', amount: -fuel },
      { label: 'Yard and wages', note: 'Every day', amount: -KEEP },
    ]);
    expect(l).toMatchObject({ day: 1, legs: 1, loads: 1, net: 300 - fuel - KEEP });
    // only the keep is new money out: the rest was paid on its own paper
    expect(c.cash).toBe(cash - KEEP);
    expect(c.day).toBe(2);
    expect(c.clock).toBe(DAWN);
    expect(c.today).toEqual(noTally());
    // every board in the valley is fresh by morning
    for (const [id, n] of Object.entries(visits)) expect(c.visits[id as keyof typeof visits]).toBe(n + 1);
    expect(c.taken).toEqual([]);
    expect(c.at).toBe('quarry');
  });

  it('names every kind of cost that was paid, and only those', () => {
    const c = newCompany();
    c.items = [load({ pay: 100 })];
    wreck(c, 'trees');
    c.items = [load({ pay: 200 })];
    c.wear = 20;
    settle(c, flight(), 'quarry');
    const l = closeDay(c);
    expect(l.lines.map((x) => x.label)).toEqual(['Freight', 'Fuel', 'Repairs', 'Freight lost', 'Wrecks and tows', 'Yard and wages']);
    expect(l.net).toBe(l.lines.reduce((a, x) => a + x.amount, 0));
    expect(l.net).toBeLessThan(0);
    expect(l.best).toBe(false);
  });

  it('still charges the keep on a day nothing moved', () => {
    const c = newCompany();
    const l = closeDay(c);
    expect(l.lines).toEqual([
      { label: 'Freight', note: 'Nothing carried', amount: 0 },
      { label: 'Yard and wages', note: 'Every day', amount: -KEEP },
    ]);
    expect(l.net).toBe(-KEEP);
    expect(c.cash).toBe(START_CASH - KEEP);
  });

  it('remembers the best day, and says so when one beats it', () => {
    const c = newCompany();
    const earn = (pay: number): ReturnType<typeof closeDay> => {
      c.items = [load({ pay })];
      settle(c, flight(), 'quarry');
      return closeDay(c);
    };
    // a first day has nothing to beat
    const first = earn(300);
    expect(first.best).toBe(false);
    expect(c.bestDay).toBe(first.net);
    expect(earn(200).best).toBe(false);
    expect(c.bestDay).toBe(first.net);
    const third = earn(500);
    expect(third.best).toBe(true);
    expect(c.bestDay).toBe(third.net);
  });
});
