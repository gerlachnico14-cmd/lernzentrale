import { istFaellig, tagesbeginn, type Lernstand } from './lernstand'
import type { Inhalte } from './inhalte'
import { MODULE, modulVon, type Aufgabe, type Karte, type McFrage, type ModulId, type OffeneFrage, type Probeklausur, type Skript } from './typen'

// Einfacher Lernplan über alle Klausuren. Er entsteht jeden Tag neu aus dem Lernstand vom Morgen.
// Ein verpasster Tag verteilt sich dadurch von selbst auf die übrigen Tage, und alle Geräte
// kommen nach dem Abgleich zum selben Plan.

/** Geschätzte Minuten je Einheit */
const DAUER = { neu: 1, wiederholung: 0.25, mc: 1, offen: 4, aufgabe: 12 }
/** Wert einer Übungsminute nach Klausurgewicht des Themas */
const WERT = { 1: 0.25, 2: 0.6, 3: 1 }
/** Übliche Abstände, in denen eine neue Karte wiederkommt. Nur für die Vorschau kommender Tage. */
const WIEDER_NACH = [1, 3, 7, 14]
const BLOCK = 30
const KLEINSTER_BLOCK = 12
/** So viele Module kommen beim Üben an einem Tag dran, solange genug Themen begonnen sind. */
const MODULE_AM_TAG = 3
const TAG = 86_400_000

export const LERNZEIT = 150

export interface Vorgaben {
  /** Lernzeit am Tag */
  minuten?: number
  /** Lernzeit am Samstag und Sonntag, sonst wie unter der Woche */
  wochenende?: number
  /** Abweichende Lernzeit einzelner Tage, Schlüssel „2026-12-31“, 0 heißt frei */
  ausnahmen?: ReadonlyMap<string, number>
  neuProTag?: number
  /** Themen, bei denen zuletzt zu wenig stimmte, als „modul/thema“ */
  schwach?: ReadonlySet<string>
}

export const tagName = (d: Date): string => d.toLocaleDateString('sv-SE')

type Uebung = McFrage | OffeneFrage | Aufgabe

export interface Block {
  modul: ModulId
  thema: string
  fragen: string[]
  aufgaben: string[]
  minuten: number
  /** Zuletzt stimmte bei diesem Thema zu wenig */
  schwach: boolean
}

export interface Plantag {
  /** Mitternacht Ortszeit */
  datum: Date
  /** Klausuren an diesem Tag */
  klausuren: ModulId[]
  wiederholungen: number
  /** Skripte der Themen, deren erste Karten an diesem Tag kommen */
  lesen: { modul: ModulId; thema: string; id: string; minuten: number }[]
  neu: { modul: ModulId; karten: string[] }[]
  probeklausur?: { modul: ModulId; id: string; titel: string; minuten: number }
  bloecke: Block[]
  minuten: number
  /** Lernzeit, die für diesen Tag vorgesehen ist */
  zeit: number
}

/** Was bis zur Klausur nicht mehr in den Plan passt */
export interface Ausblick {
  modul: ModulId
  /** wichtige neue Karten (Gewicht 2 und 3) und wie viele davon der Plan nicht mehr schafft */
  karten: number
  kartenOffen: number
  /** neue Karten zu selten gefragten Themen, die der Plan auslässt */
  kartenSelten: number
  /** Übungen aller Themen */
  uebungen: number
  uebungenOffen: number
  /** wichtige Themen, zu denen der Plan gar keine Übung mehr schafft */
  themenOffen: string[]
}

export interface Plan {
  tage: Plantag[]
  ausblick: Ausblick[]
}

interface ThemaRest {
  id: string
  gewicht: 1 | 2 | 3
  schwach: boolean
  /** noch nicht gelesenes Lernskript */
  skript?: Skript
  karten: Karte[]
  /** Plantag der ersten und der letzten neuen Karte, vor heute: -1 */
  kartenAb: number
  kartenBis: number
  uebungen: Uebung[]
  /** Minuten aller Übungen und der schon erledigten */
  gesamt: number
  erledigt: number
}

