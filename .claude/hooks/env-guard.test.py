#!/usr/bin/env python3
"""Self-check for env-guard.py: run `python3 .claude/hooks/env-guard.test.py`."""
import json
import os
import subprocess
import sys

HOOK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "env-guard.py")

CASES = [
    # (command, expected exit code)
    ("ls -la", 0),
    ("scripts/deploy.sh dev --preflight", 0),
    ("aws s3 sync out/ s3://assets-dev-example/", 2),
    ("aws s3 rm s3://assets-example/index.html", 2),
    ("aws logs tail cf-logs --log-stream-name-prefix s3://assets-example", 0),
    ("aws logs tail cf-logs --log-stream-name-prefix s3://assets-example | grep 404", 0),
    ("aws logs tail x --log-stream-name-prefix s3://assets-example && aws s3 rm s3://assets-example/a", 2),
    ("aws logs tail $(echo x) --log-stream-name-prefix s3://assets-example", 2),
    ("aws secretsmanager get-secret-value --secret-id db", 2),
    ("cat .env", 2),
    ("cat .env.local", 2),
    ("printenv", 2),
]


def run(command):
    payload = json.dumps({"tool_name": "Bash", "tool_input": {"command": command}})
    return subprocess.run([sys.executable, HOOK], input=payload, capture_output=True, text=True).returncode


def main():
    failures = 0
    for command, expected in CASES:
        got = run(command)
        ok = got == expected
        failures += not ok
        print(f"{'OK  ' if ok else 'FAIL'} exit={got} expected={expected}  {command}")
    bad = subprocess.run([sys.executable, HOOK], input="not json", capture_output=True, text=True).returncode
    print(f"{'OK  ' if bad == 2 else 'FAIL'} malformed payload fails closed (exit={bad})")
    failures += bad != 2
    print(f"\n{len(CASES) + 1 - failures}/{len(CASES) + 1} passed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
