/**
 * The paperwork: a delivery receipt, a wreck report, or the day's ledger, as
 * a slip of paper with a rubber stamp on it.
 */
import { standingOf, standingTitle, toNextStanding, type Company } from '../freight/company';
import { WRECK_WORDS, andList, gradeWords, type Bill, type DayLedger, type Line, type Receipt } from '../freight/ledger';
import { NEEDS, stoppedSending } from '../freight/stock';
import { TRADE } from '../freight/jobs';
import { PLACE_BY_ID, type PlaceId } from '../world/worldData';
import { KEEP_BUILT, WORK_BY_ID, type WorkId } from '../freight/works';
import { saying } from '../freight/people';
import { LENGTH, keptOf, nightWords, seasonOf } from '../freight/winter';
import { madeOn } from '../freight/works';
import { $, esc, money } from './dom';

function lines(rows: readonly Line[]): string {
  return rows.map((l) => `<tr><th scope="row">${esc(l.label)}</th><td class="note">${esc(l.note ?? '')}</td><td class="amt${l.amount < 0 ? ' neg' : ''}">${money(l.amount)}</td></tr>`).join('');
}

function stamp(text: string, sub: string, tone: 'good' | 'bad' | ''): void {
  const el = $('p-stamp');
  // (a long stamp is cut smaller where the slip is narrow, so the total beside it stays readable)
  el.className = `stamp ${tone}${text.length > 9 ? ' long' : ''}${text.length > 13 ? ' longer' : ''}`;
  el.innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
  // restart the animation: the stamp comes down once the slip is in front of you
  void el.offsetWidth;
  el.classList.add('thump');
}

function total(label: string, n: number): void {
  $('p-total-label').textContent = label;
  const el = $('p-total');
  el.textContent = money(n);
  el.className = n < 0 ? 'neg' : '';
}

function standingLine(c: Company): string {
  const level = standingOf(c);
  const togo = toNextStanding(c);
  return togo > 0 ? `${standingTitle(level)}. ${togo} more ${togo === 1 ? 'delivery' : 'deliveries'} to ${standingTitle(level + 1)}.` : `${standingTitle(level)}. There is nobody in the country trusted more.`;
}

/** `onward`: what the freight still aboard needs next, said once under the standing. */
export function showReceipt(r: Receipt, c: Company, onward = ''): void {
  $('p-kind').textContent = r.delivered ? 'Delivery receipt' : 'Arrival';
  $('p-title').textContent = PLACE_BY_ID[r.place].name;
  const bounced = r.bounces ? `, ${r.bounces} ${r.bounces === 1 ? 'bounce' : 'bounces'}` : '';
  $('p-sub').textContent = r.delivered ? `${r.delivered} ${r.delivered === 1 ? 'load' : 'loads'} handed over${bounced}` : `Nothing aboard for here${bounced}`;
  $('p-lines').innerHTML = lines(r.lines);
  total(r.total >= 0 ? 'Paid' : 'Owed', r.total);
  if (r.grade) {
    const words = gradeWords(r.vehicle, r.grade);
    stamp(words.stamp, words.line, r.grade === 'greaser' || r.grade === 'smooth' ? 'good' : r.grade === 'hard' ? 'bad' : '');
  } else $('p-stamp').className = 'stamp';
  $('p-stamp').hidden = !r.grade;
  $('p-standing').textContent = standingLine(c);
  // whoever signed for it, and what they had to say
  const said = saying({ place: r.place, vehicle: r.vehicle, grade: r.grade, delivered: r.delivered, restored: r.restored, days: r.supplied?.days, built: r.works?.filter((w) => w.done).map((w) => w.work.id), count: c.delivered });
  const words = $('p-said');
  words.hidden = !said;
  if (said) words.innerHTML = `<q>${esc(said.line)}</q><span>${esc(`Signed for by ${said.by}`)}</span>`;
  const keep = r.supplied ? Math.floor(r.supplied.days) : 0;
  const fed = r.supplied ? `${PLACE_BY_ID[r.place].name} has ${r.supplied.what.toLowerCase()} for ${keep === 1 ? 'a day' : `${keep} days`} now.` : '';
  // a work built here says what it bought the place, which is what the supply line would only say again
  const built = r.works?.some((w) => w.done && (c.works[w.work.id]?.times ?? 1) === 1);
  const more = [built ? '' : fed, r.opened.length ? `Now open to you: ${r.opened.join(', ')}.` : '', onward].filter(Boolean).map(esc);
  // what the big loads did for the work here: a step toward it, or the work done (the day's news, said early)
  for (const w of r.works ?? []) {
    if (w.done) more.unshift(`<b class="p-back">${esc(w.line)}</b> ${esc(doneWords(w.work.id, c, r.supplied?.what))}`);
    else more.unshift(esc(w.line));
  }
  // brought back to work: said first, and louder than the rest
  if (r.restored) {
    const back = backParts(r.place);
    more.unshift(`<b class="p-back">${esc(back.head)}</b>${back.sends ? ` ${esc(back.sends)}` : ''}`);
  }
  const opened = $('p-opened');
  opened.hidden = more.length === 0;
  opened.innerHTML = more.join(' ');
  $('p-ok').textContent = 'To the freight board';
  $('paper').hidden = false;
}

