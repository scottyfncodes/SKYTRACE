import { describe, expect, it } from 'vitest';
import type { Item } from '../src/freight/cargo';
import { SAVE_KEY, loadCompany, newCompany, standingOf, type Company } from '../src/freight/company';
import { BIG, BIG_PAY, TRADE, bigState, makeItem, offersAt, openPlaces, roadDistance, serves, waterDistanceBetween } from '../src/freight/jobs';
import { closeDay, marksReached, settle, settleRoad, type DayLedger, type FlightLog } from '../src/freight/ledger';
import { FULL, NEEDS, THRIVE, countMornings, countryLine, isStaple, isThriving, suppliers, type Thriving } from '../src/freight/stock';
import { bigWords, countryHtml, countryWords, needRows } from '../src/ui/chart';
import { backWords, turnWords } from '../src/ui/paper';
import { EASE, EASE_UP, THRIVING, easeTo, litShare, slewShare, smokeShare, furnaceShare, beamOf, vigours } from '../src/world/life';
import { PLACES, type PlaceId } from '../src/world/worldData';

const ALL = 1e7;
const everyone = (): Set<PlaceId> => new Set(PLACES.map((p) => p.id));
const stocked = (): Record<PlaceId, number> => Object.fromEntries(PLACES.map((p) => [p.id, FULL])) as Record<PlaceId, number>;
const needy = PLACES.filter((p) => NEEDS[p.id]).map((p) => p.id);
/** Every needy place thriving. */
const allThriving = (): Thriving => Object.fromEntries(needy.map((id) => [id, THRIVE])) as Thriving;
/** A place a place runs on that can itself run out (home never does). */
const behindOf = (place: PlaceId): PlaceId => suppliers(place, TRADE).find((p) => NEEDS[p])!;
const flight: FlightLog = { airTime: 60, worst: { vs: 1.2, side: 0 }, bounces: 0 };
let id = 1;
const carry = (name: string, mass: number, from: PlaceId, to: PlaceId): Item => ({ ...makeItem({ name, trait: 'liquid', mass, to: [to], standing: 1 }, from, to), id: id++ });

