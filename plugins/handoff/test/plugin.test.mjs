/**
 * Behaviour tests for dsh-plugin-handoff, driven through a minimal fake Host
 * context. The fake implements only what `apply` touches: `commands.register`,
 * `systemPrompt.section`, `ctx.get('workingDirectory')`, and `ctx.on`.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, normalizeConfig, slugOf, stamp, humanTime } from '../lib/index.js'

const COMMAND = 'handoff'

function createHost(options = {}) {
  const directory = options.directory ?? mkdtempSync(join(tmpdir(), 'dsh-handoff-test-'))
  const commands = new Map()
  const listeners = new Map()
  let section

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
    },
    get: (service) => {
      if (service !== 'workingDirectory') return undefined
      if (options.withoutWorkingDirectory) return undefined
      return { get: () => options.cwd ?? directory }
    },
    on(event, handler) {
      const list = listeners.get(event) ?? []
      list.push(handler)
      listeners.set(event, list)
      return () => {}
    },
  }

  apply(ctx, { directory, includeGitFacts: options.includeGitFacts ?? false, ...options.config })

  const agent = {
    session: { id: options.sessionId ?? 'session-1' },
    steered: [],
    steer(message) {
      this.steered.push(message)
    },
  }

  return {
    directory,
    agent,
    invoke: (rawInput, target = agent) => commands.get(COMMAND).handler({ agent: target, rawInput, attachments: [], commandId: 'c1', signal: new AbortController().signal }),
    section: (target = agent) => section.text({ agent: target }),
    emit: (event, payload) => {
      for (const handler of listeners.get(event) ?? []) handler(payload)
    },
    turnEnd: (session = { id: agent.session.id }) => {
      for (const handler of listeners.get('session/event') ?? []) handler(session, { type: 'turn/end' })
    },
    files: () => readdirSync(directory).filter(name => name.endsWith('.md')),
    read: name => readFileSync(join(directory, name), 'utf8'),
  }
}

function cleanup(host) {
  if (host.directory.includes('dsh-handoff-test-')) rmSync(host.directory, { recursive: true, force: true })
}

test('writes a scaffold, steers the focus, and activates the protocol', async (t) => {
  const host = createHost()
  t.after(() => cleanup(host))

  const result = await host.invoke('fix the login redirect')
  assert.equal(result.kind, 'success')

  const names = host.files()
  assert.equal(names.length, 1)
  assert.match(names[0], /^\d{4}-\d{2}-\d{2}-\d{4}-fix-the-login-redirect-[a-z0-9]{4}\.md$/u)
  assert.match(result.text, new RegExp(names[0].replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'))

  const document = host.read(names[0])
  assert.match(document, /^# Handoff — /u)
  assert.match(document, /re-check the branch, the working tree, open pull requests/u)
  assert.match(document, /## Session facts/u)
  assert.match(document, /## Next session focus\n\nfix the login redirect/u)
  assert.match(document, /Keep everything above this line/u)
  assert.match(document, /dsh-plugin-handoff 0\.1\.0/u)

  assert.equal(host.agent.steered.length, 1)
  assert.equal(host.agent.steered[0].content[0].text, 'fix the login redirect')
  assert.deepEqual(host.agent.steered[0].source, { kind: 'user' })

  const protocol = host.section()
  assert.match(protocol, /write the document, not the work/u)
  assert.ok(protocol.includes(names[0]), 'protocol names the exact file')
  assert.match(protocol, /The next session will focus on: fix the login redirect/u)
  assert.match(protocol, /Redact secrets/u)
  assert.match(protocol, /Do not start the next session/u)
})

test('without a focus it asks the user exactly one question', async (t) => {
  const host = createHost()
  t.after(() => cleanup(host))

  const result = await host.invoke('')
  assert.equal(result.kind, 'success')
  assert.match(result.text, /will ask what the next session is for/u)

  const document = host.read(host.files()[0])
  assert.match(document, /_Not stated yet/u)
  assert.equal(host.agent.steered[0].content[0].text, 'Write a handoff document for the next session.')
  assert.match(host.section(), /Ask the user exactly one `ask_user_question`/u)
})

test('the protocol retires after two turn ends', async (t) => {
  const host = createHost()
  t.after(() => cleanup(host))

  await host.invoke('next thing')
  assert.match(host.section(), /Handoff/u)
  host.turnEnd()
  assert.match(host.section(), /Handoff/u)
  host.turnEnd()
  assert.equal(host.section(), '')
})

test('other sessions and unknown events are unaffected', async (t) => {
  const host = createHost()
  t.after(() => cleanup(host))

  await host.invoke('next thing')
  assert.equal(host.section({ session: { id: 'session-2' } }), '')
  host.turnEnd({ id: 'session-2' })
  assert.match(host.section(), /Handoff/u)
})

test('help writes nothing', async (t) => {
  const host = createHost()
  t.after(() => cleanup(host))

  const result = await host.invoke('help')
  assert.equal(result.kind, 'success')
  assert.match(result.text, /writes a handoff document/u)
  assert.equal(host.files().length, 0)
  assert.equal(host.agent.steered.length, 0)
  assert.equal(host.section(), '')
})

test('a relative directory config is ignored and falls back to the temp default', async () => {
  const config = normalizeConfig({ directory: 'relative/dir' })
  assert.equal(config.directory, '')
  assert.equal(normalizeConfig({ directory: '/absolute/dir' }).directory, '/absolute/dir')
})

test('two handoffs in the same minute never collide', async (t) => {
  const host = createHost()
  t.after(() => cleanup(host))

  await host.invoke('same focus')
  await host.invoke('same focus')
  const files = host.files()
  assert.equal(files.length, 2)
  assert.notEqual(files[0], files[1])
})

test('git facts appear when the workspace is a repository', async (t) => {
  const host = createHost({ cwd: process.cwd(), includeGitFacts: true })
  t.after(() => cleanup(host))

  await host.invoke('ship it')
  const document = host.read(host.files()[0])
  if (document.includes('not a git repository')) {
    t.skip('workspace is not a git checkout')
    return
  }
  assert.match(document, /\| Git \| `[^`]+` at `[0-9a-f]{7,}` — /u)
})

test('a rejected steer still reports the written file', async (t) => {
  const host = createHost()
  t.after(() => cleanup(host))
  host.agent.steer = () => { throw new Error('inbox closed') }

  const result = await host.invoke('next thing')
  assert.equal(result.kind, 'error')
  assert.match(result.text, /could not reach the agent/u)
  assert.match(result.text, /inbox closed/u)
  assert.equal(host.files().length, 1)
})

test('disposing the agent drops the pending state', async (t) => {
  const host = createHost()
  t.after(() => cleanup(host))
  await host.invoke('next thing')
  assert.match(host.section(), /Handoff/u)

  host.emit('agent/disposed', { agent: host.agent })
  assert.equal(host.section(), '')
})

test('pure helpers stay stable', () => {
  const date = new Date(2026, 11, 13, 17, 20, 11)
  assert.equal(stamp(date), '2026-12-13-1720')
  // The runner's zone is arbitrary; the offset must be present but not fixed.
  assert.match(humanTime(date), /^Dec 13, 2026, 17:20:11 GMT[+-]\d{1,2}(?::\d{2})?$/u)
  assert.equal(slugOf('Fix the login redirect'), 'fix-the-login-redirect')
  assert.equal(slugOf('修复登录跳转'), 'handoff')
  assert.equal(slugOf(''), 'handoff')
  assert.equal(slugOf('--weird--'), 'weird')
})
