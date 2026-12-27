import { createEmptyCard, fsrs, State, type Card } from 'ts-fsrs'
import {
  modulVon,
  type Aenderung,
  type Eintrag,
  type Ereignis,
  type Ergebnis,
  type Karte,
  type Klausur,
  type ModulId,
  type Note,
  type Status,
} from './typen'

const TAG = 86_400_000
/** Karten in Lernschritten dürfen so viel früher drankommen, wenn sonst nichts mehr da ist. */
const VORZIEHEN = 20 * 60_000

// Ohne Zufallsanteil, damit jedes Gerät aus denselben Antworten denselben Plan berechnet.
const planer = fsrs({ request_retention: 0.9, enable_fuzz: false, enable_short_term: true })

/** Längster erlaubter Abstand in Tagen: höchstens die halbe Zeit bis zur Klausur. */
export function maxAbstand(zeit: number, klausur: number | undefined): number {
  if (klausur === undefined || klausur <= zeit) return 365
  return Math.max(1, Math.floor((klausur - zeit) / TAG / 2))
}

export function bewerte(karte: Card, zeit: Date, note: Note, klausur?: number): Card {
  const neu = planer.next(karte, zeit, note).card
  const grenze = maxAbstand(zeit.getTime(), klausur)
  if (neu.scheduled_days > grenze) {
    return { ...neu, scheduled_days: grenze, due: new Date(zeit.getTime() + grenze * TAG) }
  }
  return neu
}

