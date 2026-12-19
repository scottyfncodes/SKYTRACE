import { describe, expect, it } from 'vitest';
import { EMPTY, FLATBED, G, STOCK, bendSpeed, cgHeight, climb, climbSpeed, parkedTruck, rearShare, stepTruck, stoppingDistance, tipForce, type Footing, type Load, type TruckEnv, type TruckInput, type TruckState } from '../src/vehicle/truck';

const FULL: Load = { mass: 2400, long: 0, lat: 0 };
const SEALED = { mu: 0.9, roll: 0.015, sink: 0, rough: 0, loose: false };
const WET_GRAVEL = { mu: 0.42, roll: 0.03, sink: 0, rough: 0.1, loose: true };
const DIRT = { mu: 0.56, roll: 0.045, sink: 0, rough: 0.2, loose: true };
const MUD = { mu: 0.38, roll: 0.045, sink: 0.035, rough: 0.2, loose: true };

/** A plane of ground climbing north at `grade`, tilted down to the east at `cross`. */
function slab(surface: Omit<Footing, 'h' | 'water'>, grade = 0, cross = 0, edge?: (x: number, z: number) => number | null): TruckEnv {
  return {
    ground: (x, z) => {
      const drop = edge?.(x, z);
      const h = drop ?? 100 - z * grade - x * cross;
      return { ...surface, h, water: h < -0.35 };
    },
    obstacle: () => 0,
    rail: () => null,
  };
}
const idle: TruckInput = { steer: 0, throttle: 0, brake: 0, reverse: false };
const start = (env: TruckEnv, speed = 0): TruckState => ({ ...parkedTruck(0, 0, 0, env.ground(0, 0).h), brake: 0, vz: -speed, speed });
function run(s: TruckState, inp: TruckInput | ((s: TruckState, t: number) => TruckInput), seconds: number, env: TruckEnv, load: Load = EMPTY, until?: (s: TruckState) => boolean): TruckState {
  for (let t = 0; t < seconds; t += 1 / 60) {
    s = stepTruck(s, typeof inp === 'function' ? inp(s, t) : inp, 1 / 60, env, FLATBED, STOCK, load);
    if (s.wrecked || until?.(s)) break;
  }
  return s;
}

describe('the flatbed standing still', () => {
  it('stays where it is put on the flat, and on a gentle hill', () => {
    const flat = run(start(slab(SEALED)), idle, 3, slab(SEALED));
    expect(Math.hypot(flat.x, flat.z)).toBeLessThan(0.01);
    const gentle = run(start(slab(SEALED, 0.04)), idle, 3, slab(SEALED, 0.04));
    expect(Math.abs(gentle.z)).toBeLessThan(0.01);
  });

  it('rolls back down the bank if nobody is on the brakes, and the brakes hold it', () => {
    const bank = slab(SEALED, 0.12);
    const loose = run(start(bank), idle, 4, bank, FULL);
    expect(loose.z).toBeGreaterThan(1);
    expect(loose.speed).toBeLessThan(-0.5);
    const held = run(start(bank), { ...idle, brake: 1 }, 4, bank, FULL);
    expect(Math.abs(held.z)).toBeLessThan(0.01);
  });
});

