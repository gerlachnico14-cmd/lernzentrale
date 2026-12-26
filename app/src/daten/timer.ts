/** Laufender Lerntimer. Er liegt nur auf diesem Gerät, damit er einen Neustart übersteht. */
export interface Timerlauf {
  phase: 'lernen' | 'pause'
  beginn: string
  minuten: number
  /** Abgelaufen und schon festgehalten, wartet nur noch auf eine Entscheidung */
  um?: boolean
}

export const TIMER_LERNEN = 25
export const TIMER_PAUSE = 5

export const endeVon = (t: Timerlauf): number => Date.parse(t.beginn) + t.minuten * 60_000

/** Was bei einem Ende zu diesem Zeitpunkt als Lernzeit zählt: ganze Minuten, höchstens die geplanten. */
export function gelernt(t: Timerlauf, jetzt: number): { minuten: number; ende: string } | undefined {
  const ende = Math.min(jetzt, endeVon(t))
  const minuten = Math.floor((ende - Date.parse(t.beginn)) / 60_000)
  if (t.phase !== 'lernen' || t.um || minuten < 1) return undefined
  return { minuten, ende: new Date(ende).toISOString() }
}
