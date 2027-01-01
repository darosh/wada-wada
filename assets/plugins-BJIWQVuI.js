var e=`// packages/plugins/src/wam.ts
/**
* An \`AudioParam\` that sets a parameter of a module: \`lfo.connect(wamParam(node, 'speed'))\`.
*
* As with any \`AudioParam\`, what comes in is added to the value of the param itself, and that is
* the value that the module's parameter had when this was made; set \`.value\` to say another. The
* sum is held to the range of the parameter, and made a whole number if the parameter is one
* (\`int\`, \`boolean\`, \`choice\`).
*
* It is at the pace of \`rate\`, not of the audio: for a slow movement such as a tremolo or a sweep,
* and not for a signal that makes a sound.
*/
function wamParam(node, id, options = {}) {
	const { context } = node;
	const source = new ConstantSourceNode(context, { offset: 0 });
	const meter = new AnalyserNode(context, { fftSize: 32 });
	source.connect(meter);
	source.start();
	globalThis.__w?.wamParam?.(source, meter, node, id);
	const samples = new Float32Array(meter.fftSize);
	let told;
	Promise.all([node.getParameterInfo(), node.getParameterValues(false, id)]).then(([infos, values]) => {
		const info = infos[id];
		if (!info) throw new Error(\`the module has no parameter "\${id}"\`);
		if (source.offset.value === 0) source.offset.value = values[id]?.value ?? 0;
		told = source.offset.value;
		const timer = setInterval(() => {
			if (context.state === "closed") return clearInterval(timer);
			tell(info);
		}, 1e3 / (options.rate ?? 100));
	});
	function tell(info) {
		meter.getFloatTimeDomainData(samples);
		let value = samples.at(-1);
		value = Math.min(info.maxValue, Math.max(info.minValue, value));
		if (info.type && info.type !== "float") value = Math.round(value);
		if (value === told || !Number.isFinite(value)) return;
		told = value;
		node.setParameterValues({ [id]: {
			id,
			value,
			normalized: false
		} });
	}
	return source.offset;
}
/**
* Fetches the code of several Web Audio Modules at once, and gives back what each exports first (the class that makes it), in the order
* of the URLs: \`const [Reverb, Delay] = await preloadWam([urlA, urlB])\`. A browser takes \`import()\` one after the other when a script
* awaits each in turn, and these go together; what is fetched is kept, so a later \`import()\` of the same URL is not a second fetch.
*/
async function preloadWam(urls) {
	return (await Promise.all(urls.map((url) => import(
		/* @vite-ignore */
		url
)))).map((module) => module.default ?? module);
}
/** What a module is told of a transport (\`wam-transport\` of the WAM spec): the bar, when it began, the tempo and the signature. */
function wamTransport(transport, at, time, beat) {
	const { bpm, signature, playing } = transport;
	const bar = Math.max(0, Math.floor(beat / transport.barBeats + 1e-9));
	return {
		type: "wam-transport",
		time: at,
		data: {
			currentBar: bar,
			currentBarStarted: time - (beat - bar * transport.barBeats) * 60 / bpm,
			tempo: bpm,
			timeSigNumerator: signature.beatsPerBar,
			timeSigDenominator: signature.beatUnit,
			playing
		}
	};
}
/**
* A module that follows a transport, as a plugin of Jig does with \`{ transport }\`: it is told (\`wam-transport\`) when the transport
* plays, stops, jumps or changes its tempo or signature, and as each bar begins. Gives back what ends it.
*/
function followWam(node, transport) {
	let latest = 0;
	const tell = (time, beat) => {
		const at = Math.max(time, latest);
		latest = at;
		try {
			node.scheduleEvents(wamTransport(transport, at, time, beat));
		} catch {}
	};
	const stops = [transport.subscribe((state) => {
		const now = node.context.currentTime;
		const time = state.playing ? Math.max(now, state.time) : now;
		tell(time, state.playing ? state.beat : transport.beatAt(now));
	}), transport.on("bar", (event) => tell(event.time, event.beat))];
	return () => {
		for (const stop of stops) stop();
	};
}
// packages/plugins/src/jig-profile.ts
var NS = {
	jig: "http://purl.org/stuff/jigdaw/",
	trn: "http://purl.org/stuff/transmissions/",
	lv2: "http://lv2plug.in/ns/lv2core#",
	units: "http://lv2plug.in/ns/extensions/units#",
	rdfs: "http://www.w3.org/2000/01/rdf-schema#",
	rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
	doap: "http://usefulinc.com/ns/doap#",
	pu: "http://purl.org/stuff/plugin-universe/"
};
var RDF_TYPE = \`\${NS.rdf}type\`;
var TOKEN = new RegExp([
	String.raw\`(#[^\\n]*)\`,
	String.raw\`<([^>]*)>\`,
	String.raw\`"((?:[^"\\\\]|\\\\.)*)"\`,
	String.raw\`([+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?)(?![\\w:])\`,
	String.raw\`((?:[A-Za-z_][\\w-]*)?:(?:[\\w%-]|\\.(?=[\\w%-]))*)\`,
	String.raw\`(\\^\\^)\`,
	String.raw\`(@[A-Za-z][\\w-]*)\`,
	String.raw\`([;,.\\[\\]()])\`,
	String.raw\`([A-Za-z_]\\w*)\`
].join("|"), "y");
/** The statements of a document, as the objects of each predicate of each subject. */
function readTurtle(text, retrieved) {
	const tokens = [];
	TOKEN.lastIndex = 0;
	for (;;) {
		const skip = /\\s*/y;
		skip.lastIndex = TOKEN.lastIndex;
		skip.exec(text);
		TOKEN.lastIndex = skip.lastIndex;
		if (TOKEN.lastIndex >= text.length) break;
		const at = TOKEN.lastIndex;
		const m = TOKEN.exec(text);
		if (!m) throw new Error(\`the profile is not Turtle that is read here, near "\${text.slice(at, at + 30)}"\`);
		if (m[1] !== void 0) continue;
		if (m[2] !== void 0) tokens.push({
			kind: "iri",
			value: m[2]
		});
		else if (m[3] !== void 0) tokens.push({
			kind: "string",
			value: m[3].replace(/\\\\(.)/g, (_, c) => c === "n" ? "\\n" : c === "t" ? "	" : c)
		});
		else if (m[4] !== void 0) tokens.push({
			kind: "number",
			value: m[4]
		});
		else if (m[5] !== void 0) tokens.push({
			kind: "name",
			value: m[5]
		});
		else if (m[6] !== void 0) tokens.push({
			kind: "datatype",
			value: m[6]
		});
		else if (m[7] !== void 0) tokens.push({
			kind: "directive",
			value: m[7]
		});
		else if (m[8] !== void 0) {
			if ("[]()".includes(m[8])) throw new Error("the profile has a blank node or a list, which is not read here");
			tokens.push({
				kind: "punct",
				value: m[8]
			});
		} else tokens.push({
			kind: "word",
			value: m[9]
		});
	}
	const prefixes = /* @__PURE__ */ new Map();
	let base = retrieved;
	const triples = /* @__PURE__ */ new Map();
	const iriOf = (token) => {
		if (token?.kind === "iri") return new URL(token.value, base).href;
		if (token?.kind === "name") {
			const i = token.value.indexOf(":");
			const prefix = prefixes.get(token.value.slice(0, i));
			if (prefix === void 0) throw new Error(\`the prefix of \${token.value} is not declared\`);
			return prefix + token.value.slice(i + 1);
		}
		if (token?.kind === "word" && token.value === "a") return RDF_TYPE;
		throw new Error(\`"\${token?.value ?? "the end"}" is no name\`);
	};
	let i = 0;
	const next = () => tokens[i++];
	const peek = () => tokens[i];
	while (i < tokens.length) {
		const first = next();
		if (first.kind === "directive") {
			if (first.value === "@prefix") {
				const name = next().value;
				prefixes.set(name.slice(0, -1), new URL(next().value, base).href);
			} else if (first.value === "@base") base = new URL(next().value, base).href;
			else throw new Error(\`the directive \${first.value} is not known\`);
			if (next()?.value !== ".") throw new Error("a directive does not end with a .");
			continue;
		}
		const subject = iriOf(first);
		const predicates = triples.get(subject) ?? /* @__PURE__ */ new Map();
		triples.set(subject, predicates);
		for (;;) {
			const predicate = iriOf(next());
			for (;;) {
				const object = next();
				if (!object) throw new Error("the profile ends in the middle of a statement");
				let term;
				if (object.kind === "string") {
					term = object.value;
					if (peek()?.kind === "datatype") {
						next();
						next();
					} else if (peek()?.kind === "directive") next();
				} else if (object.kind === "number") term = Number(object.value);
				else if (object.kind === "word" && (object.value === "true" || object.value === "false")) term = object.value === "true";
				else term = { iri: iriOf(object) };
				predicates.set(predicate, [...predicates.get(predicate) ?? [], term]);
				if (peek()?.value === ",") {
					next();
					continue;
				}
				break;
			}
			const end = next();
			if (end?.value === ";") {
				if (peek()?.value === ".") {
					next();
					break;
				}
				continue;
			}
			if (end?.value === ".") break;
			throw new Error(\`expected ; or . and found "\${end?.value}"\`);
		}
	}
	return {
		triples,
		base
	};
}
var UNITS = {
	hz: "Hz",
	khz: "kHz",
	ms: "ms",
	s: "s",
	db: "dB",
	pc: "%",
	semitone: "semitones",
	bpm: "bpm",
	cent: "cents"
};
/** What the profile of a plugin says, read from the Turtle that was fetched from \`retrieved\`. */
function readProfile(text, retrieved) {
	const { triples, base } = readTurtle(text, retrieved);
	const get = (s, p) => triples.get(s)?.get(p) ?? [];
	const str = (s, p) => get(s, p).find((t) => typeof t === "string");
	const num = (s, p, otherwise) => get(s, p).find((t) => typeof t === "number") ?? otherwise;
	const iris = (s, p) => get(s, p).flatMap((t) => typeof t === "object" ? [t.iri] : []);
	const J = (name) => NS.jig + name;
	if (!iris(base, RDF_TYPE).includes(J("WebPlugin"))) throw new Error("the document is no Jig profile: its base is no jig:WebPlugin");
	const resource = (iri, what) => {
		const location = iri ? iris(iri, J("location"))[0] : void 0;
		const integrity = iri ? str(iri, J("integrity")) : void 0;
		if (!location || !integrity) throw new Error(\`the \${what} has no jig:location or no jig:integrity\`);
		return {
			location,
			integrity
		};
	};
	const processorIri = iris(base, J("processor"))[0];
	const moduleIri = iris(base, J("module"))[0];
	const registeredName = processorIri ? str(processorIri, J("registeredName")) : void 0;
	if (!processorIri || !registeredName) throw new Error("the profile has no processor with a jig:registeredName");
	const ports = iris(base, \`\${NS.lv2}port\`).map((iri) => {
		const symbol = str(iri, \`\${NS.lv2}symbol\`);
		if (!symbol) throw new Error(\`the port \${iri} has no lv2:symbol\`);
		const min = num(iri, \`\${NS.lv2}minimum\`, 0);
		const max = num(iri, \`\${NS.lv2}maximum\`, 1);
		const properties = new Set(iris(iri, \`\${NS.lv2}portProperty\`).map((p) => p.split(/[#/]/).pop()));
		const points = iris(iri, \`\${NS.lv2}scalePoint\`).map((p) => ({
			label: str(p, \`\${NS.rdfs}label\`),
			value: num(p, \`\${NS.rdf}value\`, NaN)
		})).toSorted((a, b) => a.value - b.value);
		const named = points.length > 1 && points.every((p, k) => p.label !== void 0 && p.value === min + k);
		const unitIri = iris(iri, \`\${NS.units}unit\`)[0];
		const unit = unitIri?.split(/[#/]/).pop();
		const comment = str(iri, \`\${NS.rdfs}comment\`);
		return {
			symbol,
			name: str(iri, \`\${NS.lv2}name\`) ?? symbol,
			default: num(iri, \`\${NS.lv2}default\`, min),
			min,
			max,
			index: num(iri, J("paramIndex"), 0),
			type: named ? "choice" : properties.has("toggled") ? "boolean" : properties.has("integer") ? "int" : "float",
			...named ? { choices: points.map((p) => p.label) } : {},
			...unit ? {
				units: UNITS[unit] ?? unit,
				unitIri
			} : {},
			...comment ? { comment } : {},
			properties: iris(iri, \`\${NS.lv2}portProperty\`),
			scalePoints: points.filter((p) => p.label !== void 0 && Number.isFinite(p.value)).map((p) => ({
				label: p.label,
				value: p.value
			}))
		};
	});
	ports.sort((a, b) => a.index - b.index);
	const comment = str(base, \`\${NS.rdfs}comment\`);
	const uiIri = iris(base, J("ui"))[0];
	const skinIri = iris(base, J("skin"))[0];
	return {
		iri: base,
		label: str(base, \`\${NS.rdfs}label\`) ?? base,
		...comment ? { comment } : {},
		requires: iris(base, \`\${NS.trn}requires\`),
		stateless: get(base, J("stateless")).includes(true),
		about: {
			...str(base, \`\${NS.trn}vendor\`) ? { vendor: str(base, \`\${NS.trn}vendor\`) } : {},
			...str(base, \`\${NS.doap}revision\`) ? { version: str(base, \`\${NS.doap}revision\`) } : {},
			...iris(base, \`\${NS.doap}developer\`)[0] ? { developer: iris(base, \`\${NS.doap}developer\`)[0] } : {},
			...str(base, \`\${NS.pu}licenceId\`) ? { licence: str(base, \`\${NS.pu}licenceId\`) } : {},
			roles: iris(base, \`\${NS.trn}role\`).map((i) => i.split(/[#/]/).pop()),
			accepts: iris(base, \`\${NS.trn}accepts\`).map((i) => i.split(/[#/]/).pop()),
			produces: iris(base, \`\${NS.trn}produces\`).map((i) => i.split(/[#/]/).pop()),
			cautions: get(base, \`\${NS.trn}caution\`).filter((t) => typeof t === "string"),
			latencyFrames: num(base, J("latencyFrames"), 0)
		},
		audioInputs: num(base, J("audioInputs"), 1),
		audioOutputs: num(base, J("audioOutputs"), 1),
		outputChannels: num(base, J("outputChannels"), 2),
		renderQuantum: num(base, J("renderQuantum"), 128),
		...moduleIri ? { module: resource(moduleIri, "module") } : {},
		processor: {
			...resource(processorIri, "processor"),
			registeredName
		},
		assets: iris(base, J("asset")).map((iri) => ({
			...resource(iri, \`asset \${iri}\`),
			key: iri.split("#").pop()
		})),
		...uiIri ? { ui: resource(uiIri, "jig:ui") } : {},
		...skinIri ? { skin: {
			...resource(skinIri, "jig:skin"),
			mediaType: str(skinIri, J("mediaType")) ?? ""
		} } : {},
		ports
	};
}
var MIDI_EVENTS = \`\${NS.jig}MidiEvents\`;
var MIDI_OUT = \`\${NS.jig}MidiOut\`;
/** What this host gives of the capabilities of the contract: notes in and out, and the tempo. */
var CAPABILITIES = [
	MIDI_EVENTS,
	MIDI_OUT,
	\`\${NS.trn}HostTransport\`
];
// packages/plugins/src/jig-state.ts
var BYTES = "$bytes";
var base64 = (bytes) => {
	let text = "";
	for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
	return btoa(text);
};
/** The state as plain data: JSON, which a document can hold. */
function encodeState(value) {
	if (value instanceof ArrayBuffer) return { [BYTES]: base64(new Uint8Array(value)) };
	if (ArrayBuffer.isView(value)) return { [BYTES]: base64(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) };
	if (Array.isArray(value)) return value.map(encodeState);
	if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encodeState(v)]));
	return value;
}
/** What \`encodeState\` wrote, as the processor had it. */
function decodeState(value) {
	if (Array.isArray(value)) return value.map(decodeState);
	if (value && typeof value === "object") {
		const entries = Object.entries(value);
		const text = value[BYTES];
		if (entries.length === 1 && typeof text === "string") {
			const raw = atob(text);
			const bytes = new Uint8Array(raw.length);
			for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
			return bytes.buffer;
		}
		return Object.fromEntries(entries.map(([k, v]) => [k, decodeState(v)]));
	}
	return value;
}
// packages/plugins/src/jig.ts
/** The files of a plugin, with a hash that they are checked by before anything of them runs. */
async function fetchVerified(fetcher, url, integrity, what) {
	const m = /^(sha256|sha384|sha512)-(.+)$/.exec(integrity);
	if (!m) throw new Error(\`the \${what} has an integrity that is not read: \${integrity}\`);
	const response = await fetcher(url);
	if (!response.ok) throw new Error(\`the \${what} at \${url} gave \${response.status}\`);
	const bytes = new Uint8Array(await response.arrayBuffer());
	if (!globalThis.crypto?.subtle) throw new Error(\`the \${what} at \${url} cannot be checked: this page is not a secure context (https or localhost), so it has no crypto.subtle\`);
	const hash = new Uint8Array(await crypto.subtle.digest(\`SHA-\${m[1].slice(3)}\`, bytes));
	let text = "";
	for (const byte of hash) text += String.fromCharCode(byte);
	if (btoa(text) !== m[2]) throw new Error(\`the \${what} at \${url} is not what the profile says (its \${m[1]} differs)\`);
	return bytes;
}
/** The folder of a URL, with its last slash. */
var directory = (url) => url.slice(0, url.lastIndexOf("/") + 1);
/** The location where the plugin is read from, when that is not where its profile says it is. */
function rebase(location, canonical, retrieved) {
	return location.startsWith(directory(canonical)) ? directory(retrieved) + location.slice(directory(canonical).length) : location;
}
/** How long a processor has to answer \`stateRequest\`. */
var STATE_TIMEOUT = 1500;
/**
* What a processor sent as \`events\` (messaging.md 1.4): \`rows\` is two numbers an event, the frame and the bytes packed as
* \`size * 2^24 + status * 2^16 + data1 * 2^8 + data2\`. It is not trusted: a row that is not a MIDI message is dropped.
*/
function midiOf(message, sampleRate) {
	const { count, rows } = message ?? {};
	if (!(rows instanceof Float64Array) || typeof count !== "number") return [];
	const found = [];
	for (let i = 0; i < Math.min(count, rows.length / 2); i++) {
		const frame = rows[2 * i];
		const packed = rows[2 * i + 1];
		const size = Math.floor(packed / 16777216);
		const bytes = [
			packed >> 16 & 255,
			packed >> 8 & 255,
			packed & 255
		].slice(0, size);
		const rest = [
			packed >> 16 & 255,
			packed >> 8 & 255,
			packed & 255
		].slice(size);
		if (!Number.isFinite(frame) || frame < 0 || !Number.isInteger(packed) || size < 1 || size > 3 || bytes[0] < 128 || bytes.slice(1).some((b) => b > 127) || rest.some((b) => b !== 0)) continue;
		found.push({
			time: frame / sampleRate,
			bytes: Uint8Array.from(bytes)
		});
	}
	return found;
}
var clamp = (n, low, high) => Math.min(high, Math.max(low, n));
var registered = /* @__PURE__ */ new WeakMap();
/** What is being fetched or was, by the URL of the profile: a plugin that is loaded twice is read once. */
var fetching = /* @__PURE__ */ new Map();
async function fetchPlugin(fetcher, url) {
	const response = await fetcher(url, { headers: { Accept: "text/turtle, application/ld+json;q=0.9" } });
	if (!response.ok) throw new Error(\`the profile at \${url} gave \${response.status}\`);
	const retrieved = response.url || url;
	const profile = readProfile(await response.text(), retrieved);
	const missing = profile.requires.filter((iri) => !CAPABILITIES.includes(iri));
	if (missing.length) throw new Error(\`\${profile.label} needs \${missing.join(", ")}, which is not here\`);
	const where = (location) => rebase(location, profile.iri, retrieved);
	const [processor, wasm, ...files] = await Promise.all([
		fetchVerified(fetcher, where(profile.processor.location), profile.processor.integrity, "processor"),
		profile.module ? fetchVerified(fetcher, where(profile.module.location), profile.module.integrity, "module") : void 0,
		...profile.assets.map((asset) => fetchVerified(fetcher, where(asset.location), asset.integrity, \`asset \${asset.key}\`))
	]);
	const assets = {};
	for (const [i, asset] of profile.assets.entries()) assets[asset.key] = files[i];
	return {
		profile,
		retrieved,
		processor,
		wasm,
		assets
	};
}
/** Reads a plugin from the net, once, whoever asks for it first: the profile and then the files at once. */
function readPlugin(options, url) {
	if (options.fetch) return fetchPlugin(options.fetch, url);
	const known = fetching.get(url);
	if (known) return known;
	const started = fetchPlugin(globalThis.fetch.bind(globalThis), url);
	fetching.set(url, started);
	started.catch(() => fetching.delete(url));
	return started;
}
/**
* Starts reading plugins, so that the \`loadJig\` that follows finds them read: the plugins are fetched at the same time and
* not one after the other. The ones that fail say so in their own \`loadJig\`.
*
*     preloadJig(['https://…/jigdelay/', 'https://…/jigverb/'])
*     const delay = await loadJig(ctx, 'https://…/jigdelay/')
*/
function preloadJig(urls) {
	for (const url of [urls].flat()) readPlugin({}, url).catch(() => {});
}
/**
* The plugin at \`url\`, as a node that is not yet connected.
*
*     const delay = await loadJig(ctx, 'https://strandz.it/jig-essentials/plugins/jigdelay/')
*     source.connect(delay).connect(ctx.destination)
*     delay.parameters.get('feedback').value = 60
*/
async function loadJig(context, url, options = {}) {
	const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
	const { profile, retrieved, processor, wasm: wasmBytes, assets: assetBytes } = await readPlugin(options, url);
	const where = (location) => rebase(location, profile.iri, retrieved);
	const wasm = wasmBytes?.slice();
	const assets = {};
	for (const [key, bytes] of Object.entries(assetBytes)) assets[key] = bytes.slice().buffer;
	const name = profile.processor.registeredName;
	const names = registered.get(context) ?? /* @__PURE__ */ new Set();
	registered.set(context, names);
	if (!names.has(name)) {
		const code = URL.createObjectURL(new Blob([processor], { type: "text/javascript" }));
		try {
			await context.audioWorklet.addModule(code);
		} finally {
			URL.revokeObjectURL(code);
		}
		names.add(name);
	}
	const Base = globalThis.AudioWorkletNode;
	const driven = profile.audioInputs === 0 && profile.audioOutputs === 0;
	const sampleRate = context.sampleRate;
	const tempo = {
		bpm: options.tempo ?? 120,
		frame: 0,
		beat: 0
	};
	const node = new class JigNode extends Base {
		profile = profile;
		/** Whether it takes MIDI and whether it sends it: the app has ports for notes on it. */
		midiPorts = {
			in: profile.requires.includes(MIDI_EVENTS),
			out: profile.requires.includes(MIDI_OUT)
		};
		module;
		/** What the processor says for the editors that are open. */
		relay = /* @__PURE__ */ new Set();
		/** Who is told the MIDI that the plugin sends. */
		midi = /* @__PURE__ */ new Set();
		/** The answers that are waited for, by the token of the question. */
		asked = /* @__PURE__ */ new Map();
		constructor() {
			super(context, name, {
				numberOfInputs: driven ? 1 : profile.audioInputs,
				numberOfOutputs: profile.audioOutputs,
				outputChannelCount: Array(profile.audioOutputs).fill(profile.outputChannels),
				processorOptions: {
					capabilities: CAPABILITIES,
					sampleRate,
					quantum: profile.renderQuantum
				}
			});
			this.module = {
				audioNode: this,
				descriptor: {
					name: profile.label,
					identifier: profile.iri
				}
			};
		}
		gui = {
			file: (url, integrity, what) => fetchVerified(fetcher, url, integrity, what),
			where,
			toProcessor: (payload) => this.port.postMessage({
				type: "plugin",
				payload
			}),
			fromProcessor: (listener) => {
				this.relay.add(listener);
				return () => void this.relay.delete(listener);
			}
		};
		send(bytes, time = context.currentTime) {
			this.port.postMessage({
				type: "events",
				events: [{
					frame: Math.round(time * sampleRate),
					bytes: Uint8Array.from(bytes)
				}]
			});
		}
		note(time, midi, velocity = .7, channel = 0) {
			const key = Math.max(0, Math.min(127, Math.round(midi)));
			this.send([
				144 | channel,
				key,
				Math.max(1, Math.min(127, Math.round(velocity * 127)))
			], time);
			return { release: (when) => this.send([
				128 | channel,
				key,
				0
			], Math.max(when, time)) };
		}
		setTempo(bpm) {
			if (options.transport) {
				options.transport.bpm = bpm;
				return;
			}
			const now = Math.round(context.currentTime * sampleRate);
			tempo.beat += (now - tempo.frame) * tempo.bpm / 60 / sampleRate;
			tempo.frame = now;
			tempo.bpm = bpm;
			this.sendTempo();
		}
		/** What the transport that it follows says, as the plugin is told it (messaging.md 1.2). */
		sendTransport(state) {
			this.port.postMessage({
				type: "transport",
				playing: state.playing,
				frame: Math.round(state.time * sampleRate),
				beat: state.beat,
				beatsPerFrame: state.bpm / 60 / sampleRate,
				tempo: state.bpm,
				timeSignature: { ...state.signature },
				loop: state.loop ? {
					start: state.loop.from,
					end: state.loop.to
				} : null
			});
		}
		sendTempo() {
			if (options.transport) return this.sendTransport(options.transport.state());
			this.port.postMessage({
				type: "transport",
				playing: true,
				frame: tempo.frame,
				beat: tempo.beat,
				beatsPerFrame: tempo.bpm / 60 / sampleRate,
				tempo: tempo.bpm,
				timeSignature: {
					beatsPerBar: 4,
					beatUnit: 4
				}
			});
		}
		async getParameterInfo() {
			return Object.fromEntries(profile.ports.map((port) => [port.symbol, infoOf(port)]));
		}
		async getParameterValues(_normalized = false, ...ids) {
			const values = {};
			for (const port of profile.ports) {
				const param = this.parameters.get(port.symbol);
				if (param && (!ids.length || ids.includes(port.symbol))) values[port.symbol] = {
					id: port.symbol,
					value: param.value,
					normalized: false
				};
			}
			return values;
		}
		async setParameterValues(values) {
			for (const [id, { value }] of Object.entries(values)) {
				const port = profile.ports.find((p) => p.symbol === id);
				const param = this.parameters.get(id);
				if (!port || !param || !Number.isFinite(value)) continue;
				const whole = port.type === "float" ? value : Math.round(value);
				param.value = Math.min(port.max, Math.max(port.min, whole));
			}
		}
		/** The state of the processor, which it answers or does not in a time. Nothing for a plugin that says it keeps none. */
		askState() {
			if (profile.stateless) return Promise.resolve(void 0);
			const token = \`\${Date.now()}-\${Math.random().toString(36).slice(2)}\`;
			return new Promise((resolve) => {
				const done = (state) => {
					clearTimeout(timer);
					this.asked.delete(token);
					resolve(state);
				};
				const timer = setTimeout(() => done(void 0), STATE_TIMEOUT);
				this.asked.set(token, done);
				this.port.postMessage({
					type: "stateRequest",
					token
				});
			});
		}
		async getState() {
			const values = {};
			for (const [id, { value }] of Object.entries(await this.getParameterValues())) values[id] = value;
			const state = await this.askState();
			return {
				values,
				...state === void 0 || state === null ? {} : { state: encodeState(state) }
			};
		}
		async setState(state) {
			await this.setParameterValues(Object.fromEntries(Object.entries(state.values ?? {}).map(([id, value]) => [id, { value }])));
		}
		onMidi(listener) {
			this.midi.add(listener);
			return () => void this.midi.delete(listener);
		}
		connectMidi(target, { delay = .05 } = {}) {
			const stop = this.onMidi(typeof target === "function" ? (event) => target({
				...event,
				time: event.time + delay
			}) : (event) => target.send(event.bytes, event.time + delay));
			const hook = globalThis.__w;
			if (typeof target !== "function") hook?.midiCable?.(this, target);
			return () => {
				stop();
				if (typeof target !== "function") hook?.midiCut?.(this, target);
			};
		}
	}();
	if (driven) {
		const silence = new ConstantSourceNode(context, { offset: 0 });
		silence.connect(node);
		silence.start();
		globalThis.__w?.helper?.(silence);
	}
	const owner = node;
	await new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(/* @__PURE__ */ new Error(\`\${profile.label} did not say it was ready in \${(options.timeout ?? 3e4) / 1e3} s\`)), options.timeout ?? 3e4);
		node.port.onmessage = (event) => {
			const message = event.data;
			if (message?.type === "ready") {
				clearTimeout(timer);
				node.port.onmessage = (later) => {
					const message = later.data;
					if (message?.type === "plugin") for (const listener of owner.relay) listener(message.payload);
					else if (message?.type === "state") owner.asked.get(message.token)?.(message.state);
					else if (message?.type === "events" && owner.midi.size) for (const event of midiOf(message, sampleRate)) for (const listener of owner.midi) listener(event);
				};
				resolve();
			} else if (message?.type === "error" && message.fatal !== false) {
				clearTimeout(timer);
				node.port.onmessage = null;
				reject(/* @__PURE__ */ new Error(\`\${profile.label}: \${message.phase}: \${message.message}\`));
			}
		};
		const buffer = wasm?.slice().buffer;
		const restored = options.state?.state === void 0 ? void 0 : decodeState(options.state.state);
		node.port.postMessage({
			type: "init",
			module: buffer,
			assets,
			capabilities: CAPABILITIES,
			sampleRate,
			quantum: profile.renderQuantum,
			...restored === void 0 ? {} : { state: restored }
		}, [...buffer ? [buffer] : [], ...Object.values(assets)]);
	});
	owner.sendTempo();
	if (options.transport) {
		const ref = new WeakRef(owner);
		const off = options.transport.subscribe((state) => {
			const found = ref.deref();
			if (found) found.sendTransport(state);
			else off();
		});
	}
	if (options.state) await owner.setState(options.state);
	return node;
}
var infoOf = (port) => ({
	id: port.symbol,
	label: port.name,
	type: port.type,
	defaultValue: port.default,
	minValue: port.min,
	maxValue: port.max,
	...port.choices ? { choices: port.choices } : {},
	...port.units ? { units: port.units } : {}
});
export { clamp, directory, fetchVerified, followWam, loadJig, preloadJig, preloadWam, readTurtle, rebase, wamParam };
`;export{e as default};