import { istFaellig, tagesbeginn, type Lernstand } from './lernstand'
import type { Inhalte } from './inhalte'
import { MODULE, modulVon, type Aufgabe, type Karte, type McFrage, type ModulId, type OffeneFrage, type Probeklausur, type Skript } from './typen'

// Lernplan über alle Klausuren, geplant nach Themen: Jeder Tag gehört wenigen Modulen, und ein Thema
// kommt am Stück dran, mit Skript, Karten, Fragen und Aufgaben. Auch Wiederholungen und Probeklausuren
// kommen nur aus den Modulen des Tages. Er entsteht jeden Tag neu aus dem Lernstand vom Morgen. Ein
// verpasster Tag verteilt sich dadurch von selbst, und alle Geräte kommen nach dem Abgleich zum selben Plan.

/** Geschätzte Minuten je Einheit. Sie gleichen nur große und kleine Themen aus. */
const DAUER = { neu: 1, wiederholung: 0.25, mc: 1, offen: 4, aufgabe: 12 }
/** Übliche Abstände von einer Wiederholung zur nächsten. Nur für die Vorschau kommender Tage. */
const ABSTAENDE = [1, 3, 7, 14]
/** Mehr Übungen kommen bei einem Thema nicht auf einmal, der Rest wird an einem späteren Tag vertieft. */
const UEBUNG_AM_STUECK = 100
/** Mehr passt auch an einem langen Tag nicht hinein. Nur wenn es eng wird, fällt dadurch etwas weg. */
const VOLLER_TAG = 360
/** So viele Tage vor der Klausur sollen möglichst alle Themen einmal dran gewesen sein. */
const LUFT = 5
/** Ein Modul, das noch nie dran war, zählt wie eines nach so vielen Tagen Pause. */
const NIE = 3
/** Jeden Tag etwas mehr als nötig. So passt auch alles, wenn ganze Themen nicht genau aufgehen. */
const VORSPRUNG = 1.1
const TAG = 86_400_000

export const MODULE_AM_TAG = 2

export interface Vorgaben {
  /** Höchstens so viele Module an einem Tag */
  moduleAmTag?: number
  /** Menge am Samstag und Sonntag: 0 frei, 0,5 weniger, 1 wie sonst, 1,5 mehr */
  wochenende?: number
  /** Abweichende Menge einzelner Tage, Schlüssel „2026-12-31“ */
  ausnahmen?: ReadonlyMap<string, number>
  /** Themen, bei denen zuletzt zu wenig stimmte, als „modul/thema“ */
  schwach?: ReadonlySet<string>
}

export const tagName = (d: Date): string => d.toLocaleDateString('sv-SE')

type Uebung = McFrage | OffeneFrage | Aufgabe

/** Ein Thema an einem Tag: ganz neu, oder zum Vertiefen mit den Übungen, die noch offen sind. */
export interface Themenblock {
  modul: ModulId
  thema: string
  /** Es kommen neue Karten oder ein ungelesenes Skript dran */
  neu: boolean
  skript?: string
  karten: string[]
  fragen: string[]
  aufgaben: string[]
  minuten: number
  /** Zuletzt stimmte bei diesem Thema zu wenig */
  schwach: boolean
}

export interface Modultag {
  modul: ModulId
  /** Fällige Karten, die seit dem letzten Tag dieses Moduls zusammengekommen sind */
  wiederholungen: number
  /** Am nächsten Tag ist die Klausur */
  klausurMorgen: boolean
  probeklausur?: { id: string; titel: string; minuten: number }
  themen: Themenblock[]
}

export interface Plantag {
  /** Mitternacht Ortszeit */
  datum: Date
  /** Klausuren an diesem Tag */
  klausuren: ModulId[]
  module: Modultag[]
  /** Geschätzte Dauer, für den Kalender */
  minuten: number
  /** Menge an diesem Tag, 0 heißt frei */
  menge: number
}

/** Ob bis zur Klausur alles drankommt */
export interface Ausblick {
  modul: ModulId
  /** Themen mit neuen Karten oder ungelesenem Skript */
  themen: number
  /** Tag, an dem das letzte neue Thema geplant ist */
  letztes?: Date
  /** Neue Themen, die nicht mehr hineinpassen */
  themenOffen: string[]
  uebungen: number
  uebungenOffen: number
}

