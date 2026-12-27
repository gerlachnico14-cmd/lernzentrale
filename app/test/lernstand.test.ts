import { describe, expect, it } from 'vitest'
import { Lernstand, istFaellig, lernliste, maxAbstand, reihum } from '../src/daten/lernstand'
import { anteil, prozentVon } from '../src/daten/statistik'
import type { Ereignis, EreignisInhalt, Karte, Note } from '../src/daten/typen'

const TAG = 86_400_000
let lfd = 0

function ereignis(zeit: string, inhalt: EreignisInhalt, geraet = 'pc'): Ereignis {
  return { ...inhalt, id: `e${++lfd}`, geraet, zeit } as Ereignis
}
const antwort = (zeit: string, eintrag: string, note: Note, geraet?: string) =>
  ereignis(zeit, { art: 'karte', eintrag, note }, geraet)

function karte(id: string): Karte {
  return { id, typ: 'karte', thema: 't', version: 1, quellen: [], herkunft: 'unterlagen', vorne: 'v', hinten: 'h' }
}

const klausuren = { rewe: { beginn: '2027-01-25T14:00' } }

function bild(stand: Lernstand) {
  return [...stand.karten].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, k]) => [id, k.due.toISOString(), k.stability, k.reps])
}

describe('Wiederholungsplan', () => {
  const verlauf = [
    antwort('2026-12-28T09:00:00.000Z', 'rewe-a-k-001', 3),
    antwort('2026-12-28T09:01:00.000Z', 'rewe-a-k-002', 1, 'tablet'),
    antwort('2026-12-28T09:12:00.000Z', 'rewe-a-k-001', 3, 'tablet'),
    antwort('2026-12-29T18:00:00.000Z', 'rewe-a-k-002', 2),
    antwort('2026-12-31T10:00:00.000Z', 'rewe-a-k-001', 4, 'tablet'),
  ]

  it('ist unabhängig von der Reihenfolge, in der Ereignisse eintreffen', () => {
    const eins = bild(new Lernstand(verlauf, klausuren))
    const zwei = bild(new Lernstand([...verlauf].reverse(), klausuren))
    expect(zwei).toEqual(eins)
    expect(eins).toHaveLength(2)
  })

  it('ergibt schrittweise dasselbe wie komplett neu berechnet', () => {
    const schritt = new Lernstand([], klausuren)
    for (const e of verlauf) expect(schritt.ergaenze(e)).toBe(true)
    expect(bild(schritt)).toEqual(bild(new Lernstand(verlauf, klausuren)))
  })

  it('verlangt Neuberechnung bei Ereignissen aus der Vergangenheit', () => {
    const stand = new Lernstand(verlauf, klausuren)
    expect(stand.ergaenze(antwort('2026-12-28T08:00:00.000Z', 'rewe-a-k-003', 3))).toBe(false)
  })

  it('begrenzt den Abstand auf die halbe Zeit bis zur Klausur', () => {
    const klausur = new Date('2027-01-25T14:00').getTime()
    expect(maxAbstand(klausur - 20 * TAG, klausur)).toBe(10)
    expect(maxAbstand(klausur - 1.5 * TAG, klausur)).toBe(1)
    expect(maxAbstand(klausur + TAG, klausur)).toBe(365)
    expect(maxAbstand(klausur, undefined)).toBe(365)
  })

  it('legt keine Wiederholung hinter die Klausur, solange noch zwei Tage bleiben', () => {
    const klausur = new Date('2027-01-25T14:00').getTime()
    let zeit = new Date('2026-12-28T09:00:00.000Z').getTime()
    const ereignisse: Ereignis[] = []
    let runden = 0
    while (klausur - zeit > 2 * TAG && runden < 100) {
      ereignisse.push(antwort(new Date(zeit).toISOString(), 'rewe-a-k-001', 4))
      const plan = new Lernstand(ereignisse, klausuren).karten.get('rewe-a-k-001')!
      expect(plan.due.getTime()).toBeLessThan(klausur)
      zeit = Math.max(plan.due.getTime(), zeit + 60_000)
      runden++
    }
    // Auch eine immer leichte Karte kommt bis zur Klausur mehrmals dran.
    expect(runden).toBeGreaterThanOrEqual(3)
  })

  it('rechnet nach einer Terminänderung alles neu', () => {
    const lang = [
      antwort('2027-01-01T09:00:00.000Z', 'rewe-a-k-001', 4),
      antwort('2027-01-12T09:00:00.000Z', 'rewe-a-k-001', 4),
    ]
    const vorher = new Lernstand(lang, klausuren).karten.get('rewe-a-k-001')!
    const verschoben = ereignis('2027-01-12T10:00:00.000Z', {
      art: 'termin',
      modul: 'rewe',
      klausur: { beginn: '2027-03-25T14:00' },
    })
    const nachher = new Lernstand([...lang, verschoben], klausuren).karten.get('rewe-a-k-001')!
    expect(vorher.scheduled_days).toBeLessThanOrEqual(6)
    expect(nachher.scheduled_days).toBeGreaterThan(vorher.scheduled_days)
  })

  it('nimmt eine Bewertung zurück', () => {
    const a = antwort('2026-12-28T09:00:00.000Z', 'rewe-a-k-001', 1)
    const z = ereignis('2026-12-28T09:00:05.000Z', { art: 'zurueck', ereignis: a.id })
    expect(new Lernstand([a, z], klausuren).karten.size).toBe(0)
  })
})

