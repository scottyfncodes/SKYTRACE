/**
 * The country as the minimap shows it: the ground painted once from the
 * height field (water, forest, snow, the badlands' rust and the moor's
 * heather, lit from the north-west), and the roads kept as paths in world
 * metres so they stay sharp however close the map is drawn.
 */
import { clamp, lerp } from '../core/math';
import { badlandsAt, beyond, forestAt, getHeightField, getRoads, rangeAt } from '../world/terrain';
import { BECK_HALF, beckCourse, halfWidth, riverCourse } from '../world/river';
import { LAKE, TARN, WORLD_HALF, type RoadSurface } from '../world/worldData';

let paths: { surface: RoadSurface; path: Path2D }[] | null = null;
export const ROAD_INK: Record<RoadSurface, string> = { sealed: '#f3ecd8', gravel: '#e0cfa2', dirt: '#b99766' };

/**
 * The painted sheets: the whole country at about 16 m a pixel, and the valley and the
 * country just round it at about 5.6 m, for the close views there.
 */
const SHEETS = {
  country: { x0: -WORLD_HALF, z0: -WORLD_HALF, span: WORLD_HALF * 2, px: 512 },
  valley: { x0: -1600, z0: -1600, span: 3200, px: 576 },
} as const;
type SheetId = keyof typeof SHEETS;

/** A sheet being painted a few rows at a time, so the painting never holds up a frame for long. */
class Sheet {
  readonly canvas = document.createElement('canvas');
  private readonly img: ImageData;
  private row = 0;

  constructor(private readonly at: (typeof SHEETS)[SheetId]) {
    this.canvas.width = this.canvas.height = at.px;
    this.img = this.canvas.getContext('2d')!.createImageData(at.px, at.px);
  }

  get done(): boolean {
    return this.row >= this.at.px;
  }

  /** Paint rows until `until` (a performance.now() time) or the end. */
  paint(until = Infinity): void {
    const { x0, z0, span, px } = this.at;
    const hf = getHeightField();
    const step = span / px;
    const d = this.img.data;
    while (this.row < px && performance.now() < until) {
      const j = this.row++;
      for (let i = 0; i < px; i++) {
        const x = x0 + (i + 0.5) * step;
        const z = z0 + (j + 0.5) * step;
        const k = (j * px + i) * 4;
        groundInk(hf, x, z, Math.max(step, 30), d, k);
      }
    }
    if (this.done) this.canvas.getContext('2d')!.putImageData(this.img, 0, 0);
  }
}

const sheets: Partial<Record<SheetId, Sheet>> = {};
const sheet = (id: SheetId): Sheet => (sheets[id] ??= new Sheet(SHEETS[id]));

/** Get on with painting the map sheets for a few milliseconds (true when they are all done). */
export function paintMaps(ms: number): boolean {
  const until = performance.now() + ms;
  for (const id of ['country', 'valley'] as const) {
    sheet(id).paint(until);
    if (!sheet(id).done) return false;
  }
  return true;
}

/** Draw a window on the country into a canvas `size` pixels square, from the sharpest sheet that covers it. */
export function drawGround(ctx: CanvasRenderingContext2D, w: MapWindow, size: number): void {
  const v = SHEETS.valley;
  const id: SheetId = w.x0 >= v.x0 && w.z0 >= v.z0 && w.x0 + w.span <= v.x0 + v.span && w.z0 + w.span <= v.z0 + v.span ? 'valley' : 'country';
  const sh = sheet(id);
  if (!sh.done) sh.paint();
  const at = SHEETS[id];
  const k = at.px / at.span;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sh.canvas, (w.x0 - at.x0) * k, (w.z0 - at.z0) * k, w.span * k, w.span * k, 0, 0, size, size);
}

