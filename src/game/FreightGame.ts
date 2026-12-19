/**
 * The game: one aeroplane, five strips, and whatever fits in the hold.
 *
 *   board   at a strip: take freight, place it, strap it, read the takeoff run
 *   flight  fly it there: nothing stops until the wheels have stopped
 *   paper   the receipt for an arrival, or the bill for a wreck
 *
 * The rules live in pure modules (the aeroplane, the hold, the jobs, the
 * ledger, the weather); this file wires them to the scene, the controls and
 * the screens.
 */
import { Audio } from '../core/audio';
import { Input } from '../core/input';
import { clamp, headingDeg, lerp } from '../core/math';
import { loadPrefs, savePrefs, type Prefs } from '../core/settings';
import { RUINED, cells, settleHold, shiftTo, stepHold, stow, toggleStrap, trimOf, type Item } from '../freight/cargo';
import { buy, holdOf, loadCompany, newCompany, saveCompany, standingOf, standingTitle, tuneOf, type Company, type UpgradeId } from '../freight/company';
import { SURFACE_WORD, arrival, departure, groundAt } from '../freight/field';
import { offersAt, openStrips } from '../freight/jobs';
import { TOW, settle, tow, wreck, type FlightLog } from '../freight/ledger';
import { airAt, compass, meanWind, skyFor, windAt, type Sky } from '../freight/weather';
import { renderBoard, renderWorkshop } from '../ui/board';
import { $, clock, money } from '../ui/dom';
import { Hud } from '../ui/hud';
import { valleyImage } from '../ui/map';
import { showBill, showReceipt } from '../ui/paper';
import { HeronMesh } from '../vehicle/heronMesh';
import { BRAKE_AT, GEAR, HERON, parked, speeds, stepPlane, type PlaneEnv, type PlaneInput, type PlaneState } from '../vehicle/plane';
import { buildCountryside } from '../world/countryside';
import { Dust } from '../world/dust';
import { buildProps, buildTrees, updateProps, type Forest, type WorldProps } from '../world/props';
import { createScene, type SceneBundle } from '../world/scene';
import { GroundShadow } from '../world/shadow';
import { buildStrips, type StripView } from '../world/strips';
import { STRIPS, STRIP_BY_ID, stripAt, stripDistance, stripNamed, stripYaw, type StripDef, type StripId, type Surface } from '../world/worldData';
import { ChaseCamera } from './camera';

type Mode = 'title' | 'board' | 'flight' | 'paper';

/** The bottom of the lever's travel is the brakes. */
export const BRAKE_BAND = 0.12;
export const leverToThrottle = (v: number): number => (v <= BRAKE_BAND ? 0 : BRAKE_AT + ((v - BRAKE_BAND) / (1 - BRAKE_BAND)) * (1 - BRAKE_AT));
export const throttleToLever = (t: number): number => (t < BRAKE_AT ? (t / BRAKE_AT) * BRAKE_BAND * 0.5 : BRAKE_BAND + ((t - BRAKE_AT) / (1 - BRAKE_AT)) * (1 - BRAKE_BAND));

const DUST: Record<Surface | 'open', number> = { tarmac: 0xc4c4bd, gravel: 0xcfc6b2, grass: 0xb4ba92, sand: 0xe9dfb8, open: 0xbdb48f };
/** Arrive harder than this and the undercarriage wants paying for (m/s). */
const WEAR_FROM = 1.7;

export class FreightGame {
  private readonly bundle: SceneBundle;
  private readonly strips: StripView;
  private readonly forest: Forest;
  private readonly props: WorldProps;
  private readonly heron = new HeronMesh();
  private readonly shadow: GroundShadow;
  private readonly dust = new Dust();
  private readonly cam = new ChaseCamera();
  private readonly input: Input;
  private readonly audio = new Audio();
  private readonly hud = new Hud();
  private readonly env: PlaneEnv;
  private prefs: Prefs;
  private company: Company;

  private mode: Mode = 'title';
  private paused = false;
  private last = 0;
  private t = 0;
  private frames = 0;

