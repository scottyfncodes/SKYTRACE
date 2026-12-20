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

/** Flat regions blended into the terrain: at the height the land already has there, or at `alt`. */
export const FLATS: ReadonlyArray<{ x: number; z: number; r: number; blend: number; alt?: number }> = [
  { x: BASE.x, z: BASE.z, r: 170, blend: 120 },
  { x: -350, z: 650, r: 120, blend: 90 }, // village
  { x: 720, z: 380, r: 130, blend: 90 }, // quarry
  { x: 680, z: -420, r: 45, blend: 50, alt: 24 }, // Blackwater Mine: a pit at the head of the gorge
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

/** The line of the valley the Varrow runs down. The land is shaped about this; the water itself follows `RIVER_COURSE`. */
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

/**
 * The Varrow as it runs: the middle of the river from the top of the map to the bottom, swinging from one side of its
 * valley to the other. A curve is drawn through these (`river.ts`), so a point moved here moves a bend.
 */
export const RIVER_COURSE: readonly Pt[] = [
  [-1300, -420],
  [-1152, -388],
  [-1048, -279],
  [-903, -301],
  [-836, -189],
  [-768, -125],
  [-632, -105],
  [-506, -74],
  [-420, -10],
  [-413, 80],
  [-368, 170],
  [-198, 95],
  [-117, 213],
  [-41, 337],
  [95, 327],
  [200, 362],
  [294, 421],
  [386, 479],
  [529, 474],
  [590, 604],
  [650, 739],
  [800, 720],
  [932, 714],
  [1005, 838],
  [1146, 813],
  [1298, 880],
];

export const LAKE = { x: -850, z: 250, r: 130 } as const;

/** The Beck: the cut the lake drains by, north to the river. It is how a boat from the airfield slip reaches the Varrow. */
export const BECK: readonly Pt[] = [
  [-850, 150],
  [-838, 20],
  [-805, -80],
  [-778, -132],
];

/**
 * Harrow Gorge: a winding canyon cut into the eastern plateau. The Gorge Road
 * runs down its floor from the quarry to Blackwater Mine, dropping all the way.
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
  /** The floor leaves the quarry at this height and has come down to this by the time it reaches the mine (m). */
  mouth: 77,
  head: 24,
  /** How far along the gorge the descent starts and ends (0 the south mouth, 1 the north end). */
  rampFrom: 0.05,
  rampTo: 0.84,
  /** The rims stand this much above the plateau. */
  rimLift: 34,
} as const;

/** Mount Kell: the snow peak on the north ridge, the Kell Shoulder hut strip sits below it. */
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
  { x: 900, z: 815, r: 75 }, // Lowmoor Farm
  { x: -950, z: -215, r: 60 }, // Birk Camp
  { x: 680, z: -420, r: 60 },
  { x: 720, z: 380, r: 160 },
  { x: -200, z: -640, r: 40 },
];

export type RoadSurface = 'sealed' | 'gravel' | 'dirt';

/** A road as it is drawn on the map; `roads.ts` builds it. */
export interface RoadDef {
  id: string;
  name: string;
  surface: RoadSurface;
  width: number;
  /** The steepest it is built (rise per metre). */
  grade: number;
  pts: readonly Pt[];
  /** A span carried over the low ground between two points on its line, at this height (m). */
  bridge?: { from: Pt; to: Pt; deck: number };
}

