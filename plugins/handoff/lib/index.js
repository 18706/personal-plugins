/**
 * dsh-plugin-handoff — write a next-session brief the user can hand to a fresh agent.
 *
 * Host-only bundle: one slash command, one short-lived prompt section, and a
 * scaffold the plugin writes itself so the document exists even if the model
 * never gets to it. No runtime dependency on `@deepseek-ai/*`.
 *
 * @module dsh-plugin-handoff
 */

import { execFile } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'

/** Cordis plugin name. */
export const name = 'handoff'

/** Services that must exist before this plugin activates. */
export const inject = ['commands', 'systemPrompt']

/** How many turn ends the guidance survives before it retires itself. */
const TURN_BUDGET = 2

const DEFAULTS = Object.freeze({
  commandName: 'handoff',
  directory: '',
  includeGitFacts: true,
  language: 'auto',
  section: '',
})

/**
 * One pending handoff.
 * @typedef {{ file: string, focus: string, turnsLeft: number }} HandoffState
 */

/**
 * Normalize the plugin row's `config` without a schema dependency.
 * @param {unknown} raw - the row's `config` value.
 * @returns {typeof DEFAULTS} effective configuration.
 */
export function normalizeConfig(raw) {
  const input = raw !== null && typeof raw === 'object' ? raw : {}
  const directory = typeof input.directory === 'string' && isAbsolute(input.directory)
    ? input.directory
    : DEFAULTS.directory
  return {
    commandName: typeof input.commandName === 'string' && /^[a-z][a-z0-9_-]*$/u.test(input.commandName)
      ? input.commandName
      : DEFAULTS.commandName,
    // An absolute directory only: a relative one would silently drop documents
    // into whatever the host process happens to consider its cwd.
    directory,
    includeGitFacts: input.includeGitFacts === false ? false : DEFAULTS.includeGitFacts,
    language: input.language === 'en' || input.language === 'zh' ? input.language : DEFAULTS.language,
    section: typeof input.section === 'string' && input.section.trim() !== '' ? input.section.trim() : DEFAULTS.section,
  }
}

/**
 * Build one immutable user message for {@link Agent.steer}.
 * @param {string} text - the user's own words, or the command's intent.
 * @returns {object} a frozen user-role message.
 */
function userMessage(text) {
  return Object.freeze({
    id: randomId(),
    role: 'user',
    content: Object.freeze([Object.freeze({ type: 'text', text })]),
    source: Object.freeze({ kind: 'user' }),
  })
}

/**
 * A short collision-resistant suffix, so two handoffs in one minute never
 * overwrite each other.
 * @returns {string} four lowercase base-36 characters.
 */
function randomId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

/**
 * Local clock stamp used in the filename.
 * @param {Date} date - the moment of writing.
 * @returns {string} `YYYY-MM-DD-HHmm`.
 */
export function stamp(date) {
  const pad = value => String(value).padStart(2, '0')
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join('-') + `-${pad(date.getHours())}${pad(date.getMinutes())}`
}

/**
 * Human-readable local time with its offset.
 * @param {Date} date - the moment of writing.
 * @returns {string} e.g. `Dec 13, 2026, 17:20:11 GMT+8`.
 */
export function humanTime(date) {
  try {
    // `dateStyle`/`timeStyle` cannot be combined with `timeZoneName`; the
    // explicit field list is the portable form.
    return new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZoneName: 'shortOffset',
    }).format(date)
  } catch {
    return date.toISOString()
  }
}

/**
 * ASCII slug for a filename; non-Latin input falls back to `handoff`.
 * @param {string} text - the focus text.
 * @returns {string} a filesystem-safe slug.
 */
export function slugOf(text) {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 40)
    .replace(/-+$/u, '')
  return slug === '' ? 'handoff' : slug
}

/**
 * Run one read-only git command.
 * @param {string} cwd - the session workspace.
 * @param {string[]} args - git arguments.
 * @returns {Promise<string | null>} trimmed stdout, or null on any failure.
 */
function git(cwd, args) {
  return new Promise((resolve) => {
    execFile('git', ['-C', cwd, ...args], { timeout: 2000, encoding: 'utf8', maxBuffer: 65536 }, (error, stdout) => {
      resolve(error === null ? String(stdout).trim() : null)
    })
  })
}

/**
 * Summarize the repository state a next agent would otherwise have to guess.
 * @param {string} cwd - the session workspace.
 * @returns {Promise<{ branch: string, sha: string, changes: string } | null>} facts, or null outside git.
 */
