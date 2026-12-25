import { describe, expect, it } from 'vitest'
import { lesen, zusammenfuehren } from '../scripts/baue-thema.mjs'

const TEXT = `@quelle A rewe-a
@quelle B2 rewe-b +100

#k 1 | A13 B2:5
Vorne
---
Hinten

#mc 1 | A2/1 | off
Frage?

* Punkt in der Frage
+ ja :: weil
- nein
- vielleicht
= Darum.
- Auch das gehört zur Erklärung.

#o 2 | A3 | p6 erg
Code:

\`\`\`java
#k 9 | kein Eintrag
---
\`\`\`
---
Lösung
---
Warum
`

describe('Schreibhilfe für Inhalte', () => {
  const eintraege = lesen(TEXT, 'rewe', 'test')

  it('liest Karten, Auswahlfragen und offene Fragen mit Quellen', () => {
    expect(eintraege.map((e: { id: string }) => e.id)).toEqual(['rewe-test-k-001', 'rewe-test-q-001', 'rewe-test-q-002'])
    expect(eintraege[0].quellen).toEqual([{ datei: 'rewe-a', seite: 13 }, { datei: 'rewe-b', seite: 5, folie: '105' }])
    expect(eintraege[1]).toMatchObject({
      loesungVon: 'offiziell',
      frage: 'Frage?\n\n* Punkt in der Frage',
      antworten: [{ text: 'ja', richtig: true, warum: 'weil' }, { text: 'nein', richtig: false }, { text: 'vielleicht', richtig: false }],
      erklaerung: 'Darum.\n- Auch das gehört zur Erklärung.',
      quellen: [{ datei: 'rewe-a', seite: 2, folie: '1' }],
    })
    expect(eintraege[2]).toMatchObject({ herkunft: 'ergaenzung', loesungVon: 'claude', punkte: 6, loesung: 'Lösung', erklaerung: 'Warum' })
    expect(eintraege[2].frage).toContain('#k 9')
  })

  it('behält vorhandene IDs und erhöht die Version nur bei Änderungen', () => {
    const alt = [{ ...eintraege[0], version: 3 }, { ...eintraege[1], version: 2, erklaerung: 'alt' }, { id: 'rewe-test-k-009', version: 1 }]
    const neu = zusammenfuehren(alt, eintraege)
    expect(neu.map((e: { id: string; version: number }) => [e.id, e.version])).toEqual([
      ['rewe-test-k-001', 3],
      ['rewe-test-q-001', 3],
      ['rewe-test-k-009', 1],
      ['rewe-test-q-002', 1],
    ])
  })

  it('meldet doppelte Nummern und unbekannte Quellen', () => {
    expect(() => zusammenfuehren([], [eintraege[0], eintraege[0]])).toThrow('doppelt')
    expect(() => lesen('#k 1 | X3\na\n---\nb', 'rewe', 'test')).toThrow('unbekanntes Quellenkürzel')
  })
})
