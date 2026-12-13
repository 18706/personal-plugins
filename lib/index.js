/**
 * dsh-plugin-grill — interactive design interrogation for DeepSeek Harness.
 *
 * Host-only bundle: one slash command, one gated system-prompt section, and a
 * round counter fed by the durable session log. It declares no runtime
 * dependency on `@deepseek-ai/*`, so it loads from any 0.2.x profile without a
 * resolution shim or a build step.
 *
 * @module dsh-plugin-grill
 */

import { randomUUID } from 'node:crypto'

/** Cordis plugin name. */
export const name = 'grill-me'

/** Services that must exist before this plugin activates. */
export const inject = ['commands', 'systemPrompt']

/** Placeholder offset from the plan-mode policy section. */
const ORDER_OFFSET = 10

/** Default ordering when `getSectionOrder('PLAN_POLICY')` is unavailable. */
const FALLBACK_ORDER = 500

/** Instruction prefixes `help`/`status`/`off` are matched case-insensitively. */
const OFF = 'off'
const STATUS = 'status'
const HELP = new Set(['help', '?', '--help', '-h'])

const MAX_ROUNDS_LIMIT = 20
const MAX_QUESTIONS_LIMIT = 12

const DEFAULTS = Object.freeze({
  commandName: 'grill-me',
  planMode: true,
  maxRounds: 5,
  maxQuestionsPerRound: 5,
  language: 'auto',
  section: '',
})

/**
 * One live grilling session.
 * @typedef {{
 *   goal: string,
 *   rounds: number,
 *   planModeOwned: boolean,
 * }} GrillState
 */

/**
 * Bound an integer option, falling back to the default for anything invalid.
 * @param {unknown} value - raw user configuration.
 * @param {number} fallback - value used when `value` is not a usable integer.
 * @param {number} max - inclusive upper bound.
 * @returns {number} the effective value.
 */
function boundedInt(value, fallback, max) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  const parsed = Math.trunc(value)
  return parsed >= 1 && parsed <= max ? parsed : fallback
}

/**
 * Normalize the plugin row's `config` without a schema dependency.
 * Unknown keys and invalid values fall back to defaults rather than throwing at
 * activation, so a bad edit can never wedge the profile's boot.
 * @param {unknown} raw - the row's `config` value.
 * @returns {typeof DEFAULTS} effective configuration.
 */
export function normalizeConfig(raw) {
  const input = raw !== null && typeof raw === 'object' ? raw : {}
  return {
    commandName: typeof input.commandName === 'string' && /^[a-z][a-z0-9_-]*$/u.test(input.commandName)
      ? input.commandName
      : DEFAULTS.commandName,
    planMode: input.planMode === false ? false : DEFAULTS.planMode,
    maxRounds: boundedInt(input.maxRounds, DEFAULTS.maxRounds, MAX_ROUNDS_LIMIT),
    maxQuestionsPerRound: boundedInt(input.maxQuestionsPerRound, DEFAULTS.maxQuestionsPerRound, MAX_QUESTIONS_LIMIT),
    language: input.language === 'en' || input.language === 'zh' ? input.language : DEFAULTS.language,
    section: typeof input.section === 'string' && input.section.trim() !== '' ? input.section.trim() : DEFAULTS.section,
  }
}

/**
 * Build one immutable user message for {@link Agent.steer}.
 * The shape is the durable `UserMessage` contract; constructing it here keeps
 * the plugin free of `@deepseek-ai/dsh-llm`.
 * @param {string} text - the user's own words.
 * @returns {object} a frozen user-role message.
 */
function userMessage(text) {
  return Object.freeze({
    id: randomUUID(),
    role: 'user',
    content: Object.freeze([Object.freeze({ type: 'text', text })]),
    source: Object.freeze({ kind: 'user' }),
  })
}

/**
 * Quote a goal as a markdown block quote.
 * @param {string} goal - the stored goal, possibly multi-line.
 * @returns {string} quoted text.
 */
function quote(goal) {
  return goal.split('\n').map(line => `> ${line}`).join('\n')
}

/**
 * Localized instruction for the reply language.
 * @param {'auto' | 'en' | 'zh'} language - effective language setting.
 * @returns {string} one prompt line.
 */
function languageLine(language) {
  if (language === 'en') return 'Write every question and every summary in English.'
  if (language === 'zh') return 'Write every question and every summary in Simplified Chinese (简体中文).'
  return "Write every question and every summary in the language the user writes in."
}

/**
 * The sentence that decides where the final record lands.
 * @param {boolean} planActive - whether plan mode is currently in force.
 * @returns {string} one prompt sentence.
 */
function exitLine(planActive) {
  return planActive
    ? 'Plan mode is active: present that record through `exit_plan_mode`.'
    : 'Present that record in your reply and end the turn.'
}

/**
 * Render the live guidance section for one agent.
 * @param {typeof DEFAULTS} config - effective configuration.
 * @param {GrillState} state - the session's grilling state.
 * @param {boolean} planActive - whether plan mode is in force.
 * @returns {string} the system-prompt section text.
 */
