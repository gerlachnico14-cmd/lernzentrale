import { describe, expect, it } from 'vitest'
import { Inhalte } from '../src/daten/inhalte'

describe('Vorlesungsvideos', () => {
  const themen = [
    { id: 'maps', titel: 'Maps', gewicht: 3, videos: [
      { titel: 'Gut', url: 'https://beispiel.test/1', kapitel: [{ zeit: '0:03', titel: 'A', url: 'https://beispiel.test/1?start=3' }, { zeit: '1:00', titel: 'B', url: 'javascript:alert(1)' }] },
      { titel: 'Böse', url: 'javascript:alert(1)' },
    ] },
    { id: 'enums', titel: 'Enums', gewicht: 2 },
  ]
  const inhalte = new Inhalte([{ pfad: 'fp/themen.json', sha: 'x', daten: { modul: 'fp', themen } }])

  it('liefert die Videos eines Themas mit Sprungmarken, aber nur https-Adressen', () => {
    const videos = inhalte.videos('fp', 'maps')
    expect(videos.map((v) => v.titel)).toEqual(['Gut'])
    expect(videos[0].kapitel?.map((k) => k.titel)).toEqual(['A'])
  })

  it('kommt mit Themen ohne Videos und unbekannten Themen zurecht', () => {
    expect(inhalte.videos('fp', 'enums')).toEqual([])
    expect(inhalte.videos('algo', 'graphen')).toEqual([])
  })
})
