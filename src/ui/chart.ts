/**
 * The chart of the country, pinned up beside the freight board: the ground
 * and the roads, the districts lettered across it, and every place freight
 * goes to, marked as the strips are known (green circle, blue square, black
 * diamond). Two views: the whole country, and the valley the outfit started
 * in, where the places stand close together. Pick a place to read what it
 * is, the ways in, what it sends and what it takes.
 */
import { VEHICLE_NAME, standingTitle, type Company } from '../freight/company';
import { NEEDS, THRIVE, daysWord, isThriving, isWorking, stoppedSending, supplyOf, suppliers, type CountryLine, type Supply } from '../freight/stock';
import { TRADE, VEHICLES, bigState, journey, wayDistance } from '../freight/jobs';
import { PEOPLE } from '../freight/people';
import { RUN_LANES, runKit, runOffer, runWage } from '../freight/runs';
import { STORE, keepAt, storeCost, winterWay } from '../freight/winter';
import { WORKS, builtCount, workAt, workWords, type Works } from '../freight/works';
import { BASIN_HALF, PEAK, PLACES, PLACE_BY_ID, WORLD_HALF, type PlaceDef, type PlaceId } from '../world/worldData';
import { BY, wayTo } from './board';
import { esc, money, ratingMark } from './dom';
import { ROAD_INK, drawGround, roadPaths, WATER_INK, waterPath } from './map';

export type ChartView = 'country' | 'valley';

/** What each view shows: a square of the country, `span` metres across, centred on (cx, cz). */
export const VIEWS: Record<ChartView, { cx: number; cz: number; span: number }> = {
  country: { cx: 0, cz: 0, span: WORLD_HALF * 2 },
  valley: { cx: 0, cz: 0, span: BASIN_HALF * 2 + 160 },
};

/** The district each place lies in, as the country names it. */
export const DISTRICT: Record<PlaceId, string> = {
  airfield: 'The valley',
  quarry: 'The valley',
  sands: 'The valley',
  sawmill: 'The valley',
  kell: 'The valley',
  village: 'The valley',
  mine: 'The valley',
  inn: 'The valley',
  lowmoor: 'The valley',
  birk: 'The valley',
  ashby: 'The Dale',
  forcefoot: 'The Dale',
  tarn: 'Kell Range',
  corrie: 'Kell Range',
  redwater: 'The badlands',
  mesa: 'The badlands',
  port: 'The coast',
  skerry: 'The coast',
};

/** The lettering across each view: districts on the country, the landmarks in the valley. */
const LETTERING: Record<ChartView, readonly { text: string; x: number; z: number; sea?: boolean; upright?: boolean }[]> = {
  country: [
    { text: 'The Dale', x: -1750, z: 1500 },
    { text: 'Westmoor', x: -3790, z: -300, upright: true },
    { text: 'Kell Range', x: -700, z: -2250 },
    { text: 'The badlands', x: 2520, z: -760 },
    { text: 'The coast', x: -300, z: 2750 },
    { text: 'Open sea', x: -700, z: 3800, sea: true },
  ],
  valley: [
    { text: 'Mount Kell', x: PEAK.x, z: PEAK.z + 150 },
    { text: 'Harrow Gorge', x: 1030, z: 20, upright: true },
  ],
};

/** The places a view shows (the country shows the valley's too, but names only home). */
export function placesIn(view: ChartView): readonly PlaceDef[] {
  if (view === 'country') return PLACES;
  return PLACES.filter((p) => DISTRICT[p.id] === 'The valley');
}

const named = (view: ChartView, p: PlaceDef): boolean => view === 'valley' || DISTRICT[p.id] !== 'The valley' || p.id === 'airfield';

const SURFACE_WORD = { tarmac: 'Sealed', gravel: 'Gravel', grass: 'Grass', sand: 'Sand' } as const;

