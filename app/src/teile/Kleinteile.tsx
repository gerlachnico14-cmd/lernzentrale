import { useEffect, useRef, type ReactNode } from 'react'
import { useLager } from '../daten/lager'
import type { Klausur, ModulId, Quelle } from '../daten/typen'
import { gehe, oeffnePdf } from '../ort'

/** Setzt die Farbe des Moduls für alles darin. */
export function modulFarbe(modul: ModulId | undefined) {
  return modul ? ({ '--farbe': `var(--f-${modul})`, '--farbe-zart': `var(--fz-${modul})` } as React.CSSProperties) : undefined
}

/** Quellen eines Eintrags. Ein Tipp öffnet genau diese Seite. */
export function Quellen({ eintrag }: { eintrag: { quellen: Quelle[]; herkunft?: string; loesungVon?: string } }) {
  const { inhalte } = useLager()
  return (
    <div className="quellen">
      {eintrag.quellen.map((q, i) => {
        const name = inhalte.dateien.get(q.datei)?.name ?? q.datei
        const seite = `S. ${q.seite}${q.folie && q.folie !== String(q.seite) ? ` (Folie ${q.folie})` : ''}`
        // Weitere Seiten derselben Datei brauchen den Namen nicht noch einmal.
        const gleicheDatei = eintrag.quellen[i - 1]?.datei === q.datei
        return (
          <button key={`${q.datei}-${q.seite}`} className="quelle" aria-label={`${name}, ${seite}`} onClick={() => oeffnePdf(q.datei, q.seite)}>
            {gleicheDatei ? seite : `${name}, ${seite}`}
          </button>
        )
      })}
      {eintrag.herkunft === 'ergaenzung' && <span className="marke ergaenzung">Ergänzung, nicht aus den Unterlagen</span>}
      {eintrag.loesungVon === 'claude' && <span className="marke">Lösung von Claude erstellt</span>}
      {eintrag.loesungVon === 'offiziell' && <span className="marke">Offizielle Lösung</span>}
    </div>
  )
}

export function AbgleichAnzeige() {
  const { abgleich: a, zugang } = useLager()
  let text: string
  let art = 'gut'
  if (!zugang) {
    text = 'Kein Abgleich eingerichtet'
    art = 'achtung'
  } else if (a.laeuft) {
    text = 'Gleicht ab …'
  } else if (a.fehler?.art === 'netz') {
    text = 'Offline'
    art = 'achtung'
  } else if (a.fehler) {
    text = a.fehler.art === 'schluessel' ? 'Schlüssel abgelaufen' : 'Abgleich gestört'
    art = 'schlecht'
  } else {
    text = a.letzter ? `Abgeglichen ${vorZeit(a.letzter)}` : 'Noch nicht abgeglichen'
  }
  return (
    <button className={`abgleich ${art}`} onClick={() => gehe('/einstellungen')}>
      <span className="punkt" aria-hidden />
      <span>
        {text}
        {a.offen > 0 && <small>{a.offen === 1 ? '1 Eingabe steht aus' : `${a.offen} Eingaben stehen aus`}</small>}
      </span>
    </button>
  )
}

export function vorZeit(iso: string): string {
  const min = Math.floor((Date.now() - Date.parse(iso)) / 60_000)
  if (min < 1) return 'gerade eben'
  if (min < 60) return `vor ${min} Min.`
  if (min < 24 * 60) return `vor ${Math.floor(min / 60)} Std.`
  return `am ${new Date(iso).toLocaleDateString('de-DE')}`
}

/** Kalendertage bis zum Termin. */
export function tageBis(k: Klausur, jetzt = new Date()): number {
  const d = new Date(k.beginn)
  const tag = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())
  return Math.round((tag(d) - tag(jetzt)) / 86_400_000)
}

export function terminText(k: Klausur): string {
  const d = new Date(k.beginn)
  const zeit = (iso: string) => new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  const tag = d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })
  return `${tag}, ${zeit(k.beginn)}${k.ende ? `–${zeit(k.ende)}` : ''} Uhr${k.raum ? ` · ${k.raum}` : ''}`
}

