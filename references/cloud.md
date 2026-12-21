# Cloud sessions (claude.ai/code)

The ClaudeRipple router does not run in a Claude Code cloud session, and the hosting environment owns the session's API connection, so `Agent(gpt-worker)`, `Agent(astra-worker)` and `Agent(astra2-worker)` do not route there: they would quietly run on a Claude model. A cloud session uses the kit in `cloud/` instead: the Anthropic-to-codex proxy the harness used before ClaudeRipple, and a launcher that runs each GPT job as a child `claude -p` pointed at that proxy.

## One credential, ten days

The environment keeps the ChatGPT access token as a **network secret**: host `chatgpt.com`, header `Authorization`, prefix `Bearer`, value the `tokens.access_token` from `~/.codex/auth.json` on a machine where Codex or the ChatGPT desktop app is signed in. Anthropic's agent proxy adds it to requests for chatgpt.com after they leave the VM, so no file in the VM holds it, and the kit needs no refresh token, id token or account id.

Measured 2026-12-01 from a cloud session: requests with no `Authorization` header, with `Bearer placeholder`, and with a wrong `chatgpt-account-id` all came back 200. The agent proxy overrides a client's header, and the backend does not need the workspace id from us. The proxy therefore runs with `GPT_PROXY_AUTH=none` and sends neither header.

An access token lives ten days. When `gpt-check` or a worker reports 401 `token_expired`, paste a fresh token into the secret. Running Codex once on the signed-in machine rotates the token in its `auth.json`.

## Setup

Add one line to the environment's setup script:

```
curl -fsSL https://raw.githubusercontent.com/115dkk/gpt-build-harness/main/cloud/setup.sh | bash
```

It installs `/opt/gbh/gpt-proxy.mjs`, `/opt/gbh/gpt-agent` and `/opt/gbh/gpt-check` and links the two commands into `/usr/local/bin`. Prefix `GBH_REF=<tag>` to the `bash` to pin a tag; Daybreak needs v1.3.0 or later. The setup script needs raw.githubusercontent.com; chatgpt.com is reachable at any network level once it holds a secret. The script runs when the environment's cache is rebuilt (the script or the network settings change, or about every seven days), not on every session.

## Context window: 1M, guarded

`gpt-agent` sets both `CLAUDE_CODE_AUTO_COMPACT_WINDOW=1000000` and `CLAUDE_CODE_MAX_CONTEXT_TOKENS=1000000` for every child, including Daybreak. It does not change the parent session.

`cloud/setup.sh` does not manage `~/.claude/settings.json` or install the guard. Where Claude Code reads that file, copy `tools/hooks/context_1m_guard.py` from the checkout to `~/.claude/hooks/`. Merge the `autoCompactWindow`, `modelSettings` and `hooks.SessionStart` entries from the repository README into the existing settings, keeping other hooks. Set `autoCompactWindow` to `1000000` globally and for Opus 5.6 and 5.5, Mythos 5.2 and 5.1, ASTRA, ASTRA2 and Daybreak, including `@high`, `@xhigh` and `@max`. The command is `python "$HOME/.claude/hooks/context_1m_guard.py"` (use `python3` if needed). Start a new session. The hook backs up the file before restoring missing or lower values; it can only warn about a lower environment override.

## Calling a worker

Write the brief to a file (the brief rules in SKILL.md apply unchanged) and run it from Bash:

```
gpt-agent brief.md                      # ASTRA, high (default)
gpt-agent -m astra -e xhigh brief.md    # ASTRA, explicit effort
gpt-agent --bash brief.md               # let ASTRA run the gates itself
gpt-agent -m daybreak brief.md          # backend fallback, high
gpt-agent -m daybreak -t Read review.md # second opinion on ASTRA's backend work
gpt-agent -m astra2 brief.md            # dead ends and single-metric optimisation only; xhigh
```

Start with ASTRA for backend implementation, wiring, specialist work, i18n catalogues and audits. Only pass the same backend brief to Daybreak if ASTRA refuses it on content grounds or fails twice on that brief. For a second opinion, ask Daybreak to review without edits. Never assign it frontend work. The launcher does not switch models automatically.

Run a long job in the background and read its output when it finishes. The worker's tools are Read, Edit, Write, Grep, Glob, WebSearch and WebFetch unless `-t` replaces the list; `--bash` adds Bash, and `GPT_AGENT_EXTRA_TOOLS` appends more. One proxy serves every job, so several can run side by side: parallel ASTRA2 runs with a moonshot brief among them work the same way here.

A `gpt-agent` child is a plain `claude -p`, so the instructions in the agent files do not reach it. Put the boundaries that matter in the brief: the files it may touch, what it must not do, the report format. For ASTRA2 that also means the goal as a number, the measuring command, the baseline, the invariants, and the explicit invitation to try unorthodox things.

## When something fails

- Run `gpt-check` first. `OK` means the credential works and the problem is elsewhere. It asks ASTRA by default; `gpt-check gpt-5.6-sol` also checks Daybreak access.
- `-m daybreak` runs `gpt-5.6-sol`, and the proxy adds `x-codex-cyber-access-program: daybreak_blue` to that model only. Its log line then reads `->gpt-5.6-sol+daybreak_blue`; a line without `+daybreak_blue` comes from a proxy older than this kit, so stop it and let `gpt-agent` start a fresh one. A 403 `Daybreak isn't available for this model` or `... not authorized for this workspace` means the model or the account lost Daybreak: see `pitfalls.md`.
- 401 `token_expired` from `gpt-check` or a worker: refresh the network secret.
- The proxy log is `/tmp/gpt-proxy-8788.log`: one `req model=... effort=...` line per request, and the upstream status when a call fails.
- If an upstream 400 names the model, check the Codex version before changing the slug. The proxy sends no `version` header by default. If you set `GPT_CODEX_VERSION` for ASTRA (`gpt-6.3-astra`), use 0.177.1 or later.
- A spent quota (429 `usage_limit_reached`) has no Opus fallback through `gpt-agent`: give the same brief to a Claude subagent instead.
