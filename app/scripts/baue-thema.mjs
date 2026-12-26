// Wandelt kurz geschriebene Lerninhalte in das Datenformat der App um.
// Aufruf: node app/scripts/baue-thema.mjs arbeitsdaten/texte/<modul>/<thema>.md [...]
//
// Aufbau einer Textdatei:
//   @quelle A rewe-skript-a          Kürzel für eine Datei
//   @quelle B2 rewe-skript-b-2 +100  aufgedruckte Zahl = PDF-Seite + 100
//   #k 1 | A13 A16                   Karte, Quellen als Kürzel + PDF-Seite (A13/12: aufgedruckt ist 12)
//   Vorderseite
//   ---
//   Rückseite
//   #mc 1 | A14 | off                Multiple Choice, off = offizielle Lösung, erg = Ergänzung
//   Frage
//   + richtige Antwort :: warum
//   - falsche Antwort :: warum
//   = Erklärung
//   #o 2 | UA3 | p6                  offene Frage mit 6 Punkten
//   Frage
//   ---
//   Lösung
//   ---
//   Erklärung (optional)
//
//   #a 1 | UA3 | p8                  Aufgabe mit Tipps: erste Zeile ist der Titel
//   Titel
//   Aufgabenstellung
//   ---
//   Tipp (einer oder mehrere, je durch --- getrennt)
//   ---
//   Lösung
//
// Probeklausuren stehen in <modul>/klausur.md:
//   #p 1 | A13                       Klausur, darunter Titel und Angaben
//   Titel
//   minuten: 120
//   hilfsmittel: keine
//   hinweis: …                       (optional)
//   ## Aufgabe 1: Bilanz             Überschrift einer Aufgabe
//   #t 1a | A14 | p6 off t:bilanz    Teil mit Punkten und Thema
//   Frage
//   ---
//   Lösung
//   #t 1b = rewe-bilanz-q-005 | p6   übernimmt Frage, Lösung, Quellen und Thema eines vorhandenen Eintrags
//
// Lernskripte dürfen in einer eigenen Datei stehen (arbeitsdaten/skripte/<modul>/<thema>.md):
//   #s 1
//   ## Titel des Abschnitts | A13 A14 | erg    erg = Ergänzung, nicht aus den Unterlagen
//   Text, Kästen als > **Merke:** … oder > **Beispiel:** …
//   ---
//   Kurzfassung für die Folie
//   ## Kernpunkte                              letzter Abschnitt, ein Punkt je Zeile
//   - Punkt
//
// Die Nummern stehen im Text und werden nie neu vergeben. Was in der App-Datei steht, aber nicht im Text,
// bleibt unverändert. Geänderte Einträge bekommen eine höhere version.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const inhalte = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'inhalte')
const KOPF = /^#(?:(k|mc|o|a|p) (\d+) \| ([^|]+?)(?: \| (.+))?|(s) (\d+))$/
const HERKUNFT = /^Klausur (?:SoSe|WiSe|WS|SS) \d[\d/]*(?:, Aufgabe \d[\w.]*?(?: und \d\w*)?)?(?: \([^)]*\))?\.\s+/
const TEIL = /^#t ([\w.]+)(?: = (\S+))?(?: \| ([^|]+?))?(?: \| (.+))?$/
const TYP = { k: 'karte', mc: 'mc', o: 'offen', a: 'aufgabe', p: 'klausur', s: 'skript' }
const KENNUNG = { k: 'k', mc: 'q', o: 'q', a: 'a', p: 'p', s: 's' }

/**
 * @param {(id: string) => any} [vorhanden] sucht einen vorhandenen Eintrag, nur für Probeklausuren nötig
 * @returns {any[]}
 */