interface ModulRest {
  id: ModulId
  /** Tag der Klausur als Nummer ab heute */
  klausurTag: number
  themen: ThemaRest[]
  probeklausuren: Probeklausur[]
  karten: number
  uebungen: number
  /** neue Karten je Plantag */
  eingefuehrt: number[]
  /** Übungsminuten, die dem Modul bis zur Klausur zustehen */
  anteil: number
  /** Welcher Teil der Übungen damit zu schaffen ist, höchstens 1 */
  quote: number
}

const dauer = (u: Uebung): number => (u.typ === 'mc' ? DAUER.mc : (u.punkte ?? DAUER[u.typ]))
/** Langsames Lesen mit Mitdenken: etwa 100 Wörter in der Minute */
const lesezeit = (s: Skript): number => Math.max(3, Math.round(s.abschnitte.reduce((n, a) => n + a.text.split(/\s+/).length, 0) / 100))
const summe = (zahlen: number[]): number => zahlen.reduce((a, b) => a + b, 0)
const nummer = (heute: number, zeit: number): number => Math.round((tagesbeginn(new Date(zeit)) - heute) / TAG)

/**
 * `morgen` ist der Lernstand vor der ersten Antwort des Tages, `stand` der aktuelle. Aus dem aktuellen
 * kommen nur Termine und angenommene Einträge. So bleibt der heutige Plan stehen, während man ihn abarbeitet.
 */
export function lernplan(
  inhalte: Inhalte,
  morgen: Lernstand,
  stand: Lernstand,
  jetzt: Date,
  { minuten = LERNZEIT, wochenende = minuten, ausnahmen = new Map(), neuProTag = 50, schwach = new Set() }: Vorgaben = {},
): Plan {
  const heute = tagesbeginn(jetzt)
  const module = sammle(inhalte, morgen, stand, heute, schwach)
  if (module.length === 0) return { tage: [], ausblick: [] }

  const letzter = Math.max(...module.map((m) => m.klausurTag))
  const kalender = new Date(heute)
  const datum = (d: number) => new Date(kalender.getFullYear(), kalender.getMonth(), kalender.getDate() + d)
  const ausnahme = (d: number) => ausnahmen.get(tagName(datum(d)))
  const ueblich = (d: number) => ([0, 6].includes(datum(d).getDay()) ? wochenende : minuten)
  const probe = legeProbeklausuren(module, (d, dauer) => (ausnahme(d) ?? (ueblich(d) === 0 ? 0 : Infinity)) >= dauer)
  const faellig = zaehleFaellige(inhalte, morgen, stand, module, jetzt, letzter)
  const tage: Plantag[] = []
  const uebungszeit: number[] = []

  // Erst Wiederholungen, Probeklausuren und neue Karten. Was übrig bleibt, ist Übungszeit.
  for (let d = 0; d <= letzter; d++) {
    const klausuren = module.filter((m) => m.klausurTag === d).map((m) => m.id)
    const aktiv = module.filter((m) => m.klausurTag > d)
    // Am Klausurtag bleibt nur die halbe Zeit, und zwar für die nächsten Klausuren.
    const zeit = ausnahme(d) ?? (klausuren.length > 0 ? ueblich(d) / 2 : ueblich(d))
    let wiederholungen = faellig[d] + summe(aktiv.flatMap((m) => WIEDER_NACH.map((n) => m.eingefuehrt[d - n] ?? 0)))
    // An einem freien Tag bleibt alles liegen und kommt am nächsten dazu.
    if (zeit === 0) {
      if (d < letzter) faellig[d + 1] += wiederholungen
      wiederholungen = 0
    }
    const probeklausur = probe.get(d)
    let rest = zeit - wiederholungen * DAUER.wiederholung - (probeklausur?.minuten ?? 0)
    const neu = verteileKarten(aktiv, d, Math.floor(Math.max(0, Math.min(neuProTag, rest / DAUER.neu, zeit / 2))))
    rest -= summe(neu.map((n) => n.karten.length)) * DAUER.neu
    const lesen = aktiv.flatMap((m) =>
      m.themen.flatMap((t) => (t.skript && t.kartenAb === d ? [{ modul: m.id, thema: t.id, id: t.skript.id, minuten: lesezeit(t.skript) }] : [])),
    )
    rest -= summe(lesen.map((s) => s.minuten))
    uebungszeit.push(Math.max(0, rest))
    tage.push({
      datum: datum(d),
      klausuren,
      wiederholungen,
      lesen,
      neu,
      probeklausur,
      bloecke: [],
      minuten: zeit - rest,
      zeit,
    })
  }

  verteileUebungszeit(module, uebungszeit)
  for (const [d, tag] of tage.entries()) {
    let rest = uebungszeit[d]
    while (rest >= KLEINSTER_BLOCK) {
      const block = naechsterBlock(module.filter((m) => m.klausurTag > d), d, rest, tag.bloecke)
      if (!block) break
      tag.bloecke.push(block)
      rest -= block.minuten
      tag.minuten += block.minuten
    }
    tag.minuten = Math.round(tag.minuten)
  }

  return {
    tage,
    ausblick: module.map((m) => {
      const wichtig = m.themen.filter((t) => t.gewicht > 1)
      return {
        modul: m.id,
        karten: m.karten,
        kartenOffen: summe(wichtig.map((t) => t.karten.length)),
        kartenSelten: summe(m.themen.filter((t) => t.gewicht === 1).map((t) => t.karten.length)),
        uebungen: m.uebungen,
        uebungenOffen: summe(m.themen.map((t) => t.uebungen.length)),
        themenOffen: wichtig.filter((t) => t.uebungen.length > 0 && t.erledigt === 0).map((t) => t.id),
      }
    }),
  }
}

