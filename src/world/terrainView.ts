/**
 * The country as it is drawn. Eight kilometres of ground is too much to build
 * on a phone at once, so it is drawn at two levels: the whole country from a
 * forty-metre grid, in blocks of four tiles a side, and the tiles round the
 * camera from the ten-metre grid the vehicles stand on. A block leaves a hole
 * where a near tile is drawn instead. Every tile hangs a short apron from its
 * edges, so where the two levels meet there is no crack to see through. The
 * water and the plants are drawn the same way, the plants only near.
 *
 * The working out (heights, colours, what grows where) is the survey's, done
 * on its own thread where there is one (survey.worker.ts); this only puts the
 * numbers into meshes, a few each frame, nearest first.
 */
import * as THREE from 'three';
import { snowy } from './snow';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp } from '../core/math';
import { adoptPlants, planted, plantsOf, type Plant } from './plants';
import { BLOCK, BLOCKS, TILE_COARSE, blockCells, packPlants, surveyBlock, surveyTile, unpackPlants, type Ground } from './survey';
import type { SurveyAnswer, SurveyJob } from './surveyJobs';
import { COARSE, COARSE_N, GRID, SIDE, TILE, TILE_CELLS, TILES, type HeightField } from './terrain';
import type { Water } from './water';
import { WORLD_HALF } from './worldData';

/** Within this of the camera a tile is drawn from the fine grid, and beyond the second it goes back to coarse (m). */
const FINE_IN = 1400;
const FINE_OUT = 1600;
/** Fine tiles further than this are let go (their heights stay: the vehicles may need them). */
const FINE_DROP = 2400;
/** Plants are drawn within this, and let go beyond the second. */
const PLANT_IN = 1400;
const PLANT_OUT = 1700;
/** Plants are drawn in blocks of this many tiles a side. */
const GROVE = 2;
/** How deep the apron under a tile's edge hangs (m). */
const APRON = 30;
/** A tile with ground this low anywhere on it has water drawn over it (m). */
const WET = 1.6;
/** Ground within this of the start is drawn fine and planted before the title shows; the rest of the country coarse (m). */
export const SETTLE = 600;
/** Questions out to the survey at once: few, so the nearest ground is always asked for next. */
const ASKING = 3;

/** Where the survey is done: on its own thread, or here, a little each frame. */
interface Surveyor {
  ask(job: SurveyJob): void;
  /** Answers come in here. */
  take(): SurveyAnswer[];
  /** Do some of the work now, if it is done here (ms). */
  work(budget: number): void;
}

function threaded(worker: Worker): Surveyor {
  const inbox: SurveyAnswer[] = [];
  worker.onmessage = (e: MessageEvent<SurveyAnswer>): void => void inbox.push(e.data);
  return {
    ask: (job) => worker.postMessage(job),
    take: () => inbox.splice(0),
    work: () => undefined,
  };
}

function local(): Surveyor {
  const jobs: SurveyJob[] = [];
  const inbox: SurveyAnswer[] = [];
  return {
    ask: (job) => void jobs.push(job),
    take: () => inbox.splice(0),
    work: (budget) => {
      const start = performance.now();
      while (jobs.length && performance.now() - start < budget) {
        const job = jobs.shift()!;
        if (job.kind === 'block') inbox.push({ kind: 'block', bi: job.bi, bj: job.bj, ground: surveyBlock(job.bi, job.bj) });
        else if (job.kind === 'tile') {
          const t = surveyTile(job.ti, job.tj);
          inbox.push({ kind: 'tile', ti: job.ti, tj: job.tj, heights: t.heights, ground: t.ground, plants: packPlants(t.plants) });
        }
      }
    },
  };
}

/** A grid's vertices hung with an apron round each square of cells: the indices of its tiles' parts, for picking. */
interface Grid {
  geo: THREE.BufferGeometry;
  /** For each tile in it (row by row), the triangles of its surface and of its apron. */
  parts: { cells: number[]; apron: number[] }[];
}

