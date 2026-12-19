/**
 * Whole flights, end to end: a scripted pilot flies the real aeroplane
 * through the real valley (terrain, trees, surfaces, weather) by the
 * controls a player has. If a strip cannot be got into or out of, or the
 * hold misbehaves in flight, this is where it shows.
 */
import { describe, expect, it } from 'vitest';
import type { Item } from '../src/freight/cargo';
import { newCompany, holdOf } from '../src/freight/company';
import { TRADE, makeItem } from '../src/freight/jobs';
import { gradeOf, settle } from '../src/freight/ledger';
import { skyFor } from '../src/freight/weather';
import { STRIPS, STRIP_BY_ID, type StripId } from '../src/world/worldData';
import { flyLeg } from './helpers/pilot';

const crates = (from: StripId, to: StripId, each: number, cellsUsed: number[], strapped = true): Item[] => cellsUsed.map((cell) => ({ ...makeItem(TRADE.airfield[1], from, to), mass: each, cell, strapped }));

describe('every strip can be flown into and out of', () => {
  const out = STRIPS.filter((s) => s.id !== 'airfield').map((s) => s.id);

  it.each(out)('airfield to %s and back, empty', (id) => {
    const there = flyLeg('airfield', id);
    expect(there.plane.crashed, 'outbound').toBeNull();
    expect(there.at, 'outbound').toBe(id);
    const back = flyLeg(id, 'airfield');
    expect(back.plane.crashed, 'return').toBeNull();
    expect(back.at, 'return').toBe('airfield');
  });

  it.each(out)('airfield to %s and back with 300 kg', (id) => {
    const there = flyLeg('airfield', id, { items: crates('airfield', id, 150, [2, 3]) });
    expect(there.plane.crashed, 'outbound').toBeNull();
    expect(there.at, 'outbound').toBe(id);
    const back = flyLeg(id, 'airfield', { items: crates(id, 'airfield', 150, [2, 3]) });
    expect(back.plane.crashed, 'return').toBeNull();
    expect(back.at, 'return').toBe('airfield');
  });

  it('stops within the strip it landed on, with room to spare on the easy ones', () => {
    for (const id of ['quarry', 'sands'] as const) {
      const r = flyLeg('airfield', id, { items: crates('airfield', id, 150, [2, 3]) });
      expect(r.landingRoll, id).toBeLessThan(STRIP_BY_ID[id].length * 0.75);
    }
  });
});

describe('what the load does to the flight', () => {
  it('a full hold takes more than twice the run to get off, and more to stop', () => {
    const light = flyLeg('airfield', 'quarry');
    const heavy = flyLeg('airfield', 'quarry', { items: crates('airfield', 'quarry', 200, [2, 3]) });
    expect(heavy.takeoffRoll).toBeGreaterThan(light.takeoffRoll * 2);
    expect(heavy.landingRoll).toBeGreaterThan(light.landingRoll * 1.3);
    expect(heavy.plane.crashed).toBeNull();
  });

  it('sand takes more run than tarmac for the same load', () => {
    const items = (from: StripId, to: StripId): Item[] => crates(from, to, 150, [2, 3]);
    const tarmac = flyLeg('airfield', 'sands', { items: items('airfield', 'sands') });
    const sand = flyLeg('sands', 'airfield', { items: items('sands', 'airfield') });
    expect(sand.takeoffRoll).toBeGreaterThan(tarmac.takeoffRoll * 1.3);
  });

  it('tied down, freight arrives where it was put and whole', () => {
    const items = crates('airfield', 'quarry', 120, [2, 3]);
    const r = flyLeg('airfield', 'quarry', { items });
    expect(r.at).toBe('quarry');
    expect(items.map((i) => i.cell)).toEqual([2, 3]);
    expect(items.every((i) => i.condition === 1)).toBe(true);
  });

  it('left loose, it slides aft on the takeoff run', () => {
    const items = crates('airfield', 'quarry', 120, [2], false);
    const r = flyLeg('airfield', 'quarry', { items });
    expect(r.plane.crashed).toBeNull();
    expect(items[0].cell).not.toBe(2);
  });
});

describe('the weather', () => {
  it('can be flown in: the first dozen days after the kind ones', () => {
    const legs: [StripId, StripId][] = [['airfield', 'quarry'], ['quarry', 'airfield'], ['airfield', 'sands'], ['sands', 'airfield']];
    for (let leg = 2; leg < 14; leg++) {
      const [from, to] = legs[leg % legs.length];
      const r = flyLeg(from, to, { sky: skyFor(leg) });
      expect(r.plane.crashed, `leg ${leg} ${from} to ${to}`).toBeNull();
      expect(r.at, `leg ${leg} ${from} to ${to}`).toBe(to);
    }
  });

  it('a headwind shortens the takeoff run', () => {
    const calm = flyLeg('airfield', 'quarry');
    const windy = flyLeg('airfield', 'quarry', { sky: { from: 270, speed: 7, gust: 0, haze: 0, rain: 0 } });
    expect(windy.takeoffRoll).toBeLessThan(calm.takeoffRoll * 0.6);
  });
});

describe('a first delivery, from the board to the receipt', () => {
  it('pays', () => {
    const c = newCompany();
    const hold = holdOf(c);
    c.items = crates('airfield', 'quarry', 80, [2, 3]);
    c.items[1].strapped = false; // one strap in a stock hold
    const r = flyLeg('airfield', 'quarry', { hold, items: c.items });
    expect(r.at).toBe('quarry');
    expect(r.touchdown).not.toBeNull();
    const receipt = settle(c, { airTime: r.airTime, worst: r.touchdown, bounces: 0 }, 'quarry');
    expect(receipt.delivered).toBe(2);
    expect(receipt.total).toBeGreaterThan(0);
    expect(receipt.grade).toBe(gradeOf(r.touchdown!.vs, r.touchdown!.side));
    expect(c.cash).toBeGreaterThan(newCompany().cash);
    expect(c.at).toBe('quarry');
  });
});
