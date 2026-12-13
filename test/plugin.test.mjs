/**
 * Behaviour tests for the plugin, driven through a minimal fake Cordis context.
 *
 * The fake implements only the surfaces `apply` touches: `commands.register`,
 * `systemPrompt.section`, `ctx.get('planMode')`, and `ctx.on`. That keeps the
 * suite dependency-free and fast while still exercising the real handler,
 * section renderer, and round accounting.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { apply, normalizeConfig, renderGuidance } from '../lib/index.js'

const COMMAND = 'grill-me'

/** Build one fake Host around the plugin. */
function createHost(options = {}) {
  const commands = new Map()
  const listeners = new Map()
  const plan = { active: false, outcome: 'committed', calls: [] }
  let section

  const planMode = options.withoutPlanMode
    ? undefined
    : {
      set: (agent, active) => {
        plan.calls.push(active)
        plan.active = active
        return plan.outcome
      },
      get: () => options.getThrows ? (() => { throw new Error('not ready') })() : { active: plan.active, pending: false },
    }

  const ctx = {
    commands: {
      register(definition) {
        commands.set(definition.name, definition)
        return () => commands.delete(definition.name)
      },
    },
    systemPrompt: {
      section(definition) {
        section = definition
        return () => { section = undefined }
      },
      getSectionOrder: () => 500,
    },
    get: service => (service === 'planMode' ? planMode : undefined),
    on(event, handler) {
      const list = listeners.get(event) ?? []
      list.push(handler)
      listeners.set(event, list)
      return () => {}
    },
  }

  apply(ctx, options.config)

  const agent = {
    session: { id: options.sessionId ?? 'session-1' },
    steered: [],
    steer(message) {
      this.steered.push(message)
    },
  }

  return {
    agent,
    plan,
    command: () => commands.get(COMMAND),
    invoke: (rawInput, target = agent) => commands.get(COMMAND).handler({ agent: target, rawInput, attachments: [], commandId: 'c1', signal: new AbortController().signal }),
    section: (target = agent) => section.text({ agent: target }),
    emitSession: (event, session = { id: agent.session.id }) => {
      for (const handler of listeners.get('session/event') ?? []) handler(session, event)
    },
    askRound: (session) => {
      for (const handler of listeners.get('session/event') ?? []) {
        handler(session ?? { id: 'session-1' }, { type: 'tool/call', name: 'ask_user_question' })
      }
    },
  }
}

test('bare command arms the session without inventing a user message', () => {
  const host = createHost()
  const result = host.invoke('')

  assert.equal(result.kind, 'success')
  assert.match(result.text, /armed/u)
  assert.equal(host.agent.steered.length, 0)
  assert.match(host.section(), /Round 1 of 5/u)
  assert.match(host.section(), /not stated the goal yet/u)
})

test('command with a goal steers the goal verbatim and turns plan mode on', () => {
  const host = createHost()
  const result = host.invoke('ship the grill plugin')

  assert.equal(result.kind, 'success')
  assert.match(result.text, /round 1 of 5/u)
  assert.deepEqual(host.plan.calls, [true])
  assert.equal(host.agent.steered.length, 1)
  const [message] = host.agent.steered
  assert.equal(message.role, 'user')
  assert.deepEqual(message.source, { kind: 'user' })
  assert.equal(message.content[0].text, 'ship the grill plugin')
  assert.match(host.section(), /> ship the grill plugin/u)
})

test('plan-mode guidance names exit_plan_mode only while plan mode is active', () => {
  const active = createHost()
  active.invoke('do the thing')
  assert.match(active.section(), /exit_plan_mode/u)

  const inactive = createHost({ withoutPlanMode: true })
  inactive.invoke('do the thing')
  assert.doesNotMatch(inactive.section(), /exit_plan_mode/u)
  assert.match(inactive.section(), /Present that record in your reply/u)
})

test('rounds count real ask_user_question calls and drive convergence', () => {
  const host = createHost({ config: { maxRounds: 3 } })
  host.invoke('a goal')

  assert.match(host.section(), /Round 1 of 3/u)
  host.askRound()
  assert.match(host.section(), /Round 2 of 3/u)
  host.askRound()
  host.askRound()
  assert.match(host.section(), /converge now/u)
  assert.doesNotMatch(host.section(), /ask the whole frontier/u)
})

