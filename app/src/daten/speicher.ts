import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Ereignis } from './typen'

/** Ein Ereignis auf diesem Gerät. „ablage“ ist die eigene Datei, in der es hochgeladen wird. */
interface Satz {
  id: string
  e: Ereignis
  ablage?: string
}

export interface InhaltsDatei {
  pfad: string
  sha: string
  daten: unknown
}

interface Schema extends DBSchema {
  ereignisse: { key: string; value: Satz; indexes: { ablage: string } }
  inhalte: { key: string; value: InhaltsDatei }
  pdfs: { key: string; value: { sha: string; daten: ArrayBuffer } }
  meta: { key: string; value: unknown }
}

export interface Zugang {
  besitzer: string
  repo: string
  schluessel: string
}

/** Alles, was auf dem Gerät liegt (IndexedDB). */
export class Speicher {
  private constructor(private db: IDBPDatabase<Schema>) {}

  static async oeffne(name = 'lernzentrale'): Promise<Speicher> {
    const db = await openDB<Schema>(name, 1, {
      upgrade(db) {
        db.createObjectStore('ereignisse', { keyPath: 'id' }).createIndex('ablage', 'ablage')
        db.createObjectStore('inhalte', { keyPath: 'pfad' })
        db.createObjectStore('pdfs', { keyPath: 'sha' })
        db.createObjectStore('meta')
      },
    })
    return new Speicher(db)
  }

  schliesse(): void {
    this.db.close()
  }

  async lies<T>(name: string): Promise<T | undefined> {
    return (await this.db.get('meta', name)) as T | undefined
  }

  async setze(name: string, wert: unknown): Promise<void> {
    if (wert === undefined) await this.db.delete('meta', name)
    else await this.db.put('meta', wert, name)
  }

  // ---------- Ereignisse ----------

  async alleEreignisse(): Promise<Ereignis[]> {
    return (await this.db.getAll('ereignisse')).map((s) => s.e)
  }

  /** Speichert eigene Ereignisse und merkt die Datei zum Hochladen vor, beides in einem Schritt. */
  async schreibeEigene(ereignisse: readonly Ereignis[], ablage: string): Promise<Ereignis[]> {
    const tx = this.db.transaction(['ereignisse', 'meta'], 'readwrite')
    const neu: Ereignis[] = []
    for (const e of ereignisse) {
      if (await tx.objectStore('ereignisse').getKey(e.id)) continue
      await tx.objectStore('ereignisse').put({ id: e.id, e, ablage })
      neu.push(e)
    }
    if (neu.length > 0) {
      const offen = ((await tx.objectStore('meta').get('offen')) ?? {}) as Record<string, number>
      offen[ablage] = (offen[ablage] ?? 0) + neu.length
      await tx.objectStore('meta').put(offen, 'offen')
    }
    await tx.done
    return neu
  }

  /** Übernimmt Ereignisse aus dem Repository. Bereits bekannte bleiben unverändert. */
  async uebernimm(ereignisse: readonly Ereignis[], eigeneAblage?: string): Promise<Ereignis[]> {
    const tx = this.db.transaction('ereignisse', 'readwrite')
    const neu: Ereignis[] = []
    for (const e of ereignisse) {
      if (await tx.store.getKey(e.id)) continue
      await tx.store.put(eigeneAblage ? { id: e.id, e, ablage: eigeneAblage } : { id: e.id, e })
      neu.push(e)
    }
    await tx.done
    return neu
  }

  async inAblage(ablage: string): Promise<Ereignis[]> {
    return (await this.db.getAllFromIndex('ereignisse', 'ablage', ablage)).map((s) => s.e)
  }

  /** Namen aller eigenen Dateien, auch der längst hochgeladenen. */
  async eigeneAblagen(): Promise<string[]> {
    const namen: string[] = []
    let zeiger = await this.db.transaction('ereignisse').store.index('ablage').openKeyCursor(null, 'nextunique')
    while (zeiger) {
      namen.push(zeiger.key)
      zeiger = await zeiger.continue()
    }
    return namen
  }

  /** Dateien mit noch nicht hochgeladenen Ereignissen und deren Anzahl. */
  async offene(): Promise<Record<string, number>> {
    return (await this.lies<Record<string, number>>('offen')) ?? {}
  }

  /** Nach dem Hochladen: Nur so viele abhaken, wie hochgeladen wurden. */
  async hochgeladen(ablage: string, anzahl: number): Promise<void> {
    const tx = this.db.transaction('meta', 'readwrite')
    const offen = ((await tx.store.get('offen')) ?? {}) as Record<string, number>
    const rest = (offen[ablage] ?? 0) - anzahl
    if (rest > 0) offen[ablage] = rest
    else delete offen[ablage]
    await tx.store.put(offen, 'offen')
    await tx.done
  }

  // ---------- Inhalte und PDFs ----------

  alleInhalte(): Promise<InhaltsDatei[]> {
    return this.db.getAll('inhalte')
  }

  async schreibeInhalt(datei: InhaltsDatei): Promise<void> {
    await this.db.put('inhalte', datei)
  }

  async loescheInhalt(pfad: string): Promise<void> {
    await this.db.delete('inhalte', pfad)
  }

  async pdf(sha: string): Promise<ArrayBuffer | undefined> {
    return (await this.db.get('pdfs', sha))?.daten
  }

  async schreibePdf(sha: string, daten: ArrayBuffer): Promise<void> {
    await this.db.put('pdfs', { sha, daten })
  }

  async pdfsVorhanden(): Promise<Set<string>> {
    return new Set(await this.db.getAllKeys('pdfs'))
  }
}
