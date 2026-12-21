---
name: gpt-build-harness
description: >-
  Operating manual for the GPT labourers that run on the ChatGPT
  subscription quota: ASTRA (gpt-6.3-astra) for backend work, frontend wiring,
  specialist implementation, i18n catalogues and audits, Daybreak Blue
  (gpt-5.6-sol under the daybreak_blue access program) as backend fallback, and ASTRA2 (gpt-6.2-astra) only
  for dead ends and single-metric optimisation. Screens are not GPT work: Claude Opus 5.6 draws
  them, and Opus 5.6 also stands in for the GPT workers when the quota is
  spent. Holds the measured model facts (slugs, effort rungs, context
  windows), how the ClaudeRipple router puts each one Agent() call away in
  every session, how to write a task brief, what to do on a spent quota, and
  the pitfalls. Read it before delegating to a GPT worker the first time in
  a session, and whenever a call does not route, a worker's
  output looks like Claude wrote it, or a gate fails in a way the worker did
  not report. Who gets which task is not here: that policy is always loaded
  from ~/.claude/rules/gpt-workers.md.
---

# GPT Build Harness (ASTRA, Daybreak Blue and ASTRA2)

Instead of burning Claude on the whole build, attach GPT as a labourer: delegate implementation and verification, keep architecture, design direction, integration and the verdict with Claude. Calls run on the ChatGPT **subscription quota**, so Claude tokens are saved.

**Who gets what is not in this document.** That policy is in `~/.claude/rules/gpt-workers.md`, which loads in every session. This document holds what you only need once you are actually delegating: the measured model facts, the plumbing, the brief, and the pitfalls.

> Everything in the pre-2026-08-19 docs that read as "how to use GPT" (the luna/sol/terra tier table, the effort measurement table, the prompt A/B battery) was discarded outright for being riddled with hallucination.

## Model facts, all measured

**Start with ASTRA for backend implementation and tests, wiring, specialist work, i18n catalogues and audits.** Since 2026-12-12 GPT-6.3 Astra costs less on the subscription than Daybreak Blue. Give Daybreak the same backend brief only if ASTRA refuses it on content grounds or fails twice on that brief. The only other use for Daybreak is a read-only second opinion on ASTRA's backend work. Remove any ASTRA routing marker before switching. Opus 5.6 handles screens. Reserve ASTRA2 for the two cases below.

