/**
 * `?perf`: a small readout for measuring on a phone. Frames a second and the
 * slowest frame in the last second, the time the game's own work took in a
 * frame, what the last picture asked of the GPU, how long the country took to
 * come up, and how much of it is standing. Nothing here touches the game.
 */
import type * as THREE from 'three';

export interface PerfFacts {
  /** When the ground round home was drawn and the loading card went (ms since the page opened; 0 while loading). */
  loadTime: number;
  /** Fine tiles and planted groves standing now. */
  near: number;
  planted: number;
}

/** What one second of frames comes to: mean rate, and the longest gap between frames (ms). */
export function summarise(gaps: readonly number[]): { fps: number; worst: number } {
  if (!gaps.length) return { fps: 0, worst: 0 };
  const total = gaps.reduce((a, b) => a + b, 0);
  return { fps: total > 0 ? (gaps.length * 1000) / total : 0, worst: Math.max(...gaps) };
}

export class PerfReadout {
  private readonly el = document.createElement('div');
  private gaps: number[] = [];
  private work = 0;
  private since = 0;
  private last = 0;

  constructor(parent: HTMLElement) {
    this.el.className = 'perf';
    this.el.setAttribute('aria-hidden', 'true');
    parent.append(this.el);
  }

  /** Once a frame, after the picture: when the frame began, and how long the game's work took (ms). */
  tick(now: number, workMs: number, renderer: THREE.WebGLRenderer, facts: PerfFacts): void {
    if (this.last) this.gaps.push(now - this.last);
    this.last = now;
    this.work = Math.max(this.work, workMs);
    if (now - this.since < 1000) return;
    this.since = now;
    const { fps, worst } = summarise(this.gaps);
    const r = renderer.info.render;
    const m = renderer.info.memory;
    const px = renderer.getPixelRatio();
    this.el.textContent = [
      `${fps.toFixed(0)} fps  worst ${worst.toFixed(0)} ms  work ${this.work.toFixed(1)} ms`,
      `${r.calls} draws  ${(r.triangles / 1000).toFixed(0)}k tris  ${m.geometries} geo  ${m.textures} tex  @${px.toFixed(2)}x`,
      `ready ${facts.loadTime ? `${(facts.loadTime / 1000).toFixed(1)} s` : '...'}  near ${facts.near}  groves ${facts.planted}`,
    ].join('\n');
    this.gaps = [];
    this.work = 0;
  }
}
