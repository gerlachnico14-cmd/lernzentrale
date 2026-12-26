import { useEffect, useRef, useState } from 'react'
import { lager, useLager } from '../daten/lager'
import type { Abschnitt, Aenderung, Eintrag, McFrage } from '../daten/typen'

/** Eintrag selbst ändern. Die eigene Fassung geht danach immer vor. */
export function Bearbeiten({ eintrag, fertig }: { eintrag: Eintrag; fertig: () => void }) {
  const { stand } = useLager()
  const dialog = useRef<HTMLDialogElement>(null)
  const [f, setF] = useState<Eintrag>(() => structuredClone(stand.fassung(eintrag)))
  const eigene = stand.bearbeitet.has(eintrag.id)

  useEffect(() => dialog.current?.showModal(), [])

  const setze = (felder: Aenderung) => setF((alt) => ({ ...alt, ...felder }) as Eintrag)

  async function speichere() {
    const felder: Aenderung =
      f.typ === 'karte'
        ? { vorne: f.vorne, hinten: f.hinten }
        : f.typ === 'mc'
          ? { frage: f.frage, antworten: f.antworten, erklaerung: f.erklaerung }
          : f.typ === 'aufgabe'
            ? { frage: f.frage, tipps: f.tipps, loesung: f.loesung }
            : f.typ === 'offen'
              ? { frage: f.frage, loesung: f.loesung, erklaerung: f.erklaerung ?? '' }
              : f.typ === 'skript'
                ? { abschnitte: f.abschnitte, kernpunkte: f.kernpunkte.map((k) => k.trim()).filter(Boolean) }
                : {}
    await lager.melde({ art: 'bearbeitet', eintrag: eintrag.id, felder, basis: eintrag.version })
    fertig()
  }

  async function verwerfe() {
    await lager.melde({ art: 'bearbeitet', eintrag: eintrag.id, felder: null, basis: eintrag.version })
    fertig()
  }

  const mcGueltig = f.typ !== 'mc' || f.antworten.some((a) => a.richtig)

  return (
    <dialog ref={dialog} className="bearbeiten" onClose={fertig}>
      <h2>Bearbeiten</h2>
      {f.typ === 'karte' && (
        <>
          <Feld titel="Vorderseite" wert={f.vorne} setze={(vorne) => setze({ vorne })} />
          <Feld titel="Rückseite" wert={f.hinten} setze={(hinten) => setze({ hinten })} />
        </>
      )}
      {f.typ === 'skript' && (
        <>
          {f.abschnitte.map((a, i) => {
            const aendere = (neu: Partial<Abschnitt>) => setze({ abschnitte: f.abschnitte.map((x, j) => (i === j ? { ...x, ...neu } : x)) })
            return (
              <fieldset key={i} className="feld">
                <legend>{a.titel}</legend>
                <Feld titel="Text" wert={a.text} setze={(text) => aendere({ text })} />
                <Feld titel="Folie" wert={a.folie} setze={(folie) => aendere({ folie })} />
              </fieldset>
            )
          })}
          <Feld titel="Kernpunkte, einer je Zeile" wert={f.kernpunkte.join('\n')} setze={(t) => setze({ kernpunkte: t.split('\n') })} />
        </>
      )}
      {(f.typ === 'mc' || f.typ === 'offen' || f.typ === 'aufgabe') && <Feld titel="Frage" wert={f.frage} setze={(frage) => setze({ frage })} />}
      {f.typ === 'mc' && <Antworten frage={f} setze={(antworten) => setze({ antworten })} />}
      {f.typ === 'aufgabe' &&
        f.tipps.map((t, i) => (
          <Feld key={i} titel={`Tipp ${i + 1}`} wert={t} setze={(neu) => setze({ tipps: f.tipps.map((x, j) => (i === j ? neu : x)) })} />
        ))}
      {(f.typ === 'offen' || f.typ === 'aufgabe') && <Feld titel="Lösung" wert={f.loesung} setze={(loesung) => setze({ loesung })} />}
      {(f.typ === 'mc' || f.typ === 'offen') && (
        <Feld titel="Erklärung" wert={f.erklaerung ?? ''} setze={(erklaerung) => setze({ erklaerung })} />
      )}
      {!mcGueltig && <p className="hinweis schlecht">Mindestens eine Antwort muss richtig sein.</p>}
      <div className="knoepfe">
        <button className="knopf haupt" onClick={speichere} disabled={!mcGueltig}>
          Speichern
        </button>
        <button className="knopf" onClick={fertig}>
          Abbrechen
        </button>
        {eigene && (
          <button className="knopf still" onClick={verwerfe}>
            Eigene Fassung verwerfen
          </button>
        )}
      </div>
    </dialog>
  )
}

function Feld({ titel, wert, setze }: { titel: string; wert: string; setze: (s: string) => void }) {
  return (
    <label className="feld">
      <span>{titel}</span>
      <textarea value={wert} rows={Math.min(12, wert.split('\n').length + 2)} onChange={(e) => setze(e.target.value)} />
    </label>
  )
}

function Antworten({ frage, setze }: { frage: McFrage; setze: (a: McFrage['antworten']) => void }) {
  const aendere = (i: number, neu: Partial<McFrage['antworten'][number]>) =>
    setze(frage.antworten.map((a, j) => (i === j ? { ...a, ...neu } : a)))
  return (
    <fieldset className="feld">
      <legend>Antworten (richtige ankreuzen)</legend>
      {frage.antworten.map((a, i) => (
        <div key={i} className="antwortzeile">
          <input
            type="checkbox"
            aria-label={`Antwort ${i + 1} ist richtig`}
            checked={a.richtig}
            onChange={(e) => aendere(i, { richtig: e.target.checked })}
          />
          <textarea value={a.text} rows={2} aria-label={`Antwort ${i + 1}`} onChange={(e) => aendere(i, { text: e.target.value })} />
        </div>
      ))}
    </fieldset>
  )
}
