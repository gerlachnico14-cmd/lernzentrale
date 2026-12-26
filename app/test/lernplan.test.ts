import { describe, expect, it } from 'vitest'
import { Inhalte } from '../src/daten/inhalte'
import { blockStand, lernplan, tagName, type Plan } from '../src/daten/lernplan'
import { Lernstand } from '../src/daten/lernstand'
import type { Eintrag, Ereignis, EreignisInhalt } from '../src/daten/typen'

const JETZT = new Date(2026, 11, 28, 9)
const klausuren = {
  rewe: { beginn: '2027-01-15T14:00' },
  fp: { beginn: '2027-01-16T10:30' },
  wima: { beginn: '2027-01-24T08:00' },
  wi: { beginn: '2027-01-24T10:30' },
}
let lfd = 0
const ereignis = (zeit: Date, inhalt: EreignisInhalt): Ereignis => ({ ...inhalt, id: `e${++lfd}`, geraet: 'pc', zeit: zeit.toISOString() }) as Ereignis

function thema(modul: string, id: string, karten: number, fragen: number, aufgaben: number): Eintrag[] {
  const basis = { thema: id, version: 1, quellen: [], herkunft: 'unterlagen' as const }
  const nr = (n: number) => String(n + 1).padStart(3, '0')
  return [
    ...Array.from({ length: karten }, (_, i) => ({ ...basis, id: `${modul}-${id}-k-${nr(i)}`, typ: 'karte' as const, vorne: '', hinten: '' })),
    ...Array.from({ length: fragen }, (_, i) => ({ ...basis, id: `${modul}-${id}-q-${nr(i)}`, typ: 'offen' as const, frage: '', loesung: '' })),
    ...Array.from({ length: aufgaben }, (_, i) => ({ ...basis, id: `${modul}-${id}-a-${nr(i)}`, typ: 'aufgabe' as const, titel: '', frage: '', tipps: [], loesung: '' })),
  ]
}
const probe = (modul: string, n: number): Eintrag => ({
  id: `${modul}-klausur-p-00${n}`, typ: 'klausur', thema: 'klausur', version: 1, quellen: [], herkunft: 'unterlagen', titel: `P${n}`, minuten: 120, hilfsmittel: '', aufgaben: [],
})

const MODULE = ['rewe', 'fp', 'wima', 'wi'] as const
const inhalte = new Inhalte([
  ...MODULE.map((m) => ({ sha: '', pfad: `${m}/themen.json`, daten: { modul: m, themen: [{ id: 'selten', titel: 'S', gewicht: 1 }, { id: 'wichtig', titel: 'W', gewicht: 3 }] } })),
  ...MODULE.flatMap((m) => [
    { sha: '', pfad: `${m}/selten.json`, daten: { format: 1, modul: m, thema: 'selten', eintraege: thema(m, 'selten', 20, 10, 1) } },
    { sha: '', pfad: `${m}/wichtig.json`, daten: { format: 1, modul: m, thema: 'wichtig', eintraege: thema(m, 'wichtig', 60, 20, 4) } },
    { sha: '', pfad: `${m}/klausur.json`, daten: { format: 1, modul: m, thema: 'klausur', eintraege: [probe(m, 1), probe(m, 2), probe(m, 3)] } },
  ]),
])
const annahme = ereignis(new Date(2026, 11, 20), { art: 'status', eintraege: inhalte.eintraege.map((e) => e.id), status: 'angenommen' })

function plane(ereignisse: Ereignis[] = [], jetzt = JETZT, einstellung?: Parameters<typeof lernplan>[4]): Plan {
  const alle = [annahme, ...ereignisse]
  const mitternacht = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate()).toISOString()
  const morgen = new Lernstand(alle.filter((e) => e.zeit < mitternacht), klausuren)
  return lernplan(inhalte, morgen, new Lernstand(alle, klausuren), jetzt, einstellung)
}
const karten = (p: Plan, tag: number) => p.tage[tag].neu.flatMap((n) => n.karten)

