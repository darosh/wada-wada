# wada-wada

> Experimental web audio tool with impractical user interface and a working title

- Works with ordinary JS runnable elsewhere
- For Web Audio and creative-coding developers, people learning Web Audio or exploring AI-agent-driven audio work

Live demo: https://darosh.github.io/wada-wada (desktop Chromium based browsers only)

![wada-wada web app screenshots](./assets/banner.webp)

## Contents

- [Usage](#usage)
- [Features](#features)
- [Hotkeys](#hotkeys)
- [File format](#file-format)
- [Live edit support](#live-edit-support)
- [For agents](#for-agents)
- [How it works](#how-it-works)
- [Development](#development)
- [Components](#components)
- [Acknowledgement](#acknowledgement)

## Usage

- Press <kbd>Space</kbd> or <kbd>Shift + Enter</kbd> for Play/Stop. See [Hotkeys](#hotkeys)
- <kbd>M</kbd> mutes, <kbd>S</kbd> solos and <kbd>B</kbd> bypasses the selected nodes, or all when none is selected. Not written to the code.
  A solo takes the place of the others, unless "Exclusive solo" is off in the menu
- Press <kbd>Esc</kbd> for code view
- The bottom/right hex menu has File, Examples, Run, Edit, View and Settings. Load another example from it, or with <kbd>[</kbd> and <kbd>]</kbd>
- Edit code or graph - both should work (limitations apply)
- To make a connection: start from source and drop at target
- <kbd>Shift + click</kbd> selects additional node, <kbd>Ctrl + Shift + click</kbd> group nodes
- <kbd>Ctrl + C/V</kbd> copy/paste selected nodes to/from clipboard
- Drop a `.js` file on the 3D view to replace the code with it. Drop a text file (`.js`, `.json`, `.txt`) on the code to put it in at the line under the pointer
- Drop a `.mid` file on the page: every track and channel becomes a clip, written as short mini-notation (repeats found, small human noise smoothed away), played by one placeholder instrument through a gain (`voiceGain`, 0.5) that you can turn down. How much of the notes must stay is in the hex menu. See [`@wada-wada/mini-midi`](./packages/mini-midi/)

### UI overview

![Overview](./assets/overview.png)

## Features

### Code and graph

- The graph is found by running your code, also with nodes made by libraries such as Tone.js
- Add, delete and connect nodes, and change values, in the code or in the graph, with undo
- Composites: a class made of several nodes, which can be collapsed into one node
- Copy and paste selected nodes as code

### Live editing

- Most changes are heard at once, with no restart. See [Live edit support](#live-edit-support)
- Typed code is applied with <kbd>Ctrl/Cmd + Enter</kbd>
- Mute, solo and bypass nodes

### Notes and MIDI

- Keyboard and pad nodes play your `@instrument` functions, keyboards also from the computer keys
- Sequences with mini-notation and clocks from [`@wada-wada/runtime`](./packages/runtime/)
- MIDI in and out, and a note monitor with a piano roll or chord names
- Drop a `.mid` file to get clips in mini-notation
- Transports: `createTransport` under a `/** @transport */` comment is a node with play and stop, tempo and signature. Clips, Jigs and WAMs follow one, and a cable from a transport to a follower, or to another transport, is `{ transport }` or `startWith` in the code. See [JIG.md](./JIG.md)

### 3D view

- Nodes on a honeycomb with several floors, and named groups
- Automatic layout, and a layout optimizer
- Node faces that show what they do, such as filter response curves and a panner seen from above
- Tip nodes for notes on the graph, and themes

### Meters

- Stereo, history, wave, spectrum and loudness of the selected node
- Facts of the selected node or cable: its type, code lines and instance counts

### Files and audio

- Plain JavaScript files that also run without wada-wada. See [File format](#file-format)
- Examples, open and save, and edited scripts kept in the browser
- Libraries imported from a CDN, and worklets in the same file
- Web Audio Modules (WAM) can be loaded by `import(url)` see [WAM.md](./WAM.md) and the example [`external-wam.js`](./examples/external-wam.js)
- Jigs (web plugins that are a URL, with real `AudioParam`s) can be loaded by `loadJig(ctx, url)` of `@wada-wada/plugins`, see [JIG.md](./JIG.md) and the example [`external-jig.js`](./examples/test/external-jig.js) and, with transports, [`external-jig-transport.js`](./examples/external-jig-transport.js)
- A choice of output device, with as many channels as it has

### Recording and offline rendering

- Sound and video of what plays, and scripted takes from `recorder`: exact in frames, saved as FLAC. See [`recorder`](./packages/runtime/README.md#recordercontext-from-options)
- Offline recording: `Run > Offline recording` renders the same, unchanged script on virtual time, faster than real time and in silence, and saves what its recorders take. `Clock`, `play`, `setTimeout` and `setInterval` run on the time of the render, so two renders are sample for sample the same. See [Offline recording](#offline-recording)
- Rendering a video: `Render` in the scenario panel (or `Run > Render video`) makes an MP4 of the 3D view offline, frame by frame: every frame is at exactly `n / fps` with its sound, the Flow FX and the camera (the autopilot, or the `camera` lines of a scenario), the same every time. See [Rendering a video](#rendering-a-video)

### Agents and scenarios

- An AI agent can build and check patches through `window.wada`. See [For agents](#for-agents)
- Scenarios: scripts of edits that are run, recorded and shared as links in the app. A link holds the whole text, compressed with PPMd and a small dictionary of our own tokens, so a script of a few KB is about a third shorter than with gzip. See [`@wada-wada/ppmd`](./packages/ppmd/)

### Supported nodes

<!-- <node-icons> -->
<table bgcolor="#0f0f0f">
<tr><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/AnalyserNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode" title="AnalyserNode">Analyser</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/AudioBufferSourceNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode" title="AudioBufferSourceNode">AudioBufferSource</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/AudioDestinationNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/AudioDestinationNode" title="AudioDestinationNode">AudioDestination</a></td></tr>
<tr><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/AudioWorkletNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletNode" title="AudioWorkletNode">AudioWorklet</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/BiquadFilterNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/BiquadFilterNode" title="BiquadFilterNode">BiquadFilter</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/ChannelMergerNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/ChannelMergerNode" title="ChannelMergerNode">ChannelMerger</a></td></tr>
<tr><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/ChannelSplitterNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/ChannelSplitterNode" title="ChannelSplitterNode">ChannelSplitter</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/Clip.svg" height="40" align="absmiddle"> <a href="packages/runtime/README.md#clip" title="Clip">Clip</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/Composite.svg" height="40" align="absmiddle"> <a href="FILE_FORMAT.md#composites" title="Composite">Composite</a></td></tr>
<tr><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/ConstantSourceNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/ConstantSourceNode" title="ConstantSourceNode">ConstantSource</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/ConvolverNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/ConvolverNode" title="ConvolverNode">Convolver</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/DelayNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/DelayNode" title="DelayNode">Delay</a></td></tr>
<tr><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/DynamicsCompressorNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/DynamicsCompressorNode" title="DynamicsCompressorNode">DynamicsCompressor</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/GainNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/GainNode" title="GainNode">Gain</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/IIRFilterNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/IIRFilterNode" title="IIRFilterNode">IIRFilter</a></td></tr>
<tr><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/Info.svg" height="40" align="absmiddle"> <a href="FILE_FORMAT.md#info-nodes" title="Info">Info</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/Instrument.svg" height="40" align="absmiddle"> <a href="FILE_FORMAT.md#instruments" title="Instrument">Instrument</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/Jig.svg" height="40" align="absmiddle"> <a href="JIG.md#the-node" title="Jig">Jig</a></td></tr>
<tr><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/Keyboard.svg" height="40" align="absmiddle"> <a href="README.md#notes-and-midi" title="Keyboard">Keyboard</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/MediaElementAudioSourceNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/MediaElementAudioSourceNode" title="MediaElementAudioSourceNode">MediaElementAudioSource</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/MediaStreamAudioDestinationNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamAudioDestinationNode" title="MediaStreamAudioDestinationNode">MediaStreamAudioDestination</a></td></tr>
<tr><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/MediaStreamAudioSourceNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamAudioSourceNode" title="MediaStreamAudioSourceNode">MediaStreamAudioSource</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/MidiIn.svg" height="40" align="absmiddle"> <a href="README.md#notes-and-midi" title="MidiIn">MidiIn</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/MidiMonitor.svg" height="40" align="absmiddle"> <a href="README.md#notes-and-midi" title="MidiMonitor">MidiMonitor</a></td></tr>
<tr><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/MidiOut.svg" height="40" align="absmiddle"> <a href="README.md#notes-and-midi" title="MidiOut">MidiOut</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/OscillatorNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/OscillatorNode" title="OscillatorNode">Oscillator</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/Pad.svg" height="40" align="absmiddle"> <a href="README.md#notes-and-midi" title="Pad">Pad</a></td></tr>
<tr><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/PannerNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/PannerNode" title="PannerNode">Panner</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/Recorder.svg" height="40" align="absmiddle"> <a href="packages/runtime/README.md#recordercontext-from-options" title="Recorder">Recorder</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/ScriptProcessorNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/ScriptProcessorNode" title="ScriptProcessorNode">ScriptProcessor</a></td></tr>
<tr><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/Slider.svg" height="40" align="absmiddle"> <a href="FILE_FORMAT.md#variable-sliders" title="Slider">Slider</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/StereoPannerNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/StereoPannerNode" title="StereoPannerNode">StereoPanner</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/Tip.svg" height="40" align="absmiddle"> <a href="FILE_FORMAT.md#inline-tips" title="Tip">Tip</a></td></tr>
<tr><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/Transport.svg" height="40" align="absmiddle"> <a href="packages/runtime/README.md#createtransportctx-options-transport" title="Transport">Transport</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/Wam.svg" height="40" align="absmiddle"> <a href="WAM.md#wada-wada-specific" title="Wam">Wam</a></td><td bgcolor="#0f0f0f"><img src="apps/web/assets/icons/WaveShaperNode.svg" height="40" align="absmiddle"> <a href="https://developer.mozilla.org/en-US/docs/Web/API/WaveShaperNode" title="WaveShaperNode">WaveShaper</a></td></tr>
</table>
<!-- </node-icons> -->

## Offline recording

With `Run > Offline recording` on, Play renders the script instead of playing it. It is the same script: where it asks for `new AudioContext()` it gets an `OfflineAudioContext` that answers like one (`resume`, `close`, `state`, `baseLatency`), and its timers (`setTimeout`, `setInterval`, so also `Clock` and `play`) run on the time of the render, stepped in quanta of 128 frames. Nothing is heard and the 3D view does not animate; the REC sign counts the seconds of the render, and Stop ends it with no file.

- A take needs a length: `record(name, { seconds })` or `{ clock, cycles }`. A take that a click or `stop()` would end (`start(name)` with no length) is an error in a render. Its takes are saved as FLAC as in a live recording, each exact in frames; a take with no `at` begins one quantum (128 frames) after the time it was asked at, and one that asks for a time already past loses its head.
- The render ends when every take that was asked for is done and no `setTimeout` is waiting. An `setInterval` alone does not keep it going, so a script that starts its takes from an interval only is cut after its first ones: start them with `setTimeout`, or ask for them at the top level. The limit is 600 s.
- Refused, with the line and nothing rendered: `requestAnimationFrame`, `getUserMedia`, `requestMIDIAccess`, a media element's `play()`, and a second `AudioContext` (or one with options, or a subclass of it). Notes played by hand are not heard in a render, and a script with no take is "nothing to render".
- `performance.now`, `Date.now` and `Math.random` are not virtual: a script that uses them gives a different render each time. Its video is [Rendering a video](#rendering-a-video).

## Rendering a video

`Render` in the scenario panel, or `Run > Render video`, renders the patch to an MP4 without playing it: the page owns the clock. For each frame of the video it steps the sound of the patch (offline, as in [Offline recording](#offline-recording)) to the time of that frame, reads what the patch does, draws the 3D view once and gives the picture to the encoder at exactly `n / fps`. So the frames are evenly spaced whatever the machine does meanwhile, the Flow FX move by the time of the render, and two renders of one patch and one scenario give the same frames. The sound comes from the render itself (the output of the patch, not a microphone), and ends with the last frame. The picture is the shape and the frame rate of `Settings > Recording`; the sound ends with the fade of `Fade out`.

- How long: the scenario of the panel (`Run > Scenario`) is the timeline. `run`, then `wait`s, then `stop`: the video lasts as long as the waits between `run` and `stop`. With no scenario (or none with a `run` and a wait) it lasts `Settings > Recording > Render 15, 30, 60 or 120 s`, 30 s at first. `speed` changes nothing: a render has no wall clock.
- The view only: after `run` the patch does not change. `camera … over`, `select`, `theme`, `flow`, `hud`, `info`, `debug` and `fps` are rendered; an edit of the graph, `load example`, `record` and `screenshot` after `run` are refused before anything is made, with the line. Steps before `run` (adding the nodes, say) are done as in any scenario.
- The camera is the autopilot when it is on (`Run > Play autopilot`), or the scenario's own `camera` lines, or none.
- The REC sign says `REC render 0:12 / 0:30`. Stop ends the render and saves nothing. It takes as long as it takes: a render is not real time, and the tab should stay visible.
- What it cannot do is what Offline recording cannot: a script that needs `requestAnimationFrame`, a microphone or MIDI input is refused with its line. `performance.now`, `Date.now` and `Math.random` are not virtual. Recorders of the script make no takes in a video render.

## Hotkeys

The same list as Help > Hotkeys (<kbd>?</kbd>). Keys of the page work when no field has the focus. The code editor keeps its own keys, except for the ones marked. <kbd>Mod</kbd> is <kbd>Cmd</kbd> on a Mac, <kbd>Ctrl</kbd> elsewhere.

**Run**

| Key                                         | Does                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------ |
| <kbd>Space</kbd> / <kbd>Shift + Enter</kbd> | Play or stop (<kbd>Shift + Enter</kbd> also in the code, <kbd>Space</kbd> not) |
| <kbd>Mod + Enter</kbd>                      | Apply the typed code, or run again                                             |
| <kbd>A</kbd>                                | Autopilot, the camera films by itself                                          |
| <kbd>X</kbd>                                | Flow FX, signals run along the links                                           |
| <kbd>B</kbd>                                | Bypass the selected nodes                                                      |
| <kbd>M</kbd>                                | Mute the selected nodes                                                        |
| <kbd>S</kbd>                                | Solo the selected nodes                                                        |
| <kbd>R</kbd>                                | Scenario panel                                                                 |

**Mouse & Camera**

| Key                                                    | Does                                                      |
| ------------------------------------------------------ | --------------------------------------------------------- |
| <kbd>Right click</kbd> / <kbd>Alt</kbd>                | Menu of the hexagon, held down                            |
| <kbd>Arrows</kbd>, <kbd>Enter</kbd> / <kbd>Space</kbd> | In that menu: go to the cell in that direction, choose it |
| <kbd>Tab</kbd> / <kbd>Shift + Tab</kbd>                | Select the next or previous node, bring it into sight     |
| <kbd>Scroll</kbd>                                      | Zoom                                                      |
| <kbd>Shift + Scroll</kbd>                              | A floor up or down                                        |
| <kbd>Shift + Drag</kbd>                                | Turn and tilt the camera                                  |
| <kbd>Shift + Up</kbd> / <kbd>Shift + Down</kbd>        | Tilt the camera                                           |
| <kbd>Mod + Arrows</kbd>                                | Move the camera along the screen and the floor            |
| <kbd>Left</kbd> / <kbd>Right</kbd>                     | Turn the camera about what it looks at                    |
| <kbd>Up</kbd> / <kbd>Down</kbd>                        | Camera closer or further                                  |
| <kbd>Shift + Click</kbd>                               | Add to the selection                                      |
| <kbd>Mod + Shift + Click</kbd>                         | Select the group                                          |

**File**

| Key                         | Does                                    |
| --------------------------- | --------------------------------------- |
| <kbd>[</kbd> / <kbd>]</kbd> | Previous or next example, or local file |

**Edit**

| Key                                      | Does                                                                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| <kbd>Mod + Z</kbd>                       | Undo                                                                                                    |
| <kbd>Mod + C</kbd>                       | Copy the selected nodes as code                                                                         |
| <kbd>Mod + V</kbd>                       | Paste                                                                                                   |
| <kbd>Delete</kbd> / <kbd>Backspace</kbd> | Delete the selected node or cable                                                                       |
| <kbd>+</kbd> / <kbd>-</kbd>              | Move the selected nodes a floor up or down                                                              |
| <kbd>Esc</kbd>                           | Show or hide the editor (in the code, it first closes what is open there: suggestions, find, selection) |
| <kbd>Shift + Esc</kbd>                   | Go into the code                                                                                        |

**View**

| Key          | Does                                                 |
| ------------ | ---------------------------------------------------- |
| <kbd>F</kbd> | Fullscreen                                           |
| <kbd>T</kbd> | Next theme                                           |
| <kbd>C</kbd> | Collapse the composite nodes                         |
| <kbd>L</kbd> | Labels ([@label](./FILE_FORMAT.md#composite-labels)) |
| <kbd>G</kbd> | Grid                                                 |
| <kbd>D</kbd> | Debug, the technical boxes                           |
| <kbd>W</kbd> | Wireframe                                            |
| <kbd>O</kbd> | Balls                                                |

**Playing**

With a keyboard node selected, the letters play notes instead. The letter keys of the other groups and `[` `]` do nothing then, while <kbd>Space</kbd>, <kbd>Shift + Enter</kbd>, <kbd>Esc</kbd> and <kbd>Delete</kbd> still work.

| Key                                      | Does                                                        |
| ---------------------------------------- | ----------------------------------------------------------- |
| <kbd>A W S E D F T G Y H U J K O L</kbd> | Notes from C4: white keys on the home row, black ones above |
| <kbd>Z</kbd> / <kbd>X</kbd>              | Octave down or up                                           |
| <kbd>Shift</kbd> (held)                  | Hold the notes that are let go (<kbd>Caps Lock</kbd> too)   |

**Scenario recording**

| Key                  | Does                                 |
| -------------------- | ------------------------------------ |
| <kbd>E</kbd>         | Write the camera                     |
| <kbd>Shift + E</kbd> | Write the camera, as a flight of 3 s |
| <kbd>P</kbd>         | Write a screenshot                   |

**Help**

| Key          | Does                       |
| ------------ | -------------------------- |
| <kbd>?</kbd> | Show or hide these hotkeys |

## File format

A file is plain JavaScript that runs without wada-wada.

Three optional comment conventions add to it:

- `/// name` lines split it into several files,
- `@instrument` JSDoc marks functions that play a note,
- and `/* @wada */` blocks at the end keep where nodes sit in the views.

Import of JS libraries from CDN and [`@wada-wada/runtime`](./packages/runtime/) is supported in the web app.

See [FILE_FORMAT.md](./FILE_FORMAT.md).

### Try a file outside the app

The libraries are the npm packages [`@wada-wada/runtime`](./packages/runtime/README.md) and [`@wada-wada/plugins`](./packages/plugins/README.md), each one file that jsDelivr serves (`https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js`, and `plugins`; add `@0.1.0` after the name for a version), so a file with those imports (the [examples](./examples/) have them) runs in any page. The browser lets audio start only after a click or a key, so the file must not run on load.

- **In a CodePen or a similar page**: put the file in `script.js` and start it from a button, which imports it on the click:

  ```html
  <button id="play">Play</button>
  <script type="module">
    document.getElementById('play').onclick = async () => {
      import('./script.js')
    }
  </script>
  ```

- **In the browser console**: on a page without a Content Security Policy, such as `example.com`, paste the file with its imports written as dynamic ones:

  ```js
  const { createTransport, play } =
    await import('https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js')
  const { loadJig, preloadJig } =
    await import('https://cdn.jsdelivr.net/npm/@wada-wada/plugins/index.min.js')
  ```

  The page must be a secure context (https): `about:blank` has no `crypto.subtle`, which a Jig is checked with. A page with a strict policy (a new tab, GitHub and most big sites) refuses the import. The console counts as a user action, so the sound starts; if it does not, `await ctx.resume()`.

- **Worklets**: `audioWorklet.addModule` needs a module at a URL, which a single pasted file does not have. Outside the app, either keep the worklet in a separate file and give its URL (so the example becomes more than one file), or keep everything inline by turning the worklet function into a Blob URL:

  ```js
  const url = URL.createObjectURL(new Blob([`(${freeverbWorklet})()`], { type: 'text/javascript' }))
  await ctx.audioWorklet.addModule(url)
  URL.revokeObjectURL(url)
  ```

  Here `freeverbWorklet` is a function in the same file that calls `registerProcessor`. It must not use anything from the surrounding scope, because it runs in the worklet's own global scope.

## Live edit support

What happens to a patch that **plays** when you change it. ✅ is heard at once, with no restart.
❌ runs the patch again (or waits for your next Run), so sequences, envelopes and tails start over.

Live means an edit made in the graph, its panels and menus, with undo, by an [agent](#for-agents),
or typed in the editor. **Typed code is not applied as you type**: press <kbd>Ctrl/Cmd + Enter</kbd>
in the editor, and the same rules hold for it. Code that does not parse is left alone, and what plays
goes on. While typed code waits, edits in the graph wait too (moving nodes still works): apply it, or
run it.

| Change                                                     | Add / change | Undo |
| ---------------------------------------------------------- | :----------: | :--: |
| A parameter (gain, frequency, …)                           |      ✅      |  ✅  |
| A property (`type`, `oversample`, …), set at the top level |      ✅      |  ✅  |
| Connect a cable, also into a parameter                     |      ✅      |  ✅  |
| Disconnect a cable                                         |      ✅      |  ✅  |
| Add an audio node                                          |      ✅      |  ✅  |
| Delete an audio node                                       |      ✅      |  ✅  |
| Keyboard, Pad, MIDI in / out / monitor, Tip                |      ✅      |  ✅  |
| CompositeSource, CompositeFX                               |      ✅      |  ✅  |
| A parameter of a composite                                 |      ✅      |  ✅  |
| Add or delete an instrument                                |      ✅      |  ✅  |
| Add or delete a clip, or connect it to an instrument       |      ✅      |  ✅  |
| An option in a constructor (exceptions below)              |      ✅      |  ✅  |
| Code typed in the editor, applied with Ctrl/Cmd + Enter    |      ✅      |  —   |
| Layout, groups                                             |      ✅      |  ✅  |

With **Parameter editing off** (the pen in the corner), a value set in the graph is not written into the
code, so it needs no place there: any parameter that plays can be changed, also one that the code
computes, shares between nodes or sets in a loop. It is put on what plays and is gone with the next Run
(**Save parameters** writes those that the code can take). Of a node made several times, the last one
changes.

A clip whose line changes, as when it is connected or its pattern is typed over, is made anew: it
starts from its first cycle at the next boundary, and one that you had stopped stays stopped.

It can still run again for code that the app did not write itself:

- ❌ a statement was changed: a condition, a loop, a constructor option that calls something
- ❌ an option of the channels (`channelCount`, …), or one that only the constructor takes, is taken
  out of a constructor
- ❌ an option that only the constructor takes is added, or an option of a node of your own class
- ❌ a timer or another call that is not wiring was added anywhere but at the end
- ❌ a node of your own class is removed, and the class uses other names of the file or goes on by
  itself (timers, `on…` handlers, `await`, worklets, media streams)
- ❌ a removed value that another line sets or reads, a parameter whose value the constructor computes,
  an `on…` handler, or a property of a node of your own class
- ❌ a change of a file, of the code or `@param` tags of an instrument, or of an import other than of
  `@wada-wada/runtime`
- ❌ a property that is set inside a function

In the options of a constructor, a changed value, an added option and a removed one are live.
A changed value of one that only the constructor takes, such as `maxDelayTime`, is heard after the
next Run.

A **number** inside a function is read at its next call. A number at the top level that is read only
once, and is not a parameter, is heard after the next Run, and the app says so.

The [scenarios](./apps/web/tests/scenarios/) check this: `expect restart 0` fails when a step runs
the patch again.

## For agents

An AI agent that can run JavaScript in the page can build and check patches through `window.wada`: it reads the graph as data, changes it with batched steps, runs the patch silently, and gets numbers (peak, level, clipping, stereo width, bands) in place of hearing. The user switches it on in the menu. See [`AGENT_API.md`](./AGENT_API.md); the page also serves [`llms.txt`](./apps/web/public/llms.txt).

## How it works

The graph is not declared anywhere. It is found by running the code, and then tied back to the source text.

```mermaid
%%{init: {"themeVariables": {"fontSize": "15px"}}}%%
flowchart TD
  subgraph parse["1 · Parse (trace)"]
    direction TB
    src["JS file<br/>source text"] -->|acorn| ast["AST"]
    ast -->|"wrap new, calls, assignments<br/>and numbers in functions"| code["instrumented code<br/>__w.enter / __w.exit / __w.n"]
    ast -.-> sites[("site table<br/>id → file, line, kind")]
  end

  subgraph run["2 · Run (sandbox iframe)"]
    direction TB
    patch["Web Audio patched<br/>nodes, connect, AudioParam"] --> exec(["user code runs"])
  end

  subgraph model["3 · Model (graph)"]
    direction TB
    report["report<br/>nodes, edges, param calls<br/>as site ids"] --> result["graph<br/>nodes and edges<br/>with source links"]
  end

  code --> exec
  exec -->|MessageChannel| report
  sites --> result
  result -->|"3D view"| ui(["web app"])
  ui -->|"edit: connect, delete, number"| src

  class sites,report,result store
  class exec,ui action
```

Read it from top to bottom. The only thing that is saved is the source text, and the graph is always rebuilt from it by running it.

1. **Parse.** [`trace`](./packages/trace/) parses the JS file with [acorn](https://github.com/acornjs/acorn) and walks the AST. Every `new`, call and property assignment is wrapped as `__w.exit(__w.enter(site), expr)`, so a global stack always says which source place is running. Numbers inside functions become `__w.n(id, 0.5)`, so they can be replaced while the code plays. Nothing is added on new lines, so line numbers and error positions stay. Expressions with `await` or `yield` are left unwrapped.
2. **Run in a sandbox.** [`sandbox`](./packages/sandbox/) loads the instrumented code in an `<iframe sandbox="allow-scripts">`, which has no origin of its own, with a Content Security Policy (see [imports](./FILE_FORMAT.md#imports)). Only while an output device other than the default is chosen, the iframe also gets `allow-same-origin`, because a browser lets only a page with a real origin use a device: see [the output device](./FILE_FORMAT.md#the-output-device). Before the code runs, the Web Audio API in the iframe is patched, and everything is reported back through a `MessageChannel`.
3. **Observe.** The patched API records which node each source place made, and which connections and parameter calls happened. [`graph`](./packages/graph/) turns that report plus the site table into a graph, where each node knows its lines in the source, and the other way round.

### What counts as a node

There is no list of node types. It is discovered from the browser:

- every global whose prototype is an `AudioNode` is wrapped, so `new GainNode(…)`, nodes made inside libraries, and any class a new Chrome adds are all seen;
- every `create…` method of an audio context is wrapped, and a result that is an `AudioNode` is registered;
- `connect` and `disconnect` are patched, including connections into an `AudioParam`.

To see what your browser gives, paste this in its console:

```js
Object.getOwnPropertyNames(window)
  .map((name) => [name, Object.getOwnPropertyDescriptor(window, name).value])
  .filter(([, C]) => typeof C === 'function' && C.prototype instanceof AudioNode)
  .map(([name]) => name)
```

<details>
<summary>The 22 classes of one Chrome</summary>

`AnalyserNode`, `AudioBufferSourceNode`, `AudioDestinationNode`, `AudioScheduledSourceNode`, `AudioWorkletNode`, `BiquadFilterNode`, `ChannelMergerNode`, `ChannelSplitterNode`, `ConstantSourceNode`, `ConvolverNode`, `DelayNode`, `DynamicsCompressorNode`, `GainNode`, `IIRFilterNode`, `MediaElementAudioSourceNode`, `MediaStreamAudioDestinationNode`, `MediaStreamAudioSourceNode`, `OscillatorNode`, `PannerNode`, `ScriptProcessorNode`, `StereoPannerNode`, `WaveShaperNode`.

</details>

A node of the graph is **one source place and node type**, not one instance. A node made 50 times by a timer or a library is one node with a count. Setup code that makes several nodes on one line, such as a filter bank, gets a node each (up to 16). So does a function that setup code calls from several places, such as an LFO made inside each effect: one node for each call, named by the caller (`chorus/lfo/osc`, `tremolo/lfo/osc`). A function that a timer or a note calls too is one thing, whoever called it first: the voices of it share one node. Tracing also has a guess of its own, which only marks the places that probably make a node (`new …Node()`, `.create[A-Z]…()`), to know when the warm-up has seen all of them.

### Parameters and properties

- **Parameters** are the properties of a node that are an `AudioParam`, plus the `parameters` of a worklet node. Their use is recorded by patching `AudioParam.prototype`: `value =` and each automation call (`setValueAtTime`, `linearRampToValueAtTime`, …) with their source places. Connections into a parameter show as modulation.
- **Where a value comes from in the source** is worked out in `graph`, again with acorn and [eslint-scope](https://github.com/eslint/js/tree/main/packages/eslint-scope): a number literal, or a `const` it can follow, and which lines it affects. Without such a number there is no editable value, and the reason is shown.
- **Properties** (`type`, `curve`, `fftSize`, …) are the setters of each node class, also patched, to record where they were set. Values the browser rejects are reported instead of applied.

### Warm-up run

Opening a file runs it once in a silent sandbox, to show its graph without sound: the audio context stays suspended, but its clock still counts. After the top level has run, each `@instrument` is called once, because nothing triggers a keyboard-played voice. Then the sandbox is asked again until every node-making and connecting place in the code has been seen, or until nothing new has come for 2.5 s or 10 s have passed (libraries and code that never runs have no such list to complete). Pressing play runs the code again in a new, audible sandbox (the warm-up one is disposed once the graph is found). The graph of that run is shown over the warm-up graph, matched by node id: the order stays, so the 3D layout does not jump, and nodes the run has not made yet stay, with no counts.

### What can change while it plays

```mermaid
%%{init: {"themeVariables": {"fontSize": "15px"}}}%%
flowchart TD
  change(["something changes"]) --> kind{"what?"}
  kind -->|"parameter or property<br/>in the graph"| live1["set on the newest instance<br/>(30 ms ramp)"]
  kind -->|"number inside a function"| live2["__w.n returns the new value<br/>at the next call"]
  kind -->|"layout, groups, keyboards"| meta["write the @wada block"]
  kind -->|"number at top level,<br/>or read only once"| src1["write the source"]
  kind -->|"connect, disconnect,<br/>add, delete"| live3["write the source, and<br/>apply the difference"]
  kind -->|"other code"| src2["write the source"]

  live1 --> now(["heard now"])
  live2 --> now
  live3 --> now
  meta --> nothing(["no new run needed"])
  src1 --> restart(["heard after restart"])
  src2 --> rerun(["run again, new graph"])

  class now,nothing good
  class restart,rerun slow
```

What is applied live and what runs again is listed in [Live edit support](#live-edit-support).

Only the newest instance of a node is changed, because an instance made for a note is gone in a moment.

## Development

Needs [Vite+](https://viteplus.dev/guide/) (`vp`).

```sh
vp install
vp run dev     # start the web app
vp run ready   # format, lint, type check, test and build
vp run test:all   # all tests, about a minute
vp run @wada-wada/graph#test   # one package
```

### On an iPad or another device

`vp run dev:lan` serves the app over HTTPS to the local network and prints the address. It makes its
certificates in `.cert/` (macOS, `openssl`). Each device has to trust `.cert/ca.crt` once. On an iPad:

1. AirDrop `.cert/ca.crt` to it.
2. Settings > General > VPN & Device Management: install the profile.
3. Settings > General > About > Certificate Trust Settings: switch it on.

Keep `.cert/ca.key` to yourself, and remove the profile from the device when you no longer need it.

The tests of `packages/sandbox` and `apps/web` need Chrome. Set `CHROME` if it is not in the default macOS place. The examples are in `examples/`, with a README on their licenses that is part of the build. `examples/test/` holds the fixtures of the tests, and `examples/dev/` the developer's own, uncommitted documents; neither is in the production build.

## Components

`apps` holds the UI, `packages` holds libraries without UI.

- [`packages/graph`](./packages/graph/): graph model
- [`packages/trace`](./packages/trace/): source instrumentation
- [`packages/sandbox`](./packages/sandbox/): `<iframe>` execution of user code
- [`packages/runtime`](./packages/runtime/): library for user code
- [`packages/transport`](./packages/transport/): the transport (tempo, signature, loop, position) that patterns and plugins follow
- [`packages/plugins`](./packages/plugins/): library for user code that loads Jigs and Web Audio Modules
- [`packages/plugins-gui`](./packages/plugins-gui/): the windows and controls of those plugins
- [`packages/ppmd`](./packages/ppmd/): PPMd compression, for the links
- [`packages/layout-ga`](./packages/layout-ga/): genetic algorithm that lays the graph out on a hex grid
- [`packages/mini-midi`](./packages/mini-midi/): MIDI files to short mini-notation clips
- [`packages/scenario`](./packages/scenario/): `.wada` line scripts that drive the agent API
- [`apps/ui-3d`](./apps/ui-3d): 3D view
- [`apps/web`](./apps/web): Svelte app shell

## Acknowledgement

- libraries
  - [PixiJS](https://pixijs.com/)
  - [liminal-hq/undertone](https://github.com/liminal-hq/undertone)
  - [@tonaljs/chord-detect](https://github.com/tonaljs/tonal/tree/main/packages/chord-detect)
  - [@tonaljs/midi](https://github.com/tonaljs/tonal/tree/main/packages/midi)
  - [midi-file](https://github.com/carter-thaxton/midi-file)
  - [acorn](https://github.com/acornjs/acorn)
  - [loudness-worklet](https://github.com/lcweden/loudness-worklet)
  - [monaco-editor](https://github.com/microsoft/monaco-editor)
  - [mediabunny](https://github.com/Vanilagy/mediabunny)
- [Alex Griss](https://bsky.app/profile/alexgriss.tech) inspirational tools and articles
  - [webaudio.studio](https://webaudio.studio/)
  - [webaudio.tools](https://webaudio.tools/)
  - article [The Architecture of Browser Sandboxes: A Deep Dive into JavaScript Code Isolation](https://alexgriss.tech/en/blog/javascript-sandboxes/)
  - article [Project: Web Audio Studio — an interactive audiograph inspector based on the Web Audio API](https://vas3k-club.translate.goog/project/31055/?_x_tr_sl=auto&_x_tr_tl=en&_x_tr_hl=en&_x_tr_pto=wapp) (Google Translate link, original [here](https://vas3k.club/project/31055/))
