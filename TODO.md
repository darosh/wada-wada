# TODO

- [x] edited script
- [x] gh pages deploy script
- [x] groups highlight
- [x] doc/tip node
- [x] clipboard: copy and paste of selected nodes as code (cut, keyboards, pads and instruments are not taken yet)
- [x] move all selected nodes together
- [x] add pad instrument
- [x] keyboard range and pitch
- [x] fix glitch on run/stop
- [x] fix glitch on delete
- [x] ctrl + shift select group
- [x] labels trimming + group title
- [x] keyboard hotkeys highlight
- [x] z/x keyboard octave
- [x] shift/caps lock note held
- [x] examples dist folder
- [x] algo-verbs
- [x] examples readme
- [x] wavetable composite synth
- [x] composite nodes
- [x] composite example
- [x] composite add
- [x] adding is slow, has loader
- [x] tip style fl
- [x] loader fl
- [x] split add composite to composite generator and fx
- [x] blob support
- [x] stereo meter
- [x] clip instrument detects start/stop click outside of node in the drag only aread
- [x] midi in/out
- [x] keyboard and pad take notes (monitor dot, thru)
- [x] sequences (clips) as senders of notes to keyboards, pads, monitors and MIDI outputs (cables in the `clips` key; MIDI out is timed with `setTimeout`, not MIDI timestamps)
- [x] chord detect
- [x] roll vis, ~~(pitch bend?, scale aware)~~
- [x] midi scope
- [x] clip autoplay as ui param
- [x] clip play blinking in half-beat, autoplay symbol with line in the front, stop symbol when stopped (while patch running)
- [x] monaco safe run/stop hotkey
- [x] adjust focus style
- [x] multi-file, id
- [x] update tilt panels
- [x] check agent can do new file
- [x] check agent understands floors, adding/moving to specific floor, current floor
- [x] undo history
- [x] split menu into sections
- [x] better menu, the expanders are terrible
- [x] do not close on local delete
- [x] sub-menu positioning fix
- [x] bypass for in/out devices? no split/merge
- [x] add proper tooltip
- [x] perspective camera zoom under mouse
- [ ] autorotate
- [x] prefetch assets
- [x] ga sort
- [ ] fine-tune ga
- [x] context radial/flick menu
- [x] fix alt menu mouse cursor changes
- [x] fix adding osc to running play-piano hides playPiano group
- [x] instrument ports style
- [x] add node submenus split
- [ ] touch/pen check/support
- [ ] bg mask for text
- [ ] turn snippets into composites?
- [x] instrument could select code in the comment
- [x] gate trigger fix
- [x] ~~missing monaco theme colors?~~ (I forgot the repro steps :-) (it was F12!)
- [ ] ~~add both types analyzer nodes to play-sample~~
- [ ] ~~pad and keyboard rounded corners~~
- [x] allow tip connections
- [x] allow tip connection to slider
- [x] macro slider
- [ ] ~~macro knob~~
- [ ] ~~macro fader~~
- [x] update scenario speeds: .25, .5, 1, 2, 4, 8, FULL
- [x] r should also hide scenario
- [x] add scenario sharing (GZIP, base64url) #scenario=... (record, share, {space}, speed, run)
- [x] add script sharing
- [x] setTip script
- [x] improve recorder setLines
- [x] scenario missing bypass
- [x] cables overlap artifact
- [x] autopilot cpu
- [x] hmr stop/kill frame
- [x] truncate buttons
- [x] ap bloom, ~~tilt shift~, ~~per theme~~
- [ ] custom material/pass

## Missing visuals

Types of node the browser has (see the list in the README) that show only a label and a name, with nothing to edit on the front. Add to `apps/ui-3d/src/nodes/` and `kinds`.

