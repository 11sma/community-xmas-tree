#!/usr/bin/env node
'use strict';

/**
 * Trusted pull-request check, run by .github/workflows/check-pr.yml on `pull_request_target`.
 *
 * This file is always executed from the BASE branch. It never checks out or runs code
 * from the pull request: it reads the PR's file list and the raw ornament JSON through
 * the GitHub API and treats them purely as data. That is what makes it safe to require
 * as a status check (and, later, to drive auto-merge) — a PR cannot change the rules
 * it is checked against, unlike workflows triggered by `pull_request`.
 *
 * It also decides whether the PR would be safe to merge automatically (Phase 3). That
 * never fails the check — brand-new accounts are welcome, they just get a human review —
 * but limits how fast mass-created accounts could flood the tree. The verdict is written
 * to the step output `auto_merge_eligible` (true/false) and to the job summary.
 *
 * Env: GITHUB_TOKEN, GITHUB_REPOSITORY, PR_NUMBER, PR_AUTHOR, AUTHOR_ASSOCIATION,
 *      HEAD_REPO (owner/name of the PR's head repo), HEAD_SHA,
 *      MIN_ACCOUNT_AGE_DAYS (optional, default 30).
 */

const fs = require('node:fs');
const path = require('node:path');
const { ORNAMENT_PATH_RE, checkPullRequestScope, validateOrnamentBuffer, report } = require('./validate');

const ROOT = path.resolve(__dirname, '..');
const API = process.env.GITHUB_API_URL || 'https://api.github.com';
const MAX_API_FILES = 3000; // the "list PR files" endpoint stops at 3000 entries
const DEFAULT_MIN_ACCOUNT_AGE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}.`);
  return value;
}

async function api(route) {
  const res = await fetch(`${API}${route}`, {
    headers: {
      authorization: `Bearer ${requireEnv('GITHUB_TOKEN')}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'community-christmas-tree-check',
    },
  });
  if (!res.ok) throw new Error(`GitHub API returned ${res.status} for ${route}`);
  return res.json();
}

const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

async function listPullRequestFiles(repo, number) {
  const files = [];
  for (let page = 1; ; page++) {
    const batch = await api(`/repos/${repo}/pulls/${number}/files?per_page=100&page=${page}`);
    files.push(...batch);
    if (batch.length < 100) break;
  }
  if (files.length >= MAX_API_FILES) throw new Error('This pull request changes too many files to check.');

  // Normalise to git-style statuses. A rename is a delete of the old path plus an add of the new one.
  const changes = [];
  for (const f of files) {
    if (f.status === 'removed') changes.push({ status: 'D', file: f.filename });
    else if (f.status === 'added' || f.status === 'copied') changes.push({ status: 'A', file: f.filename });
    else if (f.status === 'renamed') {
      changes.push({ status: 'D', file: f.previous_filename });
      changes.push({ status: 'A', file: f.filename });
    } else changes.push({ status: 'M', file: f.filename });
  }
  return changes;
}

async function fetchOrnament(headRepo, sha, file) {
  const entry = await api(`/repos/${headRepo}/contents/${encodePath(file)}?ref=${sha}`);
  if (Array.isArray(entry) || entry.type !== 'file') {
    return { errors: ['Ornaments must be regular files (no symlinks, folders or submodules).'] };
  }
  if (entry.encoding !== 'base64' || typeof entry.content !== 'string') {
    return { errors: ['File is too large.'] };
  }
  return validateOrnamentBuffer(Buffer.from(entry.content, 'base64'), path.posix.basename(file));
}

/**
 * Pure decision: may this PR be merged without a human? Returns a list of reasons it
 * may not (empty = eligible).
 */
function autoMergeBlockers({ problems, changes, author, user, now = Date.now(), minAgeDays = DEFAULT_MIN_ACCOUNT_AGE_DAYS }) {
  const reasons = [];
  if (problems.length) reasons.push('the PR does not pass the ornament rules');

  const own = `ornaments/${String(author).toLowerCase()}.json`;
  const onlyOwnOrnament =
    changes.length === 1 && changes[0].status !== 'D' && changes[0].file.toLowerCase() === own;
  if (!onlyOwnOrnament) reasons.push('it must add or edit exactly one file: the author\'s own ornament');

  if (!user || user.type !== 'User') {
    reasons.push('the author is not a regular user account');
  } else {
    const ageDays = (now - Date.parse(user.created_at)) / DAY_MS;
    if (!(ageDays >= minAgeDays)) {
      reasons.push(`the author's account is younger than ${minAgeDays} days`);
    }
  }
  return reasons;
}

async function runChecks() {
  const repo = requireEnv('GITHUB_REPOSITORY');
  const number = requireEnv('PR_NUMBER');
  const headRepo = requireEnv('HEAD_REPO');
  const headSha = requireEnv('HEAD_SHA');
  if (!/^[0-9a-f]{40}$/.test(headSha)) throw new Error('Unexpected HEAD_SHA.');

  const changes = await listPullRequestFiles(repo, number);
  const problems = checkPullRequestScope({
    changes,
    author: process.env.PR_AUTHOR,
    association: process.env.AUTHOR_ASSOCIATION,
  });

  // Filenames already on the base branch, minus the ones this PR removes or edits.
  const touched = new Set(changes.map((c) => c.file));
  const taken = new Map();
  for (const name of fs.readdirSync(path.join(ROOT, 'ornaments'))) {
    const file = `ornaments/${name}`;
    if (name.endsWith('.json') && !touched.has(file)) taken.set(name.slice(0, -5).toLowerCase(), file);
  }

  for (const { status, file } of changes) {
    const match = ORNAMENT_PATH_RE.exec(file);
    if (status === 'D' || !match) continue;

    const key = match[1].toLowerCase();
    if (taken.has(key)) {
      problems.push({ file, errors: [`An ornament for "${match[1]}" already exists (${taken.get(key)}).`] });
      continue;
    }
    taken.set(key, file);

    const { errors } = await fetchOrnament(headRepo, headSha, file);
    if (errors.length) problems.push({ file, errors });
  }

  return { problems, changes };
}

/** Returns the list of problems for the PR described by the environment. */
async function checkPullRequest() {
  return (await runChecks()).problems;
}

async function main() {
  const { problems, changes } = await runChecks();
  report(problems);

  const author = requireEnv('PR_AUTHOR');
  const user = await api(`/users/${encodeURIComponent(author)}`).catch(() => null);
  const minAgeDays = Number(process.env.MIN_ACCOUNT_AGE_DAYS || DEFAULT_MIN_ACCOUNT_AGE_DAYS);
  const blockers = autoMergeBlockers({ problems, changes, author, user, minAgeDays });
  const eligible = blockers.length === 0;

  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `auto_merge_eligible=${eligible}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = eligible
      ? ['', '**Auto-merge:** eligible.']
      : ['', '**Auto-merge:** needs a maintainer review because:', ...blockers.map((r) => `- ${r}`)];
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
  }
  console.log(`Auto-merge eligible: ${eligible}${eligible ? '' : ` (${blockers.join('; ')})`}`);

  if (problems.length) process.exit(1);
  console.log(`✔ Pull request #${process.env.PR_NUMBER} passes the ornament rules.`);
}

if (require.main === module) {
  main().catch((err) => {
    console.log(`::error::${String(err.message).replace(/[\r\n%]/g, ' ')}`);
    process.exit(1);
  });
}

module.exports = { checkPullRequest, autoMergeBlockers };