export function lesen(text, modul, thema, vorhanden = () => undefined) {
  const kuerzel = new Map()
  const bloecke = []
  let code = false
  for (const zeile of text.replace(/\r/g, '').split('\n')) {
    if (zeile.startsWith('```')) code = !code
    const q = !code && /^@quelle (\S+) (\S+)(?: \+?(-?\d+))?$/.exec(zeile)
    if (q) {
      kuerzel.set(q[1], { datei: q[2], versatz: Number(q[3] ?? 0) })
      continue
    }
    const kopf = !code && KOPF.exec(zeile)
    if (kopf) bloecke.push({ art: kopf[1] ?? kopf[5], nr: Number(kopf[2] ?? kopf[6]), quellen: kopf[3], marken: (kopf[4] ?? '').split(/\s+/).filter(Boolean), zeilen: [] })
    else if (bloecke.length) bloecke.at(-1).zeilen.push(zeile)
    else if (zeile.trim()) throw new Error(`${thema}: Text vor dem ersten Eintrag: ${zeile}`)
  }
  const quellenVon = (angabe, wo) =>
    angabe.split(/\s+/).map((s) => {
      // B2:5 trennt Kürzel mit Ziffer von der Seite, sonst reicht A13.
      const [, name, seite, folie] = /^(\w+):(\d+)(?:\/(\S+))?$/.exec(s) ?? /^([A-Za-z]+)(\d+)(?:\/(\S+))?$/.exec(s) ?? []
      const ziel = kuerzel.get(name)
      if (!ziel) throw new Error(`${wo}: unbekanntes Quellenkürzel ${s}`)
      const gedruckt = folie ?? (ziel.versatz ? String(Number(seite) + ziel.versatz) : undefined)
      return { datei: ziel.datei, seite: Number(seite), ...(gedruckt && gedruckt !== seite && { folie: gedruckt }) }
    })
  const punkteVon = (marken) => Number(marken.map((m) => /^p([\d.]+)$/.exec(m)?.[1]).find(Boolean) ?? 0)

  return bloecke.map((b) => {
    const wo = `${thema} #${b.art} ${b.nr}`
    const id = `${modul}-${thema}-${KENNUNG[b.art]}-${String(b.nr).padStart(3, '0')}`
    if (b.art === 's') return { id, typ: 'skript', thema, version: 1, herkunft: 'unterlagen', ...skript(b.zeilen, wo, quellenVon) }
    const quellen = quellenVon(b.quellen, wo)
    const punkte = punkteVon(b.marken)
    const unbekannt = b.marken.find((m) => !/^(off|erg|p[\d.]+)$/.test(m))
    if (unbekannt) throw new Error(`${wo}: unbekannte Angabe ${unbekannt}`)
    const basis = {
      id,
      typ: TYP[b.art],
      thema,
      version: 1,
      herkunft: b.marken.includes('erg') ? 'ergaenzung' : 'unterlagen',
      ...(b.art !== 'k' && b.art !== 'p' && { loesungVon: b.marken.includes('off') ? 'offiziell' : 'claude' }),
      quellen,
    }
    if (b.art === 'mc') return { ...basis, ...mc(b.zeilen, wo) }
    if (b.art === 'p') return { ...basis, ...klausur(b.zeilen, wo, { quellenVon, punkteVon, vorhanden }) }
    const teile = trenne(b.zeilen)
    if (b.art === 'a') {
      const [titel, ...rest] = teile[0].split('\n')
      const frage = rest.join('\n').trim()
      if (teile.length < 3 || !frage || teile.some((t) => !t)) throw new Error(`${wo}: braucht Titel, Aufgabe, mindestens einen Tipp und eine Lösung`)
      return { ...basis, titel: titel.trim(), frage, tipps: teile.slice(1, -1), loesung: teile.at(-1), ...(punkte && { punkte }) }
    }
    if (teile.length < 2 || teile.length > (b.art === 'k' ? 2 : 3) || teile.some((t) => !t)) throw new Error(`${wo}: Teile zwischen --- stimmen nicht`)
    if (b.art === 'k') return { ...basis, vorne: teile[0], hinten: teile[1] }
    return { ...basis, frage: teile[0], loesung: teile[1], ...(teile[2] && { erklaerung: teile[2] }), ...(punkte && { punkte }) }
  })
}