/** What a place is for, as the chart tells it: the ways in, what it sends and what it takes. */
export function placeFacts(id: PlaceId): { ways: { by: 'Strip' | 'Road' | 'Water'; text: string }[]; sends: string[]; takes: string[] } {
  const p = PLACE_BY_ID[id];
  const ways: { by: 'Strip' | 'Road' | 'Water'; text: string }[] = [];
  if (p.strip) ways.push({ by: 'Strip', text: `${SURFACE_WORD[p.strip.surface]}, ${p.strip.length} m. ${p.strip.note}` });
  if (p.yard) ways.push({ by: 'Road', text: p.road });
  if (p.landing) ways.push({ by: 'Water', text: p.landing.note });
  const unique = (names: string[]): string[] => [...new Set(names)];
  const sends = unique(TRADE[id].map((g) => g.name));
  const takes = unique((Object.keys(TRADE) as PlaceId[]).filter((from) => from !== id).flatMap((from) => TRADE[from].filter((g) => g.to.includes(id)).map((g) => g.name)));
  return { ways, sends, takes };
}

/** The place nearest a point on the chart (0..1 across and down), if one is close enough to mean it. */
export function pickPlace(view: ChartView, u: number, v: number, reach: number): PlaceId | null {
  const w = VIEWS[view];
  let best: PlaceId | null = null;
  let bestD = reach;
  for (const p of placesIn(view)) {
    const d = Math.hypot((p.x - w.cx) / w.span + 0.5 - u, (p.z - w.cz) / w.span + 0.5 - v);
    if (d < bestD) {
      bestD = d;
      best = p.id;
    }
  }
  return best;
}

/** Is a point on the country chart inside the valley (where a tap means: look closer)? */
export function inValley(u: number, v: number): boolean {
  const w = VIEWS.country;
  const x = (u - 0.5) * w.span + w.cx;
  const z = (v - 0.5) * w.span + w.cz;
  return Math.abs(x) < BASIN_HALF && Math.abs(z) < BASIN_HALF;
}

/** How to get from one place to another: each vehicle that can go all the way, and the quickest way for a load. */
export function waysBetween(from: PlaceId, to: PlaceId): { direct: string[]; quickest: string } {
  const direct = VEHICLES.filter((v) => wayDistance(v, from, to) < Infinity).map((v) => `${VEHICLE_NAME[v]}, ${v === 'heron' ? wayTo(from, to) : `${(wayDistance(v, from, to) / 1000).toFixed(1)} km by ${BY[v]}`}`);
  const legs = journey(from, to)?.legs ?? [];
  const quickest = legs.map((l, i) => `${i ? 'then ' : ''}by ${BY[l.by]}${i < legs.length - 1 ? ` to ${PLACE_BY_ID[l.to].name}` : ''}`).join(', ');
  return { direct, quickest };
}

/** "in the Dale", "on the Kell Range": where a place is, as you would say it. */
const whereIn = (district: string): string => `${/Range|coast/.test(district) ? 'on' : 'in'} ${district.replace(/^The /, 'the ').replace(/^Kell/, 'the Kell')}`;

/** The country's stock and record, as the chart reads them. */
export type Life = Pick<Company, 'stock' | 'lastIn' | 'lanes' | 'day'> & Partial<Pick<Company, 'thriving' | 'works' | 'runs' | 'cash' | 'winter'>>;

const SUPPLY_WORD: Record<Supply, string> = { out: 'Run out', short: 'Short', stocked: '' };
const BY_WHOM = { heron: 'by the Heron', truck: 'by the flatbed', scow: 'by the scow', others: 'by another outfit', run: 'on your regular run' } as const;
const whenWord = (day: number, today: number): string => (day >= today ? 'today' : day === today - 1 ? 'yesterday' : `day ${day}`);

