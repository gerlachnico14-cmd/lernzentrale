import { useEffect, useState } from 'react'
import { erreicht, summe, teileVon } from '../daten/klausur'
import { lager, useLager } from '../daten/lager'
import { lernliste } from '../daten/lernstand'
import { anteil, prozentVon, type Anteil } from '../daten/statistik'
import { MODULE, type Aufgabe, type Datei, type Eintrag, type Karte, type ModulId, type Probeklausur, type Video } from '../daten/typen'
import { gehe, oeffnePdf } from '../ort'
import { Ablage } from '../teile/Ablage'
import { Leer, modulFarbe, tageBis, terminText, Zeile } from '../teile/Kleinteile'
import { ERGEBNIS, zahl } from './Aufgaben'

const GRUPPEN: [Datei['gruppe'], string][] = [
  ['skript', 'Vorlesung'],
  ['klausur', 'Klausuren und Übungen'],
  ['sonstiges', 'Sonstiges'],
]

const BEREICHE: [string, string][] = [
  ['skript', 'Skript'],
  ['karten', 'Karteikarten'],
  ['quiz', 'Quiz'],
  ['aufgaben', 'Aufgaben & Probeklausuren'],
  ['dateien', 'Dateien'],
]

/** Ein Modul, aufgeteilt nach der Art zu lernen. `themen` ist die Auswahl für Karten und Quiz. */
export function Modul({ id, reiter, themen }: { id: ModulId; reiter: string; themen?: string[] }) {
  const l = useLager()
  const modul = MODULE.find((m) => m.id === id)!
  const klausur = l.stand.klausuren[id]
  const eintraege = l.inhalte.eintraege.filter((e) => e.id.startsWith(`${id}-`))
  const entwuerfe = eintraege.filter((e) => l.stand.statusVon(e.id) === 'entwurf').length
  const dateien = l.inhalte.dateienVon(id)
  const angenommen = eintraege.filter((e) => l.stand.statusVon(e.id) === 'angenommen')
  // Die Probeklausuren hatten früher einen eigenen Bereich.
  const bereich = reiter === 'klausur' ? 'aufgaben' : reiter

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
        {BEREICHE.map(([name, titel]) => (
          <button key={name} aria-current={bereich === name} onClick={() => gehe(`/modul/${id}${name === 'skript' ? '' : `/${name}`}`, true)}>
            {titel}
          </button>
        ))}
        {entwuerfe > 0 && (
          <button onClick={() => gehe(`/vorschau?modul=${id}`)}>
            Entwürfe <small>{entwuerfe}</small>
          </button>
        )}
      </nav>
      {bereich === 'dateien' ? (
        <>
          <Dateien dateien={dateien} />
          <Ablage modul={id} />
        </>
      ) : angenommen.length === 0 ? (
        <Leer titel={eintraege.length > 0 ? 'Noch nichts angenommen' : 'Noch keine Lerninhalte'}>
          <p>
            {eintraege.length > 0
              ? 'Sieh dir die Entwürfe an und nimm an, was du lernen willst.'
              : 'Neue Themen erscheinen hier nach dem Abgleich als Entwurf.'}
          </p>
        </Leer>
      ) : bereich === 'aufgaben' ? (
        <Uebungen id={id} eintraege={angenommen} />
      ) : bereich === 'karten' || bereich === 'quiz' ? (
        <Themenwahl key={bereich} id={id} art={bereich} eintraege={angenommen} gewaehlt={themen} />
      ) : (
        <Skripte id={id} eintraege={angenommen} />
      )}
    </div>
  )
}

function tageText(tage: number): string {
  if (tage < 0) return 'vorbei'
  if (tage === 0) return 'heute'
  return tage === 1 ? 'morgen' : `in ${tage} Tagen`
}

