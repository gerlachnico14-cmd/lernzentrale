import { createEmptyCard } from 'ts-fsrs'
import { useEffect, useState } from 'react'
import { lager, NEU_PRO_TAG, useLager } from '../daten/lager'
import { geplanteKarten } from '../daten/lernplan'
import { abstandText, bewerte, lernliste, reihum } from '../daten/lernstand'
import { modulVon, type ModulId, type Note } from '../daten/typen'
import { useOrt, zurueck } from '../ort'
import { Bearbeiten } from '../teile/Bearbeiten'
import { Leer, modulFarbe, Quellen, useTasten } from '../teile/Kleinteile'
import { Text } from '../teile/Text'

const NOTEN: [Note, string, string][] = [
  [1, 'Nochmal', 'nochmal'],
  [2, 'Schwer', 'schwer'],
  [3, 'Gut', 'gut'],
  [4, 'Leicht', 'leicht'],
]

/** Wer selbst ein Modul oder Thema auswählt, bekommt mindestens so viele neue Karten, auch über der Tagesgrenze. */
const NEU_JE_RUNDE = 20

/** Kartenrunde für ein Thema, für mehrere ausgewählte Themen eines Moduls (`themen`) oder für den heutigen Tag. */
export function Lernen({ modul, thema, themen, nurFaellig = false }: { modul?: ModulId; thema?: string; themen?: string[]; nurFaellig?: boolean }) {
  const l = useLager()
  const { suche } = useOrt()
  const pdfOffen = suche.has('pdf')
  const [jetzt, setJetzt] = useState(() => new Date())
  const [aktuellId, setAktuellId] = useState<string>()
  const [offen, setOffen] = useState(false)
  const [bearbeiten, setBearbeiten] = useState(false)
  const [speichert, setSpeichert] = useState(false)
  /** Wer weitere neue Karten will, erhöht damit die Zahl für heute. */
  const [ziel, setZiel] = useState(() => (modul ? l.stand.neuePro(new Date()) + NEU_JE_RUNDE : 0))
  const [verlauf, setVerlauf] = useState<{ ereignis: string; karte: string }[]>([])

  // Ohne Auswahl kommen nur die Module dran, die der Lernplan für heute vorsieht.
  const lernplan = lager.plan(jetzt)
  const heute = !modul && lernplan.tage.length > 0 ? lernplan.tage[0].module.map((m) => m.modul) : undefined
  // Wichtige Themen zuerst, sonst in der Reihenfolge der Unterlagen.
  const karten = l.inhalte
    .karten()
    .filter((k) => (modul ? modulVon(k.id) === modul : !heute || heute.includes(modulVon(k.id)!)) && (!thema || k.thema === thema) && (!themen || themen.includes(k.thema)))
    .sort((a, b) => l.inhalte.gewicht(b) - l.inhalte.gewicht(a))
  const liste = lernliste(karten, l.stand, jetzt)
  const heuteNeu = l.stand.neuePro(jetzt)
  // Zuerst die neuen Karten aus dem Lernplan. Wer selbst ein Modul öffnet, bekommt bis zur eingestellten Grenze weitere.
  const geplant = geplanteKarten(lernplan, liste.neu)
  // Mehrere Themen eines Moduls kommen gemischt.
  const alleNeuen = modul && !thema ? reihum(liste.neu, (k) => k.thema) : [...new Set([...geplant, ...liste.neu])]
  const neuFrei = Math.max(geplant.length, heute ? 0 : l.einstellung('neuProTag', NEU_PRO_TAG) - heuteNeu, ziel - heuteNeu)
  const neu = nurFaellig ? [] : alleNeuen.slice(0, neuFrei)
  const reihe = [...liste.faellig, ...neu, ...liste.gleich]

  // Die gezeigte Karte bleibt stehen, auch wenn der Abgleich inzwischen Neues bringt.
  const gehalten = karten.find((k) => k.id === aktuellId && l.stand.statusVon(k.id) === 'angenommen')
  const karte = gehalten ?? reihe[0]
  useEffect(() => {
    if (karte && karte.id !== aktuellId) {
      setAktuellId(karte.id)
      setOffen(false)
    }
  }, [karte?.id, aktuellId])

  const fertig = !karte
  useEffect(() => {
    if (fertig) void lager.gleicheAb()
  }, [fertig])
  useEffect(() => () => void lager.gleicheAb(), [])

  // Beim Warten auf den nächsten Lernschritt regelmäßig nachsehen.
  useEffect(() => {
    if (!fertig) return
    const takt = setInterval(() => setJetzt(new Date()), 15_000)
    return () => clearInterval(takt)
  }, [fertig])

  async function werte(note: Note) {
    if (!karte || !offen || speichert) return
    setSpeichert(true)
    try {
      const e = await lager.melde({ art: 'karte', eintrag: karte.id, note })
      setVerlauf((v) => [...v, { ereignis: e.id, karte: karte.id }])
      const nun = new Date()
      setJetzt(nun)
      setOffen(false)
      // Nicht sofort dieselbe Karte, solange es andere gibt.
      setAktuellId(reihe.find((k) => k.id !== karte.id)?.id)
    } finally {
      setSpeichert(false)
    }
  }

  async function nimmZurueck() {
    const letzte = verlauf.at(-1)
    if (!letzte || speichert) return
    await lager.melde({ art: 'zurueck', ereignis: letzte.ereignis })
    setVerlauf((v) => v.slice(0, -1))
    setAktuellId(letzte.karte)
    setOffen(true)
  }

  const beenden = () => zurueck(modul && !nurFaellig ? `/modul/${modul}/karten` : '/')
  useTasten(
    {
      ' ': () => (offen ? void werte(3) : setOffen(true)),
      Enter: () => (offen ? void werte(3) : setOffen(true)),
      '1': () => void werte(1),
      '2': () => void werte(2),
      '3': () => void werte(3),
      '4': () => void werte(4),
      z: () => void nimmZurueck(),
      Escape: beenden,
    },
    !pdfOffen && !bearbeiten,
  )

  const kopf = (
    <header className="lernkopf">
      <button className="knopf still" onClick={beenden}>
        Beenden
      </button>
      <span className="zaehler">
        <b>{liste.faellig.length}</b> fällig
        {!nurFaellig && (
          <>
            {' '}
            · <b>{neu.length}</b> neu
          </>
        )}
        {liste.gleich.length > 0 && (
          <>
            {' '}
            · <b>{liste.gleich.length}</b> gleich wieder
          </>
        )}
      </span>
      <button className="knopf still" onClick={nimmZurueck} disabled={verlauf.length === 0}>
        Rückgängig
      </button>
    </header>
  )

  if (!karte) {
    const weitere = nurFaellig ? 0 : liste.neu.length - neu.length
    return (
      <div className="lernen" style={modulFarbe(modul)}>
        {kopf}
        <Leer titel={verlauf.length > 0 ? 'Geschafft' : 'Gerade nichts zu lernen'}>
          {verlauf.length > 0 && <p>{verlauf.length === 1 ? '1 Karte bewertet.' : `${verlauf.length} Karten bewertet.`}</p>}
          <div className="knoepfe">
            {weitere > 0 && (
              <button className="knopf haupt" onClick={() => setZiel(heuteNeu + 10)}>
                {Math.min(10, weitere)} weitere neue Karten
              </button>
            )}
            <button className="knopf" onClick={beenden}>
              Zurück
            </button>
          </div>
        </Leer>
      </div>
    )
  }

  const modulId = modulVon(karte.id)
  const f = l.stand.fassung(karte)
  const plan = l.stand.karten.get(karte.id) ?? createEmptyCard(jetzt)

  return (
    <div className="lernen" style={modulFarbe(modulId)}>
      {kopf}
      <main className="karte" key={karte.id} onClick={() => !offen && setOffen(true)}>
        <p className="thema">{modulId && l.inhalte.themaTitel(modulId, karte.thema)}</p>
        <div className="vorne">
          <Text>{f.vorne}</Text>
        </div>
        {offen && (
          <div className="hinten">
            <Text>{f.hinten}</Text>
            <div className="fuss">
              <Quellen eintrag={karte} />
              <button className="knopf still" onClick={() => setBearbeiten(true)}>
                Bearbeiten
              </button>
            </div>
          </div>
        )}
      </main>
      <footer className="noten">
        {offen ? (
          NOTEN.map(([note, titel, art]) => (
            <button key={note} className={`note ${art}`} disabled={speichert} onClick={() => void werte(note)}>
              {titel}
              <small>{abstandText(bewerte(plan, new Date(), note, modulId && l.stand.klausurZeit(modulId)), new Date())}</small>
            </button>
          ))
        ) : (
          <button className="knopf farbig umdrehen" onClick={() => setOffen(true)}>
            Umdrehen
          </button>
        )}
      </footer>
      {bearbeiten && <Bearbeiten eintrag={karte} fertig={() => setBearbeiten(false)} />}
    </div>
  )
}
