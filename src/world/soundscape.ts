/**
 * What a place sounds like while you stand at it: the air, the water, the
 * birds, and the work. The work is heard only while the place is working,
 * louder the better it is kept, so a place that has stopped is quiet as well
 * as dark. Plain numbers here; the audio makes them into sound.
 */
import { clamp } from '../core/math';
import type { PlaceId } from './worldData';

type Work = 'crusher' | 'pit' | 'saw' | 'furnace' | 'cranes' | 'boatyard' | 'market' | 'sluice' | 'light';
interface Setting {
  /** Water lapping at the beach or the quay. */
  water?: boolean;
  /** Gulls over it: the coast and the river's mouth. */
  gulls?: boolean;
  /** Small birds in the hedges and the trees. */
  birds?: boolean;
  /** High and open: the wind has more to say. */
  high?: boolean;
  work?: Work;
}

export const SETTING: Record<PlaceId, Setting> = {
  airfield: { birds: true },
  quarry: { work: 'crusher' },
  sands: { water: true, gulls: true, birds: true },
  sawmill: { birds: true, work: 'saw' },
  kell: { high: true },
  village: { birds: true, work: 'market' },
  mine: { work: 'pit' },
  inn: { water: true, birds: true },
  lowmoor: { birds: true, water: true },
  birk: { water: true, birds: true, work: 'saw' },
  forcefoot: { water: true, birds: true, work: 'boatyard' },
  ashby: { birds: true, work: 'market' },
  tarn: { high: true, water: true, work: 'sluice' },
  corrie: { high: true },
  redwater: { work: 'furnace' },
  mesa: { high: true },
  port: { water: true, gulls: true, work: 'cranes' },
  skerry: { water: true, gulls: true, high: true, work: 'light' },
};

/** How loud each layer is (0..1), and the pitch of the work's hum (Hz; 0: none). */
export interface Ambience {
  air: number;
  water: number;
  rain: number;
  /** How often a gull or a small bird calls (calls a second). */
  gulls: number;
  birds: number;
  /** A steady machine note: the generator, the furnace's roar, the crusher. */
  hum: number;
  humHz: number;
  /** How often something knocks: a hammer, a wagon, a chain (a second). */
  knocks: number;
  /** A saw biting into timber now and then (a second). */
  saws: number;
}

/**
 * The place at this moment: `vigour` 0 stopped .. 1 well kept, `rain` 0..1,
 * `night` 0 day .. 1 dark, `wind` in m/s.
 */
export function ambienceOf(place: PlaceId, vigour: number, rain: number, night: number, wind: number): Ambience {
  const s = SETTING[place];
  const v = clamp(vigour, 0, 1);
  const day = 1 - clamp(night, 0, 1);
  // the work is heard only once a place is more than just ticking over, and is gone when it has stopped
  const work = clamp((v - 0.15) / 0.6, 0, 1);
  const a: Ambience = {
    air: clamp(0.25 + wind / 14 + (s.high ? 0.35 : 0), 0, 1),
    water: s.water ? 0.55 + 0.25 * clamp(wind / 10, 0, 1) : 0,
    rain: clamp(rain, 0, 1),
    // birds keep quiet in the rain and the dark; gulls only less so
    gulls: s.gulls ? 0.25 * (0.4 + 0.6 * day) * (1 - 0.5 * rain) : 0,
    birds: s.birds ? 0.35 * day * (1 - 0.8 * rain) : 0,
    hum: 0,
    humHz: 0,
    knocks: 0,
    saws: 0,
  };
  switch (s.work) {
    case 'crusher':
      Object.assign(a, { hum: 0.6 * work, humHz: 38, knocks: 0.35 * work });
      break;
    case 'pit':
      Object.assign(a, { hum: 0.5 * work, humHz: 50, knocks: 0.25 * work });
      break;
    case 'furnace':
      Object.assign(a, { hum: 0.75 * work, humHz: 31, knocks: 0.12 * work });
      break;
    case 'saw':
      Object.assign(a, { saws: 0.12 * work, knocks: 0.15 * work });
      break;
    case 'cranes':
      Object.assign(a, { hum: 0.25 * work, humHz: 44, knocks: 0.3 * work });
      break;
    case 'boatyard':
      Object.assign(a, { knocks: 0.4 * work });
      break;
    case 'market':
      Object.assign(a, { knocks: 0.15 * work * day });
      break;
    case 'sluice':
      Object.assign(a, { hum: 0.2 * work, humHz: 56, water: Math.max(a.water, 0.4 + 0.4 * work) });
      break;
    case 'light':
      Object.assign(a, { hum: 0.15 * work * night, humHz: 60 });
      break;
  }
  return a;
}

/** The phrase the day closes on: notes as semitones from the key, each with its length in beats. */
export type Phrase = readonly (readonly [number, number])[];
/** A good day: up and home. A poor one: a step down, and it does not quite come home. The country made: the long way round, and home. */
export const PHRASES: Record<'good' | 'poor' | 'made', Phrase> = {
  good: [[0, 1], [4, 1], [7, 1], [9, 0.5], [7, 0.5], [12, 2.5]],
  poor: [[7, 1], [4, 1], [2, 1], [0, 1], [-3, 2.5]],
  made: [[0, 1], [4, 1], [7, 1], [12, 1.5], [11, 0.5], [9, 1], [7, 1], [9, 0.5], [11, 0.5], [12, 3]],
};
