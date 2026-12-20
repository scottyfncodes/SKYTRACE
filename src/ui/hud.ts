/**
 * The display under way: where the freight is going, how fast, what the
 * load is doing and the valley map. In the air it adds height and how hard
 * you are coming down; on the road, the hill, how far over it is leaning and
 * the fastest the bends ahead allow; on the water, what is under the keel,
 * how far she is listing and the speed to put her on a beach.
 */
import { clamp, wrapAngle } from '../core/math';
import { RUINED, cells, itemAt, trimState, type HoldSpec, type Item } from '../freight/cargo';
import { DUSK, hhmm } from '../freight/day';
import { compass, kmh, type Wind } from '../freight/weather';
import { LANDINGS, PLACES, STRIPS, type PlaceId } from '../world/worldData';
import { cgOffset } from './board';
import { $, ratingMark } from './dom';
import { ROAD_INK, drawGround, mapWindow, rimPoint, roadPaths, WATER_INK, waterPath } from './map';

/** How much country the minimap shows (m across): more in the air, where it all goes by faster. */
const MAP_SPAN = { air: 2800, ground: 1500 } as const;

export interface HudTarget {
  name: string;
  rating: 1 | 2 | 3 | 4;
}

export interface HudModel {
  /** Where the vehicle is and the way it points. */
  at: { x: number; z: number; yaw: number };
  /** Flying: airspeed and the stall at this weight (m/s), height over the ground, and how fast that is changing. */
  air: { speed: number; stall: number; stalling: boolean; agl: number; vs: number; onGround: boolean } | null;
  /**
   * Driving: speed (m/s), the fastest the bends ahead allow (Infinity: none),
   * the hill (rise per metre), how far over it is leaning as a share of what
   * tips it (to the right positive), and what is under the wheels.
   */
  road: { speed: number; limit: number; grade: number; lean: number; ground: string } | null;
  /**
   * Afloat: speed over the ground (m/s), the fastest the bends ahead allow
   * (Infinity: none), the water under the keel (m), how far she is listing as
   * a share of what puts her over (to the right positive), the water she is
   * on in a word or two, and whether a beach she is bound for is close ahead.
   */
  water: { speed: number; limit: number; keel: number; list: number; word: string; beach: boolean } | null;
  target: HudTarget | null;
  /** The way to go for it (a heading): straight there by air, the way the road runs by truck, the way the deep water runs by boat. */
  bearing: number;
  /** The second line of the destination plate, and whether a tip is running out. */
  info: string;
  hurry: boolean;
  /** The time of day (minutes after midnight). */
  clock: number;
  wind: Wind;
  hold: HoldSpec;
  items: readonly Item[];
  trim: { long: number; lat: number };
  /** Where the freight aboard is bound next, and the places open to the outfit. */
  wanted: ReadonlySet<PlaceId>;
  open: ReadonlySet<PlaceId>;
  /** The road, or the water, ahead to the destination. */
  route: readonly { x: number; z: number }[];
  /** Lever position 0..1, how much of the bottom of its travel is the brakes, and whether they are on. */
  lever: number;
  band: number;
  braking: boolean;
}

/** The speed tape runs from 0 to this (km/h): in the air, on the road, and on the water. */
const TAPE = 200;
const TAPE_ROAD = 100;
const TAPE_WATER = 50;
/** A bow meets a beach well between these (m/s): slower stops short of the sand, faster throws the freight forward. */
export const TOUCH = [3.5, 5] as const;
/** Less water than this under the keel is worth a warning (m). */
export const THIN = 0.35;
/** The climb needle is pinned at this (m/s). */
const VSI = 6;
/** Coming down slower than this near the ground is a landing a load forgives (m/s). */
export const SOFT = 1.7;
/** Leaning this far toward tipping is worth a warning. */
export const LEAN_WARN = 0.8;

/** Writes only what changed: the display is touched sixty times a second. */
class Cache {
  private seen = new Map<string, string>();
  set(key: string, value: string, write: (v: string) => void): void {
    if (this.seen.get(key) === value) return;
    this.seen.set(key, value);
    write(value);
  }
  forget(...keys: string[]): void {
    for (const k of keys) this.seen.delete(k);
  }
}

