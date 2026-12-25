// Nimmt PDFs aus Lerninhalte/ und arbeitsdaten/entpackt/ in inhalte/dateien/ und dateien.json auf.
// Liest die Unterlagen nur. Bereits vergebene IDs und Namen bleiben immer bestehen.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const wurzel = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const inhalte = join(wurzel, 'inhalte')
const verzeichnis = join(inhalte, 'dateien.json')
const ORDNER = {
  Rechnungswesen: 'rewe',
  'Fortgeschrittene Programmierung': 'fp',
  'Algorithmen und Datenstrukturen': 'algo',
  Computernetzwerke: 'netze',
  Wirtschaftsmathematik: 'wima',
  Wirtschaftsinformatik: 'wi',
}

const lies = (pfad, sonst) => (existsSync(pfad) ? JSON.parse(readFileSync(pfad, 'utf8')) : sonst)
const alt = lies(verzeichnis, { dateien: [] }).dateien
/** Ausschlüsse, schöne Namen und Gruppen, je Pfad in den Unterlagen */
const regeln = lies(join(inhalte, 'regeln.json'), { ausschluss: [], namen: {}, gruppen: {} })

const nfc = (s) => s.normalize('NFC')
const slug = (s) =>
  nfc(s)
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

function* pdfs(ordner) {
  if (!existsSync(ordner)) return
  for (const e of readdirSync(ordner, { withFileTypes: true })) {
    const pfad = join(ordner, e.name)
    if (e.isDirectory()) yield* pdfs(pfad)
    else if (e.name.toLowerCase().endsWith('.pdf')) yield pfad
  }
}

const PDFINFO = process.env.PDFINFO ?? 'pdfinfo'
const seitenzahl = (pfad) => Number(/^Pages:\s+(\d+)/m.exec(execFileSync(PDFINFO, [pfad], { encoding: 'latin1', stdio: ['ignore', 'pipe', 'ignore'] }))?.[1])

const nachHerkunft = new Map(alt.map((d) => [d.herkunft, d]))
const ids = new Set(alt.map((d) => d.id))
const pruefwerte = new Map(alt.map((d) => [d.pruefwert, d]))
const neu = []
const uebersprungen = []

const quellen = [
  [join(wurzel, 'Lerninhalte'), ''],
  [join(wurzel, 'arbeitsdaten', 'entpackt'), 'ZIP: '],
]
for (const [basis, vorsatz] of quellen) {
  for (const pfad of pdfs(basis)) {
    const rel = relative(basis, pfad)
    const modul = ORDNER[rel.split(sep)[0]]
    if (!modul) continue
    const herkunft = vorsatz + nfc(rel.split(sep).join('/'))
    if (regeln.ausschluss.some((a) => herkunft === a)) {
      uebersprungen.push(`${herkunft} (Regel)`)
      continue
    }
    const daten = readFileSync(pfad)
    const pruefwert = createHash('sha256').update(daten).digest('hex').slice(0, 16)
    let d = nachHerkunft.get(herkunft)
    if (d?.pruefwert === pruefwert && existsSync(join(inhalte, d.pfad))) continue
    const gleich = pruefwerte.get(pruefwert)
    if (!d && gleich) {
      uebersprungen.push(`${herkunft} (gleich wie ${gleich.id})`)
      continue
    }
    if (!d) {
      const stamm = `${modul}-${slug(basename(pfad, '.pdf')).slice(0, 48).replace(/-$/, '')}`
      let id = stamm
      for (let i = 2; ids.has(id); i++) id = `${stamm}-${i}`
      ids.add(id)
      d = { id, modul, name: '', pfad: `dateien/${modul}/${id}.pdf`, seiten: 0, gruppe: 'skript', herkunft, pruefwert }
      neu.push(d)
    }
    d.pruefwert = pruefwert
    const ziel = join(inhalte, d.pfad)
    mkdirSync(dirname(ziel), { recursive: true })
    copyFileSync(pfad, ziel)
    d.seiten = seitenzahl(ziel)
    if (!d.seiten) throw new Error(`Seitenzahl nicht lesbar: ${herkunft}`)
    pruefwerte.set(pruefwert, d)
  }
}

const dateien = [...alt, ...neu]
for (const d of dateien) {
  d.name = regeln.namen[d.herkunft] ?? (d.name || nfc(basename(d.herkunft, '.pdf')).replace(/_+/g, ' ').trim())
  d.gruppe = regeln.gruppen[d.herkunft] ?? (d.herkunft.includes('/Klausuren/') ? 'klausur' : 'skript')
}
dateien.sort((a, b) => a.modul.localeCompare(b.modul) || a.name.localeCompare(b.name, 'de', { numeric: true }))
writeFileSync(verzeichnis, JSON.stringify({ dateien }, null, 1) + '\n')

const mb = dateien.reduce((s, d) => s + statSync(join(inhalte, d.pfad)).size, 0) / 1048576
console.log(`${dateien.length} PDFs, ${dateien.reduce((s, d) => s + d.seiten, 0)} Seiten, ${mb.toFixed(0)} MB. Neu: ${neu.length}`)
for (const u of uebersprungen) console.log(`übersprungen: ${u}`)
