/**
 * The places, built once as the game builds them, so the hands in the tests
 * meet the same buildings a player does. Only their footprints are kept:
 * nothing is drawn.
 */
import * as THREE from 'three';
import { buildCountryside } from '../../src/world/countryside';
import { Ground } from '../../src/world/ground';
import { buildLandings } from '../../src/world/landingsView';
import { buildLandmarks, type Landmarks } from '../../src/world/landmarks';
import { buildProps } from '../../src/world/props';
import { buildYards } from '../../src/world/roadsView';
import { solids } from '../../src/world/solids';
import { buildStrips } from '../../src/world/strips';
import { getHeightField, getRoads } from '../../src/world/terrain';

let done = false;
let marks: Landmarks | null = null;

/** Build every place once (the falls paint on a canvas: a stand-in is enough). */
export function buildings(): void {
  if (done) return;
  done = true;
  const ctx = new Proxy({}, { get: (_t, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop: () => undefined }) : k === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true });
  (globalThis as { document?: unknown }).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  const hf = getHeightField();
  if (solids().length) return;
  buildProps(hf);
  marks = buildLandmarks(hf, new THREE.ShaderMaterial());
  buildStrips(hf);
  buildYards(new Ground((x, z) => hf.sample(x, z), getRoads()));
  buildLandings(hf);
  buildCountryside(hf);
}

/** The far country's landmarks, as built with the rest. */
export function landmarks(): Landmarks {
  buildings();
  if (!marks) throw new Error('the landmarks were built elsewhere');
  return marks;
}
