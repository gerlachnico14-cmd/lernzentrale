import { useState } from 'react'
import { summe, teileVon } from '../daten/klausur'
import { lager, useLager } from '../daten/lager'
import { MODULE, modulVon, type Eintrag, type ModulId, type Status } from '../daten/typen'
import { gehe } from '../ort'
import { Bearbeiten } from '../teile/Bearbeiten'
import { Leer, modulFarbe, Quellen } from '../teile/Kleinteile'
import { Text } from '../teile/Text'
import { zahl } from './Aufgaben'

const REITER: [Status, string][] = [
  ['entwurf', 'Entwürfe'],
  ['angenommen', 'Angenommen'],
  ['verworfen', 'Verworfen'],
]

export function Vorschau({ modul }: { modul?: ModulId }) {
  const { inhalte, stand } = useLager()
  const [reiter, setReiter] = useState<Status>('entwurf')
  const [bearbeitet, setBearbeitet] = useState<Eintrag>()
  const [sicher, setSicher] = useState<ModulId>()

  const imModul = inhalte.eintraege.filter((e) => !modul || modulVon(e.id) === modul)
  const sichtbar = imModul.filter((e) => stand.statusVon(e.id) === reiter)
  const gruppen = new Map<string, Eintrag[]>()
  for (const e of sichtbar) {
    const schluessel = `${modulVon(e.id)}/${e.thema}`
    const g = gruppen.get(schluessel)
    if (g) g.push(e)
    else gruppen.set(schluessel, [e])
  }

  const setze = (eintraege: Eintrag[], status: Status) =>
    lager.melde({ art: 'status', eintraege: eintraege.map((e) => e.id), status })

  return (
    <div className="vorschau">
      <header>
        <h1>Vorschau{modul && `: ${MODULE.find((m) => m.id === modul)!.name}`}</h1>
        {modul && (
          <button className="knopf still" onClick={() => gehe('/vorschau', true)}>
            Alle Module zeigen
          </button>
        )}
      </header>
      <nav className="reiter">
        {REITER.map(([status, titel]) => (
          <button key={status} aria-current={reiter === status} onClick={() => setReiter(status)}>
            {titel} <small>{imModul.filter((e) => stand.statusVon(e.id) === status).length}</small>
          </button>
        ))}
      </nav>
      {reiter === 'entwurf' && sichtbar.length > 0 && (
        <section className="ganze-module">
          <h2>Ganzes Modul annehmen</h2>
          <div className="knoepfe">
            {MODULE.map((m) => {
              const offen = sichtbar.filter((e) => modulVon(e.id) === m.id)
              if (offen.length === 0) return null
              return sicher === m.id ? (
                <span key={m.id} className="knoepfe" style={modulFarbe(m.id)}>
                  <button className="knopf farbig" onClick={() => void setze(offen, 'angenommen').then(() => setSicher(undefined))}>
                    {m.name}: {offen.length === 1 ? 'Entwurf' : `alle ${offen.length}`} wirklich annehmen
                  </button>
                  <button className="knopf still" onClick={() => setSicher(undefined)}>
                    Abbrechen
                  </button>
                </span>
              ) : (
                <button key={m.id} className="knopf" onClick={() => setSicher(m.id)}>
                  {m.name} <small>{offen.length}</small>
                </button>
              )
            })}
          </div>
        </section>
      )}
      {sichtbar.length === 0 && (
        <Leer titel={reiter === 'entwurf' ? 'Keine offenen Entwürfe' : 'Nichts vorhanden'}>
          {reiter === 'entwurf' && <p>Neue Inhalte erscheinen hier nach dem Abgleich.</p>}
        </Leer>
      )}
      {[...gruppen].map(([schluessel, eintraege]) => {
        const m = modulVon(eintraege[0].id)!
        return (
          <section key={schluessel} className="gruppe" style={modulFarbe(m)}>
            <header>
              <h2>
                {eintraege[0].typ === 'klausur' ? 'Probeklausuren' : inhalte.themaTitel(m, eintraege[0].thema)} <small>{MODULE.find((x) => x.id === m)!.name}</small>
              </h2>
              {reiter !== 'angenommen' && (
                <button className="knopf farbig" onClick={() => setze(eintraege, 'angenommen')}>
                  {eintraege.length === 1 ? 'Annehmen' : `Alle ${eintraege.length} annehmen`}
                </button>
              )}
            </header>
            <ul>
              {eintraege.map((e) => (
                <li key={e.id} className="entwurf">
                  <Inhalt eintrag={stand.fassung(e)} />
                  {stand.hatNeuereFassung(e) && (
                    <p className="hinweis achtung">Claude hat diesen Eintrag erneuert. Deine eigene Fassung bleibt gültig.</p>
                  )}
                  <Quellen eintrag={e} />
                  <div className="knoepfe">
                    {reiter !== 'angenommen' && (
                      <button className="knopf haupt" onClick={() => setze([e], 'angenommen')}>
                        Annehmen
                      </button>
                    )}
                    {e.typ !== 'klausur' && (
                      <button className="knopf" onClick={() => setBearbeitet(e)}>
                        Bearbeiten
                      </button>
                    )}
                    {reiter !== 'verworfen' && (
                      <button className="knopf still" onClick={() => setze([e], 'verworfen')}>
                        Verwerfen
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      {bearbeitet && <Bearbeiten eintrag={bearbeitet} fertig={() => setBearbeitet(undefined)} />}
    </div>
  )
}

function Inhalt({ eintrag: e }: { eintrag: Eintrag }) {
  if (e.typ === 'karte') {
    return (
      <div className="zweispaltig">
        <Text>{e.vorne}</Text>
        <Text>{e.hinten}</Text>
      </div>
    )
  }
  if (e.typ === 'klausur') {
    const teile = teileVon(e)
    return (
      <div>
        <strong>{e.titel}</strong>
        <p>
          {e.minuten} Minuten, {zahl(summe(teile))} Punkte, {teile.length} Teilaufgaben. Hilfsmittel: {e.hilfsmittel}
        </p>
        <p className="gedaempft">Aufgaben und Lösungen zeigt die App erst beim Schreiben, damit du nichts vorwegnimmst.</p>
      </div>
    )
  }
  if (e.typ === 'skript') {
    return (
      <div className="aufgabe">
        <p className="art">Lernskript</p>
        <strong>{e.abschnitte.map((a) => a.titel).join(' · ')}</strong>
        <details>
          <summary>Ganzes Skript und {e.kernpunkte.length} Kernpunkte</summary>
          {e.abschnitte.map((a, i) => (
            <Text key={i}>{`### ${a.titel}\n\n${a.text}`}</Text>
          ))}
          <Text>{`### Kernpunkte\n\n${e.kernpunkte.map((k) => `- ${k}`).join('\n')}`}</Text>
        </details>
      </div>
    )
  }
  if (e.typ === 'aufgabe') {
    return (
      <div className="aufgabe">
        <p className="art">Aufgabe</p>
        <strong>{e.titel}</strong>
        <Text>{e.frage}</Text>
        <details>
          <summary>{e.tipps.length === 1 ? '1 Tipp' : `${e.tipps.length} Tipps`} und Lösung</summary>
          {e.tipps.map((t, i) => (
            <Text key={i}>{`**Tipp ${i + 1}:** ${t}`}</Text>
          ))}
          <Text>{e.loesung}</Text>
        </details>
      </div>
    )
  }
  return (
    <div className="zweispaltig">
      <div>
        <p className="art">{e.typ === 'mc' ? 'Multiple Choice' : 'Offene Frage'}</p>
        <Text>{e.frage}</Text>
      </div>
      <div>
        {e.typ === 'mc' ? (
          <ul className="loesungen">
            {e.antworten.map((a, i) => (
              <li key={i} className={a.richtig ? 'richtig' : ''}>
                <span aria-label={a.richtig ? 'richtig' : 'falsch'}>{a.richtig ? '✓' : '–'}</span>
                <Text>{a.text}</Text>
              </li>
            ))}
          </ul>
        ) : (
          <Text>{e.loesung}</Text>
        )}
        {e.erklaerung && <Text>{e.erklaerung}</Text>}
      </div>
    </div>
  )
}
