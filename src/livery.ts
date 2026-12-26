import * as T from 'three'
import { canvas, generator } from './paint'
import { Driver } from './data'

// Unwrap as an elevation on either side of the survival cell. Each side
// reads forward. No sponsor artwork or broadcast textures are required.
const uvSets = new WeakMap<T.BufferGeometry, T.BufferGeometry>()
export function unwrap(g: T.BufferGeometry, helmet = false, top = false) {
  if (uvSets.has(g)) return uvSets.get(g)!
  const b = g.index && !helmet ? g.toNonIndexed() : g.clone()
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
      // Split at the centreline so the two sides read in the same direction.
      const start = i - (i % 3)
      const side = p.getX(start) + p.getX(start + 1) + p.getX(start + 2) > 0
      uv[i * 2] = ((z + 2.5) / 5 + (side ? 1 : 0)) / 2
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
  function atlas(tex: T.CanvasTexture, cover: boolean) {
    const pair = canvas(2048, 256, (c) => {
      for (let k = 0; k < 2; k++) {
        c.save()
        c.translate(1024 * k, 0)
        c.drawImage(tex.image, 0, 0)
        const draw = (
          txt: string,
          x: number,
          y: number,
          px: number,
          w: number,
          color: string,
          angle = 0,
          border = ''
        ) => {
          c.save()
          c.translate(x, y)
          c.rotate(angle)
          if (k) c.scale(-1, 1)
          c.font = 'italic 900 ' + px + 'px Barlow'
          c.fillStyle = color
          c.textAlign = 'center'
          c.textBaseline = 'middle'
          if (border) {
            c.lineWidth = 2.3
            c.strokeStyle = border
            c.strokeText(txt, 0, 0, w)
          }
          c.fillText(txt, 0, 0, w)
          c.restore()
        }
        const ink = ['Audi', 'Haas F1 Team', 'Racing Bulls', 'Cadillac'].includes(d.team)
          ? '#101827'
          : '#ffffff'
        const shade = c.createLinearGradient(0, 10, 0, 256)
        shade.addColorStop(0, '#030a1200')
        shade.addColorStop(0.66, '#00000010')
        shade.addColorStop(1, '#000005ad')
        c.fillStyle = shade
        c.fillRect(0, 0, 1024, 256)
        if (cover) {
          if (rb) {
            c.fillStyle = '#101e53'
            c.fillRect(150, 0, 345, 161)
            const glow = c.createLinearGradient(300, 40, 370, 139)
            glow.addColorStop(0, '#ffdd06')
            glow.addColorStop(1, '#ff8802')
            c.fillStyle = glow
            c.beginPath()
            c.arc(369, 76, 36, 0, Math.PI * 2)
            c.fill()
            for (let j = 0; j < 5; j++) {
              const x = 195 + j * 15,
                y = 156 - j * 9
              line(c, '#870414', 6, [x, y + 3, 304, y - 20, 400, y - 47, 465 - j * 6, y - 80])
              line(c, '#f40825', 5, [x, y, 304, y - 23, 400, y - 50, 465 - j * 6, y - 83])
            }
            line(c, '#fff', 1.3, [255, 114, 304, 97, 400, 70, 441, 37])
            draw('RACING', 361, 75, 13, 69, '#fff', -0.34, '#171d40')
          }
          draw(String(d.n), 282, 114, 32, 49, '#fafaf9', -0.31, '#151720')
          draw(d.code, 420, 102, 11, 33, '#fefefe', 0, '#171e26')
          draw(d.code, 102, 99, 16, 50, '#fff')
          for (let j = 0; j < 3; j++)
            line(c, accent, 2, [68, 115 + 3 * j, 107, 115 + 3 * j, 134, 102 + 3 * j])
        } else {
          line(c, '#080c17cc', 1.3, [399, 124, 415, 143, 425, 174, 420, 204])
          line(c, ink, 1, [425, 199, 467, 197, 552, 189, 589, 180])
          draw(p[3], 501, 169, 33, 161, ink, -0.14, '#191b29')

          draw(d.code, 609, 143, 10, 34, ink, -0.06, '#101623')
          draw(String(d.n), 735, 160, 28, 44, ink, 0, '#101623')
          draw(d.team.toUpperCase(), 790, 165, 9, 55, ink, 0, '#101623')
          draw(String(d.n), 951, 219, 27, 53, ink, 0, '#262738')
          if (rb || mer) {
            draw('AZE', 351, 184, 12, 46, '#fff', -0.14, '#181b25')
            for (let i = 0; i < 5; i++)
              line(c, accent, 2, [314 + 4 * i, 179, 358 + 4 * i, 157, 376 + 3 * i, 156])
          }
        }
        c.restore()
      }
    })
    return pair
  }
  return { main: atlas(main, false), spine: atlas(spine, true), lid }
}
