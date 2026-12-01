# 🎄 Community Christmas Tree

**Hang your own ornament on a tree shared by developers all over the world — just by opening a Pull Request.**

Perfect for your first open-source contribution: fork, add one small JSON file, open a PR. Once it's merged, a GitHub Action redraws the tree with your ornament on it.

<p align="center">
  <img src="assets/tree-pixel.svg" alt="The community Christmas tree in GitHub style: contribution-graph cells, pixel-art ornaments from every contributor and ASCII snow" width="800">
</p>

<p align="center"><strong><a href="https://jccamel.github.io/community-xmas-tree/">✨ Explore the interactive tree</a></strong>: hover an ornament to see who hung it, or search for yours.</p>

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
4. **Open a Pull Request.** Automated checks will tell you if anything needs fixing.

| Field | Required | Rules |
| :--- | :---: | :--- |
| `username` | ✅ | Your GitHub username. Must match the filename. |
| `color` | ✅ | 6-digit hex code, e.g. `#2a9d8f`. |
| `emoji` | | A single emoji. Defaults to 🎄. |
| `shape` | | `bauble`, `star`, `gift` or `snowflake`. Defaults to `bauble`. |
| `message` | | Up to 80 characters of plain text, no links. |

Need colour ideas or help with Git? See **[CONTRIBUTING.md](CONTRIBUTING.md)**.

> Please don't edit the files in `assets/` or this README by hand — they are regenerated automatically.

## Who's on the tree

<!-- ORNAMENTS_START -->

**3 ornaments** hanging on the tree so far:

- 🐫 [@jccamel](https://github.com/jccamel) — Merry Christmas from the maintainer\! Hang yours too\.
- 🐙 [@octocat](https://github.com/octocat) — Happy Holidays and zero production deploys\!
- 🦆 [@riquezamental](https://github.com/riquezamental) — Debugging the tree\. Do not touch production until January\.

<!-- ORNAMENTS_END -->

## Classic tree

The same ornaments, hung on a hand-painted tree:

<p align="center">
  <img src="assets/tree.svg" alt="The classic community Christmas tree, decorated with ornaments from every contributor" width="800">
</p>

## How it works

- Every contributor owns one file in [`ornaments/`](ornaments), so simultaneous PRs never conflict.
- On every PR, [`scripts/check-pr.js`](scripts/check-pr.js) runs from the base branch and checks that you only touched your own ornament and that it follows the schema. It never runs code from the PR. Ornament-only PRs from established accounts are then merged automatically by [`scripts/auto-merge.js`](scripts/auto-merge.js).
- [`scripts/generate-tree.js`](scripts/generate-tree.js) places the ornaments deterministically (golden-angle distribution inside the tree's silhouette), renders two animated SVGs using only CSS (the GitHub-style pixel tree and the classic tree, which share the same garlands), and refreshes the list above.
- [`scripts/build-site.js`](scripts/build-site.js) publishes the pixel tree to [GitHub Pages](https://jccamel.github.io/community-xmas-tree/) with a small page in [`site/`](site) that makes every ornament hoverable, clickable and searchable.
- Everything runs on plain Node.js — no dependencies to install.

## License

[MIT](LICENSE)
