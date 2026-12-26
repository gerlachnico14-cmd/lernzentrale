import { describe, expect, it } from 'vitest'
import { formelnAbsetzen } from '../src/daten/formel'

describe('formelnAbsetzen', () => {
  it('macht aus einer Formelzeile einen eigenen Block', () => {
    expect(formelnAbsetzen('Es gilt:\n\n$$\\frac{a}{b}$$\n\nEnde')).toBe('Es gilt:\n\n$$\n\\frac{a}{b}\n$$\n\nEnde')
  })

  it('lässt Formeln im Satz und fertige Blöcke unverändert', () => {
    const text = 'Mit $n$ und $$x$$ im Satz\n\n$$\ny = 1\n$$'
    expect(formelnAbsetzen(text)).toBe(text)
  })
})