export function ordne(a: Ereignis, b: Ereignis): number {
  if (a.zeit !== b.zeit) return a.zeit < b.zeit ? -1 : 1
  if (a.geraet !== b.geraet) return a.geraet < b.geraet ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

export interface QuizStand {
  richtig: number
  falsch: number
  zuletzt: string
  zuletztRichtig: boolean
}

export interface KlausurErgebnis {
  zeit: string
  minuten: number
  punkte: Record<string, number>
}

export interface Bearbeitung {
  felder: Aenderung
  basis: number
}

export type Klausuren = Partial<Record<ModulId, Klausur>>

/** Aus allen Ereignissen berechneter Stand. Gleiche Ereignisse ergeben immer denselben Stand. */
export class Lernstand {
  status = new Map<string, Status>()
  bearbeitet = new Map<string, Bearbeitung>()
  einstellungen = new Map<string, string | number | boolean>()
  seiten = new Map<string, number>()
  karten = new Map<string, Card>()
  /** letzte Bewertung je Karte */
  noten = new Map<string, Note>()
  quiz = new Map<string, QuizStand>()
  /** letztes Ergebnis je Aufgabe */
  aufgaben = new Map<string, { ergebnis: Ergebnis; zeit: string }>()
  /** alle Versuche je Probeklausur, älteste zuerst */
  klausurErgebnisse = new Map<string, KlausurErgebnis[]>()
  /** gelesene Lernskripte mit Zeit */
  gelesen = new Map<string, string>()
  /** letzte eigene Erklärung je Lernskript */
  erklaert = new Map<string, { zeit: string; text: string; punkte: number[]; von: number }>()
  /** erste Bewertung je Karte, für die Tagesgrenze neuer Karten */
  ersteAntwort = new Map<string, string>()
  klausuren: Klausuren
  private letzteZeit = ''

  constructor(ereignisse: readonly Ereignis[], vorgaben: Klausuren = {}) {
    this.klausuren = { ...vorgaben }
    const zurueck = new Set<string>()
    for (const e of ereignisse) if (e.art === 'zurueck') zurueck.add(e.ereignis)
    const gueltig = ereignisse.filter((e) => !zurueck.has(e.id)).sort(ordne)

    // Termine zuerst: Der Wiederholungsplan richtet sich nach dem aktuellen Klausurtermin.
    for (const e of gueltig) {
      if (e.art !== 'termin') continue
      if (e.klausur) this.klausuren[e.modul] = e.klausur
      else delete this.klausuren[e.modul]
    }
    for (const e of gueltig) this.wende(e)
  }

  /**
   * Nimmt ein einzelnes neues Ereignis auf. Gibt false zurück, wenn dafür alles
   * neu berechnet werden muss (Termin geändert, Rücknahme, Ereignis aus der Vergangenheit).
   */
  ergaenze(e: Ereignis): boolean {
    if (e.art === 'termin' || e.art === 'zurueck' || e.zeit < this.letzteZeit) return false
    this.wende(e)
    return true
  }

  private wende(e: Ereignis): void {
    if (e.zeit > this.letzteZeit) this.letzteZeit = e.zeit
    switch (e.art) {
      case 'karte': {
        const zeit = new Date(e.zeit)
        const vorher = this.karten.get(e.eintrag)
        if (!vorher) this.ersteAntwort.set(e.eintrag, e.zeit)
        const modul = modulVon(e.eintrag)
        this.karten.set(
          e.eintrag,
          bewerte(vorher ?? createEmptyCard(zeit), zeit, e.note, modul && this.klausurZeit(modul)),
        )
        this.noten.set(e.eintrag, e.note)
        break
      }
      case 'quiz': {
        const q = this.quiz.get(e.eintrag)
        this.quiz.set(e.eintrag, {
          richtig: (q?.richtig ?? 0) + (e.richtig ? 1 : 0),
          falsch: (q?.falsch ?? 0) + (e.richtig ? 0 : 1),
          zuletzt: e.zeit,
          zuletztRichtig: e.richtig,
        })
        break
      }
      case 'aufgabe':
        this.aufgaben.set(e.eintrag, { ergebnis: e.ergebnis, zeit: e.zeit })
        break
      case 'klausur': {
        const { zeit, minuten, punkte } = e
        this.klausurErgebnisse.set(e.eintrag, [...(this.klausurErgebnisse.get(e.eintrag) ?? []), { zeit, minuten, punkte }])
        break
      }
      case 'gelesen':
        this.gelesen.set(e.eintrag, e.zeit)
        break
      case 'erklaert': {
        const { zeit, text, punkte, von } = e
        this.erklaert.set(e.eintrag, { zeit, text, punkte, von })
        break
      }
      case 'status':
        for (const id of e.eintraege) this.status.set(id, e.status)
        break
      case 'bearbeitet':
        if (e.felder) this.bearbeitet.set(e.eintrag, { felder: e.felder, basis: e.basis })
        else this.bearbeitet.delete(e.eintrag)
        break
      case 'einstellung':
        this.einstellungen.set(e.name, e.wert)
        break
      case 'seite':
        this.seiten.set(e.datei, e.seite)
        break
    }
  }

  klausurZeit(modul: ModulId): number | undefined {
    const beginn = this.klausuren[modul]?.beginn
    if (!beginn) return undefined
    const zeit = new Date(beginn).getTime()
    return Number.isNaN(zeit) ? undefined : zeit
  }

  statusVon(id: string): Status {
    return this.status.get(id) ?? 'entwurf'
  }

  /** Eintrag mit den Änderungen des Nutzers. Dessen Fassung geht immer vor. */
  fassung<T extends Eintrag>(eintrag: T): T {
    const b = this.bearbeitet.get(eintrag.id)
    return b ? ({ ...eintrag, ...b.felder } as T) : eintrag
  }

  /** Claude hat einen Eintrag erneuert, den der Nutzer selbst bearbeitet hat. */
  hatNeuereFassung(eintrag: Eintrag): boolean {
    const b = this.bearbeitet.get(eintrag.id)
    return b !== undefined && b.basis < eintrag.version
  }

  neuePro(tag: Date): number {
    const von = tagesbeginn(tag)
    const bis = von + TAG
    let n = 0
    for (const zeit of this.ersteAntwort.values()) {
      const t = new Date(zeit).getTime()
      if (t >= von && t < bis) n++
    }
    return n
  }
}

export function tagesbeginn(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

function tagesende(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - 1
}

export function istFaellig(karte: Card, jetzt: Date): boolean {
  // Ab einem Tag Abstand zählt der Kalendertag, darunter die genaue Zeit.
  const grenze = karte.scheduled_days >= 1 ? tagesende(jetzt) : jetzt.getTime()
  return karte.due.getTime() <= grenze
}

export interface Lernliste {
  faellig: Karte[]
  neu: Karte[]
  /** Lernschritte, die in den nächsten Minuten fällig werden */
  gleich: Karte[]
}

/** Teilt angenommene Karten in fällige, neue und gleich fällige auf. */
export function lernliste(karten: readonly Karte[], stand: Lernstand, jetzt: Date): Lernliste {
  const faellig: Karte[] = []
  const neu: Karte[] = []
  const gleich: Karte[] = []
  for (const k of karten) {
    if (k.entfernt || stand.statusVon(k.id) !== 'angenommen') continue
    const plan = stand.karten.get(k.id)
    if (!plan) neu.push(k)
    else if (istFaellig(plan, jetzt)) faellig.push(k)
    else if (plan.state !== State.Review && plan.due.getTime() <= jetzt.getTime() + VORZIEHEN) gleich.push(k)
  }
  const nachZeit = (a: Karte, b: Karte) =>
    stand.karten.get(a.id)!.due.getTime() - stand.karten.get(b.id)!.due.getTime() || (a.id < b.id ? -1 : 1)
  faellig.sort(nachZeit)
  gleich.sort(nachZeit)
  return { faellig, neu: reihum(neu, (k) => modulVon(k.id) ?? ''), gleich }
}

/** Abwechselnd aus jeder Gruppe, zum Beispiel aus jedem Thema. Innerhalb einer Gruppe bleibt die Reihenfolge. */
export function reihum<T>(liste: T[], gruppe: (x: T) => string): T[] {
  const gruppen = new Map<string, T[]>()
  for (const x of liste) {
    const g = gruppen.get(gruppe(x))
    if (g) g.push(x)
    else gruppen.set(gruppe(x), [x])
  }
  if (gruppen.size < 2) return liste
  const listen = [...gruppen.values()]
  const aus: T[] = []
  for (let i = 0; aus.length < liste.length; i++) {
    for (const l of listen) if (i < l.length) aus.push(l[i])
  }
  return aus
}

export function abstandText(karte: Card, jetzt: Date): string {
  const ms = karte.due.getTime() - jetzt.getTime()
  if (karte.scheduled_days >= 1) return karte.scheduled_days === 1 ? '1 Tag' : `${karte.scheduled_days} Tage`
  const minuten = Math.max(1, Math.round(ms / 60_000))
  return minuten < 60 ? `${minuten} Min.` : `${Math.round(minuten / 60)} Std.`
}
