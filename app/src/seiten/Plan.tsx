import { useState } from 'react'
import { kalender, LERNBEGINN } from '../daten/kalender'
import { LERNZEIT, tagName, type Ausblick, type Plan as Lernplan, type Plantag } from '../daten/lernplan'
import { lager, useLager } from '../daten/lager'
import { MODULE, type ModulId } from '../daten/typen'
import { gehe } from '../ort'
import { Leer, legeAb, modulFarbe, Zahlfeld } from '../teile/Kleinteile'
import { Uebungsplan } from './Start'

const name = (id: ModulId) => MODULE.find((m) => m.id === id)!.name

export function Plan() {
  const l = useLager()
  const plan = lager.plan()
  const entwuerfe = l.inhalte.eintraege.filter((e) => l.stand.statusVon(e.id) === 'entwurf').length

  if (plan.tage.length === 0) {
    return (
      <Leer titel="Keine kommende Klausur">
        <p>Der Lernplan braucht mindestens einen Klausurtermin. Termine änderst du in den Einstellungen.</p>
        <button className="knopf" onClick={() => gehe('/einstellungen')}>
          Zu den Einstellungen
        </button>
      </Leer>
    )
  }
  return (
    <div className="plan">
      <header>
        <h1>Lernplan</h1>
        <p className="gedaempft">
          Der Plan entsteht jeden Morgen neu aus deinem Lernstand. Was du nicht schaffst, verteilt er auf die übrigen Tage. Die Minuten sind
          geschätzt.
        </p>
        <div className="nebeneinander">
          <Zahlfeld titel="Lernzeit pro Tag in Minuten" name="lernzeit" vorgabe={LERNZEIT} von={15} bis={900} />
          <Zahlfeld titel="Am Samstag und Sonntag" name="lernzeitWochenende" vorgabe={l.einstellung('lernzeit', LERNZEIT)} von={0} bis={900} />
        </div>
        <p className="gedaempft">Für einzelne Tage änderst du die Zeit rechts neben dem Tag, zum Beispiel auf „frei“.</p>
        {entwuerfe > 0 && (
          <p className="hinweis">
            {entwuerfe === 1 ? '1 Entwurf fehlt' : `${entwuerfe} Entwürfe fehlen`} im Plan, weil er nur Angenommenes zählt.{' '}
            <button onClick={() => gehe('/vorschau')}>Entwürfe ansehen</button>
          </p>
        )}
      </header>

      <section>
        <h2>Heute</h2>
        <Tag tag={plan.tage[0]} heute />
      </section>

      <section>
        <h2>Passt alles hinein?</h2>
        <ul className="ausblick">
          {plan.ausblick.map((a) => (
            <Modulzeile key={a.modul} a={a} />
          ))}
        </ul>
      </section>

      <section>
        <h2>Die nächsten Tage</h2>
        <ol className="plantage">
          {plan.tage.slice(1).map((t) => (
            <li key={t.datum.getTime()}>
              <Tag tag={t} />
            </li>
          ))}
        </ol>
      </section>

      <Erinnerungen plan={plan} />
    </div>
  )
}

