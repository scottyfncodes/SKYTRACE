import { describe, expect, it } from 'vitest';
import { BOARD, HEAVY, INTERCHANGES, TRADE, boardSize, distance, makeItem, nextStop, offersAt, openPlaces, openStrips, payFor, roadDistance, roadStop, rushTime, rushTip, serves, wayOf } from '../src/freight/jobs';
import { PLACES, PLACE_BY_ID, type PlaceId } from '../src/world/worldData';

describe('pay', () => {
  const crate = { mass: 100, trait: 'rigid' } as const;

  it('is more for further, heavier and touchier freight, and for harder strips', () => {
    expect(payFor(crate, 'airfield', 'quarry')).toBeGreaterThan(payFor(crate, 'airfield', 'sands') * 0.9);
    expect(payFor({ mass: 250, trait: 'rigid' }, 'airfield', 'quarry')).toBeGreaterThan(payFor(crate, 'airfield', 'quarry') * 1.5);
    expect(payFor({ mass: 100, trait: 'fragile' }, 'airfield', 'quarry')).toBeGreaterThan(payFor(crate, 'airfield', 'quarry') * 1.3);
    expect(payFor(crate, 'airfield', 'kell')).toBeGreaterThan(payFor(crate, 'airfield', 'sawmill'));
    expect(distance('airfield', 'quarry')).toBeGreaterThan(distance('airfield', 'sands'));
  });

  it('comes in fives', () => {
    for (const from of PLACES) for (const goods of TRADE[from.id]) for (const to of goods.to) expect(payFor(goods, from.id, to) % 5).toBe(0);
  });

  it('pays weight by the kilo up to what an aeroplane lifts, and by the tonne after', () => {
    const light = payFor({ mass: HEAVY, trait: 'rigid' }, 'quarry', 'airfield');
    const tonne = payFor({ mass: 1100, trait: 'rigid' }, 'quarry', 'airfield');
    expect(tonne).toBeGreaterThan(light * 1.2);
    // nearly four times the weight is nowhere near four times the money: a tonne is the truck's ordinary work
    expect(tonne).toBeLessThan(light * 2);
  });

  it('tips a hurried load in full on time, less late, and nothing very late', () => {
    const rush = rushTime('sands', 'airfield');
    expect(rush).toBeGreaterThan(60);
    expect(rushTip(100, rush, rush - 1)).toBe(40);
    expect(rushTip(100, rush, rush * 1.3)).toBe(20);
    expect(rushTip(100, rush, rush * 1.7)).toBe(0);
    expect(rushTip(100, 0, 5)).toBe(0);
  });
});

describe('the trade', () => {
  it('only sends freight to other places that exist', () => {
    for (const p of PLACES)
      for (const goods of TRADE[p.id]) {
        expect(goods.to.length, goods.name).toBeGreaterThan(0);
        for (const to of goods.to) {
          expect(PLACE_BY_ID[to], goods.name).toBeDefined();
          expect(to, goods.name).not.toBe(p.id);
        }
      }
  });

  it('never offers a single load heavier than the flatbed is rated for, and sends nothing too heavy for the Heron where only the Heron goes', () => {
    for (const p of PLACES)
      for (const goods of TRADE[p.id]) {
        expect(goods.mass, goods.name).toBeLessThanOrEqual(2400);
        if (goods.mass > 400) for (const to of goods.to) expect(wayOf(p.id, to), `${goods.name} to ${to}`).not.toBe('air');
      }
  });

  it('gives every place something the standing that opens it may carry', () => {
    for (const p of PLACES) expect(TRADE[p.id].some((g) => g.standing <= p.standing), p.id).toBe(true);
  });
});

