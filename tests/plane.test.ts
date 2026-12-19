import { describe, expect, it } from 'vitest';
import { trimWords } from '../src/freight/cargo';
import { SURFACE } from '../src/freight/field';
import { EMPTY, GEAR, HERON, LAT_TRIM, LIFT_POWER, STOCK, leanOf, landingRun, parked, speeds, stepPlane, takeoffRun, type Load, type PlaneEnv, type PlaneInput, type PlaneState } from '../src/vehicle/plane';

const FLAT: PlaneEnv = { height: () => 0, obstacle: () => 0, ground: () => SURFACE.tarmac, air: () => ({ x: 0, y: 0, z: 0 }) };
const DT = 1 / 60;
const hands = (over: Partial<PlaneInput> = {}): PlaneInput => ({ roll: 0, pitch: 0, throttle: 1, throttleDelta: 0, assist: false, ...over });

/** In the air, level, at a speed and height. */
function flying(speed: number, agl: number, over: Partial<PlaneState> = {}): PlaneState {
  return { ...parked(0, 0, 0, 0), onGround: false, speed, y: agl + GEAR, agl, pitch: 0, throttle: 0.6, ...over };
}

function run(p: PlaneState, seconds: number, inp: PlaneInput | ((p: PlaneState) => PlaneInput), env = FLAT, load: Load = EMPTY): PlaneState {
  for (let i = 0; i < seconds * 60 && !p.crashed; i++) p = stepPlane(p, typeof inp === 'function' ? inp(p) : inp, DT, env, HERON, STOCK, load);
  return p;
}

describe('weight', () => {
  const full: Load = { mass: 400, long: 0, lat: 0 };

  it('takes a longer run to get off, and a longer one again from soft ground', () => {
    const light = takeoffRun(HERON, STOCK, EMPTY, SURFACE.tarmac);
    const heavy = takeoffRun(HERON, STOCK, full, SURFACE.tarmac);
    expect(light).toBeGreaterThan(25);
    expect(light).toBeLessThan(80);
    expect(heavy).toBeGreaterThan(light * 1.8);
    expect(takeoffRun(HERON, STOCK, full, SURFACE.sand)).toBeGreaterThan(heavy * 1.2);
  });

  it('flies faster before it flies at all', () => {
    expect(speeds(HERON, full).stall).toBeGreaterThan(speeds(HERON, EMPTY).stall * 1.2);
  });

  it('takes longer to stop', () => {
    expect(landingRun(HERON, STOCK, full, SURFACE.grass)).toBeGreaterThan(landingRun(HERON, STOCK, EMPTY, SURFACE.grass) * 1.3);
  });

  it('climbs worse', () => {
    const climb = (load: Load): number => run(flying(26, 100), 30, hands({ pitch: 0.4 }), FLAT, load).y;
    expect(climb(EMPTY)).toBeGreaterThan(climb(full) + 20);
  });
});

describe('wind and slope on the run', () => {
  it('a headwind shortens it, a tailwind lengthens it', () => {
    const still = takeoffRun(HERON, STOCK, EMPTY, SURFACE.grass);
    expect(takeoffRun(HERON, STOCK, EMPTY, SURFACE.grass, 6)).toBeLessThan(still * 0.6);
    expect(takeoffRun(HERON, STOCK, EMPTY, SURFACE.grass, -4)).toBeGreaterThan(still * 1.3);
  });

  it('downhill shortens it, uphill lengthens it', () => {
    const level = takeoffRun(HERON, STOCK, { mass: 300, long: 0, lat: 0 }, SURFACE.grass);
    expect(takeoffRun(HERON, STOCK, { mass: 300, long: 0, lat: 0 }, SURFACE.grass, 0, -0.08)).toBeLessThan(level);
    expect(takeoffRun(HERON, STOCK, { mass: 300, long: 0, lat: 0 }, SURFACE.grass, 0, 0.08)).toBeGreaterThan(level * 1.2);
  });

  it('landing uphill stops shorter', () => {
    expect(landingRun(HERON, STOCK, EMPTY, SURFACE.grass, 0, 0.1)).toBeLessThan(landingRun(HERON, STOCK, EMPTY, SURFACE.grass) * 0.85);
  });
});

