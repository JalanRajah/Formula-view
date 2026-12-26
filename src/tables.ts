// Adapted with permission from osadavc/vegas-gp-2026-replay (7da92b44).
/** The noise beds run on the audio clock, independently of crank speed. */
export interface EngineSpec {
  bands: number[]
  wind: number[][]
  exhaustNoise: number[]
  rush: number[]
}

export interface MotorBank {
  size: number
  cycles: number
  teams: string[]
  exteriors: number
  inside: number[]
  outside: number[]
}

/** In-place inverse FFT without scaling. */
function ifft(re: Float32Array, im: Float32Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1
    for (; j & b; b >>= 1) j ^= b
    j ^= b
    if (i < j) {
      let t = re[i]
      re[i] = re[j]
      re[j] = t
      t = im[i]
      im[i] = im[j]
      im[j] = t
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1,
      wr = new Float32Array(h),
      wi = new Float32Array(h)
    for (let k = 0; k < h; k++) {
      wr[k] = Math.cos((2 * Math.PI * k) / len)
      wi[k] = Math.sin((2 * Math.PI * k) / len)
    }
    for (let i = 0; i < n; i += len)
      for (let k = 0; k < h; k++) {
        const a = i + k,
          b = a + h,
          x = re[b] * wr[k] - im[b] * wi[k],
          y = re[b] * wi[k] + im[b] * wr[k]
        re[b] = re[a] - x
        im[b] = im[a] - y
        re[a] += x
        im[a] += y
      }
  }
}
const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 4294967296
}

/** Endless noise with a measured spectrum; `level` in dB per Hz against an engine of level 1, or a shape brought to total power 1. */
export function noise(
  bands: number[],
  level: number[],
  rate: number,
  seed: number,
  shapeOnly = false
): Float32Array {
  const n = 1 << 17,
    re = new Float32Array(n),
    im = new Float32Array(n),
    r = random(seed),
    df = rate / n
  let power = 0
  for (let i = 1; i < n / 2; i++) {
    const f = i * df,
      x = Math.log(f)
    let k = 0
    while (k < bands.length - 2 && f > bands[k + 1]) k++
    const a = Math.log(bands[k]),
      b = Math.log(bands[k + 1]),
      u = Math.min(1.5, Math.max(-3, (x - a) / (b - a))),
      db = level[k] + (level[k + 1] - level[k]) * u,
      A = Math.sqrt(2 * df * 10 ** (db / 10)) * (f < 35 ? f / 35 : 1),
      p = r() * Math.PI * 2
    power += (A * A) / 2
    re[i] = A * Math.cos(p)
    im[i] = A * Math.sin(p)
  }
  ifft(re, im)
  if (shapeOnly) {
    const g = 1 / Math.sqrt(power)
    for (let i = 0; i < n; i++) re[i] *= g
  }
  return re
}
