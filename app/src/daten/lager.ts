import { useSyncExternalStore } from 'react'
import { gleicheAb } from './abgleich'
import { exportiere, importiere } from './backup'
import { Github, GithubFehler, type FehlerArt } from './github'
import { Inhalte } from './inhalte'
import { lernplan, MODULE_AM_TAG, type Plan } from './lernplan'
import { Lernstand, tagesbeginn } from './lernstand'
import { Speicher, type Zugang } from './speicher'
import { statistik, themaSchluessel, type Statistik } from './statistik'
import { endeVon, gelernt, type Timerlauf } from './timer'
import type { Ereignis, EreignisInhalt } from './typen'

const TAKT = 2 * 60_000
const SOFORT_AB = 20
export const NEU_PRO_TAG = 50

export interface AbgleichInfo {
  laeuft: boolean
  letzter?: string
  offen: number
  fehler?: { art: FehlerArt; text: string }
  /** Dateien im Repository, die sich nicht lesen ließen */
  fehlerhaft: string[]
  schluesselAblauf?: string
}

/** Hält den ganzen Zustand der App und kümmert sich um das automatische Abgleichen. */
export class Lager {
  bereit = false
  inhalte = new Inhalte()
  stand = new Lernstand([])
  zugang?: Zugang
  geraet = { id: '', name: '' }
  abgleich: AbgleichInfo = { laeuft: false, offen: 0, fehlerhaft: [] }
  /** Fehler beim Speichern auf dem Gerät. Muss sichtbar sein, sonst ginge Lernstand unbemerkt verloren. */
  speicherFehler?: string
  timer?: Timerlauf

  private speicher!: Speicher
  private ereignisse: Ereignis[] = []
  private bekannt = new Set<string>()
  private verzeichnis: Record<string, string> = {}
  private letzteZeit = 0
  private version = 0
  private hoerer = new Set<() => void>()
  private letzterVersuch = 0
  private planStand?: { schluessel: string; inhalte: Inhalte; plan: Plan }

  abonniere = (f: () => void) => {
    this.hoerer.add(f)
    return () => void this.hoerer.delete(f)
  }
  holeVersion = () => this.version

  private melden(): void {
    this.version++
    for (const f of this.hoerer) f()
  }

