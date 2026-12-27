import { useEffect, useMemo, useState } from 'react'
import { lager, useLager } from '../daten/lager'
import { reihum } from '../daten/lernstand'
import { modulVon, type Eintrag, type McFrage, type ModulId, type OffeneFrage } from '../daten/typen'
import { useOrt, zurueck } from '../ort'
import { Bearbeiten } from '../teile/Bearbeiten'
import { Leer, modulFarbe, Quellen, useTasten } from '../teile/Kleinteile'
import { Text } from '../teile/Text'

const RUNDE = 10
type Frage = McFrage | OffeneFrage

export function Quiz({ modul, thema, themen, anzahl = RUNDE }: { modul?: ModulId; thema?: string; themen?: string[]; anzahl?: number }) {
  const l = useLager()
  const [runde, setRunde] = useState(0)
  const [stelle, setStelle] = useState(0)
  const [richtige, setRichtige] = useState(0)

  const fragen = l.inhalte.eintraege.filter(
    (e: Eintrag): e is Frage =>
      (e.typ === 'mc' || e.typ === 'offen') &&
      l.stand.statusVon(e.id) === 'angenommen' &&
      (!modul || modulVon(e.id) === modul) &&
      (!thema || e.thema === thema) &&
      (!themen || themen.includes(e.thema)),
  )

  // Auswahl einmal je Runde festlegen: erst ungesehene, dann zuletzt falsche, dann am längsten nicht gesehene.
  const auswahl = useMemo(() => {
    const rang = (f: Frage) => {
      const q = l.stand.quiz.get(f.id)
      return !q ? '0' : (q.zuletztRichtig ? '2' : '1') + q.zuletzt
    }
    // Mehrere Themen eines Moduls kommen gemischt.
    return (modul && !thema ? reihum(fragen, (f) => f.thema) : fragen)
      .map((f) => ({ id: f.id, rang: rang(f) }))
      .sort((a, b) => (a.rang < b.rang ? -1 : a.rang > b.rang ? 1 : 0))
      .slice(0, runde === 0 ? Math.min(anzahl, RUNDE) : RUNDE)
      .map((f) => f.id)
  }, [runde, modul, thema, fragen.length > 0])

  useEffect(() => () => void lager.gleicheAb(), [])

  const beenden = () => zurueck(modul ? `/modul/${modul}/quiz` : '/')
  const frage = fragen.find((f) => f.id === auswahl[stelle])
  const ende = stelle >= auswahl.length

  useEffect(() => {
    if (ende) void lager.gleicheAb()
  }, [ende])

  async function werte(richtig: boolean) {
    await lager.melde({ art: 'quiz', eintrag: auswahl[stelle], richtig })
    if (richtig) setRichtige((n) => n + 1)
  }

  function naechsteRunde() {
    setRunde((n) => n + 1)
    setStelle(0)
    setRichtige(0)
  }

  return (
    <div className="lernen quiz" style={modulFarbe(modul ?? (frage && modulVon(frage.id)))}>
      <header className="lernkopf">
        <button className="knopf still" onClick={beenden}>
          Beenden
        </button>
        <span className="zaehler">{!ende && `Frage ${stelle + 1} von ${auswahl.length}`}</span>
        <span className="zaehler rechts">{richtige} richtig</span>
      </header>
      {ende ? (
        <Leer titel={auswahl.length === 0 ? 'Noch keine Quizfragen' : `${richtige} von ${auswahl.length} richtig`}>
          <div className="knoepfe">
            {auswahl.length > 0 && (
              <button className="knopf haupt" onClick={naechsteRunde}>
                Nächste Runde
              </button>
            )}
            <button className="knopf" onClick={beenden}>
              Zurück
            </button>
          </div>
        </Leer>
      ) : frage?.typ === 'mc' ? (
        <Mc key={frage.id + runde} frage={frage} werte={werte} weiter={() => setStelle((n) => n + 1)} />
      ) : frage?.typ === 'offen' ? (
        <Offen key={frage.id + runde} frage={frage} werte={werte} weiter={() => setStelle((n) => n + 1)} />
      ) : (
        <Leer titel="Diese Frage wurde gerade entfernt">
          <button className="knopf haupt" onClick={() => setStelle((n) => n + 1)}>
            Weiter
          </button>
        </Leer>
      )}
    </div>
  )
}

interface FrageProps<T> {
  frage: T
  werte: (richtig: boolean) => Promise<void>
  weiter: () => void
}

