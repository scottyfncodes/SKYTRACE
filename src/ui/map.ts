/**
 * A painted map of the valley (elevation, water, forest, snow, and the roads
 * across it), drawn once from the height field and reused by the minimap.
 */
import { clamp } from '../core/math';
import { forestAt, getHeightField, getRoads } from '../world/terrain';
import { WORLD_HALF, type RoadSurface } from '../world/worldData';

let cached: HTMLCanvasElement | null = null;
const ROAD_INK: Record<RoadSurface, string> = { sealed: '#f3ecd8', gravel: '#e0cfa2', dirt: '#b99766' };
export const MAP_PX = 256;

export function valleyImage(): HTMLCanvasElement {
  if (cached) return cached;
  const hf = getHeightField();
  const cv = document.createElement('canvas');
  cv.width = cv.height = MAP_PX;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(MAP_PX, MAP_PX);
  const step = (WORLD_HALF * 2) / MAP_PX;
  for (let j = 0; j < MAP_PX; j++)
    for (let i = 0; i < MAP_PX; i++) {
      const x = -WORLD_HALF + (i + 0.5) * step;
      const z = -WORLD_HALF + (j + 0.5) * step;
      const h = hf.coarseSample(x, z);
      // light from the north-west
      const shade = clamp(1 + (hf.coarseSample(x - step, z - step) - h) * 0.03, 0.7, 1.25);
      let r: number, g: number, b: number;
      if (h < 0.5) [r, g, b] = [74, 168, 222];
      else if (h > 330) [r, g, b] = [245, 248, 252];
      else {
        const t = clamp(h / 300, 0, 1);
        r = 120 + t * 90;
        g = 190 - t * 20;
        b = 95 + t * 60;
        const f = forestAt(x, z, h);
        r -= f * 55;
        g -= f * 40;
        b -= f * 40;
      }
      const k = (j * MAP_PX + i) * 4;
      img.data[k] = clamp(r * shade, 0, 255);
      img.data[k + 1] = clamp(g * shade, 0, 255);
      img.data[k + 2] = clamp(b * shade, 0, 255);
      img.data[k + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  // the roads: a dark edge so they read on grass and on snow, then the colour of what they are made of
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const [width, ink] of [[3.2, true], [1.5, false]] as const)
    for (const r of getRoads().roads) {
      ctx.strokeStyle = ink ? 'rgba(23,27,30,0.55)' : ROAD_INK[r.def.surface];
      ctx.lineWidth = width;
      ctx.beginPath();
      r.st.forEach((p, i) => (i ? ctx.lineTo(toMap(p.x, MAP_PX), toMap(p.z, MAP_PX)) : ctx.moveTo(toMap(p.x, MAP_PX), toMap(p.z, MAP_PX))));
      ctx.stroke();
    }
  cached = cv;
  return cv;
}

/** World metres → map pixels on a canvas of `size` covering the whole world. */
export const toMap = (v: number, size: number): number => ((v + WORLD_HALF) / (WORLD_HALF * 2)) * size;
