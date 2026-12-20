import { describe, expect, it } from 'vitest';
import { RoadNetwork, STATION, gradeProfile, resample, smoothLine } from '../src/world/roads';
import { Ground, VERGE } from '../src/world/ground';
import { getHeightField, getRoads, heightAt } from '../src/world/terrain';
import { PLACES, ROADS, YARD_RADIUS, yardAt, type RoadDef } from '../src/world/worldData';
import { BED, drive } from './helpers/driver';
import { makeItem, TRADE } from '../src/freight/jobs';
import { stow, type Item } from '../src/freight/cargo';

const roads = getRoads();
const hf = getHeightField();
const ground = new Ground((x, z) => hf.sample(x, z), roads);

describe('laying out a road', () => {
  it('rounds the corners of a line and keeps its ends', () => {
    const line = smoothLine([[0, 0], [100, 0], [100, 100]]);
    expect(line[0]).toEqual([0, 0]);
    expect(line[line.length - 1]).toEqual([100, 100]);
    // the corner itself is cut
    expect(Math.min(...line.map(([x, z]) => Math.hypot(x - 100, z)))).toBeGreaterThan(5);
  });

  it('puts a station every few metres, ends included', () => {
    const st = resample([[0, 0], [30, 40]], STATION);
    expect(st[0]).toMatchObject({ x: 0, z: 0, s: 0 });
    expect(st[st.length - 1].s).toBeCloseTo(50, 5);
    for (let i = 1; i < st.length; i++) expect(st[i].s - st[i - 1].s).toBeCloseTo(50 / (st.length - 1), 5);
  });

  it('levels a profile to its grade limit, half by cutting and half by filling, and holds its pins', () => {
    // a 10 m step in the ground, at 10% over 4 m stations
    const groundLine = Array.from({ length: 80 }, (_, i) => (i < 40 ? 0 : 10));
    const cost = groundLine.map((_, i) => i * 4 * 0.1);
    const h = gradeProfile(groundLine, cost, [{ i: 0, h: 0 }, { i: 79, h: 10 }]);
    for (let i = 1; i < h.length; i++) expect(Math.abs(h[i] - h[i - 1]) / 4).toBeLessThanOrEqual(0.1 + 1e-6);
    expect(h[0]).toBeCloseTo(0, 6);
    expect(h[79]).toBeCloseTo(10, 6);
    // in a cutting above the step, on a bank below it
    expect(h[45]).toBeLessThan(10);
    expect(h[35]).toBeGreaterThan(0);
  });

  it('an end that meets another road takes its height', () => {
    const flat = (): number => 10;
    const defs: RoadDef[] = [
      { id: 'a', name: 'A', surface: 'sealed', width: 8, grade: 0.1, pts: [[0, 0], [200, 0]], bridge: { from: [80, 0], to: [120, 0], deck: 14 } },
      { id: 'b', name: 'B', surface: 'gravel', width: 6, grade: 0.1, pts: [[100, 0], [100, 150]] },
    ];
    const net = new RoadNetwork(defs, flat);
    expect(net.road('b').st[0].h).toBeCloseTo(14, 1);
    expect(net.distance({ x: 0, z: 0 }, { x: 100, z: 150 })).toBeCloseTo(250, -1);
  });
});

