import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { expect, it } from 'vitest'

// Die App lädt die Stile aus „katex“, die Formeln selbst baut „rehype-katex“ mit seiner eigenen Kopie.
// Bei verschiedenen Versionen passen die Klassennamen nicht zusammen, und Tiefgestelltes wird nicht kleiner.
it('Formeln und Formelstile kommen aus derselben KaTeX-Version', () => {
  const hier = createRequire(import.meta.url)
  const dort = createRequire(hier.resolve('rehype-katex'))
  const version = (r: NodeJS.Require) => JSON.parse(readFileSync(r.resolve('katex/package.json'), 'utf8')).version
  expect(version(dort)).toBe(version(hier))
})
