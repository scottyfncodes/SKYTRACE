/**
 * The freight board: what is waiting at this place, which of the two
 * vehicles is loading, the load sheet for its hold or its bed, and what this
 * weight and today's weather mean for the takeoff run or the road ahead.
 */
import { headingDeg } from '../core/math';
import { TRAIT, cells, itemAt, payload, strapsUsed, trimOf, trimState, trimWords, type HoldSpec, type Item } from '../freight/cargo';
import { UPGRADES, VEHICLE_NAME, canSwitch, holdOf, nextUpgrade, shedAt, standingOf, standingTitle, toNextStanding, truckTuneOf, tuneOf, type Company, type UpgradeId } from '../freight/company';
import { SURFACE, SURFACE_WORD, departure, groundWord } from '../freight/field';
import { distance, nextStop, roadDistance, roadStop, serves, type Vehicle } from '../freight/jobs';
import { stretches, survey } from '../freight/route';
import { compass, kmh, meanWind, rainWord, wetness, windWords, type Sky } from '../freight/weather';
import { HERON, takeoffRun } from '../vehicle/plane';
import { FLATBED } from '../vehicle/truck';
import { getRoads } from '../world/terrain';
import { PLACE_BY_ID, placeNamed, type PlaceDef, type PlaceId } from '../world/worldData';
import { $, clock, esc, money, ratingMark } from './dom';

export interface BoardModel {
  company: Company;
  place: PlaceDef;
  /** This visit's board. */
  offers: readonly Item[];
  sky: Sky;
  /** The load picked out in the hold (an item id). */
  selected: number | null;
  /** Why the last tap did nothing, to say so once. */
  refusal: string;
}

const traitLabel = (it: Item): string => (it.trait === 'rigid' ? '' : `<span class="trait ${it.trait}">${TRAIT[it.trait].label}</span>`);
const km = (m: number): string => `${(m / 1000).toFixed(1)} km`;
const other = (v: Vehicle): Vehicle => (v === 'heron' ? 'truck' : 'heron');

/** "1.6 km E" from one place to another, as the crow flies. */
export function wayTo(from: PlaceId, to: PlaceId): string {
  const a = PLACE_BY_ID[from];
  const b = PLACE_BY_ID[to];
  const deg = headingDeg(Math.atan2(-(b.x - a.x), -(b.z - a.z)));
  return `${km(distance(from, to))} ${compass(deg)}`;
}

/**
 * How a load gets from here to where it is going with this vehicle loading:
 * how far, and what else it needs if this vehicle cannot take it all the way.
 */
export function journey(v: Vehicle, here: PlaceId, to: PlaceId): { far: string; needs: string } {
  const by = (w: Vehicle): string => (w === 'truck' ? km(roadDistance(here, to)) : wayTo(here, to));
  if (serves(v, to)) return { far: by(v), needs: '' };
  const o = other(v);
  if (serves(o, here) && serves(o, to)) return { far: by(o), needs: o === 'truck' ? 'by road only' : 'by air only' };
  return { far: wayTo(here, to), needs: `via ${PLACE_BY_ID[nextStop(v, here, to)].name}` };
}

function tag(it: Item, attr: string, m: BoardModel, state: 'aboard' | 'full' | '', shed = false): string {
  const to = placeNamed(it.to);
  const j = journey(m.company.vehicle, m.place.id, to.id);
  const rush = it.rush ? `, tip under ${clock(Math.max(0, it.rush - it.age))}` : '';
  return `<li><button class="tag${state ? ` ${state}` : ''}${shed ? ' shed' : ''}" type="button" ${attr}${state ? ' disabled' : ''}>
    <span class="tag-name"><span>${esc(it.name)}</span>${traitLabel(it)}</span>
    <span class="tag-pay">${money(it.pay)}</span>
    <span class="tag-to">${ratingMark(to.rating)}<span>${esc(to.name)}</span>${j.needs ? `<span class="needs">${esc(j.needs)}</span>` : `<span>${j.far}</span>`}</span>
    <span class="tag-meta">${it.mass} kg${rush}</span>
  </button></li>`;
}

