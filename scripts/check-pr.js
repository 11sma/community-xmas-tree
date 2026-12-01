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
 * to the step outputs `auto_merge_eligible` (true/false) and `auto_merge_reasons` (JSON
 * list of reasons it is not eligible) and to the job summary. scripts/auto-merge.js acts on it.
 *
 * Env: GITHUB_TOKEN, GITHUB_REPOSITORY, PR_NUMBER, PR_AUTHOR, AUTHOR_ASSOCIATION,
 *      BASE_REF (the PR's base branch), HEAD_SHA (the exact commit to check),
 *      MIN_ACCOUNT_AGE_DAYS (optional, default 30).
 */

const fs = require('node:fs');
const path = require('node:path');
const { ORNAMENT_PATH_RE, checkPullRequestScope, validateOrnamentBuffer, report } = require('./validate');
const { api } = require('./github-api');

const ROOT = path.resolve(__dirname, '..');
const MAX_COMPARE_FILES = 300; // the compare endpoint lists at most 300 files
const DEFAULT_MIN_ACCOUNT_AGE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}.`);
  return value;
}

const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

/**
 * Lists the files the PR changes AS OF THE CHECKED COMMIT. The "list PR files" endpoint
 * always describes the PR's current head, which may already be a newer push than HEAD_SHA;
 * a verdict built from it could then be attached to (and auto-merge) a commit that was
 * never inspected. Comparing the base branch with the exact SHA ties the file list, the
 * contents and the merge to the same commit. Fork commits are reachable from the base
 * repository, so this works for every PR.
 */
async function listChangedFiles(repo, baseRef, headSha) {
  const cmp = await api(`/repos/${repo}/compare/${encodeURIComponent(baseRef)}...${headSha}`);
  const files = cmp && cmp.files;
  if (!Array.isArray(files)) throw new Error('Could not list the files changed by this pull request.');
  // The compare endpoint returns at most MAX_COMPARE_FILES files; fail closed at the limit.
  if (files.length >= MAX_COMPARE_FILES) throw new Error('This pull request changes too many files to check.');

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

async function fetchOrnament(repo, sha, file) {
  const entry = await api(`/repos/${repo}/contents/${encodePath(file)}?ref=${sha}`);
  // A symlink to another file in the repo comes back as that file, under the target's path.
  if (Array.isArray(entry) || entry.type !== 'file' || entry.path !== file) {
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
  const baseRef = requireEnv('BASE_REF');
  const headSha = requireEnv('HEAD_SHA');
  if (!/^[0-9a-f]{40}$/.test(headSha)) throw new Error('Unexpected HEAD_SHA.');
  if (!/^\d+$/.test(number)) throw new Error('Unexpected PR_NUMBER.');

  const changes = await listChangedFiles(repo, baseRef, headSha);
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

    const { errors } = await fetchOrnament(repo, headSha, file);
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

  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `auto_merge_eligible=${eligible}\nauto_merge_reasons=${JSON.stringify(blockers)}\n`);
  }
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
