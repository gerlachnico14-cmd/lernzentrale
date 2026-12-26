import type { Klausuren } from './lernstand'
import type { InhaltsDatei } from './speicher'
import { istModul, modulVon, type Datei, type Eintrag, type Karte, type ModulDatei, type ModulId, type Thema, type ThemenDatei, type ThemenListe, type Video } from './typen'

/** Alle Lerninhalte im Speicher, aufbereitet aus den Dateien des privaten Repositorys. */
export class Inhalte {
  eintraege: Eintrag[] = []
  nachId = new Map<string, Eintrag>()
  themen = new Map<ModulId, Thema[]>()
  dateien = new Map<string, Datei>()
  klausuren: Klausuren = {}

  constructor(quellen: readonly InhaltsDatei[] = []) {
    const themenDateien: ThemenDatei[] = []
    for (const { pfad, daten } of quellen) {
      if (pfad === 'module.json') this.klausuren = (daten as ModulDatei).klausuren ?? {}
      else if (pfad === 'dateien.json') for (const d of (daten as { dateien: Datei[] }).dateien ?? []) this.dateien.set(d.id, d)
      else if (pfad.endsWith('/themen.json')) {
        const liste = daten as ThemenListe
        if (istModul(liste.modul)) this.themen.set(liste.modul, liste.themen ?? [])
      } else if (Array.isArray((daten as ThemenDatei).eintraege)) themenDateien.push(daten as ThemenDatei)
    }

    // Reihenfolge wie in themen.json, innerhalb eines Themas wie in der Datei.
    const rang = (d: ThemenDatei) => {
      const i = this.themen.get(d.modul)?.findIndex((t) => t.id === d.thema) ?? -1
      return i < 0 ? 999 : i
    }
    themenDateien.sort((a, b) => rang(a) - rang(b) || (a.thema < b.thema ? -1 : 1))
    for (const d of themenDateien) {
      for (const e of d.eintraege) {
        if (e.entfernt || this.nachId.has(e.id)) continue
        this.eintraege.push(e)
        this.nachId.set(e.id, e)
      }
    }
  }

  karten(): Karte[] {
    return this.eintraege.filter((e): e is Karte => e.typ === 'karte')
  }

  themaTitel(modul: ModulId, thema: string): string {
    return this.themen.get(modul)?.find((t) => t.id === thema)?.titel ?? thema
  }

  /** Klausurgewicht des Themas, 1 bis 3 */
  gewicht(e: { id: string; thema: string }): 1 | 2 | 3 {
    return this.themen.get(modulVon(e.id)!)?.find((t) => t.id === e.thema)?.gewicht ?? 2
  }

  /** Nur https-Links: Inhaltsdateien sollen keine anderen Adressen öffnen können. */
  videos(modul: ModulId, thema: string): Video[] {
    const https = (v: { url: string }) => v.url.startsWith('https://')
    const videos = this.themen.get(modul)?.find((t) => t.id === thema)?.videos ?? []
    return videos.filter(https).map((v) => ({ ...v, kapitel: v.kapitel?.filter(https) }))
  }

  dateienVon(modul: ModulId): Datei[] {
    return [...this.dateien.values()].filter((d) => d.modul === modul)
  }
}
