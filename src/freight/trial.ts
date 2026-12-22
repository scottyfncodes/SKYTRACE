/**
 * Try the winter (`?try=winter`): an outfit a month in, with the country made and the first snow two nights away,
 * so the late game can be played on a phone in an evening. It is built in memory and never saved: the real
 * outfit on the phone is left as it was.
 */
import { newCompany, type Company } from './company';
import { runOffer } from './runs';
import { NEEDS } from './stock';
import { WORKS, type Works } from './works';
import { PLACES, type PlaceId } from '../world/worldData';

/** The places left without a run of their own: the three high strips (air only) and Lowmoor, out on the water. */
const UNRUN: readonly PlaceId[] = ['kell', 'corrie', 'mesa', 'lowmoor'];

export function trialWinter(): Company {
  const c = newCompany();
  const day = 32;
  c.day = day;
  c.standingPts = 60;
  c.legs = 260;
  c.delivered = 240;
  c.earned = 168000;
  c.cash = 14500;
  c.bestDay = 6800;
  const works: Works = {};
  for (const w of WORKS) works[w.id] = { have: {}, built: 26, times: w.again ? 2 : 1 };
  c.works = works;
  // every milestone already said, so the morning is about the winter
  c.told = ['first', 'drove', 'sailed', 'mark:made', 'mark:back', 'mark:thrive', 'mark:copper', 'mark:half', 'mark:whole', ...WORKS.map((w) => `mark:work:${w.id}`)];
  for (const p of PLACES) {
    if (!NEEDS[p.id]) continue;
    // stocks as a working country has them at the end of a month: most full, a few lower
    // (the places with no run are where the winter will bite: low enough to need you, not so low it is already lost)
    c.stock[p.id] = UNRUN.includes(p.id) ? 5 : 5 + ((p.id.length * 7) % 4) / 2;
    c.thriving[p.id] = c.stock[p.id] >= 5 ? 3 : 0;
    if (UNRUN.includes(p.id)) continue;
    const o = runOffer(p.id, {}, 5);
    if (o) c.runs[p.id] = { from: o.from, name: o.name, since: 20 + (p.id.length % 9) };
  }
  c.winter = { next: day + 2, cold: [], past: [], stores: [] };
  return c;
}
