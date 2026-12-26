import { useRef, useState } from 'react'
import { lager, NEU_PRO_TAG, useLager } from '../daten/lager'
import { LERNZEIT } from '../daten/lernplan'
import { TIMER_LERNEN, TIMER_PAUSE } from '../daten/timer'
import { MODULE, type Klausur, type ModulId } from '../daten/typen'
import { modulFarbe, vorZeit, Zahlfeld } from '../teile/Kleinteile'

export function Einstellungen() {
  return (
    <div className="einstellungen">
      <h1>Einstellungen</h1>
      <Abgleich />
      <Lernen />
      <Timer />
      <Termine />
      <Backup />
      <p className="gedaempft">Version {__VERSION__}</p>
    </div>
  )
}

function Abgleich() {
  const l = useLager()
  const { zugang, abgleich: a } = l
  const [aendern, setAendern] = useState(false)
  const [entfernen, setEntfernen] = useState(false)
  const offenesFormular = !zugang || aendern

  return (
    <section>
      <h2>Abgleich</h2>
      {zugang && (
        <>
          <p>
            Verbunden mit{' '}
            <strong>
              {zugang.besitzer}/{zugang.repo}
            </strong>
            . {a.letzter ? `Zuletzt abgeglichen ${vorZeit(a.letzter)}.` : 'Noch nie abgeglichen.'}{' '}
            {a.offen === 0 ? 'Nichts steht aus.' : `${a.offen} Eingaben warten auf das Hochladen.`}
          </p>
          {a.schluesselAblauf && <p className="gedaempft">Der Schlüssel läuft ab am {ablauf(a.schluesselAblauf)}.</p>}
        </>
      )}
      {a.fehler && (
        <p className={`hinweis ${a.fehler.art === 'netz' ? 'achtung' : 'schlecht'}`}>
          {a.fehler.text} Dein Lernstand bleibt auf diesem Gerät und wird später hochgeladen.
        </p>
      )}
      {a.fehlerhaft.length > 0 && (
        <p className="hinweis achtung">Nicht lesbar im Repository: {a.fehlerhaft.join(', ')}</p>
      )}
      {offenesFormular ? (
        <ZugangFormular fertig={() => setAendern(false)} />
      ) : (
        <div className="knoepfe">
          <button className="knopf haupt" disabled={a.laeuft} onClick={() => void l.gleicheAb(true)}>
            {a.laeuft ? 'Gleicht ab …' : 'Jetzt abgleichen'}
          </button>
          <button className="knopf" onClick={() => setAendern(true)}>
            Neuen Schlüssel eintragen
          </button>
          {entfernen ? (
            <button className="knopf schlecht" onClick={() => void l.setzeZugang(undefined).then(() => setEntfernen(false))}>
              Schlüssel wirklich entfernen
            </button>
          ) : (
            <button className="knopf still" onClick={() => setEntfernen(true)}>
              Schlüssel entfernen
            </button>
          )}
        </div>
      )}
      <label className="feld schmal">
        <span>Name dieses Geräts</span>
        <input
          defaultValue={l.geraet.name}
          onBlur={(e) => {
            const name = e.target.value.trim()
            if (name && name !== l.geraet.name) void l.nenneGeraet(name)
          }}
        />
      </label>
    </section>
  )
}

function ablauf(text: string): string {
  const d = new Date(text.replace(' UTC', 'Z').replace(' ', 'T'))
  return Number.isNaN(d.getTime()) ? text : d.toLocaleDateString('de-DE')
}

function ZugangFormular({ fertig }: { fertig: () => void }) {
  const { zugang } = useLager()
  const [repo, setRepo] = useState(zugang ? `${zugang.besitzer}/${zugang.repo}` : '')
  const [schluessel, setSchluessel] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const teile = /^\s*(?:https:\/\/github\.com\/)?([\w-]+)\/([\w.-]+?)(?:\.git)?\/?\s*$/.exec(repo)

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!teile || !schluessel.trim()) return
        setLaeuft(true)
        void lager
          .setzeZugang({ besitzer: teile[1], repo: teile[2], schluessel: schluessel.trim() })
          .finally(() => setLaeuft(false))
          .then(fertig)
      }}
    >
      <label className="feld">
        <span>Privates Repository</span>
        <input value={repo} placeholder="name/lernzentrale-inhalte" autoCapitalize="none" spellCheck={false} onChange={(e) => setRepo(e.target.value)} />
      </label>
      <label className="feld">
        <span>GitHub-Zugangsschlüssel</span>
        <input type="password" value={schluessel} autoComplete="off" onChange={(e) => setSchluessel(e.target.value)} />
        <small className="gedaempft">
          Fine-grained Token, nur für dieses Repository, Recht „Contents: Read and write“. Er bleibt auf diesem Gerät.
        </small>
      </label>
      <div className="knoepfe">
        <button className="knopf haupt" disabled={!teile || !schluessel.trim() || laeuft}>
          {laeuft ? 'Verbindet …' : 'Verbinden'}
        </button>
        {zugang && (
          <button type="button" className="knopf" onClick={fertig}>
            Abbrechen
          </button>
        )}
      </div>
    </form>
  )
}