- **Daybreak Blue is `gpt-5.6-sol` plus the `daybreak_blue` access program (since 2026-12-20).** OpenAI retired the `gpt-daybreak-blue-latest` and `gpt-daybreak-red-latest` aliases on 2026-12-18, and on 2026-12-20 the bare `gpt-daybreak-blue` (measured 2026-08-19, a tuning of GPT-5.6 Sol) answered 400 `model_not_found` too. Daybreak is now an access program asked for per request with the header `x-codex-cyber-access-program: daybreak_blue`. Of the models that take it, 5.6 Sol is used by the owner's order: 6 Sol's output is poor. ASTRA and Sol 6.1 and later answer the header with 403. The cloud proxy sends the header; ClaudeRipple 0.12.88 does not, so through the router the worker runs 5.6 Sol under the standard program. Details in `references/pitfalls.md`.
- **ASTRA, slug `gpt-6.3-astra`.** In a live test on 2026-12-12 with a ChatGPT login, Codex CLI 0.166.0 returned `The 'gpt-6.3-astra' model is not supported when using Codex with a ChatGPT account`, the same error as for a nonexistent slug. The model answered after an upgrade to 0.177.1, the minimum OpenAI documents for this model with ChatGPT authentication. Upgrade Codex before ruling out a new slug. If you set `GPT_CODEX_VERSION` on the cloud proxy, use 0.177.1 or later.
- **ASTRA2, slug `gpt-6.2-astra`, effort `xhigh`.** Registered 2026-11-18 and called only for a dead end that needs an outlandish fix or for pushing one measurable number further; never for ordinary work (user decision 2026-12-01, on a field report of 2026-11-30). Given a numeric goal and a way to score it, it climbs better than a person does, but its prose is incoherent, so Claude reads and re-measures its report and the user never talks to it. Told outright to try unorthodox things, it finds clever fixes. How to brief it is in the agent file `astra2-worker.md` and in the policy.
- **Effort: `high` by default, and high is the sweet spot.** Three rungs are used, `high`, `xhigh` and `max`; `low` and `medium` never are. On Daybreak, `max` stays reserved for hopelessly hard problems. On ASTRA the two rungs above high are open but **unmeasured**, so climb them deliberately and report what you find.
- **`ultra` is not sendable.** On 2026-09-05 the responses endpoint returned HTTP 400 for it on Daybreak and the previous ASTRA, listing none/minimal/low/medium/high/xhigh/max. Ultra is a Codex client mode, so it is selectable for ASTRA in the Codex app and CLI but never here. The router clamps `ultra` to `max` rather than forwarding it.
- **Context window: 1M, guarded.** Claude Code's `auto` can silently drop to 400K. Set `autoCompactWindow` to `1000000` globally and under `modelSettings` for Opus 5.6 and 5.5, Mythos 5.2 and 5.1, ASTRA, ASTRA2 and Daybreak, including `@high`, `@xhigh` and `@max`. Use `contextWindow: 1000000` for all three GPT models in `cli.extraModels`. The `SessionStart` hook `context_1m_guard.py` backs up settings before restoring missing or lower values and warns about lower environment overrides. See `references/pitfalls.md`.
- **Previous ASTRA, September 2026.** On 2026-09-05 `gpt-6-astra` returned 200 and echoed `model: gpt-6-astra`, while `gpt-6`, `gpt-astra` and `gpt-6-astra-latest` all returned HTTP 400. The backend rejected CLI version 0.144.1 with `The 'gpt-6-astra' model requires a newer version of Codex` (HTTP 400) and accepted 0.153.4. On 2026-09-18 it accepted the router's request without a `version` header.

## Routing

One router in front of everything, so one calling form. `Agent(gpt-worker)` is Daybreak and `Agent(astra-worker)` is ASTRA, and both work in any session because the router is wired through `settings.json` rather than a per-session base URL. To change model or effort for one call only, put a marker on the first line of the brief:

```
[[gpt: <model>@<effort>]]
```

To switch ASTRA, update `aliases.astra`, its `cli.extraModels` entry and any existing `providers.chatgpt.models` entry in `config.json`. ClaudeRipple reloads the file and regenerates its per-model agents. Update the hand-written `astra-worker.md` separately (`model: gpt-6.3-astra@high`), list the new ids in `availableModels` and start a new Claude Code session. See `references/routing.md` for setup and troubleshooting.

Opus 5.6 needs no agent definition of its own. The Agent tool's `model` argument takes `"opus"`, which follows the newest Opus and went out as `claude-opus-5-6` when measured on 2026-12-21 (Claude Code 2.1.354). For screens the main session should not draw itself, that is `Agent(subagent_type: "general-purpose", model: "opus")`. The argument also overrides an agent file's `model:` line, which is what the quota fallback below relies on.

**In a cloud session (claude.ai/code) none of this routes.** There is no router there and the host owns the API connection, so an `Agent(gpt-worker)` call would quietly run on Claude. Run `gpt-agent brief.md` from Bash for ASTRA, `gpt-agent -m daybreak brief.md` for the backend fallback (the only place Daybreak runs with its access program today) or `gpt-agent -m astra2 brief.md` for ASTRA2. The kit runs a child `claude -p` through a local proxy, with one ChatGPT access token held as the environment's network secret. Setup, calling and failures are in `references/cloud.md`; read it before the first delegation in a cloud session.

## When the quota is spent

All the GPT models draw on one ChatGPT subscription quota, so a 429 `usage_limit_reached` from any of them means all are out. On 2026-09-18 Daybreak and the previous ASTRA both returned 429 within a minute on the same credentials. The failure shows in the Agent result and in `clauderipple logs`.

