import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useMemo, useRef, useState } from 'react'
import { finde, seitentext, type Textstueck } from '../daten/suche'

interface Props {
  pdf: PDFDocumentProxy
  wort: string
  setzeWort: (w: string) => void
  offen: boolean
  schliesse: () => void
  springe: (seite: number) => void
}

/** Suchfeld mit Fundstellen über der PDF. Der Text wird beim ersten Öffnen seitenweise gelesen. */
export function PdfSuche({ pdf, wort, setzeWort, offen, schliesse, springe }: Props) {
  const [seiten, setSeiten] = useState<string[]>([])
  const feld = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let aktiv = true
    void (async () => {
      const texte: string[] = []
      for (let n = 1; n <= pdf.numPages && aktiv; n++) {
        const inhalt = await (await pdf.getPage(n)).getTextContent().catch(() => undefined)
        texte.push(seitentext((inhalt?.items ?? []).filter((i): i is typeof i & Textstueck => 'str' in i)))
        if (aktiv && (n % 10 === 0 || n === pdf.numPages)) setSeiten([...texte])
      }
    })()
    return () => {
      aktiv = false
    }
  }, [pdf])
  useEffect(() => {
    if (offen) feld.current?.focus()
  }, [offen])

  const funde = useMemo(() => finde(seiten, wort), [seiten, wort])
  if (!offen) return null
  const fertig = seiten.length === pdf.numPages
  const ohneText = seiten.filter((s) => s === '').length
  return (
    <div
      className="pdfsuche"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        schliesse()
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (funde.length > 0) springe(funde[0].seite)
        }}
      >
        <input
          ref={feld}
          type="search"
          value={wort}
          placeholder="Im Text suchen"
          aria-label="Im Text suchen"
          enterKeyHint="search"
          onChange={(e) => setzeWort(e.target.value)}
        />
        <button type="button" className="knopf still" onClick={schliesse}>
          Zu
        </button>
      </form>
      <p className="gedaempft" role="status">
        {!fertig
          ? `Liest Seite ${seiten.length} von ${pdf.numPages} …`
          : ohneText === pdf.numPages
            ? 'Diese Datei besteht aus Bildern und enthält keinen durchsuchbaren Text.'
            : wort.trim().length < 2
              ? 'Mindestens zwei Zeichen eingeben.'
              : funde.length === 0
                ? 'Nichts gefunden.'
                : `Auf ${funde.length} von ${pdf.numPages} Seiten`}
        {fertig && ohneText > 0 && ohneText < pdf.numPages && ` ${ohneText === 1 ? '1 Seite ist ein Bild' : `${ohneText} Seiten sind Bilder`} ohne Text.`}
      </p>
      <ul>
        {funde.map((f) => (
          <li key={f.seite}>
            <button onClick={() => springe(f.seite)}>
              <strong>
                S. {f.seite}
                {f.anzahl > 1 && <small> {f.anzahl}×</small>}
              </strong>
              <span>
                {f.vor}
                <mark>{f.treffer}</mark>
                {f.nach}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
