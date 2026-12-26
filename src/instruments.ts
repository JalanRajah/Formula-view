// Instrument graphics adapted for Formula View from osadavc/vegas-gp-2026-replay,
// src/engine/cars/display.ts. Input is the current Baku trace sample.
import * as THREE from 'three'
import type { State } from './data'
import { WheelBlur } from './wheelblur'

function panel(w: number, h: number, name: string, brightness: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const map = new THREE.CanvasTexture(canvas)
  map.flipY = false
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const material = new THREE.MeshBasicMaterial({ name, map, toneMapped: false, side: THREE.DoubleSide })
  material.color.setScalar(brightness)
  material.polygonOffset = true
  material.polygonOffsetFactor = -1
  material.polygonOffsetUnits = -1
  return { ctx, material, map }
}

export class Instruments {
  private display?: ReturnType<typeof panel>
  private strip?: ReturnType<typeof panel>
  private saved = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
  private blur: WheelBlur
  private key = ''
  private lit = -1

  constructor(root: THREE.Group) {
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const original = o.material as THREE.Material | THREE.Material[]
      const name = Array.isArray(original) ? '' : original.name
      const screen = o.name.startsWith('wheel_display') || name === 'M_Display'
      const leds = o.name.startsWith('shift_lights') || name === 'M_ShiftLight'
      if (!screen && !leds) return
      this.saved.set(o, original)
      const surface = screen
        ? (this.display ??= panel(768, 480, 'M_Display_live', 1.25))
        : (this.strip ??= panel(720, 48, 'M_ShiftLight_live', 3.2))
      o.material = surface.material
    })
    this.blur = new WheelBlur(root)
  }

  dispose() {
    this.blur.dispose()
    for (const [o, original] of this.saved) o.material = original
    this.saved.clear()
    for (const p of [this.display, this.strip]) {
      p?.map.dispose()
      p?.material.dispose()
    }
    this.display = undefined
    this.strip = undefined
  }

  update(row: State, t: number) {
    this.blur.update(row, t)
    const { gear, rpm, rank: pos, lap, interval: gap, gas: thr, brake: brk } = row
    const kph = Math.round(row.speed)
    const lit = Math.max(0, Math.min(15, Math.round(((rpm - 8200) / 3900) * 15)))
    if (this.strip && lit !== this.lit) {
      this.lit = lit
      const s = this.strip.ctx
      s.fillStyle = '#030304'
      s.fillRect(0, 0, 720, 48)
      for (let k = 0; k < 15; k++) {
        s.beginPath()
        s.arc(24 + k * 48, 24, 13, 0, Math.PI * 2)
        s.fillStyle = k < lit ? (k < 8 ? '#ff2a22' : '#3d62ff') : '#101116'
        s.fill()
      }
      this.strip.map.needsUpdate = true
    }
    if (!this.display) return
    const ahead =
      pos === 1
        ? 'lead'
        : typeof gap === 'number' && Number.isFinite(gap)
          ? '+' + gap.toFixed(1)
          : typeof gap === 'string'
            ? gap
            : '-'
    const key = [this.strip ? 0 : lit, gear, kph, pos, ahead, thr, brk > 10, lap, row.driver.n].join('|')
    if (key === this.key) return
    this.key = key
    const g = this.display.ctx,
      W = 768,
      H = 480
    g.fillStyle = '#05070b'
    g.fillRect(0, 0, W, H)
    const text = (
      s: string,
      x: number,
      y: number,
      size: number,
      fill: string,
      align: CanvasTextAlign = 'center',
      weight = 700
    ) => {
      g.font = `${weight} ${size}px "Barlow", system-ui, sans-serif`
      g.textAlign = align
      g.textBaseline = 'middle'
      g.fillStyle = fill
      g.fillText(s, x, y)
    }
    // A wheel with its own light strip gets the whole screen for numbers.
    g.save()
    if (this.strip) {
      g.translate(0, -52)
      g.scale(1, 1.1)
    }
    if (!this.strip)
      for (let k = 0; k < 15; k++) {
        g.beginPath()
        g.arc(44 + k * 48.5, 34, 17, 0, 7)
        g.fillStyle = k < lit ? (k < 5 ? '#27e36a' : k < 10 ? '#ff3030' : '#4c7dff') : '#171b23'
        g.fill()
      }
    text(gear === 0 ? 'N' : String(gear), W / 2, 226, 252, '#ffffff', 'center', 800)
    text(String(kph), 132, 142, 92, '#ffffff')
    text('km/h', 132, 202, 30, '#8c97aa')
    text(`P${pos || '-'}`, 636, 142, 92, '#ffffff')
    text('position', 636, 202, 30, '#8c97aa')
    text(`${lap}`, 132, 290, 66, '#ffffff')
    text('lap of 51', 132, 340, 28, '#8c97aa')

    text(ahead, 636, 290, 62, pos === 1 ? '#27e36a' : '#ffd24a')
    text('to car ahead', 636, 340, 28, '#8c97aa')
    const bar = (y: number, v: number, c: string) => {
      g.fillStyle = '#171b23'
      g.beginPath()
      g.roundRect(40, y, W - 80, 22, 11)
      g.fill()
      if (v > 0.02) {
        g.fillStyle = c
        g.beginPath()
        g.roundRect(40, y, Math.max(22, (W - 80) * v), 22, 11)
        g.fill()
      }
    }
    bar(392, thr / 100, '#27e36a')
    bar(428, brk > 10 ? 1 : 0, '#ff3030')
    g.restore()
    g.fillStyle = row.driver.color
    g.fillRect(0, H - 14, W, 14)
    this.display.map.needsUpdate = true
  }
}
