/**
 * Freight as it is drawn on an open deck: a crate or a drum for each load,
 * where it is and where it has slid to, a red band on what is fragile, and
 * the straps thrown over what is tied down. The flatbed's bed and the scow's
 * deck both carry it.
 */
import * as THREE from 'three';
import { clamp } from '../core/math';
import { RUINED, colOf, rowOf, type HoldSpec, type Item, type Trait } from '../freight/cargo';

const RED = 0xb9371f;
const STRAP = 0x1e2428;
const CRATE: Record<Trait, number> = { rigid: 0xb08a55, liquid: 0x35607a, live: 0x8f7a4f, fragile: 0xd9cfae };

const lambert = (color: number): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color, flatShading: true });

interface Slot {
  group: THREE.Group;
  body: THREE.Mesh;
  drum: THREE.Mesh;
  mark: THREE.Mesh;
  straps: THREE.Mesh[];
}

/** How big a load looks: heavier is bigger, up to what fits its place on a deck. */
export function loadSize(it: Pick<Item, 'mass' | 'trait'>): { w: number; h: number; d: number } {
  const k = clamp(Math.cbrt(it.mass / 300), 0.5, 1.25);
  const flat = it.mass > 600 ? 0.8 : 1;
  return { w: clamp(0.8 * k, 0.45, 1.06), h: clamp(0.85 * k * flat, 0.4, 1.15), d: clamp(0.9 * k, 0.5, 1.14) };
}

export class DeckLoad {
  private readonly slots: Slot[] = [];

  constructor(parent: THREE.Object3D, count: number) {
    const drumGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
    for (let i = 0; i < count; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), lambert(CRATE.rigid));
      const drum = new THREE.Mesh(drumGeo, lambert(CRATE.liquid));
      const mark = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.16, 1.02), lambert(RED));
      const straps = [-0.24, 0.24].map((z) => {
        const s = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.04, 0.07), lambert(STRAP));
        s.position.z = z;
        return s;
      });
      g.add(body, drum, mark, ...straps);
      g.visible = false;
      this.slots.push({ group: g, body, drum, mark, straps });
      parent.add(g);
    }
  }

  /** `deck`: the height the freight stands on. `spot`: where a place on the deck is, from how many places across and back it is (fractions: a load that has slid). */
  sync(hold: HoldSpec, items: readonly Item[], deck: number, spot: (col: number, row: number) => { x: number; z: number }): void {
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const it = items[i];
      slot.group.visible = !!it;
      if (!it) continue;
      const { w, h, d } = loadSize(it);
      const liquid = it.trait === 'liquid';
      slot.body.visible = !liquid;
      slot.drum.visible = liquid;
      slot.body.scale.set(w, h, d);
      slot.drum.scale.set(w, h, w);
      const ruined = it.condition < RUINED;
      const tint = (liquid ? slot.drum : slot.body).material as THREE.MeshLambertMaterial;
      tint.color.setHex(ruined ? 0x4a4640 : CRATE[it.trait]);
      // fragile freight wears a red band, so it can be told from a distance
      slot.mark.visible = it.trait === 'fragile' && !ruined;
      slot.mark.scale.set(w, 1, d);
      slot.mark.position.y = h * 0.2;
      for (const s of slot.straps) {
        s.visible = it.strapped;
        s.scale.set(w, h, 1);
        s.position.z = Math.sign(s.position.z) * d * 0.27;
      }
      const at = spot(colOf(hold, it.cell) + it.sway, rowOf(hold, it.cell) + it.slide);
      slot.group.position.set(at.x, deck + h / 2, at.z);
      // a load that has let go sits a little askew
      slot.group.rotation.y = it.strapped ? 0 : (it.slide + it.sway) * 0.5 + (ruined ? 0.3 : 0);
    }
  }
}