/**
 * Teilt die Übungszeit so auf, dass alle Module den gleichen Anteil ihrer Übungen schaffen. Vor einer
 * frühen Klausur kann weniger Zeit sein als nötig. Dann bekommen die späteren Module den Rest.
 */
function verteileUebungszeit(module: ModulRest[], zeit: number[]): void {
  const arbeit = (m: ModulRest) => summe(m.themen.map((t) => WERT[t.gewicht] * summe(t.uebungen.map(dauer))))
  let offen = module
  let vergeben = 0
  while (offen.length > 0) {
    // Die Klausur mit dem knappsten Verhältnis bestimmt den Anteil für sich und alle davor.
    let knapp = { anteil: Infinity, ende: 0 }
    for (const { klausurTag: ende } of offen) {
      const noetig = summe(offen.filter((m) => m.klausurTag <= ende).map(arbeit))
      const anteil = noetig === 0 ? Infinity : Math.max(0, summe(zeit.slice(0, ende)) - vergeben) / noetig
      if (anteil <= knapp.anteil) knapp = { anteil, ende }
    }
    for (const m of offen.filter((m) => m.klausurTag <= knapp.ende)) {
      m.anteil = arbeit(m) === 0 ? 0 : arbeit(m) * knapp.anteil
      m.quote = Math.min(1, knapp.anteil)
      vergeben += m.anteil
    }
    offen = offen.filter((m) => m.klausurTag > knapp.ende)
  }
}

