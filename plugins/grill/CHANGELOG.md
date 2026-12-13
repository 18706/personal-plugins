# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.1] — 2026-12-13

### Changed

- Moved to `plugins/grill` in the `personal-plugins` repository. No behavioural change; the
  package name, command name, row id, and prompt text are identical, so an existing local install only
  needs its path updated.

## [0.1.0] — 2026-12-13

First release.

### Added

- `/grill-me [<goal>|status|off]` slash command, registered through
  `ctx.commands.register()` and run directly against the receiving agent.
- Gated `grill-me:guidelines` system-prompt section, ordered immediately after
  `plan:policy`, re-evaluated at every assembly so it survives compaction.
- Design-tree protocol in rounds: one `ask_user_question` call per round, the
  recommended option first with a `(Recommended)` label, and a restated
  `D<n> decision → choice` list after each answer.
- Round accounting from the durable session log (`tool/call` of
  `ask_user_question`), with convergence guidance once `maxRounds` is spent.
- Plan-mode integration with ownership tracking: enabled on `/grill-me`, released
  on `/grill-me off`, never re-enabled over a user's own `/plan off`.
- Configuration for `commandName`, `planMode`, `maxRounds`,
  `maxQuestionsPerRound`, `language`, and a full `section` override.
- English and Chinese display metadata, a feature image, and an original icon.
- Dependency-free packaging check (`scripts/check-package.js`) and CI.

### Differences from the reference projects

- Rounds are counted from real tool calls, not delegated to the model's memory.
- Plan-mode ownership is tracked per session.
- The guidance changes phase at the round budget instead of repeating forever.
- `language` is configurable, and the goal is echoed back into every assembly.

[0.1.1]: https://github.com/18706/personal-plugins/releases/tag/grill-me-v0.1.1
[0.1.0]: https://github.com/18706/personal-plugins/releases/tag/v0.1.0
