import { describe, expect, it } from 'vitest';
import { summarise } from '../src/ui/perf';

describe('the perf readout', () => {
  it('reads a steady sixty from frames sixteen and two thirds apart', () => {
    const { fps, worst } = summarise(Array(60).fill(1000 / 60));
    expect(fps).toBeCloseTo(60, 5);
    expect(worst).toBeCloseTo(16.67, 1);
  });

  it('keeps the one long frame that a mean would hide', () => {
    const gaps = [...Array(58).fill(16), 70, 16];
    const { fps, worst } = summarise(gaps);
    expect(fps).toBeGreaterThan(55);
    expect(worst).toBe(70);
  });

  it('reads nothing from no frames', () => {
    expect(summarise([])).toEqual({ fps: 0, worst: 0 });
  });
});