export function renderGuidance(config, state, planActive) {
  const max = config.maxRounds
  const round = Math.min(state.rounds + 1, max)
  const finished = state.rounds >= max

  if (finished) {
    return [
      '## Grill-me: converge now',
      '',
      `The question budget is spent (round ${max} of ${max}). Ask no further questions.`,
      '',
      'Present the decision record now: every settled decision as `D<n> <decision> → <choice>`, the open risks, '
        + 'the assumptions you had to make, and what stays out of scope. '
        + `${exitLine(planActive)} Do not implement anything until the user confirms the shared understanding.`,
      '',
      languageLine(config.language),
    ].join('\n')
  }

  const goal = state.goal === ''
    ? 'The user has not stated the goal yet — it is their latest message. Restate it back in one line before the first round.'
    : quote(state.goal)

  return [
    '## Grill-me: interrogate the design before building it',
    '',
    'You are running an interactive grilling session. Do not implement, create, edit, or delete anything until the user '
      + 'has explicitly confirmed a shared understanding.',
    '',
    '**Goal**',
    '',
    goal,
    '',
    '**Method — a design tree, worked in rounds**',
    '',
    'Treat the work as a tree of decisions: each settled decision branches into the decisions that depend on it. '
      + 'The *frontier* is every decision whose prerequisites are already settled — the questions you can ask now '
      + 'without guessing at answers you have not heard.',
    '',
    `**Round ${round} of ${max} — ask the whole frontier in ONE \`ask_user_question\` call**`,
    '',
    `- at most ${config.maxQuestionsPerRound} questions, ids \`q1\`…\`q${config.maxQuestionsPerRound}\`; fewer is better`,
    '- put the recommended option FIRST and end its label with " (Recommended)"; give at least two real alternatives',
    '- set `multi_select` when several choices can hold at once; keep single-select when they exclude each other',
    '- `header`: two to four words naming the decision; `question`: the context, the trade-off, then the options',
    '- word each question so that accepting your recommendation is the cheap answer',
    '- a question whose answer depends on another question still open in this round belongs to the NEXT round',
    '',
    '**Facts are yours, decisions are the user\'s**',
    '',
    'Never ask for something you can look up: read the file, search the repository, check the dependency, or delegate '
      + 'the lookup to a subagent. Ask only what only the user can decide.',
    '',
    '**After each answer**',
    '',
    '1. Restate the settled decisions as a flat list, one line each: `D<n> <decision> → <choice>`. Terse; this list is the durable tree.',
    '2. Recompute the frontier from what is now settled and open the next round.',
    '',
    '**Finish**',
    '',
    `The session ends when the frontier is empty — every branch visited, every fact looked up, nothing silently assumed — `
      + `or when round ${max} is spent, whichever comes first. Then stop asking and present the decision record: `
      + `settled decisions, open risks, assumptions, and out-of-scope items. ${exitLine(planActive)}`,
    '',
    languageLine(config.language),
  ].join('\n')
}

/**
 * Apply `{goal}`, `{round}`, `{max}` and `{maxQuestions}` to a user-supplied section.
 * @param {string} template - the configured section text.
 * @param {typeof DEFAULTS} config - effective configuration.
 * @param {GrillState} state - the session's grilling state.
 * @returns {string} the substituted text.
 */
function fillTemplate(template, config, state) {
  return template
    .replaceAll('{goal}', state.goal === '' ? '(not stated yet)' : state.goal)
    .replaceAll('{round}', String(Math.min(state.rounds + 1, config.maxRounds)))
    .replaceAll('{max}', String(config.maxRounds))
    .replaceAll('{maxQuestions}', String(config.maxQuestionsPerRound))
}

/**
 * Register the command and the prompt section.
 * @param {import('@deepseek-ai/cordis').Context} ctx - the plugin's context.
 * @param {unknown} rawConfig - the row's `config`.
 */
