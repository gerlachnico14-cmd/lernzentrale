import { lazy, Suspense, useEffect } from 'react'
import { lager, useLager } from './daten/lager'
import { lernliste } from './daten/lernstand'
import { istModul, MODULE, modulVon } from './daten/typen'
import { gehe, useOrt } from './ort'
import { Aufgaben } from './seiten/Aufgaben'
import { Einstellungen } from './seiten/Einstellungen'
import { Kalender } from './seiten/Kalender'
import { Klausur } from './seiten/Klausur'
import { Lernen } from './seiten/Lernen'
import { Modul } from './seiten/Modul'
import { Plan } from './seiten/Plan'
import { Quiz } from './seiten/Quiz'
import { Skript, type SkriptAnsicht } from './seiten/Skript'
import { Statistik } from './seiten/Statistik'
import { Thema } from './seiten/Thema'
import { Vorschau } from './seiten/Vorschau'
import { Timerleiste } from './teile/Timerleiste'
import { AbgleichAnzeige, modulFarbe } from './teile/Kleinteile'

const PdfAnsicht = lazy(() => import('./seiten/PdfAnsicht'))

export function App({ update }: { update?: () => void }) {
  const l = useLager()
  const { pfad, suche } = useOrt()
  const design = l.einstellung<string>('design', 'system')

  useEffect(() => {
    if (design === 'system') delete document.documentElement.dataset.design
    else document.documentElement.dataset.design = design
  }, [design])

  // Eine neue Programmversion nur auf Übersichtsseiten laden, nie mitten im Lernen oder während einer Eingabe.
  const uebersicht = (pfad.length === 0 || ['plan', 'kalender', 'statistik'].includes(pfad[0]) || (pfad[0] === 'modul' && pfad[2] !== 'dateien')) && !suche.has('pdf')
  useEffect(() => {
    if (update && uebersicht) update()
  }, [update, uebersicht])

  if (!l.bereit) return null

  const wunsch = suche.get('modul') ?? undefined
  const modul = istModul(wunsch) ? wunsch : undefined
  const thema = suche.get('thema') ?? undefined
  /** Auswahl für Karten und Quiz. Fehlt sie, zählen alle Themen des Moduls. */
  const themen = suche.get('themen')?.split(',').filter(Boolean)
  const pdf = suche.get('pdf')
  // Andere Auswahl heißt neue Runde, sonst bliebe der alte Zählerstand stehen.
  const auswahl = `${modul}/${thema}/${themen}/${suche.get('nur')}`

  const meldungen = (
    <>
      {l.speicherFehler && <p className="hinweis schlecht oben">{l.speicherFehler}</p>}
      {l.abgleich.fehler?.art === 'schluessel' && pfad[0] !== 'einstellungen' && (
        <p className="hinweis schlecht oben">
          Dein GitHub-Schlüssel ist abgelaufen. Du kannst weiterlernen, alles bleibt auf diesem Gerät.{' '}
          <button onClick={() => gehe('/einstellungen')}>Neuen Schlüssel eintragen</button>
        </p>
      )}
    </>
  )

  let inhalt: React.ReactNode
  if (['skript', 'folien', 'erklaeren'].includes(pfad[0])) {
    inhalt = (
      <>
        {l.speicherFehler && meldungen}
        <Skript modul={modul} thema={thema} ansicht={pfad[0] as SkriptAnsicht} />
      </>
    )
  } else if (pfad[0] === 'aufgaben' || (pfad[0] === 'klausur' && pfad[1])) {
    inhalt = (
      <>
        {l.speicherFehler && meldungen}
        {pfad[0] === 'klausur' ? <Klausur key={pfad[1]} id={pfad[1]} /> : <Aufgaben key={auswahl} modul={modul} thema={thema} id={suche.get('id') ?? undefined} />}
      </>
    )
  } else if (pfad[0] === 'lernen' || pfad[0] === 'quiz') {
    inhalt = (
      <>
        {l.speicherFehler && meldungen}
        {pfad[0] === 'lernen' ? <Lernen key={auswahl} modul={modul} thema={thema} themen={themen} nurFaellig={suche.get('nur') === 'faellig'} /> : <Quiz key={auswahl} modul={modul} thema={thema} themen={themen} anzahl={Number(suche.get('anzahl')) || undefined} />}
      </>
    )
  } else {
    inhalt = (
      <div className="rahmen">
        <Leiste aktiv={pfad} />
        <div className="seite">
          {meldungen}
          {pfad[0] === 'modul' && istModul(pfad[1]) && pfad[2] === 'thema' && pfad[3] ? (
            <Thema key={pfad.join('/')} modul={pfad[1]} thema={pfad[3]} />
          ) : pfad[0] === 'modul' && istModul(pfad[1]) ? (
            <Modul key={pfad[1]} id={pfad[1]} reiter={pfad[2] ?? 'skript'} themen={themen} />
          ) : pfad[0] === 'kalender' ? (
            <Kalender offen={suche.get('tag') ?? undefined} />
          ) : pfad[0] === 'statistik' ? (
            <Statistik />
          ) : pfad[0] === 'vorschau' ? (
            <Vorschau modul={modul} />
          ) : pfad[0] === 'einstellungen' ? (
            <Einstellungen />
          ) : (
            <Plan />
          )}
        </div>
      </div>
    )
  }

  return (
    <>
      {pfad[0] !== 'klausur' && <Timerleiste />}
      {inhalt}
      {pdf && (
        <Suspense fallback={<div className="pdf" />}>
          <PdfAnsicht key={pdf} dateiId={pdf} sprung={Number(suche.get('seite')) || undefined} />
        </Suspense>
      )}
    </>
  )
}

