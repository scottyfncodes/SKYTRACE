import { describe, expect, it } from 'vitest';
import { mapWindow, rimPoint } from '../src/ui/map';
import { WORLD_HALF } from '../src/world/worldData';

describe('the minimap window', () => {
  it('looks a little ahead of the vehicle, the way it is facing', () => {
    // yaw 0 faces north (-z): the window's centre is north of the vehicle
    const w = mapWindow(0, 0, 0, 1000);
    expect(w.x0 + w.span / 2).toBeCloseTo(0);
    expect(w.z0 + w.span / 2).toBeLessThan(-100);
    // facing east
    const e = mapWindow(0, 0, -Math.PI / 2, 1000);
    expect(e.x0 + e.span / 2).toBeGreaterThan(100);
  });

  it('stays inside the country at its edge, the vehicle still on the map', () => {
    const w = mapWindow(WORLD_HALF - 50, -WORLD_HALF + 50, -Math.PI / 2, 2800);
    expect(w.x0 + w.span).toBeLessThanOrEqual(WORLD_HALF);
    expect(w.z0).toBeGreaterThanOrEqual(-WORLD_HALF);
    expect(WORLD_HALF - 50).toBeLessThan(w.x0 + w.span);
  });
});

describe('a pointer on the rim', () => {
  const w = { x0: -500, z0: -500, span: 1000 };

  it('is not needed for a place on the map', () => {
    expect(rimPoint(w, 100, -200, 0.08, 0.3)).toBeNull();
  });

  it('sits on the rim the way the place lies, and its bearing says so', () => {
    const east = rimPoint(w, 3000, 0, 0.08, 0.3)!;
    expect(east.u).toBeCloseTo(0.92);
    expect(east.v).toBeCloseTo(0.5);
    expect(east.angle).toBeCloseTo(Math.PI / 2);
    const north = rimPoint(w, 0, -3000, 0.08, 0.3)!;
    expect(north.v).toBeCloseTo(0.08);
    expect(north.angle).toBeCloseTo(0);
  });

  it('keeps clear of the reading along the foot of the map', () => {
    // a place to the south, and one just inside the map but under the reading
    expect(rimPoint(w, 0, 3000, 0.08, 0.3)!.v).toBeCloseTo(0.7);
    expect(rimPoint(w, 0, 400, 0.08, 0.3)!.v).toBeCloseTo(0.7);
    const sw = rimPoint(w, -3000, 3000, 0.08, 0.3)!;
    expect(sw.u).toBeGreaterThanOrEqual(0.08 - 1e-9);
    expect(sw.v).toBeLessThanOrEqual(0.7 + 1e-9);
  });
});
