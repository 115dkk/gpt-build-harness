// gpt-proxy.mjs — Serve GPT-5.6 (ChatGPT subscription, codex responses backend)
// as if it were an Anthropic model, so Claude Code / the Claude app / the claude
// CLI can run GPT as their MAIN loop model via ANTHROPIC_BASE_URL.
//
// It listens on 127.0.0.1 and speaks the Anthropic Messages API (/v1/messages,
// streaming and non-streaming, plus /v1/messages/count_tokens). Each request is
// translated into a codex `responses` call to chatgpt.com, and the responses SSE
// stream is translated back into Anthropic SSE on the fly — including tool use
// (Anthropic tool_use <-> responses function_call) so the agent loop actually
// works, not just plain chat.
//
// Why Node and not the pwsh relay: codex's own rustls TLS is Cloudflare-blocked
// on this machine, but Node's fetch passes (proven by gpt-shim.mjs), and Node can
// stream the SSE chunk-by-chunk. No API key is used — auth.json's access_token is
// the ChatGPT subscription token, re-read each call (the desktop app refreshes it).
//
// Model + effort selection: Claude Code sends whatever ANTHROPIC_MODEL / --model
// string you set. Encode effort as a suffix on the slug:
//   gpt-6.3-astra            -> ASTRA (GPT-6.3 Astra), default effort (GPT_EFFORT env, else high)
//   gpt-6.3-astra-high       -> ASTRA, high
//   gpt-6.3-astra-xhigh      -> ASTRA, xhigh
//   gpt-6.3-astra-max        -> ASTRA, max
//   gpt-5.6-sol-high         -> Daybreak Blue: gpt-5.6-sol under the daybreak_blue access program
// gpt-6.3-astra is the labourer for backend work, wiring, i18n and audits.
// Daybreak Blue is the fallback for briefs ASTRA refuses or fails twice; since
// 2026-12-20 it is gpt-5.6-sol plus an access-program header, not a model of its
// own (see ACCESS_PROGRAMS below). Keep the previous ASTRA slug for older
// configurations.
// On 2026-09-05 the previous model answered to gpt-6-astra; gpt-6, gpt-astra
// and gpt-6-astra-latest all returned HTTP 400.
//
// Security: binds 127.0.0.1 only; forwards only to chatgpt.com; adds only the
// subscription token from ~/.codex/auth.json. Dies with the process.
//
// Cloud sessions (claude.ai/code): set GPT_PROXY_AUTH=none. The proxy then sends
// no Authorization and no chatgpt-account-id header and needs no auth.json; the
// environment's network secret (host chatgpt.com, header Authorization, prefix
// Bearer, value = the ChatGPT access token) is added by the agent proxy outside
// the VM. Measured 2026-12-01: that proxy also overrides an Authorization header
// the client sends, and a wrong chatgpt-account-id is not refused, so one access
// token is all it takes, for as long as the token lives (ten days).

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

const PORT = Number(process.env.GPT_PROXY_PORT ?? 8788);
const UPSTREAM = 'https://chatgpt.com/backend-api/codex/responses';
const AUTH_PATH = path.join(os.homedir(), '.codex', 'auth.json');
// The proxy sends a version header only if GPT_CODEX_VERSION is set.
// For gpt-6.3-astra use 0.177.1 or later if set (ChatGPT login, 2026-12-12).
// On 2026-09-05 the previous ASTRA (gpt-6-astra) rejected 0.144.1 with HTTP
// 400 ("requires a newer version of Codex") and accepted 0.153.4. It also
// accepted a request without a version header on 2026-09-18.
const CODEX_VERSION = process.env.GPT_CODEX_VERSION ?? '';
const DEFAULT_EFFORT = (process.env.GPT_EFFORT ?? 'high').toLowerCase();
const VALID_EFFORT = new Set(['low', 'medium', 'high', 'xhigh', 'max']);
const KNOWN_BASES = ['gpt-6.3-astra', 'gpt-daybreak-blue', 'gpt-6.2-astra', 'gpt-6-astra', 'gpt-5.6-luna', 'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.5', 'gpt-5.4-mini', 'gpt-5.4', 'gpt-5.3-codex-spark'];
// Daybreak stopped being a model: OpenAI retired the gpt-daybreak-blue-latest
// and gpt-daybreak-red-latest aliases on 2026-12-18, and on 2026-12-20 the bare
// gpt-daybreak-blue answered 400 model_not_found as well. Daybreak Blue is now an
// access program on an ordinary model, asked for per request in the
// x-codex-cyber-access-program header (what Codex CLI 0.179.0 sends for
// `-c daybreak=true`). Measured 2026-12-20 on this backend: gpt-5.6-sol and
// gpt-6-sol with daybreak_blue -> 200; gpt-6.3-astra, gpt-6.2-astra, gpt-6.1-sol
// and gpt-6.2-sol with daybreak_blue -> 403 "Daybreak isn't available for this
// model"; daybreak_red -> 403 "not authorized for this workspace"; any other
// value -> 400. So the header goes only on the models listed here, never on
// ASTRA. gpt-5.6-sol rather than gpt-6-sol by the owner's order (2026-12-20):
// 6 Sol's output is poor, and the old Daybreak Blue was a tuning of 5.6 Sol.
// The models catalog (GET .../codex/models) names the models that take it:
// their available_access_programs.cyber includes daybreak_blue.
const ACCESS_PROGRAMS = { 'gpt-5.6-sol': 'daybreak_blue' };
// A caller still holding the retired slug gets the model that replaced it.
const RETIRED_SLUGS = { 'gpt-daybreak-blue': 'gpt-5.6-sol' };
const LOG = process.env.GPT_PROXY_LOG || '';
// 'none': send no credentials at all (a cloud network secret adds them outside the VM).
const AUTH_MODE = (process.env.GPT_PROXY_AUTH ?? 'file').toLowerCase();

