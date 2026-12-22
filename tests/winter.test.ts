import { describe, expect, it } from 'vitest';
import { loadCompany, newCompany, saveCompany, standingOf, type Company } from '../src/freight/company';
import { TRADE, openPlaces } from '../src/freight/jobs';
import { closeDay, springMark } from '../src/freight/ledger';
import { FULL, NEEDS, overnight } from '../src/freight/stock';
import { trialWinter } from '../src/freight/trial';
import { COLD, LENGTH, REST, STORE, WARN, buildStore, countCold, endWinter, firstWinter, keepAt, keptOf, loadWinter, nightOf, nightWords, runGoes, runWeather, runsKept, seasonOf, storeCost, winterLine, winterNote, winterWay, type Winter } from '../src/freight/winter';
import { KEEP_BUILT, WORKS, madeOn } from '../src/freight/works';
import { winterWords } from '../src/ui/paper';
import { storeSection } from '../src/ui/chart';
import { PLACES, type PlaceId } from '../src/world/worldData';

const NEEDY = PLACES.filter((p) => NEEDS[p.id]).map((p) => p.id);
const ALL = new Set(NEEDY);

/** A country made on day 20, no winter yet. */
function made(): Company {
  const c = newCompany();
  c.day = 24;
  c.standingPts = 60;
  for (const w of WORKS) c.works[w.id] = { have: {}, built: 20, times: 1 };
  c.told = ['mark:made', 'mark:back', 'mark:thrive', 'mark:copper', 'mark:half', 'mark:whole', ...WORKS.map((w) => `mark:work:${w.id}`)];
  return c;
}

/** Close days with nobody carrying anything, until the day `to` is closed. */
function closeTo(c: Company, to: number) {
  const out = [];
  while (c.day <= to) out.push(closeDay(c));
  return out;
}

describe('the year', () => {
  it('is nothing until the country is made, then warns, then is winter for its nights, then rests', () => {
    expect(seasonOf(undefined, 5)).toEqual({ kind: 'none' });
    const w = firstWinter(30);
    expect(w.next).toBe(30 + WARN);
    expect(seasonOf(w, 30)).toEqual({ kind: 'coming', in: WARN, from: w.next });
    expect(seasonOf(w, w.next)).toMatchObject({ kind: 'winter', night: 1, left: LENGTH - 1 });
    expect(seasonOf(w, w.next + LENGTH - 1)).toMatchObject({ kind: 'winter', night: LENGTH, left: 0, spring: w.next + LENGTH });
    endWinter(w);
    expect(seasonOf(w, w.next - 1)).toMatchObject({ kind: 'coming', in: 1 });
    expect(w.next).toBe(30 + WARN + LENGTH + REST);
  });

  it('has its nights: some gales, some snow, the same for the same day', () => {
    const nights = Array.from({ length: 120 }, (_, i) => nightOf(20 + i));
    const gales = nights.filter((n) => n.gale).length;
    const snow = nights.filter((n) => n.snow).length;
    expect(gales).toBeGreaterThan(10);
    expect(gales).toBeLessThan(60);
    expect(snow).toBeGreaterThan(10);
    expect(snow).toBeLessThan(70);
    expect(nightOf(57)).toEqual(nightOf(57));
    expect(nightWords({ gale: false, snow: false })).toBe('');
    expect(nightWords({ gale: true, snow: false })).toMatch(/boats/);
    expect(nightWords({ gale: false, snow: true })).toMatch(/high strips/);
  });
});

