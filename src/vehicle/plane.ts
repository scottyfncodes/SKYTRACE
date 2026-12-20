/**
 * The bush plane: an arcade aeroplane that carries weight and meets the
 * ground. The stick banks and points the nose, the lever is the throttle (and
 * at the bottom, on the ground, the brakes).
 *
 * What the load changes: a heavier aeroplane stalls faster, accelerates and
 * climbs slower, turns wider and needs more strip at both ends. A tail-heavy
 * one is twitchy in pitch and leaves the ground before it is ready to fly; a
 * nose-heavy one will not lift its nose; one loaded to a side leans that way.
 *
 * What the ground does: it has a surface (rolling drag, braking, roughness)
 * and a slope, and you arrive on it at some rate of descent. Arrive too hard,
 * nose first, on a wing, in the trees or in the water and it is a wreck.
 *
 * Pure, deterministic, frame-rate independent.
 */
import { clamp, damp, lerp, wrapAngle } from '../core/math';

export const G = 9.8;
/** The aeroplane's reference point sits this far above its wheels (m). */
export const GEAR = 1.15;
/** Lever below this on the ground: brakes on. */
export const BRAKE_AT = 0.06;
/** Lever below this on the ground: it will not leave it. */
export const LIFT_POWER = 0.3;

export interface PlaneSpec {
  name: string;
  emptyMass: number;
  /** Stall speed empty (m/s). */
  stall: number;
  /** Static thrust as an acceleration of the empty aeroplane (m/s²), falling to nothing at `vT`. */
  thrust: number;
  vT: number;
  /** Drag: parasite (per speed²) and induced (per load², over speed²); and with the lever back, the flaps and the windmilling prop. */
  kp: number;
  ki: number;
  idleDrag: number;
  maxRoll: number;
  maxPitch: number;
  rollRate: number;
  pitchRate: number;
  turnGain: number;
  /** Ground steering (rad/s at full lock). */
  steer: number;
  /** Arriving harder than this breaks it (m/s, straight into the ground). */
  crashVs: number;
  ceiling: number;
  bounds: number;
}

export const HERON: PlaneSpec = { name: 'Heron', emptyMass: 700, stall: 14, thrust: 3.4, vT: 120, kp: 0.00078, ki: 110, idleDrag: 1.05, maxRoll: 1.0, maxPitch: 0.5, rollRate: 2.6, pitchRate: 1.7, turnGain: 1.05, steer: 0.95, crashVs: 6.5, ceiling: 760, bounds: 3900 };

/** What the workshop has done to it (1: as built). */
export interface Tune {
  thrust: number;
  /** Rolling drag and roughness of soft and rough ground (lower is better). */
  soft: number;
  /** How hard an arrival the undercarriage takes. */
  gear: number;
}
export const STOCK: Tune = { thrust: 1, soft: 1, gear: 1 };

/** What is in the hold: its weight (kg) and where it sits (-1 nose .. +1 tail, -1 left .. +1 right). */
export interface Load {
  mass: number;
  long: number;
  lat: number;
}
export const EMPTY: Load = { mass: 0, long: 0, lat: 0 };

export interface Ground {
  /** Rolling drag (a fraction of g). */
  roll: number;
  /** Braking (m/s²). */
  brake: number;
  /** 0 smooth .. 1 it shakes the aeroplane apart. */
  rough: number;
  water: boolean;
}

export interface PlaneEnv {
  height(x: number, z: number): number;
  /** How tall what stands here is (trees), 0 on open ground. */
  obstacle(x: number, z: number): number;
  ground(x: number, z: number): Ground;
  /** The moving air here (m/s; y up). */
  air(x: number, y: number, z: number): { x: number; y: number; z: number };
}

export interface PlaneInput {
  /** -1..1, positive banks (or steers) right. */
  roll: number;
  /** -1..1, positive lifts the nose. */
  pitch: number;
  /** The lever, when it is held (0..1); otherwise the keys nudge it. */
  throttle?: number;
  throttleDelta: number;
  /** Landing assist: stops the last few metres being flown into the ground. */
  assist: boolean;
}

