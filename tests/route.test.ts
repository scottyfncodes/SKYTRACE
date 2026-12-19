import { describe, expect, it } from 'vitest';
import { EASY_BRAKE, bendLimit, chauffeur, stretches, survey, type Stretch } from '../src/freight/route';
import { FLATBED, STOCK, bendSpeed, type Load } from '../src/vehicle/truck';
import { getRoads } from '../src/world/terrain';
import { PLACE_BY_ID, type PlaceId } from '../src/world/worldData';

const roads = getRoads();
const EMPTY: Load = { mass: 0, long: 0, lat: 0 };
const FULL: Load = { mass: 2400, long: 0, lat: 0 };
const way = (from: PlaceId, to: PlaceId): Stretch[] => stretches(roads, roads.route(PLACE_BY_ID[from].yard!, PLACE_BY_ID[to].yard!));
const straight = (at: number, over: Partial<Stretch> = {}): Stretch => ({ at, surface: 'sealed', grade: 0, radius: Infinity, ...over });

describe('a way, as the stretches a driver meets', () => {
  it('runs the length of the road, in order, on the surfaces it is made of', () => {
    const w = way('airfield', 'quarry');
    expect(w[w.length - 1].at).toBeCloseTo(roads.distance(PLACE_BY_ID.airfield.yard!, PLACE_BY_ID.quarry.yard!), -1);
    for (let i = 1; i < w.length; i++) expect(w[i].at).toBeGreaterThan(w[i - 1].at);
    expect(new Set(w.map((s) => s.surface))).toEqual(new Set(['sealed']));
    expect(new Set(way('quarry', 'mine').map((s) => s.surface))).toEqual(new Set(['gravel']));
    expect(way('village', 'sawmill').some((s) => s.surface === 'dirt')).toBe(true);
  });

  it('knows a hill by the way it is driven: up one way is down the other', () => {
    const down = survey(way('quarry', 'mine'), FLATBED, STOCK, EMPTY, 0)!;
    const up = survey(way('mine', 'quarry'), FLATBED, STOCK, EMPTY, 0)!;
    expect(down.down).toBeGreaterThan(0.08);
    expect(up.up).toBeCloseTo(down.down, 2);
    expect(up.length).toBeCloseTo(down.length, 0);
  });

  it('counts the turn from one road onto another as a bend, though neither road bends there', () => {
    // the forest track leaves the sealed road at a junction
    const w = way('village', 'sawmill');
    const junction = w.findIndex((s) => s.surface === 'dirt');
    const near = w.slice(Math.max(0, junction - 3), junction + 3);
    expect(Math.min(...near.map((s) => s.radius))).toBeLessThan(40);
  });

  it('never calls the step between two roads a hill', () => {
    for (const [a, b] of [['village', 'sawmill'], ['airfield', 'mine'], ['sawmill', 'quarry']] as const) for (const s of way(a, b)) expect(Math.abs(s.grade), `${a} ${b} at ${Math.round(s.at)}`).toBeLessThan(0.2);
  });
});

