import { useState } from 'react'
import { lager, useLager } from '../daten/lager'
import { LERNZEIT } from '../daten/lernplan'
import { themaSchluessel, type Statistik as Werte, type ThemaStand } from '../daten/statistik'
import { MODULE, type ModulId } from '../daten/typen'
import { gehe } from '../ort'
import { modulFarbe } from '../teile/Kleinteile'

const prozent = (n: number) => `${Math.round(n * 100)} %`
const WICHTIG = { 1: 'selten gefragt', 2: 'wichtig', 3: 'sehr wichtig' }

export function dauerText(minuten: number): string {
  const h = Math.floor(minuten / 60)
  const m = minuten % 60
  if (h === 0) return `${m} Min.`
  return m === 0 ? `${h} Std.` : `${h} Std. ${m} Min.`
}

export function Statistik() {
  useLager()
  const s = lager.statistik()
  const woche = s.tage.slice(-7).reduce((n, t) => n + t.minuten, 0)
  return (
    <div className="plan statistik">
      <header>
        <h1>Statistik</h1>
      </header>

      <section>
        <h2>Lernzeit</h2>
        <dl className="eckdaten">
          <div>
            <dt>Heute</dt>
            <dd>{dauerText(s.tage.at(-1)!.minuten)}</dd>
          </div>
          <div>
            <dt>Letzte 7 Tage</dt>
            <dd>{dauerText(woche)}</dd>
          </div>
        </dl>
        <Lernzeit tage={s.tage} />
      </section>

      <section>
        <h2>Schwachstellen</h2>
        {s.schwach.length > 0 ? (
          <>
            <p className="gedaempft">
              Themen, bei denen weniger als 70 % deiner letzten Antworten stimmten, wichtige zuerst. Der Lernplan übt sie bevorzugt.
            </p>
            <ul className="themen">
              {s.schwach.map((t) => (
                <Schwachstelle key={themaSchluessel(t)} t={t} />
              ))}
            </ul>
          </>
        ) : (
          <p className="gedaempft">Bisher keine. Ein Thema erscheint hier, wenn von mindestens vier Antworten weniger als 70 % stimmten.</p>
        )}
      </section>

      <section>
        <h2>Stand je Modul</h2>
        <ul className="modulstand">
          {MODULE.map((m) => (
            <Modulstand key={m.id} id={m.id} name={m.name} themen={s.themen.filter((t) => t.modul === m.id)} />
          ))}
        </ul>
        <p className="gedaempft">
          Treffer sind der Anteil richtiger Antworten aus höchstens den letzten 20 je Thema. Mit Tipps gelöste Aufgaben und mit „Schwer“ bewertete
          Karten zählen halb. Karten zählen ab der ersten Wiederholung an einem späteren Tag.
        </p>
      </section>
    </div>
  )
}

