/**
 * The working day. It runs from first light to dusk. Every minute under way
 * comes off it, the weather moves through it, nothing leaves after dusk, and
 * when it is closed the day's work is added up on one page. Pure: no
 * rendering, and the same day always goes the same way.
 */
import { clamp, lerp, smoothstep } from '../core/math';
import { compass, kmh, levelWord, riverLevel, skyFor, type Sky } from './weather';

/** Minutes after midnight. */
export const DAWN = 6 * 60;
export const DUSK = 18 * 60;
/** The last of the light has gone by now. */
export const DARK = DUSK + 75;

/** A second under way is this many minutes of the day: eight minutes of travelling is dawn to dusk. */
export const MIN_PER_SEC = 1.5;
/** Loading, lashing and the paperwork, every time something leaves (min). */
export const TURNAROUND = 15;
/** Waiting on a tow, and being recovered from a wreck (min). */
export const TOW_TIME = 60;
export const WRECK_TIME = 120;

/** The yard, the slip and the wages, whatever the day brought in. */
export const KEEP = 40;

/** How far the weather moves on in a day, and where it stands at the first dawn: a dry first day, rain by the second noon. */
export const WEATHER_PER_DAY = 4;
const WEATHER_AT_FIRST_DAWN = -2.5;

/**
 * Where the weather has got to at this minute of this day (the `w` of weather.ts). It moves by daylight and holds
 * through the night, so a leg that ends in the dark meets the dusk's weather and so does the next dawn.
 */
export const weatherClock = (day: number, min: number): number => WEATHER_AT_FIRST_DAWN + (day - 1 + clamp((min - DAWN) / (DUSK - DAWN), 0, 1)) * WEATHER_PER_DAY;
export const skyAt = (day: number, min: number, legs: number): Sky => skyFor(weatherClock(day, min), legs);
export const levelAt = (day: number, min: number, legs: number): number => riverLevel(weatherClock(day, min), legs);

/** "14:05". A leg that runs past midnight comes round the clock. */
export function hhmm(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Can anything still leave? Not once the sun is down. */
export const canLeave = (min: number): boolean => min < DUSK;
/** How much of the working day has gone, 0 at dawn .. 1 at dusk. */
export const dayShare = (min: number): number => clamp((min - DAWN) / (DUSK - DAWN), 0, 1);
/** The clock after a leg that took this many seconds under way. */
export const afterLeg = (min: number, seconds: number): number => min + TURNAROUND + seconds * MIN_PER_SEC;
/**
 * When a leg leaving now should be there, to the ten minutes. `fair` is the time a hurried load allows (s), which
 * leaves room for a tip: a working run takes about two thirds of it.
 */
export const eta = (min: number, fair: number): number => Math.round(afterLeg(min, fair * 0.65) / 10) * 10;

export interface Daylight {
  /** How much light there is to work by: 1 in the day, down to 0.2 in the dark. */
  light: number;
  /** 0..1: the low sun of the first and last hours. */
  warm: number;
  /** 0 by day .. 1 once it is dark. */
  night: number;
  /** Where the sun stands: x east, y up, z south (not normalised). */
  sun: { x: number; y: number; z: number };
}

const LIGHT: readonly (readonly [number, number])[] = [
  [DAWN - 60, 0.2],
  [DAWN, 0.7],
  [DAWN + 90, 1],
  [DUSK - 90, 1],
  [DUSK, 0.72],
  [DARK, 0.2],
];

/** The light at a minute of the day: it comes up through the first hour and a half, and goes in the hour after dusk. */
export function daylight(min: number): Daylight {
  const m = ((min % 1440) + 1440) % 1440;
  let light = LIGHT[0][1];
  for (let i = 1; i < LIGHT.length; i++) {
    if (m >= LIGHT[i - 1][0]) light = m >= LIGHT[i][0] ? LIGHT[i][1] : lerp(LIGHT[i - 1][1], LIGHT[i][1], (m - LIGHT[i - 1][0]) / (LIGHT[i][0] - LIGHT[i - 1][0]));
  }
  const night = clamp((0.7 - light) / 0.5, 0, 1);
  const warm = Math.max(1 - smoothstep(DAWN, DAWN + 120, m), smoothstep(DUSK - 150, DUSK, m)) * (1 - night);
  // up in the east, round by the south, down in the west
  const f = clamp((m - (DAWN - 30)) / (DUSK + 60 - (DAWN - 30)), 0, 1);
  return { light, warm, night, sun: { x: Math.cos(Math.PI * f), y: 0.22 + 0.42 * Math.sin(Math.PI * f), z: 0.67 } };
}

const wet = (s: Sky): boolean => s.rain > 0;

/** The next change in the weather before dusk: when the rain comes, or goes (to the half hour, as a forecast is given). Null: it stays as it is. */
export function turn(day: number, from: number, legs: number): { rain: boolean; at: number } | null {
  const now = wet(skyAt(day, from, legs));
  for (let m = from + 15; m <= DUSK; m += 15) if (wet(skyAt(day, m, legs)) !== now) return { rain: !now, at: Math.round(m / 30) * 30 };
  return null;
}

/** That change in a few words: "rain by 12:00", "dry by 12:30", or '' if there is none coming. */
export function forecast(day: number, from: number, legs: number): string {
  const t = canLeave(from) ? turn(day, from, legs) : null;
  return t ? `${t.rain ? 'rain' : 'dry'} by ${hhmm(t.at)}` : '';
}

/** Tomorrow, as the ledger gives it at dusk: the rain, the worst of the wind, and the river. */
export function outlook(day: number, legs: number): string {
  const dawn = skyAt(day, DAWN, legs);
  const t = turn(day, DAWN, legs);
  const rain = t ? (t.rain ? `Dry till ${hhmm(t.at)}, then rain` : `Rain till ${hhmm(t.at)}`) : wet(dawn) ? 'Rain all day' : 'Dry all day';
  let blow = dawn;
  for (let m = DAWN; m <= DUSK; m += 60) {
    const s = skyAt(day, m, legs);
    if (s.speed > blow.speed) blow = s;
  }
  const wind = kmh(blow.speed) < 4 ? 'Calm' : `Wind ${compass(blow.from)}, up to ${kmh(blow.speed)} km/h`;
  const first = levelAt(day, DAWN, legs);
  const last = levelAt(day, DUSK, legs);
  const trend = last - first > 0.08 ? 'rising' : first - last > 0.08 ? 'falling' : 'steady';
  return `${rain}. ${wind}. River ${levelWord(first).toLowerCase()} and ${trend}.`;
}
