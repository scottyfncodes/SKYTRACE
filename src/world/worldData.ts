/**
 * Handcrafted layout of the country Varrow Air Freight works: the Varrow Basin
 * in the middle, and round it the Dale to the west, the Kell Range to the
 * north, the Harrow Badlands to the east, and the coast and the Skerries to
 * the south-east. Everything here is plain data so the terrain, the
 * simulation and the tests all share one source of truth.
 *
 * Coordinates: x grows east, z grows south (Three.js -Z is north). Metres.
 */
export const WORLD_HALF = 4000; // world spans [-4000, 4000] on both axes
/** The Varrow Basin: the valley as it was first surveyed, which nothing outside it changes (m either way of the middle). */
export const BASIN_HALF = 1180;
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
  { x: -2700, z: 450, r: 190, blend: 140 }, // Ashby
  { x: 2600, z: -50, r: 90, blend: 90, alt: 62 }, // the smelter yard, on the floor of Redwater Wash
  { x: 2700, z: 1950, r: 200, blend: 120, alt: 6 }, // Port Varrow, on the north shore of the estuary
  { x: -2080, z: -1300, r: 70, blend: 50, alt: 3 }, // Force Foot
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
 * The Varrow as it runs: the middle of the river from the pool under Kell Force to the sea, swinging from one side of
 * its valley to the other, and on from its mouth as the buoyed channel out to Skerry Light. A curve is drawn through
 * these (`river.ts`), so a point moved here moves a bend.
 */
export const RIVER_COURSE: readonly Pt[] = [
  // Force Foot: the pool under the falls, the head of navigation
  [-2000, -1395],
  [-1975, -1290],
  [-1925, -1170],
  [-1840, -1075],
  [-1770, -955],
  [-1700, -830],
  [-1590, -735],
  [-1480, -655],
  [-1395, -540],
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
  // out of the basin, down to the coast
  [1430, 975],
  [1560, 1000],
  [1680, 1110],
  [1745, 1265],
  [1880, 1365],
  [2025, 1480],
  [2085, 1650],
  [2210, 1790],
  [2370, 1880],
  [2470, 2030],
  // the estuary, past Port Varrow
  [2590, 2210],
  [2760, 2370],
  // the channel, buoyed across open water to the Skerries
  [2920, 2560],
  [3040, 2760],
  [3160, 2905],
];
/** How far down the river (m) the estuary begins to open, and where the river meets the sea. */
export const ESTUARY = { from: [2470, 2030] as Pt, mouth: [2760, 2370] as Pt } as const;

/** The coast: the sea lies south and east of this line, from the west edge of the map round the bay to the east edge. */
export const COAST: readonly Pt[] = [
  [-4100, 3300],
  [-3450, 3420],
  [-2800, 3260],
  [-2150, 3380],
  [-1500, 3560],
  [-800, 3470],
  [-150, 3600],
  [500, 3520],
  [1100, 3640],
  [1550, 3480],
  [1900, 3250],
  [2150, 3050],
  [2450, 2700],
  [2700, 2450],
  [3000, 2250],
  [3350, 2050],
  [3700, 1850],
  [4100, 1700],
];
/** The Skerries: islands off the coast (centre, radius, how high they stand). The first carries Skerry Light. */
export const ISLANDS: ReadonlyArray<{ x: number; z: number; r: number; h: number }> = [
  { x: 3330, z: 3120, r: 230, h: 22 },
  { x: 3640, z: 2780, r: 95, h: 14 },
  { x: 3020, z: 3480, r: 80, h: 10 },
  { x: 3720, z: 3420, r: 120, h: 18 },
  { x: 2840, z: 3160, r: 45, h: 6 },
];

/**
 * The Kell Range: the mountains north of the basin. A mass of high ground across the north of the map, and its
 * summits. None stands higher than an aeroplane can climb over.
 */
export const RANGE = { from: -1150, full: -2200, h: 190 } as const;
export const SUMMITS: ReadonlyArray<{ x: number; z: number; h: number; r: number; name: string }> = [
  { x: -1450, z: -2900, h: 250, r: 480, name: 'Great Kell' },
  { x: -300, z: -3250, h: 200, r: 440, name: 'Black Combe' },
  { x: 700, z: -2700, h: 170, r: 400, name: 'Saddle Pike' },
  { x: -3050, z: -2450, h: 180, r: 450, name: 'Ewe Crag' },
  { x: -2400, z: -3350, h: 210, r: 500, name: 'Fell End' },
];
/**
 * The Kell Shelf: a bench in the mountains above the Dale, the tarn on it, and the drop over which the tarn spills as
 * Kell Force to the head of the river. Steep (a cliff) on the side of the falls, a long fellside on the Dale side.
 * `blend`: how far the shelf eases into the land round it, for each point of the compass from north, clockwise.
 */
