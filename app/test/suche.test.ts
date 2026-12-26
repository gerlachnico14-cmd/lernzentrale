import { describe, expect, it } from 'vitest'
import { finde, seitentext } from '../src/daten/suche'

describe('Textsuche in PDFs', () => {
  it('fügt getrennte Wörter zusammen und löst Ligaturen auf', () => {
    expect(seitentext([{ str: 'Ab-', hasEOL: true }, { str: 'schreibung  der ' }, { str: 'ﬁxen', hasEOL: true }, { str: 'Kosten' }])).toBe('Abschreibung der fixen Kosten')
    expect(seitentext([{ str: 'Soll-', hasEOL: true }, { str: 'Ist' }])).toBe('Soll- Ist')
  })

  it('findet Umlaute auch, wenn die PDF sie aus zwei Zeichen zusammensetzt', () => {
    expect(finde([seitentext([{ str: 'Ru\u0308ckstellung' }])], 'rückstellung')).toMatchObject([{ seite: 1, treffer: 'Rückstellung' }])
  })

  it('nennt je Seite die erste Stelle mit Umgebung und zählt alle', () => {
    const lang = 'x'.repeat(80)
    expect(finde(['nichts', `${lang} Bilanz und bilanz ${lang}`], ' BILANZ ')).toEqual([
      { seite: 2, anzahl: 2, vor: `…${'x'.repeat(49)} `, treffer: 'Bilanz', nach: ` und bilanz ${'x'.repeat(38)}…` },
    ])
  })

  it('sucht erst ab zwei Zeichen und nimmt Sonderzeichen wörtlich', () => {
    expect(finde(['a.b', 'axb'], 'a')).toEqual([])
    expect(finde(['a.b', 'axb'], 'a.b').map((f) => f.seite)).toEqual([1])
  })
})
