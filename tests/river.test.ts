import { describe, expect, it } from 'vitest';
import { reachName, sound } from '../src/freight/pilotage';
import { chopHeight, chopWord, levelWord, riverLevel } from '../src/freight/weather';
import { SCOW, STOCK } from '../src/vehicle/boat';
import { BEACH_GRADE, BECK_MOUTH, NARROWS, basinMile, exposure, OFFING, SHALLOWS, beckAt, halfWidth, landingAt, openWater, passage, passageFrom, riverAt, riverPoint, streamSpeed, waterDistance, wayLength } from '../src/world/river';
import { LAKE, LANDINGS, PLACE_BY_ID } from '../src/world/worldData';
import { bed, water } from './helpers/helm';

const landing = (id: keyof typeof PLACE_BY_ID) => PLACE_BY_ID[id].landing!;
const PAIRS = LANDINGS.flatMap((a) => LANDINGS.filter((b) => b !== a).map((b) => [a, b] as const));

describe('a landing', () => {
  it('is a beach at the water\'s edge: dry above it, shelving at one in eight below it, with water to float in off it', () => {
    for (const l of LANDINGS) {
      expect(Math.abs(bed(l.x, l.z)), l.id).toBeLessThan(0.08);
      expect(bed(l.x + l.ux * 10, l.z + l.uz * 10), l.id).toBeCloseTo(10 * BEACH_GRADE, 1);
      expect(bed(l.x - l.ux * 10, l.z - l.uz * 10), l.id).toBeCloseTo(-10 * BEACH_GRADE, 0);
      expect(bed(l.x - l.ux * OFFING, l.z - l.uz * OFFING), l.id).toBeLessThan(-2);
    }
  });

  it('is known by its sand and the water just off it, and by nothing further out', () => {
    for (const l of LANDINGS) {
      expect(landingAt(l.x, l.z)?.id).toBe(l.id);
      expect(landingAt(l.x - l.ux * 20, l.z - l.uz * 20)?.id).toBe(l.id);
      expect(landingAt(l.x - l.ux * 70, l.z - l.uz * 70)).toBeNull();
    }
  });

  it('is at every place the scow serves, and nowhere else', () => {
    expect(LANDINGS.map((l) => l.id).sort()).toEqual(['airfield', 'birk', 'forcefoot', 'inn', 'lowmoor', 'port', 'sands', 'skerry']);
    for (const l of LANDINGS) expect(PLACE_BY_ID[l.id].landing).toBe(l);
  });
});

describe('the river', () => {
  it('is thin over the ford from bank to bank, and deep and narrow in the Narrows', () => {
    let deepest = 0;
    for (let d = -30; d <= 30; d += 2) {
      const p = riverPoint(SHALLOWS.s, d);
      deepest = Math.min(deepest, bed(p.x, p.z));
    }
    expect(deepest).toBeGreaterThan(-SHALLOWS.depth - 0.1);
    expect(deepest).toBeLessThan(-SHALLOWS.depth + 0.15);
    const n = riverPoint(NARROWS.s);
    expect(bed(n.x, n.z)).toBeLessThan(-3.8);
    expect(halfWidth(NARROWS.s)).toBeLessThan(halfWidth(basinMile(1500)) * 0.7);
  });

  it('runs down its bed, faster as it rises, and the lake does not run at all', () => {
    expect(streamSpeed(-0.4)).toBeLessThan(streamSpeed(0));
    expect(streamSpeed(0)).toBeLessThan(streamSpeed(0.8));
    const p = riverPoint(basinMile(1500));
    const fair = water(0).stream(p.x, p.z);
    const high = water(0.8).stream(p.x, p.z);
    expect(fair.x * p.tx + fair.z * p.tz).toBeGreaterThan(streamSpeed(0) * 0.85);
    expect(Math.hypot(high.x, high.z)).toBeGreaterThan(Math.hypot(fair.x, fair.z) * 1.3);
    expect(openWater(LAKE.x, LAKE.z)).toBe(true);
    expect(water(0).stream(LAKE.x, LAKE.z)).toEqual({ x: 0, z: 0 });
  });

  it('has names a boatman would use', () => {
    const at = (s: number): string => reachName(riverPoint(s).x, riverPoint(s).z);
    expect(reachName(LAKE.x, LAKE.z)).toBe('the lake');
    expect(at(SHALLOWS.s)).toBe('the ford');
    expect(at(NARROWS.s)).toBe('the Narrows');
    expect(at(BECK_MOUTH)).toBe('the Beck mouth');
  });

  it('rises and falls from one day to the next, after two fair days to learn on', () => {
    expect(riverLevel(0)).toBe(0);
    expect(riverLevel(1)).toBe(0);
    const levels = Array.from({ length: 30 }, (_, i) => riverLevel(i + 2));
    expect(Math.min(...levels)).toBeLessThan(-0.15);
    expect(Math.max(...levels)).toBeGreaterThan(0.35);
    expect(new Set(levels.map(levelWord))).toEqual(new Set(['Low', 'Fair', 'High']));
  });

  it('is ruffled by the wind on the open lake far more than under its own banks, and most of all at sea', () => {
    const river = exposure(riverPoint(basinMile(1500)).x, riverPoint(basinMile(1500)).z);
    const lake = exposure(LAKE.x, LAKE.z);
    const sea = exposure(3300, 2600);
    expect(chopHeight(2, lake)).toBe(0);
    expect(chopHeight(10, lake)).toBeGreaterThan(chopHeight(6, lake));
    expect(chopHeight(10, river)).toBeLessThan(chopHeight(10, lake) * 0.5);
    expect(chopHeight(10, sea)).toBeGreaterThan(chopHeight(10, lake) * 1.4);
    expect(chopWord(chopHeight(2, lake))).toBe('Flat');
    expect(chopWord(chopHeight(12, lake))).toBe('Rough');
  });
});