describe('balance', () => {
  it('nose-heavy needs more speed before it will come off; tail-heavy comes off early and stalls sooner', () => {
    const even = speeds(HERON, { mass: 300, long: 0, lat: 0 });
    const nose = speeds(HERON, { mass: 300, long: -0.7, lat: 0 });
    const tail = speeds(HERON, { mass: 300, long: 0.7, lat: 0 });
    expect(nose.rotate).toBeGreaterThan(even.rotate * 1.1);
    expect(tail.rotate).toBeLessThan(even.rotate);
    expect(tail.stall).toBeGreaterThan(even.stall);
  });

  it('a nose-heavy aeroplane will not lift its nose as far', () => {
    const pitchOf = (long: number): number => run(flying(30, 200), 2, hands({ pitch: 1 }), FLAT, { mass: 300, long, lat: 0 }).pitch;
    expect(pitchOf(-0.9)).toBeLessThan(pitchOf(0) * 0.75);
  });

  it('a load down one side leans it that way, hands off', () => {
    const p = run(flying(30, 200), 3, hands(), FLAT, { mass: 300, long: 0, lat: 0.8 });
    expect(p.roll).toBeGreaterThan(0.1);
    expect(run(flying(30, 200), 3, hands(), FLAT, { mass: 300, long: 0, lat: -0.8 }).roll).toBeLessThan(-0.1);
  });

  it('a single load in a two-abreast hold is trimmed out: what the load sheet calls balanced flies straight', () => {
    const p = run(flying(30, 200), 5, hands(), FLAT, { mass: 120, long: 0, lat: LAT_TRIM });
    expect(Math.abs(p.roll)).toBe(0);
    expect(Math.abs(p.yaw)).toBe(0);
    expect(Math.abs(leanOf({ mass: 120, long: 0, lat: -LAT_TRIM }))).toBe(0);
    expect(trimWords({ long: 0, lat: LAT_TRIM })).toBe('Balanced');
    expect(trimWords({ long: 0, lat: LAT_TRIM + 0.01 })).toBe('Heavy to the right');
  });
});

describe('the ground', () => {
  it('stays put with the lever at idle, and rolls when it is opened', () => {
    expect(run(parked(0, 0, 0, 0), 2, hands({ throttle: 0 })).gs).toBe(0);
    expect(run(parked(0, 0, 0, 0), 2, hands({ throttle: 1 })).gs).toBeGreaterThan(5);
  });

  it('leaves the ground only under power', () => {
    const fast = { ...parked(0, 0, 0, 0), gs: speeds(HERON, EMPTY).stall * 1.4 };
    const idle = stepPlane(fast, hands({ throttle: LIFT_POWER - 0.05, pitch: 1 }), DT, FLAT);
    expect(idle.onGround).toBe(true);
    const powered = stepPlane(fast, hands({ throttle: 1, pitch: 1 }), DT, FLAT);
    expect(powered.onGround).toBe(false);
    expect(powered.event).toEqual({ type: 'liftoff' });
  });

  it('brakes harder on tarmac than on sand, but sand drags from the start', () => {
    const rolling = (ground: PlaneEnv['ground'], throttle: number): number => run({ ...parked(0, 0, 0, 0), gs: 15 }, 1, hands({ throttle }), { ...FLAT, ground }).gs;
    // lever back: the brakes are on
    expect(rolling(() => SURFACE.tarmac, 0)).toBeLessThan(rolling(() => SURFACE.sand, 0) + 2);
    // lever just off the brake: only the surface slows it
    expect(rolling(() => SURFACE.sand, 0.1)).toBeLessThan(rolling(() => SURFACE.tarmac, 0.1) - 0.5);
  });

  it('reports what the cargo feels: thrown aft under power, forward under braking', () => {
    expect(stepPlane({ ...parked(0, 0, 0, 0), gs: 3 }, hands({ throttle: 1 }), DT, FLAT).aLong).toBeGreaterThan(1.6);
    expect(stepPlane({ ...parked(0, 0, 0, 0), gs: 15 }, hands({ throttle: 0 }), DT, FLAT).aLong).toBeLessThan(-1.6);
  });
});

