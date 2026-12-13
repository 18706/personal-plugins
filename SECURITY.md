# Security policy

## Scope

`dsh-plugin-grill` is a Host-only bundle. It runs inside the DeepSeek Harness
process with the same privileges as the agent that loads it.

What it does with that access:

- Registers one slash command and one system-prompt section.
- Reads the durable session event stream (`session/event`) to count
  `ask_user_question` calls. It does not store or transmit event contents.
- Reads and writes plan-mode state through the `planMode` service.
- Steers the user's own goal text back to the same agent as a user message.

It opens no sockets, writes no files, reads no workspace files, and starts no
subprocesses. The prompt text it injects can contain the user's own goal string;
that text is placed in a markdown block quote and never interpolated.

## Reporting

Open a private security advisory on the repository
(**Security** → **Report a vulnerability**) rather than a public issue. Please
include the DSH version, the plugin version, and a reproduction that shows the
unexpected capability.

## Supported versions

The latest `0.1.x` release on a DSH `0.2.x` runtime. There is no backport policy
while the project is pre-1.0.
