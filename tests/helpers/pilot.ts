/**
 * A scripted pilot, for the tests: takes off from one strip, climbs clear of
 * the ground between, flies an approach to another and stops on it. It flies
 * the same aeroplane through the same terrain, trees, surfaces and weather
 * as the game, by the same controls a player has.
 */
import { clamp, wrapAngle } from '../../src/core/math';
import { stepHold, trimOf, type HoldSpec, type Item } from '../../src/freight/cargo';
import { arrival, departure, groundAt } from '../../src/freight/field';
import { airAt, meanWind, type Sky } from '../../src/freight/weather';
import { GEAR, HERON, STOCK, parked, speeds, stepPlane, type PlaneEnv, type PlaneEvent, type PlaneInput, type PlaneState, type Tune } from '../../src/vehicle/plane';
import { treeTop } from '../../src/world/plants';
import { solidTop } from '../../src/world/solids';
import { buildings } from './built';
import { getHeightField } from '../../src/world/terrain';
import { STRIP_BY_ID, stripAt, stripYaw, type StripId } from '../../src/world/worldData';

const hf = getHeightField();
const height = (x: number, z: number): number => hf.sample(x, z);
/** What an aeroplane or a truck can run into: the trees, and every building in the country (within `pad`, as the game looks for a truck). */
export const trees = (pad = 0): { heightAt(x: number, z: number): number } => {
  buildings();
  const hf = getHeightField();
  return { heightAt: (x, z) => Math.max(treeTop(x, z), solidTop(x, z, hf.sample(x, z), pad)) };
};

export const CALM: Sky = { from: 250, speed: 0, gust: 0, haze: 0, rain: 0 };

export function worldEnv(sky: Sky, clock: () => number): PlaneEnv {
  return { height, obstacle: (x, z) => trees().heightAt(x, z), ground: (x, z) => groundAt(x, z, height), air: (x, y, z) => airAt(sky, clock(), x, y, z, height) };
}

export interface LegResult {
  plane: PlaneState;
  /** Where it ended: the strip under the wheels, if any. */
  at: StripId | null;
  events: PlaneEvent[];
  airTime: number;
  seconds: number;
  /** How far it rolled before the wheels left the ground, and after they came back (m). */
  takeoffRoll: number;
  landingRoll: number;
  touchdown: { vs: number; side: number } | null;
}

export interface LegOptions {
  sky?: Sky;
  tune?: Tune;
  hold?: HoldSpec;
  items?: Item[];
  /** Fly the approach at this multiple of the stall speed. */
  approach?: number;
  assist?: boolean;
}

const DT = 1 / 60;
/** The way down: a little steeper than airliners like, as bush strips need. */
const SLOPE = 0.1;

