import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { useCallback, useEffect, useRef, useState } from 'react'
import { lager, useLager } from '../daten/lager'
import { suchform } from '../daten/suche'
import { schliessePdf } from '../ort'
import { PdfSuche } from '../teile/PdfSuche'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const HILFSDATEIEN = `${import.meta.env.BASE_URL}pdfjs/`
const MAX_PIXEL = 16_000_000

export default function PdfAnsicht({ dateiId, sprung }: { dateiId: string; sprung?: number }) {
  const { inhalte, stand } = useLager()
  const datei = inhalte.dateien.get(dateiId)
  const [pdf, setPdf] = useState<pdfjs.PDFDocumentProxy>()
  const [fehler, setFehler] = useState<string>()
  const [seite, setSeite] = useState(() => sprung ?? stand.seiten.get(dateiId) ?? 1)
  const [zoom, setZoom] = useState(1)
  const [gezeichnet, setGezeichnet] = useState(false)
  const rahmen = useRef<HTMLDivElement>(null)
  const leinwand = useRef<HTMLCanvasElement>(null)
  const [platz, setPlatz] = useState({ b: 0, h: 0 })
  const [suche, setSuche] = useState(false)
  /** Erst nach dem ersten Öffnen der Suche wird der Text aller Seiten gelesen. */
  const [gesucht, setGesucht] = useState(false)
  const [wort, setWort] = useState('')
  // Ein Sprung zur Quelle merkt sich die Seite erst, wenn von dort weitergeblättert wird.
  const geblaettert = useRef(false)

  useEffect(() => {
    let aktiv = true
    let aufgabe: pdfjs.PDFDocumentLoadingTask | undefined
    setPdf(undefined)
    setFehler(undefined)
    lager
      .ladePdf(dateiId)
      .then((daten) => {
        if (!aktiv) return
        aufgabe = pdfjs.getDocument({
          data: new Uint8Array(daten.slice(0)),
          cMapUrl: `${HILFSDATEIEN}cmaps/`,
          standardFontDataUrl: `${HILFSDATEIEN}standard_fonts/`,
          wasmUrl: `${HILFSDATEIEN}wasm/`,
          iccUrl: `${HILFSDATEIEN}iccs/`,
        })
        return aufgabe.promise.then((d) => aktiv && setPdf(d))
      })
      .catch((f: unknown) => aktiv && setFehler(f instanceof Error ? f.message : 'Die Datei lässt sich nicht öffnen.'))
    return () => {
      aktiv = false
      void aufgabe?.destroy()
    }
  }, [dateiId])

  useEffect(() => {
    const element = rahmen.current!
    const beobachter = new ResizeObserver(() => setPlatz({ b: element.clientWidth, h: element.clientHeight }))
    beobachter.observe(element)
    return () => beobachter.disconnect()
  }, [])

  const markiert = suchform(wort)
  const anzahl = pdf?.numPages ?? datei?.seiten ?? 1
  const nummer = Math.min(Math.max(1, seite), anzahl)

  useEffect(() => {
    if (!pdf || !leinwand.current || platz.b === 0) return
    let aktiv = true
    let aufgabe: pdfjs.RenderTask | undefined
    void (async () => {
      const blatt = await pdf.getPage(nummer)
      if (!aktiv || !leinwand.current) return
      const roh = blatt.getViewport({ scale: 1 })
      const passend = Math.min((platz.b - 16) / roh.width, (platz.h - 16) / roh.height)
      const breite = roh.width * passend * zoom
      const hoehe = roh.height * passend * zoom
      const dichte = Math.min(devicePixelRatio || 1, Math.sqrt(MAX_PIXEL / (breite * hoehe)))
      // Erst unsichtbar zeichnen, dann austauschen, damit beim Blättern nichts flackert.
      const neu = document.createElement('canvas')
      neu.width = Math.floor(breite * dichte)
      neu.height = Math.floor(hoehe * dichte)
      aufgabe = blatt.render({ canvas: neu, viewport: blatt.getViewport({ scale: passend * zoom * dichte }) })
      try {
        await aufgabe.promise
      } catch (f) {
        if (aktiv && !(f instanceof pdfjs.RenderingCancelledException)) setFehler('Diese Seite lässt sich nicht darstellen.')
        return
      }
      const ziel = leinwand.current
      if (!aktiv || !ziel) return
      ziel.width = neu.width
      ziel.height = neu.height
      ziel.style.width = `${breite}px`
      ziel.style.height = `${hoehe}px`
      ziel.style.transform = ''
      const stift = ziel.getContext('2d')!
      stift.drawImage(neu, 0, 0)
      setGezeichnet(true)
      if (markiert.length < 2) return
      // Fundstellen anmalen. Die Lage im Textstück ist mit einer ähnlichen Schrift geschätzt.
      const sicht = blatt.getViewport({ scale: passend * zoom * dichte })
      const { items } = await blatt.getTextContent()
      if (!aktiv) return
      stift.globalCompositeOperation = 'multiply'
      stift.fillStyle = '#ffe066'
      stift.font = '40px Arial, sans-serif'
      for (const i of items) {
        if (!('str' in i) || i.str === '') continue
        const text = i.str.normalize('NFKC')
        const klein = text.toLowerCase()
        const breiteBis = (n: number) => stift.measureText(text.slice(0, n)).width / stift.measureText(text).width
        for (let p = klein.indexOf(markiert); p >= 0; p = klein.indexOf(markiert, p + markiert.length)) {
          const [a, b, , , x, y] = i.transform as number[]
          const laenge = Math.hypot(a, b) || 1
          const bei = (anteil: number, hoehe: number) =>
            sicht.convertToViewportPoint(x + (a / laenge) * i.width * anteil - (b / laenge) * hoehe, y + (b / laenge) * i.width * anteil + (a / laenge) * hoehe)
          const [x1, y1] = bei(breiteBis(p), -0.25 * i.height)
          const [x2, y2] = bei(breiteBis(p + markiert.length), i.height)
          stift.fillRect(Math.min(x1, x2) - 2, Math.min(y1, y2), Math.abs(x2 - x1) + 4, Math.abs(y2 - y1))
        }
      }
      stift.globalCompositeOperation = 'source-over'
    })()
    return () => {
      aktiv = false
      aufgabe?.cancel()
    }
  }, [pdf, nummer, zoom, platz, markiert])

  // Gelesene Seite merken, aber nicht bei jedem schnellen Blättern.
  const merke = useCallback(() => {
    if ((sprung && !geblaettert.current) || !pdf || lager.stand.seiten.get(dateiId) === nummer) return
    void lager.melde({ art: 'seite', datei: dateiId, seite: nummer })
  }, [dateiId, nummer, pdf, sprung])
  const merkeZuletzt = useRef(merke)
  merkeZuletzt.current = merke
  useEffect(() => {
    const warten = setTimeout(merke, 4000)
    return () => clearTimeout(warten)
  }, [merke])
  useEffect(() => () => merkeZuletzt.current(), [])

  const blaettere = useCallback(
    (zu: number) => {
      if (zu < 1 || zu > anzahl) return
      geblaettert.current = true
      setSeite(zu)
      rahmen.current?.scrollTo(0, 0)
    },
    [anzahl],
  )

  function oeffneSuche() {
    setGesucht(true)
    setSuche(true)
  }

  useEffect(() => {
    const beiTaste = (e: KeyboardEvent) => {
      const ziel = e.target as HTMLElement
      if (e.key === 'f' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        oeffneSuche()
        return
      }
      if (ziel.closest('input') || (e.key === ' ' && ziel.closest('button'))) return
      if (e.key === 'Escape') schliessePdf()
      else if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') blaettere(nummer + 1)
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') blaettere(nummer - 1)
      else if (e.key === '+') setZoom((z) => Math.min(5, z * 1.25))
      else if (e.key === '-') setZoom((z) => Math.max(1, z / 1.25))
      else return
      e.preventDefault()
    }
    addEventListener('keydown', beiTaste)
    return () => removeEventListener('keydown', beiTaste)
  }, [blaettere, nummer])

  useGesten(rahmen, leinwand, zoom, setZoom, (richtung) => blaettere(nummer + richtung))

  return (
    <div className="pdf" role="dialog" aria-label={datei?.name ?? 'PDF'}>
      <header>
        <button className="knopf still" onClick={schliessePdf}>
          Schließen
        </button>
        <strong className="name">{datei?.name ?? dateiId}</strong>
        <div className="werkzeuge">
          <button className="knopf still suchen" disabled={!pdf} aria-expanded={suche} onClick={() => (suche ? setSuche(false) : oeffneSuche())}>
            Suchen
          </button>
          <button className="knopf still" aria-label="Kleiner" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z / 1.25))}>
            −
          </button>
          <button className="knopf still" aria-label="Größer" disabled={zoom >= 5} onClick={() => setZoom((z) => Math.min(5, z * 1.25))}>
            +
          </button>
        </div>
      </header>
      <div className="blatt" ref={rahmen}>
        {fehler ? (
          <p className="hinweis schlecht">{fehler}</p>
        ) : (
          <>
            {!gezeichnet && <p className="gedaempft laden">Lädt …</p>}
            <canvas ref={leinwand} hidden={!gezeichnet} />
          </>
        )}
      </div>
      {gesucht && pdf && (
        <PdfSuche
          pdf={pdf}
          wort={wort}
          setzeWort={setWort}
          offen={suche}
          schliesse={() => setSuche(false)}
          springe={(zu) => {
            blaettere(zu)
            setSuche(false)
          }}
        />
      )}
      <footer>
        <button className="knopf" disabled={nummer <= 1} onClick={() => blaettere(nummer - 1)}>
          Zurück
        </button>
        <label>
          Seite
          <input
            key={nummer}
            type="number"
            inputMode="numeric"
            min={1}
            max={anzahl}
            defaultValue={nummer}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            onBlur={(e) => {
              const zu = Math.round(Number(e.currentTarget.value))
              if (zu !== nummer && zu >= 1 && zu <= anzahl) blaettere(zu)
              else e.currentTarget.value = String(nummer)
            }}
          />
          von {anzahl}
        </label>
        <button className="knopf" disabled={nummer >= anzahl} onClick={() => blaettere(nummer + 1)}>
          Weiter
        </button>
      </footer>
    </div>
  )
}

