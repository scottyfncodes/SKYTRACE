import { describe, expect, it } from 'vitest';
import type { Item } from '../src/freight/cargo';
import { loadCompany, newCompany, saveCompany } from '../src/freight/company';
import { BIG, TRADE, isIdle, offersAt, openPlaces, payFor } from '../src/freight/jobs';
import { closeDay, settle, settleRoad, type FlightLog } from '../src/freight/ledger';
import { FULL, NEEDS, OTHERS_BRING, WANT_PAY, daysIn, isProduct, isWorking, stoppedSending, daysWord, freshStock, isStaple, laneKey, overnight, sources, supply, supplyOf, suppliers, wantOf, wanting } from '../src/freight/stock';
import { needRows, placeSheet } from '../src/ui/chart';
import { shortWords } from '../src/ui/paper';
import { HOME, PLACES, PLACE_BY_ID, type PlaceId } from '../src/world/worldData';
import { mean, runCountry } from './helpers/country';

let id = 1;
const load = (over: Partial<Item> = {}): Item => ({ id: id++, name: 'Crate', trait: 'rigid', mass: 100, to: 'quarry', from: 'airfield', pay: 100, rush: 0, age: 60, cell: id % 6, strapped: true, condition: 1, slide: 0, slideV: 0, sway: 0, swayV: 0, slosh: 0, sloshV: 0, stress: 0, ...over });
const flight = (over: Partial<FlightLog> = {}): FlightLog => ({ airTime: 60, worst: { vs: 1.2, side: 0 }, bounces: 0, ...over });
const stocked = (days: number): Record<PlaceId, number> => Object.fromEntries(PLACES.map((p) => [p.id, days])) as Record<PlaceId, number>;
const ALL = new Set(PLACES.map((p) => p.id));

describe('what the country lives on', () => {
  it('every place but home needs something, and home needs nothing', () => {
    for (const p of PLACES) expect(!!NEEDS[p.id], p.id).toBe(p.id !== 'airfield');
  });

  it('names only freight that really goes there, from somewhere in the trade', () => {
    for (const p of PLACES) {
      const need = NEEDS[p.id];
      if (!need) continue;
      const sent = new Set(sources(p.id, TRADE).map((s) => s.name));
      for (const goods of Object.values(BIG)) for (const b of goods ?? []) if (b.to[0] === p.id) sent.add(b.name);
      for (const name of need.staples) expect(sent.has(name), `${name} to ${p.id}`).toBe(true);
    }
  });

  it('can be supplied from the day a place opens: something it needs comes from a place already open, at that standing', () => {
    for (const p of PLACES) {
      const need = NEEDS[p.id];
      if (!need) continue;
      const ok = PLACES.some((q) => q.standing <= p.standing && TRADE[q.id].some((g) => g.to.includes(p.id) && g.standing <= p.standing && need.staples.includes(g.name)));
      expect(ok, p.id).toBe(true);
    }
  });

  it('has every place supplied by somewhere the country\'s own carts and boats come from, not by the airfield alone', () => {
    // (the sawmill once lived on the airfield alone: nothing came overnight, so it could never thrive or send its big load)
    for (const p of PLACES) if (NEEDS[p.id]) expect(suppliers(p.id, TRADE).filter((s) => s !== 'airfield').length, p.id).toBeGreaterThan(0);
  });

  it('has the smelter living on the port and the mine, and the port on what the country makes', () => {
    expect(suppliers('redwater', TRADE)).toEqual(expect.arrayContaining(['port', 'mine', 'quarry']));
    expect(suppliers('port', TRADE)).toEqual(expect.arrayContaining(['redwater', 'ashby', 'skerry']));
    expect(suppliers('skerry', TRADE)).toEqual(['port']);
  });
});

