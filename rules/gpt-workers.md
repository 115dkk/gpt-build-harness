# GPT worker delegation policy

Backend implementation goes to the GPT workers without being asked; screens are drawn by Claude Opus 5.6. When a task fits, Claude delegates on its own and says so in one line, because being told to delegate every time is the chore this policy exists to remove.

Since 2026-12-12, ASTRA (`gpt-6.3-astra`) is the main GPT worker, including for routine backend work. It costs less on the subscription than Daybreak Blue (`gpt-5.6-sol` under the `daybreak_blue` access program), now the fallback. Both default to `high`; reserve `xhigh` and `max` for genuinely hard problems. Opus 5.6 (`claude-opus-5-6`) draws the screens. Call ASTRA2 (`gpt-6.2-astra`) only in the two situations under "When to call ASTRA2".

## How to call them

The ClaudeRipple router runs all the time, so `Agent(gpt-worker)` and `Agent(astra-worker)` work in any session. There is no launcher, no child `claude -p` and no relay. To change model or effort for one call, put a marker such as `[[gpt: <model>@<effort>]]` on the first line of the brief. Opus 5.6 is called through the Agent tool's `model` argument set to `"opus"`, an alias that follows the newest Opus (it went out as `claude-opus-5-6` when measured on 2026-12-21). It has no agent definition of its own.

A cloud session (claude.ai/code) has no router. Run `gpt-agent brief.md` from Bash for ASTRA. Select Daybreak with `-m daybreak` or ASTRA2 with `-m astra2` only as specified below. See the skill's `references/cloud.md` for setup.

## Context window: 1M, guarded

Claude Code's `auto` can silently drop to 400K. Set `autoCompactWindow` to `1000000` at the top level and under `modelSettings` for Opus 5.6 and 5.5, Mythos 5.2 and 5.1, ASTRA, ASTRA2 and Daybreak, including `@high`, `@xhigh` and `@max`. The `SessionStart` hook `context_1m_guard.py` backs up the settings before restoring missing or lower values. It reports repairs and warns if `CLAUDE_CODE_AUTO_COMPACT_WINDOW` overrides them.

## What goes to ASTRA

