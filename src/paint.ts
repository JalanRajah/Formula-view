import * as T from 'three'
export function generator(seed: number) {
  let n = seed
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
}
export function canvas(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  paint(el.getContext('2d')!)
  const tex = new T.CanvasTexture(el)
  tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 4
  return tex
}
export function lettering(
  text: string,
  ink: string,
  background?: string,
  font = 'italic 900 95px Barlow'
) {
  return canvas(1024, 144, (c) => {
    if (background) {
      c.fillStyle = background
      c.fillRect(0, 0, 1024, 144)
    }
    c.fillStyle = ink
    c.font = font
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(text, 512, 72, 944)
  })
}
export function blob() {
  return canvas(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 12, 64, 64, 63)
    g.addColorStop(0, '#000e')
    g.addColorStop(0.55, '#000a')
    g.addColorStop(1, '#0000')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
}
// A small original procedural HDR reflection probe. Bright gaps between
// buildings should slide along the edges of the fairings as the car turns.
export function environment() {
  const w = 1024,
    h = 512,
    pixels = new Uint16Array(w * h * 4),
    rnd = generator(526)
  const half = T.DataUtils.toHalfFloat
  let right = 0,
    left = 0,
    roof = 0,
    facade = 0
  for (let x = 0; x < w; x++) {
    if (x >= right) {
      left = x
      right = x + 9 + Math.floor(55 * rnd())
      roof = 230 + Math.floor(135 * rnd())
      facade = 0.028 + 0.16 * rnd()
    }
    for (let y = 0; y < h; y++) {
      const i = 4 * (y * w + x),
        el = (y - h / 2) / h
      let r = 0.054 + 0.066 * Math.abs(el),
        g = r * 0.99,
        b = r * 1.06
      if (el >= -0.055) {
        if (y < roof) {
          const window = (x - left) % 6 < 4 && y % 11 < 7
          r = window ? 0.023 : facade
          g = window ? 0.042 : facade * 0.92
          b = window ? 0.081 : facade * 0.82
          if (roof - y < 3 || x - left < 1) {
            r = 1.3
            g = 1.24
            b = 1.11
          }
        } else {
          const haze = Math.pow(Math.max(0, 1 - el * 1.9), 3)
          r = 0.26 + 1.05 * haze
          g = 0.51 + 0.92 * haze
          b = 0.87 + 0.77 * haze
          const sun = Math.exp(-((x - 652) ** 2 + (y - 344) ** 2) / 164)
          r += sun * 27
          g += sun * 24
          b += sun * 19
          if ((x > 157 && x < 362 && y > 354 && y < 366) || (x > 740 && x < 900 && y > 383 && y < 389)) {
            r += 2.6
            g += 2.7
            b += 2.8
          }
        }
      }
      pixels[i] = half(r)
      pixels[i + 1] = half(g)
      pixels[i + 2] = half(b)
      pixels[i + 3] = half(1)
    }
  }
  const tex = new T.DataTexture(pixels, w, h, T.RGBAFormat, T.HalfFloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}
