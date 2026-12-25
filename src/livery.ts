import * as T from 'three'
import { canvas, generator } from './paint'
import { Driver } from './data'

// Unwrap as an elevation on either side of the survival cell. Each side
// reads forward. No sponsor artwork or broadcast textures are required.
const uvSets = new WeakMap<T.BufferGeometry, T.BufferGeometry>()
export function unwrap(g: T.BufferGeometry, helmet = false, top = false) {
  if (uvSets.has(g)) return uvSets.get(g)!
  const b = g.clone()
  const p = b.getAttribute('position')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    if (helmet) {
      uv[i * 2] = 0.5 + Math.atan2(x, z + 0.017) / (2 * Math.PI)
      uv[i * 2 + 1] = 0.5 + y / 0.349
    } else if (top) {
      uv[i * 2] = 0.5 + x / 2.05
      uv[i * 2 + 1] = 0.5 + z / 5.2
    } else {
      uv[i * 2] = (z + 2.5) / 5
      uv[i * 2 + 1] = y / 1.19
    }
  }
  b.setAttribute('uv', new T.BufferAttribute(uv, 2))
  uvSets.set(g, b)
  return b
}
function line(c: CanvasRenderingContext2D, stroke: string, width: number, xy: number[]) {
  c.strokeStyle = stroke
  c.lineWidth = width
  c.beginPath()
  c.moveTo(xy[0], xy[1])
  for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1])
  c.stroke()
}
export function graphics(d: Driver, p: string[], helmet: string) {
  const rb = d.team === 'Red Bull Racing',
    mer = d.team === 'Mercedes',
    red = d.team === 'Ferrari'
  const warm = red || d.team === 'McLaren'
  const accent = rb ? '#fc2540' : p[1]
  const main = canvas(1024, 256, (c) => {
    c.fillStyle = p[0]
    c.fillRect(0, 0, 1024, 256)
    c.fillStyle = p[2]
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(292, 107)
    c.lineTo(507, 139)
    c.lineTo(702, 210)
    c.lineTo(1024, 212)
    c.lineTo(1024, 256)
    c.lineTo(0, 256)
    c.fill()
    line(c, accent, 6, [35, 196, 221, 179, 345, 176, 540, 191, 678, 209, 915, 203])
    line(c, mer ? '#48ecd9' : p[1], 2, [126, 195, 354, 184, 573, 199, 689, 216, 970, 209])
    const sheen = c.createLinearGradient(0, 40, 0, 202)
    sheen.addColorStop(0, '#0001')
    sheen.addColorStop(0.55, '#ffffff1a')
    sheen.addColorStop(1, '#0002')
    c.fillStyle = sheen
    c.fillRect(0, 0, 1024, 256)
    if (rb) {
      c.fillStyle = '#ffb600'
      c.fillRect(898, 110, 126, 109)
      c.fillStyle = '#f82337'
      c.fillRect(889, 110, 9, 109)
    }
    if (red) {
      c.fillStyle = '#fff'
      c.fillRect(0, 115, 337, 15)
    }
    if (mer) {
      c.fillStyle = '#0e272f'
      for (let j = 0; j < 11; j++)
        for (let i = 0; i < 6; i++) {
          const y = 125 + i * 6,
            x = 248 + j * 11 + 3 * i
          c.globalAlpha = 0.07 + 0.044 * j
          c.fillRect(x, y, j * 0.37, 3)
        }
      c.globalAlpha = 1
    }
    // Streamline at the shoulder and contrasting endplates.
    line(c, accent, 4, [633, 141, 742, 128, 873, 136, 942, 178, 1005, 199])
    c.fillStyle = mer || rb ? '#121821' : p[2]
    c.fillRect(108, 43, 243, 39)
    for (let i = 0; i < 5; i++) line(c, p[1], 2, [590 + 6 * i, 175, 585 + 6 * i, 185])
    c.fillStyle = warm ? '#fff' : '#090f25'
    c.fillRect(625, 150, 30, 4)
  })
  const spine = canvas(1024, 256, (c) => {
    c.fillStyle = p[2]
    c.fillRect(0, 0, 1024, 256)
    c.fillStyle = mer ? '#1b2933' : p[0]
    c.beginPath()
    c.moveTo(0, 184)
    c.lineTo(94, 62)
    c.lineTo(388, 21)
    c.lineTo(535, 39)
    c.lineTo(507, 75)
    c.lineTo(0, 179)
    c.fill()
    const arc = [28, 169, 105, 120, 249, 91, 339, 73, 415, 48, 480, 35]
    line(c, accent, 10, arc)
    line(
      c,
      p[1],
      2,
      arc.map((v, i) => (i % 2 ? v + 8 : v))
    )
    if (rb) {
      c.fillStyle = '#ffbe05'
      c.beginPath()
      c.arc(351, 88, 37, 0, Math.PI * 2)
      c.fill()
      for (let i = 0; i < 3; i++)
        line(c, '#ed153b', 8, [247 + i * 13, 120, 325 + i * 13, 83, 378 + i * 13, 80])
    }
    if (mer) {
      c.fillStyle = '#bed0ce'
      const random = generator(2026)
      for (let j = 0; j < 40; j++) {
        c.save()
        c.translate(202 + random() * 138, 72 + random() * 72)
        c.rotate(Math.PI * 0.24)
        c.fillRect(0, 0, 4, 4)
        c.restore()
      }
    }
    c.fillStyle = accent
    c.fillRect(760, 175, 250, 12)
  })
  const lid = canvas(512, 144, (c) => {
    c.fillStyle = helmet
    c.fillRect(0, 0, 512, 144)
    for (const sign of [-1, 1]) {
      c.save()
      c.translate(256, 0)
      c.scale(sign, 1)
      for (let j = 0; j < 4; j++)
        line(c, [p[2], 'white', p[1], p[2]][j], 5, [
          4,
          4 + j * 6,
          70,
          16 + 6 * j,
          128,
          25 + 5 * j,
          243,
          9 + j * 7,
        ])
      c.restore()
    }
    c.fillStyle = p[2]
    c.font = 'italic 900 29px Barlow'
    c.textAlign = 'center'
    c.fillText(String(d.n), 256, 37)
  })
  return { main, spine, lid }
}