describe('a way by water', () => {
  it('joins every landing to every other, in water all the way to the last beach', () => {
    for (const [a, b] of PAIRS) {
      const way = passage(a, b);
      expect(way.length, `${a.id} to ${b.id}`).toBeGreaterThan(10);
      for (const p of way.slice(0, -1)) expect(bed(p.x, p.z), `${a.id} to ${b.id} at ${Math.round(p.x)}, ${Math.round(p.z)}`).toBeLessThan(-0.3);
      const end = way[way.length - 1];
      expect(landingAt(end.x, end.z)?.id).toBe(b.id);
    }
  });

  it('is as long as the distance the board quotes for it, the same both ways', () => {
    for (const [a, b] of PAIRS) {
      expect(waterDistance(a, b)).toBeCloseTo(waterDistance(b, a), 0);
      expect(wayLength(passage(a, b)) / waterDistance(a, b), `${a.id} to ${b.id}`).toBeGreaterThan(0.97);
      expect(wayLength(passage(a, b)) / waterDistance(a, b), `${a.id} to ${b.id}`).toBeLessThan(1.1);
    }
  });

  it('leaves the lake by the Beck, and comes back to it the same way', () => {
    const inBeck = (way: { x: number; z: number }[]): number => way.filter((p) => beckAt(p.x, p.z, 8) && !riverAt(p.x, p.z, 20)).length;
    expect(inBeck(passage(landing('airfield'), landing('sands')))).toBeGreaterThan(10);
    expect(inBeck(passage(landing('lowmoor'), landing('airfield')))).toBeGreaterThan(10);
    expect(inBeck(passage(landing('sands'), landing('inn')))).toBe(0);
  });

  it('can be picked up from wherever she is: out on the lake, or half way down the river', () => {
    const lake = passageFrom(LAKE.x, LAKE.z, landing('sands'));
    expect(lake[0]).toEqual({ x: LAKE.x, z: LAKE.z });
    for (const p of lake.slice(0, -1)) expect(bed(p.x, p.z)).toBeLessThan(-0.3);
    const mid = riverPoint(basinMile(1200));
    const down = passageFrom(mid.x, mid.z, landing('lowmoor'));
    const back = passageFrom(mid.x, mid.z, landing('airfield'));
    for (const way of [down, back]) for (const p of way.slice(0, -1)) expect(bed(p.x, p.z)).toBeLessThan(-0.3);
    // each ends on its own beach: the farm is on down the river, the lake is back up it and through the Beck
    expect(landingAt(down[down.length - 1].x, down[down.length - 1].z)?.id).toBe('lowmoor');
    expect(landingAt(back[back.length - 1].x, back[back.length - 1].z)?.id).toBe('airfield');
    expect(down.some((p) => beckAt(p.x, p.z, 8) && !riverAt(p.x, p.z, 20))).toBe(false);
    expect(back.some((p) => beckAt(p.x, p.z, 8) && !riverAt(p.x, p.z, 20))).toBe(true);
  });
});

describe('sounding a way', () => {
  const fair = water(0);
  it('finds the thinnest water on it and names the place', () => {
    const ford = sound(passage(landing('inn'), landing('lowmoor')), fair, SCOW, STOCK, 0)!;
    expect(ford.where).toBe('the ford');
    expect(ford.least).toBeCloseTo(SHALLOWS.depth, 1);
    const up = sound(passage(landing('sands'), landing('inn')), fair, SCOW, STOCK, 0)!;
    expect(up.least).toBeGreaterThan(2);
  });

  it('says what is left under her keel with this aboard, today', () => {
    const way = passage(landing('inn'), landing('lowmoor'));
    expect(sound(way, fair, SCOW, STOCK, 0)!.under).toBeGreaterThan(0.8);
    expect(sound(way, fair, SCOW, STOCK, 3600)!.under).toBeGreaterThan(0);
    expect(sound(way, fair, SCOW, STOCK, 3600)!.under).toBeLessThan(0.2);
    expect(sound(way, water(-0.4), SCOW, STOCK, 3600)!.under).toBeLessThan(0);
    expect(sound(way, water(0.6), SCOW, STOCK, 3600)!.under).toBeGreaterThan(0.6);
  });

  it('gives the stream with her and against her, the tightest bend, and a time that is longer against the stream', () => {
    const down = sound(passage(landing('sands'), landing('inn')), fair, SCOW, STOCK, 0)!;
    const up = sound(passage(landing('inn'), landing('sands')), fair, SCOW, STOCK, 0)!;
    expect(down.fair).toBeGreaterThan(1);
    expect(up.against).toBeGreaterThan(1);
    expect(up.time).toBeGreaterThan(down.time * 1.15);
    expect(down.bend).toBeGreaterThan(25);
    expect(down.bend).toBeLessThan(100);
    expect(down.bendSpeed).toBeLessThanOrEqual(11);
  });
});
