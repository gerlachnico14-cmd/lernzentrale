import { describe, expect, it } from 'vitest'
import { Inhalte } from '../src/daten/inhalte'
import { blockFertig, blockStand, geplanteKarten, lernplan, offeneSchritte, tagName, type Plan } from '../src/daten/lernplan'
import { Lernstand } from '../src/daten/lernstand'
import type { Eintrag, Ereignis, EreignisInhalt } from '../src/daten/typen'

const JETZT = new Date(2026, 11, 28, 9)
const klausuren = {
  rewe: { beginn: '2027-01-15T14:00' },
  fp: { beginn: '2027-01-16T10:30' },
  wima: { beginn: '2027-01-24T08:00' },
  wi: { beginn: '2027-01-24T10:30' },
}
let lfd = 0
const ereignis = (zeit: Date, inhalt: EreignisInhalt): Ereignis => ({ ...inhalt, id: `e${++lfd}`, geraet: 'pc', zeit: zeit.toISOString() }) as Ereignis

function thema(modul: string, id: string, karten: number, fragen: number, aufgaben: number): Eintrag[] {
  const basis = { thema: id, version: 1, quellen: [], herkunft: 'unterlagen' as const }
  const nr = (n: number) => String(n + 1).padStart(3, '0')
  return [
    ...Array.from({ length: karten }, (_, i) => ({ ...basis, id: `${modul}-${id}-k-${nr(i)}`, typ: 'karte' as const, vorne: '', hinten: '' })),
    ...Array.from({ length: fragen }, (_, i) => ({ ...basis, id: `${modul}-${id}-q-${nr(i)}`, typ: 'offen' as const, frage: '', loesung: '' })),
    ...Array.from({ length: aufgaben }, (_, i) => ({ ...basis, id: `${modul}-${id}-a-${nr(i)}`, typ: 'aufgabe' as const, titel: '', frage: '', tipps: [], loesung: '' })),
  ]
}
const probe = (modul: string, n: number): Eintrag => ({
  id: `${modul}-klausur-p-00${n}`, typ: 'klausur', thema: 'klausur', version: 1, quellen: [], herkunft: 'unterlagen', titel: `P${n}`, minuten: 120, hilfsmittel: '', aufgaben: [],
})

const MODULE = ['rewe', 'fp', 'wima', 'wi'] as const
/** Je Modul sechs Themen: eins selten, eins wichtig und sehr groß, vier übliche */
const THEMEN = [
  { id: 'a', gewicht: 3, inhalt: [20, 10, 2] },
  { id: 'b', gewicht: 2, inhalt: [15, 8, 1] },
  { id: 'selten', gewicht: 1, inhalt: [10, 5, 0] },
  { id: 'gross', gewicht: 3, inhalt: [20, 20, 8] },
  { id: 'c', gewicht: 2, inhalt: [15, 8, 1] },
  { id: 'd', gewicht: 3, inhalt: [20, 10, 1] },
]
const skript = (modul: string, id: string): Eintrag => ({
  id: `${modul}-${id}-s-001`, typ: 'skript', thema: id, version: 1, quellen: [], herkunft: 'unterlagen', kernpunkte: [], abschnitte: [{ titel: 'T', text: 'wort '.repeat(600), folie: '', quellen: [] }],
})
const inhalte = new Inhalte([
  ...MODULE.map((m) => ({ sha: '', pfad: `${m}/themen.json`, daten: { modul: m, themen: THEMEN.map(({ id, gewicht }) => ({ id, titel: id, gewicht })) } })),
  ...MODULE.flatMap((m) => [
    ...THEMEN.map(({ id, inhalt: [k, q, a] }) => ({ sha: '', pfad: `${m}/${id}.json`, daten: { format: 1, modul: m, thema: id, eintraege: [...thema(m, id, k, q, a), skript(m, id)] } })),
    { sha: '', pfad: `${m}/klausur.json`, daten: { format: 1, modul: m, thema: 'klausur', eintraege: [probe(m, 1), probe(m, 2), probe(m, 3)] } },
  ]),
])
const annahme = ereignis(new Date(2026, 11, 20), { art: 'status', eintraege: inhalte.eintraege.map((e) => e.id), status: 'angenommen' })
const KLAUSURTAG = { rewe: 18, fp: 19, wima: 27, wi: 27 } as Record<string, number>

