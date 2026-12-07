// Minimal ESM resolver so node's built-in test runner can import the app's TypeScript
// (extensionless relative imports and the "@/" alias). No build step or extra dependency.
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const candidates = (base) => [base, `${base}.ts`, path.join(base, 'index.ts')]

export function resolve(specifier, context, next) {
  let base
  if (specifier.startsWith('@/')) base = path.join(root, 'src', specifier.slice(2))
  else if (specifier.startsWith('.') && context.parentURL?.startsWith('file:'))
    base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier)
  const hit = base && candidates(base).find((p) => existsSync(p) && /\.[a-z]+$/.test(p))
  return hit ? next(pathToFileURL(hit).href, context) : next(specifier, context)
}
