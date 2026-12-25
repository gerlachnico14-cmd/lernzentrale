// Bestätigt ohne Anmeldung, dass das Inhalte-Repository nicht öffentlich sichtbar ist.
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const inhalte = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'inhalte')
const adresse = execFileSync('git', ['-C', inhalte, 'remote', 'get-url', '--push', 'origin'], { encoding: 'utf8' }).trim()
const name = /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/.exec(adresse)?.[1]
if (!name) throw new Error('Kein GitHub-Repository eingetragen.')

// Ein privates Repository meldet GitHub Fremden als „nicht gefunden“. Alles andere gilt als nicht bestätigt.
const antwort = await fetch(`https://api.github.com/repos/${name}`, { headers: { 'User-Agent': 'node' } })
if (antwort.status !== 404) {
  console.error(
    antwort.status === 200
      ? `STOPP: ${name} ist ÖFFENTLICH. Nichts hochladen.`
      : `STOPP: Nicht bestätigt, GitHub antwortet mit ${antwort.status}.`,
  )
  process.exit(1)
}
console.log(`${name} ist ohne Anmeldung nicht sichtbar.`)
