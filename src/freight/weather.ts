/**
 * The sky over the valley: a wind that backs and freshens as the weather
 * moves on, gusts on top of it, haze, rain that comes for a spell and goes,
 * the river that rises behind it, and the air the terrain makes of it (lift
 * where the wind climbs a slope, sink and rough air in the lee). Pure and
 * deterministic, so the same hour of the same day always has the same weather.
 *
 * The weather is a function of one number, `w`, that moves on steadily: the
 * working day (day.ts) says how far it moves in a day. `legs` is how many
 * legs the outfit has run, and only softens it for a newcomer.
 */
import { clamp } from '../core/math';

export interface Sky {
  /** Compass degrees the wind blows from (0 north, 90 east). */
  from: number;
  /** Mean wind (m/s). */
  speed: number;
  /** 0..1: how much of it comes in gusts. */
  gust: number;
  /** 0 clear .. 1 thick. */
  haze: number;
  /** 0 dry .. 1 pouring. */
  rain: number;
}

export interface Wind {
  /** Where the air is going (m/s). */
  x: number;
  z: number;
  speed: number;
}

/** A newcomer's wind is capped at this, rising with every leg flown, until the valley blows as it likes (m/s). */
export const windCap = (leg: number): number => 3 + leg * 0.5;

/** The weather at `w`. A newcomer's first two legs are kind; after that it wanders, and blows harder as the legs add up. */
export function skyFor(w: number, legs = w): Sky {
  if (legs < 2) return { from: 250, speed: 1.5 + Math.max(0, legs), gust: 0.1, haze: 0, rain: 0 };
  const speed = Math.min(windCap(legs), clamp(4.6 + 3.2 * Math.sin(w * 0.83) + 1.8 * Math.sin(w * 0.37 + 1.3), 0.5, 9.5));
  const from = (((250 + 70 * Math.sin(w * 0.41) + 150 * Math.sin(w * 0.13 + 2)) % 360) + 360) % 360;
  const gust = clamp((0.15 + 0.3 * (0.5 + 0.5 * Math.sin(w * 1.7 + 0.5))) * (speed / 6), 0, 0.6);
  // a wet spell, then a dry one more than twice as long
  const rain = clamp(1.6 * Math.sin(w * 0.47 + 5.2) - 0.9, 0, 1);
  const haze = Math.max(clamp(0.5 * Math.sin(w * 0.29 + 4) + 0.1, 0, 0.55), rain * 0.5);
  return { from, speed, gust, haze, rain };
}

/** How wet the ground is, 0 dry .. 1 running with it: even a shower makes a road slick. */
export const wetness = (sky: Pick<Sky, 'rain'>): number => clamp(sky.rain * 1.8, 0, 1);

/** The rain in a word, for the paperwork ('' when dry). */
export const rainWord = (sky: Pick<Sky, 'rain'>): string => (sky.rain <= 0 ? '' : sky.rain < 0.35 ? 'Showers' : sky.rain < 0.7 ? 'Rain' : 'Heavy rain');

/**
 * The river's height against its ordinary level (m): it comes up some hours behind the rain and falls away through
 * the dry spell after, so it is lowest just before the weather breaks. A newcomer's first two legs find it as the chart shows it.
 */
export function riverLevel(w: number, legs = w): number {
  if (legs < 2) return 0;
  return 0.2 + 0.6 * Math.sin((w - 1.5) * 0.47 + 5.2);
}
/** The river in a word. */
export const levelWord = (level: number): string => (level < -0.15 ? 'Low' : level < 0.35 ? 'Fair' : 'High');

/** How high the wind raises the water (m), by how exposed it is: a ripple on the river under its banks, a chop on the lake, a sea outside. */
export const chopHeight = (windSpeed: number, exposure: number): number => clamp((windSpeed - 3) * 0.06, 0, 0.55) * exposure;
/** Open water in a word. */
export const chopWord = (chop: number): string => (chop < 0.08 ? 'Flat' : chop < 0.22 ? 'Ruffled' : chop < 0.36 ? 'Choppy' : 'Rough');

/** "From 315" blows toward 135. The gusts come and go with time. */
export function windAt(sky: Sky, t: number): Wind {
  const g = Math.max(0, Math.sin(t * 0.61) * Math.sin(t * 1.73 + 1.1) + 0.35 * Math.sin(t * 0.23));
  const speed = sky.speed * (1 + sky.gust * g);
  const to = ((sky.from + 180) * Math.PI) / 180 + 0.25 * sky.gust * Math.sin(t * 0.37 + 0.6);
  return { x: Math.sin(to) * speed, z: -Math.cos(to) * speed, speed };
}

/** The steady wind, without the gusts (for planning). */
export const meanWind = (sky: Sky): Wind => {
  const to = ((sky.from + 180) * Math.PI) / 180;
  return { x: Math.sin(to) * sky.speed, z: -Math.cos(to) * sky.speed, speed: sky.speed };
};

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export const compass = (deg: number): string => POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
export const kmh = (ms: number): number => Math.round(ms * 3.6);

/** The wind in words, for the paperwork. */
export function windWords(sky: Sky, brief = false): string {
  const k = kmh(sky.speed);
  if (k < 4) return 'Calm';
  const word = k < 15 ? 'Light' : k < 25 ? 'Fresh' : 'Strong';
  // (where there is no room for the word, the figure says it)
  return `${brief ? '' : `${word} `}${compass(sky.from)} ${k} km/h${sky.gust > 0.3 ? ', gusting' : ''}`;
}

/** Vertical air is felt up to this far above the ground (m). */
const LIFT_TOP = 200;
/** Below this the ground flattens it out (m). */
const GROUND_AIR = 14;

/**
 * The air at a point: the wind (a little stronger up high), rising where it
 * blows up a slope and sinking where it comes down one, and tumbling in gusts
 * near the ground. `y` is the vertical air (m/s, up positive).
 */
export function airAt(sky: Sky, t: number, x: number, y: number, z: number, height: (x: number, z: number) => number): { x: number; y: number; z: number } {
  const w = windAt(sky, t);
  const k = 1 + clamp(y / 500, 0, 0.5);
  if (w.speed < 0.2) return { x: w.x * k, y: 0, z: w.z * k };
  const ux = w.x / w.speed;
  const uz = w.z / w.speed;
  const e = 40;
  const ground = height(x, z);
  const rise = (height(x + ux * e, z + uz * e) - height(x - ux * e, z - uz * e)) / (2 * e);
  const agl = y - ground;
  const near = 1 - clamp((agl - 30) / (LIFT_TOP - 30), 0, 1);
  const rough = w.speed * (0.012 + 0.1 * sky.gust + 0.25 * Math.max(0, -rise)) * near;
  const up = clamp(rise * w.speed * 1.3, -3.5, 3.5) * near + rough * (0.6 * Math.sin(t * 5.1 + x * 0.013) + 0.4 * Math.sin(t * 8.3 + z * 0.011 + 1.7));
  // air cannot sink through the ground: the last few metres are mostly along it
  const low = clamp(agl / GROUND_AIR, 0.2, 1);
  return { x: w.x * k, y: up * low, z: w.z * k };
}
