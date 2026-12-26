import { describe, expect, it } from 'vitest'
import { legeDateiAb, pruefeOrdner } from '../src/daten/ablage'

type Baum = { [name: string]: Baum | File }

/** Ordner im Arbeitsspeicher, der sich wie der des Browsers verhält */
function ordner(name: string, baum: Baum, kaputt = false): FileSystemDirectoryHandle {
  const fehlt = () => new DOMException('fehlt', 'NotFoundError')
  return {
    name,
    async getDirectoryHandle(n: string, o?: { create?: boolean }) {
      if (baum[n] instanceof File) throw new DOMException('Datei', 'TypeMismatchError')
      if (!baum[n] && !o?.create) throw fehlt()
      return ordner(n, (baum[n] ??= {}) as Baum, kaputt)
    },
    async getFileHandle(n: string, o?: { create?: boolean }) {
      if (!baum[n] && !o?.create) throw fehlt()
      baum[n] ??= new File([], n)
      return {
        getFile: async () => baum[n],
        createWritable: async () => ({
          write: async (d: File) => {
            if (kaputt) throw new Error('Platte voll')
            baum[n] = d
          },
          close: async () => undefined,
          abort: async () => undefined,
        }),
      }
    },
    async removeEntry(n: string) {
      delete baum[n]
    },
  } as unknown as FileSystemDirectoryHandle
}
const pdf = (name: string, inhalt: string) => new File([inhalt], name)
const text = (x: Baum | File) => (x as File).text()

describe('Neue Unterlagen ablegen', () => {
  it('legt Dateien in den Modulordner oder in „Klausuren“', async () => {
    const baum: Baum = { Rechnungswesen: {} }
    const o = ordner('Lerninhalte', baum)
    expect(await legeDateiAb(o, 'Rechnungswesen', false, pdf('Skript D.pdf', 'a'))).toEqual({ pfad: 'Rechnungswesen/Skript D.pdf', schonDa: false })
    expect(await legeDateiAb(o, 'Rechnungswesen', true, pdf('Klausur.pdf', 'b'))).toEqual({ pfad: 'Rechnungswesen/Klausuren/Klausur.pdf', schonDa: false })
    const r = baum.Rechnungswesen as Baum
    expect(await text(r['Skript D.pdf'])).toBe('a')
    expect(await text((r.Klausuren as Baum)['Klausur.pdf'])).toBe('b')
  })

  it('überschreibt nie: gleiche Datei bleibt, andere bekommt eine Nummer', async () => {
    const baum: Baum = { Rechnungswesen: { 'a.pdf': pdf('a.pdf', 'alt') } }
    const o = ordner('Lerninhalte', baum)
    expect(await legeDateiAb(o, 'Rechnungswesen', false, pdf('a.pdf', 'alt'))).toEqual({ pfad: 'Rechnungswesen/a.pdf', schonDa: true })
    expect(await legeDateiAb(o, 'Rechnungswesen', false, pdf('a.pdf', 'neu'))).toEqual({ pfad: 'Rechnungswesen/a (2).pdf', schonDa: false })
    expect(await legeDateiAb(o, 'Rechnungswesen', false, pdf('a.pdf', 'neu'))).toEqual({ pfad: 'Rechnungswesen/a (2).pdf', schonDa: true })
    expect(await text((baum.Rechnungswesen as Baum)['a.pdf'])).toBe('alt')
  })

  it('lässt nach einem Schreibfehler nichts Halbes liegen', async () => {
    const baum: Baum = { Rechnungswesen: {} }
    await expect(legeDateiAb(ordner('Lerninhalte', baum, true), 'Rechnungswesen', false, pdf('a.pdf', 'x'))).rejects.toThrow('Platte voll')
    expect(baum.Rechnungswesen).toEqual({})
  })

  it('erkennt „Lerninhalte“ auch im Ordner darüber und lehnt fremde Ordner ab', async () => {
    const lerninhalte: Baum = { Rechnungswesen: {} }
    expect((await pruefeOrdner(ordner('Lerninhalte', lerninhalte), ['Rechnungswesen'])).name).toBe('Lerninhalte')
    expect((await pruefeOrdner(ordner('App', { Lerninhalte: lerninhalte }), ['Rechnungswesen'])).name).toBe('Lerninhalte')
    await expect(pruefeOrdner(ordner('Bilder', { Urlaub: {} }), ['Rechnungswesen'])).rejects.toThrow('„Lerninhalte“')
    await expect(legeDateiAb(ordner('Lerninhalte', {}), 'Rechnungswesen', false, pdf('a.pdf', 'x'))).rejects.toThrow('fehlt der Ordner')
  })
})
