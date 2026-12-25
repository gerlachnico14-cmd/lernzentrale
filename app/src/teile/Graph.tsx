import { useId } from 'react'
import { beschreibe, leseGraph, type Graph as Daten } from '../daten/graph'

const SCHRITT = 86
const RAND = 34

/** Zeichnet einen Graphen oder Baum aus dem Codeblock „graph“, Format in daten/graph.ts. */
export function Graph({ text }: { text: string }) {
  const pfeil = useId()
  let graph: Daten
  try {
    graph = leseGraph(text)
  } catch {
    return (
      <pre>
        <code>{text}</code>
      </pre>
    )
  }
  const { knoten, kanten } = graph
  const minX = Math.min(...knoten.map((k) => k.x))
  const minY = Math.min(...knoten.map((k) => k.y))
  const ort = new Map(knoten.map((k) => [k.name, { x: RAND + (k.x - minX) * SCHRITT, y: RAND + (k.y - minY) * SCHRITT }]))
  const breite = Math.max(...[...ort.values()].map((o) => o.x)) + RAND
  // Schleifen hängen unter ihrem Knoten.
  const schleifen = kanten.filter((k) => k.von === k.nach).map((k) => ort.get(k.von)!.y + 10)
  const hoehe = Math.max(...[...ort.values()].map((o) => o.y), ...schleifen) + RAND
  const radius = (name: string) => Math.max(17, 7 + name.length * 5)

  return (
    <svg className="graph" viewBox={`0 0 ${breite} ${hoehe}`} style={{ maxWidth: breite }} role="img" aria-label={beschreibe(graph)}>
      <defs>
        <marker id={pfeil} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" />
        </marker>
      </defs>
      {kanten.map((k, i) => {
        const a = ort.get(k.von)!
        const b = ort.get(k.nach)!
        const klasse = k.betont ? 'kante betont' : 'kante'
        if (k.von === k.nach) {
          const r = radius(k.von)
          return (
            <g key={i} className={klasse}>
              <path d={`M${a.x - 8} ${a.y + r - 2}c-16 30 32 30 16 0`} markerEnd={k.gerichtet ? `url(#${pfeil})` : undefined} />
            </g>
          )
        }
        const laenge = Math.hypot(b.x - a.x, b.y - a.y)
        const ex = (b.x - a.x) / laenge
        const ey = (b.y - a.y) / laenge
        const bogen = k.doppelt ? 22 : 0
        const mx = (a.x + b.x) / 2 - ey * bogen
        const my = (a.y + b.y) / 2 + ex * bogen
        // Start und Ende liegen auf dem Kreisrand, bei Bögen zum Kontrollpunkt hin gedreht.
        const rand = (von: { x: number; y: number }, r: number) => {
          const d = Math.hypot(mx - von.x, my - von.y)
          return { x: von.x + ((mx - von.x) / d) * r, y: von.y + ((my - von.y) / d) * r }
        }
        const s = rand(a, radius(k.von))
        const e = rand(b, radius(k.nach) + (k.gerichtet ? 1 : 0))
        const tx = k.doppelt ? (s.x + 2 * mx + e.x) / 4 : (s.x + e.x) / 2
        const ty = k.doppelt ? (s.y + 2 * my + e.y) / 4 : (s.y + e.y) / 2
        return (
          <g key={i} className={klasse}>
            <path d={`M${s.x} ${s.y}Q${mx} ${my} ${e.x} ${e.y}`} markerEnd={k.gerichtet ? `url(#${pfeil})` : undefined} />
            {k.gewicht && (
              <text x={tx} y={ty} className="gewicht">
                {k.gewicht.replace(/^-/, '−')}
              </text>
            )}
          </g>
        )
      })}
      {knoten.map((k) => {
        const { x, y } = ort.get(k.name)!
        return (
          <g key={k.name} className={k.betont ? 'knoten betont' : 'knoten'}>
            <circle cx={x} cy={y} r={radius(k.name)} />
            <text x={x} y={y}>
              {k.name.replaceAll('_', ' ')}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
