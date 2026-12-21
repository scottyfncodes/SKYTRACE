import { describe, expect, it } from 'vitest';
import { PEOPLE, saying, type Occasion } from '../src/freight/people';
import { NEEDS } from '../src/freight/stock';
import { WORKS } from '../src/freight/works';
import { PLACES } from '../src/world/worldData';

const all = (): string[] =>
  Object.values(PEOPLE).flatMap((p) => [p.name, p.role, ...p.usual, p.short ?? '', p.back ?? '', p.built ?? '']).filter(Boolean);

describe('the people of the country', () => {
  it('someone at every place, each their own person', () => {
    for (const p of PLACES) expect(PEOPLE[p.id], p.id).toBeTruthy();
    const names = Object.values(PEOPLE).map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(names.map((n) => n.split(' ')[1])).size).toBe(names.length);
  });

  it('with a line for each turn a place takes: ordinary days, still short, back at work, and its work done', () => {
    for (const p of PLACES) {
      const who = PEOPLE[p.id];
      expect(who.usual.length, p.id).toBeGreaterThanOrEqual(4);
      expect(new Set(who.usual).size).toBe(who.usual.length);
      if (NEEDS[p.id]) {
        expect(who.short, p.id).toBeTruthy();
        expect(who.back, p.id).toBeTruthy();
      }
    }
    for (const w of WORKS) expect(PEOPLE[w.place].built, w.id).toBeTruthy();
  });

  it('in plain words that fit a receipt: no em dashes, nothing over two lines on a phone', () => {
    for (const s of all()) {
      expect(s).not.toMatch(/[—–]/);
      expect(s.length, s).toBeLessThanOrEqual(70);
      expect(s).not.toMatch(/'/);
    }
  });
});

describe('what they say', () => {
  const base: Occasion = { place: 'quarry', vehicle: 'truck', grade: 'firm', delivered: 1, days: 4, count: 0 };

  it('nobody signs for nothing', () => {
    expect(saying({ ...base, delivered: 0 })).toBeNull();
  });

  it('their ordinary lines, in turn, signed with who they are', () => {
    const said = [0, 1, 2, 3, 4].map((count) => saying({ ...base, count })!);
    expect(said[0]).toEqual({ line: PEOPLE.quarry.usual[0], by: 'Owen Pryce, quarry foreman' });
    expect(said.map((s) => s.line)).toEqual([...PEOPLE.quarry.usual, PEOPLE.quarry.usual[0]]);
  });

  it('what happened comes first: the work done, then the place back at work, then a hard arrival, then still short', () => {
    expect(saying({ ...base, place: 'village', built: ['school'], restored: true, grade: 'hard', days: 1 })!.line).toBe(PEOPLE.village.built);
    expect(saying({ ...base, restored: true, grade: 'hard', days: 1 })!.line).toBe(PEOPLE.quarry.back);
    expect(saying({ ...base, grade: 'hard', days: 1 })!.line).toMatch(/hot/);
    expect(saying({ ...base, vehicle: 'heron', grade: 'hard' })!.line).toMatch(/landing/);
    expect(saying({ ...base, days: 1 })!.line).toBe(PEOPLE.quarry.short);
    // a place that needs nothing from this load is not short of it
    expect(saying({ ...base, days: undefined })!.line).toBe(PEOPLE.quarry.usual[0]);
  });

  it('a landing nobody felt is remarked on, but not every time', () => {
    expect(saying({ ...base, vehicle: 'heron', grade: 'greaser', count: 2 })!.line).toMatch(/hear you land/);
    expect(saying({ ...base, vehicle: 'heron', grade: 'greaser', count: 3 })!.line).toBe(PEOPLE.quarry.usual[3]);
  });
});
