/**
 * Handcrafted layout of the Varrow Basin, the valley Varrow Air Freight works. Everything here is plain data so the
 * terrain, the simulation and the tests all share one source of truth.
 *
 * Coordinates: x grows east, z grows south (Three.js -Z is north). Metres.
 */
export const WORLD_HALF = 1200; // world spans [-1200, 1200] on both axes
export const WORLD_SIZE = WORLD_HALF * 2;
export const WATER_LEVEL = 0;

export type Pt = readonly [number, number];

export const BASE = { x: -820, z: 760, heading: -Math.PI / 2 /* yaw facing east: forward = (-sin yaw, -cos yaw) */ } as const;

/** Flat regions blended into the terrain. */
export const FLATS: ReadonlyArray<{ x: number; z: number; r: number; blend: number; lift?: number }> = [
  { x: BASE.x, z: BASE.z, r: 170, blend: 120 },
  { x: -350, z: 650, r: 120, blend: 90 }, // village
  { x: 720, z: 380, r: 130, blend: 90 }, // quarry
  { x: 520, z: 500, r: 28, blend: 22 }, // dock
  { x: 680, z: -420, r: 45, blend: 50 }, // mine portal
  { x: -200, z: -640, r: 30, blend: 30 }, // tower
  { x: -600, z: 150, r: 50, blend: 40 }, // standing stones
  { x: 205, z: -640, r: 13, blend: 12 }, // Mount Kell: the north ridge ledge
  { x: 300, z: -735, r: 12, blend: 12 }, // Mount Kell: the summit shelf
  { x: 345, z: -690, r: 11, blend: 12 }, // Mount Kell: the lower shelf, under the summit
];

export const RIDGE: readonly Pt[] = [
  [-1300, -430],
  [-700, -520],
  [-300, -600],
  [100, -700],
  [700, -860],
  [1300, -950],
];

export const RIVER: readonly Pt[] = [
  [-1300, -420],
  [-1050, -330],
  [-750, -180],
  [-480, 20],
  [-250, 160],
  [-50, 240],
  [150, 330],
  [450, 520],
  [750, 700],
  [1000, 800],
  [1300, 880],
];

export const LAKE = { x: -850, z: 250, r: 130 } as const;

/**
 * Harrow Gorge: a winding canyon cut into the eastern plateau, the Gorge Road
 * along its floor from the quarry up to the old mine. Narrow enough that a
 * helicopter has to fly it, deep enough to hide in.
 */
export const CANYON = {
  pts: [
    [735, 300],
    [768, 190],
    [742, 80],
    [788, -40],
    [748, -160],
    [702, -255],
    [688, -360],
  ] as readonly Pt[],
  /** Half-width of the flat floor, and where the walls top out (m from the centre line). */
  floor: 20,
  rim: 66,
  /** Floor height (m) at the south mouth and at the north end. */
  floorSouth: 14,
  floorNorth: 20,
  /** The floor ramps up to this at the south mouth, level with the quarry. */
  mouth: 74,
  /** The rims stand this much above the plateau. */
  rimLift: 34,
} as const;

/** Mount Kell: the snow peak on the north ridge, where the mountain rescues happen. */
export const PEAK = { x: 260, z: -800, h: 330, r: 230 } as const;

/** Forest blobs (centre, radius, strength). */
export const FORESTS: ReadonlyArray<{ x: number; z: number; r: number; s: number }> = [
  { x: 260, z: -120, r: 340, s: 1 }, // Keld Forest (hides the clearing)
  { x: 60, z: -300, r: 200, s: 0.9 },
  { x: -550, z: -250, r: 220, s: 0.7 },
  { x: -1000, z: -50, r: 200, s: 0.8 },
  { x: 950, z: 50, r: 180, s: 0.7 },
  { x: 900, z: 800, r: 220, s: 0.8 },
  { x: -300, z: 1000, r: 220, s: 0.7 },
  { x: 500, z: -1000, r: 300, s: 0.6 },
  { x: -1000, z: -1000, r: 320, s: 0.6 },
];
/** Holes punched in the forest mask. */
export const CLEARINGS: ReadonlyArray<{ x: number; z: number; r: number }> = [
  { x: 680, z: -420, r: 60 },
  { x: 720, z: 380, r: 160 },
  { x: -200, z: -640, r: 40 },
];

