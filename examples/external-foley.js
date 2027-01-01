/*
  External library and @info node example.
*/

import {play, set, cues} from 'https://cdn.jsdelivr.net/npm/@foleyjs/core'

set({ volume: 2, theme: "default" });

let tick = 0
const cueKeys = Object.keys(cues)

setInterval(() => {
  tick = (tick + 1) % cueKeys.length
  play(cueKeys[tick])
  /** @info */
  console.info(cueKeys[tick])
}, 700)

/* @wada
{
  "infos": {
    "info": {"to":["AnalyserNode#1"]}
  }
}
*/