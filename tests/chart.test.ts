import { describe, expect, it } from 'vitest';
import { DISTRICT, VIEWS, inValley, pickPlace, placeFacts, placeSheet, placesIn, waysBetween } from '../src/ui/chart';
import { PLACES, PLACE_BY_ID } from '../src/world/worldData';

describe('the chart of the country', () => {
  it('puts every place in a district, and the valley view shows the valley\'s places only', () => {
    for (const p of PLACES) expect(DISTRICT[p.id], p.id).toBeTruthy();
    const valley = placesIn('valley');
    expect(valley.map((p) => p.id)).toContain('airfield');
    expect(valley.every((p) => DISTRICT[p.id] === 'The valley')).toBe(true);
    expect(placesIn('country')).toHaveLength(PLACES.length);
  });

  it('frames every valley place inside the valley view', () => {
    const w = VIEWS.valley;
    for (const p of placesIn('valley')) {
      expect(Math.abs(p.x - w.cx), p.id).toBeLessThan(w.span / 2 - 20);
      expect(Math.abs(p.z - w.cz), p.id).toBeLessThan(w.span / 2 - 20);
    }
  });

  it('picks the place under a finger, and nothing where there is nothing', () => {
    const w = VIEWS.country;
    const at = (id: keyof typeof PLACE_BY_ID) => [(PLACE_BY_ID[id].x - w.cx) / w.span + 0.5, (PLACE_BY_ID[id].z - w.cz) / w.span + 0.5] as const;
    const [u, v] = at('port');
    expect(pickPlace('country', u + 0.01, v - 0.01, 0.04)).toBe('port');
    expect(pickPlace('country', 0.02, 0.98, 0.04)).toBeNull();
    // a tap in the valley's frame on the country chart, away from any mark, means: look closer
    expect(inValley(0.5, 0.5)).toBe(true);
    expect(inValley(...at('ashby'))).toBe(false);
  });

  it('tells what a place is for: its ways in, what it sends and what it takes', () => {
    const port = placeFacts('port');
    expect(port.ways.map((w) => w.by)).toEqual(['Strip', 'Road', 'Water']);
    expect(port.sends.length).toBeGreaterThan(0);
    expect(port.takes.length).toBeGreaterThan(0);
    // a beach-only place has only the water
    expect(placeFacts('birk').ways.map((w) => w.by)).toEqual(['Water']);
    // what it sends is its own trade, without repeats
    expect(new Set(port.sends).size).toBe(port.sends.length);
  });

  it('gives each vehicle that goes all the way, and the quickest way when a load must change', () => {
    const toPort = waysBetween('airfield', 'port');
    expect(toPort.direct.map((d) => d.split(',')[0])).toEqual(['Heron', 'Flatbed', 'Scow']);
    // Birk Camp is a beach only: from Ashby nothing goes all the way
    const toBirk = waysBetween('ashby', 'birk');
    expect(toBirk.direct).toEqual([]);
    expect(toBirk.quickest).toMatch(/^by \w+ to .+, then by water$/);
  });

  it('says what standing opens a place the outfit is not trusted at yet', () => {
    expect(placeSheet('skerry', 'airfield', 1)).toContain('Opens to a');
    expect(placeSheet('airfield', 'airfield', 1)).not.toContain('Opens to a');
    expect(placeSheet('airfield', 'airfield', 1)).not.toContain('From ');
  });
});