/** Säulen der letzten zwei Wochen. Antippen, Überfahren oder Ansteuern zeigt den genauen Wert darüber. */
function Lernzeit({ tage }: { tage: Werte['tage'] }) {
  const l = useLager()
  const ziel = l.einstellung('lernzeit', LERNZEIT)
  const [gewaehlt, setGewaehlt] = useState(tage.length - 1)
  const t = tage[gewaehlt]
  const hoch = Math.max(ziel, ...tage.map((x) => x.minuten))
  // Achse endet auf einer runden Zahl und hat höchstens fünf Linien.
  const schritt = [15, 30, 60, 120, 240, 480].find((n) => hoch / n <= 4) ?? 480
  const oben = Math.ceil((hoch * 1.05) / schritt) * schritt
  const linien = Array.from({ length: oben / schritt + 1 }, (_, i) => i * schritt)
  return (
    <figure className="saeulen">
      <figcaption>
        <strong>{t.datum.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}:</strong> {dauerText(t.minuten)},{' '}
        {t.antworten === 1 ? '1 Antwort' : `${t.antworten} Antworten`}
      </figcaption>
      <div className="flaeche">
        {linien.map((n) => (
          <span key={n} className="linie" style={{ bottom: `${(n / oben) * 100}%` }} aria-hidden>
            {n}
          </span>
        ))}
        <span className="linie ziel" style={{ bottom: `${(ziel / oben) * 100}%` }} aria-hidden>
          <span>Ziel {ziel} Min.</span>
        </span>
        <ol>
          {tage.map((x, i) => (
            <li key={x.datum.getTime()}>
              <button
                aria-label={`${x.datum.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}: ${dauerText(x.minuten)}`}
                aria-pressed={i === gewaehlt}
                onClick={() => setGewaehlt(i)}
                onFocus={() => setGewaehlt(i)}
                onPointerEnter={() => setGewaehlt(i)}
              >
                <span className="saeule" style={{ height: `${(x.minuten / oben) * 100}%` }} />
              </button>
              <small aria-hidden>
                {x.datum.toLocaleDateString('de-DE', { weekday: 'short' })}
                <br />
                {x.datum.getDate()}.
              </small>
            </li>
          ))}
        </ol>
      </div>
      <details>
        <summary>Als Tabelle</summary>
        <table>
          <thead>
            <tr>
              <th>Tag</th>
              <th>Lernzeit</th>
              <th>Antworten</th>
            </tr>
          </thead>
          <tbody>
            {[...tage].reverse().map((x) => (
              <tr key={x.datum.getTime()}>
                <td>{x.datum.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })}</td>
                <td>{dauerText(x.minuten)}</td>
                <td>{x.antworten}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="gedaempft">Gemessen aus Lerntimer, Probeklausuren und den Abständen zwischen deinen Antworten. Lesen ohne Timer zählt nur zum Teil.</p>
      </details>
    </figure>
  )
}

function Schwachstelle({ t }: { t: ThemaStand }) {
  const { inhalte, stand } = useLager()
  const ziel = `modul=${t.modul}&thema=${encodeURIComponent(t.thema)}`
  const hat = (typen: string[]) =>
    inhalte.eintraege.some((e) => typen.includes(e.typ) && e.thema === t.thema && e.id.startsWith(`${t.modul}-`) && stand.statusVon(e.id) === 'angenommen')
  return (
    <li style={modulFarbe(t.modul)}>
      <span className="titel">
        <strong>{inhalte.themaTitel(t.modul, t.thema)}</strong>
        <small>
          {MODULE.find((m) => m.id === t.modul)!.name} · {prozent(t.quote!)} von {t.antworten} Antworten richtig · {WICHTIG[t.gewicht]}
        </small>
      </span>
      {hat(['skript']) && (
        <button className="knopf" onClick={() => gehe(`/skript?${ziel}`)}>
          Skript
        </button>
      )}
      {hat(['mc', 'offen']) && (
        <button className="knopf farbig" onClick={() => gehe(`/quiz?${ziel}`)}>
          Quiz
        </button>
      )}
    </li>
  )
}

function Modulstand({ id, name, themen }: { id: ModulId; name: string; themen: ThemaStand[] }) {
  const { inhalte } = useLager()
  const karten = themen.reduce((n, t) => n + t.karten, 0)
  const gelernt = themen.reduce((n, t) => n + t.gelernt, 0)
  const mitQuote = themen.filter((t) => t.quote !== undefined)
  const antworten = mitQuote.reduce((n, t) => n + t.antworten, 0)
  if (themen.length === 0) return null
  return (
    <li style={modulFarbe(id)}>
      <details>
        <summary>
          <strong>{name}</strong>
          <small>
            {gelernt} von {karten} Karten gelernt
            {antworten > 0 && ` · ${prozent(mitQuote.reduce((n, t) => n + t.quote! * t.antworten, 0) / antworten)} Treffer`}
          </small>
          <span className="balken" aria-hidden>
            <span style={{ width: `${karten > 0 ? (gelernt / karten) * 100 : 0}%` }} />
          </span>
        </summary>
        <table>
          <thead>
            <tr>
              <th>Thema</th>
              <th>Karten gelernt</th>
              <th>Treffer</th>
            </tr>
          </thead>
          <tbody>
            {themen.map((t) => (
              <tr key={t.thema}>
                <td>
                  <button onClick={() => gehe(`/quiz?modul=${id}&thema=${encodeURIComponent(t.thema)}`)}>{inhalte.themaTitel(id, t.thema)}</button>
                </td>
                <td>
                  {t.gelernt} von {t.karten}
                </td>
                <td className={t.schwach ? 'schwach' : undefined}>{t.quote === undefined ? '–' : prozent(t.quote)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </li>
  )
}
