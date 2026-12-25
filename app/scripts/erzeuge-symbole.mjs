// Erzeugt die App-Symbole als PNG aus denselben Formen wie public/icon.svg.
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'

const ziel = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')
const FORMEN = [
  [150, 116, 236, 200, 26, [0x74, 0xc9, 0xb0]],
  [126, 196, 260, 200, 26, [0xf6, 0xf5, 0xf1]],
  [166, 252, 180, 22, 11, [0x1a, 0x6e, 0x58]],
  [166, 308, 116, 22, 11, [0x1a, 0x6e, 0x58]],
]

function imRechteck(px, py, x, y, b, h, r) {
  const dx = Math.max(x + r - px, px - (x + b - r), 0)
  const dy = Math.max(y + r - py, py - (y + h - r), 0)
  return px >= x && px <= x + b && py >= y && py <= y + h && dx * dx + dy * dy <= r * r
}

function zeichne(groesse, maskierbar) {
  const N = 4 // Kantenglättung
  const roh = Buffer.alloc(groesse * (groesse * 4 + 1))
  // Bei maskierbaren Symbolen schneidet Android den Rand ab: Motiv kleiner, Grund randlos.
  const dehnung = maskierbar ? 0.8 : 1
  for (let y = 0; y < groesse; y++) {
    for (let x = 0; x < groesse; x++) {
      const summe = [0, 0, 0, 0]
      for (let i = 0; i < N * N; i++) {
        const px = ((x + ((i % N) + 0.5) / N) / groesse) * 512
        const py = ((y + (Math.floor(i / N) + 0.5) / N) / groesse) * 512
        if (!maskierbar && !imRechteck(px, py, 0, 0, 512, 512, 112)) continue
        let farbe = [0x1a, 0x6e, 0x58]
        const mx = 256 + (px - 256) / dehnung
        const my = 256 + (py - 256) / dehnung
        for (const [fx, fy, b, h, r, f] of FORMEN) if (imRechteck(mx, my, fx, fy, b, h, r)) farbe = f
        for (let k = 0; k < 3; k++) summe[k] += farbe[k]
        summe[3]++
      }
      const o = y * (groesse * 4 + 1) + 1 + x * 4
      if (summe[3] > 0) for (let k = 0; k < 3; k++) roh[o + k] = Math.round(summe[k] / summe[3])
      roh[o + 3] = Math.round((summe[3] / (N * N)) * 255)
    }
  }
  const teil = (typ, daten) => {
    const kopf = Buffer.concat([Buffer.from(typ), daten])
    const aus = Buffer.alloc(kopf.length + 8)
    aus.writeUInt32BE(daten.length, 0)
    kopf.copy(aus, 4)
    aus.writeUInt32BE(crc32(kopf), kopf.length + 4)
    return aus
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(groesse, 0)
  ihdr.writeUInt32BE(groesse, 4)
  ihdr.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    teil('IHDR', ihdr),
    teil('IDAT', deflateSync(roh, { level: 9 })),
    teil('IEND', Buffer.alloc(0)),
  ])
}

writeFileSync(join(ziel, 'icon-192.png'), zeichne(192, false))
writeFileSync(join(ziel, 'icon-512.png'), zeichne(512, false))
writeFileSync(join(ziel, 'icon-maske-512.png'), zeichne(512, true))
