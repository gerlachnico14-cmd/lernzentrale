import type { Inhalte } from './inhalte'
import { teileVon } from './klausur'
import { ordne, tagesbeginn, type Lernstand } from './lernstand'
import { MODULE, modulVon, type Eintrag, type Ereignis, type ModulId } from './typen'

/** So viele der letzten Antworten zählen für die Trefferquote eines Themas. */
const LETZTE = 20
/** Ab so vielen Antworten sagt die Quote etwas aus. */
const GENUG = 4
const SCHWACH_UNTER = 0.7
/** Längste Pause vor einer Antwort, die noch als Lernzeit zählt, in Minuten */
const PAUSE = { karte: 3, quiz: 8, aufgabe: 20, gelesen: 15, erklaert: 15 }
const MINUTE = 60_000

export interface ThemaStand {
  modul: ModulId
  thema: string
  gewicht: 1 | 2 | 3
  karten: number
  gelernt: number
  /** Antworten in der Quote, höchstens die letzten 20 */
  antworten: number
  /** 0 bis 1, erst ab vier Antworten */
  quote?: number
  schwach: boolean
}

export interface Statistik {
  /** älteste zuerst, letzter Eintrag ist heute */
  tage: { datum: Date; minuten: number; antworten: number }[]
  themen: ThemaStand[]
  /** Themen unter 70 %, wichtigste Lücke zuerst */
  schwach: ThemaStand[]
}

/** Schlüssel eines Themas über alle Module */
export const themaSchluessel = (t: { modul: string; thema: string }): string => `${t.modul}/${t.thema}`

export interface Anteil {
  gesamt: number
  /** mindestens einmal beantwortet */
  gemacht: number
  /** Karte zuletzt „Gut“ oder „Leicht“, Frage zuletzt richtig */
  gekonnt: number
}

/** Wie viele Karten und Fragen schon dran waren und wie viele davon zuletzt gekonnt wurden. */
export function anteil(eintraege: readonly Eintrag[], stand: Lernstand): Anteil {
  const aus = { gesamt: eintraege.length, gemacht: 0, gekonnt: 0 }
  for (const { id } of eintraege) {
    const note = stand.noten.get(id)
    const frage = stand.quiz.get(id)
    if (note !== undefined || frage) aus.gemacht++
    if ((note ?? 0) >= 3 || frage?.zuletztRichtig) aus.gekonnt++
  }
  return aus
}

/** Ganze Prozent. 0 und 100 stehen nur da, wenn sie genau stimmen. */
export function prozentVon(teil: number, gesamt: number): number {
  if (teil === 0 || gesamt === 0) return 0
  return teil === gesamt ? 100 : Math.min(99, Math.max(1, Math.round((teil / gesamt) * 100)))
}

const istLernart = (e: Ereignis): e is Extract<Ereignis, { art: keyof typeof PAUSE }> => e.art in PAUSE

export function statistik(inhalte: Inhalte, ereignisse: readonly Ereignis[], stand: Lernstand, jetzt: Date, tage = 14): Statistik {
  const zurueck = new Set(ereignisse.flatMap((e) => (e.art === 'zurueck' ? [e.ereignis] : [])))
  const gueltig = ereignisse.filter((e) => !zurueck.has(e.id)).sort(ordne)
  const themen = themenStand(inhalte, gueltig, stand)
  const luecke = (t: ThemaStand) => t.gewicht * (1 - t.quote!)
  return {
    tage: jeTag(inhalte, gueltig, jetzt, tage),
    themen,
    schwach: themen.filter((t) => t.schwach).sort((a, b) => luecke(b) - luecke(a)),
  }
}