- [x] `ConvolverNode`: ~~impulse response shape, `normalize`~~ (the sign of its channel matrix is done, 2026-12-17)
- [x] `PannerNode`: a top-down view of the source (2026-12-17); open: orientation and cones, `panningModel` and `distanceModel` to edit, a moving listener
- [x] `IIRFilterNode`: a response curve like `BiquadFilterNode` has, from its coefficients
- [x] `ChannelSplitterNode`: one output per channel, a layout for several outputs
- [x] `ChannelMergerNode`: one input per channel, a layout for several inputs
- [x] `ScriptProcessorNode`: a sign, `<>` (2026-12-29); open: `bufferSize` in samples and ms, the channel counts, a note that it runs on the main thread
- [x] `MediaElementAudioSourceNode`, `MediaStreamAudioSourceNode`, `MediaStreamAudioDestinationNode`: a sign and the facts of each (2026-12-29), the device of an input and of each destination is chosen on its node
- [ ] `MediaElementAudioSourceNode`: play and pause by a click, scrub the position by a drag, `loop` and `playbackRate` to change. They are properties of the element, which the code makes: a new message to the frame, and not written to the code
- [ ] `MediaStreamAudioDestinationNode`: `channelCount` to edit and write to the code; a record button (`MediaRecorder` on its stream, a download)
- [ ] a bar for the position on the sign of the element source
- [ ] a node of the code that nothing refers to any more may be collected, and then shows no values (a node in a `try` block, as in `examples/test/multiple-destinations.js` before it was moved out): `kept` only holds those of classes of the code
- [ ] ask before a document that says `getUserMedia` gets the origin of the page, as a chosen output device is asked about; the text is only matched, so a spelled-out name escapes it
- [ ] an input device is matched to its node by the order of the `getUserMedia` calls and of the input nodes in the code; calls in a loop or behind a condition can mix them up
- [ ] icons: the sign of every type is done, but the add menu has none of the new nodes
- [ ] the add menu has no `AudioBufferSourceNode` (needs a buffer), `AudioWorkletNode` (needs a registered name), `MediaElementAudioSourceNode` and `MediaStreamAudioSourceNode` (need an element or a stream), `ScriptProcessorNode` and `MediaStreamAudioDestinationNode`

## Research

- [x] https://github.com/GoogleChrome/audion does not work
- [ ] https://github.com/GoogleChromeLabs/web-audio-samples
- [ ] https://github.com/webaudiomodules
- [ ] wasm? AS? probably not. what's good use case?
- [ ] collect more examples? detect usage per type?

## ?

- [ ] connection mode?
- [x] bug: a node id that comes back with another type through a graph that lacks it keeps the old scene values (`scene.ts` `#outdate` compares only with the last graph), so an analyser was drawn with a gain's values and threw
- max ds // -------------------------------------------------------------------

## Debug known leftovers:

- [x] ~~The first d press after a page load sometimes doesn't toggle, and I never investigated it.~~ Never seen again; dropped.
- [x] The debug view's framing clipped boxes at the right edge, because it looked only at box centres: it now frames the grid, with half the margin.
- [x] ~~Layout runs on the main thread and has no loader.~~ The swap is answered at once and the app's loader (delayed, so a fast build never flashes it) shows while the boxes are built in slices of ~5 ms (`later-build.ts`; the build is `TechScene.buildSteps`, a generator that yields between boxes, links, groups and the phases of `smoothed`/`placeSteps`). cs-80, headless: longest task 16 ms, no frame gap over 17 ms during the build, so the loader animates throughout, and the boxes stay hidden until the whole layout is done, then appear at once; they are there after ~360 ms (a blocking build was ~210). `layoutGraph` is memoized per graph object, as the honeycomb asks for the same one first. A step that is longer than a slice (`layoutGraph` on a graph the honeycomb did not lay out, `holesOf`, `rectsOf`) still holds the thread for its time.

## Memory and polling leftovers:

- [x] The tab grew to GBs while playing (cs-80): the filter pictures asked a new `BiquadFilterNode` of a never-rendering `OfflineAudioContext` per redraw, about 1000 a second, and Chrome never frees those (~37 KB each). The response is now worked out (`filter-response.ts`), with a test against a real node.
- [x] ~~The sandbox frame reads analysers about 2400 times a second in cs-80 and makes a new `Float32Array` for each.~~ The real cost was `peakOf`'s `for (const x of data)`, which allocated an iterator result per sample: ~34 of 39.5 MB/s of JS heap. An indexed loop took it to 2.6 MB/s (measured with `labs/alloc/alloc.mjs`). Meters and taps also read into one array kept per fftSize (`glimpse`); only scopes get fresh arrays.
- [x] ~~The tab sits at ~550 MB while playing cs-80~~ Not seen any more after the filter, oscillator and idle fixes: Chrome Task Manager now reads ~400 MB playing and ~160 MB at rest. The comparison with the bare patch (~215 MB) was not repeated, and the ~236 MB that Run adds is native memory (not GPU, not JS heap) that was never explained. Original notes: cs-80 against ~215 MB for the bare patch. Looked into in headless Chrome with `labs/alloc/` (`memory.mjs`, `split.mjs`, `timeline.mjs`). It is native memory, not the JS heap (page 31 MB, frame 3 MB after gc). The frame process holds 290 MB (play-tone: 144; its meters are only ~38 MB of that, `analyser` per node is not it); the page process holds ~650 MB (play-tone: ~430 at the start and rising ~15 MB per 5 s). Hiding the 3D view with CSS changes nothing, and headless draws with software GL inside the page process, so the page figure may not be what a real Chrome shows. Next: look at Chrome's own Task Manager (Shift+Esc, with the GPU memory column) in a real tab, and find out what the page process grows by after Run (cs-80 peaks at ~875 MB 10 s in and settles near 650).
- [x] The wave of an oscillator was made again every frame while playing (~19% of a core on `lineData`). It is now made once for a wave (with one cycle more than is shown), and a shader bit (`drift-bit.ts`) slides it by a `phase` that is the same for all, and cuts it at the picture's edges. Chrome Task Manager, cs-80 playing: 85% CPU with the window done on the CPU, 46% with the shader; headless script time 31 -> 18% of a core. The footprint did not differ in headless; in Chrome it read 441 MB (shader) against 372 MB (CPU), not understood yet. `labs/alloc/compare.mjs` compares queries.
- [x] The tab used ~23% of a core idle (Chrome Task Manager; 109% playing cs-80) because the 3D view drew every frame whether or not anything changed. Now `render-gate.ts` draws every frame only while something goes on: playing, input or a call for 1.5 s after, the camera or a glide moving, a picture or link glow changing; a turning ring is drawn at 30 fps, and otherwise twice a second, so a missed wake shows within half a second; at rest the ticker itself runs at 10 Hz (`maxFPS`), so the HUD frame rate reads ~10 there. Headless idle, cs-80: GPU process 26 -> 2%, page 16 -> 7% (script 11 -> 2%). It also found that every link wrote its glow every frame (the material gives it back in another precision, so `!==` was always true). The box view is gated too (idle in cs-80, headless: 37 -> 10% of a core); `view.ts` mutators must `wake` (see `waking(...)` at its end). Switching views no longer rebuilds the boxes (kept while the honeycomb shows; the closing of the group outlines is cached and its sweep is linear), and a first build is laid out after the swap is drawn, with the app's own loader. Playing in the box view still costs more than the main view (GPU process ~40%): not looked into, probably the textures of changing values. Measure with `labs/alloc/idle.mjs`.
- Real Chrome Task Manager, cs-80: idle 258 MB / GPU 140 MB / JS 60 MB live; playing 494 MB / GPU 140 MB / JS 89 MB live. So the growth of ~236 MB on Run is native memory, not GPU and not JS.

## Dogfooding

- [x] shift+esc should focus editing
- [x] set name of local file
- [x] show file name
- [x] cycle local files
- [x] tip as inline directive
- [x] tip node click should select text
- [x] remove version 1 support, make current 1 and implicit
- [x] hud btns gap
- [x] doc tip/info directives
- [x] reorg view menu
- [x] banner
- [x] hotkeys help
- [x] unify windows, agent session
- [x] tooltip
- [x] edit btn
- [x] tip selecting bug
- [x] better url compression?
- [x] missing components doc
- [x] custom CSP
- [x] windows, drag and chrome unification
- [x] WAM support
- [x] autopilot hides cursor
- [x] autopilot selects nodes
- [x] code/graph/runtime state
- [x] editing on/off
- [x] edit mode? script vs runtime? current state summary in EDITING.md
- [x] hotkeys / tooltips reorg
- [ ] autopilot url param?
- [ ] inline tip compound better target?
- [ ] reorg examples
  - [ ] seq tone -> seq bell
  - [x] play-piano -> keys-piano
  - [ ] better reverb notes
  - [ ] wada-wada tune
  - [ ] one formant