export type CrashWhy = 'hard' | 'nose' | 'wing' | 'trees' | 'building' | 'water' | 'slope';
export type PlaneEvent = { type: 'liftoff' } | { type: 'touchdown'; vs: number; side: number; speed: number } | { type: 'bounce'; vs: number } | { type: 'crash'; why: CrashWhy };

export interface PlaneState {
  x: number;
  y: number;
  z: number;
  /** yaw 0 faces north (-z); forward is (-sin yaw, -cos yaw). */
  yaw: number;
  pitch: number;
  roll: number;
  /** Airspeed (m/s). */
  speed: number;
  throttle: number;
  onGround: boolean;
  /** Speed over the ground along the nose, while rolling (m/s). */
  gs: number;
  /** Wheels above the ground (m). */
  agl: number;
  /** Velocity over the ground (m/s). */
  vx: number;
  vy: number;
  vz: number;
  /** Sinking through the air for want of lift (m/s). */
  sink: number;
  /** 0 flying .. 1 fully stalled. */
  stall: number;
  /** What the cargo feels along the floor: positive throws it aft (m/s²). */
  aLong: number;
  /** A knock this step (g), and the continuous shaking (g). */
  jolt: number;
  shake: number;
  event: PlaneEvent | null;
  crashed: CrashWhy | null;
  boundaryWarning: boolean;
  /** Vertical air last step, to feel it change. */
  airY: number;
  /** Bounces since the wheels last left the ground for good. */
  bounces: number;
}

export function parked(x: number, z: number, yaw: number, ground: number): PlaneState {
  return { x, y: ground + GEAR, z, yaw, pitch: 0.15, roll: 0, speed: 0, throttle: 0, onGround: true, gs: 0, agl: 0, vx: 0, vy: 0, vz: 0, sink: 0, stall: 0, aLong: 0, jolt: 0, shake: 0, event: null, crashed: null, boundaryWarning: false, airY: 0, bounces: 0 };
}

/** Ease toward a target: fast when far, gentle as it arrives, never faster than `maxRate` per second. */
export function easeTo(cur: number, target: number, k: number, maxRate: number, dt: number): number {
  const d = (target - cur) * (1 - Math.exp(-k * dt));
  const m = maxRate * dt;
  return cur + (d > m ? m : d < -m ? -m : d);
}

/** How many empty aeroplanes this one weighs. */
export const massRatio = (spec: PlaneSpec, load: Load): number => (spec.emptyMass + load.mass) / spec.emptyMass;

/** Side-to-side imbalance up to this is trimmed out and not felt (the load sheet calls it balanced). */
export const LAT_TRIM = 0.3;
/** How far a lopsided load leans the aeroplane, hands off (rad, positive right). */
export const leanOf = (load: Load): number => Math.sign(load.lat) * Math.max(0, Math.abs(load.lat) - LAT_TRIM) * 0.32;

/** The speeds that matter with this load (m/s): where it stops flying, and where it will leave the ground. */
export function speeds(spec: PlaneSpec, load: Load): { stall: number; rotate: number } {
  const tail = Math.max(0, load.long);
  const nose = Math.max(0, -load.long);
  const stall = spec.stall * Math.sqrt(massRatio(spec, load)) * (1 + 0.07 * tail);
  return { stall, rotate: stall * (1.06 + 0.22 * nose - 0.12 * tail) };
}

export function stepPlane(p: PlaneState, inp: PlaneInput, dt: number, env: PlaneEnv, spec: PlaneSpec = HERON, tune: Tune = STOCK, load: Load = EMPTY): PlaneState {
  const s: PlaneState = { ...p, event: null, jolt: 0, shake: 0 };
  if (s.crashed) return s;
  dt = clamp(dt, 0, 0.05);
  if (dt === 0) return s;
  s.throttle = inp.throttle !== undefined ? clamp(inp.throttle, 0, 1) : clamp(s.throttle + inp.throttleDelta * 0.7 * dt, 0, 1);
  const air = env.air(s.x, s.y, s.z);
  if (s.onGround) roll(s, inp, dt, env, spec, tune, load, air);
  else fly(s, inp, dt, env, spec, tune, load, air);
  s.airY = air.y;
  return s;
}

