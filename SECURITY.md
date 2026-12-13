# Security policy

## Scope

Every bundle here is a **Host-only DeepSeek Harness plugin**. It runs inside the Harness process with
the same privileges as the agent that loads it, so the honest description is "code you installed", not
"a sandboxed add-on".

What `grill-me` touches:

- Registers one slash command and one system-prompt section.
- Reads the durable session event stream (`session/event`) to count `ask_user_question` calls. It does
  not store or transmit event contents.
- Reads and writes plan-mode state through the `planMode` service, and only releases plan mode it
  turned on itself.
- Steers the user's own goal text back to the same agent as a user message.

What `handoff` touches:

- Registers one slash command and one system-prompt section.
- Reads the session's working directory (`workingDirectory.get`) and runs read-only git commands
  (`rev-parse`, `status`) in it with a 2 s timeout.
- Writes one Markdown file per invocation into `<os tmpdir>/dsh-handoff/` — or into an absolute
  `directory` you configure. It never writes into the workspace.
- Steers the user's focus text back to the same agent as a user message.

Neither plugin opens sockets, reads workspace files, starts long-lived subprocesses, or stores
credentials. Both inject user-supplied text into the prompt as literal text (sections are registered
with `interpolate: false`), so a goal containing `{{...}}` cannot become a prompt variable.

## What is *not* guaranteed

- **Redaction is instruction-level.** `handoff` tells the model to redact secrets; it does not scan or
  filter the document. Review a handoff before sharing it.
- **Plan mode is a soft layer.** `grill-me` restrains with prompt text, not by removing tools.

## Reporting

Open a private security advisory on this repository (**Security** → **Report a vulnerability**) rather
than a public issue. Include the plugin directory, its version, the DSH version, and a reproduction
that shows the unexpected capability.

## Supported versions

The latest release of each plugin on a DSH `0.2.x` runtime. There is no backport policy while the
plugins are pre-1.0.