export function showBill(b: Bill, c: Company): void {
  $('p-kind').textContent = 'Wreck report';
  $('p-title').textContent = WRECK_WORDS[b.why];
  $('p-sub').textContent = b.vehicle === 'truck' ? 'The driver climbed out. The freight stayed where it fell.' : b.vehicle === 'scow' ? 'The skipper swam for it. The freight went down with her.' : 'The pilot walked away. The freight did not.';
  $('p-lines').innerHTML = lines(b.lines);
  total('Owed', b.total);
  $('p-stamp').hidden = false;
  stamp('Written off', '', 'bad');
  $('p-standing').textContent = c.cash < 0 ? `The outfit is ${money(-c.cash)} in the red. Deliveries pay it down.` : standingLine(c);
  $('p-opened').hidden = true;
  $('p-said').hidden = true;
  $('p-ok').textContent = `Back to ${PLACE_BY_ID[c.at].name}`;
  $('paper').hidden = false;
}

/** Under a work done: what it bought the place, and for the ship, how many times she has gone. */
export function doneWords(id: WorkId, c: Pick<Company, 'works'>, what?: string): string {
  const w = WORK_BY_ID[id];
  const keep = `${PLACE_BY_ID[w.place].name} keeps ${KEEP_BUILT} days of ${what ? what.toLowerCase() : 'what it needs'} now.`;
  const times = c.works[id]?.times ?? 1;
  if (!w.again || times <= 1) return keep;
  return `Her ${ordinal(times)} sailing. The next ship is loading.`;
}
const ordinal = (n: number): string => (['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'][n] ?? `${n}th`);

/** The ledger's line for works done today that no milestone has already said (the ship going again). */
export function doneToday(l: Pick<DayLedger, 'done' | 'marks'>, c: Pick<Company, 'works'>): string {
  const said = new Set(l.marks.map((m) => m.id));
  return l.done
    .filter((id) => !said.has(`work:${id}`))
    .map((id) => {
      const w = WORK_BY_ID[id];
      return w.again ? `${w.done} ${doneWords(id, c)}` : w.done;
    })
    .join(' ');
}

/** What a place brought back to work looks like, and what it sends again: the chain coming back. */
const BACK: Partial<Record<PlaceId, string>> = {
  skerry: 'The light at Skerry is lit again.',
  redwater: 'The furnace at Redwater is lit again.',
  port: 'The cranes on the quay are working again.',
  mine: 'Blackwater Mine is working again.',
};
export function backParts(id: PlaceId): { head: string; sends: string } {
  const sends = stoppedSending(id, TRADE)[0];
  return { head: BACK[id] ?? `${PLACE_BY_ID[id].name} is working again.`, sends: sends ? `It sends ${sends.toLowerCase()} again.` : '' };
}
export const backWords = (id: PlaceId): string => Object.values(backParts(id)).filter(Boolean).join(' ');