/** Listed trunk first: a road whose end meets one above it is built to that road's height. */
export const ROADS: readonly RoadDef[] = [
  {
    // airfield, village, the river bridge, then up the valley side to the quarry
    id: 'valley',
    name: 'Valley Road',
    surface: 'sealed',
    width: 8,
    grade: 0.12,
    pts: [
      [-822, 706],
      [-770, 694],
      [-690, 698],
      [-600, 714],
      [-520, 720],
      [-350, 650],
      [-150, 620],
      [0, 600],
      [150, 566],
      [235, 515],
      [265, 483],
      [335, 368],
      [352, 318],
      [400, 262],
      [480, 226],
      [570, 216],
      [630, 250],
      [651, 317],
    ],
    bridge: { from: [265, 483], to: [335, 368], deck: 29 },
  },
  {
    // down the floor of Harrow Gorge to Blackwater Mine
    id: 'gorge',
    name: 'Gorge Road',
    surface: 'gravel',
    width: 7,
    grade: 0.12,
    pts: [
      [651, 317],
      [700, 308],
      [735, 300],
      [768, 190],
      [742, 80],
      [788, -40],
      [748, -160],
      [702, -255],
      [688, -360],
      [684, -398],
    ],
  },
  {
    // out of the top of the quarry yard and across the plateau to the sawmill
    id: 'haul',
    name: 'Haul Road',
    surface: 'gravel',
    width: 7,
    grade: 0.1,
    pts: [
      [651, 317],
      [674, 262],
      [658, 205],
      [600, 150],
      [520, 110],
      [430, 30],
      [345, -85],
      [292, -148],
    ],
  },
  {
    // the short way down from the sawmill to the bridge: narrow, steep, and mud after rain
    id: 'forest',
    name: 'Forest Track',
    surface: 'dirt',
    width: 5,
    grade: 0.16,
    pts: [
      [292, -148],
      [264, -60],
      [255, 10],
      [310, 150],
      [336, 250],
      [348, 322],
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
  /** How far beyond each end the trees are felled, where the usual lane is not enough (m). */
  cut?: number;
}

const unit = (x: number, z: number): { dx: number; dz: number } => {
  const l = Math.hypot(x, z);
  return { dx: x / l, dz: z / l };
};

export const STRIPS: readonly StripDef[] = [
  { id: 'airfield', name: 'Varrow Airfield', place: 'Home', x: -810, z: 760, ...unit(1, 0), length: 240, width: 26, surface: 'tarmac', alt: 45, slope: 0, oneWay: false, rating: 1, note: 'Long and flat', blend: 60, standing: 1, depot: { along: -6, across: -28 } },
  { id: 'quarry', name: 'Harrow Quarry', place: 'Quarry', x: 650, z: 363, ...unit(1, 0.25), length: 210, width: 22, surface: 'gravel', alt: 77, slope: 0, oneWay: false, rating: 1, note: 'Drops away west, high ground east', blend: 40, standing: 1, depot: { along: 20, across: 30 } },
  { id: 'sands', name: 'Varrow Sands', place: 'Fish camp', x: -655, z: 52, ...unit(-1, 0), length: 190, width: 20, surface: 'sand', alt: 18.5, slope: 0.028, oneWay: false, rating: 2, note: 'The river off the east end', blend: 40, standing: 1, depot: { along: 0, across: -32 }, cut: 260 },
  { id: 'sawmill', name: 'Keld Sawmill', place: 'Sawmill', x: 240, z: -170, ...unit(0.8, -0.6), length: 150, width: 18, surface: 'grass', alt: 73, slope: 0, oneWay: false, rating: 3, note: 'Short, trees at both ends', blend: 30, standing: 2, depot: { along: 0, across: 30 } },
  { id: 'kell', name: 'Kell Shoulder', place: 'Mountain hut', x: -120, z: -520, ...unit(0, -1), length: 130, width: 18, surface: 'grass', alt: 119, slope: 0.1, oneWay: true, rating: 4, note: 'Uphill in, downhill out, one try', blend: 34, standing: 3, depot: { along: 30, across: 28 } },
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

/**
 * A landing: a beach a boat runs its bow up. `x, z` is the water's edge at the ordinary river level, and `ux, uz`
 * points up the beach from it (unit).
 */
export interface LandingDef {
  id: PlaceId;
  x: number;
  z: number;
  ux: number;
  uz: number;
  /** The water in, in a few words. */
  note: string;
}

export const LANDINGS: readonly LandingDef[] = [
  { id: 'airfield', x: -850, z: 378, ux: 0, uz: 1, note: 'The slip on the lake: out by the Beck to the river' },
  { id: 'sands', x: -443, z: 48, ux: -0.998, uz: 0.07, note: 'A beach under the strip, above the Elbow' },
  { id: 'inn', x: 203, z: 397, ux: -0.487, uz: 0.873, note: 'A beach on the south bank, above the bridge' },
  { id: 'lowmoor', x: 942, z: 789, ux: -0.909, uz: 0.418, note: 'Below the ford, on the west bank' },
  { id: 'birk', x: -965, z: -262, ux: 0.248, uz: 0.969, note: 'Above the Narrows, on the south bank' },
];

/**
 * A place freight comes from and goes to. Some have a landing strip, some a
 * yard on the road, some a beach on the water, some more than one: at those,
 * freight changes vehicles.
 */
export type PlaceId = StripId | 'village' | 'mine' | 'inn' | 'lowmoor' | 'birk';

export interface PlaceDef {
  id: PlaceId;
  name: string;
  /** Who is at the end of it (for the map). */
  place: string;
  x: number;
  z: number;
  /** How hard it is to get freight in and out, by whichever way is harder. */
  rating: 1 | 2 | 3 | 4;
  /** Standing needed before freight is offered to or from here. */
  standing: number;
  strip: StripDef | null;
  /** Where a truck loads and unloads: a point on the road. */
  yard: { x: number; z: number } | null;
  /** The road in, in a few words. */
  road: string;
  /** Where a boat lands. */
  landing: LandingDef | null;
}

/** A truck stopped within this of a yard's centre has arrived (m), and the gravel pad is this wide. */
export const YARD_RADIUS = 22;

const YARDS: Partial<Record<StripId, { x: number; z: number; road: string }>> = {
  airfield: { x: -822, z: 706, road: 'Sealed road to the village and the bridge' },
  quarry: { x: 651, z: 317, road: 'The bank down to the bridge, the gorge to the mine' },
  sawmill: { x: 292, z: -148, road: 'Haul road to the quarry, forest track to the bridge' },
};

const landingOf = (id: PlaceId): LandingDef | null => LANDINGS.find((l) => l.id === id) ?? null;
/** A place that is only a beach stands a little way up from it. */
const ashore = (id: PlaceId, up: number): { x: number; z: number } => {
  const l = landingOf(id)!;
  return { x: Math.round(l.x + l.ux * up), z: Math.round(l.z + l.uz * up) };
};

export const PLACES: readonly PlaceDef[] = [
  ...STRIPS.map((s): PlaceDef => {
    const y = YARDS[s.id];
    return { id: s.id, name: s.name, place: s.place, x: s.x, z: s.z, rating: s.rating, standing: s.standing, strip: s, yard: y ? { x: y.x, z: y.z } : null, road: y ? y.road : '', landing: landingOf(s.id) };
  }),
  { id: 'village', name: 'Varrow Village', place: 'Village', x: -345, z: 655, rating: 1, standing: 1, strip: null, yard: { x: -345, z: 655 }, road: 'On the sealed road, west of the bridge', landing: null },
  { id: 'mine', name: 'Blackwater Mine', place: 'Mine', x: 684, z: -398, rating: 3, standing: 2, strip: null, yard: { x: 684, z: -398 }, road: 'Gravel, down Harrow Gorge from the quarry', landing: null },
  { id: 'inn', name: 'Bridge Inn', place: 'Inn', x: 222, z: 470, rating: 1, standing: 1, strip: null, yard: { x: 235, z: 515 }, road: 'On the sealed road, at the west end of the bridge', landing: landingOf('inn') },
  { id: 'lowmoor', name: 'Lowmoor Farm', place: 'Farm', ...ashore('lowmoor', 34), rating: 2, standing: 2, strip: null, yard: null, road: '', landing: landingOf('lowmoor') },
  { id: 'birk', name: 'Birk Camp', place: 'Logging camp', ...ashore('birk', 34), rating: 3, standing: 3, strip: null, yard: null, road: '', landing: landingOf('birk') },
];

export const PLACE_BY_ID = Object.fromEntries(PLACES.map((p) => [p.id, p])) as Record<PlaceId, PlaceDef>;
/** A place from an id that came off a cargo tag (cargo knows places only by name). */
export const placeNamed = (id: string): PlaceDef => PLACE_BY_ID[id as PlaceId];

/** The yard a point is in, if any. */
export function yardAt(x: number, z: number, margin = 0): PlaceDef | null {
  for (const p of PLACES) if (p.yard && Math.hypot(x - p.yard.x, z - p.yard.z) <= YARD_RADIUS + margin) return p;
  return null;
}
