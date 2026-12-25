// Original atlases used only by the pit building and the Absheron stand.
// Keep the palette restrained. At race speed a crowd reads mostly as values.
import { canvas, generator } from './paint'

export function grandstandCrowd() {
  const rnd = generator(6603)
  return canvas(2048, 144, (c) => {
    const kits = [
      '#d6d4ce',
      '#151e2a',
      '#465362',
      '#c3c7c7',
      '#e7e2d5',
      '#8e3735',
      '#202039',
      '#5b7990',
      '#9a4545',
      '#e4e5dc',
      '#d07b3f',
      '#284055',
      '#a8afb6',
      '#252b2e',
      '#747876',
    ]
    const pick = (palette: string[]) => palette[Math.floor(rnd() * palette.length)]
    const disc = (x: number, y: number, w: number, h: number, ink: string) => {
      c.fillStyle = ink
      c.beginPath()
      c.ellipse(x, y, w, h, 0, 0, Math.PI * 2)
      c.fill()
    }
    const bar = (x: number, y: number, x2: number, y2: number, w: number, ink: string) => {
      c.strokeStyle = ink
      c.lineWidth = w
      c.lineCap = 'round'
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x2, y2)
      c.stroke()
    }
    for (let i = 0; i < 36; i++) {
      const x = 28 + (i * 2048) / 36 + (rnd() - 0.5) * 8
      const y = 18 + rnd() * 10 + (rnd() < 0.45 ? 20 : 0)
      const shirt = pick(kits),
        cap = pick(kits)
      const skin = pick(['#d5ab8a', '#c79879', '#a37054', '#875b41', '#e2b89c'])
      const hair = pick(['#302922', '#15181a', '#806347', '#615849'])
      c.fillStyle = '#3d505d'
      c.fillRect(x - 21, 62, 42, 78)
      if (rnd() > 0.94) continue
      for (const sign of [-1, 1]) {
        bar(x + sign * 9, y + 62, x + sign * 11, 142, 15, '#27303a')
        const shoulder = x + sign * 16,
          hand = x + (rnd() - 0.5) * 26 + sign * 20
        const h = rnd() < 0.26 ? y - 10 : y + 35 + rnd() * 28
        const mid = h < y ? y + 15 : y + 40
        bar(shoulder, y + 25, shoulder + sign * 9, mid, 8, skin)
        bar(shoulder + sign * 9, mid, hand, h, 7, skin)
        disc(hand, h, 4, 5, skin)
        bar(shoulder, y + 21, shoulder + sign * 5, (y + mid) * 0.5 + 9, 13, shirt)
      }
      bar(x, y + 17, x, y + 24, 13, skin)
      bar(x, y + 32, x, y + 61, 31, shirt)
      c.fillStyle = '#0f162526'
      c.fillRect(x - 14, y + 34, 7, 31)
      c.fillStyle = '#19233144'
      c.fillRect(x - 15, y + 57, 30, 17)
      if (rnd() > 0.5) bar(x - 9, y + 37, x + 9, y + 37, 4, pick(kits))
      disc(x, y + 1, 10, 12, skin)
      disc(x, y - 6, 10, 7, hair)
      if (rnd() < 0.6) {
        disc(x, y - 7, 11, 7, cap)
        bar(x - 10, y - 4, x + 12, y - 4, 3, cap)
      }
      if (rnd() < 0.55) bar(x - 8, y + 1, x + 8, y + 1, 4, '#282725')
    }
  })
}

export function paddockGlass() {
  return canvas(1024, 256, (c) => {
    const rng = generator(877)
    const glass = c.createLinearGradient(0, 0, 0, 256)
    glass.addColorStop(0, '#212b34')
    glass.addColorStop(0.22, '#4a616e')
    glass.addColorStop(0.51, '#708697')
    glass.addColorStop(0.82, '#3a4851')
    glass.addColorStop(1, '#202d34')
    c.fillStyle = glass
    c.fillRect(0, 0, 1024, 256)
    for (let k = 0; k < 10; k++) {
      const x = k * 102.4
      c.fillStyle = 'rgba(3,10,16,' + rng() * 0.33 + ')'
      c.fillRect(x, 0, 102.4, 256)
      c.fillStyle = '#ddedff42'
      c.fillRect(x + 13, 36 + rng() * 3, 72, 4)
      if (rng() > 0.5) {
        c.fillStyle = '#cdc9bd36'
        c.fillRect(x, 0, 102.4, 40 + rng() * 95)
      }
      c.fillStyle = '#17212b'
      c.fillRect(x, 0, 6, 256)
      c.fillStyle = '#c8cecb'
      c.fillRect(x + 4, 0, 2, 256)
    }
    c.fillStyle = '#15212bc9'
    c.fillRect(0, 23, 1024, 7)
    c.fillRect(0, 205, 1024, 8)
    c.fillRect(0, 243, 1024, 13)
  })
}

// Screen printed reverse of the five signal packs. The race clock starts
// after lights out, so the lamps and their hoods are intentionally unlit.
export function signalRack() {
  return canvas(768, 288, (c) => {
    c.fillStyle = '#1c2227'
    c.fillRect(0, 0, 768, 288)
    for (let i = 0; i < 5; i++) {
      const x = i * 154
      c.fillStyle = '#0e1318'
      c.fillRect(x + 5, 5, 144, 278)
      for (const y of [76, 211]) {
        for (const [r, col] of [
          [54, '#4c5155'],
          [49, '#15181b'],
          [41, '#272122'],
        ] as const) {
          c.fillStyle = col
          c.beginPath()
          c.arc(x + 77, y, r, 0, Math.PI * 2)
          c.fill()
        }
        for (let j = -7; j <= 7; j++)
          for (let k = -7; k <= 7; k++)
            if (j * j + k * k < 52) {
              c.fillStyle = '#563135'
              c.fillRect(x + 76 + j * 5, y - 1 + k * 5, 2, 2)
            }
        c.fillStyle = '#c3c5bf'
        c.fillRect(x + 15, y - 56, 4, 4)
        c.fillRect(x + 134, y - 56, 4, 4)
      }
    }
  })
}
