import { useEffect, useState } from 'react'
import { uhr } from '../daten/klausur'
import { lager, useLager } from '../daten/lager'
import { endeVon, TIMER_LERNEN, TIMER_PAUSE } from '../daten/timer'

let audio: AudioContext | undefined

/** Browser erlauben Töne erst nach einem Tippen, deshalb wird der Ton schon beim Start vorbereitet. */
export function starteTimer(phase: 'lernen' | 'pause'): void {
  if (lager.einstellung('timerTon', false)) {
    audio ??= new AudioContext()
    void audio.resume()
  }
  const minuten = phase === 'lernen' ? lager.einstellung('timerLernen', TIMER_LERNEN) : lager.einstellung('timerPause', TIMER_PAUSE)
  void lager.starteTimer(phase, minuten)
}

function signal(): void {
  navigator.vibrate?.([300, 150, 300])
  if (!audio || !lager.einstellung('timerTon', false)) return
  for (const [i, hoehe] of [660, 880].entries()) {
    const ton = audio.createOscillator()
    const laut = audio.createGain()
    const ab = audio.currentTime + i * 0.35
    ton.frequency.value = hoehe
    laut.gain.setValueAtTime(0.2, ab)
    laut.gain.exponentialRampToValueAtTime(0.001, ab + 0.3)
    ton.connect(laut).connect(audio.destination)
    ton.start(ab)
    ton.stop(ab + 0.3)
  }
}

/** Zeile über allen Ansichten, solange der Lerntimer läuft oder auf „weiter“ wartet. */
export function Timerleiste() {
  const { timer } = useLager()
  const [jetzt, setJetzt] = useState(Date.now)
  const laeuft = timer !== undefined && !timer.um

  useEffect(() => {
    if (!laeuft) return
    const takt = setInterval(() => {
      setJetzt(Date.now())
      void lager.pruefeTimer().then((um) => um && signal())
    }, 1000)
    setJetzt(Date.now())
    return () => clearInterval(takt)
  }, [laeuft, timer?.beginn])

  // Bildschirm anlassen, sonst käme das Ende beim Lernen auf Papier unbemerkt.
  useEffect(() => {
    if (!laeuft) return
    let sperre: WakeLockSentinel | undefined
    let vorbei = false
    const hole = async () => {
      if (document.visibilityState !== 'visible') return
      const s = await navigator.wakeLock?.request('screen').catch(() => undefined)
      if (vorbei) void s?.release()
      else sperre = s
    }
    void hole()
    document.addEventListener('visibilitychange', hole)
    return () => {
      vorbei = true
      document.removeEventListener('visibilitychange', hole)
      void sperre?.release()
    }
  }, [laeuft])

  useEffect(() => {
    document.title = timer?.um ? (timer.phase === 'lernen' ? 'Zeit um – Lernzentrale' : 'Pause vorbei – Lernzentrale') : 'Lernzentrale'
  }, [timer?.um, timer?.phase])

  if (!timer) return null
  const rest = Math.max(0, Math.ceil((endeVon(timer) - jetzt) / 1000))
  return (
    <div className={`timerleiste ${timer.um ? 'um' : ''}`} role={timer.um ? 'alert' : 'timer'}>
      <span>
        {timer.um ? (timer.phase === 'lernen' ? `${timer.minuten} Min. geschafft` : 'Pause vorbei') : `${timer.phase === 'lernen' ? 'Lernzeit' : 'Pause'} ${uhr(rest)}`}
      </span>
      {timer.um && timer.phase === 'lernen' && <button onClick={() => starteTimer('pause')}>Pause</button>}
      {(timer.um || timer.phase === 'pause') && <button onClick={() => starteTimer('lernen')}>Weiter</button>}
      <button onClick={() => void lager.beendeTimer()}>{timer.um ? 'Schließen' : 'Beenden'}</button>
    </div>
  )
}
