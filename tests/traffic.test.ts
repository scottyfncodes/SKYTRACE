import { describe, expect, it } from 'vitest';
import { newCompany } from '../src/freight/company';
import { closeDay } from '../src/freight/ledger';
import { openPlaces } from '../src/freight/jobs';
import { RUN_LANES, crewsOf, hireRun, runKit, runLegs, runNewlyKnown, runWords } from '../src/freight/runs';
import { NEEDS, laneKey, sources } from '../src/freight/stock';
import { TRADE } from '../src/freight/jobs';
import { runSection } from '../src/ui/chart';
import { heightAt } from '../src/world/terrain';
import { DWELL, along, clearance, lanesOf, startOf, step, wayFor, type Going, type Lane } from '../src/world/traffic';
import { HOME, PLACES, PLACE_BY_ID, onStrip, type PlaceId } from '../src/world/worldData';

const ALL = PLACES.map((p) => p.id);
const stocked = (days = 4): Record<PlaceId, number> => Object.fromEntries(ALL.map((p) => [p, days])) as Record<PlaceId, number>;
const known = (): Record<string, number> => {
  const lanes: Record<string, number> = {};
  for (const a of ALL) for (const b of ALL) if (a !== b) lanes[laneKey(a, b)] = RUN_LANES;
  return lanes;
};
/** Every run there could be, and the country's own traffic with every place open and working. */
function everything(): Lane[] {
  const c = newCompany();
  c.cash = 1e7;
  c.lanes = known();
  c.stock = stocked();
  for (const p of ALL) hireRun(c, p, 5);
  return lanesOf(c.runs, c.stock, new Set(openPlaces(5)));
}

describe('who is on the move', () => {
  it('the country: one lorry or boat to every place open to you that lives on something, from a working supplier it really comes from, never the airfield', () => {
    const open = new Set(openPlaces(5));
    const lanes = lanesOf({}, stocked(), open).filter((l) => !l.ours);
    expect(new Set(lanes.map((l) => l.to)).size).toBe(lanes.length);
    for (const l of lanes) {
      expect(NEEDS[l.to]).toBeTruthy();
      expect(l.from).not.toBe(HOME);
      expect(l.kind).not.toBe('plane');
      expect(sources(l.to, TRADE).some((s) => s.from === l.from)).toBe(true);
    }
    // most of the country has some traffic
    expect(lanes.length).toBeGreaterThanOrEqual(12);
  });

  it('a place that has stopped sends nobody, and a place not yet open to you sees none of it', () => {
    const stock = stocked();
    stock.sawmill = 0;
    const lanes = lanesOf({}, stock, new Set(openPlaces(5)));
    expect(lanes.some((l) => l.from === 'sawmill')).toBe(false);
    const early = lanesOf({}, stocked(), new Set(openPlaces(1)));
    for (const l of early) expect(openPlaces(1)).toContain(l.to);
  });

  it('your runs: the way each really goes, running while its supplier works and waiting while it does not', () => {
    const lanes = everything().filter((l) => l.ours);
    for (const p of ALL.filter((p) => NEEDS[p])) expect(lanes.some((l) => l.key.startsWith(`run:${p}:`)), p).toBe(true);
    const c = newCompany();
    c.cash = 1e6;
    c.lanes = known();
    c.stock = stocked();
    hireRun(c, 'village', 5);
    c.stock.airfield = 4;
    expect(lanesOf(c.runs, c.stock, new Set(openPlaces(5))).find((l) => l.ours)).toMatchObject({ kind: 'lorry', from: 'airfield', to: 'village', running: true });
    hireRun(c, 'mine', 5);
    c.stock.sawmill = 0;
    expect(lanesOf(c.runs, c.stock, new Set(openPlaces(5))).find((l) => l.key.startsWith('run:mine'))).toMatchObject({ running: false });
  });
});

describe('the ways they go', () => {
  const lanes = everything();
  it('every one of them has a way', () => {
    for (const l of lanes) expect(wayFor(l.kind, l.from, l.to), l.key).not.toBeNull();
  });

  it('a lorry goes from one yard to the other by road', () => {
    for (const l of lanes.filter((l) => l.kind === 'lorry')) {
      const p = wayFor('lorry', l.from, l.to)!;
      const a = PLACE_BY_ID[l.from].yard!;
      const b = PLACE_BY_ID[l.to].yard!;
      expect(Math.hypot(p.x[0] - a.x, p.z[0] - a.z), l.key).toBeLessThan(30);
      expect(Math.hypot(p.x[p.x.length - 1] - b.x, p.z[p.z.length - 1] - b.z), l.key).toBeLessThan(30);
      for (let i = 1; i < p.x.length; i++) expect(Math.hypot(p.x[i] - p.x[i - 1], p.z[i] - p.z[i - 1])).toBeLessThan(20);
    }
  });

  it('a boat stays on the water from beach to beach', () => {
    for (const l of lanes.filter((l) => l.kind === 'boat')) {
      const p = wayFor('boat', l.from, l.to)!;
      for (let i = 0; i < p.x.length; i++) expect(heightAt(p.x[i], p.z[i]), `${l.key} at ${i}`).toBeLessThan(0);
      const a = PLACE_BY_ID[l.from].landing!;
      expect(Math.hypot(p.x[0] - a.x, p.z[0] - a.z)).toBeLessThan(8);
    }
  });

  it('an aeroplane leaves its shed, takes off and lands on the strips, and clears the ground between', () => {
    const planes = lanes.filter((l) => l.kind === 'plane');
    expect(planes.length).toBeGreaterThan(0);
    for (const l of planes) {
      const p = wayFor('plane', l.from, l.to)!;
      expect(clearance(p), l.key).toBeGreaterThanOrEqual(0);
      const up = p.air.indexOf(true) - 1;
      const down = p.air.lastIndexOf(true) + 1;
      expect(onStrip(PLACE_BY_ID[l.from].strip!, p.x[up], p.z[up]), l.key).toBe(true);
      expect(onStrip(PLACE_BY_ID[l.to].strip!, p.x[down], p.z[down]), l.key).toBe(true);
      // and on a one-way strip it lands uphill
      const B = PLACE_BY_ID[l.to].strip!;
      if (B.oneWay) expect(p.h[down + 1]).toBeGreaterThan(p.h[down]);
      expect(Math.max(...p.h) - heightAt(p.x[p.h.indexOf(Math.max(...p.h))], p.z[p.h.indexOf(Math.max(...p.h))])).toBeGreaterThan(60);
    }
  });
});