function crash(s: PlaneState, why: CrashWhy): void {
  s.crashed = why;
  s.event = { type: 'crash', why };
  s.jolt = 6;
  s.gs = 0;
  s.vx = s.vy = s.vz = 0;
}

type Air = { x: number; y: number; z: number };

function fly(s: PlaneState, inp: PlaneInput, dt: number, env: PlaneEnv, spec: PlaneSpec, tune: Tune, load: Load, air: Air): void {
  const mu = massRatio(spec, load);
  const tail = Math.max(0, load.long);
  const nose = Math.max(0, -load.long);
  const vs1 = speeds(spec, load).stall;
  // a banked wing has to work harder
  const vs = vs1 * (1 + 0.2 * Math.sin(s.roll) ** 2);
  // the controls go soft as it slows
  const q = clamp(s.speed / (1.25 * vs1), 0.4, 1);

  // bank: eased, self-levelling; a load off to one side leans it that way
  const rollCmd = clamp(inp.roll, -1, 1);
  const targetRoll = clamp(rollCmd * spec.maxRoll + leanOf(load) * (1 - 0.5 * Math.abs(rollCmd)), -1.15, 1.15);
  s.roll = easeTo(s.roll, targetRoll, 5.5 * q, spec.rollRate / Math.sqrt(mu), dt);

  // nose: tail-heavy is quick and wants to rear up when slow; nose-heavy will not come up
  const depth = clamp((vs - s.speed) / (0.22 * vs), 0, 1);
  s.stall = clamp((1.1 * vs - s.speed) / (0.1 * vs), 0, 1);
  const pc = clamp(inp.pitch, -1, 1);
  let targetPitch = pc > 0 ? pc * spec.maxPitch * (1 - 0.45 * nose) : pc * spec.maxPitch;
  targetPitch += tail * 0.16 * (1.5 - q) - nose * 0.07;
  // stalled: the nose falls through (a tail-heavy aeroplane hangs on flat, and sinks instead)
  targetPitch = lerp(targetPitch, Math.min(targetPitch, -0.18), depth * (1 - 0.7 * Math.min(1, tail)));
  // landing assist: the last few metres are never flown straight into the ground
  if (inp.assist && s.agl < 7 && s.throttle < 0.35) targetPitch = Math.max(targetPitch, -(0.06 + s.agl * 0.045));
  s.pitch = easeTo(s.pitch, targetPitch, 5 * (1 + 0.9 * tail), spec.pitchRate * (1 + 0.8 * tail), dt);

  // banking turns it; a heavy aeroplane comes round slower
  const fast = clamp((s.speed - vs1) / 40, 0, 1);
  s.yaw = wrapAngle(s.yaw - ((Math.sin(s.roll) * spec.turnGain * (1.15 - 0.3 * fast)) / Math.pow(mu, 0.3)) * dt);

  // energy: thrust against drag, and the hill the nose is pointed up
  const thr = spec.thrust * tune.thrust * s.throttle * (1 - s.speed / spec.vT) - spec.idleDrag * (1 - s.throttle);
  const drag = spec.kp * s.speed * s.speed + (spec.ki * mu * mu * (1 + 1.4 * Math.sin(s.roll) ** 2)) / Math.max(s.speed, 9) ** 2;
  s.aLong = (thr - drag) / mu;
  s.speed = Math.max(4, s.speed + (s.aLong - G * Math.sin(s.pitch)) * dt);

  // not enough air over the wing: it sinks (the ground cushions the last of it)
  const lf = Math.min(1, (s.speed / vs) ** 2);
  const cushion = s.agl < 6 ? 0.45 + (0.55 * Math.max(0, s.agl)) / 6 : 1;
  s.sink = damp(s.sink, (1 - lf) * 15 * (1 + 0.5 * tail) * cushion, 3.5, dt);

  const cp = Math.cos(s.pitch);
  const fx = -Math.sin(s.yaw);
  const fz = -Math.cos(s.yaw);
  s.vx = fx * cp * s.speed + air.x;
  s.vy = Math.sin(s.pitch) * s.speed - s.sink + air.y;
  s.vz = fz * cp * s.speed + air.z;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.z += s.vz * dt;
  s.shake = Math.min(2, Math.abs(air.y - s.airY) / dt / G);
  if (s.y > spec.ceiling) {
    s.y = spec.ceiling;
    if (s.pitch > 0) s.pitch = 0;
  }
  keepInBounds(s, dt, spec);

  const ground = env.height(s.x, s.z);
  s.agl = s.y - GEAR - ground;
  const top = env.obstacle(s.x, s.z);
  if (top > 0 && s.agl < top) return crash(s, 'trees');
  if (s.agl > 0) {
    if (s.agl > 3) s.bounces = 0;
    return;
  }

  // the ground
  if (env.ground(s.x, s.z).water) return crash(s, 'water');
  const e = 3;
  const gx = (env.height(s.x + e, s.z) - env.height(s.x - e, s.z)) / (2 * e);
  const gz = (env.height(s.x, s.z + e) - env.height(s.x, s.z - e)) / (2 * e);
  const nl = Math.hypot(gx, 1, gz);
  // how fast it is closing with the ground, square on
  const vn = (s.vx * gx - s.vy + s.vz * gz) / nl;
  const side = s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw);
  const along = s.vx * fx + s.vz * fz;
  if (vn > spec.crashVs * tune.gear) return crash(s, 'hard');
  if (s.pitch < -0.22) return crash(s, 'nose');
  if (Math.abs(s.roll) > 0.62) return crash(s, 'wing');
  s.y = ground + GEAR;
  s.agl = 0;
  s.jolt = Math.max(0, vn) / 2.4 / tune.gear + Math.abs(side) * 0.1;
  if (vn > 2.6 * tune.gear && s.bounces < 3) {
    // too hard to stay down: it skips
    s.bounces++;
    s.sink = -vn * 0.4;
    s.pitch = Math.max(s.pitch, 0.05);
    s.y += 0.05;
    s.agl = 0.05;
    s.speed *= 0.96;
    s.event = { type: 'bounce', vs: vn };
    return;
  }
  s.onGround = true;
  s.gs = Math.max(0, along);
  s.sink = 0;
  s.stall = 0;
  s.event = { type: 'touchdown', vs: Math.max(0, vn), side: Math.abs(side), speed: s.gs };
}

