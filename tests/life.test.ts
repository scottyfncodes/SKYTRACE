import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FULL, NEEDS, SHORT, supplyOf } from '../src/freight/stock';
import { BEAM_DAY, BEAM_NIGHT, EASE, EASE_UP, SHORT_HIGH, SHORT_LOW, beamOf, buildWindows, easeTo, furnaceShare, isLit, lanternOf, litShare, placeOfHouse, slewShare, smokeShare, vigourOf, vigours, windows, windowsOf, type Window } from '../src/world/life';
import { house } from '../src/world/props';
import { solidAt, solids } from '../src/world/solids';
import { getHeightField, getRoads } from '../src/world/terrain';
import { HOME, LANDINGS, PLACES, PLACE_BY_ID, STRIPS, stripCoords, type PlaceId } from '../src/world/worldData';
import { buildings, landmarks } from './helpers/built';

const days = Array.from({ length: 601 }, (_, i) => i / 100);
const vs = Array.from({ length: 101 }, (_, i) => i / 100);
const ts = Array.from({ length: 50 }, (_, i) => i * 0.37);
/** Every way the world shows a place's vigour, as a share of how it looks working. */
const shows: Record<string, (v: number) => number> = {
  'the smoke': smokeShare,
  'the cranes': slewShare,
  'the furnace': furnaceShare,
  'the lit windows': (v) => litShare(v) / litShare(1),
  'the lantern': (v) => Math.min(...ts.map((t) => lanternOf(v, t))),
  'the beam by day': (v) => Math.min(...ts.map((t) => beamOf(v, 0, t))) / BEAM_DAY,
  'the beam at night': (v) => Math.min(...ts.map((t) => beamOf(v, 1, t))) / BEAM_NIGHT,
};

describe('how much a place shows it is working', () => {
  it('is all there only when the chart calls it stocked, nothing only when it calls it out, and in between when short', () => {
    for (const d of days) {
      const v = vigourOf(d);
      const s = supplyOf(d);
      expect(v === 1, `${d} days`).toBe(s === 'stocked');
      expect(v === 0, `${d} days`).toBe(s === 'out');
      if (s === 'short') {
        expect(v).toBeGreaterThanOrEqual(SHORT_LOW);
        expect(v).toBeLessThanOrEqual(SHORT_HIGH);
      }
    }
  });

  it('rises with every day of stock, never falls', () => {
    for (let i = 1; i < days.length; i++) expect(vigourOf(days[i])).toBeGreaterThanOrEqual(vigourOf(days[i - 1]));
    // and a short place a day from running out looks worse than one nearly stocked
    expect(vigourOf(0.6)).toBeLessThan(vigourOf(1.9));
  });

  it('a place the outfit cannot reach yet, home, and a place that needs nothing all look as they always have', () => {
    const stock = Object.fromEntries(PLACES.map((p) => [p.id, 0])) as Record<PlaceId, number>;
    const v = vigours(stock, new Set<PlaceId>(['skerry']));
    expect(v.skerry).toBe(0);
    for (const p of PLACES) if (p.id !== 'skerry') expect(v[p.id], p.id).toBe(1);
    expect(v[HOME]).toBe(1);
    expect(NEEDS[HOME]).toBeUndefined();
  });
});

describe('what shows it', () => {
  it('looks exactly as it always has at a stocked place: no sign of a shortage the economy does not have', () => {
    for (const d of days.filter((x) => x >= SHORT)) for (const [what, f] of Object.entries(shows)) expect(f(vigourOf(d)), `${what} at ${d} days`).toBeCloseTo(1, 9);
    expect(lanternOf(1, 0.3)).toBe(1);
    expect(beamOf(1, 1, 2)).toBeCloseTo(BEAM_NIGHT, 12);
  });

  it('is graduated: each thing a short place shows lies strictly between how it looks stocked and how it looks out', () => {
    for (const d of [0.5, 0.9, 1.4, 1.99])
      for (const [what, f] of Object.entries(shows)) {
        const v = vigourOf(d);
        expect(f(v), `${what} at ${d} days`).toBeGreaterThan(f(0));
        expect(f(v), `${what} at ${d} days`).toBeLessThan(1);
      }
  });

  it('never gets better as a place gets worse', () => {
    for (const f of Object.values(shows)) for (let i = 1; i < vs.length; i++) expect(f(vs[i]) + 1e-12).toBeGreaterThanOrEqual(f(vs[i - 1]));
    for (const t of ts) for (let i = 1; i < vs.length; i++) expect(lanternOf(vs[i], t) + 1e-12).toBeGreaterThanOrEqual(lanternOf(vs[i - 1], t));
  });

  it('a place that has stopped: the fire out, the cranes parked, the light dark, and still a few windows lit', () => {
    expect(smokeShare(0)).toBe(0);
    expect(slewShare(0)).toBe(0);
    expect(furnaceShare(0)).toBe(0);
    for (const t of ts) {
      expect(lanternOf(0, t)).toBe(0);
      expect(beamOf(0, 1, t)).toBe(0);
    }
    expect(litShare(0)).toBeGreaterThan(0.2);
  });

  it('a light short of oil gutters: it dips and recovers, and burns lower than a stocked one at every moment', () => {
    const v = vigourOf(1.1);
    const seen = ts.map((t) => lanternOf(v, t));
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.05);
    expect(Math.max(...seen)).toBeLessThan(1);
  });

  it('the beam is plain at night and faint by day', () => {
    expect(beamOf(1, 1, 0)).toBeGreaterThan(beamOf(1, 0, 0) * 3);
    expect(beamOf(1, 0, 0)).toBeGreaterThan(0);
  });
});

