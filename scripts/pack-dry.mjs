#!/usr/bin/env node
/**
 * Pack every plugin with `npm pack --dry-run --json` and assert the entries a
 * working bundle must ship. Catches `files` arrays that look right in the
 * manifest but drop a locale, the patch, or the icon from the tarball.
 *
 * Usage: npm run pack:dry
 */

import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const plugins = JSON.parse(execFileSync(process.execPath, [join(root, 'scripts', 'list-plugins.mjs')], { encoding: 'utf8' }))

const REQUIRED = ['package.json', 'cordis.patch.yml', 'icon.svg', 'lib/index.js', 'lib/index.d.ts', 'locale/en.json', 'locale/zh.json', 'docs/DETAIL.md', 'README.md']

let failed = 0
for (const plugin of plugins) {
  const cwd = join(root, 'plugins', plugin)
  const output = execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd, encoding: 'utf8' })
  const [packed] = JSON.parse(output)
  const paths = new Set(packed.files.map(file => file.path))
  const missing = REQUIRED.filter(path => !paths.has(path))
  const kb = (packed.size / 1024).toFixed(1)

  if (missing.length > 0) {
    failed += 1
    console.error(`pack:dry ${plugin}: missing ${missing.join(', ')}`)
    continue
  }
  if (packed.files.some(file => file.path.startsWith('test/'))) {
    failed += 1
    console.error(`pack:dry ${plugin}: test/ must not ship in the tarball`)
    continue
  }
  console.log(`pack:dry ${plugin}: ${packed.entryCount} files, ${kb} kB`)
}

if (failed > 0) process.exit(1)
