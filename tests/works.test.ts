import { describe, expect, it } from 'vitest';
import type { Item } from '../src/freight/cargo';
import { SAVE_KEY, loadCompany, newCompany, saveCompany, type Company } from '../src/freight/company';
import { BIG, bigState, bigWaiting, makeItem, offersAt } from '../src/freight/jobs';
import { closeDay, marksReached, settleRoad, settleWater } from '../src/freight/ledger';
import { FULL, NEEDS, THRIVE, countryLine, isStaple, overnight, supply, type Thriving } from '../src/freight/stock';
import { TRADE } from '../src/freight/jobs';
import { KEEP_BUILT, WORKS, WORK_BY_ID, credit, forWork, isBuilt, keepOf, keeps, loadOf, loadWorks, madeOn, progressWords, wanted, workAt, workWords, type Works } from '../src/freight/works';
import { bigWords, countryHtml, needRows, worksWords } from '../src/ui/chart';
import { doneToday, doneWords } from '../src/ui/paper';
import { BLAST, blastOf } from '../src/world/life';
import { PLACES, type PlaceId } from '../src/world/worldData';
import { mean, runCountry } from './helpers/country';

const needy = PLACES.filter((p) => NEEDS[p.id]).map((p) => p.id);
const stocked = (): Record<PlaceId, number> => Object.fromEntries(PLACES.map((p) => [p.id, FULL])) as Record<PlaceId, number>;
const allThriving = (): Thriving => Object.fromEntries(needy.map((id) => [id, THRIVE])) as Thriving;
const bigOf = (name: string) => Object.entries(BIG).flatMap(([from, gs]) => (gs ?? []).filter((g) => g.name === name).map((g) => ({ from: from as PlaceId, g })))[0];
let id = 1;
const load = (name: string, condition = 1): Item => {
  const { from, g } = bigOf(name);
  return { ...makeItem(g, from, g.to[0]), id: id++, condition, big: true };
};
const open = (): Company => {
  const c = newCompany();
  c.standingPts = 1e7;
  c.stock = stocked();
  return c;
};
const road = { driveTime: 120, stop: 0.5 };
const water = { runTime: 120, touch: 0.4, short: 0 };

