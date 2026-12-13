#!/usr/bin/env node
/**
 * Dependency-free manifest and packaging checks.
 *
 * Run with `node scripts/check-package.js` (also `npm run check`). The script
 * fails on the packaging mistakes that are invisible until a user installs the
 * bundle: a manifest field the plugin manager reads, a localized file that does
 * not exist, a `meta.detail` document that is more than one image, or a `files`
 * entry pointing at nothing.
 */

import { readFileSync, existsSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const failures = []
const check = (condition, message) => {
  if (!condition) failures.push(message)
}

const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'))
const manifest = readJson('package.json')

check(manifest.name === 'dsh-plugin-grill', 'package.json: name must be dsh-plugin-grill')
check(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(manifest.version), 'package.json: version must be semver')
check(manifest.type === 'module', 'package.json: type must be module')
check(manifest.main === './lib/index.js', 'package.json: main must be ./lib/index.js')
check(manifest.dsh?.bundle?.patch === './cordis.patch.yml', 'package.json: dsh.bundle.patch must be ./cordis.patch.yml')
check(typeof manifest.dsh?.compatibility?.dsh === 'string', 'package.json: dsh.compatibility.dsh is required')
check(manifest.engines?.dsh !== undefined, 'package.json: engines.dsh is required')
check(manifest.exports?.['./icon'] === './icon.svg', 'package.json: export ./icon must resolve to ./icon.svg')
check(manifest.exports?.['./locale/*.json'] !== undefined, 'package.json: export ./locale/*.json is required')

for (const entry of manifest.files ?? []) {
  check(existsSync(join(root, entry)), `package.json: files entry "${entry}" does not exist`)
}

const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')
check(patch.includes('name: dsh-plugin-grill'), 'cordis.patch.yml: row name must be dsh-plugin-grill')
check(patch.includes('id: grill-me'), 'cordis.patch.yml: row id must be grill-me')

for (const locale of ['en', 'zh']) {
  const path = join(root, 'locale', `${locale}.json`)
  check(existsSync(path), `locale/${locale}.json is missing`)
  if (!existsSync(path)) continue
  const { meta } = readJson(`locale/${locale}.json`)
  check(typeof meta?.title === 'string' && meta.title.trim() !== '', `locale/${locale}.json: meta.title is required`)
  check(typeof meta?.description === 'string' && meta.description.length > 80, `locale/${locale}.json: meta.description must explain the feature`)
  const detail = meta?.detail
  check(typeof detail === 'string' && detail.endsWith('.md'), `locale/${locale}.json: meta.detail must name a .md document`)
  if (typeof detail === 'string') {
    check(existsSync(join(root, detail)), `locale/${locale}.json: ${detail} does not exist`)
    if (existsSync(join(root, detail))) {
      const lines = readFileSync(join(root, detail), 'utf8').split('\n').filter(line => line.trim() !== '')
      check(lines.length === 1 && /^!\[[^\]]*\]\([^)]*\.svg\)$/u.test(lines[0]),
        `${detail}: must contain exactly one image line`)
      const image = lines[0]?.match(/\(([^)]*\.svg)\)/u)?.[1]
      check(image !== undefined && existsSync(join(root, dirname(detail), image)),
        `${detail}: referenced image is missing`)
    }
  }
}

const icon = join(root, 'icon.svg')
check(existsSync(icon), 'icon.svg is missing')
if (existsSync(icon)) {
  const svg = readFileSync(icon, 'utf8')
  check(svg.includes('viewBox="0 0 36 36"'), 'icon.svg: viewBox must be 0 0 36 36')
  check(!/<(script|style|text|foreignObject|image)\b/u.test(svg), 'icon.svg: must be self-contained geometry')
  check(statSync(icon).size <= 256 * 1024, 'icon.svg: must stay under 256 KiB')
}

const source = readFileSync(join(root, 'lib', 'index.js'), 'utf8')
check(!/from\s+['"]@deepseek-ai\//u.test(source), 'lib/index.js: must not import @deepseek-ai packages at runtime')
check(source.includes("export const inject = ['commands', 'systemPrompt']"), 'lib/index.js: inject declaration changed unexpectedly')

if (failures.length > 0) {
  console.error(`check-package: ${failures.length} problem(s)`)
  for (const failure of failures) console.error(`  - ${failure}`)
  process.exit(1)
}

console.log('check-package: manifest, patch, locales, detail documents, icon, and imports look consistent')
