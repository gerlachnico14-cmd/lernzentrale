import { useEffect, useRef, useState } from 'react'
import { lager, useLager } from '../daten/lager'
import type { ModulId, Skript as SkriptEintrag } from '../daten/typen'
import { gehe, useOrt, zurueck } from '../ort'
import { Bearbeiten } from '../teile/Bearbeiten'
import { Leer, modulFarbe, Quellen, useTasten } from '../teile/Kleinteile'
import { Text } from '../teile/Text'

export type SkriptAnsicht = 'skript' | 'folien' | 'erklaeren'

const ANSICHTEN: [SkriptAnsicht, string][] = [
  ['skript', 'Skript'],
  ['folien', 'Folien'],
  ['erklaeren', 'Selbst erklären'],
]

/** Lernskript eines Themas: als Text, als kurze Folien oder zum Selbsterklären. */
export function Skript({ modul, thema, ansicht }: { modul?: ModulId; thema?: string; ansicht: SkriptAnsicht }) {
  const { inhalte, stand } = useLager()
  const skript = inhalte.eintraege.find(
    (e): e is SkriptEintrag => e.typ === 'skript' && e.thema === thema && e.id.startsWith(`${modul}-`) && stand.statusVon(e.id) === 'angenommen',
  )
  const beenden = () => zurueck(modul ? `/modul/${modul}` : '/')
  useEffect(() => () => void lager.gleicheAb(), [])

  return (
    <div className={`lernen ${ansicht}`} style={modulFarbe(modul)}>
      <header className="lernkopf">
        <button className="knopf still" onClick={beenden}>
          Beenden
        </button>
        {skript && (
          <nav className="umschalter" aria-label="Ansicht">
            {ANSICHTEN.map(([a, titel]) => (
              <button key={a} aria-current={a === ansicht} onClick={() => gehe(`/${a}?modul=${modul}&thema=${encodeURIComponent(thema!)}`, true)}>
                {titel}
              </button>
            ))}
          </nav>
        )}
        <span />
      </header>
      {!skript || !modul ? (
        <Leer titel="Zu diesem Thema gibt es noch kein Skript">
          <button className="knopf" onClick={beenden}>
            Zurück
          </button>
        </Leer>
      ) : ansicht === 'folien' ? (
        <Folien key={skript.id} skript={skript} modul={modul} beenden={beenden} />
      ) : ansicht === 'erklaeren' ? (
        <Erklaeren key={skript.id} skript={skript} modul={modul} />
      ) : (
        <Lesen key={skript.id} skript={skript} modul={modul} />
      )}
    </div>
  )
}

function Lesen({ skript, modul }: { skript: SkriptEintrag; modul: ModulId }) {
  const { inhalte, stand } = useLager()
  const pdfOffen = useOrt().suche.has('pdf')
  const [bearbeiten, setBearbeiten] = useState(false)
  const f = stand.fassung(skript)
  const gelesen = stand.gelesen.has(skript.id)
  const ziel = `modul=${modul}&thema=${encodeURIComponent(skript.thema)}`
  const hatKarten = inhalte.karten().some((k) => k.thema === skript.thema && k.id.startsWith(`${modul}-`) && stand.statusVon(k.id) === 'angenommen')
  const liste = useRef<HTMLElement>(null)
  useTasten({ Escape: () => zurueck(`/modul/${modul}`) }, !pdfOffen && !bearbeiten)

  return (
    <main className="karte lesen" ref={liste}>
      <h1>{inhalte.themaTitel(modul, skript.thema)}</h1>
      {f.abschnitte.length > 2 && (
        <ol className="verzeichnis">
          {f.abschnitte.map((a, i) => (
            <li key={i}>
              <button onClick={() => liste.current?.querySelectorAll('section')[i]?.scrollIntoView({ behavior: 'smooth' })}>{a.titel}</button>
            </li>
          ))}
        </ol>
      )}
      {f.abschnitte.map((a, i) => (
        <section key={i}>
          <h2>{a.titel}</h2>
          <Text>{a.text}</Text>
          <Quellen eintrag={{ quellen: a.quellen, herkunft: a.ergaenzung ? 'ergaenzung' : undefined }} />
        </section>
      ))}
      <footer className="knoepfe">
        {gelesen ? (
          <span className="erledigt">Gelesen</span>
        ) : (
          <button className="knopf farbig" onClick={() => void lager.melde({ art: 'gelesen', eintrag: skript.id })}>
            Als gelesen markieren
          </button>
        )}
        {hatKarten && (
          <button className="knopf" onClick={() => gehe(`/lernen?${ziel}`)}>
            Karten zum Thema
          </button>
        )}
        <button className="knopf still" onClick={() => setBearbeiten(true)}>
          Bearbeiten
        </button>
      </footer>
      {bearbeiten && <Bearbeiten eintrag={skript} fertig={() => setBearbeiten(false)} />}
    </main>
  )
}

