# Web Audio Modules

The example is `examples/external-wam.js` (Examples menu): a synth and a tremolo written as modules on the SDK, with parameters, presets, saved state, an LFO on a parameter (`wamParam`), and a keyboard that plays the synth through an `@instrument`.

## WAM host requirements

A copy of the [Host Requirements](https://github.com/webaudiomodules/wam-examples/wiki/Host-Requirements)
page of the wam-examples wiki, as a checklist. `[x]` is what wada-wada supports, with a note of how.

### Partially Supported / Work in progress

- [x] Can load plugin from URL (`import(url)` in the script, the host is confirmed by the security policy)
- [x] Can instantiate audio processing node for plugin (`createInstance`, in the graph as a sun)
- [x] Can instantiate GUI for plugin (a click on the node opens it in a window, over the frame of the sandbox)
- [ ] Can get plugin's metadata set programmatically with the API method getMetadata for example. See [metadata plugin tester](https://wasabi.i3s.unice.fr/WebAudioPluginBank/testers/SDKshow.html) and also this [plugin API tester](https://wasabi.i3s.unice.fr/WebAudioPluginBank/testers/test2.html) tested for mandatory methods in the API (most of them inherited from SDK)
  - [x] Can iterate list of parameters in plugin (`getParameterInfo`, polled values in the graph)
  - [x] Can get type of parameter (discrete, continuous, etc.), see for example [Juce param class hierarchy](https://docs.juce.com/master/classAudioProcessorParameter.html) (`float`, `int`, `boolean` and `choice` come with their choices and units: a choice shows by its name in the view, and is set by whole numbers)
  - [ ] Can set value with sample-rate accuracy (a value is set at once, with no time)
  - [ ] Can set the value of any param in standard way or normalized way (with values in range 0-1) (the standard way is there, `setParameterValues` with `normalized: false`; not the normalized one)
  - [ ] Can get the number of inputs and outputs
- [x] Can ask a list of banks / patches (a preset is a parameter like the others: a `choice` whose choices are the list, so it is read, shown by name and set as any parameter)
- [x] Can set a patch (a preset, similar to a predefined state cf below) (set the `preset` parameter; setting several at once is up to the module: the preset first, then the others over it, and `edited` when the values are none of them, as `examples/external-wam.js` does)
- [x] Can save/restore the state of a plugin (i.e when saving a host project). State = all parameter current values. (`getState` is written in the code as `await wam.audioNode.setState(…)` after the module is made; the Save button is in the window of the module, which has no GUI as well. It is not the third argument of `createInstance`: the SDK's `initialize(state)` does not hand it to the module, so a module restores it only if it does that itself)

### Not planned

- Can read description of plugin prior to instantiation (descriptor.json at the root of URL). It
  would matter for a catalogue, to add modules from a list; as it is, a module is loaded by the code
  that names it, and its description is in its code (`getDescriptor`, `descriptor`: name, vendor,
  version, description, keywords), which is read when the module is made.
  - [ ] Version (mandatory)
  - [ ] Plugin URL for documentation (optional)
  - [ ] thumbnail
  - [ ] name of the main class (optional) or can be inferred from Vendor name and Plugin name if not present
  - [ ] Vendor name (mandatory)
  - [ ] Plugin name (mandatory)
  - [ ] name (optional) of the main JS file (or bundle), defaults to main.js
  - [ ] Description (optional)

## wada-wada specific

- A module that follows a transport is told it with `followWam(module.audioNode, transport)` of `@wada-wada/plugins`: `wam-transport` events at play, stop, a jump and a change of tempo or signature, and as each bar begins. It gives back what ends it. See `examples/test/external-wam-transport.js`, a module of its own that clicks on the beats. The Piano Roll and the sequencers of Burns Audio read these events too, but are built with `eval`, which the sandbox does not allow (its content security policy has no `unsafe-eval`).
- A parameter of a module can be modulated by a node (`wamParam` of `@wada-wada/plugins`: an `AudioParam` that is read a hundred times a second and told to the module, held to its range; in the graph the cable goes to the parameter). Drawing a cable onto a parameter of a module in the editor writes that line (and the import); a parameter takes one such cable.
- A module is told by its own functions, not by a class (`WamNode` or not), and its parameters can be edited in the code and in the view.
