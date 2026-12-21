/**
 * Everything you hear, synthesised: the aeroplane's engine, the truck's and
 * the scow's, the air, the tyres, the water, the stall horn, and the knocks, thumps and stamps of
 * freight work; the place you stand at (its air and water, its birds, its work, the rain); and the
 * few notes the day closes on. No audio files. Starts on the first tap (browsers require it).
 */
import { clamp } from './math';
import type { Ambience, Phrase } from '../world/soundscape';

export interface EngineSound {
  throttle: number;
  /** Airspeed (m/s). */
  speed: number;
  /** Rolling: ground speed (m/s) and how rough the ground is (0..1). 0 in the air. */
  rolling: number;
  rough: number;
  /** 0 flying .. 1 stalled (the horn sounds above a half). */
  stall: number;
}

export class Audio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engine: { osc: OscillatorNode[]; lfo: OscillatorNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  private wind: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private rumble: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private horn: { gain: GainNode } | null = null;
  private noise: AudioBuffer | null = null;
  private on = true;
  private running = false;

  /** Call from a tap. Safe to call again. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.on ? 0.8 : 0;
    this.master.connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // engine: two saws a fifth of a tone apart through a low-pass, chopped by the propeller
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 300;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const chop = ctx.createGain();
    chop.gain.value = 0.75;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 18;
    const depth = ctx.createGain();
    depth.gain.value = 0.25;
    lfo.connect(depth).connect(chop.gain);
    const osc = [0, 7].map((detune) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.detune.value = detune;
      o.connect(filter);
      o.start();
      return o;
    });
    filter.connect(chop).connect(gain).connect(this.master);
    lfo.start();
    this.engine = { osc, lfo, gain, filter };

    this.wind = this.loop('bandpass', 900);
    this.rumble = this.loop('lowpass', 140);

    const hornGain = ctx.createGain();
    hornGain.gain.value = 0;
    const horn = ctx.createOscillator();
    horn.type = 'square';
    horn.frequency.value = 520;
    const hornFilter = ctx.createBiquadFilter();
    hornFilter.type = 'lowpass';
    hornFilter.frequency.value = 1400;
    horn.connect(hornFilter).connect(hornGain).connect(this.master);
    horn.start();
    this.horn = { gain: hornGain };
  }

  private loop(type: BiquadFilterType, freq: number): { gain: GainNode; filter: BiquadFilterNode } {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.master!);
    src.start();
    return { gain, filter };
  }

  // ---- the place you stand at ------------------------------------------------------------------------------------

  private amb: {
    bus: GainNode;
    air: { gain: GainNode; filter: BiquadFilterNode };
    water: { gain: GainNode; filter: BiquadFilterNode };
    /** How far the water swells and falls. */
    swell: GainNode;
    rain: { gain: GainNode; filter: BiquadFilterNode };
    hum: { osc: OscillatorNode; gain: GainNode };
  } | null = null;

  private ambient(): NonNullable<Audio['amb']> | null {
    if (this.amb) return this.amb;
    if (!this.ctx || !this.master) return null;
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(this.master);
    const loop = (type: BiquadFilterType, freq: number, q = 1): { gain: GainNode; filter: BiquadFilterNode } => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(bus);
      src.start(0, Math.random() * 1.5);
      return { gain, filter };
    };
    const air = loop('bandpass', 320, 0.6);
    // water against a beach or a quay: low, and swelling and falling as it comes in
    const water = loop('lowpass', 420);
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.13;
    const depth = ctx.createGain();
    depth.gain.value = 0;
    swell.connect(depth).connect(water.gain.gain);
    swell.start();
    // rain on everything: a soft wide hiss, not a sharp one
    const rain = loop('bandpass', 2400, 0.35);
    // a machine's note: a saw through a low filter, never louder than the place's air
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 40;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 160;
    const hg = ctx.createGain();
    hg.gain.value = 0;
    osc.connect(lp).connect(hg).connect(bus);
    osc.start();
    this.amb = { bus, air, water, swell: depth, rain, hum: { osc, gain: hg } };
    return this.amb;
  }

  /**
   * The place's sound, every frame: `a` what it sounds like now (null: nothing but the rain, as on a trip, where
   * the engine says everything else), `rain` 0..1 in any case.
   */
  ambience(a: Ambience | null, rain: number, dt: number): void {
    const amb = this.ambient();
    if (!amb || !this.ctx) return;
    const t = this.ctx.currentTime;
    const set = (p: AudioParam, v: number, k = 0.8): void => {
      p.setTargetAtTime(v, t, k);
    };
    set(amb.rain.gain.gain, clamp(rain, 0, 1) * 0.08, 0.6);
    set(amb.air.gain.gain, (a?.air ?? 0) * 0.11);
    set(amb.water.gain.gain, (a?.water ?? 0) * 0.1);
    set(amb.swell.gain, (a?.water ?? 0) * 0.05);
    set(amb.hum.gain.gain, (a?.hum ?? 0) * 0.05, 0.6);
    if (a?.humHz) set(amb.hum.osc.frequency, a.humHz, 0.3);
    if (!a || dt <= 0) return;
    // the things that happen now and then, at their own rate
    const now = (rate: number): boolean => Math.random() < rate * Math.min(dt, 0.1);
    if (now(a.gulls)) this.gull();
    if (now(a.birds)) this.bird();
    if (now(a.knocks)) this.knock();
    if (now(a.saws)) this.saw();
  }

  /** A gull: a falling cry, twice. */
  private gull(): void {
    const f = 1500 + Math.random() * 400;
    for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) this.tone(f, 0.22, 0.022, 'triangle', f * 0.72, i * 0.27, this.amb!.bus);
  }
  /** A small bird in a hedge: a few quick notes. */
  private bird(): void {
    const f = 2800 + Math.random() * 1600;
    const n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) this.tone(f * (1 + (i % 2) * 0.12), 0.06, 0.012, 'sine', f * 1.25, i * 0.085, this.amb!.bus);
  }
  /** Somebody at work: a hammer, a wagon's buffers, a chain dropped. */
  private knock(): void {
    const f = 140 + Math.random() * 160;
    this.tone(f, 0.12, 0.05, 'sine', f * 0.6, 0, this.amb!.bus);
    this.burst(0.05, 1200 + Math.random() * 800, 0.03, 'bandpass', this.amb!.bus);
  }
  /** A saw going through a log: it bites, sings, and comes out. */
  private saw(): void {
    if (!this.ctx || !this.noise) return;
    const t = this.ctx.currentTime;
    const dur = 1.4 + Math.random();
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1700, t);
    f.frequency.linearRampToValueAtTime(2300, t + dur);
    f.Q.value = 6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.3);
    g.gain.setValueAtTime(0.05, t + dur - 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.amb!.bus);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  // ---- the day's last notes --------------------------------------------------------------------------------------

  /** A few soft notes as the ledger comes up: a reed and a low string under the first and the last. */
  theme(phrase: Phrase): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + 0.55;
    const beat = 0.42;
    // a little room for them to ring in
    const out = ctx.createGain();
    out.gain.value = 1;
    const echo = ctx.createDelay(1);
    echo.delayTime.value = 0.28;
    const back = ctx.createGain();
    back.gain.value = 0.28;
    out.connect(this.master);
    out.connect(echo).connect(back).connect(echo);
    back.connect(this.master);
    const key = 196; // G
    let at = start;
    phrase.forEach(([semi, beats], i) => {
      const f = key * 2 ** (semi / 12);
      const len = beats * beat;
      this.note(f, at, len * 1.1, 0.05, 'triangle', out);
      this.note(f * 2, at, len * 0.9, 0.012, 'sine', out);
      if (i === 0 || i === phrase.length - 1) this.note((key * 2 ** ((i === 0 ? 0 : phrase[phrase.length - 1][0] % 12) / 12)) / 2, at, len + beat, 0.035, 'sine', out);
      at += len;
    });
    // (the room is let go once the last note has rung out)
    window.setTimeout(() => out.disconnect(), (at - ctx.currentTime + 2) * 1000);
  }

  private note(f: number, at: number, len: number, vol: number, type: OscillatorType, to: AudioNode): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.05);
    g.gain.setTargetAtTime(vol * 0.6, at + 0.05, len * 0.3);
    g.gain.setTargetAtTime(0.0001, at + len * 0.85, 0.12);
    o.connect(lp).connect(g).connect(to);
    o.start(at);
    o.stop(at + len + 0.8);
  }

  setEnabled(on: boolean): void {
    this.on = on;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05);
  }

  /** The continuous sounds, every frame while flying. */
  fly(s: EngineSound): void {
    if (!this.ctx || !this.engine || !this.wind || !this.rumble || !this.horn) return;
    const t = this.ctx.currentTime;
    this.running = true;
    const rpm = 0.3 + 0.7 * s.throttle + clamp(s.speed / 60, 0, 1) * 0.12;
    for (const o of this.engine.osc) o.frequency.setTargetAtTime(52 + rpm * 70, t, 0.08);
    this.engine.lfo.frequency.setTargetAtTime(9 + rpm * 22, t, 0.08);
    this.engine.filter.frequency.setTargetAtTime(240 + s.throttle * 900, t, 0.1);
    this.engine.gain.gain.setTargetAtTime(0.1 + 0.16 * s.throttle, t, 0.1);
    this.wind.gain.gain.setTargetAtTime(clamp((s.speed - 8) / 45, 0, 1) ** 1.5 * 0.2, t, 0.15);
    this.wind.filter.frequency.setTargetAtTime(500 + s.speed * 22, t, 0.15);
    this.rumble.gain.gain.setTargetAtTime(clamp(s.rolling / 22, 0, 1) * (0.14 + 0.5 * s.rough), t, 0.06);
    // the horn: an urgent on-and-off
    const beep = s.stall > 0.5 && Math.floor(t * 5) % 2 === 0;
    this.horn.gain.gain.setTargetAtTime(beep ? 0.07 : 0, t, 0.015);
  }

  /** The continuous sounds of the truck, every frame while driving: speed in m/s, the rest 0..1. */
  drive(s: { throttle: number; speed: number; rough: number; skid: number; spin: number }): void {
    if (!this.ctx || !this.engine || !this.wind || !this.rumble || !this.horn) return;
    const t = this.ctx.currentTime;
    this.running = true;
    // a diesel through its gears: the revs climb with the speed and drop back at each change
    const gear = Math.min(3, Math.floor(s.speed / 6.5));
    const revs = clamp(0.2 + 0.5 * clamp(s.speed / 6.5 - gear, 0, 1.4) + 0.25 * s.throttle + 0.35 * s.spin, 0, 1.3);
    for (const o of this.engine.osc) o.frequency.setTargetAtTime(30 + revs * 46, t, 0.09);
    this.engine.lfo.frequency.setTargetAtTime(7 + revs * 15, t, 0.09);
    this.engine.filter.frequency.setTargetAtTime(170 + s.throttle * 480 + revs * 140, t, 0.1);
    this.engine.gain.gain.setTargetAtTime(0.12 + 0.17 * s.throttle, t, 0.1);
    // tyres letting go: a hiss on gravel, a howl on a sealed road
    const slip = Math.max(s.skid, s.spin * 0.8);
    this.wind.gain.gain.setTargetAtTime(clamp(slip, 0, 1) * 0.17, t, 0.05);
    this.wind.filter.frequency.setTargetAtTime(1500 - 700 * s.rough, t, 0.1);
    this.rumble.gain.gain.setTargetAtTime(clamp(s.speed / 20, 0, 1) * (0.12 + 0.5 * s.rough), t, 0.06);
    this.horn.gain.gain.setTargetAtTime(0, t, 0.015);
  }

  /** The continuous sounds of the scow, every frame under way: the lever -1..1, speed through the water in m/s, the chop in metres, and how hard the bottom is dragging on her 0..1. */
  sail(s: { lever: number; speed: number; chop: number; grind: number }): void {
    if (!this.ctx || !this.engine || !this.wind || !this.rumble || !this.horn) return;
    const t = this.ctx.currentTime;
    this.running = true;
    // a slow diesel: every stroke can be counted at a crawl
    const revs = 0.2 + 0.8 * Math.abs(s.lever);
    for (const o of this.engine.osc) o.frequency.setTargetAtTime(23 + revs * 24, t, 0.18);
    this.engine.lfo.frequency.setTargetAtTime(3.2 + revs * 7.5, t, 0.18);
    this.engine.filter.frequency.setTargetAtTime(140 + revs * 320, t, 0.12);
    this.engine.gain.gain.setTargetAtTime(0.13 + 0.15 * Math.abs(s.lever), t, 0.12);
    // the water along her side, and slapping under the bow in a chop
    this.wind.gain.gain.setTargetAtTime(clamp(s.speed / 11, 0, 1) ** 1.4 * 0.12 + clamp(s.chop, 0, 0.6) * 0.12, t, 0.2);
    this.wind.filter.frequency.setTargetAtTime(380 + s.speed * 45, t, 0.2);
    // sand and gravel under the keel
    this.rumble.gain.gain.setTargetAtTime(clamp(s.grind, 0, 1) * 0.55, t, 0.05);
    this.horn.gain.gain.setTargetAtTime(0, t, 0.015);
  }

  /** Engine off (at the board, on the paperwork). */
  quiet(): void {
    if (!this.ctx || !this.running) return;
    const t = this.ctx.currentTime;
    this.running = false;
    this.engine?.gain.gain.setTargetAtTime(0, t, 0.25);
    this.wind?.gain.gain.setTargetAtTime(0, t, 0.2);
    this.rumble?.gain.gain.setTargetAtTime(0, t, 0.1);
    this.horn?.gain.gain.setTargetAtTime(0, t, 0.02);
  }

  private burst(dur: number, freq: number, vol: number, type: BiquadFilterType = 'lowpass', to?: AudioNode): void {
    if (!this.ctx || !this.noise || !this.master) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.3), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(to ?? this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }

  private tone(freq: number, dur: number, vol: number, type: OscillatorType = 'sine', to = freq, delay = 0, out?: AudioNode): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(out ?? this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** Wheels meeting the ground: `hard` 0 a kiss .. 1 a thump. */
  touchdown(hard: number): void {
    this.burst(0.18 + 0.2 * hard, 900, 0.18 + 0.4 * hard, 'bandpass');
    this.tone(90, 0.18 + 0.15 * hard, 0.15 + 0.4 * hard, 'sine', 45);
  }
  crash(): void {
    this.burst(1.1, 1800, 0.9);
    this.tone(70, 0.7, 0.7, 'sine', 30);
    this.burst(0.5, 3000, 0.3, 'highpass');
  }
  /** Something went into the water. */
  splash(): void {
    this.burst(0.5, 1400, 0.3, 'bandpass');
    this.burst(0.3, 300, 0.25);
  }
  /** Something in the hold went where it should not. */
  thud(): void {
    this.tone(120, 0.16, 0.35, 'sine', 60);
    this.burst(0.08, 500, 0.2);
  }
  broken(): void {
    this.burst(0.25, 5000, 0.3, 'highpass');
    this.tone(1900, 0.1, 0.08, 'triangle', 900);
  }
  click(): void {
    this.tone(660, 0.05, 0.08, 'triangle', 440);
  }
  /** A load set down in the hold. */
  load(): void {
    this.tone(140, 0.1, 0.22, 'sine', 80);
    this.burst(0.05, 800, 0.08);
  }
  strap(): void {
    this.burst(0.07, 3200, 0.14, 'bandpass');
    this.tone(1300, 0.04, 0.05, 'square', 900);
  }
  /** The rubber stamp coming down. */
  stamp(): void {
    this.tone(95, 0.2, 0.6, 'sine', 50);
    this.burst(0.09, 700, 0.3);
  }
  /** The till. */
  cash(): void {
    this.tone(1320, 0.5, 0.12, 'sine');
    this.tone(1980, 0.6, 0.08, 'sine', 1980, 0.07);
  }
  denied(): void {
    this.tone(180, 0.14, 0.14, 'square', 140);
  }
}