/** Noch offene Arbeit je Modul mit kommender Klausur, wichtige Themen zuerst. */
function sammle(inhalte: Inhalte, morgen: Lernstand, stand: Lernstand, heute: number, schwach: ReadonlySet<string>): ModulRest[] {
  const module: ModulRest[] = []
  for (const { id } of MODULE) {
    const klausur = stand.klausurZeit(id)
    if (klausur === undefined || nummer(heute, klausur) < 0) continue
    const eintraege = inhalte.eintraege.filter((e) => modulVon(e.id) === id && stand.statusVon(e.id) === 'angenommen')
    const themen = new Map<string, ThemaRest>()
    const probeklausuren: Probeklausur[] = []
    for (const e of eintraege) {
      if (e.typ === 'klausur') {
        if (!morgen.klausurErgebnisse.has(e.id)) probeklausuren.push(e)
        continue
      }
      if (e.typ === 'skript' && morgen.gelesen.has(e.id)) continue
      let t = themen.get(e.thema)
      if (!t) {
        themen.set(e.thema, (t = { id: e.thema, gewicht: inhalte.gewicht(e), schwach: schwach.has(`${id}/${e.thema}`), karten: [], kartenAb: -1, kartenBis: -1, uebungen: [], gesamt: 0, erledigt: 0 }))
      }
      if (e.typ === 'skript') t.skript = e
      else if (e.typ === 'karte') {
        if (!morgen.karten.has(e.id)) t.karten.push(e)
      } else {
        t.gesamt += dauer(e)
        if (uebungOffen(e, morgen, t.schwach)) t.uebungen.push(e)
        else t.erledigt += dauer(e)
      }
    }
    const liste = [...themen.values()].sort((a, b) => b.gewicht - a.gewicht)
    for (const t of liste) {
      t.uebungen = reihe(t.uebungen, morgen)
      if (t.karten.length > 0) t.kartenBis = Infinity
      if (t.karten.length > 0 && !inhalte.karten().some((k) => k.thema === t.id && modulVon(k.id) === id && morgen.karten.has(k.id))) t.kartenAb = Infinity
    }
    module.push({
      id,
      klausurTag: nummer(heute, klausur),
      themen: liste,
      probeklausuren,
      karten: summe(liste.filter((t) => t.gewicht > 1).map((t) => t.karten.length)),
      uebungen: summe(liste.map((t) => t.uebungen.length)),
      eingefuehrt: [],
      anteil: 0,
      quote: 1,
    })
  }
  return module.sort((a, b) => a.klausurTag - b.klausurTag)
}

/** Wie im Quiz erst Ungesehenes, dann zuletzt Falsches, und nach je drei Fragen eine Aufgabe. */
function reihe(uebungen: Uebung[], morgen: Lernstand): Uebung[] {
  const fragen = uebungen.filter((u) => u.typ !== 'aufgabe')
  const aufgaben = uebungen.filter((u) => u.typ === 'aufgabe')
  const sortiert: Uebung[] = [...fragen.filter((f) => !morgen.quiz.has(f.id)), ...fragen.filter((f) => morgen.quiz.has(f.id))]
  aufgaben.forEach((a, i) => sortiert.splice(Math.min(sortiert.length, i * 4 + 3), 0, a))
  return sortiert
}

/** Bei einem schwachen Thema kommen auch Aufgaben wieder, die nur mit Tipps geklappt haben. */
function uebungOffen(u: Uebung, stand: Lernstand, schwach: boolean): boolean {
  if (u.typ === 'aufgabe') return ['nicht', schwach ? 'tipps' : 'nicht'].includes(stand.aufgaben.get(u.id)?.ergebnis ?? 'nicht')
  return !stand.quiz.get(u.id)?.zuletztRichtig
}

/**
 * Bis zu zwei Probeklausuren je Modul: eine etwa zwei Wochen vorher, eine kurz vor der Klausur.
 * Höchstens eine am Tag, keine an einem Klausurtag und keine an einem Tag, für den zu wenig Zeit eingetragen ist.
 */
function legeProbeklausuren(module: ModulRest[], hatZeit: (tag: number, minuten: number) => boolean): Map<number, NonNullable<Plantag['probeklausur']>> {
  const belegt = new Set(module.map((m) => m.klausurTag))
  const plaetze = new Map<ModulRest, number[]>()
  const suche = (von: number, minuten: number) => {
    for (let d = von; d >= 0; d--) if (!belegt.has(d) && hatZeit(d, minuten)) return d
    return undefined
  }
  for (const vorher of [2, 14]) {
    for (const m of module) {
      const bisher = plaetze.get(m) ?? []
      if (bisher.length >= m.probeklausuren.length) continue
      const dauer = Math.max(...m.probeklausuren.map((k) => k.minuten))
      const tag = suche(m.klausurTag - vorher, dauer) ?? (vorher === 2 && m.klausurTag >= 1 ? suche(m.klausurTag - 1, dauer) : undefined)
      if (tag === undefined) continue
      belegt.add(tag)
      plaetze.set(m, [...bisher, tag])
    }
  }
  const aus = new Map<number, NonNullable<Plantag['probeklausur']>>()
  for (const [m, tage] of plaetze) {
    tage
      .sort((a, b) => a - b)
      .forEach((tag, i) => {
        const k = m.probeklausuren[i]
        // Ein Viertel der Zeit kommt für das Bewerten und Nacharbeiten dazu.
        aus.set(tag, { modul: m.id, id: k.id, titel: k.titel, minuten: Math.round(k.minuten * 1.25) })
      })
  }
  return aus
}