describe('the flatbed going', () => {
  it('tops out on the flat a little under a hundred, and is slower with a full bed up the bank', () => {
    const flat = slab(SEALED);
    const empty = run(start(flat), { ...idle, throttle: 1 }, 40, flat);
    expect(empty.speed * 3.6).toBeGreaterThan(85);
    expect(empty.speed * 3.6).toBeLessThan(105);
    const bank = slab(SEALED, 0.12);
    const light = run(start(bank), { ...idle, throttle: 1 }, 40, bank);
    const heavy = run(start(bank), { ...idle, throttle: 1 }, 40, bank, FULL);
    expect(heavy.speed).toBeLessThan(light.speed * 0.8);
    expect(heavy.speed).toBeGreaterThan(8);
    // and the sum that says so on the load sheet agrees with the truck
    expect(Math.abs(climbSpeed(FLATBED, STOCK, FULL, SEALED, 0.12) - heavy.speed)).toBeLessThan(1.5);
  });

  it('takes longer to stop with a full bed, and the sum agrees with the truck', () => {
    const flat = slab(SEALED);
    const stop = (load: Load): number => run(start(flat, 16), { ...idle, brake: 1 }, 20, flat, load, (s) => s.speed === 0).odo;
    const empty = stop(EMPTY);
    const full = stop(FULL);
    expect(full).toBeGreaterThan(empty * 1.5);
    expect(Math.abs(stoppingDistance(FLATBED, STOCK, FULL, SEALED, 16) - full)).toBeLessThan(3);
    expect(Math.abs(stoppingDistance(FLATBED, STOCK, EMPTY, SEALED, 16) - empty)).toBeLessThan(3);
  });

  it('downhill in the wet the brakes do less: the grade takes its share of the grip', () => {
    const sum = stoppingDistance(FLATBED, STOCK, FULL, MUD, 12, -0.16);
    expect(sum).toBeGreaterThan(stoppingDistance(FLATBED, STOCK, FULL, DIRT, 12, -0.16) * 1.1);
    const hill = slab(MUD, 0.16);
    // pointing down it: yaw pi faces south, the low side
    const s = run({ ...parkedTruck(0, 0, Math.PI, 100), brake: 0, vz: 12, speed: 12 }, { ...idle, brake: 1 }, 30, hill, FULL, (x) => x.speed === 0);
    expect(Math.abs(s.odo - sum)).toBeLessThan(4);
    // the wheels were locked on the way: it was sliding
    expect(run({ ...parkedTruck(0, 0, Math.PI, 100), brake: 0, vz: 12, speed: 12 }, { ...idle, brake: 1 }, 0.5, hill, FULL).skid).toBeGreaterThan(0);
  });

  it('spins its wheels where it is asked for more than they grip', () => {
    const mud = slab(MUD);
    const s = run(start(mud), { ...idle, throttle: 1 }, 0.5, mud);
    expect(s.spin).toBeGreaterThan(0.3);
    const road = run(start(slab(SEALED)), { ...idle, throttle: 0.4 }, 0.5, slab(SEALED));
    expect(road.spin).toBe(0);
  });

  it('carries more of its weight on the driven wheels with a load, and more still uphill', () => {
    expect(rearShare(FLATBED, FULL, 0)).toBeGreaterThan(rearShare(FLATBED, EMPTY, 0));
    expect(rearShare(FLATBED, FULL, 0.12)).toBeGreaterThan(rearShare(FLATBED, FULL, 0));
    expect(rearShare(FLATBED, { ...FULL, long: 0.8 }, 0)).toBeGreaterThan(rearShare(FLATBED, { ...FULL, long: -0.8 }, 0));
  });

  it('in the mud an empty truck spins on the steepest of the forest track, and weight over the back wheels gets up it', () => {
    expect(climb(FLATBED, STOCK, EMPTY, MUD, 0.16)).toEqual({ speed: 0, stall: 'grip' });
    expect(climb(FLATBED, STOCK, FULL, MUD, 0.16).stall).toBeNull();
    expect(climbSpeed(FLATBED, STOCK, FULL, MUD, 0.16)).toBeGreaterThan(3);
    // dry, either goes up
    expect(climbSpeed(FLATBED, STOCK, EMPTY, DIRT, 0.16)).toBeGreaterThan(8);
    expect(climbSpeed(FLATBED, STOCK, FULL, DIRT, 0.16)).toBeGreaterThan(5);
  });

  it('piled far past what it is rated for, it is the engine that gives out, and no run-up cures that', () => {
    const piled: Load = { mass: 9600, long: 0, lat: 0 };
    expect(climb(FLATBED, STOCK, piled, DIRT, 0.16)).toEqual({ speed: 0, stall: 'pull' });
    expect(climb(FLATBED, STOCK, piled, DIRT, 0.04).stall).toBeNull();
  });

  it('reverses when asked, and no faster than a crawl', () => {
    const flat = slab(SEALED);
    const s = run(start(flat), { ...idle, throttle: 1, reverse: true }, 12, flat);
    expect(s.z).toBeGreaterThan(5);
    expect(s.speed).toBeLessThan(0);
    expect(-s.speed).toBeLessThanOrEqual(FLATBED.reverse + 0.2);
  });
});

