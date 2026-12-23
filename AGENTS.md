# Yadpad: guide for agents

Yadpad is a free, open source notes app and text editor that replaces the notepad that comes with the system. It runs
on Windows, macOS, Linux and Android. It is built with Tauri 2: a Rust backend and a plain HTML, CSS and JavaScript
interface.

If this file and the code disagree, trust the code and fix this file.

## Commands

```sh
bun install
bun run dev              # run the desktop app
bun run test             # JavaScript tests, then Rust tests
bun run format           # Biome
bun run style:fix        # blank-line rule, then Biome
bun run build            # installers for this system
bun run build:android    # arm64 APK
```

What you need to build it is in [docs/building.md](docs/building.md). The speech engine makes the first Rust build slow.

For one JavaScript test file, run `node --test tests/json.test.cjs`.

## Before you call work done

1. Run `bun run style:fix` after the last edit, then check that `bun run format:check` and `bun run style` pass.
2. Run `bun run test`.
3. Look at interface changes on screen: a dark and a light theme, English and Persian, desktop and phone width.
4. Say what you did not test. "It builds" does not mean "it works".

## Never do these

- **Never test in someone's real notes.** Set `MAKS_TEST_PROFILE` to an empty folder first. Only debug builds read it, so
  never test with a release build on a computer where Yadpad is in use.
- **Never set, clear or print API keys while testing.** The system keychain is shared with the installed app, even with a
  test profile.
- **Never change the identifier `app.maks.notes`.** People's notes and speech models are found through it.
- **Never commit a signing key or password.** Android updates only work with the same release key.
- **Never put private data in the repository.** It is public: no email addresses, device details, local paths or notes.

## Git

- Commit and push only when the owner asks.
- Do not add an AI as author or co-author, and do not mention one in commits or pull requests.
- Write commit subjects as short, plain sentences, such as "Let a reminder be set for later today".
- Every push to `main` builds all systems. Add `[skip ci]` to the subject when only text changed.

## Where things are

| Path | What it holds |
|---|---|
| `ui/` | The interface, loaded directly by the web view |
| `ui/index.html` | Markup and script order |
| `ui/lang/` | One file per language: `en`, `fa`, `ar`, `tr`, `es` |
| `src-tauri/src/` | Backend: `lib.rs` (startup, saving, AI), `db.rs`, `files.rs`, `voice.rs`, `remind.rs`, `net.rs`, `keys.rs` |
| `src-tauri/gen/android/` | Android project, with hand-written Kotlin in `MainActivity.kt` and `Reminders.kt` |
| `tests/` | Automated tests. `tests/browser/` holds old manual scripts that are not part of the run |
| `docs/superpowers/specs/` | Design documents for the larger features. Read the matching one before changing a feature |

Old names remain in the code: the program is `yad`, page globals start with `yad` or `maks`, and the database is
`maks.sqlite3`. Do not rename them in passing.

## Interface code

- There is no framework and no bundler. Do not add one.
- Scripts share one page and load in the order written in `index.html`. A module that `app.js` starts must come before it.
- Newer modules put pure functions first and export them when there is no `document`, so Node can test them. Follow that
  shape.
- Biome covers only the files listed in `biome.json`. Add new files there, and new scripts also to `FILES` in
  `scripts/style/cli.cjs`. Do not reformat an older file as part of another change.
- Keep a blank line between class members, and between a multi-line statement and its neighbours.
- Take colours from the variables in `themes.css`. A hard-coded colour breaks the other themes.
- Limit CSS to its own container. Global rules for tags such as `i` have broken other parts of the app before.
- Phone rules live in `phone.css` under `html.phone`.

### Text and languages

- Every visible string goes through `tr()` or a `data-i18n` attribute, with the same key in all five language files.
- Layout must work from right to left. Use logical CSS properties such as `margin-inline-start`.
- Give Persian and Arabic text enough line height, or the letters are cut off.
- Persian text is short and informal: «رو» instead of «را», no tanvin, no full stop after short strings, no em dash.

## Data

- The whole workspace is one JSON document in SQLite. A save fails if a newer one exists. Do not work around that check.
- A note has `blocks`, with `kinds` and `marks` as optional parallel arrays. Any code that adds, removes or moves blocks must
  keep all three in step.
- `marks` offsets count UTF-16 units.
- Custom emoji are private-use characters from `U+E000` to `U+E3FF`. Convert or remove them before text leaves the app.
- JSON blocks keep the text exactly as typed. Formatting must not change numbers or remove duplicate keys.
- Old notes must keep opening. Treat every new field as optional.

## Backend

- `db.rs` is a thin wrapper around SQLite. The few queries are in the storage functions of `lib.rs` and `files.rs`. Keep new
  ones there, not in feature code. There is no ORM.
- Only files the person picked, or the system handed over, may be read or written.
- API keys never go back to the page or into command-line arguments.
- Android differs from computers: `ureq` instead of curl, private storage instead of a keychain, and SQLite compiled in.
  Check both sides when you change `net.rs`, `keys.rs` or `db.rs`.

## Product rules

- Nothing goes online unless the person starts it. No account, ads or built-in AI key.
- Speech models download only when asked, and their checksums must match.
- Focus mode is off by default.
- Keep the screen calm and simple. Something technical should take a non-technical person one click.
- Do not claim what is not there: notes do not sync, the post composer does not publish, and files on disk need `Ctrl+S`.

## Tests

- Any `tests/*.test.cjs` file is picked up by `bun run test`.
- For a bug, write a failing test first when the logic can run in Node.
- Do not test speed against a fixed time. Build machines are slow, so compare with a second measurement on the same
  machine.
- `tests/e2e.cjs` clicks through the real app and runs on Linux in GitHub Actions.

## Releases

- Publish only when the owner says so.
- Take every installer from builds of the same commit, and compare checksums after uploading.
- The Apple chip version is built on an Intel machine, so it is never started in GitHub Actions.
- When changing a draft release through the API, send `tag_name` too, or GitHub resets the tag.
