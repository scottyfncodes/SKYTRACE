import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Input, shapeAxis } from '../src/core/input';
import { applyVerticalMode, DEFAULT_PREFS, loadPrefs, otherSide, PREFS_KEY, savePrefs } from '../src/core/settings';
import { SAVE_KEY, loadCompany, newCompany, saveCompany } from '../src/freight/company';
import { SURFACE } from '../src/freight/field';
import { GEAR, parked, stepPlane, type PlaneEnv, type PlaneInput, type PlaneState } from '../src/vehicle/plane';

function memStorage(): { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void } {
  const map = new Map<string, string>();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}

describe('vertical mode', () => {
  const samples: PlaneInput[] = [];
  for (const roll of [-1, -0.4, 0, 0.6, 1]) for (const pitch of [-1, -0.3, 0, 0.25, 1]) for (const throttleDelta of [-1, 0, 1]) samples.push({ roll, pitch, throttleDelta, assist: false });

  it('standard returns the input unchanged', () => {
    for (const s of samples) expect(applyVerticalMode(s, 'standard')).toBe(s);
  });

  it('inverted flips only the pitch sign', () => {
    for (const s of samples) {
      const out = applyVerticalMode(s, 'inverted');
      expect(out.pitch).toBe(s.pitch === 0 ? 0 : -s.pitch);
      expect(Object.is(out.pitch, -0)).toBe(false);
      expect(out.roll).toBe(s.roll);
      expect(out.throttleDelta).toBe(s.throttleDelta);
    }
  });

  it('inverted: the same stick climbs one way and dives the other, throttle unaffected', () => {
    const env: PlaneEnv = { height: () => 0, obstacle: () => 0, ground: () => SURFACE.tarmac, air: () => ({ x: 0, y: 0, z: 0 }) };
    const start: PlaneState = { ...parked(0, 0, 0, 0), onGround: false, speed: 30, y: 300 + GEAR, agl: 300, pitch: 0, throttle: 0.6 };
    const up: PlaneInput = { roll: 0, pitch: 1, throttleDelta: 1, assist: false };
    let std = start;
    let inv = start;
    for (let i = 0; i < 90; i++) {
      std = stepPlane(std, applyVerticalMode(up, 'standard'), 1 / 60, env);
      inv = stepPlane(inv, applyVerticalMode(up, 'inverted'), 1 / 60, env);
    }
    expect(std.y).toBeGreaterThan(start.y);
    expect(inv.y).toBeLessThan(start.y);
    expect(inv.throttle).toBe(std.throttle);
  });
});

describe('preferences', () => {
  it('default to stick-up-climbs, steering on the left, landing assist and sound on', () => {
    const st = memStorage();
    expect(DEFAULT_PREFS).toEqual({ verticalMode: 'standard', steer: 'left', assist: true, sound: true });
    expect(loadPrefs(st)).toEqual(DEFAULT_PREFS);
  });

  it('keep what an earlier version saved, and fill in what it did not know about', () => {
    const st = memStorage();
    st.setItem(PREFS_KEY, JSON.stringify({ verticalMode: 'inverted', steer: 'right' }));
    expect(loadPrefs(st)).toEqual({ verticalMode: 'inverted', steer: 'right', assist: true, sound: true });
  });

  it('round-trip, and reject junk', () => {
    const st = memStorage();
    savePrefs({ verticalMode: 'inverted', steer: 'right', assist: false, sound: false }, st);
    expect(loadPrefs(st)).toEqual({ verticalMode: 'inverted', steer: 'right', assist: false, sound: false });
    st.setItem(PREFS_KEY, JSON.stringify({ verticalMode: 'sideways', steer: 'middle', assist: 'yes', sound: 0 }));
    expect(loadPrefs(st)).toEqual(DEFAULT_PREFS);
    st.setItem(PREFS_KEY, '{not json');
    expect(loadPrefs(st)).toEqual(DEFAULT_PREFS);
  });

  it('are kept apart from the company save: a new outfit keeps the control setup', () => {
    const st = memStorage();
    savePrefs({ ...DEFAULT_PREFS, verticalMode: 'inverted' }, st);
    const c = newCompany();
    c.cash = 900;
    saveCompany(c, st);
    st.removeItem(SAVE_KEY);
    expect(loadCompany(st).cash).toBe(newCompany().cash);
    expect(loadPrefs(st).verticalMode).toBe('inverted');
  });

  it('tolerate storage that throws', () => {
    const bad = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    expect(loadPrefs(bad)).toEqual(DEFAULT_PREFS);
    expect(() => savePrefs({ ...DEFAULT_PREFS }, bad)).not.toThrow();
  });

  it('put the lever opposite the steering thumb', () => {
    expect(otherSide('left')).toBe('right');
    expect(otherSide('right')).toBe('left');
  });
});

