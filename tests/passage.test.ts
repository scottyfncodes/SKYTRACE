/**
 * The hired helmsman takes the scow over every water leg of the valley by
 * the controls a player has: the passages can be made, and the river's
 * moods decide which.
 */
import { describe, expect, it } from 'vitest';
import type { Item } from '../src/freight/cargo';
import { beachGradeOf } from '../src/freight/ledger';
import { helmsman, onWay, reachName, sound, waterLimit } from '../src/freight/pilotage';
import { SCOW, STOCK, afloat, topSpeed } from '../src/vehicle/boat';
import { passage } from '../src/world/river';
import { getRoads } from '../src/world/terrain';
import { piersOf } from '../src/world/roads';
import { PLACE_BY_ID, type PlaceId } from '../src/world/worldData';
import { bed, cast, run, water } from './helpers/helm';

let id = 1;
const crate = (cell: number, mass = 400): Item => ({ id: id++, name: 'Crate', trait: 'rigid', mass, to: 'lowmoor', from: 'inn', pay: 100, rush: 0, age: 0, cell, strapped: false, condition: 1, slide: 0, slideV: 0, sway: 0, swayV: 0, slosh: 0, sloshV: 0, stress: 0 });
/** Nine crates: every cell of the deck, all she is rated for. */
const fullDeck = (): Item[] => Array.from({ length: 9 }, (_, i) => crate(i));

const LEGS: [PlaceId, PlaceId][] = [
  ['airfield', 'sands'],
  ['sands', 'inn'],
  ['inn', 'lowmoor'],
  ['lowmoor', 'inn'],
  ['airfield', 'birk'],
  ['birk', 'airfield'],
  ['inn', 'airfield'],
  // the country beyond: up to the head of the river, down the estuary to the port, and over the sea to the island
  ['birk', 'forcefoot'],
  ['forcefoot', 'birk'],
  ['lowmoor', 'port'],
  ['port', 'lowmoor'],
  ['port', 'skerry'],
  ['skerry', 'port'],
];

describe('every water leg can be made', () => {
  for (const [from, to] of LEGS) {
    it(`${from} to ${to}: off one beach and onto the other without touching anything between`, () => {
      const r = run(from, to);
      expect(r.arrived).toBe(true);
      expect(r.boat.wrecked).toBeNull();
      expect(r.events.map((e) => e.type)).toEqual(['ground']);
      expect(r.keel).toBeGreaterThan(0.3);
      expect(r.top).toBeLessThanOrEqual(topSpeed(SCOW, STOCK, 0) + 2.5);
      // a sound beaching: she ran her bow onto dry sand at a pace the hull is made for
      expect(['greaser', 'smooth']).toContain(beachGradeOf(r.touch, r.short));
      expect(r.short).toBeLessThan(1);
    });
  }

  it('through the bridge without finding a pier', () => {
    const env = water(0);
    const wet = getRoads().roads.flatMap((road) => piersOf(road)).filter((p) => bed(p.x, p.z) < 0);
    expect(wet.length).toBeGreaterThan(0);
    for (const p of wet) expect(env.pier(p.x, p.z, 0)).toBe(true);
    // the way under it goes through the middle of the opening
    let clear = 0;
    const way = passage(PLACE_BY_ID.inn.landing!, PLACE_BY_ID.lowmoor.landing!);
    while (clear < 30 && !way.some((p) => env.pier(p.x, p.z, clear))) clear += 0.5;
    expect(clear).toBeGreaterThan(SCOW.beam / 2 + 6);
  });

  it('a full deck arrives whole when it is taken steadily, bow a little short of the sand', () => {
    const items = fullDeck();
    const r = run('airfield', 'sands', { items });
    expect(r.arrived).toBe(true);
    expect(r.lost).toEqual([]);
    expect(items.every((it) => it.condition > 0.98)).toBe(true);
    expect(r.short).toBeGreaterThan(1);
  });
});

describe('the turn into the Beck', () => {
  it('is taken by a full deck coming up the river for the lake: slowly, because the Beck is no wider than it is', () => {
    const r = run('inn', 'airfield', { items: fullDeck(), touch: 4.2, nerve: 0.65 });
    expect(r.arrived).toBe(true);
    expect(r.lost).toEqual([]);
    expect(r.events.map((e) => e.type)).toEqual(['ground']);
  });

  it('is the tightest place on the way out of the lake, and the board prices it lower for a full deck', () => {
    const way = passage(PLACE_BY_ID.airfield.landing!, PLACE_BY_ID.sands.landing!);
    const light = sound(way, water(0), SCOW, STOCK, 0)!;
    const heavy = sound(way, water(0), SCOW, STOCK, 3600)!;
    const river = sound(passage(PLACE_BY_ID.sands.landing!, PLACE_BY_ID.inn.landing!), water(0), SCOW, STOCK, 0)!;
    expect(light.bend).toBeLessThan(river.bend);
    expect(light.bendSpeed).toBeLessThan(river.bendSpeed - 1.5);
    expect(heavy.bendSpeed).toBeLessThan(light.bendSpeed - 1);
  });
});

