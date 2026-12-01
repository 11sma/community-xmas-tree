#!/usr/bin/env node
'use strict';

/**
 * Phase 3 — auto-merge. Run by the "Auto-merge" job of .github/workflows/check-pr.yml
 * right after "Ornament rules", on `pull_request_target`, so this file always comes from
 * the BASE branch and no code from the pull request is ever executed.
 *
 * It merges a PR only when the trusted check passed AND check-pr.js marked it eligible
 * (one own-ornament change from an account at least 30 days old) AND the daily cap has
 * room. The merge is pinned to the SHA that was checked, and it uses the workflow's own
 * GITHUB_TOKEN, which does NOT bypass the "Protect main" ruleset, so GitHub enforces the
 * required check a second time. Merges made with GITHUB_TOKEN don't trigger workflows,
 * so it then dispatches "Update tree" explicitly (workflow_dispatch is the exception).
 *
 * Either way it keeps one status comment on the PR up to date.
 *
 * Env: GITHUB_TOKEN, GITHUB_REPOSITORY, PR_NUMBER, PR_AUTHOR, HEAD_SHA,
 *      CHECK_RESULT (needs.check.result), ELIGIBLE ("true"/"false"), REASONS (JSON list),
 *      AUTO_MERGE ("off" disables merging), MAX_AUTO_MERGES_PER_DAY (default 30),
 *      SITE_URL (optional; default https://<owner>.github.io/<name>/).
 */

const { api } = require('./github-api');
const { pagesUrl } = require('./build-site');

const MARKER = '<!-- community-xmas-tree-bot -->';
const BOT_LOGIN = 'github-actions[bot]';
const MERGED_LABEL = 'auto-merged';
const DEFAULT_DAILY_CAP = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Pure decision: what to do with this PR. Returns { action: 'merge' | 'comment' | 'none', message }. */
function decide({ enabled, checkResult, eligible, reasons, draft, mergedLastDay, cap }) {
  if (draft) return { action: 'none' };

  if (checkResult !== 'success') {
    return {
      action: 'comment',
      message:
        '❌ **Your ornament needs a fix.** Open the details of the **Ornament rules** check below to see what to change, then push a new commit to this branch: the check runs again automatically.',
    };
  }
  if (!enabled) {
    return { action: 'comment', message: '✅ **Your ornament passes every check!** Auto-merge is paused right now, so a maintainer will merge it soon. 🎄' };
  }
  if (!eligible) {
    const list = (reasons.length ? reasons : ['it could not be checked automatically']).map((r) => `- ${r}`).join('\n');
    return {
      action: 'comment',
      message: `✅ **Your ornament passes every check!** A maintainer will review and merge it soon, because it can't be merged automatically:\n\n${list}`,
    };
  }
  if (mergedLastDay >= cap) {
    return {
      action: 'comment',
      message: `✅ **Your ornament passes every check!** Today's automatic merges are used up (${cap} per day), so a maintainer will merge it soon. 🎄`,
    };
  }
  return { action: 'merge' };
}

