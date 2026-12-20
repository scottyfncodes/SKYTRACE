/**
 * The scow: a flat-bottomed landing craft with a ramp for a bow, an open deck
 * and a wheelhouse aft. Pure and deterministic.
 *
 * Yaw 0 faces north (-z), like everything else here; turning right makes it
 * smaller. The boat is a mass moving through water that is itself moving:
 *
 *  - There are no brakes. The lever gives power ahead or astern, and the
 *    water takes the way off her in its own time. Loaded, that is a long time.
 *  - The helm turns her by the wash of the screw and by the way she has on.
 *    She answers the helm before she changes course: the heavier she is, the
 *    longer she slides the way she was going.
 *  - The stream carries her with it. Running down with it she covers the
 *    ground faster than she steers; stemming it she can hang almost still.
 *  - She floats so deep, and deeper for every tonne. Where the water is
 *    thinner than that, she drags, and stops. Onto a beach, that is the
 *    delivery. Onto a bar, it is the end of the trip.
 *  - Weight to one side lists her; a hard turn heels her outward; a chop on
 *    the beam rolls her. Low in the water she ships what comes over the side.
 *
 * What the deck feels (`aLong`, `aLat`, `jolt`, `shake`) is handed to the
 * cargo model, which knows nothing about boats.
 */
import { approach, clamp, damp } from '../core/math';
import { EMPTY, type Load } from './truck';

export const G = 9.8;

export interface BoatSpec {
  name: string;
  emptyMass: number;
  /** What the deck is built to carry (kg). */
  rated: number;
  length: number;
  beam: number;
  /** The push of the screw with no way on (N), the speed at which it has nothing left to give (m/s), and the share of it she has astern. */
  thrust: number;
  free: number;
  astern: number;
  /** Water drag along and across the hull (N per (m/s)²), empty. */
  drag: number;
  side: number;
  /** How hard the wind pushes on her (N per (m/s)²). */
  windage: number;
  /** Full helm, empty: how fast she swings at a crawl (rad/s), and the side force it asks for once she has way on (m/s²). */
  turn: number;
  helmG: number;
  /** How deep she floats empty (m), and how much deeper for each kilogram aboard. */
  draught: number;
  sink: number;
  /** Height of the deck edge above the keel (m). */
  sideHeight: number;
  /** What the ground takes off her for each metre she is short of water (m/s² per m), and the most it can. */
  groundDrag: number;
  /** Driven onto the ground faster than this, measured straight down into it, opens the hull (m/s). */
  hole: number;
  /** Into a bridge pier faster than this is a wreck (m/s). */
  crash: number;
  /** Past this she is over (rad). */
  capsize: number;
  bounds: number;
}

export const SCOW: BoatSpec = { name: 'Scow', emptyMass: 2600, rated: 3600, length: 11, beam: 4.4, thrust: 9000, free: 15, astern: 0.6, drag: 20, side: 900, windage: 9, turn: 0.5, helmG: 2.6, draught: 0.4, sink: 0.22 / 1000, sideHeight: 1.55, groundDrag: 5.5, hole: 1.5, crash: 3.5, capsize: 0.6, bounds: 3950 };

/** What the yard has done to her. */
export interface BoatTune {
  /** Engine: thrust multiplier. */
  thrust: number;
  /** Sheathing: how much harder a knock the hull takes. */
  hull: number;
}
export const STOCK: BoatTune = { thrust: 1, hull: 1 };

export interface BoatEnv {
  /** Height of the bottom at a point (m). */
  bed(x: number, z: number): number;
  /** Height of the water (m). */
  level: number;
  /** The stream at a point (m/s). */
  stream(x: number, z: number): { x: number; z: number };
  /** The wind (m/s, the way it blows). */
  wind: { x: number; z: number };
  /** Height of the chop at a point (m). */
  chop(x: number, z: number): number;
  /** Is something solid standing in the water within `clear` metres of this point (a bridge pier)? */
  pier(x: number, z: number, clear: number): boolean;
}

export interface BoatInput {
  /** -1 full left .. 1 full right. */
  helm: number;
  /** -1 full astern .. 1 full ahead. */
  lever: number;
}

export type SinkWhy = 'holed' | 'capsized' | 'swamped' | 'bridge';
export type BoatEvent = { type: 'wreck'; why: SinkWhy } | { type: 'ground'; speed: number } | { type: 'afloat' } | { type: 'bump'; speed: number } | { type: 'edge' };

