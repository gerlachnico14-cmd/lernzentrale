import { Component, StrictMode, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import { lager } from './daten/lager'
import './stil.css'

function Wurzel() {
  const [update, setUpdate] = useState<() => void>()
  useEffect(() => {
    const aktualisiere = registerSW({
      onNeedRefresh: () => setUpdate(() => () => void aktualisiere(true)),
      // Auch bei lange geöffneter App nach einer neuen Version sehen: stündlich und wenn sie wieder in den Vordergrund kommt.
      onRegisteredSW: (_url, r) => {
        if (!r) return
        const sieheNach = () => void r.update().catch(() => {})
        setInterval(sieheNach, 3_600_000)
        document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sieheNach())
      },
    })
  }, [])
  return <App update={update} />
}

/** Fängt Programmfehler ab. Ohne das bliebe nur eine weiße Seite. */
class Auffang extends Component<{ children: ReactNode }, { fehler?: Error }> {
  state: { fehler?: Error } = {}
  static getDerivedStateFromError = (fehler: Error) => ({ fehler })

  render() {
    if (!this.state.fehler) return this.props.children
    return (
      <div className="leer">
        <h1>Hier ist etwas schiefgelaufen</h1>
        <p>Dein Lernstand ist auf dem Gerät gespeichert. Diese Ansicht lässt sich gerade nicht zeigen.</p>
        <button
          className="knopf haupt"
          onClick={() => {
            location.hash = ''
            location.reload()
          }}
        >
          Zur Startseite
        </button>
        <p className="gedaempft">Technische Meldung: {this.state.fehler.message}</p>
      </div>
    )
  }
}

// Nach Klick oder Tippen den Knopf loslassen, damit Leertaste und Enter danach wieder zum Lernen gehören.
addEventListener('click', (e) => {
  if (e.detail > 0 && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
})

const wurzel = createRoot(document.getElementById('app')!)
wurzel.render(
  <StrictMode>
    <Auffang>
      <Wurzel />
    </Auffang>
  </StrictMode>,
)

lager.starte().catch((f: unknown) => {
  console.error(f)
  wurzel.render(
    <p className="hinweis schlecht oben">
      Der Speicher dieses Browsers lässt sich nicht öffnen. Die App funktioniert nicht im privaten Fenster.
    </p>,
  )
})
