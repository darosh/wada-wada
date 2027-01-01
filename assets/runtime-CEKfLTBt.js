var e=`import { createTransport } from "@wada-wada/transport";
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/pitch.js
var NOTE_OFFSETS = {
	c: 0,
	d: 2,
	e: 4,
	f: 5,
	g: 7,
	a: 9,
	b: 11
};
var NOTE_NAME_PATTERN = /^([a-gA-G])([#b]?)(-?\\d+)$/;
/**
* Converts a note name ("c2", "a4", "f#3", "bb3") to a MIDI note number using
* scientific pitch notation (C4 = MIDI 60).
*/
function noteToMidi(name) {
	const match = NOTE_NAME_PATTERN.exec(name.trim());
	if (!match) throw new Error(\`Invalid note name: "\${name}". Expected e.g. "c2", "a4", "f#3", "bb3".\`);
	const [, letter, accidental, octaveStr] = match;
	const base = NOTE_OFFSETS[letter.toLowerCase()];
	const accidentalOffset = accidental === "#" ? 1 : accidental === "b" ? -1 : 0;
	return (Number.parseInt(octaveStr, 10) + 1) * 12 + base + accidentalOffset;
}
/** Converts a MIDI note number to Hz (A4 = MIDI 69 = 440Hz). */
function midiToFrequency(midi) {
	return 440 * 2 ** ((midi - 69) / 12);
}
/**
* Converts a note name ("c2", "a4", "f#3", "bb3") to Hz using scientific pitch
* notation (C4 = MIDI 60, A4 = 440Hz). Numbers pass through unchanged as raw Hz.
*/
function noteToFrequency(pitch) {
	if (typeof pitch === "number") {
		if (!Number.isFinite(pitch) || pitch <= 0) throw new Error(\`Invalid frequency: \${pitch}\`);
		return pitch;
	}
	return midiToFrequency(noteToMidi(pitch));
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/chord.js
/**
* Semitone intervals from the root, standard triad/seventh/extension theory.
* Extensions (9ths) are written as 14 rather than 2 so they land an octave
* above the root when stacked directly, instead of folding back down next to
* it — that's what gives voicingPitches() its spread without any extra
* per-tone octave-placement logic. Case matters: \`M7\`/\`maj7\` (major seventh)
* is a different chord from \`m7\` (minor seventh).
*/
var CHORD_QUALITIES = {
	"": [
		0,
		4,
		7
	],
	m: [
		0,
		3,
		7
	],
	"6": [
		0,
		4,
		7,
		9
	],
	m6: [
		0,
		3,
		7,
		9
	],
	"7": [
		0,
		4,
		7,
		10
	],
	maj7: [
		0,
		4,
		7,
		11
	],
	M7: [
		0,
		4,
		7,
		11
	],
	m7: [
		0,
		3,
		7,
		10
	],
	"9": [
		0,
		4,
		7,
		10,
		14
	],
	maj9: [
		0,
		4,
		7,
		11,
		14
	],
	M9: [
		0,
		4,
		7,
		11,
		14
	],
	m9: [
		0,
		3,
		7,
		10,
		14
	],
	add9: [
		0,
		4,
		7,
		14
	],
	madd9: [
		0,
		3,
		7,
		14
	],
	sus2: [
		0,
		2,
		7
	],
	sus4: [
		0,
		5,
		7
	],
	"7sus": [
		0,
		5,
		7,
		10
	],
	"7sus4": [
		0,
		5,
		7,
		10
	],
	dim: [
		0,
		3,
		6
	],
	dim7: [
		0,
		3,
		6,
		9
	],
	aug: [
		0,
		4,
		8
	],
	m7b5: [
		0,
		3,
		6,
		10
	]
};
var CHORD_SYMBOL_PATTERN = /^([A-Ga-g])([#b]?)(.*)$/;
/** Parses a chord symbol ("Dm9", "BbM7", "A7sus") into a root pitch class and interval table. */
function parseChord(symbol) {
	const match = CHORD_SYMBOL_PATTERN.exec(symbol.trim());
	if (!match) throw new Error(\`Invalid chord symbol: "\${symbol}".\`);
	const [, letter, accidental, quality] = match;
	const intervals = CHORD_QUALITIES[quality];
	if (!intervals) throw new Error(\`Unknown chord quality: "\${quality}" in "\${symbol}". Expected one of \${Object.keys(CHORD_QUALITIES).map((q) => q === "" ? "(major)" : q).join(", ")}.\`);
	return {
		rootPitchClass: (noteToMidi(\`\${letter}\${accidental}4\`) % 12 + 12) % 12,
		intervals
	};
}
var DEFAULT_ANCHOR_MIDI = 60;
/** The representative of \`pitchClass\` within [anchorMidi - 6, anchorMidi + 6). */
function rootMidiNearAnchor(pitchClass, anchorMidi) {
	const low = anchorMidi - 6;
	return low + ((pitchClass - low) % 12 + 12) % 12;
}
/**
* Resolves a chord symbol to concrete MIDI note numbers: a stateless,
* deterministic function of the symbol and an optional anchor pitch (default
* middle C) — not Strudel's voicing-dictionary system, and not real voice
* leading. The root lands within a half-octave of the anchor; every other
* tone is stacked directly on top via its interval (see CHORD_QUALITIES),
* which is what lets extensions like a 9th land an octave up instead of
* folding back down next to the root. Because it's a pure function of the
* symbol, two chords sharing the same root and overlapping intervals (e.g.
* \`Dm\` then \`Dm7\`) automatically land their common tones on the same MIDI
* notes — an approximation of voice-leading, not a guarantee of it across
* different roots.
*/
function voicingPitches(symbol, options) {
	const { rootPitchClass, intervals } = parseChord(symbol);
	const rootMidi = rootMidiNearAnchor(rootPitchClass, options?.anchor === void 0 ? DEFAULT_ANCHOR_MIDI : typeof options.anchor === "number" ? options.anchor : noteToMidi(options.anchor));
	const pitches = intervals.map((interval) => rootMidi + interval);
	return [...new Set(pitches)].sort((a, b) => a - b);
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/fraction.js
function gcd(a, b) {
	while (b !== 0) [a, b] = [b, a % b];
	return a;
}
/**
* An immutable rational number (numerator/denominator, always in lowest terms,
* denominator always positive). Pattern time is measured in cycles as Fractions
* so that subdivisions like triplets stay exact across arbitrarily many cycles.
*/
var Fraction = class Fraction {
	n;
	d;
	constructor(numerator, denominator = 1) {
		if (!Number.isInteger(numerator) || !Number.isInteger(denominator)) throw new Error(\`Fraction parts must be integers, got \${numerator}/\${denominator}\`);
		if (denominator === 0) throw new Error("Fraction denominator cannot be 0");
		if (denominator < 0) {
			numerator = -numerator;
			denominator = -denominator;
		}
		const g = gcd(Math.abs(numerator), denominator) || 1;
		this.n = numerator / g;
		this.d = denominator / g;
	}
	/** Converts a number (integer or decimal like 1.5) or existing Fraction to a Fraction. */
	static from(value) {
		if (value instanceof Fraction) return value;
		if (Number.isInteger(value)) return new Fraction(value);
		if (!Number.isFinite(value)) throw new Error(\`Cannot convert \${value} to a fraction\`);
		const sign = value < 0 ? -1 : 1;
		const target = Math.abs(value);
		let [h1, h2, k1, k2] = [
			1,
			0,
			0,
			1
		];
		let rest = target;
		do {
			const whole = Math.floor(rest);
			[h1, h2] = [whole * h1 + h2, h1];
			[k1, k2] = [whole * k1 + k2, k1];
			rest = 1 / (rest - whole);
		} while (Math.abs(target - h1 / k1) > target * Number.EPSILON && k1 < 1e9);
		return new Fraction(sign * h1, k1);
	}
	add(other) {
		return new Fraction(this.n * other.d + other.n * this.d, this.d * other.d);
	}
	sub(other) {
		return new Fraction(this.n * other.d - other.n * this.d, this.d * other.d);
	}
	mul(other) {
		return new Fraction(this.n * other.n, this.d * other.d);
	}
	div(other) {
		if (other.n === 0) throw new Error("Division by zero fraction");
		return new Fraction(this.n * other.d, this.d * other.n);
	}
	/** Negative, zero, or positive as this is less than, equal to, or greater than \`other\`. */
	cmp(other) {
		return this.n * other.d - other.n * this.d;
	}
	eq(other) {
		return this.cmp(other) === 0;
	}
	lt(other) {
		return this.cmp(other) < 0;
	}
	lte(other) {
		return this.cmp(other) <= 0;
	}
	gt(other) {
		return this.cmp(other) > 0;
	}
	gte(other) {
		return this.cmp(other) >= 0;
	}
	min(other) {
		return this.lte(other) ? this : other;
	}
	max(other) {
		return this.gte(other) ? this : other;
	}
	/** The largest integer <= this value (rounds towards negative infinity). */
	floor() {
		return Math.floor(this.n / this.d);
	}
	/** The start of the cycle this time falls in ("sam" in Tidal terminology). */
	sam() {
		return new Fraction(this.floor());
	}
	/** The start of the next cycle. */
	nextSam() {
		return new Fraction(this.floor() + 1);
	}
	/** Position within the current cycle, in [0, 1). */
	cyclePos() {
		return this.sub(this.sam());
	}
	toNumber() {
		return this.n / this.d;
	}
	toString() {
		return this.d === 1 ? \`\${this.n}\` : \`\${this.n}/\${this.d}\`;
	}
};
new Fraction(0);
var ONE = new Fraction(1);
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/scale.js
/**
* Semitone offsets from the root, ascending, always starting at 0 — standard
* Western music theory, the seven diatonic modes plus the two common minor
* variants, two pentatonics, and the chromatic scale.
*/
var SCALES = {
	major: [
		0,
		2,
		4,
		5,
		7,
		9,
		11
	],
	ionian: [
		0,
		2,
		4,
		5,
		7,
		9,
		11
	],
	minor: [
		0,
		2,
		3,
		5,
		7,
		8,
		10
	],
	aeolian: [
		0,
		2,
		3,
		5,
		7,
		8,
		10
	],
	dorian: [
		0,
		2,
		3,
		5,
		7,
		9,
		10
	],
	phrygian: [
		0,
		1,
		3,
		5,
		7,
		8,
		10
	],
	lydian: [
		0,
		2,
		4,
		6,
		7,
		9,
		11
	],
	mixolydian: [
		0,
		2,
		4,
		5,
		7,
		9,
		10
	],
	locrian: [
		0,
		1,
		3,
		5,
		6,
		8,
		10
	],
	harmonicminor: [
		0,
		2,
		3,
		5,
		7,
		8,
		11
	],
	melodicminor: [
		0,
		2,
		3,
		5,
		7,
		9,
		11
	],
	majorpentatonic: [
		0,
		2,
		4,
		7,
		9
	],
	minorpentatonic: [
		0,
		3,
		5,
		7,
		10
	],
	chromatic: [
		0,
		1,
		2,
		3,
		4,
		5,
		6,
		7,
		8,
		9,
		10,
		11
	]
};
var SCALE_SPEC_PATTERN = /^([A-Ga-g][#b]?-?\\d+):(.+)$/;
/** Lowercases and strips spaces/hyphens/underscores so "Harmonic Minor" etc. also resolve. */
function normalizeScaleName(name) {
	return name.toLowerCase().replace(/[\\s_-]/g, "");
}
/** Parses a scale spec like "D5:minor" into a root MIDI note and its interval table. */
function parseScale(spec) {
	const match = SCALE_SPEC_PATTERN.exec(spec.trim());
	if (!match) throw new Error(\`Invalid scale spec: "\${spec}". Expected e.g. "D5:minor", "c4:majorPentatonic".\`);
	const [, rootName, scaleName] = match;
	const intervals = SCALES[normalizeScaleName(scaleName)];
	if (!intervals) throw new Error(\`Unknown scale name: "\${scaleName}". Expected one of \${Object.keys(SCALES).join(", ")}.\`);
	return {
		rootMidi: noteToMidi(rootName),
		intervals
	};
}
/**
* Resolves a scale degree (0-based, may be negative or beyond the scale's own
* length) against an already-parsed scale to a MIDI note number, carrying the
* octave for degrees outside [0, scale length). Split out from
* scaleDegreeToMidi() so a caller resolving many degrees against the same
* spec (e.g. .scale() over a whole pattern) can parse once and reuse it,
* instead of re-parsing the spec string on every single event.
*/
function degreeToMidi(parsed, degree) {
	const len = parsed.intervals.length;
	const octaveShift = Math.floor(degree / len);
	const indexInScale = (degree % len + len) % len;
	return parsed.rootMidi + octaveShift * 12 + parsed.intervals[indexInScale];
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/random.js
/**
* A small, fast seeded random generator (mulberry32). The same seed always
* produces the same sequence on every device, and it is independent of
* \`Math.random\` and of anything else in a host game, so audio variation never
* disturbs a game's own seeded simulation. A string seed is hashed first.
*/
function seededRandom(seed) {
	let state = typeof seed === "number" ? seed >>> 0 : hashString(seed);
	return () => {
		state = state + 0x6d2b79f5 >>> 0;
		let t = state;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
var seedsByContext = /* @__PURE__ */ new WeakMap();
/** Seeds a context's noise and reverb randomness; resets the per-key occurrence counters. */
function seedContext(ctx, seed) {
	seedsByContext.set(ctx, {
		seed,
		occurrences: /* @__PURE__ */ new Map()
	});
}
/**
* A random source for one piece of generated audio data. Unseeded contexts get
* \`Math.random\`. Seeded contexts get a generator derived from the seed and
* \`key\`, plus a count of earlier calls with the same key on that context, so
* two voices with an identical key still differ, deterministically. Use this
* for data whose identity is "the nth thing generated for this key".
*/
function contextRandom(ctx, key) {
	const entry = seedsByContext.get(ctx);
	if (!entry) return Math.random;
	const n = entry.occurrences.get(key) ?? 0;
	entry.occurrences.set(key, n + 1);
	return seededRandom(\`\${entry.seed}|\${key}#\${n}\`);
}
/**
* Like \`contextRandom\` but without the occurrence counter: the same key always
* yields the same sequence. Used for reverb impulse responses, whose content
* must depend only on seed, orbit, room size and sample rate, never on the
* order in which impulse responses happen to be built or rebuilt.
*/
function keyedRandom(ctx, key) {
	const entry = seedsByContext.get(ctx);
	return entry ? seededRandom(\`\${entry.seed}|\${key}\`) : Math.random;
}
/** FNV-1a: a stable string hash that does not depend on the platform. */
function hashString(text) {
	let hash = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		hash ^= text.charCodeAt(i);
		hash = Math.imul(hash, 16777619) >>> 0;
	}
	return hash;
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/effects.js
var ROOM_SIZE_MIN_SECONDS = .3;
var ROOM_SIZE_REFERENCE_RANGE = 9;
var IR_CHANNELS = 2;
var IR_DECAY_FLOOR = .001;
var DELAY_MAX_SECONDS = 5;
function roomSizeToSeconds(size) {
	const seconds = ROOM_SIZE_MIN_SECONDS + (size - 1) * 3.7 / ROOM_SIZE_REFERENCE_RANGE;
	return Math.max(seconds, ROOM_SIZE_MIN_SECONDS);
}
/**
* Procedurally generates a synthetic reverb impulse response: exponentially-
* decaying noise, the standard textbook algorithmic-reverb technique — not
* derived from any sampled room or Strudel's own IR data.
*/
function buildImpulseResponse(ctx, seconds, random = Math.random) {
	const length = Math.max(1, Math.round(ctx.sampleRate * seconds));
	const buffer = ctx.createBuffer(IR_CHANNELS, length, ctx.sampleRate);
	const decayRate = -Math.log(IR_DECAY_FLOOR);
	for (let channel = 0; channel < IR_CHANNELS; channel++) {
		const data = buffer.getChannelData(channel);
		for (let i = 0; i < length; i++) {
			const envelope = Math.exp(-decayRate * (i / length));
			data[i] = (random() * 2 - 1) * envelope;
		}
	}
	return buffer;
}
function createOrbitBus(ctx, output, orbit) {
	const reverbInput = ctx.createGain();
	const convolver = ctx.createConvolver();
	reverbInput.connect(convolver);
	convolver.connect(output);
	const delayInput = ctx.createGain();
	const delayNode = ctx.createDelay(DELAY_MAX_SECONDS);
	const delayOutput = ctx.createGain();
	const feedback = ctx.createGain();
	delayInput.connect(delayNode);
	delayNode.connect(delayOutput);
	delayOutput.connect(output);
	delayNode.connect(feedback);
	feedback.connect(delayNode);
	const bus = {
		reverbInput,
		delayInput,
		lastRoomSize: void 0,
		lastDelayTime: void 0,
		lastDelayFeedback: void 0,
		setRoomSize(size) {
			if (bus.lastRoomSize === size) return;
			bus.lastRoomSize = size;
			convolver.buffer = buildImpulseResponse(ctx, roomSizeToSeconds(size), keyedRandom(ctx, \`ir|\${orbit}|\${size}\`));
		},
		setDelay(time, feedbackAmount, when = ctx.currentTime) {
			if (bus.lastDelayTime !== time) {
				bus.lastDelayTime = time;
				delayNode.delayTime.setValueAtTime(time, when);
			}
			if (bus.lastDelayFeedback !== feedbackAmount) {
				bus.lastDelayFeedback = feedbackAmount;
				feedback.gain.setValueAtTime(feedbackAmount, when);
			}
		}
	};
	return bus;
}
var busesByContext = /* @__PURE__ */ new WeakMap();
/**
* The shared reverb/delay bus for one orbit number on \`ctx\`, created lazily on
* first use. Every voice sending to the same (ctx, output, orbit) triple shares
* one convolver and one delay line — the songs this was built for stack 15-20
* simultaneous voices, and a convolver per voice would be unshippable.
* setRoomSize()/setDelay() are last-writer-wins across every voice sharing the
* orbit, which is exactly why a track gives each distinct room size its own
* orbit number.
*
* \`output\` is where the bus's wet signal lands (default \`ctx.destination\`).
* Buses are keyed by it too, so a game that plays through its own mix node
* gets one bus per node, not a fresh convolver on every sound.
*/
function getOrbitBus(ctx, orbit, output = ctx.destination) {
	let busesForContext = busesByContext.get(ctx);
	if (!busesForContext) {
		busesForContext = /* @__PURE__ */ new Map();
		busesByContext.set(ctx, busesForContext);
	}
	let busesForOutput = busesForContext.get(output);
	if (!busesForOutput) {
		busesForOutput = /* @__PURE__ */ new Map();
		busesForContext.set(output, busesForOutput);
	}
	let bus = busesForOutput.get(orbit);
	if (!bus) {
		bus = createOrbitBus(ctx, output, orbit);
		busesForOutput.set(orbit, bus);
	}
	return bus;
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/warn.js
var warned$1 = /* @__PURE__ */ new Set();
/** Logs \`message\` the first time \`key\` is seen, so a fallback inside a hot loop does not flood the console. */
function warnOnce$1(key, message) {
	if (warned$1.has(key)) return;
	warned$1.add(key);
	console.warn(message);
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/pitchCurve.js
var SLIDE_START_RATIO = 2;
var DEFAULT_PITCH_DECAY_SECONDS = .1;
var DEFAULT_PITCH_STEP_RATE_HZ = 140;
function semitonesToRatio(semitones) {
	return 2 ** (semitones / 12);
}
/**
* The frequency automation for one voice, relative to its base pitch, so the
* same curve can drive the carrier and anything tracking it (an FM modulator
* at a multiple of the pitch, say) by scaling the ratios.
*
* Priority when several are set: stepped \`pitchSteps\`, then the \`pitchEnvAmount\`
* envelope, then \`slideTime\`. Combining them is unsupported (warns once), since
* their meanings overlap and a silent blend would be hard to reason about.
*/
function buildPitchCurve(params, voiceStart) {
	const hasSteps = params.pitchSteps !== void 0 && params.pitchSteps.length > 0;
	const hasEnvelope = params.pitchEnvAmount !== void 0 && params.pitchEnvAmount !== 0;
	const hasSlide = params.slideTime > 0;
	if (Number(hasSteps) + Number(hasEnvelope) + Number(hasSlide) > 1) warnOnce$1("pitch-curve-combined", "undertone: pitchsteps(), penv() and slide() overlap — only one applies (steps, then penv, then slide).");
	if (hasSteps) {
		const rate = params.pitchStepRate ?? DEFAULT_PITCH_STEP_RATE_HZ;
		return params.pitchSteps.map((semitones, frame) => ({
			kind: "set",
			ratio: semitonesToRatio(semitones),
			time: voiceStart + frame / rate
		}));
	}
	if (hasEnvelope) {
		const peak = semitonesToRatio(params.pitchEnvAmount);
		const attack = params.pitchAttack ?? 0;
		const decay = params.pitchDecay ?? DEFAULT_PITCH_DECAY_SECONDS;
		const events = [];
		if (attack > 0) {
			events.push({
				kind: "set",
				ratio: 1,
				time: voiceStart
			});
			events.push({
				kind: "ramp",
				ratio: peak,
				time: voiceStart + attack
			});
		} else events.push({
			kind: "set",
			ratio: peak,
			time: voiceStart
		});
		events.push(decay > 0 ? {
			kind: "ramp",
			ratio: 1,
			time: voiceStart + attack + decay
		} : {
			kind: "set",
			ratio: 1,
			time: voiceStart + attack
		});
		return events;
	}
	if (hasSlide) return [{
		kind: "set",
		ratio: SLIDE_START_RATIO,
		time: voiceStart
	}, {
		kind: "ramp",
		ratio: 1,
		time: voiceStart + params.slideTime
	}];
	return [{
		kind: "set",
		ratio: 1,
		time: voiceStart
	}];
}
/** Writes \`events\` onto \`param\`, with every ratio multiplied by \`base\` (the pitch, or a multiple of it). */
function applyPitchCurve(param, base, events) {
	for (const event of events) if (event.kind === "set") param.setValueAtTime(base * event.ratio, event.time);
	else param.exponentialRampToValueAtTime(base * event.ratio, event.time);
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/noise.js
/** Generates a single-channel noise buffer of the given type and duration. */
function buildNoiseBuffer(ctx, type, durationSeconds, random = Math.random) {
	const length = Math.max(1, Math.round(ctx.sampleRate * durationSeconds));
	const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	if (type === "white") for (let i = 0; i < length; i++) data[i] = random() * 2 - 1;
	else if (type === "pink") {
		let b0 = 0;
		let b1 = 0;
		let b2 = 0;
		let b3 = 0;
		let b4 = 0;
		let b5 = 0;
		let b6 = 0;
		for (let i = 0; i < length; i++) {
			const white = random() * 2 - 1;
			b0 = .99886 * b0 + white * .0555179;
			b1 = .99332 * b1 + white * .0750759;
			b2 = .969 * b2 + white * .153852;
			b3 = .8665 * b3 + white * .3104856;
			b4 = .55 * b4 + white * .5329522;
			b5 = -.7616 * b5 - white * .016898;
			const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * .5362;
			b6 = white * .115926;
			data[i] = pink * .11;
		}
	} else {
		let last = 0;
		for (let i = 0; i < length; i++) {
			const white = random() * 2 - 1;
			last = (last + .02 * white) / 1.02;
			data[i] = last * 3.5;
		}
	}
	return buffer;
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/waves.js
var SHAPED_WAVE_TYPES = [
	"halfsine",
	"abssine",
	"pulsesine"
];
function isShapedWave(word) {
	return SHAPED_WAVE_TYPES.includes(word);
}
var HARMONICS = 64;
var ANALYSIS_SAMPLES = 4096;
/** One period of each shape over theta in [0, 2π). */
function shape(type, theta) {
	const s = Math.sin(theta);
	switch (type) {
		case "halfsine": return Math.max(s, 0);
		case "abssine": return Math.abs(s);
		case "pulsesine": return theta % Math.PI < Math.PI / 2 ? Math.abs(s) : 0;
	}
}
var tables = /* @__PURE__ */ new Map();
/**
* Fourier coefficients of a shape (index 0, the DC term, is left at 0 because
* Web Audio ignores it anyway — so a shaped wave never offsets the signal it
* modulates). Independent of any context, so computed once and shared.
*/
function shapedWaveTable(type) {
	let table = tables.get(type);
	if (table) return table;
	const real = /* @__PURE__ */ new Float32Array(65);
	const imag = /* @__PURE__ */ new Float32Array(65);
	const samples = new Float64Array(ANALYSIS_SAMPLES);
	for (let n = 0; n < ANALYSIS_SAMPLES; n++) samples[n] = shape(type, 2 * Math.PI * n / ANALYSIS_SAMPLES);
	for (let k = 1; k <= HARMONICS; k++) {
		let cosSum = 0;
		let sinSum = 0;
		for (let n = 0; n < ANALYSIS_SAMPLES; n++) {
			const angle = 2 * Math.PI * k * n / ANALYSIS_SAMPLES;
			cosSum += samples[n] * Math.cos(angle);
			sinSum += samples[n] * Math.sin(angle);
		}
		real[k] = 2 * cosSum / ANALYSIS_SAMPLES;
		imag[k] = 2 * sinSum / ANALYSIS_SAMPLES;
	}
	table = {
		real,
		imag
	};
	tables.set(type, table);
	return table;
}
var wavesByContext = /* @__PURE__ */ new WeakMap();
/**
* The PeriodicWave for a shape on \`ctx\`, created once per context. Returns
* undefined (warning once) on a context without createPeriodicWave, such as a
* hand-written wrapper from before shaped waves — callers fall back to a sine.
*/
function getShapedWave(ctx, type) {
	if (!ctx.createPeriodicWave) {
		warnOnce$1("no-periodic-wave", \`undertone: this audio context has no createPeriodicWave(), so "\${type}" falls back to a sine.\`);
		return;
	}
	let waves = wavesByContext.get(ctx);
	if (!waves) {
		waves = /* @__PURE__ */ new Map();
		wavesByContext.set(ctx, waves);
	}
	let wave = waves.get(type);
	if (!wave) {
		const { real, imag } = shapedWaveTable(type);
		wave = ctx.createPeriodicWave(real, imag);
		waves.set(type, wave);
	}
	return wave;
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/samples.js
var registry = /* @__PURE__ */ new Map();
var decodedByContext = /* @__PURE__ */ new WeakMap();
var pendingByContext = /* @__PURE__ */ new WeakMap();
var warned = /* @__PURE__ */ new Set();
function warnOnce(key, message) {
	if (warned.has(key)) return;
	warned.add(key);
	console.warn(message);
}
/**
* \`.bank(name)\` is a lookup convention, not a loader: prefer \`\${bank}_\${name}\`, fall back to \`name\`.
* Exported for the offline renderer, which preloads the keys a pattern uses; not part of the public API.
*/
function resolveRegisteredKey(name, bank) {
	if (bank !== void 0) {
		const banked = \`\${bank}_\${name}\`;
		if (registry.has(banked)) return banked;
	}
	return registry.has(name) ? name : void 0;
}
async function decodeEntry(ctx, key, entry) {
	if (entry.buffer) return entry.buffer;
	let data = entry.data;
	if (!data) {
		if (!entry.url) throw new Error(\`Sample "\${key}" has no url, data, or buffer to decode.\`);
		const response = await fetch(entry.url);
		if (!response.ok) throw new Error(\`Failed to fetch sample "\${key}" from \${entry.url}: \${response.status}\`);
		data = await response.arrayBuffer();
	}
	return ctx.decodeAudioData(data);
}
function getOrCreateMap(weakMap, ctx) {
	let map = weakMap.get(ctx);
	if (!map) {
		map = /* @__PURE__ */ new Map();
		weakMap.set(ctx, map);
	}
	return map;
}
function ensureDecoded(ctx, key) {
	const pendingForContext = getOrCreateMap(pendingByContext, ctx);
	const existing = pendingForContext.get(key);
	if (existing) return existing;
	const entry = registry.get(key);
	if (!entry) return Promise.reject(/* @__PURE__ */ new Error(\`Sample "\${key}" is not registered. Call registerSample() first.\`));
	const promise = decodeEntry(ctx, key, entry).then((buffer) => {
		getOrCreateMap(decodedByContext, ctx).set(key, buffer);
		return buffer;
	}, (error) => {
		pendingByContext.get(ctx)?.delete(key);
		throw error;
	});
	pendingForContext.set(key, promise);
	return promise;
}
/**
* Explicitly preloads and decodes samples against \`ctx\` — call up front (e.g.
* \`await loadSamples(ctx)\`) so the first play/loop isn't missing voices while
* decoding is still in flight. Decodes every registered sample when \`names\`
* is omitted.
*/
async function loadSamples(ctx, names) {
	const targets = names ?? [...registry.keys()];
	await Promise.all(targets.map((name) => ensureDecoded(ctx, name)));
}
/**
* The engine-facing, synchronous lookup: returns the decoded buffer if it's
* ready, otherwise kicks off (or joins an in-flight) decode and returns
* \`undefined\` for this call — the voice is skipped this time, and later
* onsets of the same sample will find it once decoding finishes. Warns once
* per key, only for a genuinely unregistered name or a decode that ultimately
* fails — a registered sample that just hasn't finished decoding yet is not a
* warning, that's what loadSamples() is for.
*/
function getSampleBuffer(ctx, name, bank) {
	const key = resolveRegisteredKey(name, bank) ?? name;
	const cached = decodedByContext.get(ctx)?.get(key);
	if (cached) return cached;
	const entry = registry.get(key);
	if (!entry) {
		warnOnce(key, \`undertone: sample "\${key}" is not registered — voice skipped. Call registerSample() first.\`);
		return;
	}
	if (entry.buffer) {
		getOrCreateMap(decodedByContext, ctx).set(key, entry.buffer);
		return entry.buffer;
	}
	ensureDecoded(ctx, key).catch(() => {
		warnOnce(key, \`undertone: sample "\${key}" failed to load — voice skipped.\`);
	});
}
/** The registered base note for a sample (see SampleSource.baseNote), or undefined if unregistered. */
function getSampleBaseNote(name, bank) {
	const key = resolveRegisteredKey(name, bank) ?? name;
	return registry.get(key)?.baseNote;
}
var MAX_CHANNELS = 8;
/** Ring speakers (LFE excluded) as [channelIndex, angleDegrees], sorted by angle; 0° is front-centre, clockwise positive. */
var RING = [
	[6, -150],
	[4, -90],
	[0, -30],
	[2, 0],
	[1, 30],
	[5, 90],
	[7, 150]
];
function normalizeAngle(degrees) {
	return (degrees % 360 + 540) % 360 - 180;
}
/**
* Computes 7.1 channel gains that place a sound at \`angleDegrees\` on the
* speaker ring (0° front-centre, 30° front-right, ±90° sides, ±150° rears,
* ±180° dead-behind) using equal-power panning between the two nearest
* speakers. The LFE channel is always 0 — route to it explicitly with
* channels() if you want rumble.
*/
function surroundGains(angleDegrees) {
	if (!Number.isFinite(angleDegrees)) throw new Error(\`surround() angle must be a finite number, got \${angleDegrees}\`);
	const angle = normalizeAngle(angleDegrees);
	const gains = new Array(MAX_CHANNELS).fill(0);
	let lower = RING[RING.length - 1];
	let lowerAngle = lower[1] - 360;
	for (const speaker of RING) if (speaker[1] <= angle) {
		lower = speaker;
		lowerAngle = speaker[1];
	}
	let upper = RING[0];
	let upperAngle = upper[1] + 360;
	for (let i = RING.length - 1; i >= 0; i--) if (RING[i][1] >= angle) {
		upper = RING[i];
		upperAngle = RING[i][1];
	}
	if (lower[0] === upper[0]) {
		gains[lower[0]] = 1;
		return gains;
	}
	const t = (angle - lowerAngle) / (upperAngle - lowerAngle);
	gains[lower[0]] = Math.cos(t * Math.PI / 2);
	gains[upper[0]] = Math.sin(t * Math.PI / 2);
	return gains;
}
/**
* Folds a multichannel gain array down to [L, R] for stereo destinations,
* using conventional (approximate ITU-style) down-mix coefficients so voices
* placed on centre, side, and rear speakers stay audible on stereo hardware.
*/
function foldToStereo(channelGains) {
	const g = (index) => channelGains[index] ?? 0;
	const CENTRE_MIX = Math.SQRT1_2;
	const SURROUND_MIX = Math.SQRT1_2;
	const LFE_MIX = .5;
	return [g(0) + CENTRE_MIX * g(2) + LFE_MIX * g(3) + SURROUND_MIX * (g(4) + g(6)), g(1) + CENTRE_MIX * g(2) + LFE_MIX * g(3) + SURROUND_MIX * (g(5) + g(7))];
}
/**
* Folds a channel-gain array down to what the destination can address:
* pass-through when it fits, 7.1 rears folded into the 5.1 sides on
* six-channel destinations, and a full stereo fold-down otherwise.
*/
function foldChannelGains(channelGains, availableChannels) {
	if (channelGains.length <= availableChannels) return channelGains;
	if (availableChannels >= 6) {
		const g = (index) => channelGains[index] ?? 0;
		const five1 = [
			g(0),
			g(1),
			g(2),
			g(3),
			g(4),
			g(5)
		];
		five1[4] += Math.SQRT1_2 * g(6);
		five1[5] += Math.SQRT1_2 * g(7);
		return five1;
	}
	return foldToStereo(channelGains);
}
/**
* Opts a context's destination into its full hardware channel count with
* discrete channel interpretation, so channelGains address real speakers.
* Call once, e.g. right after creating your AudioContext; without it (or on
* plain stereo hardware) multichannel voices fold down to stereo instead.
* Returns the resulting output channel count.
*/
function enableMultichannel(ctx) {
	const destination = ctx.destination;
	const max = destination.maxChannelCount ?? 0;
	if (max > 2) {
		destination.channelCount = Math.min(max, MAX_CHANNELS);
		destination.channelInterpretation = "discrete";
	}
	return destination.channelCount ?? 2;
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/engine.js
var DEFAULT_PARAMS = {
	soundType: "sine",
	pitch: void 0,
	sampleName: void 0,
	sampleBank: void 0,
	gainLevel: .8,
	attack: .01,
	decay: .1,
	sustain: 0,
	release: .05,
	filterCutoff: void 0,
	filterEnvAmount: 0,
	filterAttack: 0,
	filterDecay: 0,
	filterSustain: 1,
	filterRelease: 0,
	hpfCutoff: void 0,
	phaserRate: void 0,
	roomLevel: void 0,
	roomSize: 3,
	delayLevel: void 0,
	delayTime: .3,
	delayFeedback: .35,
	orbit: void 0,
	slideTime: 0,
	nudgeTime: 0
};
var SAMPLE_DEFAULT_SUSTAIN = 1;
/** Fills a pattern event's partial parameter patch out to a complete set of voice parameters. */
function resolveParams(patch) {
	const resolved = {
		...DEFAULT_PARAMS,
		...patch
	};
	if (patch.sampleName !== void 0 && patch.sustain === void 0) resolved.sustain = SAMPLE_DEFAULT_SUSTAIN;
	return resolved;
}
var DEFAULT_OSCILLATOR_FREQUENCY = 440;
var DEFAULT_SAMPLE_BASE_NOTE = "c4";
var MAX_NOISE_BUFFER_SECONDS = 2;
var STOP_TAIL_SECONDS = .02;
var DEFAULT_ORBIT = 0;
var PHASER_STAGE_COUNT = 4;
var PHASER_CENTER_HZ = 1e3;
var PHASER_DEPTH_HZ = 600;
var DEFAULT_STOP_FADE_SECONDS = .01;
var EXP_RAMP_FLOOR = 1e-4;
var CUT_FADE_SECONDS = .005;
var STOP_FADE_TIME_CONSTANTS = 5;
var cutGroupsByContext = /* @__PURE__ */ new WeakMap();
/** Stops the previous voice in \`group\` at \`at\`, then records \`handle\` as the group's current voice. */
function claimCutGroup(ctx, output, group, handle) {
	let outputs = cutGroupsByContext.get(ctx);
	if (!outputs) {
		outputs = /* @__PURE__ */ new Map();
		cutGroupsByContext.set(ctx, outputs);
	}
	let groups = outputs.get(output);
	if (!groups) {
		groups = /* @__PURE__ */ new Map();
		outputs.set(output, groups);
	}
	const previous = groups.get(group);
	if (previous && previous.startTime < handle.startTime) previous.stop(handle.startTime, { fade: CUT_FADE_SECONDS });
	else if (previous && handle.startTime < previous.startTime) {
		handle.stop(previous.startTime, { fade: CUT_FADE_SECONDS });
		return;
	}
	groups.set(group, handle);
}
/** Combines several playbacks into one handle covering all of them. */
function combineHandles(handles) {
	if (handles.length === 1) return handles[0];
	return {
		startTime: handles.length > 0 ? Math.min(...handles.map((h) => h.startTime)) : 0,
		endTime: handles.length > 0 ? Math.max(...handles.map((h) => h.endTime)) : 0,
		stop(when, options) {
			for (const handle of handles) handle.stop(when, options);
		}
	};
}
/**
* Schedules an attack→decay→release envelope on an AudioParam, ramping between
* \`base\` and \`peak\` rather than assuming 0 is the floor — gain envelopes use
* base=0, filter envelopes use base=the resting cutoff. Without \`gateEnd\` the
* shape is percussive (release starts as soon as the decay lands); with it,
* the envelope holds at its sustain level until the gate closes, which is what
* gives pattern events their note length. Returns the absolute time the
* envelope finishes (fully released) plus a function that evaluates the shape,
* so a stopped voice can fade from wherever its envelope actually is.
*/
function scheduleEnvelope(param, startTime, base, peak, attack, decay, sustainFraction, release, gateEnd, curve = "lin") {
	const sustainValue = base + (peak - base) * sustainFraction;
	const level = (v) => curve === "exp" ? Math.max(v, EXP_RAMP_FLOOR) : v;
	const ramp = (v, t) => curve === "exp" ? param.exponentialRampToValueAtTime(level(v), t) : param.linearRampToValueAtTime(v, t);
	param.setValueAtTime(level(base), startTime);
	const attackEnd = startTime + attack;
	if (attack > 0) ramp(peak, attackEnd);
	else param.setValueAtTime(level(peak), startTime);
	const decayEnd = attackEnd + decay;
	if (decay > 0) ramp(sustainValue, decayEnd);
	else param.setValueAtTime(level(sustainValue), decayEnd);
	const releaseStart = gateEnd !== void 0 ? Math.max(decayEnd, gateEnd) : decayEnd;
	if (releaseStart > decayEnd) param.setValueAtTime(level(sustainValue), releaseStart);
	const releaseEnd = releaseStart + release;
	if (release > 0) ramp(base, releaseEnd);
	const lerp = (from, to, t, t0, t1) => from + (to - from) * (t - t0) / (t1 - t0);
	return {
		end: releaseEnd,
		valueAt(t) {
			if (t <= startTime) return base;
			if (t < attackEnd) return lerp(base, peak, t, startTime, attackEnd);
			if (t < decayEnd) return lerp(peak, sustainValue, t, attackEnd, decayEnd);
			if (t < releaseStart) return sustainValue;
			if (release > 0 && t < releaseEnd) return lerp(sustainValue, base, t, releaseStart, releaseEnd);
			return release > 0 ? base : sustainValue;
		}
	};
}
/**
* Gives an oscillator its waveform: a native type directly, a shaped waveform
* through a cached PeriodicWave. A context that cannot make periodic waves gets
* a sine (warned once) so the voice still sounds, as with a missing sample.
*/
function setOscillatorWave(ctx, oscillator, type) {
	if (!isShapedWave(type)) {
		oscillator.type = type;
		return;
	}
	const wave = oscillator.setPeriodicWave ? getShapedWave(ctx, type) : void 0;
	if (wave && oscillator.setPeriodicWave) oscillator.setPeriodicWave(wave);
	else oscillator.type = "sine";
}
function isNoiseType(soundType) {
	return soundType === "white" || soundType === "pink" || soundType === "brown";
}
/**
* Realizes a single voice against a real (or fake, for tests) AudioContext,
* starting at \`startTime\`. A sample voice whose buffer isn't decoded yet (or
* whose name was never registered) is silently skipped — samples.ts already
* warns once per name; call loadSamples() up front to avoid skipped voices on
* the first play.
*/
function playVoice(ctx, params, startTime, options = {}) {
	const output = options.output ?? ctx.destination;
	const usingSample = params.sampleName !== void 0;
	const sampleBuffer = usingSample ? getSampleBuffer(ctx, params.sampleName, params.sampleBank) : void 0;
	if (usingSample && sampleBuffer === void 0) {
		const skippedAt = Math.max(startTime + params.nudgeTime, 0);
		return {
			startTime: skippedAt,
			endTime: skippedAt,
			stop: () => void 0
		};
	}
	const voiceStart = Math.max(startTime + params.nudgeTime, 0);
	const gateEnd = params.duration !== void 0 && params.sustain > 0 ? voiceStart + params.duration : void 0;
	const gainNode = ctx.createGain();
	const gainEnvelope = scheduleEnvelope(gainNode.gain, voiceStart, 0, params.gainLevel * (params.velocity ?? 1), params.attack, params.decay, params.sustain, params.release, gateEnd);
	const gainReleaseEnd = gainEnvelope.end;
	let filterReleaseEnd = gainReleaseEnd;
	let fmModulator;
	const source = usingSample || isNoiseType(params.soundType) ? ctx.createBufferSource() : ctx.createOscillator();
	if (usingSample) {
		const bufferSource = source;
		bufferSource.buffer = sampleBuffer;
		const baseNote = getSampleBaseNote(params.sampleName, params.sampleBank) ?? DEFAULT_SAMPLE_BASE_NOTE;
		const rate = params.pitch !== void 0 ? noteToFrequency(params.pitch) / noteToFrequency(baseNote) : 1;
		bufferSource.playbackRate.setValueAtTime(rate, voiceStart);
	} else if (isNoiseType(params.soundType)) {
		const bufferSource = source;
		const audibleSeconds = Math.max(gainReleaseEnd - voiceStart, .05);
		const bufferDuration = Math.min(audibleSeconds, MAX_NOISE_BUFFER_SECONDS);
		bufferSource.buffer = buildNoiseBuffer(ctx, params.soundType, bufferDuration, contextRandom(ctx, \`noise|\${params.soundType}|\${startTime}\`));
		bufferSource.loop = audibleSeconds > bufferDuration;
	} else {
		const oscillator = source;
		setOscillatorWave(ctx, oscillator, params.soundType);
		const targetFreq = params.pitch !== void 0 ? noteToFrequency(params.pitch) : DEFAULT_OSCILLATOR_FREQUENCY;
		const curve = buildPitchCurve(params, voiceStart);
		applyPitchCurve(oscillator.frequency, targetFreq, curve);
		if (params.fmIndex !== void 0 && params.fmIndex > 0) fmModulator = connectFm(ctx, oscillator, targetFreq, curve, params, voiceStart);
	}
	let tail = source;
	if (params.filterCutoff !== void 0) {
		const filter = ctx.createBiquadFilter();
		filter.type = "lowpass";
		filterReleaseEnd = scheduleEnvelope(filter.frequency, voiceStart, params.filterCutoff, params.filterCutoff + params.filterEnvAmount, params.filterAttack, params.filterDecay, params.filterSustain, params.filterRelease, gateEnd).end;
		tail.connect(filter);
		tail = filter;
	}
	const voiceEnd = Math.max(gainReleaseEnd, filterReleaseEnd) + STOP_TAIL_SECONDS;
	if (params.hpfCutoff !== void 0) {
		const hpf = ctx.createBiquadFilter();
		hpf.type = "highpass";
		hpf.frequency.setValueAtTime(params.hpfCutoff, voiceStart);
		tail.connect(hpf);
		tail = hpf;
	}
	const stoppables = [source];
	if (fmModulator) stoppables.push(fmModulator);
	if (params.phaserRate !== void 0) tail = connectPhaser(ctx, tail, params.phaserRate, voiceStart, voiceEnd, stoppables);
	tail.connect(gainNode);
	connectEffectSends(ctx, output, connectOutput(ctx, output, gainNode, params, voiceStart), params, voiceStart);
	source.start(voiceStart);
	source.stop(voiceEnd);
	if (fmModulator) {
		fmModulator.start(voiceStart);
		fmModulator.stop(voiceEnd);
	}
	const handle = {
		startTime: voiceStart,
		endTime: voiceEnd,
		stop(when = ctx.currentTime, stopOptions = {}) {
			const stopAt = Math.max(when, 0);
			if (stopAt >= voiceEnd) return;
			const fade = Math.max(stopOptions.fade ?? DEFAULT_STOP_FADE_SECONDS, 0);
			const gain = gainNode.gain;
			let silentAt = stopAt;
			if (gain.cancelScheduledValues) {
				gain.cancelScheduledValues(stopAt);
				gain.setValueAtTime(gainEnvelope.valueAt(stopAt), stopAt);
				if (fade > 0 && gain.setTargetAtTime) {
					gain.setTargetAtTime(0, stopAt, fade / STOP_FADE_TIME_CONSTANTS);
					silentAt = stopAt + fade;
				} else if (fade > 0) {
					gain.linearRampToValueAtTime(0, stopAt + fade);
					silentAt = stopAt + fade;
				} else gain.setValueAtTime(0, stopAt);
			}
			for (const stoppable of stoppables) stoppable.stop(Math.min(silentAt, voiceEnd));
		}
	};
	if (params.cutGroup !== void 0) claimCutGroup(ctx, output, params.cutGroup, handle);
	return handle;
}
/**
* Adds an FM modulator to a carrier oscillator: a second oscillator at
* \`fmHarmonicity\` × the carrier's frequency feeds a depth gain whose output is
* added to the carrier's frequency. The depth is index × modulator frequency in
* Hz, so brightness follows pitch, and it follows the carrier's pitch curve
* (slide, pitch envelope, steps) exactly because all three are driven by the
* same ratios. An optional envelope gain shapes the depth over the note. The
* returned modulator still has to be started and stopped by the caller, with
* the carrier's own window.
*/
function connectFm(ctx, carrier, carrierHz, curve, params, voiceStart) {
	const harmonicity = params.fmHarmonicity ?? 1;
	const index = params.fmIndex;
	const modulator = ctx.createOscillator();
	setOscillatorWave(ctx, modulator, params.fmWave ?? "sine");
	applyPitchCurve(modulator.frequency, carrierHz * harmonicity, curve);
	const depth = ctx.createGain();
	applyPitchCurve(depth.gain, carrierHz * harmonicity * index, curve);
	modulator.connect(depth);
	if (params.fmAttack !== void 0 || params.fmDecay !== void 0 || params.fmSustain !== void 0 || params.fmRelease !== void 0) {
		const sustain = params.fmSustain ?? (params.fmDecay !== void 0 ? 0 : 1);
		const envelope = ctx.createGain();
		scheduleEnvelope(envelope.gain, voiceStart, 0, 1, params.fmAttack ?? 0, params.fmDecay ?? 0, sustain, params.fmRelease ?? 0, params.duration !== void 0 && sustain > 0 ? voiceStart + params.duration : void 0, params.fmEnvCurve ?? "exp");
		depth.connect(envelope);
		envelope.connect(carrier.frequency);
	} else depth.connect(carrier.frequency);
	return modulator;
}
/**
* Inserts a 4-stage series allpass phaser: one LFO drives every stage's
* frequency together through a shared depth gain, so the notches sweep in
* lockstep rather than independently. Returns the new tail to connect onward.
*/
function connectPhaser(ctx, input, rateHz, voiceStart, voiceEnd, stoppables) {
	const lfo = ctx.createOscillator();
	lfo.type = "sine";
	lfo.frequency.setValueAtTime(rateHz, voiceStart);
	const depth = ctx.createGain();
	depth.gain.setValueAtTime(PHASER_DEPTH_HZ, voiceStart);
	lfo.connect(depth);
	let tail = input;
	for (let i = 0; i < PHASER_STAGE_COUNT; i++) {
		const stage = ctx.createBiquadFilter();
		stage.type = "allpass";
		stage.frequency.setValueAtTime(PHASER_CENTER_HZ, voiceStart);
		depth.connect(stage.frequency);
		tail.connect(stage);
		tail = stage;
	}
	lfo.start(voiceStart);
	lfo.stop(voiceEnd);
	stoppables.push(lfo);
	return tail;
}
/** Routes finalNode through a fresh send gain at \`level\`, into \`target\`. */
function connectSend(ctx, finalNode, target, level, voiceStart) {
	const send = ctx.createGain();
	send.gain.setValueAtTime(level, voiceStart);
	finalNode.connect(send);
	send.connect(target);
}
/**
* Sends the finished voice to its orbit's shared reverb/delay buses (see
* effects.ts) when room/delay levels are set — post-placement, so the wet
* signal follows pan/channels like the dry signal does. No sends, no orbit
* bus lookup at all, when neither level is set.
*/
function connectEffectSends(ctx, output, finalNode, params, voiceStart) {
	const hasRoom = params.roomLevel !== void 0 && params.roomLevel > 0;
	const hasDelay = params.delayLevel !== void 0 && params.delayLevel > 0;
	if (!hasRoom && !hasDelay) return;
	const bus = getOrbitBus(ctx, params.orbit ?? DEFAULT_ORBIT, output);
	if (hasRoom) {
		bus.setRoomSize(params.roomSize);
		connectSend(ctx, finalNode, bus.reverbInput, params.roomLevel, voiceStart);
	}
	if (hasDelay) {
		bus.setDelay(params.delayTime, params.delayFeedback, Math.max(voiceStart, ctx.currentTime));
		connectSend(ctx, finalNode, bus.delayInput, params.delayLevel, voiceStart);
	}
}
/**
* Routes the enveloped voice to the destination: through per-speaker gains
* into a channel merger when channelGains is set (folded down as far as the
* destination requires), through a stereo panner when pan is set, or straight
* through otherwise. On a destination widened by enableMultichannel(), the
* plain path also goes through a two-channel merger — a bare mono connect
* would land in the front-left speaker only under discrete interpretation.
*/
function connectOutput(ctx, output, gainNode, params, voiceStart) {
	const available = output.channelCount ?? 2;
	let placement = params.channelGains?.slice(0, MAX_CHANNELS);
	if (placement !== void 0 && placement.length === 0) placement = void 0;
	if (placement === void 0 && params.pan !== void 0) {
		const panner = ctx.createStereoPanner();
		panner.pan.setValueAtTime(params.pan, voiceStart);
		gainNode.connect(panner);
		panner.connect(output);
		return panner;
	}
	if (placement === void 0) {
		if (available <= 2) {
			gainNode.connect(output);
			return gainNode;
		}
		placement = [1, 1];
	}
	while (placement.length < 2) placement.push(0);
	const gains = foldChannelGains(placement, available);
	const merger = ctx.createChannelMerger(gains.length);
	gains.forEach((level, channel) => {
		if (level > 0) {
			const channelGain = ctx.createGain();
			channelGain.gain.setValueAtTime(level, voiceStart);
			gainNode.connect(channelGain);
			channelGain.connect(merger, 0, channel);
		}
	});
	merger.connect(output);
	return merger;
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/scheduler.js
var DEFAULT_BPM = 120;
var SECONDS_PER_CYCLE_AT_1_BPM = 240;
var LOOKAHEAD_SECONDS = .3;
var TICK_MS = 100;
var START_LATENCY_SECONDS = .1;
var WINDOW_GRID = 10080;
var defaultTimer = {
	setInterval: (callback, ms) => setInterval(callback, ms),
	clearInterval: (handle) => clearInterval(handle)
};
var sharedContext;
function getSharedContext() {
	if (!sharedContext) sharedContext = new AudioContext();
	return sharedContext;
}
function cycleSecondsFor(bpm, cps) {
	if (cps !== void 0) {
		if (bpm !== void 0) throw new Error("Pass either bpm or cps, not both");
		if (!(cps > 0)) throw new Error(\`cps must be positive, got \${cps}\`);
		return 1 / cps;
	}
	if (bpm !== void 0) {
		if (!(bpm > 0)) throw new Error(\`bpm must be positive, got \${bpm}\`);
		return SECONDS_PER_CYCLE_AT_1_BPM / bpm;
	}
	return SECONDS_PER_CYCLE_AT_1_BPM / DEFAULT_BPM;
}
/**
* Turns every event onset in \`span\` into a pending voice without touching the
* audio context, so a caller can inspect or reorder them before booking. When
* \`gated\`, each voice's envelope holds until its event's share of the cycle
* ends (note length); otherwise envelopes run their percussive course.
*/
function collectOnsets(pattern, span, patternStartTime, cycleSeconds, gated) {
	const voices = [];
	for (const hap of pattern.query(span)) {
		if (!hap.whole || !hap.whole.begin.eq(hap.part.begin)) continue;
		const startTime = patternStartTime + hap.whole.begin.toNumber() * cycleSeconds;
		const eventSeconds = hap.whole.end.sub(hap.whole.begin).toNumber() * cycleSeconds;
		const legato = hap.value.legato;
		const patch = legato !== void 0 ? {
			duration: eventSeconds * legato,
			...hap.value
		} : gated ? {
			duration: eventSeconds,
			...hap.value
		} : hap.value;
		voices.push({
			startTime,
			params: resolveParams(patch)
		});
	}
	return voices;
}
/** Realizes every event onset in \`span\` as a voice on the context's clock. */
function scheduleSpan(ctx, pattern, span, patternStartTime, cycleSeconds, gated, output) {
	return collectOnsets(pattern, span, patternStartTime, cycleSeconds, gated).map((voice) => playVoice(ctx, voice.params, voice.startTime, output));
}
/**
* Plays one cycle's worth of the pattern as a one-shot. Ungated by default —
* envelopes stay percussive, exactly like the 0.1.x SFX behaviour — or pass
* \`{ gated: true }\` to hold each event for its own share of the cycle, like
* loop(), which previews exactly what one looped cycle will sound like.
*/
function playPattern(pattern, options = {}) {
	const ctx = options.ctx ?? getSharedContext();
	const cycleSeconds = cycleSecondsFor(options.bpm, options.cps);
	const start = options.when ?? ctx.currentTime;
	const handles = scheduleSpan(ctx, pattern, {
		begin: new Fraction(0),
		end: new Fraction(1)
	}, start, cycleSeconds, options.gated ?? false, { output: options.output });
	return combineHandles(handles.length > 0 ? handles : [emptyHandle(start)]);
}
function emptyHandle(at) {
	return {
		startTime: at,
		endTime: at,
		stop: () => void 0
	};
}
/**
* Loops the pattern indefinitely using the standard two-clock approach: a
* coarse timer tick queries the pattern for the window between what's already
* scheduled and a short lookahead past the audio clock, and schedules those
* voices at exact audio-clock times.
*/
function loopPattern(pattern, options = {}) {
	const ctx = options.ctx ?? getSharedContext();
	const cycleSeconds = cycleSecondsFor(options.bpm, options.cps);
	const timer = options.timer ?? defaultTimer;
	const startTime = ctx.currentTime + START_LATENCY_SECONDS;
	let scheduledUntil = new Fraction(0);
	let live = [];
	const tick = () => {
		const horizonCycles = (ctx.currentTime + LOOKAHEAD_SECONDS - startTime) / cycleSeconds;
		const horizon = new Fraction(Math.floor(horizonCycles * WINDOW_GRID), WINDOW_GRID);
		if (horizon.lte(scheduledUntil)) return;
		live = live.filter((handle) => handle.endTime > ctx.currentTime);
		live.push(...scheduleSpan(ctx, pattern, {
			begin: scheduledUntil,
			end: horizon
		}, startTime, cycleSeconds, true, { output: options.output }));
		scheduledUntil = horizon;
	};
	tick();
	const handle = timer.setInterval(tick, TICK_MS);
	return { stop(stopOptions = {}) {
		timer.clearInterval(handle);
		if (stopOptions.voices === "cut") {
			for (const voice of live) voice.stop(ctx.currentTime, { fade: stopOptions.fade });
			live = [];
		}
	} };
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/masterBus.js
var DEFAULTS = {
	threshold: -2,
	knee: 0,
	ratio: 20,
	attack: .003,
	release: .1,
	compensate: true
};
/** The linear gain that cancels the compressor's automatic makeup for a hard knee. */
function makeupCompensation(thresholdDb, ratio) {
	if (!(thresholdDb < 0) || !(ratio > 1)) return 1;
	return (1 / 10 ** ((thresholdDb + (0 - thresholdDb) / ratio) / 20)) ** -.6;
}
/**
* Creates a master bus: voices play into \`bus.input\`, pass a gain stage and a
* limiter, and reach \`output\` (the speakers by default). Undertone writes
* straight to the destination otherwise, so a dense mix can peak near or above
* full scale; routing it through this keeps it in range.
*
* Nothing is created until you call this, and it is an ordinary object you
* hold, so a game with several mix groups can make one per group. The limiter
* is skipped, with a warning, when the output has more than two channels (a
* dynamics compressor only handles stereo, so it would collapse a surround
* mix) or when the context has no \`createDynamicsCompressor\`; the gain stage
* still works.
*/
function createMasterBus(ctx, options = {}) {
	const output = options.output ?? ctx.destination;
	const level = options.gain ?? 1;
	if (!(level >= 0)) throw new Error(\`createMasterBus() gain must not be negative, got \${level}\`);
	const input = ctx.createGain();
	input.gain.setValueAtTime(level, ctx.currentTime);
	const limiter = options.limiter ?? true;
	if (limiter === false) {
		input.connect(output);
		return { input };
	}
	const channels = output.channelCount ?? 2;
	if (channels > 2) {
		warnOnce$1("master-bus-surround", \`undertone: the master bus limiter is skipped because the output has \${channels} channels; a compressor would fold it to stereo.\`);
		input.connect(output);
		return { input };
	}
	if (!ctx.createDynamicsCompressor) {
		warnOnce$1("master-bus-no-compressor", "undertone: this audio context has no createDynamicsCompressor(), so the master bus has no limiter.");
		input.connect(output);
		return { input };
	}
	const settings = {
		...DEFAULTS,
		...limiter === true ? {} : limiter
	};
	const compressor = ctx.createDynamicsCompressor();
	compressor.threshold.setValueAtTime(settings.threshold, ctx.currentTime);
	compressor.knee.setValueAtTime(settings.knee, ctx.currentTime);
	compressor.ratio.setValueAtTime(settings.ratio, ctx.currentTime);
	compressor.attack.setValueAtTime(settings.attack, ctx.currentTime);
	compressor.release.setValueAtTime(settings.release, ctx.currentTime);
	input.connect(compressor);
	if (settings.compensate) {
		const makeup = ctx.createGain();
		makeup.gain.setValueAtTime(makeupCompensation(settings.threshold, settings.ratio), ctx.currentTime);
		compressor.connect(makeup);
		makeup.connect(output);
	} else compressor.connect(output);
	return {
		input,
		compressor
	};
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/render.js
var DEFAULT_SAMPLE_RATE = 48e3;
var CHANNEL_COUNTS = [
	1,
	2,
	4,
	6,
	8
];
function defaultContext(init) {
	const Offline = globalThis.OfflineAudioContext;
	if (!Offline) throw new Error("renderToBuffer needs OfflineAudioContext, which is not available here; pass a \`context\` factory");
	return new Offline(init.numberOfChannels, init.length, init.sampleRate);
}
function requirePositive(name, value) {
	if (!(value > 0) || !Number.isFinite(value)) throw new Error(\`\${name} must be positive, got \${value}\`);
}
/** Adds the tail's samples onto the start of a pass-length copy, so a looped file has no gap at the seam. */
function foldTail(ctx, rendered, passLength) {
	const folded = ctx.createBuffer(rendered.numberOfChannels, passLength, rendered.sampleRate);
	for (let c = 0; c < rendered.numberOfChannels; c++) {
		const source = rendered.getChannelData(c);
		const target = folded.getChannelData(c);
		target.set(source.subarray(0, passLength));
		for (let i = passLength; i < source.length; i++) target[(i - passLength) % passLength] += source[i];
	}
	return folded;
}
/**
* Renders a pattern to an audio buffer with no real-time clock: every event is
* booked up front on an offline context, so the same pattern, tempo and \`seed\`
* give the same samples on the same engine. Pass the result to \`encodeWav\` to
* write a file.
*
* Room size is fixed per orbit for the whole render (the last one booked wins),
* because a reverb's impulse response cannot be scheduled.
*/
async function renderToBuffer(pattern, options = {}) {
	if (options.cycles !== void 0 && options.seconds !== void 0) throw new Error("Pass either cycles or seconds, not both");
	const channels = options.channels ?? 2;
	if (!CHANNEL_COUNTS.includes(channels)) throw new Error(\`channels must be 1, 2, 4, 6 or 8, got \${channels}\`);
	const sampleRate = options.sampleRate ?? DEFAULT_SAMPLE_RATE;
	requirePositive("sampleRate", sampleRate);
	const tail = options.tail ?? 0;
	if (!(tail >= 0) || !Number.isFinite(tail)) throw new Error(\`tail must be zero or more seconds, got \${tail}\`);
	const cycleSeconds = cycleSecondsFor(options.bpm, options.cps);
	let cycles;
	let passSeconds;
	if (options.seconds !== void 0) {
		requirePositive("seconds", options.seconds);
		passSeconds = options.seconds;
		cycles = Math.ceil(passSeconds / cycleSeconds);
	} else {
		cycles = options.cycles ?? 1;
		if (!Number.isInteger(cycles) || cycles < 1) throw new Error(\`cycles must be a positive whole number, got \${cycles}\`);
		passSeconds = cycles * cycleSeconds;
	}
	const passLength = Math.max(1, Math.round(passSeconds * sampleRate));
	const length = Math.max(1, Math.round((passSeconds + tail) * sampleRate));
	const ctx = (options.context ?? defaultContext)({
		numberOfChannels: channels,
		length,
		sampleRate
	});
	if (channels > 2) enableMultichannel(ctx);
	seedContext(ctx, options.seed ?? 0);
	const output = options.master === false ? void 0 : createMasterBus(ctx, options.master === true ? {} : options.master).input;
	const gated = options.gated ?? true;
	const voices = [];
	for (let k = 0; k < cycles; k++) {
		const span = {
			begin: new Fraction(k),
			end: new Fraction(k + 1)
		};
		for (const voice of collectOnsets(pattern, span, 0, cycleSeconds, gated)) if (options.seconds === void 0 || voice.startTime < passSeconds) voices.push(voice);
	}
	const sampleKeys = /* @__PURE__ */ new Set();
	for (const { params } of voices) if (params.sampleName !== void 0) {
		const key = resolveRegisteredKey(params.sampleName, params.sampleBank);
		if (key !== void 0) sampleKeys.add(key);
	}
	await loadSamples(ctx, [...sampleKeys]);
	voices.sort((a, b) => a.startTime + a.params.nudgeTime - (b.startTime + b.params.nudgeTime));
	for (const voice of voices) playVoice(ctx, voice.params, voice.startTime, { output });
	const rendered = await ctx.startRendering();
	return options.wrap && tail > 0 ? foldTail(ctx, rendered, passLength) : rendered;
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/types.js
/** Runtime companion to SoundType, for code that needs to check membership (s()/.s()/.bank()). */
var SOUND_TYPES = [
	"sine",
	"triangle",
	"square",
	"sawtooth",
	"halfsine",
	"abssine",
	"pulsesine",
	"white",
	"pink",
	"brown"
];
function isSoundType(word) {
	return SOUND_TYPES.includes(word);
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/pattern.js
var MODULATOR_WAVES = [
	"sine",
	"triangle",
	"square",
	"sawtooth",
	"halfsine",
	"abssine",
	"pulsesine"
];
/** True when the hap's part contains the event's onset, i.e. it should trigger. */
function hasOnset(hap) {
	return hap.whole !== void 0 && hap.whole.begin.eq(hap.part.begin);
}
function intersect(a, b) {
	const begin = a.begin.max(b.begin);
	const end = a.end.min(b.end);
	return begin.lt(end) ? {
		begin,
		end
	} : void 0;
}
/** Splits a span at cycle boundaries so per-cycle constructs can reason one cycle at a time. */
function splitIntoCycles(span) {
	const spans = [];
	let begin = span.begin;
	while (begin.lt(span.end)) {
		const end = begin.nextSam().min(span.end);
		spans.push({
			begin,
			end
		});
		begin = end;
	}
	return spans;
}
function mapSpan(span, fn) {
	return {
		begin: fn(span.begin),
		end: fn(span.end)
	};
}
function mapHapTime(hap, fn) {
	return {
		whole: hap.whole && mapSpan(hap.whole, fn),
		part: mapSpan(hap.part, fn),
		value: hap.value
	};
}
/**
* A pattern is a function from a timespan (in cycles) to the events overlapping
* it. Patterns are immutable: every combinator returns a new Pattern wrapping
* the old query, so a partially-built pattern is always safe to branch or reuse.
*/
var Pattern = class Pattern {
	query;
	constructor(query) {
		this.query = query;
	}
	/** Transforms every event value, keeping the pattern's structure. */
	fmap(fn) {
		return new Pattern((span) => this.query(span).map((hap) => ({
			...hap,
			value: fn(hap.value)
		})));
	}
	withTime(queryTime, hapTime) {
		return new Pattern((span) => this.query(mapSpan(span, queryTime)).map((hap) => mapHapTime(hap, hapTime)));
	}
	/** Speeds the pattern up: \`fast(2)\` squeezes two cycles into every one. */
	fast(factor) {
		const f = Fraction.from(factor);
		if (f.n <= 0) throw new Error(\`fast() factor must be positive, got \${factor}\`);
		return this.withTime((t) => t.mul(f), (t) => t.div(f));
	}
	/** Slows the pattern down: \`slow(2)\` stretches one cycle over two. */
	slow(factor) {
		const f = Fraction.from(factor);
		if (f.n <= 0) throw new Error(\`slow() factor must be positive, got \${factor}\`);
		return this.withTime((t) => t.div(f), (t) => t.mul(f));
	}
	/** Reverses each cycle in time (cycle-local mirror, the classic \`rev\`). */
	rev() {
		return new Pattern((span) => splitIntoCycles(span).flatMap((cycleSpan) => {
			const cycle = cycleSpan.begin.sam();
			const mirror = (t) => cycle.add(cycle.add(ONE).sub(t));
			const reflect = (s) => ({
				begin: mirror(s.end),
				end: mirror(s.begin)
			});
			return this.query(reflect(cycleSpan)).map((hap) => ({
				whole: hap.whole && reflect(hap.whole),
				part: reflect(hap.part),
				value: hap.value
			}));
		}));
	}
	/** Applies \`fn\` to the pattern on every nth cycle (cycles 0, n, 2n, ...). */
	every(n, fn) {
		if (!Number.isInteger(n) || n <= 0) throw new Error(\`every() cycle count must be a positive integer, got \${n}\`);
		const transformed = fn(this);
		return new Pattern((span) => splitIntoCycles(span).flatMap((cycleSpan) => {
			return ((cycleSpan.begin.floor() % n + n) % n === 0 ? transformed : this).query(cycleSpan);
		}));
	}
	/**
	* Distributes the pattern over a euclidean rhythm: \`pulses\` onsets spread as
	* evenly as possible across \`steps\` slots per cycle (Bjorklund's algorithm),
	* optionally rotated left by \`rotation\` slots. The whole pattern is squeezed
	* into each onset slot, which for single-value patterns matches Strudel's
	* \`"x(3,8)"\` exactly.
	*/
	euclid(pulses, steps, rotation = 0) {
		return seq(...rotate(bjorklund(pulses, steps), rotation).map((on) => on ? this : silence));
	}
	withPatch(patch) {
		return this.fmap((value) => ({
			...value,
			...patch
		}));
	}
	/**
	* Applies a whole instrument at once: merges a plain \`ControlPatch\` (such as
	* one from fmVoice() or fmPresets, or loaded from saved data) into every
	* event. Fields the patch sets overwrite the events', so call it before the
	* per-note controls you want to win — \`note('e5 g5').voice(bell).gain(0.2)\`.
	*/
	voice(patch) {
		return this.withPatch(patch);
	}
	/**
	* Merges a control whose value may itself be patterned in time: \`input\` is
	* either a plain number (applied uniformly, like withPatch) or a
	* mini-notation string sampled per event. Structure comes from \`this\` —
	* for each of its haps, the control is queried at the hap's own onset time
	* and whichever control step covers that instant supplies the value; a rest
	* (\`~\`) in the control at that instant leaves the key unset for that hap.
	* \`validate\`/\`transform\` run once per distinct literal in the control
	* string, at build time (same eager-validation timing as note()'s pitch
	* parsing), before any query happens.
	*/
	withControlPattern(key, input, options) {
		const transform = options?.transform ?? ((v) => v);
		const control = numberPattern(input, options?.validate).fmap(transform);
		return new Pattern((span) => {
			const haps = this.query(span);
			if (haps.length === 0) return haps;
			let minT = haps[0].whole?.begin ?? haps[0].part.begin;
			let maxT = minT;
			for (const hap of haps) {
				const t = hap.whole?.begin ?? hap.part.begin;
				if (t.lt(minT)) minT = t;
				if (t.gt(maxT)) maxT = t;
			}
			const controlHaps = control.query({
				begin: minT,
				end: maxT.add(ONE)
			});
			return haps.map((hap) => {
				const t = hap.whole?.begin ?? hap.part.begin;
				const covering = controlHaps.find((c) => c.part.begin.lte(t) && t.lt(c.part.end));
				return covering === void 0 ? hap : {
					...hap,
					value: {
						...hap.value,
						[key]: covering.value
					}
				};
			});
		});
	}
	/**
	* Sets/overrides the oscillator waveform or noise type across all events,
	* clearing any sample name set by .s() — sampleName otherwise takes
	* precedence over soundType in the engine, so without this a prior .s()
	* would keep playing its sample silently through a later .sound() call.
	*/
	sound(type) {
		return this.withPatch({
			soundType: type,
			sampleName: void 0
		});
	}
	/**
	* Sets the voice to a synth SoundType or a registered sample name — a synth
	* type behaves exactly like sound(); anything else becomes a sample name
	* (see samples.ts's registerSample()), clearing any previous sample name or
	* synth type respectively so the two never both apply at once.
	*/
	s(name) {
		return isSoundType(name) ? this.withPatch({
			soundType: name,
			sampleName: void 0
		}) : this.withPatch({
			sampleName: name,
			soundType: void 0
		});
	}
	/** Bank prefix for sample lookup — tried as \`\${name}_\${sampleName}\` before falling back to bare \`sampleName\`. */
	bank(name) {
		return this.withPatch({ sampleBank: name });
	}
	/**
	* Resolves scale-degree events from n() into real pitches: \`spec\` is a scale
	* string like \`"D5:minor"\`. Events without a \`degree\` (already pitched via
	* note(), or unpitched noise from sound()) pass through unchanged.
	*/
	scale(spec) {
		const parsed = parseScale(spec);
		return this.fmap((value) => {
			if (value.degree === void 0) return value;
			const { degree, ...rest } = value;
			return {
				...rest,
				pitch: midiToFrequency(degreeToMidi(parsed, degree))
			};
		});
	}
	/**
	* Expands chord-symbol events from chord() into simultaneous note events —
	* one chord onset becomes N notes sharing the same whole/part, exactly the
	* shape stack()ed chords already produce downstream (the scheduler/engine
	* need no changes at all to play them). Events without a \`chord\` (already
	* pitched via note()/n()) pass through unchanged.
	*/
	voicing(options) {
		const cache = /* @__PURE__ */ new Map();
		return new Pattern((span) => this.query(span).flatMap((hap) => {
			const { chord: symbol, ...rest } = hap.value;
			if (symbol === void 0) return [hap];
			let pitches = cache.get(symbol);
			if (pitches === void 0) {
				pitches = voicingPitches(symbol, options);
				cache.set(symbol, pitches);
			}
			return pitches.map((midi) => ({
				...hap,
				value: {
					...rest,
					pitch: midiToFrequency(midi)
				}
			}));
		}));
	}
	/** Amplitude envelope attack time, in seconds. Accepts a mini-notation string to pattern it. */
	attack(seconds) {
		return this.withControlPattern("attack", seconds);
	}
	/** Amplitude envelope decay time, in seconds. Accepts a mini-notation string to pattern it. */
	decay(seconds) {
		return this.withControlPattern("decay", seconds);
	}
	/**
	* Fraction (0-1) of gain the decay stage settles to before release.
	* Accepts a mini-notation string to pattern it.
	*/
	sustain(level) {
		return this.withControlPattern("sustain", level);
	}
	/** Amplitude envelope release time, in seconds. Accepts a mini-notation string to pattern it. */
	release(seconds) {
		return this.withControlPattern("release", seconds);
	}
	/** Peak amplitude (0-1). Accepts a mini-notation string to pattern it. */
	gain(level) {
		return this.withControlPattern("gainLevel", level);
	}
	/**
	* Base lowpass cutoff in Hz. Creates a filter stage; omit entirely to skip
	* filtering. Accepts a mini-notation string to pattern it.
	*/
	lpf(hz) {
		return this.withControlPattern("filterCutoff", hz);
	}
	/** Hz the filter envelope adds on top of lpf() at its peak. Accepts a mini-notation string. */
	lpenv(hzAmount) {
		return this.withControlPattern("filterEnvAmount", hzAmount);
	}
	/** Filter envelope attack time, in seconds. Accepts a mini-notation string to pattern it. */
	lpa(seconds) {
		return this.withControlPattern("filterAttack", seconds);
	}
	/** Filter envelope decay time, in seconds. Accepts a mini-notation string to pattern it. */
	lpd(seconds) {
		return this.withControlPattern("filterDecay", seconds);
	}
	/**
	* Fraction (0-1) between lpf() and its envelope peak the decay stage settles
	* to. Accepts a mini-notation string to pattern it.
	*/
	lps(level) {
		return this.withControlPattern("filterSustain", level);
	}
	/** Filter envelope release time, in seconds. Accepts a mini-notation string to pattern it. */
	lpr(seconds) {
		return this.withControlPattern("filterRelease", seconds);
	}
	/**
	* Pitch glide (portamento): starts an octave above the target note and
	* slides down. Accepts a mini-notation string to pattern it.
	*/
	slide(seconds) {
		return this.withControlPattern("slideTime", seconds);
	}
	/**
	* FM modulation index (Strudel's \`fm\`): the modulator swings the carrier's
	* frequency by index × the modulator's frequency, so the sound is equally
	* bright at every pitch. 0 turns it off. Synth voices only. Accepts a
	* mini-notation string to pattern it.
	*/
	fm(index) {
		return this.withControlPattern("fmIndex", index, { validate: (v) => {
			if (v < 0) throw new Error(\`fm() must not be negative, got \${v}\`);
		} });
	}
	/** Alias of fm() under Strudel's \`fmi\` name. */
	fmi(index) {
		return this.fm(index);
	}
	/**
	* FM harmonicity (Strudel's \`fmh\`): the modulator's frequency as a multiple of
	* the carrier's. Whole numbers give harmonic tones; fractions such as 3.5 or
	* 2.76 give bells and metal. Accepts a mini-notation string to pattern it.
	*/
	fmh(ratio) {
		return this.withControlPattern("fmHarmonicity", ratio, { validate: (v) => {
			if (!(v > 0)) throw new Error(\`fmh() must be positive, got \${v}\`);
		} });
	}
	/** Seconds for the FM depth to reach the full index. Accepts a mini-notation string. */
	fmattack(seconds) {
		return this.withControlPattern("fmAttack", seconds);
	}
	/** Seconds for the FM depth to fall to fmsustain() × the index (toward silence when fmsustain() is unset). Accepts a mini-notation string. */
	fmdecay(seconds) {
		return this.withControlPattern("fmDecay", seconds);
	}
	/** Fraction (0-1) of the index the FM depth settles to (default 1, or 0 when only fmdecay() is set). Accepts a mini-notation string. */
	fmsustain(level) {
		return this.withControlPattern("fmSustain", level);
	}
	/** Seconds for the FM depth to fall to 0 after the gate closes. Accepts a mini-notation string. */
	fmrelease(seconds) {
		return this.withControlPattern("fmRelease", seconds);
	}
	/** Ramp shape of the FM depth envelope: 'exp' (default, as in Strudel) or 'lin'. Not patternable. */
	fmenv(curve) {
		if (curve !== "lin" && curve !== "exp") throw new Error(\`fmenv() must be 'lin' or 'exp', got "\${String(curve)}"\`);
		return this.withPatch({ fmEnvCurve: curve });
	}
	/** The modulator's waveform: sine (default), triangle, square, sawtooth, or a shaped wave (halfsine, abssine, pulsesine). Not patternable. */
	fmwave(type) {
		if (!MODULATOR_WAVES.includes(type)) throw new Error(\`fmwave() must be one of \${MODULATOR_WAVES.join(", ")}, got "\${String(type)}"\`);
		return this.withPatch({ fmWave: type });
	}
	/**
	* Pitch envelope depth in semitones (Strudel's \`penv\`): each note starts that
	* far from its pitch (negative = below) and returns to it over pdecay().
	* Rising and falling sweeps alike. Synth voices only. Accepts a
	* mini-notation string to pattern it.
	*/
	penv(semitones) {
		return this.withControlPattern("pitchEnvAmount", semitones);
	}
	/** Seconds the pitch envelope takes to reach its offset (default 0: it starts there). Accepts a mini-notation string. */
	pattack(seconds) {
		return this.withControlPattern("pitchAttack", seconds);
	}
	/** Seconds the pitch envelope takes to return to the note (default 0.1). Accepts a mini-notation string. */
	pdecay(seconds) {
		return this.withControlPattern("pitchDecay", seconds);
	}
	/**
	* A frame-stepped pitch curve: semitone offsets from each note, one per frame
	* at \`rateHz\` (default 140, the frame rate of classic AdLib effects), holding
	* the last offset. Falling and rising sweeps, wobbles and trills are all
	* just arrays of numbers. Plain data, not patternable. Overrides penv()
	* and slide().
	*/
	pitchsteps(semitones, rateHz) {
		if (semitones.length === 0 || !semitones.every((v) => Number.isFinite(v))) throw new Error("pitchsteps() needs a non-empty array of finite semitone offsets");
		if (rateHz !== void 0 && !(rateHz > 0)) throw new Error(\`pitchsteps() rate must be positive, got \${rateHz}\`);
		return this.withPatch({
			pitchSteps: [...semitones],
			...rateHz !== void 0 ? { pitchStepRate: rateHz } : {}
		});
	}
	/**
	* Explicit gate length in seconds: the envelopes hold at their sustain level
	* for this long, then release — independent of the event's length in the
	* pattern, and also in a one-shot play(). Needs a sustain above 0 to hold.
	* Accepts a mini-notation string to pattern it.
	*/
	duration(seconds) {
		return this.withControlPattern("duration", seconds, { validate: (v) => {
			if (v < 0) throw new Error(\`duration() must not be negative, got \${v}\`);
		} });
	}
	/**
	* Gate length as a fraction of each event's own length (\`.legato(0.5)\` holds
	* half of it, \`.legato(1)\` all of it). Gates even in a one-shot play(), and
	* is overridden by an explicit duration(). Accepts a mini-notation string to
	* pattern it.
	*/
	legato(fraction) {
		return this.withControlPattern("legato", fraction, { validate: (v) => {
			if (v < 0) throw new Error(\`legato() must not be negative, got \${v}\`);
		} });
	}
	/**
	* Note strength: multiplies the peak amplitude only, so one instrument keeps
	* its timbre from a ghost note (0.3) to an accent (1). Accepts a
	* mini-notation string to pattern it.
	*/
	velocity(level) {
		return this.withControlPattern("velocity", level, { validate: (v) => {
			if (v < 0) throw new Error(\`velocity() must not be negative, got \${v}\`);
		} });
	}
	/**
	* Cut group (Strudel/Tidal \`cut\`): a new event in the same group stops the
	* previous one with a very short fade — a closed hi-hat choking an open one,
	* or a monophonic line retriggering. The same number on different patterns
	* shares one group. Not patternable, like orbit().
	*/
	cut(group) {
		if (!Number.isInteger(group) || group < 0) throw new Error(\`cut() must be a non-negative integer, got \${group}\`);
		return this.withPatch({ cutGroup: group });
	}
	/**
	* Start-time offset in seconds applied to every event when played. Accepts a
	* mini-notation string to pattern it.
	*/
	nudge(seconds) {
		return this.withControlPattern("nudgeTime", seconds);
	}
	/** Delays every event by \`seconds\` — an alias of nudge() under Strudel's name. */
	late(seconds) {
		return this.withControlPattern("nudgeTime", seconds);
	}
	/** Moves every event \`seconds\` earlier — the negative of late()/nudge(). */
	early(seconds) {
		return this.withControlPattern("nudgeTime", seconds, { transform: (v) => -v });
	}
	/**
	* Stereo position, -1 (hard left) to 1 (hard right). Accepts a mini-notation
	* string to pattern it; every literal in the string is range-checked.
	*/
	pan(position) {
		return this.withControlPattern("pan", position, { validate: (v) => {
			if (v < -1 || v > 1) throw new Error(\`pan() position must be between -1 and 1, got \${v}\`);
		} });
	}
	/**
	* Static highpass cutoff in Hz, in series after lpf(). Creates a filter
	* stage; omit entirely to skip it. Accepts a mini-notation string.
	*/
	hpf(hz) {
		return this.withControlPattern("hpfCutoff", hz);
	}
	/**
	* LFO rate in Hz driving a 4-stage allpass phaser. Creates the phaser stage;
	* omit entirely to skip it. Accepts a mini-notation string.
	*/
	phaser(rateHz) {
		return this.withControlPattern("phaserRate", rateHz);
	}
	/**
	* Reverb send level (0-1) to this voice's orbit bus (see orbit()). No send
	* at all when omitted. Accepts a mini-notation string.
	*/
	room(level) {
		return this.withControlPattern("roomLevel", level);
	}
	/**
	* Reverb decay character for the orbit's shared bus, roughly 1 (short) to
	* 10 (long) — see effects.ts's getOrbitBus(). Accepts a mini-notation
	* string.
	*/
	roomsize(size) {
		return this.withControlPattern("roomSize", size);
	}
	/**
	* Delay send level (0-1) to this voice's orbit bus (see orbit()). No send
	* at all when omitted. Accepts a mini-notation string.
	*/
	delay(level) {
		return this.withControlPattern("delayLevel", level);
	}
	/** Delay time in seconds for the orbit's shared delay bus. Accepts a mini-notation string. */
	delaytime(seconds) {
		return this.withControlPattern("delayTime", seconds);
	}
	/** Feedback (0-1) for the orbit's shared delay bus. Accepts a mini-notation string. */
	delayfeedback(amount) {
		return this.withControlPattern("delayFeedback", amount);
	}
	/**
	* Which shared effects bus (see effects.ts's getOrbitBus()) this voice's
	* room()/delay() sends target. Default 0. Every voice sending to the same
	* orbit shares one reverb and one delay line, so give a voice its own orbit
	* number when it needs a distinct room size or delay time from its
	* neighbours. Scalar only — not a mini-notation-patterned control.
	*/
	orbit(n) {
		if (!Number.isInteger(n) || n < 0) throw new Error(\`orbit() must be a non-negative integer, got \${n}\`);
		return this.withPatch({ orbit: n });
	}
	/**
	* Multichannel (up to 7.1) placement: per-speaker output gains in the order
	* FL, FR, C, LFE, SL, SR, RL, RR (1-8 entries). Takes precedence over
	* pan(). On destinations that can't address that many speakers (or without
	* enableMultichannel()), the voice folds down to stereo automatically.
	*/
	channels(gains) {
		if (gains.length < 1 || gains.length > MAX_CHANNELS) throw new Error(\`channels() takes 1-\${MAX_CHANNELS} gains, got \${gains.length}\`);
		for (const level of gains) if (!Number.isFinite(level) || level < 0) throw new Error(\`channels() gains must be finite and >= 0, got \${level}\`);
		return this.withPatch({ channelGains: [...gains] });
	}
	/**
	* Places the voice at an angle on the 7.1 speaker ring: 0° front-centre,
	* ±30° front, ±90° sides, ±150° rears, ±180° dead-behind — equal-power
	* panned between the two nearest speakers. Sugar for channels(surroundGains(angle)).
	*/
	surround(angleDegrees) {
		return this.withPatch({ channelGains: surroundGains(angleDegrees) });
	}
	/**
	* Juxtaposes the pattern with a transformed copy of itself: the original
	* plays hard left, \`fn(pattern)\` plays hard right — e.g. \`pat.jux(rev)\`.
	*/
	jux(fn) {
		return stack(this.pan(-1), fn(this).pan(1));
	}
	/**
	* Plays one cycle's worth of events as a one-shot. Envelopes are percussive
	* by default (0.1.x SFX behaviour) — pass \`{ gated: true }\` to hold each
	* event for its own share of the cycle instead, like loop(). Uses a
	* lazily-created shared AudioContext when none is passed — call from a
	* user gesture the first time (autoplay policy).
	*/
	play(options = {}) {
		return playPattern(this, options);
	}
	/** Loops the pattern until stop() is called on the returned handle. */
	loop(options = {}) {
		return loopPattern(this, options);
	}
	/**
	* Renders the pattern offline to an audio buffer, with no real-time clock and
	* a seeded random source, so the same pattern gives the same samples on the
	* same engine. Pass the result to \`encodeWav\` to write a file.
	*/
	render(options = {}) {
		return renderToBuffer(this, options);
	}
};
/** The empty pattern: querying it never returns events. */
var silence = new Pattern(() => []);
/** A pattern that repeats \`value\` once per cycle. */
function pure(value) {
	return new Pattern((span) => splitIntoCycles(span).map((part) => ({
		whole: {
			begin: part.begin.sam(),
			end: part.begin.nextSam()
		},
		part,
		value
	})));
}
var NUMBER_WORD_PATTERN = /^-?(\\d+(\\.\\d+)?|\\.\\d+)$/;
function parseNumberWord(word) {
	if (!NUMBER_WORD_PATTERN.test(word)) throw new Error(\`Invalid number in pattern: "\${word}"\`);
	return Number(word);
}
/**
* Builds a \`Pattern<number>\` from a scalar or a mini-notation string of numbers
* (e.g. \`".1 .2"\`, \`"<.25 .72>"\`) — the value side of a patterned control.
* \`validate\` runs once per distinct literal at build time, matching the eager
* validation timing note()/sound() already use for their own leaf words.
*/
function numberPattern(input, validate) {
	if (typeof input === "number") {
		validate?.(input);
		return pure(input);
	}
	return mini(input, (word) => {
		const value = parseNumberWord(word);
		validate?.(value);
		return value;
	});
}
/**
* Squeezes each cycle of \`pat\` into the window [winBegin, winEnd) of each cycle
* (both in [0, 1]). The building block for seq/timecat.
*/
function compress(winBegin, winEnd, pat) {
	const width = winEnd.sub(winBegin);
	if (width.n <= 0) return silence;
	return new Pattern((span) => splitIntoCycles(span).flatMap((cycleSpan) => {
		const cycle = cycleSpan.begin.sam();
		const window = {
			begin: cycle.add(winBegin),
			end: cycle.add(winEnd)
		};
		const clipped = intersect(cycleSpan, window);
		if (!clipped) return [];
		const toInner = (t) => cycle.add(t.sub(window.begin).div(width));
		const toOuter = (t) => window.begin.add(t.sub(cycle).mul(width));
		return pat.query(mapSpan(clipped, toInner)).map((hap) => mapHapTime(hap, toOuter));
	}));
}
/** Plays all patterns simultaneously (polyphony: chords, layers, parallel lines). */
function stack(...pats) {
	return new Pattern((span) => pats.flatMap((pat) => pat.query(span)));
}
/**
* Concatenates patterns within a single cycle, each taking \`weight\` of the
* cycle proportionally. \`seq\` is timecat with equal weights.
*/
function timecat(pairs) {
	for (const [weight] of pairs) if (!Number.isFinite(weight) || weight <= 0) throw new Error(\`timecat() weights must be positive, got \${weight}\`);
	if (pairs.length === 0) return silence;
	const total = pairs.reduce((sum, [weight]) => sum.add(Fraction.from(weight)), new Fraction(0));
	let pos = new Fraction(0);
	return stack(...pairs.map(([weight, pat]) => {
		const w = Fraction.from(weight);
		const begin = pos.div(total);
		pos = pos.add(w);
		return compress(begin, pos.div(total), pat);
	}));
}
/** Plays the given patterns one after another within each single cycle. */
function seq(...pats) {
	return timecat(pats.map((pat) => [1, pat]));
}
/** Plays one pattern per cycle, in rotation (Tidal's slowcat). */
function cat(...pats) {
	if (pats.length === 0) return silence;
	return new Pattern((span) => splitIntoCycles(span).flatMap((cycleSpan) => {
		const cycle = cycleSpan.begin.floor();
		const index = (cycle % pats.length + pats.length) % pats.length;
		const offset = new Fraction(cycle - Math.floor(cycle / pats.length));
		const shifted = mapSpan(cycleSpan, (t) => t.sub(offset));
		return pats[index].query(shifted).map((hap) => mapHapTime(hap, (t) => t.add(offset)));
	}));
}
/**
* Bjorklund's algorithm: distributes \`pulses\` onsets as evenly as possible
* across \`steps\` slots, matching the canonical euclidean rhythms (E(3,8) is the
* tresillo x..x..x.).
*/
function bjorklund(pulses, steps) {
	if (!Number.isInteger(pulses) || !Number.isInteger(steps) || steps <= 0) throw new Error(\`Invalid euclidean rhythm: (\${pulses},\${steps})\`);
	if (pulses < 0 || pulses > steps) throw new Error(\`Euclidean pulses must be between 0 and steps, got (\${pulses},\${steps})\`);
	if (pulses === 0) return new Array(steps).fill(false);
	let a = Array.from({ length: pulses }, () => [true]);
	let b = Array.from({ length: steps - pulses }, () => [false]);
	while (b.length > 1) {
		const take = Math.min(a.length, b.length);
		const combined = a.slice(0, take).map((group, i) => [...group, ...b[i]]);
		const leftoverA = a.slice(take);
		const leftoverB = b.slice(take);
		a = combined;
		b = leftoverA.length > 0 ? leftoverA : leftoverB;
	}
	return [...a, ...b].flat();
}
function rotate(slots, rotation) {
	if (!Number.isInteger(rotation)) throw new Error(\`Euclidean rotation must be an integer, got \${rotation}\`);
	const len = slots.length;
	const shift = (rotation % len + len) % len;
	return slots.map((_, i) => slots[(i + shift) % len]);
}
// node_modules/.pnpm/@liminal-hq+undertone@0.3.0/node_modules/@liminal-hq/undertone/dist/mini.js
var SYMBOLS = /* @__PURE__ */ new Set([
	"[",
	"]",
	"<",
	">",
	"(",
	")",
	",",
	"*",
	"/",
	"!",
	"@",
	"~"
]);
var WORD_CHAR = /[a-zA-Z0-9#._-]/;
function tokenize(source) {
	const tokens = [];
	let pos = 0;
	while (pos < source.length) {
		const char = source[pos];
		if (/\\s/.test(char)) pos++;
		else if (SYMBOLS.has(char)) {
			tokens.push({
				kind: "symbol",
				text: char,
				pos
			});
			pos++;
		} else if (WORD_CHAR.test(char)) {
			const start = pos;
			while (pos < source.length && WORD_CHAR.test(source[pos])) pos++;
			tokens.push({
				kind: "word",
				text: source.slice(start, pos),
				pos: start
			});
		} else throw new Error(\`Mini-notation error at position \${pos} in "\${source}": unexpected "\${char}"\`);
	}
	return tokens;
}
var Parser = class {
	tokens;
	source;
	leaf;
	index = 0;
	constructor(tokens, source, leaf) {
		this.tokens = tokens;
		this.source = source;
		this.leaf = leaf;
	}
	fail(message, pos) {
		const at = pos ?? this.tokens[this.index]?.pos ?? this.source.length;
		throw new Error(\`Mini-notation error at position \${at} in "\${this.source}": \${message}\`);
	}
	peek() {
		return this.tokens[this.index];
	}
	next() {
		const token = this.tokens[this.index];
		if (!token) this.fail("unexpected end of pattern");
		this.index++;
		return token;
	}
	peekSymbol(text) {
		const token = this.peek();
		return token !== void 0 && token.kind === "symbol" && token.text === text;
	}
	expectSymbol(text) {
		const token = this.next();
		if (token.kind !== "symbol" || token.text !== text) this.fail(\`expected "\${text}" but found "\${token.text}"\`, token.pos);
	}
	expectEnd() {
		const token = this.peek();
		if (token) this.fail(\`unexpected "\${token.text}"\`, token.pos);
	}
	/** A comma-separated list of sequences played simultaneously (chords/layers). */
	parseStack(closer) {
		const sequences = [this.parseSequence(closer)];
		while (this.peekSymbol(",")) {
			this.next();
			sequences.push(this.parseSequence(closer));
		}
		return sequences.length === 1 ? sequences[0] : stack(...sequences);
	}
	atSequenceEnd(closer) {
		const token = this.peek();
		if (!token) return true;
		return token.kind === "symbol" && (token.text === "," || token.text === closer);
	}
	parseSequence(closer) {
		const terms = [];
		while (!this.atSequenceEnd(closer)) terms.push(this.parseTerm());
		if (terms.length === 0) this.fail("expected at least one element");
		const expanded = terms.flatMap((term) => Array.from({ length: term.replicate }, () => [term.weight, term.pattern]));
		return expanded.length === 1 ? expanded[0][1] : timecat(expanded);
	}
	/** Runs a combinator, rewrapping its error with the modifier's source position. */
	guarded(pos, fn) {
		try {
			return fn();
		} catch (error) {
			this.fail(error instanceof Error ? error.message : String(error), pos);
		}
	}
	parseTerm() {
		let pattern = this.parseAtom();
		let weight = 1;
		let replicate = 1;
		for (;;) if (this.peekSymbol("*")) {
			const symbol = this.next();
			const factor = this.parseNumber("*");
			pattern = this.guarded(symbol.pos, () => pattern.fast(factor));
		} else if (this.peekSymbol("/")) {
			const symbol = this.next();
			const factor = this.parseNumber("/");
			pattern = this.guarded(symbol.pos, () => pattern.slow(factor));
		} else if (this.peekSymbol("!")) {
			this.next();
			replicate = this.parseNumber("!", { integer: true });
			if (replicate < 1) this.fail("\\"!\\" count must be at least 1");
		} else if (this.peekSymbol("@")) {
			this.next();
			weight = this.parseNumber("@");
			if (weight <= 0) this.fail("\\"@\\" weight must be positive");
		} else if (this.peekSymbol("(")) {
			const symbol = this.next();
			const pulses = this.parseNumber("euclid pulses", { integer: true });
			this.expectSymbol(",");
			const steps = this.parseNumber("euclid steps", { integer: true });
			let rotation = 0;
			if (this.peekSymbol(",")) {
				this.next();
				rotation = this.parseNumber("euclid rotation", { integer: true });
			}
			this.expectSymbol(")");
			pattern = this.guarded(symbol.pos, () => pattern.euclid(pulses, steps, rotation));
		} else return {
			pattern,
			weight,
			replicate
		};
	}
	parseAtom() {
		const token = this.next();
		if (token.kind === "word") try {
			return pure(this.leaf(token.text));
		} catch (error) {
			this.fail(error instanceof Error ? error.message : String(error), token.pos);
		}
		if (token.text === "~") return silence;
		if (token.text === "[") {
			const inner = this.parseStack("]");
			this.expectSymbol("]");
			return inner;
		}
		if (token.text === "<") {
			const inner = this.parseAlternation();
			this.expectSymbol(">");
			return inner;
		}
		this.fail(\`unexpected "\${token.text}"\`, token.pos);
	}
	/** The children of <...>: one per cycle, in rotation. */
	parseAlternation() {
		const terms = [];
		while (!this.peekSymbol(">") && this.peek()) {
			const term = this.parseTerm();
			if (term.weight !== 1) this.fail("\\"@\\" weights are not supported inside <>");
			terms.push(term);
		}
		if (terms.length === 0) this.fail("expected at least one element inside <>");
		return cat(...terms.flatMap((term) => Array.from({ length: term.replicate }, () => term.pattern)));
	}
	parseNumber(context, opts = {}) {
		const token = this.next();
		const value = token.kind === "word" && /^-?\\d+(\\.\\d+)?$/.test(token.text) ? Number(token.text) : NaN;
		if (!Number.isFinite(value)) this.fail(\`expected a number after "\${context}" but found "\${token.text}"\`, token.pos);
		if (opts.integer && !Number.isInteger(value)) this.fail(\`expected an integer for "\${context}" but found "\${token.text}"\`, token.pos);
		return value;
	}
};
/**
* Parses a mini-notation string into a Pattern, transforming each leaf word
* with \`leaf\` (which should throw on invalid words — errors are reported with
* their position in the source string).
*
* Supported notation: whitespace sequences, \`~\` rests, \`[a b]\` subdivision,
* \`<a b>\` per-cycle alternation, \`a*2\` / \`a/2\` speed, \`a!3\` replication,
* \`a@3\` elongation, \`[a,b]\` parallel stacking, and \`a(3,8,rot)\` euclidean
* rhythms.
*/
function mini(source, leaf) {
	const tokens = tokenize(source);
	if (tokens.length === 0) throw new Error(\`Empty mini-notation pattern: "\${source}"\`);
	const parser = new Parser(tokens, source, leaf);
	const pattern = parser.parseStack();
	parser.expectEnd();
	return pattern;
}
// packages/runtime/src/clock.ts
/** Windows of a cycle that are looked at, each on its own. Exact, unlike seconds. */
var GRID = 64;
var timeout = (tick, interval) => {
	const id = setInterval(tick, interval);
	return () => clearInterval(id);
};
var whole = (x) => Math.abs(x - Math.round(x)) < 1e-9;
var Clock = class {
	context;
	lookahead;
	interval;
	#timer;
	#stopTimer;
	#cps;
	/** Window \`anchor\` starts at \`anchorTime\`. */
	#anchor = 0;
	#anchorTime = 0;
	/** The next window to make events for. */
	#next = 0;
	/** The windows of the laps of a loop that are gone: a window and this are the place of it on the line that does not wrap. */
	#lapped = 0;
	#clips = /* @__PURE__ */ new Set();
	transport;
	#cycleBeats;
	#unbind = [];
	/** On a transport: whether it is rolling, which is when the clock is. */
	#bound = false;
	constructor(context, options = {}) {
		this.context = context;
		this.#cps = options.cps ?? .5;
		this.lookahead = options.lookahead ?? .1;
		this.interval = options.interval ?? 25;
		this.#timer = options.timer ?? timeout;
		if (options.transport) {
			this.transport = options.transport;
			this.#cycleBeats = options.cycleBeats;
			this.#bind(options.transport);
		}
	}
	/** The beats of a cycle, on a transport. */
	get cycleBeats() {
		return this.#cycleBeats ?? this.transport?.barBeats ?? 0;
	}
	/** The first window that is not before the beat. */
	#windowOf(beat) {
		return Math.ceil(beat / this.cycleBeats * 64 - 1e-9);
	}
	#bind(transport) {
		const go = (beat) => {
			this.#next = this.#windowOf(beat);
			this.#bound = true;
		};
		const halt = () => {
			this.#bound = false;
		};
		if (transport.playing) go(transport.beatAt(this.context.currentTime));
		this.#unbind.push(transport.on("play", (e) => go(e.beat)), transport.on("seek", (e) => {
			if (!e.lap) return go(e.beat);
			const before = this.#next;
			if (this.#loop()) this.#lap();
			else go(e.beat);
			this.#lapped += before - this.#next;
		}), transport.on("stop", halt), transport.on("tick", () => this.tick()));
	}
	/** Lets go of the transport. */
	dispose() {
		for (const off of this.#unbind.splice(0)) off();
		this.#bound = false;
		this.stop();
	}
	get running() {
		return this.transport ? this.#bound : !!this.#stopTimer;
	}
	get cps() {
		return this.transport ? this.transport.bpm / 60 / this.cycleBeats : this.#cps;
	}
	/**
	* Changes the tempo. What was already made for the next 0.1 s or so stays as it
	* was, and the clock goes on from there. Cycles are not skipped or repeated.
	*/
	set cps(value) {
		if (!(value > 0)) throw new RangeError("cps must be above 0");
		if (this.transport) {
			this.transport.bpm = value * 60 * this.cycleBeats;
			return;
		}
		if (this.running) {
			this.#anchorTime = this.#timeOf(this.#next);
			this.#anchor = this.#next;
		}
		this.#cps = value;
	}
	/** The cycle at the next window to be made, which is what a start waits for. */
	get cycle() {
		return this.#next / 64;
	}
	/**
	* The time of the audio clock at which a cycle begins, as the clock runs now (a change of tempo moves what is later). Infinity on a
	* transport that does not play. Only means something while \`running\`.
	*/
	timeOfCycle(cycle) {
		return this.#timeOf(Math.round(cycle * 64));
	}
	/** Starts counting cycles, from 0 a moment from now. Does nothing when it runs. */
	start() {
		if (this.running || this.transport) return;
		this.#anchor = this.#next = 0;
		this.#anchorTime = this.context.currentTime + .05;
		this.#stopTimer = this.#timer(() => this.tick(), this.interval);
	}
	/** Stops the clock and all clips on it. A clip can be started again. */
	stop() {
		this.#stopTimer?.();
		this.#stopTimer = void 0;
		for (const clip of this.#clips) clip.reset();
	}
	#timeOf(window) {
		if (this.transport) return this.transport.timeAt(window / 64 * this.cycleBeats) ?? 1e400;
		return this.#anchorTime + (window - this.#anchor) / 64 / this.#cps;
	}
	/**
	* The loop of the transport in windows, when it is whole windows: those that go on past its end are the start of it again, and are
	* made before the transport is there, so that the first note of a lap is on time. Else nothing: a loop that is not a number of
	* windows is waited for.
	*/
	#loop() {
		const loop = this.transport?.loop;
		if (!loop) return void 0;
		const start = loop.from / this.cycleBeats * 64;
		const length = (loop.to - loop.from) / this.cycleBeats * 64;
		return whole(start) && whole(length) && length > 0 ? {
			start: Math.round(start),
			length: Math.round(length)
		} : void 0;
	}
	/** A window past the end of the loop is the one of the start that it is. */
	#folded(window) {
		const loop = this.#loop();
		return loop && window >= loop.start + loop.length ? loop.start + (window - loop.start) % loop.length : window;
	}
	/** A window on the line that does not wrap, as it is in the loop. What a clip starts and stops at is on that line. */
	_fold(window) {
		const loop = this.#loop();
		const at = window - this.#lapped;
		return loop && at >= loop.start ? loop.start + (at - loop.start) % loop.length : at;
	}
	/** The transport wrapped: the windows that were made past the end are made, and what comes is from the start. */
	#lap() {
		this.#next = this.#folded(this.#next);
	}
	/** Whether a window starts at or after the end of a loop that cannot be made ahead. */
	#pastLoop(window) {
		const loop = this.transport?.loop;
		return !!loop && !this.#loop() && window / 64 * this.cycleBeats >= loop.to - 1e-9;
	}
	/** Makes the events that start before now plus the lookahead. */
	tick() {
		if (!this.running) return;
		const now = this.context.currentTime;
		while (this.#timeOf(this.#next) < now + this.lookahead) {
			if (this.#pastLoop(this.#next)) break;
			const window = this.#next++;
			const time = this.#timeOf(window);
			const folded = this.#folded(window);
			const line = window + this.#lapped;
			for (const clip of this.#clips) clip.window(line, folded, time, this.cps, now);
		}
	}
	/** @internal */
	_attach(clip) {
		this.#clips.add(clip);
	}
	/** @internal The first window that a start or stop at this quantization waits for. */
	_boundary(quantize) {
		const step = Math.round(quantize * 64);
		const next = (this.transport && !this.running ? this.#windowOf(this.transport.beatAt(this.context.currentTime)) : this.#next) + this.#lapped;
		return step > 0 ? Math.ceil(next / step) * step : next;
	}
	/** @internal */
	_forget(clip) {
		this.#clips.delete(clip);
	}
};
/** A pattern on a clock, that can be started and stopped. */
var Clip = class {
	clock;
	pattern;
	name;
	quantize;
	#trigger;
	#state = "stopped";
	#startWindow = 0;
	#stopWindow = 1e400;
	constructor(clock, pattern, options) {
		this.clock = clock;
		this.pattern = pattern;
		this.name = options.name ?? "";
		this.quantize = options.quantize ?? 1;
		this.#trigger = options.trigger;
		clock._attach(this);
		if (options.autostart ?? true) this.start();
	}
	get state() {
		return this.#state;
	}
	/**
	* Starts from the first cycle of the pattern at the next boundary of the clock.
	* While it plays or is about to, nothing happens, except that a stop is taken back.
	*/
	start({ quantize = this.quantize } = {}) {
		if (this.#state === "playing" || this.#state === "queued") return;
		if (this.#state === "stopping") {
			this.#stopWindow = 1e400;
			this.#state = "playing";
			return;
		}
		this.clock.start();
		this.#startWindow = this.clock._boundary(quantize);
		this.#stopWindow = 1e400;
		this.#state = "queued";
	}
	/** Stops at the next boundary of the clock. Notes already made still sound. */
	stop({ quantize = this.quantize } = {}) {
		if (this.#state === "queued") return void (this.#state = "stopped");
		if (this.#state !== "playing") return;
		this.#stopWindow = this.clock._boundary(quantize);
		this.#state = "stopping";
	}
	/** Takes it off the clock for good. */
	dispose() {
		this.#state = "stopped";
		this.clock._forget(this);
	}
	/** @internal */
	reset() {
		this.#state = "stopped";
	}
	/** @internal */
	window(window, folded, time, cps, now) {
		if (this.#state === "stopped") return;
		if (window >= this.#stopWindow) return void (this.#state = "stopped");
		if (window < this.#startWindow) return;
		if (this.#state === "queued") this.#state = "playing";
		const local = folded - this.clock._fold(this.#startWindow);
		const begin = new Fraction(local, 64);
		const haps = this.pattern.query({
			begin,
			end: new Fraction(local + 1, 64)
		});
		for (const hap of haps) {
			if (!hasOnset(hap) || !hap.whole) continue;
			const at = time + hap.whole.begin.sub(begin).toNumber() / cps;
			if (at < now - .05) continue;
			this.#trigger({
				value: hap.value,
				time: at,
				length: hap.whole.end.sub(hap.whole.begin).toNumber() / cps
			});
		}
	}
};
// packages/runtime/src/roles.ts
/** Roles that parameter names give, for what has no tag. */
var inferred = {
	time: "time",
	when: "time",
	note: "midi",
	midi: "midi",
	hz: "hz",
	freq: "hz",
	frequency: "hz",
	dur: "duration",
	duration: "duration",
	velocity: "velocity",
	vel: "velocity"
};
/**
* What wada-wada knows of an instrument from its JSDoc, put on the function when it
* is declared. Outside wada-wada there is none, and names give the roles.
*/
var TAG = Symbol.for("wada.instrument");
var midiToHz = (midi) => 440 * 2 ** ((midi - 69) / 12);
/** Names of the parameters, as far as they are plain names. */
function paramNames(fn) {
	const text = Function.prototype.toString.call(fn).replace(/\\/\\*[\\s\\S]*?\\*\\/|\\/\\/.*/g, "");
	const bare = /^\\s*(?:async\\s+)?([\\w$]+)\\s*=>/.exec(text);
	if (bare) return [bare[1]];
	const start = text.indexOf("(");
	if (start < 0) return [];
	const parts = [];
	let depth = 0;
	let quote = "";
	let part = "";
	for (let i = start + 1; i < text.length; i++) {
		const c = text[i];
		if (quote) {
			part += c;
			if (c === "\\\\") part += text[++i] ?? "";
			else if (c === quote) quote = "";
		} else if (\`"'\\\`\`.includes(c)) {
			quote = c;
			part += c;
		} else if ("([{".includes(c)) {
			depth++;
			part += c;
		} else if (")]}".includes(c) && depth > 0) {
			depth--;
			part += c;
		} else if (c === ")" || c === "," && depth === 0) {
			if (part.trim() || c === ",") parts.push(part.trim());
			part = "";
			if (c === ")") break;
		} else part += c;
	}
	return parts.map((p) => /^[\\w$]+(?=\\s*(=|$))/.exec(p.replace(/^\\.\\.\\./, ""))?.[0] ?? "");
}
/** The role of each parameter: what wada-wada knows, or else what the names say. */
function rolesOf(fn) {
	const tagged = fn[TAG];
	if (tagged) return tagged.roles.map((r) => r ?? void 0);
	return paramNames(fn).map((name) => inferred[name]);
}
/**
* The arguments to play a note with: the time where the function wants one, the note
* in the unit it asks for, and \`undefined\` for what has no role, so defaults apply.
*/
function argumentsFor(parameters, time, { note, velocity, duration } = {}) {
	return parameters.map((role) => {
		if (role === "time") return time;
		if (role === "velocity") return velocity;
		if (role === "duration") return duration ?? .3;
		if (role === "midi") return note ?? 60;
		if (role === "hz") return midiToHz(note ?? 60);
	});
}
/** \`"c3"\`, \`"f#4"\`, \`"bb2"\`, or a MIDI number such as \`"60"\`. */
function noteOf(word) {
	return /^-?\\d+(\\.\\d+)?$/.test(word) ? Number(word) : noteToMidi(word);
}
/** The text of a source: voices are parallel, which is what a comma is in mini-notation. */
function sourceText(source) {
	if (typeof source === "string") return source;
	if (!Array.isArray(source) || source.some((voice) => typeof voice !== "string")) throw new TypeError("a pattern is a string, or an array of strings: voices that play at once");
	if (!source.length) throw new Error("a pattern needs at least one voice");
	return source.join(", ");
}
/**
* Parses mini-notation. With a map of names, each word is the name of an instrument:
* \`"[kick <hats snare>]*2"\`. With one instrument, each word is a note: \`"c3 e3 [g3 b3]"\`.
* With \`null\`, nothing is connected, and the pattern keeps its time and plays nothing.
* A word of a map that has no instrument, or \`null\` or \`undefined\` for one, is a rest that
* keeps the word: a map may be filled in as it goes.
*/
function pattern(source, voices) {
	source = sourceText(source);
	if (voices == null) return mini(source, (word) => ({ word }));
	if (typeof voices === "function") return mini(source, (word) => {
		const note = noteOf(word);
		return {
			instrument: voices,
			note,
			word,
			sent: note
		};
	});
	const words = Object.keys(voices);
	return mini(source, (word) => {
		const instrument = Object.hasOwn(voices, word) ? voices[word] : void 0;
		const at = words.indexOf(word);
		return instrument ? {
			instrument,
			word,
			sent: 24 + at
		} : {
			word,
			...at < 0 ? {} : { sent: 24 + at }
		};
	});
}
/**
* Plays an event: calls the instrument with the arguments its roles ask for, and
* releases a voice it returns when the event ends. The note is told its own
* length, so a gate works the same from a pattern as from a key.
*/
function playEvent({ value, time, length }) {
	const { instrument, note } = value;
	if (!instrument) return;
	const args = argumentsFor(rolesOf(instrument), time, {
		note,
		duration: length
	});
	try {
		const voice = instrument(...args);
		if (typeof voice?.release === "function") voice.release(time + length);
	} catch (error) {
		(globalThis.reportError ?? console.error)(error);
	}
}
var clocks = /* @__PURE__ */ new WeakMap();
var transportClocks = /* @__PURE__ */ new WeakMap();
/** A pattern of events as a clip, which starts by itself unless \`autostart\` is \`false\`. */
function clip(events, options = {}) {
	let { clock } = options;
	if (!clock && options.transport) {
		clock = transportClocks.get(options.transport) ?? new Clock(options.transport.context, { transport: options.transport });
		transportClocks.set(options.transport, clock);
	}
	if (!clock) {
		if (!options.ctx) throw new Error("give a clock, or a ctx to make one");
		clock = clocks.get(options.ctx) ?? new Clock(options.ctx, { cps: options.cps });
		clocks.set(options.ctx, clock);
	}
	const w = globalThis.__w;
	const made = new Clip(clock, events, {
		...options,
		trigger(onset) {
			playEvent(onset);
			const { sent } = onset.value;
			if (sent !== void 0) w?.note?.(made, {
				note: sent,
				time: onset.time,
				length: onset.length,
				instrument: onset.value.instrument
			});
		}
	});
	w?.clip?.(made);
	return made;
}
/** Parses a pattern and starts it as a clip: \`play("kick ~ snare ~", { kick, snare }, { clock })\`. */
function play(source, voices, options) {
	return clip(pattern(source, voices), {
		name: sourceText(source),
		...options
	});
}
// packages/runtime/src/record.ts
/** The \`at\` and the \`seconds\` of a take that is of the cycles of a clock. */
function onCycles({ at, seconds, clock, cycle, cycles }) {
	if (!clock) {
		if (cycle !== void 0 || cycles !== void 0) throw new RangeError("cycles need a clock");
		return {
			at,
			seconds
		};
	}
	if (at !== void 0 || seconds !== void 0) throw new RangeError("a take is of the cycles of a clock or of seconds, not both");
	if (cycles !== void 0 && !(Number.isFinite(cycles) && cycles > 0)) throw new RangeError(\`a take lasts more than 0 cycles, not \${cycles}\`);
	if (!clock.running) throw new Error("the clock does not run: start a clip on it first");
	const from = cycle ?? Math.ceil(clock.cycle - 1e-9);
	const begin = clock.timeOfCycle(from);
	if (!Number.isFinite(begin)) throw new Error("the clock has no time for that cycle yet");
	return {
		at: begin,
		seconds: cycles === void 0 ? void 0 : clock.timeOfCycle(from + cycles) - begin
	};
}
var SOURCE = \`registerProcessor('wada-take', class extends AudioWorkletProcessor {
  constructor() {
    super()
    this.takes = new Map()
    this.port.onmessage = ({ data }) => {
      if (data.start) this.takes.set(data.id, { from: data.from, frames: data.frames, got: 0, first: -1, buffer: new Float32Array(8192), count: 0 })
      else this.finish(data.id)
    }
  }
  finish(id) {
    const take = this.takes.get(id)
    if (!take) return
    this.takes.delete(id)
    this.port.postMessage({ id, done: true, first: take.first, frames: take.got, data: take.buffer.slice(0, take.count) })
  }
  process(inputs) {
    const [left, right] = inputs[0]
    for (const [id, take] of this.takes) {
      const skip = take.from === null ? 0 : Math.max(0, take.from - currentFrame)
      if (skip >= 128) continue
      const n = Math.min(128 - skip, take.frames === null ? 128 : take.frames - take.got)
      if (take.first < 0) take.first = currentFrame + skip
      for (let i = skip; i < skip + n; i++) {
        // a take that begins inside a block does not fill the buffer at a block's end: check at each frame
        if (take.count === take.buffer.length) {
          this.port.postMessage({ id, data: take.buffer }, [take.buffer.buffer])
          take.buffer = new Float32Array(8192)
          take.count = 0
        }
        take.buffer[take.count++] = left ? left[i] : 0
        take.buffer[take.count++] = right ? right[i] : left ? left[i] : 0
      }
      take.got += n
      if (take.frames !== null && take.got >= take.frames) this.finish(id)
    }
    return true
  }
})\`;
var modules = /* @__PURE__ */ new WeakMap();
/** The frames of a quantum: a message to the worklet of an offline render is delivered at a stop, and a take that asks for none begins one quantum on. */
var QUANTUM = 128;
/** A WAV file of the take: 32 bit float, as it was heard, nothing lost. */
function wavOf({ blocks, rate }) {
	const samples = blocks.reduce((sum, block) => sum + block.length, 0);
	const header = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(44));
	const text = (at, value) => {
		for (let i = 0; i < value.length; i++) header.setUint8(at + i, value.charCodeAt(i));
	};
	text(0, "RIFF");
	header.setUint32(4, 36 + samples * 4, true);
	text(8, "WAVEfmt ");
	header.setUint32(16, 16, true);
	header.setUint16(20, 3, true);
	header.setUint16(22, 2, true);
	header.setUint32(24, rate, true);
	header.setUint32(28, rate * 8, true);
	header.setUint16(32, 8, true);
	header.setUint16(34, 32, true);
	text(36, "data");
	header.setUint32(40, samples * 4, true);
	return new Blob([header, ...blocks], { type: "audio/wav" });
}
/** The sink of a page of its own: the file is downloaded. */
function download({ name, ...taken }) {
	const link = document.createElement("a");
	link.href = URL.createObjectURL(wavOf(taken));
	link.download = \`\${name}.wav\`;
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 1e4);
}
var ease = (t) => .5 - .5 * Math.cos(Math.PI * t);
/** The take with its start and its end faded, in place: the ramps are eased, and never longer than the take. */
function fade(blocks, rate, frames, seconds) {
	const rise = Math.min(frames, Math.round((seconds.in ?? 0) * rate));
	const fall = Math.min(frames, Math.round((seconds.out ?? 0) * rate));
	if (!rise && !fall) return;
	let frame = 0;
	for (const block of blocks) for (let i = 0; i < block.length; i += 2, frame++) {
		let gain = 1;
		if (frame < rise) gain *= ease(frame / rise);
		if (frame >= frames - fall) gain *= ease((frames - 1 - frame) / fall);
		block[i] *= gain;
		block[i + 1] *= gain;
	}
}
var Take = class {
	name;
	/** The take as it was heard, when it has ended. */
	done;
	#end;
	constructor(name, done, end) {
		this.name = name;
		this.done = done;
		this.#end = end;
	}
	#ended = false;
	/** Ends it where the worklet is now. Again, it gives the same take. */
	stop() {
		if (!this.#ended) this.#end();
		this.#ended = true;
		return this.done;
	}
};
/**
* Takes what \`from\` plays. A sink, by the page that holds the code (\`globalThis.__wadaSink\`, as the app sets it) or the call, gets each
* take that ends; with none the take is downloaded.
*/
function recorder(context, from, options = {}) {
	const place = globalThis.__wadaCaller?.();
	const sink = () => options.sink ?? globalThis.__wadaSink ?? download;
	let node;
	const made = {};
	const ready = (async () => {
		let loaded = modules.get(context);
		if (!loaded) {
			const url = URL.createObjectURL(new Blob([SOURCE], { type: "text/javascript" }));
			loaded = context.audioWorklet.addModule(url);
			modules.set(context, loaded);
		}
		await loaded;
		globalThis.__wadaMaking?.(place);
		try {
			node = new AudioWorkletNode(context, "wada-take", {
				numberOfOutputs: 0,
				channelCount: 2,
				channelCountMode: "explicit"
			});
		} finally {
			globalThis.__wadaMaking?.();
		}
		node.port.start();
		from.connect(node);
		globalThis.__wadaRecorder?.(node, made.api);
		return node;
	})();
	globalThis.__wadaOffline?.ready(context, ready);
	ready.catch((error) => console.error("the recorder could not start", error));
	const use = (job) => void ready.then(job, () => void 0);
	const open = /* @__PURE__ */ new Map();
	let next = 0;
	const live = /* @__PURE__ */ new Set();
	use((worklet) => {
		worklet.port.addEventListener("message", ({ data }) => {
			const take = open.get(data.id);
			if (!take) return;
			take.blocks.push(data.data);
			if (!data.done) return;
			open.delete(data.id);
			const frames = data.frames;
			take.finish({
				name: take.name,
				rate: context.sampleRate,
				firstFrame: data.first,
				frames,
				seconds: frames / context.sampleRate,
				blocks: take.blocks
			});
		});
	});
	const api = {
		get open() {
			return [...open.values()].map((take) => take.name);
		},
		start(name, options = {}) {
			const { at, seconds } = onCycles(options);
			const offline = typeof OfflineAudioContext !== "undefined" && context instanceof OfflineAudioContext;
			if (offline && seconds === void 0) throw new RangeError("a take of an offline render needs a length: seconds or cycles");
			const { fadeIn = 0, fadeOut = 0 } = options;
			for (const length of [fadeIn, fadeOut]) if (!(Number.isFinite(length) && length >= 0)) throw new RangeError(\`a fade lasts 0 seconds or more, not \${length}\`);
			if (globalThis.__wadaRecording === false) {
				const none = {
					name,
					rate: context.sampleRate,
					firstFrame: 0,
					frames: 0,
					seconds: 0,
					blocks: []
				};
				return new Take(name, Promise.resolve(none), () => {});
			}
			if (seconds !== void 0 && !(Number.isFinite(seconds) && seconds > 0)) throw new RangeError(\`a take lasts more than 0 seconds, not \${seconds}\`);
			if (at !== void 0 && !(Number.isFinite(at) && at >= 0)) throw new RangeError(\`a take begins at 0 seconds or later, not \${at}\`);
			const id = ++next;
			let finish;
			const done = new Promise((resolve) => finish = resolve);
			open.set(id, {
				blocks: [],
				finish,
				name
			});
			const from = offline ? at === void 0 ? Math.round(context.currentTime * context.sampleRate) + QUANTUM : Math.round(at * context.sampleRate) : at === void 0 ? null : Math.round(at * context.sampleRate);
			use((worklet) => {
				worklet.port.postMessage({
					start: true,
					id,
					from,
					frames: seconds === void 0 ? null : Math.round(seconds * context.sampleRate)
				});
				if (seconds !== void 0) globalThis.__wadaOffline?.posted(context, (from ?? 0) + Math.round(seconds * context.sampleRate), saved);
			});
			const saved = done.then(async (taken) => {
				fade(taken.blocks, taken.rate, taken.frames, {
					in: fadeIn,
					out: fadeOut
				});
				try {
					await sink()(taken, node);
				} catch (error) {
					console.error(\`the take "\${name}" was not saved\`, error);
				}
				return taken;
			});
			const take = new Take(name, saved, () => use((worklet) => worklet.port.postMessage({ id })));
			live.add(take);
			saved.then(() => live.delete(take));
			return take;
		},
		stopAll: () => Promise.all([...live].map((take) => take.stop())),
		record(name, options) {
			return this.start(name, options).done;
		},
		dispose() {
			if (node) from.disconnect(node);
		}
	};
	made.api = api;
	return api;
}
export { Clip, Clock, GRID, Take, argumentsFor, clip, createTransport, download, midiToHz, pattern, play, playEvent, recorder, rolesOf, sourceText, wavOf };
`;export{e as default};