export interface Plan {
  tage: Plantag[]
  ausblick: Ausblick[]
}

interface Einheit extends Themenblock {
  gewicht: 1 | 2 | 3
  /** Stelle des Themas in den Unterlagen */
  stelle: number
  /** Davon wurden schon Karten gelernt */
  begonnen: boolean
}

interface ModulRest {
  id: ModulId
  /** Tag der Klausur als Nummer ab heute */
  klausurTag: number
  einheiten: Einheit[]
  probeklausuren: Probeklausur[]
  themen: number
  uebungen: number
  /** Letzter Tag mit diesem Modul, vor heute negativ */
  zuletzt: number
  /** Gelernte Karten, gruppiert nach dem Tag, ab dem sie wieder dran sind */
  stapel: Stapel[]
}

/** Probeklausuren nach Tag */
type Proben = Map<number, { m: ModulRest; klausur: NonNullable<Modultag['probeklausur']> }>

interface Stapel {
  anzahl: number
  ab: number
  /** Stelle in `ABSTAENDE` für die nächste Wiederholung */
  stufe: number
}

const dauer = (u: Uebung): number => (u.typ === 'mc' ? DAUER.mc : (u.punkte ?? DAUER[u.typ]))
/** Langsames Lesen mit Mitdenken: etwa 100 Wörter in der Minute */
const lesezeit = (s: Skript): number => Math.max(3, Math.round(s.abschnitte.reduce((n, a) => n + a.text.split(/\s+/).length, 0) / 100))
const summe = (zahlen: number[]): number => zahlen.reduce((a, b) => a + b, 0)
const nummer = (heute: number, zeit: number): number => Math.round((tagesbeginn(new Date(zeit)) - heute) / TAG)
const aufwand = (einheiten: Einheit[]): number => summe(einheiten.map((e) => e.minuten))

/**
 * `morgen` ist der Lernstand vor der ersten Antwort des Tages, `stand` der aktuelle. Aus dem aktuellen
 * kommen nur Termine und angenommene Einträge. So bleibt der heutige Plan stehen, während man ihn abarbeitet.
 */
export function lernplan(inhalte: Inhalte, morgen: Lernstand, stand: Lernstand, jetzt: Date, vorgaben: Vorgaben = {}): Plan {
  const { plan, knapp } = rechne(inhalte, morgen, stand, jetzt, vorgaben, new Set())
  // Bleibt etwas Wichtiges übrig, kommen in diesen Modulen die wichtigsten Themen zuerst.
  return knapp.size === 0 ? plan : rechne(inhalte, morgen, stand, jetzt, vorgaben, knapp).plan
}