describe('the works', () => {
  it('are each built from big loads that really go there, and each place has one at most', () => {
    const places = new Set<PlaceId>();
    for (const w of WORKS) {
      expect(places.has(w.place), w.place).toBe(false);
      places.add(w.place);
      for (const [name, n] of Object.entries(w.needs)) {
        expect(n).toBeGreaterThan(0);
        const b = bigOf(name);
        expect(b, name).toBeTruthy();
        expect(b.g.to[0], name).toBe(w.place);
        expect(isStaple(w.place, name), name).toBe(true);
      }
    }
    // the ship takes from four places across the country
    expect(new Set(Object.keys(WORK_BY_ID.ship.needs).map((n) => bigOf(n).from)).size).toBe(4);
    expect(WORKS.filter((w) => w.again).map((w) => w.id)).toEqual(['ship']);
  });

  it('count each load in, say how far they have got, and are built with the last one', () => {
    const works: Works = {};
    expect(progressWords(works, WORK_BY_ID.school)).toBe('0 of 3 loads in');
    expect(credit(works, 'village', 'Stone for the new school', 4)).toMatchObject({ done: false, line: 'The new school: 1 of 3 loads in.' });
    credit(works, 'village', 'Stone for the new school', 5);
    expect(isBuilt(works, 'school')).toBe(false);
    const last = credit(works, 'village', 'Stone for the new school', 7)!;
    expect(last.done).toBe(true);
    expect(last.line).toBe('The new school at Varrow Village is built.');
    expect(works.school).toMatchObject({ built: 7, times: 1 });
    // built: no more of it is wanted, and a fourth load counts for nothing
    expect(wanted(works, WORK_BY_ID.school)).toEqual([]);
    expect(credit(works, 'village', 'Stone for the new school', 8)).toBeUndefined();
    // and nothing that is not for a work counts
    expect(credit(works, 'village', 'Cement', 8)).toBeUndefined();
    expect(credit(works, 'skerry', 'Winter oil for the light', 8)).toBeUndefined();
  });

  it('the ship sails when every part of her cargo is aboard, and the next ship starts loading', () => {
    const works: Works = {};
    const ship = WORK_BY_ID.ship;
    expect(progressWords(works, ship)).toBe('copper, grain, the wool clip and kelp ash wanted');
    credit(works, 'port', 'Copper for the ship', 2);
    expect(progressWords(works, ship)).toBe('copper in; grain, the wool clip and kelp ash to come');
    // a second load of copper is not wanted for this ship
    expect(forWork(works, 'port', 'Copper for the ship')).toBeUndefined();
    credit(works, 'port', 'Harvest grain for the ship', 2);
    credit(works, 'port', 'The whole wool clip', 3);
    const sail = credit(works, 'port', 'A summer of kelp ash', 3)!;
    expect(sail.done).toBe(true);
    expect(works.ship).toEqual({ have: {}, built: 3, times: 1 });
    // the next one
    expect(forWork(works, 'port', 'Copper for the ship')).toBe(ship);
    for (const n of Object.keys(ship.needs)) credit(works, 'port', n, 9);
    expect(works.ship).toEqual({ have: {}, built: 3, times: 2 });
  });

  it('a place with its work done keeps more: the overnight carts and a delivery fill it further', () => {
    const works: Works = { level: { have: { 'Props for a new level': 3 }, built: 2, times: 1 } };
    expect(keepOf('mine', works)).toBe(KEEP_BUILT);
    expect(keepOf('mine', {})).toBe(FULL);
    expect(keepOf('village', works)).toBe(FULL);
    expect(keeps(works)).toEqual({ mine: KEEP_BUILT });
    const stock = stocked();
    stock.mine = 5;
    stock.village = 5;
    supply(stock, 'mine', 'Pit props', 1600, keeps(works));
    supply(stock, 'village', 'Cement', 1600, keeps(works));
    expect(stock.mine).toBe(KEEP_BUILT);
    expect(stock.village).toBe(FULL);
    // and nothing changes where nothing is built: the same night as before
    const a = stocked();
    const b = stocked();
    const everyone = new Set(PLACES.map((p) => p.id));
    for (let d = 1; d < 30; d++) {
      overnight(a, d, everyone, TRADE);
      overnight(b, d, everyone, TRADE, keeps({}));
    }
    expect(b).toEqual(a);
  });

  it('a built country is steadier, and an unbuilt one is exactly as it was', () => {
    const all = keeps(Object.fromEntries(WORKS.map((w) => [w.id, { have: {}, built: 1, times: 1 }])) as Works);
    expect(runCountry(60, 3, {})).toEqual(runCountry(60, 3));
    const plain = mean(runCountry(60, 3).working.slice(20));
    const built = mean(runCountry(60, 3, all).working.slice(20));
    expect(built).toBeGreaterThanOrEqual(plain);
    // and it still needs the outfit: built, left alone, it still runs down
    expect(mean(runCountry(60, 0, all).working.slice(20))).toBeLessThan(0.8);
  });

  it('read out of a save only what could be so', () => {
    expect(loadWorks(undefined)).toEqual({});
    expect(loadWorks({ school: { have: { 'Stone for the new school': 2.4, Cement: 5 } }, tower: { built: 1 }, ship: { have: { 'Copper for the ship': 9 }, built: 4, times: -1 } })).toEqual({
      school: { have: { 'Stone for the new school': 2 } },
      ship: { have: { 'Copper for the ship': 1 }, built: 4, times: 1 },
    });
    // a one-off work saved as built is whole
    expect(loadWorks({ keel: { have: {}, built: 6 } }).keel).toEqual({ have: { 'Oak for a keel': 2 }, built: 6, times: 1 });
    const c = open();
    c.works = { level: { have: { 'Props for a new level': 3 }, built: 2, times: 1 } };
    c.stock.mine = KEEP_BUILT;
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    saveCompany(c, store);
    const back = loadCompany(store);
    expect(back.works).toEqual(c.works);
    expect(back.stock.mine).toBe(KEEP_BUILT);
    // a save that claims more stock than the place can keep is held to it
    data.set(SAVE_KEY, JSON.stringify({ ...c, works: {}, stock: { ...c.stock, mine: 50 } }));
    expect(loadCompany(store).stock.mine).toBe(FULL);
  });
});

