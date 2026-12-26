// Prüft alle Lerninhalte vor dem Hochladen: Format, eindeutige und unveränderte IDs, Quellen, Formeln, Graphen.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import katex from 'katex'
import { leseGraph } from '../src/daten/graph.ts'

const inhalte = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'inhalte')
const MODULE = ['rewe', 'fp', 'algo', 'netze', 'wima', 'wi']
const KENNUNG = { karte: 'k', mc: 'q', offen: 'q', aufgabe: 'a', klausur: 'p', skript: 's' }
const fehler = []
const melde = (wo, was) => fehler.push(`${wo}: ${was}`)
const lies = (pfad) => JSON.parse(readFileSync(join(inhalte, pfad), 'utf8'))

const dateien = new Map(lies('dateien.json').dateien.map((d) => [d.id, d]))
for (const d of dateien.values()) if (!existsSync(join(inhalte, d.pfad))) melde('dateien.json', `${d.pfad} fehlt`)
for (const [m, k] of Object.entries(lies('module.json').klausuren)) {
  if (!MODULE.includes(m)) melde('module.json', `unbekanntes Modul ${m}`)
  if (Number.isNaN(Date.parse(k.beginn))) melde('module.json', `${m}: ungültiger Beginn`)
}

/** IDs aus dem zuletzt gesicherten Stand: Keine darf verschwinden. */
function fruehereIds() {
  const git = (...args) =>
    execFileSync('git', ['-c', 'core.quotepath=off', '-C', inhalte, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1e9 })
  try {
    const pfade = git('ls-tree', '-r', '--name-only', 'HEAD').split('\n')
    const relevant = pfade.filter((p) => MODULE.some((m) => p.startsWith(`${m}/`)) && p.endsWith('.json') && !p.endsWith('/themen.json'))
    return relevant.flatMap((p) => JSON.parse(git('show', `HEAD:${p}`)).eintraege.map((e) => ({ id: e.id, version: e.version, text: JSON.stringify({ ...e, version: 0 }) })))
  } catch {
    return []
  }
}