/** Zwei Finger vergrößern, ein Finger zur Seite blättert (nur ohne Vergrößerung). */
function useGesten(
  rahmen: React.RefObject<HTMLDivElement | null>,
  leinwand: React.RefObject<HTMLCanvasElement | null>,
  zoom: number,
  setZoom: (z: number) => void,
  wische: (richtung: 1 | -1) => void,
) {
  const aktuell = useRef({ zoom, setZoom, wische })
  aktuell.current = { zoom, setZoom, wische }
  useEffect(() => {
    const element = rahmen.current!
    let abstand = 0
    let faktor = 1
    let start: { x: number; y: number } | undefined
    const weite = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)

    const beginn = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        abstand = weite(e.touches)
        faktor = 1
        start = undefined
      } else if (e.touches.length === 1 && aktuell.current.zoom === 1) {
        start = { x: e.touches[0].clientX, y: e.touches[0].clientY }
      }
    }
    const bewegung = (e: TouchEvent) => {
      if (e.touches.length !== 2 || abstand === 0) return
      e.preventDefault()
      const z = aktuell.current.zoom
      faktor = Math.min(5 / z, Math.max(1 / z, weite(e.touches) / abstand))
      if (leinwand.current) leinwand.current.style.transform = `scale(${faktor})`
    }
    const ende = (e: TouchEvent) => {
      if (abstand > 0 && e.touches.length < 2) {
        abstand = 0
        if (Math.abs(faktor - 1) > 0.05) aktuell.current.setZoom(aktuell.current.zoom * faktor)
        else if (leinwand.current) leinwand.current.style.transform = ''
        return
      }
      if (start && e.changedTouches.length === 1) {
        const dx = e.changedTouches[0].clientX - start.x
        const dy = e.changedTouches[0].clientY - start.y
        if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) aktuell.current.wische(dx < 0 ? 1 : -1)
      }
      start = undefined
    }
    element.addEventListener('touchstart', beginn, { passive: true })
    element.addEventListener('touchmove', bewegung, { passive: false })
    element.addEventListener('touchend', ende)
    return () => {
      element.removeEventListener('touchstart', beginn)
      element.removeEventListener('touchmove', bewegung)
      element.removeEventListener('touchend', ende)
    }
  }, [rahmen, leinwand])
}