function holdCells(h: HoldSpec, m: BoardModel): string {
  const out: string[] = [];
  for (let c = 0; c < cells(h); c++) {
    const it = itemAt(m.company.items, c);
    const row = Math.floor(c / h.cols) + 1;
    const side = c % h.cols === 0 ? 'left' : 'right';
    if (it) out.push(`<button class="cell full${it.strapped ? ' strapped' : ''}${it.id === m.selected ? ' sel' : ''}" type="button" data-cell="${c}" aria-label="${esc(it.name)}, ${it.mass} kilograms, row ${row} ${side}${it.strapped ? ', strapped' : ', loose'}" aria-pressed="${it.id === m.selected}"><span>${esc(it.name)}</span><b>${it.mass}</b></button>`);
    else out.push(`<button class="cell${m.selected !== null ? ' target' : ''}" type="button" data-cell="${c}" aria-label="Empty, row ${row} ${side}"></button>`);
  }
  return out.join('');
}

function itemPanel(h: HoldSpec, m: BoardModel): string {
  const c = m.company;
  const items = c.items;
  const it = items.find((i) => i.id === m.selected);
  const straps = `${strapsUsed(items)} of ${h.straps} ${h.straps === 1 ? 'strap' : 'straps'} used`;
  if (!it) {
    const hint = m.refusal || (items.length ? 'Tap a load to move it or strap it down.' : 'Tap freight to load it.');
    return `<p>${esc(hint)}</p><p class="typed">${straps}</p>`;
  }
  const warn = TRAIT[it.trait].warn;
  const fromHere = it.from === m.place.id && m.offers.includes(it);
  const loose = !h.open ? 'Loose: it slides under power and braking.' : h.sides ? 'Loose: it can slide off the tail.' : 'Loose: it can slide off the bed.';
  return `<p class="item-name"><span>${esc(it.name)}</span>${traitLabel(it)}</p>
    <p>${m.refusal ? esc(m.refusal) : `${it.mass} kg for ${esc(placeNamed(it.to).name)}. ${it.strapped ? (warn ? `${warn}.` : 'Tied down.') : loose}`}</p>
    <div class="item-acts">
      <button class="chip${it.strapped ? ' on' : ''}" type="button" data-strap="${it.id}" aria-pressed="${it.strapped}">${it.strapped ? 'Strapped' : 'Strap down'}</button>
      ${fromHere ? `<button class="chip" type="button" data-back="${it.id}">Put back</button>` : canSwitch(c) ? `<button class="chip" type="button" data-down="${it.id}">Set down</button>` : ''}
    </div>`;
}

/** The dot that shows where the weight sits, as a transform from the balance point: a row's pitch (px, or a CSS length) for a whole row of trim, and px per half-width. */
export function cgOffset(trim: { long: number; lat: number }, row: number | string, halfPx: number): string {
  const y = Math.max(-1.2, Math.min(1.2, trim.long));
  const x = Math.max(-1, Math.min(1, trim.lat)) * halfPx;
  return `translate(${x.toFixed(1)}px, ${typeof row === 'number' ? `${(y * row).toFixed(1)}px` : `calc(${row} * ${y.toFixed(3)})`})`;
}

/** The bar under the load sheet: how much of what there is this load will use. */
function plan(label: string, value: string, share: number, note: string, over: boolean, heed = false): void {
  const el = document.querySelector<HTMLElement>('.run')!;
  el.classList.toggle('tight', share > 0.7 && !over);
  el.classList.toggle('over', over);
  // a note to take seriously that is not a refusal
  el.classList.toggle('heed', heed && !over);
  $('b-run-lab').textContent = label;
  $('b-run-n').textContent = value;
  $('b-run-fill').style.width = `${Math.min(100, share * 100)}%`;
  $('b-run-note').textContent = note;
}

/** Stopping distances fill the bar at this (m). */
const STOP_FULL = 60;

/** What this weight and today's weather mean for getting off the strip. */
function planFlight(m: BoardModel, trim: ReturnType<typeof trimOf>): void {
  const s = m.place.strip!;
  const dep = departure(s, meanWind(m.sky));
  const run = takeoffRun(HERON, tuneOf(m.company), trim, SURFACE[s.surface], dep.headwind, dep.slope);
  const share = run / dep.run;
  const air = Math.abs(dep.headwind) < 0.8 ? 'Still air' : `${dep.headwind > 0 ? 'Headwind' : 'Tailwind'} ${kmh(Math.abs(dep.headwind))} km/h`;
  const hill = dep.slope < -0.02 ? ', downhill' : dep.slope > 0.02 ? ', uphill' : '';
  const wet = wetness(m.sky) > 0.3 ? ' Wet strips take longer to stop on.' : '';
  const note = share > 1 ? 'It will not get off. Leave something behind.' : `${air}${hill}${share > 0.7 ? '. Not much to spare.' : '.'}${wet}`;
  plan('Takeoff run', Number.isFinite(run) ? `${Math.round(run)} of ${Math.round(dep.run)} m` : `Over ${Math.round(dep.run)} m`, share, note, share > 1);
}

