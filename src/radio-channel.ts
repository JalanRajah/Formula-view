import type { CameraMode } from './scene'

// The director may fly or use a trackside lens while the main mode is still TV.
// An explicitly chosen helicopter, drone, map or long shot stays on the pilot.
export type RadioChannel = 'tv' | number
export type RadioTiming = {
  n: number
  at: number
  recorded: number
  coverage: string | null
  length: number
}

export function tune(camera: CameraMode, pilot: number): RadioChannel {
  return camera === 'tv' ? 'tv' : pilot
}

export function radioTime(c: RadioTiming, channel: RadioChannel) {
  return channel === 'tv' ? c.at : c.recorded
}

export function schedule<T extends RadioTiming>(all: T[], channel: RadioChannel, duration: number) {
  return all
    .filter((c) => {
      const released = channel === 'tv' ? !!c.coverage : c.n === channel
      const start = radioTime(c, channel)
      return released && start >= 0 && start < duration
    })
    .sort((a, b) => radioTime(a, channel) - radioTime(b, channel))
}

// Watch buttons must never inject a driver's private-channel entry into the TV
// schedule. A radio released after retirement can only be watched from TV.
export function destination(c: RadioTiming, channel: RadioChannel, end: number) {
  const stopped = c.recorded >= end
  const tv = !!c.coverage && (channel === 'tv' || stopped)
  const at = tv ? c.at : c.recorded
  return { tv, at, stopped: at >= end }
}

// Accept the replay's own clock (including the short m:ss form). Seconds and
// subsecond input are useful when comparing the radio feed to timing data.
export function raceSeconds(input: string, duration: number): number | undefined {
  const clock = input.normalize('NFKC').trim()
  if (!/^(?:\d{1,2}:[0-5]\d:[0-5]\d|\d{1,3}:[0-5]\d|\d{1,5})(?:\.\d{1,3})?$/.test(clock)) return
  const seconds = clock.split(':').reduce((n, part) => 60 * n + Number(part), 0)
  return seconds <= duration ? seconds : undefined
}

export function closestTransmission<T extends RadioTiming>(
  playlist: T[],
  channel: RadioChannel,
  t: number
) {
  let best: T | undefined
  let distance = Infinity
  for (const c of playlist) {
    const at = radioTime(c, channel)
    const diff = Math.max(at - t, t - at - c.length, 0)
    if (diff < distance) {
      best = c
      distance = diff
    }
  }
  return best
}