export interface BoatState {
  x: number;
  /** Height of the water she floats on (m). */
  y: number;
  z: number;
  yaw: number;
  /** Bow up positive; right side down positive (rad). */
  pitch: number;
  roll: number;
  /** Over the ground (m/s). */
  vx: number;
  vz: number;
  /** Through the water: along the way she points (astern negative), and sideways (to the right positive). */
  speed: number;
  slide: number;
  /** Over the ground (m/s). */
  made: number;
  /** How fast she is turning (rad/s, left positive). */
  turn: number;
  helm: number;
  lever: number;
  /** How deep she floats amidships, and the least water under her anywhere along the keel (m; negative: aground by that much). */
  draught: number;
  keel: number;
  /** She is on the bottom. */
  aground: boolean;
  /** How far the bow is short of water (m; 0 afloat). */
  bow: number;
  /** How fast she was going over the ground when she last touched (m/s). */
  touch: number;
  /** Seconds she has sat on the bottom without moving. */
  fast: number;
  /** How far the low side's deck edge is above the water (m). */
  freeboard: number;
  /** Water shipped: 0 dry .. 1 going down. */
  swamp: number;
  /** Seconds past the angle she cannot come back from. */
  over: number;
  /** The phase of the chop under her (rad). */
  wave: number;
  /** What the deck feels: `aLong` positive throws the load aft, `aLat` positive throws it to the right (m/s²). */
  aLong: number;
  aLat: number;
  /** A single knock this step (g), and continuous shaking (g). */
  jolt: number;
  shake: number;
  /** Metres made through the water. */
  log: number;
  /** How far each of bow, middle and stern was short of water last step (m). */
  pen: [number, number, number];
  wrecked: SinkWhy | null;
  event: BoatEvent | null;
}

export function afloat(x: number, z: number, yaw: number, level: number): BoatState {
  return { x, y: level, z, yaw, pitch: 0, roll: 0, vx: 0, vz: 0, speed: 0, slide: 0, made: 0, turn: 0, helm: 0, lever: 0, draught: SCOW.draught, keel: 9, aground: false, bow: 0, touch: 0, fast: 0, freeboard: 1, swamp: 0, over: 0, wave: 0, aLong: 0, aLat: 0, jolt: 0, shake: 0, log: 0, pen: [-9, -9, -9], wrecked: null, event: null };
}

/** How deep she floats with this aboard (m). */
export const draughtOf = (spec: BoatSpec, mass: number): number => spec.draught + spec.sink * mass;

/** How deep the bow and the stern float: weight aft lifts the bow. */
export function trimOf(spec: BoatSpec, load: Load): { bow: number; mid: number; stern: number } {
  const mid = draughtOf(spec, load.mass);
  const tilt = 0.32 * load.long;
  return { bow: Math.max(0.2, mid - tilt), mid, stern: mid + tilt };
}

/** The deck edge above still water with this aboard, upright (m). */
export const freeboardOf = (spec: BoatSpec, mass: number): number => spec.sideHeight - draughtOf(spec, mass);

/** How far she leans with the weight where it is, in still water (rad, right side down positive). */
export const listOf = (load: Load): number => 0.3 * load.lat;

/** Flat out in deep still water: the speed she settles at (m/s). */
export function topSpeed(spec: BoatSpec, tune: BoatTune, mass: number): number {
  const wet = 1 + 0.9 * (mass / spec.rated);
  let v = 0;
  for (let i = 0; i < 200; i++) {
    const next = v + 0.1;
    if (spec.thrust * tune.thrust * (1 - next / spec.free) < spec.drag * wet * next * next) break;
    v = next;
  }
  return v;
}

/** Metres she carries her way with the lever at stop, from a speed, in deep water. */
export function carry(spec: BoatSpec, mass: number, v: number): number {
  // the water takes it off as the square of her speed: she never quite stops, so this is to a walking pace
  const k = (spec.drag * (1 + 0.9 * (mass / spec.rated))) / (spec.emptyMass + mass);
  return v <= 1 ? 0 : Math.log(v / 1) / k;
}

/** The tightest circle she can hold at this speed through the water (m). */
export function turningCircle(spec: BoatSpec, mass: number, v: number): number {
  const rate = Math.min(spec.turn * clamp(v / 5, 0, 1), spec.helmG / Math.max(v, 1)) / Math.sqrt((spec.emptyMass + mass) / spec.emptyMass);
  return rate > 0 ? v / rate : Infinity;
}