export function flyLeg(from: StripId, to: StripId, o: LegOptions = {}): LegResult {
  const sky = o.sky ?? CALM;
  const tune = o.tune ?? STOCK;
  const hold: HoldSpec = o.hold ?? { rows: 3, cols: 2, rated: 400, straps: 4 };
  const items = o.items ?? [];
  let t = 0;
  const env = worldEnv(sky, () => t);
  const A = STRIP_BY_ID[from];
  const B = STRIP_BY_ID[to];
  const dep = departure(A, meanWind(sky));
  let p = parked(dep.x, dep.z, dep.yaw, height(dep.x, dep.z));
  const events: PlaneEvent[] = [];
  const start = { x: p.x, z: p.z };
  let liftoffAt: { x: number; z: number } | null = null;
  let downAt: { x: number; z: number } | null = null;
  let touchdown: LegResult['touchdown'] = null;
  let airTime = 0;

  // the way in: land into the wind (or straight in, in light air), down a five-degree slope to a point just past the threshold
  const arr = arrival(B, meanWind(sky), start);
  const dir = arr.towardB ? 1 : -1;
  const dx = B.dx * dir;
  const dz = B.dz * dir;
  const rwyYaw = stripYaw(B, arr.towardB);
  const aimAlong = B.length / 2 - 22;
  const aim = { x: B.x - dx * aimAlong, z: B.z - dz * aimAlong, y: B.alt - B.slope * dir * aimAlong };
  // the gate: where the approach begins, as far out as the valley allows
  let out = 520;
  // and no further out than the ground under the slope lets it reach: a gate behind a hill is no gate
  const blocked = (o: number): boolean => {
    for (let k = 100; k <= o; k += 20) if (height(aim.x - dx * k, aim.z - dz * k) > aim.y + k * SLOPE + 5) return true;
    return false;
  };
  while (out > 200 && (Math.max(Math.abs(aim.x - dx * out), Math.abs(aim.z - dz * out)) > HERON.bounds - 80 || blocked(out))) out -= 20;
  const gate = { x: aim.x - dx * out, z: aim.z - dz * out };
  // coming at the gate from well off the runway's line, join that line further out first, as a pilot would
  const join = { x: gate.x - dx * 350, z: gate.z - dz * 350 };
  let joined = false;
  // high enough to clear everything between here and the gate
  let top = 0;
  for (let k = 0; k <= 40; k++) top = Math.max(top, height(start.x + ((gate.x - start.x) * k) / 40, start.z + ((gate.z - start.z) * k) / 40));
  const cruise = Math.min(HERON.ceiling - 20, Math.max(top + 70, aim.y + 60));

  let phase: 'roll' | 'climb' | 'cruise' | 'final' | 'stop' = 'roll';
  const steer = (want: number, gain = 2.2, max = 0.75): number => clamp(-wrapAngle(want - p.yaw) * gain, -max, max);
  /** Steer the path over the ground, not the nose: in a crosswind the two differ. */
  const track = (want: number): number => {
    const going = Math.hypot(p.vx, p.vz) > 3 ? Math.atan2(-p.vx, -p.vz) : p.yaw;
    return clamp(-wrapAngle(want - going) * 2.2, -0.75, 0.75);
  };
  const climbAt = (vy: number): number => clamp(Math.asin(clamp(vy / Math.max(8, p.speed), -0.9, 0.9)) / HERON.maxPitch, -1, 1);

  for (let i = 0; i < 60 * 600; i++) {
    const trim = trimOf(hold, items, t);
    const v = speeds(HERON, trim);
    let inp: PlaneInput = { roll: 0, pitch: 0, throttle: 1, throttleDelta: 0, assist: o.assist ?? false };
    const toAimX = p.x - aim.x;
    const toAimZ = p.z - aim.z;
    const short = -(toAimX * dx + toAimZ * dz);
    const cross = -toAimX * dz + toAimZ * dx;
    if (phase === 'roll') {
      inp = { ...inp, roll: steer(dep.yaw, 3, 1), pitch: p.speed > v.stall * 1.15 ? 0.5 : 0 };
      if (!p.onGround) phase = 'climb';
    } else if (phase === 'climb' || phase === 'cruise') {
      const dGate = Math.hypot(gate.x - p.x, gate.z - p.z);
      // climb straight ahead until clear, then turn for the gate; come down to gate height as it nears
      const gateY = aim.y + out * SLOPE + GEAR;
      const wantY = phase === 'climb' ? cruise : Math.max(gateY, Math.min(cruise, gateY + (dGate - 250) * 0.12));
      if (!joined && phase === 'cruise') {
        const across = Math.abs(wrapAngle(Math.atan2(-(gate.x - p.x), -(gate.z - p.z)) - rwyYaw));
        joined = across < 0.7 || Math.hypot(join.x - p.x, join.z - p.z) < 180;
      }
      const to = joined || phase === 'climb' ? gate : join;
      const bearing = Math.atan2(-(to.x - p.x), -(to.z - p.z));
      const slow = p.speed < v.stall * 1.3;
      const vy = clamp((wantY - p.y) * 0.5, -4, slow ? 0.5 : 4);
      // slow down before the gate, not on the way down from it
      const near = phase === 'cruise' && dGate < 800;
      const throttle = near ? clamp(0.35 + (v.stall * 1.45 - p.speed) * 0.3, 0, 1) : wantY < p.y - 10 ? 0.25 : 1;
      inp = { ...inp, roll: p.agl > 25 ? track(bearing) : 0, pitch: climbAt(vy), throttle };
      if (phase === 'climb' && p.agl > 40) phase = 'cruise';
      if (phase === 'cruise' && dGate < 150) phase = 'final';
    } else if (phase === 'final') {
      const h = p.y - GEAR - aim.y;
      const want = Math.max(0, short) * SLOPE;
      // the slope is over the ground: into a headwind that is a gentler sink, and power makes up what is lost below it
      let vy = clamp(-Math.hypot(p.vx, p.vz) * SLOPE - (h - want) * 0.6, p.agl < 25 ? -3 : -4.5, 2);
      let throttle = clamp(0.3 + (v.stall * (o.approach ?? 1.3) - p.speed) * 0.4 + Math.max(0, want - h) * 0.1, 0, 1);
      if (short < 26 && p.agl < 2.4 + Math.max(0, -p.vy - 2) * 2) {
        // the flare: lever back, and hold it just off until it settles
        vy = -0.4;
        throttle = 0;
      }
      const wantYaw = rwyYaw + clamp(cross * 0.012, -0.9, 0.9);
      inp = { ...inp, roll: track(wantYaw), pitch: climbAt(vy), throttle };
    }
    if ((phase === 'final' && p.onGround) || phase === 'stop') {
      phase = 'stop';
      inp = { ...inp, roll: clamp(-wrapAngle(rwyYaw - p.yaw) * 3 + cross * 0.05, -1, 1), pitch: 0, throttle: 0 };
    }

    p = stepPlane(p, inp, DT, env, HERON, tune, trim);
    stepHold(hold, items, { aLong: p.aLong, jolt: p.jolt, shake: p.shake, roll: p.roll }, DT);
    t += DT;
    if (!p.onGround) airTime += DT;
    if (p.event) {
      events.push(p.event);
      if (p.event.type === 'liftoff' && !liftoffAt) liftoffAt = { x: p.x, z: p.z };
      if (p.event.type === 'touchdown' && phase !== 'roll') {
        downAt ??= { x: p.x, z: p.z };
        touchdown ??= { vs: p.event.vs, side: p.event.side };
      }
    }
    if (p.crashed) break;
    if (phase === 'stop' && p.onGround && p.gs === 0) break;
  }
  const s = stripAt(p.x, p.z, 3);
  return {
    plane: p,
    at: s ? s.id : null,
    events,
    airTime,
    seconds: t,
    takeoffRoll: liftoffAt ? Math.hypot(liftoffAt.x - start.x, liftoffAt.z - start.z) : Infinity,
    landingRoll: downAt ? Math.hypot(p.x - downAt.x, p.z - downAt.z) : Infinity,
    touchdown,
  };
}