function skript(zeilen, wo, quellenVon) {
  const teile = []
  let code = false
  for (const z of zeilen) {
    if (z.startsWith('```')) code = !code
    if (!code && z.startsWith('## ')) teile.push({ kopf: z.slice(3).split(' | ').map((x) => x.trim()), zeilen: [] })
    else if (teile.length) teile.at(-1).zeilen.push(z)
    else if (z.trim()) throw new Error(`${wo}: Text vor dem ersten Abschnitt: ${z}`)
  }
  const ende = teile.pop()
  if (ende?.kopf[0] !== 'Kernpunkte' || !teile.length) throw new Error(`${wo}: braucht Abschnitte und am Ende ## Kernpunkte`)
  const kernpunkte = ende.zeilen.filter((z) => z.trim()).map((z) => {
    if (!z.startsWith('- ')) throw new Error(`${wo}: Kernpunkt ohne Spiegelstrich: ${z}`)
    return z.slice(2).trim()
  })
  const abschnitte = teile.map(({ kopf: [titel, quellen, marke], zeilen }) => {
    const texte = trenne(zeilen)
    if (!quellen) throw new Error(`${wo}, ${titel}: Quelle fehlt`)
    if (marke && marke !== 'erg') throw new Error(`${wo}, ${titel}: unbekannte Angabe ${marke}`)
    if (texte.length !== 2 || texte.some((t) => !t)) throw new Error(`${wo}, ${titel}: braucht Text und Folie, getrennt durch ---`)
    return { titel, text: texte[0], folie: texte[1], quellen: quellenVon(quellen, wo), ...(marke && { ergaenzung: true }) }
  })
  const quellen = [...new Map(abschnitte.flatMap((a) => a.quellen).map((q) => [`${q.datei} ${q.seite}`, q])).values()]
  return { quellen, abschnitte, kernpunkte }
}

function klausur(zeilen, wo, { quellenVon, punkteVon, vorhanden }) {
  const kopf = []
  const aufgaben = []
  let code = false
  for (const z of zeilen) {
    if (z.startsWith('```')) code = !code
    const teil = !code && TEIL.exec(z)
    if (!code && z.startsWith('## ')) aufgaben.push({ titel: z.slice(3).trim(), teile: [] })
    else if (teil) {
      if (!aufgaben.length) throw new Error(`${wo}: Teil ${teil[1]} steht vor der ersten Aufgabe`)
      // Bei einer Übernahme gibt es keine eigenen Quellen, nur Angaben.
      const marken = (teil[2] ? `${teil[3] ?? ''} ${teil[4] ?? ''}` : (teil[4] ?? '')).split(/\s+/).filter(Boolean)
      aufgaben.at(-1).teile.push({ nr: teil[1], aus: teil[2], quellen: teil[3], marken, zeilen: [] })
    } else if (aufgaben.at(-1)?.teile.length) aufgaben.at(-1).teile.at(-1).zeilen.push(z)
    else if (!aufgaben.length) kopf.push(z)
    else if (z.trim()) throw new Error(`${wo}: Text vor dem ersten Teil: ${z}`)
  }
  const angabe = (name) => kopf.map((z) => new RegExp(`^${name}: (.+)$`).exec(z)?.[1].trim()).find(Boolean)
  const titel = kopf.find((z) => z.trim())?.trim()
  const minuten = Number(angabe('minuten'))
  const hilfsmittel = angabe('hilfsmittel')
  const hinweis = angabe('hinweis')
  if (!titel || !minuten || !hilfsmittel || !aufgaben.length) throw new Error(`${wo}: Titel, minuten, hilfsmittel oder Aufgaben fehlen`)

  const fertig = aufgaben.map((a) => ({
    titel: a.titel,
    teile: a.teile.map((t) => {
      const woTeil = `${wo}, Teil ${t.nr}`
      const punkte = punkteVon(t.marken)
      if (!punkte) throw new Error(`${woTeil}: Punkte fehlen`)
      const thema = t.marken.find((m) => m.startsWith('t:'))?.slice(2)
      if (t.aus) {
        const e = vorhanden(t.aus)
        if (!e?.frage || !e.loesung) throw new Error(`${woTeil}: ${t.aus} gibt es nicht oder hat keine Lösung`)
        const loesung = e.erklaerung ? `${e.loesung}\n\n${e.erklaerung}` : e.loesung
        // In der Probeklausur selbst ist klar, aus welcher Klausur die Frage stammt.
        const frage = e.frage.replace(HERKUNFT, '')
        return { nr: t.nr, thema: thema ?? e.thema, frage, loesung, punkte, loesungVon: e.loesungVon, quellen: e.quellen }
      }
      const texte = trenne(t.zeilen)
      if (texte.length !== 2 || texte.some((x) => !x)) throw new Error(`${woTeil}: Frage und Lösung zwischen --- stimmen nicht`)
      if (!thema || !t.quellen) throw new Error(`${woTeil}: Thema (t:…) oder Quelle fehlt`)
      return {
        nr: t.nr,
        thema,
        frage: texte[0],
        loesung: texte[1],
        punkte,
        loesungVon: t.marken.includes('off') ? 'offiziell' : 'claude',
        quellen: quellenVon(t.quellen, woTeil),
      }
    }),
  }))
  const nummern = fertig.flatMap((a) => a.teile.map((t) => t.nr))
  if (new Set(nummern).size !== nummern.length) throw new Error(`${wo}: Teilnummer doppelt`)
  return { titel, minuten, hilfsmittel, ...(hinweis && { hinweis }), aufgaben: fertig }
}