/** Alle Themen mit ihrem Skript. Ein Tippen öffnet es. */
function Skripte({ id, eintraege }: { id: ModulId; eintraege: Eintrag[] }) {
  const { inhalte, stand } = useLager()
  const themen = [...new Set(eintraege.filter((e) => e.typ !== 'klausur').map((e) => e.thema))].flatMap((thema) => {
    const skript = eintraege.find((e) => e.typ === 'skript' && e.thema === thema)
    const videos = inhalte.videos(id, thema)
    return skript || videos.length > 0 ? [{ thema, skript, videos }] : []
  })
  const skripte = themen.flatMap((t) => t.skript ?? [])
  const gelesen = skripte.filter((s) => stand.gelesen.has(s.id)).length
  if (themen.length === 0) {
    return (
      <Leer titel="Noch kein Skript">
        <p>Neue Skripte erscheinen zuerst unter den Entwürfen.</p>
      </Leer>
    )
  }
  return (
    <>
      <p className="gedaempft stand">
        {gelesen} von {skripte.length} gelesen, {prozentVon(gelesen, skripte.length)} %
      </p>
      <ul>
        {themen.map(({ thema, skript, videos }) => (
          <Zeile
            key={thema}
            titel={inhalte.themaTitel(id, thema)}
            text={!skript ? 'Kein Skript' : stand.gelesen.has(skript.id) ? 'Gelesen' : 'Noch nicht gelesen'}
            ziel={skript && `/skript?modul=${id}&thema=${encodeURIComponent(thema)}`}
          >
            {videos.length > 0 && <Videos videos={videos} />}
          </Zeile>
        ))}
      </ul>
    </>
  )
}

/**
 * Themen für eine Karten- oder Quizrunde, jedes mit seinem Stand in Prozent. Die Auswahl steht in der
 * Adresse, damit sie nach der Runde noch da ist. Ohne Auswahl sind alle Themen dabei.
 */
function Themenwahl({ id, art, eintraege, gewaehlt }: { id: ModulId; art: 'karten' | 'quiz'; eintraege: Eintrag[]; gewaehlt?: string[] }) {
  const { inhalte, stand } = useLager()
  const passend = eintraege.filter((e) => (art === 'karten' ? e.typ === 'karte' : e.typ === 'mc' || e.typ === 'offen'))
  const themen = [...new Set(passend.map((e) => e.thema))]
  if (themen.length === 0) {
    return (
      <Leer titel={art === 'karten' ? 'Noch keine Karteikarten' : 'Noch keine Quizfragen'}>
        <p>Neue Inhalte erscheinen zuerst unter den Entwürfen.</p>
      </Leer>
    )
  }

  const dabei = themen.filter((t) => !gewaehlt || gewaehlt.includes(t))
  const alle = dabei.length === themen.length
  const suche = (auswahl: string[]) => (auswahl.length === themen.length ? '' : `themen=${auswahl.map(encodeURIComponent).join(',')}`)
  const waehle = (auswahl: string[]) => {
    const s = suche(auswahl)
    gehe(`/modul/${id}/${art}${s && `?${s}`}`, true)
  }
  const runde = passend.filter((e) => dabei.includes(e.thema))
  const liste = lernliste(runde.filter((e): e is Karte => e.typ === 'karte'), stand, new Date())
  const inhalt =
    art === 'quiz'
      ? `${runde.length} Fragen, je Runde 10`
      : liste.faellig.length + liste.neu.length === 0
        ? 'Gerade ist nichts fällig.'
        : `${liste.faellig.length} fällig, ${liste.neu.length} neu`

  return (
    <div className="themenwahl">
      <p className="gedaempft">
        Wähle die Themen, die gemischt werden sollen. „Gekonnt“ heißt: {art === 'karten' ? 'zuletzt mit „Gut“ oder „Leicht“ bewertet' : 'zuletzt richtig beantwortet'}.
      </p>
      <Wahl titel="Alle Themen" stand={anteil(passend, stand)} an={alle} teils={!alle && dabei.length > 0} wechsle={() => waehle(alle ? [] : themen)} />
      <ul>
        {themen.map((t) => (
          <li key={t}>
            <Wahl
              titel={inhalte.themaTitel(id, t)}
              stand={anteil(
                passend.filter((e) => e.thema === t),
                stand,
              )}
              an={dabei.includes(t)}
              wechsle={() => waehle(themen.filter((x) => (x === t ? !dabei.includes(t) : dabei.includes(x))))}
            />
          </li>
        ))}
      </ul>
      <footer className="startleiste">
        <span>
          <strong>{alle ? 'Alle Themen' : dabei.length === 0 ? 'Kein Thema' : dabei.length === 1 ? '1 Thema' : `${dabei.length} Themen`}</strong>
          <small>{dabei.length === 0 ? 'Wähle mindestens eines aus.' : inhalt}</small>
        </span>
        <button
          className="knopf farbig gross"
          disabled={dabei.length === 0}
          onClick={() => gehe(`/${art === 'karten' ? 'lernen' : 'quiz'}?${[`modul=${id}`, suche(dabei)].filter(Boolean).join('&')}`)}
        >
          {art === 'karten' ? 'Karten lernen' : 'Quiz starten'}
        </button>
      </footer>
    </div>
  )
}