/**
 * Ground for a grid of `nx` by `nz` cells from (x0, z0), `step` apart, cut into squares of `cells` cells (its
 * tiles), heights read by `height(i, j)`, colours and normals from the survey. Each tile's apron is drawn from both
 * sides: whichever level is higher at a seam, the gap below it is closed.
 */
function groundGrid(x0: number, z0: number, nx: number, nz: number, step: number, cells: number, height: (i: number, j: number) => number, g: Ground): Grid {
  const v = nx + 1;
  const tx = Math.ceil(nx / cells);
  const tz = Math.ceil(nz / cells);
  const top = v * (nz + 1);
  const count = top + tx * tz * 4 * (cells + 1) * 2;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const k = j * v + i;
      pos[k * 3] = x0 + i * step;
      pos[k * 3 + 1] = height(i, j);
      pos[k * 3 + 2] = z0 + j * step;
    }
  nor.set(g.normals);
  col.set(g.colours);
  const parts: Grid['parts'] = [];
  let k = top;
  for (let b = 0; b < tz; b++)
    for (let a = 0; a < tx; a++) {
      const i0 = a * cells;
      const j0 = b * cells;
      const i1 = Math.min(nx, i0 + cells);
      const j1 = Math.min(nz, j0 + cells);
      const surface: number[] = [];
      for (let j = j0; j < j1; j++)
        for (let i = i0; i < i1; i++) {
          const p = j * v + i;
          surface.push(p, p + v, p + 1, p + 1, p + v, p + v + 1);
        }
      const apron: number[] = [];
      const edges: number[][] = [[], [], [], []];
      for (let i = i0; i <= i1; i++) {
        edges[0].push(j0 * v + i);
        edges[1].push(j1 * v + i);
      }
      for (let j = j0; j <= j1; j++) {
        edges[2].push(j * v + i0);
        edges[3].push(j * v + i1);
      }
      for (const edge of edges) {
        const base = k;
        for (const from of edge) {
          for (const drop of [0, APRON]) {
            pos.set([pos[from * 3], pos[from * 3 + 1] - drop, pos[from * 3 + 2]], k * 3);
            nor.set([nor[from * 3], nor[from * 3 + 1], nor[from * 3 + 2]], k * 3);
            col.set([col[from * 3] * 0.9, col[from * 3 + 1] * 0.9, col[from * 3 + 2] * 0.9], k * 3);
            k++;
          }
        }
        for (let t = 0; t < edge.length - 1; t++) {
          const p = base + t * 2;
          // both ways round: it is seen from whichever side the gap is
          apron.push(p, p + 1, p + 2, p + 2, p + 1, p + 3, p, p + 2, p + 1, p + 2, p + 3, p + 1);
        }
      }
      parts.push({ cells: surface, apron });
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, k * 3), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor.subarray(0, k * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col.subarray(0, k * 3), 3));
  geo.computeBoundingSphere();
  return { geo, parts };
}

/** Set a grid's triangles to these parts of it. */
function pick(geo: THREE.BufferGeometry, parts: readonly number[][]): void {
  let n = 0;
  for (const p of parts) n += p.length;
  const idx = new (geo.attributes.position.count > 65535 ? Uint32Array : Uint16Array)(n);
  let k = 0;
  for (const p of parts) {
    idx.set(p, k);
    k += p.length;
  }
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
}

/** Water over a grid: flat at the day's level, each vertex knowing the bed under it. */
function waterGrid(x0: number, z0: number, nx: number, nz: number, step: number, bedAt: (i: number, j: number) => number): THREE.BufferGeometry {
  const v = nx + 1;
  const pos = new Float32Array(v * (nz + 1) * 3);
  const bed = new Float32Array(v * (nz + 1));
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const k = j * v + i;
      pos[k * 3] = x0 + i * step;
      pos[k * 3 + 2] = z0 + j * step;
      bed[k] = bedAt(i, j);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('bed', new THREE.BufferAttribute(bed, 1));
  geo.computeBoundingSphere();
  return geo;
}