// ---- the real Input class, driven through stubbed DOM events ----
type Handler = (e: Record<string, unknown>) => void;
function fakeEl() {
  const h: Record<string, Handler> = {};
  return {
    h,
    addEventListener: (t: string, f: Handler) => void (h[t] = f),
    setPointerCapture: () => undefined,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 40, height: 200 }),
    classList: { add: () => undefined, remove: () => undefined },
    style: {} as Record<string, string>,
  };
}

describe('Input', () => {
  let win: Record<string, Handler>;
  beforeEach(() => {
    win = {};
    vi.stubGlobal('window', { addEventListener: (t: string, f: Handler) => void (win[t] = f) });
    vi.stubGlobal('navigator', { maxTouchPoints: 0 });
  });
  afterEach(() => vi.unstubAllGlobals());

  const make = () => {
    const zone = fakeEl();
    const knob = fakeEl();
    const thr = fakeEl();
    const input = new Input(zone as unknown as HTMLElement, knob as unknown as HTMLElement, thr as unknown as HTMLElement);
    const ev = (o: Record<string, unknown>) => ({ preventDefault: () => undefined, pointerId: 1, repeat: false, ...o });
    return {
      input,
      stick: (dx: number, dy: number) => {
        zone.h.pointerdown(ev({ clientX: 100, clientY: 100 }));
        zone.h.pointermove(ev({ clientX: 100 + dx, clientY: 100 + dy }));
      },
      release: () => zone.h.pointerup(ev({})),
      key: (key: string, down: boolean) => win[down ? 'keydown' : 'keyup'](ev({ key })),
      leverAt: (y: number) => thr.h.pointerdown(ev({ clientY: y, pointerId: 2 })),
      blur: () => win.blur({}),
    };
  };

  it('stick up and the up arrow both climb', () => {
    const t = make();
    t.stick(0, -54);
    expect(t.input.read().pitch).toBe(1);
    t.release();
    t.key('ArrowUp', true);
    expect(t.input.read().pitch).toBe(1);
    t.key('ArrowUp', false);
    t.key('s', true);
    expect(t.input.read().pitch).toBe(-1);
  });

  it('inverted reverses the vertical axis only, on the next read', () => {
    const t = make();
    t.stick(30, -54);
    expect(t.input.read().pitch).toBeGreaterThan(0);
    t.input.verticalMode = 'inverted';
    const s = t.input.read();
    expect(s.pitch).toBeLessThan(0);
    expect(s.roll).toBeGreaterThan(0);
  });

  it('is gentle near the centre of the stick and full at the edge', () => {
    const t = make();
    t.stick(27, 0);
    expect(t.input.read().roll).toBeCloseTo(shapeAxis(0.5));
    expect(shapeAxis(0.5)).toBeLessThan(0.5);
    expect(shapeAxis(0.05)).toBe(0);
    expect(shapeAxis(1)).toBe(1);
    expect(shapeAxis(-1)).toBe(-1);
  });

  it('works the lever from the keys (E up, Q down) and by touch, whatever the vertical setting', () => {
    for (const mode of ['standard', 'inverted'] as const) {
      const t = make();
      t.input.verticalMode = mode;
      t.key('e', true);
      expect(t.input.read().throttleDelta).toBe(1);
      t.key('e', false);
      t.key('q', true);
      expect(t.input.read().throttleDelta).toBe(-1);
      t.leverAt(20); // near the top of a 200 px lever
      expect(t.input.touchThrottle).toBeCloseTo(0.9);
    }
  });

  it('does not use Ctrl for anything: Ctrl+W would close the tab mid-flight', () => {
    const t = make();
    t.key('Control', true);
    expect(t.input.read()).toEqual({ roll: 0, pitch: 0, throttleDelta: 0 });
  });

  it('Space and Enter press the context button, Escape pauses, and neither touches the flight axes', () => {
    const t = make();
    let acted = 0;
    let paused = 0;
    t.input.onAction('action', () => acted++);
    t.input.onAction('pause', () => paused++);
    for (const k of [' ', 'Enter', 'Escape']) {
      t.key(k, true);
      t.key(k, false);
    }
    expect([acted, paused]).toEqual([2, 1]);
    expect(t.input.read()).toEqual({ roll: 0, pitch: 0, throttleDelta: 0 });
    expect(t.input.consume('pause')).toBe(true);
    expect(t.input.consume('pause')).toBe(false);
  });

  it('lets go of everything when the window loses focus', () => {
    const t = make();
    t.key('ArrowLeft', true);
    t.stick(40, 0);
    t.leverAt(20);
    t.blur();
    expect(t.input.read()).toEqual({ roll: 0, pitch: 0, throttleDelta: 0 });
    expect(t.input.touchThrottle).toBeNull();
  });
});