/** Schon gelernte Karten je Plantag nach ihrem Termin, Überfälliges zählt für heute. */
function zaehleFaellige(inhalte: Inhalte, morgen: Lernstand, stand: Lernstand, module: ModulRest[], jetzt: Date, letzter: number): number[] {
  const heute = tagesbeginn(jetzt)
  const aus = Array<number>(letzter + 1).fill(0)
  const klausurTag = new Map(module.map((m) => [m.id, m.klausurTag]))
  for (const k of inhalte.karten()) {
    const plan = morgen.karten.get(k.id)
    const ende = klausurTag.get(modulVon(k.id)!)
    if (!plan || ende === undefined || stand.statusVon(k.id) !== 'angenommen') continue
    const erster = istFaellig(plan, new Date(heute)) ? 0 : Math.max(0, nummer(heute, plan.due.getTime()))
    // Danach wächst der Abstand, sie kommt etwa nach drei und zehn Tagen wieder.
    for (const tag of [erster, erster + 3, erster + 10]) if (tag < ende && tag <= letzter) aus[tag]++
  }
  return aus
}

/**
 * Neue Karten auf die Module verteilen: Wer mehr Karten je verbleibendem Tag braucht, bekommt mehr.
 * Selten gefragte Themen lässt der Plan aus, sie lassen sich im Modul trotzdem lernen.
 */
function verteileKarten(module: ModulRest[], tag: number, platz: number): Plantag['neu'] {
  const bedarf = module.map((m) => {
    const rest = summe(m.themen.filter((t) => t.gewicht > 1).map((t) => t.karten.length))
    const tage = m.klausurTag - tag
    // Am Tag vor der Klausur nichts Neues mehr, und drei Tage Luft zum Wiederholen lassen.
    return { m, rest, noetig: tage <= 1 ? 0 : rest / Math.max(1, tage - 3), anzahl: 0 }
  })
  const gesamt = Math.min(platz, Math.ceil(summe(bedarf.map((b) => b.noetig))))
  for (let i = 0; i < gesamt; i++) {
    const frei = bedarf.filter((b) => b.noetig > 0 && b.anzahl < b.rest)
    if (frei.length === 0) break
    frei.reduce((a, b) => (b.noetig / (b.anzahl + 1) > a.noetig / (a.anzahl + 1) ? b : a)).anzahl++
  }
  return bedarf.flatMap(({ m, anzahl }) => {
    m.eingefuehrt[tag] = anzahl
    if (anzahl === 0) return []
    const karten: string[] = []
    for (const t of m.themen) {
      if (karten.length === anzahl) break
      if (t.karten.length === 0) continue
      t.kartenAb = Math.min(t.kartenAb, tag)
      karten.push(...t.karten.splice(0, anzahl - karten.length).map((k) => k.id))
      if (t.karten.length === 0) t.kartenBis = tag
    }
    return [{ modul: m.id, karten }]
  })
}