/** What a place lives on, how long it will last, where it comes from, and who brought the last of it. */
export function needRows(id: PlaceId, life: Life, standing = 5): { k: string; v: string }[] {
  const need = NEEDS[id];
  if (!need) return [];
  const days = life.stock[id];
  const state = supplyOf(days);
  const thriving = state === 'stocked' && isThriving(life.thriving, id);
  const rows = [{ k: 'Needs', v: `${esc(need.what)}, ${esc(daysWord(days))}${state === 'stocked' ? (thriving ? ' <b class="cp-thrive">Thriving</b>' : '') : ` <b class="cp-short">${SUPPLY_WORD[state]}</b>`}` }];
  // a supplier that has stopped is named as one: the shortage has come down the chain from it
  const from = [...suppliers(id, TRADE)]
    .sort((a, b) => Number(isWorking(life.stock, a)) - Number(isWorking(life.stock, b)))
    .map((p) => PLACE_BY_ID[p].name + (isWorking(life.stock, p) ? '' : ' (stopped)'));
  if (from.length) rows.push({ k: 'From', v: esc(from.slice(0, 4).join(', ') + (from.length > 4 ? `, and ${from.length - 4} more` : '')) });
  const stopped = state === 'out' ? stoppedSending(id, TRADE) : [];
  if (stopped.length) rows.push({ k: 'Stopped', v: esc(`No more ${listWords(stopped.map((n) => n.toLowerCase()), 3)} until it is supplied`) });
  const last = life.lastIn[id];
  if (last) rows.push({ k: 'Last in', v: esc(`${last.name} from ${PLACE_BY_ID[last.from].name}, ${BY_WHOM[last.by]}, ${whenWord(last.day, life.day)}`) });
  const carried = Object.entries(life.lanes).reduce((n, [k, c]) => n + (k.split('|').includes(id) ? c : 0), 0);
  if (carried) rows.push({ k: 'Carried', v: esc(`${carried} ${carried === 1 ? 'load' : 'loads'} to and from here by you`) });
  const big = bigWords(id, life, standing);
  if (big) rows.push({ k: 'Big load', v: esc(big) });
  const work = workAt(id);
  if (work) rows.push({ k: 'Works', v: `<b>${esc(work.name)}</b>: ${esc(workWords(life.works, work, life.day))}` });
  return rows;
}

/**
 * A place's regular run, on its sheet: the one running and what it costs a night, or the one you could put on
 * and what it would cost, or how many more loads along the lane before you know it well enough.
 */
export function runSection(id: PlaceId, life: Life, standing: number): string {
  const o = runOffer(id, life.lanes, standing);
  if (!o || !life.runs) return '';
  const rows = (items: { k: string; v: string }[]): string => items.map((r) => `<div><dt>${esc(r.k)}</dt><dd>${r.v}</dd></div>`).join('');
  const run = life.runs[id];
  if (run) {
    const from = PLACE_BY_ID[run.from].name;
    const stopped = !isWorking(life.stock, run.from);
    return `<h4>Regular run</h4><dl class="cp-rows">${rows([
      { k: 'Brings', v: esc(`${run.name} from ${from}, a day and a half every night`) + (stopped ? ` <b class="cp-short">${esc(`Waiting on ${from}`)}</b>` : '') },
      { k: 'Costs', v: esc(`${money(runWage(run.from, id))} a night, since day ${run.since}`) },
    ])}</dl><div class="cp-acts"><button class="chip" type="button" data-run-stop="${id}">Stop the run</button></div>`;
  }
  const from = PLACE_BY_ID[o.from].name;
  const kit = runKit(o.from, id);
  if (o.carried < RUN_LANES) {
    const left = RUN_LANES - o.carried;
    return `<h4>Regular run</h4><p class="cp-note">${esc(`Carry ${left} more ${left === 1 ? 'load' : 'loads'} between here and ${from} and you know the run well enough to put ${kit.a} of your own on it.`)}</p>`;
  }
  const short = (life.cash ?? 0) < o.cost;
  return `<h4>Regular run</h4><dl class="cp-rows">${rows([
    { k: 'Would bring', v: esc(`${o.name} from ${from}, a day and a half every night it is working`) },
    { k: 'Costs', v: esc(`${money(o.cost)} for ${kit.the}, then ${money(o.wage)} a night`) },
  ])}</dl><div class="cp-acts"><button class="chip" type="button" data-run-hire="${id}"${short ? ' disabled' : ''}>Put on the run</button>${short ? `<span class="cp-note">${esc(`${money(o.cost - (life.cash ?? 0))} short`)}</span>` : ''}</div>`;
}

