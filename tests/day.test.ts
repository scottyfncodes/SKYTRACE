import { describe, expect, it } from 'vitest';
import { DARK, DAWN, DUSK, MIN_PER_SEC, TURNAROUND, WEATHER_PER_DAY, afterLeg, canLeave, dayShare, daylight, forecast, hhmm, levelAt, outlook, skyAt, turn, weatherClock } from '../src/freight/day';
import { levelWord, riverLevel, skyFor } from '../src/freight/weather';

/** An outfit past its first legs: the valley blows and rains as it likes. */
const LEGS = 12;

describe('the clock', () => {
  it('reads as a clock, and comes round past midnight', () => {
    expect(hhmm(DAWN)).toBe('06:00');
    expect(hhmm(14 * 60 + 5)).toBe('14:05');
    expect(hhmm(1440 + 75)).toBe('01:15');
  });

  it('runs dawn to dusk in eight minutes under way', () => {
    expect((DUSK - DAWN) / MIN_PER_SEC).toBe(480);
    expect(afterLeg(DAWN, 80)).toBe(DAWN + TURNAROUND + 120);
    // every departure costs its loading, however short the hop
    expect(afterLeg(DAWN, 0)).toBe(DAWN + TURNAROUND);
  });

  it('lets nothing leave once the sun is down', () => {
    expect(canLeave(DAWN)).toBe(true);
    expect(canLeave(DUSK - 1)).toBe(true);
    expect(canLeave(DUSK)).toBe(false);
    expect(dayShare(DAWN)).toBe(0);
    expect(dayShare((DAWN + DUSK) / 2)).toBe(0.5);
    expect(dayShare(DUSK + 200)).toBe(1);
  });
});

describe('the weather through the day', () => {
  it('moves on steadily, and stands at dawn where it stood at dusk', () => {
    expect(weatherClock(2, DAWN) - weatherClock(1, DAWN)).toBeCloseTo(WEATHER_PER_DAY);
    expect(weatherClock(1, DUSK)).toBeCloseTo(weatherClock(2, DAWN));
    expect(weatherClock(1, 12 * 60) - weatherClock(1, DAWN)).toBeCloseTo(WEATHER_PER_DAY / 2);
  });

  it('holds through the night: a leg that ends in the dark meets the weather the next dawn will have', () => {
    for (const day of [1, 2, 5]) {
      expect(weatherClock(day, DUSK + 200)).toBeCloseTo(weatherClock(day, DUSK));
      expect(skyAt(day, DARK + 120, LEGS)).toEqual(skyAt(day + 1, DAWN, LEGS));
      expect(levelAt(day, DARK + 120, LEGS)).toBeCloseTo(levelAt(day + 1, DAWN, LEGS));
    }
  });

  it('is the same function the legs used to turn, read by the hour', () => {
    expect(skyFor(5)).toEqual(skyFor(5, 5));
    expect(riverLevel(7)).toBe(riverLevel(7, 7));
    expect(skyAt(3, 10 * 60, LEGS)).toEqual(skyFor(weatherClock(3, 10 * 60), LEGS));
  });

  it('is kind to a newcomer whatever the day', () => {
    for (const [day, min] of [[1, DAWN], [2, 14 * 60], [3, 9 * 60]] as const) {
      expect(skyAt(day, min, 0).rain).toBe(0);
      expect(skyAt(day, min, 1).speed).toBeLessThan(3);
      expect(levelAt(day, min, 1)).toBe(0);
    }
  });

  it('gives a dry first day and brings the rain in on the second', () => {
    for (let m = DAWN; m <= DUSK; m += 30) expect(skyAt(1, m, LEGS).rain, hhmm(m)).toBe(0);
    expect(turn(1, DAWN, LEGS)).toBeNull();
    expect(skyAt(2, DAWN, LEGS).rain).toBe(0);
    const t = turn(2, DAWN, LEGS)!;
    expect(t.rain).toBe(true);
    expect(t.at).toBeGreaterThanOrEqual(11 * 60);
    expect(t.at).toBeLessThanOrEqual(13 * 60 + 30);
    expect(t.at % 30).toBe(0);
    // and it is raining by then
    expect(skyAt(2, t.at + 30, LEGS).rain).toBeGreaterThan(0);
    expect(skyAt(2, DUSK, LEGS).rain).toBeGreaterThan(0.3);
  });

  it('clears on the third, and stays dry a good while after', () => {
    expect(skyAt(3, DAWN, LEGS).rain).toBeGreaterThan(0);
    const t = turn(3, DAWN, LEGS)!;
    expect(t.rain).toBe(false);
    expect(skyAt(3, DUSK, LEGS).rain).toBe(0);
    for (let m = DAWN; m <= DUSK; m += 60) expect(skyAt(4, m, LEGS).rain).toBe(0);
  });

  it('brings the river up behind the rain and lets it fall after', () => {
    // lowest on the dry day before the weather breaks, highest the morning after the wet night
    expect(levelWord(levelAt(1, 15 * 60, LEGS))).toBe('Low');
    expect(levelAt(2, DUSK, LEGS)).toBeGreaterThan(levelAt(2, DAWN, LEGS) + 0.3);
    expect(levelWord(levelAt(3, 11 * 60, LEGS))).toBe('High');
    expect(levelAt(4, DUSK, LEGS)).toBeLessThan(levelAt(3, 11 * 60, LEGS) - 0.3);
  });
});

