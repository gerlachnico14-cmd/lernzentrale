import { lager, useLager } from '../daten/lager'
import { offeneSchritte, type Plantag, type Schritt } from '../daten/lernplan'
import { TIMER_LERNEN } from '../daten/timer'
import { MODULE, type ModulId } from '../daten/typen'
import { gehe } from '../ort'
import { modulFarbe, tageBis, terminText } from '../teile/Kleinteile'
import { starteTimer } from '../teile/Timerleiste'

const name = (id: ModulId) => MODULE.find((m) => m.id === id)!.name

export function Start() {
  const l = useLager()
  const jetzt = new Date()
  const plan = lager.plan(jetzt)
  const heute = plan.tage.at(0)
  const schritte = offeneSchritte(plan, l.inhalte, l.stand, jetzt)
  const [naechster] = schritte
  const entwuerfe = l.inhalte.eintraege.filter((e) => l.stand.statusVon(e.id) === 'entwurf').length

  const klausuren = MODULE.flatMap((m) => {
    const klausur = l.stand.klausuren[m.id]
    return klausur && l.stand.klausurZeit(m.id) !== undefined ? [{ ...m, klausur, tage: tageBis(klausur, jetzt) }] : []
  }).sort((a, b) => (a.klausur.beginn < b.klausur.beginn ? -1 : 1))
  const kommend = klausuren.filter((k) => new Date(k.klausur.ende ?? k.klausur.beginn) >= jetzt)

  return (
    <div className="start">
      <section className="heute">
        <p className="datum">{jetzt.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1>{l.inhalte.eintraege.length === 0 ? (l.zugang ? 'Noch keine Lerninhalte' : 'Willkommen') : ueberschrift(heute, schritte, entwuerfe)}</h1>
        {naechster ? (
          <>
            <button className="knopf haupt gross" onClick={() => gehe(ziel(naechster))}>
              Jetzt lernen
            </button>
            <p className="gedaempft">
              Als Nächstes: {naechster.thema ? l.inhalte.themaTitel(naechster.modul, naechster.thema) : name(naechster.modul)}, {schrittText(naechster)}
            </p>
          </>
        ) : (
          <p className="gedaempft">
            {l.inhalte.eintraege.length === 0
              ? l.zugang
                ? 'Sobald welche im privaten Repository liegen, erscheinen sie hier.'
                : 'Verbinde die App zuerst mit deinem privaten Repository.'
              : heute
                ? 'Wenn du noch magst, such dir im Modul ein weiteres Thema aus. Der Plan stellt sich morgen darauf ein.'
                : 'Es steht keine Klausur mehr an.'}
          </p>
        )}
        {l.inhalte.eintraege.length > 0 && !l.timer && (
          <button className="knopf" onClick={() => starteTimer('lernen')}>
            Lerntimer starten, {l.einstellung('timerLernen', TIMER_LERNEN)} Min.
          </button>
        )}
        {!l.zugang && (
          <button className="knopf haupt" onClick={() => gehe('/einstellungen')}>
            Abgleich einrichten
          </button>
        )}
        {entwuerfe > 0 && (
          <button className="knopf" onClick={() => gehe('/vorschau')}>
            {entwuerfe === 1 ? '1 Entwurf ansehen' : `${entwuerfe} Entwürfe ansehen`}
          </button>
        )}
        <Uebungsplan titel="Heute üben" />
      </section>

      {kommend.length > 0 && (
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
      )}
    </div>
  )
}

const EINHEIT = { wiederholen: ['Karte', 'Karten'], karten: ['neue Karte', 'neue Karten'], fragen: ['Frage', 'Fragen'], aufgaben: ['Aufgabe', 'Aufgaben'] }

function schrittText(s: Schritt): string {
  if (s.art === 'skript') return 'Skript lesen'
  if (s.art === 'probeklausur') return 'Probeklausur'
  const text = `${s.offen} ${EINHEIT[s.art][s.offen === 1 ? 0 : 1]}`
  return s.art === 'wiederholen' ? `${text} wiederholen` : text
}

function ziel(s: Schritt): string {
  const auswahl = `modul=${s.modul}${s.thema ? `&thema=${encodeURIComponent(s.thema)}` : ''}`
  switch (s.art) {
    case 'probeklausur':
      return `/klausur/${s.id}`
    case 'wiederholen':
      return `/lernen?${auswahl}&nur=faellig`
    case 'skript':
      return `/skript?${auswahl}`
    case 'karten':
      return `/lernen?${auswahl}`
    case 'fragen':
      return `/quiz?${auswahl}&anzahl=${s.offen}`
    case 'aufgaben':
      return `/aufgaben?${auswahl}&id=${s.id}`
  }
}

/** Die Module und Themen von heute aus dem Lernplan, mit dem, was schon erledigt ist. */
export function Uebungsplan({ titel }: { titel?: string }) {
  const l = useLager()
  const jetzt = new Date()
  const plan = lager.plan(jetzt)
  const heute = plan.tage.at(0)
  if (!heute || heute.module.length === 0) return null
  const offen = offeneSchritte(plan, l.inhalte, l.stand, jetzt)
  const knoepfe = (schritte: Schritt[]) =>
    schritte.map((s) => (
      <button key={s.art} className={s === offen[0] ? 'knopf farbig' : 'knopf'} onClick={() => gehe(ziel(s))}>
        {s.art === 'skript' ? 'Skript' : s.art === 'probeklausur' ? 'Öffnen' : s.art === 'wiederholen' ? 'Wiederholen' : schrittText(s).replace(/neue /, '')}
      </button>
    ))

  return (
    <div className="uebungsplan">
      {titel && (
        <h2>
          {titel} <button onClick={() => gehe('/plan')}>Ganzer Lernplan</button>
        </h2>
      )}
      {heute.module.map((m) => {
        const eigene = offen.filter((s) => s.modul === m.modul)
        const probe = eigene.filter((s) => s.art === 'probeklausur')
        const karten = eigene.filter((s) => s.art === 'wiederholen')
        return (
          <section key={m.modul} style={modulFarbe(m.modul)}>
            <h3>{name(m.modul)}</h3>
            <ul className="themen">
              {m.probeklausur && (
                <li className={probe.length === 0 ? 'fertig' : undefined}>
                  <span className="titel">
                    <strong>{m.probeklausur.titel}</strong>
                    <small>Probeklausur, mit Auswertung ca. {m.probeklausur.minuten} Min.</small>
                  </span>
                  {probe.length === 0 ? <span className="erledigt">Erledigt</span> : knoepfe(probe)}
                </li>
              )}
              {(m.wiederholungen > 0 || karten.length > 0) && (
                <li className={karten.length === 0 ? 'fertig' : undefined}>
                  <span className="titel">
                    <strong>Wiederholen</strong>
                    <small>{karten.length === 0 ? 'Alle fälligen Karten' : schrittText(karten[0]).replace(' wiederholen', '')}</small>
                  </span>
                  {karten.length === 0 ? <span className="erledigt">Erledigt</span> : knoepfe(karten)}
                </li>
              )}
              {m.themen.map((t) => {
                const schritte = eigene.filter((s) => s.thema === t.thema)
                return (
                  <li key={t.thema} className={schritte.length === 0 ? 'fertig' : undefined}>
                    <span className="titel">
                      <strong>{l.inhalte.themaTitel(m.modul, t.thema)}</strong>
                      <small>
                        {t.neu ? 'Neues Thema' : 'Vertiefen'}
                        {t.schwach && ' · Schwachstelle'}
                      </small>
                    </span>
                    {schritte.length === 0 ? <span className="erledigt">Erledigt</span> : knoepfe(schritte)}
                  </li>
                )
              })}
              {m.klausurMorgen && (
                <li>
                  <span className="titel">
                    <strong>Morgen ist die Klausur</strong>
                    <small>Sieh dir Skripte und Aufgaben an, bei denen du noch unsicher bist.</small>
                  </span>
                  <button className="knopf" onClick={() => gehe(`/modul/${m.modul}`)}>
                    Zum Modul
                  </button>
                </li>
              )}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

function ueberschrift(heute: Plantag | undefined, schritte: Schritt[], entwuerfe: number): string {
  if (heute?.klausuren.length) return 'Heute ist Klausur'
  if (heute?.menge === 0) return 'Heute ist frei'
  if (schritte.length === 0) return entwuerfe > 0 ? 'Neue Entwürfe' : heute ? 'Geschafft für heute' : 'Alles erledigt'
  const alle = heute!.module.reduce((n, m) => n + m.themen.length, 0)
  const offen = new Set(schritte.filter((s) => s.thema).map((s) => `${s.modul}/${s.thema}`)).size
  const probe = schritte.some((s) => s.art === 'probeklausur')
  if (offen === 0) return probe ? 'Heute Probeklausur' : 'Heute wiederholen'
  if (offen < alle) return `Noch ${offen} von ${alle} Themen`
  const text = alle === 1 ? '1 Thema' : `${alle} Themen`
  return probe ? `Heute Probeklausur und ${text}` : `Heute ${text}`
}
