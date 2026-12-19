/**
 * The freight board: what is waiting at this strip, the load sheet for the
 * hold, and what today's wind and this weight mean for the takeoff run.
 */
import { headingDeg } from '../core/math';
import { TRAIT, cells, itemAt, payload, strapsUsed, trimOf, trimState, trimWords, type HoldSpec, type Item } from '../freight/cargo';
import { UPGRADES, holdOf, nextUpgrade, standingOf, standingTitle, toNextStanding, tuneOf, type Company, type UpgradeId } from '../freight/company';
import { SURFACE, SURFACE_WORD, departure } from '../freight/field';
import { distance } from '../freight/jobs';
import { compass, kmh, meanWind, windWords, type Sky } from '../freight/weather';
import { HERON, takeoffRun } from '../vehicle/plane';
import { STRIP_BY_ID, stripNamed, type StripDef, type StripId } from '../world/worldData';
import { $, clock, esc, money, ratingMark } from './dom';

export interface BoardModel {
  company: Company;
  strip: StripDef;
  /** This visit's board; `gone[i]`: taken earlier and no longer aboard. */
  offers: readonly Item[];
  sky: Sky;
  /** The load picked out in the hold (an item id). */
  selected: number | null;
  /** Why the last tap did nothing, to say so once. */
  refusal: string;
}

const traitLabel = (it: Item): string => (it.trait === 'rigid' ? '' : `<span class="trait ${it.trait}">${TRAIT[it.trait].label}</span>`);

/** "1.6 km E" from one strip to another. */
export function wayTo(from: StripId, to: StripId): string {
  const a = STRIP_BY_ID[from];
  const b = STRIP_BY_ID[to];
  const deg = headingDeg(Math.atan2(-(b.x - a.x), -(b.z - a.z)));
  return `${(distance(from, to) / 1000).toFixed(1)} km ${compass(deg)}`;
}

function offerTag(it: Item, i: number, m: BoardModel, full: boolean): string {
  const aboard = m.company.items.includes(it);
  const to = stripNamed(it.to);
  const rush = it.rush ? `, tip under ${clock(it.rush)}` : '';
  return `<li><button class="tag${aboard ? ' aboard' : full ? ' full' : ''}" type="button" data-offer="${i}"${aboard || full ? ' disabled' : ''}>
    <span class="tag-name"><span>${esc(it.name)}</span>${traitLabel(it)}</span>
    <span class="tag-pay">${money(it.pay)}</span>
    <span class="tag-to">${ratingMark(to.rating)}<span>${esc(to.name)}</span><span>${wayTo(m.strip.id, to.id)}</span></span>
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
  const items = m.company.items;
  const it = items.find((i) => i.id === m.selected);
  const straps = `${strapsUsed(items)} of ${h.straps} ${h.straps === 1 ? 'strap' : 'straps'} used`;
  if (!it) {
    const hint = m.refusal || (items.length ? 'Tap a load to move it or strap it down.' : 'Tap freight to load it.');
    return `<p>${esc(hint)}</p><p class="typed">${straps}</p>`;
  }
  const warn = TRAIT[it.trait].warn;
  const from = it.from === m.strip.id && m.offers.includes(it);
  return `<p class="item-name"><span>${esc(it.name)}</span>${traitLabel(it)}</p>
    <p>${m.refusal ? esc(m.refusal) : `${it.mass} kg for ${esc(stripNamed(it.to).name)}. ${it.strapped ? (warn ? `${warn}.` : 'Tied down.') : 'Loose: it slides under power and braking.'}`}</p>
    <div class="item-acts">
      <button class="chip${it.strapped ? ' on' : ''}" type="button" data-strap="${it.id}" aria-pressed="${it.strapped}">${it.strapped ? 'Strapped' : 'Strap down'}</button>
      ${from ? `<button class="chip" type="button" data-back="${it.id}">Put back</button>` : ''}
    </div>`;
}

/** The dot that shows where the weight sits, as a transform from the balance point (px per row and per half-width). */
export function cgOffset(trim: { long: number; lat: number }, rowPx: number, halfPx: number): string {
  const y = Math.max(-1.2, Math.min(1.2, trim.long)) * rowPx;
  const x = Math.max(-1, Math.min(1, trim.lat)) * halfPx;
  return `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
}