describe('the forecast', () => {
  it('says the one thing that changes what you do first', () => {
    expect(forecast(1, DAWN, LEGS)).toBe('');
    expect(forecast(2, DAWN, LEGS)).toMatch(/^rain by 1[1-3]:[03]0$/);
    expect(forecast(3, DAWN, LEGS)).toMatch(/^dry by \d\d:[03]0$/);
  });

  it('stops promising once it has happened, and after dusk', () => {
    const t = turn(2, DAWN, LEGS)!;
    expect(forecast(2, t.at + 30, LEGS)).toBe('');
    expect(forecast(2, DUSK, LEGS)).toBe('');
  });

  it('gives tomorrow as rain, wind and river', () => {
    expect(outlook(1, LEGS)).toMatch(/^Dry all day\. (Calm|Wind [NESW]{1,2}, up to \d+ km\/h)\. River (low|fair|high) and (rising|falling|steady)\.$/);
    expect(outlook(2, LEGS)).toMatch(/^Dry till 1[1-3]:[03]0, then rain\. .*River \w+ and rising\.$/);
    expect(outlook(3, LEGS)).toMatch(/^Rain till \d\d:[03]0\. /);
  });
});

describe('the light', () => {
  it('is full through the working day and goes after dusk', () => {
    expect(daylight(12 * 60).light).toBe(1);
    expect(daylight(DAWN).light).toBeCloseTo(0.7);
    expect(daylight(DUSK).light).toBeCloseTo(0.72);
    expect(daylight(DUSK + 40).light).toBeLessThan(daylight(DUSK).light);
    expect(daylight(DARK).light).toBeCloseTo(0.2);
    expect(daylight(23 * 60).light).toBeCloseTo(0.2);
    // and it comes round: three in the morning is as dark
    expect(daylight(1440 + 3 * 60).light).toBeCloseTo(0.2);
  });

  it('is never night while anything may still leave', () => {
    for (let m = DAWN; m <= DUSK; m += 15) expect(daylight(m).night, hhmm(m)).toBe(0);
    expect(daylight(DARK).night).toBeCloseTo(1);
  });

  it('is warm at both ends of the day and plain in the middle', () => {
    expect(daylight(DAWN).warm).toBeGreaterThan(0.9);
    expect(daylight(12 * 60).warm).toBe(0);
    expect(daylight(DUSK).warm).toBeGreaterThan(0.9);
    expect(daylight(DARK).warm).toBeCloseTo(0);
  });

  it('brings the sun up in the east, over by the south, and down in the west', () => {
    expect(daylight(DAWN).sun.x).toBeGreaterThan(0.8);
    expect(daylight(DUSK).sun.x).toBeLessThan(-0.8);
    expect(daylight(12 * 60 + 15).sun.y).toBeGreaterThan(daylight(8 * 60).sun.y);
    expect(daylight(12 * 60).sun.z).toBeGreaterThan(0);
    for (let m = DAWN; m <= DUSK; m += 30) expect(daylight(m).sun.y).toBeGreaterThan(0.2);
  });
});