export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)

  /** @type {Map<string, GrillState>} */
  const sessions = new Map()

  /** Resolve the plan-mode service without making it a hard dependency. */
  const planMode = () => {
    try {
      return ctx.get('planMode')
    } catch {
      return undefined
    }
  }

  /**
   * Read the agent's committed plan-mode state.
   * @param {unknown} agent - the receiving agent.
   * @returns {boolean} whether plan mode is in force.
   */
  const planActive = (agent) => {
    const service = planMode()
    if (!service || typeof service.get !== 'function') return false
    try {
      return service.get(agent)?.active === true
    } catch {
      return false
    }
  }

  /** Enter the session and, unless the user already chose plan mode, turn it on. */
  const arm = (agent, sessionId, goal) => {
    const state = sessions.get(sessionId) ?? { goal: '', rounds: 0, planModeOwned: false }
    if (goal !== '') {
      state.goal = goal
      state.rounds = 0
    }
    sessions.set(sessionId, state)

    const service = planMode()
    if (!config.planMode || !service || typeof service.set !== 'function' || planActive(agent)) {
      state.planModeOwned = false
      return
    }
    try {
      state.planModeOwned = service.set(agent, true) !== 'noop'
    } catch {
      state.planModeOwned = false
    }
  }

  /** Leave the session, releasing plan mode only when this plugin turned it on. */
  const disarm = (sessionId) => {
    const state = sessions.get(sessionId)
    sessions.delete(sessionId)
    return state
  }

  // Round accounting: every model-issued question round is one durable
  // `tool/call` of `ask_user_question` in this session.
  ctx.on('session/event', (session, event) => {
    if (event === null || typeof event !== 'object') return
    if (event.type !== 'tool/call' || event.name !== 'ask_user_question') return
    const state = sessions.get(session.id)
    if (state !== undefined) state.rounds += 1
  })

  // Drop per-session state when its agent goes away.
  ctx.on('agent/disposed', ({ agent } = {}) => {
    const sessionId = agent?.session?.id
    if (sessionId !== undefined) sessions.delete(sessionId)
  })

  ctx.commands.register({
    name: config.commandName,
    description: 'Interrogate a plan or design until it is fully specified',
    input: { hint: '[<goal>|status|off]' },
    handler: (invocation) => {
      const agent = invocation.agent
      const sessionId = agent?.session?.id
      if (typeof sessionId !== 'string') {
        return { kind: 'error', text: `${config.commandName}: this agent has no session to attach to.` }
      }

      const input = String(invocation.rawInput ?? '').trim()
      const verb = input.toLowerCase()

      if (verb === OFF) {
        const stopped = disarm(sessionId)
        if (stopped?.planModeOwned) {
          const service = planMode()
          try {
            service?.set(agent, false)
          } catch {
            // Plan mode is advisory here; a locked projection must not fail the command.
          }
        }
        return {
          kind: 'success',
          text: stopped === undefined
            ? 'Grill-me is already off.'
            : stopped.planModeOwned
              ? 'Grill-me off. Plan mode released.'
              : 'Grill-me off.',
        }
      }

      if (verb === STATUS) {
        const state = sessions.get(sessionId)
        if (state === undefined) {
          return { kind: 'success', text: `Grill-me is off. Send \`/${config.commandName} <goal>\` to start one.` }
        }
        const round = Math.min(state.rounds + 1, config.maxRounds)
        return {
          kind: 'success',
          text: [
            'Grill-me on',
            `round ${round}/${config.maxRounds} (${state.rounds} asked)`,
            `goal: ${state.goal === '' ? '(not stated yet)' : state.goal}`,
            `plan mode: ${planActive(agent) ? 'on' : 'off'}`,
          ].join(' · '),
        }
      }

      if (HELP.has(verb)) {
        return {
          kind: 'success',
          text: `\`/${config.commandName} <goal>\` starts a grilling session · \`/${config.commandName}\` arms it and `
            + `waits for your goal · \`/${config.commandName} status\` reports the round · \`/${config.commandName} off\` ends it.`,
        }
      }

      if (input === '') {
        arm(agent, sessionId, '')
        const state = sessions.get(sessionId)
        return {
          kind: 'success',
          text: `Grill-me armed. Describe the plan or decision to interrogate — round 1 of ${config.maxRounds} starts with your next message.`
            + (state?.planModeOwned ? ' Plan mode on.' : ''),
        }
      }

      arm(agent, sessionId, input)
      const state = sessions.get(sessionId)
      try {
        agent.steer(userMessage(input))
      } catch (error) {
        return {
          kind: 'error',
          text: `Grill-me is armed but could not hand your goal to the agent: ${String(error)}`,
        }
      }
      return {
        kind: 'success',
        text: `Grill-me on — round 1 of ${config.maxRounds}, up to ${config.maxQuestionsPerRound} questions.`
          + (state?.planModeOwned ? ' Plan mode on; the decision record arrives through exit_plan_mode.' : ''),
      }
    },
  })

  ctx.systemPrompt.section({
    name: 'grill-me:guidelines',
    order: resolveOrder(ctx),
    // The goal is user text and may contain `{{...}}`; never interpolate it.
    interpolate: false,
    text: (context) => {
      const agent = context?.agent
      const sessionId = agent?.session?.id
      if (typeof sessionId !== 'string') return ''
      const state = sessions.get(sessionId)
      if (state === undefined) return ''

      // Leaving plan mode (approval or `/plan off`) ends the session by itself.
      if (state.planModeOwned && !planActive(agent)) {
        sessions.delete(sessionId)
        return ''
      }

      if (config.section !== '') return fillTemplate(config.section, config, state)
      return renderGuidance(config, state, planActive(agent))
    },
  })
}

/**
 * Place the guidance immediately after the plan-mode policy.
 * @param {import('@deepseek-ai/cordis').Context} ctx - the plugin's context.
 * @returns {number} the section order.
 */
function resolveOrder(ctx) {
  try {
    const base = ctx.systemPrompt.getSectionOrder?.('PLAN_POLICY')
    return (Number.isFinite(base) ? base : FALLBACK_ORDER) + ORDER_OFFSET
  } catch {
    return FALLBACK_ORDER + ORDER_OFFSET
  }
}

export { DEFAULTS }
