# dsh-plugin-handoff

A `/handoff` command for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness): it writes a
next-session brief — timestamp, workspace, git state, decisions, open questions, traps — into your OS
temp directory, so a fresh agent can pick the work up without re-reading this conversation.

[中文说明](README.zh.md)

---

## What it does

| Command | Effect |
| --- | --- |
| `/handoff <next focus>` | Writes the document, then has the agent fill in the sections for that focus |
| `/handoff` | Writes the document, asks you one question about the next session, then fills it in |
| `/handoff help` | Prints the surface; writes nothing |

The file lands in `<os tmpdir>/dsh-handoff/<YYYY-MM-DD-HHmm>-<slug>-<id>.md` — **never** in the
workspace, because a handoff note is scratch state, not a deliverable. A fresh agent reads it as its
first message and starts cold.

## Why a document and not a compaction

A summary keeps the *conversation*; a handoff keeps the *work*. It survives a new window, a different
machine, a different model, and a reviewer who was never in the chat. It is also the one place where
"what I already tried and why it failed" can be written down cheaply.

## Usage

```
/handoff finish the auth refactor, the token refresh path is still open
```

or, when you have not decided yet:

```
/handoff
```

→ the agent asks *"What will the next session be for?"*, writes your answer into the document, and
completes it.

### The document

Written by the plugin before the model runs:

- header with the exact timestamp, and a warning that every claim may have moved on;
- session facts — workspace, git branch + short SHA + working-tree state, session id, plugin version;
- the next-session focus;
- empty sections (`_TODO_`) the agent must fill in place.

The agent completes: **Where things stand**, **Decisions**, **Open questions**, **Suggested skills**,
**Watch out**, **Artifacts to read first** — with three standing rules: do not restate what a spec or
diff already says (reference it), redact secrets, and stay under 120 lines.

## Install

This bundle lives in [`personal-plugins`](https://github.com/18706/personal-plugins) and is a **local
directory install**; it is not published to npm or the plugin market.

1. Open the Web UI → **Settings** → **Plugins** → **Add plugin**.
2. Paste the absolute path of `plugins/handoff` in a checkout and confirm.
3. Open a **new** session and type `/handoff help`.

## Configuration

Optional. Add `config` to the inserted row:

```yaml
- insert:
    - id: handoff
      name: dsh-plugin-handoff
      config:
        directory: /Users/you/handoffs
        language: zh
```

| Key | Default | Meaning |
| --- | --- | --- |
| `commandName` | `handoff` | Slash-command name (lowercase, `[a-z0-9_-]`) |
| `directory` | `<tmpdir>/dsh-handoff` | Output directory; **must be absolute** — a relative value is ignored so nothing can land in the workspace by accident |
| `includeGitFacts` | `true` | Read branch, short SHA, and working-tree state from the session workspace |
| `language` | `auto` | `auto` follows the conversation; `en` and `zh` force one |
| `section` | *(built in)* | Replaces the protocol text. Supports `{file}`, `{focus}`, `{cwd}` |

Invalid values fall back to defaults instead of failing activation.

## How it works

Host-only bundle: one `apply(ctx, config)` export, no build step, no runtime dependency on
`@deepseek-ai/*`.

| Piece | API | Purpose |
| --- | --- | --- |
| Slash command | `ctx.commands.register()` | Runs against the agent; never becomes a model message |
| Document | `node:fs` | Written by the plugin itself, so the brief exists even if the turn is interrupted |
| Workspace | `ctx.get('workingDirectory').get(session)` | Optional; falls back to the host's cwd |
| Git facts | `git rev-parse` / `git status` with 2 s timeouts | Facts the next agent would otherwise guess |
| Prompt section | `ctx.systemPrompt.section()` | `handoff:protocol`, live for the **two** turns after the command, then empty again |

The section is retired by a turn budget (`turn/end` events), not by asking the model to stop — so a
handoff never leaves guidance behind in unrelated turns.

## Requirements and limitations

- DeepSeek Harness **0.2.x** (`dsh.compatibility.dsh` = `>=0.2.0-0 <0.3.0-0`), Node.js ≥ 20.
- `ask_user_question` is used only in the no-focus path; without it you can still pass the focus as
  an argument.
- Redaction is an instruction to the model, not a filter: review the document before sharing it.
- Git facts are optional and best-effort; outside a repository the row reads `not a git repository`.
- The plugin writes files in your temp directory, on your explicit command. It reads no file other
  than `git` output and stores nothing beyond the pending path in memory.

## Development

```sh
npm test
```

The suite drives the real handler over a fake Host context and writes into a temporary directory it
removes afterwards.

## Prior art

The protocol follows Matt Pocock's [`handoff` skill](https://github.com/mattpocock/skills/tree/main/skills/productivity/handoff)
(MIT): temp-directory output, timestamped header, suggested-skills section, reference-don't-duplicate,
and redaction.

## License

[MIT](LICENSE) © 2026 minh
