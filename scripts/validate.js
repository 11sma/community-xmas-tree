#!/usr/bin/env node
'use strict';

/**
 * Validates every ornament in `ornaments/`.
 *
 * Usage:
 *   node scripts/validate.js          # validate all ornament files
 *   node scripts/validate.js --pr     # also check the PR's changed files (used in CI)
 *
 * PR mode reads these environment variables:
 *   PR_AUTHOR           GitHub login of the PR author
 *   AUTHOR_ASSOCIATION  OWNER | MEMBER | COLLABORATOR | CONTRIBUTOR | ...
 *   DIFF_BASE           git ref to diff against (default: HEAD^1, the base side of the PR merge commit)
 *   TREE_ROOT           repository root (default: parent of this script's directory)
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = process.env.TREE_ROOT ? path.resolve(process.env.TREE_ROOT) : path.resolve(__dirname, '..');
const ORNAMENTS_DIR = path.join(ROOT, 'ornaments');

const SHAPES = ['bauble', 'star', 'gift', 'snowflake'];
const ALLOWED_FIELDS = ['username', 'color', 'emoji', 'shape', 'message'];
const DEFAULTS = { emoji: '🎄', shape: 'bauble', message: '' };
const USERNAME_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const MAX_MESSAGE_LENGTH = 80;
const MAX_FILE_BYTES = 2048;
const MAINTAINER_ROLES = ['OWNER', 'MEMBER', 'COLLABORATOR'];
// Control characters and bidi overrides have no place in a one-line message.
const FORBIDDEN_TEXT_RE = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u;

const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
const graphemes = (str) => Array.from(segmenter.segment(str), (s) => s.segment);

function isSingleEmoji(str) {
  const parts = graphemes(str);
  return parts.length === 1 && /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(parts[0]);
}

/** Validates one parsed ornament against its filename. Returns { errors, ornament }. */
function validateOrnament(data, fileName) {
  const errors = [];
  const stem = fileName.replace(/\.json$/, '');

  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return { errors: ['The file must contain a single JSON object.'], ornament: null };
  }

  for (const key of Object.keys(data)) {
    if (!ALLOWED_FIELDS.includes(key)) {
      errors.push(`Unknown field "${key}". Allowed fields: ${ALLOWED_FIELDS.join(', ')}.`);
    }
  }

  const { username, color, emoji, shape, message } = data;

  if (typeof username !== 'string' || !USERNAME_RE.test(username)) {
    errors.push('"username" is required and must be a valid GitHub username.');
  } else if (username.toLowerCase() !== stem.toLowerCase()) {
    errors.push(`"username" ("${username}") must match the filename ("${fileName}").`);
  }

  if (typeof color !== 'string' || !COLOR_RE.test(color)) {
    errors.push('"color" is required and must be a 6-digit hex code like "#e63946".');
  }

  if (emoji !== undefined && (typeof emoji !== 'string' || !isSingleEmoji(emoji))) {
    errors.push('"emoji" must be exactly one emoji character.');
  }

  if (shape !== undefined && !SHAPES.includes(shape)) {
    errors.push(`"shape" must be one of: ${SHAPES.join(', ')}.`);
  }

  if (message !== undefined) {
    if (typeof message !== 'string') {
      errors.push('"message" must be a string.');
    } else {
      const length = graphemes(message).length;
      if (length > MAX_MESSAGE_LENGTH) {
        errors.push(`"message" is ${length} characters long; the maximum is ${MAX_MESSAGE_LENGTH}.`);
      }
      if (FORBIDDEN_TEXT_RE.test(message)) {
        errors.push('"message" must be a single line of plain text (no control characters).');
      }
    }
  }

  if (errors.length) return { errors, ornament: null };

  return {
    errors,
    ornament: {
      username,
      color: color.toLowerCase(),
      emoji: emoji ?? DEFAULTS.emoji,
      shape: shape ?? DEFAULTS.shape,
      message: (message ?? DEFAULTS.message).trim(),
    },
  };
}

