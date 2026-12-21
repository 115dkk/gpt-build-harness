<#
  gpt-build-harness 1.3.1: install into Claude Code (global ~/.claude).
  Needs ClaudeRipple installed and routing first: https://github.com/PBJ-2/clauderipple
  Run from the unzipped release package:
    powershell -ExecutionPolicy Bypass -File install\install-claude-code.ps1
  Existing files are moved aside before being replaced:
    skill folder -> ~/.claude/skill-backups/<stamp>/gpt-build-harness
    agent, rule and hook files -> <name>.bak-<stamp> next to the original
#>
$ErrorActionPreference = 'Stop'
$root   = Split-Path -Parent $MyInvocation.MyCommand.Path   # .../gpt-build-harness/install
$pkg    = Split-Path -Parent $root                          # .../gpt-build-harness
$claude = Join-Path $env:USERPROFILE '.claude'
$stamp  = Get-Date -Format 'yyyyMMdd-HHmmss'

function Set-AsideFile([string]$path) {
  if (Test-Path -LiteralPath $path) {
    Move-Item -LiteralPath $path -Destination "$path.bak-$stamp" -Force
    Write-Host "  kept the old file as $(Split-Path -Leaf $path).bak-$stamp"
  }
}

# Skill docs (English only; *_ko.md and references/legacy stay in the repository)
$skillDst = Join-Path $claude 'skills\gpt-build-harness'
if (Test-Path -LiteralPath $skillDst) {
  $backup = Join-Path $claude "skill-backups\$stamp"
  New-Item -ItemType Directory -Force -Path $backup | Out-Null
  Move-Item -LiteralPath $skillDst -Destination $backup -Force
  Write-Host "  kept the old skill in skill-backups\$stamp\gpt-build-harness"
}
New-Item -ItemType Directory -Force -Path (Join-Path $skillDst 'references') | Out-Null
Copy-Item (Join-Path $pkg 'SKILL.md') $skillDst -Force
foreach ($f in 'routing.md', 'pitfalls.md', 'cloud.md') {
  Copy-Item (Join-Path $pkg "references\$f") (Join-Path $skillDst 'references') -Force
}

# Worker subagents
$agentsDst = Join-Path $claude 'agents'
New-Item -ItemType Directory -Force -Path $agentsDst | Out-Null
foreach ($f in 'gpt-worker.md', 'astra-worker.md', 'astra2-worker.md') {
  Set-AsideFile (Join-Path $agentsDst $f)
  Copy-Item (Join-Path $pkg "agents\$f") $agentsDst -Force
}

# Delegation policy, loaded in every session
$rulesDst = Join-Path $claude 'rules'
New-Item -ItemType Directory -Force -Path $rulesDst | Out-Null
Set-AsideFile (Join-Path $rulesDst 'gpt-workers.md')
Copy-Item (Join-Path $pkg 'rules\gpt-workers.md') $rulesDst -Force

# SessionStart guard (enabled only after the user merges the settings below)
$hooksDst = Join-Path $claude 'hooks'
New-Item -ItemType Directory -Force -Path $hooksDst | Out-Null
Set-AsideFile (Join-Path $hooksDst 'context_1m_guard.py')
Copy-Item (Join-Path $pkg 'tools\hooks\context_1m_guard.py') $hooksDst -Force

