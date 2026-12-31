#!/usr/bin/env node
/**
 * Permanent auto-export & auto-publish script for Dikki Student Performance Dashboard.
 * 1. Runs export_student_reports.mjs (JSON + detail .md + extracted .txt + marking schemes)
 * 2. Commits ONLY public/reports and public/tests/roster-verify.json if changed
 * 3. Pushes to origin main so Vercel auto-deploys immediately without manual intervention
 * 4. Guarded by a lockfile so concurrent grading jobs never collide
 * 5. Logs every run to /tmp/dikki_portal_publish.log
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORTAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPORTER = path.join(PORTAL_ROOT, 'scripts', 'export_student_reports.mjs');
const WS_EXPORTER = path.join(PORTAL_ROOT, 'scripts', 'export_student_worksheets.mjs');
const HUB_EXPORTER = path.join(PORTAL_ROOT, 'scripts', 'export_study_hub.mjs');
const LOCK_PATH = '/tmp/dikki_portal_publish.lock';
const DIRTY_PATH = '/tmp/dikki_portal_publish.dirty';
const LAST_PUSH_PATH = '/tmp/dikki_portal_last_push.ts';
const LOG_PATH = '/tmp/dikki_portal_publish.log';
const MIN_PUSH_INTERVAL_MS = 180_000; // 3-min cooldown batches rapid attendance saves into 1 deploy!
const FORCE_PUSH = process.argv.includes('--force');

const log = (msg) => {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try {
    fs.appendFileSync(LOG_PATH, line);
  } catch {}
  process.stdout.write(line);
};

const isPidAlive = (pid) => {
  if (!Number.isFinite(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
};

// Acquire lock (clear stale locks immediately if PID is dead or > 10 min old)
if (fs.existsSync(LOCK_PATH)) {
  try {
    const stat = fs.statSync(LOCK_PATH);
    const holderPid = Number(fs.readFileSync(LOCK_PATH, 'utf8').trim());
    const isStale = Date.now() - stat.mtimeMs > 10 * 60 * 1000 || !isPidAlive(holderPid);
    if (isStale) {
      log(`CLEANUP: Removing stale lockfile (pid=${holderPid || 'unknown'}).`);
      fs.unlinkSync(LOCK_PATH);
    } else {
      // Signal active publisher to run one more pass so this change is never dropped
      const reason = process.argv.slice(2).join(' ').trim() || 'queued';
      fs.writeFileSync(DIRTY_PATH, reason);
      log(`QUEUED: Another publish job (pid=${holderPid}) is running — marked dirty (${reason}).`);
      process.exit(0);
    }
  } catch {}
}

fs.writeFileSync(LOCK_PATH, String(process.pid));

try {
  let reason = process.argv.slice(2).filter((a) => a !== '--force').join(' ').trim() || 'manual-or-post-grading';
  const childEnv = {
    ...process.env,
    PATH: `/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${process.env.PATH || ''}`,
    GIT_TERMINAL_PROMPT: '0',
  };

  // Loop up to 5 passes if concurrent saves mark the dirty flag while we are publishing
  for (let pass = 1; pass <= 5; pass++) {
    try {
      if (fs.existsSync(DIRTY_PATH)) fs.unlinkSync(DIRTY_PATH);
    } catch {}

    log(`START: Export & publish (${reason})${pass > 1 ? ` [pass ${pass}]` : ''}`);

    // Step 1: Run exporter
    const exportOut = execFileSync(process.execPath, [EXPORTER], {
      cwd: PORTAL_ROOT,
      encoding: 'utf8',
      timeout: 90000,
      env: childEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    log(`EXPORT OK: ${exportOut.trim().replace(/\s+/g, ' ')}`);

    // Step 1b: Also sync student Worksheets (gracefully skip if Academics/ is unavailable)
    try {
      const wsOut = execFileSync(process.execPath, [WS_EXPORTER], {
        cwd: PORTAL_ROOT,
        encoding: 'utf8',
        timeout: 60000,
        env: childEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      log(`WS EXPORT OK: ${wsOut.trim().replace(/\s+/g, ' ')}`);
    } catch (wsErr) {
      log(`WS EXPORT SKIP: ${String(wsErr?.message || wsErr).slice(0, 180)}`);
    }

    // Step 1c: Sync class-partitioned Study Hub indexes
    try {
      const hubOut = execFileSync(process.execPath, [HUB_EXPORTER], {
        cwd: PORTAL_ROOT,
        encoding: 'utf8',
        timeout: 60000,
        env: childEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      log(`HUB EXPORT OK: ${hubOut.trim().replace(/\s+/g, ' ')}`);
    } catch (hubErr) {
      log(`HUB EXPORT SKIP: ${String(hubErr?.message || hubErr).slice(0, 180)}`);
    }

    // Step 2: Check git changes in report, worksheet & study-hub artifacts only
    const statusOut = execFileSync(
      'git',
      ['status', '--porcelain', '--', 'public/reports', 'public/worksheets', 'public/study-hub', 'public/tests/roster-verify.json'],
      { cwd: PORTAL_ROOT, encoding: 'utf8', timeout: 30000, env: childEnv }
    ).trim();

    if (!statusOut) {
      log('DONE: No report changes to publish.');
    } else {
      // Step 3: Stage, commit & push
      execFileSync('git', ['add', '--', 'public/reports', 'public/worksheets', 'public/study-hub', 'public/tests/roster-verify.json'], {
        cwd: PORTAL_ROOT,
        timeout: 30000,
        env: childEnv,
      });

      const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const commitMsg = `chore(reports): auto-sync student reports (${reason}, ${stamp})`;
      execFileSync('git', ['commit', '-m', commitMsg], {
        cwd: PORTAL_ROOT,
        encoding: 'utf8',
        timeout: 30000,
        env: childEnv,
      });
      log(`COMMITTED: ${commitMsg}`);

      // Cooldown check: batch rapid saves into 1 deploy unless --force is passed (or grading result)
      const isUrgent = FORCE_PUSH || /grad|test-schedule|fix/i.test(reason);
      if (!isUrgent && fs.existsSync(LAST_PUSH_PATH)) {
        const lastPushMs = Number(fs.readFileSync(LAST_PUSH_PATH, 'utf8').trim()) || 0;
        const elapsed = Date.now() - lastPushMs;
        if (elapsed < MIN_PUSH_INTERVAL_MS) {
          const waitSec = Math.ceil((MIN_PUSH_INTERVAL_MS - elapsed) / 1000);
          log(`DEBOUNCED: Exported locally; skipping git push to protect Vercel deploy quota (${waitSec}s cooldown left, reason=${reason}).`);
          break;
        }
      }

      execFileSync('git', ['push', 'origin', 'main'], {
        cwd: PORTAL_ROOT,
        encoding: 'utf8',
        timeout: 120000,
        env: childEnv,
      });
      try { fs.writeFileSync(LAST_PUSH_PATH, String(Date.now())); } catch {}
      log('PUSHED: origin main updated — Vercel auto-deploy triggered!');
    }

    // Re-check dirty flag in case another save arrived while we were exporting/pushing
    if (fs.existsSync(DIRTY_PATH)) {
      try {
        reason = fs.readFileSync(DIRTY_PATH, 'utf8').trim() || 'queued-follow-up';
      } catch {
        reason = 'queued-follow-up';
      }
      continue;
    }
    break;
  }
} catch (err) {
  const detail = [err.message, err.stdout, err.stderr].filter(Boolean).join(' | ').trim();
  log(`ERROR: ${detail.slice(0, 1000)}`);
  process.exitCode = 1;
} finally {
  try {
    if (fs.existsSync(LOCK_PATH)) fs.unlinkSync(LOCK_PATH);
  } catch {}
}
