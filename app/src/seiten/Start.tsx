import { lager, useLager } from '../daten/lager'
import { offeneSchritte, type Plantag, type Schritt } from '../daten/lernplan'
import { TIMER_LERNEN } from '../daten/timer'
import { MODULE, type ModulId } from '../daten/typen'
import { gehe } from '../ort'
import { modulFarbe, tageBis, terminText, Zeile } from '../teile/Kleinteile'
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
            <button className="knopf haupt gross" onClick={() => gehe(schrittZiel(naechster))}>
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

/** Die Seite, auf der man den Schritt erledigt */
export function schrittZiel(s: Schritt): string {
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
      return `/quiz?${auswahl}${s.offen ? `&anzahl=${s.offen}` : ''}`
    case 'aufgaben':
      return `/aufgaben?${auswahl}${s.id ? `&id=${s.id}` : ''}`
  }
}

/** Die Module und Themen von heute aus dem Lernplan. Ein Tippen öffnet das Thema, dort wählt man Skript, Karten, Fragen oder Aufgaben. */
export function Uebungsplan({ titel }: { titel?: string }) {
  const l = useLager()
  const jetzt = new Date()
  const plan = lager.plan(jetzt)
  const heute = plan.tage.at(0)
  if (!heute || heute.module.length === 0) return null
  const offen = offeneSchritte(plan, l.inhalte, l.stand, jetzt)
  return (
    <div className="uebungsplan">
      {titel && (
        <h2>
          {titel} <button onClick={() => gehe('/plan')}>Ganzer Lernplan</button>
        </h2>
      )}
      {heute.module.map((m) => {
        const eigene = offen.filter((s) => s.modul === m.modul)
        const karten = eigene.find((s) => s.art === 'wiederholen')
        return (
          <section key={m.modul} style={modulFarbe(m.modul)}>
            <h3>{name(m.modul)}</h3>
            <ul>
              {m.probeklausur && (
                <Zeile
                  titel={m.probeklausur.titel}
                  text={`Probeklausur, mit Auswertung ca. ${m.probeklausur.minuten} Min.`}
                  fertig={!eigene.some((s) => s.art === 'probeklausur')}
                  ziel={`/klausur/${m.probeklausur.id}`}
                />
              )}
              {(m.wiederholungen > 0 || karten) && (
                <Zeile
                  titel="Wiederholen"
                  text={karten ? `${karten.offen} ${EINHEIT.wiederholen[karten.offen === 1 ? 0 : 1]}` : 'Alle fälligen Karten'}
                  fertig={!karten}
                  ziel={karten && schrittZiel(karten)}
                />
              )}
              {m.themen.map((t) => (
                <Zeile
                  key={t.thema}
                  titel={l.inhalte.themaTitel(m.modul, t.thema)}
                  text={`${t.neu ? 'Neues Thema' : 'Vertiefen'}${t.schwach ? ' · Schwachstelle' : ''}`}
                  fertig={!eigene.some((s) => s.thema === t.thema)}
                  ziel={`/modul/${m.modul}/thema/${encodeURIComponent(t.thema)}`}
                />
              ))}
              {m.klausurMorgen && (
                <Zeile titel="Morgen ist die Klausur" text="Sieh dir Skripte und Aufgaben an, bei denen du noch unsicher bist." ziel={`/modul/${m.modul}`} />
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