describe('runs in winter weather', () => {
  const c = trialWinter();
  const runs = Object.entries(c.runs) as [PlaceId, { from: PlaceId }][];
  const road = runs.filter(([to, r]) => runWeather(to, r.from) === '');
  const water = runs.filter(([to, r]) => runWeather(to, r.from) === 'gale');

  it('the trial country has lorry runs and boat runs to weigh', () => {
    expect(road.length).toBeGreaterThan(3);
    expect(water.length).toBeGreaterThan(0);
  });

  it('lorries go every night; boats stay in for gales and not for snow', () => {
    for (const night of [{ gale: true, snow: true }, { gale: false, snow: false }]) for (const [to, r] of road) expect(runGoes(to, r.from, night)).toBe(true);
    for (const [to, r] of water) {
      expect(runGoes(to, r.from, { gale: true, snow: false })).toBe(false);
      expect(runGoes(to, r.from, { gale: false, snow: true })).toBe(true);
    }
    expect(runsKept(c.runs, { gale: false, snow: false })).toEqual([]);
    expect(runsKept(c.runs, { gale: true, snow: false }).sort()).toEqual(water.map(([to]) => to).sort());
  });

  it('a place is told how its run fares', () => {
    expect(winterWay(road[0][0], c.runs)).toBe('Its run comes by road, every night');
    expect(winterWay(water[0][0], c.runs)).toMatch(/by water/);
    expect(winterWay('corrie', c.runs)).toMatch(/^No run of yours/);
  });
});

describe('winter stores', () => {
  it('cost more the further out they are, in $500s, from $2,500 to $7,000', () => {
    const costs = NEEDY.map(storeCost);
    for (const n of costs) expect(n % 500).toBe(0);
    expect(Math.min(...costs)).toBe(2500);
    expect(Math.max(...costs)).toBe(7000);
  });

  it('keep six more days on top of what the work keeps, once, with the cash in hand', () => {
    const c = made();
    c.winter = firstWinter(c.day);
    expect(keepAt('village', c.works, c.winter)).toBe(KEEP_BUILT);
    expect(keepAt('corrie', c.works, c.winter)).toBe(FULL);
    c.cash = storeCost('corrie') - 1;
    expect(buildStore(c, 'corrie')).toBe(false);
    c.cash += 1;
    expect(buildStore(c, 'corrie')).toBe(true);
    expect(c.cash).toBe(0);
    expect(keepAt('corrie', c.works, c.winter)).toBe(FULL + STORE);
    c.cash = 99999;
    expect(buildStore(c, 'corrie')).toBe(false);
    expect(buildStore({ cash: 99999 }, 'village')).toBe(false);
  });

  it('show on a place sheet with what they cost, and say when the cash is short', () => {
    const c = made();
    c.winter = firstWinter(c.day);
    c.cash = 100;
    const html = storeSection('corrie', c as never);
    expect(html).toContain('data-store="corrie"');
    expect(html).toMatch(/short/);
  });
});

describe('a winter counted', () => {
  it('lists each place that ran out once, and goes on the record at spring', () => {
    const w: Winter = firstWinter(10);
    const stock = Object.fromEntries(PLACES.map((p) => [p.id, 4])) as Record<PlaceId, number>;
    stock.corrie = 0;
    expect(countCold(w, stock, ALL)).toEqual(['corrie']);
    expect(countCold(w, stock, ALL)).toEqual([]);
    const past = endWinter(w);
    expect(past.cold).toEqual(['corrie']);
    expect(keptOf(past)).toBe(false);
    expect(w.cold).toEqual([]);
    expect(springMark(past, 1)).toMatchObject({ id: 'spring', stamp: 'Spring' });
    expect(springMark({ from: 10, cold: [] }, 1)).toMatchObject({ stamp: 'The winter kept' });
  });

  it('a winter night uses half as much again, and the carts get through half as often', () => {
    const plain = Object.fromEntries(PLACES.map((p) => [p.id, 5])) as Record<PlaceId, number>;
    const cold = { ...plain };
    overnight(plain, 40, ALL, TRADE, undefined, { use: 1, carts: 0 });
    overnight(cold, 40, ALL, TRADE, undefined, { use: COLD, carts: 0 });
    expect(plain.corrie).toBeCloseTo(4);
    expect(cold.corrie).toBeCloseTo(5 - COLD);
  });
});