export async function gitFacts(cwd) {
  if (typeof cwd !== 'string' || cwd === '') return null
  const [inside, branch, sha, status] = await Promise.all([
    git(cwd, ['rev-parse', '--is-inside-work-tree']),
    git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']),
    git(cwd, ['rev-parse', '--short', 'HEAD']),
    git(cwd, ['status', '--porcelain']),
  ])
  if (inside !== 'true' || branch === null) return null
  const paths = status === null || status === '' ? 0 : status.split('\n').length
  return {
    branch: branch === 'HEAD' ? '(detached)' : branch,
    sha: sha ?? '(unknown)',
    changes: paths === 0 ? 'clean' : `${paths} uncommitted path${paths === 1 ? '' : 's'}`,
  }
}

/**
 * Localized instruction for the reply language.
 * @param {'auto' | 'en' | 'zh'} language - effective language setting.
 * @returns {string} one prompt line.
 */
function languageLine(language) {
  if (language === 'en') return 'Write the document in English.'
  if (language === 'zh') return 'Write the document in Simplified Chinese (简体中文).'
  return 'Write the document in the language the conversation used.'
}

/**
 * The scaffold written before the model runs.
 * @param {{ file: string, focus: string, cwd: string, git: object | null, sessionId: string, pluginVersion: string, now: Date }} input - document facts.
 * @returns {string} markdown.
 */
export function scaffold(input) {
  const { file, focus, cwd, git: facts, sessionId, pluginVersion, now } = input
  const written = humanTime(now)
  const repository = facts === null
    ? 'not a git repository'
    : `\`${facts.branch}\` at \`${facts.sha}\` — ${facts.changes}`

  return [
    `# Handoff — ${written}`,
    '',
    `> Written at ${now.toISOString()} (${written}). Everything below was true at that moment and may`,
    '> have moved on: re-check the branch, the working tree, open pull requests, and every file named',
    '> here before acting on it.',
    '',
    '## Session facts',
    '',
    '| Fact | Value |',
    '| --- | --- |',
    `| Written | ${written} |`,
    `| Document | \`${file}\` |`,
    `| Workspace | \`${cwd}\` |`,
    `| Git | ${repository} |`,
    `| Session | \`${sessionId}\` |`,
    `| Plugin | dsh-plugin-handoff ${pluginVersion} |`,
    '',
    '## Next session focus',
    '',
    focus === '' ? '_Not stated yet — ask the user what the next session will do._' : focus,
    '',
    '<!-- Keep everything above this line. Fill in the sections below. -->',
    '',
    '## Where things stand',
    '',
    '_TODO: the goal, what is done, what is in flight, and the single next action._',
    '',
    '## Decisions',
    '',
    '_TODO: each decision and why, one line each. Link the artifact that carries the detail._',
    '',
    '## Open questions',
    '',
    '_TODO: what is unresolved, and who or what decides it._',
    '',
    '## Suggested skills',
    '',
    '_TODO: the DSH skills the next agent should load first, and why._',
    '',
    '## Watch out',
    '',
    '_TODO: traps, dead ends already tried, and state that will have moved._',
    '',
    '## Artifacts to read first',
    '',
    '_TODO: paths and URLs, not summaries._',
    '',
  ].join('\n')
}

/**
 * Render the live guidance section for one agent.
 * @param {typeof DEFAULTS} config - effective configuration.
 * @param {HandoffState} state - the pending handoff.
 * @returns {string} the system-prompt section text.
 */
export function renderProtocol(config, state) {
  return [
    '## Handoff: write the document, not the work',
    '',
    'The handoff file already exists at:',
    '',
    `    ${state.file}`,
    '',
    'Its header, session facts, and focus are written. Keep that top block and fill in the `_TODO_` sections',
    'by **editing that file** (`edit`), not by rewriting it (`write`).',
    '',
    state.focus === ''
      ? 'The next-session focus is missing. Ask the user exactly one `ask_user_question` — "What will the next '
        + 'session be for?" — then replace the focus placeholder with the answer.'
      : `The next session will focus on: ${state.focus}`,
    '',
    'Fill in, for a competent agent who has none of this conversation:',
    '',
    '- **Where things stand** — the goal, what is done, what is in flight, and the single next action (5–10 lines).',
    '- **Decisions** — each decision and why, one line each; link the artifact that carries the detail.',
    '- **Open questions** — what is unresolved, and who or what decides it.',
    '- **Suggested skills** — the skills the next agent should load first, one line each on why.',
    '- **Watch out** — traps, dead ends already tried, and state that will have moved.',
    '- **Artifacts to read first** — paths and URLs, not summaries.',
    '',
    'Rules:',
    '',
    '- Do not restate what a spec, plan, ADR, issue, commit, or diff already says. Reference it by path or URL.',
    '- Every claim was true at the header timestamp; the reader must re-check branch, tree, PRs, and files.',
    '- Redact secrets — API keys, tokens, passwords, cookies, personal data — as `<redacted>`.',
    '- Stay under 120 lines. A handoff nobody reads is not a handoff.',
    '- Do not start the next session\'s work. Your only job is the document.',
    '',
    languageLine(config.language),
  ].join('\n')
}

