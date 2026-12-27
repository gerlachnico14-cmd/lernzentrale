import { lager, useLager } from '../daten/lager'
import { blockStand, offeneSchritte, type Fortschritt, type Schritt } from '../daten/lernplan'
import { lernliste } from '../daten/lernstand'
import { MODULE, modulVon, type Karte, type ModulId } from '../daten/typen'
import { gehe, zurueck } from '../ort'
import { Leer, modulFarbe, Zeile } from '../teile/Kleinteile'
import { schrittZiel } from '../teile/Tagesplan'
import { Videos } from './Modul'

/** Ein einzelnes Thema: Hier wählt man, ob man liest, Karten lernt, Fragen beantwortet oder Aufgaben rechnet. */
export function Thema({ modul, thema }: { modul: ModulId; thema: string }) {
  const l = useLager()
  const jetzt = new Date()
  const teil = l.inhalte.eintraege.filter((e) => modulVon(e.id) === modul && e.thema === thema && e.typ !== 'klausur' && l.stand.statusVon(e.id) === 'angenommen')
  if (teil.length === 0) {
    return (
      <Leer titel="Hier gibt es noch nichts zu lernen">
        <button className="knopf" onClick={() => gehe(`/modul/${modul}`, true)}>
          Zum Modul
        </button>
      </Leer>
    )
  }

  const plan = lager.plan(jetzt)
  const block = plan.tage[0]?.module.find((m) => m.modul === modul)?.themen.find((t) => t.thema === thema)
  const heute = block && blockStand(block, l.stand, jetzt)
  const offen = offeneSchritte(plan, l.inhalte, l.stand, jetzt).filter((s) => s.modul === modul && s.thema === thema)
  // Was heute geplant ist, öffnet genau diesen Teil. Sonst kommt alles zum Thema.
  const ziel = (art: Schritt['art']) => schrittZiel(offen.find((s) => s.art === art) ?? { art, modul, thema, offen: 0 })
  const fertig = (f?: Fortschritt) => f !== undefined && f.gesamt > 0 && f.fertig === f.gesamt
  const dran = (art: Schritt['art']) => offen[0]?.art === art

  const skript = teil.find((e) => e.typ === 'skript')
  const karten = teil.filter((e): e is Karte => e.typ === 'karte')
  const liste = lernliste(karten, l.stand, jetzt)
  const fragen = teil.filter((e) => e.typ === 'mc' || e.typ === 'offen').length
  const aufgaben = teil.filter((e) => e.typ === 'aufgabe').length
  const videos = l.inhalte.videos(modul, thema)
  const anzahl = (gesamt: number, f?: Fortschritt) => (f && f.fertig < f.gesamt ? `${f.gesamt - f.fertig} für heute, ${gesamt} insgesamt` : `${gesamt} insgesamt`)

  return (
    <div className="thema-seite" style={modulFarbe(modul)}>
      <button className="knopf still" onClick={() => zurueck(`/modul/${modul}`)}>
        ‹ Zurück
      </button>
      <header>
        <p className="farbig">{MODULE.find((m) => m.id === modul)!.name}</p>
        <h1>{l.inhalte.themaTitel(modul, thema)}</h1>
        {block && (
          <p className="gedaempft">
            {offen.length === 0 ? 'Für heute geschafft' : block.neu ? 'Heute dran, neues Thema' : 'Heute dran, zum Vertiefen'}
            {block.schwach && ' · Schwachstelle'}
          </p>
        )}
      </header>
      <ul className="kacheln">
        {skript && (
          <Zeile
            titel="Skript"
            text={l.stand.gelesen.has(skript.id) ? 'Gelesen, mit Folien und Selbst erklären' : 'Noch nicht gelesen'}
            fertig={l.stand.gelesen.has(skript.id)}
            dran={dran('skript')}
            ziel={ziel('skript')}
          />
        )}
        {karten.length > 0 && (
          <Zeile
            titel="Karteikarten"
            text={[liste.faellig.length > 0 && `${liste.faellig.length} fällig`, liste.neu.length > 0 && `${liste.neu.length} neu`, `${karten.length} insgesamt`].filter(Boolean).join(', ')}
            fertig={fertig(heute?.karten) && liste.faellig.length === 0}
            dran={dran('karten')}
            ziel={ziel('karten')}
          />
        )}
        {fragen > 0 && <Zeile titel="Fragen" text={anzahl(fragen, heute?.fragen)} fertig={fertig(heute?.fragen)} dran={dran('fragen')} ziel={ziel('fragen')} />}
        {aufgaben > 0 && (
          <Zeile titel="Aufgaben" text={anzahl(aufgaben, heute?.aufgaben)} fertig={fertig(heute?.aufgaben)} dran={dran('aufgaben')} ziel={ziel('aufgaben')} />
        )}
      </ul>
      {videos.length > 0 && <Videos videos={videos} />}
    </div>
  )
}
