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
// Browser playback and offline mixing use identical, seekable camera identities.
export class Receiver {
  hear(state: State, feature: number, cam: PerspectiveCamera, mode: string) {
    const inside = ['tcam', 'visor', 'cockpit', 'nose', 'rear'].includes(mode)
    const lens = mode === 'tv' ? (cam.userData.lens ?? 'track') : mode
    const edit = mode === 'tv' ? (cam.userData.cut ?? 0) : 0
    const station = wrap(state.s)
    return {
      kind: 'ear',
      ear: {
        id: [mode, feature, edit].join('-'),
        feature,
        focus: feature,
        car: mode === 'tv' ? -1 : feature,
        inside,
        mic: lens,
        stand: clamp(1 - Math.min(station, 6003 - station) / 360, 0, 1),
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