function rechne(
  inhalte: Inhalte,
  morgen: Lernstand,
  stand: Lernstand,
  jetzt: Date,
  { moduleAmTag = MODULE_AM_TAG, wochenende = 1, ausnahmen = new Map(), schwach = new Set() }: Vorgaben,
  knapp: ReadonlySet<ModulId>,
): { plan: Plan; knapp: Set<ModulId> } {
  const heute = tagesbeginn(jetzt)
  const module = sammle(inhalte, morgen, stand, heute, schwach)
  if (module.length === 0) return { plan: { tage: [], ausblick: [] }, knapp: new Set() }

  const letzter = Math.max(...module.map((m) => m.klausurTag))
  const kalender = new Date(heute)
  const datum = (d: number) => new Date(kalender.getFullYear(), kalender.getMonth(), kalender.getDate() + d)
  const klausuren = (d: number) => module.filter((m) => m.klausurTag === d).map((m) => m.id)
  // An einem Klausurtag bleibt höchstens der halbe Tag, und zwar für die nächsten Klausuren.
  const mengen = Array.from({ length: letzter + 1 }, (_, d) => {
    const menge = ausnahmen.get(tagName(datum(d))) ?? ([0, 6].includes(datum(d).getDay()) ? wochenende : 1)
    return klausuren(d).length > 0 ? Math.min(menge, 0.5) : menge
  })
  sammleGelernte(inhalte, morgen, stand, module, jetzt)
  const probe = legeProbeklausuren(module, mengen, moduleAmTag)
  ordneEinheiten(module, knapp)

  const letztes = new Map<ModulRest, number>()
  const tage = mengen.map((menge, d): Plantag => {
    const tag: Plantag = { datum: datum(d), klausuren: klausuren(d), module: [], minuten: 0, menge }
    if (menge === 0) return tag

    const dran = waehleModule(module, d, mengen, probe.get(d)?.m, tag.klausuren.length > 0 ? 1 : moduleAmTag)
    for (const m of dran) {
      const p = probe.get(d)?.m === m ? probe.get(d)!.klausur : undefined
      const wiederholungen = wiederhole(m, d)
      tag.module.push({ modul: m.id, wiederholungen, klausurMorgen: m.klausurTag === d + 1, probeklausur: p, themen: [] })
      tag.minuten += wiederholungen * DAUER.wiederholung + (p?.minuten ?? 0)
    }
    // Neben einer Probeklausur kommt nur das andere Modul mit Themen dran. Wer mehr Druck hat, bekommt mehr.
    let rest = Math.min(tagesziel(module, d, mengen, probe), VOLLER_TAG - tag.minuten)
    const mitThemen = dran.filter((m) => probe.get(d)?.m !== m).sort((a, b) => druck(b, d, mengen) - druck(a, d, mengen))
    mitThemen.forEach((m, i) => {
      const anteil = druck(m, d, mengen) / summe(mitThemen.slice(i).map((x) => druck(x, d, mengen)))
      const themen = i > 0 && rest <= 0 && menge < 1 ? [] : nimmThemen(m, d, rest * anteil)
      const neueKarten = summe(themen.map((t) => t.karten.length))
      if (neueKarten > 0) m.stapel.push({ anzahl: neueKarten, ab: d + ABSTAENDE[0], stufe: 1 })
      if (themen.some((t) => t.neu)) letztes.set(m, d)
      rest -= summe(themen.map((t) => t.minuten))
      tag.module[dran.indexOf(m)].themen = themen
    })
    for (const m of dran) m.zuletzt = d
    tag.module = tag.module.filter((m) => m.wiederholungen > 0 || m.klausurMorgen || m.probeklausur || m.themen.length > 0)
    tag.minuten = Math.round(tag.minuten + summe(tag.module.flatMap((m) => m.themen.map((t) => t.minuten))))
    return tag
  })

  for (const m of module) {
    const d = fuelleAuf(m, tage)
    if (d !== undefined) letztes.set(m, Math.max(d, letztes.get(m) ?? 0))
  }

  const ausblick = module.map((m) => ({
    modul: m.id,
    themen: m.themen,
    letztes: letztes.has(m) ? datum(letztes.get(m)!) : undefined,
    themenOffen: m.einheiten.filter((e) => e.neu).map((e) => e.thema),
    uebungen: m.uebungen,
    uebungenOffen: summe(m.einheiten.map((e) => e.fragen.length + e.aufgaben.length)),
  }))
  return { plan: { tage, ausblick }, knapp: new Set(module.filter((m) => m.einheiten.some((e) => e.neu && e.gewicht > 1)).map((m) => m.id)) }
}

/** Wie dringend das Modul ist: seine Arbeit je Tag, mal die Tage seit dem letzten Mal. */
function druck(m: ModulRest, d: number, mengen: number[]): number {
  const tage = summe(mengen.slice(d, Math.max(d + 1, m.klausurTag - LUFT)))
  // Auch ein fertiges Modul kommt regelmäßig dran, damit seine Wiederholungen nicht liegen bleiben.
  return Math.max(8, aufwand(m.einheiten) / Math.max(1, tage)) * (d - m.zuletzt)
}

/** Minuten für Themen an diesem Tag, wenn sich alle Arbeit gleichmäßig auf die Tage bis zu den Klausuren verteilt. */
function tagesziel(module: ModulRest[], d: number, mengen: number[], probe: Proben): number {
  let ziel = 0
  for (const { klausurTag } of module) {
    if (klausurTag <= d) continue
    const ende = Math.max(d + 1, klausurTag - LUFT)
    const arbeit = summe(module.filter((m) => m.klausurTag > d && m.klausurTag <= klausurTag).map((m) => aufwand(m.einheiten)))
    const proben = summe([...probe].filter(([tag]) => tag >= d && tag < ende).map(([, p]) => p.klausur.minuten))
    ziel = Math.max(ziel, (arbeit + proben) / Math.max(1, summe(mengen.slice(d, ende))))
  }
  return VORSPRUNG * ziel * mengen[d] - (probe.get(d)?.klausur.minuten ?? 0)
}

