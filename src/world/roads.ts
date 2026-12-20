/**
 * The roads, as built things. A road is drawn on the map as a few points
 * (`RoadDef`); here it becomes a smooth centre line with a station every few
 * metres and an engineered height at each one: no steeper than the road's
 * limit, easier through tight bends, cut through rises and carried over dips,
 * level across. A bridge is a run of stations held at deck height.
 *
 * The network answers three questions: what road is under this point and how
 * high is its surface, how far is it by road from here to there, and which way
 * does that route go. Pure: the lie of the land comes in as a function.
 */
import { clamp } from '../core/math';
import type { Pt, RoadDef } from './worldData';

/** Metres between stations. */
export const STATION = 4;
/** A road's end within this of another road joins it (m). */
const JOIN = 14;
/** Each end of a road is level for this far (m). */
const LANDING = 18;
/** Bends tighter than this are built flatter (radius, m). */
const EASY_RADIUS = 38;

export interface Station {
  x: number;
  z: number;
  /** Metres from the start of the road. */
  s: number;
  /** Height of the road surface (m). */
  h: number;
  /** Unit direction of travel toward the far end. */
  tx: number;
  tz: number;
  /** Radius of the bend here (m; Infinity on a straight). */
  radius: number;
  bridge: boolean;
  /** Index in the network's list of every station. */
  n: number;
}

export interface Road {
  def: RoadDef;
  st: Station[];
  length: number;
}

export interface RoadHit {
  road: Road;
  /** The station at or before the nearest point, and how far along the road that point is. */
  i: number;
  s: number;
  /** Metres off the centre line: positive to the right, facing the far end. */
  d: number;
  /** Surface height at the nearest point. */
  h: number;
  tx: number;
  tz: number;
  bridge: boolean;
}

/** Round the corners of a line (Chaikin), keeping its ends where they are. */
export function smoothLine(pts: readonly Pt[], passes = 3): Pt[] {
  let line: Pt[] = pts.map((p) => [p[0], p[1]] as const);
  for (let k = 0; k < passes; k++) {
    const out: Pt[] = [line[0]];
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i];
      const [bx, bz] = line[i + 1];
      if (i > 0) out.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25]);
      if (i < line.length - 2) out.push([ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
    }
    out.push(line[line.length - 1]);
    line = out;
  }
  return line;
}

/** Points every `step` metres along a line, ends included. */
export function resample(line: readonly Pt[], step: number): { x: number; z: number; s: number }[] {
  let total = 0;
  for (let i = 0; i < line.length - 1; i++) total += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
  const n = Math.max(1, Math.round(total / step));
  const ds = total / n;
  const out: { x: number; z: number; s: number }[] = [];
  let seg = 0;
  let run = 0;
  for (let k = 0; k <= n; k++) {
    const target = Math.min(total, k * ds);
    for (;;) {
      const len = Math.hypot(line[seg + 1][0] - line[seg][0], line[seg + 1][1] - line[seg][1]);
      if (target <= run + len || seg >= line.length - 2) {
        const t = len > 0 ? clamp((target - run) / len, 0, 1) : 0;
        out.push({ x: line[seg][0] + (line[seg + 1][0] - line[seg][0]) * t, z: line[seg][1] + (line[seg + 1][1] - line[seg][1]) * t, s: target });
        break;
      }
      run += len;
      seg++;
    }
  }
  return out;
}

/** A bridge pier is this thick along the road, and this much narrower than the road across it (m). */
export const PIER = { thick: 1.8, inset: 1.6 } as const;

/** Where a road's bridge stands on piers: one every sixth station of the span, and one at each end where the deck meets the bank. */
export function piersOf(r: Road): Station[] {
  const span = r.st.filter((s) => s.bridge);
  return span.filter((_, i) => i < span.length - 1 && (i % 6 === 3 || i === 0 || i === span.length - 2));
}

const box = (h: number[], half: number): number[] =>
  h.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(h.length - 1, i + half); j++) {
      sum += h[j];
      n++;
    }
    return sum / n;
  });

/**
 * The height of a road at each station: the ground it crosses, levelled until
 * no stretch is steeper than its limit (half by cutting, half by filling),
 * rounded over crests and through dips, and held exactly at its pins.
 * `cost[i]` is the steepest climb allowed from the start to station i.
 */
