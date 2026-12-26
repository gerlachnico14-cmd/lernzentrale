/** Ablage neuer Unterlagen im Ordner „Lerninhalte“ auf dem PC. Vorhandenes wird nie überschrieben. */

export const KLAUSUREN = 'Klausuren'

/** Nur Chrome und Edge am PC dürfen in einen gewählten Ordner schreiben. */
export function kannAblegen(): boolean {
  return 'showDirectoryPicker' in window && !/Android|Mobile/i.test(navigator.userAgent)
}

async function unterordner(ordner: FileSystemDirectoryHandle, name: string): Promise<FileSystemDirectoryHandle | undefined> {
  try {
    return await ordner.getDirectoryHandle(name)
  } catch (f) {
    if (f instanceof DOMException && (f.name === 'NotFoundError' || f.name === 'TypeMismatchError')) return undefined
    throw f
  }
}

/** Nimmt „Lerninhalte“ selbst oder den Ordner darüber an. Alles andere ist der falsche Ordner. */
export async function pruefeOrdner(gewaehlt: FileSystemDirectoryHandle, module: readonly string[]): Promise<FileSystemDirectoryHandle> {
  for (const ordner of [gewaehlt, await unterordner(gewaehlt, 'Lerninhalte')]) {
    if (!ordner) continue
    const vorhanden = await Promise.all(module.map((m) => unterordner(ordner, m)))
    if (vorhanden.some(Boolean)) return ordner
  }
  throw new Error(`In „${gewaehlt.name}“ gibt es keine Modulordner. Wähle den Ordner „Lerninhalte“.`)
}

async function gleich(a: File, b: File): Promise<boolean> {
  if (a.size !== b.size) return false
  const [x, y] = (await Promise.all([a.arrayBuffer(), b.arrayBuffer()])).map((p) => new Uint8Array(p))
  return x.every((byte, i) => byte === y[i])
}

export interface Abgelegt {
  /** Pfad ab „Lerninhalte“ */
  pfad: string
  /** Dieselbe Datei lag schon dort, es wurde nichts geschrieben */
  schonDa: boolean
}

export async function legeDateiAb(ordner: FileSystemDirectoryHandle, modul: string, klausur: boolean, datei: File): Promise<Abgelegt> {
  let ziel = await unterordner(ordner, modul)
  if (!ziel) throw new Error(`Im Ordner „${ordner.name}“ fehlt der Ordner „${modul}“.`)
  if (klausur) ziel = await ziel.getDirectoryHandle(KLAUSUREN, { create: true })
  const weg = [modul, ...(klausur ? [KLAUSUREN] : [])].join('/')
  const punkt = datei.name.lastIndexOf('.')
  const [stamm, endung] = punkt > 0 ? [datei.name.slice(0, punkt), datei.name.slice(punkt)] : [datei.name, '']

  for (let n = 1; ; n++) {
    const name = n === 1 ? datei.name : `${stamm} (${n})${endung}`
    let vorhanden: FileSystemFileHandle | undefined
    try {
      vorhanden = await ziel.getFileHandle(name)
    } catch (f) {
      if (!(f instanceof DOMException) || f.name !== 'NotFoundError') throw f
    }
    if (vorhanden) {
      if (await gleich(await vorhanden.getFile(), datei)) return { pfad: `${weg}/${name}`, schonDa: true }
      continue
    }
    const strom = await (await ziel.getFileHandle(name, { create: true })).createWritable()
    try {
      await strom.write(datei)
      await strom.close()
    } catch (f) {
      // Eine angefangene Datei bliebe sonst leer liegen.
      await strom.abort().catch(() => undefined)
      await ziel.removeEntry(name).catch(() => undefined)
      throw f
    }
    return { pfad: `${weg}/${name}`, schonDa: false }
  }
}