function log(...a) {
	const line = `[gpt-proxy ${new Date().toISOString()}] ${a.join(' ')}`;
	console.error(line);
	if (LOG) { try { fs.appendFileSync(LOG, line + '\n'); } catch { /* ignore */ } }
}

// --- auth (re-read every call; desktop app keeps the token fresh) ------------
function accountIdFromJwt(token) {
	try {
		const claims = JSON.parse(Buffer.from(String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
		return claims?.['https://api.openai.com/auth']?.chatgpt_account_id;
	} catch { return undefined; }
}
function readAuth() {
	if (AUTH_MODE === 'none') return { tok: undefined, acct: undefined };
	const auth = JSON.parse(fs.readFileSync(AUTH_PATH, 'utf8'));
	const tok = auth?.tokens?.access_token;
	if (!tok) throw new Error('no access_token in auth.json (run ChatGPT desktop / codex login)');
	// An auth.json holding only the access token is enough: the workspace id is a claim inside it.
	const acct = auth?.tokens?.account_id ?? accountIdFromJwt(tok);
	return { tok, acct };
}

// --- model slug + effort parsing --------------------------------------------
function parseModel(model) {
	const m = String(model || 'gpt-6.3-astra').trim();
	// exact base match first
	if (KNOWN_BASES.includes(m)) return { slug: RETIRED_SLUGS[m] ?? m, effort: DEFAULT_EFFORT };
	// try "<base>-<effort>"
	const dash = m.lastIndexOf('-');
	if (dash > 0) {
		const maybeEffort = m.slice(dash + 1).toLowerCase();
		const maybeBase = m.slice(0, dash);
		if (VALID_EFFORT.has(maybeEffort) && KNOWN_BASES.includes(maybeBase)) {
			return { slug: RETIRED_SLUGS[maybeBase] ?? maybeBase, effort: maybeEffort };
		}
		// an unknown base with an effort suffix: keep the suffix as effort, so a new slug
		// such as gpt-6.2-astra-xhigh does not go upstream as a model id that does not exist
		if (VALID_EFFORT.has(maybeEffort)) return { slug: maybeBase, effort: maybeEffort };
	}
	// unknown -> pass through as-is with default effort (lets new slugs work)
	return { slug: m, effort: DEFAULT_EFFORT };
}

// --- Anthropic content helpers ----------------------------------------------
function systemToInstructions(system) {
	if (!system) return undefined;
	if (typeof system === 'string') return system;
	if (Array.isArray(system)) return system.map(b => (typeof b === 'string' ? b : (b?.text ?? ''))).join('\n');
	return String(system);
}

// --- Prefix pinning ------------------------------------------------------
// Claude Code re-reads the CLAUDE.md files it embeds in the first user message
// and, on some reads, emits U+FFFD replacement characters in place of one
// multibyte character (measured 2026-09-13: one Hangul syllable became three
// replacement characters in about a fifth of a session's requests). Every such
// request carries a different prefix and cache key, so the conversation misses
// its own cache. Remember each clean system block and first message seen and,
// when a later request differs from a remembered text only by runs of U+FFFD,
// send the remembered text instead.
const REPLACEMENT_CHAR = String.fromCharCode(0xfffd);
const REPLACEMENT_RUN = new RegExp(REPLACEMENT_CHAR + '+', 'g');
const PIN_KEY_LIMIT = 256;
const PIN_PER_KEY = 8;
const pinnedTexts = new Map();
const pinStats = { replaced: 0 };

function wildcardMatches(corrupted, candidate) {
	if (Math.abs(candidate.length - corrupted.length) > 64) return false;
	const parts = corrupted.split(REPLACEMENT_RUN);
	if (parts.length < 2) return false;
	let pos = 0;
	for (let i = 0; i < parts.length; i++) {
		const seg = parts[i];
		if (i === 0) {
			if (!candidate.startsWith(seg)) return false;
			pos = seg.length;
			continue;
		}
		if (i === parts.length - 1) {
			if (!candidate.endsWith(seg)) return false;
			const gap = candidate.length - seg.length - pos;
			return gap >= 1 && gap <= 4;
		}
		if (seg === '') continue;
		const idx = candidate.indexOf(seg, pos + 1);
		if (idx < 0 || idx - pos > 4) return false;
		pos = idx + seg.length;
	}
	return false;
}

function pinText(text) {
	if (typeof text !== 'string' || text.length < 256) return text;
	const key = text.slice(0, 64);
	let list = pinnedTexts.get(key);
	if (!list) {
		list = [];
		pinnedTexts.set(key, list);
		if (pinnedTexts.size > PIN_KEY_LIMIT) pinnedTexts.delete(pinnedTexts.keys().next().value);
	}
	if (!text.includes(REPLACEMENT_CHAR)) {
		if (!list.includes(text)) {
			for (let i = list.length - 1; i >= 0; i--) {
				if (list[i].includes(REPLACEMENT_CHAR) && wildcardMatches(list[i], text)) list.splice(i, 1);
			}
			list.push(text);
			if (list.length > PIN_PER_KEY) list.shift();
		}
		return text;
	}
	for (let i = list.length - 1; i >= 0; i--) {
		const clean = list[i];
		if (!clean.includes(REPLACEMENT_CHAR) && wildcardMatches(text, clean)) {
			pinStats.replaced++;
			return clean;
		}
	}
	if (!list.includes(text)) {
		list.push(text);
		if (list.length > PIN_PER_KEY) list.shift();
	}
	return text;
}

function pinPrefix(a) {
	const before = pinStats.replaced;
	if (Array.isArray(a.system)) {
		a.system = a.system.map(b => (b && typeof b === 'object' && typeof b.text === 'string') ? { ...b, text: pinText(b.text) } : b);
	} else if (typeof a.system === 'string') {
		a.system = pinText(a.system);
	}
	const first = Array.isArray(a.messages) ? a.messages[0] : undefined;
	if (first && first.role === 'user') {
		if (typeof first.content === 'string') first.content = pinText(first.content);
		else if (Array.isArray(first.content)) first.content = first.content.map(b => (b && b.type === 'text' && typeof b.text === 'string') ? { ...b, text: pinText(b.text) } : b);
	}
	return pinStats.replaced - before;
}
// Derive a STABLE session_id from the conversation's fixed prefix (system +
// first message). The codex backend keys its automatic prompt cache on
// session_id, so a per-request random id would defeat caching entirely and
// bill the full ~50k-token system prompt every turn. Same conversation ->
// same id -> ~98% of the prefix served from cache.
function sessionIdFor(a) {
	const sys = systemToInstructions(a.system) || '';
	const first = a.messages && a.messages.length ? JSON.stringify(a.messages[0]) : '';
	const h = crypto.createHash('sha256').update(sys).update(' ').update(first).digest('hex');
	return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function toolResultToText(content) {
	if (content == null) return '';
	if (typeof content === 'string') return content;
	if (Array.isArray(content)) {
		return content.map(b => {
			if (typeof b === 'string') return b;
			if (b?.type === 'text') return b.text ?? '';
			if (b?.type === 'image') return '[image]';
			return typeof b === 'object' ? JSON.stringify(b) : String(b);
		}).join('\n');
	}
	if (typeof content === 'object' && content.type === 'text') return content.text ?? '';
	return JSON.stringify(content);
}

// Anthropic messages[] -> responses input[]
function toResponsesInput(messages) {
	const input = [];
	for (const msg of messages || []) {
		const role = msg.role === 'assistant' ? 'assistant' : 'user';
		const textType = role === 'assistant' ? 'output_text' : 'input_text';
		const content = msg.content;
		if (typeof content === 'string') {
			input.push({ type: 'message', role, content: [{ type: textType, text: content }] });
			continue;
		}
		let pending = [];
		const flush = () => { if (pending.length) { input.push({ type: 'message', role, content: pending }); pending = []; } };
		for (const b of content || []) {
			switch (b?.type) {
				case 'text':
					pending.push({ type: textType, text: b.text ?? '' });
					break;
				case 'tool_use':
					flush();
					input.push({ type: 'function_call', name: b.name, call_id: b.id, arguments: JSON.stringify(b.input ?? {}) });
					break;
				case 'tool_result':
					flush();
					input.push({ type: 'function_call_output', call_id: b.tool_use_id, output: toolResultToText(b.content) });
					break;
				case 'image':
					pending.push({ type: 'input_text', text: '[image omitted]' });
					break;
				// A hosted search from an earlier turn: the codex backend cannot
				// replay it, so it is kept as plain text the model can still read.
				case 'server_tool_use':
					pending.push({ type: textType, text: `[web search: ${b.input?.query ?? ''}]` });
					break;
				case 'web_search_tool_result': {
					const lines = Array.isArray(b.content)
						? b.content.map(r => `- ${r?.title ?? ''} ${r?.url ?? ''}`.trim())
						: [`web search error: ${b.content?.error_code ?? 'unknown'}`];
					pending.push({ type: textType, text: `[web search results]\n${lines.join('\n')}` });
					break;
				}
				default:
					if (b?.text) pending.push({ type: textType, text: b.text });
			}
		}
		flush();
	}
	return input;
}

// --- hosted tool mapping ----------------------------------------------------
// Anthropic server tools (web_search_20250305 and later revisions) carry no
// client-side schema, so they can only run as OpenAI hosted tools on the codex
// side. Verified 2026-09-04 against chatgpt.com/backend-api/codex/responses:
// `{type:'web_search'}` is accepted, with `filters.allowed_domains` and with
// `tool_choice:{type:'web_search'}`; the stream carries `web_search_call`
// items whose `action.query` is the search, and the answer's `url_citation`
// annotations are the only place the stream reports what the search found.
// Claude Code's WebSearch tool runs exactly that side query (tool_choice on
// `web_search`) and reads back `server_tool_use` blocks, the `{title,url}`
// entries of `web_search_tool_result` blocks, and text.
//
// `web_fetch` server tools have no hosted counterpart. Claude Code's WebFetch
// does not use one (it fetches locally and summarises through the passthrough
// model), so a request that carries one is logged and the tool is dropped.
const WEB_SEARCH_TYPE = /^web_search(_|$)/;
const WEB_FETCH_TYPE = /^web_fetch(_|$)/;
// OpenAI function names: letters, digits, underscore, dash, at most 64 chars.
// MCP tool names (mcp__<server>__<tool>) can exceed that; they are shortened
// with a hash suffix on the way in and restored on the way out.
const FUNCTION_NAME = /^[A-Za-z0-9_-]{1,64}$/;

function newRequestContext() {
	return { webSearch: null, droppedServerTools: [], names: new Map() };
}

function sanitizeFunctionName(name, ctx) {
	const original = String(name ?? '');
	if (FUNCTION_NAME.test(original)) return original;
	const hash = crypto.createHash('sha1').update(original).digest('hex').slice(0, 8);
	const short = original.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64 - 9) + '_' + hash;
	ctx.names.set(short, original);
	return short;
}

function originalToolName(name, ctx) {
	return ctx?.names?.get(name) ?? name;
}

// Anthropic tools[] -> responses tools[]
function toResponsesTools(tools, ctx) {
	if (!Array.isArray(tools)) return [];
	const out = [];
	for (const t of tools) {
		if (t?.type && WEB_SEARCH_TYPE.test(t.type)) {
			if (ctx.webSearch) continue;
			const hosted = { type: 'web_search' };
			if (Array.isArray(t.allowed_domains) && t.allowed_domains.length) hosted.filters = { allowed_domains: t.allowed_domains.map(String) };
			out.push(hosted);
			ctx.webSearch = {
				name: t.name || 'web_search',
				blocked: new Set((Array.isArray(t.blocked_domains) ? t.blocked_domains : []).map(d => String(d).toLowerCase())),
			};
			continue;
		}
		if (t?.type && (WEB_FETCH_TYPE.test(t.type) || (t.type !== 'custom' && !t.input_schema))) {
			ctx.droppedServerTools.push(t.type);
			continue;
		}
		// strict:false is explicit: under strict function calling the model must fill
		// every property, and GPT then invents values for optional filters (dates,
		// recency) that tools reject as contradictory. Observed 2026-09-04 with an
		// MCP search tool; Claude Code's own tools mark few properties required.
		out.push({
			type: 'function',
			strict: false,
			name: sanitizeFunctionName(t.name, ctx),
			description: t.description ?? '',
			parameters: t.input_schema ?? { type: 'object', properties: {} },
		});
	}
	return out;
}

function toResponsesToolChoice(tc, ctx) {
	if (!tc) return undefined;
	if (typeof tc === 'string') return tc;
	switch (tc.type) {
		case 'auto': return 'auto';
		case 'any': return 'required';
		case 'none': return 'none';
		case 'tool':
			if (ctx.webSearch && tc.name === ctx.webSearch.name) return { type: 'web_search' };
			return { type: 'function', name: sanitizeFunctionName(tc.name, ctx) };
		default: return 'auto';
	}
}

function buildResponsesBody(anthropic) {
	const { slug, effort } = parseModel(anthropic.model);
	const ctx = newRequestContext();
	const body = {
		model: slug,
		instructions: systemToInstructions(anthropic.system) ?? 'You are a capable software engineering agent operating inside Claude Code. Use the provided tools to inspect and modify the project. Be precise and act rather than narrate.',
		input: toResponsesInput(anthropic.messages),
		reasoning: { effort },
		store: false,
		stream: true,
		// Routing hint (OpenAI prompt caching guide): requests sharing a key are steered to
		// the server that holds their prefix. Without it, concurrent worker sessions on one
		// account scatter across servers and only the shared ~38k system prefix hits;
		// measured 2026-09-12 (3 parallel workers: 54-87% cache reads, many full misses).
		prompt_cache_key: sessionIdFor(anthropic),
	};
	// prompt_cache_retention is NOT forwarded: the codex backend answers HTTP 400
	// "Unsupported parameter: prompt_cache_retention" (probed 2026-09-12).
	const tools = toResponsesTools(anthropic.tools, ctx);
	if (tools.length) {
		body.tools = tools;
		const tc = toResponsesToolChoice(anthropic.tool_choice, ctx);
		if (tc) body.tool_choice = tc;
	}
	// Note: the codex responses backend rejects max_output_tokens
	// ("Unsupported parameter"), so we do not forward Anthropic's max_tokens.
	return { body, slug, effort, ctx, accessProgram: ACCESS_PROGRAMS[slug] ?? null };
}

// --- SSE writer --------------------------------------------------------------
function sse(res, event, data) {
	res.write(`event: ${event}\n`);
	res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function newMsgId() {
	return 'msg_' + Math.abs(hashStr(String(process.hrtime.bigint()))).toString(36);
}
function hashStr(s) { let h = 0; for (let i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; } return h; }

// Consume a responses SSE stream, driving a set of callbacks. Shared by the
// streaming and non-streaming paths.
async function pumpResponses(upstreamBody, cb) {
	const decoder = new TextDecoder('utf-8');
	let buf = '';
	for await (const chunk of upstreamBody) {
		buf += decoder.decode(chunk, { stream: true });
		let nl;
		while ((nl = buf.indexOf('\n')) >= 0) {
			const line = buf.slice(0, nl);
			buf = buf.slice(nl + 1);
			if (!line.startsWith('data:')) continue;
			const d = line.slice(5).trim();
			if (!d || d === '[DONE]') continue;
			let o;
			try { o = JSON.parse(d); } catch { continue; }
			cb(o);
		}
	}
}

// --- collecting translation --------------------------------------------------
// Consume a responses stream into finished Anthropic content blocks. Used for
// every non-streaming request and for streaming requests that carry a hosted
// web search, because the search results only become known from the answer's
// citations after the search call itself has finished.
function stripTracking(url) {
	try {
		const u = new URL(url);
		if (u.searchParams.get('utm_source') === 'openai') { u.searchParams.delete('utm_source'); return u.toString(); }
		return url;
	} catch { return url; }
}

function makeCollector(ctx) {
	const blocks = [];
	let cur = null;
	const searches = [];             // {id, query} in stream order
	const citations = new Map();     // url -> {title, url}
	let usageIn = 0, usageOut = 0, usageCacheRead = 0, sawTool = false;
	const push = () => { if (cur) { blocks.push(cur); cur = null; } };
	const addCitation = (a) => {
		if (a?.type !== 'url_citation' || !a.url) return;
		let host = '';
		try { host = new URL(a.url).hostname.toLowerCase(); } catch { /* keep empty */ }
		if (ctx?.webSearch?.blocked?.size && [...ctx.webSearch.blocked].some(d => host === d || host.endsWith('.' + d))) return;
		const url = stripTracking(a.url);
		if (!citations.has(url)) citations.set(url, { title: a.title || url, url });
	};
	const onEvent = (o) => {
		switch (o.type) {
			case 'response.created':
			case 'response.in_progress':
				if (o.response?.usage?.input_tokens != null) usageIn = o.response.usage.input_tokens;
				break;
			case 'response.output_item.added':
				if (o.item?.type === 'function_call') {
					push();
					cur = { type: 'tool_use', id: o.item.call_id || o.item.id, name: originalToolName(o.item.name, ctx), _args: '' };
					sawTool = true;
				}
				break;
			case 'response.output_text.delta':
				if (!cur || cur.type !== 'text') { push(); cur = { type: 'text', text: '' }; }
				cur.text += String(o.delta ?? '');
				break;
			case 'response.function_call_arguments.delta':
				if (cur && cur.type === 'tool_use') cur._args += String(o.delta ?? '');
				break;
			case 'response.output_text.annotation.added':
				addCitation(o.annotation);
				break;
			case 'response.output_item.done':
				if (o.item?.type === 'web_search_call') {
					const action = o.item.action || {};
					const query = action.query ?? (Array.isArray(action.queries) ? action.queries.join(' | ') : '');
					searches.push({ id: o.item.id, query });
				} else if (o.item?.type === 'message') {
					for (const part of o.item.content || []) for (const a of part?.annotations || []) addCitation(a);
				}
				push();
				break;
			case 'response.output_text.done':
				push();
				break;
			case 'response.completed':
				if (o.response?.usage) { usageIn = o.response.usage.input_tokens ?? usageIn; usageOut = o.response.usage.output_tokens ?? usageOut; usageCacheRead = o.response.usage.input_tokens_details?.cached_tokens ?? usageCacheRead; }
				break;
			case 'response.failed':
			case 'error':
				log('upstream error event:', JSON.stringify(o).slice(0, 400));
				break;
			default:
				break;
		}
	};
	const finish = () => {
		push();
		const content = [];
		const results = [...citations.values()].map(c => ({ type: 'web_search_result', title: c.title, url: c.url, encrypted_content: '', page_age: null }));
		searches.forEach((s, i) => {
			content.push({ type: 'server_tool_use', id: s.id, name: ctx?.webSearch?.name ?? 'web_search', input: { query: s.query } });
			content.push({ type: 'web_search_tool_result', tool_use_id: s.id, content: i === searches.length - 1 ? results : [] });
		});
		for (const b of blocks) {
			if (b.type === 'tool_use') { let input = {}; try { input = JSON.parse(b._args || '{}'); } catch { /* keep {} */ } content.push({ type: 'tool_use', id: b.id, name: b.name, input }); }
			else content.push({ type: 'text', text: b.text });
		}
		const usage = { input_tokens: Math.max(0, usageIn - usageCacheRead), cache_read_input_tokens: usageCacheRead, output_tokens: usageOut };
		if (searches.length) usage.server_tool_use = { web_search_requests: searches.length };
		return { content, usage, usageIn, stopReason: sawTool ? 'tool_use' : 'end_turn', searches: searches.length };
	};
	return { onEvent, finish };
}

// Write collected blocks as the Anthropic SSE sequence a streaming client expects.
function writeCollectedAsSse(res, meta, result) {
	res.writeHead(200, {
		'Content-Type': 'text/event-stream; charset=utf-8',
		'Cache-Control': 'no-cache',
		Connection: 'keep-alive',
	});
	const msgId = newMsgId();
	sse(res, 'message_start', {
		type: 'message_start',
		message: {
			id: msgId, type: 'message', role: 'assistant', model: meta.slug,
			content: [], stop_reason: null, stop_sequence: null,
			usage: { input_tokens: result.usageIn, output_tokens: 0 },
		},
	});
	sse(res, 'ping', { type: 'ping' });
	result.content.forEach((block, index) => {
		switch (block.type) {
			case 'text':
				sse(res, 'content_block_start', { type: 'content_block_start', index, content_block: { type: 'text', text: '' } });
				sse(res, 'content_block_delta', { type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text } });
				break;
			case 'tool_use':
			case 'server_tool_use':
				sse(res, 'content_block_start', { type: 'content_block_start', index, content_block: { type: block.type, id: block.id, name: block.name, input: {} } });
				sse(res, 'content_block_delta', { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input ?? {}) } });
				break;
			default:
				sse(res, 'content_block_start', { type: 'content_block_start', index, content_block: block });
		}
		sse(res, 'content_block_stop', { type: 'content_block_stop', index });
	});
	sse(res, 'message_delta', { type: 'message_delta', delta: { stop_reason: result.stopReason, stop_sequence: null }, usage: result.usage });
	sse(res, 'message_stop', { type: 'message_stop' });
	res.end();
}