describe('the board', () => {
  it('starts with an easy one: two loads for the quarry and one for the sands', () => {
    const first = offersAt('airfield', 0, 1);
    expect(first.map((i) => [i.name, i.to])).toEqual([['Mail sacks', 'quarry'], ['Drill bits', 'quarry'], ['Groceries', 'sands']]);
    expect(first.every((i) => i.trait === 'rigid')).toBe(true);
  });

  it('shows the same loads on the same visit, and different ones on the next', () => {
    const sig = (visit: number): string => offersAt('airfield', visit, 3).map((i) => `${i.name}>${i.to}`).join('|');
    expect(sig(4)).toBe(sig(4));
    expect(new Set([1, 2, 3, 4, 5, 6].map(sig)).size).toBeGreaterThan(3);
  });

  it('only offers what this standing is trusted with, to places it may use', () => {
    for (let visit = 1; visit < 30; visit++) {
      for (const standing of [1, 2, 3]) {
        const open = new Set(openPlaces(standing));
        for (const from of open) {
          const offers = offersAt(from, visit, standing);
          expect(offers.length, `${from} ${visit}`).toBeGreaterThan(0);
          expect(offers.length).toBeLessThanOrEqual(boardSize(from));
          for (const it of offers) {
            expect(open.has(it.to as PlaceId), `${it.name} to ${it.to}`).toBe(true);
            expect(TRADE[from].find((g) => g.name === it.name)!.standing).toBeLessThanOrEqual(standing);
            expect(it.pay).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('always has something for home at an outstation', () => {
    for (let visit = 0; visit < 30; visit++) for (const from of ['quarry', 'sands'] as const) expect(offersAt(from, visit, 1).some((i) => i.to === 'airfield'), `${from} ${visit}`).toBe(true);
  });

  it('shows one more load where there are two ways out, and always work for both of them there', () => {
    expect(boardSize('quarry')).toBe(BOARD + 1);
    expect(boardSize('sands')).toBe(BOARD);
    expect(boardSize('village')).toBe(BOARD);
    for (let visit = 1; visit < 30; visit++)
      for (const from of INTERCHANGES) {
        if (PLACE_BY_ID[from].standing > 2) continue;
        const offers = offersAt(from, visit, 2);
        expect(offers.some((i) => i.mass <= HEAVY && serves('heron', i.to as PlaceId)), `${from} ${visit}: something to fly`).toBe(true);
        expect(offers.some((i) => serves('truck', i.to as PlaceId)), `${from} ${visit}: something to drive`).toBe(true);
      }
  });

  it('gives a choice of work for each vehicle at home, whatever the standing', () => {
    for (let visit = 1; visit < 40; visit++)
      for (const standing of [1, 2, 3, 4]) {
        const offers = offersAt('airfield', visit, standing);
        expect(offers.filter((i) => serves('truck', i.to as PlaceId)).length, `visit ${visit}, standing ${standing}: to drive`).toBeGreaterThanOrEqual(2);
        expect(offers.filter((i) => i.mass <= HEAVY && serves('heron', i.to as PlaceId)).length, `visit ${visit}, standing ${standing}: to fly`).toBeGreaterThanOrEqual(2);
        expect(new Set(offers.map((i) => i.name)).size).toBe(offers.length);
      }
  });

  it('opens the mine with the sawmill', () => {
    expect(openPlaces(1)).toEqual(['airfield', 'quarry', 'sands', 'village']);
    expect(openPlaces(2)).toEqual(['airfield', 'quarry', 'sands', 'sawmill', 'village', 'mine']);
  });

  it('opens the harder strips with standing', () => {
    expect(openStrips(1)).toEqual(['airfield', 'quarry', 'sands']);
    expect(openStrips(2)).toContain('sawmill');
    expect(openStrips(2)).not.toContain('kell');
    expect(openStrips(3)).toContain('kell');
  });

  it('makes loads with their own ids, whole and unstowed', () => {
    const a = makeItem(TRADE.sands[0], 'sands', 'airfield');
    const b = makeItem(TRADE.sands[0], 'sands', 'airfield');
    expect(a.id).not.toBe(b.id);
    expect(a.condition).toBe(1);
    expect(a.cell).toBe(-1);
    expect(a.rush).toBe(rushTime('sands', 'airfield'));
  });
});

describe('by air, by road, or by both', () => {
  it('knows which vehicle gets in where', () => {
    expect(serves('heron', 'sands')).toBe(true);
    expect(serves('truck', 'sands')).toBe(false);
    expect(serves('truck', 'village')).toBe(true);
    expect(serves('heron', 'village')).toBe(false);
    expect(serves('heron', 'mine')).toBe(false);
    expect(INTERCHANGES).toEqual(['airfield', 'quarry', 'sawmill']);
  });

  it('knows how a load can make its journey', () => {
    expect(wayOf('airfield', 'quarry')).toBe('either');
    expect(wayOf('airfield', 'sands')).toBe('air');
    expect(wayOf('village', 'mine')).toBe('road');
    expect(wayOf('airfield', 'village')).toBe('road');
    expect(wayOf('sands', 'village')).toBe('both');
    expect(wayOf('mine', 'kell')).toBe('both');
  });

  it('measures the road, which is longer than the crow', () => {
    for (const [a, b] of [['airfield', 'quarry'], ['village', 'mine'], ['quarry', 'sawmill']] as const) {
      const ya = PLACE_BY_ID[a].yard!;
      const yb = PLACE_BY_ID[b].yard!;
      expect(roadDistance(a, b), `${a} ${b}`).toBeGreaterThan(Math.hypot(ya.x - yb.x, ya.z - yb.z));
      expect(roadDistance(a, b)).toBeCloseTo(roadDistance(b, a), 0);
    }
    expect(roadDistance('airfield', 'sands')).toBe(Infinity);
  });

  it('sends a vehicle to where the load is going if it can get in, and otherwise to the best place to change over', () => {
    expect(nextStop('truck', 'airfield', 'quarry')).toBe('quarry');
    expect(nextStop('heron', 'airfield', 'quarry')).toBe('quarry');
    // the mine is down the gorge from the quarry: fly there, drive the rest
    expect(nextStop('heron', 'airfield', 'mine')).toBe('quarry');
    // the village is on the road out of the airfield
    expect(nextStop('heron', 'sands', 'village')).toBe('airfield');
    // and the other way about: by road to a strip, then by air
    const via = nextStop('truck', 'mine', 'sands');
    expect(INTERCHANGES).toContain(via);
    expect(via).toBe('quarry');
    expect(nextStop('truck', 'village', 'kell')).toBe('airfield');
  });

  it('points the truck at the nearest stop its freight needs by road, and at none if nothing aboard goes by road', () => {
    expect(roadStop([{ to: 'quarry' }, { to: 'village' }], 'airfield')).toBe('village');
    expect(roadStop([{ to: 'quarry' }], 'airfield')).toBe('quarry');
    expect(roadStop([], 'airfield')).toBeNull();
    // freight for the sands, already at the strip it will fly from: there is nowhere to drive it
    expect(roadStop([{ to: 'sands' }], 'airfield')).toBeNull();
    // from the mine the same load has a drive ahead of it first
    expect(roadStop([{ to: 'sands' }], 'mine')).toBe('quarry');
  });

  it('allows a hurried load the time its quickest way takes, changing over included', () => {
    const air = rushTime('airfield', 'quarry');
    const road = rushTime('airfield', 'village');
    const both = rushTime('sands', 'village');
    expect(road).toBeGreaterThan(60 + roadDistance('airfield', 'village') / 12);
    expect(both).toBeGreaterThan(rushTime('sands', 'airfield') + 30);
    expect(air).toBeLessThan(rushTime('village', 'quarry'));
  });
});
