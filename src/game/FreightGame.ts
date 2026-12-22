/**
 * The game: an aeroplane, a flatbed, a scow, and a valley waiting on its freight.
 *
 *   board   at a place: pick the vehicle, take freight, place it, strap it, read the run, the road or the water
 *   trip    fly it, drive it or run it there: nothing stops until the wheels have stopped or the bow is on the sand
 *   paper   the receipt for an arrival, or the bill for a wreck
 *
 * The rules live in pure modules (the aeroplane, the truck, the scow, the
 * hold, the jobs, the ledger, the weather, the roads, the river); this file
 * wires them to the scene, the controls and the screens.
 */
import * as THREE from 'three';
import { Audio } from '../core/audio';
import { Input } from '../core/input';
import { clamp, damp, headingDeg, lerp } from '../core/math';
import { loadPrefs, savePrefs, type Prefs } from '../core/settings';
import { RUINED, cells, settleHold, shiftTo, stepHold, stow, toggleStrap, trimOf, type HoldEvent, type Item } from '../freight/cargo';
import { VEHICLE_NAME, boatTuneOf, buy, canSwitch, holdOf, loadCompany, newCompany, pickUp, saveCompany, setDown, standingOf, standingTitle, switchVehicle, truckTuneOf, tuneOf, type Company, type UpgradeId } from '../freight/company';
import { FOOTING, SURFACE_WORD, arrival, departure, footing, groundAt, groundWord } from '../freight/field';
import { firstStop, journey, nextStop, offersAt, openPlaces, roadStop, servedBy, serves, type Vehicle } from '../freight/jobs';
import { TOW, closeDay, loseLoad, settle, settleRoad, settleWater, tow, wreck, type FlightLog } from '../freight/ledger';
import { helmsman, onWay, reachName, shortOf, waterEnv, waterLimit } from '../freight/pilotage';
import { bendLimit, chauffeur, stretches, type Stretch } from '../freight/route';
import { airAt, chopHeight, chopWord, compass, kmh, meanWind, wetness, windAt, type Sky, type Wind } from '../freight/weather';
import { DAWN, DUSK, KEEP, MIN_PER_SEC, TOW_TIME, TURNAROUND, WRECK_TIME, canLeave, daylight, hhmm, levelAt, outlook, skyAt } from '../freight/day';
import { BY, renderBoard, renderWorkshop } from '../ui/board';
import { $, clock, money } from '../ui/dom';
import { Hud, LEAN_WARN, THIN, TOUCH, type HudModel } from '../ui/hud';
import { paintMaps } from '../ui/map';
import { DISTRICT, countryHtml, drawChart, inValley, pickPlace, placeSheet, placesIn, type ChartView } from '../ui/chart';
import { countryLine, isWorking } from '../freight/stock';
import { isBuilt, madeOn } from '../freight/works';
import { showBill, showBook, showLedger, showReceipt } from '../ui/paper';
import { SCOW, afloat, draughtOf, stepBoat, trimOf as floatsAt, type BoatEnv, type BoatInput, type BoatState } from '../vehicle/boat';
import { loadSize } from '../vehicle/deckLoad';
import { HeronMesh } from '../vehicle/heronMesh';
import { BRAKE_AT, GEAR, HERON, parked, speeds, stepPlane, type PlaneEnv, type PlaneInput, type PlaneState } from '../vehicle/plane';
import { FLATBED, parkedTruck, stepTruck, type TruckEnv, type TruckInput, type TruckState } from '../vehicle/truck';
import { ScowMesh } from '../vehicle/scowMesh';
import { TruckMesh } from '../vehicle/truckMesh';
import { nearOnly, rebake } from '../world/bake';
import { buildCountryside } from '../world/countryside';
import { Dust } from '../world/dust';
import { Ground, type GroundKind } from '../world/ground';
import { buildLandings, type LandingView } from '../world/landingsView';
import { buildLandmarks, type Landmarks } from '../world/landmarks';
import { aboard, buildShip, type Ship } from '../world/ship';
import { PHRASES, ambienceOf } from '../world/soundscape';
import { SNOW, settleSnow } from '../world/snow';
import { Traffic, lanesOf } from '../world/traffic';
import { RUN_LANES, endRun, hireRun, runKit, runOffer, runWords } from '../freight/runs';
import { trialWinter } from '../freight/trial';
import { STORE, buildStore, isWinter, keptOf, storeCost, winterLine } from '../freight/winter';
import { buildProps, updateProps, type WorldProps } from '../world/props';
import { buildWindows, easeTo, vigours, type WindowView } from '../world/life';
import { treeTop } from '../world/plants';
import { BODY, solidAt, solidTop } from '../world/solids';
import { Rain } from '../world/rain';
import { BEACH_GRADE, OFFING, atSea, landingAt, openWater, passage, passageFrom, wayLength } from '../world/river';
import type { RoadNetwork, Station } from '../world/roads';
import { buildRoads, buildYards, type YardView } from '../world/roadsView';
import { createScene, type SceneBundle } from '../world/scene';
import { GroundShadow } from '../world/shadow';
import { buildStrips, type StripView } from '../world/strips';
import { getRoads } from '../world/terrain';
import { Foam } from '../world/water';
import { HOME, PLACE_BY_ID, STRIPS, YARD_RADIUS, stripAt, stripDistance, stripNamed, stripYaw, yardAt, type LandingDef, type PlaceDef, type PlaceId, type StripDef, type StripId, type Surface } from '../world/worldData';
import { ChaseCamera, type Followed } from './camera';
import { PerfReadout } from '../ui/perf';
import { BRAKE_BAND, ROAD_BAND, WATER_BAND, leverToPedals, leverToTelegraph, leverToThrottle, pedalsToLever, telegraphToLever, throttleToLever } from './lever';

type Mode = 'title' | 'board' | 'trip' | 'paper';

const DUST: Record<Surface | 'open', number> = { tarmac: 0xc4c4bd, gravel: 0xcfc6b2, grass: 0xb4ba92, sand: 0xe9dfb8, open: 0xbdb48f };
/** What the truck's wheels throw up, by what they are on; in the wet it is spray. */
const ROAD_DUST: Record<GroundKind, number> = { sealed: 0xd6d6cf, gravel: 0xcfc6b2, dirt: 0xb59a72, grass: 0xb4ba92, sand: 0xe9dfb8, water: 0xeaf4f8 };
const SPRAY = 0xdfe8ec;
/** Arrive harder than this and the undercarriage wants paying for (m/s). */
const WEAR_FROM = 1.7;
/** A stop is graded on the braking from this speed down (m/s). */
const STOP_FROM = 8;
/** A truck stops on the road for all sorts of reasons, and a boat touches bottom: a tow is only offered once it has sat this long, seconds. */
const TOW_AFTER = 4;
const NOWHERE: ReadonlySet<PlaceId> = new Set();
/** The longest the title waits for the ground round home to be drawn (s). */
const BOOT_WAIT = 8;
/**
 * The patch (m) the places are merged on across their builders. All of it together is about fifty thousand
 * triangles, so it is cheaper on a phone to draw a little off screen than to make another call.
 */
const REBAKE_PATCH = 1000;

export class FreightGame {
  private readonly bundle: SceneBundle;
  private readonly roads: RoadNetwork;
  private readonly ground: Ground;
  private readonly strips: StripView;
  private readonly yards: YardView;
  private readonly landings: LandingView;
  /** The world's built things, baked: their small pieces are drawn only near the camera. */
  private readonly built: THREE.Object3D[];
  private readonly props: WorldProps;
  /** Every house's windows, lit after dark as much as its place is working. */
  private readonly windows: WindowView;
  /** How much each place shows it is working, easing to what its stock says (life.ts); null until first drawn. */
  private shown: Record<PlaceId, number> | null = null;
  private readonly landmarks: Landmarks;
  private readonly ship: Ship;
  /** The country's lorries and boats, and the outfit's own runs. */
  private readonly traffic = new Traffic();
  /** What the traffic was last set from, to set it again only when that changes. */
  private trafficFrom = '';
  /** When the ship cast off today (this.t), to watch her go: null if she has not, or sailed before a reload. */
  private sailedAt: number | null = null;
  private readonly heron = new HeronMesh();
  private readonly rig = new TruckMesh();
  private readonly scow = new ScowMesh();
  private readonly foam = new Foam();
  private readonly shadow: GroundShadow;
  private readonly rigShadow: GroundShadow;
  private readonly dust = new Dust(28);
  private readonly rain = new Rain();
  /** Freight that left the bed, lying where it fell until the next board. */
  private readonly spilled: THREE.Mesh[] = [];
  private spills = 0;
  private readonly cam = new ChaseCamera();
  private readonly input: Input;
  private readonly audio = new Audio();
  private readonly hud = new Hud();
  private readonly env: PlaneEnv;
  private readonly truckEnv: TruckEnv;
  private readonly height: (x: number, z: number) => number;
  /** The water as the scow feels it today, and how high the river stands (m above the ordinary). */
  private waterEnv!: BoatEnv;
  private level = 0;
  private mapsPainted = false;
  private chart: { view: ChartView; selected: PlaceId } = { view: 'country', selected: HOME };
  private prefs: Prefs;
  private company: Company;

  private mode: Mode = 'title';
  private paused = false;
  private last = 0;
  private t = 0;
  private frames = 0;
  /** 0 by day .. 1 once it is dark, at the hour last lit. */
  private night = 0;

  private plane: PlaneState;
  private truck: TruckState;
  private boat: BoatState;
  private sky!: Sky;
  /** Seconds into this leg: the gusts run on it. */
  private legT = 0;
  private offers: Item[] = [];
  private selected: number | null = null;
  private refusal = '';

  private stopped = 0;
  private crashT = 0;
  private start = { x: 0, z: 0 };
  /** The place the destination plate is held on (null: the nearest one freight is going to). */
  private pinned: PlaceId | null = null;
  private frightened = new Set<number>();
  private dustClock = 0;

  // in the air
  private log: FlightLog = { airTime: 0, worst: null, bounces: 0 };
  private flown = false;
  private cruiseT = 0;

  // on the road
  private driveT = 0;
  /** Braking, smoothed (m/s²), and the hardest of it on the way into this stop. */
  private decel = 0;
  private stopPeak = 0;
  /** The keyboard's pedals: they come on over most of a second, so a tap is a touch and not all of it. */
  private gas = 0;
  private foot = 0;
  /** Reverse is a fresh pull once it has stopped, never the end of a braking. */
  private reverseArmed = false;
  private stuckT = 0;
  private scrapeT = 0;
  private emptyOut = false;
  /** The road to the destination: the stations for the map, the stretches for the speed the bends allow, and the heading to follow now. */
  private route: Station[] = [];
  private way: Stretch[] = [];
  private routeClock = 0;
  private limit = Infinity;
  private bearing = 0;

  // on the water
  private runT = 0;
  /** How fast she met the beach she is on (null: she has not met one). */
  private touch: number | null = null;
  /** The engine lever as the keys have left it (-1 full astern .. 1 full ahead), and whether it is resting in the stop notch. */
  private tele = 0;
  private notch = false;
  /** The deep water to the destination, how fast the bends ahead of her allow, and how far is left of it (m). */
  private course: { x: number; z: number }[] = [];
  private bendLimit = Infinity;
  private left = Infinity;
  private waterFar = new Map<PlaceId, number>();
  /** How far she has gone down (m), and the clocks the foam is laid by. */
  private sunk = 0;
  private wakeAt = 0;
  private fleckClock = 0;