describe('where the big loads are waiting', () => {
  it('names the nearest one ready elsewhere that a work still wants, and not one here', () => {
    const c = open();
    c.thriving = { quarry: THRIVE, birk: THRIVE };
    // from the airfield the quarry is nearer than Birk Camp
    expect(bigWaiting('airfield', 5, c.stock, c.thriving, c.works)?.from).toBe('quarry');
    expect(bigWaiting('airfield', 5, c.stock, c.thriving, c.works)?.goods.name).toBe('Stone for the new school');
    expect(bigWaiting('quarry', 5, c.stock, c.thriving, c.works)?.from).toBe('birk');
  });

  it('says nothing of a place that is not thriving, or a load for a work that is done', () => {
    const c = open();
    expect(bigWaiting('airfield', 5, c.stock, {}, c.works)).toBeNull();
    c.thriving = { quarry: THRIVE };
    c.works = { school: { have: { 'Stone for the new school': 3 }, built: 4, times: 1 } };
    expect(bigWaiting('airfield', 5, c.stock, c.thriving, c.works)).toBeNull();
  });

  it('does not send anyone for a big load no work is waiting on', () => {
    // the sands' fish meal goes to Lowmoor, which builds nothing
    const c = open();
    c.thriving = { sands: THRIVE };
    expect(bigState('sands', 5, c.stock, c.thriving, c.works).kind).toBe('ready');
    expect(bigWaiting('airfield', 5, c.stock, c.thriving, c.works)).toBeNull();
  });

  it('counts which of its work\'s loads a big load would be', () => {
    expect(loadOf({}, 'village', 'Stone for the new school')).toEqual({ n: 1, of: 3 });
    expect(loadOf({ school: { have: { 'Stone for the new school': 2 } } }, 'village', 'Stone for the new school')).toEqual({ n: 3, of: 3 });
    expect(loadOf({ ship: { have: { 'Copper for the ship': 1, 'The whole wool clip': 1 } } }, 'port', 'A summer of kelp ash')).toEqual({ n: 3, of: 4 });
    expect(loadOf({}, 'lowmoor', 'Fish meal for the winter')).toBeUndefined();
  });
});

describe('big loads, once their work is done', () => {
  it('are not sent again, and the chart says why; the ship\'s always are', () => {
    const stock = stocked();
    const t = allThriving();
    const done: Works = { school: { have: { 'Stone for the new school': 3 }, built: 3, times: 1 } };
    expect(bigState('quarry', 5, stock, t, {})).toMatchObject({ kind: 'ready', to: 'village' });
    expect(bigState('quarry', 5, stock, t, done)).toMatchObject({ kind: 'done', work: WORK_BY_ID.school });
    expect(bigWords('quarry', { stock, thriving: t, works: done, lastIn: {}, lanes: {}, day: 4 }, 5)).toBe('None now: the new school at Varrow Village is done');
    // still thriving, so still a load more on the board, but not the big one
    const board = offersAt('quarry', 2, 5, stock, t, done);
    expect(board.some((it) => it.big)).toBe(false);
    expect(board.length).toBe(offersAt('quarry', 2, 5, stock, {}, done).length + 1);
    // the ship sailing does not stop her cargo
    const sailed: Works = { ship: { have: {}, built: 3, times: 1 } };
    expect(bigState('redwater', 5, stock, t, sailed)).toMatchObject({ kind: 'ready', to: 'port' });
    // with this ship's copper already in, Redwater waits for the next
    const copperIn: Works = { ship: { have: { 'Copper for the ship': 1 } } };
    expect(bigState('redwater', 5, stock, t, copperIn)).toMatchObject({ kind: 'done' });
  });

  it('where a place has two, the one still wanted goes', () => {
    const stock = stocked();
    stock.redwater = 2.5;
    stock.skerry = 5;
    const t = allThriving();
    expect(bigState('port', 5, stock, t, {})).toMatchObject({ kind: 'ready', to: 'redwater' });
    expect(bigState('port', 5, stock, t, { blast: { have: { 'Coke for a season': 1 } } })).toMatchObject({ kind: 'ready', to: 'skerry' });
  });
});

