/**
 * The ground a wheel stands on. The land is a ten-metre grid; a road is a
 * built thing with its own height at every point of its width, a bridge has
 * a deck and nothing beside it, and a yard is a level pad. This is where the
 * three are put together, for the truck, the camera and anything else that
 * has to stand on what is drawn. Pure: no rendering here.
 */
import { lerp, smoothstep } from '../core/math';
import type { RoadHit, RoadNetwork } from './roads';
import { PLACES, WATER_LEVEL, YARD_RADIUS, stripAt, type RoadSurface, type Surface } from './worldData';

export type GroundKind = RoadSurface | 'grass' | 'sand' | 'water';

export interface GroundPoint {
  h: number;
  kind: GroundKind;
  /** The road under this point, if it is on one. */
  road: RoadHit | null;
}

/** A road's surface eases into the land over this far beyond its edge (m). */
export const VERGE = 3;
/** Deeper than this and a truck is not coming out (m). */
export const FORD = 0.35;

const STRIP_KIND: Record<Surface, GroundKind> = { tarmac: 'sealed', gravel: 'gravel', grass: 'grass', sand: 'sand' };

export class Ground {
  private readonly pads: { x: number; z: number; h: number }[] = [];

  constructor(
    private readonly land: (x: number, z: number) => number,
    readonly roads: RoadNetwork,
  ) {
    for (const p of PLACES) {
      if (!p.yard) continue;
      const hit = roads.nearest(p.yard.x, p.yard.z, 12);
      this.pads.push({ x: p.yard.x, z: p.yard.z, h: hit ? hit.h : land(p.yard.x, p.yard.z) });
    }
  }

  at(x: number, z: number): GroundPoint {
    const land = this.land(x, z);
    let h = land;
    let kind: GroundKind = land < WATER_LEVEL - FORD ? 'water' : 'grass';
    const strip = kind === 'grass' ? stripAt(x, z, 1) : null;
    if (strip) kind = STRIP_KIND[strip.surface];
    for (const pad of this.pads) {
      const d = Math.hypot(x - pad.x, z - pad.z);
      if (d >= YARD_RADIUS) continue;
      h = lerp(pad.h, land, smoothstep(YARD_RADIUS - VERGE, YARD_RADIUS, d));
      kind = 'gravel';
    }
    // a road is its own height right across; beyond its edge it eases into the land.
    // Where two meet, each counts by how nearly the point is on it, so a junction has no step.
    let sum = 0;
    let weight = 0;
    let most = 0;
    let on: RoadHit | null = null;
    for (const hit of this.roads.around(x, z, 12)) {
      const over = Math.abs(hit.d) - hit.road.def.width / 2;
      // a bridge has a deck and then nothing
      if (hit.bridge) {
        if (over <= 0) return { h: hit.h, kind: hit.road.def.surface, road: hit };
        continue;
      }
      const w = over <= 0 ? 1 : 1 - smoothstep(0, VERGE, over);
      if (w <= 0) continue;
      sum += w * hit.h;
      weight += w;
      if (w > most || (w === most && on && Math.abs(hit.d) < Math.abs(on.d))) {
        most = w;
        on = hit;
      }
    }
    if (!on) return { h, kind, road: null };
    return { h: lerp(h, sum / weight, most), kind: most >= 1 ? on.road.def.surface : kind, road: most >= 1 ? on : null };
  }

  height(x: number, z: number): number {
    return this.at(x, z).h;
  }

  /** On a bridge: the point back inside the rails if this one is at or beyond them (null: it is fine, or not on a bridge). */
  rail(x: number, z: number, clear: number): { x: number; z: number } | null {
    const hit = this.roads.nearest(x, z, 12);
    if (!hit || !hit.bridge) return null;
    const lim = hit.road.def.width / 2 - clear;
    if (Math.abs(hit.d) <= lim) return null;
    const push = Math.abs(hit.d) - lim;
    // right of the direction of travel is (-tz, tx)
    const side = Math.sign(hit.d);
    return { x: x - -hit.tz * side * push, z: z - hit.tx * side * push };
  }
}