test('unrelated tool calls do not consume a round', () => {
  const host = createHost({ config: { maxRounds: 2 } })
  host.invoke('a goal')
  host.emitSession({ type: 'tool/call', name: 'read' })
  host.emitSession({ type: 'tool/call', name: 'ask_user_question' })
  assert.match(host.section(), /Round 2 of 2/u)
  host.emitSession({ type: 'tool/call', name: 'ask_user_question' })
  assert.match(host.section(), /converge now/u)
})

test('status reports the round, goal, and plan state', () => {
  const host = createHost()
  assert.match(host.invoke('status').text, /is off/u)

  host.invoke('make it good')
  const status = host.invoke('status')
  assert.match(status.text, /round 1\/5/u)
  assert.match(status.text, /goal: make it good/u)
  assert.match(status.text, /plan mode: on/u)
})

test('off ends the session and releases plan mode it owned', () => {
  const host = createHost()
  host.invoke('a goal')
  assert.equal(host.plan.active, true)

  const result = host.invoke('off')
  assert.equal(result.kind, 'success')
  assert.match(result.text, /released/u)
  assert.equal(host.plan.active, false)
  assert.equal(host.section(), '')
  assert.match(host.invoke('status').text, /is off/u)
})

test('off leaves a plan mode the user entered alone', () => {
  const host = createHost()
  host.plan.active = true // the user typed /plan before /grill-me
  host.invoke('a goal')
  assert.deepEqual(host.plan.calls, []) // never re-set, never claimed

  host.invoke('off')
  assert.equal(host.plan.active, true)
})

test('leaving plan mode externally retires the session', () => {
  const host = createHost()
  host.invoke('a goal')
  assert.match(host.section(), /Grill-me/u)

  host.plan.active = false
  assert.equal(host.section(), '')
  assert.equal(host.invoke('status').text.includes('is off'), true)
})

test('a rejected steer reports an error but keeps the session armed', () => {
  const host = createHost()
  host.agent.steer = () => { throw new Error('inbox closed') }
  const result = host.invoke('a goal')

  assert.equal(result.kind, 'error')
  assert.match(result.text, /inbox closed/u)
  assert.match(host.section(), /Grill-me/u)
})

test('agents are isolated from each other', () => {
  const host = createHost()
  host.invoke('a goal')
  const other = { session: { id: 'session-2' }, steered: [], steer() {} }

  assert.equal(host.section(other), '')
  assert.match(host.section(), /Grill-me/u)
})

test('help documents the surface', () => {
  const host = createHost()
  const result = host.invoke('help')
  assert.equal(result.kind, 'success')
  assert.match(result.text, /status/u)
  assert.match(result.text, /off/u)
})

test('configuration is bounded and defaults on bad input', () => {
  assert.equal(normalizeConfig({ maxRounds: 999 }).maxRounds, 5)
  assert.equal(normalizeConfig({ maxRounds: 0 }).maxRounds, 5)
  assert.equal(normalizeConfig({ maxQuestionsPerRound: 'many' }).maxQuestionsPerRound, 5)
  assert.equal(normalizeConfig({ language: 'fr' }).language, 'auto')
  assert.equal(normalizeConfig({ planMode: false }).planMode, false)
  assert.equal(normalizeConfig({ commandName: 'Bad Name' }).commandName, 'grill-me')
  assert.equal(normalizeConfig(null).commandName, 'grill-me')
})

test('a custom section replaces the built-in guidance and interpolates', () => {
  const host = createHost({ config: { section: 'round {round}/{max} for {goal}', maxRounds: 4 } })
  host.invoke('the goal')
  assert.equal(host.section(), 'round 1/4 for the goal')
})

test('a goal containing prompt braces is never interpolated', () => {
  const host = createHost()
  host.invoke('use {{evil}} and {goal}')
  assert.match(host.section(), /\{\{evil\}\}/u)
})

test('renderGuidance stays stable for the default configuration', () => {
  const config = normalizeConfig({})
  const text = renderGuidance(config, { goal: 'x', rounds: 0, planModeOwned: false }, false)
  assert.match(text, /^## Grill-me: interrogate the design before building it/mu)
  assert.match(text, /at most 5 questions/u)
  assert.match(text, /Round 1 of 5/u)
})