function Leiste({ aktiv }: { aktiv: string[] }) {
  const l = useLager()
  const liste = lernliste(l.inhalte.karten(), l.stand, new Date())
  const plan = lager.plan()
  const faellig = new Map<string, number>()
  for (const k of liste.faellig) {
    const m = modulVon(k.id)!
    // Die Karten der anderen Module warten, bis ihr Tag im Lernplan kommt.
    if (plan.tage.length === 0 || plan.tage[0].module.some((t) => t.modul === m)) faellig.set(m, (faellig.get(m) ?? 0) + 1)
  }
  const module = [...MODULE].sort((a, b) => {
    const za = l.stand.klausurZeit(a.id) ?? Infinity
    const zb = l.stand.klausurZeit(b.id) ?? Infinity
    return za === zb ? 0 : za - zb
  })

  return (
    <nav className="leiste" aria-label="Hauptmenü">
      <button aria-current={aktiv.length === 0 || aktiv[0] === 'plan'} onClick={() => gehe('/')}>
        Lernplan
      </button>
      <button aria-current={aktiv[0] === 'kalender'} onClick={() => gehe('/kalender')}>
        Kalender
      </button>
      <button aria-current={aktiv[0] === 'statistik'} onClick={() => gehe('/statistik')}>
        Statistik
      </button>
      <div className="module">
        {module.map((m) => (
          <button key={m.id} style={modulFarbe(m.id)} aria-current={aktiv[1] === m.id} onClick={() => gehe(`/modul/${m.id}`)}>
            <span className="punkt" aria-hidden />
            <span className="name">{m.name}</span>
            {faellig.has(m.id) && <small aria-label="fällige Karten">{faellig.get(m.id)}</small>}
          </button>
        ))}
      </div>
      <div className="unten">
        <button aria-current={aktiv[0] === 'vorschau'} onClick={() => gehe('/vorschau')}>
          Vorschau
        </button>
        <button aria-current={aktiv[0] === 'einstellungen'} onClick={() => gehe('/einstellungen')}>
          Einstellungen
        </button>
        <AbgleichAnzeige />
      </div>
    </nav>
  )
}
