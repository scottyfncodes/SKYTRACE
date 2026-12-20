import { describe, expect, it } from 'vitest';
import { BRAKE_BAND, ROAD_BAND, WATER_BAND, leverToPedals, leverToTelegraph, leverToThrottle, pedalsToLever, telegraphToLever, throttleToLever } from '../src/game/lever';
import { BRAKE_AT } from '../src/vehicle/plane';

describe('the lever in the aeroplane', () => {
  it('is the wheel brakes at the bottom of its travel and power above', () => {
    expect(leverToThrottle(0)).toBe(0);
    expect(leverToThrottle(BRAKE_BAND)).toBe(0);
    expect(leverToThrottle(BRAKE_BAND + 0.001)).toBeGreaterThanOrEqual(BRAKE_AT);
    expect(leverToThrottle(1)).toBeCloseTo(1);
  });

  it('sits where the throttle is', () => {
    for (const v of [0.2, 0.5, 0.8, 1]) expect(leverToThrottle(throttleToLever(leverToThrottle(v)))).toBeCloseTo(leverToThrottle(v));
    expect(throttleToLever(0)).toBe(0);
    expect(throttleToLever(1)).toBeCloseTo(1);
  });
});

describe('the lever in the truck', () => {
  it('gives a good deal more of its travel to the brakes, harder the further down', () => {
    expect(ROAD_BAND).toBeGreaterThan(BRAKE_BAND * 2);
    expect(leverToPedals(0)).toEqual({ throttle: 0, brake: 1 });
    expect(leverToPedals(0.1).brake).toBeGreaterThan(leverToPedals(0.2).brake);
    expect(leverToPedals(0.2).brake).toBeGreaterThan(0);
    expect(leverToPedals(0.2).throttle).toBe(0);
  });

  it('is neither pedal for a little either side of the join: a thumb resting there coasts', () => {
    for (const v of [ROAD_BAND - 0.02, ROAD_BAND, ROAD_BAND + 0.02]) expect(leverToPedals(v)).toEqual({ throttle: 0, brake: 0 });
  });

  it('is power above the join, all of it at the top, and never both pedals at once', () => {
    expect(leverToPedals(1)).toEqual({ throttle: 1, brake: 0 });
    expect(leverToPedals(0.7).throttle).toBeGreaterThan(leverToPedals(0.5).throttle);
    for (let v = 0; v <= 1; v += 0.01) {
      const p = leverToPedals(v);
      expect(p.throttle * p.brake, String(v)).toBe(0);
    }
  });

  it('sits where the pedals are, for a driver on the keys', () => {
    expect(pedalsToLever(0, 0)).toBe(ROAD_BAND);
    expect(pedalsToLever(1, 0)).toBeCloseTo(1);
    expect(pedalsToLever(0, 1)).toBe(0);
    for (const t of [0.2, 0.6, 1]) expect(leverToPedals(pedalsToLever(t, 0)).throttle).toBeCloseTo(t);
    for (const b of [0.3, 0.7, 1]) expect(leverToPedals(pedalsToLever(0, b)).brake).toBeCloseTo(b);
    // braking wins if both are down
    expect(pedalsToLever(1, 0.5)).toBeLessThan(ROAD_BAND);
  });
});

describe('the lever in the scow', () => {
  it('is astern at the bottom, harder the further down, stopped a little above, and ahead for the rest', () => {
    expect(leverToTelegraph(0)).toBe(-1);
    expect(leverToTelegraph(WATER_BAND * 0.4)).toBeLessThan(0);
    expect(leverToTelegraph(WATER_BAND * 0.4)).toBeGreaterThan(-1);
    expect(leverToTelegraph(WATER_BAND)).toBe(0);
    expect(leverToTelegraph(0.7)).toBeGreaterThan(0);
    expect(leverToTelegraph(1)).toBeCloseTo(1);
    let last = -2;
    for (let v = 0; v <= 1.0001; v += 0.05) {
      expect(leverToTelegraph(v)).toBeGreaterThanOrEqual(last);
      last = leverToTelegraph(v);
    }
  });

  it('sits where the engine is, for a skipper on the keys', () => {
    expect(telegraphToLever(0)).toBe(WATER_BAND);
    for (const l of [-1, -0.5, 0.3, 0.8, 1]) expect(leverToTelegraph(telegraphToLever(l))).toBeCloseTo(l);
  });
});
