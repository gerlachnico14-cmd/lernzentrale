import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { gleicheAb } from '../src/daten/abgleich'
import { exportiere, importiere } from '../src/daten/backup'
import { Github, type FehlerArt } from '../src/daten/github'
import { Lernstand } from '../src/daten/lernstand'
import { Speicher } from '../src/daten/speicher'
import type { Ereignis, Note } from '../src/daten/typen'
import { FakeGithub, SCHLUESSEL } from './fakeGithub.mjs'

let lfd = 0
let github: FakeGithub

/** Ein Gerät mit eigenem Speicher, das über das nachgebaute GitHub abgleicht. */
async function geraet(name: string, schluessel = SCHLUESSEL) {
  const speicher = await Speicher.oeffne(`${name}-${++lfd}`)
  const id = `${name}-${lfd}`
  return {
    id,
    speicher,
    async lerne(eintrag: string, note: Note, zeit: string) {
      const e: Ereignis = { art: 'karte', eintrag, note, id: crypto.randomUUID(), geraet: id, zeit }
      await speicher.schreibeEigene([e], `${zeit.slice(0, 10)}.jsonl`)
      return e
    },
    abgleich: () =>
      gleicheAb({
        speicher,
        geraet: id,
        geraetName: name,
        github: new Github({ besitzer: 'x', repo: 'y', schluessel }, github.holen, 'https://fake.test'),
        warte: async () => {},
      }),
    async stand() {
      const s = new Lernstand(await speicher.alleEreignisse(), { rewe: { beginn: '2027-01-25T14:00' } })
      return [...s.karten].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, v.due.toISOString(), v.reps])
    },
  }
}

const fehlerart = (art: FehlerArt) => expect.objectContaining({ art })

beforeEach(() => {
  github = new FakeGithub()
  github.lege('module.json', { klausuren: {} })
})

