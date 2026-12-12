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
    ("gcloud projects list --project=my-dev-project", 0),
    ("gcloud logging read 'severity>=ERROR' --project=my-prod-project --limit=20", 0),
    ("kubectl logs deploy/api --context=prod-cluster", 0),
    ("gcloud functions describe api --project=my-prod-project", 2),
    ("gcloud logging read x --project=my-prod-project && gcloud sql connect db --project=my-prod-project", 2),
    ("gcloud logging read x --project=my-prod-project | grep error", 0),
    ("gcloud logging read $(echo x) --project=my-staging-project", 2),
    ("gcloud secrets versions access latest --secret=db --project=my-dev-project", 2),
    ("cat .env", 2),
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
