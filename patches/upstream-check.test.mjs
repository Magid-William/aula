import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tmpdir } from 'node:os'
import { detect, featureList } from './upstream-check.mjs'

// Los dos parches que quedan son `always`: uno cubre una norma de un tercero (OpenCode Go) y el otro el canal de
// actualización del fork. Las features con marcadores (`multiline`, `code`) se retiraron en la 0.2.9, cuando upstream
// las implementó: ver PATCH.md. Estas pruebas fijan esa tabla y el contrato del comprobador.

test('unknown keys throw', () => {
  assert.throws(() => detect(tmpdir(), 'nope'), /unknown feature/)
})

test('the feature table names the patch for each remaining feature', () => {
  assert.deepEqual(featureList(), [
    { key: 'opencode-session', issue: null, patch: '30-opencode-session.patch', name: 'OpenCode Go session header', always: true },
    { key: 'channel', issue: null, patch: '90-fork-channel.patch', name: 'Fork update channel and signing key', always: true }
  ])
})

test('every listed patch exists in patches/ and no retired patch is listed', async () => {
  const { readdirSync } = await import('node:fs')
  const files = new Set(readdirSync(new URL('.', import.meta.url)))
  for (const f of featureList()) assert.ok(files.has(f.patch), `${f.patch} is missing`)
  assert.equal(files.has('10-multiline-69.patch'), false)
  assert.equal(files.has('20-code-highlight-67.patch'), false)
})
