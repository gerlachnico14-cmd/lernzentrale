import { useEffect, useRef, useState } from 'react'
import { lager, useLager } from '../daten/lager'
import { modulVon, type Aufgabe, type Ergebnis, type ModulId } from '../daten/typen'
import { gehe, useOrt, zurueck } from '../ort'
import { Bearbeiten } from '../teile/Bearbeiten'
import { Leer, modulFarbe, Quellen, useTasten } from '../teile/Kleinteile'
import { Text } from '../teile/Text'

export const ERGEBNIS: Record<Ergebnis, string> = { allein: 'Allein geschafft', tipps: 'Mit Tipps', nicht: 'Nicht geschafft' }

/** Rechen- und Code-Aufgaben nacheinander. Welche offen ist, steht in der Adresse. */
export function Aufgaben({ modul, thema, id }: { modul?: ModulId; thema?: string; id?: string }) {
  const { inhalte, stand } = useLager()
  const alle = inhalte.eintraege.filter(
    (e): e is Aufgabe =>
      e.typ === 'aufgabe' && stand.statusVon(e.id) === 'angenommen' && (!modul || modulVon(e.id) === modul) && (!thema || e.thema === thema),
  )
  // Ohne feste Auswahl geht es mit der ersten Aufgabe los, die noch nicht allein geklappt hat.
  const [erste] = useState(() => (alle.find((a) => stand.aufgaben.get(a.id)?.ergebnis !== 'allein') ?? alle[0])?.id)
  const stelle = alle.findIndex((a) => a.id === (id ?? erste))
  const aufgabe = alle[stelle]
  const beenden = () => zurueck(modul ? `/modul/${modul}/aufgaben` : '/')

  useEffect(() => () => void lager.gleicheAb(), [])

  function weiter() {
    const naechste = alle[stelle + 1]
    if (!naechste) return beenden()
    const suche = new URLSearchParams({ ...(modul && { modul }), ...(thema && { thema }), id: naechste.id })
    gehe(`/aufgaben?${suche}`, true)
  }

  return (
    <div className="lernen" style={modulFarbe(modul ?? (aufgabe && modulVon(aufgabe.id)))}>
      <header className="lernkopf">
        <button className="knopf still" onClick={beenden}>
          Beenden
        </button>
        <span className="zaehler">{aufgabe && `Aufgabe ${stelle + 1} von ${alle.length}`}</span>
        <span className="zaehler rechts">{aufgabe?.punkte && `${zahl(aufgabe.punkte)} Punkte`}</span>
      </header>
      {aufgabe ? (
        <Eine key={aufgabe.id} aufgabe={aufgabe} weiter={weiter} letzte={stelle === alle.length - 1} />
      ) : (
        <Leer titel="Hier gibt es noch keine Aufgaben">
          <button className="knopf" onClick={beenden}>
            Zurück
          </button>
        </Leer>
      )}
    </div>
  )
}

function Eine({ aufgabe, weiter, letzte }: { aufgabe: Aufgabe; weiter: () => void; letzte: boolean }) {
  const { inhalte, stand } = useLager()
  const pdfOffen = useOrt().suche.has('pdf')
  const f = stand.fassung(aufgabe)
  const [tipps, setTipps] = useState(0)
  const [offen, setOffen] = useState(false)
  const [text, setText] = useState('')
  const [bearbeiten, setBearbeiten] = useState(false)
  const [speichert, setSpeichert] = useState(false)
  const modul = modulVon(aufgabe.id)!
  const neu = useRef<HTMLElement>(null)

  // Neu Aufgedecktes steht unter dem Eingabefeld und wäre auf dem Tablet sonst nicht zu sehen.
  useEffect(() => void neu.current?.scrollIntoView({ block: offen ? 'start' : 'nearest', behavior: 'smooth' }), [tipps, offen])

  async function werte(ergebnis: Ergebnis) {
    if (speichert) return
    setSpeichert(true)
    try {
      await lager.melde({ art: 'aufgabe', eintrag: aufgabe.id, ergebnis })
      weiter()
    } finally {
      setSpeichert(false)
    }
  }

  const tipp = () => setTipps((n) => Math.min(n + 1, f.tipps.length))
  useTasten(
    offen
      ? { '1': () => void werte('nicht'), '2': () => void werte('tipps'), '3': () => void werte('allein') }
      : { t: tipp, Enter: () => (tipps < f.tipps.length ? tipp() : setOffen(true)) },
    !pdfOffen && !bearbeiten,
  )

  return (
    <>
      <main className="karte frage">
        <p className="thema">{inhalte.themaTitel(modul, aufgabe.thema)}</p>
        <h1 className="aufgabentitel">{f.titel}</h1>
        <Text>{f.frage}</Text>
        <label className="feld">
          <span>Deine Lösung (wird nicht gespeichert, Papier geht auch)</span>
          <textarea
            className={modul === 'fp' ? 'code' : undefined}
            spellCheck={modul !== 'fp'}
            value={text}
            rows={modul === 'fp' ? 10 : 5}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {f.tipps.slice(0, tipps).map((t, i) => (
          <section key={i} className="tipp" ref={!offen && i === tipps - 1 ? neu : undefined}>
            <h2>Tipp {i + 1}</h2>
            <Text>{t}</Text>
          </section>
        ))}
        {offen && (
          <section className="hinten" ref={neu}>
            <h2>Lösung</h2>
            <Text>{f.loesung}</Text>
            <div className="fuss">
              <Quellen eintrag={aufgabe} />
              <button className="knopf still" onClick={() => setBearbeiten(true)}>
                Bearbeiten
              </button>
            </div>
          </section>
        )}
      </main>
      <footer className="noten">
        {offen ? (
          (['nicht', 'tipps', 'allein'] as const).map((e) => (
            <button key={e} className={`note ${{ nicht: 'nochmal', tipps: 'schwer', allein: 'gut' }[e]}`} disabled={speichert} onClick={() => void werte(e)}>
              {ERGEBNIS[e]}
              <small>{letzte ? 'fertig' : 'weiter'}</small>
            </button>
          ))
        ) : (
          <>
            {tipps < f.tipps.length && (
              <button className="knopf farbig umdrehen" onClick={tipp}>
                Tipp {tipps + 1} von {f.tipps.length} zeigen
              </button>
            )}
            <button className={`knopf umdrehen ${tipps < f.tipps.length ? '' : 'farbig'}`} onClick={() => setOffen(true)}>
              Lösung zeigen
            </button>
          </>
        )}
      </footer>
      {bearbeiten && <Bearbeiten eintrag={aufgabe} fertig={() => setBearbeiten(false)} />}
    </>
  )
}

export function zahl(n: number): string {
  return n.toLocaleString('de-DE', { maximumFractionDigits: 1 })
}