describe('a change is seen happening', () => {
  const run = (from: number, to: number, seconds: number, dt = 1 / 60): number[] => {
    const out = [from];
    let v = from;
    for (let i = 0; i < seconds / dt; i++) out.push((v = easeTo(v, to, dt)));
    return out;
  };
  /** The lit windows of a place over a run of what it shows. */
  const litCounts = (list: readonly Window[], run: number[]): number[] => run.map((v) => list.filter((w) => isLit(w, v)).length);

  it('working, short, out, working again: every step smooth, none overshooting, each there within a few seconds', () => {
    const steps: [number, number][] = [
      [FULL, 1.2],
      [1.2, 0],
      [0, FULL],
    ];
    let shown = vigourOf(FULL);
    for (const [, d] of steps) {
      const target = vigourOf(d);
      const down = target < shown;
      const ease = down ? EASE : EASE_UP;
      const seq = run(shown, target, 24);
      for (let i = 1; i < seq.length; i++) {
        if (down) expect(seq[i]).toBeLessThanOrEqual(seq[i - 1]);
        else expect(seq[i]).toBeGreaterThanOrEqual(seq[i - 1]);
        expect(down ? seq[i] >= target : seq[i] <= target).toBe(true);
      }
      // not a cut: a quarter of a second in, it is still on its way
      const quarter = seq[15];
      expect(Math.abs(quarter - target)).toBeGreaterThan(Math.abs(shown - target) * 0.5);
      // and settled within a few seconds
      expect(Math.abs(seq[Math.round(ease * 4 * 60)] - target)).toBeLessThan(Math.abs(shown - target) * 0.03);
      expect(seq[seq.length - 1]).toBe(target);
      shown = target;
    }
  });

  it('a slow frame does not jump past what is so', () => {
    expect(easeTo(1, 0, 10)).toBe(0);
    expect(easeTo(0, 1, 0.5)).toBeLessThan(1);
    expect(easeTo(0.5, 0.5, 1)).toBe(0.5);
    expect(easeTo(0.2, 0.8, -1)).toBe(0.2);
  });

  it('the windows of a town go dark one by one as it runs out, and come back the same way', () => {
    buildings();
    const town = windows().filter((w) => w.place === 'ashby');
    expect(town.length).toBeGreaterThan(30);
    const out = litCounts(town, run(1, 0, 8));
    const back = litCounts(town, run(0, 1, 20));
    for (let i = 1; i < out.length; i++) expect(out[i]).toBeLessThanOrEqual(out[i - 1]);
    for (let i = 1; i < back.length; i++) expect(back[i]).toBeGreaterThanOrEqual(back[i - 1]);
    // many steps between all lit and few lit, not one switch
    expect(new Set(out).size).toBeGreaterThan(8);
    expect(out[0]).toBe(back[back.length - 1]);
    expect(out[out.length - 1]).toBeGreaterThan(0);
  });

  it('the cranes slow as the port runs short and stop where they are when it runs out', () => {
    const marks = landmarks();
    const jibs = marks.group.getObjectByName('cranes') as THREE.InstancedMesh;
    const turn = (i: number): number => {
      const m = new THREE.Matrix4();
      jibs.getMatrixAt(i, m);
      const e = m.elements;
      return Math.atan2(e[8], e[10]);
    };
    const swept = (port: number): number => {
      let total = 0;
      let last = turn(0);
      for (let k = 0; k < 120; k++) {
        marks.update(k / 60, 0, { port }, 1 / 60);
        const now = turn(0);
        total += Math.abs(now - last);
        last = now;
      }
      return total;
    };
    const working = swept(1);
    const short = swept(vigourOf(1.2));
    const out = swept(0);
    expect(working).toBeGreaterThan(0.01);
    expect(short).toBeGreaterThan(0);
    expect(short).toBeLessThan(working);
    expect(out).toBe(0);
  });

  it('the light comes back up when its oil is landed, and the smelter\'s smoke and furnace with the coke', () => {
    const marks = landmarks();
    const lantern = marks.group.getObjectByName('lantern') as THREE.Mesh;
    const mat = lantern.material as THREE.MeshBasicMaterial;
    marks.update(1, 0, { skerry: 0, redwater: 0 }, 1 / 60);
    const dark = mat.color.getHSL({ h: 0, s: 0, l: 0 }).l;
    const puffs = (): number => {
      let n = 0;
      marks.group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.geometry.type === 'IcosahedronGeometry' && o.material instanceof THREE.MeshLambertMaterial && o.visible) n++;
      });
      return n;
    };
    expect(puffs()).toBe(0);
    marks.update(1, 0, { skerry: 1, redwater: 1 }, 1 / 60);
    expect(mat.color.getHSL({ h: 0, s: 0, l: 0 }).l).toBeGreaterThan(dark + 0.3);
    expect(puffs()).toBe(9);
    marks.update(1, 0, { redwater: vigourOf(1.2) }, 1 / 60);
    expect(puffs()).toBeGreaterThan(0);
    expect(puffs()).toBeLessThan(9);
  });
});

