import { describe, expect, it } from 'vitest';
import { riverCourse } from '../src/world/river';
import { STRIP_APRON, STRIP_CUT, forestAt, getHeightField, heightAt } from '../src/world/terrain';
import { BASIN_HALF, FLATS, HOME, PEAK, PLACE_BY_ID, ROADS, STRIPS, STRIP_BY_ID, WORLD_HALF, depotPoint, keepClear, onStrip, stripAt, stripCoords, stripDistance, stripNamed, stripPoint, stripYaw } from '../src/world/worldData';
import { polylineDist } from '../src/core/math';
import { HERON } from '../src/vehicle/plane';
import { trees } from './helpers/pilot';
import { treeTop } from '../src/world/plants';

describe('terrain', () => {
  const hf = getHeightField();

  it('raises Mount Kell well above the ridge', () => {
    expect(hf.sample(PEAK.x, PEAK.z)).toBeGreaterThan(400);
  });

  it('carves the river below water level, under the bridge and all the way down', () => {
    expect(heightAt(300, 425)).toBeLessThan(-1);
    for (const p of riverCourse()) if (Math.abs(p.x) < 1150) expect(heightAt(p.x, p.z), `${p.s.toFixed(0)} m down`).toBeLessThan(-0.8);
  });

  it('stands Keld Forest round the sawmill strip: short, with trees at both ends, as its note says, and open only where the yard and the track are', () => {
    const s = STRIP_BY_ID.sawmill;
    expect(forestAt(s.x, s.z)).toBe(0);
    for (const [along, across] of [[s.length / 2 + STRIP_CUT + 50, 0], [-s.length / 2 - STRIP_CUT - 50, 0], [0, -70]]) {
      const p = stripPoint(s, along, across);
      expect(forestAt(p.x, p.z), `${along},${across}`).toBeGreaterThan(0.4);
    }
    // the yard side is felled for the yard and the forest track out of it
    const yard = PLACE_BY_ID.sawmill.yard!;
    expect(forestAt(yard.x, yard.z)).toBe(0);
    expect(stripCoords(s, yard.x, yard.z).across).toBeGreaterThan(s.width / 2 + 10);
  });

  it('fells the rise west of the sands, where the usual lane would leave trees in the way of a fair approach', () => {
    const s = STRIP_BY_ID.sands;
    const forest = trees();
    // every tree in the lane sits under a one-in-ten approach to a point just past the threshold
    for (const end of [-1, 1]) {
      for (let d = 20; d <= 320; d += 4) {
        for (const across of [-12, -6, 0, 6, 12]) {
          const p = stripPoint(s, end * (s.length / 2 + d), across);
          const top = forest.heightAt(p.x, p.z);
          if (top <= 0) continue;
          const threshold = s.alt + s.slope * end * (s.length / 2 - 22);
          expect(hf.sample(p.x, p.z) + top, `end ${end}, ${d} m out`).toBeLessThan(threshold + (d + 22) * 0.1);
        }
      }
    }
  });

  it('has its flat regions', () => {
    expect(FLATS.length).toBeGreaterThan(3);
  });
});

