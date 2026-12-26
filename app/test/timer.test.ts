import { describe, expect, it } from 'vitest'
import { gelernt, type Timerlauf } from '../src/daten/timer'

const t: Timerlauf = { phase: 'lernen', beginn: '2027-01-10T10:00:00.000Z', minuten: 25 }
const um = (zeit: string) => Date.parse(`2027-01-10T${zeit}Z`)

describe('Lerntimer', () => {
  it('zählt bei frühem Ende nur volle Minuten', () => {
    expect(gelernt(t, um('10:12:40'))).toEqual({ minuten: 12, ende: '2027-01-10T10:12:40.000Z' })
    expect(gelernt(t, um('10:00:59'))).toBeUndefined()
  })
  it('endet zur geplanten Zeit, auch wenn die App erst Stunden später wieder aufgeht', () => {
    expect(gelernt(t, um('15:00:00'))).toEqual({ minuten: 25, ende: '2027-01-10T10:25:00.000Z' })
  })
  it('hält Pausen und schon Festgehaltenes nicht fest', () => {
    expect(gelernt({ ...t, phase: 'pause' }, um('10:12:00'))).toBeUndefined()
    expect(gelernt({ ...t, um: true }, um('10:30:00'))).toBeUndefined()
  })
})