describe('stock', () => {
  it('reads as stocked, short or run out', () => {
    expect(supplyOf(4)).toBe('stocked');
    expect(supplyOf(1.2)).toBe('short');
    expect(supplyOf(0)).toBe('out');
    expect(daysWord(0)).toBe('none left');
    expect(daysWord(0.7)).toBe('less than a day left');
    expect(daysWord(1.4)).toBe('a day left');
    expect(daysWord(3.9)).toBe('3 days left');
  });

  it('starts the first morning between one and four days everywhere that needs anything, the same every time', () => {
    const s = freshStock();
    expect(s).toEqual(freshStock());
    for (const p of PLACES) if (NEEDS[p.id]) expect(s[p.id]).toBeGreaterThanOrEqual(1), expect(s[p.id]).toBeLessThanOrEqual(4);
    expect(PLACES.some((p) => NEEDS[p.id] && supplyOf(s[p.id]) === 'short')).toBe(true);
  });

  it('goes up with a load of what a place needs, more for a heavier load, never past full; other freight does nothing', () => {
    const s = stocked(1);
    expect(supply(s, 'redwater', 'Coal sacks', 900)).toBeCloseTo(daysIn(900));
    expect(s.redwater).toBeCloseTo(1 + daysIn(900));
    expect(daysIn(1200)).toBeGreaterThan(daysIn(35));
    expect(supply(s, 'redwater', 'Tea chests', 120)).toBe(0);
    s.redwater = FULL - 0.2;
    expect(supply(s, 'redwater', 'Coke for the furnace', 1200)).toBeCloseTo(0.2);
    expect(s.redwater).toBe(FULL);
  });

  it('is used a day a night by every open place, and the country\'s own carts get through to some, the same way every time', () => {
    const a = stocked(3);
    const b = stocked(3);
    const open = new Set<PlaceId>(['quarry', 'sands', 'village', 'inn', 'airfield']);
    const brought = overnight(a, 5, open, TRADE);
    expect(overnight(b, 5, open, TRADE)).toEqual(brought);
    expect(a).toEqual(b);
    for (const p of PLACES) {
      if (!open.has(p.id) || !NEEDS[p.id]) expect(a[p.id], p.id).toBe(3);
      else expect([2, Math.min(FULL, 2 + OTHERS_BRING)], p.id).toContain(a[p.id]);
    }
    expect(a.airfield).toBe(3);
    for (const d of brought) {
      expect(isStaple(d.to, d.name)).toBe(true);
      expect(TRADE[d.from].some((g) => g.name === d.name && g.to.includes(d.to))).toBe(true);
    }
  });

  it('left to itself, runs down: a good share of places short on any morning, never all of them, and the short ones change', () => {
    const s = freshStock();
    let short = 0;
    let mornings = 0;
    const seen = new Set<PlaceId>();
    for (let day = 1; day <= 80; day++) {
      overnight(s, day, ALL, TRADE);
      const w = wanting(s, ALL);
      w.forEach((p) => seen.add(p));
      expect(w.length).toBeLessThan(17);
      short += w.length;
      mornings++;
    }
    const share = short / mornings / 17;
    // with nobody carrying for it the country is not kept: it needs the outfit
    expect(share).toBeGreaterThan(0.3);
    expect(share).toBeLessThan(0.8);
    expect(seen.size).toBeGreaterThan(10);
  });
});