/**
 * Die Module eines Tages. Fest sind die Probeklausur und die Klausuren von morgen. Danach kommt, was am
 * meisten Arbeit übrig hat und am längsten nicht dran war.
 */
function waehleModule(module: ModulRest[], d: number, mengen: number[], probe: ModulRest | undefined, anzahl: number): ModulRest[] {
  const offen = module.filter((m) => m.klausurTag > d && (m.einheiten.length > 0 || m === probe || m.klausurTag === d + 1 || m.stapel.some((s) => s.ab <= d)))
  const dran = offen.filter((m) => m === probe || m.klausurTag === d + 1)
  const uebrige = offen.filter((m) => !dran.includes(m)).sort((a, b) => druck(b, d, mengen) - druck(a, d, mengen) || a.klausurTag - b.klausurTag)
  return [...dran, ...uebrige.slice(0, Math.max(0, anzahl - dran.length))].sort((a, b) => a.klausurTag - b.klausurTag)
}

/** Zählt die fälligen Karten und legt sie mit wachsendem Abstand zurück, höchstens dem halben Weg bis zur Klausur. */
function wiederhole(m: ModulRest, d: number): number {
  const faellig = m.stapel.filter((s) => s.ab <= d)
  for (const s of faellig) {
    s.ab = d + Math.min(ABSTAENDE[s.stufe], Math.max(1, Math.floor((m.klausurTag - d) / 2)))
    s.stufe = Math.min(s.stufe + 1, ABSTAENDE.length - 1)
  }
  return summe(faellig.map((s) => s.anzahl))
}

const alsBlock = ({ gewicht: _g, stelle: _s, begonnen: _b, ...block }: Einheit): Themenblock => block

/** Ganze Themen, bis die Menge ungefähr erreicht ist, mindestens eines. Am Tag vor der Klausur kommt nichts Neues mehr. */
function nimmThemen(m: ModulRest, d: number, ziel: number): Themenblock[] {
  const aus: Themenblock[] = []
  let genommen = 0
  for (const e of [...m.einheiten]) {
    if (e.neu && d > m.klausurTag - 2) continue
    if (aus.some((t) => t.thema === e.thema)) continue
    if (aus.length > 0 && genommen + e.minuten / 2 > ziel) break
    m.einheiten.splice(m.einheiten.indexOf(e), 1)
    genommen += e.minuten
    aus.push(alsBlock(e))
  }
  return aus
}

/**
 * Was übrig geblieben ist, kommt an die Tage des Moduls, an denen noch am meisten Platz ist. Passt ein Thema
 * nicht, kommt auch kein weniger wichtiges dran. Gibt den letzten Tag zurück, der dadurch ein neues Thema bekommen hat.
 */
function fuelleAuf(m: ModulRest, tage: Plantag[]): number | undefined {
  let letzter: number | undefined
  let ausgelassen = 0
  for (const e of [...m.einheiten].sort((a, b) => b.gewicht - a.gewicht)) {
    if (e.gewicht < ausgelassen) break
    const hat = (d: number) => tage[d].module.find((x) => x.modul === m.id)?.themen.some((t) => t.thema === e.thema)
    const zuerst = e.neu ? 0 : tage.findLastIndex((_, d) => hat(d)) + 1
    const moeglich = [...tage.keys()].filter(
      (d) =>
        d >= zuerst &&
        d < m.klausurTag - (e.neu ? 1 : 0) &&
        tage[d].module.some((x) => x.modul === m.id) &&
        tage[d].minuten + e.minuten <= VOLLER_TAG * Math.min(1, tage[d].menge),
    )
    if (moeglich.length === 0) {
      ausgelassen = e.gewicht
      continue
    }
    const d = moeglich.reduce((a, b) => (tage[b].minuten < tage[a].minuten ? b : a))
    m.einheiten.splice(m.einheiten.indexOf(e), 1)
    tage[d].module.find((x) => x.modul === m.id)!.themen.push(alsBlock(e))
    tage[d].minuten += Math.round(e.minuten)
    if (e.neu) letzter = Math.max(d, letzter ?? 0)
  }
  return letzter
}

