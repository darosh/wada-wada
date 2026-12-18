# @wada-wada/ui-3d

The 3D instrument view of the graph, built with PixiJS 3D (`@pixi/3d`, a beta, so all use of PixiJS stays in this package). It displays what it is given and reports clicks; it never changes code.

## Usage

```ts
import { createView } from '@wada-wada/ui-3d'

// rejects without WebGL
const view = await createView(element, {
  onselect: (id, add) => {}, // a node or link was clicked (`add` with Shift, its whole group with Ctrl + Shift), `undefined` for the background
  // and optionally `onmove`, `onpreview`, `onedit`, `onprop`, `onplay` and `onrelease`, see below
})
view.update({ graph, selected, playing, errors, document, wireframe, grid, title }) // whenever any of it changes
view.locate(id) // where a node or link is on screen
view.destroy()
```

The canvas follows the size of `element` when the window is resized. `document` is a number that changes when another document is loaded: the camera then looks at all of it again.

## What is drawn

Nodes sit in a flat honeycomb, with the corners of its cells up and down. Each group of linked nodes is arranged in rings around its destination, the ring being the number of links to it. A node is a bevelled puck with a short name or the sign of its type (`src/nodes/icons.ts`: output, instrument, clip, buffer source), and it always faces the camera, as does a wide node, which is a pill and turns as one. What a node shows in place of its name (the curve of a filter, the keys of a keyboard) is flat shapes, not a picture, so wireframe draws it too. Around it are its connection points, flat shapes with depth that touch its rim: a ring for each input, a triangle pointing into the node for each modulated parameter, and a column for each output; cables end inside them. These stay at their place in the plane and only turn with the puck, or with `facingPorts` move around the disc to face the other end as seen. A ball around each node is drawn only when asked for (`balls`). A selected node has a dashed line around it, as big as its ball and one pixel wide, whose dashes travel; one under the pointer has it standing still. The ball's volume is what is clicked and dragged either way. Links are flat ribbons that face the camera, all of one colour: audio is a full line, modulation dashed and events dotted. A link that would cross a ball, or whose port faces well away from the other end, goes around: it runs along the circles that touch the sides of the cells, with a small bend into each port.

A pad is one cell with a square on it. While `playing`, pressing the square reports `onplay` with the note of the pad (its `pitch`, which dragging its name or the square changes while stopped), and letting go `onrelease`. A keyboard is wide: it takes two cells side by side, with the keys of its `pitch` (lowest note, middle C) up `range` semitones (12, C to C), narrower the more there are, across them, the two values on its names while it is selected, a ball for each cell, one outline around its pill when selected, and its connection points on the cell of their side. Its saved cell is the left one. While `playing`, pressing a key reports `onplay` with its MIDI note (from its `pitch`), and letting go `onrelease`; sliding goes from key to key. The ends of the pill move it, and stopped the keys do too. A keyboard and a pad also take notes from other nodes: `View.heard(node, notes)` puts a dot at the foot of each key that has one of the notes, on any octave, and on a pad when the note is its own, in a colour that shows on a white key, a black key and a held key. Their third name, `thru on` or `thru off`, is a click that reports `onprop(node, 'thru', boolean)`.

A gain shows its level as a bar on a scale that fits it, with a line where nothing changes; drag its middle up or down. An oscillator shows its wave, with more cycles the higher it is, drifting while playing; drag its middle or the lower arc for the frequency (by octaves), the outer arc of a selected one for detune, and click the top for the next type. Such a node is moved by its rim. What a type shows and edits is in `src/nodes/`, and sizes are in `src/config.ts`.

A biquad filter shows its response in place of its name, with arcs around it for Q and the type, and on a selected one another for detune. Drag the picture across for the frequency and up for the gain, drag an arc for Q or detune, click the types for the next one; `onpreview` reports the values on the way, `onedit` the chosen one and `onprop` the type. What cannot be edited (`locked`), or what the type of filter does not use (Q of a shelf, gain of all but peaking and shelves), is drawn in greyer colours. The curve is sampled where it bends, with a sample right at the frequency in use (detune included), so a narrow spike is never missed. A selected filter has frequency, gain, type, Q and detune named around it, each in a place of its own that depends on the node alone, those that cannot be changed in greyer colours.

The output names its sample rate, buffer size, latency and channels, which cannot be changed, and its output device: click the `device` name, or the lower part of the sign, to choose another. A buffer source with a buffer shows its peaks and length, and has nothing to change. An analyser shows what it hears as a wave or a spectrum: click the marks on top, or drag `wave` or `spectrum` in the names, to switch, and drag the names of its properties to change them. An oscillator with a periodic wave draws one cycle of it.

The cursor is the view's own and says what a press does: pan, rotate, move a node, drag across or up and down, or step to the next type. Over what cannot be changed it is a struck circle. What is under the pointer lights up. The names around a selected node are controls too: drag one up or down to change its value.

Drag the background to pan, wheel to zoom. The panel at the right edge turns the camera: its upper half tilts it from straight above (0) to along the floors (90), in steps of `TILT.step`, and its lower half chooses the floor that the camera is on, each a circle (those with nodes filled), with one more empty floor each way. Floors are levels of the honeycomb `FLOORS.gap` apart; a node lies on its floor, and faces the camera only while it is the only one selected. A node dragged past the cells that its floor has, when the camera is tilted, is on the floor that has cells there as seen from the camera, and the camera goes to that floor without changing the picture. How long each movement takes and how it eases is in `MOTION`. Floors are kept by the view only: `onmove` still reports cells. Drag a node to move it in the plane of the screen: it drops into the highlighted free cell. Moved nodes stay put until another `document` comes. A drop is reported (`onmove`, with the cell of every node), and places given back (`cells`) are kept to.

## Added in the second round

A selected node, and the one under the pointer, write their name and type along the lower right edge of their cell, cut off at its end (`names` and `types` of the state turn each off). The camera is orthographic (`CAMERA.orthographic`), and the grid is one cell wide around the nodes. `labels` of the state, with `classLabels` (class name to text), shows that text on a node in place of the rotating sign of a composite; one too wide for the disc gets smaller letters (`LABEL.minFont`) and then an ellipsis. A wide node has one capsule in place of a ball for each cell. The frame rate is in the bottom left corner, and goes with `hud: false`. `resetView()` frames the graph again.

More types have a picture: a worklet is a gear with its parameters named around it, a delay an hourglass that fills as far as the delay is of its scale (drag it up or down), a wave shaper draws its curve on light axes and names its oversampling, a buffer source also names its playback rate, detune and loop. A clip is a play sign that is dim while the code does not run, a stop sign while the clip is stopped and the code runs, and a play sign that blinks in the beat of its clock (`CLIP.beats` to a cycle) while it plays; clicking it while the code runs reports `onclip`. A line before the triangle means that it starts by itself: the `autostart` option of its `play()`, which is on unless it is `false`. It is a value of the clip, `autoplay on` or `off`, that a click turns, and which `onprop` reports as `autostart`.
