// A shader bit that slides a picture of a wave sideways and cuts it at the edges of the picture.
// The mesh is made once, with a `uv` of each vertex of: where it is across, and how far a whole
// cycle of drift moves it. `phase` (0 to 1) is the same for every wave, and set once a frame.

import type { ShaderBit } from '@pixi/3d'

export const driftBit: ShaderBit = {
  name: 'wada-drift',
  bindings: { material: { phase: 'f32', edge: 'f32' } },
  gpu: {
    vertex: {
      beforeTransform: /* wgsl */ `{
        position = vec4<f32>(position.x - material.phase * uv.y, position.y, position.z, 1.0);
      }`,
    },
    fragment: {
      material: /* wgsl */ `{
        if (abs(input.vUV.x - material.phase * input.vUV.y) > material.edge) {
          discard;
        }
      }`,
    },
  },
  gl: {
    vertex: {
      beforeTransform: /* glsl */ `{
        position = vec4(position.x - material.phase * uv.y, position.y, position.z, 1.0);
      }`,
    },
    fragment: {
      material: /* glsl */ `{
        if (abs(vUV.x - material.phase * vUV.y) > material.edge) {
          discard;
        }
      }`,
    },
  },
}
