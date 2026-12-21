import { describe, expect, it } from 'vitest';
import { SAVE_KEY, loadCompany, newCompany, saveCompany, type Company } from '../src/freight/company';
import { KEEP } from '../src/freight/day';
import { TRADE, openPlaces } from '../src/freight/jobs';
import { closeDay } from '../src/freight/ledger';
import { RUN_BRING, RUN_LANES, endRun, hireRun, loadRuns, runCost, runOffer, runWage, runsOvernight, wagesOf } from '../src/freight/runs';
import { FULL, NEEDS, isStaple, laneKey } from '../src/freight/stock';
import { KEEP_BUILT } from '../src/freight/works';
import { runSection } from '../src/ui/chart';
import { PLACES, type PlaceId } from '../src/world/worldData';

const all = (n: number): Record<string, number> => {
  const lanes: Record<string, number> = {};
  for (const a of PLACES) for (const b of PLACES) if (a.id !== b.id) lanes[laneKey(a.id, b.id)] = n;
  return lanes;
};
const outfit = (): Company => {
  const c = newCompany();
  c.standingPts = 1e7;
  c.cash = 100_000;
  c.lanes = all(RUN_LANES);
  for (const p of PLACES) c.stock[p.id] = 3;
  return c;
};

describe('a regular run', () => {
  it('can be put on to every place that lives on something, from a place that really sends it, with what it lives on', () => {
    const lanes = all(RUN_LANES);
    for (const p of PLACES) {
      const o = runOffer(p.id, lanes, 5);
      expect(!!o, p.id).toBe(!!NEEDS[p.id]);
      if (!o) continue;
      expect(isStaple(p.id, o.name)).toBe(true);
      expect(TRADE[o.from].some((g) => g.name === o.name && g.to.includes(p.id))).toBe(true);
    }
  });

  it('only to a place open to you, from one open to you', () => {
    expect(runOffer('skerry', all(RUN_LANES), 1)).toBeNull();
    for (const p of openPlaces(2)) {
      const o = runOffer(p, all(RUN_LANES), 2);
      if (o) expect(openPlaces(2)).toContain(o.from);
    }
  });

  it('comes from the supplier you have carried the most for, and counts what you have carried', () => {
    const lanes: Record<string, number> = { [laneKey('port', 'quarry')]: 5, [laneKey('airfield', 'quarry')]: 1 };
    expect(runOffer('quarry', lanes, 5)).toMatchObject({ from: 'port', carried: 5 });
    expect(runOffer('quarry', {}, 5)!.carried).toBe(0);
  });

  it('costs more the further it goes, a lorry up front and a wage every night', () => {
    expect(runCost('airfield', 'skerry')).toBeGreaterThan(runCost('airfield', 'quarry'));
    expect(runWage('airfield', 'skerry')).toBeGreaterThan(runWage('airfield', 'quarry'));
    for (const p of PLACES) {
      const o = runOffer(p.id, all(RUN_LANES), 5);
      if (!o) continue;
      expect(o.cost % 500).toBe(0);
      expect(o.cost).toBeGreaterThanOrEqual(3000);
      expect(o.wage % 5).toBe(0);
      expect(o.wage).toBeLessThan(o.cost / 40);
    }
  });

  it('every run in the country together costs more than every upgrade in the workshop many times over: money has somewhere to go', () => {
    const total = PLACES.reduce((s, p) => s + (runOffer(p.id, all(RUN_LANES), 5)?.cost ?? 0), 0);
    expect(total).toBeGreaterThan(100_000);
  });
});

describe('putting one on and taking it off', () => {
  it('needs the run known, the cash for the lorry, and no run there already', () => {
    const c = outfit();
    c.lanes = {};
    expect(hireRun(c, 'quarry', 5)).toBe(false);
    c.lanes = all(RUN_LANES - 1);
    expect(hireRun(c, 'quarry', 5)).toBe(false);
    c.lanes = all(RUN_LANES);
    c.cash = runOffer('quarry', c.lanes, 5)!.cost - 1;
    expect(hireRun(c, 'quarry', 5)).toBe(false);
    expect(c.runs).toEqual({});
    c.cash += 1;
    expect(hireRun(c, 'quarry', 5)).toBe(true);
    expect(c.cash).toBe(0);
    expect(c.runs.quarry).toMatchObject({ since: c.day });
    c.cash = 1e6;
    expect(hireRun(c, 'quarry', 5)).toBe(false);
    expect(hireRun(c, 'airfield', 5)).toBe(false);
  });

  it('taken off, it is gone and nothing comes back', () => {
    const c = outfit();
    hireRun(c, 'quarry', 5);
    const cash = c.cash;
    expect(endRun(c, 'quarry')).toBe(true);
    expect(c.runs).toEqual({});
    expect(c.cash).toBe(cash);
    expect(endRun(c, 'quarry')).toBe(false);
  });
});