export class Hud {
  private readonly c = new Cache();
  private readonly map = $<HTMLCanvasElement>('minimap');
  private mapClock = 0;
  private noticeUntil = 0;
  private noticeRank = 0;
  private now = 0;

  show(on: boolean): void {
    $('hud').hidden = !on;
  }

  /** A message across the top: `rank` lets a warning take over from a remark. */
  notify(text: string, red = false, seconds = 2.4, rank = red ? 2 : 1): void {
    if (this.now < this.noticeUntil && rank < this.noticeRank) return;
    const el = $('notice');
    el.textContent = text;
    el.className = `notice show${red ? ' red' : ''}`;
    this.noticeUntil = this.now + seconds;
    this.noticeRank = rank;
  }

  clearNotice(): void {
    this.noticeUntil = 0;
    $('notice').className = 'notice';
  }

  coach(text: string): void {
    this.c.set('coach', text, (v) => {
      const el = $('coach');
      el.hidden = !v;
      el.textContent = v;
    });
  }

  action(label: string): void {
    this.c.set('action', label, (v) => {
      const el = $('btn-action');
      el.hidden = !v;
      el.textContent = v;
    });
  }

  update(m: HudModel, dt: number): void {
    this.now += dt;
    if (this.noticeUntil && this.now >= this.noticeUntil) this.clearNotice();
    const c = this.c;
    c.set('mode', m.water ? 'water' : m.road ? 'road' : 'air', (v) => {
      $('hud').classList.toggle('road', v === 'road');
      $('hud').classList.toggle('water', v === 'water');
      $('i-hold-lab').textContent = v === 'road' ? 'Bed' : v === 'water' ? 'Deck' : 'Hold';
      $('stick-lab').textContent = v === 'road' ? 'Steer' : v === 'water' ? 'Helm' : 'Stick';
      $('thr-lab').textContent = v === 'water' ? 'Engine' : 'Power';
      $('i-height-lab').textContent = v === 'water' ? 'Keel m' : 'Height m';
      $('i-lean-lab').textContent = v === 'water' ? 'List %' : 'Lean %';
      $('thr-track').setAttribute('aria-label', v === 'water' ? 'Engine lever' : 'Power lever');
      // what the last vehicle left marked is not this one's
      document.querySelector('.inst-speed')!.classList.remove('beach');
      document.querySelector('.inst-height')!.classList.remove('warn', 'hard');
      c.forget('keel-tone', 'safe', 'height', 'lean-tone');
    });

    // the time, in the colour of a warning once the light is short
    c.set('clock', hhmm(m.clock), (v) => ($('hud-clock').textContent = v));
    c.set('clock-late', DUSK - m.clock <= 60 ? '1' : '', (v) => $('hud-clock').classList.toggle('late', !!v));

    // destination plate
    const t = m.target;
    c.set('dest-name', t ? t.name : 'No freight aboard', (v) => ($('dest-name').textContent = v));
    c.set('dest-mark', t ? String(t.rating) : '', (v) => ($('dest-mark').innerHTML = v ? ratingMark(Number(v) as HudTarget['rating'], true) : ''));
    c.set('dest-info', m.info, (v) => ($('dest-info').textContent = v));
    c.set('dest-hurry', m.hurry ? '1' : '', (v) => $('dest-info').classList.toggle('hurry', !!v));
    const arrow = $('dest-arrow');
    c.set('dest-arrow-on', t ? '1' : '', (v) => (arrow.style.visibility = v ? 'visible' : 'hidden'));
    // which way to turn, seen from the nose
    if (t) c.set('dest-arrow', (-(wrapAngle(m.bearing - m.at.yaw) * 180) / Math.PI).toFixed(0), (v) => (arrow.style.transform = `rotate(${v}deg)`));

    if (m.air) this.air(m.air);
    if (m.road) this.road(m.road);
    if (m.water) this.water(m.water);

    // the hold, or the bed
    const sig = `${cells(m.hold)}:${m.items.map((it) => `${it.cell}${it.strapped ? 's' : 'l'}${it.condition < RUINED ? 'r' : it.condition < 0.95 ? 'h' : 'o'}`).join(',')}`;
    c.set('hold', sig, () => {
      let html = '';
      for (let i = 0; i < cells(m.hold); i++) {
        const it = itemAt(m.items, i);
        html += `<i class="${it ? `full${it.strapped ? '' : ' loose'}${it.condition < RUINED ? ' ruined' : it.condition < 0.95 ? ' hurt' : ''}` : ''}"></i>`;
      }
      $('i-hold').innerHTML = `${html}<span class="cg"></span>`;
    });
    const cg = $('i-hold').querySelector<HTMLElement>('.cg');
    if (cg) {
      cg.style.display = m.items.length ? '' : 'none';
      cg.style.transform = cgOffset(m.trim, m.road ? 10 : m.water ? 11 : 13, m.water ? 14 : 9.5);
      const state = trimState(m.trim);
      c.set('cg-state', state, (v) => (cg.className = `cg ${v === 'ok' ? '' : v}`));
    }

    // the lever
    c.set('lever', `${(m.lever * 100).toFixed(1)}${m.braking ? 'b' : ''}`, (raw) => {
      const v = parseFloat(raw);
      const knob = $('thr-knob');
      knob.style.bottom = `calc(${v}% - ${((v / 100) * 24).toFixed(1)}px)`;
      knob.classList.toggle('brake', m.braking);
      $('thr-fill').style.height = `${Math.max(0, v - m.band * 100)}%`;
      $('thr-track').setAttribute('aria-valuenow', String(Math.round(v)));
    });

    // under the map: in the air the wind, where from and how hard; on the road what the wheels are on
    const from = ((Math.atan2(-m.wind.x, m.wind.z) * 180) / Math.PI + 360) % 360;
    c.set('wind', m.water ? m.water.word : m.road ? m.road.ground : m.wind.speed < 1.4 ? 'Calm' : `Wind ${compass(from)} ${kmh(m.wind.speed)}`, (v) => ($('wind-read').textContent = v));

    this.mapClock -= dt;
    if (this.mapClock <= 0) {
      this.mapClock = 0.08;
      this.drawMap(m);
    }
  }

