import { useEffect, useState } from 'react'
import { erreicht, nachThemen, restzeit, summe, teileVon, uhr, type Versuch } from '../daten/klausur'
import { lager, useLager } from '../daten/lager'
import { modulVon, type Klausurteil, type ModulId, type Probeklausur } from '../daten/typen'
import { gehe, zurueck } from '../ort'
import { Leer, modulFarbe, Quellen, Rueckfrage } from '../teile/Kleinteile'
import { Text } from '../teile/Text'
import { zahl } from './Aufgaben'

/** Probeklausur: starten, schreiben, abgeben, selbst bewerten, Ergebnis. */
export function Klausur({ id }: { id: string }) {
  const { inhalte } = useLager()
  const klausur = inhalte.nachId.get(id)
  const modul = modulVon(id)
  const [versuch, setVersuch] = useState<Versuch | null>()
  const [ergebnis, setErgebnis] = useState<Record<string, number>>()

  useEffect(() => void lager.notiz<Versuch>(`klausur:${id}`).then((v) => setVersuch(v ?? null)), [id])
  useEffect(() => () => void lager.gleicheAb(), [])

  const beenden = () => zurueck(modul ? `/modul/${modul}/klausur` : '/')
  if (klausur?.typ !== 'klausur') {
    return (
      <Leer titel="Diese Probeklausur gibt es nicht">
        <button className="knopf" onClick={() => gehe('/')}>
          Zur Startseite
        </button>
      </Leer>
    )
  }
  if (versuch === undefined) return null

  async function halte(v: Versuch | null) {
    setVersuch(v)
    await lager.setzeNotiz(`klausur:${id}`, v ?? undefined)
  }

  let inhalt
  if (ergebnis) inhalt = <Ergebnis klausur={klausur} punkte={ergebnis} modul={modul!} beenden={beenden} />
  else if (!versuch) inhalt = <Beginn klausur={klausur} beenden={beenden} starte={() => halte({ beginn: new Date().toISOString(), antworten: {}, punkte: {} })} />
  else if (!versuch.abgabe) inhalt = <Schreiben klausur={klausur} versuch={versuch} halte={halte} beenden={beenden} />
  else {
    inhalt = (
      <Bewerten
        klausur={klausur}
        versuch={versuch}
        halte={halte}
        beenden={beenden}
        fertig={async () => {
          const minuten = Math.max(1, Math.round((Date.parse(versuch.abgabe!) - Date.parse(versuch.beginn)) / 60_000))
          await lager.melde({ art: 'klausur', eintrag: id, minuten, punkte: versuch.punkte })
          await halte(null)
          setErgebnis(versuch.punkte)
          void lager.gleicheAb()
        }}
      />
    )
  }
  return (
    <div className="klausur" style={modulFarbe(modul)}>
      {inhalt}
    </div>
  )
}