describe('the roads of the valley', () => {
  it('are no steeper than they were designed, anywhere', () => {
    for (const r of roads.roads)
      for (let i = 1; i < r.st.length; i++) {
        const g = Math.abs(r.st[i].h - r.st[i - 1].h) / (r.st[i].s - r.st[i - 1].s);
        expect(g, `${r.def.id} at ${Math.round(r.st[i].s)} m`).toBeLessThanOrEqual(r.def.grade + 1e-4);
      }
  });

  it('have no bend a loaded truck cannot get round', () => {
    for (const r of roads.roads) expect(Math.min(...r.st.map((s) => s.radius)), r.def.id).toBeGreaterThan(20);
  });

  it('carry the bridge level over the river, clear of the water', () => {
    const valley = roads.road('valley');
    const span = valley.st.filter((s) => s.bridge);
    expect(span.length * STATION).toBeGreaterThan(100);
    for (const s of span) expect(s.h).toBeCloseTo(valley.def.bridge!.deck, 3);
    // there is water under the middle of it, a long way down
    const mid = span[Math.floor(span.length / 2)];
    expect(heightAt(mid.x, mid.z)).toBeLessThan(0);
    expect(mid.h - heightAt(mid.x, mid.z)).toBeGreaterThan(20);
  });

  it('never run under the ground: the land is graded just below the surface right across them', () => {
    for (const r of roads.roads)
      for (const s of r.st) {
        if (s.bridge) continue;
        for (const across of [-r.def.width / 2, 0, r.def.width / 2]) {
          const x = s.x - s.tz * across;
          const z = s.z + s.tx * across;
          expect(hf.sample(x, z), `${r.def.id} at ${Math.round(s.s)} m, ${across} across`).toBeLessThanOrEqual(s.h + 0.05);
        }
      }
  });

  it('are not left hanging either: off a bridge, the ground is within a few metres under them', () => {
    let worst = 0;
    for (const r of roads.roads) for (const s of r.st) if (!s.bridge) worst = Math.max(worst, s.h - hf.sample(s.x, s.z));
    expect(worst).toBeLessThan(4);
  });

  it('meet: a road that ends at another runs onto it, even where that one rounds a corner', () => {
    for (const r of roads.roads)
      for (const end of [r.st[0], r.st[r.st.length - 1]]) {
        let gap = Infinity;
        let touch = 0;
        for (const o of roads.roads)
          if (o !== r)
            for (const s of o.st) {
              const d = Math.hypot(s.x - end.x, s.z - end.z);
              if (d < gap) [gap, touch] = [d, (r.def.width + o.def.width) / 2];
            }
        // either the two carriageways overlap, or it ends nowhere near another road (at a yard)
        expect(gap < touch || gap > 40, `${r.def.id} ends ${gap.toFixed(1)} m from the next road`).toBe(true);
      }
  });

  it('join up: every yard can be reached from every other', () => {
    const yards = PLACES.filter((p) => p.yard);
    expect(yards.map((p) => p.id).sort()).toEqual(['airfield', 'ashby', 'forcefoot', 'inn', 'mine', 'port', 'quarry', 'redwater', 'sawmill', 'tarn', 'village']);
    for (const a of yards)
      for (const b of yards) {
        const d = roads.distance(a.yard!, b.yard!);
        expect(Number.isFinite(d), `${a.id} to ${b.id}`).toBe(true);
        if (a !== b) expect(d).toBeGreaterThan(Math.hypot(a.yard!.x - b.yard!.x, a.yard!.z - b.yard!.z) * 0.98);
      }
  });

  it('put every yard on a road, on level ground, clear of the landing strip', () => {
    for (const p of PLACES) {
      if (!p.yard) continue;
      const hit = roads.nearest(p.yard.x, p.yard.z, 6);
      expect(hit, p.id).not.toBeNull();
      expect(Math.abs(hit!.d), p.id).toBeLessThan(2.5);
      expect(yardAt(p.yard.x, p.yard.z)?.id).toBe(p.id);
      if (p.strip) expect(Math.hypot(p.yard.x - p.strip.x, p.yard.z - p.strip.z), p.id).toBeGreaterThan(p.strip.width / 2 + YARD_RADIUS);
    }
  });

  it('give two ways from the sawmill to the bridge: the forest track is the short one', () => {
    const forest = roads.road('forest');
    const way = roads.route(PLACES.find((p) => p.id === 'sawmill')!.yard!, PLACES.find((p) => p.id === 'village')!.yard!);
    const onForest = way.filter((s) => forest.st.includes(s)).length;
    expect(onForest).toBeGreaterThan(forest.st.length * 0.9);
    expect(forest.def.surface).toBe('dirt');
    expect(Math.max(...ROADS.map((r) => r.grade))).toBe(forest.def.grade);
  });

  it('show the way: a route starts where you are and gets nearer all the time', () => {
    const from = { x: -600, z: 715 };
    const to = PLACES.find((p) => p.id === 'mine')!.yard!;
    const way = roads.route(from, to, 300);
    expect(Math.hypot(way[0].x - from.x, way[0].z - from.z)).toBeLessThan(12);
    let last = Infinity;
    for (const s of way) {
      const d = roads.distance(s, to);
      expect(d).toBeLessThanOrEqual(last);
      last = d;
    }
    expect(roads.route({ x: 0, z: -1000 }, to)).toEqual([]);
  });
});

