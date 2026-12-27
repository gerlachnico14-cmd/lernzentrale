import { useEffect, useState } from 'react'
import { erreicht, summe, teileVon } from '../daten/klausur'
import { lager, useLager } from '../daten/lager'
import { lernliste } from '../daten/lernstand'
import { MODULE, type Aufgabe, type Datei, type Karte, type ModulId, type Probeklausur, type Video } from '../daten/typen'
import { gehe, oeffnePdf } from '../ort'
import { Ablage } from '../teile/Ablage'
import { Leer, modulFarbe, tageBis, terminText } from '../teile/Kleinteile'
import { ERGEBNIS, zahl } from './Aufgaben'

const GRUPPEN: [Datei['gruppe'], string][] = [
  ['skript', 'Vorlesung'],
  ['klausur', 'Klausuren und Übungen'],
  ['sonstiges', 'Sonstiges'],
]

export function Modul({ id, reiter }: { id: ModulId; reiter: string }) {
  const l = useLager()
  const modul = MODULE.find((m) => m.id === id)!
  const klausur = l.stand.klausuren[id]
  const eintraege = l.inhalte.eintraege.filter((e) => e.id.startsWith(`${id}-`))
  const entwuerfe = eintraege.filter((e) => l.stand.statusVon(e.id) === 'entwurf').length
  const dateien = l.inhalte.dateienVon(id)
  const angenommen = eintraege.filter((e) => l.stand.statusVon(e.id) === 'angenommen')
  const aufgaben = angenommen.filter((e): e is Aufgabe => e.typ === 'aufgabe')
  const klausuren = angenommen.filter((e): e is Probeklausur => e.typ === 'klausur')

  return (
    <div className="modul" style={modulFarbe(id)}>
      <header>
        <h1>{modul.name}</h1>
        {klausur && (
          <p className="gedaempft">
            Klausur {tageText(tageBis(klausur))} · {terminText(klausur)}
            {klausur.hinweis && <> · {klausur.hinweis}</>}
          </p>
        )}
      </header>
      <nav className="reiter">
        <button aria-current={reiter === 'themen'} onClick={() => gehe(`/modul/${id}`, true)}>
          Lernen
        </button>
        {(aufgaben.length > 0 || reiter === 'aufgaben') && (
          <button aria-current={reiter === 'aufgaben'} onClick={() => gehe(`/modul/${id}/aufgaben`, true)}>
            Aufgaben <small>{aufgaben.length}</small>
          </button>
        )}
        {(klausuren.length > 0 || reiter === 'klausur') && (
          <button aria-current={reiter === 'klausur'} onClick={() => gehe(`/modul/${id}/klausur`, true)}>
            Probeklausur <small>{klausuren.length}</small>
          </button>
        )}
        <button aria-current={reiter === 'dateien'} onClick={() => gehe(`/modul/${id}/dateien`, true)}>
          Dateien {dateien.length > 0 && <small>{dateien.length}</small>}
        </button>
        {entwuerfe > 0 && (
          <button onClick={() => gehe(`/vorschau?modul=${id}`)}>
            Entwürfe <small>{entwuerfe}</small>
          </button>
        )}
      </nav>
      {reiter === 'dateien' ? (
        <>
          <Dateien dateien={dateien} />
          <Ablage modul={id} />
        </>
      ) : reiter === 'aufgaben' ? (
        <Aufgabenliste id={id} aufgaben={aufgaben} />
      ) : reiter === 'klausur' ? (
        <Klausurliste klausuren={klausuren} />
      ) : (
        <Themen id={id} />
      )}
    </div>
  )
}

function tageText(tage: number): string {
  if (tage < 0) return 'vorbei'
  if (tage === 0) return 'heute'
  return tage === 1 ? 'morgen' : `in ${tage} Tagen`
}

function Themen({ id }: { id: ModulId }) {
  const { inhalte, stand } = useLager()
  const jetzt = new Date()
  const angenommen = inhalte.eintraege.filter((e) => e.typ !== 'klausur' && e.id.startsWith(`${id}-`) && stand.statusVon(e.id) === 'angenommen')
  const themen = [...new Set(angenommen.map((e) => e.thema))]

  if (themen.length === 0) {
    const wartet = inhalte.eintraege.some((e) => e.id.startsWith(`${id}-`))
    return (
      <Leer titel={wartet ? 'Noch nichts angenommen' : 'Noch keine Lerninhalte'}>
        <p>
          {wartet
            ? 'Sieh dir die Entwürfe an und nimm an, was du lernen willst.'
            : 'Neue Themen erscheinen hier nach dem Abgleich als Entwurf.'}
        </p>
      </Leer>
    )
  }

  const zeile = (titel: string, thema?: string) => {
    const teil = thema ? angenommen.filter((e) => e.thema === thema) : angenommen
    const karten = teil.filter((e): e is Karte => e.typ === 'karte')
    const aufgaben = teil.filter((e) => e.typ === 'aufgabe').length
    const fragen = teil.filter((e) => e.typ === 'mc' || e.typ === 'offen').length
    const skript = thema ? teil.find((e) => e.typ === 'skript') : undefined
    const liste = lernliste(karten, stand, jetzt)
    const videos = thema ? inhalte.videos(id, thema) : []
    const zusatz = thema ? `&thema=${encodeURIComponent(thema)}` : ''
    return (
      <li key={thema ?? 'alle'} className={thema ? undefined : 'alle'}>
        <span className="titel">
          <strong>{titel}</strong>
          <small>
            {liste.faellig.length} fällig · {liste.neu.length} neu · {karten.length} Karten
            {skript && stand.gelesen.has(skript.id) && ' · Skript gelesen'}
          </small>
        </span>
        {skript && (
          <button className="knopf" onClick={() => gehe(`/skript?modul=${id}${zusatz}`)}>
            Skript
          </button>
        )}
        <button className="knopf farbig" disabled={karten.length === 0} onClick={() => gehe(`/lernen?modul=${id}${zusatz}`)}>
          Karten
        </button>
        <button className="knopf" disabled={fragen === 0} onClick={() => gehe(`/quiz?modul=${id}${zusatz}`)}>
          Quiz <small>{fragen}</small>
        </button>
        {aufgaben > 0 && (
          <button className="knopf" onClick={() => gehe(`/aufgaben?modul=${id}${zusatz}`)}>
            Aufgaben <small>{aufgaben}</small>
          </button>
        )}
        {videos.length > 0 && <Videos videos={videos} />}
      </li>
    )
  }

  return (
    <ul className="themen">
      {themen.length > 1 && zeile('Alle Themen')}
      {themen.map((t) => zeile(inhalte.themaTitel(id, t), t))}
    </ul>
  )
}