describe('the windows', () => {
  it('sit on the long walls of a house, looking out, in a row along each', () => {
    const w = windowsOf(100, 10, 200, 0.6, 12, 7, 3.5);
    expect(w.length).toBe(6);
    const c = Math.cos(0.6);
    const s = Math.sin(0.6);
    for (const x of w) {
      const dx = x.x - 100;
      const dz = x.z - 200;
      // in the house's own frame: on a long wall, inside its length
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      expect(Math.abs(Math.abs(lz) - 3.5)).toBeLessThan(0.1);
      expect(Math.abs(lx)).toBeLessThan(6);
      // looking out: its facing points away from the middle
      expect(Math.sin(x.yaw) * dx + Math.cos(x.yaw) * dz).toBeGreaterThan(0);
      expect(x.y).toBeGreaterThan(10.5);
      expect(x.y).toBeLessThan(13.5);
    }
  });

  it('a house built by props carries its windows wherever it is put', () => {
    const h = house(10, 6, 3, 0xffffff, 0x000000);
    h.position.set(-345, 20, 655);
    h.rotation.y = 1;
    const root = new THREE.Group();
    root.add(h);
    root.updateWorldMatrix(true, true);
    expect(h.userData.house).toEqual({ w: 10, d: 6, h: 3 });
  });

  it('belong to the place they stand in, or to nobody out in the country', () => {
    expect(placeOfHouse(PLACE_BY_ID.ashby.x + 50, PLACE_BY_ID.ashby.z + 200)).toBe('ashby');
    expect(placeOfHouse(PLACE_BY_ID.skerry.x, PLACE_BY_ID.skerry.z)).toBe('skerry');
    expect(placeOfHouse(-3900, 3900)).toBeNull();
  });

  it('every one is on a building, off every road and strip, on dry ground', () => {
    buildings();
    const list = windows();
    expect(list.length).toBeGreaterThan(150);
    const roads = getRoads();
    const hf = getHeightField();
    for (const w of list) {
      const where = `${Math.round(w.x)}, ${Math.round(w.z)}`;
      // a step back through the wall is inside the building it is in
      const inX = w.x - Math.sin(w.yaw) * 0.5;
      const inZ = w.z - Math.cos(w.yaw) * 0.5;
      const b = solidAt(inX, inZ);
      expect(b, where).not.toBeNull();
      expect(w.y, where).toBeLessThan(b!.top);
      expect(w.y, where).toBeGreaterThan(b!.base);
      const hit = roads.nearest(w.x, w.z, 30);
      if (hit) expect(Math.abs(hit.d) - hit.road.def.width / 2, where).toBeGreaterThan(1);
      for (const s of STRIPS) {
        const c = stripCoords(s, w.x, w.z);
        expect(Math.abs(c.across) > s.width / 2 + 4 || Math.abs(c.along) > s.length / 2 + 60, `${s.id}: ${where}`).toBe(true);
      }
      expect(hf.sample(w.x, w.z), where).toBeGreaterThan(0);
    }
  });

  it('every place with houses has windows to light, and a place keeps some lit when it has stopped', () => {
    buildings();
    for (const id of ['village', 'ashby', 'redwater', 'port', 'skerry', 'lowmoor', 'birk', 'inn', 'corrie'] as PlaceId[]) {
      const mine = windows().filter((w) => w.place === id);
      expect(mine.length, id).toBeGreaterThan(0);
    }
    const port = windows().filter((w) => w.place === 'port');
    expect(port.filter((w) => isLit(w, 0)).length).toBeGreaterThan(0);
    expect(port.filter((w) => isLit(w, 0)).length).toBeLessThan(port.filter((w) => isLit(w, 1)).length);
  });

  it('are one mesh for the whole country, a dark pane by day, the lit ones warm after dark', () => {
    const list = windowsOf(0, 0, 0, 0, 12, 7, 3).map((w, i) => ({ ...w, place: 'port' as PlaceId, rank: i / 6 }));
    const view = buildWindows(list);
    expect(view.mesh).toBeInstanceOf(THREE.InstancedMesh);
    expect(view.mesh.count).toBe(6);
    const colour = (i: number): THREE.Color => {
      const c = new THREE.Color();
      view.mesh.getColorAt(i, c);
      return c;
    };
    const vig = { port: 1 } as Record<PlaceId, number>;
    view.update(vig, 0);
    const day = list.map((_, i) => colour(i).getHex());
    expect(new Set(day).size).toBe(1);
    view.update(vig, 1);
    const lit = list.filter((w) => isLit(w, 1)).length;
    expect(list.map((_, i) => colour(i).r).filter((r) => r > 0.5).length).toBe(lit);
    view.update({ port: 0 } as Record<PlaceId, number>, 1);
    expect(list.map((_, i) => colour(i).r).filter((r) => r > 0.5).length).toBe(list.filter((w) => isLit(w, 0)).length);
  });
});