/**
 * A place's winter, on its sheet once the country is made: how it is kept going on a winter night, and its winter
 * store, built (and how much it keeps now) or to be built (and what it costs).
 */
export function storeSection(id: PlaceId, life: Life): string {
  const w = life.winter;
  if (!w || !NEEDS[id]) return '';
  const rows = (items: { k: string; v: string }[]): string => items.map((r) => `<div><dt>${esc(r.k)}</dt><dd>${r.v}</dd></div>`).join('');
  const keep = keepAt(id, life.works, w);
  const way = { k: 'In winter', v: esc(winterWay(id, life.runs ?? {})) };
  if (w.stores.includes(id)) return `<h4>Winter store</h4><dl class="cp-rows">${rows([way, { k: 'Store', v: esc(`Built. It keeps ${keep} days now, ${STORE} more than before`) }])}</dl>`;
  const cost = storeCost(id);
  const short = (life.cash ?? 0) < cost;
  return `<h4>Winter store</h4><dl class="cp-rows">${rows([
    way,
    { k: 'Would keep', v: esc(`${keep + STORE} days instead of ${keep}, once you fill it`) },
    { k: 'Costs', v: esc(money(cost)) },
  ])}</dl><div class="cp-acts"><button class="chip" type="button" data-store="${id}"${short ? ' disabled' : ''}>Build the store</button>${short ? `<span class="cp-note">${esc(`${money(cost - (life.cash ?? 0))} short`)}</span>` : ''}</div>`;
}