function Mc({ frage, werte, weiter }: FrageProps<McFrage>) {
  const { stand } = useLager()
  const pdfOffen = useOrt().suche.has('pdf')
  const f = stand.fassung(frage)
  const [reihenfolge] = useState(() => mische(f.antworten.map((_, i) => i)))
  const [wahl, setWahl] = useState<Set<number>>(new Set())
  const [geprueft, setGeprueft] = useState(false)
  const [bearbeiten, setBearbeiten] = useState(false)
  const mehrere = f.antworten.filter((a) => a.richtig).length > 1

  function waehle(i: number) {
    if (geprueft) return
    setWahl((alt) => {
      if (!mehrere) return new Set([i])
      const neu = new Set(alt)
      if (!neu.delete(i)) neu.add(i)
      return neu
    })
  }

  async function pruefe() {
    if (geprueft || wahl.size === 0) return
    setGeprueft(true)
    await werte(f.antworten.every((a, i) => a.richtig === wahl.has(i)))
  }

  const tasten: Record<string, () => void> = { Enter: () => (geprueft ? weiter() : void pruefe()) }
  reihenfolge.forEach((i, n) => (tasten[String(n + 1)] = () => waehle(i)))
  useTasten(tasten, !pdfOffen && !bearbeiten)

  const alleRichtig = f.antworten.every((a, i) => a.richtig === wahl.has(i))

  return (
    <>
      <main className="karte frage">
        <Text>{f.frage}</Text>
        {mehrere && <p className="gedaempft">Mehrere Antworten sind richtig.</p>}
        <ul className="antworten">
          {reihenfolge.map((i, n) => {
            const a = f.antworten[i]
            if (!a) return null
            const gewaehlt = wahl.has(i)
            const art = !geprueft ? (gewaehlt ? 'gewaehlt' : '') : a.richtig ? 'richtig' : gewaehlt ? 'falsch' : 'blass'
            return (
              <li key={i}>
                <button className={art} aria-pressed={gewaehlt} disabled={geprueft} onClick={() => waehle(i)}>
                  <kbd>{n + 1}</kbd>
                  <Text>{a.text}</Text>
                  {geprueft && a.richtig && <span className="urteil">richtig{!gewaehlt && ', nicht gewählt'}</span>}
                  {geprueft && !a.richtig && gewaehlt && <span className="urteil">falsch</span>}
                </button>
                {geprueft && a.warum && (gewaehlt || a.richtig) && (
                  <div className="warum">
                    <Text>{a.warum}</Text>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {geprueft && (
          <div className="hinten">
            <p className={`urteil ${alleRichtig ? 'gut' : 'schlecht'}`}>{alleRichtig ? 'Richtig' : 'Nicht richtig'}</p>
            <Text>{f.erklaerung}</Text>
            <div className="fuss">
              <Quellen eintrag={frage} />
              <button className="knopf still" onClick={() => setBearbeiten(true)}>
                Bearbeiten
              </button>
            </div>
          </div>
        )}
      </main>
      <footer className="noten">
        <button className="knopf farbig umdrehen" disabled={!geprueft && wahl.size === 0} onClick={geprueft ? weiter : pruefe}>
          {geprueft ? 'Weiter' : 'Prüfen'}
        </button>
      </footer>
      {bearbeiten && <Bearbeiten eintrag={frage} fertig={() => setBearbeiten(false)} />}
    </>
  )
}

function Offen({ frage, werte, weiter }: FrageProps<OffeneFrage>) {
  const { stand } = useLager()
  const pdfOffen = useOrt().suche.has('pdf')
  const f = stand.fassung(frage)
  const [offen, setOffen] = useState(false)
  const [text, setText] = useState('')
  const [bearbeiten, setBearbeiten] = useState(false)
  const [speichert, setSpeichert] = useState(false)

  async function antworte(richtig: boolean) {
    if (speichert) return
    setSpeichert(true)
    try {
      await werte(richtig)
      weiter()
    } finally {
      setSpeichert(false)
    }
  }

  useTasten(
    offen ? { '1': () => void antworte(false), '2': () => void antworte(true) } : { Enter: () => setOffen(true) },
    !pdfOffen && !bearbeiten,
  )

  return (
    <>
      <main className="karte frage">
        <Text>{f.frage}</Text>
        <label className="feld">
          <span>Deine Antwort (wird nicht gespeichert, Papier geht auch)</span>
          <textarea value={text} rows={4} onChange={(e) => setText(e.target.value)} />
        </label>
        {offen && (
          <div className="hinten">
            <Text>{f.loesung}</Text>
            {f.erklaerung && <Text>{f.erklaerung}</Text>}
            <div className="fuss">
              <Quellen eintrag={frage} />
              <button className="knopf still" onClick={() => setBearbeiten(true)}>
                Bearbeiten
              </button>
            </div>
          </div>
        )}
      </main>
      <footer className="noten">
        {offen ? (
          <>
            <button className="note nochmal" disabled={speichert} onClick={() => void antworte(false)}>
              Nicht richtig
            </button>
            <button className="note gut" disabled={speichert} onClick={() => void antworte(true)}>
              Richtig
            </button>
          </>
        ) : (
          <button className="knopf farbig umdrehen" onClick={() => setOffen(true)}>
            Lösung zeigen
          </button>
        )}
      </footer>
      {bearbeiten && <Bearbeiten eintrag={frage} fertig={() => setBearbeiten(false)} />}
    </>
  )
}

function mische<T>(liste: T[]): T[] {
  const aus = [...liste]
  for (let i = aus.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[aus[i], aus[j]] = [aus[j], aus[i]]
  }
  return aus
}