function Lernen() {
  const l = useLager()
  const design = l.einstellung('design', 'system')
  return (
    <section>
      <h2>Lernen und Aussehen</h2>
      <Zahlfeld titel="Neue Karten pro Tag, höchstens" name="neuProTag" vorgabe={NEU_PRO_TAG} von={0} bis={500} />
      <Zahlfeld titel="Lernzeit pro Tag in Minuten" name="lernzeit" vorgabe={LERNZEIT} von={15} bis={900} />
      <Zahlfeld titel="Am Samstag und Sonntag" name="lernzeitWochenende" vorgabe={l.einstellung('lernzeit', LERNZEIT)} von={0} bis={900} />
      <fieldset className="auswahl">
        <legend>Design</legend>
        {[
          ['system', 'Wie das Gerät'],
          ['hell', 'Hell'],
          ['dunkel', 'Dunkel'],
        ].map(([wert, titel]) => (
          <button
            key={wert}
            type="button"
            aria-pressed={design === wert}
            onClick={() => design !== wert && void l.melde({ art: 'einstellung', name: 'design', wert })}
          >
            {titel}
          </button>
        ))}
      </fieldset>
    </section>
  )
}

function Timer() {
  const l = useLager()
  const ton = l.einstellung('timerTon', false)
  return (
    <section>
      <h2>Lerntimer</h2>
      <p className="gedaempft">
        Solange er läuft, bleibt der Bildschirm an. Liegt die App im Hintergrund, meldet sie das Ende erst beim Öffnen. Die Zeit zählt trotzdem.
      </p>
      <Zahlfeld titel="Lernen in Minuten" name="timerLernen" vorgabe={TIMER_LERNEN} von={1} bis={240} />
      <Zahlfeld titel="Pause in Minuten" name="timerPause" vorgabe={TIMER_PAUSE} von={1} bis={120} />
      <fieldset className="auswahl">
        <legend>Ton am Ende</legend>
        {[false, true].map((wert) => (
          <button key={String(wert)} type="button" aria-pressed={ton === wert} onClick={() => ton !== wert && void l.melde({ art: 'einstellung', name: 'timerTon', wert })}>
            {wert ? 'An' : 'Aus'}
          </button>
        ))}
      </fieldset>
    </section>
  )
}

function Termine() {
  return (
    <section>
      <h2>Klausurtermine</h2>
      <p className="gedaempft">Der Wiederholungsplan richtet sich nach diesen Terminen und wird bei Änderungen neu berechnet.</p>
      {MODULE.map((m) => (
        <Termin key={m.id} modul={m.id} name={m.name} />
      ))}
    </section>
  )
}

function Termin({ modul, name }: { modul: ModulId; name: string }) {
  const { stand } = useLager()
  const gespeichert = stand.klausuren[modul]
  const [entwurf, setEntwurf] = useState<Klausur>()
  const k = entwurf ?? gespeichert ?? { beginn: '' }
  const setze = (neu: Partial<Klausur>) => setEntwurf({ ...k, ...neu })
  const tag = k.beginn.slice(0, 10)
  const ende = k.ende?.slice(11, 16) ?? ''

  async function speichere() {
    if (!entwurf) return
    const klausur = entwurf.beginn.length >= 16 ? entwurf : null
    await lager.melde({ art: 'termin', modul, klausur })
    setEntwurf(undefined)
  }

  return (
    <div className="termin" style={modulFarbe(modul)}>
      <strong>{name}</strong>
      <input
        type="datetime-local"
        aria-label={`Beginn ${name}`}
        value={k.beginn}
        onChange={(e) => {
          const beginn = e.target.value.slice(0, 16)
          setze({ beginn, ende: ende && beginn ? `${beginn.slice(0, 10)}T${ende}` : undefined })
        }}
      />
      <input
        type="time"
        aria-label={`Ende ${name}`}
        value={ende}
        disabled={!tag}
        onChange={(e) => setze({ ende: e.target.value ? `${tag}T${e.target.value}` : undefined })}
      />
      <input aria-label={`Raum ${name}`} placeholder="Raum" value={k.raum ?? ''} onChange={(e) => setze({ raum: e.target.value })} />
      <input
        className="breit"
        aria-label={`Hinweis ${name}`}
        placeholder="Hilfsmittel, Hinweise"
        value={k.hinweis ?? ''}
        onChange={(e) => setze({ hinweis: e.target.value })}
      />
      {entwurf && (
        <button className="knopf haupt" onClick={() => void speichere()}>
          Speichern
        </button>
      )}
    </div>
  )
}

function Backup() {
  const wahl = useRef<HTMLInputElement>(null)
  const [meldung, setMeldung] = useState<{ gut: boolean; text: string }>()

  async function exportiere() {
    const url = URL.createObjectURL(new Blob([await lager.exportiere()], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `lernzentrale-${new Date().toLocaleDateString('sv-SE')}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    setMeldung({ gut: true, text: 'Backup erstellt. Es liegt bei deinen Downloads.' })
  }

  async function importiere(datei: File | undefined) {
    if (!datei) return
    try {
      const n = await lager.importiere(await datei.text())
      setMeldung({ gut: true, text: n === 0 ? 'Alles aus dem Backup war schon da.' : `${n} Eingaben aus dem Backup ergänzt.` })
    } catch (f) {
      setMeldung({ gut: false, text: f instanceof Error ? f.message : 'Das Backup ließ sich nicht lesen.' })
    }
    if (wahl.current) wahl.current.value = ''
  }

  return (
    <section>
      <h2>Backup</h2>
      <p className="gedaempft">
        Enthält deinen ganzen Lernstand, aber nie den Zugangsschlüssel. Beim Importieren wird nur ergänzt, nichts überschrieben.
      </p>
      <div className="knoepfe">
        <button className="knopf" onClick={() => void exportiere()}>
          Exportieren
        </button>
        <button className="knopf" onClick={() => wahl.current?.click()}>
          Importieren
        </button>
        <input ref={wahl} type="file" accept="application/json,.json" hidden onChange={(e) => void importiere(e.target.files?.[0])} />
      </div>
      {meldung && <p className={`hinweis ${meldung.gut ? 'gut' : 'schlecht'}`}>{meldung.text}</p>}
    </section>
  )
}