/** What this weight and today's weather mean on the road to the first stop. */
function planRoad(m: BoardModel, trim: ReturnType<typeof trimOf>): void {
  const c = m.company;
  const wet = wetness(m.sky);
  const tune = truckTuneOf(c);
  const roads = getRoads();
  const yard = m.place.yard!;
  const stop = roadStop(c.items, c.at);
  if (!stop) {
    // nowhere to go yet: what it would take to stop on the road outside
    const here = roads.nearest(yard.x, yard.z, 12);
    const surface = here ? here.road.def.surface : 'gravel';
    const s = survey([{ at: 1, surface, grade: 0, radius: Infinity }], FLATBED, tune, trim, wet)!;
    plan('Stops from 60 km/h', `${Math.round(s.stop)} m`, s.stop / STOP_FULL, `${groundWord(surface, wet)} outside, level.`, false);
    return;
  }
  const s = survey(stretches(roads, roads.route(yard, PLACE_BY_ID[stop].yard!)), FLATBED, tune, trim, wet)!;
  const pct = (g: number): number => Math.round(g * 100);
  const ground = groundWord(s.worst, wet).toLowerCase();
  if (s.stall === 'pull') {
    plan('Stops from 60 km/h', `${Math.round(s.stop)} m`, 1, `Too heavy for the ${pct(s.up)}% on ${ground}. Leave something behind.`, true);
    return;
  }
  if (s.stall === 'grip') {
    // wheels that spin on a hill get up it on the speed they brought with them
    plan('Stops from 60 km/h', `${Math.round(s.stop)} m`, s.stop / STOP_FULL, `${km(s.length)}. No grip on the ${pct(s.up)}% in ${ground}: take a run at it.`, false, true);
    return;
  }
  const hill = s.down > 0.03 && s.down >= s.up ? `, ${pct(s.down)}% down` : s.up > 0.03 ? `, ${pct(s.up)}% up` : ', level';
  plan('Stops from 60 km/h', `${Math.round(s.stop)} m`, s.stop / STOP_FULL, `${km(s.length)}, ${ground}${hill}. Tightest bend ${kmh(s.bend)} km/h.`, false);
}

