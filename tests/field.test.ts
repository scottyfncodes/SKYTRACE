import { describe, expect, it } from 'vitest';
import { FOOTING, LIGHT_WIND, RATING, SURFACE, THRESHOLD, arrival, departure, footing, groundAt, groundWord } from '../src/freight/field';
import { airAt, compass, kmh, meanWind, rainWord, skyFor, wetness, windAt, windCap, windWords, type Sky, type Wind } from '../src/freight/weather';
import type { GroundKind } from '../src/world/ground';
import { getHeightField } from '../src/world/terrain';
import { STRIPS, STRIP_BY_ID, onStrip, stripCoords } from '../src/world/worldData';

const wind = (x: number, z: number): Wind => ({ x, z, speed: Math.hypot(x, z) });
const STILL = wind(0, 0);

describe('leaving a strip', () => {
  const airfield = STRIP_BY_ID.airfield; // runs west to east, level
  const sands = STRIP_BY_ID.sands; // rises toward its west end
  const kell = STRIP_BY_ID.kell; // one way: up the hill in, down it out

  it('goes into the wind on a level strip', () => {
    const east = departure(airfield, wind(-6, 0)); // wind blowing west: take off toward the east
    expect(east.towardB).toBe(true);
    expect(east.headwind).toBeCloseTo(6);
    const west = departure(airfield, wind(6, 0));
    expect(west.towardB).toBe(false);
    expect(west.headwind).toBeCloseTo(6);
  });

  it('starts the run on the strip, a few metres in from the end, pointing down it', () => {
    for (const s of STRIPS) {
      const d = departure(s, STILL);
      expect(onStrip(s, d.x, d.z), s.id).toBe(true);
      const c = stripCoords(s, d.x, d.z);
      expect(Math.abs(c.along), s.id).toBeCloseTo(s.length / 2 - THRESHOLD);
      expect(Math.abs(c.across), s.id).toBeLessThan(0.001);
      // pointing at the far end
      const ahead = stripCoords(s, d.x - Math.sin(d.yaw) * 10, d.z - Math.cos(d.yaw) * 10);
      expect(Math.abs(ahead.along), s.id).toBeLessThan(Math.abs(c.along));
      expect(d.run).toBe(s.length - THRESHOLD);
    }
  });

  it('goes downhill in still air, and stays downhill until the tailwind is worth more than the hill', () => {
    expect(departure(sands, STILL).slope).toBeLessThan(0);
    expect(departure(sands, wind(sands.dx * -1, sands.dz * -1)).slope).toBeLessThan(0);
    expect(departure(sands, wind(sands.dx * -9, sands.dz * -9)).slope).toBeGreaterThan(0);
  });

  it('has only one way off a one-way strip, whatever the wind', () => {
    for (const w of [STILL, wind(0, 8), wind(0, -8)]) {
      const d = departure(kell, w);
      expect(d.towardB).toBe(false);
      expect(d.slope).toBeLessThan(0);
    }
    // it leaves southward: a wind blowing north is on the nose
    expect(departure(kell, wind(0, -8)).headwind).toBeCloseTo(8);
    expect(departure(kell, wind(0, 8)).headwind).toBeCloseTo(-8);
  });

  it('reports the wind across the run', () => {
    expect(departure(airfield, wind(0, 5)).crosswind).toBeCloseTo(5);
    expect(departure(airfield, wind(5, 0)).crosswind).toBeCloseTo(0);
  });
});

describe('arriving at a strip', () => {
  const airfield = STRIP_BY_ID.airfield;
  const sands = STRIP_BY_ID.sands;
  const kell = STRIP_BY_ID.kell;

  it('lands into the wind', () => {
    expect(arrival(airfield, wind(-6, 0)).towardB).toBe(true);
    expect(arrival(airfield, wind(6, 0)).towardB).toBe(false);
    expect(arrival(airfield, wind(6, 0)).headwind).toBeCloseTo(6);
  });

  it('comes straight in on a level strip in light air', () => {
    const light = wind(LIGHT_WIND - 0.5, 0);
    expect(arrival(airfield, light, { x: airfield.x - 600, z: airfield.z }).towardB).toBe(true);
    expect(arrival(airfield, light, { x: airfield.x + 600, z: airfield.z }).towardB).toBe(false);
    // but not once the wind is worth going round for
    expect(arrival(airfield, wind(LIGHT_WIND + 1, 0), { x: airfield.x - 600, z: airfield.z }).towardB).toBe(false);
  });

  it('lands uphill on a sloping strip, wherever it comes from', () => {
    for (const from of [{ x: sands.x - 500, z: sands.z }, { x: sands.x + 500, z: sands.z }]) expect(arrival(sands, STILL, from).slope).toBeGreaterThan(0);
  });

  it('has only one way onto a one-way strip', () => {
    for (const w of [STILL, wind(0, 8), wind(0, -8)]) {
      const a = arrival(kell, w, { x: 0, z: -900 });
      expect(a.towardB).toBe(true);
      expect(a.slope).toBeGreaterThan(0);
    }
    expect(arrival(kell, wind(0, -8)).headwind).toBeCloseTo(-8);
  });
});

