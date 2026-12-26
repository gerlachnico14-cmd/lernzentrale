import { lager, NEU_PRO_TAG, useLager } from '../daten/lager'
import { blockStand, geplanteKarten, heuteErledigt } from '../daten/lernplan'
import { lernliste } from '../daten/lernstand'
import { TIMER_LERNEN } from '../daten/timer'
import { MODULE, type ModulId } from '../daten/typen'
import { gehe } from '../ort'
import { modulFarbe, tageBis, terminText } from '../teile/Kleinteile'
import { starteTimer } from '../teile/Timerleiste'

export function Start() {
  const l = useLager()
  const jetzt = new Date()
  const liste = lernliste(l.inhalte.karten(), l.stand, jetzt)
  const plan = lager.plan(jetzt)
  const neu =
    plan.tage.length > 0
      ? geplanteKarten(plan, liste.neu).length
      : Math.min(liste.neu.length, Math.max(0, l.einstellung('neuProTag', NEU_PRO_TAG) - l.stand.neuePro(jetzt)))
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
        <h1>
          {l.inhalte.eintraege.length === 0
            ? l.zugang
              ? 'Noch keine Lerninhalte'
              : 'Willkommen'
            : ueberschrift(liste.faellig.length, neu, entwuerfe)}
        </h1>
        {liste.faellig.length + neu > 0 ? (
          <button className="knopf haupt gross" onClick={() => gehe('/lernen')}>
            Jetzt lernen
          </button>
        ) : (
          <p className="gedaempft">
            {l.inhalte.eintraege.length === 0
              ? l.zugang
                ? 'Sobald welche im privaten Repository liegen, erscheinen sie hier.'
                : 'Verbinde die App zuerst mit deinem privaten Repository.'
              : liste.neu.length > 0
                ? 'Die Karten für heute sind geschafft. Im Modul kannst du weitere vorziehen.'
                : 'Für heute sind keine Karten mehr fällig.'}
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

/** Die Übungen von heute aus dem Lernplan, mit dem, was schon erledigt ist. */
export function Uebungsplan({ titel }: { titel?: string }) {
  const l = useLager()
  const jetzt = new Date()
  const heute = lager.plan(jetzt).tage[0]
  if (!heute || (heute.bloecke.length === 0 && heute.lesen.length === 0 && !heute.probeklausur)) return null
  const name = (id: ModulId) => MODULE.find((m) => m.id === id)!.name
  const probe = heute.probeklausur
  const probeFertig = probe && (l.stand.klausurErgebnisse.get(probe.id) ?? []).some((e) => heuteErledigt(e.zeit, jetzt))

  return (
    <div className="uebungsplan">
      {titel && (
        <h2>
          {titel} <button onClick={() => gehe('/plan')}>Ganzer Lernplan</button>
        </h2>
      )}
      <ul className="themen">
        {probe && (
          <li style={modulFarbe(probe.modul)} className={probeFertig ? 'fertig' : undefined}>
            <span className="titel">
              <strong>{probe.titel}</strong>
              <small>
                {name(probe.modul)} · Probeklausur, mit Auswertung ca. {probe.minuten} Min.
              </small>
            </span>
            {probeFertig ? (
              <span className="erledigt">Erledigt</span>
            ) : (
              <button className="knopf farbig" onClick={() => gehe(`/klausur/${probe.id}`)}>
                Öffnen
              </button>
            )}
          </li>
        )}
        {heute.lesen.map((s) => (
          <li key={s.id} style={modulFarbe(s.modul)} className={l.stand.gelesen.has(s.id) ? 'fertig' : undefined}>
            <span className="titel">
              <strong>{l.inhalte.themaTitel(s.modul, s.thema)}</strong>
              <small>
                {name(s.modul)} · neues Thema, Skript ca. {s.minuten} Min.
              </small>
            </span>
            {l.stand.gelesen.has(s.id) ? (
              <span className="erledigt">Gelesen</span>
            ) : (
              <button className="knopf" onClick={() => gehe(`/skript?modul=${s.modul}&thema=${encodeURIComponent(s.thema)}`)}>
                Lesen
              </button>
            )}
          </li>
        ))}
        {heute.bloecke.map((b) => {
          const { fragen, aufgaben } = blockStand(b, l.stand, jetzt)
          const ziel = `modul=${b.modul}&thema=${encodeURIComponent(b.thema)}`
          const offeneFragen = fragen.gesamt - fragen.fertig
          const naechste = b.aufgaben.find((id) => !heuteErledigt(l.stand.aufgaben.get(id)?.zeit, jetzt))
          const offeneAufgaben = aufgaben.gesamt - aufgaben.fertig
          const fertig = offeneFragen === 0 && offeneAufgaben === 0
          return (
            <li key={`${b.modul}-${b.thema}`} style={modulFarbe(b.modul)} className={fertig ? 'fertig' : undefined}>
              <span className="titel">
                <strong>{l.inhalte.themaTitel(b.modul, b.thema)}</strong>
                <small>
                  {name(b.modul)} · ca. {Math.round(b.minuten)} Min.{b.schwach && ' · Schwachstelle'}
                </small>
              </span>
              {offeneFragen > 0 && (
                <button className="knopf" onClick={() => gehe(`/quiz?${ziel}&anzahl=${offeneFragen}`)}>
                  {offeneFragen === 1 ? '1 Frage' : `${offeneFragen} Fragen`}
                </button>
              )}
              {naechste && (
                <button className="knopf" onClick={() => gehe(`/aufgaben?${ziel}&id=${naechste}`)}>
                  {offeneAufgaben === 1 ? '1 Aufgabe' : `${offeneAufgaben} Aufgaben`}
                </button>
              )}
              {fertig && <span className="erledigt">Erledigt</span>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function ueberschrift(faellig: number, neu: number, entwuerfe: number): string {
  const karten = (n: number) => (n === 1 ? 'Karte' : 'Karten')
  if (faellig > 0 && neu > 0) return `${faellig} ${karten(faellig)} fällig, ${neu} neu`
  if (faellig > 0) return `${faellig} ${karten(faellig)} fällig`
  if (neu > 0) return neu === 1 ? '1 neue Karte' : `${neu} neue Karten`
  return entwuerfe > 0 ? 'Neue Entwürfe' : 'Alles erledigt'
}