describe('the ground under a wheel', () => {
  it('is the road on a road, the deck on the bridge, and the land beside both', () => {
    const valley = roads.road('valley');
    const st = valley.st[100];
    const on = ground.at(st.x, st.z);
    expect(on.kind).toBe('sealed');
    expect(on.h).toBeCloseTo(st.h, 1);
    const off = ground.at(st.x - st.tz * 20, st.z + st.tx * 20);
    expect(off.kind).toBe('grass');
    expect(off.road).toBeNull();
    const mid = valley.st.filter((s) => s.bridge)[15];
    expect(ground.at(mid.x, mid.z).h).toBeCloseTo(valley.def.bridge!.deck, 3);
    // off the side of the deck there is only the river
    const over = ground.at(mid.x - mid.tz * (valley.def.width / 2 + 1), mid.z + mid.tx * (valley.def.width / 2 + 1));
    expect(over.h).toBeLessThan(0);
    expect(over.kind).toBe('water');
  });

  it('eases from a road into the land beside it without a step', () => {
    for (const r of roads.roads)
      for (let i = 20; i < r.st.length; i += 37) {
        const s = r.st[i];
        if (s.bridge) continue;
        let prev = ground.height(s.x, s.z);
        for (let across = 0.5; across <= r.def.width / 2 + VERGE + 2; across += 0.5) {
          const h = ground.height(s.x - s.tz * across, s.z + s.tx * across);
          expect(Math.abs(h - prev), `${r.def.id} ${Math.round(s.s)} m, ${across} across`).toBeLessThan(1.2);
          prev = h;
        }
      }
  });

  it('turns a truck back at the rails of the bridge', () => {
    const valley = roads.road('valley');
    const mid = valley.st.filter((s) => s.bridge)[15];
    const half = valley.def.width / 2;
    expect(ground.rail(mid.x, mid.z, 1.3)).toBeNull();
    const out = ground.rail(mid.x - mid.tz * half, mid.z + mid.tx * half, 1.3)!;
    expect(Math.abs(roads.nearest(out.x, out.z, 10)!.d)).toBeCloseTo(half - 1.3, 1);
    expect(ground.rail(valley.st[100].x, valley.st[100].z, 9)).toBeNull();
  });

  it('is a level gravel pad in a yard', () => {
    for (const p of PLACES) {
      if (!p.yard) continue;
      const centre = ground.at(p.yard.x, p.yard.z).h;
      for (let a = 0; a < 6; a++) {
        const g = ground.at(p.yard.x + Math.cos(a) * (YARD_RADIUS - 6), p.yard.z + Math.sin(a) * (YARD_RADIUS - 6));
        expect(Math.abs(g.h - centre), p.id).toBeLessThan(1.2);
        expect(['gravel', 'sealed', 'dirt']).toContain(g.kind);
      }
    }
  });
});

/** A bed with this many tonne loads on it, all tied down. */
function tonnes(n: number): Item[] {
  const items: Item[] = [];
  for (let i = 0; i < n; i++) stow(BED, items, { ...makeItem(TRADE.quarry.find((x) => x.name === 'Dressed stone')!, 'quarry', 'village'), mass: 1200 });
  return items;
}

describe('driving them', () => {
  const LEGS = [
    // the country beyond: every new road, and the steep ones both ways
    ['airfield', 'ashby'],
    ['ashby', 'airfield'],
    ['ashby', 'forcefoot'],
    ['forcefoot', 'tarn'],
    ['tarn', 'forcefoot'],
    ['ashby', 'tarn'],
    ['tarn', 'ashby'],
    ['quarry', 'port'],
    ['port', 'redwater'],
    ['redwater', 'port'],
    ['redwater', 'mine'],
    ['mine', 'redwater'],
    // the valley
    ['airfield', 'village'],
    ['village', 'quarry'],
    ['quarry', 'mine'],
    ['mine', 'quarry'],
    ['quarry', 'sawmill'],
    ['sawmill', 'village'],
    ['village', 'sawmill'],
    ['quarry', 'airfield'],
    ['sawmill', 'quarry'],
  ] as const;

  for (const [from, to] of LEGS)
    for (const wet of [0, 1])
      for (const load of [0, 2]) {
        it(`${from} to ${to}, ${load ? 'a full bed' : 'empty'}, ${wet ? 'in the rain' : 'dry'}`, () => {
          const items = tonnes(load);
          const r = drive(from, to, { items, wet });
          expect(r.truck.wrecked, `after ${Math.round(r.seconds)} s at ${Math.round(r.truck.x)},${Math.round(r.truck.z)}`).toBeNull();
          expect(r.arrived, `after ${Math.round(r.seconds)} s at ${Math.round(r.truck.x)},${Math.round(r.truck.z)}, ${r.truck.speed.toFixed(1)} m/s`).toBe(true);
          expect(r.lost).toEqual([]);
          expect(r.tip).toBeLessThan(0.2);
          expect(items.every((it) => it.condition > 0.95)).toBe(true);
        });
      }

  it('uphill in the mud is the slow way: the forest track is a way down in the rain', () => {
    const dry = drive('village', 'sawmill', { items: tonnes(2) });
    const wet = drive('village', 'sawmill', { items: tonnes(2), wet: 1 });
    expect(dry.arrived && wet.arrived).toBe(true);
    expect(wet.seconds).toBeGreaterThan(dry.seconds * 1.08);
  });
});
