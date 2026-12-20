import { describe, expect, it } from 'vitest';
import { SCOW, STOCK, afloat, carry, draughtOf, freeboardOf, listOf, stepBoat, topSpeed, trimOf, turningCircle, type BoatEnv, type BoatEvent, type BoatInput, type BoatState, type BoatTune } from '../src/vehicle/boat';
import { basinMile, riverPoint, streamSpeed } from '../src/world/river';
import { PLACE_BY_ID } from '../src/world/worldData';
import { water } from './helpers/helm';

type Load = { mass: number; long: number; lat: number };
const EMPTY: Load = { mass: 0, long: 0, lat: 0 };
const FULL: Load = { mass: SCOW.rated, long: 0, lat: 0 };

/** Deep still water with nothing in it. */
const pond = (over: Partial<BoatEnv> = {}): BoatEnv => ({ bed: () => -6, level: 0, stream: () => ({ x: 0, z: 0 }), wind: { x: 0, z: 0 }, chop: () => 0, pier: () => false, ...over });

function sail(b: BoatState, env: BoatEnv, inp: BoatInput | ((b: BoatState) => BoatInput), seconds: number, load: Load = EMPTY, tune: BoatTune = STOCK): BoatEvent[] {
  const events: BoatEvent[] = [];
  for (let i = 0; i < seconds * 60 && !b.wrecked; i++) {
    stepBoat(b, typeof inp === 'function' ? inp(b) : inp, 1 / 60, env, SCOW, tune, load);
    if (b.event) events.push(b.event);
  }
  return events;
}
const AHEAD: BoatInput = { helm: 0, lever: 1 };
const STOP: BoatInput = { helm: 0, lever: 0 };
const ASTERN: BoatInput = { helm: 0, lever: -1 };
const underWay = (load: Load = EMPTY, lever = 1): BoatState => {
  const b = afloat(0, 0, 0, 0);
  sail(b, pond(), { helm: 0, lever }, 40, load);
  return b;
};
/** Off the sand at Varrow Sands, bow to the beach. */
const offSands = (out = 40): BoatState => {
  const a = PLACE_BY_ID.sands.landing!;
  return afloat(a.x - a.ux * out, a.z - a.uz * out, Math.atan2(-a.ux, -a.uz), 0);
};

