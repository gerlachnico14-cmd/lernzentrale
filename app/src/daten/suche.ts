/** Ein Textstück einer PDF-Seite, so wie pdf.js es liefert */
export interface Textstueck {
  str: string
  hasEOL?: boolean
}

export interface Fund {
  seite: number
  anzahl: number
  vor: string
  treffer: string
  nach: string
}

const UMGEBUNG = 50

/** Lesbarer Text einer Seite: Ligaturen aufgelöst, Trennstriche am Zeilenende entfernt, nur einfache Leerzeichen. */
export function seitentext(stuecke: readonly Textstueck[]): string {
  return stuecke
    .map((s) => s.str + (s.hasEOL ? '\n' : ''))
    .join('')
    .normalize('NFKC')
    .replace(/\u00ad/g, '')
    .replace(/(\p{L})-\s*\n\s*(?=\p{Ll})/gu, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

export const suchform = (s: string): string => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()

/** Ein Fund je Seite mit der ersten Stelle und der Zahl aller Stellen. */
export function finde(seiten: readonly string[], wort: string): Fund[] {
  const gesucht = suchform(wort)
  if (gesucht.length < 2) return []
  return seiten.flatMap((text, i) => {
    const klein = text.toLowerCase()
    // Wenige Zeichen werden beim Kleinschreiben länger. Dann stimmen die Stellen nicht mehr, also ohne Umgebung.
    const passt = klein.length === text.length
    let anzahl = 0
    for (let p = klein.indexOf(gesucht); p >= 0; p = klein.indexOf(gesucht, p + gesucht.length)) anzahl++
    if (anzahl === 0) return []
    const p = klein.indexOf(gesucht)
    const quelle = passt ? text : klein
    const von = Math.max(0, p - UMGEBUNG)
    const bis = p + gesucht.length + UMGEBUNG
    return [
      {
        seite: i + 1,
        anzahl,
        vor: (von > 0 ? '…' : '') + quelle.slice(von, p),
        treffer: quelle.slice(p, p + gesucht.length),
        nach: quelle.slice(p + gesucht.length, bis) + (bis < quelle.length ? '…' : ''),
      },
    ]
  })
}
