"""SessionStart hook: keep the auto-compact window at or above 1M tokens.

Claude Code's server flag can lower 'auto' to 400K. Explicit settings take
precedence over that default. Back up the file before repairing it and tell
the session what changed. A lower environment override must be removed by
the process that launched Claude Code.

Set CONTEXT_GUARD_SETTINGS to check a different settings file.
"""
from __future__ import annotations

import json
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path

TARGET = 1_000_000
BASES = (
    "claude-opus-5-6", "claude-opus-5-5", "claude-mythos-5-2", "claude-mythos-5-1",
    "gpt-6.3-astra", "gpt-6.2-astra", "gpt-5.6-sol",
)
MODELS = tuple(base + suffix for base in BASES for suffix in ("", "@high", "@xhigh", "@max"))


def settings_path() -> Path:
    custom = os.environ.get("CONTEXT_GUARD_SETTINGS")
    if custom:
        return Path(custom).expanduser()
    return Path.home() / ".claude" / "settings.json"


def pin(entry: dict) -> bool:
    window = entry.get("autoCompactWindow")
    if isinstance(window, int) and window >= TARGET:
        return False
    entry["autoCompactWindow"] = TARGET
    return True


def repair(path: Path) -> str:
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(data, dict) or not isinstance(data.get("modelSettings", {}), dict):
        raise ValueError("settings and modelSettings must be JSON objects")
    fixed = ["autoCompactWindow"] if pin(data) else []
    models = data.setdefault("modelSettings", {})
    for name in MODELS:
        entry = models.setdefault(name, {})
        if not isinstance(entry, dict):
            raise ValueError(f"modelSettings.{name} must be a JSON object")
        if pin(entry):
            fixed.append(name)
    if not fixed:
        return ""

    # Concurrent sessions must not share a temporary file or overwrite a backup.
    stamp = time.strftime("%Y%m%dT%H%M%S")
    backup = path.with_name(f"{path.name}.bak-ctxguard-{stamp}-{os.getpid()}")
    shutil.copy2(path, backup)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
    try:
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)
    return (
        f"context_1m_guard: restored the 1M auto-compact window for {', '.join(fixed)} "
        f"(backup: {backup.name}). If this session still uses the old value, run `/autocompact 1m`."
    )


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    notes = []
    path = settings_path()
    try:
        note = repair(path)
        if note:
            notes.append(note)
    except (OSError, ValueError) as error:
        notes.append(f"context_1m_guard: could not check or update {path} ({error}).")

    env = os.environ.get("CLAUDE_CODE_AUTO_COMPACT_WINDOW")
    if env:
        try:
            if int(env) < TARGET:
                notes.append(
                    f"context_1m_guard: CLAUDE_CODE_AUTO_COMPACT_WINDOW={env} overrides "
                    "the 1M setting. Remove it from the launching process."
                )
        except ValueError:
            pass

    if notes:
        print(json.dumps({"hookSpecificOutput": {
            "hookEventName": "SessionStart",
            "additionalContext": "\n".join(notes),
        }}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