function Wahl({ titel, stand, an, teils = false, wechsle }: { titel: string; stand: Anteil; an: boolean; teils?: boolean; wechsle: () => void }) {
  const gemacht = prozentVon(stand.gemacht, stand.gesamt)
  const gekonnt = prozentVon(stand.gekonnt, stand.gesamt)
  return (
    <label className="wahl">
      <input
        type="checkbox"
        checked={an}
        ref={(feld) => {
          if (feld) feld.indeterminate = teils
        }}
        onChange={wechsle}
      />
      <span>
        <strong>{titel}</strong>
        <small>
          {gemacht} % gemacht, {gekonnt} % gekonnt
        </small>
        <span className="balken" aria-hidden>
          <span className="gemacht" style={{ width: `${gemacht}%` }} />
          <span style={{ width: `${gekonnt}%` }} />
        </span>
      </span>
    </label>
  )
}

/** Probeklausuren und einzelne Aufgaben in einer Liste */
function Uebungen({ id, eintraege }: { id: ModulId; eintraege: Eintrag[] }) {
  const { inhalte, stand } = useLager()
  const klausuren = eintraege.filter((e): e is Probeklausur => e.typ === 'klausur')
  const aufgaben = eintraege.filter((e): e is Aufgabe => e.typ === 'aufgabe')
  if (klausuren.length + aufgaben.length === 0) {
    return (
      <Leer titel="Noch keine Aufgaben">
        <p>Neue Aufgaben und Probeklausuren erscheinen zuerst unter den Entwürfen.</p>
      </Leer>
    )
  }
  const allein = aufgaben.filter((a) => stand.aufgaben.get(a.id)?.ergebnis === 'allein').length
  return (
    <>
      {klausuren.length > 0 && (
        <section className="dateien">
          <h2>Probeklausuren</h2>
          <ul>
            {klausuren.map((k) => {
              const bester = Math.max(-1, ...(stand.klausurErgebnisse.get(k.id) ?? []).map((v) => erreicht(k, v.punkte)))
              return (
                <li key={k.id}>
                  <button onClick={() => gehe(`/klausur/${k.id}`)}>
                    <strong>{k.titel}</strong>
                    <small>
                      {k.minuten} Minuten · {zahl(summe(teileVon(k)))} Punkte
                      {bester >= 0 && ` · bestes Ergebnis ${zahl(bester)}`}
                    </small>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      {aufgaben.length > 0 && (
        <p className="gedaempft stand">
          Aufgaben: {allein} von {aufgaben.length} allein geschafft, {prozentVon(allein, aufgaben.length)} %
        </p>
      )}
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