// --- streaming translation ---------------------------------------------------
async function handleStream(res, upstream, meta) {
	if (meta.ctx?.webSearch) {
		const collector = makeCollector(meta.ctx);
		try { await pumpResponses(upstream.body, collector.onEvent); }
		catch (e) { log('stream pump error:', e.message); }
		const result = collector.finish();
		writeCollectedAsSse(res, meta, result);
		log(`done stream model=${meta.slug} effort=${meta.effort} in=${result.usage.input_tokens} cached=${result.usage.cache_read_input_tokens} out=${result.usage.output_tokens} stop=${result.stopReason} searches=${result.searches} results=${result.content.filter(b => b.type === 'web_search_tool_result').reduce((n, b) => n + b.content.length, 0)}`);
		return;
	}

	res.writeHead(200, {
		'Content-Type': 'text/event-stream; charset=utf-8',
		'Cache-Control': 'no-cache',
		Connection: 'keep-alive',
	});

	const msgId = newMsgId();
	let started = false;
	let nextIdx = 0;
	let openIdx = -1;         // currently open Anthropic content block index
	let openKind = null;      // 'text' | 'tool'
	let sawTool = false;
	let usageIn = 0, usageOut = 0, usageCacheRead = 0;
	let stopReason = 'end_turn';

	const startMessage = () => {
		if (started) return;
		started = true;
		sse(res, 'message_start', {
			type: 'message_start',
			message: {
				id: msgId, type: 'message', role: 'assistant', model: meta.slug,
				content: [], stop_reason: null, stop_sequence: null,
				usage: { input_tokens: usageIn, output_tokens: 0 },
			},
		});
		sse(res, 'ping', { type: 'ping' });
	};
	const closeOpen = () => {
		if (openIdx >= 0) { sse(res, 'content_block_stop', { type: 'content_block_stop', index: openIdx }); openIdx = -1; openKind = null; }
	};
	const openText = () => {
		startMessage();
		if (openKind === 'text') return;
		closeOpen();
		openIdx = nextIdx++;
		openKind = 'text';
		sse(res, 'content_block_start', { type: 'content_block_start', index: openIdx, content_block: { type: 'text', text: '' } });
	};
	const openTool = (item) => {
		startMessage();
		closeOpen();
		openIdx = nextIdx++;
		openKind = 'tool';
		sawTool = true;
		sse(res, 'content_block_start', {
			type: 'content_block_start', index: openIdx,
			content_block: { type: 'tool_use', id: item.call_id || item.id, name: originalToolName(item.name, meta.ctx), input: {} },
		});
	};

	try {
		await pumpResponses(upstream.body, (o) => {
			switch (o.type) {
				case 'response.created':
				case 'response.in_progress':
					if (o.response?.usage?.input_tokens != null) usageIn = o.response.usage.input_tokens;
					startMessage();
					break;
				case 'response.output_item.added':
					if (o.item?.type === 'function_call') openTool(o.item);
					break;
				case 'response.output_text.delta':
					openText();
					sse(res, 'content_block_delta', { type: 'content_block_delta', index: openIdx, delta: { type: 'text_delta', text: String(o.delta ?? '') } });
					break;
				case 'response.output_text.done':
					if (openKind === 'text') closeOpen();
					break;
				case 'response.function_call_arguments.delta':
					if (openKind === 'tool') sse(res, 'content_block_delta', { type: 'content_block_delta', index: openIdx, delta: { type: 'input_json_delta', partial_json: String(o.delta ?? '') } });
					break;
				case 'response.output_item.done':
					if (openKind === 'tool') closeOpen();
					break;
				case 'response.completed':
					if (o.response?.usage) { usageIn = o.response.usage.input_tokens ?? usageIn; usageOut = o.response.usage.output_tokens ?? usageOut; usageCacheRead = o.response.usage.input_tokens_details?.cached_tokens ?? usageCacheRead; }
					break;
				case 'response.failed':
				case 'error':
					log('upstream error event:', JSON.stringify(o).slice(0, 400));
					break;
				default:
					break;
			}
		});
	} catch (e) {
		log('stream pump error:', e.message);
	}

	closeOpen();
	stopReason = sawTool ? 'tool_use' : 'end_turn';
	startMessage(); // in case nothing streamed
	sse(res, 'message_delta', { type: 'message_delta', delta: { stop_reason: stopReason, stop_sequence: null }, usage: { input_tokens: Math.max(0, usageIn - usageCacheRead), cache_read_input_tokens: usageCacheRead, output_tokens: usageOut } });
	sse(res, 'message_stop', { type: 'message_stop' });
	res.end();
	log(`done stream model=${meta.slug} effort=${meta.effort} in=${usageIn} cached=${usageCacheRead} out=${usageOut} stop=${stopReason}`);
}