describe('the ford', () => {
  it('passes a full deck on a fair river with a hand\'s breadth to spare', () => {
    const r = run('inn', 'lowmoor', { items: fullDeck() });
    expect(r.arrived).toBe(true);
    expect(r.keel).toBeGreaterThan(0);
    expect(r.keel).toBeLessThan(0.3);
  });

  it('stops her on a low one, and the board could have told her so', () => {
    const r = run('inn', 'lowmoor', { items: fullDeck(), level: -0.4 });
    expect(r.arrived).toBe(false);
    expect(r.boat.wrecked).toBeNull();
    expect(r.boat.aground).toBe(true);
    expect(reachName(r.boat.x, r.boat.z)).toBe('the ford');
    const s = sound(passage(PLACE_BY_ID.inn.landing!, PLACE_BY_ID.lowmoor.landing!), water(-0.4), SCOW, STOCK, 3600)!;
    expect(s.under).toBeLessThan(0);
    expect(s.where).toBe('the ford');
  });

  it('lets less freight over the same low river', () => {
    expect(run('inn', 'lowmoor', { items: fullDeck().slice(0, 4), level: -0.4 }).arrived).toBe(true);
    expect(run('inn', 'lowmoor', { level: -0.4 }).arrived).toBe(true);
  });
});

describe('a loaded boat cannot turn inside the bend she entered too fast', () => {
  it('a high river and a heavy hand put a full deck on the bank in the Narrows; a steady one gets her through', () => {
    const rash = run('airfield', 'birk', { items: fullDeck(), level: 0.8, nerve: 1.7 });
    expect(rash.arrived).toBe(false);
    expect(rash.boat.aground || rash.boat.wrecked !== null).toBe(true);
    const steady = run('airfield', 'birk', { items: fullDeck(), level: 0.8 });
    expect(steady.arrived).toBe(true);
    expect(steady.lost).toEqual([]);
  });

  it('flat out down a high river she stays in the water, and a deck left loose is swept clean in the bends', () => {
    const items = fullDeck();
    const r = run('sands', 'inn', { items, level: 0.8, nerve: 1.7 });
    expect(r.arrived).toBe(true);
    expect(r.lost.length).toBeGreaterThan(4);
    const tied = fullDeck().map((it) => ({ ...it, strapped: true }));
    expect(run('sands', 'inn', { items: tied, level: 0.8, nerve: 1.7 }).lost).toEqual([]);
  });

  it('the same hand and the same river are no trouble with nothing aboard', () => {
    expect(run('airfield', 'birk', { level: 0.8, nerve: 1.7 }).arrived).toBe(true);
  });
});

describe('the helmsman', () => {
  it('knows where she is on a way, how much of it is left, and steers for a point a few lengths on', () => {
    const { boat, way } = cast('sands', 'inn');
    const on = onWay(boat, way);
    expect(on.at).toBeLessThan(3);
    expect(on.left).toBeGreaterThan(850);
    const ahead = Math.hypot(on.aim.x - boat.x, on.aim.z - boat.z);
    expect(ahead).toBeGreaterThan(12);
    expect(ahead).toBeLessThan(60);
  });

  it('counts the last of it straight to the sand, and steers for the beach itself', () => {
    const inn = PLACE_BY_ID.inn.landing!;
    const way = passage(PLACE_BY_ID.sands.landing!, inn);
    const end = way[way.length - 1];
    // off to one side of the way in: the way round by the offing is longer than the water between her and the sand
    const b = { x: inn.x - inn.ux * 30 - inn.uz * 25, z: inn.z - inn.uz * 30 + inn.ux * 25, made: 4 };
    const on = onWay(b, way);
    expect(on.left).toBeCloseTo(Math.hypot(end.x - b.x, end.z - b.z), 1);
    expect(on.aim).toBe(end);
  });

  it('eases her down before a bend, earlier with a full deck, and not at all on a straight reach', () => {
    const straight = Array.from({ length: 40 }, (_, i) => ({ x: 0, z: -i * 10 }));
    expect(waterLimit(straight, 0, SCOW, 0)).toBe(Infinity);
    // twenty metres of radius, a hundred metres on
    const bend = [...Array.from({ length: 21 }, (_, i) => ({ x: 0, z: -i * 5 })), ...Array.from({ length: 12 }, (_, i) => ({ x: 20 - 20 * Math.cos((i + 1) * 0.25), z: -100 - 20 * Math.sin((i + 1) * 0.25) }))];
    const light = waterLimit(bend, 0, SCOW, 0);
    const heavy = waterLimit(bend, 0, SCOW, 3600);
    expect(light).toBeLessThan(20);
    expect(heavy).toBeLessThan(light - 0.5);
    // nearer the bend there is less water to lose the way in
    expect(waterLimit(bend, 12, SCOW, 3600)).toBeLessThan(heavy);
  });

  it('puts the helm over toward the way and gives her engine from a standstill', () => {
    const { boat, way } = cast('sands', 'inn');
    const inp = helmsman(boat, way, SCOW, 0);
    expect(inp.lever).toBeGreaterThan(0.5);
    const aside = afloat(boat.x, boat.z, boat.yaw + 0.8, 0);
    expect(helmsman(aside, way, SCOW, 0).helm).toBeGreaterThan(0.5);
  });
});