/** The colour of the ground at a point as the map shows it, into `d` at `k`: lit from the north-west. */
function groundInk(hf: ReturnType<typeof getHeightField>, x: number, z: number, step: number, d: Uint8ClampedArray, k: number): void {
  const h = hf.coarseSample(x, z);
  // lit from the north-west, measured across more than a cell of the height grid so the light runs smooth
  const shade = clamp(1 + (hf.coarseSample(x - step, z - step) - hf.coarseSample(x + step, z + step)) * 0.015, 0.7, 1.25);
  const out = beyond(x, z);
  let r: number, g: number, b: number;
  if (h < 0.5) [r, g, b] = [74, 168, 222];
  else {
    // the same stops as the ground itself: green low ground, olive upland, grey crest, then snow
    const up = clamp(h / 117, 0, 1);
    const crest = clamp((h - 150) / 80, 0, 1);
    r = lerp(lerp(120, 181, up), 156, crest);
    g = lerp(lerp(190, 181, up), 151, crest);
    b = lerp(lerp(95, 106, up), 143, crest);
    if (out > 0) {
      // the districts as they read from the air: rust badlands, tawny fell, heather moor
      const bad = badlandsAt(x, z) * out;
      const fell = rangeAt(x, z) * out * clamp((h - 120) / 90, 0, 1) * 0.7;
      const moor = clamp((-x - 3150) / 500, 0, 1) * out * 0.6;
      r += (196 - r) * bad + (176 - r) * fell + (142 - r) * moor;
      g += (138 - g) * bad + (160 - g) * fell + (118 - g) * moor;
      b += (92 - b) * bad + (112 - b) * fell + (112 - b) * moor;
    }
    // snow as the ground wears it: lower on the basin's own Kell than on the range's tops
    const snow = clamp((h - (320 + 105 * out)) / 45, 0, 1);
    r = lerp(r, 245, snow);
    g = lerp(g, 248, snow);
    b = lerp(b, 252, snow);
    const f = forestAt(x, z, h);
    r -= f * 55;
    g -= f * 40;
    b -= f * 40;
  }
  d[k] = clamp(r * shade, 0, 255);
  d[k + 1] = clamp(g * shade, 0, 255);
  d[k + 2] = clamp(b * shade, 0, 255);
  d[k + 3] = 255;
}

let water: Path2D | null = null;
export const WATER_INK = '#4aa8de';

/**
 * The fresh water as shapes in world metres: the river between its banks (narrowing at the Narrows,
 * opening at the estuary), the Beck, the lake and the tarn. Drawn over the painted ground so the
 * water is as sharp as the roads however close the map is.
 */
export function waterPath(): Path2D {
  if (water) return water;
  const w = new Path2D();
  for (const [pts, half] of [[riverCourse(), (s: number) => halfWidth(s)], [beckCourse(), () => BECK_HALF]] as const) {
    pts.forEach((p, i) => (i ? w.lineTo(p.x - p.tz * half(p.s), p.z + p.tx * half(p.s)) : w.moveTo(p.x - p.tz * half(p.s), p.z + p.tx * half(p.s))));
    for (let i = pts.length - 1; i >= 0; i--) w.lineTo(pts[i].x + pts[i].tz * half(pts[i].s), pts[i].z - pts[i].tx * half(pts[i].s));
    w.closePath();
  }
  w.moveTo(LAKE.x + LAKE.r, LAKE.z);
  w.arc(LAKE.x, LAKE.z, LAKE.r, 0, Math.PI * 2);
  w.moveTo(TARN.x + TARN.r, TARN.z);
  w.arc(TARN.x, TARN.z, TARN.r, 0, Math.PI * 2);
  water = w;
  return w;
}

/** Every road as a path in world metres (x east, z south), by what it is made of. */
export function roadPaths(): readonly { surface: RoadSurface; path: Path2D }[] {
  if (paths) return paths;
  paths = getRoads().roads.map((r) => {
    const path = new Path2D();
    r.st.forEach((p, i) => (i ? path.lineTo(p.x, p.z) : path.moveTo(p.x, p.z)));
    return { surface: r.def.surface, path };
  });
  return paths;
}

/** A square window on the country: `span` metres across, its north-west corner at (x0, z0). */
export interface MapWindow {
  x0: number;
  z0: number;
  span: number;
}

/**
 * Where the minimap looks: `span` metres across, a little ahead of the vehicle so more of
 * the way on shows than the way back, and kept inside the country.
 */
export function mapWindow(x: number, z: number, yaw: number, span: number): MapWindow {
  const ahead = span * 0.18;
  const cx = clamp(x - Math.sin(yaw) * ahead, -WORLD_HALF + span / 2, WORLD_HALF - span / 2);
  const cz = clamp(z - Math.cos(yaw) * ahead, -WORLD_HALF + span / 2, WORLD_HALF - span / 2);
  return { x0: cx - span / 2, z0: cz - span / 2, span };
}

/**
 * Where a point off the window shows on its rim: on the line from the window's centre toward it,
 * where that line leaves a box `side` (a share of the width) in from the left and right and the top,
 * and `foot` up from the bottom, with the bearing it lies on (0 north, clockwise). Null when the
 * point is inside that box, on the map for anyone to see.
 */
export function rimPoint(w: MapWindow, x: number, z: number, side: number, foot = side): { u: number; v: number; angle: number } | null {
  const du = (x - w.x0) / w.span - 0.5;
  const dv = (z - w.z0) / w.span - 0.5;
  // how far along the line to the point the box's edge is (1: at the point)
  const tu = du > 0 ? (0.5 - side) / du : du < 0 ? (side - 0.5) / du : Infinity;
  const tv = dv > 0 ? (0.5 - foot) / dv : dv < 0 ? (side - 0.5) / dv : Infinity;
  const t = Math.min(tu, tv);
  if (t >= 1) return null;
  return { u: 0.5 + du * t, v: 0.5 + dv * t, angle: Math.atan2(du, -dv) };
}