describe('Abgleich zwischen Geräten', () => {
  it('führt gleichzeitiges Lernen auf zwei Geräten zusammen', async () => {
    const pc = await geraet('pc')
    const tablet = await geraet('tablet')
    await pc.lerne('rewe-a-k-001', 3, '2026-12-28T09:00:00.000Z')
    await tablet.lerne('rewe-a-k-001', 1, '2026-12-28T09:00:30.000Z')
    await tablet.lerne('rewe-a-k-002', 4, '2026-12-28T09:01:00.000Z')

    await Promise.all([pc.abgleich(), tablet.abgleich()])
    await pc.abgleich()
    await tablet.abgleich()

    expect(await pc.stand()).toEqual(await tablet.stand())
    expect(await pc.speicher.alleEreignisse()).toHaveLength(3)
    expect(await pc.speicher.offene()).toEqual({})
  })

  it('schreibt nur in eigene Dateien', async () => {
    const pc = await geraet('pc')
    const tablet = await geraet('tablet')
    await pc.lerne('rewe-a-k-001', 3, '2026-12-28T09:00:00.000Z')
    await pc.abgleich()
    const vorher = github.text(`lernstand/${pc.id}/2026-12-28.jsonl`)
    await tablet.abgleich()
    await tablet.lerne('rewe-a-k-001', 3, '2026-12-28T10:00:00.000Z')
    await tablet.abgleich()
    expect(github.text(`lernstand/${pc.id}/2026-12-28.jsonl`)).toBe(vorher)
    expect(github.anfragen.filter((a) => a.startsWith('PUT')).at(-1)).toContain(tablet.id)
  })

  it('versucht es nach einem abgelehnten Hochladen erneut', async () => {
    const pc = await geraet('pc')
    await pc.lerne('rewe-a-k-001', 3, '2026-12-28T09:00:00.000Z')
    let ablehnungen = 3
    github.vorSchreiben = () => (ablehnungen-- > 0 ? 409 : undefined)
    await pc.abgleich()
    expect(await pc.speicher.offene()).toEqual({})
    expect(github.text(`lernstand/${pc.id}/2026-12-28.jsonl`)).toContain('rewe-a-k-001')
  })

  it('behält alles, wenn das Hochladen dauerhaft scheitert', async () => {
    const pc = await geraet('pc')
    await pc.lerne('rewe-a-k-001', 3, '2026-12-28T09:00:00.000Z')
    github.vorSchreiben = () => 409
    await expect(pc.abgleich()).rejects.toEqual(fehlerart('konflikt'))
    expect(await pc.speicher.offene()).toEqual({ '2026-12-28.jsonl': 1 })
    github.vorSchreiben = undefined
    await pc.abgleich()
    expect(await pc.speicher.offene()).toEqual({})
  })

  it('übersteht eine Verbindung, die mitten im Hochladen abbricht', async () => {
    const pc = await geraet('pc')
    const tablet = await geraet('tablet')
    await pc.lerne('rewe-a-k-001', 3, '2026-12-28T09:00:00.000Z')
    // GitHub hat gespeichert, die Antwort kommt aber nicht mehr an.
    github.vorSchreiben = () => {
      github.offline = true
      return undefined
    }
    await expect(pc.abgleich()).rejects.toEqual(fehlerart('netz'))
    expect(await pc.speicher.offene()).toEqual({ '2026-12-28.jsonl': 1 })

    github.offline = false
    github.vorSchreiben = undefined
    await pc.lerne('rewe-a-k-002', 3, '2026-12-28T09:05:00.000Z')
    await pc.abgleich()
    await tablet.abgleich()
    expect(await tablet.speicher.alleEreignisse()).toHaveLength(2)
    expect(await tablet.stand()).toEqual(await pc.stand())
  })

  it('verliert keine Antwort, die während des Hochladens dazukommt', async () => {
    const pc = await geraet('pc')
    await pc.lerne('rewe-a-k-001', 3, '2026-12-28T09:00:00.000Z')
    let einmal = true
    const holen = github.holen
    github.holen = async (url: string, init?: RequestInit) => {
      const antwort = await holen(url, init)
      if (init?.method === 'PUT' && einmal) {
        einmal = false
        await pc.lerne('rewe-a-k-002', 3, '2026-12-28T09:00:01.000Z')
      }
      return antwort
    }
    await pc.abgleich()
    expect(await pc.speicher.offene()).toEqual({ '2026-12-28.jsonl': 1 })
    await pc.abgleich()
    expect(github.text(`lernstand/${pc.id}/2026-12-28.jsonl`)?.trim().split('\n')).toHaveLength(2)
  })

  it('lädt den ganzen Lernstand wieder hoch, wenn das Repository neu angelegt wurde', async () => {
    const pc = await geraet('pc')
    const tablet = await geraet('tablet')
    await pc.lerne('rewe-a-k-001', 3, '2026-12-28T09:00:00.000Z')
    await pc.lerne('rewe-a-k-002', 3, '2026-12-29T09:00:00.000Z')
    await tablet.lerne('rewe-a-k-001', 1, '2026-12-29T10:00:00.000Z')
    for (const g of [pc, tablet, pc]) await g.abgleich()

    github = new FakeGithub()
    github.lege('module.json', { klausuren: {} })
    for (const g of [pc, tablet]) await g.abgleich()

    const neu = await geraet('neu')
    await neu.abgleich()
    expect(await neu.stand()).toEqual(await pc.stand())
    expect(await neu.speicher.alleEreignisse()).toHaveLength(3)
  })

  it('ergänzt die eigene Datei, wenn im Repository ein älterer Stand liegt', async () => {
    const pc = await geraet('pc')
    const pfad = `lernstand/${pc.id}/2026-12-28.jsonl`
    await pc.lerne('rewe-a-k-001', 3, '2026-12-28T09:00:00.000Z')
    await pc.abgleich()
    const alt = github.text(pfad)!
    await pc.lerne('rewe-a-k-002', 3, '2026-12-28T09:01:00.000Z')
    await pc.abgleich()

    github.lege(pfad, alt)
    await pc.abgleich()
    expect(github.text(pfad)?.trim().split('\n')).toHaveLength(2)

    const schreiben = () => github.anfragen.filter((a) => a.startsWith('PUT')).length
    const vorher = schreiben()
    await pc.abgleich()
    expect(schreiben()).toBe(vorher)
  })

  it('meldet einen abgelaufenen Schlüssel und behält den Lernstand', async () => {
    const pc = await geraet('pc', 'abgelaufen')
    await pc.lerne('rewe-a-k-001', 3, '2026-12-28T09:00:00.000Z')
    await expect(pc.abgleich()).rejects.toEqual(fehlerart('schluessel'))
    expect(await pc.speicher.alleEreignisse()).toHaveLength(1)
    expect(await pc.speicher.offene()).toEqual({ '2026-12-28.jsonl': 1 })
  })

  it('weigert sich bei einem öffentlichen Repository', async () => {
    github.privat = false
    const pc = await geraet('pc')
    await pc.lerne('rewe-a-k-001', 3, '2026-12-28T09:00:00.000Z')
    await expect(pc.abgleich()).rejects.toEqual(fehlerart('oeffentlich'))
    expect(github.anfragen.some((a) => a.startsWith('PUT'))).toBe(false)
  })

  it('kommt mit einem ganz leeren Repository zurecht', async () => {
    github.dateien.clear()
    const pc = await geraet('pc')
    await pc.lerne('rewe-a-k-001', 3, '2026-12-28T09:00:00.000Z')
    await pc.abgleich()
    expect(github.dateien.size).toBe(1)
  })
})