export function gradeProfile(ground: readonly number[], cost: readonly number[], pins: readonly { i: number; h: number }[]): number[] {
  const n = ground.length;
  const up = ground.slice();
  const down = ground.slice();
  for (let i = 1; i < n; i++) {
    up[i] = Math.max(up[i], up[i - 1] - (cost[i] - cost[i - 1]));
    down[i] = Math.min(down[i], down[i - 1] + (cost[i] - cost[i - 1]));
  }
  for (let i = n - 2; i >= 0; i--) {
    up[i] = Math.max(up[i], up[i + 1] - (cost[i + 1] - cost[i]));
    down[i] = Math.min(down[i], down[i + 1] + (cost[i + 1] - cost[i]));
  }
  let h = up.map((u, i) => (u + down[i]) / 2);
  const hold = (): void => {
    for (const p of pins) for (let i = 0; i < n; i++) h[i] = clamp(h[i], p.h - Math.abs(cost[i] - cost[p.i]), p.h + Math.abs(cost[i] - cost[p.i]));
  };
  hold();
  h = box(box(h, 3), 3);
  hold();
  h = box(h, 1);
  hold();
  return h;
}

const CELL = 24;
const cellKey = (i: number, j: number): number => (i + 512) * 1024 + (j + 512);

export class RoadNetwork {
  readonly roads: Road[] = [];
  /** Every station of every road. */
  readonly all: Station[] = [];
  private readonly owner: Road[] = [];
  private readonly index: number[] = [];
  private readonly grid = new Map<number, number[]>();
  private readonly links: { to: number; len: number }[][] = [];
  private readonly fields = new Map<number, Float32Array>();

  constructor(defs: readonly RoadDef[], ground: (x: number, z: number) => number) {
    for (const def of defs) this.build(def, ground);
    for (const st of this.all) {
      const k = cellKey(Math.floor(st.x / CELL), Math.floor(st.z / CELL));
      const list = this.grid.get(k);
      if (list) list.push(st.n);
      else this.grid.set(k, [st.n]);
    }
    // the graph: along each road, and across wherever an end meets another road
    for (const st of this.all) this.links[st.n] = [];
    for (const r of this.roads) {
      for (let i = 0; i < r.st.length - 1; i++) {
        const len = r.st[i + 1].s - r.st[i].s;
        this.links[r.st[i].n].push({ to: r.st[i + 1].n, len });
        this.links[r.st[i + 1].n].push({ to: r.st[i].n, len });
      }
      for (const end of [r.st[0], r.st[r.st.length - 1]]) {
        const other = this.nearestStation(end.x, end.z, JOIN, r);
        if (!other) continue;
        // (never quite nothing: a route is followed by going where it is strictly nearer)
        const len = Math.max(0.01, Math.hypot(other.x - end.x, other.z - end.z));
        this.links[end.n].push({ to: other.n, len });
        this.links[other.n].push({ to: end.n, len });
      }
    }
  }

