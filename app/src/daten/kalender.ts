import { tagName, type Plan } from './lernplan'
import { MODULE, type ModulId } from './typen'
import type { Klausuren } from './lernstand'

export const LERNBEGINN = '17:00'

const name = (id: ModulId): string => MODULE.find((m) => m.id === id)!.name
/** Ganze Wochen von Montag bis Sonntag, von der ersten bis zur letzten Woche des Plans. */
export function wochen(plan: Plan): Date[][] {
  const von = plan.tage[0].datum
  const montag = von.getDate() - ((von.getDay() + 6) % 7)
  const tag = (n: number) => new Date(von.getFullYear(), von.getMonth(), montag + n)
  const aus: Date[][] = []
  while (tag(aus.length * 7) <= plan.tage.at(-1)!.datum) aus.push(Array.from({ length: 7 }, (_, i) => tag(aus.length * 7 + i)))
  return aus
}

/** Weltzeit, damit jeder Kalender denselben Zeitpunkt zeigt */
const zeit = (d: Date): string => d.toISOString().replace(/[-:]|\.\d{3}/g, '')
const text = (s: string): string => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n')

/** Zeilen dürfen höchstens 75 Bytes lang sein, danach geht es eingerückt weiter. */
function falte(zeile: string): string {
  const teile: string[] = []
  let teil = ''
  let bytes = 0
  for (const z of zeile) {
    const n = new TextEncoder().encode(z).length
    if (bytes + n > 74) {
      teile.push(teil)
      teil = ''
      bytes = 0
    }
    teil += z
    bytes += n
  }
  return [...teile, teil].join('\r\n ')
}

interface Termin {
  uid: string
  beginn: Date
  ende: Date
  titel: string
  beschreibung: string
  ort?: string
  /** Erinnerung so viele Minuten vorher */
  vorher: number[]
}

/**
 * Lerntage und Klausuren als Kalenderdatei. Eine Web-App ohne eigenen Server kann auf Android nicht
 * zu einer festen Uhrzeit erinnern, der Kalender schon.
 */
export function kalender(plan: Plan, klausuren: Klausuren, uhrzeit: string, jetzt: Date, adresse: string): string {
  const [h, m] = uhrzeit.split(':').map(Number)
  const termine: Termin[] = []
  for (const t of plan.tage) {
    const probe = t.module.find((m) => m.probeklausur)
    const beginn = new Date(t.datum.getFullYear(), t.datum.getMonth(), t.datum.getDate(), h, m)
    if (t.minuten === 0 || beginn <= jetzt) continue
    termine.push({
      uid: `lernen-${tagName(t.datum)}`,
      beginn,
      ende: new Date(beginn.getTime() + Math.max(15, Math.ceil(t.minuten / 15) * 15) * 60_000),
      titel: probe ? `Lernen: Probeklausur ${name(probe.modul)}` : `Lernen: ${t.module.map((m) => name(m.modul)).join(', ')}`,
      beschreibung: `Was heute dran ist, steht in der Lernzentrale: ${adresse}`,
      vorher: [10],
    })
  }
  for (const { id } of MODULE) {
    const k = klausuren[id]
    const beginn = new Date(k?.beginn ?? '')
    if (!k || !(beginn > jetzt)) continue
    termine.push({
      uid: `klausur-${id}`,
      beginn,
      ende: k.ende ? new Date(k.ende) : new Date(beginn.getTime() + 2 * 3_600_000),
      titel: `Klausur ${name(id)}`,
      beschreibung: k.hinweis ?? '',
      ort: k.raum,
      vorher: [24 * 60, 120],
    })
  }
  const zeilen = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Lernzentrale//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Lernzentrale',
    ...termine.flatMap((t) => [
      'BEGIN:VEVENT',
      `UID:${t.uid}@lernzentrale`,
      `DTSTAMP:${zeit(jetzt)}`,
      `SEQUENCE:${Math.floor(jetzt.getTime() / 60_000)}`,
      `DTSTART:${zeit(t.beginn)}`,
      `DTEND:${zeit(t.ende)}`,
      `SUMMARY:${text(t.titel)}`,
      ...(t.beschreibung ? [`DESCRIPTION:${text(t.beschreibung)}`] : []),
      ...(t.ort ? [`LOCATION:${text(t.ort)}`] : []),
      ...t.vorher.flatMap((n) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(t.titel)}`, `TRIGGER:-PT${n}M`, 'END:VALARM']),
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ]
  return zeilen.map(falte).join('\r\n') + '\r\n'
}