describe('Inhalte', () => {
  it('holt nur, was sich geändert hat, und entfernt Gelöschtes', async () => {
    github.lege('rewe/a.json', { eintraege: [1] })
    github.lege('rewe/b.json', { eintraege: [1] })
    const pc = await geraet('pc')
    expect((await pc.abgleich()).inhalteGeaendert).toBe(true)

    github.anfragen.length = 0
    expect((await pc.abgleich()).inhalteGeaendert).toBe(false)
    expect(github.anfragen.filter((a) => a.includes('/blobs/'))).toHaveLength(0)

    github.lege('rewe/a.json', { eintraege: [1, 2] })
    github.dateien.delete('rewe/b.json')
    github.anfragen.length = 0
    await pc.abgleich()
    expect(github.anfragen.filter((a) => a.includes('/blobs/'))).toHaveLength(1)
    expect((await pc.speicher.alleInhalte()).map((d) => d.pfad).sort()).toEqual(['module.json', 'rewe/a.json'])
  })

  it('überspringt eine kaputte Datei und meldet sie', async () => {
    github.lege('rewe/kaputt.json', '{ "eintraege": [')
    github.lege('rewe/gut.json', { eintraege: [] })
    const pc = await geraet('pc')
    const ergebnis = await pc.abgleich()
    expect(ergebnis.fehlerhaft).toEqual(['rewe/kaputt.json'])
    expect((await pc.speicher.alleInhalte()).map((d) => d.pfad)).toContain('rewe/gut.json')
  })
})

describe('Backup', () => {
  it('stellt den Lernstand auf einem neuen Gerät wieder her und lädt ihn hoch', async () => {
    const alt = await geraet('alt')
    await alt.lerne('rewe-a-k-001', 3, '2026-12-28T09:00:00.000Z')
    await alt.lerne('rewe-a-k-002', 1, '2026-12-28T09:01:00.000Z')
    const text = await exportiere(alt.speicher)

    const neu = await geraet('neu')
    expect(await importiere(neu.speicher, text)).toHaveLength(2)
    expect(await neu.stand()).toEqual(await alt.stand())
    expect(await importiere(neu.speicher, text)).toHaveLength(0)

    await neu.abgleich()
    const drittes = await geraet('drittes')
    await drittes.abgleich()
    expect(await drittes.stand()).toEqual(await alt.stand())
  })

  it('enthält nie den Zugangsschlüssel', async () => {
    const pc = await geraet('pc')
    await pc.speicher.setze('zugang', { besitzer: 'x', repo: 'y', schluessel: 'github_pat_geheim' })
    await pc.lerne('rewe-a-k-001', 3, '2026-12-28T09:00:00.000Z')
    expect(await exportiere(pc.speicher)).not.toContain('geheim')
  })

  it('lehnt fremde und beschädigte Dateien ab, ohne etwas zu ändern', async () => {
    const pc = await geraet('pc')
    await expect(importiere(pc.speicher, 'kein json')).rejects.toThrow('kein gültiges')
    await expect(importiere(pc.speicher, '{"a":1}')).rejects.toThrow('kein Backup')
    const kaputt = JSON.stringify({ art: 'lernzentrale-backup', format: 1, ereignisse: [{ id: 'x' }] })
    await expect(importiere(pc.speicher, kaputt)).rejects.toThrow('beschädigt')
    expect(await pc.speicher.alleEreignisse()).toHaveLength(0)
  })
})
