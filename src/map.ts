import { Road, State, turns, L } from './data'
export class Route {
  path = new Path2D()
  constructor(
    public road: Road,
    public el: HTMLCanvasElement
  ) {
    for (let i = 0; i < L; i += 4) {
      const [x, y] = this.point(i)
      if (!i) this.path.moveTo(x, y)
      else this.path.lineTo(x, y)
    }
    this.path.closePath()
  }
  point(s: number) {
    const p = this.road.center(s)
    return [((p.x + 1770) / 2240) * 500 + 14, ((p.z + 420) / 2240) * 500 + 12]
  }
  draw(rows: State[], active: State, large: boolean) {
    const c = this.el.getContext('2d')!
    c.clearRect(0, 0, 540, 384)
    c.lineJoin = 'round'
    c.lineCap = 'round'
    for (const [color, w] of [
      ['#0a1322d4', 17],
      ['#f5f7fa', 9],
    ] as const) {
      c.strokeStyle = color
      c.lineWidth = w
      c.stroke(this.path)
    }
    const [a, b] = this.point(0)
    c.fillStyle = '#ff334b'
    c.fillRect(a - 4, b - 14, 8, 28)
    if (large) {
      c.fillStyle = '#ced4dd'
      c.font = 'bold 10px Barlow'
      c.textAlign = 'center'
      for (let i = 0; i < turns.length; i++) {
        const [x, y] = this.point(turns[i])
        c.fillText('' + (i + 1), x + (i % 2 ? 14 : -12), y + (i % 3 ? 15 : -10))
      }
    }
    const order = [...rows.filter((a) => a !== active), active]
    for (const r of order) {
      if (!r.visible && r !== active) continue
      const [x, y] = this.point(r.s)
      c.fillStyle = r.driver.color
      c.strokeStyle = r === active ? 'white' : '#101522'
      c.lineWidth = r === active ? 5 : 2.4
      c.beginPath()
      c.arc(x, y, r === active ? 11 : 6.7, 0, Math.PI * 2)
      c.fill()
      c.stroke()
      if (r === active) {
        const u = Math.min(x, 496),
          v = y > 63 ? y - 51 : y + 21
        c.fillStyle = '#0d1424'
        c.fillRect(u - 33, v, 66, 29)
        c.fillStyle = '#fff'
        c.font = '900 22px Barlow'
        c.textAlign = 'center'
        c.fillText(r.driver.code, u, v + 22)
      }
    }
  }
}
