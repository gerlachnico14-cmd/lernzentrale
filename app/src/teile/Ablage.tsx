import { useEffect, useRef, useState } from 'react'
import { kannAblegen, legeDateiAb, pruefeOrdner } from '../daten/ablage'
import { lager } from '../daten/lager'
import { MODULE, type ModulId } from '../daten/typen'

const NOTIZ = 'ablage'

/** Am PC neue Unterlagen in den passenden Ordner in „Lerninhalte“ kopieren. */
export function Ablage({ modul }: { modul: ModulId }) {
  const [ordner, setOrdner] = useState<FileSystemDirectoryHandle>()
  const [klausur, setKlausur] = useState(false)
  const [laeuft, setLaeuft] = useState(false)
  const [meldungen, setMeldungen] = useState<{ gut: boolean; text: string }[]>([])
  const wahl = useRef<HTMLInputElement>(null)
  const name = MODULE.find((m) => m.id === modul)!.name
  useEffect(() => void lager.notiz<FileSystemDirectoryHandle>(NOTIZ).then(setOrdner), [])
  if (!kannAblegen()) return null

  const fehlertext = (f: unknown) => (f instanceof Error ? f.message : 'Das hat nicht geklappt.')

  async function waehleOrdner() {
    try {
      const o = await pruefeOrdner(await showDirectoryPicker({ id: 'lerninhalte', mode: 'readwrite' }), MODULE.map((m) => m.name))
      await lager.setzeNotiz(NOTIZ, o)
      setOrdner(o)
      setMeldungen([])
    } catch (f) {
      // Abbrechen im Auswahlfenster ist kein Fehler.
      if (!(f instanceof DOMException && f.name === 'AbortError')) setMeldungen([{ gut: false, text: fehlertext(f) }])
    }
  }

  async function lege(dateien: File[]) {
    if (!ordner || dateien.length === 0) return
    setLaeuft(true)
    const aus: typeof meldungen = []
    try {
      if ((await ordner.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('Ohne deine Erlaubnis kann die App nicht in den Ordner schreiben.')
      for (const d of dateien) {
        try {
          const { pfad, schonDa } = await legeDateiAb(ordner, name, klausur, d)
          aus.push({ gut: true, text: schonDa ? `Lag schon dort: ${pfad}` : `Abgelegt: ${pfad}` })
        } catch (f) {
          aus.push({ gut: false, text: `${d.name}: ${fehlertext(f)}` })
        }
      }
    } catch (f) {
      aus.push({ gut: false, text: fehlertext(f) })
    }
    setMeldungen(aus)
    setLaeuft(false)
    if (wahl.current) wahl.current.value = ''
  }

  return (
    <section className="ablage">
      <h2>Neue Unterlagen</h2>
      <p className="gedaempft">
        Die App kopiert Dateien in deinen Ordner „Lerninhalte“. Hier erscheinen sie erst, wenn Claude Code sie mit <code>/inhalte {modul}</code> verarbeitet
        hat.
      </p>
      {ordner ? (
        <>
          <fieldset className="auswahl">
            <legend>Ablegen in</legend>
            {[false, true].map((k) => (
              <button key={String(k)} type="button" aria-pressed={klausur === k} onClick={() => setKlausur(k)}>
                {k ? `${name}/Klausuren` : name}
              </button>
            ))}
          </fieldset>
          <div className="knoepfe">
            <button className="knopf" disabled={laeuft} onClick={() => wahl.current?.click()}>
              {laeuft ? 'Kopiert …' : 'Dateien wählen'}
            </button>
            <button className="knopf still" onClick={() => void waehleOrdner()}>
              Anderer Ordner
            </button>
            <input ref={wahl} type="file" multiple hidden onChange={(e) => void lege([...(e.target.files ?? [])])} />
          </div>
        </>
      ) : (
        <button className="knopf" onClick={() => void waehleOrdner()}>
          Ordner „Lerninhalte“ wählen
        </button>
      )}
      {meldungen.map((m) => (
        <p key={m.text} className={`hinweis ${m.gut ? 'gut' : 'schlecht'}`}>
          {m.text}
        </p>
      ))}
    </section>
  )
}