describe('the cranes and the lantern keep clear', () => {
  it('the jibs swing clear of every strip and its lanes, every road, and the beach the boats run up', () => {
    const marks = landmarks();
    expect(marks.cranes.length).toBe(2);
    const roads = getRoads();
    for (const k of marks.cranes)
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 24)
        for (const r of [0, k.reach / 2, k.reach]) {
          const x = k.x + Math.cos(a) * r;
          const z = k.z + Math.sin(a) * r;
          for (const s of STRIPS) {
            const c = stripCoords(s, x, z);
            expect(Math.abs(c.across) > s.width / 2 + 4 || Math.abs(c.along) > s.length / 2 + 60, s.id).toBe(true);
          }
          const hit = roads.nearest(x, z, 30);
          if (hit) expect(Math.abs(hit.d) - hit.road.def.width / 2).toBeGreaterThan(1);
          for (const l of LANDINGS) expect(Math.hypot(x - l.x, z - l.z), l.id).toBeGreaterThan(20);
        }
  });

  it('the jibs are not something to run into, and the hook hangs high over the quay', () => {
    const marks = landmarks();
    const jibs = marks.group.getObjectByName('cranes') as THREE.InstancedMesh;
    jibs.geometry.computeBoundingBox();
    // the lowest thing on a jib, the hook, is well above a boat's deck and a truck's cab
    expect(jibs.geometry.boundingBox!.min.y).toBeGreaterThan(8);
    // and nothing was filed for them to run into: a crane stands on legs a truck sees past, as it always has
    for (const k of marks.cranes) for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) expect(solidAt(k.x + Math.cos(a) * k.reach, k.z + Math.sin(a) * k.reach)).toBeNull();
  });

  it('the lantern sits on the tower, under its cap, where the glass always was', () => {
    const marks = landmarks();
    const lantern = marks.group.getObjectByName('lantern') as THREE.Mesh;
    const tower = solidAt(lantern.position.x, lantern.position.z);
    expect(tower).not.toBeNull();
    expect(tower!.round).toBe(true);
    expect(lantern.position.y + 1.4).toBeLessThanOrEqual(tower!.top + 1e-3);
    expect(lantern.position.y - 1.4).toBeGreaterThan(tower!.base + 20);
    expect(solids().filter((f) => Math.hypot(f.x - lantern.position.x, f.z - lantern.position.z) < 3)).toHaveLength(1);
  });
});