const staende = (ereignisse: Ereignis[], jetzt: Date) => {
  const alle = [annahme, ...ereignisse]
  const mitternacht = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate()).toISOString()
  return { morgen: new Lernstand(alle.filter((e) => e.zeit < mitternacht), klausuren), stand: new Lernstand(alle, klausuren) }
}
function plane(ereignisse: Ereignis[] = [], jetzt = JETZT, vorgaben?: Parameters<typeof lernplan>[4]): Plan {
  const { morgen, stand } = staende(ereignisse, jetzt)
  return lernplan(inhalte, morgen, stand, jetzt, vorgaben)
}
const bloecke = (p: Plan) => p.tage.flatMap((t, tag) => t.module.flatMap((m) => m.themen.map((b) => ({ ...b, tag }))))
const module = (p: Plan, tag: number) => p.tage[tag].module.map((m) => m.modul)
const proben = (p: Plan) => p.tage.flatMap((t, tag) => t.module.flatMap((m) => (m.probeklausur ? [{ tag, modul: m.modul, id: m.probeklausur.id }] : [])))
const lerne = (karten: string[], zeit: Date, note: 1 | 2 | 3 | 4 = 3) => karten.map((eintrag) => ereignis(zeit, { art: 'karte', eintrag, note }))

describe('Lernplan', () => {
  const plan = plane()

  it('reicht von heute bis zur letzten Klausur und kennt die Klausurtage', () => {
    expect(plan.tage).toHaveLength(28)
    expect(plan.tage[0].datum).toEqual(new Date(2026, 11, 28))
    expect(plan.tage[18].klausuren).toEqual(['rewe'])
    expect(plan.tage[27].klausuren).toEqual(['wima', 'wi'])
  })

  it('nimmt höchstens zwei Module am Tag, auch mit Wiederholungen, Probeklausuren und Klausuren', () => {
    for (const w of [0, 0.5, 1, 1.5]) {
      for (const t of plane([], JETZT, { wochenende: w }).tage) expect(new Set([...t.klausuren, ...t.module.map((m) => m.modul)]).size).toBeLessThanOrEqual(2)
    }
    // Ausnahme bei einem Modul am Tag: Wirtschaftsmathe und Wirtschaftsinformatik werden am selben Tag geschrieben.
    for (const [d, t] of plane([], JETZT, { moduleAmTag: 1 }).tage.entries()) if (d < 26 && d !== 18) expect(t.module.length).toBeLessThanOrEqual(1)
    expect(Math.max(...plane([], JETZT, { moduleAmTag: 3 }).tage.map((t) => t.module.length))).toBe(3)
  })

  it('bringt jedes Thema am Stück, mit Skript, allen Karten und Übungen', () => {
    for (const m of MODULE) {
      for (const { id, inhalt: [k, q, a] } of THEMEN) {
        const teile = bloecke(plan).filter((b) => b.modul === m && b.thema === id)
        expect(teile.filter((b) => b.neu)).toHaveLength(1)
        expect(teile[0]).toMatchObject({ neu: true, skript: `${m}-${id}-s-001` })
        expect(teile[0].karten).toHaveLength(k)
        // Nur das sehr große Thema wird an einem zweiten Tag vertieft.
        expect(teile.length > 1).toBe(id === 'gross')
        expect(teile.flatMap((b) => b.fragen)).toHaveLength(q)
        expect(teile.flatMap((b) => b.aufgaben)).toHaveLength(a)
      }
    }
  })

  it('schafft alle Themen vor der Klausur, am Tag davor kommt nichts Neues', () => {
    expect(plan.rest).toEqual([])
    expect(bloecke(plan).filter((b) => b.neu)).toHaveLength(4 * 6)
    for (const b of bloecke(plan)) expect(b.tag).toBeLessThan(KLAUSURTAG[b.modul] - (b.neu ? 1 : 0))
  })

  it('hält die Reihenfolge der Unterlagen ein, selten Gefragtes und Vertiefen kommen zuletzt', () => {
    for (const m of MODULE) expect(bloecke(plan).filter((b) => b.modul === m).map((b) => b.thema)).toEqual(['a', 'b', 'gross', 'c', 'd', 'gross', 'selten'])
  })

  it('nimmt bei zu wenig Zeit die wichtigsten Themen zuerst und sagt, was nicht hineinpasst', () => {
    const jetzt = new Date(2027, 0, 13, 9)
    const knapp = plane([], jetzt)
    const offen = knapp.rest.find((r) => r.modul === 'rewe')!.themen.filter((t) => t.neu).map((t) => t.thema)
    expect(offen).toContain('selten')
    const geplant = bloecke(knapp).filter((b) => b.modul === 'rewe' && b.neu).map((b) => b.thema)
    expect(geplant).toEqual(['a', 'gross', 'd', 'b', 'c'].slice(0, geplant.length))
    expect(geplant.length).toBeGreaterThan(0)
    expect(geplant.length + offen.length).toBe(6)
  })

  it('verteilt die Arbeit gleichmäßig: kein Modul bleibt lange liegen, kein Tag ist überladen', () => {
    for (const m of MODULE) {
      const tage = plan.tage.flatMap((_, d) => (module(plan, d).includes(m) ? [d] : []))
      expect(tage[0]).toBeLessThanOrEqual(2)
      tage.slice(1).forEach((d, i) => expect(d - tage[i]).toBeLessThanOrEqual(6))
    }
    for (const t of plan.tage) expect(t.minuten).toBeLessThanOrEqual(400)
  })

  it('plant jeden Eintrag höchstens einmal und nie nach seiner Klausur', () => {
    const gesehen = new Set<string>()
    const ids = [...bloecke(plan).flatMap((b) => [...b.karten, ...b.fragen, ...b.aufgaben, ...(b.skript ? [b.skript] : [])].map((id) => ({ id, tag: b.tag }))), ...proben(plan)]
    for (const { id, tag } of ids) {
      expect(gesehen.has(id)).toBe(false)
      gesehen.add(id)
      expect(tag).toBeLessThan(KLAUSURTAG[id.split('-')[0]])
    }
  })

  it('legt zwei Probeklausuren je Modul, höchstens eine am Tag und keine auf einen Klausurtag', () => {
    const alle = proben(plan)
    for (const m of MODULE) expect(alle.filter((p) => p.modul === m).map((p) => p.id)).toEqual([`${m}-klausur-p-001`, `${m}-klausur-p-002`])
    expect(new Set(alle.map((p) => p.tag)).size).toBe(alle.length)
    for (const p of alle) expect(plan.tage[p.tag].klausuren).toEqual([])
  })

  it('gehört am Tag vor der Klausur dem Klausurmodul', () => {
    for (const m of MODULE) expect(plan.tage[KLAUSURTAG[m] - 1].module.find((x) => x.modul === m)?.klausurMorgen).toBe(true)
  })

  it('sammelt fällige Karten bis zum nächsten Tag ihres Moduls und zählt keine doppelt', () => {
    const [m] = module(plan, 0)
    const neu = plan.tage[0].module[0].themen.reduce((n, t) => n + t.karten.length, 0)
    const naechster = plan.tage.findIndex((_, d) => d > 0 && module(plan, d).includes(m))
    expect(plan.tage[naechster].module.find((x) => x.modul === m)!.wiederholungen).toBe(neu)
  })

  it('beginnt morgens mit Modulen, die gestern nicht dran waren', () => {
    const gestern = new Date(2026, 11, 27, 10)
    const [m] = module(plan, 0)
    const geuebt = lerne(plan.tage[0].module[0].themen.flatMap((t) => t.karten), gestern, 4)
    expect(geuebt.length).toBeGreaterThanOrEqual(20)
    expect(module(plane(geuebt), 0)).not.toContain(m)
  })

  it('macht ein angefangenes Thema zuerst fertig', () => {
    const erste = lerne(['rewe-d-k-001', 'rewe-d-k-002'], new Date(2026, 11, 27, 10))
    const b = bloecke(plane(erste)).find((x) => x.modul === 'rewe')!
    expect(b.thema).toBe('d')
    expect(b.karten).toHaveLength(18)
  })

  it('lässt den heutigen Plan stehen, während man ihn abarbeitet, und führt durch die Schritte', () => {
    const [m] = plan.tage[0].module
    const [b] = m.themen
    const zeit = new Date(2026, 11, 28, 8)
    const schritte = (ereignisse: Ereignis[]) => {
      const p = plane(ereignisse)
      expect(p).toEqual(plan)
      return offeneSchritte(p, inhalte, staende(ereignisse, JETZT).stand, JETZT)
    }
    const heute: Ereignis[] = []
    expect(schritte(heute)[0]).toEqual({ art: 'skript', modul: m.modul, thema: b.thema, offen: 1 })
    heute.push(ereignis(zeit, { art: 'gelesen', eintrag: b.skript! }), ...lerne(b.karten.slice(0, 5), zeit))
    expect(schritte(heute)[0]).toEqual({ art: 'karten', modul: m.modul, thema: b.thema, offen: b.karten.length - 5 })
    heute.push(...lerne(b.karten.slice(5), zeit), ...b.fragen.slice(1).map((eintrag) => ereignis(zeit, { art: 'quiz', eintrag, richtig: false })))
    expect(schritte(heute)[0]).toEqual({ art: 'fragen', modul: m.modul, thema: b.thema, offen: 1 })
    expect(blockStand(b, staende(heute, JETZT).stand, JETZT).fragen).toEqual({ fertig: b.fragen.length - 1, gesamt: b.fragen.length })
    heute.push(ereignis(zeit, { art: 'quiz', eintrag: b.fragen[0], richtig: true }), ereignis(zeit, { art: 'aufgabe', eintrag: b.aufgaben[0], ergebnis: 'allein' }))
    expect(schritte(heute)[0]).toEqual({ art: 'aufgaben', modul: m.modul, thema: b.thema, offen: b.aufgaben.length - 1, id: b.aufgaben[1] })
    heute.push(...b.aufgaben.slice(1).map((eintrag) => ereignis(zeit, { art: 'aufgabe', eintrag, ergebnis: 'allein' })))
    expect(schritte(heute)[0].thema !== b.thema || schritte(heute)[0].modul !== m.modul).toBe(true)
  })

  it('fragt fällige Karten nur aus den Modulen von heute ab', () => {
    const vorher = new Date(2026, 11, 24, 10)
    const p = plane([...lerne(['rewe-a-k-001'], vorher), ...lerne(['fp-a-k-001'], vorher), ...lerne(['wima-a-k-001'], vorher), ...lerne(['wi-a-k-001'], vorher)])
    const stand = staende([...lerne(['rewe-a-k-001'], vorher), ...lerne(['fp-a-k-001'], vorher), ...lerne(['wima-a-k-001'], vorher), ...lerne(['wi-a-k-001'], vorher)], JETZT).stand
    const wiederholen = offeneSchritte(p, inhalte, stand, JETZT).filter((s) => s.art === 'wiederholen')
    expect(wiederholen.map((s) => [s.modul, s.offen])).toEqual(module(p, 0).map((m) => [m, 1]))
  })

  it('gibt die neuen Karten von heute Thema für Thema aus', () => {
    const [x, y] = plan.tage[0].module
    const erwartet = [...x.themen, ...y.themen].flatMap((t) => t.karten)
    expect(geplanteKarten(plan, inhalte.karten()).map((k) => k.id)).toEqual(erwartet)
  })

  it('holt Verpasstes nach, statt es zu streichen', () => {
    const spaeter = plane([], new Date(2026, 11, 30, 9))
    expect(bloecke(spaeter)[0].karten).toEqual(bloecke(plan)[0].karten)
    expect(spaeter.rest).toEqual([])
  })

  it('erkennt am nächsten Tag, was geschafft, ausgelassen, angefangen und zusätzlich gelernt wurde', () => {
    const erledige = (b: ReturnType<typeof bloecke>[number]) => [
      ...(b.skript ? [ereignis(JETZT, { art: 'gelesen', eintrag: b.skript })] : []),
      ...lerne(b.karten, JETZT),
      ...b.fragen.map((eintrag) => ereignis(JETZT, { art: 'quiz', eintrag, richtig: true })),
      ...b.aufgaben.map((eintrag) => ereignis(JETZT, { art: 'aufgabe', eintrag, ergebnis: 'allein' })),
    ]
    // Heute sind zwei Themen dran. Aus späteren Tagen kommt eines ganz dazu, ein weiteres wird nur angefangen.
    const [geschafft, ausgelassen] = bloecke(plan).filter((b) => b.tag === 0)
    const [zusatz, angefangen] = bloecke(plan).filter((b) => b.tag > 1 && b.neu)
    expect(new Set([geschafft, ausgelassen, zusatz, angefangen].map((b) => `${b.modul}/${b.thema}`)).size).toBe(4)
    const gelernt = [...erledige(geschafft), ...erledige(zusatz), ...lerne(angefangen.karten.slice(0, 5), JETZT)]

    // Schon am selben Tag gilt das zusätzliche Thema als erledigt, das ausgelassene nicht.
    const { stand } = staende(gelernt, JETZT)
    expect([geschafft, zusatz, ausgelassen, angefangen].map((b) => blockFertig(b, stand, JETZT))).toEqual([true, true, false, false])

    const morgen = plane(gelernt, new Date(2026, 11, 29, 9))
    const karten = bloecke(morgen).flatMap((b) => b.karten)
    for (const k of [...geschafft.karten, ...zusatz.karten, ...angefangen.karten.slice(0, 5)]) expect(karten).not.toContain(k)
    for (const k of [...ausgelassen.karten, ...angefangen.karten.slice(5)]) expect(karten).toContain(k)
    expect(morgen.rest).toEqual([])
  })

  it('lässt richtig Beantwortetes weg und plant Falsches erneut ein', () => {
    const [a, b] = bloecke(plan)[0].fragen
    const gestern = new Date(2026, 11, 27, 10)
    const neu = plane([ereignis(gestern, { art: 'quiz', eintrag: a, richtig: true }), ereignis(gestern, { art: 'quiz', eintrag: b, richtig: false })])
    const alle = bloecke(neu).flatMap((x) => x.fragen)
    expect(alle).not.toContain(a)
    expect(alle).toContain(b)
  })

  it('lässt ein gelesenes Skript weg', () => {
    const p = plane([ereignis(new Date(2026, 11, 27), { art: 'gelesen', eintrag: 'rewe-a-s-001' })])
    const b = bloecke(p).find((x) => x.modul === 'rewe' && x.thema === 'a')!
    expect(b.skript).toBeUndefined()
    expect(b.karten).toHaveLength(20)
  })

  it('lässt freie Tage frei und schiebt fällige Wiederholungen weiter', () => {
    const gelernt = lerne(bloecke(plan)[0].karten.slice(0, 5), new Date(2026, 11, 27, 8), 4)
    const tag = proben(plane(gelernt))[0].tag
    const frei = plane(gelernt, JETZT, { ausnahmen: new Map([[tagName(plan.tage[tag].datum), 0]]) })
    expect(frei.tage[tag]).toMatchObject({ menge: 0, minuten: 0, module: [] })
    expect(proben(frei)).toHaveLength(8)
    expect(frei.rest).toEqual([])
    const immer = plane(gelernt, JETZT, { ausnahmen: new Map(plan.tage.slice(0, 7).map((t) => [tagName(t.datum), 0])) })
    expect(immer.tage.slice(0, 7).every((t) => t.module.length === 0)).toBe(true)
    expect(immer.tage.flatMap((t) => t.module.filter((m) => m.modul === bloecke(plan)[0].modul))[0].wiederholungen).toBe(5)
  })

  it('kennt eine eigene Menge für das Wochenende und einzelne Tage', () => {
    // 28.12. ist ein Montag, 2. und 3.1. sind Samstag und Sonntag.
    const p = plane([], JETZT, { wochenende: 0.5, ausnahmen: new Map([['2026-12-30', 1.5]]) })
    expect(p.tage.slice(0, 8).map((t) => t.menge)).toEqual([1, 1, 1.5, 1, 1, 0.5, 0.5, 1])
    for (const t of plane([], JETZT, { wochenende: 0 }).tage) if ([0, 6].includes(t.datum.getDay())) expect(t.module).toEqual([])
    const themen = (menge: number) => plane([], JETZT, { ausnahmen: new Map([['2026-12-28', menge]]) }).tage[0].module.reduce((n, m) => n + m.themen.length, 0)
    expect(themen(1.5)).toBeGreaterThan(themen(0.5))
  })

  it('zieht Schwachstellen vor und wiederholt dort auch Aufgaben mit Tipps', () => {
    const gestern = new Date(2026, 11, 20)
    const alles = [
      ...lerne(Array.from({ length: 15 }, (_, i) => `rewe-c-k-${String(i + 1).padStart(3, '0')}`), gestern),
      ereignis(gestern, { art: 'gelesen', eintrag: 'rewe-c-s-001' }),
      ereignis(gestern, { art: 'aufgabe', eintrag: 'rewe-c-a-001', ergebnis: 'tipps' }),
    ]
    const mit = bloecke(plane(alles, JETZT, { schwach: new Set(['rewe/c']) })).filter((b) => b.modul === 'rewe')
    const ohne = bloecke(plane(alles)).filter((b) => b.modul === 'rewe')
    expect(mit[0]).toMatchObject({ thema: 'c', neu: false, schwach: true })
    expect(mit[0].aufgaben).toEqual(['rewe-c-a-001'])
    expect(ohne[0].thema).toBe('a')
    expect(ohne.flatMap((b) => b.aufgaben)).not.toContain('rewe-c-a-001')
  })

  it('ist leer ohne kommende Klausur', () => {
    expect(plane([], new Date(2027, 1, 20)).tage).toEqual([])
  })
})