interface Tile {
  ti: number;
  tj: number;
  x0: number;
  z0: number;
  /** Is there water anywhere on it? */
  wet: boolean;
  asked: boolean;
  ground: Ground | null;
  fine: THREE.Mesh | null;
  water: THREE.Mesh | null;
  /** Drawn fine (its block leaves a hole for it). */
  near: boolean;
  /** Distance from the camera to the nearest point of the tile (m). */
  d: number;
  /** ... and to the nearest point of the grove it is planted in. */
  dg: number;
}

interface Block {
  bi: number;
  bj: number;
  asked: boolean;
  ground: Ground | null;
  mesh: THREE.Mesh | null;
  water: THREE.Mesh | null;
  parts: Grid['parts'];
  /** Its tiles, in the order of its parts. */
  tiles: Tile[];
  /** Which of its tiles were left out, last time its triangles were picked. */
  holes: string;
  d: number;
}

interface Grove {
  gi: number;
  gj: number;
  tiles: Tile[];
  group: THREE.Group | null;
  d: number;
}

function colored(geo: THREE.BufferGeometry, r: number, g: number, b: number): THREE.BufferGeometry {
  const n = geo.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set([r, g, b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return geo;
}

/** The things the land grows: one shape for each, instanced, coloured per plant. */
function shapes() {
  const tree = mergeGeometries([colored(new THREE.CylinderGeometry(0.1, 0.14, 0.25, 5).translate(0, 0.12, 0), 0.35, 0.26, 0.18), colored(new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0), 1, 1, 1)], false);
  // (merging needs both parts non-indexed: the icosahedron already is)
  const leafy = mergeGeometries([colored(new THREE.CylinderGeometry(0.06, 0.09, 0.45, 5).translate(0, 0.22, 0).toNonIndexed(), 0.36, 0.27, 0.18), colored(new THREE.IcosahedronGeometry(0.42, 0).translate(0, 0.62, 0), 1, 1, 1)], false);
  if (!tree || !leafy) throw new Error('plant shapes failed to merge');
  return {
    tree,
    leafy,
    hedge: new THREE.IcosahedronGeometry(0.5, 0).translate(0, 0.4, 0),
    boulder: new THREE.DodecahedronGeometry(1, 0),
    // (each holds the winter's snow on what faces the sky: a fir's cone at a slant, a broadleaf's crown less)
    treeMat: carrying(new THREE.MeshLambertMaterial({ vertexColors: true }), 0.42),
    leafyMat: carrying(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), 0.6),
    flatMat: carrying(new THREE.MeshLambertMaterial({ flatShading: true }), 0.55),
  };
}

function carrying<M extends THREE.Material>(m: M, hold: number): M {
  snowy(m, hold);
  return m;
}

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);
const p3 = new THREE.Vector3();
const s3 = new THREE.Vector3();
const tint = new THREE.Color();
const dark = new THREE.Color(0x2d5428);
const light = new THREE.Color(0x5a8a3a);
const autumn = new THREE.Color(0x8a7a30);
const jitter = (hex: number, k: number, j: number, out: THREE.Color): THREE.Color => out.setHex(hex).multiplyScalar(1 - j / 2 + k * j);