describe('what a way asks of this load in this weather', () => {
  it('is nothing to survey when there is no way', () => {
    expect(survey([], FLATBED, STOCK, EMPTY, 0)).toBeNull();
  });

  it('takes longer to stop, and slower through the bends, with a full bed', () => {
    const w = way('quarry', 'airfield');
    const light = survey(w, FLATBED, STOCK, EMPTY, 0)!;
    const heavy = survey(w, FLATBED, STOCK, FULL, 0)!;
    expect(heavy.stop).toBeGreaterThan(light.stop * 1.3);
    expect(heavy.bend).toBeLessThan(light.bend);
    expect(heavy.climb).toBeLessThan(light.climb);
    expect(heavy.stall).toBeNull();
  });

  it('takes longer to stop in the rain, and names the surface with the least grip today', () => {
    const w = way('village', 'sawmill');
    const dry = survey(w, FLATBED, STOCK, FULL, 0)!;
    const wet = survey(w, FLATBED, STOCK, FULL, 1)!;
    // (mud drags at the wheels as well as sliding under them: it is longer, not twice as long)
    expect(wet.stop).toBeGreaterThan(dry.stop * 1.1);
    expect(dry.worst).toBe('dirt');
    expect(wet.worst).toBe('dirt');
    expect(survey(way('airfield', 'village'), FLATBED, STOCK, FULL, 1)!.worst).toBe('sealed');
  });

  it('measures the stop from the speed it is asked about', () => {
    const w = [straight(100)];
    const from60 = survey(w, FLATBED, STOCK, EMPTY, 0)!.stop;
    const from30 = survey(w, FLATBED, STOCK, EMPTY, 0, 30 / 3.6)!.stop;
    expect(from60 / from30).toBeCloseTo(4, 1);
  });

  it('says when an empty truck will spin on the forest track in the mud, and that mud tyres or a load cure it', () => {
    const w = way('village', 'sawmill');
    expect(survey(w, FLATBED, STOCK, EMPTY, 0)!.stall).toBeNull();
    const mud = survey(w, FLATBED, STOCK, EMPTY, 1)!;
    expect(mud.climb).toBe(0);
    expect(mud.stall).toBe('grip');
    expect(survey(w, FLATBED, { ...STOCK, grip: 1.18 }, { mass: 800, long: 0, lat: 0 }, 1)!.stall).toBeNull();
    expect(survey(w, FLATBED, STOCK, FULL, 1)!.stall).toBeNull();
    // the track goes over a crest: it is the same story coming back
    expect(survey(way('sawmill', 'village'), FLATBED, STOCK, EMPTY, 1)!.stall).toBe('grip');
    // and no story at all on the made roads
    expect(survey(way('mine', 'quarry'), FLATBED, STOCK, EMPTY, 1)!.stall).toBeNull();
    expect(survey(way('airfield', 'quarry'), FLATBED, STOCK, EMPTY, 1)!.stall).toBeNull();
  });

  it('says when it is piled too high for the engine, which is the one to hear about', () => {
    const piled: Load = { mass: 9600, long: 0, lat: 0 };
    expect(survey(way('village', 'sawmill'), FLATBED, STOCK, piled, 0)!.stall).toBe('pull');
    expect(survey(way('village', 'sawmill'), FLATBED, STOCK, piled, 1)!.stall).toBe('pull');
  });
});

describe('how fast it can be going and still make what is ahead', () => {
  it('is as fast as it likes on a straight road', () => {
    expect(bendLimit([straight(50), straight(120)], FLATBED, FULL, 0)).toBe(Infinity);
  });

  it('is the bend\'s own speed at the bend, and more the further off it is', () => {
    const r = 30;
    const at = bendSpeed(FLATBED, FULL, 0.9, r);
    expect(bendLimit([straight(0.01, { radius: r })], FLATBED, FULL, 0)).toBeCloseTo(at, 1);
    const off = bendLimit([straight(40), straight(80, { radius: r })], FLATBED, FULL, 0);
    expect(off).toBeCloseTo(Math.sqrt(at * at + 2 * EASY_BRAKE * 80), 5);
    expect(bendLimit([straight(40), straight(140, { radius: r })], FLATBED, FULL, 0)).toBeGreaterThan(off);
  });

  it('is lower with a load, in the rain, and when the bend is at the foot of a hill', () => {
    const w = [straight(60), straight(90, { radius: 30 })];
    const base = bendLimit(w, FLATBED, EMPTY, 0);
    expect(bendLimit(w, FLATBED, FULL, 0)).toBeLessThan(base);
    expect(bendLimit(w, FLATBED, EMPTY, 1)).toBeLessThan(base);
    expect(bendLimit([straight(60), straight(90, { radius: 30, grade: -0.12 })], FLATBED, EMPTY, 0)).toBeLessThan(base);
    // weight to one side goes over sooner
    expect(bendLimit(w, FLATBED, { ...FULL, lat: 0.8 }, 0)).toBeLessThan(bendLimit(w, FLATBED, FULL, 0));
  });

  it('counts mud tyres on loose ground and not on the sealed road', () => {
    const gravel = [straight(60, { surface: 'gravel' }), straight(90, { surface: 'gravel', radius: 20 })];
    expect(bendLimit(gravel, FLATBED, EMPTY, 1, 1.18)).toBeGreaterThan(bendLimit(gravel, FLATBED, EMPTY, 1));
    const sealed = [straight(60), straight(90, { radius: 20 })];
    expect(bendLimit(sealed, FLATBED, EMPTY, 1, 1.18)).toBe(bendLimit(sealed, FLATBED, EMPTY, 1));
  });

  it('does not look further than it is asked to', () => {
    const w = [straight(100), straight(200, { radius: 15 })];
    expect(bendLimit(w, FLATBED, FULL, 0)).toBe(Infinity);
    expect(bendLimit(w, FLATBED, FULL, 0, 1, 250)).toBeLessThan(40);
  });
});

