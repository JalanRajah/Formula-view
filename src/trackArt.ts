// Painted surfaces are drawn at their actual aspect ratios. No remote artwork.
type Ctx = CanvasRenderingContext2D
const sky = '#00a5cd',
  red = '#ec2247',
  green = '#00aa76'
function disc(c: Ctx, x: number, y: number, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fill()
}
function star(c: Ctx, x: number, y: number, r: number, ratio: number, n: number, ink: string, angle = 0) {
  c.fillStyle = ink
  c.beginPath()
  for (let i = 0; i < 2 * n; i++) {
    const a = angle + (i * Math.PI) / n,
      len = i % 2 ? r * ratio : r
    c.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len)
  }
  c.closePath()
  c.fill()
}
export function tricolor(c: Ctx) {
  for (const [i, color] of [sky, red, green].entries()) {
    c.fillStyle = color
    c.fillRect(0, 60 * i, 360, 60)
  }
  disc(c, 166, 90, 26, 'white')
  disc(c, 174.5, 90, 21.3, red)
  star(c, 202, 90, 11.8, 0.48, 8, 'white')
}
export function pennant(c: Ctx) {
  // Vertical standard with an eight-pointed star woven into the border.
  c.fillStyle = '#0e4866'
  c.fillRect(0, 0, 224, 576)
  c.save()
  c.translate(224, 0)
  c.rotate(Math.PI * 0.5)
  c.scale(448 / 360, 224 / 180)
  tricolor(c)
  c.restore()
  for (let k = 0; k < 5; k++) {
    star(c, k * 52 + 8, 513, 31, 0.65, 8, '#a58c59', Math.PI / 8)
    star(c, k * 52 + 8, 513, 27, 0.65, 8, '#0e4866', Math.PI / 8)
    star(c, k * 52 + 8, 513, 20, 0.55, 8, '#d0bc8d')
  }
  for (const y of [459, 564]) {
    c.fillStyle = '#c6aa76'
    c.fillRect(0, y, 224, 3)
  }
  const drape = c.createLinearGradient(0, 0, 224, 0)
  for (const [u, v] of [
    [0, '#0004'],
    [0.2, '#fff2'],
    [0.4, '#0e182c21'],
    [0.82, '#fff2'],
    [1, '#0004'],
  ] as const)
    drape.addColorStop(u, v)
  c.fillStyle = drape
  c.fillRect(0, 0, 224, 576)
}
export function boardFace(c: Ctx, i: number, name: string, ink: string, bg: string) {
  c.save()
  c.fillStyle = bg
  c.fillRect(0, 0, 1024, 128)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  if (i === 7) {
    // A red raised stem and extended return above the rest of the word.
    c.translate(207, 11)
    c.scale(1.13, 1)
    c.fillStyle = ink
    c.beginPath()
    c.roundRect(0, 0, 532, 35, [0, 17, 17, 0])
    c.fill()
    c.fillRect(0, 0, 36, 106)
    c.fillStyle = bg
    c.fillRect(36, 12, 454, 11)
    c.fillStyle = ink
    c.font = '900 92px "Barlow", sans-serif'
    const w = c.measureText('IRELLI').width
    c.translate(292, 71)
    c.scale(480 / w, 1)
    c.fillText('IRELLI', 0, 0)
  } else if (i === 5) {
    star(c, 196, 64, 57, 0.42, 16, ink)
    disc(c, 196, 64, 33, ink)
    disc(c, 196, 64, 29, bg)
    c.font = 'bold 21px Georgia'
    c.fillStyle = ink
    c.fillText('MSC', 196, 64)
    c.font = 'bold 82px Georgia'
    c.fillText(name, 580, 69, 628)
  } else if (i === 4) {
    c.fillStyle = ink
    c.font = 'bold 94px Georgia'
    c.fillText(name, 512, 66, 823)
    for (const x of [56, 966]) {
      c.save()
      c.translate(x, 64)
      c.rotate(-0.35)
      for (let j = -1; j < 2; j++) {
        c.fillStyle = '#ffffff78'
        c.fillRect(j * 12 - 4, -43, 3, 86)
      }
      c.restore()
    }
  } else {
    for (const x of [64, 960]) {
      for (let j = -1; j <= 1; j++) {
        const shade = i === 6 ? '#ffffff1a' : '#e5d7bb3d'
        star(c, x, j * 78 + 64, 69, 0.64, 8, shade, Math.PI / 8)
        star(c, x, j * 78 + 64, 62, 0.64, 8, bg, Math.PI / 8)
        star(c, x, j * 78 + 64, 44, 0.54, 8, shade)
        star(c, x, j * 78 + 64, 38, 0.54, 8, bg)
      }
    }
    if (i === 6 || i === 2) {
      c.save()
      c.transform(1, 0, -0.35, 1, 24, 0)
      for (const [j, tint] of [sky, red, green].entries()) {
        c.fillStyle = tint
        c.fillRect(38 + j * 20, 0, 15, 128)
        c.fillRect(929 + j * 20, 0, 15, 128)
      }
      c.restore()
    }
    c.fillStyle = ink
    c.font = i === 1 ? 'bold 95px Georgia' : 'italic 900 88px Barlow, sans-serif'
    const letters = name.replace(/ {2,}/g, '  ')
    c.translate(512, 67)
    const natural = c.measureText(letters).width
    c.scale(Math.min(1.42, 735 / natural), 1)
    c.fillText(letters, 0, 0)
  }
  c.restore()
}
export function marker(c: Ctx, n: number) {
  c.fillStyle = '#1d2228'
  c.fillRect(0, 0, 384, 256)
  c.fillStyle = '#fafaf7'
  c.fillRect(7, 7, 370, 242)
  c.fillStyle = '#0e1520'
  c.font = '900 204px Barlow, sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(String(n), 192, 134, 334)
  for (const x of [19, 365]) for (const y of [18, 238]) disc(c, x, y, 4, '#8c9194')
}
export function streetSign(c: Ctx, stop: boolean) {
  disc(c, 128, 128, 127, '#fff')
  disc(c, 128, 128, 121, '#bc2631')
  if (stop) {
    c.fillStyle = 'white'
    c.fillRect(46, 105, 164, 46)
  } else {
    disc(c, 128, 128, 100, '#124584')
    c.translate(128, 128)
    c.rotate(Math.PI / 4)
    c.fillStyle = '#c62730'
    c.fillRect(-11, -105, 22, 210)
    c.fillRect(-105, -11, 210, 22)
  }
}
