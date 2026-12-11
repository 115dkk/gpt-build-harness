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

It installs `/opt/gbh/gpt-proxy.mjs`, `/opt/gbh/gpt-agent` and `/opt/gbh/gpt-check` and links the two commands into `/usr/local/bin`. Prefix `GBH_REF=v1.1.0` to the `bash` to pin a tag. The setup script needs raw.githubusercontent.com; chatgpt.com is reachable at any network level once it holds a secret. The script runs when the environment's cache is rebuilt (the script or the network settings change, or about every seven days), not on every session.

## Calling a worker

Write the brief to a file (the brief rules in SKILL.md apply unchanged) and run it from Bash:

```
gpt-agent -m daybreak brief.md          # backend, high
gpt-agent -m astra -e xhigh brief.md    # wiring, knowledge-heavy work, i18n, audits
gpt-agent -m astra2 brief.md            # dead ends and single-metric optimisation only; xhigh
gpt-agent -m daybreak --bash brief.md   # let the worker run the gates itself
```

Run a long job in the background and read its output when it finishes. The worker's tools are Read, Edit, Write, Grep, Glob, WebSearch and WebFetch unless `-t` replaces the list; `--bash` adds Bash, and `GPT_AGENT_EXTRA_TOOLS` appends more. One proxy serves every job, so several can run side by side: parallel ASTRA2 runs with a moonshot brief among them work the same way here.

A `gpt-agent` child is a plain `claude -p`, so the instructions in the agent files do not reach it. Put the boundaries that matter in the brief: the files it may touch, what it must not do, the report format. For ASTRA2 that also means the goal as a number, the measuring command, the baseline, the invariants, and the explicit invitation to try unorthodox things.

## When something fails

- Run `gpt-check` first. `OK` means the credential works and the problem is elsewhere.
- 401 `token_expired` from `gpt-check` or a worker: refresh the network secret.
- The proxy log is `/tmp/gpt-proxy-8788.log`: one `req model=... effort=...` line per request, and the upstream status when a call fails.
- If an upstream 400 names the model, check the Codex version before changing the slug. The proxy sends no `version` header by default. If you set `GPT_CODEX_VERSION` for ASTRA (`gpt-6.3-astra`), use 0.177.1 or later.
- A spent quota (429 `usage_limit_reached`) has no Opus fallback through `gpt-agent`: give the same brief to a Claude subagent instead.
