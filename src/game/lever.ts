/**
 * The one lever under the thumb, and what its travel means: in the aeroplane
 * the bottom of it is the wheel brakes and the rest is power; in the truck,
 * which is driven on its brakes, a good deal more of it is theirs; in the
 * scow, which has none, it is an engine telegraph. Pure, tested.
 */
import { clamp } from '../core/math';
import { BRAKE_AT } from '../vehicle/plane';

/** The aeroplane: the bottom of the lever's travel is the brakes. */
export const BRAKE_BAND = 0.12;
export const leverToThrottle = (v: number): number => (v <= BRAKE_BAND ? 0 : BRAKE_AT + ((v - BRAKE_BAND) / (1 - BRAKE_BAND)) * (1 - BRAKE_AT));
export const throttleToLever = (t: number): number => (t < BRAKE_AT ? (t / BRAKE_AT) * BRAKE_BAND * 0.5 : BRAKE_BAND + ((t - BRAKE_AT) / (1 - BRAKE_AT)) * (1 - BRAKE_BAND));

/** The truck: this much of the lever is the brakes, harder the further down, with a little either side of the join that is neither. */
export const ROAD_BAND = 0.3;
const SLACK = 0.03;

export function leverToPedals(v: number): { throttle: number; brake: number } {
  return { brake: clamp((ROAD_BAND - SLACK - v) / (ROAD_BAND - SLACK), 0, 1), throttle: clamp((v - ROAD_BAND - SLACK) / (1 - ROAD_BAND - SLACK), 0, 1) };
}

/** Where the lever sits for these pedals (for the keyboard, which has no lever to look at). */
export function pedalsToLever(throttle: number, brake: number): number {
  if (brake > 0.02) return (1 - clamp(brake, 0, 1)) * (ROAD_BAND - SLACK);
  return throttle > 0 ? ROAD_BAND + SLACK + clamp(throttle, 0, 1) * (1 - ROAD_BAND - SLACK) : ROAD_BAND;
}

/**
 * The scow: the bottom of the lever is astern, harder the further down; a
 * little above that the engine is stopped; the rest is ahead. -1 full astern .. 1 full ahead.
 */
export const WATER_BAND = ROAD_BAND;
export function leverToTelegraph(v: number): number {
  const p = leverToPedals(v);
  return p.throttle - p.brake;
}

/** Where the lever sits for this much engine. */
export const telegraphToLever = (l: number): number => pedalsToLever(Math.max(0, l), Math.max(0, -l));