export const SHELF = { x: -2380, z: -1700, r: 290, alt: 92, blend: [220, 160, 45, 45, 260, 380, 380, 260] } as const;
/** Kell Tarn, on the shelf: its water stands at this height (m), dammed at the falls end. */
export const TARN = { x: -2270, z: -1745, r: 140, alt: 90.5 } as const;
/**
 * Kell Force: the beck's way from the tarn's dam to the pool at the head of the river. It leaves
 * the shelf at its edge, cascades down the scarp to the bench, and falls sheer into the pool.
 */
export const FORCE: readonly Pt[] = [[-2125, -1582], [-2085, -1530], [-2058, -1493], [-2033, -1474], [-2000, -1462]];

/** The Dale: the broad farmed valley west of the basin, lower and gentler than the hills round it. */
export const DALE = { east: -1300, west: -1900, north: -1100, south: 2200 } as const;
/** The Westmoor: open high moor rising along the west edge of the map, the Dale's far side. */
export const MOOR = { from: -3150, full: -3850, h: 115 } as const;

/**
 * The Harrow Badlands: the plateau east of the basin, cut into terraces and gullies, with mesas standing out of it.
 * A mesa is an ellipse (radii along and across `turn`), flat on top at `alt`, its walls `blend` metres wide.
 */
export const BADLANDS = { west: 1250, full: 1700, south: 1100, plateau: 105 } as const;
/**
 * Redwater Wash: the broad dry bed that winds up through the badlands from Harrow Cross. The smelter stands in it,
 * the road runs up it, and its strip lies along it, the one open way in through the terraces. The floor's height is
 * given at each point; it is flat for `half` metres either side of the line and climbs to the plateau over `blend`.
 */
