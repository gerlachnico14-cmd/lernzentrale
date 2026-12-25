import { useLager } from '../daten/lager'
import { lernliste } from '../daten/lernstand'
import { MODULE } from '../daten/typen'
import { gehe } from '../ort'
import { modulFarbe, tageBis, terminText } from '../teile/Kleinteile'

export const NEU_PRO_TAG = 50

export function Start() {
  const l = useLager()
  const jetzt = new Date()
  const liste = lernliste(l.inhalte.karten(), l.stand, jetzt)
  const neu = Math.min(liste.neu.length, Math.max(0, l.einstellung('neuProTag', NEU_PRO_TAG) - l.stand.neuePro(jetzt)))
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
                ? `Die ${l.einstellung('neuProTag', NEU_PRO_TAG)} neuen Karten für heute sind geschafft. Im Modul kannst du weitere vorziehen.`
                : 'Für heute ist nichts mehr fällig.'}
          </p>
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

function ueberschrift(faellig: number, neu: number, entwuerfe: number): string {
  const karten = (n: number) => (n === 1 ? 'Karte' : 'Karten')
  if (faellig > 0 && neu > 0) return `${faellig} ${karten(faellig)} fällig, ${neu} neu`
  if (faellig > 0) return `${faellig} ${karten(faellig)} fällig`
  if (neu > 0) return neu === 1 ? '1 neue Karte' : `${neu} neue Karten`
  return entwuerfe > 0 ? 'Neue Entwürfe' : 'Alles erledigt'
}
