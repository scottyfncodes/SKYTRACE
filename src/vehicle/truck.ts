/**
 * The flatbed: six wheels, the rear four driven, an open bed behind the cab.
 * Pure and deterministic.
 *
 * Yaw 0 faces north (-z), like everything else here; turning right makes it
 * smaller. The truck is a mass with a velocity over the ground, and tyres
 * that push on it as hard as the surface lets them:
 *
 *  - Along: the engine has so much power, so it pulls hard when slow and
 *    less as it speeds up; the driven wheels spin if they are asked for more
 *    than they grip. The brakes are only so strong, so a full bed takes
 *    longer to stop. A hill adds to all of it, and nothing holds it on one
 *    but the brakes.
 *  - Across: the tyres keep it going where it points, up to their grip.
 *    Past that it slides wide. On a sealed road a loaded truck reaches the
 *    point where it tips before the tyres let go; on gravel and mud they let
 *    go first.
 *  - The load sits high. The more of it, and the further to one side, the
 *    less side force it takes to lift the inside wheels. Held there, it
 *    goes over.
 *
 * What the bed feels (`aLong`, `aLat`, `jolt`, `shake`) is handed to the
 * cargo model, which knows nothing about trucks.
 */
import { approach, clamp, damp } from '../core/math';

export const G = 9.8;

export interface TruckSpec {
  name: string;
  emptyMass: number;
  /** What the bed is built to carry (kg). */
  rated: number;
  /** Engine power (W), and the most pull it can put down in bottom gear (N). */
  power: number;
  pull: number;
  /** The most the brakes can do (N). */
  brake: number;
  /** Air drag (N per (m/s)²). */
  drag: number;
  wheelbase: number;
  track: number;
  /** Full lock (rad), and the side force full stick asks for at speed (m/s²). */
  lock: number;
  steerG: number;
  /** Height of the weight: the truck empty, and the load on the bed (m; effective, with the lean of the springs in it). */
  cgEmpty: number;
  cgLoad: number;
  /** Fastest it will go backwards (m/s). */
  reverse: number;
  /** Coming down harder than this breaks it (m/s). */
  crashVs: number;
  /** Into the trees faster than this is a wreck (m/s). */
  crashV: number;
  bounds: number;
}

export const FLATBED: TruckSpec = { name: 'Flatbed', emptyMass: 3200, rated: 2400, power: 90000, pull: 24000, brake: 27000, drag: 4.6, wheelbase: 4.4, track: 2.2, lock: 0.62, steerG: 7.5, cgEmpty: 1.12, cgLoad: 3.0, reverse: 6, crashVs: 9, crashV: 9, bounds: 3950 };

/** What the workshop has done to it. */
export interface TruckTune {
  /** Engine power multiplier. */
  power: number;
  /** Grip multiplier on anything that is not sealed. */
  grip: number;
  /** Brake multiplier. */
  brake: number;
}
export const STOCK: TruckTune = { power: 1, grip: 1, brake: 1 };

/** The weight on the bed and where it sits (the cargo model's trim). */
export interface Load {
  mass: number;
  /** -1 all against the headboard .. +1 all at the tail, as a share of the rated load. */
  long: number;
  /** -1 all to the left .. +1 all to the right. */
  lat: number;
}
export const EMPTY: Load = { mass: 0, long: 0, lat: 0 };

/** What is under a point. */
export interface Footing {
  h: number;
  /** Grip: the share of its weight a tyre can push with. */
  mu: number;
  /** Rolling resistance, as a share of weight; `sink` more of it for each empty truck's worth of weight (mud). */
  roll: number;
  sink: number;
  /** 0 smooth .. 1 open country: how hard it shakes the bed. */
  rough: number;
  /** Not sealed: tyres bought for it help here. */
  loose: boolean;
  /** Too deep to drive through. */
  water: boolean;
}

