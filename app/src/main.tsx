import { StrictMode, useEffect, useState } from 'react'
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
      // Auch bei lange geöffneter App stündlich nach einer neuen Version sehen.
      onRegisteredSW: (_url, r) => r && setInterval(() => void r.update().catch(() => {}), 3_600_000),
    })
  }, [])
  return <App update={update} />
}

// Nach Klick oder Tippen den Knopf loslassen, damit Leertaste und Enter danach wieder zum Lernen gehören.
addEventListener('click', (e) => {
  if (e.detail > 0 && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
})

const wurzel = createRoot(document.getElementById('app')!)
wurzel.render(
  <StrictMode>
    <Wurzel />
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