  private plane: PlaneState;
  private sky: Sky;
  /** Seconds into this leg: the gusts run on it. */
  private legT = 0;
  private offers: Item[] = [];
  private selected: number | null = null;
  private refusal = '';

  private log: FlightLog = { airTime: 0, worst: null, bounces: 0 };
  private flown = false;
  private stopped = 0;
  private crashT = 0;
  private start = { x: 0, z: 0 };
  /** The strip the destination plate is held on (null: the nearest one freight is going to). */
  private pinned: StripId | null = null;
  private frightened = new Set<number>();
  private dustClock = 0;
  private cruiseT = 0;
  /** A scripted pilot, for tests in the browser. */
  private qaInput: Partial<PlaneInput> | null = null;

  constructor(private readonly root: HTMLElement) {
    const canvas = $<HTMLCanvasElement>('gl');
    this.bundle = createScene(canvas);
    const { scene, heightField: hf } = this.bundle;
    this.forest = buildTrees(hf);
    this.props = buildProps(hf);
    this.strips = buildStrips(hf);
    this.shadow = new GroundShadow(this.heron.span);
    scene.add(this.forest.mesh, this.props.group, buildCountryside(hf).group, this.strips.group, this.heron.group, this.shadow.mesh, this.dust.group);
    valleyImage();

    const height = (x: number, z: number): number => hf.sample(x, z);
    this.env = {
      height,
      obstacle: (x, z) => this.forest.heightAt(x, z),
      ground: (x, z) => groundAt(x, z, height),
      air: (x, y, z) => airAt(this.sky, this.legT, x, y, z, height),
    };

    this.prefs = loadPrefs(localStorage);
    this.company = loadCompany(localStorage);
    this.sky = skyFor(this.company.legs);
    this.plane = this.parkedAt(STRIP_BY_ID[this.company.at]);

    this.input = new Input($('stick-zone'), $('stick-knob'), $('thr-track'));
    this.applyPrefs();
    this.bind();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'flight' && !this.paused) this.openSettings();
    });

    this.showTitle();
    $('loading').hidden = true;
    if (new URLSearchParams(location.search).has('qa')) (window as unknown as { __freight: FreightGame }).__freight = this;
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
        this.sky = skyFor(0);
        this.plane = this.parkedAt(STRIP_BY_ID[this.company.at]);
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
    $('w-list').addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-buy]')?.dataset.buy as UpgradeId | undefined;
      if (!id) return;
      if (buy(this.company, id)) {
        this.audio.cash();
        this.save();
      } else this.audio.denied();
      renderWorkshop(this.company);
    });
    tap('b-go', () => this.takeOff());
    $('b-offers').addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-offer]');
      if (el) this.takeOffer(Number(el.dataset.offer));
    });
    $('b-hold').addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-cell]');
      if (el) this.tapCell(Number(el.dataset.cell));
    });
    $('b-item').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const strap = t.closest<HTMLElement>('[data-strap]');
      const back = t.closest<HTMLElement>('[data-back]');
      if (strap) this.strap(Number(strap.dataset.strap));
      else if (back) this.putBack(Number(back.dataset.back));
    });
    tap('p-ok', () => {
      this.audio.click();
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
      else if (this.mode === 'flight' && !this.plane.crashed) this.openSettings();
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

  private resize(): void {
    const w = this.root.clientWidth || window.innerWidth;
    const h = this.root.clientHeight || window.innerHeight;
    this.bundle.renderer.setSize(w, h, false);
    this.bundle.camera.aspect = w / h;
    this.frameTitle();
    this.bundle.camera.updateProjectionMatrix();
  }

  /** On the title the aeroplane sits to one side, clear of the tag. */
  private frameTitle(): void {
    const cam = this.bundle.camera;
    const w = this.root.clientWidth || window.innerWidth;
    const h = this.root.clientHeight || window.innerHeight;
    if (this.mode === 'title' && w > h) cam.setViewOffset(w, h, -w * 0.2, -h * 0.04, w, h);
    else if (this.mode === 'title') cam.setViewOffset(w, h, 0, h * 0.2, w, h);
    else cam.clearViewOffset();
  }

  private save(): void {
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
    const flying = this.mode === 'flight';
    this.paused = flying;
    this.input.reset();
    if (flying) this.audio.quiet();
    $('s-title').textContent = flying ? 'Paused' : 'Controls and sound';
    $('s-resume').textContent = flying ? 'Resume' : 'Done';
    // not yet off the ground and standing on the strip: the load can still be changed
    const p = this.plane;
    const back = $('s-quit');
    back.hidden = !(flying && p.onGround && Math.abs(p.gs) < 0.5 && !this.flown && !!stripAt(p.x, p.z, 3));
    back.textContent = 'Back to the freight board';
    $('pause').hidden = false;
  }

  private closeSettings(): void {
    $('pause').hidden = true;
    this.paused = false;
    this.input.reset();
    this.last = performance.now();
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
    facts.textContent = `${money(c.cash)} in hand. ${c.delivered} ${c.delivered === 1 ? 'load' : 'loads'} delivered. ${standingTitle(standingOf(c))}.`;
    $('btn-new').hidden = !returning;
    $('title').hidden = false;
    this.bundle.setVisibility(1 - this.sky.haze);
    this.cam.reset();
    this.frameTitle();
    this.bundle.camera.updateProjectionMatrix();
  }

  /** The aeroplane standing at the start of today's takeoff run. */
  private parkedAt(s: StripDef): PlaneState {
    const dep = departure(s, meanWind(this.sky));
    return parked(dep.x, dep.z, dep.yaw, this.bundle.heightField.sample(dep.x, dep.z));
  }

  private enterBoard(): void {
    const c = this.company;
    this.mode = 'board';
    this.paused = false;
    this.hud.show(false);
    this.audio.quiet();
    $('title').hidden = true;
    this.sky = skyFor(c.legs);
    this.bundle.setVisibility(1 - this.sky.haze);
    const strip = STRIP_BY_ID[c.at];
    this.offers = strip.standing <= standingOf(c) ? offersAt(c.at, c.visits[c.at], standingOf(c)) : [];
    // freight taken from this board on an earlier look is the same freight
    for (const i of c.taken) {
      const o = this.offers[i];
      const aboard = o && c.items.find((it) => it.from === c.at && it.name === o.name && it.to === o.to && !this.offers.includes(it));
      if (aboard) this.offers[i] = aboard;
    }
    settleHold(c.items);
    this.selected = null;
    this.refusal = '';
    this.plane = this.parkedAt(strip);
    this.cam.reset();
    this.frameTitle();
    this.bundle.camera.updateProjectionMatrix();
    this.save();
    this.drawBoard();
    $('board').hidden = false;
  }

  private drawBoard(): void {
    renderBoard({ company: this.company, strip: STRIP_BY_ID[this.company.at], offers: this.offers, sky: this.sky, selected: this.selected, refusal: this.refusal });
    this.refusal = '';
  }

  private takeOffer(i: number): void {
    const c = this.company;
    const it = this.offers[i];
    if (!it || c.items.includes(it)) return;
    if (!stow(holdOf(c), c.items, it)) {
      this.refusal = 'The hold is full.';
      this.audio.denied();
    } else {
      if (!c.taken.includes(i)) c.taken.push(i);
      this.selected = it.id;
      this.audio.load();
      if (it.strapped) this.audio.strap();
      this.save();
    }
    this.drawBoard();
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

  // ------------------------------------------------------------ the leg

  private takeOff(): void {
    this.audio.click();
    this.save();
    $('board').hidden = true;
    this.mode = 'flight';
    this.paused = false;
    this.legT = 0;
    this.log = { airTime: 0, worst: null, bounces: 0 };
    this.flown = false;
    this.stopped = 0;
    this.crashT = 0;
    this.cruiseT = 0;
    this.pinned = null;
    this.frightened.clear();
    this.plane = this.parkedAt(STRIP_BY_ID[this.company.at]);
    this.start = { x: this.plane.x, z: this.plane.z };
    this.input.reset();
    this.cam.reset();
    this.frameTitle();
    this.bundle.camera.updateProjectionMatrix();
    this.hud.clearNotice();
    this.hud.action('');
    this.hud.show(true);
    this.last = performance.now();
  }

  private wanted(): Set<StripId> {
    return new Set(this.company.items.map((it) => it.to as StripId));
  }

  /** The strip the plate points at: the pinned one while freight is still going there, else the nearest. */
  private target(): StripDef | null {
    const wanted = [...this.wanted()];
    if (!wanted.length) return null;
    if (this.pinned && wanted.includes(this.pinned)) return STRIP_BY_ID[this.pinned];
    const p = this.plane;
    wanted.sort((a, b) => Math.hypot(STRIP_BY_ID[a].x - p.x, STRIP_BY_ID[a].z - p.z) - Math.hypot(STRIP_BY_ID[b].x - p.x, STRIP_BY_ID[b].z - p.z));
    return STRIP_BY_ID[wanted[0]];
  }

  private nextTarget(): void {
    const wanted = [...this.wanted()];
    const cur = this.target();
    if (wanted.length < 2 || !cur) return;
    this.pinned = wanted[(wanted.indexOf(cur.id) + 1) % wanted.length];
    this.audio.click();
  }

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
    for (const ev of stepHold(hold, c.items, { aLong: p.aLong, jolt: p.jolt, shake: p.shake, roll: p.roll }, dt)) {
      const it = c.items.find((x) => x.id === ev.id);
      if (!it) continue;
      if (ev.type === 'shift') {
        this.hud.notify(`${it.name} slid ${ev.aft ? 'aft' : 'forward'}`);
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
      this.audio.crash();
      this.audio.quiet();
      this.hud.clearNotice();
      this.hud.action('');
      this.hud.coach('');
      const water = ev.why === 'water';
      for (let i = 0; i < 8; i++) this.dust.puff(p.x, p.y - 0.5 + i * 0.3, p.z, water ? 0xeaf4f8 : i % 2 ? 0x3c3a36 : 0x8a8375, 2.2 + i * 0.4, 1.4 + i * 0.15);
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
    else if (p.boundaryWarning) this.hud.notify('Edge of the valley', false, 0.5);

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
    if (strip && this.log.airTime > 2) return this.delivered(strip);
    const moved = Math.hypot(p.x - this.start.x, p.z - this.start.z) > 12;
    this.hud.action(!strip ? `Call a tow, ${money(TOW)}` : moved ? 'Back to the freight board' : '');
    // just off the edge of one: it can still be taxied on
    if (!strip && STRIPS.some((s) => stripDistance(s, p.x, p.z) < 60)) this.hud.notify('Off the strip: taxi back on', false, 0.5);
  }

  private contextAction(): void {
    // Enter or Space on the title is the big button
    if (this.mode === 'title' && $('pause').hidden && $('confirm').hidden) {
      // (a focused button answers the key itself)
      if (!(document.activeElement instanceof HTMLButtonElement)) $('btn-start').click();
      return;
    }
    if (this.mode !== 'flight' || this.paused || this.plane.crashed || this.stopped < 0.7) return;
    const p = this.plane;
    if (stripAt(p.x, p.z, 3)) return this.enterBoard();
    tow(this.company);
    this.audio.denied();
    this.enterBoard();
  }

  private delivered(strip: StripDef): void {
    const c = this.company;
    this.mode = 'paper';
    this.hud.show(false);
    this.audio.quiet();
    const r = settle(c, this.log, strip.id);
    if (r.delivered && !c.told.includes('first')) c.told.push('first');
    settleHold(c.items);
    this.sky = skyFor(c.legs);
    this.save();
    showReceipt(r, c);
    if (r.grade) window.setTimeout(() => this.audio.stamp(), 330);
    if (r.total > 0) window.setTimeout(() => this.audio.cash(), 760);
  }

  private wrecked(): void {
    const c = this.company;
    const why = this.plane.crashed ?? 'hard';
    this.mode = 'paper';
    this.hud.show(false);
    const bill = wreck(c, why);
    this.sky = skyFor(c.legs);
    this.save();
    showBill(bill, c);
    window.setTimeout(() => this.audio.stamp(), 330);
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

  // ------------------------------------------------------------ every frame

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const dt = clamp((now - this.last) / 1000 || 0, 0, 0.05);
    this.last = now;
    this.t += dt;
    if (this.mode === 'flight' && !this.paused) this.stepFlight(dt);
    this.draw(this.paused ? 0 : dt);
  };

  private draw(dt: number): void {
    const { camera, renderer, scene, heightField: hf } = this.bundle;
    const p = this.plane;
    const c = this.company;
    const wind = windAt(this.sky, this.mode === 'flight' ? this.legT : this.t);
    this.heron.sync(p, this.mode === 'flight' ? dt : dt * 0.35);
    this.shadow.update(p.x, p.z, p.agl, p.yaw, hf);
    this.dust.update(dt);
    const wanted = this.mode === 'flight' ? this.wanted() : new Set<StripId>();
    this.strips.update(this.t, wind, wanted, camera.position);
    updateProps(this.props, this.t);
    this.bundle.update(dt, this.t);

    if (this.mode === 'flight') {
      this.cam.update(camera, p, dt, (x, z) => hf.sample(x, z));
      const hold = holdOf(c);
      const trim = trimOf(hold, c.items, this.legT);
      const t = this.target();
      this.hud.update({ plane: p, stall: speeds(HERON, trim).stall, target: t, ...this.plate(t), wind, hold, items: c.items, trim, wanted, open: new Set(openStrips(standingOf(c))), lever: throttleToLever(p.throttle) }, dt);
    } else {
      // standing at the strip: the view walks slowly round the aeroplane
      this.cam.update(camera, p, dt, (x, z) => hf.sample(x, z), { orbit: { x: p.x, y: p.y + 0.6, z: p.z, r: 21, t: this.t, a0: -p.yaw + 2.5 } });
    }
    // the board covers the valley: draw it now and then, not sixty times a second
    this.frames++;
    if (this.mode !== 'board' || this.frames % 6 === 0) renderer.render(scene, camera);
  }

  /** The second line of the destination plate. */
  private plate(t: StripDef | null): { info: string; hurry: boolean } {
    if (!t) return { info: 'Land at any strip', hurry: false };
    const p = this.plane;
    const c = this.company;
    const d = Math.hypot(t.x - p.x, t.z - p.z);
    const more = this.wanted().size - 1;
    const far = `${d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 10) * 10} m`}${more > 0 ? `, then ${more} more` : ''}`;
    if (d < 800 && !p.onGround) {
      // close in: which way to put it down today
      const a = arrival(t, meanWind(this.sky), p);
      const way = compass(headingDeg(stripYaw(t, a.towardB)));
      return { info: `Land heading ${way}${t.oneWay ? ', uphill' : ''}. ${SURFACE_WORD[t.surface]} ${t.length} m`, hurry: false };
    }
    const rush = c.items.filter((it) => it.to === t.id && it.rush > 0 && it.condition >= RUINED).sort((a, b) => a.rush - a.age - (b.rush - b.age))[0];
    if (rush && rush.age < rush.rush) return { info: `${far}. Tip for ${clock(rush.rush - rush.age)}`, hurry: rush.rush - rush.age < 20 };
    return { info: far, hurry: false };
  }

  // ------------------------------------------------------------ for tests in the browser

  /** `?qa` in the address exposes the game as `window.__freight`; these drive it from a script. */
  qa = {
    state: (): { mode: Mode; plane: PlaneState; company: Company; items: number; cells: number } => ({ mode: this.mode, plane: this.plane, company: this.company, items: this.company.items.length, cells: cells(holdOf(this.company)) }),
    /** Hold the controls (null lets go). */
    fly: (inp: Partial<PlaneInput> | null): void => {
      this.qaInput = inp;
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
    /** Run the leg forward without waiting for the clock. */
    step: (seconds: number): void => {
      for (let i = 0; i < seconds * 60 && this.mode === 'flight'; i++) this.stepFlight(1 / 60);
    },
  };
}
