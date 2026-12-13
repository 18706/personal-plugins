#!/usr/bin/env node
/**
 * Print the plugin directory names as a JSON array, for CI matrices.
 *
 * Usage: node scripts/list-plugins.mjs
 */

import { readdirSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const plugins = readdirSync(join(root, 'plugins'))
  .filter(name => existsSync(join(root, 'plugins', name, 'package.json')))
  .sort()

process.stdout.write(JSON.stringify(plugins))
