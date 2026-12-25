import type { Zugang } from './speicher'

export type FehlerArt = 'schluessel' | 'rechte' | 'oeffentlich' | 'limit' | 'netz' | 'konflikt' | 'sonst'

export class GithubFehler extends Error {
  constructor(
    readonly art: FehlerArt,
    nachricht: string,
  ) {
    super(nachricht)
  }
}

export type Verzeichnis = Map<string, string>

type Holen = (url: string, init?: RequestInit) => Promise<Response>

export const API = import.meta.env?.VITE_GITHUB_API ?? 'https://api.github.com'

/** Die wenigen GitHub-Aufrufe, die der Abgleich braucht. */
export class Github {
  /** Ablaufdatum des Schlüssels, falls GitHub es mitteilt */
  ablauf?: string

  constructor(
    private zugang: Zugang,
    private holen: Holen = (url, init) => fetch(url, init),
    private basis: string = API,
  ) {}

  private async anfrage(pfad: string, init: RequestInit = {}, accept = 'application/vnd.github+json'): Promise<Response> {
    const { besitzer, repo, schluessel } = this.zugang
    const url = `${this.basis}/repos/${encodeURIComponent(besitzer)}/${encodeURIComponent(repo)}${pfad}`
    let antwort: Response
    try {
      antwort = await this.holen(url, {
        cache: 'no-cache',
        ...init,
        headers: {
          Accept: accept,
          Authorization: `Bearer ${schluessel}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...init.headers,
        },
      })
    } catch {
      throw new GithubFehler('netz', 'Keine Verbindung zu GitHub.')
    }
    this.ablauf = antwort.headers.get('github-authentication-token-expiration') ?? this.ablauf
    if (antwort.ok) return antwort
    switch (antwort.status) {
      case 401:
        throw new GithubFehler('schluessel', 'Der GitHub-Zugangsschlüssel ist abgelaufen oder ungültig.')
      case 403:
      case 429:
        if (antwort.status === 429 || antwort.headers.get('retry-after') || antwort.headers.get('x-ratelimit-remaining') === '0') {
          throw new GithubFehler('limit', 'GitHub nimmt gerade zu viele Anfragen an. Später erneut.')
        }
        throw new GithubFehler('rechte', 'Dem Schlüssel fehlt das Recht „Contents: Read and write“.')
      case 404:
        throw new GithubFehler('rechte', 'Repository nicht gefunden. Name prüfen oder dem Schlüssel Zugriff darauf geben.')
      case 409:
      case 422:
        throw new GithubFehler('konflikt', 'Ein anderes Gerät hat gleichzeitig geschrieben.')
      default:
        throw new GithubFehler(antwort.status >= 500 ? 'netz' : 'sonst', `GitHub antwortet mit Fehler ${antwort.status}.`)
    }
  }

  /** Prüft Zugang und dass das Repository wirklich privat ist. Gibt den Hauptzweig zurück. */
  async pruefe(): Promise<string> {
    const daten = (await (await this.anfrage('')).json()) as {
      private: boolean
      default_branch: string
      permissions?: { push?: boolean }
    }
    if (daten.private !== true) {
      throw new GithubFehler('oeffentlich', 'Dieses Repository ist öffentlich. Aus Sicherheit gleicht die App nur mit einem privaten ab.')
    }
    if (daten.permissions?.push === false) {
      throw new GithubFehler('rechte', 'Der Schlüssel darf nur lesen. Er braucht „Contents: Read and write“.')
    }
    return daten.default_branch
  }

  /** Alle Dateien mit ihrem Prüfwert. */
  async verzeichnis(zweig: string): Promise<Verzeichnis> {
    let antwort: Response
    try {
      antwort = await this.anfrage(`/git/trees/${encodeURIComponent(zweig)}?recursive=1`)
    } catch (f) {
      // Ein ganz leeres Repository beantwortet GitHub mit 409.
      if (f instanceof GithubFehler && f.art === 'konflikt') return new Map()
      throw f
    }
    const daten = (await antwort.json()) as { tree: { path: string; type: string; sha: string }[]; truncated?: boolean }
    if (daten.truncated) throw new GithubFehler('sonst', 'Das Repository hat zu viele Dateien für den Abgleich.')
    return new Map(daten.tree.filter((e) => e.type === 'blob').map((e) => [e.path, e.sha]))
  }

  async lade(sha: string): Promise<ArrayBuffer> {
    const antwort = await this.anfrage(`/git/blobs/${sha}`, { cache: 'default' }, 'application/vnd.github.raw+json')
    try {
      return await antwort.arrayBuffer()
    } catch {
      throw new GithubFehler('netz', 'Die Verbindung wurde beim Laden unterbrochen.')
    }
  }

  async ladeText(sha: string): Promise<string> {
    return new TextDecoder().decode(await this.lade(sha))
  }

  /** Schreibt eine Datei und gibt ihren neuen Prüfwert zurück. */
  async schreibe(pfad: string, text: string, zweig: string, nachricht: string, sha?: string): Promise<string> {
    const antwort = await this.anfrage(`/contents/${pfad.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: nachricht, content: base64(text), branch: zweig, ...(sha ? { sha } : {}) }),
    })
    return ((await antwort.json()) as { content: { sha: string } }).content.sha
  }
}

function base64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let roh = ''
  for (let i = 0; i < bytes.length; i += 0x8000) roh += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(roh)
}
