// Verbindliches Datenformat für Inhalte und Lernstand.

export const MODULE = [
  { id: 'rewe', name: 'Rechnungswesen', kurz: 'ReWe' },
  { id: 'fp', name: 'Fortgeschrittene Programmierung', kurz: 'Progr.' },
  { id: 'algo', name: 'Algorithmen und Datenstrukturen', kurz: 'Algo' },
  { id: 'netze', name: 'Computernetzwerke', kurz: 'Netze' },
  { id: 'wima', name: 'Wirtschaftsmathematik', kurz: 'Mathe' },
  { id: 'wi', name: 'Wirtschaftsinformatik', kurz: 'Winfo' },
] as const

export type ModulId = (typeof MODULE)[number]['id']

export function istModul(wert: string | undefined): wert is ModulId {
  return MODULE.some((m) => m.id === wert)
}

/** Jede ID beginnt mit dem Modulkürzel, z. B. „rewe-rechengroessen-k-001“. */
export function modulVon(id: string): ModulId | undefined {
  const kuerzel = id.split('-')[0]
  return istModul(kuerzel) ? kuerzel : undefined
}

// ---------- Inhalte (von Claude erstellt, im privaten Repository) ----------

export interface Quelle {
  /** ID aus dateien.json */
  datei: string
  /** Seite im PDF, ab 1 gezählt */
  seite: number
  /** aufgedruckte Seitenzahl, wenn sie von der PDF-Seite abweicht */
  folie?: string
}

interface Basis {
  id: string
  thema: string
  version: number
  quellen: Quelle[]
  herkunft: 'unterlagen' | 'ergaenzung'
  loesungVon?: 'offiziell' | 'claude'
  entfernt?: boolean
}

export interface Karte extends Basis {
  typ: 'karte'
  vorne: string
  hinten: string
}

export interface McFrage extends Basis {
  typ: 'mc'
  frage: string
  antworten: { text: string; richtig: boolean; warum?: string }[]
  erklaerung: string
}

export interface OffeneFrage extends Basis {
  typ: 'offen'
  frage: string
  loesung: string
  erklaerung?: string
  punkte?: number
}

/** Rechen- oder Code-Aufgabe. Die Tipps werden einzeln aufgedeckt, die Lösung zuletzt. */
export interface Aufgabe extends Basis {
  typ: 'aufgabe'
  titel: string
  frage: string
  tipps: string[]
  loesung: string
  punkte?: number
}

export interface Klausurteil {
  /** Feste Nummer wie „1a“, unter der Antwort und Punkte gespeichert werden */
  nr: string
  /** Thema aus themen.json, für die Auswertung nach Themen */
  thema: string
  frage: string
  loesung: string
  punkte: number
  loesungVon: 'offiziell' | 'claude'
  quellen: Quelle[]
}

/** Ganze Probeklausur. Sie steht in `<modul>/klausur.json`, `thema` ist immer „klausur“. */
export interface Probeklausur extends Basis {
  typ: 'klausur'
  titel: string
  minuten: number
  hilfsmittel: string
  hinweis?: string
  aufgaben: { titel: string; teile: Klausurteil[] }[]
}

export interface Abschnitt {
  titel: string
  text: string
  /** Kurzfassung für die Lernfolien, Markdown */
  folie: string
  quellen: Quelle[]
  /** nicht aus den Unterlagen */
  ergaenzung?: boolean
}

/** Lernskript eines Themas. Die Folien sind die Kurzfassung derselben Abschnitte. */
export interface Skript extends Basis {
  typ: 'skript'
  abschnitte: Abschnitt[]
  /** Was in einer eigenen Erklärung des Themas vorkommen sollte */
  kernpunkte: string[]
}

export type Eintrag = Karte | McFrage | OffeneFrage | Aufgabe | Probeklausur | Skript

export interface ThemenDatei {
  format: 1
  modul: ModulId
  thema: string
  eintraege: Eintrag[]
}

export interface Thema {
  id: string
  titel: string
  /** Klausurgewicht 1 (selten) bis 3 (sehr wichtig) */
  gewicht: 1 | 2 | 3
  videos?: Video[]
}

/** Vorlesungsvideo auf einer fremden Seite. Die App verlinkt nur, sie lädt nichts davon. */
export interface Video {
  titel: string
  url: string
  dauer?: string
  /** Sprungmarken: `zeit` ist der angezeigte Text, z. B. „14:03“ */
  kapitel?: { zeit: string; titel: string; url: string }[]
}

export interface ThemenListe {
  modul: ModulId
  themen: Thema[]
}

export interface Datei {
  id: string
  modul: ModulId
  name: string
  /** Pfad im privaten Repository */
  pfad: string
  seiten: number
  gruppe: 'skript' | 'klausur' | 'sonstiges'
  themen?: string[]
}

export interface Klausur {
  /** Ortszeit ohne Zeitzone, z. B. „2027-01-25T14:00“ */
  beginn: string
  ende?: string
  raum?: string
  hinweis?: string
}

export interface ModulDatei {
  klausuren: Partial<Record<ModulId, Klausur>>
}

// ---------- Lernstand (nur Ereignisse, je Gerät eigene Dateien) ----------

export type Note = 1 | 2 | 3 | 4
export type Status = 'entwurf' | 'angenommen' | 'verworfen'
/** Aufgabe allein, mit Tipps oder nicht geschafft */
export type Ergebnis = 'allein' | 'tipps' | 'nicht'

/** Felder, die der Nutzer an einem Eintrag ändern darf */
export type Aenderung = Partial<{
  vorne: string
  hinten: string
  frage: string
  loesung: string
  erklaerung: string
  tipps: string[]
  antworten: McFrage['antworten']
  abschnitte: Abschnitt[]
  kernpunkte: string[]
}>

export type EreignisInhalt =
  | { art: 'karte'; eintrag: string; note: Note }
  | { art: 'quiz'; eintrag: string; richtig: boolean }
  | { art: 'aufgabe'; eintrag: string; ergebnis: Ergebnis }
  /** Abgegebene und selbst bewertete Probeklausur, Punkte je Teil */
  | { art: 'klausur'; eintrag: string; minuten: number; punkte: Record<string, number> }
  | { art: 'gelesen'; eintrag: string }
  /** Selbst erklärt: `punkte` sind die Nummern der genannten von `von` Kernpunkten */
  | { art: 'erklaert'; eintrag: string; text: string; punkte: number[]; von: number }
  /** Mit dem Lerntimer gemessene Zeit. `ende` kann vor dem Ereignis liegen, wenn die App zu war. */
  | { art: 'lernzeit'; minuten: number; ende: string }
  | { art: 'status'; eintraege: string[]; status: Status }
  | { art: 'bearbeitet'; eintrag: string; felder: Aenderung | null; basis: number }
  | { art: 'termin'; modul: ModulId; klausur: Klausur | null }
  | { art: 'einstellung'; name: string; wert: string | number | boolean }
  | { art: 'seite'; datei: string; seite: number }
  | { art: 'zurueck'; ereignis: string }

export type Ereignis = EreignisInhalt & {
  id: string
  geraet: string
  /** UTC, ISO 8601 */
  zeit: string
}
