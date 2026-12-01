#!/usr/bin/env node
'use strict';

/**
 * Validates every ornament in `ornaments/`.
 *
 * Usage: node scripts/validate.js
 *
 * Env: TREE_ROOT  repository root (default: parent of this script's directory)
 *
 * The PR ownership/scope rules live in checkPullRequestScope() and are enforced
 * by scripts/check-pr.js, which runs from the trusted base branch.
 */

const fs = require('node:fs');
const path = require('node:path');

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
const ORNAMENT_PATH_RE = /^ornaments\/([^/]+)\.json$/;
// Control characters, line/paragraph separators and bidi controls have no place in a one-line message.
const FORBIDDEN_TEXT_RE = /[\p{Cc}\p{Zl}\p{Zp}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/u;
// Invisible format characters (zero-width space, word joiner, BOM...) are rejected, except the
// joiners real text and emoji need (ZWNJ U+200C, ZWJ U+200D) and the tag characters of
// subdivision flags. Tags anywhere else could hide a whole invisible sentence ("ASCII smuggling").
const INVISIBLE_RE = /(?![\u200C\u200D\u{E0020}-\u{E007F}])\p{Cf}/u;
const TAG_RE = /[\u{E0000}-\u{E007F}]/u;
const TAG_FLAG_RE = /^\u{1F3F4}[\u{E0030}-\u{E0039}\u{E0061}-\u{E007A}]{2,6}\u{E007F}$/u;
/** True when every tag character belongs to a well-formed subdivision flag such as 🏴󠁧󠁢󠁳󠁣󠁴󠁿. */
const tagsOnlyInFlags = (str) => graphemes(str).every((g) => !TAG_RE.test(g) || TAG_FLAG_RE.test(g));
// Keep the public README free of link spam.
const LINK_RE = /:\/\/|\bwww\./i;
const MAX_MESSAGE_CODE_UNITS = 200;
const MAX_MARKS_PER_CHARACTER = 6; // enough for real scripts, blocks stacked "Zalgo" text
const MAX_EMOJI_CODE_UNITS = 32; // the longest standard emoji sequences are well under this
const KEYCAP_RE = /^[0-9#*]\uFE0F?\u20E3$/u;

const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
const graphemes = (str) => Array.from(segmenter.segment(str), (s) => s.segment);

function isSingleEmoji(str) {
  if (str.length > MAX_EMOJI_CODE_UNITS) return false;
  const parts = graphemes(str);
  if (parts.length !== 1) return false;
  const [g] = parts;
  if (KEYCAP_RE.test(g)) return true;
  if (!tagsOnlyInFlags(g)) return false;
  // Apart from keycaps, a real emoji never contains ASCII (blocks things like "[" + U+20E3).
  return !/[\x00-\x7F]/.test(g) && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g);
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
      const shown = JSON.stringify(key.length > 40 ? `${key.slice(0, 40)}…` : key);
      errors.push(`Unknown field ${shown}. Allowed fields: ${ALLOWED_FIELDS.join(', ')}.`);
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
      const tooManyMarks = graphemes(message).some((g) => (g.match(/\p{M}/gu) || []).length > MAX_MARKS_PER_CHARACTER);
      if (message.length > MAX_MESSAGE_CODE_UNITS || tooManyMarks) {
        errors.push('"message" uses too many combining characters.');
      }
      if (FORBIDDEN_TEXT_RE.test(message) || INVISIBLE_RE.test(message) || !tagsOnlyInFlags(message)) {
        errors.push('"message" must be a single line of plain text (no control or invisible characters).');
      }
      if (LINK_RE.test(message)) {
        errors.push('"message" must not contain links.');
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

/** Validates the raw bytes of an ornament file (from disk or from the GitHub API). */
function validateOrnamentBuffer(buffer, fileName) {
  if (!fileName.endsWith('.json')) {
    return { errors: ['Ornament files must use the ".json" extension.'], ornament: null };
  }
  if (buffer.length > MAX_FILE_BYTES) {
    return { errors: [`File is ${buffer.length} bytes; the maximum is ${MAX_FILE_BYTES}.`], ornament: null };
  }
  let data;
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, ''));
  } catch (err) {
    // Don't echo the parser message: it can quote attacker-controlled input.
    return { errors: [err instanceof SyntaxError ? 'Invalid JSON syntax.' : 'File is not valid UTF-8.'], ornament: null };
  }
  return validateOrnament(data, fileName);
}

/** Reads and validates one file from disk. */
function validateOrnamentFile(filePath) {
  const size = fs.statSync(filePath).size;
  if (size > MAX_FILE_BYTES) {
    return { errors: [`File is ${size} bytes; the maximum is ${MAX_FILE_BYTES}.`], ornament: null };
  }
  return validateOrnamentBuffer(fs.readFileSync(filePath), path.basename(filePath));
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
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)); // stable duplicate reports
  for (const entry of entries) {
    // Skip hidden files (.gitkeep, macOS .DS_Store...). The PR scope check still rejects committed ones.
    if (entry.name.startsWith('.')) continue;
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
  if (!isMaintainer && !author) {
    return [{ file: '(pull request)', errors: ['Could not determine the PR author.'] }];
  }

  for (const { status, file } of changes) {
    const match = ORNAMENT_PATH_RE.exec(file);
    if (!match) {
      if (!isMaintainer) {
        problems.push({ file, errors: ['Contributors may only add or edit files inside ornaments/. Please revert this change.'] });
      }
      continue;
    }
    if (!isMaintainer && match[1].toLowerCase() !== author.toLowerCase()) {
      const verb = status === 'D' ? 'delete' : 'add or edit';
      problems.push({ file, errors: [`You can only ${verb} your own ornament: ornaments/${author}.json.`] });
    }
  }
  return problems;
}

// Workflow commands are line-based: user-controlled text must not be able to start a new command.
const escapeCommandData = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escapeCommandProperty = (s) => escapeCommandData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
const escapeSummary = (s) => String(s).replace(/[\r\n]+/g, ' ').replace(/[`<>]/g, (c) => `&#${c.charCodeAt(0)};`);

function report(problems) {
  const inActions = process.env.GITHUB_ACTIONS === 'true';
  for (const { file, errors } of problems) {
    for (const error of errors) {
      if (inActions) console.log(`::error file=${escapeCommandProperty(file)}::${escapeCommandData(error)}`);
      else console.error(`✖ ${file}: ${error}`);
    }
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = problems.length
      ? ['## ❌ Ornament validation failed', '', ...problems.flatMap(({ file, errors }) => errors.map((e) => `- ${escapeSummary(file)}: ${escapeSummary(e)}`))]
      : ['## ✅ Your ornament looks great!', '', 'All checks passed. A maintainer will merge it soon. 🎄'];
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
  }
}

function main() {
  const { ornaments, problems } = loadOrnaments();
  report(problems);

  if (problems.length) {
    console.error(`\n${problems.length} problem(s) found.`);
    process.exit(1);
  }
  console.log(`✔ ${ornaments.length} ornament(s) are valid.`);
}

if (require.main === module) main();

module.exports = {
  ORNAMENT_PATH_RE,
  validateOrnament,
  validateOrnamentBuffer,
  validateOrnamentFile,
  loadOrnaments,
  checkPullRequestScope,
  isSingleEmoji,
  escapeCommandData,
  escapeCommandProperty,
  report,
};
