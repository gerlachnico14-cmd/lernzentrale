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
// Die Nummern stehen im Text und werden nie neu vergeben. Was in der App-Datei steht, aber nicht im Text,
// bleibt unverändert. Geänderte Einträge bekommen eine höhere version.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const inhalte = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'inhalte')

/** @returns {any[]} */
export function lesen(text, modul, thema) {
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
    const kopf = !code && /^#(k|mc|o) (\d+) \| ([^|]+?)(?: \| (.+))?$/.exec(zeile)
    if (kopf) bloecke.push({ art: kopf[1], nr: Number(kopf[2]), quellen: kopf[3], marken: (kopf[4] ?? '').split(/\s+/).filter(Boolean), zeilen: [] })
    else if (bloecke.length) bloecke.at(-1).zeilen.push(zeile)
    else if (zeile.trim()) throw new Error(`${thema}: Text vor dem ersten Eintrag: ${zeile}`)
  }
  return bloecke.map((b) => {
    const wo = `${thema} #${b.art} ${b.nr}`
    const id = `${modul}-${thema}-${b.art === 'k' ? 'k' : 'q'}-${String(b.nr).padStart(3, '0')}`
    const quellen = b.quellen.split(/\s+/).map((s) => {
      // B2:5 trennt Kürzel mit Ziffer von der Seite, sonst reicht A13.
      const [, name, seite, folie] = /^(\w+):(\d+)(?:\/(\S+))?$/.exec(s) ?? /^([A-Za-z]+)(\d+)(?:\/(\S+))?$/.exec(s) ?? []
      const ziel = kuerzel.get(name)
      if (!ziel) throw new Error(`${wo}: unbekanntes Quellenkürzel ${s}`)
      const gedruckt = folie ?? (ziel.versatz ? String(Number(seite) + ziel.versatz) : undefined)
      return { datei: ziel.datei, seite: Number(seite), ...(gedruckt && gedruckt !== seite && { folie: gedruckt }) }
    })
    const punkte = b.marken.map((m) => /^p([\d.]+)$/.exec(m)?.[1]).find(Boolean)
    const unbekannt = b.marken.find((m) => !/^(off|erg|p[\d.]+)$/.test(m))
    if (unbekannt) throw new Error(`${wo}: unbekannte Angabe ${unbekannt}`)
    const basis = {
      id,
      typ: { k: 'karte', mc: 'mc', o: 'offen' }[b.art],
      thema,
      version: 1,
      herkunft: b.marken.includes('erg') ? 'ergaenzung' : 'unterlagen',
      ...(b.art !== 'k' && { loesungVon: b.marken.includes('off') ? 'offiziell' : 'claude' }),
      quellen,
    }
    if (b.art === 'mc') return { ...basis, ...mc(b.zeilen, wo) }
    const teile = trenne(b.zeilen)
    if (teile.length < 2 || teile.length > (b.art === 'k' ? 2 : 3) || teile.some((t) => !t)) throw new Error(`${wo}: Teile zwischen --- stimmen nicht`)
    if (b.art === 'k') return { ...basis, vorne: teile[0], hinten: teile[1] }
    return { ...basis, frage: teile[0], loesung: teile[1], ...(teile[2] && { erklaerung: teile[2] }), ...(punkte && { punkte: Number(punkte) }) }
  })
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
    const neu = lesen(readFileSync(pfad, 'utf8'), modul, thema)
    const ziel = join(inhalte, modul, `${thema}.json`)
    const alt = existsSync(ziel) ? JSON.parse(readFileSync(ziel, 'utf8')).eintraege : []
    const eintraege = zusammenfuehren(alt, neu)
    mkdirSync(dirname(ziel), { recursive: true })
    writeFileSync(ziel, JSON.stringify({ format: 1, modul, thema, eintraege }, null, 1) + '\n')
    const n = (typ) => eintraege.filter((e) => e.typ === typ && !e.entfernt).length
    console.log(`${modul}/${thema}: ${n('karte')} Karten, ${n('mc')} MC, ${n('offen')} offen`)
  }
}
