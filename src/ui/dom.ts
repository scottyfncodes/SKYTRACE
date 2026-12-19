/** Small helpers the screens share. */
import type { StripDef } from '../world/worldData';

export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ESC[c]);

/** $1,250 and -$120. */
export function money(n: number): string {
  const v = Math.round(n);
  return `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US')}`;
}

/** 1:05 */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const RATING_NAME: Record<StripDef['rating'], string> = { 1: 'Green: easy', 2: 'Blue: takes care', 3: 'Black: hard', 4: 'Double black: hardest' };

/** A strip's rating as the mark it is known by: green circle, blue square, black diamond, two black diamonds. */
export function ratingMark(rating: StripDef['rating'], onDark = false): string {
  const black = onDark ? '#efe6cf' : 'var(--rate-3)';
  const shape = rating === 1 ? '<circle cx="12" cy="12" r="9" fill="var(--rate-1)"/>' : rating === 2 ? '<rect x="3.5" y="3.5" width="17" height="17" fill="var(--rate-2)"/>' : `<path d="M12 1.5 22.5 12 12 22.5 1.5 12Z" fill="${black}"/>`;
  const svg = `<svg viewBox="0 0 24 24" aria-hidden="true">${shape}</svg>`;
  return `<span class="mark" role="img" aria-label="${RATING_NAME[rating]}">${rating === 4 ? svg + svg : svg}</span>`;
}
