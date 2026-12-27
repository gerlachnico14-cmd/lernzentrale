import { Fragment, useState } from 'react'
import { kalender, LERNBEGINN, wochen } from '../daten/kalender'
import { tagName, type Plan, type Plantag } from '../daten/lernplan'
import { lager, useLager } from '../daten/lager'
import { MODULE } from '../daten/typen'
import { gehe } from '../ort'
import { Leer, legeAb, modulFarbe, tageBis, terminText } from '../teile/Kleinteile'
import { modulName, Tagesmenge, Tagesplan } from '../teile/Tagesplan'

const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const kurz = (id: string) => MODULE.find((m) => m.id === id)!.kurz

/** Alle Wochen bis zur letzten Klausur auf einen Blick. Ein Tag klappt unter seiner Woche auf. Er steht in der Adresse, damit „Zurück“ ihn wieder zeigt. */
export function Kalender({ offen }: { offen?: string }) {
  useLager()
  const plan = lager.plan()

  if (plan.tage.length === 0) {
    return (
      <Leer titel="Keine kommende Klausur">
        <p>Der Kalender braucht mindestens einen Klausurtermin. Termine änderst du in den Einstellungen.</p>
        <button className="knopf" onClick={() => gehe('/einstellungen')}>
          Zu den Einstellungen
        </button>
      </Leer>
    )
  }
  const tage = new Map(plan.tage.map((t) => [tagName(t.datum), t]))
  const gewaehlt = offen === undefined ? undefined : tage.get(offen)

  return (
    <div className="plan">
      <header>
        <h1>Kalender</h1>
        <p className="gedaempft">Tippe auf einen Tag, dann siehst du seine Themen.</p>
      </header>
      <div className="kalender">
        {WOCHENTAGE.map((w) => (
          <span key={w} className="wochentag" aria-hidden>
            {w}
          </span>
        ))}
        {wochen(plan).map((woche, i) => (
          <Fragment key={tagName(woche[0])}>
            {woche.map((datum, j) => {
              const name = tagName(datum)
              const beschriftung = datum.getDate() === 1 || (i === 0 && j === 0) ? datum.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }) : datum.getDate()
              const tag = tage.get(name)
              if (!tag) {
                return (
                  <span key={name} className="kalendertag leer-tag">
                    <b>{beschriftung}</b>
                  </span>
                )
              }
              return (
                <button
                  key={name}
                  className={`kalendertag${tag === plan.tage[0] ? ' heute-tag' : ''}${tag.klausuren.length > 0 ? ' klausurtag' : ''}`}
                  style={tag.klausuren.length > 0 ? modulFarbe(tag.klausuren[0]) : undefined}
                  aria-expanded={offen === name}
                  aria-label={beschreibung(tag)}
                  onClick={() => gehe(offen === name ? '/kalender' : `/kalender?tag=${name}`, true)}
                >
                  <b>{beschriftung}</b>
                  {tag.klausuren.map((m) => (
                    <span key={m} className="tagmarke klausur" style={modulFarbe(m)}>
                      <span>Klausur</span> <span>{kurz(m)}</span>
                    </span>
                  ))}
                  {tag.module.map((m) => (
                    <span key={m.modul} className="tagmarke" style={modulFarbe(m.modul)}>
                      <span>{kurz(m.modul)}</span>
                    </span>
                  ))}
                  {tag.menge === 0 && tag.klausuren.length === 0 && <small>frei</small>}
                </button>
              )
            })}
            {gewaehlt && woche.some((d) => tagName(d) === offen) && (
              <div className="tagdetail">
                <header>
                  <h2>{gewaehlt.datum.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
                  <Tagesmenge tag={gewaehlt} />
                </header>
                <Tagesplan tag={gewaehlt} heute={gewaehlt === plan.tage[0]} />
              </div>
            )}
          </Fragment>
        ))}
      </div>
      <Klausuren />
      <Erinnerungen plan={plan} />
    </div>
  )
}

function beschreibung(tag: Plantag): string {
  const teile = [...tag.klausuren.map((m) => `Klausur ${modulName(m)}`), ...tag.module.map((m) => modulName(m.modul))]
  return `${tag.datum.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}: ${teile.join(', ') || 'frei'}`
}

function Klausuren() {
  const l = useLager()
  const jetzt = new Date()
  const kommend = MODULE.flatMap((m) => {
    const klausur = l.stand.klausuren[m.id]
    return klausur && l.stand.klausurZeit(m.id) !== undefined ? [{ ...m, klausur, tage: tageBis(klausur, jetzt) }] : []
  })
    .filter((k) => new Date(k.klausur.ende ?? k.klausur.beginn) >= jetzt)
    .sort((a, b) => (a.klausur.beginn < b.klausur.beginn ? -1 : 1))
  return (
    <section className="klausuren">
      <h2>Klausuren</h2>
      <ol>
        {kommend.map((k) => (
          <li key={k.id} style={modulFarbe(k.id)}>
            <button onClick={() => gehe(`/modul/${k.id}`)}>
              <span className="tage">
                {k.tage === 0 ? 'heute' : k.tage}
                {k.tage > 0 && <small>{k.tage === 1 ? 'Tag' : 'Tage'}</small>}
              </span>
              <span>
                <strong>{k.name}</strong>
                <small>{terminText(k.klausur)}</small>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Erinnerungen({ plan }: { plan: Plan }) {
  const l = useLager()
  const uhrzeit = l.einstellung('lernbeginn', LERNBEGINN)
  const [fertig, setFertig] = useState(false)
  return (
    <section className="erinnerungen">
      <h2>Erinnerungen</h2>
      <p className="gedaempft">
        Die App kann dich nicht von selbst zu einer festen Uhrzeit erinnern, der Kalender auf deinem Gerät schon. Die Datei enthält alle geplanten Lerntage
        und die Klausuren mit Erinnerung. Importiere sie in einen eigenen Kalender. Ändert sich der Plan, löschst du ihn und importierst neu.
      </p>
      <div className="nebeneinander">
        <label className="feld schmal">
          <span>Lernbeginn</span>
          <input
            type="time"
            value={uhrzeit}
            onChange={(e) => e.target.value && void l.melde({ art: 'einstellung', name: 'lernbeginn', wert: e.target.value })}
          />
        </label>
        <button
          className="knopf"
          onClick={() => {
            legeAb('lernzentrale.ics', kalender(plan, l.stand.klausuren, uhrzeit, new Date(), location.origin + location.pathname), 'text/calendar')
            setFertig(true)
          }}
        >
          Kalenderdatei laden
        </button>
      </div>
      {fertig && <p className="hinweis gut">Die Datei „lernzentrale.ics“ liegt bei deinen Downloads. Öffne sie mit deinem Kalender.</p>}
    </section>
  )
}
