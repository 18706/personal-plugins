# Contributing

Thanks for looking. This is a personal project, but issues and pull requests are
welcome — especially reports that a specific DSH release changed one of the APIs
listed in [README.md](README.md#how-it-works).

## Ground rules

- **0.2.x only.** The bundle targets `>=0.2.0-0 <0.3.0-0`. A change that needs a
  0.3 API belongs in a branch that also bumps `dsh.compatibility.dsh` and
  `engines.dsh`, never in a 0.2 release.
- **No runtime `@deepseek-ai/*` imports.** The plugin must load from a profile
  that has no Harness packages installed beside it. `scripts/check-package.js`
  enforces this.
- **No build step.** `lib/index.js` is the shipped source. Keep it readable.
- **Prompt text is product.** If you change the guidance, say what behaviour it
  changes and why the transcript is better for it.

## Before opening a pull request

```sh
npm test
npm run check
npm run pack:dry
```

Then install the directory as a local bundle and exercise it in a **new**
session:

1. `/grill-me status` — succeeds and reports `off`.
2. `/grill-me fix the flaky deploy` — the agent asks one card with a
   `(Recommended)` option, and plan mode turns on.
3. `/grill-me off` — the session ends and plan mode is released.
4. Answer two rounds and confirm each answer is restated as `D<n> … → …`.

Paste the session's command results in the pull request. A change to plan-mode
handling must show `/plan off` followed by a new turn behaving normally.

## Reporting a bug

Include the DSH version (`dsh --version`, or the Desktop **About** panel), the
profile name, the command you typed, the command card text you got, and whether
`ask_user_question` was answering normally in that session.

## Style

- Two-space indent, no semicolons, single quotes, `.js` ESM.
- Comments explain *why*; the code says *what*.
- Keep the plugin surface small: a new command or a new config key needs a use
  case that the existing four subcommands cannot express.
