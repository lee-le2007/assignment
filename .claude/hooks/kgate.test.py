#!/usr/bin/env python3
"""Self-check for kgate.py: run `python3 .claude/hooks/kgate.test.py`."""
import json
import os
import subprocess
import sys
import tempfile

HOOK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "kgate.py")
PROJECT = tempfile.mkdtemp(prefix="kgate-test-")
ENV = {**os.environ, "CLAUDE_PROJECT_DIR": PROJECT}


def run(mode, file_path=None, session="s1", raw=None, prompt=None):
    body = {"session_id": session, "tool_input": {"file_path": file_path} if file_path else {}}
    if prompt is not None:
        body["prompt"] = prompt
    payload = raw if raw is not None else json.dumps(body)
    return subprocess.run([sys.executable, HOOK, mode], input=payload, capture_output=True,
                          text=True, env=ENV).returncode


def main():
    code = os.path.join(PROJECT, "src", "app.ts")
    steps = [
        ("clear re-arms the gate", run("clear"), 0),
        ("code edit blocked before reading lessons", run("check", code), 2),
        ("markdown edit always allowed", run("check", os.path.join(PROJECT, "README.md")), 0),
        ("code under work/ is exempt", run("check", os.path.join(PROJECT, "work", "x", "a.py")), 0),
        ("reading another file does not open the gate", run("mark", os.path.join(PROJECT, "README.md")), 0),
        ("still blocked", run("check", code), 2),
        ("reading lessons opens the gate", run("mark", os.path.join(PROJECT, "knowledge", "lessons.md")), 0),
        ("code edit allowed after reading lessons", run("check", code), 0),
        ("other session still blocked", run("check", code, session="s2"), 2),
        ("task notification keeps the gate open",
         run("clear", prompt="<task-notification>\n<task-id>b1</task-id>") or run("check", code), 0),
        ("side-session event keeps the gate open",
         run("clear", prompt="  <side-sessions-event>done</side-sessions-event>") or run("check", code), 0),
        ("CI monitor event keeps the gate open",
         run("clear", prompt="<ci-monitor-event>failed</ci-monitor-event>") or run("check", code), 0),
        ("user prompt mentioning a tag mid-text re-arms",
         run("clear", prompt="why did <task-notification> fire?") or run("check", code), 2),
        ("reading lessons again", run("mark", os.path.join(PROJECT, "knowledge", "lessons.md")), 0),
        ("non-string prompt re-arms", run("clear", raw=json.dumps({"session_id": "s1", "prompt": ["x"]}))
         or run("check", code), 2),
        ("reading lessons once more", run("mark", os.path.join(PROJECT, "knowledge", "lessons.md")), 0),
        ("next prompt re-arms", run("clear", prompt="fix the export bug"), 0),
        ("blocked again after clear", run("check", code), 2),
        ("malformed payload fails closed on check", run("check", raw="nope"), 2),
        ("malformed payload ignored on mark", run("mark", raw="nope"), 0),
    ]
    failures = 0
    for name, got, expected in steps:
        ok = got == expected
        failures += not ok
        print(f"{'OK  ' if ok else 'FAIL'} exit={got} expected={expected}  {name}")
    run("clear")
    print(f"\n{len(steps) - failures}/{len(steps)} passed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
