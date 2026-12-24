#!/usr/bin/env python3
"""
One-command auto-publisher for Dikki Institute Online MCQ tests:
1. Validates public/tests/<slug>.json via validate_test.py
2. Commits & pushes ONLY public/tests/ to GitHub origin/main (Vercel auto-deploys!)
3. Calls Dikki Coaching Hub (localhost:3456) to auto-sync the permanent link into SQLite
   so it appears immediately in Content Library -> Online MCQ Links.

Usage:
    python3 scripts/publish_test.py <slug> <expected_count> "<Test Title>"
"""

from __future__ import annotations

import json
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VALIDATOR = ROOT / ".agents" / "skills" / "create-mcq-test" / "scripts" / "validate_test.py"
HUB_SYNC_URL = "http://127.0.0.1:3456/api/content/mcq-links/sync"


def run(cmd: list[str], cwd: Path = ROOT) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=cwd, text=True, capture_output=True)


def main() -> int:
    if len(sys.argv) < 4:
        print("Usage: python3 scripts/publish_test.py <slug> <expected_count> \"<Test Title>\"")
        return 1

    slug = sys.argv[1].removesuffix(".json").strip()
    expected_count = sys.argv[2].strip()
    title = sys.argv[3].strip()
    test_path = ROOT / "public" / "tests" / f"{slug}.json"

    if not test_path.exists():
        print(f"ERROR: Test file not found: {test_path}")
        return 1

    # 1. Validate test JSON
    val = run([sys.executable, str(VALIDATOR), str(test_path), expected_count])
    print(val.stdout.strip())
    if val.returncode != 0:
        print(val.stderr.strip())
        return 1

    # 2. Stage, commit & push ONLY public/tests/ -> triggers Vercel auto-deploy
    add = run(["git", "add", "public/tests/"])
    if add.returncode != 0:
        print("GIT ADD ERROR:", add.stderr.strip())
        return 1

    status = run(["git", "diff", "--cached", "--name-only"])
    if status.stdout.strip():
        commit = run(["git", "commit", "-m", f"Add test: {title}"])
        if commit.returncode != 0:
            print("GIT COMMIT ERROR:", commit.stderr.strip())
            return 1
        push = run(["git", "push", "origin", "main"])
        if push.returncode != 0:
            print("GIT PUSH ERROR:", push.stderr.strip())
            return 1
        print("PUSHED: GitHub main updated -> Vercel auto-deploys in ~30 seconds.")
    else:
        print("GIT: No new changes inside public/tests/ to commit.")

    # 3. Auto-sync into Dikki Coaching Hub Content Library (non-fatal if Hub is stopped)
    try:
        req = urllib.request.Request(
            HUB_SYNC_URL,
            data=json.dumps({}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            base_url = data.get("baseUrl", "http://127.0.0.1:5174")
            print(f"HUB SYNCED: {data.get('synced', 0)} link(s) saved permanently.")
            print(f"LIVE LINK: {base_url}/?test={slug}")
    except Exception as exc:
        print(f"HUB SYNC SKIPPED (start Coaching Hub to sync): {exc}")
        print(f"SLUG READY: ?test={slug}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
