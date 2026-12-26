import type { Klausurteil, Probeklausur } from './typen'

/** Begonnene Probeklausur. Sie liegt nur auf diesem Gerät, damit sie einen Neustart übersteht. */
export interface Versuch {
  beginn: string
  abgabe?: string
  antworten: Record<string, string>
  punkte: Record<string, number>
}

export const teileVon = (k: Probeklausur): Klausurteil[] => k.aufgaben.flatMap((a) => a.teile)

export const summe = (teile: readonly { punkte: number }[]): number => teile.reduce((n, t) => n + t.punkte, 0)

/** Punkte eines Versuchs. Teile, die es inzwischen nicht mehr gibt, zählen nicht mit. */
export function erreicht(k: Probeklausur, punkte: Record<string, number>): number {
  return teileVon(k).reduce((n, t) => n + Math.min(punkte[t.nr] ?? 0, t.punkte), 0)
}

/** Restzeit in Sekunden, negativ nach Ablauf. */
export function restzeit(k: Probeklausur, v: Versuch, jetzt: number): number {
  return Math.ceil((Date.parse(v.beginn) + k.minuten * 60_000 - jetzt) / 1000)
}

export function uhr(sekunden: number): string {
  const s = Math.abs(sekunden)
  const zwei = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  const rest = `${zwei(Math.floor((s % 3600) / 60))}:${zwei(s % 60)}`
  return h > 0 ? `${h}:${rest}` : rest
}

export interface ThemenPunkte {
  thema: string
  erreicht: number
  moeglich: number
}

/** Punkte je Thema, das schwächste zuerst. */
export function nachThemen(k: Probeklausur, punkte: Record<string, number>): ThemenPunkte[] {
  const themen = new Map<string, ThemenPunkte>()
  for (const t of teileVon(k)) {
    const x = themen.get(t.thema) ?? { thema: t.thema, erreicht: 0, moeglich: 0 }
    x.erreicht += Math.min(punkte[t.nr] ?? 0, t.punkte)
    x.moeglich += t.punkte
    themen.set(t.thema, x)
  }
  return [...themen.values()].sort((a, b) => a.erreicht / a.moeglich - b.erreicht / b.moeglich || b.moeglich - a.moeglich)
}
