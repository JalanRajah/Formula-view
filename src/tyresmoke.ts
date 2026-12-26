import { Group, Sprite, SpriteMaterial, MathUtils } from 'three'
import { type State, piaLockStart } from './data'
import { canvas } from './paint'

// Short, distance-addressed plumes behind both contact patches. No particle
// history: the same brake point has the same appearance when seeking.
export class TyreSmoke {
  group = new Group()
  private particles: Sprite[] = []
  constructor() {
    const texture = canvas(96, 96, (c) => {
      const gradient = c.createRadialGradient(48, 48, 1, 48, 48, 48)
      gradient.addColorStop(0, '#fff')
      gradient.addColorStop(0.42, '#ffffff83')
      gradient.addColorStop(1, '#ffffff00')
      c.fillStyle = gradient
      c.fillRect(0, 0, 96, 96)
    })
    for (let j = 0; j < 24; ++j) {
      const puff = new Sprite(
        new SpriteMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false })
      )
      this.particles.push(puff)
      this.group.add(puff)
    }
  }
  update(row: State) {
    const x = row.s - piaLockStart
    this.group.visible = x > 0 && x < 54
    if (!this.group.visible) return
    this.particles.forEach((p, j) => {
      const sign = j % 2 ? 1 : -1
      const z = (0.5 + Math.floor(j / 2) + ((x * 0.54) % 1)) * 0.63
      const u = z / 8
      const at = x - z
      const phase = (at + sign * 4) * 1.13
      p.position.set(
        sign * (0.8 + 0.38 * u) + 0.145 * u * Math.sin(phase),
        0.19 + u * (0.55 + 0.15 * Math.cos(phase)),
        1.72 - z
      )
      const w = 0.58 + u * 1.93
      p.scale.set(w, w * 0.81, 1)
      const weight = MathUtils.smoothstep(at, 0, 9) * (1 - MathUtils.smoothstep(at, 36, 44))
      p.material.opacity = weight * (0.49 - 0.17 * u) * (1 - u) ** 1.2
    })
  }
}
