import { describe, expect, it } from 'vitest'
import { kalender } from '../src/daten/kalender'
import type { Plan, Plantag } from '../src/daten/lernplan'

const tag = (datum: Date, rest: Partial<Plantag> = {}): Plantag => ({ datum, klausuren: [], module: [], minuten: 140, menge: 1, ...rest })
const modultag = (modul: 'rewe' | 'wi', rest: Partial<Plantag['module'][number]> = {}) => ({ modul, wiederholungen: 0, klausurMorgen: false, themen: [], ...rest })
const plan: Plan = {
  ausblick: [],
  tage: [
    tag(new Date(2027, 0, 10)),
    tag(new Date(2027, 0, 11), { minuten: 0, menge: 0 }),
    tag(new Date(2027, 0, 12), { module: [modultag('rewe', { probeklausur: { id: 'x', titel: 'P', minuten: 150 } }), modultag('wi')] }),
    tag(new Date(2027, 0, 13), { module: [modultag('rewe'), modultag('wi')] }),
  ],
}
const klausuren = {
  rewe: { beginn: '2027-01-25T14:00', ende: '2027-01-25T16:00', raum: '9-131', hinweis: 'Taschenrechner; Lineal, Stift und noch ein recht langer Hinweis über mehrere Wörter für die Prüfung' },
  fp: { beginn: '2027-01-05T10:00' },
}
const ics = kalender(plan, klausuren, '17:30', new Date(2027, 0, 10, 18), 'https://beispiel.test/')
const flach = ics.replace(/\r\n /g, '')

describe('Kalenderdatei', () => {
  it('enthält künftige Lerntage und Klausuren, aber keine freien und vergangenen', () => {
    expect([...flach.matchAll(/UID:(.*)@/g)].map((m) => m[1])).toEqual(['lernen-2027-01-12', 'lernen-2027-01-13', 'klausur-rewe'])
    expect(flach).toContain('SUMMARY:Lernen: Probeklausur Rechnungswesen')
    expect(flach).toContain('SUMMARY:Lernen: Rechnungswesen\\, Wirtschaftsinformatik')
    expect(flach).toContain('LOCATION:9-131')
  })

  it('schreibt Zeiten als Weltzeit und rundet die Dauer auf Viertelstunden', () => {
    const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '')
    expect(flach).toContain(`DTSTART:${utc(new Date(2027, 0, 12, 17, 30))}`)
    expect(flach).toContain(`DTEND:${utc(new Date(2027, 0, 12, 20, 0))}`)
    expect(flach).toContain(`DTSTART:${utc(new Date(2027, 0, 25, 14))}`)
  })

  it('erinnert 10 Minuten vor dem Lernen, einen Tag und zwei Stunden vor der Klausur', () => {
    expect([...flach.matchAll(/TRIGGER:(.*)\r/g)].map((m) => m[1])).toEqual(['-PT10M', '-PT10M', '-PT1440M', '-PT120M'])
  })

  it('hält das Format ein: Zeilenlänge, Zeilenende, Sonderzeichen', () => {
    for (const zeile of ics.split('\r\n')) expect(new TextEncoder().encode(zeile).length).toBeLessThanOrEqual(75)
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
    expect(flach).toContain('DESCRIPTION:Taschenrechner\\; Lineal\\, Stift')
    expect(flach.match(/^BEGIN:/gm)?.length).toBe(flach.match(/^END:/gm)?.length)
  })
})