export interface TruckEnv {
  ground(x: number, z: number): Footing;
  /** Height of whatever stands at this point (trees), 0 for nothing. */
  obstacle(x: number, z: number): number;
  /** On a bridge: the point back inside the rails, if this one is beyond them. */
  rail(x: number, z: number, clear: number): { x: number; z: number } | null;
}

export interface TruckInput {
  /** -1 full left .. 1 full right. */
  steer: number;
  /** 0..1 each. */
  throttle: number;
  brake: number;
  reverse: boolean;
}

export type WreckWhy = 'rolled' | 'water' | 'trees' | 'building' | 'fell';
export type TruckEvent = { type: 'wreck'; why: WreckWhy } | { type: 'land'; vs: number } | { type: 'scrape' } | { type: 'bump'; speed: number };

export interface TruckState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Nose up positive; right side down positive (rad). */
  pitch: number;
  roll: number;
  /** Over the ground (m/s). */
  vx: number;
  vy: number;
  vz: number;
  /** Along the way it points (m/s, backwards negative), and how fast it is going sideways (right positive). */
  speed: number;
  slide: number;
  /** The front wheels (rad, right positive). */
  steer: number;
  throttle: number;
  brake: number;
  onGround: boolean;
  /** What the bed feels: `aLong` positive throws the load aft, `aLat` positive throws it to the right (m/s²). */
  aLong: number;
  aLat: number;
  /** A single knock this step (g), and continuous shaking (g). */
  jolt: number;
  shake: number;
  /** Rise per metre the way it is going. */
  grade: number;
  /** 0..1: the driven wheels are spinning; the tyres are sliding. */
  spin: number;
  skid: number;
  /** Side force as a share of what tips it (1: the inside wheels are lifting). */
  lean: number;
  /** 0 on all six .. 1 over, and which way (-1 left, 1 right). */
  tip: number;
  tipSide: number;
  /** Metres rolled. */
  odo: number;
  wrecked: WreckWhy | null;
  event: TruckEvent | null;
}

export function parkedTruck(x: number, z: number, yaw: number, ground: number): TruckState {
  return { x, y: ground, z, yaw, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, speed: 0, slide: 0, steer: 0, throttle: 0, brake: 1, onGround: true, aLong: 0, aLat: 0, jolt: 0, shake: 0, grade: 0, spin: 0, skid: 0, lean: 0, tip: 0, tipSide: 0, odo: 0, wrecked: null, event: null };
}

/** Height of the weight with this load aboard (m). */
export const cgHeight = (spec: TruckSpec, load: Load): number => (spec.emptyMass * spec.cgEmpty + load.mass * spec.cgLoad) / (spec.emptyMass + load.mass);

/** Side force that lifts the wheels on one side (m/s²): `side` 1 for going over to the right. */
export function tipForce(spec: TruckSpec, load: Load, side = 1): number {
  // weight to one side moves the balance point toward that side's wheels
  const off = (load.lat * spec.rated * 0.55) / (spec.emptyMass + load.mass);
  return (G * Math.max(0.2, spec.track / 2 - side * off)) / cgHeight(spec, load);
}

/** The fastest it can take a bend of this radius before it tips or slides, whichever comes first (m/s). */
export function bendSpeed(spec: TruckSpec, load: Load, mu: number, radius: number): number {
  return Math.sqrt(Math.min(tipForce(spec, load, load.lat >= 0 ? 1 : -1), mu * G) * radius);
}

/** Metres to stop from a speed on a grade (rise per metre the way it is going; negative downhill). Infinity: the brakes cannot hold it. */
export function stoppingDistance(spec: TruckSpec, tune: TruckTune, load: Load, foot: Pick<Footing, 'mu' | 'roll' | 'sink'>, v: number, grade = 0): number {
  const m = spec.emptyMass + load.mass;
  // the brakes as far as the tyres grip, what the ground itself drags, and the hill for or against
  const a = Math.min((spec.brake * tune.brake) / m, foot.mu * G) + G * (foot.roll + (foot.sink * m) / spec.emptyMass) + G * grade;
  return a <= 0.05 ? Infinity : (v * v) / (2 * a);
}

