# Design notes

Why this plugin is shaped the way it is. [README.md](../README.md) is the user manual; this is the
engineering record.

## 1. The two references

| | `mattpocock/skills` → `grill-me` + `grilling` | `Domush/dsh-plugin-grill-me` |
| --- | --- | --- |
| Form | Two Claude-style skills: a trigger wrapper and a prompt | A DSH Host plugin, ~120 lines of ESM |
| Trigger | Model- or user-invoked skill | `/grill-me [off\|<goal>]` slash command |
| Method | Design tree, **frontier** per round, whole frontier in one message, `Q1…Qn` numbered, recommended answer with `➡️` | Fixed rule set: 3–20 questions, one recommended option, at least two alternatives |
| Interaction | Plain chat text | `ask_user_question` cards |
| Facts | "Finding facts is your job" — dispatch a sub-agent | Not addressed |
| Termination | Frontier empty; do not act until the user confirms | `exit_plan_mode` produces the plan artifact |
| State | None — it lives in the model's context | A `Set` of session ids, pruned when plan mode exits |

What is worth keeping from each:

- **From the skill:** the tree/frontier discipline is the actual intellectual content. It is what
  turns "ask some questions" into a procedure with a stopping rule. The fact/decision split is the
  second half of it: a question the agent could have answered itself wastes the user's attention.
- **From the plugin:** DSH integration is a solved shape — command registration, a gated prompt
  section, plan mode, and `ask_user_question` cards with a `(Recommended)` first option. Its
  weakness is that the prompt is a static string with no notion of progress: it says "ask 3–20
  questions" forever, so nothing forces convergence, and the session set is pruned only by the
  prompt provider noticing plan mode went away.

## 2. Architecture

One Host-only bundle, one exported `apply(ctx, config)`:

```
lib/index.js
├── normalizeConfig        bounded, schema-free config (no schemastery dependency)
├── renderGuidance         two prompt phases: interrogate / converge
├── fillTemplate           {goal} {round} {max} {maxQuestions} for a custom section
├── apply
│   ├── sessions: Map<SessionId, GrillState>      in-memory, per live agent
│   ├── ctx.commands.register(...)               the slash command
│   ├── ctx.on('session/event', ...)             round accounting
│   ├── ctx.on('agent/disposed', ...)            state eviction
│   └── ctx.systemPrompt.section(...)            the gated guidance
└── userMessage            hand-built UserMessage (no dsh-llm import)
```

### Why no `@deepseek-ai/*` imports

A profile-installed plugin resolves bare specifiers with native ESM from its own directory upward.
On this machine that walk finds `~/.dsh/profiles/node_modules/@deepseek-ai/dsh-session` — a **0.1.5**
copy left by an earlier install, not the running 0.2.2. Depending on it would silently bind the
plugin to a stale API. Importing nothing keeps the bundle honest: the only contract it depends on is
the runtime object shape (`agent.session.id`, `agent.steer(message)`), which is the same one
`dsh-plan-mode` itself uses. The cost is a hand-built `UserMessage` and a hand-written validator,
both of which the test suite pins.

### Why the state lives in memory

The plugin's state is *derived* — "is this session being grilled right now". Persisting it would
create a second source of truth next to the durable session log, and a stale entry after a crash
would gate the prompt on a session that is no longer armed. A `Map` keyed by `SessionId`, cleared on
`agent/disposed`, is the whole lifecycle.

Round count is different: it is derived from the log (`tool/call` of `ask_user_question`), so it is
recoverable by construction — it is only ever counting what already happened in this process.

## 3. The protocol

### Rounds

A round is one `ask_user_question` call carrying the whole frontier. The count advances on the
durable `tool/call`, not on a model-reported number, so the guidance cannot drift from reality.

```
/grill-me <goal>
   │  arm: state + (optional) plan mode + steer(goal)
   ▼
 round 1  ── ask_user_question(q1..q5) ──► answers
   │                                          │
   │  restate D1..Dk → recompute frontier      │
   ▼                                          ▼
 round 2 … round N                    rounds >= maxRounds
   │                                          │
   ▼                                          ▼
 frontier empty ──► decision record ──► exit_plan_mode (if plan mode) ──► user approves ──► work
```

- **Whole frontier in one call.** Serial one-question-at-a-time interviews are slower and let the
  model leak decisions it has not asked about. Batching also matches how the card UI reads.
- **Recommended option first.** The card's first option is the default focus, and the label carries
  `(Recommended)` so a transcript read later still shows what the agent advised.
- **Restate as `D<n> decision → choice`.** The tree has to be durable across compaction; a flat,
  terse list is the cheapest thing that survives trimming and that the user can correct in one line.
- **Nested questions wait.** A question whose answer depends on an open question in this round goes
  to the next round; asking it now would be guessing at an answer not yet heard.

### Convergence

The most common failure of a pure prompt protocol is that it never stops: each round generates more
branches. `maxRounds` (default 5) is a hard phase switch — at the budget the section text changes to
a convergence instruction that forbids further questions and demands the record. This is deterministic
because the counter is the log's counter.

### Plan-mode ownership

`/grill-me` turns plan mode on, but only records it as "owned" when it was off beforehand. On
`/grill-me off` — and in the section provider, when plan mode has gone away — the plugin releases
only what it owns. Two consequences: a user who already planned is not silently ejected, and a user
who types `/plan off` ends the grilling session on the next assembly instead of fighting it.

### Language and the goal echo

The goal is stored verbatim and re-quoted into every assembly as a markdown block quote, so a long
session that has drifted after compaction is pulled back to the original ask. The section is
registered with `interpolate: false`, because the goal is user text and `{{…}}` in it must stay
literal instead of failing assembly on an unknown prompt variable.

## 4. Failure modes handled explicitly

| Failure | Handling |
| --- | --- |
| Plan mode not composed / disabled | `ctx.get('planMode')` returns nothing; the command still arms and the record is asked for in the reply |
| Plan-mode projection not ready | every `get`/`set` is wrapped; a throw degrades to "plan mode off" |
| `ask_user_question` unavailable | the model's call fails; the prompt is unchanged and the user can still answer in prose |
| Steer rejected (closed inbox) | the command returns `error`, the session stays armed, the next message is still grilled |
| Concurrent `/grill-me <goal>` in one session | the goal is replaced and the round counter resets — a new goal is a new interview |
| Two plugins owning `/grill-me` | second registration throws at activation; `commandName` moves this one aside |
| Bad config written by hand | values clamp to defaults; activation never fails on config |

## 5. Not built (deliberate)

- **A `grill_record` tool** that would let the model persist the tree as structured data. It would
  make `/grill-me status` richer, but it duplicates the transcript and adds a second write path. The
  `D<n>` restatement is enough today.
- **A design-tree file in the workspace.** Writing files during planning contradicts the "do not
  implement" stance; the decision record belongs to `exit_plan_mode`.
- **Auto-arming.** The plugin never injects itself into a session without the command: the user
  decides when to be grilled.