export function renderBoard(m: BoardModel): void {
  const c = m.company;
  const h = holdOf(c);
  const level = standingOf(c);
  const s = m.strip;

  $('b-mark').innerHTML = ratingMark(s.rating);
  $('b-strip').textContent = s.name;
  $('b-note').textContent = `${SURFACE_WORD[s.surface]}, ${s.length} m. ${s.note}.`;
  $('b-wind').textContent = windWords(m.sky);
  const togo = toNextStanding(c);
  $('b-standing-lab').textContent = togo > 0 ? `Standing, ${togo} to go` : 'Standing';
  $('b-standing').textContent = standingTitle(level);
  const cash = $('b-cash');
  cash.textContent = money(c.cash);
  cash.classList.toggle('neg', c.cash < 0);
  $('b-workshop').hidden = s.id !== 'airfield';

  // what is waiting
  const full = c.items.length >= cells(h);
  const waiting = m.offers.map((it, i) => ({ it, i })).filter(({ it, i }) => !c.taken.includes(i) || c.items.includes(it));
  const list = $('b-offers');
  if (waiting.length) list.innerHTML = waiting.map(({ it, i }) => offerTag(it, i, m, full)).join('');
  else if (s.standing > level) list.innerHTML = `<li class="offers-empty">Nobody here hands freight to a stranger. Come back as a ${esc(standingTitle(s.standing))}.</li>`;
  else list.innerHTML = `<li class="offers-empty">Nothing more waiting here. Fly on: every outstation has something for home.</li>`;

  // the load sheet
  const items = c.items;
  const trim = trimOf(h, items);
  const mass = payload(items);
  const weight = $('b-weight');
  weight.textContent = `${mass} of ${h.rated} kg`;
  weight.classList.toggle('over', mass > h.rated);
  const state = trimState(trim);
  $('b-hold').innerHTML = `${holdCells(h, m)}<span class="hold-cross"></span>${items.length ? `<span class="cg ${state === 'ok' ? '' : state}" style="transform:${cgOffset(trim, 50, 35)}"></span>` : ''}`;
  $('b-item').innerHTML = itemPanel(h, m);
  const balance = $('b-balance');
  balance.textContent = items.length ? (mass > h.rated ? `${trimWords(trim)}, over the rated load` : trimWords(trim)) : 'Empty';
  balance.className = `balance ${mass > h.rated && state === 'ok' ? 'off' : state === 'ok' ? '' : state}`;

  // what this weight and today's wind mean for getting off
  const dep = departure(s, meanWind(m.sky));
  const run = takeoffRun(HERON, tuneOf(c), trim, SURFACE[s.surface], dep.headwind, dep.slope);
  const share = run / dep.run;
  const runEl = document.querySelector<HTMLElement>('.run')!;
  runEl.classList.toggle('tight', share > 0.7 && share <= 1);
  runEl.classList.toggle('over', share > 1);
  $('b-run-n').textContent = Number.isFinite(run) ? `${Math.round(run)} of ${Math.round(dep.run)} m` : `Over ${Math.round(dep.run)} m`;
  $('b-run-fill').style.width = `${Math.min(100, share * 100)}%`;
  const air = Math.abs(dep.headwind) < 0.8 ? 'Still air' : `${dep.headwind > 0 ? 'Headwind' : 'Tailwind'} ${kmh(Math.abs(dep.headwind))} km/h`;
  const hill = dep.slope < -0.02 ? ', downhill' : dep.slope > 0.02 ? ', uphill' : '';
  $('b-run-note').textContent = share > 1 ? 'It will not get off. Leave something behind.' : `${air}${hill}${share > 0.7 ? '. Not much to spare.' : '.'}`;

  // away
  const dests = [...new Set(items.map((i) => stripNamed(i.to).name))];
  $('b-go-main').textContent = items.length ? 'Take off' : 'Fly empty';
  $('b-go-sub').textContent = dests.length ? `For ${dests.join(' and ')}` : waiting.some(({ it }) => !c.items.includes(it)) ? 'An empty leg ends a loaded run' : 'Nothing to carry from here';
}

export function renderWorkshop(c: Company): void {
  $('w-cash').textContent = `Cash ${money(c.cash)}`;
  $('w-list').innerHTML = UPGRADES.map((u) => {
    const next = nextUpgrade(c, u.id);
    const done = c.upgrades[u.id];
    const stage = `${u.title}, ${done} of ${u.levels.length} fitted`;
    if (!next) return `<li><span class="job-track">${esc(stage)}</span><span class="job-name">${esc(u.levels[done - 1].name)}</span><span class="job-does">Nothing more to fit.</span><span class="job-fitted">Fitted</span></li>`;
    return `<li><span class="job-track">${esc(stage)}</span><span class="job-name">${esc(next.name)}</span><span class="job-does">${esc(next.does)}</span><button class="btn primary job-buy" type="button" data-buy="${u.id}"${c.cash < next.cost ? ' disabled' : ''}>${money(next.cost)}</button></li>`;
  }).join('');
}

export type { UpgradeId };