describe('strips', () => {
  const hf = getHeightField();

  it('are twelve, all inside the country an aeroplane may fly in, home first', () => {
    expect(STRIPS.map((s) => s.id)).toEqual(['airfield', 'quarry', 'sands', 'sawmill', 'kell', 'ashby', 'tarn', 'corrie', 'redwater', 'mesa', 'port', 'skerry']);
    expect(HOME).toBe('airfield');
    for (const s of STRIPS) {
      for (const end of [-1, 1]) {
        const p = stripPoint(s, (end * s.length) / 2);
        expect(Math.max(Math.abs(p.x), Math.abs(p.z)), s.id).toBeLessThan(HERON.bounds - 40);
      }
      expect(Math.hypot(s.dx, s.dz), s.id).toBeCloseTo(1);
      expect(stripNamed(s.id)).toBe(s);
    }
    expect(WORLD_HALF).toBeGreaterThan(HERON.bounds);
  });

  it('are graded: level across, and along at the slope they say, above the water', () => {
    for (const s of STRIPS) {
      for (let along = -s.length / 2; along <= s.length / 2; along += 10) {
        const want = s.alt + s.slope * along;
        for (const across of [-s.width / 2, 0, s.width / 2]) {
          const p = stripPoint(s, along, across);
          expect(Math.abs(hf.sample(p.x, p.z) - want), `${s.id} ${along},${across}`).toBeLessThan(0.5);
        }
      }
      expect(s.alt - Math.abs(s.slope) * s.length * 0.5, s.id).toBeGreaterThan(3);
    }
  });

  it('have level ground past the edges: an aeroplane that runs a little wide or long is not thrown off a ledge', () => {
    for (const s of STRIPS) {
      for (const end of [-1, 1]) {
        const lip = stripPoint(s, end * (s.length / 2 + STRIP_APRON * 0.6));
        const edge = stripPoint(s, (end * s.length) / 2);
        expect(Math.abs(hf.sample(lip.x, lip.z) - hf.sample(edge.x, edge.z) - s.slope * end * STRIP_APRON * 0.6), s.id).toBeLessThan(1.5);
      }
    }
  });

  it('have no trees on them, beside them, or in the lane beyond each end', () => {
    const forest = trees();
    for (const s of STRIPS) {
      for (let along = -s.length / 2 - STRIP_CUT; along <= s.length / 2 + STRIP_CUT; along += 5) {
        for (let across = -s.width / 2 - 8; across <= s.width / 2 + 8; across += 4) {
          const p = stripPoint(s, along, across);
          expect(forest.heightAt(p.x, p.z), `${s.id} ${along},${across}`).toBe(0);
        }
      }
    }
  });

  it('have a freight shed beside each, off the strip and clear of trees', () => {
    for (const s of STRIPS) {
      const p = depotPoint(s);
      expect(onStrip(s, p.x, p.z, 6), s.id).toBe(false);
      expect(stripDistance(s, p.x, p.z), s.id).toBeLessThan(45);
      expect(treeTop(p.x, p.z), s.id).toBe(0);
      expect(hf.sample(p.x, p.z), s.id).toBeGreaterThan(3);
    }
  });

  it('get harder: each rating\'s longest is shorter than the last, and in the valley harder ones need more standing', () => {
    const longest = (r: number): number => Math.max(...STRIPS.filter((s) => s.rating === r).map((s) => s.length));
    for (let r = 2; r <= 4; r++) expect(longest(r), `rating ${r}`).toBeLessThan(longest(r - 1));
    const valley = STRIPS.filter((s) => Math.max(Math.abs(s.x), Math.abs(s.z)) < BASIN_HALF).sort((a, b) => a.rating - b.rating);
    expect(valley).toHaveLength(5);
    for (let i = 1; i < valley.length; i++) {
      expect(valley[i].length).toBeLessThanOrEqual(valley[i - 1].length);
      expect(valley[i].standing).toBeGreaterThanOrEqual(valley[i - 1].standing);
    }
    // the far country waits on standing, whatever its strips are like
    for (const s of STRIPS) if (Math.max(Math.abs(s.x), Math.abs(s.z)) >= BASIN_HALF) expect(s.standing, s.id).toBeGreaterThan(1);
    expect(STRIPS.filter((s) => s.oneWay).map((s) => s.id)).toEqual(['kell', 'corrie']);
  });

  it('know where things are on them', () => {
    const s = STRIP_BY_ID.quarry;
    const p = stripPoint(s, 40, -6);
    const c = stripCoords(s, p.x, p.z);
    expect(c.along).toBeCloseTo(40);
    expect(c.across).toBeCloseTo(-6);
    expect(onStrip(s, p.x, p.z)).toBe(true);
    expect(stripAt(p.x, p.z)).toBe(s);
    expect(stripAt(0, 0)).toBeNull();
    expect(stripDistance(s, p.x, p.z)).toBe(0);
    const off = stripPoint(s, s.length / 2 + 30);
    expect(stripDistance(s, off.x, off.z)).toBeCloseTo(30);
    // toward B points along (dx, dz); toward A is the other way
    expect(-Math.sin(stripYaw(s, true))).toBeCloseTo(s.dx);
    expect(-Math.cos(stripYaw(s, true))).toBeCloseTo(s.dz);
    expect(-Math.sin(stripYaw(s, false))).toBeCloseTo(-s.dx);
  });

  it('keep tall things out of the way: on the strip, beside it and in the lane off each end', () => {
    const s = STRIP_BY_ID.airfield;
    const on = stripPoint(s, 0);
    const beside = stripPoint(s, 0, s.width / 2 + 10);
    const lane = stripPoint(s, s.length / 2 + 100);
    const away = stripPoint(s, 0, s.width / 2 + 60);
    expect(keepClear(on.x, on.z, 14, 120)).toBe(true);
    expect(keepClear(beside.x, beside.z, 14, 120)).toBe(true);
    expect(keepClear(lane.x, lane.z, 14, 120)).toBe(true);
    expect(keepClear(away.x, away.z, 14, 120)).toBe(false);
  });

  it('are not crossed by a road', () => {
    for (const s of STRIPS) {
      for (let along = -s.length / 2 + 6; along <= s.length / 2 - 6; along += 6) {
        const p = stripPoint(s, along);
        for (const r of ROADS) expect(polylineDist(p.x, p.z, r.pts), `${s.id} at ${along}`).toBeGreaterThan(s.width / 2 - 4);
      }
    }
  });
});
