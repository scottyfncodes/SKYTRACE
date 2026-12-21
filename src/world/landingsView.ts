/**
 * The landings as they are drawn: on every beach a pair of leading marks to
 * line up on the way in, a striped pole at each end of the sand, a hut with
 * the place's name on a board, and a column of light when freight aboard is
 * going there. And the places that are only a beach: the farm at Lowmoor,
 * the camp at Birk, the inn by the bridge.
 */
import * as THREE from 'three';
import { clamp, rng } from '../core/math';
import { bake } from './bake';
import { box, house, mat, place } from './props';
import { beaconTexture, nameBoard } from './roadsView';
import type { HeightField } from './terrain';
import { LANDINGS, PLACE_BY_ID, type LandingDef, type PlaceId } from './worldData';
import { addSolids, gatherSolids } from './solids';
import { addWindows, windowsIn } from './life';

const MARK = 0xe8622a;
const WHITE = 0xf2efe6;
const POST = 0x5c4a36;

export interface LandingView {
  group: THREE.Group;
  /** `wanted`: the places freight aboard is going to by water. `eye`: where the camera is. */
  update(t: number, wanted: ReadonlySet<PlaceId>, eye: THREE.Vector3): void;
}

/** A point on a landing: metres up the beach from the water's edge, and along the shore. */
const at = (l: LandingDef, up: number, along: number): { x: number; z: number } => ({ x: l.x + l.ux * up - l.uz * along, z: l.z + l.uz * up + l.ux * along });

/** A leading mark: a triangle on a post, point up for the front one and point down for the one behind. Lined up, one over the other, she is square to the beach. */
function leadingMark(height: number, pointUp: boolean): THREE.Group {
  const g = new THREE.Group();
  g.add(box(0.22, height, 0.22, POST));
  const tri = new THREE.Shape();
  const s = pointUp ? 1 : -1;
  tri.moveTo(-1.5, -1.1 * s);
  tri.lineTo(1.5, -1.1 * s);
  tri.lineTo(0, 1.3 * s);
  tri.closePath();
  const board = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.1, bevelEnabled: false }), mat(MARK));
  board.position.set(0, height + 0.5, 0.12);
  g.add(board);
  const stripe = box(0.42, 2.1, 0.06, WHITE);
  stripe.position.set(0, height + 0.5 - 1.05 + 0.1 * s, 0.24);
  g.add(stripe);
  return g;
}

/** A pole at the end of the sand, banded red and white. */
function withy(): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.7, 6), mat(i % 2 ? WHITE : 0xb0301b));
    band.position.y = 0.35 + i * 0.7;
    g.add(band);
  }
  return g;
}

/** Logs, stacked: the camp's whole reason. */
function logPile(r: () => number): THREE.Group {
  const g = new THREE.Group();
  for (const [x, y] of [[-0.9, 0.45], [0, 0.45], [0.9, 0.45], [-0.45, 1.2], [0.45, 1.2], [0, 1.95]] as const) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 7 + r() * 1.5, 7).rotateX(Math.PI / 2), mat(r() > 0.5 ? 0x7a5c3c : 0x8a6a48));
    log.position.set(x, y, 0);
    g.add(log);
  }
  return g;
}

export function buildLandings(hf: HeightField): LandingView {
  const group = new THREE.Group();
  const beams = new Map<PlaceId, THREE.Mesh>();
  const tex = beaconTexture();
  const r = rng(311);
  for (const l of LANDINGS) {
    // everything on a beach faces the water it is seen from
    const face = Math.atan2(-l.ux, -l.uz);
    const put = (obj: THREE.Object3D, up: number, along: number, sink = 0.2): void => {
      const p = at(l, up, along);
      group.add(place(obj, hf, p.x, p.z, face, sink));
    };
    put(leadingMark(3, true), 21, 0);
    put(leadingMark(6.4, false), 33, 0);
    for (const side of [-1, 1]) put(withy(), 3, side * 17, 0.5);
    const hut = house(5, 4, 2.6, 0x8c7a5c, 0x4e4a46);
    put(hut, 25, -12);
    put(nameBoard(PLACE_BY_ID[l.id]), 20, -7.5);
    // freight waiting for a boat
    const crate = box(1.3, 1, 1.2, 0xb08a55);
    put(crate, 21, 9, 0);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.05, 8), mat(0x35607a));
    drum.position.y = 0.52;
    const stand = new THREE.Group();
    stand.add(drum);
    put(stand, 21.5, 10.8, 0);

    const mark = at(l, 6, 0);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 200, 12, 1, true), new THREE.MeshBasicMaterial({ map: tex, color: 0xffa23a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    beam.position.set(mark.x, hf.peek(mark.x, mark.z) + 100, mark.z);
    beam.visible = false;
    beams.set(l.id, beam);
    group.add(beam);
  }

  // Lowmoor Farm: a house, a barn in the outfit's red, and the year's hay
  const farm = PLACE_BY_ID.lowmoor.landing!;
  const yard = (l: LandingDef, obj: THREE.Object3D, up: number, along: number, turn = 0): void => {
    const p = at(l, up, along);
    group.add(place(obj, hf, p.x, p.z, Math.atan2(-l.ux, -l.uz) + turn));
  };
  yard(farm, house(10, 7, 3.4, 0xd8cfb4, 0x5c4a3d), 52, 10, 0.2);
  yard(farm, house(14, 8, 4.6, 0x9a3b2f, 0x4e4a46), 60, -16, -0.3);
  for (let i = 0; i < 5; i++) {
    const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.5, 9).rotateZ(Math.PI / 2), mat(0xd9c27a));
    bale.position.y = 0.9;
    const g = new THREE.Group();
    g.add(bale);
    yard(farm, g, 44 + (i % 2) * 2.4, -4 + i * 2.6, r() * 0.4);
  }

  // Birk Camp: a bunkhouse under the trees and the timber it is there for
  const camp = PLACE_BY_ID.birk.landing!;
  yard(camp, house(13, 5.5, 2.8, 0x6b5a45, 0x3e4a3a), 48, 8, 0.1);
  yard(camp, logPile(r), 36, 16, Math.PI / 2 + 0.2);
  yard(camp, logPile(r), 42, -14, Math.PI / 2 - 0.3);

  // the Bridge Inn: two storeys and a chimney, between the beach and the road
  const inn = PLACE_BY_ID.inn;
  const innHouse = house(12, 8, 5.4, 0xe2d8bc, 0x4e4a46);
  const chimney = box(1, 2.4, 1, 0x6b5a4a);
  chimney.position.set(4, 7.4, 0);
  innHouse.add(chimney);
  const sign = box(1.6, 1.1, 0.1, 0x2b6a3a);
  sign.position.set(-6.4, 3.4, 2);
  innHouse.add(sign);
  group.add(place(innHouse, hf, inn.x, inn.z, 0.5));

  const update = (t: number, wanted: ReadonlySet<PlaceId>, eye: THREE.Vector3): void => {
    for (const l of LANDINGS) {
      const beam = beams.get(l.id)!;
      // it fades as you close on it: by then the marks are what to look at
      const d = Math.hypot(eye.x - l.x, eye.z - l.z);
      const o = wanted.has(l.id) ? clamp((d - 70) / 200, 0, 1) * (0.5 + 0.08 * Math.sin(t * 2.4)) : 0;
      beam.visible = o > 0.01;
      (beam.material as THREE.MeshBasicMaterial).opacity = o;
    }
  };
  addSolids(gatherSolids(group, (x, z) => hf.peek(x, z)));
  addWindows(windowsIn(group));
  bake(group);
  return { group, update };
}
