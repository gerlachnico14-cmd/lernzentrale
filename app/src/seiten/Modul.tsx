import { useEffect, useState } from 'react'
import { lager, useLager } from '../daten/lager'
import { lernliste } from '../daten/lernstand'
import { MODULE, type Datei, type Karte, type ModulId, type Video } from '../daten/typen'
import { gehe, oeffnePdf } from '../ort'
import { Leer, modulFarbe, tageBis, terminText } from '../teile/Kleinteile'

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
        <button aria-current={reiter === 'dateien'} onClick={() => gehe(`/modul/${id}/dateien`, true)}>
          Dateien {dateien.length > 0 && <small>{dateien.length}</small>}
        </button>
        {entwuerfe > 0 && (
          <button onClick={() => gehe(`/vorschau?modul=${id}`)}>
            Entwürfe <small>{entwuerfe}</small>
          </button>
        )}
      </nav>
      {reiter === 'dateien' ? <Dateien dateien={dateien} /> : <Themen id={id} />}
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
  const angenommen = inhalte.eintraege.filter((e) => e.id.startsWith(`${id}-`) && stand.statusVon(e.id) === 'angenommen')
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
    const fragen = teil.length - karten.length
    const liste = lernliste(karten, stand, jetzt)
    const videos = thema ? inhalte.videos(id, thema) : []
    const zusatz = thema ? `&thema=${encodeURIComponent(thema)}` : ''
    return (
      <li key={thema ?? 'alle'} className={thema ? undefined : 'alle'}>
        <span className="titel">
          <strong>{titel}</strong>
          <small>
            {liste.faellig.length} fällig · {liste.neu.length} neu · {karten.length} Karten
          </small>
        </span>
        <button className="knopf farbig" disabled={karten.length === 0} onClick={() => gehe(`/lernen?modul=${id}${zusatz}`)}>
          Karten
        </button>
        <button className="knopf" disabled={fragen === 0} onClick={() => gehe(`/quiz?modul=${id}${zusatz}`)}>
          Quiz <small>{fragen}</small>
        </button>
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

function Videos({ videos }: { videos: Video[] }) {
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