export interface RoadDef {
  id: string;
  pts: readonly Pt[];
  width: number;
  kind: 'road' | 'track' | 'haul';
}

export const ROADS: readonly RoadDef[] = [
  {
    id: 'main',
    kind: 'road',
    width: 9,
    pts: [
      // from the freight apron at the airfield, clear of the runway
      [-812, 724],
      [-690, 722],
      [-520, 720],
      [-350, 650],
      [-150, 620],
      [0, 600],
      [200, 575],
      [350, 555],
      [430, 505],
      [600, 440],
      // to the freight shed at the quarry, short of the strip
      [664, 400],
    ],
  },
  {
    // the Gorge Road: along the canyon floor, quarry to mine
    id: 'mine',
    kind: 'road',
    width: 7,
    pts: [
      [722, 360],
      [735, 300],
      [768, 190],
      [742, 80],
      [788, -40],
      [748, -160],
      [702, -255],
      [688, -360],
      [684, -405],
    ],
  },
  {
    id: 'haul',
    kind: 'haul',
    width: 7,
    pts: [
      [690, 340],
      [560, 190],
      [430, 30],
      [330, -90],
      [255, -160],
    ],
  },
  {
    id: 'foresttrack',
    kind: 'track',
    width: 5,
    pts: [
      [245, -150],
      [255, 10],
      [320, 160],
      [410, 330],
      [455, 460],
      [520, 495],
    ],
  },
  {
    id: 'dockspur',
    kind: 'track',
    width: 5,
    pts: [
      [430, 505],
      [455, 470],
    ],
  },
];

export const VILLAGE_HOUSES: readonly Pt[] = [
  [-400, 620],
  [-370, 680],
  [-330, 610],
  [-300, 670],
  [-350, 710],
  [-420, 690],
  [-280, 630],
];

export type Surface = 'tarmac' | 'gravel' | 'grass' | 'sand';
export type StripId = 'airfield' | 'quarry' | 'sands' | 'sawmill' | 'kell';

/**
 * A landing strip. `dx, dz` point from end A to end B (unit). A strip that
 * slopes rises toward B; a one-way strip is landed toward B (uphill, into the
 * mountain) and left toward A.
 */
export interface StripDef {
  id: StripId;
  name: string;
  /** Who lives at the end of it. */
  place: string;
  x: number;
  z: number;
  dx: number;
  dz: number;
  length: number;
  width: number;
  surface: Surface;
  /** Height of the centre of the strip (m). */
  alt: number;
  /** Rise per metre from A to B. */
  slope: number;
  oneWay: boolean;
  /** 1 green, 2 blue, 3 black, 4 double black: how hard it is to get in and out of. */
  rating: 1 | 2 | 3 | 4;
  /** Why, in a few words. */
  note: string;
  /** The ground eases back to the natural terrain over this distance (m). */
  blend: number;
  /** Standing needed before freight is offered to or from here. */
  standing: number;
  /** Where the freight shed stands: metres along from the centre, and across (right of the line A to B is positive). */
  depot: { along: number; across: number };
}

const unit = (x: number, z: number): { dx: number; dz: number } => {
  const l = Math.hypot(x, z);
  return { dx: x / l, dz: z / l };
};