describe('going', () => {
  const p = wayFor('lorry', 'airfield', 'village')!;
  const run = (g: Going, sec: number, running = true, blocked = (): boolean => false): void => {
    for (let t = 0; t < sec; t += 0.1) step(g, p, 0.1, 'lorry', running, blocked);
  };

  it('there, a stand, and back, and so on', () => {
    const g: Going = { d: 0, dir: 1, wait: 0 };
    let t = 0;
    while (g.dir === 1 && t < 600) {
      step(g, p, 0.1, 'lorry', true, () => false);
      t += 0.1;
    }
    // at a lorry's pace, slower round the bends
    expect(g.d).toBe(p.length);
    expect(t).toBeGreaterThan(p.length / 12);
    expect(t).toBeLessThan(p.length / 6);
    run(g, DWELL.lorry - 1);
    expect(g.d).toBe(p.length);
    let back = 0;
    while (g.dir === -1 && back < 600) {
      step(g, p, 0.1, 'lorry', true, () => false);
      back += 0.1;
    }
    expect(g.d).toBe(0);
    expect(back).toBeGreaterThan(DWELL.lorry);
    expect(g.dir).toBe(1);
  });

  it('stops for you, and goes on when you have gone', () => {
    const g: Going = { d: 100, dir: 1, wait: 0 };
    run(g, 20, true, () => true);
    expect(g.d).toBe(100);
    run(g, 2);
    expect(g.d).toBeGreaterThan(100);
  });

  it('a run that is not running finishes its trip, comes home and waits there', () => {
    const g: Going = { d: p.length / 2, dir: 1, wait: 0 };
    run(g, 400, false);
    expect(g.d).toBe(0);
    run(g, 300, false);
    expect(g.d).toBe(0);
  });

  it('the country is not all setting out at once', () => {
    const starts = ALL.map((k) => startOf(`country:${k}`, p).d);
    expect(new Set(starts.map((d) => Math.round(d / 50))).size).toBeGreaterThan(5);
    for (const d of starts) expect(along(p, d).x).toBeTypeOf('number');
  });
});

describe('a run in words', () => {
  it('names what goes on it: a lorry by road, a boat by water, an aeroplane where only one gets there', () => {
    expect(runKit('airfield', 'village')).toMatchObject({ a: 'a lorry', crew: 'driver' });
    expect(runKit('skerry', 'port')).toMatchObject({ a: 'a boat', crew: 'skipper' });
    expect(runKit('sands', 'kell')).toMatchObject({ a: 'an aeroplane', crew: 'pilot' });
    expect(runWords('airfield', 'village')).toBe('A lorry and a driver bring');
    expect(runWords('sands', 'kell')).toBe('An aeroplane and a pilot bring');
    // the sawmill to Lowmoor goes by road to the inn and on by water
    expect(runLegs('sawmill', 'lowmoor').map((l) => l.by)).toEqual(['truck', 'scow']);
    expect(runWords('sawmill', 'lowmoor')).toBe('A lorry and a boat, and their crews, bring');
  });

  it('the ledger counts the crews by what they are', () => {
    expect(crewsOf({ village: { from: 'airfield', name: 'Cement', since: 1 } })).toBe('1 driver');
    expect(crewsOf({ village: { from: 'airfield', name: 'Cement', since: 1 }, inn: { from: 'village', name: 'Cider barrels', since: 1 } })).toBe('2 drivers');
    expect(crewsOf({ village: { from: 'airfield', name: 'Cement', since: 1 }, kell: { from: 'sands', name: 'Smoked fish', since: 1 } })).toBe('2 crews');
    const c = newCompany();
    c.cash = 1e6;
    c.lanes = known();
    hireRun(c, 'skerry', 5);
    expect(closeDay(c).lines.find((l) => l.label === 'Regular runs')!.note).toBe('1 skipper');
  });

  it('the chart says it too', () => {
    const c = { ...newCompany(), lanes: known(), cash: 1e6 };
    expect(runSection('kell', c, 5)).toContain('for the aeroplane');
    c.lanes = { [laneKey('sands', 'kell')]: 1 };
    expect(runSection('kell', c, 5)).toContain('put an aeroplane of your own on it');
  });

  it('the board tells you of a run newly known, the nearest first, until you have looked at it', () => {
    const c = newCompany();
    c.lanes = { [laneKey('airfield', 'village')]: RUN_LANES, [laneKey('village', 'inn')]: RUN_LANES };
    expect(runNewlyKnown(c, 'airfield', 5)).toMatchObject({ to: 'village', from: 'airfield' });
    c.told.push('run:village');
    expect(runNewlyKnown(c, 'airfield', 5)).toMatchObject({ to: 'inn' });
    c.told.push('run:inn');
    expect(runNewlyKnown(c, 'airfield', 5)).toBeNull();
    c.lanes[laneKey('airfield', 'quarry')] = RUN_LANES - 1;
    expect(runNewlyKnown(c, 'airfield', 5)).toBeNull();
  });
});