/** One step of the boat. The state is changed where it stands, and handed back. */
export function stepBoat(s: BoatState, inp: BoatInput, dt: number, env: BoatEnv, spec: BoatSpec = SCOW, tune: BoatTune = STOCK, load: Load = EMPTY): BoatState {
  s.event = null;
  s.jolt = 0;
  if (s.wrecked) return s;
  const m = spec.emptyMass + load.mass;
  const share = load.mass / spec.rated;
  const heavy = m / spec.emptyMass;
  const fx = -Math.sin(s.yaw);
  const fz = -Math.cos(s.yaw);
  const rx = Math.cos(s.yaw);
  const rz = -Math.sin(s.yaw);

  s.lever = approach(s.lever, clamp(inp.lever, -1, 1), 1.6 * dt);
  s.helm = approach(s.helm, clamp(inp.helm, -1, 1), 2.6 * dt);

  // through the water
  const stream = env.stream(s.x, s.z);
  const wx = s.vx - stream.x;
  const wz = s.vz - stream.z;
  const u = wx * fx + wz * fz;
  const side = wx * rx + wz * rz;

  // where she touches
  const trim = trimOf(spec, load);
  const half = spec.length / 2;
  const deep = [trim.bow, trim.mid, trim.stern];
  const pen: [number, number, number] = [0, 0, 0];
  let worst = -Infinity;
  // how fast the ground is coming up under her, and whether this is the moment some part of her first meets it
  let closing = 0;
  let struck = false;
  for (let i = 0; i < 3; i++) {
    const at = half * (1 - i);
    pen[i] = deep[i] - (env.level - env.bed(s.x + fx * at, s.z + fz * at));
    worst = Math.max(worst, pen[i]);
    if (pen[i] > 0 && s.pen[i] > -5) {
      closing = Math.max(closing, (pen[i] - s.pen[i]) / dt);
      if (s.pen[i] <= 0) struck = true;
    }
  }
  const wasAground = s.aground;
  s.aground = worst > 0;
  s.keel = -worst;
  s.bow = Math.max(0, pen[0]);
  s.draught = trim.mid;

  // the screw: all its push standing still, less as she gathers way
  const ahead = s.lever >= 0;
  const push = ahead ? s.lever * spec.thrust * tune.thrust * clamp(1 - u / spec.free, 0, 1.2) : s.lever * spec.thrust * tune.thrust * spec.astern * clamp(1 + u / (spec.free * 0.5), 0, 1.2);
  // the water: more of her in it when she is deep, and it piles up under her where it is thin
  const wet = 1 + 0.9 * share;
  const thin = s.aground ? 1 : 1 + 1.6 * clamp(1 - s.keel / 0.5, 0, 1);
  const along = push - spec.drag * wet * thin * u * Math.abs(u);
  const across = -(spec.side * wet * Math.abs(side) + 900) * side;
  // the wind on what stands out of the water
  const ax0 = env.wind.x - s.vx;
  const az0 = env.wind.z - s.vz;
  const blow = (spec.windage * Math.hypot(ax0, az0)) / m;
  let ax = (along * fx + across * rx) / m + blow * ax0;
  let az = (along * fz + across * rz) / m + blow * az0;

  // the ground: it drags on her by how far she is short of water
  const made = Math.hypot(s.vx, s.vz);
  if (s.aground) {
    // the ground lets go more easily than it takes hold: backing off the way she came on is half the work
    const backing = (s.lever < 0 && pen[0] >= worst) || (s.lever > 0 && pen[2] >= worst && pen[0] <= 0);
    const grip = Math.min(spec.groundDrag * worst, 7) * (backing ? 0.5 : 1);
    if (made > 0.08) {
      ax -= (s.vx / made) * grip;
      az -= (s.vz / made) * grip;
    } else {
      const want = Math.hypot(ax, az);
      if (want <= grip) {
        ax = 0;
        az = 0;
        s.vx = 0;
        s.vz = 0;
      } else {
        ax -= (ax / want) * grip;
        az -= (az / want) * grip;
      }
    }
    if (!wasAground) {
      s.touch = made;
      s.event = { type: 'ground', speed: made };
    }
    // driven hard into rising ground: a knock as she strikes, and past what the hull takes, a hole
    if (struck && closing > 0.15) s.jolt = closing * 1.4;
    if (closing > spec.hole * tune.hull) return sink(s, 'holed');
  } else if (wasAground) s.event = { type: 'afloat' };

  const pvx = s.vx;
  const pvz = s.vz;
  s.vx += ax * dt;
  s.vz += az * dt;
  // the ground only ever stops her: it does not send her back the way she came
  if (s.aground && made > 0.08 && s.vx * pvx + s.vz * pvz < 0) {
    s.vx = 0;
    s.vz = 0;
  }
  s.x += s.vx * dt;
  s.z += s.vz * dt;
  s.made = Math.hypot(s.vx, s.vz);
  s.fast = s.aground && s.made < 0.1 ? s.fast + dt : 0;

  // the helm: the wash over the rudder, and her way through the water (astern, it works backwards and badly)
  const wash = ahead ? s.lever * clamp(1 - u / spec.free, 0, 1) : 0;
  const bite = clamp(0.55 * wash + (u >= 0 ? 0.8 : 0.45) * clamp(u / 5, -1, 1), -1, 1.1);
  // at speed the rudder can only ask so much of her: the faster she goes, the wider she turns
  const want = (-s.helm * Math.min(spec.turn, spec.helmG / Math.max(Math.abs(u), 1)) * bite) / Math.sqrt(heavy);
  // on the ground she pivots about what holds her, slowly
  const held = s.aground ? clamp(1 - worst / 0.25, 0.08, 1) : 1;
  s.turn = damp(s.turn, want * held, (2.4 / heavy) * (s.aground ? 3 : 1), dt);
  s.yaw += s.turn * dt;

  // what the deck feels
  const dvx = (s.vx - pvx) / dt;
  const dvz = (s.vz - pvz) / dt;
  const aFwd = dvx * fx + dvz * fz;
  const aRight = dvx * rx + dvz * rz;

  // the chop: it rolls her when it is on the beam, pitches her when she meets it, and slaps at speed
  const chop = env.chop(s.x, s.z);
  const windSpeed = Math.hypot(env.wind.x, env.wind.z);
  const beam = windSpeed > 0.1 ? Math.abs(env.wind.x * rx + env.wind.z * rz) / windSpeed : 0;
  s.wave += dt * (2.1 + Math.abs(u) * 0.12);
  const swell = Math.sin(s.wave);

  // the list: weight to one side, the turn throwing her outward, the chop
  const high = 0.15 + 0.35 * share;
  const lean = listOf(load) - (high * aRight) / G + 0.38 * chop * beam * swell;
  s.roll = damp(s.roll, clamp(lean, -1.2, 1.2), 3, dt);
  const lift = Math.atan2(Math.max(0, pen[0]) - Math.max(0, pen[2]), spec.length);
  s.pitch = damp(s.pitch, lift + Math.atan2(trim.stern - trim.bow, spec.length) + 0.1 * chop * (1 - beam) * swell + clamp(aFwd * 0.012, -0.05, 0.05), 4, dt);
  s.aLong = aFwd + G * Math.sin(s.pitch);
  s.aLat = -aRight + G * Math.sin(s.roll);
  s.shake = chop * (0.5 + Math.abs(u) / 7);
  s.y = env.level + 0.25 * chop * swell;

  // over the side: the low edge of the deck against the chop
  s.freeboard = spec.sideHeight - trim.mid - (spec.beam / 2) * Math.abs(Math.sin(s.roll));
  const shipped = chop * 0.8 * (1 + Math.abs(u) / 10) - s.freeboard;
  s.swamp = clamp(s.swamp + (shipped > 0 ? clamp(shipped, 0, 1) * 0.6 + 0.05 : -0.04) * dt, 0, 1);
  if (s.swamp >= 1) return sink(s, 'swamped');
  s.over = Math.abs(s.roll) > spec.capsize ? s.over + dt : 0;
  if (s.over > 0.35) return sink(s, 'capsized');

  // a pier
  const bx = s.x + fx * half;
  const bz = s.z + fz * half;
  if (env.pier(bx, bz, spec.beam / 2) || env.pier(s.x, s.z, spec.beam / 2)) {
    if (s.made > spec.crash * tune.hull) return sink(s, 'bridge');
    s.event = { type: 'bump', speed: s.made };
    s.jolt = Math.max(s.jolt, s.made * 0.5);
    s.x -= s.vx * dt * 2;
    s.z -= s.vz * dt * 2;
    s.vx *= -0.3;
    s.vz *= -0.3;
  }

  // the edge of the chart
  if (Math.abs(s.x) > spec.bounds || Math.abs(s.z) > spec.bounds) {
    s.x = clamp(s.x, -spec.bounds, spec.bounds);
    s.z = clamp(s.z, -spec.bounds, spec.bounds);
    s.vx = 0;
    s.vz = 0;
    s.event = { type: 'edge' };
  }

  const nwx = s.vx - stream.x;
  const nwz = s.vz - stream.z;
  s.speed = nwx * fx + nwz * fz;
  s.slide = nwx * rx + nwz * rz;
  s.log += Math.abs(s.speed) * dt;
  s.pen = pen;
  return s;
}

function sink(s: BoatState, why: SinkWhy): BoatState {
  s.wrecked = why;
  s.event = { type: 'wreck', why };
  s.vx = 0;
  s.vz = 0;
  s.speed = 0;
  s.made = 0;
  return s;
}
