# Changelog

All notable changes to `dsh-plugin-handoff` are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] — 2026-12-13

First release.

### Added

- `/handoff [<next focus>|help]` slash command, registered through `ctx.commands.register()`.
- Document scaffold written by the plugin itself before the model runs: timestamp header, session
  facts (workspace, git branch/SHA/working-tree state), focus, and the empty sections to fill.
- Gated `handoff:protocol` prompt section, live for two turn ends, with the section list and the
  reference-don't-duplicate, redact, and 120-line rules.
- `ask_user_question` path when no focus is supplied.
- Configuration for `commandName`, `directory` (absolute only), `includeGitFacts`, `language`, and a
  full `section` override.
- English and Chinese display metadata, a feature image, and an original icon.

### Notes

- Output goes to `<os tmpdir>/dsh-handoff/` by default and never into the workspace.
- Redaction is an instruction to the model, not an enforced filter; the README says so.

[0.1.0]: https://github.com/18706/personal-plugins/releases/tag/handoff-v0.1.0