describe('the ground', () => {
  const hf = getHeightField();
  const height = (x: number, z: number): number => hf.sample(x, z);

  it('is each strip’s own surface on the strip', () => {
    for (const s of STRIPS) expect(groundAt(s.x, s.z, height), s.id).toBe(SURFACE[s.surface]);
  });

  it('is water in the lake and rough going in open country', () => {
    expect(groundAt(-850, 250, height).water).toBe(true);
    const field = groundAt(-600, 600, height);
    expect(field.water).toBe(false);
    expect(field.rough).toBeGreaterThanOrEqual(0.5);
    expect(field.rough).toBeGreaterThan(SURFACE.grass.rough);
  });

  it('orders surfaces from sealed to soft', () => {
    expect(SURFACE.tarmac.roll).toBeLessThan(SURFACE.gravel.roll);
    expect(SURFACE.gravel.roll).toBeLessThan(SURFACE.grass.roll);
    expect(SURFACE.grass.roll).toBeLessThan(SURFACE.sand.roll);
    expect(SURFACE.tarmac.brake).toBeGreaterThan(SURFACE.sand.brake);
  });

  it('names every rating', () => {
    for (const s of STRIPS) expect(RATING[s.rating].name).toBeTruthy();
  });
});

describe('weather', () => {
  const height = (): number => 50;

  it('is kind for the first two legs and the same every time after', () => {
    expect(skyFor(0).speed).toBeLessThan(2);
    expect(skyFor(1).speed).toBeLessThan(3);
    expect(skyFor(7)).toEqual(skyFor(7));
    for (let leg = 0; leg < 200; leg++) {
      const s = skyFor(leg);
      expect(s.speed).toBeGreaterThanOrEqual(0.5);
      expect(s.speed).toBeLessThanOrEqual(9.5);
      expect(s.from).toBeGreaterThanOrEqual(0);
      expect(s.from).toBeLessThan(360);
      expect(s.gust).toBeLessThanOrEqual(0.6);
    }
  });

  it('varies: there are calm days and blowy ones', () => {
    const speeds = Array.from({ length: 40 }, (_, i) => skyFor(i + 2).speed);
    expect(Math.min(...speeds)).toBeLessThan(2.5);
    expect(Math.max(...speeds)).toBeGreaterThan(7);
  });

  it('breaks a newcomer in: no strong wind in the first few legs, the full range later', () => {
    for (let leg = 0; leg < 6; leg++) expect(skyFor(leg).speed, `leg ${leg}`).toBeLessThanOrEqual(windCap(leg));
    expect(windCap(2)).toBeLessThanOrEqual(4);
    expect(Math.max(...[2, 3, 4, 5].map((l) => skyFor(l).speed))).toBeLessThan(5.6);
    expect(windCap(13)).toBeGreaterThanOrEqual(9.5);
  });

  it('blows from where it says: a west wind carries things east', () => {
    const w = meanWind({ from: 270, speed: 5, gust: 0, haze: 0, rain: 0 });
    expect(w.x).toBeCloseTo(5);
    expect(w.z).toBeCloseTo(0);
    const n = meanWind({ from: 0, speed: 5, gust: 0, haze: 0, rain: 0 });
    expect(n.z).toBeCloseTo(5);
  });

  it('gusts above the mean and never below it', () => {
    const sky: Sky = { from: 270, speed: 6, gust: 0.5, haze: 0, rain: 0 };
    let top = 0;
    for (let t = 0; t < 120; t += 0.25) {
      const w = windAt(sky, t);
      expect(w.speed).toBeGreaterThanOrEqual(6 - 1e-9);
      top = Math.max(top, w.speed);
    }
    expect(top).toBeGreaterThan(7);
  });

  it('has words for it', () => {
    expect(windWords({ from: 250, speed: 0.5, gust: 0, haze: 0, rain: 0 })).toBe('Calm');
    expect(windWords({ from: 270, speed: 3, gust: 0.1, haze: 0, rain: 0 })).toBe('Light W 11 km/h');
    expect(windWords({ from: 45, speed: 8, gust: 0.4, haze: 0, rain: 0 })).toBe('Strong NE 29 km/h, gusting');
    expect(compass(180)).toBe('S');
    expect(compass(359)).toBe('N');
    expect(kmh(10)).toBe(36);
  });

  it('rises where the wind climbs a slope and sinks in the lee', () => {
    const sky: Sky = { from: 270, speed: 8, gust: 0, haze: 0, rain: 0 };
    const slope = (x: number): number => x * 0.3; // rising to the east: a west wind climbs it
    expect(airAt(sky, 0, 0, 60, 0, slope).y).toBeGreaterThan(1);
    expect(airAt(sky, 0, 0, 60, 0, (x) => -slope(x)).y).toBeLessThan(-1);
    // and has nothing vertical in it high above
    expect(Math.abs(airAt(sky, 0, 0, 400, 0, slope).y)).toBeLessThan(0.01);
  });

  it('cannot sink through the ground: the last few metres are mostly along it', () => {
    const sky: Sky = { from: 270, speed: 8, gust: 0, haze: 0, rain: 0 };
    const lee = (x: number): number => -x * 0.3;
    const high = airAt(sky, 0, 0, 40, 0, lee).y;
    const low = airAt(sky, 0, 0, 1.5, 0, lee).y;
    expect(high).toBeLessThan(-2);
    expect(Math.abs(low)).toBeLessThan(Math.abs(high) * 0.3);
  });

  it('is still when there is no wind', () => {
    expect(airAt({ from: 0, speed: 0, gust: 0, haze: 0, rain: 0 }, 3, 10, 80, 10, height)).toEqual({ x: 0, y: 0, z: 0 });
  });
});