function Beginn({ klausur: k, starte, beenden }: { klausur: Probeklausur; starte: () => void; beenden: () => void }) {
  const { stand } = useLager()
  const versuche = stand.klausurErgebnisse.get(k.id) ?? []
  const gesamt = summe(teileVon(k))
  return (
    <main className="klausurblatt">
      <h1>{k.titel}</h1>
      <dl className="eckdaten">
        <div>
          <dt>Zeit</dt>
          <dd>{k.minuten} Minuten</dd>
        </div>
        <div>
          <dt>Punkte</dt>
          <dd>{zahl(gesamt)}</dd>
        </div>
        <div>
          <dt>Hilfsmittel</dt>
          <dd>{k.hilfsmittel}</dd>
        </div>
      </dl>
      {k.hinweis && <Text>{k.hinweis}</Text>}
      <p className="gedaempft">
        Die Uhr läuft weiter, auch wenn du die App schließt. Deine Antworten bleiben auf diesem Gerät gespeichert. Die Lösungen siehst du nach der Abgabe und
        bewertest dich dann selbst.
      </p>
      <Quellen eintrag={k} />
      {versuche.length > 0 && (
        <section>
          <h2>Bisherige Versuche</h2>
          <ul className="versuche">
            {versuche.map((v) => (
              <li key={v.zeit}>
                {new Date(v.zeit).toLocaleDateString('de-DE')}: {zahl(erreicht(k, v.punkte))} von {zahl(gesamt)} Punkten in {v.minuten} Minuten
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="knoepfe">
        <button className="knopf farbig gross" onClick={starte}>
          Klausur starten
        </button>
        <button className="knopf gross" onClick={beenden}>
          Zurück
        </button>
      </div>
    </main>
  )
}

interface VersuchProps {
  klausur: Probeklausur
  versuch: Versuch
  halte: (v: Versuch | null) => Promise<void>
  beenden: () => void
}

function Schreiben({ klausur: k, versuch, halte, beenden }: VersuchProps) {
  const [jetzt, setJetzt] = useState(Date.now)
  const [frage, setFrage] = useState<'abgeben' | 'abbrechen'>()
  useEffect(() => {
    const takt = setInterval(() => setJetzt(Date.now()), 1000)
    return () => clearInterval(takt)
  }, [])
  const rest = restzeit(k, versuch, jetzt)
  const teile = teileVon(k)
  const leer = teile.filter((t) => !versuch.antworten[t.nr]?.trim()).length

  return (
    <>
      <header className="klausurkopf">
        <button className="knopf still" onClick={beenden}>
          Verlassen
        </button>
        <span className={`restzeit ${rest <= 0 ? 'schlecht' : rest <= 600 ? 'achtung' : ''}`} role="timer">
          {rest > 0 ? uhr(rest) : `${uhr(rest)} über der Zeit`}
        </span>
        <button className="knopf farbig" onClick={() => setFrage('abgeben')}>
          Abgeben
        </button>
      </header>
      <main className="klausurblatt">
        {rest <= 0 && <p className="hinweis schlecht">Die Zeit ist um. Gib jetzt ab, damit das Ergebnis zur echten Klausur passt.</p>}
        <h1>{k.titel}</h1>
        {k.herkunft === 'unterlagen' && (
          <div className="bogen">
            {k.hinweis && <Text>{k.hinweis}</Text>}
            <Quellen eintrag={k} />
          </div>
        )}
        {k.aufgaben.map((a) => (
          <section key={a.titel} className="klausuraufgabe">
            <h2>
              {a.titel} <small>{zahl(summe(a.teile))} Punkte</small>
            </h2>
            {a.teile.map((t) => (
              <Teil key={t.nr} teil={t}>
                <label className="feld">
                  <span>Deine Antwort (Papier geht auch)</span>
                  <textarea
                    className={modulVon(k.id) === 'fp' ? 'code' : undefined}
                    spellCheck={modulVon(k.id) !== 'fp'}
                    rows={4}
                    value={versuch.antworten[t.nr] ?? ''}
                    onChange={(e) => void halte({ ...versuch, antworten: { ...versuch.antworten, [t.nr]: e.target.value } })}
                  />
                </label>
              </Teil>
            ))}
          </section>
        ))}
        <div className="knoepfe">
          <button className="knopf farbig" onClick={() => setFrage('abgeben')}>
            Abgeben
          </button>
          <button className="knopf still" onClick={() => setFrage('abbrechen')}>
            Versuch verwerfen
          </button>
        </div>
      </main>
      {frage === 'abgeben' && (
        <Rueckfrage
          titel="Klausur abgeben?"
          ja="Abgeben"
          nein="Weiterschreiben"
          abbruch={() => setFrage(undefined)}
          tue={() => void halte({ ...versuch, abgabe: new Date().toISOString() })}
        >
          <p>
            {rest > 0 ? `Du hast noch ${uhr(rest)}. ` : ''}
            {leer > 0 ? `${leer} von ${teile.length} Antwortfeldern sind leer. ` : ''}Danach siehst du die Lösungen und kannst nichts mehr ändern.
          </p>
        </Rueckfrage>
      )}
      {frage === 'abbrechen' && (
        <Rueckfrage titel="Versuch verwerfen?" ja="Verwerfen" nein="Weiterschreiben" abbruch={() => setFrage(undefined)} tue={() => void halte(null).then(beenden)}>
          <p>Deine Antworten zu diesem Versuch werden gelöscht.</p>
        </Rueckfrage>
      )}
    </>
  )
}

function Teil({ teil: t, children }: { teil: Klausurteil; children: React.ReactNode }) {
  return (
    <article className="klausurteil">
      <p className="nummer">
        <strong>{t.nr}</strong> <small>{t.punkte === 1 ? '1 Punkt' : `${zahl(t.punkte)} Punkte`}</small>
      </p>
      <Text>{t.frage}</Text>
      {children}
    </article>
  )
}

function Bewerten({ klausur: k, versuch, halte, beenden, fertig }: VersuchProps & { fertig: () => Promise<void> }) {
  const [speichert, setSpeichert] = useState(false)
  useEffect(() => void scrollTo(0, 0), [])
  const teile = teileVon(k)
  const bewertet = teile.filter((t) => versuch.punkte[t.nr] !== undefined).length
  const setze = (t: Klausurteil, n: number) =>
    void halte({ ...versuch, punkte: { ...versuch.punkte, [t.nr]: Math.min(t.punkte, Math.max(0, n)) } })

  return (
    <>
      <header className="klausurkopf">
        <button className="knopf still" onClick={beenden}>
          Später weiter
        </button>
        <span className="restzeit">
          {zahl(erreicht(k, versuch.punkte))} von {zahl(summe(teile))} Punkten
        </span>
        <span className="zaehler rechts">
          {bewertet} von {teile.length} bewertet
        </span>
      </header>
      <main className="klausurblatt">
        <h1>Selbst bewerten</h1>
        <p className="gedaempft">Vergleiche deine Antwort mit der Lösung und gib dir die Punkte, die du in der Klausur bekommen würdest.</p>
        {k.aufgaben.map((a) => (
          <section key={a.titel} className="klausuraufgabe">
            <h2>{a.titel}</h2>
            {a.teile.map((t) => {
              const p = versuch.punkte[t.nr]
              return (
                <Teil key={t.nr} teil={t}>
                  <div className="eigene">
                    <h3>Deine Antwort</h3>
                    {versuch.antworten[t.nr]?.trim() ? <pre>{versuch.antworten[t.nr]}</pre> : <p className="gedaempft">Kein Text eingegeben</p>}
                  </div>
                  <div className="musterloesung">
                    <h3>Lösung</h3>
                    <Text>{t.loesung}</Text>
                    <Quellen eintrag={t} />
                  </div>
                  <div className="punktwahl" role="group" aria-label={`Punkte für ${t.nr}`}>
                    <button className="knopf" aria-pressed={p === 0} onClick={() => setze(t, 0)}>
                      0
                    </button>
                    <button className="knopf" aria-label="Halber Punkt weniger" disabled={!p} onClick={() => setze(t, (p ?? 0) - 0.5)}>
                      −
                    </button>
                    <output>{p === undefined ? '–' : zahl(p)}</output>
                    <button className="knopf" aria-label="Halber Punkt mehr" disabled={p === t.punkte} onClick={() => setze(t, (p ?? 0) + 0.5)}>
                      +
                    </button>
                    <button className="knopf" aria-pressed={p === t.punkte} onClick={() => setze(t, t.punkte)}>
                      Alle {zahl(t.punkte)}
                    </button>
                  </div>
                </Teil>
              )
            })}
          </section>
        ))}
        <div className="knoepfe">
          <button
            className="knopf farbig gross"
            disabled={bewertet < teile.length || speichert}
            onClick={() => {
              setSpeichert(true)
              void fertig().finally(() => setSpeichert(false))
            }}
          >
            Ergebnis speichern
          </button>
          {bewertet < teile.length && <p className="gedaempft">Es fehlen noch Punkte für {teile.length - bewertet} Teile.</p>}
        </div>
      </main>
    </>
  )
}

function Ergebnis({ klausur: k, punkte, modul, beenden }: { klausur: Probeklausur; punkte: Record<string, number>; modul: ModulId; beenden: () => void }) {
  const { inhalte } = useLager()
  useEffect(() => void scrollTo(0, 0), [])
  const gesamt = summe(teileVon(k))
  const n = erreicht(k, punkte)
  return (
    <main className="klausurblatt">
      <p className="gedaempft">{k.titel}</p>
      <h1>
        {zahl(n)} von {zahl(gesamt)} Punkten ({Math.round((n / gesamt) * 100)} %)
      </h1>
      <h2>Nach Themen, schwächstes zuerst</h2>
      <ul className="themenpunkte">
        {nachThemen(k, punkte).map((t) => (
          <li key={t.thema}>
            <span>
              <strong>{inhalte.themaTitel(modul, t.thema)}</strong>
              <small>
                {zahl(t.erreicht)} von {zahl(t.moeglich)} Punkten
              </small>
            </span>
            <meter min={0} max={t.moeglich} value={t.erreicht} aria-hidden />
            <button className="knopf" onClick={() => gehe(`/lernen?modul=${modul}&thema=${encodeURIComponent(t.thema)}`)}>
              Karten
            </button>
          </li>
        ))}
      </ul>
      <div className="knoepfe">
        <button className="knopf farbig" onClick={beenden}>
          Fertig
        </button>
      </div>
    </main>
  )
}