describe('what a shortage does to the boards', () => {
  it('a load of what a place needs pays over the odds while it is short, more when it has run out, and nothing extra otherwise', () => {
    const s = stocked(4);
    expect(wantOf(s, 'redwater', 'Coal sacks')).toBe(0);
    s.redwater = 1;
    expect(wantOf(s, 'redwater', 'Coal sacks')).toBe(WANT_PAY.short);
    s.redwater = 0;
    expect(wantOf(s, 'redwater', 'Coal sacks')).toBe(WANT_PAY.out);
    expect(wantOf(s, 'redwater', 'Tea chests')).toBe(0);
    expect(wantOf(undefined, 'redwater', 'Coal sacks')).toBe(0);
  });

  it('a well-stocked country leaves the boards as they always were', () => {
    for (const p of PLACES) {
      for (const visit of [1, 4, 9]) {
        const plain = offersAt(p.id, visit, 5).map(({ id: _, ...rest }) => rest);
        const full = offersAt(p.id, visit, 5, stocked(FULL)).map(({ id: _, ...rest }) => rest);
        expect(full, `${p.id} ${visit}`).toEqual(plain);
      }
    }
  });

  it('a place that has run out gets the load that can go to it, tagged and paid over the odds', () => {
    const s = stocked(FULL);
    s.redwater = 0;
    let found = 0;
    for (let visit = 1; visit <= 12; visit++) {
      const board = offersAt('port', visit, 5, s);
      const wanted = board.filter((it) => it.to === 'redwater' && isStaple('redwater', it.name));
      expect(wanted.length, `visit ${visit}`).toBeGreaterThan(0);
      for (const it of wanted) {
        expect(it.want).toBe(WANT_PAY.out);
        const goods = TRADE.port.find((g) => g.name === it.name)!;
        expect(it.pay).toBeGreaterThan(payFor(goods, 'port', 'redwater'));
        found++;
      }
    }
    expect(found).toBeGreaterThanOrEqual(12);
  });

  it('a place that has stopped working has less to send', () => {
    const s = stocked(FULL);
    s.redwater = 0;
    expect(isIdle('redwater', s)).toBe(true);
    expect(isIdle('airfield', stocked(0))).toBe(false);
    for (let visit = 1; visit <= 6; visit++) expect(offersAt('redwater', visit, 5, s).length).toBe(offersAt('redwater', visit, 5).length - 1);
  });

  it('the very first board is the easy one whatever the country is short of', () => {
    expect(offersAt('airfield', 0, 1, stocked(0)).map((it) => it.to)).toEqual(['quarry', 'quarry', 'sands']);
  });
});

