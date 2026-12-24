import {play, set} from 'https://cdn.jsdelivr.net/npm/@foleyjs/core'

set({ volume: 2, theme: "default" });

let tick = 0

setInterval(() => {
  tick = (tick + 1) % 4
  play(tick ? "tick" : "bell", { pitch: 4, volume: 0.3 });
}, 700)