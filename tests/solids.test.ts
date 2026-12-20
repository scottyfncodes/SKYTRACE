import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { WRECK_WORDS } from '../src/freight/ledger';
import { FLATBED, STOCK, EMPTY, parkedTruck, stepTruck, type TruckEnv, type TruckInput, type TruckState } from '../src/vehicle/truck';
import { box, house } from '../src/world/props';
import { BODY, SOLID_HEIGHT, addSolids, clearSolids, gatherSolids, inside, solidAt, solidTop, solids, solidsOf, type Piece, type Solid } from '../src/world/solids';
import { getHeightField, getRoads } from '../src/world/terrain';
import { LANDINGS, PLACES, STRIPS, YARD_RADIUS, stripCoords } from '../src/world/worldData';
import { buildings } from './helpers/built';

const flat = (): number => 0;
const at = (o: THREE.Object3D, x: number, z: number, ry = 0): THREE.Object3D => {
  o.position.set(x, -0.2, z);
  o.rotation.y = ry;
  return o;
};
const one = (o: THREE.Object3D): Solid[] => {
  const root = new THREE.Group();
  root.add(o);
  return gatherSolids(root, flat);
};

describe('a footprint', () => {
  it('holds a point inside a turned box or a circle, and nothing outside', () => {
    const f = { x: 10, z: 5, hx: 4, hz: 1, c: Math.cos(Math.PI / 2), s: Math.sin(Math.PI / 2), round: false };
    // turned a quarter: its long side now runs north and south
    expect(inside(f, 10, 1.5)).toBe(true);
    expect(inside(f, 13, 5)).toBe(false);
    expect(inside(f, 11.5, 5, 1)).toBe(true);
    const r = { ...f, round: true, hx: 3, hz: 3 };
    expect(inside(r, 12, 7)).toBe(true);
    expect(inside(r, 13, 8)).toBe(false);
  });
});

describe('what counts as a building', () => {
  it('a house: its walls on the ground, as high as its ridge, turned as it was built', () => {
    const [f, ...rest] = one(at(house(10, 6, 3, 0xffffff, 0x333333), 40, -20, 0.6));
    expect(rest).toEqual([]);
    expect(f.x).toBeCloseTo(40);
    expect(f.z).toBeCloseTo(-20);
    expect(f.hx).toBeCloseTo(5);
    expect(f.hz).toBeCloseTo(3);
    expect(f.top).toBeCloseTo(3 - 0.2 + 1.8, 1);
    expect(solidsOf([], flat)).toEqual([]);
    // a corner of the house, turned: in; the same spot unturned: out
    const corner = { u: 4.8, v: 2.8 };
    expect(inside(f, 40 + corner.u * f.c + corner.v * f.s, -20 - corner.u * f.s + corner.v * f.c)).toBe(true);
    expect(inside(f, 44.8, -17.2)).toBe(false);
  });

  it('a shed open at the front: posts, a back wall and a roof make one building, as high as the roof', () => {
    const shed = new THREE.Group();
    const roof = box(22, 0.6, 12, 0x6f5f4c);
    roof.position.y = 5;
    shed.add(roof);
    for (const [px, pz] of [[-10, -5], [10, -5], [-10, 5], [10, 5]]) {
      const post = box(0.5, 5, 0.5, 0x5a4a3a);
      post.position.set(px, 0, pz);
      shed.add(post);
    }
    const back = box(22, 5, 0.4, 0x7d6c57);
    back.position.z = 6;
    shed.add(back);
    const [f] = one(at(shed, 0, 0));
    expect(f.hx).toBeCloseTo(11);
    expect(f.hz).toBeGreaterThan(5);
    expect(f.top).toBeCloseTo(5.1, 1);
  });

  it('leaves out what the eye would let a vehicle past: a fence, a sign on legs, a drum, a crate, a heap, a jib in the air', () => {
    const low = box(12, 1.1, 0.5, 0x888888);
    const post = box(0.3, 5, 0.3, 0x888888);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1, 8), new THREE.MeshLambertMaterial());
    const crate = box(1.5, 1.2, 1.5, 0x888888);
    const heap = new THREE.Mesh(new THREE.ConeGeometry(20, 10, 8), new THREE.MeshLambertMaterial());
    heap.position.y = 5;
    const jib = box(20, 1.5, 1.5, 0x888888);
    jib.position.y = 18;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(4, 8, 4), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.4 }));
    for (const o of [low, post, drum, crate, heap, jib, glass]) expect(one(at(o, 0, 0))).toEqual([]);
  });

  it('a round tower is round, and a lantern on it raises it', () => {
    const pieces: Piece[] = [
      { x: 0, z: 0, hx: 3, hz: 3, c: 1, s: 0, round: true, low: 0, high: 20 },
      { x: 0, z: 0, hx: 1.5, hz: 1.5, c: 1, s: 0, round: true, low: 20, high: 24 },
    ];
    const [f] = solidsOf(pieces, flat);
    expect(f.round).toBe(true);
    expect(f.top).toBe(24);
    expect(inside(f, 2, 2)).toBe(true);
    expect(inside(f, 2.5, 2.5)).toBe(false);
  });
});