/** "Back at work: Skerry Light. Thriving from tomorrow: Redwater and the Port." (Less what the day's milestone already says.) */
export function turnWords(l: Pick<DayLedger, 'back' | 'thriving' | 'marks'>): string {
  const said = new Set(l.marks.map((m) => m.id));
  const names = (ids: readonly PlaceId[]): string => {
    const n = ids.map((id) => PLACE_BY_ID[id].name);
    return n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : n[0];
  };
  return [l.back.length && !said.has('back') ? `Back at work: ${names(l.back)}.` : '', l.thriving.length && !said.has('thrive') ? `Thriving from tomorrow: ${names(l.thriving)}.` : ''].filter(Boolean).join(' ');
}

/** "Running short: Redwater of ore and fuel for the furnace, ..." (the worst three). */
export function shortWords(short: readonly PlaceId[], c: Pick<Company, 'stock'>): string {
  if (!short.length) return '';
  const say = short.slice(0, 3).map((id) => {
    const out = c.stock[id] < 0.5;
    // a place that has run out has stopped sending what others run on: say what, so the chain can be followed
    const stopped = out ? stoppedSending(id, TRADE)[0] : undefined;
    return `${PLACE_BY_ID[id].name}${out ? ' is out of' : ' is short of'} ${NEEDS[id]!.what.toLowerCase()}${stopped ? ` and has stopped sending ${stopped.toLowerCase()}` : ''}`;
  });
  const rest = short.length - say.length;
  return `${say.join('; ')}${rest > 0 ? `; and ${rest} more ${rest === 1 ? 'place' : 'places'}` : ''}. They pay over the odds for it.`;
}

/**
 * The ledger's word on the winter: when the snow is due, or how tonight went ("Winter, night 3 of 8. Gales
 * tonight: the boats stay in. The runs to Skerry Light and Birk Camp stayed in. Table Mesa has run out.").
 */
