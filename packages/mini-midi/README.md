# @wada-wada/mini-midi

MIDI files to short mini-notation clips. It reads a `.mid`, makes one clip for every track and channel that has notes, and writes each as a pattern for `play(...)`, as short as it can while keeping the notes. It has no DOM and no other wada-wada package as a dependency, so it runs in Node, in a Worker, and in tests. Only [`midi-file`](https://github.com/carter-thaxton/midi-file) (MIT) is a dependency.

Design: `doc/superpowers/specs/2026-12-18-midi-import-design.md`.

## Usage

```ts
import { importMidi } from '@wada-wada/mini-midi'

const controller = new AbortController()
const result = await importMidi(
  new Uint8Array(await file.arrayBuffer()),
  { fidelity: 0.95 },
  (p) => console.log(p.stage, p.done, p.total, p.clip),
  controller.signal,
)
// result.cps       cycles (bars) per second, for `new Clock(ctx, { cps })`
// result.clips[i]  { name, channel, pattern, notes, bars, chars: { before, after }, fidelity }
// result.warnings, result.dropped
```

- **Stages** (`Progress.stage`): `read`, `split`, `convert`, `optimize`, `write`. `done` and `total` are work units; `optimize` has `clips × WORK_UNITS`. `elapsedMs` is since the start.
- **Cancel** with the signal: it rejects with `Cancelled`, and nothing is reported after.
- **The event loop runs** about every 12 ms, so a page stays alive.
- **Errors** are `MidiError` with a message for a person: `not a MIDI file…`, `damaged MIDI file…`, `file is larger than 2 MB`, `no notes in this file`, `too many clips (65), the limit is 64`, `<name> is 1002 bars long, the limit is 1000`.
- **Fidelity** is the share of the notes of the file (onset within half a 16th, same pitch; notes of 3 ticks or less are ghosts and not counted) that the pattern has. The shortest pattern at or above the floor wins; if none reaches it, the best one is returned with the fidelity it has.

The parts are exported too: `readMidi`, `meterOf`, `toBarClips`, `quantize`, `voteBars`, `barsToMini`, `dpCompress`, `optimizeClip`.

## How it works

1. **read**: `midi-file`, then notes are paired (a note on with velocity 0 is a note off; a pitch struck again while held ends at the second strike; open notes end with the track). A cut-short file is refused, which the parser alone would not do.
2. **split**: one clip per (track, channel), format 0, 1 and 2 alike. Clips are named after the track, else `track 2 ch 3`, and `drums (ch 10)`.
3. **convert**: the meter is the signature that covers the most time; bars begin where it begins, and a pickup is padded at the front. Time is 24 ticks to a quarter note, a bar is a cycle. The tempo is the first one (`cps = bpm / 60 / quarters per bar`).
4. **optimize**, for each of 3, 4 and 6 slots to a quarter and for each of 8 thresholds: quantize (lengths snapped to musical ones), bars within a slot of each other are grouped and the group votes (a note stays when at least half of its bars have it), then repeats are found exactly. Above 400 bars repeats of bars use a greedy search.
5. **write**: `[layer1,layer2]/N`, a bar being a step of weight 1.

### The repeat search

An interval DP over the tokens of a bar and over the bars, optimal for this grammar, which undertone 0.3.0 reads as expected: `x!m` (m steps), `x*m@W` (x sped up m times in a step of weight W), `[a b]*m@W` (a block of any size). Repeats nest. It is O(n³) in the number of bars: 256 bars of four tracks take about 40 ms.

Two traps, both in the tests: `x!4` is four _steps_, so as one bar it is written `[x!4]`; and clips never share layers across tracks, since polyphony of one clip is split into layers by onset, per bar.

### What was measured

Fixtures with known answers (a seeded composer written in mini-notation, expanded by undertone, with a noise model) and two real files. Every string is expanded again by undertone in the tests. Real files, naive → this: Mad World 1894 → 803 characters (fidelity 0.965), Yellow Submarine (6 clips) 4490 → 1039. A genetic algorithm over which bar plays where was tried and left out: no better than the vote, and 5 to 20 times slower.

## Not done

Velocity, controllers, pitch bend, program changes, tempo maps (the first tempo is used), and the benchmark covers 4/4 files and real files in 4/4 only; 3/4, 6/8 and 5/4 are tested for shape, not on real music.

## Tests

`vp test packages/mini-midi`. Property tests build random clips and compare the written pattern with what undertone says it means. Files are made in code (`tests/support/write.ts`), so no music is committed.