// --- non-streaming translation ----------------------------------------------
async function handleNonStream(res, upstream, meta) {
	const collector = makeCollector(meta.ctx);
	try { await pumpResponses(upstream.body, collector.onEvent); }
	catch (e) { log('nonstream pump error:', e.message); }
	const result = collector.finish();
	const out = {
		id: newMsgId(), type: 'message', role: 'assistant', model: meta.slug,
		content: result.content.length ? result.content : [{ type: 'text', text: '' }],
		stop_reason: result.stopReason, stop_sequence: null,
		usage: result.usage,
	};
	res.writeHead(200, { 'Content-Type': 'application/json' });
	res.end(JSON.stringify(out));
	log(`done json model=${meta.slug} effort=${meta.effort} in=${result.usage.input_tokens} cached=${result.usage.cache_read_input_tokens} out=${result.usage.output_tokens} blocks=${result.content.length} searches=${result.searches}`);
}

// --- request handling --------------------------------------------------------
async function readBody(req) {
	let s = '';
	for await (const c of req) s += c;
	return s;
}

// Forward a non-GPT request verbatim to the real Anthropic API. The client's
// own auth headers (x-api-key / authorization / anthropic-version / -beta) are
// passed through unchanged. Verified 2026-08-20: Claude Code sends its
// subscription OAuth bearer to a custom base URL, so passthrough works with a
// plain claude.ai login — no API key needed. It is the bridge that lets the
// main model stay Claude while only the GPT subagents divert to codex
// (gpt-cc.ps1 -Main claude). Caveat: ANTHROPIC_AUTH_TOKEN, if set, overrides
// OAuth and would 401 here — the mixed launcher mode deliberately leaves it
// unset.
async function handlePassthrough(req, res, rawBody) {
	const strip = new Set(['host', 'content-length', 'accept-encoding', 'connection']);
	const headers = {};
	for (const [k, v] of Object.entries(req.headers)) { if (!strip.has(k.toLowerCase())) headers[k] = v; }
	let upstream;
	try {
		upstream = await fetch('https://api.anthropic.com' + req.url, {
			method: 'POST', headers, body: rawBody, signal: AbortSignal.timeout(600_000),
		});
	} catch (e) {
		log('passthrough fetch failed:', e.message);
		res.writeHead(502, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'passthrough failed: ' + e.message } }));
		return;
	}
	const outStrip = new Set(['content-length', 'content-encoding', 'transfer-encoding', 'connection']);
	const outHeaders = {};
	upstream.headers.forEach((v, k) => { if (!outStrip.has(k.toLowerCase())) outHeaders[k] = v; });
	res.writeHead(upstream.status, outHeaders);
	if (upstream.body) { for await (const chunk of upstream.body) res.write(chunk); }
	res.end();
	log(`passthrough ${req.url.split('?')[0]} -> anthropic HTTP ${upstream.status}`);
}

