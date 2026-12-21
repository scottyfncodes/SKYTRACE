import { describe, expect, it } from 'vitest';
import { PHRASES, SETTING, ambienceOf } from '../src/world/soundscape';
import { PLACES } from '../src/world/worldData';

describe('what a place sounds like', () => {
  it('every place has its own setting, and every working place a sound of its work', () => {
    for (const p of PLACES) expect(SETTING[p.id], p.id).toBeTruthy();
    for (const id of ['quarry', 'mine', 'redwater', 'sawmill', 'port'] as const) {
      const a = ambienceOf(id, 1, 0, 0, 4);
      expect(a.hum + a.knocks + a.saws, id).toBeGreaterThan(0);
    }
  });

  it('a place that has stopped is quiet: its air and water go on, its work does not', () => {
    for (const p of PLACES) {
      const out = ambienceOf(p.id, 0, 0, 0, 4);
      expect(out.hum + out.knocks + out.saws, p.id).toBe(0);
      const kept = ambienceOf(p.id, 1, 0, 0, 4);
      expect(out.air).toBe(kept.air);
      expect(out.water).toBeLessThanOrEqual(kept.water);
    }
    // and the work grows louder the better the place is kept
    expect(ambienceOf('redwater', 0.5, 0, 0, 4).hum).toBeLessThan(ambienceOf('redwater', 1, 0, 0, 4).hum);
  });

  it('the water is heard where there is water, the gulls by the sea, the birds inland by day and not in the dark or the rain', () => {
    expect(ambienceOf('port', 1, 0, 0, 4).water).toBeGreaterThan(0);
    expect(ambienceOf('redwater', 1, 0, 0, 4).water).toBe(0);
    expect(ambienceOf('skerry', 1, 0, 0, 4).gulls).toBeGreaterThan(0);
    expect(ambienceOf('ashby', 1, 0, 0, 4).gulls).toBe(0);
    expect(ambienceOf('village', 1, 0, 0, 4).birds).toBeGreaterThan(0);
    expect(ambienceOf('village', 1, 0, 1, 4).birds).toBe(0);
    expect(ambienceOf('village', 1, 1, 0, 4).birds).toBeLessThan(ambienceOf('village', 1, 0, 0, 4).birds);
  });

  it('high places and windy days have more air; rain is heard as hard as it falls', () => {
    expect(ambienceOf('corrie', 1, 0, 0, 4).air).toBeGreaterThan(ambienceOf('village', 1, 0, 0, 4).air);
    expect(ambienceOf('village', 1, 0, 0, 10).air).toBeGreaterThan(ambienceOf('village', 1, 0, 0, 2).air);
    expect(ambienceOf('village', 1, 0.7, 0, 4).rain).toBe(0.7);
    for (const p of PLACES) {
      const { humHz, ...levels } = ambienceOf(p.id, 1, 1, 1, 20);
      for (const v of Object.values(levels)) expect(v).toBeLessThanOrEqual(1);
      expect(humHz).toBeLessThan(80);
    }
  });
});

describe('the notes the day closes on', () => {
  it('a good day comes home, a poor one stops short, the country made comes home the long way', () => {
    const last = (k: keyof typeof PHRASES): number => PHRASES[k][PHRASES[k].length - 1][0];
    expect(last('good') % 12).toBe(0);
    expect(last('poor') % 12).not.toBe(0);
    expect(last('made') % 12).toBe(0);
    expect(PHRASES.made.length).toBeGreaterThan(PHRASES.good.length);
    // short: under four seconds at the ledger's pace, the country made under six
    const beats = (k: keyof typeof PHRASES): number => PHRASES[k].reduce((s, [, b]) => s + b, 0) * 0.42;
    expect(beats('good')).toBeLessThan(4);
    expect(beats('poor')).toBeLessThan(4);
    expect(beats('made')).toBeLessThan(6);
  });
});
