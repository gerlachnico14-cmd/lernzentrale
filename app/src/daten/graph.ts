// Kleine Sprache für Graphen und Bäume in Lerninhalten, Codeblock mit der Sprache „graph“.
//   A 0 1        Knoten A an Position x=0, y=1
//   A 0 1 *      hervorgehobener Knoten
//   A-B 4        ungerichtete Kante mit Gewicht 4 (Gewicht darf fehlen)
//   A>B 3        gerichtete Kante
//   A-B 4 *      hervorgehobene Kante
// Namen enthalten kein Leerzeichen, „-“ oder „>“. „_“ wird als Leerzeichen angezeigt.

export interface Knoten {
  name: string
  x: number
  y: number
  betont: boolean
}

export interface Kante {
  von: string
  nach: string
  gerichtet: boolean
  gewicht?: string
  betont: boolean
  /** Es gibt auch die Kante in Gegenrichtung, beide werden gebogen gezeichnet. */
  doppelt: boolean
}

export interface Graph {
  knoten: Knoten[]
  kanten: Kante[]
}

export function leseGraph(text: string): Graph {
  const knoten: Knoten[] = []
  const kanten: Kante[] = []
  for (const roh of text.split('\n')) {
    let zeile = roh.trim()
    if (!zeile) continue
    const betont = zeile.endsWith(' *')
    if (betont) zeile = zeile.slice(0, -2).trim()
    const kante = zeile.match(/^([^\s>-]+)([->])([^\s>-]+)(?:\s+(\S+))?$/)
    if (kante) {
      const [, von, art, nach, gewicht] = kante
      kanten.push({ von, nach, gerichtet: art === '>', gewicht, betont, doppelt: false })
      continue
    }
    const punkt = zeile.match(/^([^\s>-]+)\s+(-?[\d.]+)\s+(-?[\d.]+)$/)
    if (!punkt) throw new Error(`Graph: Zeile nicht verstanden: ${roh}`)
    if (knoten.some((k) => k.name === punkt[1])) throw new Error(`Graph: Knoten doppelt: ${punkt[1]}`)
    knoten.push({ name: punkt[1], x: Number(punkt[2]), y: Number(punkt[3]), betont })
  }
  if (!knoten.length) throw new Error('Graph ohne Knoten')
  for (const k of kanten) {
    for (const name of [k.von, k.nach]) if (!knoten.some((n) => n.name === name)) throw new Error(`Graph: Knoten ${name} fehlt`)
    k.doppelt = k.gerichtet && k.von !== k.nach && kanten.some((g) => g.gerichtet && g.von === k.nach && g.nach === k.von)
  }
  return { knoten, kanten }
}

/** Beschreibung für Vorlesefunktionen. */
export function beschreibe({ knoten, kanten }: Graph): string {
  const teile = kanten.map((k) => `${k.von} ${k.gerichtet ? 'nach' : 'mit'} ${k.nach}${k.gewicht ? ` (${k.gewicht})` : ''}`)
  return `Graph mit den Knoten ${knoten.map((k) => k.name).join(', ')}. Kanten: ${teile.join(', ') || 'keine'}.`
}
