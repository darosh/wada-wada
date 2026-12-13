# TODO

- [ ] edited script persistence
- [ ] gh pages deploy script
- [ ] add both types analyzer nodes to play-sample
- [x] add pad instruments
- [ ] keyboard range and pitch
- [ ] pad and keybourd rounded corners

## Missing visuals

Types of node the browser has (see the list in the README) that show only a label and a name, with nothing to edit on the front. Add to `apps/ui-3d/src/nodes/` and `kinds`.

- [ ] `ConvolverNode`: impulse response shape, `normalize`
- [ ] `PannerNode`: position or a top-down view of the source, `panningModel`, `distanceModel`
- [ ] `IIRFilterNode`: a response curve like `BiquadFilterNode` has, from its coefficients
- [ ] `ChannelSplitterNode`: one output per channel, a layout for several outputs
- [ ] `ChannelMergerNode`: one input per channel, a layout for several inputs
- [ ] `ScriptProcessorNode`: deprecated, at least a sign for "runs code on the main thread"
- [ ] `MediaElementAudioSourceNode`, `MediaStreamAudioSourceNode`, `MediaStreamAudioDestinationNode`: a sign for each (element, stream in, stream out)
- [ ] icons: only the destination, worklet and buffer source have one
- [ ] the add menu has no `AudioBufferSourceNode` (needs a buffer), `AudioWorkletNode` (needs a registered name), `MediaElementAudioSourceNode` and `MediaStreamAudioSourceNode` (need an element or a stream), `ScriptProcessorNode` and `MediaStreamAudioDestinationNode`

## Later

- [ ] instrument could select code in the comment
- [x] "keys2": {"instruments":["playGate"]} play-tone does not work: a keyboard only played instruments with a pitch