  private air(a: NonNullable<HudModel['air']>): void {
    const c = this.c;
    // speed, with the stall marked where it is at this weight
    const k = kmh(a.speed);
    c.set('speed', String(k), (v) => ($('i-speed').textContent = v));
    c.set('stall-w', ((kmh(a.stall) / TAPE) * 100).toFixed(1), (v) => ($('i-stall').style.width = `${v}%`));
    c.set('safe', `a${((kmh(a.stall * 1.2) / TAPE) * 100).toFixed(1)}`, (v) => {
      const el = $('i-safe');
      el.style.left = `${v.slice(1)}%`;
      el.style.width = `${((kmh(a.stall * 0.3) / TAPE) * 100).toFixed(1)}%`;
    });
    c.set('needle', (clamp(k / TAPE, 0, 1) * 100).toFixed(1), (v) => ($('i-needle').style.left = `${v}%`));
    c.set('speed-red', a.stalling ? '1' : '', (v) => document.querySelector('.inst-speed')!.classList.toggle('stalling', !!v));

    // height over the ground under the wheels, and how fast it is changing
    c.set('height', String(Math.max(0, Math.round(a.agl))), (v) => ($('i-height').textContent = v));
    const vs = a.onGround ? 0 : a.vs;
    c.set('vs', (Math.abs(vs) < 0.05 ? 0 : vs).toFixed(1), (v) => ($('i-vsn').textContent = v));
    c.set('vs-needle', (50 - clamp(vs / VSI, -1, 1) * 50).toFixed(1), (v) => ($('i-vs').style.top = `${v}%`));
    // near the ground the descent is what matters: say whether a load would forgive it
    const low = !a.onGround && a.agl < 40 && vs < -0.3;
    c.set('vs-tone', low ? (-vs <= SOFT ? 'soft' : -vs > 3 ? 'hard' : '') : '', (v) => {
      const el = document.querySelector('.inst-climb')!;
      el.classList.toggle('soft', v === 'soft');
      el.classList.toggle('hard', v === 'hard');
    });
  }