  private build(def: RoadDef, ground: (x: number, z: number) => number): void {
    // an end drawn at a corner of a road already built has to meet that road where it really runs, its corners
    // rounded: where the two carriageways would not touch there is open ground at the junction, and a dogleg in
    // every way through it, so the end is moved onto the other road
    const line: Pt[] = def.pts.map((p) => [p[0], p[1]] as const);
    for (const k of [0, line.length - 1]) {
      const other = this.nearestStation(line[k][0], line[k][1], JOIN);
      if (other && Math.hypot(other.x - line[k][0], other.z - line[k][1]) > (def.width + this.roadOf(other).def.width) / 2) line[k] = [other.x, other.z];
    }
    const pts = resample(smoothLine(line), STATION);
    const n = pts.length;
    const tx: number[] = [];
    const tz: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(n - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      tx.push((b.x - a.x) / l);
      tz.push((b.z - a.z) / l);
    }
    // how tightly it bends, over a couple of stations either side
    const radius: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 2);
      const b = Math.min(n - 1, i + 2);
      const turn = Math.abs(Math.atan2(tx[a] * tz[b] - tz[a] * tx[b], tx[a] * tx[b] + tz[a] * tz[b]));
      const run = pts[b].s - pts[a].s;
      radius.push(turn < 1e-3 ? Infinity : run / turn);
    }
    const cost: number[] = [0];
    for (let i = 1; i < n; i++) {
      const r = Math.min(radius[i], radius[i - 1]);
      cost.push(cost[i - 1] + def.grade * clamp(r / EASY_RADIUS, 0.35, 1) * (pts[i].s - pts[i - 1].s));
    }
    const nearest = (p: Pt): number => {
      let best = 0;
      for (let i = 1; i < n; i++) if (Math.hypot(pts[i].x - p[0], pts[i].z - p[1]) < Math.hypot(pts[best].x - p[0], pts[best].z - p[1])) best = i;
      return best;
    };
    const natural = pts.map((p) => ground(p.x, p.z));
    const pins: { i: number; h: number }[] = [];
    const span = def.bridge ? [nearest(def.bridge.from), nearest(def.bridge.to)].sort((a, b) => a - b) : null;
    if (span && def.bridge)
      for (let i = span[0]; i <= span[1]; i++) {
        pins.push({ i, h: def.bridge.deck });
        // the approaches are designed to the deck, not to the river bed under it
        natural[i] = def.bridge.deck;
      }
    // an end that meets a road already built takes that road's height; any other end sits on the ground
    // and it arrives level: a truck length or two of flat at each end, for a yard or a junction
    for (const i of [0, n - 1]) {
      const other = this.nearestStation(pts[i].x, pts[i].z, JOIN);
      const h = other ? other.h : natural[i];
      for (let j = 0; j < n; j++) if (Math.abs(pts[j].s - pts[i].s) <= LANDING) pins.push({ i: j, h });
    }
    const h = gradeProfile(natural, cost, pins);
    const road: Road = { def, st: [], length: pts[n - 1].s };
    for (let i = 0; i < n; i++) {
      const st: Station = { x: pts[i].x, z: pts[i].z, s: pts[i].s, h: h[i], tx: tx[i], tz: tz[i], radius: radius[i], bridge: !!span && i >= span[0] && i <= span[1], n: this.all.length };
      road.st.push(st);
      this.all.push(st);
      this.owner.push(road);
      this.index.push(i);
    }
    this.roads.push(road);
  }

  /** The road a station belongs to. */
  roadOf(st: Station): Road {
    return this.owner[st.n];
  }

  road(id: string): Road {
    const r = this.roads.find((x) => x.def.id === id);
    if (!r) throw new Error(`no road ${id}`);
    return r;
  }

  /** Stations within `max` metres of a point, nearest or not. */
  private near(x: number, z: number, max: number, visit: (st: Station, d: number) => void): void {
    const reach = Math.ceil(max / CELL);
    const ci = Math.floor(x / CELL);
    const cj = Math.floor(z / CELL);
    for (let i = ci - reach; i <= ci + reach; i++)
      for (let j = cj - reach; j <= cj + reach; j++) {
        const list = this.grid.get(cellKey(i, j));
        if (!list) continue;
        for (const n of list) {
          const st = this.all[n];
          const d = Math.hypot(st.x - x, st.z - z);
          if (d <= max) visit(st, d);
        }
      }
  }

  private nearestStation(x: number, z: number, max: number, not?: Road): Station | null {
    let best: Station | null = null;
    let bd = max;
    if (this.grid.size) {
      this.near(x, z, max, (st, d) => {
        if (d < bd && this.owner[st.n] !== not) {
          bd = d;
          best = st;
        }
      });
      return best;
    }
    // while the network is still being built there is no grid yet
    for (const st of this.all) {
      const d = Math.hypot(st.x - x, st.z - z);
      if (d < bd && this.owner[st.n] !== not) {
        bd = d;
        best = st;
      }
    }
    return best;
  }

  /** The road nearest a point, within `max` metres of its centre line. */
  nearest(x: number, z: number, max: number): RoadHit | null {
    let best: RoadHit | null = null;
    for (const hit of this.around(x, z, max)) if (!best || Math.abs(hit.d) < Math.abs(best.d)) best = hit;
    return best;
  }

  /** Every road within `max` metres of a point (of its centre line), each at its own nearest point: more than one at a junction. */
  around(x: number, z: number, max: number): RoadHit[] {
    // each road's nearest station, then the nearest point on the stretch before or after it
    const closest = new Map<Road, { st: Station; d: number }>();
    this.near(x, z, max + STATION, (st, d) => {
      const road = this.owner[st.n];
      const seen = closest.get(road);
      if (!seen || d < seen.d) closest.set(road, { st, d });
    });
    const out: RoadHit[] = [];
    for (const [road, { st }] of closest) {
      const i0 = this.index[st.n];
      let best: RoadHit | null = null;
      let bd = Infinity;
      for (const i of [i0 - 1, i0]) {
        const a = road.st[i];
        const b = road.st[i + 1];
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const l2 = dx * dx + dz * dz;
        const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1);
        const px = a.x + dx * t;
        const pz = a.z + dz * t;
        const dist = Math.hypot(x - px, z - pz);
        if (dist >= bd) continue;
        bd = dist;
        const l = Math.sqrt(l2);
        const side = ((x - px) * -dz + (z - pz) * dx) / l;
        // past the end of a road there is no road: only what is beside it counts
        const beyond = (t === 0 && i === 0) || (t === 1 && i === road.st.length - 2) ? dist : Math.abs(side);
        best = { road, i, s: a.s + (b.s - a.s) * t, d: Math.sign(side || 1) * beyond, h: a.h + (b.h - a.h) * t, tx: dx / l, tz: dz / l, bridge: a.bridge && b.bridge };
      }
      if (best && Math.abs(best.d) <= max) out.push(best);
    }
    return out;
  }

  /**
   * What the roads ask of the ground at a point: how far the nearest road is
   * beyond its own edge, and the lowest road surface among those whose
   * shoulder reaches here (so the ground never stands above a road). Null:
   * no road within `reach` metres of its edge, or only a bridge overhead.
   */
  bed(x: number, z: number, shoulder: number, reach: number): { edge: number; h: number } | null {
    let edge = Infinity;
    let near: Station | null = null;
    const close: Station[] = [];
    this.near(x, z, reach + shoulder + 8, (st, d) => {
      if (st.bridge) return;
      const e = d - this.owner[st.n].def.width / 2;
      if (e < edge) {
        edge = e;
        near = st;
      }
      if (e <= shoulder) close.push(st);
    });
    const at = near as Station | null;
    if (!at || edge > shoulder + reach) return null;
    // another road, or another leg of this one, whose shoulder also reaches here: the lower of them rules
    let h = at.h;
    for (const st of close) if (st.h < h && (this.owner[st.n] !== this.owner[at.n] || Math.abs(st.s - at.s) > 50)) h = st.h;
    return { edge, h };
  }

  /** Road distance from every station to the one nearest a point (cached). */
  private fieldTo(x: number, z: number): Float32Array | null {
    const goal = this.nearestStation(x, z, 90);
    if (!goal) return null;
    const cached = this.fields.get(goal.n);
    if (cached) return cached;
    const dist = new Float32Array(this.all.length).fill(Infinity);
    dist[goal.n] = 0;
    // a small heap keeps this to a blink even from a test loop
    const heap: number[] = [goal.n];
    const less = (a: number, b: number): boolean => dist[a] < dist[b];
    const push = (v: number): void => {
      let i = heap.push(v) - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (!less(heap[i], heap[p])) break;
        [heap[i], heap[p]] = [heap[p], heap[i]];
        i = p;
      }
    };
    const pop = (): number => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && less(heap[l], heap[m])) m = l;
          if (r < heap.length && less(heap[r], heap[m])) m = r;
          if (m === i) break;
          [heap[i], heap[m]] = [heap[m], heap[i]];
          i = m;
        }
      }
      return top;
    };
    const done = new Uint8Array(this.all.length);
    while (heap.length) {
      const u = pop();
      if (done[u]) continue;
      done[u] = 1;
      for (const e of this.links[u]) {
        const nd = dist[u] + e.len;
        if (nd < dist[e.to]) {
          dist[e.to] = nd;
          push(e.to);
        }
      }
    }
    this.fields.set(goal.n, dist);
    return dist;
  }

  /** How far it is by road between two points near roads (m). Infinity: no road joins them. */
  distance(from: { x: number; z: number }, to: { x: number; z: number }): number {
    const field = this.fieldTo(to.x, to.z);
    const start = this.nearestStation(from.x, from.z, 90);
    if (!field || !start) return Infinity;
    return field[start.n];
  }

  /**
   * The way by road from one point toward another: the stations to pass, in
   * order, for up to `ahead` metres. Empty: one of them is not near a road.
   */
  route(from: { x: number; z: number }, to: { x: number; z: number }, ahead = Infinity): Station[] {
    const field = this.fieldTo(to.x, to.z);
    const start = this.nearestStation(from.x, from.z, 90);
    if (!field || !start || !Number.isFinite(field[start.n])) return [];
    const out: Station[] = [start];
    let u = start.n;
    let gone = 0;
    while (field[u] > 0 && gone < ahead) {
      let next = -1;
      let best = field[u];
      let step = 0;
      for (const e of this.links[u])
        if (field[e.to] < best) {
          best = field[e.to];
          next = e.to;
          step = e.len;
        }
      if (next < 0) break;
      gone += step;
      u = next;
      out.push(this.all[u]);
    }
    return out;
  }
}