function roll(s: PlaneState, inp: PlaneInput, dt: number, env: PlaneEnv, spec: PlaneSpec, tune: Tune, load: Load, air: Air): void {
  const g = env.ground(s.x, s.z);
  if (g.water) return crash(s, 'water');
  const mu = massRatio(spec, load);
  const v = speeds(spec, load);
  const fx = -Math.sin(s.yaw);
  const fz = -Math.cos(s.yaw);
  const sl = (env.height(s.x + fx * 3, s.z + fz * 3) - env.height(s.x - fx * 3, s.z - fz * 3)) / 6;
  // the wind down the nose is airspeed for free
  const ias = Math.max(0, s.gs - (air.x * fx + air.z * fz));
  const thr = spec.thrust * tune.thrust * s.throttle * (1 - ias / spec.vT);
  const push = (thr - spec.kp * ias * ias) / mu - G * sl;
  const hard = g.rough > 0 || g.roll > 0.03;
  const resist = g.roll * (hard ? tune.soft : 1) * G + (s.throttle < BRAKE_AT ? g.brake / Math.sqrt(mu) : 0);
  const before = s.gs;
  if (s.gs === 0 && Math.abs(push) <= resist) s.gs = 0;
  else {
    const free = s.gs + push * dt;
    const dir = free !== 0 ? Math.sign(free) : Math.sign(push);
    const held = free - dir * resist * dt;
    s.gs = Math.sign(held) === dir ? Math.max(-3, held) : 0;
  }
  // what the cargo feels along the floor: the change of speed, and the slope it sits on
  s.aLong = (s.gs - before) / dt + G * sl;

  const way = clamp(Math.abs(s.gs) / 5, 0, 1) * (1 - 0.55 * clamp(s.gs / 28, 0, 1));
  s.yaw = wrapAngle(s.yaw - clamp(inp.roll, -1, 1) * spec.steer * way * dt);
  s.x += fx * s.gs * dt;
  s.z += fz * s.gs * dt;
  const ground = env.height(s.x, s.z);
  s.y = ground + GEAR;
  s.agl = 0;
  s.vx = fx * s.gs;
  s.vz = fz * s.gs;
  s.vy = sl * s.gs;
  s.speed = ias;
  s.sink = 0;
  s.stall = 0;
  // a taildragger: it sits back on its tail until the air lifts it
  s.pitch = damp(s.pitch, Math.atan(sl) + lerp(0.15, 0.02, clamp(ias / (0.8 * v.stall), 0, 1)), 6, dt);
  s.roll = damp(s.roll, 0, 8, dt);
  s.shake = g.rough * tune.soft * clamp(Math.abs(s.gs) / 12, 0, 1.6);
  s.boundaryWarning = false;

  if (env.obstacle(s.x, s.z) > 0) {
    if (Math.abs(s.gs) > 4) return crash(s, 'trees');
    s.gs = 0;
  }
  if (sl > 0.5 && s.gs > 8) return crash(s, 'slope');

  // away: pulled off once it will fly, or it flies itself off a little later. Only under power:
  // with the lever back the weight is on the wheels and it stays down.
  if (s.throttle >= LIFT_POWER && ((ias >= v.rotate && inp.pitch > 0.12) || ias >= v.stall * 1.28)) {
    s.onGround = false;
    s.speed = ias;
    s.pitch = Math.max(s.pitch, 0.08);
    s.y += 0.05;
    s.agl = 0.05;
    s.bounces = 0;
    s.event = { type: 'liftoff' };
  }
}

