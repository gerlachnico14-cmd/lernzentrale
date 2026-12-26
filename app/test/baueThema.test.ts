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

describe('Aufgaben und Probeklausuren', () => {
  it('liest eine Aufgabe mit mehreren Tipps', () => {
    const [a] = lesen('@quelle A rewe-a\n#a 3 | A2 | p8\nBilanz aufstellen\n\nStelle auf.\n---\nErst das Vermögen.\n---\nDann das Kapital.\n---\nFertig.', 'rewe', 'bilanz')
    expect(a).toMatchObject({
      id: 'rewe-bilanz-a-003',
      typ: 'aufgabe',
      titel: 'Bilanz aufstellen',
      frage: 'Stelle auf.',
      tipps: ['Erst das Vermögen.', 'Dann das Kapital.'],
      loesung: 'Fertig.',
      punkte: 8,
      loesungVon: 'claude',
    })
    expect(() => lesen('@quelle A rewe-a\n#a 3 | A2\nTitel\n\nFrage\n---\nLösung', 'rewe', 'bilanz')).toThrow(/Tipp/)
  })

  const KLAUSUR = `@quelle A rewe-a
#p 1 | A1
Probeklausur 1
minuten: 120
hilfsmittel: keine

## Aufgabe 1: Bilanz
#t 1a | A2 | p6 off t:bilanz
Stelle auf.
---
So.
#t 1b = rewe-guv-q-002 | p4
## Aufgabe 2: Kosten
#t 2 | A3 | p2.5 t:kosten
Rechne.
---
5
`
  const vorhanden = (id: string) =>
    id === 'rewe-guv-q-002' ? { thema: 'guv', frage: 'F', loesung: 'L', erklaerung: 'E', loesungVon: 'claude', quellen: [{ datei: 'x', seite: 1 }] } : undefined

  it('liest eine Probeklausur und übernimmt vorhandene Fragen', () => {
    const [p] = lesen(KLAUSUR, 'rewe', 'klausur', vorhanden)
    expect(p).toMatchObject({ id: 'rewe-klausur-p-001', typ: 'klausur', titel: 'Probeklausur 1', minuten: 120, hilfsmittel: 'keine' })
    expect(p.aufgaben.map((a: { titel: string }) => a.titel)).toEqual(['Aufgabe 1: Bilanz', 'Aufgabe 2: Kosten'])
    expect(p.aufgaben[0].teile).toEqual([
      { nr: '1a', thema: 'bilanz', frage: 'Stelle auf.', loesung: 'So.', punkte: 6, loesungVon: 'offiziell', quellen: [{ datei: 'rewe-a', seite: 2 }] },
      { nr: '1b', thema: 'guv', frage: 'F', loesung: 'L\n\nE', punkte: 4, loesungVon: 'claude', quellen: [{ datei: 'x', seite: 1 }] },
    ])
    expect(p.aufgaben[1].teile[0].punkte).toBe(2.5)
  })

  it('lässt bei übernommenen Fragen die Herkunftsangabe weg und erlaubt Nummern wie 1.1', () => {
    const text = KLAUSUR.replace('#t 1b ', '#t 1.2 ')
    const mit = (frage: string) => () => ({ thema: 'java-io', frage, loesung: 'L', loesungVon: 'claude', quellen: [{ datei: 'x', seite: 1 }] })
    const teil = (frage: string) => lesen(text, 'rewe', 'klausur', mit(frage))[0].aufgaben[0].teile[1]
    expect(teil('Klausur WiSe 2025, Aufgabe 1.1. Was kommt heraus?')).toMatchObject({ nr: '1.2', frage: 'Was kommt heraus?' })
    expect(teil('Klausur SoSe 2024, Aufgabe 1.3.\n\na) Welche Ausgabe?').frage).toBe('a) Welche Ausgabe?')
    expect(teil('Klausur SoSe 2023, Aufgabe 2c (ähnlich WiSe 2022). Wie?').frage).toBe('Wie?')
    expect(teil('Klausur WiSe 2022, Aufgabe 3c und 3d. Schreibe.').frage).toBe('Schreibe.')
    expect(teil('Die Klausur dauert 120 Minuten. Warum?').frage).toBe('Die Klausur dauert 120 Minuten. Warum?')
  })

  it('meldet fehlende Punkte, doppelte Nummern und unbekannte Einträge', () => {
    expect(() => lesen(KLAUSUR.replace('p6 off', 'off'), 'rewe', 'klausur', vorhanden)).toThrow(/Punkte/)
    expect(() => lesen(KLAUSUR.replace('#t 2 ', '#t 1a '), 'rewe', 'klausur', vorhanden)).toThrow(/doppelt/)
    expect(() => lesen(KLAUSUR, 'rewe', 'klausur')).toThrow(/gibt es nicht/)
  })
})

describe('Schreibhilfe für Lernskripte', () => {
  const SKRIPT = `@quelle A rewe-a
#s 1
## Aufbau | A2 A3
> **Merke:** Kurz.

\`\`\`text
## kein Abschnitt
---
\`\`\`
---
- Folie
## Eigenes Beispiel | A3 | erg
Text
---
- Folie 2
## Kernpunkte
- Eins

- Zwei
`

  it('liest Abschnitte mit Folie und Quellen und dazu die Kernpunkte', () => {
    const [s] = lesen(SKRIPT, 'rewe', 'bilanz')
    expect(s).toMatchObject({ id: 'rewe-bilanz-s-001', typ: 'skript', herkunft: 'unterlagen', kernpunkte: ['Eins', 'Zwei'] })
    expect(s.quellen).toEqual([{ datei: 'rewe-a', seite: 2 }, { datei: 'rewe-a', seite: 3 }])
    expect(s.abschnitte).toHaveLength(2)
    expect(s.abschnitte[0]).toMatchObject({ titel: 'Aufbau', folie: '- Folie' })
    expect(s.abschnitte[0].text).toContain('## kein Abschnitt')
    expect(s.abschnitte[0]).not.toHaveProperty('ergaenzung')
    expect(s.abschnitte[1]).toMatchObject({ ergaenzung: true, quellen: [{ datei: 'rewe-a', seite: 3 }] })
  })

  it('meldet fehlende Folien, Quellen und Kernpunkte', () => {
    expect(() => lesen(SKRIPT.replace('---\n- Folie 2\n', ''), 'rewe', 'bilanz')).toThrow(/Folie/)
    expect(() => lesen(SKRIPT.replace(' | A2 A3', ''), 'rewe', 'bilanz')).toThrow(/Quelle/)
    expect(() => lesen(SKRIPT.replace('## Kernpunkte', '## Schluss | A2'), 'rewe', 'bilanz')).toThrow(/Kernpunkte/)
  })
})
