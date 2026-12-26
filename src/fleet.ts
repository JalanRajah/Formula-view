// The team pack is optional. The base player can be built and hosted without
// access to any third-party car files or the private adapter.
import type { Group, Vector3 } from 'three'
import type { Driver, State } from './data'
import { Car, model } from './cars'
import { replacements } from './overrides'

export interface TeamCar {
  root: Group
  anchors?: Record<string, { p: Vector3; pitch: number; yaw: number; fov: number }>
  pip(mode: string): void
  prepare(): Promise<void>
  update(state: State, eye: Vector3, focused: boolean, mode: string, time: number): void
}
interface Pack {
  fleet(drivers: Driver[], refresh: () => void): Promise<TeamCar[]>
}
export async function loadCars(drivers: Driver[], refresh: () => void): Promise<(TeamCar | Car)[]> {
  const packs = import.meta.glob<Pack>('./teamcars.ts', { eager: true })
  const pack = Object.values(packs)[0]
  if (pack)
    try {
      return await pack.fleet(drivers, refresh)
    } catch (err) {
      console.warn('Team asset loading failed, using the included Formula View cars.', err)
    }
  const [focus, other, custom] = await Promise.all([
    model('formula'),
    model('field'),
    replacements(drivers),
  ])
  return drivers.map((d, i) => new Car(d, focus, other, custom[i]))
}
