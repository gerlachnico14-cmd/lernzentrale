import { useState } from 'react'
import { kalender, LERNBEGINN } from '../daten/kalender'
import { MODULE_AM_TAG, tagName, type Plan as Lernplan, type Plantag, type Rest } from '../daten/lernplan'
import { lager, useLager } from '../daten/lager'
import { MODULE, type ModulId } from '../daten/typen'
import { gehe } from '../ort'
import { Auswahl, Leer, legeAb, modulFarbe } from '../teile/Kleinteile'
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
          Jeder Tag gehört wenigen Modulen, und jedes Thema kommt am Stück dran: Skript, Karten, Fragen und Aufgaben. Der Plan entsteht jeden Morgen
          neu. Was du nicht schaffst, verteilt er auf die übrigen Tage.
        </p>
        <Auswahl
          titel="Module pro Tag, höchstens"
          name="moduleAmTag"
          aktuell={l.einstellung('moduleAmTag', MODULE_AM_TAG)}
          werte={[
            [1, '1'],
            [2, '2'],
            [3, '3'],
          ]}
        />
        <Auswahl
          titel="Samstag und Sonntag"
          name="mengeWochenende"
          aktuell={l.wochenende()}
          werte={[
            [0, 'Frei'],
            [0.5, 'Weniger'],
            [1, 'Wie sonst'],
            [1.5, 'Mehr'],
          ]}
        />
        <p className="gedaempft">Einzelne Tage änderst du rechts neben dem Tag, zum Beispiel auf „frei“.</p>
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

      {plan.rest.length > 0 && (
        <section>
          <h2>Passt nicht mehr hinein</h2>
          <p className="gedaempft">
            Für diese Themen reicht die Zeit bis zur Klausur nicht. Lerne am Wochenende oder an einzelnen Tagen mehr, dann rücken sie in den Plan.
          </p>
          <ul className="planrest">
            {plan.rest.map((r) => (
              <Modulrest key={r.modul} rest={r} />
            ))}
          </ul>
        </section>
      )}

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

function Modulrest({ rest }: { rest: Rest }) {
  const { inhalte } = useLager()
  return (
    <li className="modultag" style={modulFarbe(rest.modul)}>
      <b className="farbig">{name(rest.modul)}</b>
      <ul>
        {rest.themen.map((t, i) => (
          <li key={i}>
            {t.neu ? '' : 'Vertiefen: '}
            {inhalte.themaTitel(rest.modul, t.thema)}
          </li>
        ))}
      </ul>
    </li>
  )
}

const MENGEN: [number, string][] = [
  [-1, 'wie immer'],
  [0, 'frei'],
  [0.5, 'weniger'],
  [1.5, 'mehr'],
]

/** Auswahl, an diesem Tag mehr, weniger oder gar nicht zu lernen. */
function Tagesmenge({ tag }: { tag: Plantag }) {
  const l = useLager()
  const name = tagName(tag.datum)
  return (
    <div className="menge">
      <select
        aria-label={`Menge am ${tag.datum.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}`}
        value={l.ausnahmen().get(name) ?? -1}
        onChange={(e) => void l.melde({ art: 'einstellung', name: `menge:${name}`, wert: Number(e.target.value) })}
      >
        {MENGEN.map(([wert, text]) => (
          <option key={wert} value={wert}>
            {text}
          </option>
        ))}
      </select>
    </div>
  )
}

function Tag({ tag, heute }: { tag: Plantag; heute?: boolean }) {
  const { inhalte } = useLager()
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
        {tag.menge === 0 && <p className="gedaempft">Frei</p>}
        {heute ? (
          <Uebungsplan />
        ) : (
          tag.module.map((m) => {
            // Ein Thema je Zeile, manche Titel enthalten selbst Kommas.
            const themen = [
              ...(m.probeklausur ? [`Probeklausur: ${m.probeklausur.titel}`] : []),
              ...m.themen.map((t) => `${t.neu ? '' : 'Vertiefen: '}${inhalte.themaTitel(m.modul, t.thema)}`),
            ]
            const dazu = [
              m.klausurMorgen && 'Morgen ist die Klausur: Unsicheres noch einmal ansehen',
              m.wiederholungen > 0 && `Etwa ${m.wiederholungen} Karten wiederholen`,
            ].filter(Boolean)
            return (
              <div key={m.modul} className="modultag" style={modulFarbe(m.modul)}>
                <b className="farbig">{name(m.modul)}</b>
                <ul>
                  {themen.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                {dazu.map((z) => (
                  <p key={String(z)} className="gedaempft">
                    {z}
                  </p>
                ))}
              </div>
            )
          })
        )}
      </div>
      <Tagesmenge tag={tag} />
    </div>
  )
}