/** The edge of the map: it is turned back toward the middle. */
function keepInBounds(s: PlaneState, dt: number, spec: PlaneSpec): void {
  const far = Math.max(Math.abs(s.x), Math.abs(s.z));
  s.boundaryWarning = far > spec.bounds - 120;
  if (far <= spec.bounds) return;
  const r = Math.hypot(s.x, s.z);
  const want = Math.atan2(s.x / r, s.z / r);
  s.yaw = wrapAngle(s.yaw + wrapAngle(want - s.yaw) * clamp(2.5 * dt, 0, 1));
  const k = spec.bounds / far;
  s.x *= k;
  s.z *= k;
}

// ---------------------------------------------------------------- planning

const STILL: PlaneEnv['air'] = () => ({ x: 0, y: 0, z: 0 });

/**
 * How much strip it takes to get off with this load (m): opened up from a
 * standstill and pulled off as soon as it will fly. `headwind` in m/s (a
 * tailwind is negative), `slope` the rise per metre in the direction of the
 * run. Infinity: it will not leave the ground in 600 m.
 */
export function takeoffRun(spec: PlaneSpec, tune: Tune, load: Load, ground: Ground, headwind = 0, slope = 0): number {
  const env: PlaneEnv = { height: (_x, z) => -z * slope, obstacle: () => 0, ground: () => ground, air: () => ({ x: 0, y: 0, z: headwind }) };
  let s = parked(0, 0, 0, 0);
  for (let i = 0; i < 2400; i++) {
    s = stepPlane(s, { roll: 0, pitch: 1, throttle: 1, throttleDelta: 0, assist: false }, 1 / 60, env, spec, tune, load);
    if (!s.onGround) return -s.z;
    if (-s.z > 600) break;
  }
  return Infinity;
}

/** How much strip it takes to stop (m): put down at a sensible approach speed, brakes on. */
export function landingRun(spec: PlaneSpec, tune: Tune, load: Load, ground: Ground, headwind = 0, slope = 0): number {
  const env: PlaneEnv = { height: (_x, z) => -z * slope, obstacle: () => 0, ground: () => ground, air: headwind === 0 ? STILL : () => ({ x: 0, y: 0, z: headwind }) };
  let s = parked(0, 0, 0, 0);
  s.gs = Math.max(2, speeds(spec, load).stall * 1.15 - headwind);
  for (let i = 0; i < 3600; i++) {
    s = stepPlane(s, { roll: 0, pitch: 0, throttle: 0, throttleDelta: 0, assist: false }, 1 / 60, env, spec, tune, load);
    if (s.gs <= 0) return -s.z;
    if (-s.z > 900) break;
  }
  return Infinity;
}
