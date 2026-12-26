// Listening positions for the Baku director. Based on the onboard / trackside
// mix in osadavc's src/audio/index.ts. Camera cuts create a second fading mic.
import type { PerspectiveCamera } from 'three'
import { asset, clamp, State, wrap } from './data'
export const DEFAULT_VOLUME = 0.46
export const masterGain = (v: number) => 1.65 * v ** 1.6
export function limiter(ctx: BaseAudioContext) {
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -9
  comp.knee.value = 7
  comp.ratio.value = 12
  comp.attack.value = 0.002
  comp.release.value = 0.18
  comp.connect(ctx.destination)
  return comp
}
export class Receiver {
  private cut = 0
  private lastX = Infinity
  private lastZ = Infinity
  hear(focus: State, feature: number, cam: PerspectiveCamera, mode: string) {
    const m = cam.matrixWorld.elements
    const inside = ['tcam', 'nose', 'cockpit', 'rear', 'visor'].includes(mode)
    // A moving broadcast camera must stay on the same microphone through
    // frame drops and fast-forward. Only an actual edit changes the ear id.
    const programme=mode==='tv'&&cam.userData.cut!==undefined
    const lens=programme?cam.userData.lens:mode
    const chase=['chase','orbit','drone','long'].includes(lens)
    const tv = lens === 'tv'||lens==='track'
    const muffle = mode === 'visor'
    let fx = -m[8],
      fz = -m[10]
    if (Math.hypot(fx, fz) < 0.35) {
      fx = m[4]
      fz = m[6]
    }
    const flat = Math.hypot(fx, fz) || 1
    let { x, y, z } = cam.position
    if (tv && !programme && Math.hypot(x - this.lastX, z - this.lastZ) > 11) this.cut++
    this.lastX = x
    this.lastZ = z
    const high = clamp(y - focus.pos.y, 0.4, 40)
    if (!tv) {
      x -= focus.pos.x
      y -= focus.pos.y
      z -= focus.pos.z
    }
    if (lens === 'heli' || mode === 'map') {
      const h = lens === 'heli' ? 30 : 55
      x = -focus.forward.x * h
      y = h * 0.7
      z = -focus.forward.z * h
    }
    const stand = clamp((350 - Math.abs(wrap(focus.s + 2940) - 3000)) / 110, 0, 1) * (inside ? 0.2 : 1)
    return {
      kind: 'ear',
      ear: {
        id: mode + '-' + feature + (programme?'-'+cam.userData.cut:tv ? '-' + this.cut : ''),
        feature,
        car: tv ? -1 : feature,
        focus: tv || chase ? feature : -1,
        inside,
        chase,
        mic: lens==='track'?'tv':lens,
        muffle,
        others: inside ? (muffle ? 0.065 : 0.105) : 1,
        x,
        y,
        z,
        high,
        fx: fx / flat,
        fz: fz / flat,
        fade: tv || programme ? 0.35 : 0.14,
        stand,
      },
    }
  }
}
export interface Kernel {
  take(message: unknown, at?: number): void
  process(inputs: never[], outputs: Float32Array[][]): boolean
}
// An embedded copy is needed for file:// playback. A normal static build uses
// its same-origin module directly, including on hosts that disallow blob URLs.
export async function dspModule<T>(use: (url: string) => Promise<T>) {
  const file = 'audio/baku.worklet.js'
  if (!window.BAKU?.[file]) return use(new URL(file, document.baseURI).href)
  const url = URL.createObjectURL(new Blob([await asset(file)], { type: 'text/javascript' }))
  try {
    return await use(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}
export const kernel = (hz: number): Promise<Kernel> =>
  dspModule(async (url) => (await import(/* @vite-ignore */ url)).createBaku(hz))
