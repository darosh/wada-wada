var e=`// packages/transport/src/index.ts
var TICKS = 960;
var everyInterval = (tick, interval) => {
	const id = setInterval(tick, interval);
	return () => clearInterval(id);
};
var signatureOf = (value) => {
	const [beatsPerBar, beatUnit] = Array.isArray(value) ? value : [value.beatsPerBar, value.beatUnit];
	if (!Number.isInteger(beatsPerBar) || beatsPerBar < 1) throw new RangeError("the beats of a bar must be a whole number above 0");
	if (![
		1,
		2,
		4,
		8,
		16,
		32
	].includes(beatUnit)) throw new RangeError("the beat unit must be 1, 2, 4, 8, 16 or 32");
	return {
		beatsPerBar,
		beatUnit
	};
};
var checkBpm = (bpm) => {
	if (!(bpm > 0) || !Number.isFinite(bpm)) throw new RangeError("the tempo must be above 0");
	return bpm;
};
var checkLoop = (loop) => {
	if (!loop) return null;
	if (!(loop.to > loop.from) || loop.from < 0) throw new RangeError("a loop ends after it starts, and not before 0");
	return {
		from: loop.from,
		to: loop.to
	};
};
/** Makes a transport on a context. It is stopped at beat 0, at 120 BPM in 4/4, unless the options say otherwise. */
function createTransport(context, options = {}) {
	const lookahead = options.lookahead ?? .1;
	const interval = options.interval ?? 25;
	const timer = options.timer ?? everyInterval;
	let bpm = checkBpm(options.bpm ?? 120);
	let signature = signatureOf(options.signature ?? [4, 4]);
	let loop = checkLoop(options.loop);
	let playing = false;
	let anchor = {
		time: context.currentTime,
		beat: 0
	};
	/** A start that waits for its time. */
	let pending;
	/** The next beat to tell of. */
	let nextBeat = 0;
	let stopTimer;
	const listeners = /* @__PURE__ */ new Set();
	const handlers = /* @__PURE__ */ new Map();
	const barBeats = () => signature.beatsPerBar * 4 / signature.beatUnit;
	const beatAt = (time) => playing ? anchor.beat + (time - anchor.time) * bpm / 60 : anchor.beat;
	const timeAt = (beat) => playing ? anchor.time + (beat - anchor.beat) * 60 / bpm : void 0;
	const barOf = (beat) => Math.floor(beat / barBeats()) + 1;
	const state = () => ({
		playing,
		bpm,
		signature: { ...signature },
		loop: loop && { ...loop },
		time: anchor.time,
		beat: anchor.beat
	});
	const notify = () => {
		const now = state();
		for (const listener of Array.from(listeners)) listener(now);
	};
	const emit = (type, time, beat, lap) => {
		const set = handlers.get(type);
		if (!set) return;
		const event = {
			type,
			time,
			beat,
			bar: barOf(beat),
			...lap ? { lap } : {}
		};
		for (const handler of Array.from(set)) handler(event);
	};
	/** The position goes on from this time, at the tempo that is about to change. */
	const hold = (time) => {
		anchor = {
			time,
			beat: beatAt(time)
		};
	};
	const wanted = () => playing || !!pending;
	const run = () => {
		if (stopTimer || !wanted()) return;
		stopTimer = timer(tick, interval);
	};
	const idle = () => {
		if (wanted()) return;
		stopTimer?.();
		stopTimer = void 0;
	};
	const begin = (at, from) => {
		playing = true;
		anchor = {
			time: at,
			beat: from
		};
		pending = void 0;
		nextBeat = Math.ceil(from - 1e-9);
		notify();
		emit("play", at, from);
		run();
	};
	const tick = () => {
		const now = context.currentTime;
		if (pending && now >= pending.at - lookahead) begin(pending.at, pending.from);
		if (!playing) return idle();
		emit("tick", now, beatAt(now));
		if (loop) {
			const end = timeAt(loop.to);
			if (end !== void 0 && now >= end && anchor.beat < loop.to) {
				anchor = {
					time: end,
					beat: loop.from
				};
				nextBeat = Math.ceil(loop.from - 1e-9);
				notify();
				emit("seek", end, loop.from, true);
			}
		}
		if (handlers.get("beat")?.size || handlers.get("bar")?.size) {
			const horizon = beatAt(now + lookahead);
			while (nextBeat < horizon) {
				const beat = nextBeat++;
				if (beat < anchor.beat - 1e-9) continue;
				const time = timeAt(beat);
				emit("beat", time, beat);
				if (Math.abs(beat / barBeats() - Math.round(beat / barBeats())) < 1e-9) emit("bar", time, beat);
			}
		}
	};
	const transport = {
		context,
		get bpm() {
			return bpm;
		},
		set bpm(value) {
			const next = checkBpm(value);
			if (next === bpm) return;
			const now = context.currentTime;
			if (playing) hold(Math.max(now, anchor.time));
			bpm = next;
			nextBeat = Math.ceil(anchor.beat - 1e-9);
			notify();
			emit("tempo", anchor.time, anchor.beat);
		},
		get signature() {
			return { ...signature };
		},
		set signature(value) {
			signature = signatureOf(value);
			notify();
		},
		get loop() {
			return loop && { ...loop };
		},
		set loop(value) {
			loop = checkLoop(value);
			notify();
		},
		get playing() {
			return playing;
		},
		get barBeats() {
			return barBeats();
		},
		get starting() {
			return !!pending;
		},
		state,
		beatAt,
		timeAt,
		positionAt(time) {
			const beat = beatAt(time);
			const bars = beat / barBeats();
			const unit = 4 / signature.beatUnit;
			const inBeat = (beat - Math.floor(bars) * barBeats()) / unit;
			return {
				beat,
				bar: Math.floor(bars) + 1,
				beatInBar: Math.floor(inBeat) + 1,
				tick: Math.min(959, Math.floor((inBeat - Math.floor(inBeat)) * 960))
			};
		},
		play(opts = {}) {
			const now = context.currentTime;
			const at = opts.at !== void 0 && opts.at > now ? opts.at : now;
			const from = opts.from ?? (playing ? beatAt(now) : anchor.beat);
			if (at > now) {
				pending = {
					at,
					from
				};
				run();
				return;
			}
			begin(at, from);
		},
		stop(opts = {}) {
			pending = void 0;
			if (!playing) {
				if (opts.rewind) anchor = {
					time: context.currentTime,
					beat: loop?.from ?? 0
				};
				idle();
				return;
			}
			const now = context.currentTime;
			const held = Math.max(beatAt(now), anchor.beat);
			playing = false;
			anchor = {
				time: now,
				beat: opts.rewind ? loop?.from ?? 0 : held
			};
			notify();
			emit("stop", now, anchor.beat);
			idle();
		},
		seek(beat) {
			const now = context.currentTime;
			anchor = {
				time: now,
				beat
			};
			nextBeat = Math.ceil(beat - 1e-9);
			notify();
			emit("seek", now, beat);
		},
		startWith(other, opts = {}) {
			const now = context.currentTime;
			const from = opts.from;
			const wait = opts.quantize ?? "bar";
			const step = wait === "none" ? 0 : wait === "beat" ? 1 : wait === "bar" ? other.barBeats : wait;
			if (!(other.playing && step > 0)) return transport.play(from === void 0 ? {} : { from });
			const there = other.beatAt(now);
			const line = Math.ceil((there + 1e-6) / step) * step;
			const at = other.timeAt(line);
			transport.play({
				...from === void 0 ? {} : { from },
				at
			});
		},
		subscribe(listener) {
			listeners.add(listener);
			listener(state());
			return () => void listeners.delete(listener);
		},
		on(type, handler) {
			const set = handlers.get(type) ?? /* @__PURE__ */ new Set();
			handlers.set(type, set);
			set.add(handler);
			return () => void set.delete(handler);
		},
		dispose() {
			pending = void 0;
			playing = false;
			stopTimer?.();
			stopTimer = void 0;
			listeners.clear();
			handlers.clear();
		}
	};
	if (options.playing) transport.play();
	globalThis.__w?.transport?.(transport);
	return transport;
}
export { TICKS, createTransport };
`;export{e as default};