/** What stops it holding a climb: the tyres spinning, or more weight than the engine pulls. */
export type Stall = 'grip' | 'pull';

/** Flat out up a grade: the speed it settles at (m/s; 0: it will not hold the climb), and if not, what gives out. */
export function climb(spec: TruckSpec, tune: TruckTune, load: Load, foot: Pick<Footing, 'mu' | 'roll' | 'sink'>, grade: number): { speed: number; stall: Stall | null } {
  const m = spec.emptyMass + load.mass;
  const need = m * G * (grade + foot.roll + (foot.sink * m) / spec.emptyMass);
  const grip = foot.mu * m * G * rearShare(spec, load, Math.atan(grade));
  if (need >= spec.pull) return { speed: 0, stall: 'pull' };
  if (need >= grip) return { speed: 0, stall: 'grip' };
  // power against the hill and the air: solve P = (need + drag v²) v by stepping up
  let v = 0;
  for (let i = 0; i < 80; i++) {
    const next = v + 0.5;
    if ((need + spec.drag * next * next) * next > spec.power * tune.power) break;
    v = next;
  }
  return { speed: v, stall: null };
}
export const climbSpeed = (spec: TruckSpec, tune: TruckTune, load: Load, foot: Pick<Footing, 'mu' | 'roll' | 'sink'>, grade: number): number => climb(spec, tune, load, foot, grade).speed;

/** Share of the weight on the driven axles: more with a load, more with it aft, more going uphill. */
export function rearShare(spec: TruckSpec, load: Load, pitch: number): number {
  return clamp(0.55 + 0.17 * (load.mass / spec.rated) + 0.1 * load.long + 0.3 * Math.sin(pitch), 0.35, 0.9);
}

