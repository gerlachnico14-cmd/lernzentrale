import { lager, useLager } from '../daten/lager'
import { blockFertig, heuteErledigt, offeneSchritte, tagName, type Plantag, type Schritt } from '../daten/lernplan'
import { MODULE, type ModulId } from '../daten/typen'
import { modulFarbe, Zeile } from './Kleinteile'

export const modulName = (id: ModulId): string => MODULE.find((m) => m.id === id)!.name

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

/** Die Module und Themen eines Tages. Ein Tippen öffnet das Thema, dort wählt man Skript, Karten, Fragen oder Aufgaben. */
export function Tagesplan({ tag, heute }: { tag: Plantag; heute?: boolean }) {
  const l = useLager()
  const jetzt = new Date()
  const faellig = heute ? offeneSchritte(lager.plan(jetzt), l.inhalte, l.stand, jetzt).filter((s) => s.art === 'wiederholen') : []

  return (
    <div className="tagesplan">
      {tag.klausuren.map((m) => (
        <p key={m} className="pruefung" style={modulFarbe(m)}>
          Klausur {modulName(m)}
        </p>
      ))}
      {tag.menge === 0 && <p className="gedaempft">Frei</p>}
      {tag.module.map((m) => {
        const karten = faellig.find((s) => s.modul === m.modul)
        const anzahl = heute ? (karten?.offen ?? 0) : m.wiederholungen
        const probe = m.probeklausur
        return (
          <section key={m.modul} style={modulFarbe(m.modul)}>
            <h3>{modulName(m.modul)}</h3>
            <ul>
              {probe && (
                <Zeile
                  titel={probe.titel}
                  text={`Probeklausur, mit Auswertung ca. ${probe.minuten} Min.`}
                  fertig={(l.stand.klausurErgebnisse.get(probe.id) ?? []).some((e) => heuteErledigt(e.zeit, jetzt))}
                  ziel={`/klausur/${probe.id}`}
                />
              )}
              {(m.wiederholungen > 0 || karten) && (
                <Zeile
                  titel="Wiederholen"
                  text={anzahl === 0 ? 'Alle fälligen Karten' : `${heute ? '' : 'Etwa '}${anzahl} ${anzahl === 1 ? 'Karte' : 'Karten'}`}
                  fertig={heute && !karten}
                  ziel={karten && schrittZiel(karten)}
                />
              )}
              {m.themen.map((t) => (
                <Zeile
                  key={t.thema}
                  titel={l.inhalte.themaTitel(m.modul, t.thema)}
                  text={`${t.neu ? 'Neues Thema' : 'Vertiefen'}${t.schwach ? ' · Schwachstelle' : ''}`}
                  fertig={blockFertig(t, l.stand, jetzt)}
                  ziel={`/modul/${m.modul}/thema/${encodeURIComponent(t.thema)}`}
                />
              ))}
              {m.klausurMorgen && (
                <Zeile
                  titel={`${heute ? 'Morgen' : 'Am Tag danach'} ist die Klausur`}
                  text="Sieh dir Skripte und Aufgaben an, bei denen du noch unsicher bist."
                  ziel={`/modul/${m.modul}`}
                />
              )}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

const MENGEN: [number, string][] = [
  [-1, 'wie immer'],
  [0, 'frei'],
  [0.5, 'weniger'],
  [1.5, 'mehr'],
]

/** Auswahl, an diesem Tag mehr, weniger oder gar nicht zu lernen. */
export function Tagesmenge({ tag }: { tag: Plantag }) {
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