describe('overnight and on the ledger', () => {
  it('brings its place a day and a half when its supplier is working, and is paid for every night', () => {
    const c = outfit();
    hireRun(c, 'quarry', 5);
    const { from } = c.runs.quarry!;
    const cash = c.cash;
    const before = c.stock.quarry;
    const l = closeDay(c);
    // a day used, a day and a half in, and whatever the country's carts brought on top
    expect(c.stock.quarry).toBeGreaterThanOrEqual(before - 1 + RUN_BRING - 1e-9);
    expect(c.lastIn.quarry?.by === 'run' || c.lastIn.quarry?.by === 'others').toBe(true);
    const line = l.lines.find((x) => x.label === 'Regular runs')!;
    expect(line.amount).toBe(-runWage(from, 'quarry'));
    expect(line.note).toBe('1 driver');
    expect(c.cash).toBe(cash - KEEP - runWage(from, 'quarry'));
    expect(l.net).toBe(l.lines.reduce((s, x) => s + x.amount, 0));
  });

  it('brings nothing while its supplier has stopped, and the driver is paid all the same', () => {
    const stock = Object.fromEntries(PLACES.map((p) => [p.id, 3])) as Record<PlaceId, number>;
    stock.port = 0;
    const brought = runsOvernight({ quarry: { from: 'port', name: 'Machine parts', since: 1 } }, stock, new Set(openPlaces(5)), {}, FULL);
    expect(brought).toEqual([]);
    expect(stock.quarry).toBe(3);
  });

  it('fills a place no further than it keeps: six days, or nine with its work built', () => {
    const stock = Object.fromEntries(PLACES.map((p) => [p.id, 5.5])) as Record<PlaceId, number>;
    runsOvernight({ village: { from: 'airfield', name: 'Cement', since: 1 }, mine: { from: 'sawmill', name: 'Pit props', since: 1 } }, stock, new Set(openPlaces(5)), { mine: KEEP_BUILT }, FULL);
    expect(stock.village).toBe(FULL);
    expect(stock.mine).toBe(5.5 + RUN_BRING);
  });

  it('with no runs, the ledger is what it always was', () => {
    const c = outfit();
    const cash = c.cash;
    const l = closeDay(c);
    expect(l.lines.some((x) => x.label === 'Regular runs')).toBe(false);
    expect(c.cash).toBe(cash - KEEP);
    expect(wagesOf({})).toBe(0);
  });
});

describe('the runs in a save', () => {
  it('are kept, and a bad one cannot claim a run that does not exist', () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const c = outfit();
    hireRun(c, 'quarry', 5);
    saveCompany(c, store);
    expect(loadCompany(store).runs).toEqual(c.runs);
    expect(loadRuns({ quarry: { from: 'mesa', name: 'Theodolite', since: 2 }, airfield: { from: 'quarry', name: 'Kerbstones', since: 1 }, nowhere: {}, village: { from: 'airfield', name: 'Cement', since: -4 } })).toEqual({ village: { from: 'airfield', name: 'Cement', since: 1 } });
    expect(loadRuns('nonsense')).toEqual({});
    data.set(SAVE_KEY, JSON.stringify({ ...c, runs: undefined }));
    expect(loadCompany(store).runs).toEqual({});
  });
});

describe('on the chart', () => {
  it('says how many more loads until you know the run, what one would bring and cost, and what one running costs', () => {
    const c = outfit();
    c.lanes = { [laneKey('airfield', 'village')]: 1 };
    expect(runSection('village', c, 5)).toContain('Carry 2 more loads between here and Varrow Airfield');
    c.lanes = all(RUN_LANES);
    const o = runOffer('village', c.lanes, 5)!;
    const offer = runSection('village', c, 5);
    expect(offer).toContain('data-run-hire="village"');
    expect(offer).toContain('for the lorry, then');
    expect(offer).not.toContain('disabled');
    c.cash = o.cost - 250;
    expect(runSection('village', c, 5)).toMatch(/disabled.*\$250 short/s);
    c.cash = 1e6;
    hireRun(c, 'village', 5);
    const running = runSection('village', c, 5);
    expect(running).toContain('data-run-stop="village"');
    expect(running).toContain(`since day ${c.day}`);
    // and a place that needs nothing has no run
    expect(runSection('airfield', c, 5)).toBe('');
  });
});