describe('Lernplan', () => {
  const plan = plane()

  it('reicht von heute bis zur letzten Klausur und kennt die Klausurtage', () => {
    expect(plan.tage).toHaveLength(28)
    expect(plan.tage[0].datum).toEqual(new Date(2026, 11, 28))
    expect(plan.tage[18].klausuren).toEqual(['rewe'])
    expect(plan.tage[27].klausuren).toEqual(['wima', 'wi'])
  })

  it('hält die Lernzeit und die Grenze für neue Karten ein', () => {
    for (const t of plan.tage) {
      expect(t.neu.flatMap((n) => n.karten).length).toBeLessThanOrEqual(50)
      if (!t.probeklausur) expect(t.minuten).toBeLessThanOrEqual(165)
    }
    const kurz = plane([], JETZT, { minuten: 60, neuProTag: 10 })
    for (const t of kurz.tage) {
      expect(t.neu.flatMap((n) => n.karten).length).toBeLessThanOrEqual(10)
      if (!t.probeklausur) expect(t.minuten).toBeLessThanOrEqual(70)
    }
  })

  it('plant jeden Eintrag höchstens einmal und nie nach seiner Klausur', () => {
    const gesehen = new Set<string>()
    const ende = { rewe: 18, fp: 19, wima: 27, wi: 27 } as Record<string, number>
    plan.tage.forEach((t, tag) => {
      const ids = [...t.neu.flatMap((n) => n.karten), ...t.bloecke.flatMap((b) => [...b.fragen, ...b.aufgaben]), ...(t.probeklausur ? [t.probeklausur.id] : [])]
      for (const id of ids) {
        expect(gesehen.has(id)).toBe(false)
        gesehen.add(id)
        expect(tag).toBeLessThan(ende[id.split('-')[0]])
      }
    })
  })

  it('bringt am Tag vor der Klausur keine neuen Karten dieses Moduls', () => {
    expect(karten(plan, 17).filter((id) => id.startsWith('rewe'))).toEqual([])
  })

  it('beginnt mit den wichtigen Themen', () => {
    for (const id of karten(plan, 0)) expect(id).toContain('-wichtig-')
    expect(plan.tage[0].bloecke.length).toBeGreaterThan(0)
    for (const b of plan.tage[0].bloecke) expect(b.thema).toBe('wichtig')
  })

  it('legt zwei Probeklausuren je Modul, höchstens eine am Tag und keine auf einen Klausurtag', () => {
    const tage = plan.tage.flatMap((t, i) => (t.probeklausur ? [{ tag: i, ...t.probeklausur }] : []))
    for (const m of MODULE) expect(tage.filter((t) => t.modul === m).map((t) => t.id)).toEqual([`${m}-klausur-p-001`, `${m}-klausur-p-002`])
    for (const t of tage) expect(plan.tage[t.tag].klausuren).toEqual([])
  })

  it('lässt den heutigen Plan stehen, während man ihn abarbeitet, und zählt mit', () => {
    const block = plan.tage[0].bloecke[0]
    const heute = [
      ...karten(plan, 0).slice(0, 30).map((eintrag) => ereignis(new Date(2026, 11, 28, 8), { art: 'karte', eintrag, note: 3 })),
      ...block.fragen.slice(0, 2).map((eintrag) => ereignis(new Date(2026, 11, 28, 8, 30), { art: 'quiz', eintrag, richtig: true })),
    ]
    expect(plane(heute)).toEqual(plan)
    expect(blockStand(block, new Lernstand(heute), JETZT).fragen).toEqual({ fertig: 2, gesamt: block.fragen.length })
  })

  it('gibt allen Modulen einen ähnlichen Anteil, auch denen mit später Klausur', () => {
    const knapp = plane([], JETZT, { minuten: 100 })
    const anteile = knapp.ausblick.map((a) => 1 - a.uebungenOffen / a.uebungen)
    expect(Math.min(...anteile)).toBeGreaterThan(0.2)
    expect(Math.max(...anteile) - Math.min(...anteile)).toBeLessThan(0.35)
    for (const a of knapp.ausblick) expect(a.themenOffen).toEqual([])
  })

  it('übt jedes Thema höchstens einmal am Tag und erst nach seinen ersten Karten', () => {
    const begonnen = new Set<string>()
    for (const t of plan.tage) {
      for (const id of t.neu.flatMap((n) => n.karten)) begonnen.add(id.replace(/-k-.*/, ''))
      const themen = t.bloecke.map((b) => `${b.modul}-${b.thema}`)
      expect(new Set(themen).size).toBe(themen.length)
      for (const x of themen.filter((x) => x.endsWith('wichtig'))) expect(begonnen).toContain(x)
    }
  })

  it('holt Verpasstes nach, statt es zu streichen', () => {
    const spaeter = plane([], new Date(2026, 11, 30, 9))
    expect(karten(spaeter, 0)[0]).toBe(karten(plan, 0)[0])
    expect(karten(spaeter, 0).length).toBeGreaterThanOrEqual(karten(plan, 0).length)
  })

  it('lässt richtig Beantwortetes weg und plant Falsches erneut ein', () => {
    const [a, b] = plan.tage[0].bloecke[0].fragen
    const gestern = new Date(2026, 11, 27, 10)
    const neu = plane([ereignis(gestern, { art: 'quiz', eintrag: a, richtig: true }), ereignis(gestern, { art: 'quiz', eintrag: b, richtig: false })])
    const alle = neu.tage.flatMap((t) => t.bloecke.flatMap((x) => x.fragen))
    expect(alle).not.toContain(a)
    expect(alle).toContain(b)
  })

  it('sagt, was nicht mehr hineinpasst', () => {
    const wenig = plane([], JETZT, { minuten: 30 })
    const rewe = wenig.ausblick.find((a) => a.modul === 'rewe')!
    expect(rewe.karten).toBe(60)
    expect(rewe.kartenSelten).toBe(20)
    expect(rewe.kartenOffen + rewe.uebungenOffen).toBeGreaterThan(0)
    const geplant = wenig.tage.flatMap((t) => t.neu.filter((n) => n.modul === 'rewe').flatMap((n) => n.karten)).length
    expect(geplant + rewe.kartenOffen).toBe(rewe.karten)
  })

  it('legt das Skript auf den Tag der ersten neuen Karten, bis es gelesen ist', () => {
    const skript: Eintrag = {
      id: 'rewe-wichtig-s-001', typ: 'skript', thema: 'wichtig', version: 1, quellen: [], herkunft: 'unterlagen', kernpunkte: [],
      abschnitte: [{ titel: 'T', text: 'wort '.repeat(600), folie: '', quellen: [] }],
    }
    inhalte.eintraege.push(skript)
    try {
      const frei = ereignis(new Date(2026, 11, 20), { art: 'status', eintraege: [skript.id], status: 'angenommen' })
      const mit = plane([frei])
      const tag = mit.tage.findIndex((t) => t.neu.some((n) => n.karten.some((k) => k.startsWith('rewe-wichtig-'))))
      expect(mit.tage.flatMap((t, d) => t.lesen.map((s) => [d, s.id, s.minuten]))).toEqual([[tag, skript.id, 6]])
      for (const t of mit.tage) if (!t.probeklausur) expect(t.minuten).toBeLessThanOrEqual(165)
      const gelesen = plane([frei, ereignis(new Date(2026, 11, 27), { art: 'gelesen', eintrag: skript.id })])
      expect(gelesen.tage.flatMap((t) => t.lesen)).toEqual([])
      expect(plane().tage.flatMap((t) => t.lesen)).toEqual([])
    } finally {
      inhalte.eintraege.pop()
    }
  })

  it('lässt freie Tage frei und schiebt fällige Wiederholungen weiter', () => {
    const gelernt = karten(plan, 0).slice(0, 5).map((eintrag) => ereignis(new Date(2026, 11, 27, 8), { art: 'karte', eintrag, note: 4 }))
    const ohne = plane(gelernt)
    const tag = ohne.tage.findIndex((t, i) => i > 0 && (t.probeklausur || t.wiederholungen > 0))
    const datum = ohne.tage[tag].datum
    const frei = plane(gelernt, JETZT, { ausnahmen: new Map([[tagName(datum), 0]]) })
    expect(frei.tage[tag]).toMatchObject({ zeit: 0, minuten: 0, wiederholungen: 0, neu: [], bloecke: [], lesen: [] })
    expect(frei.tage[tag].probeklausur).toBeUndefined()
    expect(frei.tage[tag + 1].wiederholungen).toBeGreaterThanOrEqual(ohne.tage[tag].wiederholungen)
    expect(frei.tage.filter((t) => t.probeklausur)).toHaveLength(ohne.tage.filter((t) => t.probeklausur).length)
  })

  it('kennt eine eigene Lernzeit für das Wochenende und einzelne Tage', () => {
    const p = plane([], JETZT, { minuten: 60, wochenende: 200, ausnahmen: new Map([['2026-12-30', 120]]) })
    // 28.12. ist ein Montag, 2. und 3.1. sind Samstag und Sonntag.
    expect(p.tage.slice(0, 8).map((t) => t.zeit)).toEqual([60, 60, 120, 60, 60, 200, 200, 60])
    expect(plane([], JETZT, { minuten: 60 }).tage[5].zeit).toBe(60)
    for (const t of plane([], JETZT, { wochenende: 0 }).tage) if ([0, 6].includes(t.datum.getDay())) expect(t.minuten).toBe(0)
  })

  it('zieht Schwachstellen vor und wiederholt dort auch Aufgaben mit Tipps', () => {
    const erster = (p: Plan, id: string) => p.tage.findIndex((t) => t.bloecke.some((b) => b.modul === 'rewe' && b.thema === id))
    const mitTipps = ereignis(new Date(2026, 11, 27), { art: 'aufgabe', eintrag: 'rewe-selten-a-001', ergebnis: 'tipps' })
    const ohne = plane([mitTipps])
    const mit = plane([mitTipps], JETZT, { schwach: new Set(['rewe/selten']) })
    expect(erster(mit, 'selten')).toBeLessThan(erster(ohne, 'selten'))
    const aufgaben = (p: Plan) => p.tage.flatMap((t) => t.bloecke.flatMap((b) => b.aufgaben))
    expect(aufgaben(ohne)).not.toContain('rewe-selten-a-001')
    expect(aufgaben(mit)).toContain('rewe-selten-a-001')
  })

  it('ist leer ohne kommende Klausur', () => {
    expect(plane([], new Date(2027, 1, 20)).tage).toEqual([])
  })
})
