'use strict';

/** Minimal GitHub REST client on top of Node's built-in fetch (no dependencies). */

const API = process.env.GITHUB_API_URL || 'https://api.github.com';

async function api(route, { method = 'GET', body } = {}) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('Missing required environment variable GITHUB_TOKEN.');
  const res = await fetch(`${API}${route}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'community-xmas-tree-bot',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = new Error(`GitHub API returned ${res.status} for ${method} ${route}`);
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

module.exports = { api };