describe('the flatbed in a bend', () => {
  const swerve = (surface: Omit<Footing, 'h' | 'water'>, load: Load, speed: number, seconds = 4): TruckState => run(start(slab(surface), speed), { ...idle, steer: 1, throttle: 0.4 }, seconds, slab(surface), load);

  it('turns the way it is steered', () => {
    const s = run(start(slab(SEALED), 8), { ...idle, steer: 0.5, throttle: 0.3 }, 2, slab(SEALED));
    expect(s.x).toBeGreaterThan(2);
    expect(s.yaw).toBeLessThan(-0.2);
  });

  it('empty, it holds a sealed road at full lock', () => {
    const s = swerve(SEALED, EMPTY, 18);
    expect(s.wrecked).toBeNull();
    expect(s.tip).toBe(0);
  });

  it('with a full bed the weight sits high: full lock at speed on a sealed road puts it over', () => {
    expect(cgHeight(FLATBED, FULL)).toBeGreaterThan(cgHeight(FLATBED, EMPTY) * 1.5);
    expect(tipForce(FLATBED, FULL)).toBeLessThan(0.9 * G);
    const s = swerve(SEALED, FULL, 18);
    expect(s.wrecked).toBe('rolled');
  });

  it('gives warning first: the inside wheels lift, and easing off sets them down again', () => {
    let lifted = false;
    const s = run(start(slab(SEALED), 18), (x) => {
      if (x.tip > 0.25) lifted = true;
      return { ...idle, steer: lifted ? 0 : 1, throttle: 0.3 };
    }, 6, slab(SEALED), FULL);
    expect(lifted).toBe(true);
    expect(s.wrecked).toBeNull();
    expect(s.tip).toBe(0);
  });

  it('on wet gravel the tyres let go before it tips: it slides wide instead', () => {
    const s = swerve(WET_GRAVEL, FULL, 18, 2);
    expect(s.wrecked).toBeNull();
    expect(s.tip).toBe(0);
    expect(s.skid).toBeGreaterThan(0.2);
    // and runs wider than the same bend on a sealed road with nothing aboard
    const grip = swerve(SEALED, EMPTY, 18, 2);
    expect(Math.abs(s.yaw)).toBeLessThan(Math.abs(grip.yaw));
  });

  it('weight to one side tips it sooner that way, and later the other', () => {
    const right: Load = { ...FULL, lat: 0.8 };
    expect(tipForce(FLATBED, right, 1)).toBeLessThan(tipForce(FLATBED, FULL, 1));
    expect(tipForce(FLATBED, right, -1)).toBeGreaterThan(tipForce(FLATBED, FULL, -1));
  });

  it('a slower bend is the answer: the speed a bend allows grows with its radius and shrinks with the load', () => {
    expect(bendSpeed(FLATBED, FULL, 0.9, 26)).toBeLessThan(bendSpeed(FLATBED, EMPTY, 0.9, 26));
    expect(bendSpeed(FLATBED, FULL, 0.9, 100)).toBeGreaterThan(bendSpeed(FLATBED, FULL, 0.9, 26) * 1.8);
    // loaded on a sealed road it is the tipping that sets the limit; on wet gravel, the grip
    expect(bendSpeed(FLATBED, FULL, 0.9, 50)).toBeCloseTo(Math.sqrt(tipForce(FLATBED, FULL) * 50), 5);
    expect(bendSpeed(FLATBED, FULL, 0.42, 50)).toBeCloseTo(Math.sqrt(0.42 * G * 50), 5);
  });

  it('across a hillside it leans downhill, and steep enough it goes over standing still', () => {
    const side = slab(SEALED, 0, 0.3);
    const s = run(start(side), { ...idle, brake: 1 }, 2, side, FULL);
    expect(s.roll).toBeGreaterThan(0.2);
    expect(s.wrecked).toBeNull();
    const cliff = slab(SEALED, 0, 0.75);
    expect(run(start(cliff), { ...idle, brake: 1 }, 6, cliff, FULL).wrecked).toBe('rolled');
  });
});

describe('the flatbed coming to grief', () => {
  it('driven off a drop, it falls, and far enough breaks it', () => {
    const ledge = (drop: number): TruckEnv => slab(SEALED, 0, 0, (_x, z) => (z < -20 ? 100 - drop : null));
    const low = run(start(ledge(1.2), 10), { ...idle, throttle: 0.3 }, 5, ledge(1.2));
    expect(low.wrecked).toBeNull();
    expect(low.onGround).toBe(true);
    const high = run(start(ledge(9), 10), { ...idle, throttle: 0.3 }, 5, ledge(9));
    expect(high.wrecked).toBe('fell');
  });

  it('is lost in deep water', () => {
    const river = slab(SEALED, 0, 0, (_x, z) => (z < -20 ? -2 : null));
    expect(run(start(river, 6), { ...idle, throttle: 0.3 }, 8, river).wrecked).toBe('water');
  });

  it('stops against a tree at a crawl and is wrecked by one at speed', () => {
    const wood = (): TruckEnv => ({ ...slab(SEALED), obstacle: (_x, z) => (z < -20 ? 8 : 0) });
    const slow = run(start(wood(), 4), { ...idle, throttle: 0.15 }, 6, wood());
    expect(slow.wrecked).toBeNull();
    expect(slow.z).toBeGreaterThan(-20);
    expect(run(start(wood(), 16), { ...idle, throttle: 0.5 }, 6, wood()).wrecked).toBe('trees');
  });

  it('keeps to a bridge: the rails turn it back', () => {
    const deck: TruckEnv = { ...slab(SEALED), rail: (x, z, clear) => (Math.abs(x) > 4 - clear ? { x: Math.sign(x) * (4 - clear), z } : null) };
    const s = run(start(deck, 10), { ...idle, steer: 0.4, throttle: 0.3 }, 3, deck);
    expect(Math.abs(s.x)).toBeLessThanOrEqual(4 - FLATBED.track / 2);
    expect(s.wrecked).toBeNull();
  });
});