describe('Auswahl von Themen', () => {
  it('mischt die Themen reihum und behält die Reihenfolge innerhalb eines Themas', () => {
    expect(reihum(['a1', 'a2', 'a3', 'b1', 'c1', 'c2'], (x) => x[0])).toEqual(['a1', 'b1', 'c1', 'a2', 'c2', 'a3'])
    expect(reihum(['a1', 'a2'], (x) => x[0])).toEqual(['a1', 'a2'])
    expect(reihum([], String)).toEqual([])
  })

  it('zählt gemachte und gekonnte Karten nach der letzten Bewertung, auch nach einer Rücknahme', () => {
    const karten = ['001', '002', '003', '004'].map((n) => karte(`rewe-a-k-${n}`))
    const falsch = antwort('2026-12-29T09:00:00.000Z', 'rewe-a-k-001', 1)
    const alle = [
      antwort('2026-12-28T09:00:00.000Z', 'rewe-a-k-001', 3),
      antwort('2026-12-28T09:01:00.000Z', 'rewe-a-k-002', 4),
      antwort('2026-12-28T09:02:00.000Z', 'rewe-a-k-003', 2),
      falsch,
    ]
    expect(anteil(karten, new Lernstand(alle, klausuren))).toEqual({ gesamt: 4, gemacht: 3, gekonnt: 1 })
    const zurueck = ereignis('2026-12-29T09:01:00.000Z', { art: 'zurueck', ereignis: falsch.id })
    expect(anteil(karten, new Lernstand([...alle, zurueck], klausuren))).toEqual({ gesamt: 4, gemacht: 3, gekonnt: 2 })
  })

  it('zählt Quizfragen nach der letzten Antwort', () => {
    const fragen = ['001', '002', '003'].map((n) => karte(`rewe-a-q-${n}`))
    const quiz = (zeit: string, eintrag: string, richtig: boolean) => ereignis(zeit, { art: 'quiz', eintrag, richtig })
    const stand = new Lernstand([
      quiz('2026-12-28T09:00:00.000Z', 'rewe-a-q-001', false),
      quiz('2026-12-28T10:00:00.000Z', 'rewe-a-q-001', true),
      quiz('2026-12-28T09:01:00.000Z', 'rewe-a-q-002', false),
    ])
    expect(anteil(fragen, stand)).toEqual({ gesamt: 3, gemacht: 2, gekonnt: 1 })
  })

  it('zeigt 0 und 100 Prozent nur, wenn sie genau stimmen', () => {
    expect([prozentVon(0, 300), prozentVon(1, 300), prozentVon(150, 300), prozentVon(299, 300), prozentVon(300, 300), prozentVon(0, 0)]).toEqual([0, 1, 50, 99, 100, 0])
  })
})

describe('Entwürfe und eigene Fassung', () => {
  const alle = [karte('rewe-a-k-001'), karte('rewe-a-k-002'), karte('fp-b-k-001')]
  const jetzt = new Date('2026-12-28T12:00:00.000Z')

  it('nimmt nur angenommene Karten in die Lernliste', () => {
    const stand = new Lernstand([
      ereignis('2026-12-28T08:00:00.000Z', { art: 'status', eintraege: ['rewe-a-k-001', 'rewe-a-k-002', 'fp-b-k-001'], status: 'angenommen' }),
      ereignis('2026-12-28T08:01:00.000Z', { art: 'status', eintraege: ['rewe-a-k-002'], status: 'verworfen' }),
    ])
    expect(lernliste(alle, stand, jetzt).neu.map((k) => k.id)).toEqual(['rewe-a-k-001', 'fp-b-k-001'])
  })

  it('zieht die eigene Fassung einer neueren von Claude vor', () => {
    const stand = new Lernstand([
      ereignis('2026-12-28T08:00:00.000Z', { art: 'bearbeitet', eintrag: 'rewe-a-k-001', felder: { hinten: 'meins' }, basis: 1 }),
    ])
    const neu = { ...karte('rewe-a-k-001'), hinten: 'von Claude', version: 2 }
    expect(stand.fassung(neu).hinten).toBe('meins')
    expect(stand.hatNeuereFassung(neu)).toBe(true)
  })

  it('merkt sich gelesene Skripte und die letzte eigene Erklärung', () => {
    const stand = new Lernstand(
      [
        ereignis('2026-12-28T10:00:00.000Z', { art: 'erklaert', eintrag: 'rewe-a-s-001', text: 'neu', punkte: [0, 2], von: 5 }, 'tablet'),
        ereignis('2026-12-28T09:00:00.000Z', { art: 'erklaert', eintrag: 'rewe-a-s-001', text: 'alt', punkte: [1], von: 5 }),
        ereignis('2026-12-28T08:00:00.000Z', { art: 'gelesen', eintrag: 'rewe-a-s-001' }),
      ],
      klausuren,
    )
    expect(stand.gelesen.has('rewe-a-s-001')).toBe(true)
    expect(stand.erklaert.get('rewe-a-s-001')).toMatchObject({ text: 'neu', punkte: [0, 2], von: 5 })
  })

  it('zeigt Karten mit Tagesabstand ab Tagesbeginn als fällig', () => {
    const stand = new Lernstand([
      antwort('2026-12-28T18:00:00.000Z', 'rewe-a-k-001', 4),
    ], { rewe: { beginn: '2026-12-31T08:00' } })
    const plan = stand.karten.get('rewe-a-k-001')!
    expect(plan.scheduled_days).toBe(1)
    expect(istFaellig(plan, new Date('2026-12-28T20:00:00.000Z'))).toBe(false)
    expect(istFaellig(plan, new Date('2026-12-29T07:00:00.000Z'))).toBe(true)
  })
})