/** The "Merged!" comment, with a link straight to the author's ornament so it's easy to share. */
function mergedMessage(author, siteUrl) {
  const link = `${siteUrl}?u=${encodeURIComponent(author)}`;
  return [
    `🎄 **Merged!** Thanks @${author}, your ornament is on its way to the tree. It will appear in a minute or two once the tree is redrawn.`,
    '',
    `🔗 **Your ornament:** ${link}`,
    '',
    'Share it with your friends and invite them to hang one too! ✨',
  ].join('\n');
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}.`);
  return value;
}

function parseReasons(raw) {
  try {
    const list = JSON.parse(raw || '[]');
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
}

/** How many PRs this bot merged in the last 24 hours (they carry the auto-merged label). */
async function countRecentAutoMerges(repo, now = Date.now()) {
  const prs = await api(`/repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100`);
  return prs.filter(
    (pr) => pr.merged_at && now - Date.parse(pr.merged_at) < DAY_MS && pr.labels.some((l) => l.name === MERGED_LABEL),
  ).length;
}

/** Creates or updates this bot's single status comment on the PR. */
async function upsertComment(repo, number, message) {
  const body = `${MARKER}\n${message}`;
  let mine;
  for (let page = 1; page <= 10 && !mine; page++) {
    const comments = await api(`/repos/${repo}/issues/${number}/comments?per_page=100&page=${page}`);
    mine = comments.find((c) => c.user && c.user.login === BOT_LOGIN && String(c.body).includes(MARKER));
    if (comments.length < 100) break;
  }
  if (mine) {
    if (mine.body !== body) await api(`/repos/${repo}/issues/comments/${mine.id}`, { method: 'PATCH', body: { body } });
  } else {
    await api(`/repos/${repo}/issues/${number}/comments`, { method: 'POST', body: { body } });
  }
}

async function run(env = process.env, now = Date.now()) {
  const repo = requireEnv('GITHUB_REPOSITORY');
  const number = requireEnv('PR_NUMBER');
  const author = requireEnv('PR_AUTHOR');
  const headSha = requireEnv('HEAD_SHA');
  if (!/^\d+$/.test(number) || !/^[0-9a-f]{40}$/.test(headSha)) throw new Error('Unexpected PR_NUMBER or HEAD_SHA.');

  // If the PR moved on since it was checked, a newer run is responsible for it.
  const pr = await api(`/repos/${repo}/pulls/${number}`);
  if (pr.state !== 'open' || pr.head.sha !== headSha) {
    console.log('PR is closed or has newer commits; nothing to do in this run.');
    return { action: 'none' };
  }

  const cap = Number(env.MAX_AUTO_MERGES_PER_DAY) > 0 ? Number(env.MAX_AUTO_MERGES_PER_DAY) : DEFAULT_DAILY_CAP;
  const eligible = env.ELIGIBLE === 'true';
  const decision = decide({
    enabled: String(env.AUTO_MERGE).toLowerCase() !== 'off',
    checkResult: env.CHECK_RESULT,
    eligible,
    reasons: parseReasons(env.REASONS),
    draft: pr.draft,
    // Only spend an API call on the cap when we would otherwise merge.
    mergedLastDay: eligible && env.CHECK_RESULT === 'success' ? await countRecentAutoMerges(repo, now) : 0,
    cap,
  });

  if (decision.action === 'comment') await upsertComment(repo, number, decision.message);
  if (decision.action !== 'merge') {
    console.log(`Not merging: ${decision.action === 'none' ? 'draft PR' : 'see the PR comment'}.`);
    return decision;
  }

  await api(`/repos/${repo}/issues/${number}/labels`, { method: 'POST', body: { labels: [MERGED_LABEL] } });
  try {
    await api(`/repos/${repo}/pulls/${number}/merge`, {
      method: 'PUT',
      body: { sha: headSha, merge_method: 'squash', commit_title: `Add @${author}'s ornament (#${number})` },
    });
  } catch (err) {
    // 405: not mergeable (conflict or a rule not satisfied); 409: the head moved.
    await api(`/repos/${repo}/issues/${number}/labels/${MERGED_LABEL}`, { method: 'DELETE' }).catch(() => {});
    await upsertComment(
      repo,
      number,
      '✅ **Your ornament passes every check**, but GitHub did not allow an automatic merge right now. A maintainer will take a look soon. 🎄',
    );
    console.log(`::warning::Automatic merge refused (${err.status || err.message}).`);
    return { action: 'refused' };
  }

  // The merge already happened: a failed dispatch must not skip the comment. The next push
  // to ornaments/ or a manual "Update tree" run will redraw the tree anyway.
  try {
    await api(`/repos/${repo}/actions/workflows/update-tree.yml/dispatches`, { method: 'POST', body: { ref: 'main' } });
  } catch (err) {
    console.log(`::warning::Merged, but could not dispatch "Update tree" (${err.status || err.message}). Run it by hand.`);
  }
  await upsertComment(
    repo,
    number,
    mergedMessage(author, env.SITE_URL || pagesUrl(repo)),
  );
  console.log(`✔ Merged #${number} and dispatched "Update tree".`);
  return { action: 'merge' };
}

if (require.main === module) {
  run().catch((err) => {
    console.log(`::error::${String(err.message).replace(/[\r\n%]/g, ' ')}`);
    process.exit(1);
  });
}

module.exports = { decide, run, mergedMessage, MARKER };