describe('the lookup', () => {
  it('finds the highest building over a point, and how far it stands above the ground there', () => {
    clearSolids();
    addSolids([{ x: 100, z: 100, hx: 5, hz: 5, c: 1, s: 0, round: false, base: 10, top: 16 }]);
    expect(solidAt(102, 98)).not.toBeNull();
    expect(solidAt(107, 100)).toBeNull();
    expect(solidAt(107, 100, 2.5)).not.toBeNull();
    expect(solidTop(102, 98, 10)).toBe(6);
    expect(solidTop(200, 200, 0)).toBe(0);
    clearSolids();
    expect(solids()).toEqual([]);
  });
});

describe('a truck meets a building', () => {
  const SEALED = { mu: 0.9, roll: 0.015, sink: 0, rough: 0, loose: false };
  const idle: TruckInput = { steer: 0, throttle: 0, brake: 0, reverse: false };
  const env = (): TruckEnv => ({ ground: () => ({ ...SEALED, h: 0, water: false }), obstacle: (x, z) => solidTop(x, z, 0, BODY), rail: () => null });
  const drive = (speed: number, throttle: number): TruckState => {
    let s: TruckState = { ...parkedTruck(0, 0, 0, 0), brake: 0, vz: -speed, speed };
    for (let t = 0; t < 6 && !s.wrecked; t += 1 / 60) s = stepTruck(s, { ...idle, throttle }, 1 / 60, env(), FLATBED, STOCK, EMPTY);
    return s;
  };

  it('stops against a house at a crawl and is wrecked by one at speed, and drives past one beside the road', () => {
    clearSolids();
    addSolids(one(at(house(10, 6, 3, 0xffffff, 0x333333), 0, -30)));
    const slow = drive(4, 0.15);
    expect(slow.wrecked).toBeNull();
    expect(slow.z).toBeGreaterThan(-30 + 3);
    expect(drive(16, 0.5).wrecked).toBe('trees');
    clearSolids();
    addSolids(one(at(house(10, 6, 3, 0xffffff, 0x333333), 9, -30)));
    expect(drive(10, 0.4).z).toBeLessThan(-40);
    // a corner that only the side of the bed would meet still stops it
    clearSolids();
    addSolids(one(at(house(10, 6, 3, 0xffffff, 0x333333), 5.8, -30)));
    expect(drive(4, 0.15).z).toBeGreaterThan(-30);
    clearSolids();
  });

  it('a building is named on the wreck report', () => {
    expect(WRECK_WORDS.building).toBe('Into a building');
  });
});

describe('the buildings of the country', () => {
  const all = (): readonly Solid[] => {
    buildings();
    return solids();
  };
  const outline = (f: Solid): { x: number; z: number }[] => {
    const out: { x: number; z: number }[] = [];
    for (let a = -1; a <= 1; a += 0.25)
      for (let b = -1; b <= 1; b += 0.25) {
        if (f.round) {
          if (Math.hypot(a, b) <= 1) out.push({ x: f.x + a * f.hx, z: f.z + b * f.hx });
          continue;
        }
        const u = a * f.hx;
        const v = b * f.hz;
        out.push({ x: f.x + u * f.c + v * f.s, z: f.z - u * f.s + v * f.c });
      }
    return out;
  };

  it('are many, and each stands higher than a truck can see over', () => {
    const list = all();
    expect(list.length).toBeGreaterThan(100);
    for (const f of list) expect(f.top - f.base).toBeGreaterThanOrEqual(SOLID_HEIGHT);
  });

  it('keep off every road, with room to spare', () => {
    const roads = getRoads();
    for (const f of all())
      for (const p of outline(f)) {
        const hit = roads.nearest(p.x, p.z, 30);
        if (hit) expect(Math.abs(hit.d) - hit.road.def.width / 2, `${hit.road.def.name} at ${Math.round(f.x)}, ${Math.round(f.z)}`).toBeGreaterThan(1);
      }
  });

  it('leave every strip, its edges and its lanes open', () => {
    for (const f of all())
      for (const p of outline(f))
        for (const s of STRIPS) {
          const c = stripCoords(s, p.x, p.z);
          expect(Math.abs(c.across) > s.width / 2 + 4 || Math.abs(c.along) > s.length / 2 + 60, `${s.id}: ${Math.round(f.x)}, ${Math.round(f.z)}`).toBe(true);
        }
  });

  it('leave the middle of every yard to turn in, and every beach to run up', () => {
    for (const f of all()) {
      for (const p of PLACES) if (p.yard) for (const q of outline(f)) expect(Math.hypot(q.x - p.yard.x, q.z - p.yard.z), p.id).toBeGreaterThan(YARD_RADIUS / 2);
      for (const l of LANDINGS) for (const q of outline(f)) expect(Math.hypot(q.x - l.x, q.z - l.z), l.id).toBeGreaterThan(20);
    }
  });

  it('stand on dry ground', () => {
    const hf = getHeightField();
    for (const f of all()) expect(hf.sample(f.x, f.z), `${Math.round(f.x)}, ${Math.round(f.z)}`).toBeGreaterThan(0);
  });
});
