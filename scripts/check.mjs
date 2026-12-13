#!/usr/bin/env node
/**
 * Repository-wide checks for every plugin in `plugins/`.
 *
 * Usage: node scripts/check.mjs   (also `npm run check`)
 *
 * Fails on the packaging mistakes that only surface after a user installs a
 * bundle: a manifest field the plugin manager reads, a localized file that does
 * not exist, a `meta.detail` document that is more than one image, a `files`
 * entry pointing at nothing, or a runtime `@deepseek-ai/*` import that would
 * resolve to a stale copy in a profile.
 *
 * No dependencies, so CI can run it on a bare Node image.
 */

import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const failures = []
let assertions = 0

const fail = (message) => { failures.push(message) }
const check = (condition, message) => {
  assertions += 1
  if (!condition) fail(message)
}

const readJson = path => JSON.parse(readFileSync(join(root, path), 'utf8'))
const pluginNames = readdirSync(join(root, 'plugins')).filter(name => existsSync(join(root, 'plugins', name, 'package.json')))

if (pluginNames.length === 0) fail('plugins/: no bundle directories found')

const rootLicense = readFileSync(join(root, 'LICENSE'), 'utf8')
const rootReadme = readFileSync(join(root, 'README.md'), 'utf8')

for (const name of pluginNames) {
  const dir = `plugins/${name}`
  const where = `${dir}/package.json`
  const manifest = readJson(where)

  check(manifest.name === `dsh-plugin-${name}`, `${where}: name should be dsh-plugin-${name} (found ${manifest.name})`)
  check(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(manifest.version), `${where}: version must be semver`)
  check(manifest.private === true, `${where}: private must be true (personal plugins are never published)`)
  check(manifest.type === 'module', `${where}: type must be module`)
  check(manifest.main === './lib/index.js', `${where}: main must be ./lib/index.js`)
  check(manifest.types === './lib/index.d.ts', `${where}: types must be ./lib/index.d.ts`)
  check(existsSync(join(root, dir, 'lib', 'index.js')), `${dir}/lib/index.js is missing`)
  check(existsSync(join(root, dir, 'lib', 'index.d.ts')), `${dir}/lib/index.d.ts is missing`)

  check(manifest.dsh?.bundle?.patch === './cordis.patch.yml', `${where}: dsh.bundle.patch must be ./cordis.patch.yml`)
  check(typeof manifest.dsh?.compatibility?.dsh === 'string', `${where}: dsh.compatibility.dsh is required`)
  check(manifest.engines?.dsh !== undefined, `${where}: engines.dsh is required`)
  check(manifest.engines?.node !== undefined, `${where}: engines.node is required`)
  check(manifest.repository?.directory === dir, `${where}: repository.directory must be ${dir}`)

  check(manifest.exports?.['./icon'] === './icon.svg', `${where}: export ./icon must resolve to ./icon.svg`)
  check(manifest.exports?.['./locale/*.json'] !== undefined, `${where}: export ./locale/*.json is required`)

  for (const entry of manifest.files ?? []) {
    const path = join(root, dir, entry)
    check(existsSync(path), `${dir}: files entry "${entry}" does not exist`)
  }
  for (const required of ['lib', 'locale', 'cordis.patch.yml', 'icon.svg', 'README.md']) {
    check((manifest.files ?? []).includes(required), `${dir}: files must include "${required}"`)
  }

  const patchPath = join(root, dir, 'cordis.patch.yml')
  if (existsSync(patchPath)) {
    const patch = readFileSync(patchPath, 'utf8')
    check(patch.includes(`name: ${manifest.name}`), `${dir}/cordis.patch.yml: the inserted row must name ${manifest.name}`)
    check(/id: [a-z][a-z0-9-]*/u.test(patch), `${dir}/cordis.patch.yml: the inserted row needs an id`)
  }

  for (const locale of ['en', 'zh']) {
    const localePath = join(root, dir, 'locale', `${locale}.json`)
    check(existsSync(localePath), `${dir}/locale/${locale}.json is missing`)
    if (!existsSync(localePath)) continue
    const { meta } = JSON.parse(readFileSync(localePath, 'utf8'))
    check(typeof meta?.title === 'string' && meta.title.trim() !== '', `${dir}/locale/${locale}.json: meta.title is required`)
    check(typeof meta?.description === 'string' && meta.description.length > 120, `${dir}/locale/${locale}.json: meta.description must explain the feature, usage, and limits`)
    const detail = meta?.detail
    check(typeof detail === 'string' && detail.endsWith('.md'), `${dir}/locale/${locale}.json: meta.detail must name a .md document`)
    if (typeof detail !== 'string' || !detail.endsWith('.md')) continue
    const detailPath = join(root, dir, detail)
    check(existsSync(detailPath), `${dir}/${detail} does not exist`)
    if (!existsSync(detailPath)) continue
    const lines = readFileSync(detailPath, 'utf8').split('\n').filter(line => line.trim() !== '')
    check(lines.length === 1 && /^!\[[^\]]*\]\([^)]*\.svg\)$/u.test(lines[0]), `${dir}/${detail}: must contain exactly one image line`)
    const image = lines[0]?.match(/\(([^)]*\.svg)\)/u)?.[1]
    check(image !== undefined && existsSync(join(root, dir, dirname(detail), image)), `${dir}/${detail}: referenced image is missing`)
  }

  const iconPath = join(root, dir, 'icon.svg')
  check(existsSync(iconPath), `${dir}/icon.svg is missing`)
  if (existsSync(iconPath)) {
    const svg = readFileSync(iconPath, 'utf8')
    check(svg.includes('viewBox="0 0 36 36"'), `${dir}/icon.svg: viewBox must be 0 0 36 36`)
    check(!/<(script|style|text|foreignObject|image)\b/u.test(svg), `${dir}/icon.svg: must be self-contained geometry`)
    check(statSync(iconPath).size <= 256 * 1024, `${dir}/icon.svg: must stay under 256 KiB`)
  }

  const sourcePath = join(root, dir, 'lib', 'index.js')
  if (existsSync(sourcePath)) {
    const source = readFileSync(sourcePath, 'utf8')
    check(!/from\s+['"]@deepseek-ai\//u.test(source), `${dir}/lib/index.js: must not import @deepseek-ai packages at runtime`)
    check(/export const inject = \[/u.test(source), `${dir}/lib/index.js: must declare its injected services`)
    check(/export function apply\(/u.test(source), `${dir}/lib/index.js: must export apply()`)
  }

  check(existsSync(join(root, dir, 'README.md')), `${dir}/README.md is missing`)
  check(existsSync(join(root, dir, 'README.zh.md')), `${dir}/README.zh.md is missing`)
  check(existsSync(join(root, dir, 'CHANGELOG.md')), `${dir}/CHANGELOG.md is missing`)

  const licensePath = join(root, dir, 'LICENSE')
  check(existsSync(licensePath), `${dir}/LICENSE is missing (copy of the repository license)`)
  if (existsSync(licensePath)) {
    check(readFileSync(licensePath, 'utf8') === rootLicense, `${dir}/LICENSE must match the repository license`)
  }

  const testDir = join(root, dir, 'test')
  check(existsSync(testDir), `${dir}/test/ is missing`)
  if (existsSync(testDir)) {
    const suites = readdirSync(testDir).filter(file => file.endsWith('.test.mjs'))
    check(suites.length > 0, `${dir}/test/: no *.test.mjs suite found`)
  }

  check(rootReadme.includes(`plugins/${name}/`), `README.md: the plugin catalog does not link plugins/${name}/`)
}

if (existsSync(join(root, 'plugins', 'grill-me', 'scripts'))) {
  fail('plugins/grill/scripts: per-plugin checkers moved to the repository root (scripts/check.mjs)')
}

if (failures.length > 0) {
  console.error(`check: ${failures.length} problem(s) across ${pluginNames.length} plugin(s)`)
  for (const message of failures) console.error(`  - ${message}`)
  process.exit(1)
}

console.log(`check: ${pluginNames.length} plugin(s) OK — ${pluginNames.join(', ')} (${assertions} assertions)`)