describe('the scow under way', () => {
  it('works up to about forty kilometres an hour light, and less with a full deck', () => {
    expect(topSpeed(SCOW, STOCK, 0) * 3.6).toBeGreaterThan(36);
    expect(topSpeed(SCOW, STOCK, 0) * 3.6).toBeLessThan(42);
    expect(topSpeed(SCOW, STOCK, SCOW.rated)).toBeLessThan(topSpeed(SCOW, STOCK, 0) - 1);
    expect(topSpeed(SCOW, { thrust: 1.25, hull: 1 }, SCOW.rated)).toBeGreaterThan(topSpeed(SCOW, STOCK, SCOW.rated));
    expect(underWay().made).toBeGreaterThan(topSpeed(SCOW, STOCK, 0) - 1.2);
    expect(underWay(FULL).made).toBeLessThan(underWay().made - 0.8);
  });

  it('has no brakes: with the engine stopped she carries her way a long way, further when she is heavy', () => {
    const b = underWay();
    const from = b.z;
    sail(b, pond(), STOP, 10);
    expect(b.made).toBeGreaterThan(4);
    expect(from - b.z).toBeGreaterThan(55);
    expect(carry(SCOW, 0, 8)).toBeGreaterThan(200);
    expect(carry(SCOW, SCOW.rated, 8)).toBeGreaterThan(carry(SCOW, 0, 8) * 1.15);
  });

  it('is stopped by going astern, in a few lengths, and then goes backwards', () => {
    const b = underWay();
    const from = b.z;
    let stopped = -1;
    for (let i = 0; i < 600 && stopped < 0; i++) {
      stepBoat(b, ASTERN, 1 / 60, pond());
      if (b.speed <= 0) stopped = from - b.z;
    }
    expect(stopped).toBeGreaterThan(15);
    expect(stopped).toBeLessThan(60);
    sail(b, pond(), ASTERN, 6);
    expect(b.speed).toBeLessThan(-2);
    expect(b.z).toBeGreaterThan(from - stopped);
  });

  it('turns right for right helm, and needs way on to turn at all', () => {
    const b = underWay(EMPTY, 0.3);
    sail(b, pond(), { helm: 1, lever: 0.3 }, 3);
    expect(b.yaw).toBeLessThan(-0.5);
    const still = afloat(0, 0, 0, 0);
    sail(still, pond(), { helm: 1, lever: 0 }, 3);
    expect(Math.abs(still.yaw)).toBeLessThan(0.02);
  });

  it('cannot turn inside the bend she entered too fast: the faster and the heavier, the wider', () => {
    expect(turningCircle(SCOW, 0, 8)).toBeGreaterThan(turningCircle(SCOW, 0, 4) * 2);
    expect(turningCircle(SCOW, 0, 11)).toBeGreaterThan(turningCircle(SCOW, 0, 8) * 1.6);
    expect(turningCircle(SCOW, SCOW.rated, 8)).toBeGreaterThan(turningCircle(SCOW, 0, 8) * 1.4);
    const turned = (load: Load, lever: number): number => {
      const b = underWay(load, lever);
      sail(b, pond(), { helm: 1, lever }, 4, load);
      return -b.yaw;
    };
    expect(turned(EMPTY, 0.3)).toBeGreaterThan(turned(EMPTY, 1) * 1.2);
    expect(turned(EMPTY, 1)).toBeGreaterThan(turned(FULL, 1) * 1.3);
  });

  it('goes where the stream takes her, and where the wind pushes her', () => {
    const p = riverPoint(basinMile(1500));
    const b = afloat(p.x, p.z, 0, 0);
    sail(b, water(0), STOP, 20);
    const down = (b.x - p.x) * p.tx + (b.z - p.z) * p.tz;
    expect(down).toBeGreaterThan(4);
    expect(down).toBeLessThan(streamSpeed(0) * 20 + 2);
    const blown = afloat(0, 0, 0, 0);
    sail(blown, pond({ wind: { x: 10, z: 0 } }), STOP, 20);
    expect(blown.x).toBeGreaterThan(5);
  });
});

describe('what the load does to her', () => {
  it('sits her deeper by the tonne, and takes her freeboard with it', () => {
    expect(draughtOf(SCOW, 0)).toBeCloseTo(0.4, 2);
    expect(draughtOf(SCOW, SCOW.rated)).toBeCloseTo(1.19, 1);
    expect(freeboardOf(SCOW, SCOW.rated)).toBeLessThan(freeboardOf(SCOW, 0) - 0.7);
    expect(freeboardOf(SCOW, SCOW.rated)).toBeGreaterThan(0.25);
  });

  it('weight aft lifts the bow, and weight forward buries it', () => {
    const aft = trimOf(SCOW, { mass: 1800, long: 0.8, lat: 0 });
    const fore = trimOf(SCOW, { mass: 1800, long: -0.8, lat: 0 });
    const even = trimOf(SCOW, { mass: 1800, long: 0, lat: 0 });
    expect(aft.bow).toBeLessThan(even.bow - 0.2);
    expect(aft.stern).toBeGreaterThan(even.stern + 0.2);
    expect(fore.bow).toBeGreaterThan(even.bow + 0.2);
    expect(even.bow).toBe(even.stern);
  });

  it('weight to one side lists her that way, and brings that deck edge down to the water', () => {
    const load = { mass: 1200, long: 0, lat: 0.8 };
    const b = afloat(0, 0, 0, 0);
    sail(b, pond(), STOP, 8, load);
    expect(b.roll).toBeCloseTo(listOf(load), 1);
    expect(b.roll).toBeGreaterThan(0.15);
    expect(b.freeboard).toBeLessThan(freeboardOf(SCOW, 1200) - 0.3);
  });

  it('a full deck ships a chop that an empty one rides over, until she fills', () => {
    const heavy = afloat(0, 0, 0, 0);
    const events = sail(heavy, pond({ chop: () => 0.5 }), AHEAD, 60, FULL);
    expect(heavy.wrecked).toBe('swamped');
    expect(events[events.length - 1]).toEqual({ type: 'wreck', why: 'swamped' });
    const light = afloat(0, 0, 0, 0);
    sail(light, pond({ chop: () => 0.5 }), AHEAD, 60);
    expect(light.wrecked).toBeNull();
    expect(light.swamp).toBe(0);
    const calm = afloat(0, 0, 0, 0);
    sail(calm, pond({ chop: () => 0.2 }), AHEAD, 60, FULL);
    expect(calm.wrecked).toBeNull();
  });
});

