// A shader bit for the signal dots of a link: a bright head that runs from its output to its
// input, with a trail that fades out behind it, again and again along the link. The ribbon has
// a `uv` of each vertex of: how far along the link in world units, and where across it from 0 to 1.
// `reach` (how strong the trail is) and `seen` (how much of the dot is) come with the signal.
// The dots only add light, so a link that is dark stays dark between them.

import type { ShaderBit } from '@pixi/3d'

// `behind` is how far a point is behind the nearest head, in world units: 0 at the head, up to
// `period` just in front of the next one. The trail fades with it, the head is a small round spot.
const dots = (type: string, time: string, along: string, across: string) => `
  ${type} behind = fract((${time} * material.speed - ${along}) / material.period) * material.period;
  ${type} trail = exp(-behind / material.tail);
  ${type} head = exp(-behind * behind / (material.head * material.head));
  ${type} roundness = 1.0 - abs(${across} - 0.5) * 2.0;
  ${type} fade = 1.0 - smoothstep(material.period - material.head, material.period, behind);
  ${type} spark = (trail * material.reach + head) * roundness * fade * material.seen;
`

export const flowBit: ShaderBit = {
  name: 'wada-flow-dots',
  // period, tail and head in world units, speed in world units a second, gain: the light of a dot
  bindings: {
    material: {
      period: 'f32',
      speed: 'f32',
      tail: 'f32',
      head: 'f32',
      gain: 'f32',
      reach: 'f32',
      seen: 'f32',
      tint: 'vec4<f32>',
    },
  },
  gpu: {
    fragment: {
      material: /* wgsl */ `{
        ${dots('let', 'global.uTime', 'input.vUV.x', 'input.vUV.y')}
        let white = mix(material.tint.rgb, vec3<f32>(1.0), clamp(head * roundness, 0.0, 1.0));
        emissive = emissive + white * spark * material.gain;
      }`,
    },
  },
  gl: {
    fragment: {
      material: /* glsl */ `{
        ${dots('float', 'uTime', 'vUV.x', 'vUV.y')}
        vec3 white = mix(material.tint.rgb, vec3(1.0), clamp(head * roundness, 0.0, 1.0));
        emissive += white * spark * material.gain;
      }`,
    },
  },
}