export function renderBoard(m: BoardModel): void {
  const c = m.company;
  const h = holdOf(c);
  const level = standingOf(c);
  const p = m.place;
  const truck = c.vehicle === 'truck';

  $('b-mark').innerHTML = ratingMark(p.rating);
  $('b-strip').textContent = p.name;
  $('b-note').textContent = truck || !p.strip ? `${p.road}.` : `${SURFACE_WORD[p.strip.surface]}, ${p.strip.length} m. ${p.strip.note}.`;
  // the full wording where the header has room for it, the figure alone where it has not
  $('b-wind').innerHTML = `<span class="w-long">${windWords(m.sky)}</span><span class="w-short">${windWords(m.sky, true)}</span>`;
  $('b-sky').textContent = rainWord(m.sky) || (m.sky.haze > 0.3 ? 'Haze' : 'Dry');
  const togo = toNextStanding(c);
  $('b-standing-lab').textContent = togo > 0 ? `Standing, ${togo} to go` : 'Standing';
  $('b-standing').textContent = standingTitle(level);
  const cash = $('b-cash');
  cash.textContent = money(c.cash);
  cash.classList.toggle('neg', c.cash < 0);
  $('b-workshop').hidden = p.id !== 'airfield';

  // which of the two is loading: only where there is a strip and a yard
  const both = canSwitch(c);
  $('b-vehicle').hidden = !both;
  $('b-sheet-title').hidden = both;
  $('b-sheet-title').textContent = truck ? 'Flatbed' : 'Load sheet';
  for (const b of document.querySelectorAll<HTMLElement>('#b-vehicle [data-vehicle]')) b.setAttribute('aria-pressed', String(b.dataset.vehicle === c.vehicle));

  // what is waiting, and what was set down here earlier
  const full = c.items.length >= cells(h);
  const waiting = m.offers.map((it, i) => ({ it, i })).filter(({ it, i }) => !c.taken.includes(i) || c.items.includes(it));
  const shed = shedAt(c);
  const list = $('b-offers');
  const tags = [...shed.map((it) => tag(it, `data-shed="${it.id}"`, m, full ? 'full' : '', true)), ...waiting.map(({ it, i }) => tag(it, `data-offer="${i}"`, m, c.items.includes(it) ? 'aboard' : full ? 'full' : ''))];
  if (tags.length) list.innerHTML = tags.join('');
  else if (p.standing > level) list.innerHTML = `<li class="offers-empty">Nobody here hands freight to a stranger. Come back as a ${esc(standingTitle(p.standing))}.</li>`;
  else list.innerHTML = `<li class="offers-empty">Nothing more waiting here. Move on: every outstation has something for home.</li>`;

  // the load sheet
  const items = c.items;
  const trim = trimOf(h, items);
  const mass = payload(items);
  const weight = $('b-weight');
  weight.textContent = `${mass} of ${h.rated} kg`;
  weight.classList.toggle('over', mass > h.rated);
  const state = trimState(trim);
  const hold = $('b-hold');
  hold.className = `hold${truck ? ` bed${h.sides ? ' sides' : ''}` : ''}`;
  hold.setAttribute('aria-label', truck ? 'Bed, seen from above' : 'Hold, seen from above');
  $('b-front').textContent = truck ? 'Cab' : 'Nose';
  hold.innerHTML = `${holdCells(h, m)}<span class="hold-cross"></span>${items.length ? `<span class="cg ${state === 'ok' ? '' : state}" style="transform:${cgOffset(trim, 'var(--row)', 35)}"></span>` : ''}`;
  $('b-item').innerHTML = itemPanel(h, m);
  const balance = $('b-balance');
  const words = trimWords(trim, truck ? 'cab' : 'nose');
  balance.textContent = items.length ? (mass > h.rated ? `${words}, over the rated load` : words) : 'Empty';
  balance.className = `balance ${mass > h.rated && state === 'ok' ? 'off' : state === 'ok' ? '' : state}`;

  if (truck) planRoad(m, trim);
  else planFlight(m, trim);

  // away
  // freight that changes vehicle here is going nowhere on this one
  const stops = [...new Set(items.map((i) => nextStop(c.vehicle, p.id, i.to as PlaceId)))].filter((id) => id !== p.id).map((id) => PLACE_BY_ID[id].name);
  $('b-go-main').textContent = truck ? (items.length ? 'Drive out' : 'Drive empty') : items.length ? 'Take off' : 'Fly empty';
  $('b-go-sub').textContent = stops.length
    ? `For ${stops.join(' and ')}`
    : items.length
      ? `What is aboard goes on by ${truck ? 'air' : 'road'}`
      : waiting.some(({ it }) => !c.items.includes(it)) || shed.length
        ? 'An empty leg ends a loaded run'
        : 'Nothing to carry from here';
}

export function renderWorkshop(c: Company): void {
  $('w-title').textContent = `${VEHICLE_NAME[c.vehicle]} workshop`;
  $('w-cash').textContent = `Cash ${money(c.cash)}`;
  $('w-list').innerHTML = UPGRADES.filter((u) => u.on === c.vehicle)
    .map((u) => {
      const next = nextUpgrade(c, u.id);
      const done = c.upgrades[u.id];
      const stage = `${u.title}, ${done} of ${u.levels.length} fitted`;
      if (!next) return `<li><span class="job-track">${esc(stage)}</span><span class="job-name">${esc(u.levels[done - 1].name)}</span><span class="job-does">Nothing more to fit.</span><span class="job-fitted">Fitted</span></li>`;
      return `<li><span class="job-track">${esc(stage)}</span><span class="job-name">${esc(next.name)}</span><span class="job-does">${esc(next.does)}</span><button class="btn primary job-buy" type="button" data-buy="${u.id}"${c.cash < next.cost ? ' disabled' : ''}>${money(next.cost)}</button></li>`;
    })
    .join('');
}

export type { UpgradeId };
