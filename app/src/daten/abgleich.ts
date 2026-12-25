import { Github, GithubFehler, type Verzeichnis } from './github'
import type { Speicher } from './speicher'
import { MODULE, type Ereignis } from './typen'

const VERSUCHE = 6
const INHALT = new RegExp(`^(module\\.json|dateien\\.json|(${MODULE.map((m) => m.id).join('|')})/[^/]+\\.json)$`)
const LERNSTAND = /^lernstand\/([^/]+)\/([^/]+\.jsonl)$/

export interface Ergebnis {
  neueEreignisse: Ereignis[]
  inhalteGeaendert: boolean
  /** Dateien, die sich nicht lesen ließen */
  fehlerhaft: string[]
}

export interface Umgebung {
  speicher: Speicher
  github: Github
  geraet: string
  geraetName: string
  warte?: (ms: number) => Promise<void>
  zufall?: () => number
}

const schlafe = (ms: number) => new Promise<void>((fertig) => setTimeout(fertig, ms))

/** Ein vollständiger Durchlauf: Geändertes holen, eigenen Lernstand senden. */
export async function gleicheAb(u: Umgebung): Promise<Ergebnis> {
  const zweig = await u.github.pruefe()
  const verzeichnis = await u.github.verzeichnis(zweig)
  const fehlerhaft: string[] = []

  const inhalteGeaendert = await holeInhalte(u, verzeichnis, fehlerhaft)
  const neueEreignisse = await holeLernstand(u, verzeichnis, fehlerhaft)
  neueEreignisse.push(...(await sende(u, verzeichnis, zweig, fehlerhaft)))

  await u.speicher.setze('verzeichnis', Object.fromEntries(verzeichnis))
  await u.speicher.setze('letzterAbgleich', new Date().toISOString())
  return { neueEreignisse, inhalteGeaendert, fehlerhaft }
}

async function holeInhalte(u: Umgebung, verzeichnis: Verzeichnis, fehlerhaft: string[]): Promise<boolean> {
  const lokal = new Map((await u.speicher.alleInhalte()).map((d) => [d.pfad, d.sha]))
  const zuHolen = [...verzeichnis].filter(([pfad, sha]) => INHALT.test(pfad) && lokal.get(pfad) !== sha)
  let geaendert = false

  await parallel(zuHolen, 6, async ([pfad, sha]) => {
    const text = await u.github.ladeText(sha)
    try {
      await u.speicher.schreibeInhalt({ pfad, sha, daten: JSON.parse(text) })
      geaendert = true
    } catch {
      fehlerhaft.push(pfad)
    }
  })

  for (const pfad of lokal.keys()) {
    if (!verzeichnis.has(pfad)) {
      await u.speicher.loescheInhalt(pfad)
      geaendert = true
    }
  }
  return geaendert
}

async function holeLernstand(u: Umgebung, verzeichnis: Verzeichnis, fehlerhaft: string[]): Promise<Ereignis[]> {
  const gelesen = (await u.speicher.lies<Record<string, string>>('gelesen')) ?? {}
  const zuHolen = [...verzeichnis].filter(([pfad, sha]) => LERNSTAND.test(pfad) && gelesen[pfad] !== sha)
  const neu: Ereignis[] = []

  await parallel(zuHolen, 6, async ([pfad, sha]) => {
    const [, geraet, datei] = LERNSTAND.exec(pfad)!
    const { ereignisse, defekt } = liesZeilen(await u.github.ladeText(sha))
    if (defekt) fehlerhaft.push(pfad)
    neu.push(...(await u.speicher.uebernimm(ereignisse, geraet === u.geraet ? datei : undefined)))
    gelesen[pfad] = sha
  })

  // Erst nach dem Speichern abhaken: Bei einem Abbruch wird die Datei einfach noch einmal gelesen.
  if (zuHolen.length > 0) await u.speicher.setze('gelesen', gelesen)
  return neu
}

async function sende(u: Umgebung, verzeichnis: Verzeichnis, zweig: string, fehlerhaft: string[]): Promise<Ereignis[]> {
  const warte = u.warte ?? schlafe
  const zufall = u.zufall ?? Math.random
  const nachgeladen: Ereignis[] = []

  for (const ablage of Object.keys(await u.speicher.offene())) {
    const pfad = `lernstand/${u.geraet}/${ablage}`
    for (let versuch = 1; ; versuch++) {
      const anzahl = (await u.speicher.offene())[ablage] ?? 0
      const text = schreibeZeilen(await u.speicher.inAblage(ablage))
      try {
        const sha = await u.github.schreibe(pfad, text, zweig, `Lernstand ${u.geraetName}`, verzeichnis.get(pfad))
        verzeichnis.set(pfad, sha)
        const gelesen = (await u.speicher.lies<Record<string, string>>('gelesen')) ?? {}
        await u.speicher.setze('gelesen', { ...gelesen, [pfad]: sha })
        await u.speicher.hochgeladen(ablage, anzahl)
        break
      } catch (f) {
        if (!(f instanceof GithubFehler) || f.art !== 'konflikt' || versuch >= VERSUCHE) throw f
        // Ein anderes Gerät war schneller: kurz warten, Stand neu holen, noch einmal.
        await warte(300 * 2 ** (versuch - 1) * (0.5 + zufall()))
        const frisch = await u.github.verzeichnis(zweig)
        verzeichnis.clear()
        for (const [p, s] of frisch) verzeichnis.set(p, s)
        nachgeladen.push(...(await holeLernstand(u, verzeichnis, fehlerhaft)))
      }
    }
  }
  return nachgeladen
}

export function schreibeZeilen(ereignisse: readonly Ereignis[]): string {
  return [...ereignisse]
    .sort((a, b) => (a.zeit < b.zeit ? -1 : a.zeit > b.zeit ? 1 : a.id < b.id ? -1 : 1))
    .map((e) => JSON.stringify(e) + '\n')
    .join('')
}

export function liesZeilen(text: string): { ereignisse: Ereignis[]; defekt: boolean } {
  const ereignisse: Ereignis[] = []
  let defekt = false
  for (const zeile of text.split('\n')) {
    if (!zeile.trim()) continue
    try {
      const e = JSON.parse(zeile) as Ereignis
      if (istEreignis(e)) ereignisse.push(e)
      else defekt = true
    } catch {
      defekt = true
    }
  }
  return { ereignisse, defekt }
}

export function istEreignis(e: unknown): e is Ereignis {
  if (typeof e !== 'object' || e === null) return false
  const x = e as Record<string, unknown>
  return (
    typeof x.id === 'string' &&
    typeof x.geraet === 'string' &&
    typeof x.art === 'string' &&
    typeof x.zeit === 'string' &&
    !Number.isNaN(Date.parse(x.zeit))
  )
}

async function parallel<T>(liste: T[], breite: number, tue: (x: T) => Promise<void>): Promise<void> {
  const rest = [...liste]
  await Promise.all(
    Array.from({ length: Math.min(breite, rest.length) }, async () => {
      for (let x = rest.shift(); x !== undefined; x = rest.shift()) await tue(x)
    }),
  )
}