function Aufgabenliste({ id, aufgaben }: { id: ModulId; aufgaben: Aufgabe[] }) {
  const { inhalte, stand } = useLager()
  if (aufgaben.length === 0) {
    return (
      <Leer titel="Noch keine Aufgaben">
        <p>Neue Aufgaben erscheinen zuerst unter den Entwürfen.</p>
      </Leer>
    )
  }
  const allein = aufgaben.filter((a) => stand.aufgaben.get(a.id)?.ergebnis === 'allein').length
  return (
    <>
      <p className="gedaempft stand">
        {allein} von {aufgaben.length} allein geschafft
      </p>
      {[...new Set(aufgaben.map((a) => a.thema))].map((thema) => (
        <section key={thema} className="dateien">
          <h2>{inhalte.themaTitel(id, thema)}</h2>
          <ul>
            {aufgaben
              .filter((a) => a.thema === thema)
              .map((a) => {
                const stufe = stand.aufgaben.get(a.id)?.ergebnis
                return (
                  <li key={a.id}>
                    <button onClick={() => gehe(`/aufgaben?modul=${id}&id=${a.id}`)}>
                      <strong>{stand.fassung(a).titel}</strong>
                      <small className={stufe && `stufe ${stufe}`}>
                        {stufe ? ERGEBNIS[stufe] : 'Noch offen'}
                        {a.punkte && ` · ${zahl(a.punkte)} Punkte`}
                      </small>
                    </button>
                  </li>
                )
              })}
          </ul>
        </section>
      ))}
    </>
  )
}

function Klausurliste({ klausuren }: { klausuren: Probeklausur[] }) {
  const { stand } = useLager()
  if (klausuren.length === 0) {
    return (
      <Leer titel="Noch keine Probeklausur">
        <p>Neue Probeklausuren erscheinen zuerst unter den Entwürfen.</p>
      </Leer>
    )
  }
  return (
    <ul className="themen">
      {klausuren.map((k) => {
        const gesamt = summe(teileVon(k))
        const bester = Math.max(-1, ...(stand.klausurErgebnisse.get(k.id) ?? []).map((v) => erreicht(k, v.punkte)))
        return (
          <li key={k.id}>
            <span className="titel">
              <strong>{k.titel}</strong>
              <small>
                {k.minuten} Minuten · {zahl(gesamt)} Punkte
                {bester >= 0 && ` · bestes Ergebnis ${zahl(bester)} Punkte`}
              </small>
            </span>
            <button className="knopf farbig" onClick={() => gehe(`/klausur/${k.id}`)}>
              Öffnen
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function Videos({ videos }: { videos: Video[] }) {
  return (
    <details className="videos">
      <summary>{videos.length === 1 ? '1 Vorlesungsvideo' : `${videos.length} Vorlesungsvideos`}</summary>
      <p className="gedaempft">Öffnet im Browser und braucht die Anmeldung der Hochschule.</p>
      {videos.map((v) => (
        <div key={v.url}>
          <a href={v.url} target="_blank" rel="noreferrer">
            {v.titel}
          </a>
          {v.dauer && <small> {v.dauer}</small>}
          {v.kapitel && v.kapitel.length > 0 && (
            <ul>
              {v.kapitel.map((k) => (
                <li key={k.url}>
                  <a href={k.url} target="_blank" rel="noreferrer">
                    <span className="zeit">{k.zeit}</span> {k.titel}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </details>
  )
}

function Dateien({ dateien }: { dateien: Datei[] }) {
  const { stand } = useLager()
  const [aufGeraet, setAufGeraet] = useState<Set<string>>()
  useEffect(() => void lager.pdfsAufGeraet().then(setAufGeraet), [dateien.length])

  if (dateien.length === 0) {
    return (
      <Leer titel="Noch keine Dateien">
        <p>Die Unterlagen erscheinen hier nach dem Abgleich.</p>
      </Leer>
    )
  }
  return (
    <>
      {GRUPPEN.map(([gruppe, titel]) => {
        const teil = dateien.filter((d) => d.gruppe === gruppe)
        if (teil.length === 0) return null
        return (
          <section key={gruppe} className="dateien">
            <h2>{titel}</h2>
            <ul>
              {teil.map((d) => {
                const seite = stand.seiten.get(d.id)
                return (
                  <li key={d.id}>
                    <button onClick={() => oeffnePdf(d.id)}>
                      <strong>{d.name}</strong>
                      <small>
                        {seite ? `Seite ${seite} von ${d.seiten}` : d.seiten === 1 ? '1 Seite' : `${d.seiten} Seiten`}
                        {aufGeraet?.has(d.id) && ' · auf dem Gerät'}
                      </small>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </>
  )
}
