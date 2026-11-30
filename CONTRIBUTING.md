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
- **Only touch your own file.** Don't edit other people's ornaments, `assets/tree.svg` or `README.md`.
- **Keep it friendly.** Messages are shown publicly; anything offensive will be removed.

### Schema

| Field | Type | Required | Rules |
| :--- | :--- | :---: | :--- |
| `username` | string | ✅ | Valid GitHub username, same as the filename (case-insensitive). |
| `color` | string | ✅ | 6-digit hex code: `^#[0-9A-Fa-f]{6}$`. |
| `emoji` | string | | Exactly one emoji. Default: `🎄`. |
| `shape` | string | | `"bauble"`, `"star"`, `"gift"` or `"snowflake"`. Default: `"bauble"`. |
| `message` | string | | Max 80 characters, single line, plain text. |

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
| Developer spirit | 🐙 🚀 💻 🐛 🤖 ☕ |

### Shapes

- `bauble`: the classic round ornament
- `star`: a five-pointed star
- `gift`: a wrapped present
- `snowflake`: an icy disc with snowflake spokes

## Testing locally (optional)

You only need [Node.js](https://nodejs.org/) 20 or newer. There's nothing to install.

```bash
node scripts/validate.js        # check every ornament
node scripts/generate-tree.js   # redraw assets/tree.svg and README.md
npm test                        # run the unit tests
```

Open `assets/tree.svg` in your browser to preview the tree. Please **don't commit** the regenerated `assets/tree.svg` or `README.md`; the bot does that after merge.