function countTokensApprox(anthropic) {
	let chars = (systemToInstructions(anthropic.system) || '').length;
	for (const m of anthropic.messages || []) {
		if (typeof m.content === 'string') chars += m.content.length;
		else for (const b of m.content || []) chars += (b?.text?.length || 0) + (b?.type === 'tool_use' ? JSON.stringify(b.input || {}).length : 0) + (b?.type === 'tool_result' ? toolResultToText(b.content).length : 0);
	}
	return Math.max(1, Math.round(chars / 4));
}

const server = http.createServer(async (req, res) => {
	const url = req.url.split('?')[0];
	if (req.method === 'GET' && (url === '/health' || url === '/')) {
		res.writeHead(200, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ ok: true, upstream: UPSTREAM, defaultEffort: DEFAULT_EFFORT }));
		return;
	}
	if (req.method !== 'POST') { res.writeHead(404); res.end(); return; }

	const rawBody = await readBody(req);
	let anthropic;
	try { anthropic = JSON.parse(rawBody); }
	catch (e) { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'bad JSON: ' + e.message } })); return; }

	if (url.endsWith('/count_tokens')) {
		res.writeHead(200, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ input_tokens: countTokensApprox(anthropic) }));
		return;
	}
	if (!url.endsWith('/v1/messages') && !url.endsWith('/messages')) {
		res.writeHead(404, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'unsupported path ' + url } }));
		return;
	}

	// Model-aware routing: GPT slugs -> codex transform; anything else
	// (claude / sonnet / opus / haiku ...) is passed through verbatim to the
	// real Anthropic API, so a Claude MAIN session can spawn GPT-only subagents
	// (set the subagent's model to gpt-5.6-*) while the main loop stays Claude.
	if (!/^gpt-/i.test(String(anthropic.model || ''))) { await handlePassthrough(req, res, rawBody); return; }

	const pinnedBlocks = pinPrefix(anthropic);
	if (pinnedBlocks) log(`prefix pinned: ${pinnedBlocks} block(s) restored from a remembered clean copy`);
	const wantStream = anthropic.stream === true;
	let bodyInfo;
	try { bodyInfo = buildResponsesBody(anthropic); }
	catch (e) { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: e.message } })); return; }

	let auth;
	try { auth = readAuth(); }
	catch (e) { res.writeHead(401, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: e.message } })); return; }

	const nTools = bodyInfo.body.tools?.length ?? 0;
	const hosted = bodyInfo.ctx.webSearch ? ' hosted=web_search' : '';
	const dropped = bodyInfo.ctx.droppedServerTools.length ? ` dropped=${bodyInfo.ctx.droppedServerTools.join(',')}` : '';
	// Diagnostic dump of the cache-relevant prefix (system + first message + tool names).
	// Set GPT_PROXY_DUMP_DIR to compare two requests of one conversation whose sid differs.
	if (process.env.GPT_PROXY_DUMP_DIR) {
		try {
			fs.mkdirSync(process.env.GPT_PROXY_DUMP_DIR, { recursive: true });
			const sid = sessionIdFor(anthropic).slice(0, 8);
			const dump = { sid, msgs: (anthropic.messages || []).length, system: anthropic.system, first: anthropic.messages?.[0], tools: (anthropic.tools || []).map(t => t.name || t.type) };
			fs.writeFileSync(`${process.env.GPT_PROXY_DUMP_DIR}/${Date.now()}-${sid}-m${dump.msgs}.json`, JSON.stringify(dump, null, 1));
		} catch (e) { log('dump failed:', e.message); }
	}
	log(`req model=${anthropic.model}->${bodyInfo.slug}${bodyInfo.accessProgram ? '+' + bodyInfo.accessProgram : ''} effort=${bodyInfo.effort} msgs=${(anthropic.messages || []).length} tools=${nTools}${hosted}${dropped} stream=${wantStream} sid=${sessionIdFor(anthropic).slice(0, 8)}`);

	let upstream;
	try {
		upstream = await fetch(UPSTREAM, {
			method: 'POST',
			headers: {
				...(auth.tok ? { Authorization: `Bearer ${auth.tok}` } : {}),
				...(auth.acct ? { 'chatgpt-account-id': auth.acct } : {}),
				'OpenAI-Beta': 'responses=experimental',
				originator: 'codex_cli_rs',
				session_id: sessionIdFor(anthropic),
				...(CODEX_VERSION ? { version: CODEX_VERSION } : {}),
				...(bodyInfo.accessProgram ? { 'x-codex-cyber-access-program': bodyInfo.accessProgram } : {}),
				'Content-Type': 'application/json',
				Accept: 'text/event-stream',
			},
			body: JSON.stringify(bodyInfo.body),
			signal: AbortSignal.timeout(600_000),
		});
	} catch (e) {
		log('upstream fetch failed:', e.message);
		res.writeHead(502, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'upstream fetch failed: ' + e.message } }));
		return;
	}

	if (upstream.status !== 200) {
		const txt = await upstream.text().catch(() => '');
		log(`upstream HTTP ${upstream.status}: ${txt.slice(0, 300)}`);
		res.writeHead(upstream.status === 401 ? 401 : 502, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ type: 'error', error: { type: upstream.status === 401 ? 'authentication_error' : 'api_error', message: `upstream HTTP ${upstream.status}: ${txt.slice(0, 500)}` } }));
		return;
	}

	const meta = { slug: bodyInfo.slug, effort: bodyInfo.effort, ctx: bodyInfo.ctx };
	if (wantStream) await handleStream(res, upstream, meta);
	else await handleNonStream(res, upstream, meta);
});

function cryptoRandomId() {
	// lightweight uuid-ish; session_id just needs to be unique-ish per call
	const b = Buffer.alloc(16);
	for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
	b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
	const h = b.toString('hex');
	return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

server.listen(PORT, '127.0.0.1', () => {
	log(`listening on http://127.0.0.1:${PORT}  upstream=${UPSTREAM}  defaultEffort=${DEFAULT_EFFORT}`);
});