describe('on the paper', () => {
  it('a big load for a work says on the receipt how far it has got, and the last one that it is done', () => {
    const c = open();
    c.at = 'quarry';
    c.items = [load('Stone for the new school')];
    const first = settleRoad(c, road, 'village');
    expect(first.works).toHaveLength(1);
    expect(first.works![0]).toMatchObject({ done: false, line: 'The new school: 1 of 3 loads in.' });
    c.works.school!.have['Stone for the new school'] = 2;
    c.stock.village = 5;
    c.items = [load('Stone for the new school')];
    const last = settleRoad(c, road, 'village');
    expect(last.works![0].done).toBe(true);
    expect(c.today.done).toEqual(['school']);
    // the last load fills the bigger store
    expect(c.stock.village).toBe(KEEP_BUILT);
    expect(doneWords('school', c)).toBe(`Varrow Village keeps ${KEEP_BUILT} days of what it needs now.`);
  });

  it('a ruined load builds nothing', () => {
    const c = open();
    c.items = [load('Stone for the new school', 0.2)];
    expect(settleRoad(c, road, 'village').works).toBeUndefined();
    expect(c.works).toEqual({});
  });

  it('the ledger stamps a work done once, and the ship\'s later sailings in a line', () => {
    const c = open();
    c.works = { coble: { have: { 'A new fishing coble': 1 }, built: 1, times: 1 } };
    c.today.done = ['coble'];
    const l = closeDay(c);
    expect(l.marks[0]).toMatchObject({ id: 'work:coble', stamp: 'Built' });
    expect(l.marks[0].line).toContain('The fish camp has its new coble.');
    expect(doneToday(l, c)).toBe('');
    expect(marksReached(c).some((m) => m.id === 'work:coble')).toBe(false);
    // the ship: stamped the first time, a line every time after
    c.works.ship = { have: {}, built: 2, times: 1 };
    c.today.done = ['ship'];
    expect(closeDay(c).marks[0]).toMatchObject({ id: 'work:ship', stamp: 'Sailed full' });
    c.works.ship.times = 2;
    c.today.done = ['ship'];
    const again = closeDay(c);
    expect(again.marks.some((m) => m.id === 'work:ship')).toBe(false);
    expect(doneToday(again, c)).toBe('The ship sails full from Port Varrow. Her second sailing. The next ship is loading.');
  });

  it('the scow\'s delivery counts the same as the flatbed\'s', () => {
    const c = open();
    c.items = [load('A new fishing coble')];
    const r = settleWater(c, water, 'sands');
    expect(r.works?.[0]).toMatchObject({ done: true, line: 'The fish camp has its new coble.' });
  });
});