describe('arrivals', () => {
  it('a gentle arrival is a touchdown that reports how hard and how sideways', () => {
    const p = run(flying(17, 1.2, { throttle: 0 }), 4, hands({ throttle: 0, pitch: 0.05 }));
    expect(p.crashed).toBeNull();
    expect(p.onGround).toBe(true);
  });

  it('flown into the ground is a wreck', () => {
    const p = run(flying(30, 20, { pitch: -0.2 }), 5, hands({ pitch: -0.6 }));
    expect(p.crashed).not.toBeNull();
    expect(['hard', 'nose']).toContain(p.crashed);
  });

  it('a wing down at the ground is a wreck', () => {
    const p = run(flying(22, 2), 4, hands({ roll: 1, pitch: -0.1, throttle: 0.2 }));
    expect(p.crashed).toBe('wing');
  });

  it('trees and water are wrecks', () => {
    expect(run(flying(25, 6), 3, hands({ pitch: 0 }), { ...FLAT, obstacle: () => 12 }).crashed).toBe('trees');
    expect(run(flying(17, 1, { throttle: 0 }), 4, hands({ throttle: 0 }), { ...FLAT, ground: () => ({ roll: 0.5, brake: 0, rough: 1, water: true }) }).crashed).toBe('water');
  });

  it('landing assist will not let the last few metres be flown straight in', () => {
    const dive = (assist: boolean): PlaneState => run(flying(20, 6, { throttle: 0, pitch: -0.15 }), 4, hands({ throttle: 0, pitch: -1, assist }));
    expect(dive(false).crashed).not.toBeNull();
    expect(dive(true).crashed).toBeNull();
  });

  it('a stronger undercarriage survives what the stock one does not', () => {
    // dropped on by sinking air, harder than the stock legs will take
    const env: PlaneEnv = { ...FLAT, air: () => ({ x: 0, y: -(HERON.crashVs + 0.8), z: 0 }) };
    const drop = (gear: number): PlaneState => {
      let p = flying(20, 2);
      for (let i = 0; i < 240 && !p.event; i++) p = stepPlane(p, hands(), DT, env, HERON, { thrust: 1, soft: 1, gear });
      return p;
    };
    expect(drop(1).crashed).toBe('hard');
    expect(drop(1.4).crashed).toBeNull();
  });
});

describe('the air', () => {
  it('stalls when it is flown too slowly: the nose drops and it sinks', () => {
    const p = run(flying(15, 300, { throttle: 0 }), 5, hands({ throttle: 0, pitch: 1 }));
    expect(p.stall).toBeGreaterThan(0.5);
    expect(p.vy).toBeLessThan(-2);
  });

  it('with the lever back it comes down steeply without gaining speed', () => {
    const p = run(flying(20, 300, { throttle: 0 }), 8, hands({ throttle: 0, pitch: -0.25 }));
    expect(p.vy).toBeLessThan(-2);
    expect(p.speed).toBeLessThan(26);
  });

  it('is carried by the wind', () => {
    const p = run(flying(25, 200), 4, hands(), { ...FLAT, air: () => ({ x: 6, y: 0, z: 0 }) });
    expect(p.x).toBeGreaterThan(20);
  });

  it('is turned back at the edge of the valley', () => {
    const p = run(flying(30, 200, { z: -HERON.bounds + 60 }), 20, hands());
    expect(Math.abs(p.z)).toBeLessThanOrEqual(HERON.bounds + 0.001);
    expect(p.vz).toBeGreaterThan(0);
  });

  it('is the same flight every time', () => {
    const a = run(flying(25, 100), 5, (p) => hands({ roll: Math.sin(p.x * 0.1), pitch: 0.2 }));
    const b = run(flying(25, 100), 5, (p) => hands({ roll: Math.sin(p.x * 0.1), pitch: 0.2 }));
    expect(a).toEqual(b);
  });
});
