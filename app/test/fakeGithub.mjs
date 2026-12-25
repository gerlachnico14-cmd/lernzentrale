// Nachgebautes GitHub für Tests: genau die Aufrufe, die der Abgleich nutzt.
import { createHash } from 'node:crypto'

export const SCHLUESSEL = 'test-schluessel'

export class FakeGithub {
  dateien = new Map() // Pfad -> Buffer
  schluessel = SCHLUESSEL
  privat = true
  anfragen = []
  /** Wird vor jedem Schreiben aufgerufen, um gleichzeitige Zugriffe nachzustellen. */
  /** @type {undefined | ((pfad: string) => number | undefined)} */
  vorSchreiben = undefined
  /** true: Verbindung bricht ab */
  offline = false

  static sha(inhalt) {
    return createHash('sha1').update(`blob ${inhalt.length}\0`).update(inhalt).digest('hex')
  }

  lege(pfad, inhalt) {
    this.dateien.set(pfad, Buffer.isBuffer(inhalt) ? inhalt : Buffer.from(typeof inhalt === 'string' ? inhalt : JSON.stringify(inhalt)))
  }

  text(pfad) {
    return this.dateien.get(pfad)?.toString('utf8')
  }

  /** @returns {{status: number, body: Buffer | object}} */
  bearbeite(methode, pfad, kopf, rumpf) {
    this.anfragen.push(`${methode} ${pfad}`)
    if (kopf.authorization !== `Bearer ${this.schluessel}`) return { status: 401, body: { message: 'Bad credentials' } }
    const teile = /^\/repos\/([^/]+)\/([^/?]+)(.*)$/.exec(pfad)
    if (!teile) return { status: 404, body: {} }
    const rest = teile[3]

    if (rest === '') return { status: 200, body: { private: this.privat, default_branch: 'main', permissions: { push: true } } }

    if (methode === 'GET' && rest.startsWith('/git/trees/main')) {
      if (this.dateien.size === 0) return { status: 409, body: { message: 'Git Repository is empty.' } }
      const tree = [...this.dateien].map(([path, inhalt]) => ({ path, type: 'blob', sha: FakeGithub.sha(inhalt) }))
      return { status: 200, body: { tree, truncated: false } }
    }

    if (methode === 'GET' && rest.startsWith('/git/blobs/')) {
      const sha = rest.slice('/git/blobs/'.length)
      for (const inhalt of this.dateien.values()) if (FakeGithub.sha(inhalt) === sha) return { status: 200, body: inhalt }
      return { status: 404, body: {} }
    }

    if (methode === 'PUT' && rest.startsWith('/contents/')) {
      const ziel = decodeURIComponent(rest.slice('/contents/'.length))
      const stoerung = this.vorSchreiben?.(ziel)
      if (stoerung) return { status: stoerung, body: { message: 'Konflikt' } }
      const daten = JSON.parse(rumpf)
      const alt = this.dateien.get(ziel)
      if (alt && !daten.sha) return { status: 422, body: { message: "sha wasn't supplied" } }
      if (alt && daten.sha !== FakeGithub.sha(alt)) return { status: 409, body: { message: 'does not match' } }
      const neu = Buffer.from(daten.content, 'base64')
      this.dateien.set(ziel, neu)
      return { status: alt ? 200 : 201, body: { content: { sha: FakeGithub.sha(neu) } } }
    }
    return { status: 404, body: {} }
  }

  /** Gleiche Schnittstelle wie fetch() */
  holen = async (url, init = {}) => {
    if (this.offline) throw new TypeError('Failed to fetch')
    const kopf = Object.fromEntries(new Headers(init.headers))
    const { pathname, search } = new URL(url)
    const a = this.bearbeite(init.method ?? 'GET', pathname + search, kopf, init.body)
    if (this.offline) throw new TypeError('Failed to fetch')
    return new Response(Buffer.isBuffer(a.body) ? a.body : JSON.stringify(a.body), { status: a.status })
  }
}