/** Reads and validates one file from disk. */
function validateOrnamentFile(filePath) {
  const fileName = path.basename(filePath);
  if (!/^[^/]+\.json$/.test(fileName)) {
    return { errors: ['Ornament files must use the ".json" extension.'], ornament: null };
  }
  const size = fs.statSync(filePath).size;
  if (size > MAX_FILE_BYTES) {
    return { errors: [`File is ${size} bytes; the maximum is ${MAX_FILE_BYTES}.`], ornament: null };
  }
  let data;
  try {
    data = JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    return { errors: [`Invalid JSON: ${err.message}`], ornament: null };
  }
  return validateOrnament(data, fileName);
}

/**
 * Loads every ornament. Returns { ornaments, problems } where problems is a
 * list of { file, errors }.
 */
function loadOrnaments(dir = ORNAMENTS_DIR) {
  const ornaments = [];
  const problems = [];
  const seen = new Map();

  const entries = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : [];
  for (const entry of entries) {
    if (entry.name === '.gitkeep') continue;
    const rel = path.posix.join('ornaments', entry.name);
    if (!entry.isFile()) {
      problems.push({ file: rel, errors: ['Only plain files are allowed in ornaments/.'] });
      continue;
    }
    const { errors, ornament } = validateOrnamentFile(path.join(dir, entry.name));
    if (errors.length) {
      problems.push({ file: rel, errors });
      continue;
    }
    const key = ornament.username.toLowerCase();
    if (seen.has(key)) {
      problems.push({ file: rel, errors: [`Duplicate ornament for "${ornament.username}" (also in ${seen.get(key)}).`] });
      continue;
    }
    seen.set(key, rel);
    ornaments.push(ornament);
  }

  ornaments.sort((a, b) => {
    const x = a.username.toLowerCase();
    const y = b.username.toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
  });
  return { ornaments, problems };
}

/** Checks which files a PR touches. Returns a list of { file, errors }. */
function checkPullRequestScope({ changes, author, association }) {
  const problems = [];
  const isMaintainer = MAINTAINER_ROLES.includes(String(association).toUpperCase());

  for (const { status, file } of changes) {
    const match = /^ornaments\/([^/]+)\.json$/.exec(file);
    if (!match) {
      if (!isMaintainer) {
        problems.push({ file, errors: ['Contributors may only add or edit files inside ornaments/. Please revert this change.'] });
      }
      continue;
    }
    if (!isMaintainer && author && match[1].toLowerCase() !== author.toLowerCase()) {
      const verb = status === 'D' ? 'delete' : 'add or edit';
      problems.push({ file, errors: [`You can only ${verb} your own ornament: ornaments/${author}.json.`] });
    }
  }
  return problems;
}

function getChangedFiles(base) {
  const out = execFileSync('git', ['diff', '--name-status', '--no-renames', base, 'HEAD'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return out
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [status, file] = line.split('\t');
      return { status: status[0], file };
    });
}

function report(problems) {
  const inActions = process.env.GITHUB_ACTIONS === 'true';
  for (const { file, errors } of problems) {
    for (const error of errors) {
      if (inActions) console.log(`::error file=${file}::${error}`);
      else console.error(`✖ ${file}: ${error}`);
    }
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = problems.length
      ? ['## ❌ Ornament validation failed', '', ...problems.flatMap(({ file, errors }) => errors.map((e) => `- \`${file}\`: ${e}`))]
      : ['## ✅ Your ornament looks great!', '', 'All checks passed. A maintainer will merge it soon. 🎄'];
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
  }
}

function main() {
  const prMode = process.argv.includes('--pr');
  const problems = [];

  if (prMode) {
    const changes = getChangedFiles(process.env.DIFF_BASE || 'HEAD^1');
    problems.push(
      ...checkPullRequestScope({
        changes,
        author: process.env.PR_AUTHOR,
        association: process.env.AUTHOR_ASSOCIATION,
      }),
    );
  }

  const { ornaments, problems: fileProblems } = loadOrnaments();
  problems.push(...fileProblems);
  report(problems);

  if (problems.length) {
    console.error(`\n${problems.length} problem(s) found.`);
    process.exit(1);
  }
  console.log(`✔ ${ornaments.length} ornament(s) are valid.`);
}

if (require.main === module) main();

module.exports = {
  SHAPES,
  MAX_MESSAGE_LENGTH,
  validateOrnament,
  validateOrnamentFile,
  loadOrnaments,
  checkPullRequestScope,
  isSingleEmoji,
};
