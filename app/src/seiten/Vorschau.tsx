import { useState } from 'react'
import { lager, useLager } from '../daten/lager'
import { MODULE, modulVon, type Eintrag, type ModulId, type Status } from '../daten/typen'
import { gehe } from '../ort'
import { Bearbeiten } from '../teile/Bearbeiten'
import { Leer, modulFarbe, Quellen } from '../teile/Kleinteile'
import { Text } from '../teile/Text'

const REITER: [Status, string][] = [
  ['entwurf', 'Entwürfe'],
  ['angenommen', 'Angenommen'],
  ['verworfen', 'Verworfen'],
]

export function Vorschau({ modul }: { modul?: ModulId }) {
  const { inhalte, stand } = useLager()
  const [reiter, setReiter] = useState<Status>('entwurf')
  const [bearbeitet, setBearbeitet] = useState<Eintrag>()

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
                {inhalte.themaTitel(m, eintraege[0].thema)} <small>{MODULE.find((x) => x.id === m)!.name}</small>
              </h2>
              {reiter !== 'angenommen' && (
                <button className="knopf farbig" onClick={() => setze(eintraege, 'angenommen')}>
                  Alle {eintraege.length} annehmen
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
                    <button className="knopf" onClick={() => setBearbeitet(e)}>
                      Bearbeiten
                    </button>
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