/** Noch offene Arbeit je Modul mit kommender Klausur, aufgeteilt in Einheiten zu je einem Thema. */
function sammle(inhalte: Inhalte, morgen: Lernstand, stand: Lernstand, heute: number, schwach: ReadonlySet<string>): ModulRest[] {
  const module: ModulRest[] = []
  for (const { id } of MODULE) {
    const klausur = stand.klausurZeit(id)
    if (klausur === undefined || nummer(heute, klausur) < 0) continue
    const themen = new Map<string, { gewicht: 1 | 2 | 3; begonnen: boolean; skript?: Skript; karten: Karte[]; uebungen: Uebung[] }>()
    const probeklausuren: Probeklausur[] = []
    for (const e of inhalte.eintraege) {
      if (modulVon(e.id) !== id || stand.statusVon(e.id) !== 'angenommen') continue
      if (e.typ === 'klausur') {
        if (!morgen.klausurErgebnisse.has(e.id)) probeklausuren.push(e)
        continue
      }
      let t = themen.get(e.thema)
      if (!t) themen.set(e.thema, (t = { gewicht: inhalte.gewicht(e), begonnen: false, karten: [], uebungen: [] }))
      if (e.typ === 'skript') {
        if (!morgen.gelesen.has(e.id)) t.skript = e
      } else if (e.typ === 'karte') {
        if (morgen.karten.has(e.id)) t.begonnen = true
        else t.karten.push(e)
      } else if (uebungOffen(e, morgen, schwach.has(`${id}/${e.thema}`))) t.uebungen.push(e)
    }
    const einheiten = [...themen].flatMap(([thema, t], stelle) => {
      const teile: Einheit[] = []
      const neuerTeil = (neu: boolean) => {
        const teil: Einheit = { modul: id, thema, neu, karten: [], fragen: [], aufgaben: [], minuten: 0, schwach: schwach.has(`${id}/${thema}`), gewicht: t.gewicht, stelle, begonnen: t.begonnen }
        teile.push(teil)
        return teil
      }
      if (t.karten.length > 0 || t.skript) {
        const erster = neuerTeil(true)
        erster.karten = t.karten.map((k) => k.id)
        erster.skript = t.skript?.id
        erster.minuten = t.karten.length * DAUER.neu + (t.skript ? lesezeit(t.skript) : 0)
      }
      let geuebt = 0
      for (const u of reihe(t.uebungen, morgen)) {
        if (teile.length === 0 || (geuebt > 0 && geuebt + dauer(u) > UEBUNG_AM_STUECK)) {
          neuerTeil(false)
          geuebt = 0
        }
        const teil = teile.at(-1)!
        ;(u.typ === 'aufgabe' ? teil.aufgaben : teil.fragen).push(u.id)
        teil.minuten += dauer(u)
        geuebt += dauer(u)
      }
      return teile
    })
    module.push({
      id,
      klausurTag: nummer(heute, klausur),
      einheiten,
      probeklausuren,
      themen: einheiten.filter((e) => e.neu).length,
      uebungen: summe(einheiten.map((e) => e.fragen.length + e.aufgaben.length)),
      zuletzt: letzterLerntag(id, morgen, heute),
      stapel: [],
    })
  }
  return module.sort((a, b) => a.klausurTag - b.klausurTag)
}

/** Der letzte Tag vor heute, an dem für das Modul mehr als nur ein paar Karten dran waren. */
function letzterLerntag(modul: ModulId, morgen: Lernstand, heute: number): number {
  const minuten = new Map<number, number>()
  const zaehle = (id: string, zeit: string | Date | undefined, wert: number) => {
    if (zeit === undefined || modulVon(id) !== modul) return
    const d = nummer(heute, new Date(zeit).getTime())
    minuten.set(d, (minuten.get(d) ?? 0) + wert)
  }
  for (const [id, k] of morgen.karten) zaehle(id, k.last_review, 0.5)
  for (const [id, q] of morgen.quiz) zaehle(id, q.zuletzt, 2)
  for (const [id, a] of morgen.aufgaben) zaehle(id, a.zeit, DAUER.aufgabe)
  for (const [id, zeit] of morgen.gelesen) zaehle(id, zeit, 5)
  for (const [id, liste] of morgen.klausurErgebnisse) for (const e of liste) zaehle(id, e.zeit, 60)
  return Math.max(-NIE, ...[...minuten].filter(([d, m]) => d < 0 && m >= 10).map(([d]) => d))
}