Write-Host "[gpt-build-harness] installed:"
Write-Host "  - skills\gpt-build-harness (SKILL.md, references\routing.md, references\pitfalls.md, references\cloud.md)"
Write-Host "  - agents\gpt-worker.md, agents\astra-worker.md, agents\astra2-worker.md"
Write-Host "  - rules\gpt-workers.md"
Write-Host "  - hooks\context_1m_guard.py (requires Python 3.8+ on PATH as python)"
Write-Host ""
Write-Host "Merge this into ~/.claude/settings.json, preserving other settings and hooks."
Write-Host "Append the guard to SessionStart only once. List every @effort form you use:"
Write-Host "a form missing from availableModels is silently replaced by a Claude model."
Write-Host "Replace every gpt-daybreak-blue entry (settings.json and the router's aliases and"
Write-Host "cli.extraModels) with gpt-5.6-sol: the old slug answers 400 since 2026-12-20."
Write-Host @'
{
  "availableModels": [
    "opus", "sonnet", "haiku", "claude-mythos-5-2", "claude-mythos-5-1",
    "gpt-6.3-astra", "gpt-6.3-astra@high", "gpt-6.3-astra@xhigh", "gpt-6.3-astra@max",
    "gpt-6.2-astra", "gpt-6.2-astra@high", "gpt-6.2-astra@xhigh", "gpt-6.2-astra@max",
    "gpt-5.6-sol", "gpt-5.6-sol@high", "gpt-5.6-sol@xhigh", "gpt-5.6-sol@max"
  ],
  "modelPicker": {
    "options": [
      { "model": "gpt-6.3-astra@high", "label": "ASTRA - high", "behavesAs": "claude-opus-5" },
      { "model": "gpt-5.6-sol@high", "label": "Daybreak Blue - high", "behavesAs": "claude-opus-5" }
    ]
  },
  "autoCompactWindow": 1000000,
  "modelSettings": {
    "claude-opus-5-6": { "autoCompactWindow": 1000000 },
    "claude-opus-5-6@high": { "autoCompactWindow": 1000000 },
    "claude-opus-5-6@xhigh": { "autoCompactWindow": 1000000 },
    "claude-opus-5-6@max": { "autoCompactWindow": 1000000 },
    "claude-opus-5-5": { "autoCompactWindow": 1000000 },
    "claude-opus-5-5@high": { "autoCompactWindow": 1000000 },
    "claude-opus-5-5@xhigh": { "autoCompactWindow": 1000000 },
    "claude-opus-5-5@max": { "autoCompactWindow": 1000000 },
    "claude-mythos-5-2": { "autoCompactWindow": 1000000 },
    "claude-mythos-5-2@high": { "autoCompactWindow": 1000000 },
    "claude-mythos-5-2@xhigh": { "autoCompactWindow": 1000000 },
    "claude-mythos-5-2@max": { "autoCompactWindow": 1000000 },
    "claude-mythos-5-1": { "autoCompactWindow": 1000000 },
    "claude-mythos-5-1@high": { "autoCompactWindow": 1000000 },
    "claude-mythos-5-1@xhigh": { "autoCompactWindow": 1000000 },
    "claude-mythos-5-1@max": { "autoCompactWindow": 1000000 },
    "gpt-6.3-astra": { "autoCompactWindow": 1000000 },
    "gpt-6.3-astra@high": { "autoCompactWindow": 1000000 },
    "gpt-6.3-astra@xhigh": { "autoCompactWindow": 1000000 },
    "gpt-6.3-astra@max": { "autoCompactWindow": 1000000 },
    "gpt-6.2-astra": { "autoCompactWindow": 1000000 },
    "gpt-6.2-astra@high": { "autoCompactWindow": 1000000 },
    "gpt-6.2-astra@xhigh": { "autoCompactWindow": 1000000 },
    "gpt-6.2-astra@max": { "autoCompactWindow": 1000000 },
    "gpt-5.6-sol": { "autoCompactWindow": 1000000 },
    "gpt-5.6-sol@high": { "autoCompactWindow": 1000000 },
    "gpt-5.6-sol@xhigh": { "autoCompactWindow": 1000000 },
    "gpt-5.6-sol@max": { "autoCompactWindow": 1000000 }
  },
  "hooks": {
    "SessionStart": [{ "hooks": [
      { "type": "command", "command": "python \"$HOME/.claude/hooks/context_1m_guard.py\"" }
    ] }]
  }
}
'@
Write-Host "Then start a NEW Claude Code session: agent definitions and availableModels are read at startup."