describe('thriving: woken stocked three mornings running', () => {
  it('counts each stocked morning, and starts again from none the morning a place wakes short', () => {
    const t: Thriving = {};
    const stock = stocked();
    const open = everyone();
    for (let m = 1; m <= THRIVE; m++) {
      expect(isThriving(t, 'skerry')).toBe(false);
      countMornings(t, stock, open);
      expect(t.skerry).toBe(m);
    }
    expect(isThriving(t, 'skerry')).toBe(true);
    stock.skerry = 1.5; // short
    countMornings(t, stock, open);
    expect(t.skerry).toBeUndefined();
    expect(isThriving(t, 'skerry')).toBe(false);
    expect(t.port).toBe(THRIVE + 1);
  });

  it('counts only places open to the outfit that need anything', () => {
    const t: Thriving = { airfield: 9, corrie: 9 };
    countMornings(t, stocked(), new Set<PlaceId>(['airfield', 'quarry']));
    expect(t).toEqual({ quarry: 1 });
  });

  it('starts at none, and a bad save cannot put anything but a count of mornings for a real place in', () => {
    expect(newCompany().thriving).toEqual({});
    const data = new Map<string, string>([[SAVE_KEY, JSON.stringify({ ...newCompany(), thriving: { port: 4, mine: -2, skerry: 'x', nowhere: 9, ashby: 2.6 } })]]);
    const c = loadCompany({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
    expect(c.thriving).toEqual({ port: 4, ashby: 3 });
  });
});

describe('the country line', () => {
  it('sorts the open places into thriving, working, short and out, and says it in a line', () => {
    const stock = stocked();
    stock.skerry = 0.2;
    stock.redwater = 1.2;
    const l = countryLine(stock, { port: 3, mine: 5, quarry: 2 }, everyone());
    expect(l.places).toBe(needy.length);
    expect(l).toMatchObject({ thriving: 2, short: 1, out: 1 });
    expect(l.thriving + l.stocked + l.short + l.out).toBe(l.places);
    expect(countryWords(l)).toBe(`${needy.length - 1} of ${needy.length} places working, 2 thriving, 1 short`);
    const html = countryHtml(l);
    // the bar is in the order of how well each is doing, each part as wide as its count
    expect(html.indexOf('cl-thrive')).toBeLessThan(html.indexOf('cl-work'));
    expect(html.indexOf('cl-short')).toBeLessThan(html.indexOf('cl-out'));
    expect(html).toContain('cl-thrive" style="flex-grow:2"');
    expect(html).toContain('cl-out" style="flex-grow:1"');
  });

  it('leaves out what is not so, and counts only the places open at the start', () => {
    const open = new Set(openPlaces(1));
    const l = countryLine(stocked(), {}, open);
    expect(l.places).toBe([...open].filter((id) => NEEDS[id]).length);
    expect(countryWords(l)).toBe(`${l.places} of ${l.places} places working`);
    expect(countryHtml(l)).not.toContain('cl-out');
    expect(countryHtml(countryLine(stocked(), {}, new Set<PlaceId>(['airfield'])))).toBe('');
  });
});

describe('big loads', () => {
  it('are each more than the Heron lifts, go by road or water from where they start, and supply where they go', () => {
    for (const [from, goods] of Object.entries(BIG) as [PlaceId, NonNullable<(typeof BIG)[PlaceId]>][]) {
      for (const b of goods) {
        const to = b.to[0];
        expect(b.mass, b.name).toBeGreaterThan(400);
        expect(b.mass, b.name).toBeLessThanOrEqual(2400);
        expect(isStaple(to, b.name), `${b.name} is what ${to} runs on`).toBe(true);
        const road = serves('truck', from) && serves('truck', to) && Number.isFinite(roadDistance(from, to));
        const water = serves('scow', from) && serves('scow', to) && Number.isFinite(waterDistanceBetween(from, to));
        expect(road || water, `${b.name}: ${from} to ${to}`).toBe(true);
        // never ordinary freight: the overnight carts do not run it
        expect((TRADE[from] ?? []).some((t) => t.name === b.name)).toBe(false);
      }
    }
  });

  it('wait for the place to thrive, then for everything it runs on to be coming in', () => {
    const stock = stocked();
    const t: Thriving = { redwater: 2 };
    expect(bigState('redwater', 5, stock, t)).toMatchObject({ kind: 'thrive', mornings: 2 });
    t.redwater = THRIVE;
    expect(bigState('redwater', 5, stock, t)).toMatchObject({ kind: 'ready', to: 'port' });
    const behind = behindOf('redwater');
    stock[behind] = 0.1;
    expect(bigState('redwater', 5, stock, t)).toEqual(expect.objectContaining({ kind: 'chain', stopped: [behind] }));
    // short behind it is still working: only a stopped place breaks the chain
    stock[behind] = 1;
    expect(bigState('redwater', 5, stock, t).kind).toBe('ready');
  });

  it('wait for the outfit to be trusted with them, and go to whichever place is lowest', () => {
    const stock = stocked();
    const t = allThriving();
    expect(bigState('skerry', 3, stock, t).kind).toBe('none'); // not open yet
    // the village is open from the start, the school's stone only for an outfit trusted further
    expect(bigState('quarry', 1, stock, t)).toMatchObject({ kind: 'locked' });
    expect(bigState('quarry', 2, stock, t)).toMatchObject({ kind: 'ready', to: 'village' });
    expect(bigState('port', 2, stock, t).kind).toBe('none'); // nowhere it could go is open yet
    expect(bigState('port', 3, stock, t)).toMatchObject({ kind: 'ready', to: 'redwater' });
    stock.skerry = 2.5;
    expect(bigState('port', 5, stock, t)).toMatchObject({ kind: 'ready', to: 'skerry' });
    expect(bigState('airfield', 5, stock, t).kind).toBe('none');
  });

  it('come first on a thriving place\'s board, paying the most, and a thriving place has one more load besides', () => {
    const stock = stocked();
    const plain = offersAt('redwater', 3, 5, stock, {});
    const good = offersAt('redwater', 3, 5, stock, { redwater: THRIVE });
    expect(good.length).toBe(plain.length + 1);
    expect(good[0].big).toBe(true);
    expect(good[0].name).toBe('Copper for the ship');
    expect(good[0].to).toBe('port');
    const plainPay = makeItem(BIG.redwater![0], 'redwater', 'port').pay;
    expect(good[0].pay).toBe(Math.round((plainPay * BIG_PAY) / 5) * 5);
    expect(good.slice(1).every((it) => !it.big)).toBe(true);
    expect(Math.max(...good.slice(1).map((it) => it.pay))).toBeLessThan(good[0].pay);
    // a broken chain: thriving still, so one more load, but not the big one
    stock[behindOf('redwater')] = 0;
    const broken = offersAt('redwater', 3, 5, stock, { redwater: THRIVE });
    expect(broken.length).toBe(plain.length + 1);
    expect(broken.some((it) => it.big)).toBe(false);
  });

  it('say on the chart what each place is waiting for', () => {
    const stock = stocked();
    const life = (thriving: Thriving) => ({ stock, thriving, lastIn: {}, lanes: {}, day: 1 });
    expect(bigWords('redwater', life({ redwater: 1 }), 5)).toContain('2 more mornings');
    expect(bigWords('redwater', life({ redwater: THRIVE }), 5)).toContain('on its board');
    expect(bigWords('quarry', life({}), 1)).toContain('for a');
    stock[behindOf('redwater')] = 0;
    expect(bigWords('redwater', life({ redwater: THRIVE }), 5)).toContain('is working again');
    const rows = needRows('redwater', life({ redwater: THRIVE }), 5);
    expect(rows.find((r) => r.k === 'Needs')!.v).toContain('Thriving');
    expect(needRows('airfield', life({}), 5)).toEqual([]);
  });
});

describe('brought back', () => {
  const outAt = (place: PlaceId): Company => {
    const c = newCompany();
    c.standingPts = ALL;
    c.stock[place] = 0;
    return c;
  };

  it('a delivery that puts a place that had run out back to work says so on the receipt and in the day', () => {
    const c = outAt('skerry');
    c.items = [carry('Lamp oil', 200, 'port', 'skerry')];
    const r = settle(c, flight, 'skerry');
    expect(r.restored).toBe(true);
    expect(c.today.back).toEqual(['skerry']);
    expect(backWords('skerry')).toMatch(/^The light at Skerry is lit again\./);
    // again the same day: no second line in the day
    c.stock.skerry = 0;
    c.items = [carry('Lamp oil', 200, 'port', 'skerry')];
    settle(c, flight, 'skerry');
    expect(c.today.back).toEqual(['skerry']);
  });

  it('only when it was out, only when it is working after, and only with what it runs on', () => {
    const short = outAt('skerry');
    short.stock.skerry = 1;
    short.items = [carry('Lamp oil', 200, 'port', 'skerry')];
    expect(settle(short, flight, 'skerry').restored).toBeUndefined();
    const wrong = outAt('skerry');
    wrong.items = [carry('Crate', 200, 'port', 'skerry')];
    expect(settle(wrong, flight, 'skerry').restored).toBeUndefined();
    expect(wrong.today.back).toEqual([]);
    const road = outAt('village');
    road.items = [carry('Stone for the new school', 2000, 'quarry', 'village')];
    expect(settleRoad(road, { driveTime: 120, stop: 0.5 }, 'village').restored).toBe(true);
  });

  it('and says it, with what it sends again', () => {
    expect(backWords('ashby')).toMatch(/is working again\./);
    expect(backWords('redwater')).toContain('It sends copper');
    expect(turnWords({ back: ['skerry', 'port'], thriving: ['mine'], marks: [] })).toBe('Back at work: Skerry Light and Port Varrow. Thriving from tomorrow: Blackwater Mine.');
    expect(turnWords({ back: [], thriving: [], marks: [] })).toBe('');
    // what the day's milestone says is not said twice
    expect(turnWords({ back: ['skerry'], thriving: ['mine'], marks: [{ id: 'back', stamp: '', line: '' }] })).toBe('Thriving from tomorrow: Blackwater Mine.');
  });
});

describe('ledger milestones', () => {
  const open = (): Company => {
    const c = newCompany();
    c.standingPts = ALL;
    for (const p of PLACES) c.stock[p.id] = FULL;
    return c;
  };

  it('are few, each reached once and kept, the day the country is what each says', () => {
    const c = open();
    c.today.back = ['skerry'];
    const first = closeDay(c);
    expect(first.back).toEqual(['skerry']);
    expect(first.marks[0]).toMatchObject({ id: 'back', stamp: 'Brought back' });
    expect(first.marks[0].line).toContain('Skerry Light');
    expect(c.told).toContain('mark:back');
    expect(first.marks.map((m) => m.id)).not.toContain('thrive');
    // stocked every morning: on the third, every place thrives at once, and the milestones come one a day
    const later: DayLedger[] = [];
    for (let d = 0; d < 6; d++) {
      for (const p of PLACES) c.stock[p.id] = FULL;
      later.push(closeDay(c));
    }
    expect(later[0].marks.map((m) => m.id)).not.toContain('thrive');
    expect(later[1].thriving.length).toBe(needy.length);
    expect(later[1].marks.map((m) => m.id)).toEqual(['thrive']);
    for (const l of [first, ...later]) expect(l.marks.length).toBeLessThanOrEqual(1);
    // all five, each once, and never again
    const all = [first, ...later].flatMap((l) => l.marks.map((m) => m.id));
    expect([...all].sort()).toEqual(['back', 'copper', 'half', 'thrive', 'whole']);
    c.today.back = ['port'];
    expect(closeDay(c).marks).toEqual([]);
    expect(c.told.filter((t) => t.startsWith('mark:')).length).toBe(5);
  });

  it('the country running needs every place in it open, working and stocked', () => {
    const c = open();
    expect(marksReached(c).map((m) => m.id)).toEqual(['whole']);
    c.stock.mine = 1;
    expect(marksReached(c)).toEqual([]);
    c.stock.mine = FULL;
    c.standingPts = 0;
    expect(marksReached(c)).toEqual([]);
  });

  it('read the company as it is, and none comes before it is so', () => {
    const c = newCompany();
    expect(marksReached(c)).toEqual([]);
    c.standingPts = ALL;
    c.thriving = { mine: THRIVE, redwater: THRIVE };
    expect(marksReached(c).map((m) => m.id)).toEqual(['thrive']);
    c.thriving.port = THRIVE;
    expect(marksReached(c).map((m) => m.id)).toEqual(['thrive', 'copper']);
    // half the country needs a country: not at the start, with a few places open
    const early = newCompany();
    early.thriving = { quarry: THRIVE, sands: THRIVE, village: THRIVE, inn: THRIVE };
    expect(standingOf(early)).toBe(1);
    expect(marksReached(early).map((m) => m.id)).toEqual(['thrive']);
  });

  it('a place that newly thrives is named once, the morning it does', () => {
    const c = open();
    c.thriving = { port: THRIVE - 1, mine: THRIVE + 3 };
    const l = closeDay(c);
    expect(l.thriving).toContain('port');
    expect(l.thriving).not.toContain('mine');
    expect(closeDay(c).thriving).not.toContain('port');
  });
});

describe('a thriving place in the world', () => {
  it('shows as more than working: more windows lit, busier cranes, and nothing else past full', () => {
    const v = vigours(stocked(), everyone(), { port: THRIVE });
    expect(v.port).toBe(THRIVING);
    expect(v.skerry).toBe(1);
    expect(litShare(THRIVING)).toBeCloseTo(0.9, 5);
    expect(litShare(THRIVING)).toBeGreaterThan(litShare(1));
    expect(slewShare(THRIVING)).toBeGreaterThan(slewShare(1));
    expect(smokeShare(THRIVING)).toBe(smokeShare(1));
    expect(furnaceShare(THRIVING)).toBe(furnaceShare(1));
    for (const t of [0, 1.3, 7.7]) expect(beamOf(THRIVING, 1, t)).toBe(beamOf(1, 1, t));
    // a thriving place that runs short is short, whatever its count says
    const s = stocked();
    s.port = 1;
    expect(vigours(s, everyone(), { port: THRIVE }).port).toBeLessThan(1);
    // and closed places are not thriving
    expect(vigours(stocked(), new Set<PlaceId>(['airfield']), { port: THRIVE }).port).not.toBe(THRIVING);
  });

  it('comes back slower than it goes, so a recovery is there to be watched', () => {
    expect(EASE_UP).toBeGreaterThan(EASE);
    const down = 1 - easeTo(1, 0, 0.5);
    const up = easeTo(0, 1, 0.5);
    expect(up).toBeLessThan(down);
    expect(up).toBeGreaterThan(0);
  });
});