function Erinnerungen({ plan }: { plan: Lernplan }) {
  const l = useLager()
  const uhrzeit = l.einstellung('lernbeginn', LERNBEGINN)
  const [fertig, setFertig] = useState(false)
  return (
    <section className="erinnerungen">
      <h2>Erinnerungen</h2>
      <p className="gedaempft">
        Die App kann dich nicht von selbst zu einer festen Uhrzeit erinnern, dein Kalender schon. Die Datei enthält alle geplanten Lerntage und die
        Klausuren mit Erinnerung. Importiere sie in einen eigenen Kalender. Ändert sich der Plan, löschst du ihn und importierst neu.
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

function Modulzeile({ a }: { a: Ausblick }) {
  const { inhalte } = useLager()
  const geplant = (n: number, offen: number, was: string) => (offen === 0 ? `alle ${n} ${was}` : `${n - offen} von ${n} ${was}`)
  const teile = [
    a.karten > 0 && geplant(a.karten, a.kartenOffen, 'wichtigen neuen Karten'),
    a.uebungen > 0 && geplant(a.uebungen, a.uebungenOffen, 'Übungen'),
  ].filter(Boolean)
  return (
    <li style={modulFarbe(a.modul)}>
      <span className="punkt" aria-hidden />
      <span>
        <strong>{name(a.modul)}</strong>
        <span className="satz">{teile.length > 0 ? `Eingeplant: ${teile.join(', ')}` : 'Nichts Neues offen, nur Wiederholungen'}</span>
        {a.themenOffen.length > 0 && (
          <small>Keine Zeit für Übungen zu: {a.themenOffen.map((t) => inhalte.themaTitel(a.modul, t)).join(', ')}</small>
        )}
        {a.kartenSelten > 0 && (
          <small>
            {a.kartenSelten} neue Karten zu selten gefragten Themen sind nicht eingeplant. Du findest sie im Modul.
          </small>
        )}
      </span>
    </li>
  )
}

const ZEITEN = [0, 30, 60, 90, 120, 150, 180, 240, 300, 360, 480]

/** Geplante Minuten und die Auswahl, an diesem Tag mehr, weniger oder gar nicht zu lernen. */
function Tageszeit({ tag }: { tag: Plantag }) {
  const l = useLager()
  const name = tagName(tag.datum)
  const eigene = l.ausnahmen().get(name)
  return (
    <div className="dauer">
      <small>{tag.minuten > 0 && `ca. ${tag.minuten} Min.`}</small>
      <select
        aria-label={`Lernzeit am ${tag.datum.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}`}
        value={eigene ?? -1}
        onChange={(e) => void l.melde({ art: 'einstellung', name: `lernzeit:${name}`, wert: Number(e.target.value) })}
      >
        <option value={-1}>wie immer</option>
        {ZEITEN.map((n) => (
          <option key={n} value={n}>
            {n === 0 ? 'frei' : `${n} Min.`}
          </option>
        ))}
      </select>
    </div>
  )
}

function Tag({ tag, heute }: { tag: Plantag; heute?: boolean }) {
  const { inhalte } = useLager()
  const neu = tag.neu.reduce((n, x) => n + x.karten.length, 0)
  const karten = [neu > 0 && `${neu} neue Karten`, tag.wiederholungen > 0 && `${heute ? '' : 'etwa '}${tag.wiederholungen} Wiederholungen`].filter(Boolean)
  const module = [...new Set(tag.bloecke.map((b) => b.modul))]
  return (
    <div className="plantag">
      {!heute && (
        <time dateTime={tag.datum.toISOString()}>
          <strong>{tag.datum.toLocaleDateString('de-DE', { weekday: 'long' })}</strong>
          <small>{tag.datum.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}</small>
        </time>
      )}
      <div>
        {tag.klausuren.map((m) => (
          <p key={m} className="pruefung" style={modulFarbe(m)}>
            Klausur {name(m)}
          </p>
        ))}
        {karten.length > 0 && <p>{karten.join(', ')}</p>}
        {tag.zeit === 0 && <p className="gedaempft">Frei</p>}
        {heute ? (
          <Uebungsplan />
        ) : (
          <>
            {tag.probeklausur && (
              <p style={modulFarbe(tag.probeklausur.modul)}>
                <b className="farbig">Probeklausur {name(tag.probeklausur.modul)}</b>: {tag.probeklausur.titel}
              </p>
            )}
            {tag.lesen.length > 0 && <p>Skript lesen: {tag.lesen.map((s) => inhalte.themaTitel(s.modul, s.thema)).join(', ')}</p>}
            {module.map((m) => (
              <p key={m} style={modulFarbe(m)}>
                <b className="farbig">{name(m)}</b>:{' '}
                {tag.bloecke
                  .filter((b) => b.modul === m)
                  .map((b) => inhalte.themaTitel(m, b.thema))
                  .join(', ')}
              </p>
            ))}
          </>
        )}
      </div>
      <Tageszeit tag={tag} />
    </div>
  )
}