describe('the hired hand at the wheel', () => {
  const north = { x: 0, z: 0, yaw: 0, speed: 0 };
  const road = Array.from({ length: 30 }, (_, i) => ({ x: 0, z: -i * 10 }));
  const far = { x: 0, z: -290 };

  it('pulls away up the road, and holds a speed once there', () => {
    const go = chauffeur(north, road, far, Infinity, 14);
    expect(go.throttle).toBeGreaterThan(0.5);
    expect(go.brake).toBe(0);
    expect(Math.abs(go.steer)).toBeLessThan(0.01);
    const cruising = chauffeur({ ...north, speed: 20 }, road, far, Infinity, 14);
    expect(cruising.throttle).toBe(0);
    expect(cruising.brake).toBe(0);
  });

  it('steers toward the road ahead: right for a road that goes right', () => {
    const bends = [{ x: 0, z: 0 }, { x: 0, z: -10 }, { x: 8, z: -18 }, { x: 18, z: -22 }, { x: 30, z: -22 }];
    // turning right is steer toward the positive
    expect(chauffeur({ ...north, speed: 8 }, bends, { x: 200, z: -22 }, Infinity, 14).steer).toBeGreaterThan(0.2);
    const left = bends.map((p) => ({ x: -p.x, z: p.z }));
    expect(chauffeur({ ...north, speed: 8 }, left, { x: -200, z: -22 }, Infinity, 14).steer).toBeLessThan(-0.2);
  });

  it('brakes for a bend it is told is coming, at a share of what the bend allows', () => {
    const fast = { ...north, speed: 18 };
    expect(chauffeur(fast, road, far, 12, 14).brake).toBeGreaterThan(0.1);
    expect(chauffeur(fast, road, far, 12, 14).throttle).toBe(0);
    // with more nerve the same bend needs no brake at a lower speed
    expect(chauffeur({ ...north, speed: 10 }, road, far, 12, 14, 0.95).brake).toBe(0);
    expect(chauffeur({ ...north, speed: 10 }, road, far, 12, 14, 0.6).brake).toBeGreaterThan(0);
  });

  it('slows as the goal comes up, and stands on the brake once it is on it', () => {
    const near = { x: 0, z: -20 };
    const coming = chauffeur({ ...north, speed: 12 }, road, near, Infinity, 14);
    expect(coming.brake).toBeGreaterThan(0.2);
    const rolling = chauffeur({ ...north, speed: 1.5 }, road, { x: 0, z: -6 }, Infinity, 14);
    expect(rolling.throttle).toBe(0);
    expect(rolling.brake).toBeGreaterThan(0.3);
    const there = chauffeur({ ...north, speed: 0.2 }, road, { x: 0, z: -6 }, Infinity, 14);
    expect(there).toMatchObject({ throttle: 0, brake: 0.6, reverse: false });
  });
});