export const WASH = {
  pts: [[1900, 600], [2020, 330], [2150, 110], [2330, -20], [2520, -95], [2700, -150], [2950, -240], [3300, -360], [3700, -480]] as readonly Pt[],
  floor: [60, 60, 60, 61, 62, 62, 63, 68, 78] as readonly number[],
  half: 95,
  blend: 170,
} as const;
export const MESAS: ReadonlyArray<{ x: number; z: number; rx: number; rz: number; turn: number; alt: number; blend: number }> = [
  // Table Mesa: long and narrow, a strip along the top and a drop off both ends
  { x: 2950, z: -1720, rx: 200, rz: 70, turn: 0.35, alt: 196, blend: 28 },
  { x: 1950, z: -1250, rx: 150, rz: 110, turn: 0.8, alt: 160, blend: 30 },
  { x: 3450, z: -950, rx: 210, rz: 140, turn: -0.3, alt: 175, blend: 32 },
  { x: 2250, z: -2250, rx: 130, rz: 90, turn: 1.2, alt: 170, blend: 26 },
  { x: 3350, z: 320, rx: 120, rz: 85, turn: 0.2, alt: 150, blend: 26 },
  { x: 1750, z: 250, rx: 90, rz: 60, turn: -0.6, alt: 145, blend: 22 },
  { x: 3700, z: -2450, rx: 170, rz: 120, turn: 0.6, alt: 185, blend: 30 },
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
  // the far country: woods on the Dale sides, plantations at the fell foot, copses on the southern farmland, pines by the coast
  { x: -2450, z: 720, r: 260, s: 0.8 }, // Ashby Wood
  { x: -1700, z: 200, r: 300, s: 0.7 },
  { x: -2050, z: -520, r: 240, s: 0.75 },
  { x: -2930, z: -900, r: 280, s: 0.9 }, // the fell-foot plantation
  { x: -1840, z: -1160, r: 170, s: 0.6 }, // birches under the falls
  { x: -3350, z: 1300, r: 220, s: 0.6 },
  { x: -2600, z: 2150, r: 320, s: 0.7 },
  { x: -1500, z: 1800, r: 340, s: 0.7 },
  { x: -400, z: 2250, r: 300, s: 0.6 },
  { x: 650, z: 1950, r: 260, s: 0.6 },
  { x: 2050, z: 1300, r: 230, s: 0.8 }, // the coast pines
  { x: 3250, z: 1400, r: 250, s: 0.7 },
  { x: -300, z: -1500, r: 300, s: 0.7 },
  { x: 850, z: -1450, r: 260, s: 0.6 },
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
  {
    // west out of the basin past the airfield, across the Dale to Ashby market
    id: 'dale',
    name: 'Dale Road',
    surface: 'sealed',
    width: 8,
    grade: 0.1,
    pts: [
      [-822, 706],
      [-920, 690],
      [-1060, 662],
      [-1250, 612],
      [-1500, 572],
      [-1800, 530],
      [-2100, 482],
      [-2400, 446],
      [-2700, 420],
    ],
  },
  {
    // from Ashby north up the Dale, by the river to Force Foot
    id: 'riverside',
    name: 'Riverside Road',
    surface: 'gravel',
    width: 7,
    grade: 0.1,
    pts: [
      [-2700, 420],
      [-2610, 320],
      [-2570, 150],
      [-2520, -150],
      [-2380, -470],
      [-2260, -780],
      [-2170, -1060],
      [-2110, -1220],
      [-2085, -1290],
    ],
  },
  {
    // the long way up to the tarn: from Ashby, round the far end of the field, up the Dale under the moor and onto the shelf by its gentle side
    id: 'fell',
    name: 'Fell Road',
    surface: 'gravel',
    width: 7,
    grade: 0.1,
    pts: [
      [-2700, 420],
      [-2860, 395],
      [-2990, 300],
      [-3040, 100],
      [-3010, -250],
      [-2990, -620],
      [-2980, -980],
      [-2900, -1290],
      [-2770, -1490],
      [-2610, -1580],
    ],
  },
  {
    // the short way up to the tarn: out of the boatyard and straight up the spur beside the falls. Steep, and mud after rain
    id: 'force',
    name: 'Force Track',
    surface: 'dirt',
    width: 5,
    grade: 0.12,
    pts: [
      [-2085, -1290],
      [-2200, -1262],
      [-2330, -1245],
      [-2470, -1262],
      [-2590, -1310],
      [-2660, -1390],
      [-2640, -1470],
      [-2600, -1530],
      [-2610, -1580],
    ],
  },
  {
    // from the quarry east over the hills to Harrow Cross, then down the coast to Port Varrow
    id: 'port',
    name: 'Port Road',
    surface: 'sealed',
    width: 8,
    grade: 0.1,
    pts: [
      [651, 317],
      [800, 330],
      [980, 382],
      [1150, 452],
      [1350, 522],
      [1600, 600],
      [1850, 700],
      [2050, 900],
      [2250, 1150],
      [2400, 1400],
      [2520, 1650],
      [2580, 1850],
      [2640, 1990],
    ],
  },
  {
    // from Harrow Cross up Redwater Wash to the smelter
    id: 'redwater',
    name: 'Redwater Road',
    surface: 'sealed',
    width: 8,
    grade: 0.1,
    pts: [
      [1850, 700],
      [1900, 600],
      [2020, 330],
      [2150, 110],
      [2330, 0],
      [2480, -10],
      [2600, -40],
    ],
  },
  {
    // the ore road: up out of the mine and straight over the badlands, down into the wash below the smelter. Short, steep, and mud after rain
    id: 'minetrack',
    name: 'Mine Track',
    surface: 'dirt',
    width: 5,
    grade: 0.12,
    pts: [
      [684, -398],
      [780, -440],
      [920, -480],
      [1100, -530],
      [1300, -560],
      [1550, -525],
      [1800, -470],
      [2000, -400],
      [2140, -230],
      [2200, -60],
      [2240, 55],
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
export type StripId = 'airfield' | 'quarry' | 'sands' | 'sawmill' | 'kell' | 'ashby' | 'tarn' | 'corrie' | 'redwater' | 'mesa' | 'port' | 'skerry';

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
  // the Dale
  { id: 'ashby', name: 'Ashby Field', place: 'Market town', x: -2790, z: 230, ...unit(1, 0.12), length: 250, width: 24, surface: 'grass', alt: 41, slope: 0, oneWay: false, rating: 1, note: 'Long and wide, by the market', blend: 70, standing: 2, depot: { along: 40, across: 30 } },
  // the Kell Range
  { id: 'tarn', name: 'Tarn Dam', place: 'Waterworks', x: -2530, z: -1710, ...unit(0, -1), length: 190, width: 20, surface: 'gravel', alt: 92, slope: 0, oneWay: false, rating: 3, note: 'A shelf above the falls, fells on three sides', blend: 40, standing: 3, depot: { along: 70, across: -32 } },
  { id: 'corrie', name: 'High Corrie', place: 'Shepherds\' bothy', x: -1250, z: -2620, ...unit(0, -1), length: 140, width: 18, surface: 'grass', alt: 356, slope: 0.1, oneWay: true, rating: 4, note: 'Highest strip in the country, uphill, one try', blend: 40, standing: 5, depot: { along: -20, across: 28 } },
  // the Harrow Badlands
  { id: 'redwater', name: 'Redwater', place: 'Copper smelter', x: 2700, z: -150, ...unit(1, -0.35), length: 220, width: 22, surface: 'gravel', alt: 62, slope: 0, oneWay: false, rating: 2, note: 'Hot ground, terraces either side', blend: 60, standing: 3, depot: { along: -70, across: 30 } },
  { id: 'mesa', name: 'Table Mesa', place: 'Survey camp', x: 2950, z: -1720, ...unit(Math.cos(0.35), Math.sin(0.35)), length: 210, width: 18, surface: 'gravel', alt: 196, slope: 0, oneWay: false, rating: 3, note: 'On top of the mesa, a drop off both ends', blend: 20, standing: 4, depot: { along: 20, across: 26 } },
  // the coast
  { id: 'port', name: 'Port Varrow', place: 'Harbour', x: 2860, z: 1790, ...unit(1, -0.55), length: 250, width: 26, surface: 'tarmac', alt: 6, slope: 0, oneWay: false, rating: 1, note: 'Long and flat, the sea off the east end', blend: 60, standing: 2, depot: { along: -90, across: 32 } },
  { id: 'skerry', name: 'Skerry Light', place: 'Lighthouse', x: 3345, z: 3135, ...unit(0.35, -1), length: 170, width: 18, surface: 'grass', alt: 15, slope: 0, oneWay: false, rating: 3, note: 'An island strip, across the wind off the sea', blend: 30, standing: 4, depot: { along: -30, across: -28 } },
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
  { id: 'forcefoot', x: -2016, z: -1329, ux: -0.97, uz: 0.23, note: 'The pool under the falls: the head of the river' },
  { id: 'port', x: 2530, z: 2066, ux: 0.85, uz: -0.53, note: 'The quay on the estuary, the sea beyond' },
  { id: 'skerry', x: 3184, z: 2940, ux: 0.63, uz: 0.78, note: 'Across open water down the buoyed channel' },
];

/**
 * A place freight comes from and goes to. Some have a landing strip, some a
 * yard on the road, some a beach on the water, some more than one: at those,
 * freight changes vehicles.
 */
export type PlaceId = StripId | 'village' | 'mine' | 'inn' | 'lowmoor' | 'birk' | 'forcefoot';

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
  ashby: { x: -2700, z: 420, road: 'Sealed road east to the airfield, the fell road north' },
  tarn: { x: -2610, z: -1580, road: 'Gravel down the Dale, or the track down past the falls' },
  redwater: { x: 2600, z: -40, road: 'Sealed road down the wash to Harrow Cross, the mine track west' },
  port: { x: 2640, z: 1990, road: 'Sealed road up the coast to Harrow Cross and the quarry' },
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
  { id: 'forcefoot', name: 'Force Foot', place: 'Boatyard', x: -2075, z: -1310, rating: 2, standing: 2, strip: null, yard: { x: -2085, z: -1290 }, road: 'Up the Dale from Ashby, or the track up past the falls', landing: landingOf('forcefoot') },
];

export const PLACE_BY_ID = Object.fromEntries(PLACES.map((p) => [p.id, p])) as Record<PlaceId, PlaceDef>;
/** A place from an id that came off a cargo tag (cargo knows places only by name). */
export const placeNamed = (id: string): PlaceDef => PLACE_BY_ID[id as PlaceId];

/** The yard a point is in, if any. */
export function yardAt(x: number, z: number, margin = 0): PlaceDef | null {
  for (const p of PLACES) if (p.yard && Math.hypot(x - p.yard.x, z - p.yard.z) <= YARD_RADIUS + margin) return p;
  return null;
}