/** One step. Returns a new state. */
export function stepTruck(s: TruckState, inp: TruckInput, dt: number, env: TruckEnv, spec: TruckSpec = FLATBED, tune: TruckTune = STOCK, load: Load = EMPTY): TruckState {
  if (s.wrecked) return s.event ? { ...s, event: null } : s;
  dt = clamp(dt, 0.001, 0.05);
  const n: TruckState = { ...s, event: null, jolt: 0 };
  const m = spec.emptyMass + load.mass;
  const fx = -Math.sin(s.yaw);
  const fz = -Math.cos(s.yaw);
  const rx = Math.cos(s.yaw);
  const rz = -Math.sin(s.yaw);
  const halfL = spec.wheelbase / 2;
  const halfT = spec.track / 2;

  // the lie of the ground under the axles
  const here = env.ground(s.x, s.z);
  const hF = env.ground(s.x + fx * halfL, s.z + fz * halfL).h;
  const hB = env.ground(s.x - fx * halfL, s.z - fz * halfL).h;
  const hR = env.ground(s.x + rx * halfT, s.z + rz * halfT).h;
  const hL = env.ground(s.x - rx * halfT, s.z - rz * halfT).h;
  const gPitch = Math.atan2(hF - hB, spec.wheelbase);
  const gRoll = Math.atan2(hL - hR, spec.track);

  n.throttle = clamp(inp.throttle, 0, 1);
  n.brake = clamp(inp.brake, 0, 1);

  if (!s.onGround) {
    // in the air: nothing to push against
    n.vy = s.vy - G * dt;
    n.x = s.x + s.vx * dt;
    n.z = s.z + s.vz * dt;
    n.y = s.y + n.vy * dt;
    n.pitch = damp(s.pitch, -0.12, 1.5, dt);
    n.aLong = n.aLat = 0;
    n.shake = 0;
    n.spin = n.skid = 0;
    const g2 = env.ground(n.x, n.z);
    if (n.y <= g2.h) {
      const vs = -n.vy;
      n.y = g2.h;
      n.vy = 0;
      n.onGround = true;
      n.jolt = vs / 3;
      n.event = { type: 'land', vs };
      if (g2.water) return wreck(n, 'water');
      if (vs > spec.crashVs) return wreck(n, 'fell');
    }
    return n;
  }

  let vf = s.vx * fx + s.vz * fz;
  let vr = s.vx * rx + s.vz * rz;
  const mu = here.mu * (here.loose ? tune.grip : 1);
  const press = G * Math.cos(gPitch) * Math.cos(gRoll);
  const grip = mu * press;
  const rear = rearShare(spec, load, gPitch);

  // ---- along: engine, brakes, the hill, and what it costs to roll
  const reversing = inp.reverse && vf < 1;
  let drive = (Math.min(spec.pull, (spec.power * tune.power) / Math.max(Math.abs(vf), 0.5)) * n.throttle) / m;
  if (reversing) drive = vf > -spec.reverse ? -Math.min(drive, 2.2) : 0;
  const tractionMax = grip * rear;
  n.spin = 0;
  if (Math.abs(drive) > tractionMax) {
    n.spin = clamp((Math.abs(drive) - tractionMax) / tractionMax, 0, 1);
    // a spinning wheel grips a little less than one that is just holding
    drive = Math.sign(drive) * tractionMax * (1 - 0.12 * n.spin);
  }
  let brake = (n.brake * spec.brake * tune.brake) / m;
  let locked = 0;
  if (brake > grip) {
    locked = clamp((brake - grip) / grip, 0, 1);
    brake = grip * (1 - 0.1 * locked);
  }
  const engine = n.throttle < 0.05 ? (0.55 * spec.emptyMass) / m : 0;
  const rolling = (here.roll + (here.sink * m) / spec.emptyMass) * press + (spec.drag * vf * vf) / m;
  const hill = -G * Math.sin(gPitch);
  const resist = brake + engine + rolling;
  const before = vf;
  vf += (drive + hill) * dt;
  // friction only ever slows it: at rest it holds whatever it can
  vf = Math.abs(vf) <= resist * dt ? 0 : vf - Math.sign(vf) * resist * dt;
  const tyreLong = Math.abs((vf - before) / dt - hill);

  // ---- across: the tyres hold it to where it points, as far as they grip
  const sideHill = G * Math.sin(gRoll);
  const latMax = Math.sqrt(Math.max(grip * grip - Math.min(tyreLong, grip) ** 2, (0.3 * grip) ** 2));
  const want = -vr / Math.max(dt, 0.1) - sideHill;
  const tyreLat = clamp(want, -latMax, latMax);
  vr += (tyreLat + sideHill) * dt;

  // ---- steering: full lock when slow, less as it speeds up, and the front wheels only turn it as far as they grip
  const lockNow = Math.min(spec.lock, Math.atan((spec.wheelbase * spec.steerG) / Math.max(vf * vf, 1)));
  n.steer = clamp(approach(s.steer, clamp(inp.steer, -1, 1) * lockNow, 1.6 * dt), -lockNow, lockNow);
  let turn = (vf * Math.tan(n.steer)) / spec.wheelbase;
  const asks = Math.abs(vf * turn);
  // a heavy tail lightens the steering
  const front = grip * clamp((1 - rear) / 0.42, 0.55, 1.05);
  if (asks > front) turn *= 0.45 + (0.55 * front) / asks;
  // sliding: the tyres asked for more than they have, sideways, at the front, or locked under braking
  n.skid = clamp(Math.max(Math.abs(want) / latMax - 1, locked, Math.abs(vf) > 3 ? asks / front - 1 : 0), 0, 1);
  // sliding sideways, it swings round to face the way it is going
  const drift = Math.atan2(vr, Math.max(Math.abs(vf), 2));
  n.yaw = s.yaw - (turn + 1.5 * drift * Math.sign(vf || 1)) * dt;

  n.vx = fx * vf + rx * vr;
  n.vz = fz * vf + rz * vr;
  n.speed = vf;
  n.slide = vr;
  n.x = s.x + n.vx * dt;
  n.z = s.z + n.vz * dt;
  n.odo = s.odo + Math.abs(vf) * dt;

  // ---- what the bed feels
  n.aLong = (vf - before) / dt - hill;
  n.aLat = -tyreLat;
  n.shake = here.rough * clamp(Math.abs(vf) / 12, 0, 2) + 0.08 * n.spin;
  n.grade = Math.tan(gPitch) * (vf < -0.5 ? -1 : 1);

  // ---- tipping: side force against how high the weight sits
  const side = n.aLat >= 0 ? 1 : -1;
  n.lean = Math.abs(n.aLat) / tipForce(spec, load, side);
  if (n.lean > 1 && (s.tip === 0 || s.tipSide === side)) {
    n.tip = s.tip + (n.lean - 1) * 2.2 * dt + 0.25 * dt;
    n.tipSide = side;
  } else if (s.tip > 0.72) n.tip = s.tip + 1.4 * dt; // past the balance point: it is going
  else n.tip = Math.max(0, s.tip - 1.5 * dt);
  if (n.tip === 0) n.tipSide = 0;

  // ---- the ground under where it has got to
  const there = env.ground(n.x, n.z);
  // how fast the slope it is on carries it up or down
  const rise = vf * Math.tan(gPitch) - vr * Math.tan(gRoll);
  const free = s.y + s.vy * dt - 0.5 * G * dt * dt;
  if (there.h < free - 0.04) {
    // the ground has fallen away faster than it can follow
    n.onGround = false;
    n.y = free;
    n.vy = s.vy - G * dt;
  } else {
    // a kerb, a rut, the lip of a road: the springs take it, and the bed feels a knock the size of the step
    const step = Math.abs(there.h - (s.y + rise * dt));
    n.jolt = Math.max(n.jolt, Math.max(0, step - 0.05) * 2.2);
    n.y = there.h;
    n.vy = damp(s.vy, rise, 18, dt);
  }
  n.pitch = damp(s.pitch, gPitch + clamp(n.aLong, -8, 8) * 0.01, 9, dt);
  n.roll = damp(s.roll, gRoll + clamp(n.aLat, -9, 9) * 0.016 + n.tip * n.tipSide * 1.25, 9, dt);

  if (n.tip >= 1) return wreck(n, 'rolled');
  if (there.water) return wreck(n, 'water');

  // ---- things in the way
  const rail = env.rail(n.x, n.z, halfT + 0.2);
  if (rail) {
    n.x = rail.x;
    n.z = rail.z;
    // along the rail it keeps going; into it, it does not
    const v2 = n.vx * fx + n.vz * fz;
    n.vx = fx * v2 * 0.97;
    n.vz = fz * v2 * 0.97;
    n.slide = 0;
    n.jolt = Math.max(n.jolt, 0.35 + Math.abs(vr) * 0.15);
    n.event = { type: 'scrape' };
  }
  const dir = Math.sign(vf);
  if (dir !== 0 && env.obstacle(n.x + fx * dir * (halfL + 0.9), n.z + fz * dir * (halfL + 0.9)) > 1.5) {
    const hit = Math.abs(vf);
    if (hit > spec.crashV) return wreck(n, 'trees');
    n.x = s.x;
    n.z = s.z;
    n.vx = -fx * dir * hit * 0.2;
    n.vz = -fz * dir * hit * 0.2;
    n.speed = -dir * hit * 0.2;
    n.jolt = Math.max(n.jolt, hit / 5);
    n.event = { type: 'bump', speed: hit };
  }
  if (Math.abs(n.x) > spec.bounds || Math.abs(n.z) > spec.bounds) {
    n.x = clamp(n.x, -spec.bounds, spec.bounds);
    n.z = clamp(n.z, -spec.bounds, spec.bounds);
    n.vx = n.vz = n.speed = 0;
  }
  return n;
}

function wreck(n: TruckState, why: WreckWhy): TruckState {
  n.wrecked = why;
  n.event = { type: 'wreck', why };
  n.vx = n.vy = n.vz = n.speed = n.slide = 0;
  n.throttle = 0;
  n.spin = n.skid = 0;
  n.aLong = n.aLat = 0;
  return n;
}
