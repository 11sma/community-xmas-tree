# Contributing to the Community Christmas Tree 🎄

Thanks for stopping by! Adding your ornament takes about five minutes, and it's a great way to practise the open-source workflow.

## The 4 steps

### 1. Fork

Click **Fork** at the top right of this repository. You get your own copy under your account.

### 2. Add your ornament

You can do this entirely in the browser: in your fork, open the `ornaments/` folder, click **Add file → Create new file**, and name it after your GitHub username, e.g. `ornaments/octocat.json`.

```json
{
  "username": "octocat",
  "color": "#e63946",
  "emoji": "🐙",
  "shape": "bauble",
  "message": "Happy Holidays and zero production deploys!"
}
```

Prefer the command line?

```bash
git clone https://github.com/<your-username>/<your-fork>.git
cd <your-fork>
git switch -c add-my-ornament
# create ornaments/<your-username>.json
```

### 3. Commit

Commit the new file (in the browser, choose **Create a new branch for this commit**). From the command line:

```bash
git add ornaments/<your-username>.json
git commit -m "Add <your-username>'s ornament"
git push -u origin add-my-ornament
```

### 4. Open a Pull Request

Open a PR against `main` and fill in the short checklist. An automated check validates your file. If it fails, open the **Details** link next to the check to see what to fix, push a new commit, and it will run again.

Once a maintainer merges your PR, the tree is redrawn automatically within a minute or two.

## Rules

- **One ornament per person:** the file must be named `ornaments/<your-github-username>.json` and its `username` must match.
- **Only touch your own file.** Don't edit other people's ornaments, the files in `assets/` or `README.md`.
- **Keep it friendly.** Messages are shown publicly; anything offensive will be removed.

### Schema

| Field | Type | Required | Rules |
| :--- | :--- | :---: | :--- |
| `username` | string | ✅ | Valid GitHub username, same as the filename (case-insensitive). |
| `color` | string | ✅ | 6-digit hex code: `^#[0-9A-Fa-f]{6}$`. |
| `emoji` | string | | Exactly one emoji. Default: `🎄`. |
| `shape` | string | | `"bauble"`, `"star"`, `"gift"` or `"snowflake"`. Default: `"bauble"`. |
| `message` | string | | Max 80 characters, single line, plain text. No links. |

No other fields are allowed.

## Inspiration

### Festive colours

| Colour | Hex | | Colour | Hex |
| :--- | :--- | :-: | :--- | :--- |
| 🔴 Cranberry | `#e63946` | | 🟢 Holly | `#2a9d8f` |
| 🟡 Gold | `#ffd166` | | 🔵 Frost | `#4cc9f0` |
| 🟣 Plum | `#7b2cbf` | | 🟠 Tangerine | `#f4a261` |
| ⚪ Snow | `#f1faee` | | 🩷 Candy | `#f72585` |
| 🟤 Gingerbread | `#bc6c25` | | 🌲 Pine | `#386641` |

### Emojis

Any single emoji works (including skin tones and combined ones like 🧑‍🎄). Some festive picks, inspired by [Emojipedia's Christmas collection](https://emojipedia.org/christmas):

| Theme | Emojis |
| :--- | :--- |
| Characters | 🎅 🤶 🧑‍🎄 👼 🦌 ⛄ ☃️ 🐧 🐻‍❄️ 🦊 |
| Decorations | 🎄 🌲 ⭐ 🌟 ✨ 🔔 🕯️ 🎀 🎁 ⛪ |
| Winter | ❄️ 🌨️ 🛷 🧣 🧤 🧦 |
| Treats | 🍪 🥛 🍬 🍭 🧁 🍫 ☕ 🥂 🍾 |
| Celebration | 🎶 🎉 🎊 |
| Developer spirit | 🐙 🚀 💻 🐛 🤖 🧑‍💻 |

### Shapes

- `bauble`: the classic round ornament
- `star`: a five-pointed star
- `gift`: a wrapped present
- `snowflake`: an icy disc with snowflake spokes

## Testing locally (optional)

You only need [Node.js](https://nodejs.org/) 22 or newer. There's nothing to install.

```bash
node scripts/validate.js        # check every ornament
node scripts/generate-tree.js   # redraw both trees in assets/ and README.md
npm test                        # run the unit tests
```

Open `assets/tree-pixel.svg` (GitHub style) or `assets/tree.svg` (classic) in your browser to preview the trees. Please **don't commit** the regenerated files in `assets/` or `README.md`; the bot does that after merge.

## For maintainers

The PR checks are split on purpose:

- **Check ornament PR** (`check-pr.yml`, `pull_request_target`) is the security gate. It runs from `main`, never executes PR code, and reads the PR's files only as data through the GitHub API. **Make "Ornament rules" a required status check** on `main`.
  It also reports whether the PR is **eligible for auto-merge** (job output `auto_merge_eligible` and the job summary). That needs exactly one changed file (the author's own ornament) from a regular account at least `MIN_ACCOUNT_AGE_DAYS` (30) days old. Newer accounts still pass the check; they just get a human review, which slows down floods of throwaway accounts. Any future auto-merge job must require this output and should also cap merges per day.
- **Preview ornament** (`validate-pr.yml`, `pull_request`) runs the PR's own validator, renderer and tests for quick feedback. A PR can edit this workflow, so never rely on it for security.

Recommended repository settings:

- **Bot token.** GitHub's own Actions bot cannot bypass a ruleset on a personal repository, so `update-tree.yml` pushes the regenerated tree with `TREE_BOT_TOKEN`: a [fine-grained token](https://github.com/settings/personal-access-tokens/new) of a repository admin, limited to this repository, with **Contents: Read and write** only. Save it in *Settings → Secrets and variables → Actions*. Renew it before it expires; when it is missing or expired, "Update tree" fails with a clear error and the tree simply isn't redrawn until it's fixed.
- *Settings → Actions → General → Fork pull request workflows*: require approval for first-time contributors.
- Protect `main` with a ruleset: block deletions and force pushes, require a pull request (0 approvals, code-owner review) and the "Ornament rules" check, and let the *Repository admin* role bypass it (that is what lets the bot token push).
- Require code-owner review: `.github/CODEOWNERS` covers the workflows, scripts and tests, so changes to automation always get a human review.
- Review any change to `.github/workflows/` or `scripts/` with care: those run with write access after merge.
