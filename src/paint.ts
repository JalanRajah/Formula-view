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
export function environment() {
  const tex = canvas(1024, 512, (c) => {
    const grad = c.createLinearGradient(0, 0, 0, 512)
    for (const [n, col] of [
      [0, '#a8ceff'],
      [0.41, '#faffff'],
      [0.5, '#dfebef'],
      [0.52, '#696a70'],
      [1, '#34313c'],
    ] as const)
      grad.addColorStop(n, col)
    c.fillStyle = grad
    c.fillRect(0, 0, 1024, 512)
    for (let i = 0; i < 60; i++) {
      c.fillStyle = i % 3 ? '#596371' : '#b9aa8d'
      c.fillRect(i * 18, 253, 15, -20 - 28 * Math.sin(i * 3.53))
    }
    c.fillStyle = 'white'
    c.fillRect(290, 100, 280, 57)
    c.fillRect(40, 184, 110, 25)
  })
  tex.mapping = T.EquirectangularReflectionMapping
  return tex
}