/** Its big load, and what stands between the place and sending it: the chain behind it, or mornings stocked. */
export function bigWords(id: PlaceId, life: Life, standing: number): string {
  const b = bigState(id, standing, life.stock, life.thriving, life.works);
  if (b.kind === 'none') return '';
  if (b.kind === 'done') return `None now: ${b.work.name.toLowerCase()} at ${PLACE_BY_ID[b.work.place].name} is done`;
  const what = `${b.goods.name}, ${b.goods.mass} kg for ${PLACE_BY_ID[b.kind === 'ready' ? b.to : b.goods.to[0]].name}`;
  if (b.kind === 'locked') return `${what}, for a ${standingTitle(b.goods.standing)}`;
  if (b.kind === 'ready') return `${what}: on its board`;
  if (b.kind === 'chain') {
    const n = b.stopped.map((p) => PLACE_BY_ID[p].name);
    return `${what}, once ${n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]} are` : `${n[0]} is`} working again`;
  }
  const left = THRIVE - b.mornings;
  return `${what}, once it has woken stocked ${left === 1 ? 'one more morning' : `${left} more mornings`} running`;
}

/** The whole country in a line: "12 of 14 places working, 4 thriving, 1 short". */
export function countryWords(l: CountryLine): string {
  if (!l.places) return '';
  const extra = [l.thriving ? `${l.thriving} thriving` : '', l.short ? `${l.short} short` : ''].filter(Boolean);
  return `${l.places - l.out} of ${l.places} places working${extra.length ? `, ${extra.join(', ')}` : ''}`;
}

/** "Works built: 2 of 6. The ship has sailed twice." Nothing until the first load for a work is in. */
export function worksWords(works: Works | undefined): string {
  if (!WORKS.some((w) => works?.[w.id])) return '';
  const sailed = works?.ship?.times ?? 0;
  const ship = sailed ? ` The ship has sailed full ${sailed === 1 ? 'once' : sailed === 2 ? 'twice' : `${sailed} times`}.` : '';
  return `Works built: ${builtCount(works)} of ${WORKS.length}.${ship}`;
}

/** The line, and under it the same places as a strip of ink: thriving, working, short, stopped; then the works. */
export function countryHtml(l: CountryLine, works?: Works, winter = ''): string {
  if (!l.places) return '';
  const seg = (n: number, kind: string): string => (n ? `<i class="cl-${kind}" style="flex-grow:${n}"></i>` : '');
  const built = worksWords(works);
  return `<p class="cl-words">${esc(countryWords(l))}</p><div class="cl-bar" aria-hidden="true">${seg(l.thriving, 'thrive')}${seg(l.stocked, 'work')}${seg(l.short, 'short')}${seg(l.out, 'out')}</div>${built ? `<p class="cl-works">${esc(built)}</p>` : ''}${winter ? `<p class="cl-works cl-winter">${esc(winter)}</p>` : ''}`;
}

/** "a, b and c", "a, b, c and 2 more". */
function listWords(names: readonly string[], cap: number): string {
  const head = names.slice(0, cap);
  const more = names.length - head.length;
  if (more > 0) return `${head.join(', ')} and ${more} more`;
  return head.length > 1 ? `${head.slice(0, -1).join(', ')} or ${head[head.length - 1]}` : head[0];
}

/** The panel beside the chart: the place picked, what it is for, and how to get there from here. */
export function placeSheet(id: PlaceId, here: PlaceId, standing: number, life?: Life): string {
  const p = PLACE_BY_ID[id];
  const f = placeFacts(id);
  const list = (names: string[], cap: number): string => esc(names.slice(0, cap).join(', ') + (names.length > cap ? `, and ${names.length - cap} more` : ''));
  const rows = (items: { k: string; v: string }[]): string => items.map((r) => `<div><dt>${esc(r.k)}</dt><dd>${r.v}</dd></div>`).join('');
  let from = '';
  if (id !== here) {
    const w = waysBetween(here, id);
    const items = w.direct.map((d) => ({ k: d.slice(0, d.indexOf(',')), v: esc(d.slice(d.indexOf(',') + 2)) }));
    if (!w.direct.length || w.quickest.includes(' then ')) items.push({ k: 'Quickest', v: esc(w.quickest.charAt(0).toUpperCase() + w.quickest.slice(1)) });
    from = `<h4>From ${esc(PLACE_BY_ID[here].name)}</h4><dl class="cp-rows">${rows(items)}</dl>`;
  }
  return `<header class="cp-head">${ratingMark(p.rating)}<div><h3>${esc(p.name)}</h3><p>${esc(`${p.place} ${whereIn(DISTRICT[id])}`)}</p></div></header>
    ${p.standing > standing ? `<p class="cp-lock">Opens to a ${esc(standingTitle(p.standing))}</p>` : ''}
    <dl class="cp-rows">${rows([...f.ways.map((w) => ({ k: w.by, v: esc(w.text) })), { k: 'Ask for', v: esc(`${PEOPLE[id].name}, ${PEOPLE[id].role}`) }])}</dl>
    ${life && NEEDS[id] ? `<dl class="cp-rows need">${rows(needRows(id, life, standing))}</dl>` : ''}
    ${life && NEEDS[id] ? runSection(id, life, standing) : ''}
    ${life && NEEDS[id] ? storeSection(id, life) : ''}
    ${from}
    <dl class="cp-rows trade">${rows([...(f.sends.length ? [{ k: 'Sends', v: list(f.sends, 6) }] : []), ...(f.takes.length ? [{ k: 'Takes', v: list(f.takes, 6) }] : [])])}</dl>`;
}

const RATE = ['', '#2f8f4a', '#2a63b8', '#1a1d20', '#1a1d20'];

export interface ChartState {
  view: ChartView;
  selected: PlaceId;
  here: PlaceId;
  open: ReadonlySet<PlaceId>;
  /** The country's stock and the outfit's record: the lanes it has worked, who is short, and who feeds the place picked. */
  life?: Life;
}

export function drawChart(cv: HTMLCanvasElement, st: ChartState): void {
  const css = cv.clientWidth || 300;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const S = Math.round(css * dpr);
  if (cv.width !== S) cv.width = cv.height = S;
  const ctx = cv.getContext('2d')!;
  const w = VIEWS[st.view];
  const k = S / w.span;
  const x0 = w.cx - w.span / 2;
  const z0 = w.cz - w.span / 2;
  const sx = (x: number) => (x - x0) * k;
  const sy = (z: number) => (z - z0) * k;
  drawGround(ctx, { x0, z0, span: w.span }, S);
  // printed on paper: the colours a little washed
  ctx.fillStyle = 'rgba(239,230,207,0.22)';
  ctx.fillRect(0, 0, S, S);

  ctx.save();
  ctx.setTransform(k, 0, 0, k, -x0 * k, -z0 * k);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.fillStyle = WATER_INK;
  ctx.fill(waterPath());
  const roads = roadPaths();
  ctx.strokeStyle = 'rgba(30,36,40,0.55)';
  ctx.lineWidth = (2.6 * dpr) / k;
  for (const r of roads) ctx.stroke(r.path);
  ctx.lineWidth = (1.3 * dpr) / k;
  for (const r of roads) {
    ctx.strokeStyle = ROAD_INK[r.surface];
    ctx.stroke(r.path);
  }
  ctx.restore();

  // what is already down, so the names find their own room: the lettering, then the marks
  type Box = { x0: number; y0: number; x1: number; y1: number };
  const taken: Box[] = [];
  const clear = (b: Box): boolean => b.x0 > 2 && b.y0 > 2 && b.x1 < S - 2 && b.y1 < S - 2 && !taken.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);

  // the valley, framed on the country chart: tap it to look closer
  if (st.view === 'country') {
    const a = sx(-BASIN_HALF);
    const b = sx(BASIN_HALF);
    ctx.setLineDash([4 * dpr, 3 * dpr]);
    ctx.strokeStyle = 'rgba(30,36,40,0.7)';
    ctx.lineWidth = 1.2 * dpr;
    ctx.strokeRect(a, a, b - a, b - a);
    ctx.setLineDash([]);
    taken.push(letter(ctx, 'The valley', a + 1, a - 3 * dpr, 10 * dpr, 'left', 'bottom'));
  }
  for (const l of LETTERING[st.view]) taken.push(letter(ctx, l.text, sx(l.x), sy(l.z), 12 * dpr, 'center', 'middle', l.sea, l.upright));

  const places = placesIn(st.view);
  const inView = new Set(places.map((p) => p.id));
  if (st.life) {
    // the lanes the outfit has worked: the more loads, the heavier the line
    ctx.lineCap = 'round';
    for (const [k, n] of Object.entries(st.life.lanes)) {
      const [a, b] = k.split('|') as [PlaceId, PlaceId];
      if (!inView.has(a) || !inView.has(b) || n <= 0) continue;
      // in the outfit's own signal orange, so a lane never reads as a road
      ctx.strokeStyle = 'rgba(206,112,18,0.75)';
      ctx.lineWidth = (1.2 + Math.min(n, 9) * 0.35) * dpr;
      ctx.beginPath();
      ctx.moveTo(sx(PLACE_BY_ID[a].x), sy(PLACE_BY_ID[a].z));
      ctx.lineTo(sx(PLACE_BY_ID[b].x), sy(PLACE_BY_ID[b].z));
      ctx.stroke();
    }
    // where the place picked gets what it lives on
    if (NEEDS[st.selected]) {
      const t = PLACE_BY_ID[st.selected];
      ctx.setLineDash([5 * dpr, 4 * dpr]);
      ctx.strokeStyle = 'rgba(176,48,27,0.85)';
      ctx.lineWidth = 1.6 * dpr;
      for (const f of suppliers(st.selected, TRADE)) {
        const p = PLACE_BY_ID[f];
        ctx.beginPath();
        ctx.moveTo(sx(p.x), sy(p.z));
        ctx.lineTo(sx(t.x), sy(t.z));
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
  }

  // the places: the mark each is known by, hollow where the outfit is not trusted yet
  const radius = (p: PlaceDef): number => (p.id === st.selected ? 6.5 : named(st.view, p) ? 5 : 3.6) * dpr;
  // how far round a mark its name keeps off: the ring round where the outfit is counts
  const ext = (p: PlaceDef): number => radius(p) + (p.id === st.here ? 5.5 * dpr : 1);
  for (const p of places) {
    const x = sx(p.x);
    const y = sy(p.z);
    const r = radius(p);
    if (p.id === st.here) {
      ctx.strokeStyle = '#ffa23a';
      ctx.lineWidth = 2.5 * dpr;
      ctx.beginPath();
      ctx.arc(x, y, r + 4.5 * dpr, 0, Math.PI * 2);
      ctx.stroke();
    }
    mark(ctx, p.rating, x, y, r, st.open.has(p.id), dpr);
    // short of what it lives on: a red seal on the mark, solid when it has run out; thriving, a green one
    const supply = st.life && NEEDS[p.id] && st.open.has(p.id) ? supplyOf(st.life.stock[p.id]) : 'stocked';
    const thrives = supply === 'stocked' && !!st.life && st.open.has(p.id) && isThriving(st.life.thriving, p.id);
    if (supply !== 'stocked' || thrives) {
      const d = (supply === 'out' ? 3.6 : 3) * dpr;
      const ink = thrives ? '#2b6a3a' : '#b0301b';
      ctx.beginPath();
      ctx.arc(x + r * 0.95, y - r * 0.95, d, 0, Math.PI * 2);
      ctx.fillStyle = supply === 'short' ? '#efe6cf' : ink;
      ctx.fill();
      ctx.strokeStyle = thrives ? '#efe6cf' : ink;
      ctx.lineWidth = 1.6 * dpr;
      ctx.stroke();
    }
    const e = ext(p);
    taken.push({ x0: x - e, y0: y - e, x1: x + e, y1: y + e });
  }

  // the names: the one picked first, so it always has the best of the room, and drawn last, over the rest
  const order = places.filter((p) => named(st.view, p) || p.id === st.selected).sort((a, b) => (b.id === st.selected ? 1 : 0) - (a.id === st.selected ? 1 : 0));
  const down: { p: PlaceDef; x: number; y: number; size: number }[] = [];
  for (const p of order) {
    const sel = p.id === st.selected;
    const x = sx(p.x);
    const y = sy(p.z);
    const size = (sel ? 13 : 11.5) * dpr;
    ctx.font = nameFont(sel, size);
    const tw = ctx.measureText(p.name).width;
    const g = ext(p) + 3 * dpr;
    // beside the mark, then above and below it, then off its corners
    const tries: [number, number][] = [
      [x + g, y - size / 2],
      [x - g - tw, y - size / 2],
      [x - tw / 2, y - g - size],
      [x - tw / 2, y + g],
      [x + g * 0.7, y - g * 0.7 - size],
      [x + g * 0.7, y + g * 0.7],
      [x - g * 0.7 - tw, y - g * 0.7 - size],
      [x - g * 0.7 - tw, y + g * 0.7],
    ];
    const box = ([lx, ly]: [number, number]): Box => ({ x0: lx - 2, y0: ly - 2, x1: lx + tw + 2, y1: ly + size + 2 });
    const onSheet = (t: [number, number]): boolean => {
      const b = box(t);
      return b.x0 > 0 && b.x1 < S && b.y0 > 0 && b.y1 < S;
    };
    const fit = tries.find((t) => clear(box(t))) ?? (sel ? (tries.find(onSheet) ?? tries[0]) : null);
    if (!fit) continue;
    taken.push(box(fit));
    down.push({ p, x: fit[0], y: fit[1], size });
  }
  for (const d of down.reverse()) {
    const sel = d.p.id === st.selected;
    ctx.font = nameFont(sel, d.size);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = sel ? '#1e2428' : 'rgba(239,230,207,0.92)';
    ctx.lineWidth = (sel ? 5 : 3.2) * dpr;
    ctx.strokeText(d.p.name, d.x, d.y);
    ctx.fillStyle = sel ? '#efe6cf' : st.open.has(d.p.id) ? '#1e2428' : '#555a54';
    ctx.fillText(d.p.name, d.x, d.y);
  }
}

const nameFont = (sel: boolean, size: number): string => `${sel ? 700 : 600} ${size}px 'Saira Condensed', 'Arial Narrow', sans-serif`;

/**
 * Map lettering: spaced capitals, ink on a paper halo (the sea's in its own blue), level or running up
 * the sheet. Returns the room it takes.
 */
function letter(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, align: CanvasTextAlign, base: CanvasTextBaseline, sea = false, upright = false): { x0: number; y0: number; x1: number; y1: number } {
  ctx.font = `600 ${size}px 'Saira Condensed', 'Arial Narrow', sans-serif`;
  ctx.letterSpacing = `${(size * 0.22).toFixed(1)}px`;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  const t = text.toUpperCase();
  const tw = ctx.measureText(t).width;
  ctx.save();
  ctx.translate(x, y);
  if (upright) ctx.rotate(-Math.PI / 2);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = sea ? 'rgba(74,168,222,0.6)' : 'rgba(239,230,207,0.75)';
  ctx.lineWidth = size * 0.28;
  ctx.strokeText(t, 0, 0);
  ctx.fillStyle = sea ? 'rgba(20,70,110,0.75)' : 'rgba(30,36,40,0.72)';
  ctx.fillText(t, 0, 0);
  ctx.restore();
  ctx.letterSpacing = '0px';
  // the room it takes: worked out level, then turned with it
  const lx = align === 'center' ? -tw / 2 : align === 'right' ? -tw : 0;
  const ly = base === 'middle' ? -size / 2 : base === 'bottom' ? -size : 0;
  return upright ? { x0: x + ly, y0: y - lx - tw, x1: x + ly + size, y1: y - lx } : { x0: x + lx, y0: y + ly, x1: x + lx + tw, y1: y + ly + size };
}

/** A place's mark: green circle, blue square, black diamond (two for the hardest); hollow while it is closed to the outfit. */
function mark(ctx: CanvasRenderingContext2D, rating: 1 | 2 | 3 | 4, x: number, y: number, r: number, open: boolean, dpr: number): void {
  const shape = (cx: number): void => {
    ctx.beginPath();
    if (rating === 1) ctx.arc(cx, y, r, 0, Math.PI * 2);
    else if (rating === 2) ctx.rect(cx - r * 0.88, y - r * 0.88, r * 1.76, r * 1.76);
    else {
      ctx.moveTo(cx, y - r * 1.15);
      ctx.lineTo(cx + r * 1.15, y);
      ctx.lineTo(cx, y + r * 1.15);
      ctx.lineTo(cx - r * 1.15, y);
      ctx.closePath();
    }
  };
  const xs = rating === 4 ? [x - r * 0.75, x + r * 0.75] : [x];
  for (const cx of xs) {
    shape(cx);
    ctx.fillStyle = open ? RATE[rating] : '#efe6cf';
    ctx.fill();
    ctx.strokeStyle = open ? '#efe6cf' : '#555a54';
    ctx.lineWidth = 1.4 * dpr;
    ctx.stroke();
  }
}