  /** Scripted hands, for tests in the browser. */
  private qaInput: Partial<PlaneInput> | null = null;
  private qaDrive: Partial<TruckInput> | null = null;
  private qaSail: Partial<BoatInput> | null = null;
  private hired = false;
  /** The first spring's ledger is up: the outfit's book comes after it. */
  private book = false;
  /** Trying the winter: nothing is saved. */
  private readonly trial: boolean;
  /** The lying snow last frame (-1: not drawn yet, so it is set, not eased). */
  private snowAt = -1;
  /** The way a hired helmsman is following, and the landing it ends on. */
  private laid: { to: LandingDef; way: { x: number; z: number }[] } | null = null;
  /** The time of day under way (minutes after midnight), and whether dusk has been called on this leg. */
  private clock = DAWN;
  private dusked = false;
  /** Still drawing the ground round home, behind the loading card; and when it was done (ms since the page opened). */
  private booting = true;
  loadTime = 0;
  /** The `?perf` readout, when asked for. */
  private readonly perf: PerfReadout | null;

  constructor(private readonly root: HTMLElement) {
    const canvas = $<HTMLCanvasElement>('gl');
    this.bundle = createScene(canvas);
    const { scene, heightField: hf } = this.bundle;
    const height = (this.height = (x: number, z: number): number => hf.sample(x, z));
    this.roads = getRoads();
    this.ground = new Ground(height, this.roads);
    this.props = buildProps(hf);
    this.landmarks = buildLandmarks(hf, this.bundle.water.material);
    this.ship = buildShip();
    this.strips = buildStrips(hf);
    this.yards = buildYards(this.ground);
    this.landings = buildLandings(hf);
    // (after every builder that puts up a house)
    this.windows = buildWindows();
    this.shadow = new GroundShadow(this.heron.span);
    this.rigShadow = new GroundShadow(this.rig.span, 'truck');
    const crate = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(crate, new THREE.MeshLambertMaterial({ color: 0xb08a55, flatShading: true }));
      m.visible = false;
      this.spilled.push(m);
    }
    const country = buildCountryside(hf).group;
    const roads = buildRoads(this.roads, hf);
    // what every builder baked, merged again across them: one mesh of a kind for each patch of ground
    const baked = new THREE.Group();
    rebake([this.props.group, country, roads, this.yards.group, this.landings.group, this.strips.group], baked, REBAKE_PATCH);
    this.built = [this.props.group, country, roads, this.yards.group, this.landings.group, this.strips.group, baked];
    scene.add(baked, this.props.group, this.landmarks.group, this.ship.group, this.traffic.group, this.windows.mesh, country, roads, this.yards.group, this.landings.group, this.strips.group, this.heron.group, this.rig.group, this.scow.group, this.foam.mesh, this.shadow.mesh, this.rigShadow.mesh, this.dust.group, this.rain.mesh, this.rain.flakes, ...this.spilled);

    this.env = {
      height,
      obstacle: (x, z) => Math.max(treeTop(x, z), solidTop(x, z, height(x, z))),
      // a wet strip takes longer to stop on
      ground: (x, z) => {
        const g = groundAt(x, z, height);
        const wet = wetness(this.sky);
        return wet > 0 && !g.water ? { ...g, brake: g.brake * (1 - 0.3 * wet) } : g;
      },
      air: (x, y, z) => airAt(this.sky, this.legT, x, y, z, height),
    };
    this.truckEnv = {
      ground: (x, z) => footing(this.ground.at(x, z), wetness(this.sky)),
      obstacle: (x, z) => Math.max(treeTop(x, z), solidTop(x, z, this.ground.height(x, z), BODY)),
      rail: (x, z, clear) => this.ground.rail(x, z, clear),
    };

    this.prefs = loadPrefs(localStorage);
    // (?try=winter: a made country two nights before the snow, in memory only; the real outfit is left alone)
    this.trial = new URLSearchParams(location.search).get('try') === 'winter';
    this.company = this.trial ? trialWinter() : loadCompany(localStorage);
    this.readSky();
    const home = PLACE_BY_ID[HOME];
    this.plane = this.parkedAt(home.strip!);
    this.truck = parkedTruck(home.yard!.x, home.yard!.z, 0, this.ground.height(home.yard!.x, home.yard!.z));
    this.boat = this.beached(home.landing!);
    this.park();

