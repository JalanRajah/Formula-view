// Keep a separate data copy. Transferring the live timeline into the
// AudioWorklet would detach every driver's typed arrays in the renderer.
import { type Race, type Road } from './data'
export async function loadMotorBank(race: Race, road: Road, buffer: ArrayBuffer, _hz: number) {
  return {
    kind: 'bank',
    hz: race.hz,
    buffer: buffer.slice(0),
    end: race.drivers.map((d) => d.end),
    drivers: race.drivers.map((d) => ({ n: d.n, offset: d.offset, size: d.size })),
    length: road.line.length,
  }
}
