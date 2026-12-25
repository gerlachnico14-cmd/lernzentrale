// Nachgebautes GitHub zum Durchklicken auf diesem PC. Hält alles nur im Arbeitsspeicher.
// Aufruf: node scripts/fake-github.mjs, App dazu mit VITE_GITHUB_API=http://127.0.0.1:8787 bauen.
// Steuerung: /_test/aus, /_test/an, /_test/abgelaufen, /_test/gueltig, /_test/oeffentlich, /_test/privat, /_test/konflikt, /_test/stand, /_test/neu (Inhalte neu einlesen)
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FakeGithub, SCHLUESSEL } from '../test/fakeGithub.mjs'

const inhalte = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'inhalte')
const git = new FakeGithub()
function einlesen() {
  for (const e of readdirSync(inhalte, { recursive: true, withFileTypes: true })) {
    const pfad = join(e.parentPath, e.name)
    const rel = relative(inhalte, pfad).split(sep).join('/')
    if (e.isFile() && !rel.startsWith('.git/')) git.lege(rel, readFileSync(pfad))
  }
}
einlesen()

const KOPF = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, accept, x-github-api-version',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
}
const schalter = {
  aus: () => (git.offline = true),
  an: () => (git.offline = false),
  abgelaufen: () => (git.schluessel = 'anderer'),
  gueltig: () => (git.schluessel = SCHLUESSEL),
  oeffentlich: () => (git.privat = false),
  privat: () => (git.privat = true),
  konflikt: () => {
    let n = 2
    git.vorSchreiben = () => (n-- > 0 ? 409 : undefined)
  },
  stand: () => {},
  neu: einlesen,
}

createServer(async (anfrage, antwort) => {
  if (anfrage.method === 'OPTIONS') return antwort.writeHead(204, KOPF).end()
  const befehl = /^\/_test\/(\w+)$/.exec(anfrage.url)?.[1]
  if (befehl) {
    schalter[befehl]?.()
    const lernstand = [...git.dateien.keys()].filter((p) => p.startsWith('lernstand/'))
    const zeilen = Object.fromEntries(lernstand.map((p) => [p, git.text(p).trim().split('\n').length]))
    return antwort
      .writeHead(200, { ...KOPF, 'Content-Type': 'application/json' })
      .end(JSON.stringify({ offline: git.offline, privat: git.privat, zeilen, anfragen: git.anfragen.length, letzte: git.anfragen.slice(-8) }))
  }
  if (git.offline) return anfrage.destroy()
  let rumpf = ''
  for await (const teil of anfrage) rumpf += teil
  const a = git.bearbeite(anfrage.method, anfrage.url, anfrage.headers, rumpf)
  antwort.writeHead(a.status, { ...KOPF, 'Content-Type': 'application/json' }).end(Buffer.isBuffer(a.body) ? a.body : JSON.stringify(a.body))
}).listen(8787, '127.0.0.1', () => console.log(`${git.dateien.size} Dateien, http://127.0.0.1:8787`))