/**
 * Reihenfolge der Themen: erst Angefangenes und Schwachstellen, dann Neues wie in den Unterlagen, danach
 * das Vertiefen und zuletzt selten Gefragtes. In knappen Modulen kommen die wichtigsten Themen zuerst.
 */
function ordneEinheiten(module: ModulRest[], knapp: ReadonlySet<ModulId>): void {
  for (const m of module) {
    const stufe = (e: Einheit) => (e.neu && e.begonnen ? 0 : !e.neu && e.schwach ? 1 : e.gewicht === 1 ? 4 : e.neu ? 2 : 3)
    m.einheiten.sort((a, b) => stufe(a) - stufe(b) || (knapp.has(m.id) ? b.gewicht - a.gewicht : 0) || Number(b.schwach) - Number(a.schwach) || a.stelle - b.stelle)
  }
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
 * Höchstens eine am Tag, keine an einem Klausurtag und nur an Tagen mit voller Menge. Am Tag vor einer
 * anderen Klausur nur, wenn dadurch nicht zu viele Module zusammenkommen. Ist die Zeit für die wichtigen
 * neuen Themen selbst zu knapp, gehen diese vor.
 */
function legeProbeklausuren(module: ModulRest[], mengen: number[], moduleAmTag: number): Proben {
  const belegt = new Set(module.map((m) => m.klausurTag))
  const plaetze = new Map<ModulRest, number[]>()
  const suche = (m: ModulRest, von: number) => {
    for (let d = von; d >= 0; d--) {
      const morgen = module.filter((x) => x !== m && x.klausurTag === d + 1).length
      if (!belegt.has(d) && mengen[d] >= 1 && morgen < moduleAmTag) return d
    }
    return undefined
  }
  for (const vorher of [2, 14]) {
    for (const m of module) {
      const wichtig = m.einheiten.filter((e) => e.neu && e.gewicht > 1)
      if (aufwand(wichtig) > (VOLLER_TAG / 2) * summe(mengen.slice(0, Math.max(0, m.klausurTag - 1)))) continue
      const bisher = plaetze.get(m) ?? []
      if (bisher.length >= m.probeklausuren.length) continue
      const tag = suche(m, m.klausurTag - vorher) ?? (vorher === 2 && m.klausurTag >= 1 ? suche(m, m.klausurTag - 1) : undefined)
      if (tag === undefined) continue
      belegt.add(tag)
      plaetze.set(m, [...bisher, tag])
    }
  }
  const aus: Proben = new Map()
  for (const [m, tage] of plaetze) {
    tage
      .sort((a, b) => a - b)
      .forEach((tag, i) => {
        const k = m.probeklausuren[i]
        // Ein Viertel der Zeit kommt für das Bewerten und Nacharbeiten dazu.
        aus.set(tag, { m, klausur: { id: k.id, titel: k.titel, minuten: Math.round(k.minuten * 1.25) } })
      })
  }
  return aus
}

/** Schon gelernte Karten je Modul nach ihrem Termin, Überfälliges zählt für heute. */
function sammleGelernte(inhalte: Inhalte, morgen: Lernstand, stand: Lernstand, module: ModulRest[], jetzt: Date): void {
  const heute = tagesbeginn(jetzt)
  const nachId = new Map(module.map((m) => [m.id, m]))
  for (const k of inhalte.karten()) {
    const plan = morgen.karten.get(k.id)
    const m = nachId.get(modulVon(k.id)!)
    if (!plan || !m || stand.statusVon(k.id) !== 'angenommen') continue
    const ab = istFaellig(plan, new Date(heute)) ? 0 : Math.max(0, nummer(heute, plan.due.getTime()))
    const stapel = m.stapel.find((s) => s.ab === ab)
    if (stapel) stapel.anzahl++
    else m.stapel.push({ anzahl: 1, ab, stufe: 1 })
  }
}

export interface Fortschritt {
  fertig: number
  gesamt: number
}

/** Was von einem Thema heute schon erledigt ist. */
export function blockStand(block: Themenblock, stand: Lernstand, jetzt: Date): { gelesen: boolean; karten: Fortschritt; fragen: Fortschritt; aufgaben: Fortschritt } {
  const zaehle = (ids: string[], fertig: (id: string) => boolean): Fortschritt => ({ fertig: ids.filter(fertig).length, gesamt: ids.length })
  return {
    gelesen: !block.skript || stand.gelesen.has(block.skript),
    karten: zaehle(block.karten, (id) => stand.karten.has(id)),
    fragen: zaehle(block.fragen, (id) => heuteErledigt(stand.quiz.get(id)?.zuletzt, jetzt)),
    aufgaben: zaehle(block.aufgaben, (id) => heuteErledigt(stand.aufgaben.get(id)?.zeit, jetzt)),
  }
}

export function heuteErledigt(zeit: string | undefined, jetzt: Date): boolean {
  return zeit !== undefined && Date.parse(zeit) >= tagesbeginn(jetzt)
}

/** Ein offener Schritt von heute. `offen` zählt Karten, Fragen oder Aufgaben, `id` nennt Klausur oder nächste Aufgabe. */
export interface Schritt {
  art: 'probeklausur' | 'wiederholen' | 'skript' | 'karten' | 'fragen' | 'aufgaben'
  modul: ModulId
  thema?: string
  offen: number
  id?: string
}

/** Was heute noch zu tun ist, in der Reihenfolge, in der man es am besten macht: ein Modul und ein Thema nach dem anderen. */
export function offeneSchritte(plan: Plan, inhalte: Inhalte, stand: Lernstand, jetzt: Date): Schritt[] {
  const heute = tagesbeginn(jetzt)
  // Karten, die heute schon dran waren und gleich wiederkommen, gehören zur laufenden Runde und zählen hier nicht.
  const wartet = (k: Karte) => {
    const karte = stand.karten.get(k.id)
    return karte && stand.statusVon(k.id) === 'angenommen' && istFaellig(karte, jetzt) && (karte.last_review?.getTime() ?? 0) < heute
  }
  return (plan.tage[0]?.module ?? []).flatMap((m) => {
    const schritte: Schritt[] = []
    const p = m.probeklausur
    if (p && !(stand.klausurErgebnisse.get(p.id) ?? []).some((e) => heuteErledigt(e.zeit, jetzt))) schritte.push({ art: 'probeklausur', modul: m.modul, offen: 1, id: p.id })
    schritte.push({ art: 'wiederholen', modul: m.modul, offen: inhalte.karten().filter((k) => modulVon(k.id) === m.modul && wartet(k)).length })
    for (const b of m.themen) {
      const { gelesen, karten, fragen, aufgaben } = blockStand(b, stand, jetzt)
      const teil = { modul: m.modul, thema: b.thema }
      schritte.push(
        { ...teil, art: 'skript', offen: gelesen ? 0 : 1 },
        { ...teil, art: 'karten', offen: karten.gesamt - karten.fertig },
        { ...teil, art: 'fragen', offen: fragen.gesamt - fragen.fertig },
        { ...teil, art: 'aufgaben', offen: aufgaben.gesamt - aufgaben.fertig, id: b.aufgaben.find((id) => !heuteErledigt(stand.aufgaben.get(id)?.zeit, jetzt)) },
      )
    }
    return schritte.filter((s) => s.offen > 0)
  })
}

/** Die heute geplanten, noch nicht gelernten Karten, ein Thema nach dem anderen. */
export function geplanteKarten(plan: Plan, neu: readonly Karte[], modul?: ModulId): Karte[] {
  const nachId = new Map(neu.map((k) => [k.id, k]))
  const ids = (plan.tage[0]?.module ?? []).filter((m) => !modul || m.modul === modul).flatMap((m) => m.themen.flatMap((t) => t.karten))
  return ids.flatMap((id) => nachId.get(id) ?? [])
}