describe('the record the country keeps', () => {
  it('a delivery of what a place needs restocks it, says who brought it, counts the lane and says so on the receipt', () => {
    const c = newCompany();
    c.stock.quarry = 0.5;
    c.items = [load({ name: 'Fuel drums', mass: 180, to: 'quarry', from: 'airfield' }), load({ name: 'Beer kegs', to: 'quarry' })];
    const r = settle(c, flight(), 'quarry');
    expect(c.stock.quarry).toBeCloseTo(0.5 + daysIn(180));
    expect(c.lastIn.quarry).toEqual({ day: 1, name: 'Fuel drums', from: 'airfield', by: 'heron' });
    expect(c.lanes[laneKey('airfield', 'quarry')]).toBe(2);
    expect(r.supplied).toEqual({ what: NEEDS.quarry!.what, days: c.stock.quarry });
  });

  it('freight that is ruined on the way keeps nobody going, and other freight is not counted as supply', () => {
    const c = newCompany();
    c.stock.quarry = 1;
    c.items = [load({ name: 'Fuel drums', to: 'quarry', condition: 0.2 })];
    const r = settle(c, flight(), 'quarry');
    expect(c.stock.quarry).toBe(1);
    expect(r.supplied).toBeUndefined();
    c.items = [load({ name: 'Beer kegs', to: 'quarry', from: 'airfield' })];
    c.at = 'airfield';
    expect(settleRoad(c, { driveTime: 60, stop: 1 }, 'quarry').supplied).toBeUndefined();
    expect(c.lastIn.quarry).toBeUndefined();
  });

  it('at dusk the open places use a day, the record shows what others brought, and the ledger names who is short', () => {
    const c = newCompany();
    const before = { ...c.stock };
    const l = closeDay(c);
    const open = new Set(openPlaces(1));
    for (const p of PLACES) {
      if (!NEEDS[p.id] || !open.has(p.id)) expect(c.stock[p.id]).toBe(before[p.id]);
      else expect(c.stock[p.id] === before[p.id] - 1 || c.lastIn[p.id]?.by === 'others').toBe(true);
    }
    expect(l.short).toEqual(wanting(c.stock, open));
    for (const id of l.short) expect(open.has(id)).toBe(true);
    if (l.short.length) expect(shortWords(l.short, c)).toContain(PLACE_BY_ID[l.short[0]].name);
  });

  it('is kept in the save, and nonsense in it is thrown away', () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const c = newCompany();
    c.stock.redwater = 0.25;
    c.lastIn.redwater = { day: 3, name: 'Coal sacks', from: 'port', by: 'truck' };
    c.lanes[laneKey('port', 'redwater')] = 4;
    saveCompany(c, store);
    const back = loadCompany(store);
    expect(back.stock.redwater).toBe(0.25);
    expect(back.lastIn.redwater).toEqual(c.lastIn.redwater);
    expect(back.lanes).toEqual(c.lanes);
    const raw = JSON.parse([...data.values()][0]);
    raw.stock = { redwater: 'lots', port: 99 };
    raw.lastIn = { port: { day: 2, name: 'Coal', from: 'atlantis', by: 'truck' } };
    raw.lanes = { 'port|atlantis': 3, 'a b': 2 };
    for (const k of data.keys()) data.set(k, JSON.stringify(raw));
    const odd = loadCompany(store);
    expect(odd.stock.redwater).toBe(freshStock().redwater);
    expect(odd.stock.port).toBe(FULL);
    expect(odd.lastIn).toEqual({});
    expect(odd.lanes).toEqual({});
  });

  it('a save from before the country kept stock wakes to the first morning\'s', () => {
    const c = newCompany() as Partial<ReturnType<typeof newCompany>>;
    delete c.stock;
    delete c.lastIn;
    delete c.lanes;
    const data = new Map([['k', '']]);
    const store = { getItem: () => JSON.stringify(c), setItem: (_: string, v: string) => void data.set('k', v) };
    const back = loadCompany(store);
    expect(back.stock).toEqual(freshStock());
    expect(back.lastIn).toEqual({});
  });
});

describe('the chart\'s sheet', () => {
  it('says what a place lives on, how long it will last, where it comes from and who brought the last of it', () => {
    const c = newCompany();
    c.stock.redwater = 0.2;
    c.day = 4;
    c.lastIn.redwater = { day: 3, name: 'Coal sacks', from: 'port', by: 'others' };
    c.lanes[laneKey('port', 'redwater')] = 2;
    const rows = needRows('redwater', c);
    expect(rows.map((r) => r.k)).toEqual(['Needs', 'From', 'Stopped', 'Last in', 'Carried', 'Big load', 'Works']);
    expect(rows[0].v).toContain('Run out');
    expect(rows[1].v).toContain('Port Varrow');
    expect(rows[2].v).toContain('No more copper ingots');
    expect(rows[3].v).toBe('Coal sacks from Port Varrow, by another outfit, yesterday');
    expect(rows[4].v).toContain('2 loads');
    expect(needRows('airfield', c)).toEqual([]);
    expect(placeSheet('redwater', 'airfield', 5, c)).toContain('Ore and fuel for the furnace');
    expect(placeSheet('redwater', 'airfield', 5)).not.toContain('Needs');
  });
});