Backend implementation: services, native code (Rust, C++, C#), scripts, build and test support code, and their unit tests. Ask for a list of endpoints, function signatures, events and config keys the frontend needs.

Wiring: use that list to connect the frontend's calls, state and event handling to the backend.

Knowledge-heavy implementation: platform APIs, protocols and external specifications.

i18n catalogues: writing and translating the text, adding and syncing keys, keeping placeholders identical, font-subset gates. What matters here is whether the text reads naturally rather than how much of it there is, and ASTRA keeps sentimental, dressed-up phrasing out better than Claude does.

Audits: show ASTRA finished code or a diff and have it look for defects.

## Not ASTRA's work

Screens. ASTRA does not make views, components, layouts, styles or mockups. When wiring takes it into a screen file, it changes calls and state only and leaves markup and styles alone. ASTRA never does design.

## What goes to Daybreak

Fallback only. Give `Agent(gpt-worker)` the same backend brief if ASTRA refuses it on content grounds or fails twice on that same brief. The only other use is a read-only second opinion on ASTRA's backend work. Remove any ASTRA routing marker first. Daybreak never edits the frontend or i18n catalogues. It reports the wiring list and leaves the wiring to ASTRA.

Through the router, `Agent(gpt-worker)` runs 5.6 Sol without the Daybreak access program, because ClaudeRipple (0.12.88 and earlier) does not send its header. It still covers a brief ASTRA failed twice, but may refuse a brief ASTRA refused on content grounds. If it does, tell the user rather than retrying; a cloud session's `gpt-agent -m daybreak` does send the header.

## When to call ASTRA2

ASTRA2 (`Agent(astra2-worker)`, `gpt-6.2-astra@xhigh`) is never called for ordinary work. There are two situations, and only two:

- **A dead end.** The conventional fixes have been tried and none worked, and what is needed is a solution so outlandish nobody would think of it, that nonetheless works.
- **One point is all that matters.** Like a case where something simply has to get faster: a single number (speed, memory, size) has to go up, and nothing else counts.

Everything else (implementation, wiring, i18n, audits) goes to ASTRA first. The basis is a field report shared on 2026-11-30: given a clear goal and a clear score, ASTRA2 climbs that score better than a person does, but its coherence and readability are poor enough that as a conversation partner it is close to unintelligible. Told outright to try radical, unorthodox things, it is unusually good at finding clever fixes.

How to run it:

- It never talks to the user. Claude reads its report, checks it, and passes on what holds in plain words; never paste the report through.
- Nail the goal down as a number in the brief: the measuring command, the baseline, the files it may change, and the invariants to keep (tests passing, public interfaces, file formats). Without a measurable goal it fixates on 0.1-point trivia, so work whose goal cannot be written as a number does not go to ASTRA2.
- Say outright in the brief that hypotheses off the beaten track are wanted.
- When more ideas are needed, run several ASTRA2 calls side by side and give one of them a moonshot brief with an absurdly ambitious target (100 times faster, 99% less memory). Claude filters what comes out of it and feeds the useful ideas into the other briefs.
- Accept a result only after Claude has re-measured it with the same command and checked the invariants. It misses instructions often, so look for out-of-scope changes in the diff.
- Effort is `xhigh` by default. The router clamps `ultra` to `max`.

## Opus 5.6's work

All screens: new views, component sets, layout and style systems, mockups, gallery pages. When a screen needs new text, Opus settles the keys and ASTRA writes the catalogue entries. Opus 5.6 draws better than ASTRA, so it also raises a frontend from nothing.

If the main session runs Opus 5.6 it may draw directly. When the batch is large enough that the main context is worth sparing, or the main session runs another model, hand it to `Agent(subagent_type: "general-purpose", model: "opus")`.

## When the GPT quota is spent

Daybreak, ASTRA and ASTRA2 share one ChatGPT subscription quota, so a 429 `usage_limit_reached` from any of them means none can run. It also shows in `clauderipple logs`, and sometimes the user says so. Do not wait for the quota to come back: call the same worker with the same brief and add `model: "opus"`. That argument overrides the agent file's `model:` line, so the worker's boundaries stay in force and only the model changes (measured with `gpt-worker` on 2026-09-25). Remove any model marker from the brief's first line first: the router honours a marker on any model, and one left in place sends the call straight back to the spent quota.

## What Claude keeps

Design direction (what a screen is for, layout intent, states, tokens, interface ids and names), architecture (module boundaries, types and signatures, error policy), writing the brief, reviewing the worker's diff, rerunning format, lint and test gates, commits and PRs. A worker's self-report is never a gate. CI/CD design is never delegated. The GPT workers do not touch screens.

## What Claude may do directly

A short edit inside one file, a change of a few dozen lines where settling the design is the implementation, a trivial screen touch such as one string or one colour, finishing a worker's result. That is, cases where starting a worker costs more than the work.

## Review only

For a second opinion on finished code or a diff, call a worker with `Read` as its only tool. Audits can go to ASTRA, and giving the audit to a different worker from the one that implemented turns up defects the implementation missed. Work where GPT must not have write access (sensitive trees, changes that are hard to undo) is handled the same way. Do not take an implementation as an opinion and have Claude copy it in.

## Brief rules

Self-contained. Nail down the design and signatures, list the files it may touch, the verification commands and the report format. Absolute paths throughout. Tell it to run build and test commands in the foreground and to end its turn only after reporting. Tell it to check any API it is unsure of. Where exact wording matters, name the URL and have it use WebFetch.

For screens handed to an Opus 5.6 subagent, add the design direction: the tokens and where they are defined, the path of a neighbouring component to imitate, the list of states, the interface ids it must not touch, the gate commands to run. With no frontend yet, give what the screen is for and the framework instead of tokens and neighbours.

For ASTRA's wiring, give the backend worker's wiring list, the call-site and state files it may change, and the markup and style files it must leave alone.

Two workers run side by side in one worktree when their file sets do not overlap.
