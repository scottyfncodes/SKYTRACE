/**
 * The ground a vehicle meets: what each strip's surface does to wheels, what
 * the open country does, and which way to leave a strip today. Pure, tested.
 */
import { lerp } from '../core/math';
import type { Ground } from '../vehicle/plane';
import type { Footing } from '../vehicle/truck';
import type { GroundKind, GroundPoint } from '../world/ground';
import { STRIPS, WATER_LEVEL, onStrip, stripPoint, stripYaw, type StripDef, type Surface } from '../world/worldData';
import type { Wind } from './weather';

export const SURFACE: Record<Surface, Ground> = {
  tarmac: { roll: 0.02, brake: 5.2, rough: 0, water: false },
  gravel: { roll: 0.04, brake: 4.2, rough: 0.12, water: false },
  grass: { roll: 0.055, brake: 3.6, rough: 0.15, water: false },
  sand: { roll: 0.11, brake: 3.2, rough: 0.1, water: false },
};
export const SURFACE_WORD: Record<Surface, string> = { tarmac: 'Sealed', gravel: 'Gravel', grass: 'Grass', sand: 'Soft sand' };

/** Ground at or below this is under water (m). */
export const SHORE = WATER_LEVEL + 0.6;
const WATER: Ground = { roll: 0.5, brake: 0, rough: 1, water: true };

/** The ground at a point: a strip's surface, water, or open country (rougher the steeper it is). */
export function groundAt(x: number, z: number, height: (x: number, z: number) => number): Ground {
  for (const s of STRIPS) if (onStrip(s, x, z, 1)) return SURFACE[s.surface];
  const h = height(x, z);
  if (h <= SHORE) return WATER;
  const steep = Math.hypot(height(x + 4, z) - height(x - 4, z), height(x, z + 4) - height(x, z - 4)) / 8;
  return { roll: 0.09, brake: 3.4, rough: Math.min(1, 0.5 + steep * 3), water: false };
}

/**
 * What each kind of ground does to a truck's tyres: grip dry and wet, what it
 * costs to roll on, how much more of that a heavy truck pays when it is wet
 * (mud), and how hard it shakes the bed.
 */
export const FOOTING: Record<GroundKind, { dry: number; wet: number; roll: number; sink: number; rough: number }> = {
  sealed: { dry: 0.9, wet: 0.62, roll: 0.015, sink: 0, rough: 0 },
  gravel: { dry: 0.62, wet: 0.42, roll: 0.03, sink: 0, rough: 0.1 },
  dirt: { dry: 0.56, wet: 0.38, roll: 0.045, sink: 0.035, rough: 0.2 },
  grass: { dry: 0.52, wet: 0.3, roll: 0.07, sink: 0.045, rough: 0.45 },
  sand: { dry: 0.45, wet: 0.45, roll: 0.12, sink: 0.03, rough: 0.3 },
  water: { dry: 0.3, wet: 0.3, roll: 0.5, sink: 0, rough: 1 },
};
export const GROUND_WORD: Record<GroundKind, string> = { sealed: 'Sealed', gravel: 'Gravel', dirt: 'Dirt', grass: 'Grass', sand: 'Sand', water: 'Water' };
/** The ground in a word, as it is today: dirt in the rain is mud. */
export const groundWord = (kind: GroundKind, wet: number): string => (wet > 0.3 && kind === 'dirt' ? 'Mud' : `${wet > 0.3 && kind !== 'water' ? 'Wet ' : ''}${wet > 0.3 ? GROUND_WORD[kind].toLowerCase() : GROUND_WORD[kind]}`);

/** What a truck's tyres find at a point, `wet` from 0 dry to 1 running with it. */
export function footing(g: GroundPoint, wet: number): Footing {
  const f = FOOTING[g.kind];
  return { h: g.h, mu: lerp(f.dry, f.wet, wet), roll: f.roll, sink: f.sink * wet, rough: f.rough, loose: g.kind !== 'sealed', water: g.kind === 'water' };
}

export const RATING: Record<StripDef['rating'], { name: string; mark: string }> = {
  1: { name: 'Green', mark: 'circle' },
  2: { name: 'Blue', mark: 'square' },
  3: { name: 'Black', mark: 'diamond' },
  4: { name: 'Double black', mark: 'diamonds' },
};

export interface Departure {
  /** Rolling toward end B? */
  towardB: boolean;
  /** Where the run starts and the way it points. */
  x: number;
  z: number;
  yaw: number;
  /** Wind down the nose on the run (m/s; negative: a tailwind). */
  headwind: number;
  /** Wind across it (m/s). */
  crosswind: number;
  /** Rise per metre along the run (negative: downhill). */
  slope: number;
  /** Strip ahead of the wheels (m). */
  run: number;
}

/** The run starts this far in from the end of the strip (m). */
export const THRESHOLD = 8;

/** What a slope is worth as wind: one percent of hill counts like this much headwind (m/s). */
const HILL = 60;
/** Lighter than this along a level strip, the wind is no reason to go round to the far end (m/s). */
export const LIGHT_WIND = 2.6;

/** Leaving a strip: into the wind and down the hill, whichever counts for more; on a one-way strip, the only way out. */
export function departure(s: StripDef, wind: Wind): Departure {
  // wind component along A→B: positive blows toward B (a tailwind for a run toward B)
  const alongB = wind.x * s.dx + wind.z * s.dz;
  const towardB = s.oneWay ? false : alongB + s.slope * HILL <= 0;
  const dir = towardB ? 1 : -1;
  const p = stripPoint(s, -dir * (s.length / 2 - THRESHOLD));
  return { towardB, x: p.x, z: p.z, yaw: stripYaw(s, towardB), headwind: -alongB * dir, crosswind: Math.abs(-wind.x * s.dz + wind.z * s.dx), slope: s.slope * dir, run: s.length - THRESHOLD };
}

/**
 * Arriving: which end to land toward, and the wind down the nose doing it
 * (m/s). Into the wind and up the hill; on a level strip in light air,
 * straight in from wherever you are (`from`); on a one-way strip, the only
 * way there is.
 */
export function arrival(s: StripDef, wind: Wind, from?: { x: number; z: number }): { towardB: boolean; headwind: number; slope: number } {
  const alongB = wind.x * s.dx + wind.z * s.dz;
  let towardB = s.slope * HILL - alongB >= 0;
  if (s.oneWay) towardB = true;
  else if (from && Math.abs(alongB) < LIGHT_WIND && Math.abs(s.slope) < 0.015) towardB = (from.x - s.x) * s.dx + (from.z - s.z) * s.dz < 0;
  const dir = towardB ? 1 : -1;
  return { towardB, headwind: -alongB * dir, slope: s.slope * dir };
}
