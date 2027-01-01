var e=`import { clamp as clamp$1, directory, readTurtle, rebase } from "@wada-wada/plugins";
// packages/plugins-gui/src/jig-theme.ts
var DARK = {
	scheme: "dark",
	fg: "#e6e8eb",
	dim: "#a3acb6",
	accent: "#3d8bfd",
	panel: "transparent",
	font: "system-ui, sans-serif",
	well: "#0e1116",
	line: "#6b7685",
	grid: "#2b323c"
};
/** The theme of the page, and whether the page said it (the app did) or it is the default. */
function pageTheme(root = document.documentElement) {
	const style = getComputedStyle(root);
	const get = (name, otherwise) => style.getPropertyValue(name).trim() || otherwise;
	if (!style.getPropertyValue("--text").trim()) return {
		theme: DARK,
		fromApp: false
	};
	return {
		fromApp: true,
		theme: {
			scheme: style.colorScheme.includes("light") ? "light" : "dark",
			fg: get("--text", DARK.fg),
			dim: get("--text-dim", DARK.dim),
			accent: get("--row-active", DARK.accent),
			panel: "transparent",
			font: get("--font", DARK.font),
			well: get("--page-bg", DARK.well),
			line: get("--text-dim", DARK.line),
			grid: get("--menu-rule", DARK.grid)
		}
	};
}
/** What goes in the page of an editor, after its own styles, for the variables that it names its colours by. */
function editorSheet(theme) {
	return \`<style>:root{color-scheme:\${theme.scheme};--fg:\${theme.fg};--dim:\${theme.dim};--accent:\${theme.accent};--cut:\${theme.accent};--panel:\${theme.panel};--well:\${theme.well};--line:\${theme.line};--grid:\${theme.grid}}html,body,button,select,input,output{font-family:\${theme.font}}:focus-visible{outline:1px dashed \${theme.dim};outline-offset:-1px}</style>\`;
}
// packages/plugins-gui/src/jig-ui.ts
/** How tall a frame may ask to be, in CSS pixels. */
var FRAME_HEIGHT = {
	min: 80,
	max: 900
};
/** Run in the frame before its page. */
var PRELUDE = \`(() => {
  const real = window.parent
  const fake = new MessageChannel().port1
  fake.postMessage = (message) => real.postMessage(message, '*')
  Object.defineProperty(window, 'parent', { get: () => fake, configurable: true })
  addEventListener('message', (event) => {
    if (event.source !== real) return
    event.stopImmediatePropagation()
    dispatchEvent(new MessageEvent('message', { data: event.data, origin: 'https://jig.host', source: fake }))
  }, true)
})()\`;
/** The page, with what runs before it first. */
function withPrelude(html, theme) {
	const script = \`<script>\${PRELUDE}<\\/script>\`;
	if (theme) html = html.includes("</body>") ? html.replace("</body>", \`\${editorSheet(theme)}</body>\`) : html + editorSheet(theme);
	const head = /<head[^>]*>/i.exec(html);
	if (head) return html.slice(0, head.index + head[0].length) + script + html.slice(head.index + head[0].length);
	const doctype = /^\\s*<!doctype[^>]*>/i.exec(html);
	return doctype ? doctype[0] + script + html.slice(doctype[0].length) : script + html;
}
/** The profile as an editor is given it: JSON-LD of what it draws from, and no more. */
function jsonLdOf(profile) {
	const LV2 = "http://lv2plug.in/ns/lv2core#";
	const RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
	const RDFS = "http://www.w3.org/2000/01/rdf-schema#";
	return {
		"@context": {
			label: \`\${RDFS}label\`,
			comment: \`\${RDFS}comment\`,
			port: {
				"@id": \`\${LV2}port\`,
				"@container": "@set"
			},
			symbol: \`\${LV2}symbol\`,
			name: \`\${LV2}name\`,
			minimum: \`\${LV2}minimum\`,
			maximum: \`\${LV2}maximum\`,
			default: \`\${LV2}default\`,
			unit: {
				"@id": "http://lv2plug.in/ns/extensions/units#unit",
				"@type": "@id"
			},
			portProperty: {
				"@id": \`\${LV2}portProperty\`,
				"@type": "@id",
				"@container": "@set"
			},
			scalePoint: {
				"@id": \`\${LV2}scalePoint\`,
				"@container": "@set"
			},
			value: \`\${RDF}value\`
		},
		"@id": profile.iri,
		label: profile.label,
		comment: profile.comment ?? null,
		port: profile.ports.map((p) => ({
			"@id": \`\${profile.iri}#\${p.symbol}\`,
			symbol: p.symbol,
			name: p.name,
			minimum: p.min,
			maximum: p.max,
			default: p.default,
			comment: p.comment,
			unit: p.unitIri,
			portProperty: p.properties,
			scalePoint: p.scalePoints
		}))
	};
}
/** A rate limit, by the second. */
var limited = (limit) => {
	let from = performance.now();
	let count = 0;
	return () => {
		const now = performance.now();
		if (now - from >= 1e3) [from, count] = [now, 0];
		return count++ < limit;
	};
};
function createEditor(html, host, theme) {
	const element = document.createElement("iframe");
	element.setAttribute("sandbox", "allow-scripts");
	element.setAttribute("title", \`\${host.profile.label} editor\`);
	element.setAttribute("referrerpolicy", "no-referrer");
	element.style.cssText = \`display:block;border:0;width:560px;max-width:100%;height:\${FRAME_HEIGHT.min * 2}px;color-scheme:dark\`;
	element.srcdoc = withPrelude(html, theme);
	let ready = false;
	const shown = {};
	const toFrame = (message) => element.contentWindow?.postMessage(message, "*");
	const takeIn = limited(60);
	const takeOut = limited(60);
	const stop = host.fromProcessor((payload) => {
		if (ready && takeOut()) toFrame({
			type: "plugin",
			payload
		});
	});
	const timer = setInterval(() => {
		if (!ready) return;
		for (const [symbol, value] of Object.entries(host.values())) if (shown[symbol] !== value) toFrame({
			type: "parameter",
			symbol,
			value: shown[symbol] = value
		});
	}, 100);
	const onMessage = (event) => {
		if (event.source !== element.contentWindow) return;
		const message = event.data;
		if (!message || typeof message !== "object") return;
		switch (message.type) {
			case "ready":
				ready = true;
				Object.assign(shown, host.values());
				toFrame({
					type: "init",
					profile: jsonLdOf(host.profile),
					parameters: { ...shown },
					capabilities: []
				});
				return;
			case "parameter": {
				if (!ready || typeof message.symbol !== "string" || !Number.isFinite(message.value)) return;
				const applied = host.set(message.symbol, message.value);
				if (applied !== void 0) toFrame({
					type: "parameter",
					symbol: message.symbol,
					value: shown[message.symbol] = applied
				});
				return;
			}
			case "resize": {
				const height = Number(message.height);
				if (Number.isFinite(height)) element.style.height = \`\${Math.min(FRAME_HEIGHT.max, Math.max(FRAME_HEIGHT.min, Math.ceil(height)))}px\`;
				return;
			}
			case "plugin": if (ready && takeIn()) host.toProcessor(message.payload);
		}
	};
	window.addEventListener("message", onMessage);
	return {
		element,
		dispose() {
			clearInterval(timer);
			stop();
			window.removeEventListener("message", onMessage);
			element.remove();
		}
	};
}
// packages/plugins-gui/src/jig-skin-css.ts
var CSS_LIMITS = {
	bytes: 65536,
	rules: 500
};
var PROPERTY = new RegExp("^(" + [
	"display",
	"position",
	"top",
	"right",
	"bottom",
	"left",
	"inset(-.*)?",
	"z-index",
	"flex(-.*)?",
	"grid(-.*)?",
	"(row-|column-)?gap",
	"align-.*",
	"justify-.*",
	"place-.*",
	"order",
	"width",
	"height",
	"min-.*",
	"max-.*",
	"margin(-.*)?",
	"padding(-.*)?",
	"box-sizing",
	"overflow(-.*)?",
	"color",
	"background-color",
	"border(-.*)?",
	"outline(-.*)?",
	"box-shadow",
	"accent-color",
	"color-scheme",
	"container-type",
	"font-family",
	"font-size",
	"font-weight",
	"font-style",
	"line-height",
	"letter-spacing",
	"text-align",
	"text-transform",
	"white-space"
].join("|") + ")$");
/** The elements that a skin may contain, which a selector may therefore name. */
var ELEMENTS$1 = /* @__PURE__ */ new Set([
	"section",
	"div",
	"span",
	"header",
	"footer",
	"p",
	"h1",
	"h2",
	"h3",
	"h4",
	"h5",
	"h6",
	"ul",
	"ol",
	"li",
	"fieldset",
	"legend",
	"label",
	"output",
	"input",
	"select",
	"button"
]);
var DISPLAY = /* @__PURE__ */ new Set([
	"block",
	"inline",
	"inline-block",
	"flex",
	"grid",
	"contents"
]);
var POSITION = /* @__PURE__ */ new Set([
	"static",
	"relative",
	"absolute"
]);
var FAMILIES = /* @__PURE__ */ new Set([
	"sans-serif",
	"serif",
	"monospace",
	"system-ui",
	"ui-monospace",
	"ui-sans-serif",
	"ui-serif"
]);
var FUNCTION_REFUSED = /\\b(url|image-set|attr|env|var|expression)\\s*\\(/i;
var VALUE_CHARS = /^[A-Za-z0-9\\s.,%#()+\\-*/_]*$/;
var SELECTOR_CHARS = /^[A-Za-z0-9\\s.#>:\\-_[\\]]+$/;
var MEDIA = /^\\(\\s*(min|max)-(width|height)\\s*:\\s*[^()]+\\)(\\s+and\\s+\\(\\s*(min|max)-(width|height)\\s*:\\s*[^()]+\\))*$/;
var COMPOUND = /^(?:[a-z][a-z0-9]*)?(?:\\.[A-Za-z_-][\\w-]*|#[A-Za-z_-][\\w-]*|\\[data-param(?:-name|-text|-help)?\\]|:(?:hover|focus-visible|checked|first-child))*$/;
/** Top-level blocks of \`text\`, with their braces matched. A statement with no block has no body. */
function blocks(text) {
	const out = [];
	let depth = 0;
	let start = 0;
	let open = -1;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (c === "{") {
			if (depth === 0) open = i;
			depth++;
		} else if (c === "}") {
			depth--;
			if (depth < 0) return { error: "an unmatched closing brace" };
			if (depth === 0) {
				out.push({
					prelude: text.slice(start, open).trim(),
					body: text.slice(open + 1, i)
				});
				start = i + 1;
			}
		} else if (c === ";" && depth === 0) {
			out.push({
				prelude: text.slice(start, i).trim(),
				body: null
			});
			start = i + 1;
		}
	}
	if (depth !== 0) return { error: "an unclosed brace" };
	if (text.slice(start).trim()) out.push({
		prelude: text.slice(start).trim(),
		body: null
	});
	return out;
}
function declarationProblem(property, value) {
	if (property.startsWith("--")) return \`custom property \${property} is refused\`;
	if (!PROPERTY.test(property) || property.startsWith("border-image")) return \`property \${property} is not allowed\`;
	if (!VALUE_CHARS.test(value)) return \`\${property} has a character a value may not hold (a quote, a backslash or !important, for one)\`;
	if (FUNCTION_REFUSED.test(value)) return \`\${property} uses a refused function\`;
	if (property === "display" && !DISPLAY.has(value)) return \`display \${value} is not allowed\`;
	if (property === "position" && !POSITION.has(value)) return \`position \${value} is not allowed\`;
	if (property === "z-index" && !(/^\\d+$/.test(value) && Number(value) <= 10)) return \`z-index \${value} is not a whole number from 0 to 10\`;
	if (property === "container-type" && value !== "inline-size") return \`container-type \${value} is not allowed\`;
	return fontOrShadowProblem(property, value);
}
/** The two properties that have more to say than their name: a family that is generic, a blur that is small. */
function fontOrShadowProblem(property, value) {
	if (property === "font-family") {
		const bad = value.split(",").map((f) => f.trim().toLowerCase()).filter((f) => !FAMILIES.has(f));
		if (bad.length) return \`font-family \${bad[0]} is not a generic family\`;
	}
	if (property === "box-shadow") {
		const blur = Number(/-?\\d+(\\.\\d+)?px\\s+-?\\d+(\\.\\d+)?px\\s+(\\d+(\\.\\d+)?)px/.exec(value)?.[3] ?? 0);
		if (blur > 16) return \`box-shadow blur \${blur}px is over 16px\`;
	}
}
function declarations(selector, body, problems) {
	const kept = [];
	for (const raw of body.split(";")) {
		if (!raw.trim()) continue;
		const at = raw.indexOf(":");
		if (at < 0) {
			problems.push(\`\${selector}: a declaration with no colon\`);
			continue;
		}
		const property = raw.slice(0, at).trim().toLowerCase();
		const value = raw.slice(at + 1).trim();
		const problem = declarationProblem(property, value);
		if (problem) problems.push(\`\${selector}: \${problem}\`);
		else kept.push(\`\${property}:\${value}\`);
	}
	return kept;
}
/** The selector, checked and with its ids rewritten to \`prefix\`, or nothing with the problem recorded. */
function selectorOf(selector, prefix, problems) {
	const refused = selector.match(/(?<!:):([a-z-]+)/g)?.map((p) => p.slice(1)).find((name) => !/^(hover|focus-visible|checked|first-child)$/.test(name));
	if (refused) {
		problems.push(\`\${selector}: :\${refused} is not allowed\`);
		return;
	}
	if (!SELECTOR_CHARS.test(selector)) {
		problems.push(\`\${selector}: a character a selector may not hold\`);
		return;
	}
	if (selector.includes("::")) {
		problems.push(\`\${selector}: a pseudo-element is refused\`);
		return;
	}
	const parts = selector.trim().split(/\\s*>\\s*|\\s+/).filter(Boolean);
	if (parts.length > 4) {
		problems.push(\`\${selector}: more than four compound parts\`);
		return;
	}
	for (const part of parts) {
		const type = /^[a-z][a-z0-9]*/.exec(part)?.[0];
		if (COMPOUND.test(part) && (!type || ELEMENTS$1.has(type))) continue;
		problems.push(\`\${selector}: \${part} is not an allowed selector\`);
		return;
	}
	return selector.trim().replace(/#([A-Za-z_-][\\w-]*)/g, (_, id) => \`#\${prefix}\${id}\`);
}
function atRule(prelude, body, prefix, problems, insideLayer, counter) {
	const [name, ...rest] = prelude.slice(1).split(/\\s+/);
	const argument = rest.join(" ");
	if (body === null) {
		problems.push(\`@\${name} is refused\`);
		return "";
	}
	if (name === "layer") {
		if (insideLayer || argument !== "skin") {
			problems.push(\`@layer \${argument} is not the one skin layer\`);
			return "";
		}
		return rules(body, prefix, problems, true, counter);
	}
	if (name === "media" || name === "container") {
		if (!insideLayer) {
			problems.push(\`@\${name} sits outside @layer skin\`);
			return "";
		}
		if (!MEDIA.test(argument)) {
			problems.push(\`@\${name} \${argument}: only width and height conditions are allowed\`);
			return "";
		}
		return \`@\${name} \${argument}{\${rules(body, prefix, problems, true, counter)}}\`;
	}
	problems.push(\`@\${name} is refused\`);
	return "";
}
function rules(text, prefix, problems, insideLayer, counter) {
	const parsed = blocks(text);
	if ("error" in parsed) {
		problems.push(parsed.error);
		return "";
	}
	let out = "";
	for (const { prelude, body } of parsed) {
		if (prelude.startsWith("@")) {
			out += atRule(prelude, body, prefix, problems, insideLayer, counter);
			continue;
		}
		counter.rules++;
		if (!insideLayer) {
			problems.push(\`\${prelude}: a rule outside @layer skin\`);
			continue;
		}
		const selectors = prelude.split(",").map((s) => selectorOf(s.trim(), prefix, problems));
		const kept = declarations(prelude, body ?? "", problems);
		if (selectors.every(Boolean) && kept.length) out += \`\${selectors.join(",")}{\${kept.join(";")}}\`;
	}
	return out;
}
/** The rules rewritten inside one cascade layer, and the problems: with any, there is no css. */
function checkCss(text, prefix) {
	const problems = [];
	if (text.length > CSS_LIMITS.bytes) return {
		css: "",
		problems: [\`the stylesheet is \${text.length} bytes, over the \${CSS_LIMITS.bytes} limit\`]
	};
	const counter = { rules: 0 };
	const inner = rules(text.replace(/\\/\\*[\\s\\S]*?\\*\\//g, ""), prefix, problems, false, counter);
	if (counter.rules > CSS_LIMITS.rules) problems.push(\`\${counter.rules} rules, over the \${CSS_LIMITS.rules} limit\`);
	return {
		css: problems.length || !inner ? "" : \`@layer skin{\${inner}}\`,
		problems
	};
}
// packages/plugins-gui/src/jig-text.ts
var U = "http://lv2plug.in/ns/extensions/units#";
var UNIT_LABELS = {
	[\`\${U}hz\`]: "Hz",
	[\`\${U}ms\`]: "ms",
	[\`\${U}db\`]: "dB",
	[\`\${U}s\`]: "s",
	[\`\${U}pc\`]: "%",
	[\`\${U}semitone12TET\`]: "st",
	[\`\${U}cent\`]: "ct"
};
var SPOKEN_UNITS = {
	[\`\${U}hz\`]: "hertz",
	[\`\${U}ms\`]: "milliseconds",
	[\`\${U}db\`]: "decibels",
	[\`\${U}s\`]: "seconds",
	[\`\${U}pc\`]: "percent",
	[\`\${U}semitone12TET\`]: "semitones",
	[\`\${U}cent\`]: "cents"
};
/** The IRI of a unit that is written as \`dB\` or \`Hz\`, as a module that is not a Jig says it: none for a unit that is not known. */
function unitIriOf(units) {
	const wanted = units?.trim().toLowerCase();
	return Object.entries(UNIT_LABELS).find(([, label]) => label.toLowerCase() === wanted)?.[0];
}
var write = (port, value, names) => {
	const unit = port.unitIri ? names[port.unitIri] : void 0;
	const decimals = port.max - port.min > 20 ? 0 : 2;
	return \`\${value.toFixed(decimals)}\${unit ? \` \${unit}\` : ""}\`;
};
/** \`-18 dB\`, or the name of the value when it has one. */
function formatValue(port, value) {
	return port.scalePoints.find((p) => p.value === value)?.label ?? write(port, value, UNIT_LABELS);
}
/** \`-18 decibels\`. */
function spokenValue(port, value) {
	return port.scalePoints.find((p) => p.value === value)?.label ?? write(port, value, SPOKEN_UNITS);
}
/** Where the shape of a port says that it belongs (contract section 5.3): never the other way round. */
function widgetOf(port) {
	const LV2 = "http://lv2plug.in/ns/lv2core#";
	const enumeration = port.properties.includes(\`\${LV2}enumeration\`);
	if (port.properties.includes(\`\${LV2}toggled\`) || enumeration && port.scalePoints.length === 2) return "switch";
	if (enumeration && port.scalePoints.length > 2) return "selector";
	return "dial";
}
var joined = (items) => items.join(", ");
/** What the profile says of a plugin, as the lines of a table: nothing is a line that is empty. */
function aboutRows(profile) {
	const { about } = profile;
	const list = joined;
	return [
		["Name", profile.label],
		["About", profile.comment],
		["Format", "Jig"],
		["Version", about.version],
		["Vendor", about.vendor],
		["Developer", about.developer],
		["Licence", about.licence],
		["Roles", list(about.roles)],
		["Takes", list(about.accepts)],
		["Makes", list(about.produces)],
		["Audio in", String(profile.audioInputs)],
		["Audio out", String(profile.audioOutputs)],
		["Latency", about.latencyFrames ? \`\${about.latencyFrames} frames\` : void 0],
		["Needs", list(profile.requires.map((i) => i.split(/[#/]/).pop()))],
		["Parameters", String(profile.ports.length)],
		["State", profile.stateless ? "none, only the parameters" : "kept by the plugin"],
		["Cautions", about.cautions.join(" ")],
		["Address", profile.iri]
	].flatMap(([name, value]) => value ? [[name, value]] : []);
}
// packages/plugins-gui/src/jig-skin-html.ts
var HTML_SKIN_LIMITS = {
	bytes: 262144,
	elements: 2e3
};
/** A skin that is refused: every reason found, each naming where. */
var SkinError = class extends Error {
	problems;
	constructor(problems) {
		super(problems.length === 1 ? problems[0] : \`\${problems[0]} (and \${problems.length - 1} more)\`);
		this.name = "SkinError";
		this.problems = problems;
	}
};
var ATTRIBUTES$1 = /* @__PURE__ */ new Set([
	"class",
	"id",
	"lang",
	"title",
	"aria-hidden",
	"data-param",
	"data-param-name",
	"data-param-text",
	"data-param-help"
]);
var PER_ELEMENT = {
	input: ["type"],
	label: ["for"],
	button: ["type"]
};
var BOUND = [
	"data-param",
	"data-param-name",
	"data-param-text"
];
var KIND = {
	range: "dial",
	checkbox: "switch",
	select: "selector",
	button: "button"
};
/** \`div[2] > section[1] > input[1]\`: the element and where it is. */
function where(el) {
	const path = [];
	for (let node = el; node && node.tagName !== "BODY" && node.tagName !== "HTML"; node = node.parentElement) {
		const same = [...node.parentElement?.children ?? []].filter((s) => s.tagName === node.tagName);
		path.unshift(\`\${node.tagName.toLowerCase()}[\${same.indexOf(node) + 1}]\`);
	}
	return path.join(" > ") || "body";
}
function kindOf(el) {
	const tag = el.tagName.toLowerCase();
	return tag === "select" || tag === "button" ? tag : tag === "input" ? el.getAttribute("type") : null;
}
function checkElement(el, ids, bySymbol, into) {
	const tag = el.tagName.toLowerCase();
	const at = where(el);
	if (tag === "style") return;
	if (!ELEMENTS$1.has(tag)) {
		into.problems.push(\`\${at}: <\${tag}> is not an allowed element\`);
		return;
	}
	for (const attribute of el.getAttributeNames()) if (!ATTRIBUTES$1.has(attribute) && !(PER_ELEMENT[tag] ?? []).includes(attribute)) into.problems.push(\`\${at}: \${attribute} is not an allowed attribute on <\${tag}>\`);
	if (tag === "label" && el.hasAttribute("for") && !ids.has(el.getAttribute("for"))) into.problems.push(\`\${at}: for="\${el.getAttribute("for")}" names no element of this file\`);
	checkControl(el, tag, at, into);
	checkBindings(el, at, bySymbol, into);
}
/** What a control may be: an input is a range or a box, and each has a parameter to set, and a list gets its options from the host. */
function checkControl(el, tag, at, into) {
	if (tag === "input") {
		const type = el.getAttribute("type");
		if (type !== "range" && type !== "checkbox") into.problems.push(\`\${at}: <input type=\${type}> is not allowed\`);
	}
	if ((tag === "input" || tag === "select" || tag === "button") && !el.hasAttribute("data-param")) into.problems.push(\`\${at}: <\${tag}> without data-param is not allowed\`);
	if (tag === "select" && el.querySelector("option")) into.problems.push(\`\${at}: <select> has option children, which the host makes\`);
}
/** The ports that an element names must be of the plugin, and be of a kind that the element can set. */
function checkBindings(el, at, bySymbol, into) {
	for (const attribute of BOUND) {
		const symbol = el.getAttribute(attribute);
		if (symbol === null) continue;
		const port = bySymbol.get(symbol);
		if (!port) {
			into.omitted.push({
				element: at,
				reason: \`\${attribute}="\${symbol}" names no port of this plugin\`
			});
			continue;
		}
		const kind = kindOf(el);
		if (attribute === "data-param" && kind && KIND[kind] && KIND[kind] !== widgetOf(port)) into.omitted.push({
			element: at,
			reason: \`a \${kind} cannot set \${symbol}, which is a \${widgetOf(port)}\`
		});
	}
}
function checkHtmlSkin(doc, ports, prefix) {
	const into = {
		problems: [],
		omitted: [],
		css: ""
	};
	const bySymbol = new Map(ports.map((p) => [p.symbol, p]));
	const head = [...doc.head?.children ?? []];
	if (!doc.body) return {
		...into,
		problems: ["the skin has no body"]
	};
	for (const el of head) {
		const tag = el.tagName.toLowerCase();
		if (tag !== "style" && tag !== "title") into.problems.push(\`head > \${tag} is not allowed\`);
	}
	const elements = [...doc.body.querySelectorAll("*")];
	if (elements.length + head.length > HTML_SKIN_LIMITS.elements) into.problems.push(\`\${elements.length} elements, over the \${HTML_SKIN_LIMITS.elements} limit\`);
	const styles = [...head.filter((e) => e.tagName === "STYLE"), ...elements.filter((e) => e.tagName === "STYLE")];
	if (styles.length > 1) into.problems.push(\`\${styles.length} style elements, at most one is allowed\`);
	const ids = new Set(elements.map((e) => e.getAttribute("id")).filter((id) => !!id));
	for (const el of elements) checkElement(el, ids, bySymbol, into);
	if (styles.length === 1) {
		const checked = checkCss(styles[0].textContent ?? "", prefix);
		into.css = checked.css;
		for (const p of checked.problems) into.problems.push(\`style: \${p}\`);
	}
	return into;
}
/** The nodes of the skin, copied from what is allowed. Throws a \`SkinError\` naming every reason when it breaks a rule. */
function buildHtmlSkin(text, ports, prefix) {
	if (text.length > HTML_SKIN_LIMITS.bytes) throw new SkinError([\`the skin is \${text.length} bytes, over the \${HTML_SKIN_LIMITS.bytes} limit\`]);
	const doc = new DOMParser().parseFromString(text, "text/html");
	const { problems, omitted, css } = checkHtmlSkin(doc, ports, prefix);
	if (problems.length) throw new SkinError(problems);
	const bySymbol = new Map(ports.map((p) => [p.symbol, p]));
	const dropped = new Set(omitted.map((o) => o.element));
	const built = {
		root: document.createElement("div"),
		css,
		controls: [],
		texts: [],
		names: [],
		help: [],
		omitted
	};
	built.root.className = "html-skin";
	/** A copy of an element that is allowed: its attributes, with the ids that the skin names made its own, and a button that is no submit. */
	const clone = (source, at) => {
		const tag = source.tagName.toLowerCase();
		const made = document.createElement(tag);
		for (const name of source.getAttributeNames()) {
			const value = source.getAttribute(name);
			made.setAttribute(name, name === "id" || name === "for" ? \`\${prefix}\${value}\` : value);
		}
		if (tag === "button") made.setAttribute("type", "button");
		if (dropped.has(at)) for (const a of BOUND) made.removeAttribute(a);
		return made;
	};
	/** What the host needs to know of an element that it copied: the control that sets a port, the text that shows a value, the name and the help. */
	const note = (source, made, at) => {
		const symbol = source.getAttribute("data-param");
		if (symbol !== null && bySymbol.has(symbol)) built.controls.push({
			element: made,
			port: bySymbol.get(symbol),
			kind: kindOf(source)
		});
		if (source.hasAttribute("data-param-text") && !dropped.has(at)) built.texts.push({
			element: made,
			symbol: source.getAttribute("data-param-text")
		});
		if (source.hasAttribute("data-param-name") && !dropped.has(at)) built.names.push({
			element: made,
			symbol: source.getAttribute("data-param-name")
		});
		if (source.hasAttribute("data-param-help")) built.help.push(made);
	};
	const copy = (from, into) => {
		for (const child of from.childNodes) {
			if (child.nodeType === 3) {
				into.append(document.createTextNode(child.textContent ?? ""));
				continue;
			}
			if (child.nodeType !== 1 || child.tagName === "STYLE") continue;
			const source = child;
			const at = where(source);
			if (dropped.has(at) && source.hasAttribute("data-param")) continue;
			const made = clone(source, at);
			into.append(made);
			note(source, made, at);
			const tag = made.tagName.toLowerCase();
			if (tag !== "select" && tag !== "input") copy(source, made);
		}
	};
	copy(doc.body, built.root);
	return built;
}
var HOST_SHEET$1 = [
	":host{display:block;contain:layout paint style;isolation:isolate;container-type:inline-size;font-family:var(--font,system-ui,sans-serif)}",
	"select,input,button,output{font-family:inherit}",
	"input[type=range],select{min-height:44px}",
	"input[type=checkbox]{min-width:44px;min-height:44px}",
	"select{font-size:max(16px,1em)}",
	"input:focus-visible,select:focus-visible{outline:1px dashed var(--text-dim,#8c8c8c);outline-offset:-1px}",
	".control-help{min-height:1.4em;margin:6px 0 0}",
	".visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}"
].join("");
/** Makes what sets a port set it: a list of the named values, a box that is on or off, or a range. \`onValue\` is told what to show when the value is applied. */
function bindControl(kind, element, port, onChange, onValue) {
	if (kind === "select") {
		const select = element;
		select.replaceChildren(...port.scalePoints.map((p) => Object.assign(document.createElement("option"), {
			value: String(p.value),
			textContent: p.label
		})));
		select.addEventListener("change", () => onChange(port.symbol, Number(select.value)));
		onValue(port.symbol, (value) => {
			for (const option of select.options) option.selected = option.value === String(value);
		});
	} else if (kind === "checkbox") {
		const box = element;
		box.addEventListener("change", () => onChange(port.symbol, box.checked ? port.max : port.min));
		onValue(port.symbol, (value) => box.checked = value >= (port.min + port.max) / 2);
	} else {
		const range = element;
		range.min = String(port.min);
		range.max = String(port.max);
		range.step = String((port.max - port.min) / 200);
		range.addEventListener("input", () => onChange(port.symbol, Number(range.value)));
		onValue(port.symbol, (value) => {
			range.value = String(Math.min(port.max, Math.max(port.min, value)));
			range.setAttribute("aria-valuetext", spokenValue(port, value));
		});
	}
}
/** What a port says of itself is read by a screen reader with the control, as a text that is not seen. */
function describeBy(element, port) {
	const words = document.createElement("span");
	words.className = "visually-hidden";
	words.id = \`\${element.id}-help\`;
	words.textContent = port.comment ?? "";
	element.after(words);
	element.setAttribute("aria-describedby", words.id);
}
/** The panel of an HTML skin, in a shadow root, operating \`onChange(symbol, value)\`. */
function createHtmlSkinPanel(text, ports, onChange, scope, help) {
	const skin = buildHtmlSkin(text, ports, \`\${scope}-\`);
	const host = document.createElement("div");
	const shadow = host.attachShadow({ mode: "open" });
	const sheet = document.createElement("style");
	sheet.textContent = \`\${skin.css}\${HOST_SHEET$1}\`;
	shadow.append(sheet, skin.root);
	const bySymbol = new Map(ports.map((p) => [p.symbol, p]));
	const bound = /* @__PURE__ */ new Set();
	const warnings = skin.omitted.map((o) => \`\${o.element}: \${o.reason}\`);
	const setters = /* @__PURE__ */ new Map();
	const onValue = (symbol, fn) => setters.set(symbol, [...setters.get(symbol) ?? [], fn]);
	let focused = null;
	const lines = help ? [] : skin.help.length ? skin.help : [Object.assign(document.createElement("p"), { className: "control-help" })];
	if (!help && !skin.help.length) skin.root.append(lines[0]);
	for (const line of lines) line.setAttribute("aria-hidden", "true");
	const showHelp = (port) => {
		help?.(port);
		for (const line of lines) {
			line.replaceChildren();
			if (!port?.comment) continue;
			const name = document.createElement("b");
			name.textContent = port.name;
			line.append(name, document.createTextNode(\` \${port.comment}\`));
		}
	};
	for (const { element, symbol } of skin.names) element.textContent = bySymbol.get(symbol)?.name ?? symbol;
	const labelFor = new Map([...skin.root.querySelectorAll("label[for]")].map((l) => [l.getAttribute("for"), l]));
	const namedByHost = new Set(skin.names.map((n) => n.element));
	for (const { element, port, kind } of skin.controls) {
		if (kind === "button") {
			element.remove();
			continue;
		}
		bound.add(port.symbol);
		const label = labelFor.get(element.getAttribute("id"));
		if (label && !namedByHost.has(label) && label.textContent?.trim() && !port.name.toLowerCase().includes(label.textContent.trim().toLowerCase())) warnings.push(\`the label "\${label.textContent.trim()}" is not part of the name of the port, "\${port.name}"\`);
		element.setAttribute("aria-label", port.name);
		if (!element.id) element.id = \`\${scope}-skin-\${port.symbol}\`;
		bindControl(kind, element, port, onChange, onValue);
		if (port.comment) {
			describeBy(element, port);
			element.addEventListener("pointerenter", () => showHelp(port));
			element.addEventListener("pointerleave", () => showHelp(focused));
			element.addEventListener("focus", () => showHelp(focused = port));
			element.addEventListener("blur", () => showHelp(focused = null));
			element.addEventListener("keydown", (event) => {
				if (event.key === "Escape") showHelp(null);
			});
		}
	}
	for (const { element, symbol } of skin.texts) {
		const port = bySymbol.get(symbol);
		if (!port) continue;
		element.setAttribute("aria-hidden", "true");
		onValue(symbol, (value) => element.textContent = formatValue(port, value));
	}
	return {
		element: host,
		bound,
		warnings,
		update: (symbol, value) => {
			for (const fn of setters.get(symbol) ?? []) fn(value);
		}
	};
}
// packages/plugins-gui/src/jig-skin-svg.ts
var SVG_NS = "http://www.w3.org/2000/svg";
var SKIN_LIMITS = {
	bytes: 524288,
	elements: 5e3
};
var JIG = "http://purl.org/stuff/jigdaw/";
var ELEMENTS = /* @__PURE__ */ new Set([
	"svg",
	"g",
	"defs",
	"title",
	"desc",
	"path",
	"rect",
	"circle",
	"ellipse",
	"line",
	"polyline",
	"polygon",
	"text",
	"tspan",
	"linearGradient",
	"radialGradient",
	"stop",
	"clipPath",
	"use"
]);
var ATTRIBUTES = /* @__PURE__ */ new Set([
	"id",
	"viewBox",
	"width",
	"height",
	"preserveAspectRatio",
	"x",
	"y",
	"x1",
	"y1",
	"x2",
	"y2",
	"cx",
	"cy",
	"r",
	"rx",
	"ry",
	"fx",
	"fy",
	"fr",
	"dx",
	"dy",
	"d",
	"points",
	"transform",
	"offset",
	"gradientUnits",
	"gradientTransform",
	"spreadMethod",
	"clipPathUnits",
	"fill",
	"fill-opacity",
	"fill-rule",
	"clip-rule",
	"clip-path",
	"stroke",
	"stroke-width",
	"stroke-opacity",
	"stroke-linecap",
	"stroke-linejoin",
	"stroke-miterlimit",
	"stroke-dasharray",
	"stroke-dashoffset",
	"stop-color",
	"stop-opacity",
	"opacity",
	"display",
	"visibility",
	"paint-order",
	"font-family",
	"font-size",
	"font-weight",
	"font-style",
	"text-anchor",
	"dominant-baseline",
	"letter-spacing",
	"style",
	"href"
]);
var STYLE_PROPERTIES = new Set([...ATTRIBUTES].filter((a) => a.includes("-") || [
	"fill",
	"stroke",
	"opacity",
	"display",
	"visibility"
].includes(a)));
var FRAGMENT = /^#([^\\s()'"]+)$/;
var URL_REFERENCE = /url\\(\\s*([^)]*?)\\s*\\)/gi;
var unquote = (s) => s.replace(/^['"]|['"]$/g, "");
/** A value may name something only by a fragment of this file. */
function checkValue(value, at) {
	if (/javascript:|@import|expression\\(/i.test(value)) throw new SkinError([\`an attribute value runs or imports code: \${value.slice(0, 40)} (at \${at})\`]);
	for (const m of value.matchAll(URL_REFERENCE)) if (!FRAGMENT.test(unquote(m[1]))) throw new SkinError([\`a url() leaves the file: \${m[0]} (at \${at})\`]);
}
/** The nodes of the artwork, copied from what is allowed. Throws a \`SkinError\` for what is not. */
function buildArtwork(text, prefix) {
	if (text.length > SKIN_LIMITS.bytes) throw new SkinError([\`the artwork is \${text.length} bytes; the limit is \${SKIN_LIMITS.bytes}\`]);
	const doc = new DOMParser().parseFromString(text, "image/svg+xml");
	const failure = doc.getElementsByTagName("parsererror")[0];
	if (failure) throw new SkinError([\`the artwork is not well formed XML: \${failure.textContent?.trim().split("\\n")[0]}\`]);
	const root = doc.documentElement;
	if (root.namespaceURI !== "http://www.w3.org/2000/svg" || root.localName !== "svg") throw new SkinError(["the artwork root is not an svg element in the SVG namespace"]);
	const ids = /* @__PURE__ */ new Map();
	const elements = /* @__PURE__ */ new Map();
	let count = 0;
	const rename = (value) => value.replace(URL_REFERENCE, (all, ref) => {
		const m = FRAGMENT.exec(unquote(ref));
		return m ? \`url(#\${prefix}\${m[1]})\` : all;
	});
	const copyAttribute = (attr, target, at) => {
		const name = attr.localName;
		if (attr.namespaceURI && attr.namespaceURI !== "http://www.w3.org/2000/svg") return;
		if (/^on/i.test(name)) throw new SkinError([\`event attribute \${name} is not allowed (at \${at})\`]);
		if (!ATTRIBUTES.has(name)) return;
		const value = attr.value;
		if (name === "href") {
			const m = FRAGMENT.exec(value);
			if (!m) throw new SkinError([\`href "\${value.slice(0, 40)}" leaves the file (at \${at})\`]);
			target.setAttribute("href", \`#\${prefix}\${m[1]}\`);
		} else if (name === "style") {
			if (value.includes("\\\\")) throw new SkinError([\`a style attribute uses a CSS escape (at \${at})\`]);
			checkValue(value, at);
			const kept = value.split(";").map((s) => s.trim()).filter(Boolean).flatMap((decl) => {
				const i = decl.indexOf(":");
				const property = decl.slice(0, i).trim().toLowerCase();
				return i > 0 && STYLE_PROPERTIES.has(property) ? [\`\${property}:\${rename(decl.slice(i + 1).trim())}\`] : [];
			});
			if (kept.length) target.setAttribute("style", kept.join(";"));
		} else {
			checkValue(value, at);
			if (name === "id") {
				if (ids.has(value)) throw new SkinError([\`the id "\${value}" is used twice (at \${at})\`]);
				ids.set(value, 0);
				elements.set(value, target);
				target.setAttribute("id", prefix + value);
			} else target.setAttribute(name, rename(value));
		}
	};
	const copy = (source, stack) => {
		const name = source.localName;
		if (source.namespaceURI !== "http://www.w3.org/2000/svg") return null;
		const at = stack.join(" > ");
		if (!ELEMENTS.has(name)) throw new SkinError([\`<\${name}> is not an allowed element (at \${at})\`]);
		if (++count > SKIN_LIMITS.elements) throw new SkinError([\`the artwork has more than \${SKIN_LIMITS.elements} elements (at \${at})\`]);
		const target = document.createElementNS(SVG_NS, name);
		for (const attr of source.attributes) copyAttribute(attr, target, at);
		const counts = /* @__PURE__ */ new Map();
		for (const child of source.childNodes) if (child.nodeType === 1) {
			const element = child;
			const n = (counts.get(element.localName) ?? 0) + 1;
			counts.set(element.localName, n);
			const made = copy(element, [...stack, \`\${element.localName}[\${n}]\`]);
			if (made) target.append(made);
		} else if (child.nodeType === 3 && [
			"text",
			"tspan",
			"title",
			"desc"
		].includes(name)) target.append(document.createTextNode(child.nodeValue ?? ""));
		const authorId = source.getAttribute("id");
		if (authorId !== null && ids.has(authorId)) ids.set(authorId, target.children.length);
		return target;
	};
	return {
		svg: copy(root, ["svg"]),
		ids,
		elements
	};
}
var KINDS = {
	[\`\${JIG}RotaryControl\`]: "rotary",
	[\`\${JIG}LinearControl\`]: "linear",
	[\`\${JIG}ToggleControl\`]: "toggle",
	[\`\${JIG}SelectorControl\`]: "selector",
	[\`\${JIG}ReadoutControl\`]: "readout"
};
/** What a skin document says: its artwork and its controls, in the order of their names (a skin states none). */
function readSkin(text, retrieved) {
	const { triples, base } = readTurtle(text, retrieved);
	const get = (s, p) => triples.get(s)?.get(JIG + p) ?? [];
	const str = (s, p) => get(s, p).find((t) => typeof t === "string");
	const num = (s, p) => get(s, p).find((t) => typeof t === "number");
	const iris = (s, p) => get(s, p).flatMap((t) => typeof t === "object" ? [t.iri] : []);
	const art = iris(base, "artwork")[0];
	const location = art ? iris(art, "location")[0] : void 0;
	const integrity = art ? str(art, "integrity") : void 0;
	if (!location || !integrity) throw new SkinError(["the skin names no artwork with a location and a digest"]);
	const types = (iri) => triples.get(iri)?.get("http://www.w3.org/1999/02/22-rdf-syntax-ns#type") ?? [];
	const controls = iris(base, "control").map((id) => ({
		id,
		kind: types(id).flatMap((t) => typeof t === "object" && KINDS[t.iri] ? [KINDS[t.iri]] : [])[0] ?? null,
		boundSymbol: str(id, "boundSymbol") ?? null,
		element: str(id, "element") ?? null,
		hitElement: str(id, "hitElement") ?? null,
		pivotElement: str(id, "pivotElement") ?? null,
		trackElement: str(id, "trackElement") ?? null,
		angleMin: num(id, "angleMin") ?? null,
		angleMax: num(id, "angleMax") ?? null
	})).toSorted((a, b) => a.id.localeCompare(b.id));
	return {
		base,
		artwork: {
			location,
			integrity
		},
		controls
	};
}
/** How many positions a port has, for a control that shows one child group for each. */
function stepsOf(port) {
	if (port.properties.includes("http://lv2plug.in/ns/lv2core#toggled")) return 2;
	if (port.scalePoints.length > 0) return port.scalePoints.length;
	const span = port.max - port.min;
	return Number.isInteger(span) ? span + 1 : null;
}
/** The controls that can be drawn, and the others with the reason: a control nobody can use is left out. */
function checkSkin(skin, artwork, ports) {
	const bySymbol = new Map(ports.map((p) => [p.symbol, p]));
	const omitted = [];
	const keep = [];
	const bound = /* @__PURE__ */ new Set();
	for (const control of skin.controls) {
		const refuse = (reason) => omitted.push({
			control: control.id,
			reason
		});
		const port = control.boundSymbol ? bySymbol.get(control.boundSymbol) : void 0;
		if (control.kind === null) refuse("it has no control class");
		else if (!port) refuse(\`the plugin declares no port "\${control.boundSymbol}"\`);
		else if (control.kind !== "readout" && bound.has(port.symbol)) refuse(\`port "\${port.symbol}" is already bound by an earlier control\`);
		else {
			const missing = [
				["jig:element", control.element],
				["jig:hitElement", control.hitElement],
				["jig:pivotElement", control.pivotElement],
				["jig:trackElement", control.trackElement]
			].filter(([, id]) => id !== null && !artwork.ids.has(id)).map(([t, id]) => \`\${t} "\${id}"\`);
			if (control.element === null) missing.push("jig:element (none given)");
			if (missing.length) refuse(\`the artwork has no element for \${missing.join(", ")}\`);
			else if (control.kind === "toggle" && artwork.ids.get(control.element) !== 2) refuse(\`a toggle needs 2 child groups and "\${control.element}" has \${artwork.ids.get(control.element)}\`);
			else if (control.kind === "selector" && stepsOf(port) === null) refuse(\`port "\${port.symbol}" has no whole number of steps to choose between\`);
			else if (control.kind === "selector" && artwork.ids.get(control.element) !== stepsOf(port)) refuse(\`a selector for "\${port.symbol}" needs \${stepsOf(port)} child groups and "\${control.element}" has \${artwork.ids.get(control.element)}\`);
			else {
				if (control.kind !== "readout") bound.add(port.symbol);
				keep.push(control);
			}
		}
	}
	return {
		keep,
		omitted
	};
}
var clamp = (n, low, high) => Math.min(high, Math.max(low, n));
/** A port that is felt by ratios (a frequency, a time) is turned on a scale of logarithms. */
var isLog = (port) => port.min > 0 && port.properties.includes("http://lv2plug.in/ns/ext/port-props#logarithmic");
/** Where in its range a value is, from 0 to 1, and the value at such a place. */
var fractionOf = (port, value) => port.max === port.min ? 0 : clamp(isLog(port) ? Math.log(value / port.min) / Math.log(port.max / port.min) : (value - port.min) / (port.max - port.min), 0, 1);
var valueAt = (port, fraction) => isLog(port) ? port.min * (port.max / port.min) ** fraction : port.min + fraction * (port.max - port.min);
var HOST_SHEET = [
	":host{display:block;max-width:100%;font-family:var(--font,system-ui,sans-serif)}",
	".skin{position:relative;width:100%;margin:0 auto}",
	".skin svg{display:block;width:100%;height:auto}",
	".skin-hit{position:absolute;transform:translate(-50%,-50%);min-width:44px;min-height:44px;touch-action:none;cursor:pointer}",
	".skin-hit.drag-y{cursor:ns-resize}",
	".skin-hit.drag-x{cursor:ew-resize}",
	".skin-hit:focus-within{outline:1px dashed var(--text-dim,#8c8c8c);outline-offset:-1px}",
	".skin-input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;pointer-events:none}"
].join("");
var withTurn = (base, turn) => [base, turn].filter(Boolean).join(" ");
var withSlide = (base, slide) => [slide, base].filter(Boolean).join(" ");
var TRAVEL = 160;
/** A drag up is more, as every fader and knob agrees; Shift is fine. */
function attachDrag(box, input, port) {
	let dragging = null;
	const move = (event) => {
		if (!dragging || event.pointerId !== dragging.id) return;
		const moved = (dragging.y - event.clientY) / (event.shiftKey ? 960 : TRAVEL);
		const next = valueAt(port, clamp(fractionOf(port, dragging.from) + moved, 0, 1));
		if (Number(input.value) === next) return;
		input.value = String(next);
		input.dispatchEvent(new Event("input", { bubbles: true }));
	};
	const end = (event) => {
		if (!dragging || event.pointerId !== dragging.id) return;
		dragging = null;
		box.removeEventListener("pointermove", move);
		box.removeEventListener("pointerup", end);
		box.removeEventListener("pointercancel", end);
	};
	box.addEventListener("pointerdown", (event) => {
		if (event.button !== 0) return;
		dragging = {
			y: event.clientY,
			from: Number(input.value),
			id: event.pointerId
		};
		input.focus();
		event.preventDefault();
		box.setPointerCapture(event.pointerId);
		box.addEventListener("pointermove", move);
		box.addEventListener("pointerup", end);
		box.addEventListener("pointercancel", end);
	});
}
/** A press on a linear control sets the value where the pointer is along the track, and a drag follows. */
function attachTrackDrag(box, input, port, track, horizontal) {
	let dragging = false;
	const at = (event) => {
		const r = track.getBoundingClientRect();
		const next = valueAt(port, clamp(horizontal() ? (event.clientX - r.left) / r.width : (r.bottom - event.clientY) / r.height, 0, 1));
		if (Number(input.value) === next) return;
		input.value = String(next);
		input.dispatchEvent(new Event("input", { bubbles: true }));
	};
	const move = (event) => dragging && at(event);
	const end = () => {
		dragging = false;
		box.removeEventListener("pointermove", move);
		box.removeEventListener("pointerup", end);
		box.removeEventListener("pointercancel", end);
	};
	box.addEventListener("pointerdown", (event) => {
		if (event.button !== 0) return;
		dragging = true;
		input.focus();
		event.preventDefault();
		at(event);
		box.setPointerCapture(event.pointerId);
		box.addEventListener("pointermove", move);
		box.addEventListener("pointerup", end);
		box.addEventListener("pointercancel", end);
	});
}
/** The panel of an SVG skin, in a shadow root, operating \`onChange(symbol, value)\`. */
var measure = (el) => el?.getBBox?.();
var place = (b) => [Number.parseFloat(b.style.top) || 0, Number.parseFloat(b.style.left) || 0];
function createSvgSkinPanel(skin, artworkText, ports, onChange, scope, help) {
	const artwork = buildArtwork(artworkText, \`\${scope}-\`);
	const { keep, omitted } = checkSkin(skin, artwork, ports);
	const host = document.createElement("div");
	const shadow = host.attachShadow({ mode: "open" });
	const sheet = document.createElement("style");
	sheet.textContent = HOST_SHEET;
	const wrap = document.createElement("div");
	wrap.className = "skin";
	wrap.append(artwork.svg);
	shadow.append(sheet, wrap);
	const viewBox = (artwork.svg.getAttribute("viewBox") ?? "").trim().split(/[\\s,]+/).map(Number);
	if (viewBox.length !== 4 || !viewBox.every(Number.isFinite) || viewBox[2] <= 0 || viewBox[3] <= 0) throw new SkinError(["a skin artwork needs a viewBox, which is what the hit areas are placed by"]);
	wrap.style.maxWidth = \`\${viewBox[2]}px\`;
	const [vx, vy, vw, vh] = viewBox;
	const byPort = new Map(ports.map((p) => [p.symbol, p]));
	const renderers = /* @__PURE__ */ new Map();
	const fitters = [];
	const bound = /* @__PURE__ */ new Set();
	const render = (symbol, fn) => renderers.set(symbol, [...renderers.get(symbol) ?? [], fn]);
	function hitArea(control, port, input) {
		const box = document.createElement("div");
		box.className = "skin-hit";
		input.id = \`\${scope}-skin-\${port.symbol}\`;
		input.className = "skin-input";
		input.setAttribute("aria-label", port.name);
		box.append(input);
		wrap.append(box);
		if (help) {
			let focused = false;
			box.addEventListener("pointerenter", () => help(port));
			box.addEventListener("pointerleave", () => help(focused ? port : null));
			input.addEventListener("focus", () => help((focused = true, port)));
			input.addEventListener("blur", () => help((focused = false, null)));
		}
		const target = artwork.elements.get(control.hitElement ?? control.element);
		fitters.push(() => {
			const b = measure(target);
			if (!b || !b.width && !b.height) return;
			box.style.left = \`\${(b.x + b.width / 2 - vx) / vw * 100}%\`;
			box.style.top = \`\${(b.y + b.height / 2 - vy) / vh * 100}%\`;
			box.style.width = \`\${b.width / vw * 100}%\`;
			box.style.height = \`\${b.height / vh * 100}%\`;
		});
		return box;
	}
	const rangeInput = (port, step) => {
		const input = document.createElement("input");
		input.type = "range";
		input.min = String(port.min);
		input.max = String(port.max);
		input.step = isLog(port) ? "any" : String(step ?? (port.max - port.min) / 200);
		input.value = String(port.default);
		input.addEventListener("input", () => onChange(port.symbol, Number(input.value)));
		return input;
	};
	const again = (symbol, input) => fitters.push(() => {
		for (const f of renderers.get(symbol) ?? []) f(Number(input.value));
	});
	const fraction = fractionOf;
	for (const control of keep) {
		const port = byPort.get(control.boundSymbol);
		const element = artwork.elements.get(control.element);
		if (control.kind === "readout") {
			element.setAttribute("aria-hidden", "true");
			render(port.symbol, (v) => element.textContent = formatValue(port, v));
			continue;
		}
		bound.add(port.symbol);
		if (control.kind === "rotary") {
			const input = rangeInput(port);
			const box = hitArea(control, port, input);
			box.classList.add("drag-y");
			attachDrag(box, input, port);
			const base = element.getAttribute("transform") ?? "";
			const pivot = artwork.elements.get(control.pivotElement ?? control.element);
			let centre = {
				x: 0,
				y: 0
			};
			fitters.push(() => {
				const b = measure(pivot);
				if (b && (b.width || b.height)) centre = {
					x: b.x + b.width / 2,
					y: b.y + b.height / 2
				};
			});
			render(port.symbol, (v) => {
				input.value = String(v);
				input.setAttribute("aria-valuetext", spokenValue(port, v));
				const angle = control.angleMin + (control.angleMax - control.angleMin) * fraction(port, v);
				element.setAttribute("transform", withTurn(base, \`rotate(\${angle} \${centre.x} \${centre.y})\`));
			});
			again(port.symbol, input);
		} else if (control.kind === "linear") {
			const input = rangeInput(port);
			const box = hitArea(control, port, input);
			const track = artwork.elements.get(control.trackElement);
			const base = element.getAttribute("transform") ?? "";
			let travel = {
				dx: 0,
				dy: 0,
				horizontal: true
			};
			fitters.push(() => {
				const b = measure(track);
				if (!b || !b.width && !b.height) return;
				const horizontal = b.width >= b.height;
				box.classList.toggle("drag-x", horizontal);
				box.classList.toggle("drag-y", !horizontal);
				travel = {
					dx: horizontal ? b.width : 0,
					dy: horizontal ? 0 : -b.height,
					horizontal
				};
			});
			attachTrackDrag(box, input, port, track, () => travel.horizontal);
			render(port.symbol, (v) => {
				input.value = String(v);
				input.setAttribute("aria-valuetext", spokenValue(port, v));
				if (!travel.horizontal) input.setAttribute("aria-orientation", "vertical");
				const f = fraction(port, v);
				element.setAttribute("transform", withSlide(base, \`translate(\${travel.dx * f} \${travel.dy * f})\`));
			});
			again(port.symbol, input);
		} else if (control.kind === "toggle") {
			const input = document.createElement("input");
			input.type = "checkbox";
			input.setAttribute("role", "switch");
			const box = hitArea(control, port, input);
			input.addEventListener("change", () => onChange(port.symbol, input.checked ? port.max : port.min));
			box.addEventListener("click", (event) => {
				if (event.target === input) return;
				input.focus();
				input.checked = !input.checked;
				input.dispatchEvent(new Event("change", { bubbles: true }));
			});
			const [off, on] = [...element.children];
			render(port.symbol, (v) => {
				const isOn = v >= (port.min + port.max) / 2;
				input.checked = isOn;
				input.setAttribute("aria-checked", String(isOn));
				off?.setAttribute("display", isOn ? "none" : "inline");
				on?.setAttribute("display", isOn ? "inline" : "none");
			});
		} else if (control.kind === "selector") {
			const steps = port.scalePoints.length ? port.scalePoints.map((p) => p.value) : null;
			const count = steps ? steps.length : port.max - port.min + 1;
			const input = document.createElement("input");
			input.type = "range";
			input.min = "0";
			input.max = String(count - 1);
			input.step = "1";
			input.value = "0";
			const valueOf = (index) => steps ? steps[index] : port.min + index;
			input.addEventListener("input", () => onChange(port.symbol, valueOf(Number(input.value))));
			hitArea(control, port, input).addEventListener("click", (event) => {
				if (event.target === input) return;
				input.focus();
				input.value = String((Number(input.value) + 1) % count);
				input.dispatchEvent(new Event("input", { bubbles: true }));
			});
			const groups = [...element.children];
			render(port.symbol, (v) => {
				const index = Math.max(0, steps ? steps.indexOf(v) : Math.round(v - port.min));
				input.value = String(index);
				for (const [i, g] of groups.entries()) g.setAttribute("display", i === index ? "inline" : "none");
				input.setAttribute("aria-valuetext", port.scalePoints[index]?.label ?? String(valueOf(index)));
			});
		}
	}
	return {
		element: host,
		bound,
		warnings: omitted.map((o) => \`\${o.control}: \${o.reason}\`),
		update: (symbol, value) => {
			for (const fn of renderers.get(symbol) ?? []) fn(value);
		},
		fit: () => {
			for (const fn of fitters) fn();
			const boxes = [...wrap.querySelectorAll(".skin-hit")];
			const sorted = boxes.toSorted((a, b) => {
				const [ay, ax] = place(a);
				const [by, bx] = place(b);
				return Math.abs(ay - by) < 2 ? ax - bx : ay - by;
			});
			if (!sorted.every((b, i) => b === boxes[i])) for (const b of sorted) wrap.append(b);
		}
	};
}
// packages/plugins-gui/src/jig-panel.ts
var SVG = "http://www.w3.org/2000/svg";
/** The height of what a port is set with, the same for all, so that a name is as far from a list as from a knob. */
var WIDGET = 48;
var R = 18;
var SWEEP = 135;
var svg = (name, attributes) => {
	const element = document.createElementNS(SVG, name);
	for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
	return element;
};
var at = (angle) => \`\${(24 + R * Math.sin(angle * Math.PI / 180)).toFixed(2)} \${(24 - R * Math.cos(angle * Math.PI / 180)).toFixed(2)}\`;
function sheet(theme) {
	return \`
    :host{display:block;contain:layout paint style;isolation:isolate;font-family:var(--font,system-ui,sans-serif);font-size:12px;color:\${theme.fg};color-scheme:\${theme.scheme};accent-color:\${theme.accent}}
    .controls{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:18px 0}
    .control{display:flex;flex-direction:column;align-items:center;gap:6px;padding:0 6px;min-width:0;grid-column:span 1}
    .control-selector{grid-column:span 2}
    label{color:\${theme.dim};text-align:center}
    .widget{height:\${WIDGET}px;width:100%;display:flex;align-items:center;justify-content:center;position:relative}
    select{width:100%;min-width:0;height:44px;box-sizing:border-box;font:inherit;font-size:max(16px,1em);color:\${theme.fg};color-scheme:\${theme.scheme};background-color:\${theme.well};border:1px solid \${theme.grid};border-radius:6px;appearance:none;-webkit-appearance:none;padding:0 34px 0 12px;background-image:url("data:image/svg+xml,\${encodeURIComponent(\`<svg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'><path d='M1 1.5l5 5 5-5' fill='none' stroke='\${theme.dim}' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/></svg>\`)}");background-repeat:no-repeat;background-position:right 12px center}
    select option{background:\${theme.well};color:\${theme.fg}}
    input[type=checkbox]{width:44px;height:44px;margin:0;color-scheme:\${theme.scheme}}
    .dial{width:\${WIDGET}px;height:\${WIDGET}px;position:relative;cursor:ns-resize;touch-action:none}
    .dial svg{display:block;width:100%;height:100%}
    .dial input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;pointer-events:none}
    .value{min-height:1.4em}
    select:focus-visible,input[type=checkbox]:focus-visible,.dial:focus-within{outline:1px dashed var(--text-dim,#8c8c8c);outline-offset:-1px}
  \`;
}
/**
* The window of a module: what it is made of, one under the other, as wide as a panel of seven controls is. A part is what
* \`data-part\` says it is, and the window shows the parts as it is told.
*/
var PANEL_WIDTH = "560px";
function guiBox(scheme, parts, width = PANEL_WIDTH) {
	const box = document.createElement("div");
	box.style.cssText = \`display:flex;flex-direction:column;width:\${width};max-width:100%;color-scheme:\${scheme}\`;
	box.append(...parts);
	return box;
}
/** Says that an element is a part of the window of a module, with the name that its button has. */
function markPart(id, label, ...elements) {
	for (const element of elements) {
		element.dataset.part = id;
		element.dataset.label = label;
	}
}
function createPanel(ports, onChange, scope, help, theme = DARK) {
	const host = document.createElement("div");
	const shadow = host.attachShadow({ mode: "open" });
	const style = document.createElement("style");
	style.textContent = sheet(theme);
	const controls = document.createElement("div");
	controls.className = "controls";
	shadow.append(style, controls);
	const setters = /* @__PURE__ */ new Map();
	for (const port of ports) {
		const kind = widgetOf(port);
		const id = \`\${scope}-\${port.symbol}\`;
		const cell = document.createElement("div");
		cell.className = \`control control-\${kind === "dial" ? "dial" : kind}\`;
		const label = document.createElement("label");
		label.htmlFor = id;
		label.textContent = port.name;
		const widget = document.createElement("div");
		widget.className = "widget";
		const value = document.createElement("output");
		value.className = "value";
		value.htmlFor = id;
		let focus;
		let set;
		if (kind === "selector") {
			const select = document.createElement("select");
			select.id = id;
			for (const point of port.scalePoints) {
				const option = document.createElement("option");
				option.value = String(point.value);
				option.textContent = point.label;
				select.append(option);
			}
			select.addEventListener("change", () => onChange(port.symbol, Number(select.value)));
			widget.append(select);
			focus = select;
			set = (v) => select.value = String(v);
		} else if (kind === "switch") {
			const box = document.createElement("input");
			box.type = "checkbox";
			box.id = id;
			box.addEventListener("change", () => onChange(port.symbol, box.checked ? port.max : port.min));
			widget.append(box);
			focus = box;
			set = (v) => {
				box.checked = v >= (port.min + port.max) / 2;
				value.textContent = formatValue(port, box.checked ? port.max : port.min);
			};
		} else {
			const dial = document.createElement("div");
			dial.className = "dial";
			const face = svg("svg", {
				viewBox: "0 0 48 48",
				"aria-hidden": "true",
				focusable: "false"
			});
			const track = svg("path", {
				d: \`M \${at(-135)} A \${R} \${R} 0 1 1 \${at(SWEEP)}\`,
				fill: "none",
				stroke: theme.grid,
				"stroke-width": "4",
				"stroke-linecap": "round"
			});
			const arc = svg("path", {
				fill: "none",
				stroke: theme.accent,
				"stroke-width": "4",
				"stroke-linecap": "round"
			});
			const hand = svg("line", {
				x1: "24",
				y1: "17",
				x2: "24",
				y2: String(8),
				stroke: theme.fg,
				"stroke-width": "3",
				"stroke-linecap": "round"
			});
			face.append(track, arc, hand);
			const input = document.createElement("input");
			input.type = "range";
			input.id = id;
			input.min = String(port.min);
			input.max = String(port.max);
			input.step = port.type !== "float" ? "1" : isLog(port) ? "any" : String((port.max - port.min) / 200);
			input.addEventListener("input", () => onChange(port.symbol, Number(input.value)));
			dial.append(face, input);
			attachDrag(dial, input, port);
			widget.append(dial);
			focus = input;
			set = (v) => {
				const angle = -135 + 270 * fractionOf(port, v);
				hand.setAttribute("transform", \`rotate(\${angle.toFixed(2)} 24 24)\`);
				arc.setAttribute("d", angle > -134.5 ? \`M \${at(-135)} A \${R} \${R} 0 \${angle + SWEEP > 180 ? 1 : 0} 1 \${at(angle)}\` : "");
				input.value = String(v);
				input.setAttribute("aria-valuetext", spokenValue(port, v));
				value.textContent = formatValue(port, v);
			};
		}
		if (help) {
			let held = false;
			cell.addEventListener("pointerenter", () => help(port));
			cell.addEventListener("pointerleave", () => help(held ? port : null));
			focus.addEventListener("focus", () => help((held = true, port)));
			focus.addEventListener("blur", () => help((held = false, null)));
		}
		set(port.default);
		setters.set(port.symbol, set);
		cell.append(label, widget, value);
		controls.append(cell);
	}
	return {
		element: host,
		bound: new Set(ports.map((p) => p.symbol)),
		warnings: [],
		update: (symbol, v) => setters.get(symbol)?.(v)
	};
}
// packages/plugins-gui/src/jig-gui.ts
var panels = 0;
/** What the controls do: the plugin is set, and the panel is told what was applied. */
var operate = (set, panel) => (symbol, value) => {
	const applied = set(symbol, value);
	if (applied !== void 0) panel().update(symbol, applied);
};
/**
* The skin of the plugin, fetched and checked: what makes its panel once it is told how to set a
* parameter. Nothing when the plugin has none. The skin is data and runs nothing.
*/
async function skinPanel(profile, host) {
	const resource = profile.skin;
	if (!resource) return void 0;
	const scope = \`jig\${++panels}\`;
	const location = host.where(resource.location);
	const bytes = await host.file(location, resource.integrity, "skin");
	const text = new TextDecoder().decode(bytes);
	if (resource.mediaType === "text/html") return (set) => {
		const made = {};
		made.panel = createHtmlSkinPanel(text, profile.ports, operate(set, () => made.panel), scope);
		return made.panel;
	};
	const skin = readSkin(text, location);
	const art = rebase(skin.artwork.location, directory(skin.base), directory(location));
	const artwork = new TextDecoder().decode(await host.file(art, skin.artwork.integrity, "skin artwork"));
	return (set) => {
		const made = {};
		made.panel = createSvgSkinPanel(skin, artwork, profile.ports, operate(set, () => made.panel), scope);
		return made.panel;
	};
}
/** The window of a Jig, or nothing for one that has neither a skin, nor ports, nor an editor. */
async function createJigGui(node) {
	const { profile, gui: host } = node;
	const parts = [];
	const stops = [];
	const { theme, fromApp } = pageTheme();
	const values = () => Object.fromEntries(profile.ports.map((p) => [p.symbol, node.parameters.get(p.symbol)?.value ?? p.default]));
	const set = (symbol, value) => {
		const port = profile.ports.find((p) => p.symbol === symbol);
		const param = node.parameters.get(symbol);
		if (!port || !param) return void 0;
		param.value = clamp$1(port.type === "float" ? value : Math.round(value), port.min, port.max);
		return param.value;
	};
	const panel = await skinPanel(profile, host).then((make) => make?.(set)).catch((error) => {
		console.warn(\`\${profile.label}: the skin is not used: \${error?.message ?? error}\`);
	});
	const mounted = [];
	const mount = (skin, into) => {
		for (const warning of skin.warnings) console.warn(\`\${profile.label}: skin: \${warning}\`);
		into.push(skin.element);
		mounted.push(skin);
		const watch = new ResizeObserver(() => skin.fit?.());
		watch.observe(skin.element);
		stops.push(() => watch.disconnect());
	};
	if (panel) mount(panel, parts);
	const skinned = new Set(mounted.flatMap((m) => [...m.bound]));
	const shown = /* @__PURE__ */ new Map();
	const sync = () => {
		for (const [symbol, value] of Object.entries(values())) for (const m of mounted) if (m.bound.has(symbol) && shown.get(m)?.[symbol] !== value) {
			m.update(symbol, value);
			shown.set(m, {
				...shown.get(m),
				[symbol]: value
			});
		}
	};
	const loose = profile.ports.filter((p) => !skinned.has(p.symbol));
	const generated = [];
	const line = document.createElement("div");
	line.setAttribute("aria-hidden", "true");
	line.style.cssText = \`height:calc(2.8em + 4px);overflow:hidden;padding:4px 6px 0;box-sizing:border-box;font:12px/1.4 \${theme.font};color:\${theme.dim}\`;
	const describe = (port) => {
		line.replaceChildren();
		if (!port?.comment) return;
		const name = document.createElement("b");
		name.textContent = port.name;
		line.append(name, document.createTextNode(\` \${port.comment}\`));
	};
	if (loose.length) {
		const made = {};
		made.panel = createPanel(loose, operate(set, () => made.panel), \`jig-gen\${++panels}\`, describe, theme);
		mount(made.panel, generated);
	}
	if (generated.length) generated.push(line);
	const controls = [...parts, ...generated];
	parts.length = 0;
	parts.push(...controls);
	markPart("params", "Params", ...controls);
	if (profile.ui && controls.length) controls.at(-1).style.marginBottom = "12px";
	const timer = setInterval(sync, 100);
	stops.push(() => clearInterval(timer));
	sync();
	if (profile.ui) {
		const bytes = await host.file(host.where(profile.ui.location), profile.ui.integrity, "editor");
		const editor = createEditor(new TextDecoder().decode(bytes), {
			profile,
			values,
			set,
			toProcessor: (payload) => host.toProcessor(payload),
			fromProcessor: (listener) => host.fromProcessor(listener)
		}, fromApp ? theme : void 0);
		markPart("editor", "GUI", editor.element);
		parts.push(editor.element);
		stops.push(() => editor.dispose());
	}
	if (!parts.length) return void 0;
	return {
		element: guiBox(theme.scheme, parts),
		dispose: () => {
			for (const stop of stops) stop();
		}
	};
}
// packages/plugins-gui/src/wam-panel.ts
var LV2 = "http://lv2plug.in/ns/lv2core#";
/** The parameters of a module as the ports of a plugin, in the order that it listed them. */
function wamPorts(info) {
	return Object.entries(info).map(([symbol, p], index) => {
		const choices = p.type === "choice" ? p.choices : void 0;
		const unitIri = unitIriOf(p.units);
		return {
			symbol,
			name: p.label || symbol,
			default: p.default,
			min: p.min,
			max: p.max,
			index,
			type: p.type,
			...choices ? { choices } : {},
			...p.units ? { units: p.units } : {},
			...unitIri ? { unitIri } : {},
			properties: choices ? [\`\${LV2}enumeration\`] : p.type === "boolean" ? [\`\${LV2}toggled\`] : [],
			scalePoints: choices ? choices.map((label, i) => ({
				label,
				value: p.min + i
			})) : []
		};
	});
}
/**
* The panel of a module's parameters. \`set\` is told what the person does; \`update\` is given what the module says
* the values are, as they change by other means.
*/
function wamPanel(info, set, scope, theme) {
	return createPanel(wamPorts(info), set, scope, void 0, theme);
}
/**
* The window of a module: its parameters as the panel of a Jig, and its own GUI when it has one. The two are shown one at a
* time, as radio buttons are: a module has no say in what its parameters look like, and its own GUI is not made for ours.
*/
function wamGui(info, set, scope, own, theme = pageTheme().theme) {
	const panel = Object.keys(info).length ? wamPanel(info, set, scope, theme) : void 0;
	const parts = [];
	if (panel) {
		markPart("params", "Params", panel.element);
		panel.element.style.width = PANEL_WIDTH;
		panel.element.style.maxWidth = "100%";
		parts.push(panel.element);
	}
	if (own) {
		markPart("editor", "GUI", own);
		parts.push(own);
	}
	if (!parts.length) return void 0;
	const box = guiBox(theme.scheme, parts, "max-content");
	if (panel && own) box.dataset.exclusive = "true";
	return {
		element: box,
		update: (id, value) => panel?.update(id, value)
	};
}
// packages/plugins-gui/src/index.ts
var isJig = (node) => typeof node.profile?.label === "string" && typeof node.gui?.file === "function";
/** A Jig has its window, and a module that is not one has its parameters as the same panel, and its own GUI as the other part. */
var guiHandler = {
	async window(node, host) {
		if (isJig(node)) return createJigGui(node);
		if (!Object.keys(host.params).length && !host.own) return void 0;
		return wamGui(host.params, (id, value) => host.setParam(id, value), \`wam-\${host.key}\`, host.own);
	},
	info: (node) => isJig(node) ? aboutRows(node.profile) : void 0
};
globalThis.__w?.guiHandler?.(guiHandler);
export { aboutRows, createJigGui, guiHandler, wamGui, wamPanel, wamPorts };
`;export{e as default};