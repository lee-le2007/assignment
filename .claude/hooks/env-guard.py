#!/usr/bin/env python3
"""PreToolUse hook for Bash: at protected environments only log reads may run.

Exit 0 = allow, exit 2 = block (stderr is shown to the model).
Config: env-guard.json next to this file.
"""
import json
import os
import re
import sys

CONFIG_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "env-guard.json")
# Command chaining / substitution: each piece is judged on its own.
SEGMENT_SPLIT = re.compile(r";|&&|\|\||\||\n")
SUBSTITUTION = re.compile(r"\$\(|`")


def load_config():
    with open(CONFIG_PATH, encoding="utf-8") as fh:
        cfg = json.load(fh)
    return (
        [p.lower() for p in cfg.get("protected", [])],
        [re.compile(p, re.IGNORECASE) for p in cfg.get("log_read_patterns", [])],
        [re.compile(p, re.IGNORECASE) for p in cfg.get("always_blocked", [])],
    )


def decide(command, protected, log_reads, always_blocked):
    """Return None to allow, or a reason string to block."""
    for pattern in always_blocked:
        if pattern.search(command):
            return f"reading secret/config values is forbidden (matched /{pattern.pattern}/)"

    lowered = command.lower()
    hits = [p for p in protected if p in lowered]
    if not hits:
        return None

    # substitution can hide what actually runs against the protected target
    if SUBSTITUTION.search(command):
        return f"command substitution is not allowed in commands that target {hits[0]}"

    for segment in SEGMENT_SPLIT.split(command):
        if not any(p in segment.lower() for p in protected):
            continue
        if not any(lr.search(segment) for lr in log_reads):
            return f"only log reads may target {hits[0]}; blocked segment: {segment.strip()[:120]}"
    return None


def main():
    try:
        payload = json.load(sys.stdin)
        command = (payload.get("tool_input") or {}).get("command", "")
        protected, log_reads, always_blocked = load_config()
    except Exception as exc:  # fail closed: an unreadable payload or config must not open the gate
        print(f"BLOCKED by env-guard: could not evaluate command ({exc})", file=sys.stderr)
        return 2

    reason = decide(command, protected, log_reads, always_blocked)
    if reason:
        print(f"BLOCKED by .claude/rules/data-and-env-safety.md: {reason}. "
              "Do not rephrase or delegate this command; ask the human.", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