describe('on the chart', () => {
  it('each place with a work says how far it has got, or what it bought', () => {
    const life = { stock: stocked(), thriving: {}, lastIn: {}, lanes: {}, day: 9, works: {} as Works };
    const row = (place: PlaceId) => needRows(place, life, 5).find((r) => r.k === 'Works')?.v;
    expect(row('village')).toBe(`<b>The new school</b>: 0 of 3 loads in. Built, it keeps ${KEEP_BUILT} days`);
    expect(row('skerry')).toBeUndefined();
    life.works = { school: { have: { 'Stone for the new school': 3 }, built: 8, times: 1 }, ship: { have: { 'The whole wool clip': 1 }, built: 4, times: 2 } };
    expect(row('village')).toBe(`<b>The new school</b>: built yesterday, keeps ${KEEP_BUILT} days now`);
    expect(row('port')).toContain('sailed full 2 times');
    expect(row('port')).toContain('the wool clip in; copper, grain and kelp ash to come');
    expect(workWords(life.works, WORK_BY_ID.coble, 9)).toBe(`waiting on a new fishing coble. Built, it keeps ${KEEP_BUILT} days`);
  });

  it('the heading counts the works once the first load for one is in', () => {
    expect(worksWords({})).toBe('');
    expect(worksWords({ school: { have: { 'Stone for the new school': 1 } } })).toBe(`Works built: 0 of ${WORKS.length}.`);
    expect(worksWords({ coble: { have: {}, built: 1, times: 1 }, ship: { have: {}, built: 2, times: 2 } })).toBe(`Works built: 2 of ${WORKS.length}. The ship has sailed full twice.`);
    const html = countryHtml(countryLine(stocked(), {}, new Set(PLACES.map((p) => p.id))), { coble: { have: {}, built: 1, times: 1 } });
    expect(html).toContain('<p class="cl-works">Works built: 1 of');
    expect(countryHtml(countryLine(stocked(), {}, new Set(PLACES.map((p) => p.id))))).not.toContain('cl-works');
  });

  it('every work is at a place the chart sheets, with its own words', () => {
    for (const w of WORKS) expect(workAt(w.place)).toBe(w);
  });
});

describe('in the world', () => {
  it('Redwater on full blast shows only while it is built and stocked, and eases off as it runs short', () => {
    expect(blastOf(1, false)).toBe(1);
    expect(blastOf(1, true)).toBe(BLAST);
    expect(blastOf(1.2, true)).toBe(BLAST);
    expect(blastOf(0, true)).toBe(1);
    expect(blastOf(0.5, true)).toBe(1);
    const mid = blastOf(0.85, true);
    expect(mid).toBeGreaterThan(1);
    expect(mid).toBeLessThan(BLAST);
  });
});

describe('the country made', () => {
  const allBuilt = (lastDay: number): Works => Object.fromEntries(WORKS.map((w, i) => [w.id, { have: {}, built: i === WORKS.length - 1 ? lastDay : 1, times: w.again ? 2 : 1 }])) as Works;

  it('is the ledger\'s stamp the day the last work is built, with the outfit\'s record, once', () => {
    const c = open();
    c.day = 14;
    c.delivered = 61;
    c.works = allBuilt(14);
    c.today.done = ['ship'];
    const l = closeDay(c);
    expect(l.marks).toHaveLength(1);
    expect(l.marks[0]).toMatchObject({ id: 'made', stamp: 'The country made' });
    expect(l.marks[0].line).toBe('Every work in the country is built, on day 14, with 61 loads delivered by you.');
    // the last work's own news is still said under it, as a line
    expect(doneToday(l, c)).toContain('The ship sails full from Port Varrow.');
    // and no work is stamped on its own after it, nor the end again
    for (let d = 0; d < 4; d++) expect(closeDay(c).marks.map((m) => m.id).filter((id) => id === 'made' || id.startsWith('work:'))).toEqual([]);
    expect(c.told.filter((t) => t === 'mark:made')).toHaveLength(1);
  });

  it('needs every one of the six', () => {
    const c = open();
    const most = allBuilt(5);
    delete most.keel;
    c.works = most;
    expect(marksReached(c).some((m) => m.id === 'made')).toBe(false);
    expect(madeOn(most)).toBe(0);
    expect(madeOn(allBuilt(9))).toBe(9);
  });
});
