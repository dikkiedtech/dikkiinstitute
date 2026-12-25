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
const LOCK_PATH = '/tmp/dikki_portal_publish.lock';
const LOG_PATH = '/tmp/dikki_portal_publish.log';

const log = (msg) => {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try {
    fs.appendFileSync(LOG_PATH, line);
  } catch {}
  process.stdout.write(line);
};

// Stale lock cleanup (> 10 minutes)
if (fs.existsSync(LOCK_PATH)) {
  try {
    const stat = fs.statSync(LOCK_PATH);
    if (Date.now() - stat.mtimeMs > 10 * 60 * 1000) {
      fs.unlinkSync(LOCK_PATH);
    } else {
      log('SKIP: Another publish job is already running.');
      process.exit(0);
    }
  } catch {}
}

fs.writeFileSync(LOCK_PATH, String(process.pid));

try {
  const reason = process.argv.slice(2).join(' ').trim() || 'manual-or-post-grading';
  log(`START: Export & publish (${reason})`);

  const childEnv = {
    ...process.env,
    PATH: `/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${process.env.PATH || ''}`,
    GIT_TERMINAL_PROMPT: '0',
  };

  // Step 1: Run exporter
  const exportOut = execFileSync(process.execPath, [EXPORTER], {
    cwd: PORTAL_ROOT,
    encoding: 'utf8',
    timeout: 90000,
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  log(`EXPORT OK: ${exportOut.trim().replace(/\s+/g, ' ')}`);

  // Step 2: Check git changes in report artifacts only
  const statusOut = execFileSync(
    'git',
    ['status', '--porcelain', '--', 'public/reports', 'public/tests/roster-verify.json'],
    { cwd: PORTAL_ROOT, encoding: 'utf8', timeout: 30000, env: childEnv }
  ).trim();

  if (!statusOut) {
    log('DONE: No report changes to publish.');
    process.exit(0);
  }

  // Step 3: Stage, commit & push
  execFileSync('git', ['add', '--', 'public/reports', 'public/tests/roster-verify.json'], {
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

  execFileSync('git', ['push', 'origin', 'main'], {
    cwd: PORTAL_ROOT,
    encoding: 'utf8',
    timeout: 120000,
    env: childEnv,
  });
  log('PUSHED: origin main updated — Vercel auto-deploy triggered!');
} catch (err) {
  const detail = [err.message, err.stdout, err.stderr].filter(Boolean).join(' | ').trim();
  log(`ERROR: ${detail.slice(0, 1000)}`);
  process.exitCode = 1;
} finally {
  try {
    if (fs.existsSync(LOCK_PATH)) fs.unlinkSync(LOCK_PATH);
  } catch {}
}