  private road(r: NonNullable<HudModel['road']>): void {
    const c = this.c;
    // speed, with everything faster than the bends ahead allow marked off
    const k = kmh(r.speed);
    c.set('speed', String(k), (v) => ($('i-speed').textContent = v));
    c.set('stall-w', '0', (v) => ($('i-stall').style.width = `${v}%`));
    const limit = clamp(kmh(r.limit) / TAPE_ROAD, 0, 1) * 100;
    c.set('safe', `r${limit.toFixed(1)}`, (v) => {
      const el = $('i-safe');
      el.style.left = `${v.slice(1)}%`;
      el.style.width = `${(100 - parseFloat(v.slice(1))).toFixed(1)}%`;
    });
    c.set('needle', (clamp(k / TAPE_ROAD, 0, 1) * 100).toFixed(1), (v) => ($('i-needle').style.left = `${v}%`));
    c.set('speed-red', r.speed > r.limit + 0.5 ? '1' : '', (v) => document.querySelector('.inst-speed')!.classList.toggle('stalling', !!v));

    const pct = Math.round(r.grade * 100);
    c.set('grade', `${pct > 0 ? '+' : ''}${pct}`, (v) => ($('i-grade').textContent = v));
    // the lean: a needle that swings the way the truck does, with the last of its travel marked
    const share = Math.abs(r.lean);
    c.set('lean', String(Math.min(199, Math.round(share * 100))), (v) => ($('i-leann').textContent = v));
    c.set('lean-needle', (50 + clamp(r.lean, -1.05, 1.05) * 45).toFixed(1), (v) => ($('i-lean').style.left = `${v}%`));
    c.set('lean-tone', share >= 1 ? 'hard' : share >= LEAN_WARN ? 'warn' : '', (v) => {
      const el = document.querySelector('.inst-lean')!;
      el.classList.toggle('hard', v === 'hard');
      el.classList.toggle('warn', v === 'warn');
    });
  }

  private water(w: NonNullable<HudModel['water']>): void {
    const c = this.c;
    const k = kmh(w.speed);
    c.set('speed', String(k), (v) => ($('i-speed').textContent = v));
    c.set('stall-w', '0', (v) => ($('i-stall').style.width = `${v}%`));
    // off a beach she is bound for: the speed to meet it at. Anywhere else: everything faster than the bends ahead allow
    const at = (ms: number): number => clamp(kmh(ms) / TAPE_WATER, 0, 1) * 100;
    c.set('safe', w.beach ? `b` : `w${at(w.limit).toFixed(1)}`, (v) => {
      const el = $('i-safe');
      const from = v === 'b' ? at(TOUCH[0]) : parseFloat(v.slice(1));
      el.style.left = `${from.toFixed(1)}%`;
      el.style.width = `${((v === 'b' ? at(TOUCH[1]) : 100) - from).toFixed(1)}%`;
      document.querySelector('.inst-speed')!.classList.toggle('beach', v === 'b');
    });
    c.set('needle', (clamp(k / TAPE_WATER, 0, 1) * 100).toFixed(1), (v) => ($('i-needle').style.left = `${v}%`));
    c.set('speed-red', (w.beach ? w.speed > TOUCH[1] + 1.5 : w.speed > w.limit + 0.5) ? '1' : '', (v) => document.querySelector('.inst-speed')!.classList.toggle('stalling', !!v));

    // what is under her: the number a loaded boat is steered by
    c.set('height', w.keel <= 0 ? '0.0' : w.keel > 9.9 ? '9.9' : w.keel.toFixed(1), (v) => ($('i-height').textContent = v));
    c.set('keel-tone', w.beach ? '' : w.keel <= 0 ? 'hard' : w.keel < THIN ? 'warn' : '', (v) => {
      const el = document.querySelector('.inst-height')!;
      el.classList.toggle('hard', v === 'hard');
      el.classList.toggle('warn', v === 'warn');
    });

    const share = Math.abs(w.list);
    c.set('lean', String(Math.min(199, Math.round(share * 100))), (v) => ($('i-leann').textContent = v));
    c.set('lean-needle', (50 + clamp(w.list, -1.05, 1.05) * 45).toFixed(1), (v) => ($('i-lean').style.left = `${v}%`));
    c.set('lean-tone', share >= 1 ? 'hard' : share >= LEAN_WARN ? 'warn' : '', (v) => {
      const el = document.querySelector('.inst-lean')!;
      el.classList.toggle('hard', v === 'hard');
      el.classList.toggle('warn', v === 'warn');
    });
  }