function Folien({ skript, modul, beenden }: { skript: SkriptEintrag; modul: ModulId; beenden: () => void }) {
  const { inhalte, stand } = useLager()
  const pdfOffen = useOrt().suche.has('pdf')
  const [stelle, setStelle] = useState(0)
  const { abschnitte } = stand.fassung(skript)
  const a = abschnitte[Math.min(stelle, abschnitte.length - 1)]
  const vor = () => setStelle((n) => Math.min(n + 1, abschnitte.length - 1))
  const rueck = () => setStelle((n) => Math.max(n - 1, 0))
  useTasten({ ArrowRight: vor, ' ': vor, Enter: vor, ArrowLeft: rueck, Escape: beenden }, !pdfOffen)

  return (
    <>
      <main className="karte folie" key={stelle}>
        <p className="thema">{inhalte.themaTitel(modul, skript.thema)}</p>
        <h1>{a.titel}</h1>
        <Text>{a.folie}</Text>
        <Quellen eintrag={{ quellen: a.quellen, herkunft: a.ergaenzung ? 'ergaenzung' : undefined }} />
      </main>
      <footer className="noten">
        <button className="knopf umdrehen" onClick={rueck} disabled={stelle === 0}>
          Zurück
        </button>
        <span className="zaehler">
          {stelle + 1} von {abschnitte.length}
        </span>
        {stelle < abschnitte.length - 1 ? (
          <button className="knopf farbig umdrehen" onClick={vor}>
            Weiter
          </button>
        ) : (
          <button className="knopf farbig umdrehen" onClick={beenden}>
            Fertig
          </button>
        )}
      </footer>
    </>
  )
}

function Erklaeren({ skript, modul }: { skript: SkriptEintrag; modul: ModulId }) {
  const { inhalte, stand } = useLager()
  const f = stand.fassung(skript)
  const notiz = `erklaeren:${skript.id}`
  const [text, setText] = useState<string>()
  const [vergleich, setVergleich] = useState(false)
  const [genannt, setGenannt] = useState<Set<number>>(new Set())
  const [speichert, setSpeichert] = useState(false)
  const letzte = stand.erklaert.get(skript.id)
  const titel = inhalte.themaTitel(modul, skript.thema)
  const liste = useRef<HTMLElement>(null)

  // Angefangener Text bleibt auf dem Gerät, falls die App zwischendurch geschlossen wird.
  useEffect(() => void lager.notiz<string>(notiz).then((t) => setText(t ?? '')), [notiz])
  useEffect(() => {
    if (text === undefined) return
    const warten = setTimeout(() => void lager.setzeNotiz(notiz, text), 500)
    return () => clearTimeout(warten)
  }, [text, notiz])
  useEffect(() => {
    if (vergleich) void liste.current?.scrollIntoView({ behavior: 'smooth' })
  }, [vergleich])

  async function speichere() {
    setSpeichert(true)
    try {
      await lager.melde({ art: 'erklaert', eintrag: skript.id, text: text ?? '', punkte: [...genannt].sort((a, b) => a - b), von: f.kernpunkte.length })
      await lager.setzeNotiz(notiz, '')
      setText('')
      setVergleich(false)
      setGenannt(new Set())
    } finally {
      setSpeichert(false)
    }
  }

  return (
    <main className="karte lesen">
      <h1>{titel}</h1>
      <p>Erkläre das Thema in eigenen Worten, so als hätte dein Gegenüber noch nie davon gehört. Schau danach, was gefehlt hat.</p>
      {letzte && (
        <p className="gedaempft">
          Letztes Mal am {new Date(letzte.zeit).toLocaleDateString('de-DE')}: {letzte.punkte.length} von {letzte.von} Kernpunkten genannt.
        </p>
      )}
      <label className="feld">
        <span>Deine Erklärung</span>
        <textarea rows={12} value={text ?? ''} disabled={text === undefined} onChange={(e) => setText(e.target.value)} />
      </label>
      {!vergleich ? (
        <div className="knoepfe">
          <button className="knopf farbig" disabled={!text?.trim()} onClick={() => setVergleich(true)}>
            Mit den Kernpunkten vergleichen
          </button>
        </div>
      ) : (
        <section ref={liste}>
          <h2>Was davon hast du erklärt?</h2>
          <ul className="kernpunkte">
            {f.kernpunkte.map((k, i) => (
              <li key={i}>
                <label>
                  <input
                    type="checkbox"
                    checked={genannt.has(i)}
                    onChange={(e) => {
                      const neu = new Set(genannt)
                      if (e.target.checked) neu.add(i)
                      else neu.delete(i)
                      setGenannt(neu)
                    }}
                  />
                  <Text>{k}</Text>
                </label>
              </li>
            ))}
          </ul>
          <div className="knoepfe">
            <button className="knopf farbig" disabled={speichert} onClick={() => void speichere()}>
              {genannt.size} von {f.kernpunkte.length} speichern
            </button>
            <button className="knopf" onClick={() => gehe(`/skript?modul=${modul}&thema=${encodeURIComponent(skript.thema)}`, true)}>
              Im Skript nachlesen
            </button>
          </div>
        </section>
      )}
    </main>
  )
}
