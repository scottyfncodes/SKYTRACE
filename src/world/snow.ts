import type * as THREE from 'three';

/**
 * Snow lying on the country in winter. It is drawn, not built: every ground tile and every tree reads one number,
 * how deep the winter is (0 none .. 1 full), and whitens what faces the sky above a snowline that comes down
 * from the peaks as it deepens. The valley floor stays dark and wet; the hills, the fells and the high strips'
 * shoulders go white. Nothing is moved, added or surveyed again.
 */
export const SNOW = { value: 0 };

/** Where the snow lies at full winter (m): above the valley floor and the river, below the quarry's benches. */
export const SNOWLINE = 58;
/** Where it lies with no winter at all: above every hill in the country, so nothing changes. */
const NONE = 700;

/**
 * Teach a material to carry snow. `flat` (0..1): how steep a face may be and still hold it (the ground holds it
 * only where it is fairly level; a fir's cone and a hedge's top hold it at a slant).
 */
export function snowy(material: THREE.Material, hold = 0.72): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = SNOW;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vSnowY;\nvarying float vSnowUp;\nvarying vec2 vSnowXZ;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 snowWp = vec4(transformed, 1.0);
        vec3 snowN = normal;
        #ifdef USE_INSTANCING
          snowWp = instanceMatrix * snowWp;
          snowN = mat3(instanceMatrix) * snowN;
        #endif
        snowWp = modelMatrix * snowWp;
        vSnowY = snowWp.y;
        vSnowXZ = snowWp.xz;
        vSnowUp = normalize(mat3(modelMatrix) * snowN).y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSnow;\nvarying float vSnowY;\nvarying float vSnowUp;\nvarying vec2 vSnowXZ;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // the line comes down as the winter deepens, ragged across the hillsides; the steep holds less
        float snowLine = mix(${NONE.toFixed(1)}, ${SNOWLINE.toFixed(1)}, uSnow) + 9.0 * sin(vSnowXZ.x * 0.021) * sin(vSnowXZ.y * 0.017) + 4.0 * sin(vSnowXZ.x * 0.09 + vSnowXZ.y * 0.07);
        float snowK = uSnow * smoothstep(snowLine, snowLine + 14.0, vSnowY) * smoothstep(${(hold - 0.12).toFixed(2)}, ${hold.toFixed(2)}, vSnowUp);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.92), snowK);`,
      );
  };
  material.customProgramCacheKey = () => `snowy${hold}`;
}

/** Ease the lying snow toward where the season has it (`to` 0..1): it settles over a minute or so, and goes as slowly. */
export function settleSnow(to: number, dt: number): void {
  SNOW.value += (to - SNOW.value) * Math.min(1, dt / 40);
  if (Math.abs(to - SNOW.value) < 0.002) SNOW.value = to;
}
