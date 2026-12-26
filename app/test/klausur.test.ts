import { describe, expect, it } from 'vitest'
import { erreicht, nachThemen, restzeit, summe, teileVon, uhr } from '../src/daten/klausur'
import { Lernstand } from '../src/daten/lernstand'
import type { Ereignis, Klausurteil, Probeklausur } from '../src/daten/typen'

const teil = (nr: string, thema: string, punkte: number): Klausurteil => ({ nr, thema, punkte, frage: 'f', loesung: 'l', loesungVon: 'claude', quellen: [] })
const klausur: Probeklausur = {
  id: 'rewe-klausur-p-001',
  typ: 'klausur',
  thema: 'klausur',
  version: 1,
  herkunft: 'unterlagen',
  quellen: [],
  titel: 'Probe',
  minuten: 120,
  hilfsmittel: 'keine',
  aufgaben: [
    { titel: 'A1', teile: [teil('1a', 'bilanz', 6), teil('1b', 'guv', 4)] },
    { titel: 'A2', teile: [teil('2', 'bilanz', 10)] },
  ],
}

describe('Probeklausur', () => {
  it('zählt Punkte, höchstens die möglichen, und nur vorhandene Teile', () => {
    expect(summe(teileVon(klausur))).toBe(20)
    expect(erreicht(klausur, { '1a': 4.5, '2': 99, alt: 7 })).toBe(14.5)
  })

  it('zeigt das schwächste Thema zuerst', () => {
    expect(nachThemen(klausur, { '1a': 6, '1b': 1, '2': 8 })).toEqual([
      { thema: 'guv', erreicht: 1, moeglich: 4 },
      { thema: 'bilanz', erreicht: 14, moeglich: 16 },
    ])
  })

  it('rechnet die Restzeit aus dem Beginn, also auch nach einem Neustart', () => {
    const v = { beginn: '2027-01-10T10:00:00.000Z', antworten: {}, punkte: {} }
    expect(restzeit(klausur, v, Date.parse('2027-01-10T10:00:01.000Z'))).toBe(7199)
    expect(restzeit(klausur, v, Date.parse('2027-01-10T12:00:30.000Z'))).toBe(-30)
    expect(uhr(7199)).toBe('1:59:59')
    expect(uhr(-30)).toBe('00:30')
  })
})

describe('Lernstand für Aufgaben und Probeklausuren', () => {
  const e = (zeit: string, geraet: string, inhalt: object) => ({ ...inhalt, id: zeit + geraet, geraet, zeit }) as Ereignis
  const verlauf = [
    e('2027-01-10T10:00:00.000Z', 'pc', { art: 'aufgabe', eintrag: 'rewe-a-a-001', ergebnis: 'nicht' }),
    e('2027-01-11T10:00:00.000Z', 'tablet', { art: 'aufgabe', eintrag: 'rewe-a-a-001', ergebnis: 'allein' }),
    e('2027-01-12T10:00:00.000Z', 'pc', { art: 'klausur', eintrag: klausur.id, minuten: 100, punkte: { '1a': 3 } }),
    e('2027-01-13T10:00:00.000Z', 'tablet', { art: 'klausur', eintrag: klausur.id, minuten: 90, punkte: { '1a': 5 } }),
  ]

  it('nimmt das letzte Ergebnis je Aufgabe und behält alle Klausurversuche beider Geräte', () => {
    for (const liste of [verlauf, [...verlauf].reverse()]) {
      const stand = new Lernstand(liste)
      expect(stand.aufgaben.get('rewe-a-a-001')?.ergebnis).toBe('allein')
      expect(stand.klausurErgebnisse.get(klausur.id)?.map((v) => v.punkte['1a'])).toEqual([3, 5])
    }
  })
})