/** Tastenkürzel, solange kein Eingabefeld aktiv ist und keine PDF darüberliegt. */
export function useTasten(tasten: Record<string, () => void>, aktiv = true): void {
  const aktuell = useRef(tasten)
  aktuell.current = tasten
  useEffect(() => {
    if (!aktiv) return
    const beiTaste = (e: KeyboardEvent) => {
      const ziel = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || ziel.closest('input, textarea, select, dialog')) return
      // Mit Tab angesteuerte Knöpfe behalten Enter und Leertaste. Nach einem Klick gibt main.tsx den Fokus frei.
      if ((e.key === 'Enter' || e.key === ' ') && ziel.closest('button, a')) return
      const tue = aktuell.current[e.key]
      if (!tue) return
      e.preventDefault()
      tue()
    }
    addEventListener('keydown', beiTaste)
    return () => removeEventListener('keydown', beiTaste)
  }, [aktiv])
}

/** Rückfrage vor einem Schritt, der sich nicht zurücknehmen lässt. */
export function Rueckfrage(p: { titel: string; ja: string; nein: string; tue: () => void; abbruch: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])
  return (
    <dialog ref={dialog} className="rueckfrage" onClose={p.abbruch}>
      <h2>{p.titel}</h2>
      {p.children}
      <div className="knoepfe">
        <button className="knopf haupt" onClick={p.tue}>
          {p.ja}
        </button>
        <button className="knopf" onClick={p.abbruch}>
          {p.nein}
        </button>
      </div>
    </dialog>
  )
}

/** Legt eine Datei bei den Downloads ab. */
export function legeAb(name: string, inhalt: string, typ: string): void {
  const url = URL.createObjectURL(new Blob([inhalt], { type: typ }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Zahl, die als Einstellung auf allen Geräten gilt. Gespeichert wird beim Verlassen des Feldes. */
export function Zahlfeld({ titel, name, vorgabe, von, bis }: { titel: string; name: string; vorgabe: number; von: number; bis: number }) {
  const l = useLager()
  const aktuell = l.einstellung(name, vorgabe)
  return (
    <label className="feld schmal">
      <span>{titel}</span>
      <input
        key={aktuell}
        type="number"
        inputMode="numeric"
        min={von}
        max={bis}
        defaultValue={aktuell}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={(e) => {
          const wert = Math.round(Number(e.target.value))
          if (e.target.value === '' || wert < von || wert > bis) e.target.value = String(aktuell)
          else if (wert !== aktuell) void l.melde({ art: 'einstellung', name, wert })
        }}
      />
    </label>
  )
}

/** Einstellung mit wenigen festen Werten als Knopfreihe */
export function Auswahl<T extends string | number | boolean>({ titel, name, aktuell, werte }: { titel: string; name: string; aktuell: T; werte: [T, string][] }) {
  const l = useLager()
  return (
    <fieldset className="auswahl">
      <legend>{titel}</legend>
      {werte.map(([wert, text]) => (
        <button key={String(wert)} type="button" aria-pressed={aktuell === wert} onClick={() => aktuell !== wert && void l.melde({ art: 'einstellung', name, wert })}>
          {text}
        </button>
      ))}
    </fieldset>
  )
}

/** Eine ganze Zeile zum Antippen, zum Beispiel ein Thema. Ohne Ziel ist sie nur Text. */
export function Zeile({ titel, text, fertig, dran, ziel, children }: { titel: string; text: string; fertig?: boolean; dran?: boolean; ziel?: string; children?: ReactNode }) {
  return (
    <li>
      <button className={`zeile${fertig ? ' fertig' : ''}${dran ? ' dran' : ''}`} disabled={!ziel} onClick={() => ziel && gehe(ziel)}>
        <span className="titel">
          <strong>{titel}</strong>
          <small>{text}</small>
        </span>
        {fertig && <span className="erledigt">Erledigt</span>}
        {ziel && (
          <span className="pfeil" aria-hidden>
            ›
          </span>
        )}
      </button>
      {children}
    </li>
  )
}

export function Leer({ titel, children }: { titel: string; children?: ReactNode }) {
  return (
    <div className="leer">
      <h2>{titel}</h2>
      {children}
    </div>
  )
}
