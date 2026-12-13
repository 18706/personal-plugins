# Contributing

Thanks for looking. This is a personal project, but issues and pull requests are welcome — especially
reports that a DSH release changed one of the APIs listed in the plugin READMEs.

## Ground rules

- **0.2.x only.** Every plugin declares `>=0.2.0-0 <0.3.0-0`. A change that needs a 0.3 API belongs in
  a branch that bumps the compatibility range *and* the changelog, never in a 0.2 release.
- **No runtime `@deepseek-ai/*` imports.** Plugins must load from a profile that has no Harness
  packages beside them; a stale 0.1.5 copy can win the resolution. `scripts/check.mjs` enforces this.
- **No build step.** `lib/index.js` is the shipped source. Keep it readable.
- **User-invoked only.** A plugin may not arm itself, inject guidance without a command, or make model
  requests on its own initiative.
- **Prompt text is product.** If you change guidance, say what behaviour changes and why the transcript
  is better for it.

## Layout

One directory per bundle under `plugins/`, each complete on its own:

```text
plugins/<name>/
├── lib/index.js          apply(ctx, config) + exported helpers
├── lib/index.d.ts        types with no Harness imports
├── cordis.patch.yml      one inserted row: id + package name
├── locale/{en,zh}.json   meta.title / meta.description / meta.detail
├── docs/                 DETAIL.md (one image line), preview.svg, DESIGN.md
├── test/                 *.test.mjs over a fake Host context
├── README.md             what/why/install/config/limits
├── README.zh.md
├── CHANGELOG.md
├── LICENSE               copy of the repository license
└── package.json          name dsh-plugin-<name>, private, engines.dsh, dsh.bundle
```

## Adding a plugin

1. Copy the smallest existing plugin directory and rename it under `plugins/`.
2. Set `package.json` `name` to `dsh-plugin-<dir>`, `version` to `0.1.0`, and
   `repository.directory` to `plugins/<dir>`.
3. Rewrite `locale/*.json`, `docs/DETAIL*.md`, `icon.svg`, and both READMEs. Display metadata is part
   of the deliverable, not an afterthought.
4. Write tests that drive the real handler through a fake Host — see either existing suite for the
   shape.
5. Add the plugin to the table in `README.md` and `README.zh.md`; `npm run check` fails if a directory
   is missing from the catalog.
6. Run `npm test`, `npm run check`, `npm run pack:dry`, then install the directory and exercise it in a
   new session.

## Before opening a pull request

```sh
npm test
npm run check
npm run pack:dry
```

Then install the changed plugin as a local bundle and exercise it in a **new** session. Paste the
command-card text you got in the pull request. A change to plan-mode handling must show `/plan off`
followed by a new turn behaving normally.

## Reporting a bug

Include the DSH version (`dsh --version`, or the Desktop **About** panel), the plugin directory and
version, the command you typed, the command-card text you got, and whether `ask_user_question` was
answering normally in that session.

## Releasing

Tags carry the plugin name because versions move independently:

```sh
# bump package.json + CHANGELOG.md, commit
git tag -a grill-me-v0.2.0 -m "grill-me v0.2.0"
git push origin main --tags
```

`.github/workflows/release.yml` verifies the tag against `plugins/<plugin>/package.json`, runs that
plugin's checks and tests, packs it, and attaches the tarball to the GitHub release.

## Style

- Two-space indent, no semicolons, single quotes, ESM.
- Comments explain *why*; the code says *what*.
- Keep the surface small: a new command or config key needs a use case the existing ones cannot express.
