/**
 * The country left to run for a stretch of days, for the tests: every night
 * as the game runs it, and in the day an outfit that carries a few loads of
 * what places need to the ones worst off, from places that are working. How
 * the country fares tells whether the freight matters to it.
 */
import { TRADE } from '../../src/freight/jobs';
import { NEEDS, freshStock, isWorking, overnight, sources, supply, supplyOf, type Keeps } from '../../src/freight/stock';
import { PLACES, type PlaceId } from '../../src/world/worldData';

export interface Run {
  /** Places working at each dawn, as a share of those with a need. */
  working: number[];
  /** Places short or worse at each dawn, as a share. */
  short: number[];
  /** For each place, the longest run of dawns it was out. */
  longestOut: Partial<Record<PlaceId, number>>;
  /** The places that were out at some dawn and working again at a later one. */
  restored: Set<PlaceId>;
}

const needy = PLACES.filter((p) => NEEDS[p.id]).map((p) => p.id);
const mass = (from: PlaceId, name: string): number => TRADE[from].find((g) => g.name === name)!.mass;

/** Run the whole country (every place open) for `days`, with an outfit carrying `loads` staple loads a day. `keeps`: works done. */
export function runCountry(days: number, loads: number, keeps?: Keeps): Run {
  const stock = freshStock();
  const open = new Set(PLACES.map((p) => p.id));
  const run: Run = { working: [], short: [], longestOut: {}, restored: new Set() };
  const outFor: Partial<Record<PlaceId, number>> = {};
  const wasOut = new Set<PlaceId>();
  for (let day = 1; day <= days; day++) {
    // dawn: how the country stands
    let working = 0;
    let short = 0;
    for (const id of needy) {
      const s = supplyOf(stock[id]);
      if (s !== 'out') working++;
      if (s !== 'stocked') short++;
      if (s === 'out') {
        outFor[id] = (outFor[id] ?? 0) + 1;
        run.longestOut[id] = Math.max(run.longestOut[id] ?? 0, outFor[id]!);
        wasOut.add(id);
      } else {
        outFor[id] = 0;
        if (wasOut.has(id)) run.restored.add(id);
      }
    }
    run.working.push(working / needy.length);
    run.short.push(short / needy.length);
    // the day: the worst off first, from a place that can send it
    for (let n = 0; n < loads; n++) {
      const worst = [...needy].sort((a, b) => stock[a] - stock[b]);
      for (const to of worst) {
        const src = sources(to, TRADE).find((s) => isWorking(stock, s.from));
        if (!src) continue;
        supply(stock, to, src.name, mass(src.from, src.name), keeps);
        break;
      }
    }
    overnight(stock, day, open, TRADE, keeps);
  }
  return run;
}

export const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
