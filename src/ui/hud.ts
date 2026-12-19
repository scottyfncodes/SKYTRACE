/**
 * The flight display: where the freight is going, how fast and how high,
 * how hard you are coming down, what the hold is doing, and the valley map.
 */
import { clamp, wrapAngle } from '../core/math';
import { RUINED, cells, itemAt, trimState, type HoldSpec, type Item } from '../freight/cargo';
import { compass, kmh, type Wind } from '../freight/weather';
import { BRAKE_AT, type PlaneState } from '../vehicle/plane';
import { STRIPS, WORLD_HALF, type StripDef, type StripId } from '../world/worldData';
import { cgOffset } from './board';
import { $, ratingMark } from './dom';
import { MAP_PX, toMap, valleyImage } from './map';

export interface HudModel {
  plane: PlaneState;
  /** Stall speed with this load (m/s). */
  stall: number;
  target: StripDef | null;
  /** The second line of the destination plate, and whether a tip is running out. */
  info: string;
  hurry: boolean;
  wind: Wind;
  hold: HoldSpec;
  items: readonly Item[];
  trim: { long: number; lat: number };
  wanted: ReadonlySet<StripId>;
  open: ReadonlySet<StripId>;
  /** Lever position 0..1 (the bottom eighth is the brakes). */
  lever: number;
}

/** The speed tape runs from 0 to this (km/h). */
const TAPE = 200;
/** The climb needle is pinned at this (m/s). */
const VSI = 6;
/** Coming down slower than this near the ground is a landing a load forgives (m/s). */
export const SOFT = 1.7;

/** Writes only what changed: the display is touched sixty times a second. */
class Cache {
  private seen = new Map<string, string>();
  set(key: string, value: string, write: (v: string) => void): void {
    if (this.seen.get(key) === value) return;
    this.seen.set(key, value);
    write(value);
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
    const p = m.plane;
    const c = this.c;

    // destination plate
    const t = m.target;
    c.set('dest-name', t ? t.name : 'No freight aboard', (v) => ($('dest-name').textContent = v));
    c.set('dest-mark', t ? String(t.rating) : '', (v) => ($('dest-mark').innerHTML = v ? ratingMark(Number(v) as StripDef['rating'], true) : ''));
    c.set('dest-info', m.info, (v) => ($('dest-info').textContent = v));
    c.set('dest-hurry', m.hurry ? '1' : '', (v) => $('dest-info').classList.toggle('hurry', !!v));
    const arrow = $('dest-arrow');
    c.set('dest-arrow-on', t ? '1' : '', (v) => (arrow.style.visibility = v ? 'visible' : 'hidden'));
    if (t) {
      // which way to turn: the bearing to the strip, seen from the nose
      const bearing = Math.atan2(-(t.x - p.x), -(t.z - p.z));
      const rel = wrapAngle(bearing - p.yaw);
      c.set('dest-arrow', (-(rel * 180) / Math.PI).toFixed(0), (v) => (arrow.style.transform = `rotate(${v}deg)`));
    }

    // speed, with the stall marked where it is at this weight
    const k = kmh(p.speed);
    c.set('speed', String(k), (v) => ($('i-speed').textContent = v));
    c.set('stall-w', ((kmh(m.stall) / TAPE) * 100).toFixed(1), (v) => ($('i-stall').style.width = `${v}%`));
    c.set('safe', ((kmh(m.stall * 1.2) / TAPE) * 100).toFixed(1), (v) => {
      const el = $('i-safe');
      el.style.left = `${v}%`;
      el.style.width = `${((kmh(m.stall * 0.3) / TAPE) * 100).toFixed(1)}%`;
    });
    c.set('needle', (clamp(k / TAPE, 0, 1) * 100).toFixed(1), (v) => ($('i-needle').style.left = `${v}%`));
    c.set('stalling', !p.onGround && p.stall > 0.5 ? '1' : '', (v) => document.querySelector('.inst-speed')!.classList.toggle('stalling', !!v));

    // height over the ground under the wheels, and how fast it is changing
    c.set('height', String(Math.max(0, Math.round(p.agl))), (v) => ($('i-height').textContent = v));
    const vs = p.onGround ? 0 : p.vy;
    c.set('vs', (Math.abs(vs) < 0.05 ? 0 : vs).toFixed(1), (v) => ($('i-vsn').textContent = v));
    c.set('vs-needle', (50 - clamp(vs / VSI, -1, 1) * 50).toFixed(1), (v) => ($('i-vs').style.top = `${v}%`));
    // near the ground the descent is what matters: say whether a load would forgive it
    const low = !p.onGround && p.agl < 40 && vs < -0.3;
    c.set('vs-tone', low ? (-vs <= SOFT ? 'soft' : -vs > 3 ? 'hard' : '') : '', (v) => {
      const el = document.querySelector('.inst-climb')!;
      el.classList.toggle('soft', v === 'soft');
      el.classList.toggle('hard', v === 'hard');
    });

    // the hold
    const sig = m.items.map((it) => `${it.cell}${it.strapped ? 's' : 'l'}${it.condition < RUINED ? 'r' : it.condition < 0.95 ? 'h' : 'o'}`).join(',');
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
      cg.style.transform = cgOffset(m.trim, 13, 9.5);
      const state = trimState(m.trim);
      c.set('cg-state', state, (v) => (cg.className = `cg ${v === 'ok' ? '' : v}`));
    }

