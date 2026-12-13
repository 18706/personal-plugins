# dsh-plugin-grill

Interactive design interrogation for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).
Type `/grill-me <goal>` and the agent interviews you in rounds — one structured question card per
decision — until the plan is fully specified, then hands you a decision record instead of code.

[中文说明](README.zh.md)

---

## Why another grill-me

Two projects shaped this one:

- [`mattpocock/skills` · grill-me](https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me)
  contributes the *method*: treat the work as a design tree, ask the whole **frontier** in rounds, look
  facts up yourself, and stop only when the frontier is empty.
- [`Domush/dsh-plugin-grill-me`](https://github.com/Domush/dsh-plugin-grill-me) contributes the
  *integration*: a `/grill-me` slash command, plan-mode activation, and questions delivered through
  `ask_user_question` cards.

This plugin keeps both, and adds the part neither has: the session is **stateful**. It counts real
question rounds from the durable session log, echoes your goal back on every assembly, refuses to
re-enter plan mode you left yourself, and forces convergence when the round budget runs out.

## What it does

| Command | Effect |
| --- | --- |
| `/grill-me <goal>` | Arms the session, turns on plan mode, and starts round 1 with your goal |
| `/grill-me` | Arms the session and waits — your next message becomes the goal |
| `/grill-me status` | Reports the round, the stored goal, and whether plan mode is on |
| `/grill-me off` | Ends the session and releases plan mode **only if this plugin turned it on** |

While armed, the agent follows a gated system-prompt section:

1. Every round is **one** `ask_user_question` call carrying the whole frontier (up to 5 questions).
2. Each question puts the recommended option first, labelled `(Recommended)`, and offers real
   alternatives; `multi_select` is used when choices are not exclusive.
3. After your answers it restates the settled decisions as `D<n> decision → choice`, then recomputes
   the frontier and opens the next round.
4. It looks facts up itself (files, APIs, versions, subagents). Only decisions come to you.
5. After 5 rounds, or when nothing is left to decide, it stops asking and presents the decision
   record through `exit_plan_mode` — no implementation until you approve.

## Install

This bundle lives in [`personal-plugins`](https://github.com/18706/personal-plugins) and is a **local
directory install**; it is not published to npm or the plugin market.

1. Open the Web UI → **Settings** → **Plugins** → **Add plugin**.
2. Paste the absolute path of `plugins/grill` in a checkout and confirm.
3. Open a **new** session and type `/grill-me status`.

The row is `grill-me` in `cordis.patch.yml`. To remove it, delete the bundle from **Plugins**;
the command and the guidance disappear with it.

## Configuration

Optional. Add `config` to the inserted row:

```yaml
- insert:
    - id: grill-me
      name: dsh-plugin-grill
      config:
        maxRounds: 4
        maxQuestionsPerRound: 3
        language: zh
```

| Key | Default | Meaning |
| --- | --- | --- |
| `commandName` | `grill-me` | Slash-command name (lowercase, `[a-z0-9_-]`). Change it if another plugin owns `grill-me` |
| `planMode` | `true` | Enter plan mode when a session is armed |
| `maxRounds` | `5` | Question rounds before the guidance switches to convergence (1–20) |
| `maxQuestionsPerRound` | `5` | Upper bound on questions per round (1–12) |
| `language` | `auto` | `auto` follows your language; `en` and `zh` force one |
| `section` | *(built in)* | Replaces the guidance text. Supports `{goal}`, `{round}`, `{max}`, `{maxQuestions}` |

Invalid values fall back to defaults instead of failing activation.

## How it works

A Host-only bundle: one `apply(ctx, config)` export, no build step, **no runtime dependency on
`@deepseek-ai/*`** — it runs from any 0.2.x profile without an import shim.

| Piece | API | Purpose |
| --- | --- | --- |
| Slash command | `ctx.commands.register()` | Runs against the agent; never becomes a model message |
| Prompt section | `ctx.systemPrompt.section()` | `grill-me:guidelines`, ordered just after `plan:policy`, empty unless the session is armed |
| Round counter | `ctx.on('session/event')` | Counts `tool/call` of `ask_user_question` — real rounds, not guesses |
| Plan mode | `ctx.get('planMode')` | Optional; `get()`/`set()` guarded, ownership tracked so your own `/plan off` is respected |

The section is evaluated at every assembly, so it survives compaction and re-forking: the tree and the
goal are re-injected even when the transcript has been trimmed. Leaving plan mode retires the session
by itself — the section returns `''` and the state is dropped.

## Requirements and limitations

- DeepSeek Harness **0.2.x** (`dsh.compatibility.dsh` = `>=0.2.0-0 <0.3.0-0`), Node.js ≥ 20.
- `ask_user_question` must be available in the active preset, and an interactive client must be
  attached; without an answerer the model's question call fails.
- Plan mode is a soft layer: every tool stays available. This plugin restrains through prompt text,
  not enforcement — use sandbox mode and approvals when you need hard limits.
- Round accounting counts `ask_user_question` calls, not decisions. A model that asks two rounds in
  one turn still uses two rounds.
- The plugin adds no model requests and no storage of its own; state lives in memory for the life of
  the session's agent.

## Development

```sh
npm test      # in this directory: behaviour tests over a fake Host context
```

Repository-wide checks (syntax, manifest, locale, detail document, icon, import rules, packed file
list) run from the repo root:

```sh
npm run check
npm run pack:dry
```

Everything is deliberately dependency-free so CI runs it on a bare Node image. The engineering
rationale — why there is no `@deepseek-ai/*` import, why state lives in memory, how convergence and
plan-mode ownership work — is in [docs/DESIGN.md](docs/DESIGN.md).

## Prior art and credits

Method by [Matt Pocock](https://github.com/mattpocock/skills) (`grilling` skill, MIT). DSH integration
first demonstrated by [Domush](https://github.com/Domush/dsh-plugin-grill-me) (MIT). This is an
independent implementation; see [CHANGELOG.md](CHANGELOG.md) for what differs.

## License

[MIT](LICENSE) © 2026 minh