Do not wait for the quota to come back. Repeat the same call, same worker and same brief, with `model: "opus"` added. The worker's own instructions stay in force and only the model changes: measured 2026-12-21, `gpt-worker` called that way answered as `claude-opus-5-6`. Take any model marker off the brief's first line first: the router honours a marker on any model, so a brief that still carries one sends the stand-in straight back to the spent quota.

## Why the boundary sits where it does

The policy states the boundary. The reasons are worth having when a case sits on the edge.

**Daybreak is a fallback for backend work only.** Claude specifies module boundaries, interfaces, data flow, error policy and CI/CD design. A local fix can look plausible yet contradict the rest of the system.

**Never put Daybreak on the frontend.** Its aesthetic sense is catastrophic to a degree that produces output no human can use, and that prohibition has no exceptions.

**ASTRA no longer draws.** From 2026-09-05 to 2026-09-25 it drew inside frontends that already stood. Opus 5.5 drew better and could raise a frontend from nothing as well, so screens moved to Claude; since 2026-12-21 they go to Opus 5.6. ASTRA implements and tests the backend, including work with platform APIs, protocols and external specs. It also wires frontend calls, state and events to backend interfaces, maintains i18n catalogues and audits code. Catalogues stay with ASTRA because what matters there is whether the text reads naturally, and ASTRA keeps sentimental, dressed-up phrasing out better than Claude does (the user's judgement, 2026-09-25). On wiring it may open a screen file, but only to change calls and state, never markup or style, and it never decides what a screen is for.

## The whole-backend delegation pattern

This is the operating mode with the largest savings.

1. Claude settles architecture and interfaces, then delegates the entire backend, or a module at a time, to ASTRA.
2. The backend worker returns the code and a **list of things to wire into the frontend** (endpoints, function signatures, events, config keys). Ask for this list explicitly in the brief.
3. Claude takes that list and hands the wiring to ASTRA when it is more than a trivial edit. The screens themselves are drawn by Opus 5.6: the main session when it runs Opus 5.6, an Agent call with `model: "opus"` otherwise or when the batch is large. Claude passes judgement by running the integration build and tests.

## Writing the brief

- **Self-contained.** The worker holds tools and can read the repository, but it starts with none of this conversation. Nail down the design and the signatures, list the files it may touch, give the verification commands and the report format. Absolute paths throughout.
- **Nail down what counts as finished.** For example: this must compile as a single file; put the wiring list in its own section.
- **Foreground the gates.** Tell it to run build and test commands in the foreground and to end its turn only after reporting.
- **Send it to the documentation.** Tell it to check any API it is unsure of instead of writing from memory. When the exact wording matters, name the URL and let it use WebFetch: a worker's WebSearch runs on a small Anthropic model as a side request and hands back only titles and URLs.
- **For screens handed to an Opus 5.6 subagent, add the design direction**: the tokens to use and where they are defined, the path of a neighbouring component to imitate, the list of states, the interface ids it must not touch, the gate commands to run. With no frontend yet, give what the screen is for and the framework instead of tokens and neighbours.
- **For ASTRA's wiring**, add the backend worker's wiring list, the call-site and state files it may change, and the markup and style files it must leave alone.
- **Claude applies and verifies.** A worker's self-report is never the gate; Claude runs the build and the tests itself.

Two workers run side by side in one worktree when their file sets do not overlap.

## Pitfalls

In `references/pitfalls.md`. The ones stepped on most often:

- **A worker's self-report and its output are two different things.** Open the output yourself.
- **Opening the shell means opening both shell tools on Windows.** A worker given only `Bash` is auto-denied when it picks `PowerShell`, and it delivers code with no verified gate.
- **The worker starts subagents and worktrees on its own.** Check the tree, not the report, and pin absolute output paths in the brief.
- **HTML entities in agent and Workflow results are a display-layer artefact.** Read the original from `journal.jsonl`; do not restore them by hand.
- **A worker's WebSearch runs on Anthropic, not on the worker's model.** It works, it bills Claude rather than ChatGPT, and only titles and URLs come back.