  /**
   * The country round the vehicle, north up: a window that follows it (wider in the air than on the
   * road or the water), the roads and the strips, the way to go, where the freight is bound (on the
   * rim when it is further than the window reaches), the vehicle, and in the air the wind.
   */
  private drawMap(m: HudModel): void {
    const cv = this.map;
    const css = cv.clientWidth || 92;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const S = Math.round(css * dpr);
    if (cv.width !== S) cv.width = cv.height = S;
    const ctx = cv.getContext('2d')!;
    const w = mapWindow(m.at.x, m.at.z, m.at.yaw, m.air ? MAP_SPAN.air : MAP_SPAN.ground);
    const k = S / w.span;
    const sx = (v: number) => (v - w.x0) * k;
    const sy = (v: number) => (v - w.z0) * k;
    drawGround(ctx, w, S);
    ctx.fillStyle = 'rgba(23,27,30,0.18)';
    ctx.fillRect(0, 0, S, S);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // the roads, drawn in metres: a dark edge so they read on grass and on snow, then what they are made of
    ctx.save();
    ctx.setTransform(k, 0, 0, k, -w.x0 * k, -w.z0 * k);
    ctx.fillStyle = WATER_INK;
    ctx.fill(waterPath());
    const roads = roadPaths();
    ctx.strokeStyle = 'rgba(23,27,30,0.6)';
    ctx.lineWidth = ((m.road ? 3.6 : 2.6) * dpr) / k;
    for (const r of roads) ctx.stroke(r.path);
    ctx.lineWidth = ((m.road ? 1.8 : 1.2) * dpr) / k;
    for (const r of roads) {
      ctx.strokeStyle = ROAD_INK[r.surface];
      ctx.stroke(r.path);
    }
    ctx.restore();

    if ((m.road || m.water) && m.route.length > 1) {
      // the way there by road, or by water
      ctx.strokeStyle = '#171b1e';
      ctx.lineWidth = 4.5 * dpr;
      ctx.beginPath();
      m.route.forEach((p, i) => (i ? ctx.lineTo(sx(p.x), sy(p.z)) : ctx.moveTo(sx(p.x), sy(p.z))));
      ctx.stroke();
      ctx.strokeStyle = '#ffa23a';
      ctx.lineWidth = 2.2 * dpr;
      ctx.stroke();
    }

    // where the freight can go: strips from the air, yards by road, beaches by water
    const goals: { x: number; z: number }[] = [];
    if (!m.road && !m.water)
      for (const s of STRIPS) {
        const x = sx(s.x);
        const y = sy(s.z);
        const wanted = m.wanted.has(s.id);
        if (wanted) goals.push(s);
        // the strip, as a short line the way it runs: its own length, or long enough to see
        const len = Math.max(s.length * k, 9 * dpr) / 2;
        ctx.strokeStyle = '#171b1e';
        ctx.lineWidth = (wanted ? 5 : 4) * dpr;
        ctx.beginPath();
        ctx.moveTo(x - s.dx * len, y - s.dz * len);
        ctx.lineTo(x + s.dx * len, y + s.dz * len);
        ctx.stroke();
        ctx.strokeStyle = wanted ? '#ffa23a' : m.open.has(s.id) ? '#efe6cf' : '#8d897c';
        ctx.lineWidth = (wanted ? 3 : 2) * dpr;
        ctx.stroke();
        if (wanted) {
          ctx.strokeStyle = '#ffa23a';
          ctx.lineWidth = 1.5 * dpr;
          ctx.beginPath();
          ctx.arc(x, y, len + 3.5 * dpr, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    if (m.road)
      for (const p of PLACES) {
        // a yard: a square on the road
        if (!p.yard) continue;
        const x = sx(p.yard.x);
        const y = sy(p.yard.z);
        const wanted = m.wanted.has(p.id);
        if (wanted) goals.push(p.yard);
        const r = (wanted ? 3.6 : 2.6) * dpr;
        ctx.fillStyle = '#171b1e';
        ctx.fillRect(x - r - dpr, y - r - dpr, (r + dpr) * 2, (r + dpr) * 2);
        ctx.fillStyle = wanted ? '#ffa23a' : m.open.has(p.id) ? '#efe6cf' : '#8d897c';
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    if (m.water)
      for (const l of LANDINGS) {
        // a beach: a wedge with its point up the sand
        const x = sx(l.x);
        const y = sy(l.z);
        const wanted = m.wanted.has(l.id);
        if (wanted) goals.push(l);
        const r = (wanted ? 4.6 : 3.4) * dpr;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(l.ux, -l.uz));
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.lineTo(r, r * 0.8);
        ctx.lineTo(-r, r * 0.8);
        ctx.closePath();
        ctx.fillStyle = wanted ? '#ffa23a' : m.open.has(l.id) ? '#efe6cf' : '#8d897c';
        ctx.strokeStyle = '#171b1e';
        ctx.lineWidth = 1.5 * dpr;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

    // freight bound further than the map reaches: a pointer on the rim, the way it lies
    for (const g of goals) {
      // (clear of the wind's reading along the foot of the map)
      const rim = rimPoint(w, g.x, g.z, 0.08, 0.3);
      if (!rim) continue;
      ctx.save();
      ctx.translate(rim.u * S, rim.v * S);
      ctx.rotate(rim.angle);
      ctx.beginPath();
      ctx.moveTo(0, -6 * dpr);
      ctx.lineTo(5 * dpr, 3 * dpr);
      ctx.lineTo(-5 * dpr, 3 * dpr);
      ctx.closePath();
      ctx.fillStyle = '#ffa23a';
      ctx.strokeStyle = '#171b1e';
      ctx.lineWidth = 1.5 * dpr;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // the vehicle
    ctx.save();
    ctx.translate(sx(m.at.x), sy(m.at.z));
    ctx.rotate(-m.at.yaw);
    ctx.fillStyle = '#efe6cf';
    ctx.strokeStyle = '#171b1e';
    ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath();
    ctx.moveTo(0, -6.5 * dpr);
    ctx.lineTo(4.6 * dpr, 5 * dpr);
    ctx.lineTo(0, 2.4 * dpr);
    ctx.lineTo(-4.6 * dpr, 5 * dpr);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // the wind, in the air and on the water: an arrow in the corner, pointing where the air is going
    if ((m.air || m.water) && m.wind.speed >= 1.4) {
      const a = Math.atan2(m.wind.x, -m.wind.z);
      ctx.save();
      ctx.translate(S - 11 * dpr, 11 * dpr);
      ctx.rotate(a);
      ctx.fillStyle = '#171b1e';
      ctx.beginPath();
      ctx.arc(0, 0, 9 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#efe6cf';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.moveTo(0, 5.5 * dpr);
      ctx.lineTo(0, -5.5 * dpr);
      ctx.moveTo(-3.6 * dpr, -1.8 * dpr);
      ctx.lineTo(0, -5.5 * dpr);
      ctx.lineTo(3.6 * dpr, -1.8 * dpr);
      ctx.stroke();
      ctx.restore();
    }
  }
}
