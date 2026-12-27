import { blockFertig, MODULE_AM_TAG, offeneSchritte, type Plantag, type Rest, type Schritt } from '../daten/lernplan'
import { lager, useLager } from '../daten/lager'
import { TIMER_LERNEN } from '../daten/timer'
import { gehe } from '../ort'
import { Auswahl, Leer, modulFarbe } from '../teile/Kleinteile'
import { modulName, Tagesmenge, Tagesplan } from '../teile/Tagesplan'
import { starteTimer } from '../teile/Timerleiste'

/** Die erste Seite der App: erst heute, dann wie viel man lernt, dann die nächsten Tage. */
export function Plan() {
  const l = useLager()
  const jetzt = new Date()
  const plan = lager.plan(jetzt)
  const entwuerfe = l.inhalte.eintraege.filter((e) => l.stand.statusVon(e.id) === 'entwurf').length

  if (l.inhalte.eintraege.length === 0) {
    return (
      <Leer titel={l.zugang ? 'Noch keine Lerninhalte' : 'Willkommen'}>
        <p>{l.zugang ? 'Sobald welche im privaten Repository liegen, erscheinen sie hier.' : 'Verbinde die App zuerst mit deinem privaten Repository.'}</p>
        {!l.zugang && (
          <button className="knopf haupt" onClick={() => gehe('/einstellungen')}>
            Abgleich einrichten
          </button>
        )}
      </Leer>
    )
  }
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

  const [heute, ...danach] = plan.tage
  const schritte = offeneSchritte(plan, l.inhalte, l.stand, jetzt)
  return (
    <div className="plan">
      <section className="heute">
        <header>
          <div>
            <h1>Heute</h1>
            <p className="gedaempft">
              {jetzt.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}
              {heute.module.length > 0 && ` · ${heuteText(heute, schritte)}`}
            </p>
          </div>
          {!l.timer && (
            <button className="knopf" onClick={() => starteTimer('lernen')}>
              Lerntimer, {l.einstellung('timerLernen', TIMER_LERNEN)} Min.
            </button>
          )}
        </header>
        <Tagesplan tag={heute} heute />
        {heute.module.length > 0 && schritte.length === 0 && (
          <p className="gedaempft">Wenn du noch magst, nimm dir ein Thema von den nächsten Tagen. Der Plan stellt sich morgen darauf ein.</p>
        )}
        {!l.zugang && (
          <p className="hinweis">
            Dieses Gerät gleicht sich noch nicht ab. <button onClick={() => gehe('/einstellungen')}>Abgleich einrichten</button>
          </p>
        )}
        {entwuerfe > 0 && (
          <p className="hinweis">
            {entwuerfe === 1 ? '1 Entwurf fehlt' : `${entwuerfe} Entwürfe fehlen`} im Plan, weil er nur Angenommenes zählt.{' '}
            <button onClick={() => gehe('/vorschau')}>Entwürfe ansehen</button>
          </p>
        )}
      </section>

      <section>
        <h2>Wie viel du lernst</h2>
        <div className="nebeneinander">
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
          <div>
            <span className="legende">Nur heute</span>
            <Tagesmenge tag={heute} />
          </div>
        </div>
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
        <p className="gedaempft">
          Die App merkt sich, was du hier lernst. Was du nicht schaffst, verteilt sie am nächsten Morgen von selbst auf die übrigen Tage. Eintragen musst du
          nichts.
        </p>
        <ol className="plantage">
          {danach.map((t) => (
            <li key={t.datum.getTime()}>
              <Tag tag={t} />
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}

function heuteText(heute: Plantag, schritte: Schritt[]): string {
  if (schritte.length === 0) return 'geschafft'
  const alle = heute.module.reduce((n, m) => n + m.themen.length, 0)
  const offen = new Set(schritte.filter((s) => s.thema).map((s) => `${s.modul}/${s.thema}`)).size
  if (offen === 0) return schritte.some((s) => s.art === 'probeklausur') ? 'Probeklausur' : 'wiederholen'
  if (offen < alle) return `noch ${offen} von ${alle} Themen`
  return alle === 1 ? '1 Thema' : `${alle} Themen`
}

function Modulrest({ rest }: { rest: Rest }) {
  const { inhalte } = useLager()
  return (
    <li className="modultag" style={modulFarbe(rest.modul)}>
      <b className="farbig">{modulName(rest.modul)}</b>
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

/** Ein kommender Tag, kurz als Text. */
function Tag({ tag }: { tag: Plantag }) {
  const { inhalte, stand } = useLager()
  const jetzt = new Date()
  return (
    <div className="plantag">
      <time dateTime={tag.datum.toISOString()}>
        <strong>{tag.datum.toLocaleDateString('de-DE', { weekday: 'long' })}</strong>
        <small>{tag.datum.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}</small>
      </time>
      <div>
        {tag.klausuren.map((m) => (
          <p key={m} className="pruefung" style={modulFarbe(m)}>
            Klausur {modulName(m)}
          </p>
        ))}
        {tag.menge === 0 && <p className="gedaempft">Frei</p>}
        {tag.module.map((m) => (
          <div key={m.modul} className="modultag" style={modulFarbe(m.modul)}>
            <b className="farbig">{modulName(m.modul)}</b>
            {/* Ein Thema je Zeile, manche Titel enthalten selbst Kommas. */}
            <ul>
              {m.probeklausur && <li>Probeklausur: {m.probeklausur.titel}</li>}
              {m.themen.map((t, i) => (
                <li key={i}>
                  {t.neu ? '' : 'Vertiefen: '}
                  {inhalte.themaTitel(m.modul, t.thema)}
                  {blockFertig(t, stand, jetzt) && <span className="erledigt"> Erledigt</span>}
                </li>
              ))}
            </ul>
            {m.klausurMorgen && <p className="gedaempft">Am Tag danach ist die Klausur: Unsicheres noch einmal ansehen</p>}
            {m.wiederholungen > 0 && <p className="gedaempft">Etwa {m.wiederholungen} Karten wiederholen</p>}
          </div>
        ))}
      </div>
      <Tagesmenge tag={tag} />
    </div>
  )
}