describe('the bottom', () => {
  it('a beach takes her bow at a walking pace, and holds her', () => {
    const b = offSands();
    const events = sail(b, water(0), (s) => ({ helm: 0, lever: s.aground ? 0 : s.made < 3 ? 0.5 : 0 }), 25);
    expect(events.map((e) => e.type)).toEqual(['ground']);
    expect(b.aground).toBe(true);
    expect(b.made).toBe(0);
    expect(b.touch).toBeGreaterThan(2);
    expect(b.touch).toBeLessThan(4.5);
    expect(b.bow).toBeGreaterThan(0.2);
    expect(b.pitch).toBeGreaterThan(0);
    expect(b.wrecked).toBeNull();
  });

  it('lets her go astern off it again when she is light, and keeps her when she is deep', () => {
    const beach = (load: Load): BoatState => {
      const b = offSands();
      sail(b, water(0), (s) => ({ helm: 0, lever: s.aground ? 0 : s.made < 3.5 ? 1 : 0 }), 30, load);
      expect(b.aground).toBe(true);
      return b;
    };
    const light = beach(EMPTY);
    let off = -1;
    for (let i = 0; i < 60 * 12 && off < 0; i++) if (stepBoat(light, ASTERN, 1 / 60, water(0)).event?.type === 'afloat') off = i / 60;
    expect(off).toBeGreaterThan(1);
    expect(light.aground).toBe(false);
    const deep = beach(FULL);
    sail(deep, water(0), ASTERN, 12, FULL);
    expect(deep.aground).toBe(true);
    expect(deep.fast).toBeGreaterThan(4);
  });

  it('flat out into a bank opens her, unless the yard has sheathed her', () => {
    const ram = (tune: BoatTune): BoatState => {
      const a = PLACE_BY_ID.sands.landing!;
      const b = afloat(a.x - a.ux * 30, a.z - a.uz * 30, -Math.PI / 2, 0);
      sail(b, water(0), AHEAD, 30, EMPTY, tune);
      return b;
    };
    expect(ram(STOCK).wrecked).toBe('holed');
    const shod = ram({ thrust: 1, hull: 1.3 });
    expect(shod.wrecked).toBeNull();
    expect(shod.aground).toBe(true);
  });

  it('knocks the deck once as she strikes, harder the faster, and not again while she lies there', () => {
    const strike = (pace: number): number[] => {
      const b = offSands();
      const jolts: number[] = [];
      for (let i = 0; i < 60 * 30; i++) {
        stepBoat(b, { helm: 0, lever: b.aground ? 0 : b.made < pace ? 1 : 0 }, 1 / 60, water(0));
        if (b.jolt > 0) jolts.push(b.jolt);
      }
      return jolts;
    };
    const soft = strike(3);
    const hard = strike(6.5);
    expect(soft.length).toBeLessThanOrEqual(3);
    expect(Math.max(...hard)).toBeGreaterThan(Math.max(...soft) * 1.4);
  });
});

describe('a bridge pier', () => {
  const pier = pond({ pier: (x, z, clear) => Math.abs(x) < 1 + clear && Math.abs(z + 60) < 1 + clear });
  it('shoves her back at a crawl and sinks her at speed', () => {
    const slow = afloat(0, -40, 0, 0);
    const bumps = sail(slow, pier, (s) => ({ helm: 0, lever: s.made < 1.5 ? 0.3 : 0 }), 20);
    expect(bumps.some((e) => e.type === 'bump')).toBe(true);
    expect(slow.wrecked).toBeNull();
    const fast = afloat(0, 0, 0, 0);
    const events = sail(fast, pier, AHEAD, 30);
    expect(fast.wrecked).toBe('bridge');
    expect(events[events.length - 1]).toEqual({ type: 'wreck', why: 'bridge' });
  });
});