describe('rain', () => {
  const legs = Array.from({ length: 60 }, (_, i) => skyFor(i));

  it('leaves the first legs dry, then comes in spells of a few legs with long dry runs between', () => {
    expect(legs.slice(0, 4).every((s) => s.rain === 0)).toBe(true);
    const wet = legs.map((s) => s.rain > 0);
    const share = wet.filter(Boolean).length / wet.length;
    expect(share).toBeGreaterThan(0.15);
    expect(share).toBeLessThan(0.45);
    // spells, not spots: a wet leg has a wet neighbour
    wet.forEach((w, i) => {
      if (w && i > 0 && i < wet.length - 1) expect(wet[i - 1] || wet[i + 1], `leg ${i}`).toBe(true);
    });
    expect(Math.max(...legs.map((s) => s.rain))).toBeGreaterThan(0.6);
    for (const s of legs) expect(s.haze).toBeGreaterThanOrEqual(s.rain * 0.5);
  });

  it('wets the ground quickly: a shower is enough to make a road slick', () => {
    expect(wetness({ rain: 0 })).toBe(0);
    expect(wetness({ rain: 0.2 })).toBeGreaterThan(0.3);
    expect(wetness({ rain: 0.7 })).toBe(1);
    expect([0, 0.2, 0.5, 0.9].map((rain) => rainWord({ rain }))).toEqual(['', 'Showers', 'Rain', 'Heavy rain']);
  });

  it('says only the figure where there is no room for the word', () => {
    expect(windWords({ from: 270, speed: 3, gust: 0.1, haze: 0, rain: 0 }, true)).toBe('W 11 km/h');
    expect(windWords({ from: 45, speed: 8, gust: 0.4, haze: 0, rain: 0 }, true)).toBe('NE 29 km/h, gusting');
    expect(windWords({ from: 250, speed: 0.5, gust: 0, haze: 0, rain: 0 }, true)).toBe('Calm');
  });
});

describe('what a truck\'s tyres find', () => {
  const at = (kind: GroundKind, wet: number) => footing({ h: 12, kind, road: null }, wet);

  it('grips best on the sealed road and worse on everything looser', () => {
    const dry = (['sealed', 'gravel', 'dirt', 'grass', 'sand'] as const).map((k) => at(k, 0).mu);
    for (let i = 1; i < dry.length; i++) expect(dry[i], String(i)).toBeLessThan(dry[i - 1]);
    expect(at('sealed', 0).loose).toBe(false);
    expect(at('gravel', 0).loose).toBe(true);
    expect(at('dirt', 0).h).toBe(12);
  });

  it('loses grip in the rain everywhere but sand, and by degrees', () => {
    for (const k of ['sealed', 'gravel', 'dirt', 'grass'] as const) {
      expect(at(k, 1).mu, k).toBeLessThan(at(k, 0).mu * 0.75);
      expect(at(k, 0.5).mu, k).toBeCloseTo((at(k, 0).mu + at(k, 1).mu) / 2);
    }
    expect(at('sand', 1).mu).toBe(at('sand', 0).mu);
  });

  it('turns dirt and grass to something a heavy truck sinks into, and leaves made roads firm', () => {
    expect(at('dirt', 0).sink).toBe(0);
    expect(at('dirt', 1).sink).toBeGreaterThan(0.03);
    expect(at('grass', 1).sink).toBeGreaterThan(at('dirt', 1).sink);
    expect(at('sealed', 1).sink).toBe(0);
    expect(at('gravel', 1).sink).toBe(0);
    expect(FOOTING.grass.rough).toBeGreaterThan(FOOTING.gravel.rough);
    expect(at('water', 0).water).toBe(true);
  });

  it('names the ground as it is today: dirt in the rain is mud', () => {
    expect(groundWord('dirt', 0)).toBe('Dirt');
    expect(groundWord('dirt', 0.6)).toBe('Mud');
    expect(groundWord('sealed', 0.6)).toBe('Wet sealed');
    expect(groundWord('gravel', 0.2)).toBe('Gravel');
    expect(groundWord('water', 0.9)).toBe('water');
  });
});
