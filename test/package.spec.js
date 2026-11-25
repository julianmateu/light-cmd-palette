import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'

// These checks run in Node, not in a browser. They guard package.json fields
// that npm users depend on.

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))

test('main points to the module that exports initializeCommandPalette', async () => {
  const entry = await import(pathToFileURL(resolve(root, pkg.main)).href)

  expect(typeof entry.initializeCommandPalette).toBe('function')
})

test('author does not publish an email address', () => {
  expect(pkg.author).not.toContain('@')
})