const ids = new Map()
const zaehler = {}
for (const modul of MODULE) {
  if (!existsSync(join(inhalte, modul))) continue
  const themen = existsSync(join(inhalte, modul, 'themen.json')) ? lies(`${modul}/themen.json`).themen : []
  for (const t of themen) {
    for (const v of (t.videos ?? []).flatMap((v) => [v, ...(v.kapitel ?? [])])) {
      if (!v.titel?.trim() || !v.url?.startsWith('https://')) melde(`${modul}/themen.json ${t.id}`, 'Video braucht titel und eine https-Adresse')
    }
  }
  for (const name of readdirSync(join(inhalte, modul)).filter((n) => n.endsWith('.json') && n !== 'themen.json')) {
    const wo = `${modul}/${name}`
    const d = lies(wo)
    if (d.format !== 1 || d.modul !== modul || `${d.thema}.json` !== name) melde(wo, 'format, modul oder thema passt nicht zur Datei')
    if (d.thema !== 'klausur' && !themen.some((t) => t.id === d.thema)) melde(wo, 'Thema fehlt in themen.json')
    for (const e of d.eintraege) {
      const w = `${wo} ${e.id}`
      if (ids.has(e.id)) melde(w, 'ID doppelt')
      ids.set(e.id, e)
      if (!new RegExp(`^${modul}-${d.thema}-${KENNUNG[e.typ]}-\\d{3}$`).test(e.id)) melde(w, `ID hat nicht die Form modul-thema-${KENNUNG[e.typ]}-000`)
      if ((e.typ === 'klausur') !== (d.thema === 'klausur')) melde(w, 'Probeklausuren gehören nur in klausur.json')
      if (e.thema !== d.thema) melde(w, 'falsches Thema')
      if (!Number.isInteger(e.version) || e.version < 1) melde(w, 'version fehlt')
      if (!['unterlagen', 'ergaenzung'].includes(e.herkunft)) melde(w, 'herkunft fehlt')
      if (e.loesungVon && !['offiziell', 'claude'].includes(e.loesungVon)) melde(w, 'loesungVon ungültig')
      if (e.entfernt) continue
      if (!e.quellen?.length) melde(w, 'keine Quelle')
      const teile = e.typ === 'klausur' ? e.aufgaben.flatMap((a) => a.teile) : []
      const abschnitte = e.typ === 'skript' ? e.abschnitte : []
      for (const q of [...(e.quellen ?? []), ...teile.flatMap((t) => t.quellen), ...abschnitte.flatMap((a) => a.quellen)]) {
        const datei = dateien.get(q.datei)
        if (!datei) melde(w, `Quelle ${q.datei} unbekannt`)
        else if (!(q.seite >= 1 && q.seite <= datei.seiten)) melde(w, `Seite ${q.seite} gibt es in ${q.datei} nicht`)
      }
      const texte =
        e.typ === 'karte'
          ? [e.vorne, e.hinten]
          : e.typ === 'mc'
            ? [e.frage, e.erklaerung, ...e.antworten.flatMap((a) => [a.text, a.warum ?? '–'])]
            : e.typ === 'offen'
              ? [e.frage, e.loesung, ...(e.erklaerung === undefined ? [] : [e.erklaerung])]
              : e.typ === 'aufgabe'
                ? [e.titel, e.frage, ...e.tipps, e.loesung]
                : e.typ === 'klausur'
                  ? [e.titel, e.hilfsmittel, ...e.aufgaben.map((a) => a.titel), ...teile.flatMap((t) => [t.frage, t.loesung])]
                  : e.typ === 'skript'
                    ? [...abschnitte.flatMap((a) => [a.titel, a.text, a.folie]), ...e.kernpunkte]
                    : (melde(w, `Typ ${e.typ} unbekannt`), [])
      if (texte.some((t) => typeof t !== 'string' || !t.trim())) melde(w, 'leerer Text')
      if (e.typ === 'mc') {
        if (e.antworten.length < 3) melde(w, 'weniger als 3 Antworten')
        if (!e.antworten.some((a) => a.richtig)) melde(w, 'keine richtige Antwort')
        if (new Set(e.antworten.map((a) => a.text)).size !== e.antworten.length) melde(w, 'gleiche Antworten')
      }
      if (['offen', 'aufgabe'].includes(e.typ) && !e.loesungVon) melde(w, 'Lösung ohne loesungVon')
      if (e.typ === 'aufgabe' && !e.tipps.length) melde(w, 'Aufgabe ohne Tipp')
      if (e.typ === 'skript') {
        if (d.eintraege.some((x) => x !== e && x.typ === 'skript' && !x.entfernt)) melde(w, 'mehr als ein Skript im Thema')
        if (!abschnitte.length || e.kernpunkte.length < 3) melde(w, 'braucht Abschnitte und mindestens 3 Kernpunkte')
        for (const a of abschnitte) if (!a.quellen?.length) melde(w, `Abschnitt ${a.titel}: keine Quelle`)
      }
      if (e.typ === 'klausur') {
        if (!(e.minuten > 0)) melde(w, 'minuten fehlt')
        if (new Set(teile.map((t) => t.nr)).size !== teile.length) melde(w, 'Teilnummer doppelt')
        for (const t of teile) {
          if (!(t.punkte > 0)) melde(w, `Teil ${t.nr}: Punkte fehlen`)
          if (!t.quellen?.length) melde(w, `Teil ${t.nr}: keine Quelle`)
          if (!t.loesungVon) melde(w, `Teil ${t.nr}: loesungVon fehlt`)
          if (!themen.some((x) => x.id === t.thema)) melde(w, `Teil ${t.nr}: Thema ${t.thema} fehlt in themen.json`)
        }
      }
      for (const t of texte) pruefeText(w, t ?? '')
      zaehler[wo] ??= { karte: 0, mc: 0, offen: 0, aufgabe: 0, klausur: 0, skript: 0 }
      zaehler[wo][e.typ]++
    }
  }
}

function pruefeText(w, text) {
  for (const [, graph] of text.matchAll(/^```graph\n([\s\S]*?)^```/gm)) {
    try {
      leseGraph(graph)
    } catch (f) {
      melde(w, f.message)
    }
  }
  const ohneCode = text.replace(/```[\s\S]*?```|`[^`]*`/g, '')
  if ((ohneCode.match(/(?<!\\)\$/g) ?? []).length % 2) melde(w, 'ungerade Zahl von $')
  for (const [, a, b] of ohneCode.matchAll(/\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g)) {
    try {
      katex.renderToString(a ?? b, { throwOnError: true, displayMode: a !== undefined })
    } catch (f) {
      melde(w, `Formel fehlerhaft: ${f.message}`)
    }
  }
}

for (const f of fruehereIds()) {
  const e = ids.get(f.id)
  if (!e) melde(f.id, 'ID ist verschwunden. Statt löschen: entfernt: true')
  else if (JSON.stringify({ ...e, version: 0 }) !== f.text && e.version <= f.version) melde(f.id, 'geändert, aber version nicht erhöht')
}

console.table(zaehler)
if (fehler.length) {
  console.error(`${fehler.length} Fehler:\n` + fehler.join('\n'))
  process.exit(1)
}
console.log(`In Ordnung: ${ids.size} Einträge, ${dateien.size} Dateien.`)