/** Trefferquote und Fortschritt je Thema, in der Reihenfolge der Module und Unterlagen. Nur Angenommenes zählt. */
function themenStand(inhalte: Inhalte, ereignisse: readonly Ereignis[], stand: Lernstand): ThemaStand[] {
  const treffer = new Map<string, number[]>()
  const merke = (id: string, thema: string, wert: number) => {
    const s = themaSchluessel({ modul: modulVon(id)!, thema })
    treffer.set(s, [...(treffer.get(s) ?? []), wert])
  }
  const zuletzt = new Map<string, number>()
  for (const e of ereignisse) {
    if (e.art !== 'karte' && e.art !== 'quiz' && e.art !== 'aufgabe' && e.art !== 'klausur' && e.art !== 'erklaert') continue
    const eintrag = inhalte.nachId.get(e.eintrag)
    if (!eintrag) continue
    switch (e.art) {
      case 'karte': {
        // Beim ersten Kennenlernen und bei Lernschritten am selben Tag ist „Nochmal“ normal und keine Schwäche.
        const tag = tagesbeginn(new Date(e.zeit))
        const vorher = zuletzt.get(e.eintrag)
        zuletzt.set(e.eintrag, tag)
        if (vorher !== undefined && vorher < tag) merke(e.eintrag, eintrag.thema, e.note === 1 ? 0 : e.note === 2 ? 0.5 : 1)
        break
      }
      case 'quiz':
        merke(e.eintrag, eintrag.thema, e.richtig ? 1 : 0)
        break
      case 'aufgabe':
        merke(e.eintrag, eintrag.thema, { allein: 1, tipps: 0.5, nicht: 0 }[e.ergebnis])
        break
      case 'erklaert':
        if (e.von > 0) merke(e.eintrag, eintrag.thema, Math.min(1, e.punkte.length / e.von))
        break
      case 'klausur':
        if (eintrag.typ !== 'klausur') break
        for (const t of teileVon(eintrag)) {
          if (t.punkte > 0 && e.punkte[t.nr] !== undefined) merke(e.eintrag, t.thema, Math.min(1, e.punkte[t.nr] / t.punkte))
        }
    }
  }

  const aus = new Map<string, ThemaStand>()
  const zaehlt = (e: Eintrag) => e.typ !== 'klausur' && stand.statusVon(e.id) === 'angenommen'
  for (const e of inhalte.eintraege) {
    if (!zaehlt(e)) continue
    const modul = modulVon(e.id)!
    const s = themaSchluessel({ modul, thema: e.thema })
    let t = aus.get(s)
    if (!t) aus.set(s, (t = { modul, thema: e.thema, gewicht: inhalte.gewicht(e), karten: 0, gelernt: 0, antworten: 0, schwach: false }))
    if (e.typ === 'karte') {
      t.karten++
      if (stand.karten.has(e.id)) t.gelernt++
    }
  }
  for (const [s, t] of aus) {
    const werte = (treffer.get(s) ?? []).slice(-LETZTE)
    t.antworten = werte.length
    if (werte.length < GENUG) continue
    t.quote = werte.reduce((a, b) => a + b, 0) / werte.length
    t.schwach = t.quote < SCHWACH_UNTER
  }
  const rang = (t: ThemaStand) => MODULE.findIndex((m) => m.id === t.modul)
  return [...aus.values()].sort((a, b) => rang(a) - rang(b))
}

/**
 * Lernzeit je Tag aus Lerntimer, Probeklausuren und den Abständen zwischen Antworten.
 * Was sich überschneidet, zählt einmal, auch über mehrere Geräte.
 */
function jeTag(inhalte: Inhalte, ereignisse: readonly Ereignis[], jetzt: Date, anzahl: number): Statistik['tage'] {
  const tage = Array.from({ length: anzahl }, (_, i) => ({
    datum: new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate() - anzahl + 1 + i),
    minuten: 0,
    antworten: 0,
  }))
  const ab = tage[0].datum.getTime() - 24 * 60 * MINUTE
  const spannen: [number, number][] = []
  const letzte = new Map<string, number>()
  for (const e of ereignisse) {
    const zeit = Date.parse(e.zeit)
    if (zeit < ab) continue
    if (e.art === 'lernzeit') spannen.push([Date.parse(e.ende) - e.minuten * MINUTE, Date.parse(e.ende)])
    else if (e.art === 'klausur') {
      // Wer erst am nächsten Tag abgibt, hat nicht die ganze Zeit geschrieben.
      const k = inhalte.nachId.get(e.eintrag)
      const hoechstens = k?.typ === 'klausur' ? k.minuten * 1.25 : 120
      spannen.push([zeit - Math.min(e.minuten, hoechstens) * MINUTE, zeit])
    } else if (istLernart(e)) {
      const seit = zeit - (letzte.get(e.geraet) ?? 0)
      spannen.push([zeit - (seit <= PAUSE[e.art] * MINUTE ? seit : MINUTE / 2), zeit])
      letzte.set(e.geraet, zeit)
      const tag = tage.find((t) => t.datum.getTime() === tagesbeginn(new Date(zeit)))
      if (tag && (e.art === 'karte' || e.art === 'quiz' || e.art === 'aufgabe')) tag.antworten++
    }
  }

  spannen.sort((a, b) => a[0] - b[0])
  const vereint: [number, number][] = []
  for (const [von, bis] of spannen) {
    const l = vereint.at(-1)
    if (l && von <= l[1]) l[1] = Math.max(l[1], bis)
    else vereint.push([von, bis])
  }
  for (const t of tage) {
    const von = t.datum.getTime()
    const bis = new Date(t.datum.getFullYear(), t.datum.getMonth(), t.datum.getDate() + 1).getTime()
    t.minuten = Math.round(vereint.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, bis) - Math.max(a, von)), 0) / MINUTE)
  }
  return tage
}