export const STRIPS: readonly StripDef[] = [
  { id: 'airfield', name: 'Varrow Airfield', place: 'Home', x: -810, z: 760, ...unit(1, 0), length: 240, width: 26, surface: 'tarmac', alt: 45, slope: 0, oneWay: false, rating: 1, note: 'Long, flat, sealed', blend: 60, standing: 1, depot: { along: -6, across: -28 } },
  { id: 'quarry', name: 'Harrow Quarry', place: 'Quarry', x: 650, z: 363, ...unit(1, 0.25), length: 210, width: 22, surface: 'gravel', alt: 77, slope: 0, oneWay: false, rating: 1, note: 'Gravel, high ground to the east', blend: 40, standing: 1, depot: { along: 20, across: 30 } },
  { id: 'sands', name: 'Varrow Sands', place: 'Fish camp', x: -655, z: 52, ...unit(-1, 0), length: 190, width: 20, surface: 'sand', alt: 18.5, slope: 0.028, oneWay: false, rating: 2, note: 'Soft sand, the river off the east end', blend: 40, standing: 1, depot: { along: 0, across: -32 } },
  { id: 'sawmill', name: 'Keld Sawmill', place: 'Sawmill', x: 240, z: -170, ...unit(0.8, -0.6), length: 150, width: 18, surface: 'grass', alt: 73, slope: 0, oneWay: false, rating: 3, note: 'Short, trees at both ends', blend: 30, standing: 2, depot: { along: 0, across: 30 } },
  { id: 'kell', name: 'Kell Shoulder', place: 'Mountain hut', x: -120, z: -520, ...unit(0, -1), length: 130, width: 18, surface: 'grass', alt: 119, slope: 0.1, oneWay: true, rating: 4, note: 'Uphill in, downhill out, no second try', blend: 34, standing: 3, depot: { along: 30, across: 28 } },
];

export const STRIP_BY_ID = Object.fromEntries(STRIPS.map((s) => [s.id, s])) as Record<StripId, StripDef>;
export const HOME: StripId = 'airfield';
/** A strip from an id that came off a cargo tag (cargo knows places only by name). */
export const stripNamed = (id: string): StripDef => STRIP_BY_ID[id as StripId];

/** Where a point is on a strip: metres along from the centre (toward B positive) and across. */
export function stripCoords(s: StripDef, x: number, z: number): { along: number; across: number } {
  const rx = x - s.x;
  const rz = z - s.z;
  return { along: rx * s.dx + rz * s.dz, across: -rx * s.dz + rz * s.dx };
}

/** The point `along` metres from the centre of a strip, `across` metres to its right looking toward B. */
export function stripPoint(s: StripDef, along: number, across = 0): { x: number; z: number } {
  return { x: s.x + s.dx * along - s.dz * across, z: s.z + s.dz * along + s.dx * across };
}

/** Where a strip's freight shed stands. */
export const depotPoint = (s: StripDef): { x: number; z: number } => stripPoint(s, s.depot.along, s.depot.across);

/** Is this point on the surface of the strip? */
export function onStrip(s: StripDef, x: number, z: number, margin = 0): boolean {
  const c = stripCoords(s, x, z);
  return Math.abs(c.along) <= s.length / 2 + margin && Math.abs(c.across) <= s.width / 2 + margin;
}

/**
 * Is this where nothing tall may stand: on a strip, within `side` metres of
 * its edges, or in the lane an aeroplane flies for `lane` metres beyond each end?
 */
export function keepClear(x: number, z: number, side: number, lane: number): boolean {
  for (const s of STRIPS) {
    const c = stripCoords(s, x, z);
    if (Math.abs(c.across) <= s.width / 2 + side && Math.abs(c.along) <= s.length / 2 + lane) return true;
  }
  return false;
}

/** The strip under this point, if any. */
export function stripAt(x: number, z: number, margin = 0): StripDef | null {
  for (const s of STRIPS) if (onStrip(s, x, z, margin)) return s;
  return null;
}

/** Distance from the edge of a strip's surface (0 on it), in metres. */
export function stripDistance(s: StripDef, x: number, z: number): number {
  const c = stripCoords(s, x, z);
  return Math.hypot(Math.max(0, Math.abs(c.along) - s.length / 2), Math.max(0, Math.abs(c.across) - s.width / 2));
}

/** World yaw of travel toward B (yaw 0 faces north, -z; forward is (-sin yaw, -cos yaw)). */
export const stripYaw = (s: StripDef, towardB = true): number => (towardB ? Math.atan2(-s.dx, -s.dz) : Math.atan2(s.dx, s.dz));
