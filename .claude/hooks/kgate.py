#!/usr/bin/env python3
"""Knowledge gate: block code edits until knowledge/lessons.md was read this turn.

Modes (first argument), each reading the hook payload JSON on stdin:
  clear  UserPromptSubmit          -> re-arm the gate for the new task (not for harness notifications)
  mark   PostToolUse (Read)        -> open the gate when knowledge/lessons.md is read
  check  PreToolUse (Edit|Write)   -> exit 2 for a code file while the gate is closed
"""
import hashlib
import json
import os
import sys
import tempfile

LESSONS_SUFFIX = os.path.join("knowledge", "lessons.md")
CODE_EXTENSIONS = {
    ".py", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".go", ".rs", ".java", ".kt",
    ".swift", ".rb", ".php", ".cs", ".c", ".cc", ".cpp", ".h", ".sh", ".sql", ".vue", ".svelte",
}
EXEMPT_DIRS = {".claude", "work", "sessions", "knowledge", "node_modules", "dist", "build", ".git"}
# Harness-generated prompts that arrive mid-task through UserPromptSubmit; they are not a new task.
NOTIFICATION_PREFIXES = ("<task-notification>", "<side-sessions-event>", "<ci-monitor-event>")


def sentinel_path(payload):
    project = os.environ.get("CLAUDE_PROJECT_DIR", os.getcwd())
    session = str(payload.get("session_id", "no-session"))
    digest = hashlib.sha256(f"{project}\0{session}".encode()).hexdigest()[:16]
    return os.path.join(tempfile.gettempdir(), f"kgate-{digest}")


def file_path_of(payload):
    return str((payload.get("tool_input") or {}).get("file_path", ""))


def is_code_file(path):
    if os.path.splitext(path)[1].lower() not in CODE_EXTENSIONS:
        return False
    project = os.environ.get("CLAUDE_PROJECT_DIR", "")
    rel = os.path.relpath(path, project) if project and os.path.isabs(path) else path
    return not any(part in EXEMPT_DIRS for part in rel.split(os.sep)[:-1])


def is_notification(payload):
    prompt = payload.get("prompt")
    return isinstance(prompt, str) and prompt.lstrip().startswith(NOTIFICATION_PREFIXES)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    try:
        payload = json.load(sys.stdin)
    except Exception:
        if mode == "check":  # fail closed only where the gate protects something
            print("BLOCKED by knowledge gate: unreadable hook payload.", file=sys.stderr)
            return 2
        return 0

    sentinel = sentinel_path(payload)
    if mode == "clear":
        if is_notification(payload):
            return 0
        try:
            os.remove(sentinel)
        except FileNotFoundError:
            pass
        return 0
    if mode == "mark":
        if file_path_of(payload).endswith(LESSONS_SUFFIX):
            with open(sentinel, "w", encoding="utf-8") as fh:
                fh.write("read\n")
        return 0
    if mode == "check":
        if is_code_file(file_path_of(payload)) and not os.path.exists(sentinel):
            print("BLOCKED by knowledge gate: run /knowledge-gate first — read knowledge/dev-rules.md "
                  "and knowledge/lessons.md for this task, then retry the edit.", file=sys.stderr)
            return 2
        return 0
    print(f"kgate.py: unknown mode '{mode}'", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
