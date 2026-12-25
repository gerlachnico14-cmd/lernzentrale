import { istEreignis } from './abgleich'
import type { Speicher } from './speicher'
import type { Ereignis } from './typen'

interface Backup {
  art: 'lernzentrale-backup'
  format: 1
  erstellt: string
  ereignisse: Ereignis[]
}

/** Der ganze Lernstand als Text. Der Zugangsschlüssel ist nie enthalten. */
export async function exportiere(speicher: Speicher): Promise<string> {
  const backup: Backup = {
    art: 'lernzentrale-backup',
    format: 1,
    erstellt: new Date().toISOString(),
    ereignisse: await speicher.alleEreignisse(),
  }
  return JSON.stringify(backup)
}

/** Ergänzt fehlende Ereignisse. Vorhandenes wird nie überschrieben oder gelöscht. */
export async function importiere(speicher: Speicher, text: string): Promise<Ereignis[]> {
  let daten: Partial<Backup>
  try {
    daten = JSON.parse(text) as Partial<Backup>
  } catch {
    throw new Error('Die Datei ist kein gültiges Backup.')
  }
  if (daten?.art !== 'lernzentrale-backup' || daten.format !== 1 || !Array.isArray(daten.ereignisse)) {
    throw new Error('Die Datei ist kein Backup der Lernzentrale.')
  }
  if (!daten.ereignisse.every(istEreignis)) throw new Error('Das Backup ist beschädigt. Es wurde nichts übernommen.')
  return speicher.schreibeEigene(daten.ereignisse, `import-${Date.now()}.jsonl`)
}