/** Ein Übungsblock zu genau einem Thema, aus dem Modul mit dem größten Druck. */
function naechsterBlock(module: ModulRest[], tag: number, zeit: number, heutige: Block[]): Block | undefined {
  const schon = (t: ThemaRest, m: ModulRest) => heutige.some((b) => b.modul === m.id && b.thema === t.id)
  const themen = (m: ModulRest, vorKarten = false) =>
    m.themen.filter((t) => t.uebungen.length > 0 && !schon(t, m) && (vorKarten || t.schwach || t.kartenAb <= tag))
  const heuteDran = module.filter((m) => heutige.some((b) => b.modul === m.id))
  // Geübt wird erst, wenn die ersten Karten des Themas dran waren. Nur wenn sonst Zeit übrig bliebe, auch vorher.
  const voll = heuteDran.length >= MODULE_AM_TAG ? heuteDran : module
  const mitThemen = (ms: ModulRest[], vor: boolean) => ms.filter((m) => themen(m, vor).length > 0)
  let vorKarten = false
  let offen = mitThemen(voll, false)
  if (offen.length === 0) offen = mitThemen(module, false)
  if (offen.length === 0) offen = mitThemen(module, (vorKarten = true))
  if (offen.length === 0) return undefined
  // Ist der Anteil verbraucht, zählt nur noch die Nähe der Klausur.
  const druck = (m: ModulRest) =>
    // Abwechslung: Ein Modul, das heute schon dran war, tritt zurück, außer seine Klausur ist sehr nah.
    (Math.max(m.anteil, 0.01) / (m.klausurTag - tag)) * (heutige.some((b) => b.modul === m.id) ? 0.4 : 1)
  const modul = offen.reduce((a, b) => (druck(b) > druck(a) ? b : a))

  // Lieber jedes wichtige Thema einmal anfassen als wenige vollständig, und möglichst erst nach den Karten.
  // Schwachstellen rücken vor, bis sie einige Male dran waren.
  const stand = (t: ThemaRest) => (t.erledigt + 10) / (WERT[t.gewicht] * t.gesamt) + (t.kartenBis > tag ? 0.3 : 0) - (t.schwach ? 0.7 : 0)
  const thema = themen(modul, vorKarten).reduce((a, b) => (stand(b) < stand(a) ? b : a))
  // Reicht die Zeit nur für einen Teil der Übungen, bekommt jedes Thema nur diesen Teil.
  const ziel = Math.min(zeit, BLOCK, Math.max(KLEINSTER_BLOCK, thema.gesamt * modul.quote))
  const block: Block = { modul: modul.id, thema: thema.id, fragen: [], aufgaben: [], minuten: 0, schwach: thema.schwach }
  while (thema.uebungen.length > 0) {
    const u = thema.uebungen[0]
    if (block.minuten > 0 && block.minuten + dauer(u) > ziel * 1.1) break
    thema.uebungen.shift()
    ;(u.typ === 'aufgabe' ? block.aufgaben : block.fragen).push(u.id)
    block.minuten += dauer(u)
  }
  thema.erledigt += block.minuten
  modul.anteil -= block.minuten
  return block
}

export interface Fortschritt {
  fertig: number
  gesamt: number
}

/** Was von einem Block heute schon beantwortet ist. */
export function blockStand(block: Block, stand: Lernstand, jetzt: Date): { fragen: Fortschritt; aufgaben: Fortschritt } {
  const fertig = (ids: string[], zeit: (id: string) => string | undefined) => ids.filter((id) => heuteErledigt(zeit(id), jetzt)).length
  return {
    fragen: { fertig: fertig(block.fragen, (id) => stand.quiz.get(id)?.zuletzt), gesamt: block.fragen.length },
    aufgaben: { fertig: fertig(block.aufgaben, (id) => stand.aufgaben.get(id)?.zeit), gesamt: block.aufgaben.length },
  }
}

export function heuteErledigt(zeit: string | undefined, jetzt: Date): boolean {
  return zeit !== undefined && Date.parse(zeit) >= tagesbeginn(jetzt)
}

/** Die heute geplanten, noch nicht gelernten Karten, reihum aus den Modulen. */
export function geplanteKarten(plan: Plan, neu: readonly Karte[]): Karte[] {
  const nachId = new Map(neu.map((k) => [k.id, k]))
  const listen = (plan.tage[0]?.neu ?? []).map((n) => n.karten)
  const aus: Karte[] = []
  for (let i = 0; i < Math.max(0, ...listen.map((l) => l.length)); i++) {
    for (const l of listen) {
      const k = nachId.get(l[i])
      if (k) aus.push(k)
    }
  }
  return aus
}
