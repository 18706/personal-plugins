# personal-plugins

Personal [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugins, one installable
bundle per directory. Every plugin here targets **DSH 0.2.x**, is **user-invoked** (nothing arms itself),
and ships **no build step and no runtime `@deepseek-ai/*` dependency**.

[中文说明](README.zh.md)

## Plugins

| Plugin | Command | What it does |
| --- | --- | --- |
| [grill-me](plugins/grill/README.md) | `/grill-me` | Interrogates you in rounds — one `ask_user_question` card per frontier — until a plan is fully specified, then hands you a decision record through plan mode. |
| [handoff](plugins/handoff/README.md) | `/handoff` | Writes a next-session brief into your OS temp directory: timestamp, workspace, git state, decisions, open questions, traps, and the artifacts to read first. |

```text
/grill-me <goal>   →  questions before code
/handoff <focus>   →  context for the next session
```

Both commands are deliberately manual: they do nothing until you type them, because "should I be
interrogated right now" and "is this a good moment to hand off" are your calls, not the model's.

## Install

Each directory is a complete bundle. There is no npm publish and no plugin-market listing — these are
personal tools.

1. Open the Web UI → **Settings** → **Plugins** → **Add plugin**.
2. Paste the absolute path of one plugin directory, e.g. `<checkout>/plugins/handoff`.
3. Open a **new** session and try the command (see the plugin's README).

Installing one plugin never installs the others; they are independent bundles with independent rows.

## Layout

```text
personal-plugins/
├── plugins/
│   ├── grill-me/             dsh-plugin-grill
│   │   ├── lib/index.js      the plugin (no build step)
│   │   ├── cordis.patch.yml  the inserted Host row
│   │   ├── locale/           display metadata, en + zh
│   │   ├── docs/             detail image, design notes
│   │   ├── test/             behaviour tests over a fake Host
│   │   └── package.json      dsh.bundle contract
│   └── handoff/              dsh-plugin-handoff, same shape
├── scripts/                  repo-wide checks (no dependencies)
└── .github/workflows/        ci (matrix) + release (per-plugin tags)
```

A plugin directory is self-contained: it can be copied elsewhere and installed on its own. The only
shared things are the license, the checks, and the release pipeline.

## Rules

- **0.2.x only.** `dsh.compatibility.dsh` is `>=0.2.0-0 <0.3.0-0` for every plugin.
- **No runtime Harness imports.** A profile install resolves bare specifiers from the profile, where
  `@deepseek-ai/*` can be a stale copy; `scripts/check.mjs` enforces this.
- **No build step.** `lib/index.js` is the shipped source.
- **User-invoked only.** No plugin may arm itself, inject guidance without a command, or spend model
  requests on its own.
- **Display metadata is part of the deliverable.** Title, description, detail image, and an original
  icon, in English and Chinese.

## Development

```sh
npm test        # every plugin's behaviour tests
npm run check   # manifest, patch, locale, detail document, icon, import rules
npm run pack:dry # pack each plugin and assert the tarball contents
npm run plugins # JSON array of plugin directory names (used by CI)
```

`npm test` runs each suite directly; a single plugin can be tested with
`node --test plugins/<name>/test/*.test.mjs`.

## Releasing

Tags carry the plugin name, because versions move independently:

```sh
git tag -a handoff-v0.1.0 -m "handoff v0.1.0"
git push origin handoff-v0.1.0
```

`.github/workflows/release.yml` checks that the tag matches `plugins/<plugin>/package.json`, runs that
plugin's tests, packs it, and attaches the tarball to a GitHub release. Tags without a plugin prefix
(the original `v0.1.0`) are historical and do not trigger it.

## License

[MIT](LICENSE) © 2026 minh
