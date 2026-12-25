import { describe, expect, it } from 'vitest'
import { beschreibe, leseGraph } from '../src/daten/graph'

describe('Graphen in Lerninhalten', () => {
  it('liest Knoten, Gewichte, Richtung und Betonung', () => {
    const g = leseGraph('A 0 0\nB 1 0.5 *\nC -1 2\n\nA-B 4 *\nB>C -1\nA-C')
    expect(g.knoten).toEqual([
      { name: 'A', x: 0, y: 0, betont: false },
      { name: 'B', x: 1, y: 0.5, betont: true },
      { name: 'C', x: -1, y: 2, betont: false },
    ])
    expect(g.kanten.map((k) => [k.von, k.nach, k.gerichtet, k.gewicht, k.betont])).toEqual([
      ['A', 'B', false, '4', true],
      ['B', 'C', true, '-1', false],
      ['A', 'C', false, undefined, false],
    ])
  })

  it('erkennt Hin- und Rückrichtung, aber nicht Schleifen', () => {
    const g = leseGraph('A 0 0\nB 1 0\nA>B 3\nB>A 4\nA>A')
    expect(g.kanten.map((k) => k.doppelt)).toEqual([true, true, false])
  })

  it('meldet Schreibfehler statt sie zu zeichnen', () => {
    expect(() => leseGraph('A 0 0\nA-X 3')).toThrow('Knoten X fehlt')
    expect(() => leseGraph('A 0 0\nA 1 0')).toThrow('doppelt')
    expect(() => leseGraph('A 0')).toThrow('nicht verstanden')
    expect(() => leseGraph('')).toThrow('ohne Knoten')
  })

  it('beschreibt den Graphen in Worten', () => {
    expect(beschreibe(leseGraph('A 0 0\nB 1 0\nA>B 3'))).toBe('Graph mit den Knoten A, B. Kanten: A nach B (3).')
  })
})