function instances(geo: THREE.BufferGeometry, material: THREE.Material, list: readonly Plant[], scale: (p: Plant) => [number, number, number], colour: (p: Plant, out: THREE.Color) => THREE.Color, sink = 0): THREE.InstancedMesh | null {
  if (!list.length) return null;
  const mesh = new THREE.InstancedMesh(geo, material, list.length);
  list.forEach((p, i) => {
    q.setFromAxisAngle(up, p.turn);
    m4.compose(p3.set(p.x, p.y - sink, p.z), q, s3.set(...scale(p)));
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, colour(p, tint));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** How far a point is from a square (0 inside it). */
const gap = (x: number, z: number, x0: number, z0: number, size: number): number => Math.hypot(Math.max(x0 - x, 0, x - (x0 + size)), Math.max(z0 - z, 0, z - (z0 + size)));

export class TerrainView {
  readonly group = new THREE.Group();
  private readonly tiles: Tile[] = [];
  private readonly blocks: Block[] = [];
  private readonly groves: Grove[] = [];
  private readonly material = carrying(new THREE.MeshLambertMaterial({ vertexColors: true }), 0.72);
  private readonly kinds = shapes();
  private readonly surveyor: Surveyor;
  private asking = 0;
  /** What has been built since the page opened, and (`near`, `planted`) what is standing now, for the performance readout. */
  readonly stats = { fine: 0, blocks: 0, groves: 0, surveyed: 0, near: 0, planted: 0 };

  constructor(
    private readonly hf: HeightField,
    private readonly water: Water,
    worker?: Worker,
  ) {
    const wide = hf.coarse();
    this.surveyor = worker ? threaded(worker) : local();
    if (worker) worker.postMessage({ kind: 'coarse', wide: wide.slice() } satisfies SurveyJob);
    for (let tj = 0; tj < TILES; tj++)
      for (let ti = 0; ti < TILES; ti++) {
        // wet if the coarse grid dips low anywhere on it or a sample beyond its edge
        let low = Infinity;
        for (let j = Math.max(0, tj * TILE_COARSE - 1); j <= Math.min(COARSE_N - 1, (tj + 1) * TILE_COARSE + 1); j++)
          for (let i = Math.max(0, ti * TILE_COARSE - 1); i <= Math.min(COARSE_N - 1, (ti + 1) * TILE_COARSE + 1); i++) low = Math.min(low, wide[j * COARSE_N + i]);
        this.tiles.push({ ti, tj, x0: -WORLD_HALF + ti * TILE, z0: -WORLD_HALF + tj * TILE, wet: low < WET, asked: false, ground: null, fine: null, water: null, near: false, d: Infinity, dg: Infinity });
      }
    const tile = (ti: number, tj: number): Tile | null => (ti < TILES && tj < TILES ? this.tiles[tj * TILES + ti] : null);
    const square = (i0: number, j0: number, n: number): Tile[] => {
      const out: Tile[] = [];
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const t = tile(i0 + i, j0 + j);
          if (t) out.push(t);
        }
      return out;
    };
    for (let bj = 0; bj < BLOCKS; bj++) for (let bi = 0; bi < BLOCKS; bi++) this.blocks.push({ bi, bj, asked: false, ground: null, mesh: null, water: null, parts: [], tiles: square(bi * BLOCK, bj * BLOCK, BLOCK), holes: '', d: Infinity });
    const G = Math.ceil(TILES / GROVE);
    for (let gj = 0; gj < G; gj++) for (let gi = 0; gi < G; gi++) this.groves.push({ gi, gj, tiles: square(gi * GROVE, gj * GROVE, GROVE), group: null, d: Infinity });
  }

  // ---------------- building
  private blockMesh(b: Block): void {
    const wide = this.hf.coarse();
    const ci = b.bi * BLOCK * TILE_COARSE;
    const cj = b.bj * BLOCK * TILE_COARSE;
    const nx = blockCells(b.bi);
    const nz = blockCells(b.bj);
    const at = (i: number, j: number): number => wide[clamp(cj + j, 0, COARSE_N - 1) * COARSE_N + clamp(ci + i, 0, COARSE_N - 1)];
    const x0 = -WORLD_HALF + ci * COARSE;
    const z0 = -WORLD_HALF + cj * COARSE;
    const grid = groundGrid(x0, z0, nx, nz, COARSE, TILE_COARSE, at, b.ground!);
    b.parts = grid.parts;
    b.mesh = new THREE.Mesh(grid.geo, this.material);
    b.mesh.name = 'terrain';
    this.group.add(b.mesh);
    if (b.tiles.some((t) => t.wet)) {
      b.water = new THREE.Mesh(waterGrid(x0, z0, nx, nz, COARSE, at), this.water.material);
      b.water.name = 'water';
      this.group.add(b.water);
    }
    b.holes = '-';
    b.ground = null;
    this.stats.blocks++;
  }

  /** Leave out of a block the tiles drawn fine. */
  private holesIn(b: Block): void {
    if (!b.mesh) return;
    const holes = b.tiles.map((t) => (t.near ? 1 : 0)).join('');
    if (holes === b.holes) return;
    b.holes = holes;
    pick(b.mesh.geometry, b.tiles.flatMap((t, k) => (t.near ? [] : [b.parts[k].cells, b.parts[k].apron])));
    if (b.water) pick(b.water.geometry, b.tiles.flatMap((t, k) => (t.near || !t.wet ? [] : [b.parts[k].cells])));
  }

  private fineMesh(t: Tile): void {
    const h = this.hf.tile(t.ti, t.tj);
    const at = (i: number, j: number): number => h[(j + 1) * SIDE + (i + 1)];
    const grid = groundGrid(t.x0, t.z0, TILE_CELLS, TILE_CELLS, GRID, TILE_CELLS, at, t.ground!);
    pick(grid.geo, [grid.parts[0].cells, grid.parts[0].apron]);
    t.fine = new THREE.Mesh(grid.geo, this.material);
    t.fine.name = 'terrain';
    this.group.add(t.fine);
    if (t.wet) {
      const geo = waterGrid(t.x0, t.z0, TILE_CELLS, TILE_CELLS, GRID, at);
      pick(geo, [grid.parts[0].cells]);
      t.water = new THREE.Mesh(geo, this.water.material);
      t.water.name = 'water';
      this.group.add(t.water);
    }
    t.ground = null;
    this.stats.fine++;
  }

  private groveOf(g: Grove): void {
    const all = { trees: [] as Plant[], broadleaf: [] as Plant[], hedges: [] as Plant[], boulders: [] as Plant[] };
    for (const t of g.tiles) {
      const p = plantsOf(t.ti, t.tj);
      all.trees.push(...p.trees);
      all.broadleaf.push(...p.broadleaf);
      all.hedges.push(...p.hedges);
      all.boulders.push(...p.boulders);
    }
    const s = this.kinds;
    const group = new THREE.Group();
    for (const m of [
      instances(s.tree, s.treeMat, all.trees, (x) => [x.w, x.h, x.w], (x, c) => c.copy(dark).lerp(light, x.tint).lerp(autumn, x.autumn ? 0.6 : 0).multiplyScalar(0.85 + 0.3 * x.d), 0.3),
      instances(s.leafy, s.leafyMat, all.broadleaf, (x) => [x.w, x.h, x.w], (x, c) => jitter(x.autumn ? 0x8a8a34 : 0x4f7a30, x.tint, 0.35, c)),
      instances(s.hedge, s.flatMat, all.hedges, (x) => [x.w, x.h, x.w], (x, c) => jitter(0x3f6a2c, x.tint, 0.3, c)),
      instances(s.boulder, s.flatMat, all.boulders, (x) => [x.w, x.h, x.w * 1.1], (x, c) => jitter(0x8a8378, x.tint, 0.3, c)),
    ])
      if (m) group.add(m);
    g.group = group;
    this.group.add(group);
    this.stats.groves++;
  }

  private drop(o: THREE.Object3D | null): null {
    if (!o) return null;
    this.group.remove(o);
    o.traverse((x) => {
      if (x instanceof THREE.InstancedMesh) x.dispose();
      else if (x instanceof THREE.Mesh) x.geometry.dispose();
    });
    return null;
  }

  // ---------------- each frame
  private receive(): void {
    for (const a of this.surveyor.take()) {
      this.asking--;
      if (a.kind === 'block') this.blocks[a.bj * BLOCKS + a.bi].ground = a.ground;
      else {
        this.hf.adopt(a.ti, a.tj, a.heights);
        adoptPlants(a.ti, a.tj, unpackPlants(a.plants));
        this.tiles[a.tj * TILES + a.ti].ground = a.ground;
        this.stats.surveyed++;
      }
    }
  }

  /**
   * Ask for what is wanted next: the block underfoot, then the near ground fine, then the whole country coarse (so
   * there is never a hole to the horizon), then the rest of the fine ground; nearest first within each.
   */
  private ask(): void {
    if (this.asking >= ASKING) return;
    const want: { d: number; job: SurveyJob; done: () => void }[] = [];
    const FAR = 1e6;
    for (const b of this.blocks) if (!b.asked) want.push({ d: b.d === 0 ? 0 : 2 * FAR + b.d, job: { kind: 'block', bi: b.bi, bj: b.bj }, done: () => (b.asked = true) });
    for (const t of this.tiles)
      if (!t.asked && !t.fine && (t.d < FINE_IN || t.dg < PLANT_IN)) want.push({ d: (Math.min(t.d, t.dg) < SETTLE ? FAR : 3 * FAR) + t.d, job: { kind: 'tile', ti: t.ti, tj: t.tj }, done: () => (t.asked = true) });
    want.sort((a, b) => a.d - b.d);
    for (const w of want) {
      if (this.asking >= ASKING) break;
      this.surveyor.ask(w.job);
      w.done();
      this.asking++;
    }
  }

  /**
   * Bring the drawing round the camera up to date: what is near drawn fine and planted, the rest coarse. Builds go
   * nearest first, for no longer than `budget` milliseconds.
   */
  update(x: number, z: number, budget = 4): void {
    const start = performance.now();
    this.receive();
    for (const t of this.tiles) t.d = gap(x, z, t.x0, t.z0, TILE);
    for (const b of this.blocks) b.d = gap(x, z, -WORLD_HALF + b.bi * BLOCK * TILE, -WORLD_HALF + b.bj * BLOCK * TILE, BLOCK * TILE);
    for (const g of this.groves) {
      g.d = gap(x, z, -WORLD_HALF + g.gi * GROVE * TILE, -WORLD_HALF + g.gj * GROVE * TILE, GROVE * TILE);
      for (const t of g.tiles) t.dg = g.d;
    }
    this.ask();
    this.surveyor.work(budget);
    this.receive();

    // what to build, nearest first
    const jobs: { d: number; run: () => void }[] = [];
    for (const b of this.blocks) if (b.ground && !b.mesh) jobs.push({ d: b.d, run: () => this.blockMesh(b) });
    for (const t of this.tiles) if (t.ground && !t.fine) jobs.push({ d: t.d, run: () => this.fineMesh(t) });
    for (const g of this.groves) if (!g.group && g.d < PLANT_IN && g.tiles.every((t) => planted(t.ti, t.tj))) jobs.push({ d: g.d + 1, run: () => this.groveOf(g) });
    jobs.sort((a, b) => a.d - b.d);
    for (const j of jobs) {
      if (performance.now() - start > budget) break;
      j.run();
    }

    // let go of what is far behind, and draw each tile at one level
    for (const t of this.tiles) {
      if (t.fine && t.d > FINE_DROP) {
        t.fine = this.drop(t.fine);
        t.water = this.drop(t.water);
        // (asked for again if it comes back: the survey still has its heights and its plants)
        t.asked = false;
      }
      t.near = !!t.fine && t.d < (t.near ? FINE_OUT : FINE_IN);
      if (t.fine) t.fine.visible = t.near;
      if (t.water) t.water.visible = t.near;
    }
    for (const g of this.groves) if (g.group && g.d > PLANT_OUT) g.group = this.drop(g.group);
    for (const b of this.blocks) this.holesIn(b);
    this.stats.near = this.tiles.reduce((n, t) => n + (t.fine ? 1 : 0), 0);
    this.stats.planted = this.groves.reduce((n, g) => n + (g.group ? 1 : 0), 0);
  }

  /** Is everything round this point drawn yet: every block, and fine and planted within `near` metres? */
  settled(x: number, z: number, near = SETTLE): boolean {
    const grove = (g: Grove): number => gap(x, z, -WORLD_HALF + g.gi * GROVE * TILE, -WORLD_HALF + g.gj * GROVE * TILE, GROVE * TILE);
    return this.blocks.every((b) => b.mesh) && this.tiles.every((t) => gap(x, z, t.x0, t.z0, TILE) >= near || t.near) && this.groves.every((g) => grove(g) >= near || g.group);
  }

  /** Build everything round a point now (where the survey is done here: the tests, a browser with no workers). */
  warm(x: number, z: number, near = FINE_IN): void {
    for (let k = 0; k < 1000 && !this.settled(x, z, near); k++) this.update(x, z, Infinity);
  }
}
