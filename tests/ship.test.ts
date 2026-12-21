import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LANDINGS, PLACE_BY_ID } from '../src/world/worldData';
import { heightAt } from '../src/world/terrain';
import { passage } from '../src/world/river';
import { BOOT, FREEBOARD_LADEN, FREEBOARD_LIGHT, OUT_OF_SIGHT, SHIP_BEAM, SHIP_LENGTH, STOWED, aboard, berth, buildShip, freeboardOf, hullGeometry, sailedFor, wayOut } from '../src/world/ship';
import { WORK_BY_ID } from '../src/freight/works';
import { landmarks } from './helpers/built';

/** The highest the river (and the estuary with it) comes up (m): riverLevel's top. */
const HIGH_WATER = 0.8;
const b = berth();
/** Points over her hull at the quay, in the world. */
const footprint = (() => {
  const out: { x: number; z: number }[] = [];
  for (let x = -SHIP_LENGTH / 2; x <= SHIP_LENGTH / 2; x += 2) for (let z = -SHIP_BEAM / 2; z <= SHIP_BEAM / 2; z += 1.5) out.push({ x: b.x + b.tx * x - b.tz * z, z: b.z + b.tz * x + b.tx * z });
  return out;
})();
const nearest = (x: number, z: number): number => Math.min(...footprint.map((p) => Math.hypot(p.x - x, p.z - z)));

describe('the ship at the quay', () => {
  it('lies afloat alongside the quay, clear of its face, bow down the estuary', () => {
    for (const p of footprint) expect(heightAt(p.x, p.z), `${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeLessThan(-0.2);
    const l = PLACE_BY_ID.port.landing!;
    // her side to the quay's face: the quay is 16 m deep across the bank, 2 m up the beach's line from its middle
    const qx = l.x - l.uz * 62 + l.ux * 2;
    const qz = l.z + l.ux * 62 + l.uz * 2;
    for (const p of footprint) expect((p.x - qx) * l.ux + (p.z - qz) * l.uz).toBeLessThan(-8);
  });

  it('is well clear of the beach the boats run up and of every way in and out by water', () => {
    const port = PLACE_BY_ID.port.landing!;
    expect(nearest(port.x, port.z)).toBeGreaterThan(40);
    for (const l of LANDINGS) {
      if (l.id === 'port') continue;
      for (const way of [passage(l, port), passage(port, l)]) for (const p of way) expect(nearest(p.x, p.z), l.id).toBeGreaterThan(12);
    }
  });

  it('stands under the cranes\' hooks, even on the highest water, as they swing over her', () => {
    const marks = landmarks();
    const jibs = marks.group.getObjectByName('cranes') as THREE.InstancedMesh;
    jibs.geometry.computeBoundingBox();
    const m = new THREE.Matrix4();
    jibs.getMatrixAt(0, m);
    const hook = new THREE.Vector3().setFromMatrixPosition(m).y + jibs.geometry.boundingBox!.min.y;
    const hull = hullGeometry();
    hull.computeBoundingBox();
    expect(HIGH_WATER + hull.boundingBox!.max.y).toBeLessThan(hook - 0.5);
    // and her cargo, stood on her hatches, too
    expect(HIGH_WATER + FREEBOARD_LIGHT + 0.6 + Math.max(...STOWED.map((s) => s.size[1]))).toBeLessThan(hook - 0.5);
    // they do reach over her: the cranes are worth putting her under
    for (const k of marks.cranes) expect(nearest(k.x, k.z)).toBeLessThan(k.reach);
  });

  it('settles with each cargo aboard, until her red boot-topping is under water', () => {
    for (let n = 1; n <= 4; n++) expect(freeboardOf(n)).toBeLessThan(freeboardOf(n - 1));
    expect(freeboardOf(0)).toBe(FREEBOARD_LIGHT);
    expect(freeboardOf(4)).toBe(FREEBOARD_LADEN);
    // riding light the band shows from the water up; laden, the water is at its top
    expect(BOOT.low).toBeLessThan(0);
    expect(BOOT.high).toBeGreaterThan(1);
    expect(FREEBOARD_LIGHT - freeboardOf(4)).toBeCloseTo(BOOT.high, 9);
  });

  it('shows on deck which of her four cargoes are aboard', () => {
    expect(STOWED.map((s) => s.name).sort()).toEqual(Object.keys(WORK_BY_ID.ship.needs).sort());
    expect(aboard(undefined)).toEqual([false, false, false, false]);
    expect(aboard({ ship: { have: { 'Copper for the ship': 1, 'The whole wool clip': 1 } } })).toEqual([true, false, true, false]);
    // the colours mean the cargo, so no two are alike
    expect(new Set(STOWED.map((s) => s.color)).size).toBe(4);
  });
});

describe('the ship sailing', () => {
  it('steams out down deep water to the sea, far enough to be gone', () => {
    const way = wayOut();
    let d = 0;
    for (let i = 1; i < way.length && d < OUT_OF_SIGHT; i++) {
      const seg = Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z);
      for (let k = 0; k <= 1; k += 0.1) {
        const x = way[i - 1].x + (way[i].x - way[i - 1].x) * k;
        const z = way[i - 1].z + (way[i].z - way[i - 1].z) * k;
        expect(heightAt(x, z), `${x.toFixed(0)}, ${z.toFixed(0)}`).toBeLessThan(-0.2);
      }
      d += seg;
    }
    expect(d).toBeGreaterThanOrEqual(OUT_OF_SIGHT);
    const last = way[way.length - 1];
    expect(Math.hypot(last.x - b.x, last.z - b.z)).toBeGreaterThan(900);
  });

  it('gathers way smoothly and is out of sight in a few minutes', () => {
    let prev = 0;
    for (let t = 0; t < 400; t += 0.25) {
      const d = sailedFor(t);
      expect(d).toBeGreaterThanOrEqual(prev);
      expect(d - prev).toBeLessThan(5 * 0.25 + 1e-9);
      prev = d;
    }
    const gone = [...Array(2000).keys()].find((t) => sailedFor(t) >= OUT_OF_SIGHT)!;
    expect(gone).toBeGreaterThan(120);
    expect(gone).toBeLessThan(330);
  });

  it('draws in two calls, is shown loading, sailing, and not at all once gone', () => {
    const ship = buildShip();
    const meshes: THREE.Object3D[] = [];
    ship.group.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o));
    expect(meshes).toHaveLength(2);
    ship.update(0, 0, { at: 'quay', aboard: [true, false, false, false] });
    expect(ship.group.visible).toBe(true);
    const atQuay = ship.group.children[0].position.clone();
    ship.update(0, 0, { at: 'sailing', seconds: 60 });
    expect(ship.group.children[0].position.distanceTo(atQuay)).toBeGreaterThan(200);
    ship.update(0, 0, { at: 'sailing', seconds: 1000 });
    expect(ship.group.visible).toBe(false);
    ship.update(0, 0, { at: 'gone' });
    expect(ship.group.visible).toBe(false);
  });
});