/**
 * Apply `{file}`, `{focus}`, `{cwd}` to a user-supplied section.
 * @param {string} template - the configured section text.
 * @param {HandoffState} state - the pending handoff.
 * @param {string} cwd - the session workspace.
 * @returns {string} the substituted text.
 */
function fillTemplate(template, state, cwd) {
  return template
    .replaceAll('{file}', state.file)
    .replaceAll('{focus}', state.focus === '' ? '(not stated)' : state.focus)
    .replaceAll('{cwd}', cwd)
}

/**
 * Register the command and the prompt section.
 * @param {import('@deepseek-ai/cordis').Context} ctx - the plugin's context.
 * @param {unknown} rawConfig - the row's `config`.
 */
export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)
  const version = '0.1.0'

  /** @type {Map<string, HandoffState>} */
  const sessions = new Map()

  /**
   * Resolve the session workspace without making working-directory a hard dependency.
   * @param {unknown} agent - the receiving agent.
   * @returns {string} an absolute directory.
   */
  const workspaceOf = (agent) => {
    try {
      const service = ctx.get('workingDirectory')
      const directory = service?.get?.(agent.session)
      if (typeof directory === 'string' && directory !== '') return directory
    } catch {
      // Fall through to the host's own directory.
    }
    return process.cwd()
  }

  ctx.on('session/event', (session, event) => {
    if (event === null || typeof event !== 'object' || event.type !== 'turn/end') return
    const state = sessions.get(session.id)
    if (state === undefined) return
    state.turnsLeft -= 1
    if (state.turnsLeft <= 0) sessions.delete(session.id)
  })

  ctx.on('agent/disposed', ({ agent } = {}) => {
    const sessionId = agent?.session?.id
    if (sessionId !== undefined) sessions.delete(sessionId)
  })

  ctx.commands.register({
    name: config.commandName,
    description: 'Write a handoff document for the next session',
    input: { hint: '[<next focus>|help]' },
    handler: async (invocation) => {
      const agent = invocation.agent
      const sessionId = agent?.session?.id
      if (typeof sessionId !== 'string') {
        return { kind: 'error', text: `${config.commandName}: this agent has no session to attach to.` }
      }

      const input = String(invocation.rawInput ?? '').trim()
      if (input.toLowerCase() === 'help') {
        return {
          kind: 'success',
          text: `\`/${config.commandName} <next focus>\` writes a handoff document for the next session · `
            + `\`/${config.commandName}\` writes one and asks what the next session is for.`,
        }
      }

      const now = new Date()
      const directory = config.directory !== '' ? config.directory : join(tmpdir(), 'dsh-handoff')
      const file = join(directory, `${stamp(now)}-${slugOf(input)}-${randomId().slice(-4)}.md`)
      const cwd = workspaceOf(agent)
      const facts = config.includeGitFacts ? await gitFacts(cwd) : null

      try {
        mkdirSync(directory, { recursive: true })
        writeFileSync(file, scaffold({ file, focus: input, cwd, git: facts, sessionId, pluginVersion: version, now }), 'utf8')
      } catch (error) {
        return { kind: 'error', text: `Handoff could not write ${file}: ${String(error)}` }
      }

      sessions.set(sessionId, { file, focus: input, turnsLeft: TURN_BUDGET })

      try {
        agent.steer(userMessage(input === '' ? 'Write a handoff document for the next session.' : input))
      } catch (error) {
        return { kind: 'error', text: `Handoff was written to ${file} but could not reach the agent: ${String(error)}` }
      }

      return {
        kind: 'success',
        text: input === ''
          ? `Handoff scaffold: ${file} — the agent will ask what the next session is for, then fill it in.`
          : `Handoff scaffold: ${file} — the agent is filling it in for: ${input}`,
      }
    },
  })

  ctx.systemPrompt.section({
    name: 'handoff:protocol',
    order: 700,
    // The focus is user text and may contain `{{...}}`; never interpolate it.
    interpolate: false,
    text: (context) => {
      const agent = context?.agent
      const sessionId = agent?.session?.id
      if (typeof sessionId !== 'string') return ''
      const state = sessions.get(sessionId)
      if (state === undefined) return ''
      if (config.section !== '') return fillTemplate(config.section, state, workspaceOf(agent))
      return renderProtocol(config, state)
    },
  })
}

export { DEFAULTS }