describe('the save', () => {
  it('has no winter before the country is made, and is given one with the full warning after', () => {
    expect(loadWinter(undefined, 0, 30)).toBeUndefined();
    expect(loadWinter(undefined, 20, 30)).toEqual(firstWinter(30));
    expect(loadWinter({ next: 'x' }, 20, 30)).toEqual(firstWinter(30));
  });

  it('keeps what is sound and drops what is not', () => {
    const w = loadWinter({ next: 50, cold: ['corrie', 'nowhere', 'corrie', 'airfield'], stores: ['mesa', 7], past: [{ from: 22, cold: ['kell'] }, null, { from: 'x' }] }, 20, 45)!;
    expect(w).toEqual({ next: 50, cold: ['corrie'], stores: ['mesa'], past: [{ from: 22, cold: ['kell'] }] });
  });

  it('a store keeps its extra days across a save', () => {
    const c = made();
    c.winter = firstWinter(c.day);
    c.cash = 99999;
    buildStore(c, 'corrie');
    c.stock.corrie = FULL + STORE;
    const s = new Map<string, string>();
    const store = { getItem: (k: string) => s.get(k) ?? null, setItem: (k: string, v: string) => void s.set(k, v) };
    saveCompany(c, store);
    const back = loadCompany(store);
    expect(back.winter!.stores).toEqual(['corrie']);
    expect(back.stock.corrie).toBe(FULL + STORE);
  });
});

describe('closing days', () => {
  it('an unmade country has no winter', () => {
    const c = newCompany();
    const l = closeDay(c);
    expect(c.winter).toBeUndefined();
    expect(l.winter).toBeUndefined();
  });

  it('a made country gets its first winter, with the warning said every evening before it', () => {
    const c = made();
    const first = closeDay(c);
    expect(c.winter).toEqual(firstWinter(24));
    expect(first.winter).toEqual({ coming: WARN, count: 1 });
    expect(winterWords(first)).toBe('The first snow is due in 10 days. Every place wants to be full when it comes.');
    const days = closeTo(c, c.winter!.next - 1);
    expect(days.map((d) => d.winter?.coming)).toEqual(Array.from({ length: WARN - 1 }, (_, i) => WARN - 1 - i));
    expect(winterWords(days[days.length - 1])).toMatch(/^The first snow is due tomorrow\./);
  });

  it('through the winter: the nights are counted, runs kept in by the weather, and spring is stamped', () => {
    const c = trialWinter();
    const start = c.winter!.next;
    const days = closeTo(c, start + LENGTH - 1);
    const nights = days.filter((d) => d.winter?.night);
    expect(nights.map((d) => d.winter!.night)).toEqual(Array.from({ length: LENGTH }, (_, i) => i + 1));
    for (const d of nights) expect(d.winter!.kept).toEqual(runsKept(trialWinter().runs, nightOf(d.day)));
    const last = days[days.length - 1];
    expect(last.winter!.spring).toBeDefined();
    expect(last.marks[0].id).toBe('spring');
    expect(c.winter!.past).toHaveLength(1);
    expect(seasonOf(c.winter, c.day)).toMatchObject({ kind: 'coming', in: REST });
    // and the ledger says it in words without a dash
    for (const d of days) expect(winterWords(d)).not.toMatch(/\u2014/);
  });

  it('nobody carrying: the places with a lorry run come through, the ones with none run out', () => {
    const c = trialWinter();
    const open = new Set(openPlaces(standingOf(c)));
    const roadRun = NEEDY.filter((p) => open.has(p) && c.runs[p] && runWeather(p, c.runs[p]!.from) === '');
    closeTo(c, c.winter!.next + LENGTH - 1);
    const past = c.winter!.past[0];
    for (const p of ['corrie', 'mesa', 'kell'] as PlaceId[]) expect(past.cold, p).toContain(p);
    for (const p of roadRun) expect(past.cold, p).not.toContain(p);
  });

  it('a full store, on its own, sees a place with no run through the winter', () => {
    const c = trialWinter();
    c.cash = 99999;
    closeTo(c, c.winter!.next - 1);
    for (const p of ['corrie', 'mesa', 'kell', 'lowmoor'] as PlaceId[]) {
      expect(buildStore(c, p)).toBe(true);
      c.stock[p] = keepAt(p, c.works, c.winter);
      // (with a day to spare, even where there is no work to keep more)
      expect(keepAt(p, c.works, c.winter) - LENGTH * COLD).toBeGreaterThanOrEqual(1);
    }
    closeTo(c, c.winter!.next + LENGTH - 1);
    for (const p of ['corrie', 'mesa', 'kell', 'lowmoor'] as PlaceId[]) expect(c.winter!.past[0].cold, p).not.toContain(p);
  });
});

