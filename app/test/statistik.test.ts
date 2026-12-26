import { describe, expect, it } from 'vitest'
import { Inhalte } from '../src/daten/inhalte'
import { Lernstand } from '../src/daten/lernstand'
import { statistik } from '../src/daten/statistik'
import type { Eintrag, Ereignis, EreignisInhalt } from '../src/daten/typen'

const JETZT = new Date(2027, 0, 10, 20)
const basis = { version: 1, quellen: [], herkunft: 'unterlagen' as const }
const karte = (id: string, thema: string): Eintrag => ({ ...basis, id, typ: 'karte', thema, vorne: '', hinten: '' })
const frage = (id: string, thema: string): Eintrag => ({ ...basis, id, typ: 'offen', thema, frage: '', loesung: '' })
const inhalte = new Inhalte([
  { sha: '', pfad: 'rewe/themen.json', daten: { modul: 'rewe', themen: [{ id: 'bilanz', titel: 'Bilanz', gewicht: 3 }, { id: 'guv', titel: 'GuV', gewicht: 1 }] } },
  { sha: '', pfad: 'rewe/bilanz.json', daten: { format: 1, modul: 'rewe', thema: 'bilanz', eintraege: [karte('rewe-bilanz-k-001', 'bilanz'), karte('rewe-bilanz-k-002', 'bilanz'), frage('rewe-bilanz-q-001', 'bilanz')] } },
  { sha: '', pfad: 'rewe/guv.json', daten: { format: 1, modul: 'rewe', thema: 'guv', eintraege: [frage('rewe-guv-q-001', 'guv')] } },
  {
    sha: '',
    pfad: 'rewe/klausur.json',
    daten: {
      format: 1,
      modul: 'rewe',
      thema: 'klausur',
      eintraege: [
        {
          ...basis, id: 'rewe-klausur-p-001', typ: 'klausur', thema: 'klausur', titel: 'P', minuten: 60, hilfsmittel: '',
          aufgaben: [{ titel: 'A', teile: [{ nr: '1', thema: 'guv', punkte: 4, frage: '', loesung: '', loesungVon: 'claude', quellen: [] }] }],
        },
      ],
    },
  },
])
let lfd = 0
const e = (tag: number, stunde: number, minute: number, inhalt: EreignisInhalt, geraet = 'pc'): Ereignis =>
  ({ ...inhalt, id: `s${++lfd}`, geraet, zeit: new Date(2027, 0, tag, stunde, minute).toISOString() }) as Ereignis
const annahme = e(1, 0, 0, { art: 'status', eintraege: inhalte.eintraege.map((x) => x.id), status: 'angenommen' })
const timer = (tag: number, stunde: number, minute: number, minuten: number) =>
  e(tag, stunde, minute, { art: 'lernzeit', minuten, ende: new Date(2027, 0, tag, stunde, minute).toISOString() })
const quiz = (richtig: boolean, eintrag = 'rewe-bilanz-q-001'): EreignisInhalt => ({ art: 'quiz', eintrag, richtig })
const rechne = (liste: Ereignis[]) => statistik(inhalte, [annahme, ...liste], new Lernstand([annahme, ...liste]), JETZT)
const thema = (liste: Ereignis[], id: string) => rechne(liste).themen.find((t) => t.thema === id)!

describe('Schwachstellen', () => {
  it('nennt eine Quote erst ab vier Antworten', () => {
    const drei = [1, 2, 3].map((m) => e(9, 10, m, quiz(false)))
    expect(thema(drei, 'bilanz')).toMatchObject({ antworten: 3, schwach: false })
    expect(thema(drei, 'bilanz').quote).toBeUndefined()
    expect(thema([...drei, e(9, 10, 4, quiz(true))], 'bilanz')).toMatchObject({ antworten: 4, quote: 0.25, schwach: true })
  })

  it('zählt nur die letzten 20 Antworten, damit Geübtes nicht schwach bleibt', () => {
    const liste = [...Array.from({ length: 10 }, (_, i) => e(8, 10, i, quiz(false))), ...Array.from({ length: 20 }, (_, i) => e(9, 10, i, quiz(true)))]
    expect(thema(liste, 'bilanz')).toMatchObject({ antworten: 20, quote: 1, schwach: false })
  })

  it('wertet Karten erst ab der Wiederholung an einem späteren Tag', () => {
    const k = (tag: number, minute: number, note: 1 | 2 | 3 | 4) => e(tag, 9, minute, { art: 'karte', eintrag: 'rewe-bilanz-k-001', note })
    const liste = [k(5, 0, 1), k(5, 1, 1), k(5, 2, 3), k(6, 0, 3), k(7, 0, 2), k(8, 0, 1), k(9, 0, 4)]
    expect(thema(liste, 'bilanz')).toMatchObject({ antworten: 4, quote: 2.5 / 4, karten: 2, gelernt: 1 })
  })

  it('ordnet Klausurteile ihrem Thema zu und lässt Zurückgenommenes weg', () => {
    const falsch = e(9, 9, 3, quiz(false, 'rewe-guv-q-001'))
    const liste = [
      ...[0, 1, 2].map((m) => e(9, 9, m, quiz(true, 'rewe-guv-q-001'))),
      falsch,
      e(9, 9, 4, { art: 'zurueck', ereignis: falsch.id }),
      e(9, 12, 0, { art: 'klausur', eintrag: 'rewe-klausur-p-001', minuten: 60, punkte: { 1: 2 } }),
    ]
    expect(thema(liste, 'guv')).toMatchObject({ antworten: 4, quote: 3.5 / 4 })
  })

  it('stellt die wichtigste Lücke nach vorn', () => {
    const liste = [
      ...[0, 1, 2, 3].map((m) => e(9, 9, m, quiz(false, 'rewe-guv-q-001'))),
      ...[0, 1, 2, 3].map((m) => e(9, 10, m, quiz(m > 1))),
    ]
    expect(rechne(liste).schwach.map((t) => t.thema)).toEqual(['bilanz', 'guv'])
  })
})

describe('Lernzeit', () => {
  const heute = (liste: Ereignis[]) => rechne(liste).tage.at(-1)!

  it('misst den Abstand zwischen Antworten, aber keine langen Pausen', () => {
    // 10:00 bis 10:04 am Stück, danach eine Stunde Pause
    expect(heute([e(10, 10, 0, quiz(true)), e(10, 10, 4, quiz(true)), e(10, 11, 10, quiz(true))])).toMatchObject({ minuten: 5, antworten: 3 })
  })

  it('zählt Timer, Antworten und zweites Gerät nicht doppelt', () => {
    const liste = [
      e(10, 10, 1, quiz(true)),
      e(10, 10, 5, quiz(true)),
      e(10, 10, 6, quiz(true), 'tablet'),
      timer(10, 10, 25, 25),
    ]
    expect(heute(liste).minuten).toBe(25)
  })

  it('teilt Lernzeit über Mitternacht auf beide Tage auf', () => {
    const { tage } = rechne([timer(10, 0, 10, 30)])
    expect(tage.slice(-2).map((t) => t.minuten)).toEqual([20, 10])
  })

  it('begrenzt eine liegen gelassene Probeklausur', () => {
    expect(heute([e(10, 18, 0, { art: 'klausur', eintrag: 'rewe-klausur-p-001', minuten: 900, punkte: {} })]).minuten).toBe(75)
  })
})