/** Teilt an Zeilen mit --- außerhalb von Codeblöcken. */
function trenne(zeilen) {
  const teile = [[]]
  let code = false
  for (const z of zeilen) {
    if (z.startsWith('```')) code = !code
    if (!code && z === '---') teile.push([])
    else teile.at(-1).push(z)
  }
  return teile.map((t) => t.join('\n').trim())
}

function mc(zeilen, wo) {
  const frage = []
  const antworten = []
  const erklaerung = []
  let ziel = frage
  let code = false
  for (const z of zeilen) {
    if (z.startsWith('```')) code = !code
    const a = !code && /^([+-]) (.+)$/.exec(z)
    // Aufzählungen in der Frage beginnen mit *, damit sie nicht als Antwort zählen.
    if (a && ziel !== erklaerung) {
      const [text, warum] = a[2].split(' :: ')
      antworten.push({ text: text.trim(), richtig: a[1] === '+', ...(warum && { warum: warum.trim() }) })
      ziel = antworten
    } else if (!code && z.startsWith('= ')) {
      ziel = erklaerung
      erklaerung.push(z.slice(2))
    } else if (ziel === antworten) {
      if (z.trim()) throw new Error(`${wo}: Zeile zwischen den Antworten: ${z}`)
    } else ziel.push(z)
  }
  if (!antworten.length || !erklaerung.length) throw new Error(`${wo}: Antworten oder Erklärung fehlen`)
  return { frage: frage.join('\n').trim(), antworten, erklaerung: erklaerung.join('\n').trim() }
}

/** Führt neue Einträge mit den vorhandenen zusammen, ohne IDs zu verlieren. */
export function zusammenfuehren(alt, neu) {
  const vergleich = (e) => {
    const { version: _, ...rest } = e
    return JSON.stringify(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1)))
  }
  const doppelt = neu.map((e) => e.id).filter((id, i, alle) => alle.indexOf(id) !== i)
  if (doppelt.length) throw new Error(`Nummer doppelt: ${doppelt.join(', ')}`)
  const neueNachId = new Map(neu.map((e) => [e.id, e]))
  const altIds = new Set(alt.map((e) => e.id))
  const behalten = alt.map((e) => {
    const n = neueNachId.get(e.id)
    return !n || vergleich(n) === vergleich(e) ? e : { ...n, version: e.version + 1 }
  })
  return [...behalten, ...neu.filter((e) => !altIds.has(e.id))]
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const pfad of process.argv.slice(2)) {
    const thema = basename(pfad, '.md')
    const modul = basename(dirname(pfad))
    const neu = lesen(readFileSync(pfad, 'utf8'), modul, thema, (id) => {
      const quelle = join(inhalte, modul, `${id.split('-').slice(1, -2).join('-')}.json`)
      return existsSync(quelle) ? JSON.parse(readFileSync(quelle, 'utf8')).eintraege.find((e) => e.id === id) : undefined
    })
    const ziel = join(inhalte, modul, `${thema}.json`)
    const alt = existsSync(ziel) ? JSON.parse(readFileSync(ziel, 'utf8')).eintraege : []
    const eintraege = zusammenfuehren(alt, neu)
    mkdirSync(dirname(ziel), { recursive: true })
    writeFileSync(ziel, JSON.stringify({ format: 1, modul, thema, eintraege }, null, 1) + '\n')
    const n = (typ) => eintraege.filter((e) => e.typ === typ && !e.entfernt).length
    console.log(`${modul}/${thema}: ${n('karte')} Karten, ${n('mc')} MC, ${n('offen')} offen, ${n('aufgabe')} Aufgaben, ${n('klausur')} Klausuren, ${n('skript')} Skript`)
  }
}