  async starte(): Promise<void> {
    this.speicher = await Speicher.oeffne()
    this.geraet = (await this.speicher.lies<{ id: string; name: string }>('geraet')) ?? (await this.neuesGeraet())
    this.zugang = await this.speicher.lies<Zugang>('zugang')
    this.verzeichnis = (await this.speicher.lies<Record<string, string>>('verzeichnis')) ?? {}
    this.abgleich.letzter = await this.speicher.lies<string>('letzterAbgleich')
    this.timer = await this.notiz<Timerlauf>('timer')
    this.inhalte = new Inhalte(await this.speicher.alleInhalte())
    this.nimm(await this.speicher.alleEreignisse())
    for (const e of this.ereignisse) {
      if (e.geraet === this.geraet.id) this.letzteZeit = Math.max(this.letzteZeit, Date.parse(e.zeit))
    }
    await this.zaehleOffene()
    this.rechne()
    this.bereit = true
    this.melden()

    void navigator.storage?.persist?.()
    window.addEventListener('online', () => void this.gleicheAb())
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' ? this.abgleich.offen > 0 : Date.now() - this.letzterVersuch > 30_000) {
        void this.gleicheAb()
      }
    })
    setInterval(() => {
      if (document.visibilityState === 'visible' || this.abgleich.offen > 0) void this.gleicheAb()
    }, TAKT)
    void this.gleicheAb()
  }

  private async neuesGeraet() {
    const mobil = /Android|Mobile/i.test(navigator.userAgent)
    const zufall = crypto.randomUUID().slice(0, 8)
    const geraet = { id: `${mobil ? 'tablet' : 'pc'}-${zufall}`, name: mobil ? 'Tablet' : 'PC' }
    await this.speicher.setze('geraet', geraet)
    return geraet
  }

  /** Jedes Ereignis zählt genau einmal, auch wenn Lernen und Abgleich sich überschneiden. */
  private nimm(ereignisse: readonly Ereignis[]): boolean {
    const vorher = this.ereignisse.length
    for (const e of ereignisse) {
      if (this.bekannt.has(e.id)) continue
      this.bekannt.add(e.id)
      this.ereignisse.push(e)
    }
    return this.ereignisse.length > vorher
  }

  private rechne(): void {
    this.stand = new Lernstand(this.ereignisse, this.inhalte.klausuren)
  }

  private async zaehleOffene(): Promise<void> {
    this.abgleich.offen = Object.values(await this.speicher.offene()).reduce((a, b) => a + b, 0)
  }

  /** Hält etwas fest, das der Nutzer getan hat. Erst sicher auf dem Gerät, dann sichtbar. */
  async melde(inhalt: EreignisInhalt): Promise<Ereignis> {
    // Zeiten eines Geräts laufen nie rückwärts, auch wenn die Uhr gestellt wird.
    this.letzteZeit = Math.max(Date.now(), this.letzteZeit + 1)
    const zeit = new Date(this.letzteZeit).toISOString()
    const e = { ...inhalt, id: crypto.randomUUID(), geraet: this.geraet.id, zeit } as Ereignis
    try {
      await this.speicher.schreibeEigene([e], `${zeit.slice(0, 10)}.jsonl`)
    } catch (f) {
      this.speicherFehler = 'Diese Eingabe konnte nicht auf dem Gerät gespeichert werden. Ist der Speicher voll?'
      this.melden()
      throw f
    }
    this.speicherFehler = undefined
    if (this.nimm([e]) && !this.stand.ergaenze(e)) this.rechne()
    this.abgleich.offen++
    this.melden()
    if (this.abgleich.offen >= SOFORT_AB && Date.now() - this.letzterVersuch > 30_000) void this.gleicheAb()
    return e
  }

  /** Gleicht mit dem privaten Repository ab. „erzwinge“ versucht es auch nach einem Schlüsselfehler. */
  async gleicheAb(erzwinge = false): Promise<void> {
    if (!this.zugang || this.abgleich.laeuft) return
    const gesperrt = this.abgleich.fehler && ['schluessel', 'rechte', 'oeffentlich'].includes(this.abgleich.fehler.art)
    if (gesperrt && !erzwinge) return
    this.abgleich.laeuft = true
    this.letzterVersuch = Date.now()
    this.melden()
    const github = new Github(this.zugang)
    try {
      // Nur ein Fenster gleichzeitig, falls die App mehrfach offen ist.
      await navigator.locks.request('abgleich', async () => {
        const e = await gleicheAb({ speicher: this.speicher, github, geraet: this.geraet.id, geraetName: this.geraet.name })
        if (e.inhalteGeaendert) this.inhalte = new Inhalte(await this.speicher.alleInhalte())
        this.nimm(e.neueEreignisse)
        if (e.inhalteGeaendert || e.neueEreignisse.length > 0) this.rechne()
        this.abgleich.fehlerhaft = e.fehlerhaft
      })
      this.abgleich.fehler = undefined
      this.abgleich.letzter = await this.speicher.lies<string>('letzterAbgleich')
    } catch (f) {
      if (f instanceof GithubFehler) this.abgleich.fehler = { art: f.art, text: f.message }
      else {
        console.error(f)
        this.abgleich.fehler = { art: 'sonst', text: 'Der Abgleich ist unerwartet gescheitert.' }
      }
      // Bis zum Abbruch Übernommenes liegt schon im Speicher, also von dort neu lesen.
      this.inhalte = new Inhalte(await this.speicher.alleInhalte())
      this.nimm(await this.speicher.alleEreignisse())
      this.rechne()
    }
    this.abgleich.schluesselAblauf = github.ablauf
    this.verzeichnis = (await this.speicher.lies<Record<string, string>>('verzeichnis')) ?? {}
    await this.zaehleOffene()
    this.abgleich.laeuft = false
    this.melden()
  }

  async setzeZugang(zugang: Zugang | undefined): Promise<void> {
    await this.speicher.setze('zugang', zugang)
    this.zugang = zugang
    this.abgleich.fehler = undefined
    this.melden()
    await this.gleicheAb(true)
  }

  async nenneGeraet(name: string): Promise<void> {
    this.geraet = { ...this.geraet, name }
    await this.speicher.setze('geraet', this.geraet)
    this.melden()
  }

  /** Lädt eine PDF beim ersten Öffnen und behält sie danach auf dem Gerät. */
  async ladePdf(dateiId: string): Promise<ArrayBuffer> {
    const datei = this.inhalte.dateien.get(dateiId)
    if (!datei) throw new Error('Diese Datei gibt es im Verzeichnis nicht.')
    const sha = this.verzeichnis[datei.pfad]
    if (!sha) throw new Error('Diese Datei liegt noch nicht im privaten Repository.')
    const lokal = await this.speicher.pdf(sha)
    if (lokal) return lokal
    if (!this.zugang) throw new Error('Zum Laden fehlt der GitHub-Zugang.')
    const daten = await new Github(this.zugang).lade(sha)
    await this.speicher.schreibePdf(sha, daten)
    return daten
  }

  async pdfsAufGeraet(): Promise<Set<string>> {
    const vorhanden = await this.speicher.pdfsVorhanden()
    const ids = [...this.inhalte.dateien.values()].filter((d) => vorhanden.has(this.verzeichnis[d.pfad])).map((d) => d.id)
    return new Set(ids)
  }

  /** Vermerk nur auf diesem Gerät, zum Beispiel eine begonnene Probeklausur. */
  notiz<T>(name: string): Promise<T | undefined> {
    return this.speicher.lies<T>(`notiz:${name}`)
  }

  setzeNotiz(name: string, wert: unknown): Promise<void> {
    return this.speicher.setze(`notiz:${name}`, wert)
  }

  async starteTimer(phase: Timerlauf['phase'], minuten: number): Promise<void> {
    await this.beendeTimer()
    await this.setzeTimer({ phase, minuten, beginn: new Date().toISOString() })
  }

  /** Beendet den Timer und hält die bis dahin gelernte Zeit fest. */
  async beendeTimer(): Promise<void> {
    const t = this.timer
    if (!t) return
    await this.setzeTimer(undefined)
    const zeit = gelernt(t, Date.now())
    if (zeit) await this.melde({ art: 'lernzeit', ...zeit })
  }

  /** Hält einen abgelaufenen Timer genau einmal fest. Gibt an, ob er gerade abgelaufen ist. */
  async pruefeTimer(): Promise<boolean> {
    const t = this.timer
    if (!t || t.um || Date.now() < endeVon(t)) return false
    await this.setzeTimer({ ...t, um: true })
    const zeit = gelernt(t, Date.now())
    if (zeit) await this.melde({ art: 'lernzeit', ...zeit })
    return true
  }

  private async setzeTimer(t: Timerlauf | undefined): Promise<void> {
    this.timer = t
    this.melden()
    await this.setzeNotiz('timer', t)
  }

  exportiere(): Promise<string> {
    return exportiere(this.speicher)
  }

  async importiere(text: string): Promise<number> {
    const neu = await importiere(this.speicher, text)
    this.nimm(neu)
    this.rechne()
    await this.zaehleOffene()
    this.melden()
    void this.gleicheAb()
    return neu.length
  }

  einstellung<T extends string | number | boolean>(name: string, vorgabe: T): T {
    return (this.stand.einstellungen.get(name) as T | undefined) ?? vorgabe
  }

  /** Tage, an denen mehr, weniger oder gar nicht gelernt wird, eingetragen im Lernplan. Negativ heißt: wieder wie immer. */
  ausnahmen(): Map<string, number> {
    const aus = new Map<string, number>()
    for (const [name, wert] of this.stand.einstellungen) {
      if (name.startsWith('menge:') && typeof wert === 'number' && wert >= 0) aus.set(name.slice(6), wert)
    }
    return aus
  }

  /** Menge am Wochenende. Wer früher Minuten eingetragen hat, behält das Verhältnis. */
  wochenende(): number {
    const verhaeltnis = this.einstellung('lernzeitWochenende', 1) / this.einstellung('lernzeit', 150)
    const frueher = !this.stand.einstellungen.has('lernzeitWochenende') ? 1 : verhaeltnis === 0 ? 0 : verhaeltnis < 0.75 ? 0.5 : verhaeltnis <= 1.25 ? 1 : 1.5
    return this.einstellung('mengeWochenende', frueher)
  }

  statistik(jetzt = new Date()): Statistik {
    return statistik(this.inhalte, this.ereignisse, this.stand, jetzt)
  }

  /** Lernplan aus dem Stand von heute Morgen. Er wird nur neu berechnet, wenn sich daran etwas ändert. */
  plan(jetzt = new Date()): Plan {
    const mitternacht = new Date(tagesbeginn(jetzt)).toISOString()
    const frueher = this.ereignisse.filter((e) => e.zeit < mitternacht)
    const heute = this.ereignisse.filter((e) => e.zeit >= mitternacht && ['status', 'termin', 'einstellung'].includes(e.art)).length
    const schluessel = [mitternacht, frueher.length, heute].join()
    if (this.planStand?.schluessel !== schluessel || this.planStand.inhalte !== this.inhalte) {
      const morgen = new Lernstand(frueher, this.stand.klausuren)
      const plan = lernplan(this.inhalte, morgen, this.stand, jetzt, {
        moduleAmTag: this.einstellung('moduleAmTag', MODULE_AM_TAG),
        wochenende: this.wochenende(),
        ausnahmen: this.ausnahmen(),
        schwach: new Set(statistik(this.inhalte, frueher, morgen, jetzt).schwach.map(themaSchluessel)),
      })
      this.planStand = { schluessel, inhalte: this.inhalte, plan }
    }
    return this.planStand.plan
  }
}

export const lager = new Lager()

export function useLager(): Lager {
  useSyncExternalStore(lager.abonniere, lager.holeVersion)
  return lager
}