describe('what the player is told', () => {
  const c = trialWinter();
  const open = new Set(openPlaces(standingOf(c)));

  it('the board warns of the snow and names the place least ready', () => {
    const n = winterNote(c.winter, c.day, c.stock, c.runs, open)!;
    expect(n.head).toBe('Snow due in 2 days');
    expect(['kell', 'corrie', 'mesa', 'lowmoor']).toContain(n.place);
    expect(winterNote(c.winter, c.day - WARN - 5, c.stock, c.runs, open)).toBeNull();
    const night = winterNote(c.winter, c.winter!.next, c.stock, c.runs, open)!;
    expect(night.head).toMatch(/^Winter, night 1 of 8/);
  });

  it('the chart says when it is due, then how it is going, then the record', () => {
    expect(winterLine(c.winter, c.day)).toMatch(/^Snow due on day 34, in 2 days\./);
    expect(winterLine(c.winter, 34)).toMatch(/^Winter: night 1 of 8, spring on day 42\. Nothing has run out\./);
    const w = { ...c.winter!, past: [{ from: 34, cold: [] }] };
    expect(winterLine(w, 50)).toMatch(/Winters kept: 1 of 1\.$/);
  });

  it('nothing it says uses a dash', () => {
    const words = [winterLine(c.winter, c.day), winterLine(c.winter, 35), ...NEEDY.map((p) => winterWay(p, c.runs)), winterWords({ winter: { coming: 3 } }), winterWords({ winter: { night: 2, weather: { gale: true, snow: true }, kept: ['birk'], cold: ['corrie', 'mesa'] } })];
    for (const w of words) expect(w).not.toMatch(/\u2014/);
    expect(winterWords({ winter: { night: 2, weather: { gale: true, snow: false }, kept: ['birk'], cold: ['corrie'] } })).toBe('Winter, night 2 of 8. Gales tonight: the boats stay in. The run to Birk Camp stayed in. High Corrie has run out.');
  });
});

describe('trying the winter', () => {
  it('is a made country two nights before the snow, with runs, cash for a choice and places at risk', () => {
    const c = trialWinter();
    expect(madeOn(c.works)).toBe(26);
    expect(seasonOf(c.winter, c.day)).toMatchObject({ kind: 'coming', in: 2 });
    expect(Object.keys(c.runs).length).toBeGreaterThan(8);
    expect(c.cash).toBeGreaterThan(storeCost('corrie'));
    // the paper does not stamp a milestone the trial has already passed
    const l = closeDay(c);
    expect(l.marks.filter((m) => m.id !== 'spring')).toEqual([]);
  });

  it('survives a save and load as it is', () => {
    const c = trialWinter();
    const s = new Map<string, string>();
    const store = { getItem: (k: string) => s.get(k) ?? null, setItem: (k: string, v: string) => void s.set(k, v) };
    saveCompany(c, store);
    const back = loadCompany(store);
    expect(back.winter).toEqual(c.winter);
    expect(back.runs).toEqual(c.runs);
    expect(TRADE).toBeDefined();
  });
});
