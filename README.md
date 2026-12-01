# 🎄 Community Christmas Tree 2026

**A Christmas tree decorated by developers from all over the world, one Pull Request at a time.**

### 👉 See the tree live: **[jccamel.github.io/community-xmas-tree](https://jccamel.github.io/community-xmas-tree/)**

Every ornament is a small JSON file added by someone in the community. Open a PR with yours and, a couple of minutes after it's merged, it's hanging on the tree. Perfect for your first open-source contribution.

<p align="center">
  <a href="https://jccamel.github.io/community-xmas-tree/"><img src="assets/tree-pixel.svg" alt="The Community Christmas Tree 2026 in GitHub style: contribution-graph cells, pixel-art ornaments from every contributor and ASCII snow" width="800"></a>
</p>

<p align="center">On the <a href="https://jccamel.github.io/community-xmas-tree/"><strong>live page</strong></a> you can hover any ornament to see who hung it, search for yours and share a link to it.</p>

## Hang your ornament in 4 steps

1. **[Fork this repository](../../fork).**
2. **Create `ornaments/<your-github-username>.json`:**

   ```json
   {
     "username": "your-github-username",
     "color": "#e63946",
     "emoji": "🎅",
     "shape": "bauble",
     "message": "Happy holidays from the open-source world!"
   }
   ```

3. **Commit** it on a new branch.
4. **Open a Pull Request** to `main`.

| Field | Required | Rules |
| :--- | :---: | :--- |
| `username` | ✅ | Your GitHub username. Must match the filename. |
| `color` | ✅ | 6-digit hex code, e.g. `#2a9d8f`. |
| `emoji` | | A single emoji. Defaults to 🎄. |
| `shape` | | `bauble`, `star`, `gift` or `snowflake`. Defaults to `bauble`. |
| `message` | | Up to 80 characters of plain text, no links. |

### What happens next

- ✅ **Automatic check.** A bot checks that you only added your own ornament and that it follows the rules above. If something needs fixing, it tells you what in a comment.
- 🤖 **Automatic merge.** If everything is fine and your GitHub account is at least 30 days old, the PR is merged on its own. Newer accounts are welcome too: a maintainer merges them by hand.
- 🎄 **On the tree.** A minute or two later the tree, this README and the [live page](https://jccamel.github.io/community-xmas-tree/) are updated with your ornament.

Want to change it later? Open another PR editing your file. Need colour ideas or help with Git? See **[CONTRIBUTING.md](CONTRIBUTING.md)**.

> Please don't edit the files in `assets/` or this README by hand: they are regenerated automatically.

## Who's on the tree

<!-- ORNAMENTS_START -->

**6 ornaments** hanging on the tree so far:

- 🙃 [@hi-anton](https://github.com/hi-anton) — Merry Christmas and a happy new year with a \(hopefully\) full contribution chart\!
- 🐫 [@jccamel](https://github.com/jccamel) — Merry Christmas from the maintainer\! Hang yours too\.
- 🐑 [@jherna](https://github.com/jherna) — Per Nadal cada ovella al seu corral
- 🐙 [@octocat](https://github.com/octocat) — Happy Holidays and zero production deploys\!
- 🚀 [@RajGahoi](https://github.com/RajGahoi) — Happy holidays from Raj Gahoi\!
- 🦆 [@riquezamental](https://github.com/riquezamental) — Debugging the tree\. Do not touch production until January\.

<!-- ORNAMENTS_END -->

## Classic tree

The same ornaments, hung on a hand-painted tree:

<p align="center">
  <img src="assets/tree.svg" alt="The classic Community Christmas Tree 2026, decorated with ornaments from every contributor" width="800">
</p>

## How it works

- Every contributor owns one file in [`ornaments/`](ornaments), so simultaneous PRs never conflict.
- On every PR, [`scripts/check-pr.js`](scripts/check-pr.js) runs from the base branch and checks that you only touched your own ornament and that it follows the schema. It never runs code from the PR. Ornament-only PRs from established accounts are then merged automatically by [`scripts/auto-merge.js`](scripts/auto-merge.js).
- [`scripts/generate-tree.js`](scripts/generate-tree.js) places the ornaments deterministically (golden-angle distribution inside the tree's silhouette), renders two animated SVGs using only CSS (the GitHub-style pixel tree and the classic tree, which share the same garlands), and refreshes the list above.
- [`scripts/build-site.js`](scripts/build-site.js) publishes the pixel tree to [GitHub Pages](https://jccamel.github.io/community-xmas-tree/) with a small page in [`site/`](site) that makes every ornament hoverable, clickable and searchable.
- Everything runs on plain Node.js, with no dependencies to install.

## License

[MIT](LICENSE)
