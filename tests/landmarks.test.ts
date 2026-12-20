import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getHeightField } from '../src/world/terrain';
import { TARN } from '../src/world/worldData';

// the falls paint their streaks on a canvas: a stand-in is enough, nothing is drawn here
beforeAll(() => {
  const ctx = { fillStyle: '', fillRect: () => undefined };
  (globalThis as { document?: unknown }).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});

describe('the landmarks', () => {
  const build = async () => (await import('../src/world/landmarks')).buildLandmarks(getHeightField(), new THREE.ShaderMaterial());

  it('stand where they were placed: nothing on a strip, across a road, or in the water', async () => {
    expect((await build()).refused).toEqual([]);
  });

  it('let Kell Force fall sheer into the pool at the head of the river, below the tarn', async () => {
    const lm = await build();
    const falls = lm.group.getObjectByName('falls') as THREE.Mesh;
    expect(falls, 'a lip was found on the way down').toBeDefined();
    falls.geometry.computeBoundingBox();
    const box = falls.geometry.boundingBox!;
    expect(box.max.y - box.min.y, 'the height of the fall').toBeGreaterThan(25);
    expect(box.max.y).toBeLessThan(TARN.alt);
    expect(box.min.y).toBeLessThan(0);
  });
});