export function winterWords(l: Pick<DayLedger, 'winter'>): string {
  const w = l.winter;
  if (!w) return '';
  if (w.coming) return `The ${(w.count ?? 1) > 1 ? '' : 'first '}snow is due ${w.coming === 1 ? 'tomorrow' : `in ${w.coming} days`}. Every place wants to be full when it comes.`;
  // (spring's own line says how the whole winter went)
  if (!w.night || w.spring) return '';
  const names = (ids: readonly PlaceId[]): string => andList(ids.map((id) => PLACE_BY_ID[id].name));
  const tonight = w.weather ? nightWords(w.weather) : '';
  return [
    `Winter, night ${w.night} of ${LENGTH}.`,
    tonight ? `${tonight}.` : '',
    w.kept?.length ? `${w.kept.length === 1 ? 'The run' : 'The runs'} to ${names(w.kept)} stayed in.` : '',
    w.cold?.length ? `${names(w.cold)} ${w.cold.length === 1 ? 'has' : 'have'} run out.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** The day added up. `tomorrow`: the outlook for the day that follows it. */
export function showLedger(l: DayLedger, c: Company, tomorrow: string): void {
  $('p-kind').textContent = 'Ledger';
  // (the ledger is nobody's words: the last receipt's signature does not carry over onto it)
  $('p-said').hidden = true;
  $('p-title').textContent = `Day ${l.day}`;
  const hand = c.cash < 0 ? `${money(-c.cash)} in the red` : `${money(c.cash)} in hand`;
  $('p-sub').textContent = l.legs ? `Closed with ${hand}` : `Nothing left the yard. ${hand}`;
  $('p-lines').innerHTML = lines(l.lines);
  total(l.net >= 0 ? 'Made' : 'Lost', l.net);
  $('p-stamp').hidden = false;
  // a milestone takes the stamp: it is what the day will be remembered for
  const mark = l.marks[0];
  if (mark) stamp(mark.stamp, '', mark.id === 'spring' && l.winter?.spring?.cold.length ? '' : 'good');
  else stamp(l.best ? 'Best day yet' : l.net > 0 ? 'In the black' : 'In the red', '', l.net > 0 ? 'good' : 'bad');
  $('p-standing').textContent = `Tomorrow: ${tomorrow}`;
  // (the stamp says what it is; the line under it says where, in the paper's ordinary green)
  // (in winter the winter is said first after a milestone: it is what the day was about)
  const said = [...l.marks.map((m) => esc(m.line)), esc(winterWords(l)), esc(doneToday(l, c)), esc(turnWords(l)), esc(shortWords(l.short.filter((id) => !l.winter?.cold?.includes(id) && !l.winter?.spring?.cold.includes(id)), c))].filter(Boolean);
  $('p-opened').hidden = said.length === 0;
  $('p-opened').innerHTML = said.join(' ');
  $('p-ok').textContent = `Start day ${c.day}`;
  $('paper').hidden = false;
}

/**
 * The outfit's book: the last page of the story, after the first spring's ledger. What the outfit did from the
 * first morning, how the country was made, and how its first winter went; then play carries on.
 */
export function showBook(c: Company): void {
  const w = c.winter;
  const first = w?.past[0];
  const kept = !!first && keptOf(first);
  const made = madeOn(c.works);
  const sailed = c.works.ship?.times ?? 0;
  const runs = Object.keys(c.runs).length;
  const stores = w?.stores.length ?? 0;
  const row = (k: string, note: string, v: string): string => `<tr><th scope="row">${esc(k)}</th><td class="note">${esc(note)}</td><td class="amt">${esc(v)}</td></tr>`;
  $('p-kind').textContent = 'The outfit\'s book';
  $('p-title').textContent = `Day 1 to day ${c.day}`;
  $('p-sub').textContent = 'From the first morning to the first spring';
  $('p-lines').innerHTML = [
    row('The country made', 'Every work built', made ? `Day ${made}` : ''),
    row('Delivered', `${c.legs} ${c.legs === 1 ? 'leg' : 'legs'}`, `${c.delivered} ${c.delivered === 1 ? 'load' : 'loads'}`),
    row('The ship', 'Sailed full from Port Varrow', sailed === 1 ? 'Once' : sailed === 2 ? 'Twice' : `${sailed} times`),
    row('The network', 'Regular runs, winter stores', `${runs} ${runs === 1 ? 'run' : 'runs'}, ${stores} ${stores === 1 ? 'store' : 'stores'}`),
    row('The first winter', first ? (kept ? 'Not one place ran out' : andList(first.cold.map((id) => PLACE_BY_ID[id].name))) : '', first ? (kept ? 'Kept' : `${first.cold.length} ran out`) : ''),
  ].join('');
  total('Earned', c.earned);
  $('p-stamp').hidden = false;
  stamp(kept ? 'The winter kept' : 'Spring', '', kept ? 'good' : '');
  const said = $('p-said');
  said.hidden = false;
  said.innerHTML = `<q>${esc(kept ? 'We came through it, every one of us. Same again next year?' : 'We came through it, most of us. Next winter we\u2019ll be ready.')}</q><span>${esc('Edie Marsh, at the desk')}</span>`;
  // (the book is the whole story: what the valley calls you is on the title, not here)
  $('p-standing').textContent = '';
  const next = w ? seasonOf(w, c.day) : null;
  $('p-opened').hidden = !next || next.kind !== 'coming';
  $('p-opened').textContent = next && next.kind === 'coming' ? `The next winter is due on day ${next.from}. Keep it, and it goes in the book.` : '';
  $('p-ok').textContent = 'Carry on';
  $('paper').hidden = false;
}
