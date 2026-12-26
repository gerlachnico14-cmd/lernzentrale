import { useSyncExternalStore } from 'react'

// Adressen stehen hinter dem #, weil GitHub Pages nur eine einzige Seite ausliefert.
// Eine geöffnete PDF ist ein Zusatz zur aktuellen Adresse (?pdf=datei&seite=3). So bleibt die
// Lernkarte darunter stehen, und die Zurück-Taste des Tablets schließt nur die PDF.

const GEAENDERT = 'ort-geaendert'

function abonniere(f: () => void) {
  addEventListener('popstate', f)
  addEventListener('hashchange', f)
  addEventListener(GEAENDERT, f)
  return () => {
    removeEventListener('popstate', f)
    removeEventListener('hashchange', f)
    removeEventListener(GEAENDERT, f)
  }
}

export interface Ort {
  pfad: string[]
  suche: URLSearchParams
}

export function lies(hash: string): Ort {
  const [pfad, suche] = hash.replace(/^#\/?/, '').split('?')
  return { pfad: pfad.split('/').filter(Boolean).map(decodeURIComponent), suche: new URLSearchParams(suche) }
}

export function useOrt(): Ort {
  return lies(useSyncExternalStore(abonniere, () => location.hash))
}

export function gehe(ziel: string, ersetze = false): void {
  const pfad = () => lies(location.hash).pfad.join('/')
  const vorher = pfad()
  history[ersetze ? 'replaceState' : 'pushState']({ intern: true }, '', `#${ziel}`)
  dispatchEvent(new Event(GEAENDERT))
  // Eine andere Seite beginnt oben. Eine PDF über der Seite lässt sie stehen, „Zurück“ stellt der Browser selbst wieder her.
  if (pfad() !== vorher) scrollTo(0, 0)
}

/** Zurück in der App, sonst zur angegebenen Seite. */
export function zurueck(sonst: string): void {
  if (history.state?.intern) history.back()
  else gehe(sonst, true)
}

function ohnePdf(): { basis: string; suche: URLSearchParams } {
  const { pfad, suche } = lies(location.hash)
  suche.delete('pdf')
  suche.delete('seite')
  return { basis: '/' + pfad.map(encodeURIComponent).join('/'), suche }
}

export function oeffnePdf(datei: string, seite?: number): void {
  const { basis, suche } = ohnePdf()
  suche.set('pdf', datei)
  if (seite) suche.set('seite', String(seite))
  gehe(`${basis}?${suche}`)
}

export function schliessePdf(): void {
  const { basis, suche } = ohnePdf()
  zurueck(suche.size > 0 ? `${basis}?${suche}` : basis)
}