    this.input = new Input($('stick-zone'), $('stick-knob'), $('thr-track'));
    this.applyPrefs();
    this.bind();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'trip' && !this.paused) this.openSettings();
    });

    this.showTitle();
    $('title').hidden = true;
    const asked = new URLSearchParams(location.search);
    if (asked.has('qa')) (window as unknown as { __freight: FreightGame }).__freight = this;
    this.perf = asked.has('perf') ? new PerfReadout(this.root) : null;
    requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------ plumbing

  private bind(): void {
    const tap = (id: string, fn: () => void): void =>
      $(id).addEventListener('click', () => {
        this.audio.unlock();
        fn();
      });
    tap('btn-start', () => {
      this.audio.click();
      this.enterBoard();
    });
    tap('btn-title-settings', () => this.openSettings());
    tap('btn-new', () =>
      this.confirm('Start a new outfit?', 'The cash, the standing and the workshop work all go. Your controls stay as they are.', 'Start again', 'Keep this one', () => {
        this.company = newCompany();
        this.save();
        this.readSky();
        this.park();
        this.showTitle();
      }),
    );
    tap('b-settings', () => this.openSettings());
    tap('b-workshop', () => {
      this.audio.click();
      renderWorkshop(this.company);
      $('workshop').hidden = false;
    });
    tap('w-close', () => {
      $('workshop').hidden = true;
      this.drawBoard();
    });
    const openChart = (at: PlaceId): void => {
      this.audio.click();
      this.chart = { view: DISTRICT[at] === 'The valley' ? 'valley' : 'country', selected: at };
      $('chart').hidden = false;
      this.drawChart();
    };
    tap('b-chart', () => openChart(this.company.at));
    // the big load waiting elsewhere: the chart, open at the place it is waiting
    tap('b-big', () => openChart(($('b-big').dataset.place as PlaceId | undefined) ?? this.company.at));
    tap('c-close', () => {
      $('chart').hidden = true;
      // (what the chart showed may have been the board's news)
      if (this.mode === 'board') this.drawBoard();
    });
    // a regular run, put on or taken off from the place's sheet: both cost money for good, so both are asked first
    $('c-place').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-run-hire], [data-run-stop], [data-store]');
      if (!b || b.disabled) return;
      this.audio.click();
      const c = this.company;
      const standing = standingOf(c);
      if (b.dataset.store) {
        const at = b.dataset.store as PlaceId;
        this.confirm(
          `A winter store at ${PLACE_BY_ID[at].name}?`,
          `It lets ${PLACE_BY_ID[at].name} keep ${STORE} more days of what it needs, for good. It is only room: it fills with what ${c.runs[at] ? 'you and its run bring' : 'you carry there, as it has no run'}. ${money(storeCost(at))} now.`,
          'Build it',
          'Not now',
          () => {
            if (buildStore(c, at)) this.audio.cash();
            this.save();
            this.drawChart();
            this.drawBoard();
          },
        );
      } else if (b.dataset.runHire) {
        const to = b.dataset.runHire as PlaceId;
        const o = runOffer(to, c.lanes, standing);
        if (!o) return;
        this.confirm(
          `A regular run to ${PLACE_BY_ID[to].name}?`,
          `${runWords(o.from, to)} ${o.name.toLowerCase()} from ${PLACE_BY_ID[o.from].name} every night it is working. ${money(o.cost)} for ${runKit(o.from, to).the} now, and ${money(o.wage)} a night on the ledger.`,
          'Put it on',
          'Not now',
          () => {
            if (hireRun(c, to, standing)) this.audio.cash();
            this.save();
            this.drawChart();
            this.drawBoard();
          },
        );
      } else {
        const to = b.dataset.runStop as PlaceId;
        this.confirm(`Stop the run to ${PLACE_BY_ID[to].name}?`, 'The driver is paid off and the lorry goes for nothing. Putting it on again costs the lorry again.', 'Stop it', 'Keep it', () => {
          endRun(c, to);
          this.save();
          this.drawChart();
        });
      }
    });
    $('c-view').addEventListener('click', (e) => {
      const view = (e.target as HTMLElement).closest<HTMLElement>('[data-view]')?.dataset.view as ChartView | undefined;
      if (!view || view === this.chart.view) return;
      this.audio.click();
      this.chart.view = view;
      if (!placesIn(view).some((p) => p.id === this.chart.selected)) this.chart.selected = view === 'valley' ? HOME : this.chart.selected;
      this.drawChart();
    });
    $('c-map').addEventListener('click', (e) => {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const u = (e.clientX - r.left) / r.width;
      const v = (e.clientY - r.top) / r.height;
      // a finger's width, whatever size the chart is drawn
      const id = pickPlace(this.chart.view, u, v, 22 / r.width);
      if (id) this.chart.selected = id;
      else if (this.chart.view === 'country' && inValley(u, v)) this.chart.view = 'valley';
      else return;
      this.audio.click();
      this.drawChart();
    });
    $('w-list').addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-buy]')?.dataset.buy as UpgradeId | undefined;
      if (!id) return;
      if (buy(this.company, id)) {
        this.audio.cash();
        this.save();
      } else this.audio.denied();
      renderWorkshop(this.company);
    });
    tap('b-go', () => this.depart());
    tap('b-close', () => {
      const c = this.company;
      const left = DUSK - c.clock;
      // (with the day nearly done there is nothing to talk anybody out of)
      if (left <= 60) return this.closeDay();
      this.confirm('Close the day?', `It is ${hhmm(c.clock)}, with ${Math.floor(left / 60)} ${left < 120 ? 'hour' : 'hours'} of light left. The yard and the wages cost ${money(KEEP)} whenever the day ends.`, 'Close the day', 'Keep working', () => this.closeDay());
    });
    $('b-vehicle').addEventListener('click', (e) => {
      const v = (e.target as HTMLElement).closest<HTMLElement>('[data-vehicle]')?.dataset.vehicle as Vehicle | undefined;
      if (v) this.bringRound(v);
    });
    $('b-offers').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const offer = t.closest<HTMLElement>('[data-offer]');
      const shed = t.closest<HTMLElement>('[data-shed]');
      if (offer) this.takeOffer(Number(offer.dataset.offer));
      else if (shed) this.takeFromShed(Number(shed.dataset.shed));
    });
    $('b-hold').addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-cell]');
      if (el) this.tapCell(Number(el.dataset.cell));
    });
    $('b-item').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const strap = t.closest<HTMLElement>('[data-strap]');
      const back = t.closest<HTMLElement>('[data-back]');
      const down = t.closest<HTMLElement>('[data-down]');
      if (strap) this.strap(Number(strap.dataset.strap));
      else if (back) this.putBack(Number(back.dataset.back));
      else if (down) this.setDown(Number(down.dataset.down));
    });
    tap('p-ok', () => {
      this.audio.click();
      if (this.book) {
        this.book = false;
        showBook(this.company);
        return;
      }
      $('paper').hidden = true;
      this.enterBoard();
    });
    tap('s-resume', () => this.closeSettings());
    tap('s-quit', () => {
      this.closeSettings();
      this.enterBoard();
    });
    $('pause').addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-opt]');
      if (!el) return;
      const { opt, val } = el.dataset;
      if (opt === 'steer') this.prefs.steer = val === 'right' ? 'right' : 'left';
      if (opt === 'verticalMode') this.prefs.verticalMode = val === 'inverted' ? 'inverted' : 'standard';
      if (opt === 'assist') this.prefs.assist = val === 'on';
      if (opt === 'sound') this.prefs.sound = val === 'on';
      savePrefs(this.prefs, localStorage);
      this.applyPrefs();
      this.audio.unlock();
      this.audio.click();
    });
    tap('dest', () => this.nextTarget());
    this.input.bindButton($('btn-pause'), 'pause', 'click');
    this.input.bindButton($('btn-action'), 'action', 'click');
    this.input.onAction('pause', () => {
      if (!$('pause').hidden) this.closeSettings();
      else if (this.mode === 'trip' && !this.down) this.openSettings();
    });
    this.input.onAction('action', () => this.contextAction());
    // sound needs a tap to start: any first touch will do
    window.addEventListener('pointerdown', () => this.audio.unlock(), { once: true });
  }

  private applyPrefs(): void {
    this.input.verticalMode = this.prefs.verticalMode;
    this.root.classList.toggle('steer-right', this.prefs.steer === 'right');
    this.audio.setEnabled(this.prefs.sound);
    const now: Record<string, string> = { steer: this.prefs.steer, verticalMode: this.prefs.verticalMode, assist: this.prefs.assist ? 'on' : 'off', sound: this.prefs.sound ? 'on' : 'off' };
    for (const b of document.querySelectorAll<HTMLElement>('#pause [data-opt]')) b.setAttribute('aria-pressed', String(now[b.dataset.opt!] === b.dataset.val));
  }

  /** The chart of the country, as it stands open on the board. */
  private drawChart(): void {
    const c = this.company;
    const standing = standingOf(c);
    const open = new Set(openPlaces(standing));
    drawChart($<HTMLCanvasElement>('c-map'), { ...this.chart, here: c.at, open, life: c });
    $('c-line').innerHTML = countryHtml(countryLine(c.stock, c.thriving, open), c.works, winterLine(c.winter, c.day));
    $('c-place').innerHTML = placeSheet(this.chart.selected, c.at, standing, c);
    // a run known well enough, once seen on its sheet, is no longer news on the board
    const sel = this.chart.selected;
    if ((runOffer(sel, c.lanes, standing)?.carried ?? 0) >= RUN_LANES && !c.told.includes(`run:${sel}`)) c.told.push(`run:${sel}`);
    for (const b of document.querySelectorAll<HTMLElement>('#c-view [data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === this.chart.view));
  }

  private resize(): void {
    if (!$('chart').hidden) this.drawChart();
    const w = this.root.clientWidth || window.innerWidth;
    const h = this.root.clientHeight || window.innerHeight;
    this.bundle.renderer.setSize(w, h, false);
    this.bundle.camera.aspect = w / h;
    this.frameTitle();
    this.bundle.camera.updateProjectionMatrix();
  }

  /** On the title the vehicle sits to one side, clear of the tag. */
  private frameTitle(): void {
    const cam = this.bundle.camera;
    const w = this.root.clientWidth || window.innerWidth;
    const h = this.root.clientHeight || window.innerHeight;
    if (this.mode === 'title' && w > h) cam.setViewOffset(w, h, -w * 0.2, -h * 0.04, w, h);
    else if (this.mode === 'title') cam.setViewOffset(w, h, 0, h * 0.2, w, h);
    else cam.clearViewOffset();
  }

  private save(): void {
    if (this.trial) return;
    saveCompany(this.company, localStorage);
  }

  private confirm(title: string, text: string, yes: string, no: string, then: () => void): void {
    $('c-title').textContent = title;
    $('c-text').textContent = text;
    const y = $('c-yes');
    const n = $('c-no');
    y.textContent = yes;
    n.textContent = no;
    const close = (): void => {
      $('confirm').hidden = true;
      y.onclick = n.onclick = null;
    };
    y.onclick = () => {
      close();
      then();
    };
    n.onclick = close;
    $('confirm').hidden = false;
  }

  private openSettings(): void {
    const under = this.mode === 'trip';
    this.paused = under;
    this.input.reset();
    if (under) this.audio.quiet();
    $('s-title').textContent = under ? 'Paused' : 'Controls and sound';
    $('s-resume').textContent = under ? 'Resume' : 'Done';
    // not yet gone anywhere: the load can still be changed
    const p = this.plane;
    const k = this.truck;
    const atStart = this.sailing ? this.boat.log < 4 : this.driving ? Math.abs(k.speed) < 0.5 && k.odo < 3 : p.onGround && Math.abs(p.gs) < 0.5 && !this.flown && !!stripAt(p.x, p.z, 3);
    const back = $('s-quit');
    back.hidden = !(under && atStart);
    back.textContent = 'Back to the freight board';
    $('pause').hidden = false;
  }

  private closeSettings(): void {
    $('pause').hidden = true;
    this.paused = false;
    this.input.reset();
    this.last = performance.now();
  }

  // ------------------------------------------------------------ the three vehicles

  private get driving(): boolean {
    return this.company.vehicle === 'truck';
  }

  private get sailing(): boolean {
    return this.company.vehicle === 'scow';
  }

  /** Wrecked, and waiting for the paperwork. */
  private get down(): boolean {
    return this.sailing ? !!this.boat.wrecked : this.driving ? !!this.truck.wrecked : !!this.plane.crashed;
  }

  /** How each place shows it is working: what its stock says, eased so a change is seen happening (from the first frame, as it is). */
  private life(dt: number): Record<PlaceId, number> {
    const c = this.company;
    const target = vigours(c.stock, new Set(openPlaces(standingOf(c))), c.thriving);
    const shown = this.shown;
    if (!shown) return (this.shown = target);
    for (const id of Object.keys(target) as PlaceId[]) shown[id] = easeTo(shown[id], target[id], dt);
    return shown;
  }

  /** The light at this minute of the day: on the land and the water, and the lamps that come on as it goes. */
  private setLight(min: number): void {
    const d = daylight(min);
    this.night = d.night;
    this.foam.setLight(this.bundle.setDaylight(d));
    for (const v of [this.heron, this.rig, this.scow]) v.setLamps(d.night);
    this.landmarks.setNight(d.night);
  }

  /** The weather, the river and the light, at this hour of the outfit's day. */
  private readSky(): void {
    const c = this.company;
    this.clock = c.clock;
    this.sky = skyAt(c.day, c.clock, c.legs);
    // (the snow fell in the night, or melted: it is there, or gone, when the day is read, not drifting in)
    this.snowAt = -1;
    this.level = levelAt(c.day, c.clock, c.legs);
    this.setLight(c.clock);
    const wind = meanWind(this.sky);
    this.waterEnv = waterEnv(this.height, this.roads, this.level, wind);
    this.bundle.water.setLevel(this.level);
    this.bundle.water.setSky(wetness(this.sky), chopHeight(wind.speed, 1));
  }

  /** The scow lying on a beach with her ramp down, as she is while she loads. */
  private beached(l: LandingDef): BoatState {
    const c = this.company;
    const load = trimOf(holdOf(c, 'scow'), c.vehicle === 'scow' ? c.items : []);
    // her bow rests where the water is as deep as she draws there
    const up = (this.level - floatsAt(SCOW, load).bow) / BEACH_GRADE - SCOW.length / 2 + 0.8;
    const b = afloat(l.x + l.ux * up, l.z + l.uz * up, Math.atan2(-l.ux, -l.uz), this.level);
    b.draught = draughtOf(SCOW, load.mass);
    b.aground = true;
    b.pitch = 0.035;
    return b;
  }

  /** The scow afloat off a beach, pointed down the water her freight is going by. */
  private castOff(l: LandingDef): BoatState {
    this.laid = null;
    const c = this.company;
    const x = l.x - l.ux * OFFING;
    const z = l.z - l.uz * OFFING;
    const stop = firstStop('scow', c.items, c.at);
    const way = stop ? passage(l, PLACE_BY_ID[stop].landing!) : [];
    const p = way[Math.min(4, way.length - 1)];
    // nowhere to go: stern to the beach
    const b = afloat(x, z, p ? Math.atan2(-(p.x - x), -(p.z - z)) : Math.atan2(l.ux, l.uz), this.level);
    b.draught = draughtOf(SCOW, trimOf(holdOf(c), c.items).mass);
    return b;
  }

  /** The aeroplane standing at the start of today's takeoff run. */
  private parkedAt(s: StripDef): PlaneState {
    const dep = departure(s, meanWind(this.sky));
    return parked(dep.x, dep.z, dep.yaw, this.bundle.heightField.sample(dep.x, dep.z));
  }

  /** The way the truck faces to leave a yard: up the road toward where its freight is bound. */
  private headingOut(place: PlaceDef): number {
    const y = place.yard!;
    const stop = roadStop(this.company.items, place.id) ?? (place.id === HOME ? 'village' : HOME);
    const way = this.roads.route(y, PLACE_BY_ID[stop].yard!, 30);
    const b = way[way.length - 1];
    if (b && Math.hypot(b.x - y.x, b.z - y.z) > 6) return Math.atan2(-(b.x - y.x), -(b.z - y.z));
    const hit = this.roads.nearest(y.x, y.z, 12);
    return hit ? Math.atan2(-hit.tx, -hit.tz) : 0;
  }

  /** Stand the vehicle that is loading where it leaves from, and put the others away. `away`: it is setting out (the scow loads on the sand and leaves from the water off it). */
  private park(away = false): void {
    const c = this.company;
    // (a save is never left with a vehicle where it cannot be, but nothing here should depend on that)
    if (!serves(c.vehicle, c.at)) c.vehicle = servedBy(c.at)[0];
    const place = PLACE_BY_ID[c.at];
    if (this.sailing) this.boat = away ? this.castOff(place.landing!) : this.beached(place.landing!);
    else if (this.driving) this.truck = parkedTruck(place.yard!.x, place.yard!.z, this.headingOut(place), this.ground.height(place.yard!.x, place.yard!.z));
    else this.plane = this.parkedAt(place.strip!);
    this.heron.group.visible = this.shadow.mesh.visible = c.vehicle === 'heron';
    this.rig.group.visible = this.rigShadow.mesh.visible = this.driving;
    this.scow.group.visible = this.sailing;
    this.sunk = 0;
    this.foam.clear();
    this.cam.reset();
  }

  /** What the camera follows. */
  private followed(): Followed {
    if (this.sailing) {
      const b = this.boat;
      return { x: b.x, y: b.y + 1.5 - this.sunk, z: b.z, yaw: b.yaw, pitch: b.pitch, roll: b.roll * 0.3, speed: b.made };
    }
    if (!this.driving) return this.plane;
    const k = this.truck;
    return { x: k.x, y: k.y + 1.3, z: k.z, yaw: k.yaw, pitch: k.pitch, roll: k.roll * 0.3, speed: Math.abs(k.speed) };
  }

  // ------------------------------------------------------------ title and board

  private showTitle(): void {
    this.mode = 'title';
    this.hud.show(false);
    $('board').hidden = true;
    $('paper').hidden = true;
    const c = this.company;
    const returning = c.legs > 0 || c.items.length > 0;
    const facts = $('title-facts');
    facts.hidden = !returning;
    const made = madeOn(c.works);
    const winters = c.winter?.past ?? [];
    const keptN = winters.filter(keptOf).length;
    const record = !winters.length ? '' : winters.length === 1 ? (keptN ? ' The winter kept.' : ' Through its first winter.') : ` Winters kept: ${keptN} of ${winters.length}.`;
    facts.textContent = `${this.trial ? 'Trying the winter: nothing here is saved, and your own outfit is as you left it. ' : ''}${money(c.cash)} in hand. ${c.delivered} ${c.delivered === 1 ? 'load' : 'loads'} delivered. ${standingTitle(standingOf(c))}.${made && c.told.includes('mark:made') ? ` The country made on day ${made}.` : ''}${record}`;
    $('btn-new').hidden = !returning;
    $('title').hidden = false;
    this.bundle.setVisibility(1 - this.sky.haze, wetness(this.sky));
    this.cam.reset();
    this.frameTitle();
    this.bundle.camera.updateProjectionMatrix();
  }

  private enterBoard(): void {
    const c = this.company;
    // (coming back off a leg that was given up: the time it took has still gone)
    if (this.mode === 'trip') c.clock = Math.round(this.clock);
    this.mode = 'board';
    this.paused = false;
    this.hud.show(false);
    this.audio.quiet();
    $('title').hidden = true;
    this.readSky();
    this.bundle.setVisibility(1 - this.sky.haze, wetness(this.sky));
    const place = PLACE_BY_ID[c.at];
    this.offers = place.standing <= standingOf(c) ? offersAt(c.at, c.visits[c.at], standingOf(c), c.stock, c.thriving, c.works) : [];
    // freight taken from this board on an earlier look is the same freight, aboard or set down in the shed
    const held = [...c.items, ...(c.shed[c.at] ?? [])];
    for (const i of c.taken) {
      const o = this.offers[i];
      const mine = o && held.find((it) => it.from === c.at && it.name === o.name && it.to === o.to && !this.offers.includes(it));
      if (mine) this.offers[i] = mine;
    }
    settleHold(c.items);
    this.selected = null;
    this.refusal = '';
    for (const m of this.spilled) m.visible = false;
    this.park();
    this.frameTitle();
    this.bundle.camera.updateProjectionMatrix();
    this.save();
    this.drawBoard();
    $('board').hidden = false;
  }

  private drawBoard(): void {
    renderBoard({ company: this.company, place: PLACE_BY_ID[this.company.at], offers: this.offers, sky: this.sky, level: this.level, selected: this.selected, refusal: this.refusal });
    this.refusal = '';
  }

  /** Bring another vehicle round to load: the freight aboard goes across, and what will not fit waits in the shed. */
  private bringRound(v: Vehicle): void {
    const c = this.company;
    if (v === c.vehicle || !canSwitch(c)) return;
    const left = switchVehicle(c, v);
    this.selected = null;
    if (left) this.refusal = `${left} ${left === 1 ? 'load' : 'loads'} would not fit the ${VEHICLE_NAME[c.vehicle]}. ${left === 1 ? 'It is' : 'They are'} in the shed here.`;
    this.park();
    this.audio.load();
    this.save();
    this.drawBoard();
  }

  private noRoom(): void {
    this.refusal = this.sailing ? 'The deck is full.' : this.driving ? 'The bed is full.' : 'The hold is full.';
    this.audio.denied();
  }

  private takeOffer(i: number): void {
    const c = this.company;
    const it = this.offers[i];
    if (!it || c.items.includes(it)) return;
    if (!stow(holdOf(c), c.items, it)) this.noRoom();
    else {
      if (!c.taken.includes(i)) c.taken.push(i);
      this.loaded(it);
    }
    this.drawBoard();
  }

  private takeFromShed(id: number): void {
    const c = this.company;
    const it = (c.shed[c.at] ?? []).find((x) => x.id === id);
    if (!it) return;
    if (pickUp(c, id)) this.loaded(it);
    else this.noRoom();
    this.drawBoard();
  }

  private loaded(it: Item): void {
    this.selected = it.id;
    this.audio.load();
    if (it.strapped) this.audio.strap();
    this.save();
  }

  private tapCell(cell: number): void {
    const c = this.company;
    const there = c.items.find((it) => it.cell === cell);
    if (this.selected !== null && (!there || there.id !== this.selected)) {
      shiftTo(holdOf(c), c.items, this.selected, cell);
      this.audio.load();
      this.save();
    } else if (there) {
      this.selected = this.selected === there.id ? null : there.id;
      this.audio.click();
    }
    this.drawBoard();
  }

  private strap(id: number): void {
    const c = this.company;
    if (toggleStrap(holdOf(c), c.items, id)) {
      this.audio.strap();
      this.save();
    } else {
      this.refusal = 'No strap free. Take one off another load first.';
      this.audio.denied();
    }
    this.drawBoard();
  }

  private putBack(id: number): void {
    const c = this.company;
    const it = c.items.find((x) => x.id === id);
    const i = it ? this.offers.indexOf(it) : -1;
    if (!it || i < 0) return;
    c.items = c.items.filter((x) => x !== it);
    c.taken = c.taken.filter((n) => n !== i);
    it.cell = -1;
    it.strapped = false;
    this.selected = null;
    this.audio.load();
    this.save();
    this.drawBoard();
  }

  private setDown(id: number): void {
    if (!setDown(this.company, id)) return;
    this.selected = null;
    this.audio.load();
    this.save();
    this.drawBoard();
  }

  // ------------------------------------------------------------ the trip

  private depart(): void {
    const c = this.company;
    if (!canLeave(c.clock)) return this.closeDay();
    this.audio.click();
    c.clock += TURNAROUND;
    this.clock = c.clock;
    this.dusked = !canLeave(this.clock);
    this.save();
    $('board').hidden = true;
    this.mode = 'trip';
    this.paused = false;
    this.legT = 0;
    this.log = { airTime: 0, worst: null, bounces: 0 };
    this.flown = false;
    this.stopped = 0;
    this.crashT = 0;
    this.cruiseT = 0;
    this.driveT = 0;
    this.decel = this.stopPeak = 0;
    this.gas = this.foot = 0;
    this.reverseArmed = false;
    this.stuckT = 0;
    this.emptyOut = this.company.items.length === 0;
    this.routeClock = 0;
    this.route = [];
    this.way = [];
    this.limit = Infinity;
    this.runT = 0;
    this.touch = null;
    this.tele = 0;
    this.notch = false;
    this.course = [];
    this.bendLimit = this.left = Infinity;
    this.waterFar.clear();
    this.wakeAt = 0;
    this.pinned = null;
    this.frightened.clear();
    this.park(true);
    const v = this.followed();
    this.start = { x: v.x, z: v.z };
    this.input.reset();
    this.frameTitle();
    this.bundle.camera.updateProjectionMatrix();
    this.hud.clearNotice();
    this.hud.action('');
    this.hud.show(true);
    this.last = performance.now();
  }

  /** Where the freight aboard is bound next with this vehicle: where it is going, or where it changes over. */
  private stops(): Set<PlaceId> {
    const c = this.company;
    return new Set(c.items.map((it) => nextStop(c.vehicle, c.at, it.to as PlaceId)));
  }

  /** How far it is to a place the way this vehicle goes (m). */
  private farTo(p: PlaceDef): number {
    if (this.sailing && p.landing) {
      // (worked out a few times a second, not for every question a frame asks)
      let d = this.waterFar.get(p.id);
      if (d === undefined) this.waterFar.set(p.id, (d = wayLength(passageFrom(this.boat.x, this.boat.z, p.landing))));
      return d;
    }
    if (this.driving && p.yard) {
      const d = this.roads.distance(this.truck, p.yard);
      return Number.isFinite(d) ? d : Math.hypot(p.yard.x - this.truck.x, p.yard.z - this.truck.z);
    }
    return Math.hypot(p.x - this.plane.x, p.z - this.plane.z);
  }

  /** The place the plate points at: the pinned one while freight is still bound there, else the nearest. */
  private target(): PlaceDef | null {
    const stops = [...this.stops()];
    if (!stops.length) return null;
    if (this.pinned && stops.includes(this.pinned)) return PLACE_BY_ID[this.pinned];
    let best = PLACE_BY_ID[stops[0]];
    for (const id of stops) if (this.farTo(PLACE_BY_ID[id]) < this.farTo(best)) best = PLACE_BY_ID[id];
    return best;
  }

  private nextTarget(): void {
    const stops = [...this.stops()];
    const cur = this.target();
    if (stops.length < 2 || !cur) return;
    this.pinned = stops[(stops.indexOf(cur.id) + 1) % stops.length];
    this.routeClock = 0;
    this.audio.click();
  }

  private stepTrip(dt: number): void {
    this.clock += dt * MIN_PER_SEC;
    if (!this.dusked && !canLeave(this.clock)) {
      this.dusked = true;
      this.hud.notify('Dusk: the light is going', false, 3);
    }
    if (this.sailing) this.stepSail(dt);
    else if (this.driving) this.stepDrive(dt);
    else this.stepFlight(dt);
  }

  /** What the freight made of the last moment, said and heard. */
  private felt(events: readonly HoldEvent[]): void {
    const c = this.company;
    for (const ev of events) {
      if (ev.type === 'lost') {
        // off an open bed: it is paid for on the next piece of paper
        loseLoad(c, ev.item);
        if (this.sailing) this.overboard(ev.item);
        else this.spill(ev.item);
        this.hud.notify(`${ev.item.name}: ${Math.abs(ev.item.sway) > Math.abs(ev.item.slide) ? 'over the side' : 'off the tail'}`, true, 3.2, 3);
        this.audio.thud();
        this.audio.broken();
        continue;
      }
      const it = c.items.find((x) => x.id === ev.id);
      if (!it) continue;
      if (ev.type === 'shift') {
        this.hud.notify(`${it.name} slid ${ev.side ?? (ev.aft ? (this.driving ? 'back' : 'aft') : 'forward')}`);
        this.audio.thud();
      } else if (ev.type === 'thump') this.audio.thud();
      else {
        this.hud.notify(`${it.name}: ruined`, true, 3);
        this.audio.broken();
      }
    }
    for (const it of c.items)
      if (it.trait === 'live' && it.stress > 0.6 && !this.frightened.has(it.id)) {
        this.frightened.add(it.id);
        this.hud.notify(`${it.name}: frightened`, false, 3);
      }
  }

  /** The end of a trip. An aeroplane goes in under smoke; a truck on its side raises the dust of whatever it was on (`dust`); a boat goes down in white water. */
  private wreckage(x: number, y: number, z: number, water: boolean, dust?: number): void {
    this.audio.crash();
    this.audio.quiet();
    this.hud.clearNotice();
    this.hud.action('');
    this.hud.coach('');
    if (dust !== undefined && !water) for (let i = 0; i < 5; i++) this.dust.puff(x, y + i * 0.2, z, dust, 1.2 + i * 0.3, 1.1 + i * 0.1);
    else for (let i = 0; i < 8; i++) this.dust.puff(x, y + i * 0.3, z, water ? 0xeaf4f8 : i % 2 ? 0x3c3a36 : 0x8a8375, 2.2 + i * 0.4, 1.4 + i * 0.15);
  }

  // ------------------------------------------------------------ by air

  private stepFlight(dt: number): void {
    const c = this.company;
    const hold = holdOf(c);
    const tune = tuneOf(c);
    this.legT += dt;

    if (this.plane.crashed) {
      // it comes to rest where it fell, and then the paperwork
      const ground = this.env.height(this.plane.x, this.plane.z);
      this.plane = { ...this.plane, y: lerp(this.plane.y, Math.max(ground, 0) + 0.8, clamp(dt * 5, 0, 1)), pitch: lerp(this.plane.pitch, -0.42, clamp(dt * 6, 0, 1)), roll: lerp(this.plane.roll, 0.34, clamp(dt * 6, 0, 1)) };
      this.crashT -= dt;
      if (this.crashT <= 0) this.wrecked();
      return;
    }

    const raw = this.input.read();
    const lever = this.input.touchThrottle;
    const inp: PlaneInput = { roll: raw.roll, pitch: raw.pitch, throttle: lever !== null ? leverToThrottle(lever) : undefined, throttleDelta: raw.throttleDelta, assist: this.prefs.assist, ...this.qaInput };
    const trim = trimOf(hold, c.items, this.legT);
    const p = (this.plane = stepPlane(this.plane, inp, dt, this.env, HERON, tune, trim));

    // the hold feels what the floor does
    this.felt(stepHold(hold, c.items, { aLong: p.aLong, jolt: p.jolt, shake: p.shake, roll: p.roll }, dt));

    if (!p.onGround) {
      this.log.airTime += dt;
      this.cruiseT += dt;
    }
    if (p.onGround && p.shake > 0.3) c.wear += (p.shake - 0.3) * 6 * dt;

    const ev = p.event;
    if (ev?.type === 'liftoff' && !this.flown) {
      this.flown = true;
      // an empty leg ends a run of loaded ones
      if (!c.items.length) c.streak = 0;
    }
    if (ev?.type === 'touchdown' || ev?.type === 'bounce') {
      const side = ev.type === 'touchdown' ? ev.side : 0;
      if (!this.log.worst || ev.vs + side * 0.25 > this.log.worst.vs + this.log.worst.side * 0.25) this.log.worst = { vs: ev.vs, side };
      if (ev.type === 'bounce') {
        this.log.bounces++;
        this.hud.notify('Bounced');
      }
      const over = ev.vs - WEAR_FROM * tune.gear;
      if (over > 0) c.wear += over * 30;
      this.audio.touchdown(clamp(ev.vs / 4, 0, 1));
      this.kickUp(3, 1.6 + ev.vs * 0.5);
    }
    if (ev?.type === 'crash') {
      this.crashT = 1.8;
      this.wreckage(p.x, p.y - 0.5, p.z, ev.why === 'water');
      return;
    }

    // rolling: the wheels raise dust on anything but tarmac
    if (p.onGround && Math.abs(p.gs) > 6) {
      this.dustClock -= dt * (Math.abs(p.gs) / 14);
      if (this.dustClock <= 0) {
        this.dustClock = 0.16;
        const s = stripAt(p.x, p.z, 1);
        if (!s || s.surface !== 'tarmac') this.kickUp(1, 1.1);
      }
    }

    if (!p.onGround && p.stall > 0.5 && p.agl > 2) this.hud.notify('Too slow: nose down', true, 0.35, 3);
    else if (p.boundaryWarning) this.hud.notify('Edge of the map', false, 0.5);

    this.audio.fly({ throttle: p.throttle, speed: p.speed, rolling: p.onGround ? Math.abs(p.gs) : 0, rough: p.onGround ? this.env.ground(p.x, p.z).rough : 0, stall: p.onGround ? 0 : p.stall });
    this.arrive(dt);
    this.coach();
  }

  private kickUp(n: number, size: number): void {
    const p = this.plane;
    const s = stripAt(p.x, p.z, 1);
    const wind = windAt(this.sky, this.legT);
    for (let i = 0; i < n; i++) this.dust.puff(p.x + Math.sin(p.yaw) * 1.5, p.y - GEAR + 0.3, p.z + Math.cos(p.yaw) * 1.5, DUST[s ? s.surface : 'open'], size, 0.9, wind);
  }

  /** Stopped: on a strip after a flight it is an arrival; anywhere else there is a decision to make. */
  private arrive(dt: number): void {
    const p = this.plane;
    const still = p.onGround && Math.abs(p.gs) < 0.4 && p.throttle < 0.15;
    this.stopped = still ? this.stopped + dt : 0;
    const strip = stripAt(p.x, p.z, 3);
    if (this.stopped < 0.7) return this.hud.action('');
    if (strip && this.log.airTime > 2) return this.delivered(strip.id);
    const moved = Math.hypot(p.x - this.start.x, p.z - this.start.z) > 12;
    this.hud.action(!strip ? `Call a tow, ${money(TOW)}` : moved ? 'Back to the freight board' : '');
    // just off the edge of one: it can still be taxied on
    if (!strip && STRIPS.some((s) => stripDistance(s, p.x, p.z) < 60)) this.hud.notify('Off the strip: taxi back on', false, 0.5);
  }

  /** The first legs are talked through, one thing at a time. */
  private coach(): void {
    const c = this.company;
    if (c.told.includes('first')) return this.hud.coach('');
    const p = this.plane;
    const up = this.prefs.verticalMode === 'inverted' ? 'down' : 'up';
    const v = speeds(HERON, trimOf(holdOf(c), c.items));
    const t = this.target();
    const d = t ? Math.hypot(t.x - p.x, t.z - p.z) : Infinity;
    let say = '';
    if (p.onGround && !this.flown) {
      if (p.throttle < 0.5 && p.gs < 3) say = this.input.isTouch ? 'Slide the power lever all the way up.' : 'Hold E to push the power lever all the way up.';
      else if (p.speed < v.stall * 1.15) say = `Keep it straight. It will fly at ${Math.round(v.stall * 1.15 * 3.6)}.`;
      else say = `Stick ${up} to lift off.`;
    } else if (!p.onGround) {
      if (!t) say = '';
      else if (d > 900) say = this.cruiseT < 14 ? `Climb clear of the trees, then follow the arrow to ${t.name}.` : this.cruiseT < 26 ? 'The orange light stands over the strip.' : '';
      else if (p.agl > 45) say = 'Lever down to descend. Line up with the strip.';
      else if (p.agl > 9) say = 'Aim for the near end. Keep the speed out of the red.';
      else say = `Ease the stick ${up} just before the wheels touch.`;
    } else if (Math.abs(p.gs) > 1) say = 'Lever to the bottom for the brakes.';
    this.hud.coach(say);
  }

  // ------------------------------------------------------------ by road

  /** What the driver's hands and feet are asking for. */
  private pedals(dt: number): TruckInput {
    const k = this.truck;
    if (this.hired) {
      const yard = this.target()?.yard;
      return yard ? chauffeur(k, this.route, yard, this.limit, YARD_RADIUS - 8) : { steer: 0, throttle: 0, brake: 1, reverse: false };
    }
    const raw = this.input.read();
    const lever = this.input.touchThrottle;
    // the keys' and the stick's fore-and-aft, the same way up whatever the flying preference is
    const fore = this.prefs.verticalMode === 'inverted' ? -raw.pitch : raw.pitch;
    const stick = this.input.stickHeld;
    // a thumb steering is not a foot on the pedal: only a firm pull back means anything
    const forward = !stick && fore > 0.2;
    const back = fore < (stick ? -0.6 : -0.2);
    if (!back && Math.abs(k.speed) < 0.5) this.reverseArmed = true;
    if (k.speed > 1.5) this.reverseArmed = false;
    const reverse = back && this.reverseArmed;
    const pressing = forward || (reverse && !stick);
    this.gas = pressing ? Math.min(1, this.gas + dt * 2.2) : Math.max(0, this.gas - dt * 4);
    this.foot = back && !reverse ? Math.min(1, this.foot + dt * 1.6) : Math.max(0, this.foot - dt * 5);
    let throttle = this.gas;
    let brake = this.foot;
    if (lever !== null) {
      const l = leverToPedals(lever);
      throttle = Math.max(throttle, l.throttle);
      brake = Math.max(brake, l.brake);
    } else if (!pressing && !back && Math.abs(k.speed) < 0.6) brake = 1; // nothing asked of it and at rest: the handbrake holds it
    return { steer: raw.roll, throttle, brake, reverse, ...this.qaDrive };
  }

  private stepDrive(dt: number): void {
    const c = this.company;
    const hold = holdOf(c);
    this.legT += dt;

    if (this.truck.wrecked) {
      this.crashT -= dt;
      if (this.crashT <= 0) this.wrecked();
      return;
    }

    const tune = truckTuneOf(c);
    const load = trimOf(hold, c.items, this.legT);
    const wet = wetness(this.sky);
    this.reroute(dt, load, wet, tune.grip);
    const was = this.truck;
    const k = (this.truck = stepTruck(was, this.pedals(dt), dt, this.truckEnv, FLATBED, tune, load));
    const v = Math.abs(k.speed);
    const under = this.ground.at(k.x, k.z).kind;

    // the bed feels what the road does
    this.felt(stepHold(hold, c.items, { aLong: k.aLong, aLat: k.aLat, jolt: k.jolt, shake: k.shake, roll: k.roll }, dt));

    // the trip's record: time on the move, and the hardest braking on the way into a stop
    if (v > 0.5) this.driveT += dt;
    this.decel = damp(this.decel, Math.max(0, (Math.abs(was.speed) - v) / dt), 8, dt);
    this.stopPeak = v > STOP_FROM ? 0 : Math.max(this.stopPeak, this.decel);
    if (this.emptyOut && k.odo > 30) {
      // an empty leg ends a run of loaded ones
      c.streak = 0;
      this.emptyOut = false;
    }
    if (k.shake > 0.35) c.wear += (k.shake - 0.35) * 3 * dt;
    if (k.jolt > 0.9) c.wear += (k.jolt - 0.9) * 14;

    const ev = k.event;
    if (ev?.type === 'wreck') {
      this.crashT = 1.8;
      this.wreckage(k.x, k.y + 0.6, k.z, ev.why === 'water', ROAD_DUST[under]);
      return;
    }
    if (ev?.type === 'land') {
      this.audio.touchdown(clamp(ev.vs / 6, 0, 1));
      this.throwUp(under, wet, 3, 1.5 + ev.vs * 0.3);
    }
    if (ev?.type === 'bump') {
      c.wear += ev.speed * 5;
      this.audio.touchdown(clamp(ev.speed / 8, 0, 1));
      this.hud.notify(this.intoBuilding() ? 'Into a wall' : 'Into a tree', true, 1.6);
    }
    this.scrapeT -= dt;
    if (ev?.type === 'scrape') {
      c.wear += 8 * dt;
      this.hud.notify('On the bridge rail', false, 0.6);
      if (this.scrapeT <= 0) {
        this.scrapeT = 0.3;
        this.audio.thud();
      }
    }

    // what the wheels throw up: dust off anything loose, smoke off a sealed road when they slide, spray in the wet
    const churn = Math.max(v / 12, k.spin * 2, k.skid * 2);
    if (churn > 0.3) {
      this.dustClock -= dt * churn;
      if (this.dustClock <= 0) {
        this.dustClock = 0.15;
        if (wet > 0.3 || under !== 'sealed' || k.skid > 0.4) this.throwUp(under, wet, 1, 1 + 0.6 * Math.max(k.spin, k.skid));
      }
    }

    if (k.tip > 0.25) this.hud.notify('Going over', true, 0.4, 3);
    else if (k.lean > LEAN_WARN && v > 3) this.hud.notify('Leaning: ease off', true, 0.4, 3);
    else if (k.skid > 0.5 && v > 4) this.hud.notify('Sliding', false, 0.4);
    this.stuckT = k.throttle > 0.5 && v < 0.5 && k.brake < 0.1 ? this.stuckT + dt : 0;
    if (this.stuckT > 1.5) this.hud.notify('No grip: back up and take a run at it', false, 0.6);

    this.audio.drive({ throttle: k.throttle, speed: v, rough: FOOTING[under].rough, skid: k.skid, spin: k.spin });
    this.arriveByRoad(dt);
    this.coachDrive();
  }

  /** The way to the destination by road, looked at a few times a second: for the map, the arrow, and the speed the bends ahead allow. */
  private reroute(dt: number, load: { mass: number; long: number; lat: number }, wet: number, grip: number): void {
    this.routeClock -= dt;
    if (this.routeClock > 0) return;
    this.routeClock = 0.2;
    const k = this.truck;
    const yard = this.target()?.yard;
    this.route = yard ? this.roads.route(k, yard) : [];
    this.way = stretches(this.roads, this.route);
    this.limit = bendLimit(this.way, FLATBED, load, wet, grip);
    if (!yard) return;
    // follow the road, not the crow: aim for a point a little way along it
    let aim: { x: number; z: number } = yard;
    for (let i = 0; i < this.way.length; i++)
      if (this.way[i].at >= 45) {
        aim = this.route[i + 1];
        break;
      }
    this.bearing = Math.atan2(-(aim.x - k.x), -(aim.z - k.z));
  }

  private throwUp(under: GroundKind, wet: number, n: number, size: number): void {
    const k = this.truck;
    const wind = windAt(this.sky, this.legT);
    // spray is a low mist that falls straight back; dust hangs
    const spray = wet > 0.3;
    for (let i = 0; i < n; i++) this.dust.puff(k.x + Math.sin(k.yaw) * 2.6, k.y + 0.35, k.z + Math.cos(k.yaw) * 2.6, spray ? SPRAY : ROAD_DUST[under], spray ? size * 0.65 : size, spray ? 0.45 : 0.9, wind, spray ? 0.26 : 0.55);
  }

  /** A load that left the bed lies in the road where it fell. */
  private spill(it: Item): void {
    const k = this.truck;
    const m = this.spilled[this.spills++ % this.spilled.length];
    const { w, h, d } = loadSize(it);
    const side = Math.abs(it.sway) > Math.abs(it.slide) ? Math.sign(it.sway) : 0;
    // behind the tail, or beside the bed (forward is (-sin, -cos); right is (cos, -sin))
    const back = side ? 1 : 5.4;
    const x = k.x + Math.sin(k.yaw) * back + Math.cos(k.yaw) * side * 2.6;
    const z = k.z + Math.cos(k.yaw) * back - Math.sin(k.yaw) * side * 2.6;
    const y = this.ground.height(x, z);
    m.scale.set(w, h, d);
    m.position.set(x, y + h * 0.42, z);
    m.rotation.set(0.24, k.yaw + 0.7, 0.16);
    m.visible = true;
    for (let i = 0; i < 3; i++) this.dust.puff(x, y + 0.3, z, ROAD_DUST.gravel, 1.2 + i * 0.4, 0.9);
  }

  /** Stopped: in a yard it is an arrival; anywhere else there is a decision to make. */
  private arriveByRoad(dt: number): void {
    const k = this.truck;
    const still = Math.abs(k.speed) < 0.3 && (k.throttle < 0.1 || k.brake > 0.3);
    this.stopped = still ? this.stopped + dt : 0;
    if (this.stopped < 0.7) return this.hud.action('');
    const yard = yardAt(k.x, k.z);
    // (the yard it left is not somewhere to arrive at: that is just changing your mind)
    if (yard && yard.id !== this.company.at) return this.delivered(yard.id);
    if (yard) return this.hud.action(k.odo > 12 ? 'Back to the freight board' : '');
    this.hud.action(this.stopped > TOW_AFTER ? `Call a tow, ${money(TOW)}` : '');
    if (yardAt(k.x, k.z, 16)) this.hud.notify('Short of the yard: pull onto the gravel', false, 0.5);
  }

  /** The first drive is talked through, one thing at a time. */
  private coachDrive(): void {
    const c = this.company;
    if (c.told.includes('drove')) return this.hud.coach('');
    const k = this.truck;
    const v = Math.abs(k.speed);
    const t = this.target();
    const left = t ? this.farTo(t) : Infinity;
    let say = '';
    if (k.odo < 4) say = this.input.isTouch ? 'Slide the lever up to pull away. The red end of it is the brakes.' : 'Hold W to pull away. S is the brakes.';
    else if (!t) say = '';
    else if (left < 150) say = v > 9 ? 'Slow down. Stop on the gravel yard under the orange light.' : 'Stop on the gravel yard under the orange light.';
    else if (k.lean > 0.6 && v > 6) say = 'Slow for the bends. A loaded truck goes over before it slides.';
    else if (k.odo < 240) say = `Follow the arrow along the road to ${t.name}.`;
    else if (k.odo < 520) say = 'The red on the speed bar is too fast for the bends ahead.';
    this.hud.coach(say);
  }

  // ------------------------------------------------------------ by water

  /** What the skipper's hands are asking for: the helm, and the engine lever, which stays where it is put. */
  private wheel(dt: number, mass: number): BoatInput {
    const b = this.boat;
    if (this.hired) {
      // a hired hand lays her course once, from where she took the wheel, and holds to it
      const l = this.target()?.landing;
      if (l && this.laid?.to !== l) this.laid = { to: l, way: passageFrom(b.x, b.z, l) };
      return l && this.laid ? helmsman(b, this.laid.way, SCOW, mass, 4.2, 0.65) : { helm: 0, lever: 0 };
    }
    const raw = this.input.read();
    const lever = this.input.touchThrottle;
    if (lever !== null) this.tele = leverToTelegraph(lever);
    else {
      // the keys move the lever and it stays: W or E ahead, S or Q back, with a rest at stop on the way through
      const fore = (this.prefs.verticalMode === 'inverted' ? -raw.pitch : raw.pitch) + raw.throttleDelta;
      const dir = !this.input.stickHeld && Math.abs(fore) > 0.2 ? Math.sign(fore) : 0;
      if (!dir) this.notch = false;
      else if (!this.notch) {
        const next = clamp(this.tele + dir * dt * 0.9, -1, 1);
        if (this.tele !== 0 && Math.sign(next) !== Math.sign(this.tele)) {
          this.tele = 0;
          this.notch = true;
        } else this.tele = next;
      }
    }
    return { helm: raw.roll, lever: this.tele, ...this.qaSail };
  }

  private stepSail(dt: number): void {
    const c = this.company;
    const hold = holdOf(c);
    const b = this.boat;
    this.legT += dt;

    if (b.wrecked) {
      // she settles where she struck, and then the paperwork
      this.sunk = Math.min(2.4, this.sunk + dt * 1.1);
      b.roll = lerp(b.roll, b.wrecked === 'capsized' ? Math.sign(b.roll || 1) * 1.45 : 0.3, clamp(dt * 2, 0, 1));
      this.crashT -= dt;
      if (this.crashT <= 0) this.wrecked();
      return;
    }

    const load = trimOf(hold, c.items, this.legT);
    const wind = windAt(this.sky, this.legT);
    this.waterEnv.wind = wind;
    this.repassage(dt, load.mass);
    stepBoat(b, this.wheel(dt, load.mass), dt, this.waterEnv, SCOW, boatTuneOf(c), load);
    const v = Math.abs(b.speed);
    const bow = { x: b.x - Math.sin(b.yaw) * (SCOW.length / 2), z: b.z - Math.cos(b.yaw) * (SCOW.length / 2) };
    const beach = landingAt(bow.x, bow.z);

    // the deck feels what the water does
    this.felt(stepHold(hold, c.items, { aLong: b.aLong, aLat: b.aLat, jolt: b.jolt, shake: b.shake, roll: b.roll }, dt));

    if (b.made > 0.5) this.runT += dt;
    if (this.emptyOut && b.log > 30) {
      // an empty leg ends a run of loaded ones
      c.streak = 0;
      this.emptyOut = false;
    }
    // a beach is what her bottom is for; anything else it drags over is paid for
    const soft = beach ? 1.2 : 0.9;
    if (b.jolt > soft) c.wear += (b.jolt - soft) * 12;
    if (b.aground && !beach && b.made > 0.5) c.wear += b.made * 3 * dt;

    const ev = b.event;
    if (ev?.type === 'wreck') {
      this.crashT = 2.2;
      this.audio.splash();
      this.wreckage(b.x, b.y + 0.4, b.z, true);
      return;
    }
    if (ev?.type === 'ground') {
      this.audio.touchdown(clamp(ev.speed / 7, 0, 1));
      this.splash(bow.x, bow.z, 3, 1.3 + ev.speed * 0.25);
      if (beach) this.touch = ev.speed;
      else {
        c.wear += ev.speed * 5;
        this.hud.notify(`Aground on ${reachName(bow.x, bow.z)}`, true, 2);
      }
    }
    if (ev?.type === 'bump') {
      c.wear += ev.speed * 8;
      this.audio.touchdown(clamp(ev.speed / 4, 0, 1));
      this.hud.notify('Into a pier of the bridge', true, 1.6);
    }
    if (ev?.type === 'edge') this.hud.notify('Edge of the chart', false, 0.6);

    // her wake, the white water under her bow at speed, and the flecks that show how the stream runs
    this.wakeAt += v * dt;
    if (this.wakeAt > 2.4 && !b.aground) {
      this.wakeAt = 0;
      const astern = Math.sign(b.speed || 1) * (SCOW.length / 2 - 0.2);
      const sx = b.x + Math.sin(b.yaw) * astern;
      const sz = b.z + Math.cos(b.yaw) * astern;
      const white = clamp(v / 22, 0.05, 0.4);
      // the churn of the screw, and an arm off each quarter that opens as she leaves it behind
      this.foam.drop(sx, sz, b.yaw, 2.2, 3.6, 1.8, white * 0.6, true);
      const out = clamp(v * 0.24, 0.5, 2.4);
      const open = Math.atan2(out, Math.max(v, 1.5));
      for (const side of [-1, 1]) this.foam.drop(sx + Math.cos(b.yaw) * side * 1.9, sz - Math.sin(b.yaw) * side * 1.9, b.yaw + side * open, 1, 3.6, 3.4, white, true, side * out);
    }
    if (v > 5.5) {
      this.dustClock -= dt * (v / 7);
      if (this.dustClock <= 0) {
        this.dustClock = 0.16;
        this.splash(bow.x, bow.z, 1, 0.9);
      }
    }
    this.fleckClock -= dt;
    if (this.fleckClock <= 0) {
      this.fleckClock = 0.09;
      // (ahead of her more than behind: that is where she is looking)
      const a = b.yaw + (Math.random() - 0.5) * 3.4;
      const r = 12 + Math.random() * 85;
      const x = b.x - Math.sin(a) * r;
      const z = b.z - Math.cos(a) * r;
      if (this.level - this.height(x, z) > 0.3) {
        const st = this.waterEnv.stream(x, z);
        const run = Math.hypot(st.x, st.z);
        this.foam.drop(x, z, run > 0.2 ? Math.atan2(-st.x, -st.z) : Math.random() * 6.3, 0.55, 1.2 + run * 1.3, 4.2, 0.3 + 0.07 * run);
      }
    }

    const near = !!beach || (this.left < 170 && !!this.target());
    const list = Math.abs(b.roll) / SCOW.capsize;
    if (b.swamp > 0.2) this.hud.notify('Shipping water: ease her down', true, 0.4, 3);
    else if (list > LEAN_WARN) this.hud.notify('Listing: ease the helm', true, 0.4, 3);
    else if (!near && !b.aground && b.keel < THIN && b.made > 1.5) this.hud.notify(`Thin water: ${reachName(bow.x, bow.z)}`, false, 0.4);
    if (b.aground && !beach && b.fast > 1.2 && b.fast <= TOW_AFTER) this.hud.notify('Hard aground: try her astern', false, 0.6);

    this.audio.sail({ lever: b.lever, speed: v, chop: this.waterEnv.chop(b.x, b.z), grind: b.aground ? clamp(b.made / 3, 0, 1) : 0 });
    this.arriveByWater(beach);
    this.coachSail(b.aground && !beach);
  }

  /** The deep water to the destination, looked at a few times a second: for the map, the arrow, and the speed the bends ahead allow. */
  private repassage(dt: number, mass: number): void {
    this.routeClock -= dt;
    if (this.routeClock > 0) return;
    this.routeClock = 0.25;
    this.waterFar.clear();
    const b = this.boat;
    const l = this.target()?.landing;
    this.course = l ? passageFrom(b.x, b.z, l) : [];
    if (!l) {
      this.bendLimit = this.left = Infinity;
      return;
    }
    const on = onWay(b, this.course);
    this.left = on.left;
    // (from the deep water on: the leg that joins it from where she is now is no bend of the river's)
    this.bendLimit = waterLimit(this.course.slice(1), 0, SCOW, mass);
    this.bearing = Math.atan2(-(on.aim.x - b.x), -(on.aim.z - b.z));
  }

  /** White water thrown up where something meets the river. */
  private splash(x: number, z: number, n: number, size: number): void {
    for (let i = 0; i < n; i++) this.dust.puff(x, this.level + 0.3, z, SPRAY, size, 0.5, this.waterEnv.wind, 0.3);
  }

  /** A load that left the deck is in the river. */
  private overboard(it: Item): void {
    const b = this.boat;
    const side = Math.sign(it.sway) || 1;
    this.splash(b.x + Math.cos(b.yaw) * side * 3, b.z - Math.sin(b.yaw) * side * 3, 4, 1.6);
    this.audio.splash();
  }

  /** On the bottom and stopped: on a beach it is an arrival; anywhere else there is a decision to make. */
  private arriveByWater(beach: LandingDef | null): void {
    const b = this.boat;
    this.stopped = b.fast;
    if (b.fast < 0.7) return this.hud.action('');
    // (the beach she left is not somewhere to arrive at: that is just changing your mind)
    if (beach && beach.id !== this.company.at) return this.delivered(beach.id);
    if (beach) return this.hud.action(b.log > 12 ? 'Back to the freight board' : '');
    this.hud.action(b.fast > TOW_AFTER ? `Call a tow, ${money(TOW)}` : '');
  }

  /** The first passage is talked through, one thing at a time. */
  private coachSail(stuck: boolean): void {
    const c = this.company;
    // (aground, the notice and the tow say what there is to say)
    if (stuck || c.told.includes('sailed')) return this.hud.coach('');
    const b = this.boat;
    const t = this.target();
    let say = '';
    if (b.log < 6) say = this.input.isTouch ? 'Slide the lever up to go ahead. The red end is astern. There are no brakes.' : 'Hold W to push the lever ahead. S pulls it back, through stop, to astern. There are no brakes.';
    else if (!t) say = '';
    else if (this.left < 170) say = b.made > TOUCH[1] + 1 ? 'Ease the lever back. Meet the sand at about 15 km/h.' : 'Line up the two orange marks and run the bow onto the sand.';
    else if (b.log < 230) say = `Follow the arrow along the deep water to ${t.name}.`;
    else if (b.log < 480) say = 'Pale water is thin water. Keep her in the dark.';
    else if (b.log < 760) say = 'The red on the speed bar is too fast for the bend ahead. The faster she goes, the wider she turns.';
    this.hud.coach(say);
  }

  // ------------------------------------------------------------ arrivals and wrecks

  private contextAction(): void {
    // Enter or Space on the title is the big button
    if (this.mode === 'title' && $('pause').hidden && $('confirm').hidden) {
      // (a focused button answers the key itself)
      if (!(document.activeElement instanceof HTMLButtonElement)) $('btn-start').click();
      return;
    }
    if (this.mode !== 'trip' || this.paused || this.down || this.stopped < 0.7) return;
    const b = this.boat;
    const here = this.sailing ? landingAt(b.x - Math.sin(b.yaw) * (SCOW.length / 2), b.z - Math.cos(b.yaw) * (SCOW.length / 2)) : this.driving ? yardAt(this.truck.x, this.truck.z) : stripAt(this.plane.x, this.plane.z, 3);
    if (here) return this.enterBoard();
    if ((this.driving || this.sailing) && this.stopped <= TOW_AFTER) return;
    tow(this.company);
    this.clock += TOW_TIME;
    this.audio.denied();
    this.enterBoard();
  }

  /** Add the day up, and turn to the next dawn. */
  private closeDay(): void {
    const c = this.company;
    this.mode = 'paper';
    this.audio.click();
    $('board').hidden = true;
    const ledger = closeDay(c);
    this.readSky();
    this.bundle.setVisibility(1 - this.sky.haze, wetness(this.sky));
    // (the river may have moved in the night: she lies on the beach at this morning's level)
    this.park();
    this.save();
    showLedger(ledger, c, outlook(c.day, c.legs));
    // the first spring ends the story: its ledger is followed by the outfit's book
    if (ledger.winter?.spring && c.winter?.past.length === 1) this.book = true;
    window.setTimeout(() => this.audio.stamp(), 330);
    if (ledger.net > 0) window.setTimeout(() => this.audio.cash(), 760);
    // and the few notes the day closes on: home after a good one, short of it after a poor one, the long way round once the country is made
    const kept = ledger.marks[0]?.id === 'spring' && !ledger.winter?.spring?.cold.length;
    window.setTimeout(() => this.audio.theme(PHRASES[ledger.marks[0]?.id === 'made' || kept ? 'made' : ledger.net >= 0 ? 'good' : 'poor']), 650);
  }

  /** What the freight still aboard needs next, where it can be had here. */
  private onward(): string {
    const c = this.company;
    if (!canSwitch(c)) return '';
    const by = new Map<Vehicle, number>();
    for (const it of c.items) {
      const to = it.to as PlaceId;
      if (nextStop(c.vehicle, c.at, to) !== c.at) continue;
      const v = journey(c.at, to)?.legs[0]?.by;
      if (v && v !== c.vehicle) by.set(v, (by.get(v) ?? 0) + 1);
    }
    return [...by].map(([v, n]) => `${n} ${n === 1 ? 'load' : 'loads'} aboard ${n === 1 ? 'goes' : 'go'} on by ${BY[v]}: bring the ${VEHICLE_NAME[v]} round at the freight board.`).join(' ');
  }

  private delivered(at: PlaceId): void {
    const c = this.company;
    const told = this.sailing ? 'sailed' : this.driving ? 'drove' : 'first';
    c.clock = Math.round(this.clock);
    this.mode = 'paper';
    this.hud.show(false);
    this.audio.quiet();
    const r = this.sailing
      ? settleWater(c, { runTime: this.runT, touch: this.touch ?? this.boat.touch, short: shortOf(this.boat, this.waterEnv, SCOW) }, at)
      : this.driving
        ? settleRoad(c, { driveTime: this.driveT, stop: this.stopPeak }, at)
        : settle(c, this.log, at);
    if (r.delivered && !c.told.includes(told)) c.told.push(told);
    // the fourth of her cargoes is aboard: she casts off now
    if (r.works?.some((w) => w.done && w.work.id === 'ship')) this.sailedAt = this.t;
    settleHold(c.items);
    this.readSky();
    // the river has moved under her: she lies on the beach at today's level
    if (this.sailing) this.park();
    this.save();
    showReceipt(r, c, this.onward());
    if (r.grade) window.setTimeout(() => this.audio.stamp(), 330);
    if (r.total > 0) window.setTimeout(() => this.audio.cash(), 760);
  }

  /** Is what stands just ahead of the vehicle (or under the aeroplane) a building rather than a tree? */
  private intoBuilding(): boolean {
    if (this.driving) {
      const t = this.truck;
      const fx = -Math.sin(t.yaw);
      const fz = -Math.cos(t.yaw);
      // either end: it may have backed into it
      return [-6, -4, -2, 0, 2, 4, 6].some((k) => !!solidAt(t.x + fx * k, t.z + fz * k, BODY + 0.3));
    }
    return !!solidAt(this.plane.x, this.plane.z, 1);
  }

  private wrecked(): void {
    const c = this.company;
    this.mode = 'paper';
    this.hud.show(false);
    const why = this.sailing ? (this.boat.wrecked ?? 'holed') : this.driving ? (this.truck.wrecked ?? 'rolled') : (this.plane.crashed ?? 'hard');
    // what it ran into: the vehicles only know it was something standing there
    const bill = wreck(c, why === 'trees' && this.intoBuilding() ? 'building' : why, c.vehicle);
    c.clock = Math.round(this.clock + WRECK_TIME);
    this.readSky();
    if (this.sailing) this.park();
    this.save();
    showBill(bill, c);
    window.setTimeout(() => this.audio.stamp(), 330);
  }

  // ------------------------------------------------------------ every frame

  private frame = (now: number): void => {
    const began = performance.now();
    requestAnimationFrame(this.frame);
    const dt = clamp((now - this.last) / 1000 || 0, 0, 0.05);
    this.last = now;
    this.t += dt;
    // the title waits behind the loading card until the ground round home is drawn (or for so long, and no longer)
    if (this.booting && (this.bundle.terrain.settled(this.plane.x, this.plane.z) || this.t > BOOT_WAIT)) {
      this.booting = false;
      this.loadTime = performance.now();
      $('loading').hidden = true;
      if (this.mode === 'title') $('title').hidden = false;
    }
    // the map sheets are painted a little at a time off the trip, a few milliseconds a frame, till they are done
    if (!this.mapsPainted && this.mode !== 'trip') this.mapsPainted = paintMaps(4);
    if (this.mode === 'trip' && !this.paused) this.stepTrip(dt);
    this.draw(this.paused ? 0 : dt);
    if (this.perf) this.perf.tick(now, performance.now() - began, this.bundle.renderer, { loadTime: this.loadTime, ...this.bundle.terrain.stats });
  };

  private draw(dt: number): void {
    const { camera, renderer, scene, heightField: hf } = this.bundle;
    const c = this.company;
    const trip = this.mode === 'trip';
    const wind = windAt(this.sky, trip ? this.legT : this.t);
    const hold = holdOf(c);
    const stops = trip ? this.stops() : NOWHERE;
    if (this.sailing) this.scow.sync(this.boat, hold, c.items, dt, !trip, this.sunk);
    else if (this.driving) {
      const k = this.truck;
      this.rig.sync(k, hold, c.items, trip ? dt : 0);
      this.rigShadow.update(k.x, k.z, 0, k.yaw, hf, k.y);
    } else {
      const p = this.plane;
      this.heron.sync(p, trip ? dt : dt * 0.35);
      this.shadow.update(p.x, p.z, p.agl, p.yaw, hf);
    }
    this.dust.update(dt);
    this.foam.update(dt, this.level, this.waterEnv.stream);
    this.strips.update(this.t, wind, (c.vehicle === 'heron' ? stops : NOWHERE) as ReadonlySet<StripId>, camera.position);
    this.yards.update(this.t, this.driving ? stops : NOWHERE, camera.position);
    this.landings.update(this.t, this.sailing ? stops : NOWHERE, camera.position);
    const vig = this.life(dt);
    // the place you stand at, heard; on a trip only the rain (the engine says the rest)
    // (snow falls without a sound, and the small birds keep quiet all winter)
    const cold = isWinter(c.winter, c.day);
    const hiss = cold ? 0 : this.sky.rain;
    this.audio.ambience(trip ? null : ambienceOf(c.at, vig[c.at] ?? 1, cold ? 1 : this.sky.rain, this.night, wind.speed), hiss, this.paused ? 0 : dt);
    updateProps(this.props, this.t, vig);
    if (this.frames % 4 === 0) for (const b of this.built) nearOnly(b, camera.position);
    this.landmarks.update(this.t, this.level, vig, dt, isBuilt(this.company.works, 'blast'));
    // the ship: loading at the quay, or (the day she sailed) steaming out and then gone till the next one comes in
    const sailed = this.company.today.done.includes('ship');
    this.ship.update(this.t, this.level, !sailed ? { at: 'quay', aboard: aboard(this.company.works) } : this.sailedAt === null ? { at: 'gone' } : { at: 'sailing', seconds: this.t - this.sailedAt });
    this.windows.update(vig, this.night);
    const f = this.followed();
    if (this.frames % 30 === 0) this.setTraffic();
    this.traffic.update(this.paused ? 0 : dt, { you: f, eye: camera.position, level: this.level, t: this.t });
    // (behind the loading card the ground gets most of the frame)
    this.bundle.update(dt, this.t, f, this.booting ? 14 : 4);
    // (a road is not always where the land is: a bridge, a cutting; and a camera does not go under the river)
    const floor = this.sailing ? (x: number, z: number): number => Math.max(hf.sample(x, z), this.level) : this.driving ? (x: number, z: number): number => this.ground.height(x, z) : (x: number, z: number): number => hf.sample(x, z);
    if (trip) {
      this.cam.update(camera, f, dt, floor, this.sailing ? { dist: 0.95, high: 1.5, near: 0.2 } : this.driving ? { dist: 0.62 } : {});
      this.hud.update(this.hudModel(wind, stops), dt);
    } else {
      // standing at the place: the view walks slowly round the vehicle
      this.cam.update(camera, f, dt, floor, { orbit: { x: f.x, y: f.y + 0.6, z: f.z, r: this.sailing ? 19 : this.driving ? 15 : 21, t: this.t, a0: -f.yaw + 2.5 } });
    }
    if (trip) this.setLight(this.clock);
    // winter: snow lies on the high ground and falls where it would have rained (and the rain's hiss goes quiet)
    const winter = isWinter(this.company.winter, this.company.day);
    if (this.snowAt < 0) SNOW.value = winter ? 1 : 0;
    settleSnow(winter ? 1 : 0, dt);
    this.snowAt = SNOW.value;
    this.rain.update(dt, this.sky.rain, camera.position, wind, winter);
    // the board covers the valley, and the loading card covers everything: draw it now and then, not sixty times a
    // second (often enough while loading that the shaders are ready when the card goes)
    this.frames++;
    const every = this.booting ? 8 : this.mode === 'board' ? 6 : 1;
    if (this.frames % every === 0) renderer.render(scene, camera);
  }

  /** The traffic on the roads and the water, from who is working and the runs the outfit has on. */
  private setTraffic(): void {
    const c = this.company;
    const open = new Set(openPlaces(standingOf(c)));
    const from = `${Object.keys(c.runs).join()}|${[...open].filter((p) => isWorking(c.stock, p)).join()}|${open.size}`;
    if (from === this.trafficFrom) return;
    this.trafficFrom = from;
    this.traffic.setLanes(lanesOf(c.runs, c.stock, open));
  }

  private hudModel(wind: Wind, stops: ReadonlySet<PlaceId>): HudModel {
    const c = this.company;
    const hold = holdOf(c);
    const trim = trimOf(hold, c.items, this.legT);
    const t = this.target();
    const base = { target: t, ...this.plate(t), clock: this.clock, wind, hold, items: c.items, trim, wanted: stops, open: new Set(openPlaces(standingOf(c))) };
    if (this.sailing) {
      const b = this.boat;
      const st = this.waterEnv.stream(b.x, b.z);
      const run = Math.hypot(st.x, st.z);
      // the bends allow so much through the water: over the ground it is that and what the stream gives or takes
      const set = -st.x * Math.sin(b.yaw) - st.z * Math.cos(b.yaw);
      const word = openWater(b.x, b.z) ? `${atSea(b.x, b.z) ? 'Sea' : 'Lake'} ${chopWord(this.waterEnv.chop(b.x, b.z)).toLowerCase()}` : run > 0.3 ? `Stream ${kmh(run)}` : 'Slack water';
      const water = { speed: b.made, limit: this.bendLimit + set, keel: b.keel, list: b.roll / SCOW.capsize, word, beach: this.left < 170 && !!t?.landing };
      return { ...base, at: b, air: null, road: null, water, bearing: this.bearing, route: this.course, lever: this.input.touchThrottle ?? telegraphToLever(b.lever), band: WATER_BAND, braking: b.lever < -0.02 };
    }
    if (this.driving) {
      const k = this.truck;
      // the needle swings the way the truck leans; once the wheels are off the ground it stays over
      const lean = k.tip > 0 ? Math.max(1, k.lean) * k.tipSide : k.lean * (k.aLat >= 0 ? 1 : -1);
      const road = { speed: Math.abs(k.speed), limit: this.limit, grade: k.grade, lean, ground: groundWord(this.ground.at(k.x, k.z).kind, wetness(this.sky)) };
      return { ...base, at: k, air: null, road, water: null, bearing: this.bearing, route: this.route, lever: this.input.touchThrottle ?? pedalsToLever(k.throttle, k.brake), band: ROAD_BAND, braking: k.brake > 0.02 };
    }
    const p = this.plane;
    const air = { speed: p.speed, stall: speeds(HERON, trim).stall, stalling: !p.onGround && p.stall > 0.5, agl: p.agl, vs: p.vy, onGround: p.onGround };
    return { ...base, at: p, air, road: null, water: null, bearing: t ? Math.atan2(-(t.x - p.x), -(t.z - p.z)) : 0, route: [], lever: throttleToLever(p.throttle), band: BRAKE_BAND, braking: p.throttle < BRAKE_AT };
  }

  /** The second line of the destination plate. */
  private plate(t: PlaceDef | null): { info: string; hurry: boolean } {
    if (!t) return { info: this.sailing ? 'Beach her at any landing' : this.driving ? 'Stop in any yard' : 'Land at any strip', hurry: false };
    const p = this.plane;
    const c = this.company;
    const d = this.farTo(t);
    const more = this.stops().size - 1;
    const far = `${d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 10) * 10} m`}${more > 0 ? `, then ${more} more` : ''}`;
    if (this.sailing && this.left < 170) return { info: 'Run the bow onto the sand', hurry: false };
    if (this.driving && d < 120) return { info: 'Stop on the gravel yard', hurry: false };
    if (c.vehicle === 'heron' && d < 800 && !p.onGround && t.strip) {
      // close in: which way to put it down today
      const a = arrival(t.strip, meanWind(this.sky), p);
      const way = compass(headingDeg(stripYaw(t.strip, a.towardB)));
      return { info: `Land heading ${way}${t.strip.oneWay ? ', uphill' : ''}. ${SURFACE_WORD[t.strip.surface]} ${t.strip.length} m`, hurry: false };
    }
    const rush = c.items.filter((it) => nextStop(c.vehicle, c.at, it.to as PlaceId) === t.id && it.rush > 0 && it.condition >= RUINED).sort((a, b) => a.rush - a.age - (b.rush - b.age))[0];
    if (rush && rush.age < rush.rush) return { info: `${far}. Tip for ${clock(rush.rush - rush.age)}`, hurry: rush.rush - rush.age < 20 };
    return { info: far, hurry: false };
  }

  // ------------------------------------------------------------ for tests in the browser

  /** `?qa` in the address exposes the game as `window.__freight`; these drive it from a script. */
  qa = {
    state: (): { mode: Mode; vehicle: Vehicle; plane: PlaneState; truck: TruckState; boat: BoatState; level: number; company: Company; items: number; cells: number } => ({ mode: this.mode, vehicle: this.company.vehicle, plane: this.plane, truck: this.truck, boat: this.boat, level: this.level, company: this.company, items: this.company.items.length, cells: cells(holdOf(this.company)) }),
    /** Hold the aeroplane's controls (null lets go). */
    fly: (inp: Partial<PlaneInput> | null): void => {
      this.qaInput = inp;
    },
    /** Hold the truck's controls (null lets go). */
    drive: (inp: Partial<TruckInput> | null): void => {
      this.qaDrive = inp;
    },
    /** Hold the scow's helm and lever (null lets go). */
    sail: (inp: Partial<BoatInput> | null): void => {
      this.qaSail = inp;
    },
    /** Hand the wheel to a driver who follows the road to the place on the plate and stops in its yard, or to a helmsman who follows the deep water there and puts her on the beach. */
    hire: (on: boolean): void => {
      this.hired = on;
      this.laid = null;
    },
    /** Stand the truck somewhere, or put the scow afloat there, facing a heading. */
    put: (x: number, z: number, yaw: number): void => {
      if (this.sailing) this.boat = afloat(x, z, yaw, this.level);
      else this.truck = parkedTruck(x, z, yaw, this.ground.height(x, z));
      this.routeClock = 0;
      this.cam.reset();
    },
    /** Put the aeroplane in the air on the way in to a strip: `out` metres short of it, `up` metres above it. */
    approach: (id: StripId, out: number, up: number): void => {
      const s = stripNamed(id);
      const a = arrival(s, meanWind(this.sky));
      const dir = a.towardB ? 1 : -1;
      const x = s.x - s.dx * dir * (s.length / 2 + out);
      const z = s.z - s.dz * dir * (s.length / 2 + out);
      const y = s.alt - s.slope * dir * (s.length / 2) + up + GEAR;
      const v = speeds(HERON, trimOf(holdOf(this.company), this.company.items)).stall * 1.3;
      this.plane = { ...parked(x, z, stripYaw(s, a.towardB), 0), y, onGround: false, speed: v, pitch: -0.05, throttle: 0.3, agl: up };
      this.flown = true;
      this.log.airTime = Math.max(this.log.airTime, 30);
      this.cam.reset();
    },
    /** Run the trip forward without waiting for the clock. */
    step: (seconds: number): void => {
      for (let i = 0; i < seconds * 60 && this.mode === 'trip'; i++) this.stepTrip(1 / 60);
    },
    /** Show every place as its stock says at once, without easing to it. */
    settle: (): void => {
      this.shown = null;
    },
    /** How each place shows it is working, this frame. */
    shown: (): Readonly<Record<PlaceId, number>> | null => this.shown,
    /** Set the time of day (minutes after midnight), on the board or under way. */
    hour: (min: number): void => {
      this.company.clock = min;
      if (this.mode === 'trip') this.clock = min;
      else if (this.mode === 'board') this.enterBoard();
      else this.readSky();
    },
  };
}