describe('the chains are real', () => {
  it('knows a product from an empty: what another place runs on, against what only goes back', () => {
    const red = (name: string) => TRADE.redwater.find((g) => g.name === name)!;
    expect(isProduct(red('Copper ingots'))).toBe(true);
    expect(isProduct(red('Copper wire'))).toBe(true);
    expect(isProduct(red('Empty ore sacks'))).toBe(false);
    expect(isProduct(red('Burnt-out crucible'))).toBe(false);
    expect(stoppedSending('mine', TRADE)).toEqual(expect.arrayContaining(['Ore sacks', 'Copper ore']));
    expect(stoppedSending('mine', TRADE)).not.toContain('Broken winch');
  });

  it('a place that has run out sends its empties and repairs, and of what others run on only the last of it', () => {
    const s = stocked(FULL);
    s.redwater = 0;
    let products = 0;
    for (let visit = 1; visit <= 30; visit++) {
      const board = offersAt('redwater', visit, 99, s);
      const made = board.filter((it) => TRADE.redwater.some((g) => g.name === it.name && isProduct(g)));
      expect(made.length, `visit ${visit}`).toBeLessThanOrEqual(1);
      expect(board.length).toBeGreaterThan(0);
      products += made.length;
    }
    // working, it sends copper as it always did
    let working = 0;
    for (let visit = 1; visit <= 30; visit++) working += offersAt('redwater', visit, 99, stocked(FULL)).filter((it) => TRADE.redwater.some((g) => g.name === it.name && isProduct(g))).length;
    expect(working).toBeGreaterThan(products * 3);
  });

  it('the country\'s own carts bring nothing from a place that has stopped, and nothing from the airfield', () => {
    const s = stocked(FULL);
    s.mine = 0;
    for (let day = 1; day <= 120; day++) {
      // keep the mine stopped and Redwater wanting, night after night
      s.mine = 0;
      s.redwater = 1;
      for (const b of overnight(s, day, ALL, TRADE)) {
        expect(b.from, `${b.name} to ${b.to}`).not.toBe('mine');
        expect(b.from).not.toBe(HOME);
      }
    }
  });

  it('a stopped supplier starves who depends on it, but never for good: Skerry Light lives on the port', () => {
    const outNights = (port: number): number => {
      const s = stocked(FULL);
      let out = 0;
      let got = 0;
      for (let day = 1; day <= 120; day++) {
        s.port = port;
        const before = s.skerry;
        overnight(s, day, ALL, TRADE);
        if (s.skerry > before) got++;
        if (!isWorking(s, 'skerry')) out++;
      }
      expect(got, 'something still gets through').toBeGreaterThan(0);
      return out;
    };
    expect(outNights(0)).toBeGreaterThan(outNights(FULL) + 20);
  });

  it('the country needs the outfit: left alone it runs down, a steady outfit keeps most of it going, a good one all of it', () => {
    const late = (loads: number): number => mean(runCountry(60, loads).working.slice(20));
    const none = late(0);
    const steady = late(3);
    const good = late(6);
    expect(none).toBeLessThan(0.75);
    expect(steady).toBeGreaterThan(none + 0.1);
    expect(steady).toBeGreaterThan(0.75);
    expect(good).toBeGreaterThan(0.97);
  });

  it('nothing is lost for good: left alone for sixty days, every place that stops starts again', () => {
    const r = runCountry(60, 0);
    const needy = PLACES.filter((p) => NEEDS[p.id]).map((p) => p.id);
    for (const id of needy) if (r.longestOut[id]) expect(r.restored.has(id), id).toBe(true);
  });

  it('the chart and the ledger say what has stopped, and who the shortage came from', () => {
    const life = { stock: stocked(FULL), lastIn: {}, lanes: {}, day: 3 };
    life.stock.redwater = 0;
    const red = needRows('redwater', life).map((r) => `${r.k}: ${r.v}`).join('\n');
    expect(red).toContain('Stopped: No more copper');
    expect(red).toContain('until it is supplied');
    life.stock.redwater = FULL;
    life.stock.mine = 0;
    // the stopped supplier first: it is where the shortage came from
    expect(needRows('redwater', life).find((r) => r.k === 'From')!.v).toMatch(/^Blackwater Mine \(stopped\), /);
    const c = { stock: stocked(FULL) };
    c.stock.mine = 0;
    expect(shortWords(['mine'], c)).toContain('has stopped sending ore sacks');
    c.stock.mine = 1;
    expect(shortWords(['mine'], c)).not.toContain('stopped');
  });
});
