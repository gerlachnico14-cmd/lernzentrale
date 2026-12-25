// Kopiert Zeichentabellen, Ersatzschriften und Bilddecoder von PDF.js nach public/pdfjs,
// damit die App nichts von fremden Servern lädt.
import { cpSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const quelle = join(app, 'node_modules', 'pdfjs-dist')
const ziel = join(app, 'public', 'pdfjs')

mkdirSync(ziel, { recursive: true })
for (const ordner of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(join(quelle, ordner), join(ziel, ordner), { recursive: true })
}