    // the lever
    c.set('lever', `${(m.lever * 100).toFixed(1)}${p.throttle < BRAKE_AT ? 'b' : ''}`, (raw) => {
      const v = parseFloat(raw);
      const knob = $('thr-knob');
      knob.style.bottom = `calc(${v}% - ${((v / 100) * 24).toFixed(1)}px)`;
      knob.classList.toggle('brake', p.throttle < BRAKE_AT);
      $('thr-fill').style.height = `${Math.max(0, v - 12)}%`;
      $('thr-track').setAttribute('aria-valuenow', String(Math.round(p.throttle * 100)));
    });

    // wind: where from, how hard
    const from = ((Math.atan2(-m.wind.x, m.wind.z) * 180) / Math.PI + 360) % 360;
    c.set('wind', m.wind.speed < 1.4 ? 'Calm' : `Wind ${compass(from)} ${kmh(m.wind.speed)}`, (v) => ($('wind-read').textContent = v));

    this.mapClock -= dt;
    if (this.mapClock <= 0) {
      this.mapClock = 0.08;
      this.drawMap(m);
    }
  }

  /** The valley, north up: the strips, where the freight is going, the aeroplane, and the wind across it. */
  private drawMap(m: HudModel): void {
    const cv = this.map;
    const css = cv.clientWidth || 92;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const S = Math.round(css * dpr);
    if (cv.width !== S) cv.width = cv.height = S;
    const ctx = cv.getContext('2d')!;
    // a window on the valley that keeps the aeroplane and its destination in view
    const p = m.plane;
    const span = WORLD_HALF * 2;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(valleyImage(), 0, 0, MAP_PX, MAP_PX, 0, 0, S, S);
    ctx.fillStyle = 'rgba(23,27,30,0.18)';
    ctx.fillRect(0, 0, S, S);
    const px = (v: number) => toMap(v, S);
    for (const s of STRIPS) {
      const x = px(s.x);
      const y = px(s.z);
      const wanted = m.wanted.has(s.id);
      const r = (wanted ? 4.6 : 3) * dpr;
      // the strip, as a short line the way it runs
      ctx.strokeStyle = '#171b1e';
      ctx.lineWidth = (wanted ? 5 : 4) * dpr;
      ctx.lineCap = 'round';
      const hx = ((s.dx * s.length) / 2 / span) * S * 2.4;
      const hy = ((s.dz * s.length) / 2 / span) * S * 2.4;
      ctx.beginPath();
      ctx.moveTo(x - hx, y - hy);
      ctx.lineTo(x + hx, y + hy);
      ctx.stroke();
      ctx.strokeStyle = wanted ? '#ffa23a' : m.open.has(s.id) ? '#efe6cf' : '#8d897c';
      ctx.lineWidth = (wanted ? 3 : 2) * dpr;
      ctx.stroke();
      if (wanted) {
        ctx.strokeStyle = '#ffa23a';
        ctx.lineWidth = 1.5 * dpr;
        ctx.beginPath();
        ctx.arc(x, y, r * 1.9, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // the aeroplane
    ctx.save();
    ctx.translate(px(p.x), px(p.z));
    ctx.rotate(-p.yaw);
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
    // the wind: an arrow in the corner, pointing where the air is going
    if (m.wind.speed >= 1.4) {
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
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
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
