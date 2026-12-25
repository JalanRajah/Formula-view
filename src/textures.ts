import * as T from 'three'
import { canvas, generator, lettering } from './paint'
export function textures() {
  const rnd = generator(1295),
    patina = generator(812)
  const dictionary = new Map<string, T.Material>()
  function texture(key: string, tex: T.Texture, cut = false, unlit = false) {
    const p = { map: tex, alphaTest: cut ? 0.41 : 0, side: T.DoubleSide, vertexColors: true }
    dictionary.set(key, unlit ? new T.MeshBasicMaterial(p) : new T.MeshLambertMaterial(p))
  }
  texture(
    'asphalt',
    canvas(1024, 1024, (c) => {
      const pixels = c.createImageData(1024, 1024)
      for (let i = 0; i < 1024 ** 2; i++) {
        const x = (i % 1024) / 1024
        const b = 103 + (rnd() - 0.5) * 57 - Math.sin(x * 11.2) ** 4 * 9 - 8 * Math.cos(6.28 * x)
        pixels.data.set([b, b + 0.5, b + 2, 255], i * 4)
      }
      c.putImageData(pixels, 0, 0)
      // Rubbered-in line and braking streaks, with feathered outer edges.
      for (const x of [392, 620]) {
        const g = c.createLinearGradient(x - 158, 0, x + 158, 0)
        for (const [k, v] of [
          [0, 0],
          [0.3, 0.08],
          [0.5, 0.23],
          [0.7, 0.08],
          [1, 0],
        ])
          g.addColorStop(k, 'rgba(27,24,24,' + v + ')')
        c.fillStyle = g
        c.fillRect(x - 158, 0, 316, 1024)
        for (let j = 0; j < 170; j++) {
          c.strokeStyle = 'rgba(19,20,23,' + patina() * 0.105 + ')'
          const y = patina() * 1024,
            a = x + patina() * 144 - 72
          c.lineWidth = 0.4 + patina() * 3
          c.beginPath()
          c.moveTo(a, y)
          c.quadraticCurveTo(a + 4, y + 90, a + 11, y + patina() * 305)
          c.stroke()
        }
      }
      for (let j = 0; j < 1100; j++) {
        const x = rnd() * 1024
        c.fillStyle = 'rgba(22,18,21,' + rnd() * 0.12 + ')'
        c.fillRect(x, 0, rnd() * 1.4, 1024)
      }
      for (let j = 0; j < 90; j++) {
        c.fillStyle = 'rgba(22,18,21,.14)'
        c.fillRect(rnd() * 1024, rnd() * 1024, rnd() * 2, rnd() * 220)
      }
      for (let j = 0; j < 11000; j++) {
        const x = rnd() ** 3 * 165
        c.fillStyle = 'rgba(17,14,15,' + rnd() * 0.6 + ')'
        c.fillRect(rnd() > 0.5 ? x : 1024 - x, rnd() * 1024, rnd() * 3, rnd() * 4)
      }
    })
  )
  texture(
    'wire',
    canvas(512, 256, (c) => {
      c.strokeStyle = '#3b4147'
      c.lineWidth = 1.25
      for (let i = -256; i < 780; i += 16)
        for (const d of [1, -1]) {
          c.beginPath()
          c.moveTo(i, 0)
          c.lineTo(i + d * 256, 256)
          c.stroke()
        }
      for (const j of [0, 65, 133, 203, 252]) {
        c.fillStyle = '#44484a'
        c.fillRect(0, j, 512, 3)
        c.fillStyle = '#c9ced0'
        c.fillRect(0, j, 512, 1)
      }
      for (const i of [0, 256]) {
        c.fillStyle = '#444c57'
        c.fillRect(i, 0, 8, 256)
        c.fillStyle = '#c9cdd2'
        c.fillRect(i + 5, 0, 2, 256)
      }
    }),
    true
  )
  // Alpha blending lets mipmaps average subpixel links without aliases.
  Object.assign(dictionary.get('wire')!, {
    alphaTest: 0.005,
    transparent: true,
    depthWrite: false,
    opacity: 0.78,
    forceSinglePass: true,
  })
  texture(
    'stone',
    canvas(1024, 1024, (c) => {
      const r = patina
      c.fillStyle = '#937f66'
      c.fillRect(0, 0, 1024, 1024)
      for (let i = 0; i < 22; i++) {
        const y = (i * 1024) / 22
        for (let x = -r() * 104; x < 1024;) {
          const w = 50 + Math.floor(r() * 105)
          const g = c.createLinearGradient(x, y, x + 25, y + 45)
          const l = 61 + r() * 19
          g.addColorStop(0, 'hsl(37 31% ' + (l + 4) + '%)')
          g.addColorStop(0.8, 'hsl(35 27% ' + l + '%)')
          g.addColorStop(1, 'hsl(32 24% ' + (l - 7) + '%)')
          c.fillStyle = g
          c.beginPath()
          c.roundRect(x + 1, y + 1, w - 1, 45, 1 + r() * 5)
          c.fill()
          c.fillStyle = '#ffeecc62'
          c.fillRect(x + 3, y + 1, w - 6, 2)
          x += w
        }
      }
      for (let i = 0; i < 2900; i++) {
        c.fillStyle = i % 3 ? '#58483211' : '#ffe7bb16'
        c.beginPath()
        c.ellipse(r() * 1024, r() * 1024, 3 + r() * 21, 2 + r() * 10, r() * 2, 0, tau)
        c.fill()
      }
      const data = c.getImageData(0, 0, 1024, 1024)
      for (let i = 0; i < data.data.length; i += 4) {
        const a = (r() - 0.5) * 36
        for (let j = 0; j < 3; j++) data.data[i + j] += a
      }
      c.putImageData(data, 0, 0)
    })
  )
  texture(
    'roof',
    canvas(512, 512, (c) => {
      c.fillStyle = '#c7c6c2'
      c.fillRect(0, 0, 512, 512)
      for (let i = 0; i < 32; i++) {
        c.fillStyle = '#38343386'
        c.fillRect(i * 16, 0, 2, 512)
        c.fillStyle = '#fff9'
        c.fillRect(i * 16 + 2, 0, 2, 512)
        c.fillStyle = '#2e241913'
        c.fillRect(i * 16, patina() * 256, 16, 81 + patina() * 132)
      }
      for (let j = 0; j < 12; j++) {
        c.fillStyle = '#26201b2b'
        c.fillRect(0, 43 * j, 512, 1)
      }
    })
  )
  texture(
    'walk',
    canvas(512, 512, (c) => {
      c.fillStyle = '#988e79'
      c.fillRect(0, 0, 512, 512)
      for (let i = 0; i < 16; i++)
        for (let j = -1; j < 8; j++) {
          c.fillStyle = 'hsl(36 17% ' + (62 + patina() * 10) + '%)'
          c.fillRect(j * 64 + (i % 2) * 32, i * 32, 63, 31)
        }
    })
  )
  const boards = [
    ['BAKU   CITY   CIRCUIT', '#f9ffff', '#0b385b'],
    ['AZERBAIJAN', '#fef1cd', '#841641'],
    ['B A K U   2 0 2 6', '#fff', '#005c9b'],
    ['LAND OF FIRE', '#f3e0bd', '#102342'],
    ['QATAR  AIRWAYS', '#fffcff', '#642040'],
    ['MSC   CRUISES', '#fff', '#15162d'],
    ['#AzerbaijanGP', '#fff', '#181720'],
    ['PIRELLI', '#c92725', '#ffca0e'],
  ]
  for (const [i, [name, ink, bg]] of boards.entries()) {
    texture(
      'ad' + i,
      canvas(1024, 128, (c) => {
        c.fillStyle = bg
        c.fillRect(0, 0, 1024, 128)
        c.font =
          i === 5 || i === 4
            ? 'bold 80px Georgia'
            : i === 7
              ? 'italic 900 106px Barlow'
              : 'italic 900 76px Barlow'
        c.fillStyle = ink
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.fillText(name, 510, 64, 804)
        if (i < 4)
          for (let j = 0; j < 3; j++) {
            c.fillStyle = ['#18abd2', '#f43556', '#12b67f'][j]
            c.fillRect(36, 36 + j * 18, 44, 16)
            c.fillRect(944, 36 + j * 18, 44, 16)
          }
        if (i === 7) {
          c.fillStyle = ink
          c.fillRect(326, 23, 341, 9)
          c.fillStyle = bg
          c.fillRect(326, 34, 341, 5)
        }
        for (let j = 0; j < 3600; j++) {
          c.fillStyle = j % 2 ? '#3a241421' : '#fffffa13'
          c.fillRect(patina() * 1024, patina() * 128, 1 + patina() * 3, 1 + patina() * 1.2)
        }
        const edge = c.createLinearGradient(0, 0, 0, 128)
        edge.addColorStop(0, '#ffffff25')
        edge.addColorStop(0.17, '#ffffff05')
        edge.addColorStop(0.66, '#0000')
        edge.addColorStop(1, '#0e10153d')
        c.fillStyle = edge
        c.fillRect(0, 0, 1024, 128)
        c.fillStyle = '#1215218a'
        c.fillRect(0, 0, 4, 128)
        for (const x of [9, 1016])
          for (const y of [11, 64, 117]) {
            c.fillStyle = '#afb4b9'
            c.beginPath()
            c.arc(x, y, 2, 0, tau)
            c.fill()
          }
      })
    )
  }
  for (const k of [50, 100, 150, 200])
    texture('brake' + k, lettering(String(k), '#0b162a', '#ffffff', '900 132px Barlow'))
  for (let kind = 0; kind < 6; kind++)
    texture(
      'face' + kind,
      canvas(512, 512, (c) => {
        const glass = kind > 3
        c.fillStyle = glass ? '#527489' : ['#d2ba97', '#e4dbcb', '#ceb699', '#deb797'][kind]
        c.fillRect(0, 0, 512, 512)
        for (let j = 0; j < 5; j++)
          for (let k = 0; k < 6; k++) {
            const x = 85.33 * k,
              y = 102.4 * j
            if (glass) {
              const g = c.createLinearGradient(0, y, 0, y + 101)
              g.addColorStop(0, kind === 5 ? '#49627a' : '#435469')
              g.addColorStop(1, kind === 5 ? '#aac8d6' : '#87959c')
              c.fillStyle = g
              c.fillRect(x, y, 83, 99)
              c.fillStyle = 'rgba(22,30,33,' + rnd() * 0.36 + ')'
              c.fillRect(x, y, 83, 100)
              c.fillStyle = '#dde6ec'
              c.fillRect(x, y, 2, 100)
              c.fillRect(x, y + 98, 85, 4)
              continue
            }
            c.fillStyle = '#59432534'
            c.fillRect(x, y, 84, 1)
            c.fillRect(x + 2, y, 2, 102)
            c.fillRect(x, y + 89, 85, 6)
            c.fillStyle = '#fff6'
            c.fillRect(x, y + 87, 85, 2)
            for (let h = 0; h < 5; h++) c.fillRect(x, y + 19 * h, 85, 0.7)
            c.fillStyle = '#36291961'
            c.fillRect(x + 15, y + 15, 59, 69)
            c.fillStyle = '#f8ecd5'
            c.fillRect(x + 16, y + 11, 53, 65)
            c.fillStyle = ['#454957', '#2d3d47', '#6a645b', '#465666'][Math.floor(rnd() * 4)]
            if (kind === 2 || kind === 0) {
              c.beginPath()
              c.arc(x + 42, y + 32, 21, Math.PI, 2 * Math.PI)
              c.fill()
            }
            c.fillRect(x + 21, y + 23, 42, 49)
            c.fillStyle = '#17222e85'
            c.fillRect(x + 21, y + 23, 42, 9)
            c.fillStyle = '#ffedd2bc'
            c.fillRect(x + 41, y + 19, 2, 54)
            c.fillRect(x + 21, y + 39, 42, 2)
            if (rnd() < 0.39) {
              c.fillStyle = '#dddbbf80'
              c.fillRect(x + 24, y + 25, 15, 44)
            }
            c.fillStyle = '#fff5de'
            c.fillRect(x + 10, y + 8, 65, 5)
            c.fillRect(x + 10, y + 73, 65, 4)
            if (kind % 2 === 0) {
              c.fillStyle = '#443d39'
              c.fillRect(x + 8, y + 59, 69, 2)
              for (let t = 10; t < 78; t += 5) c.fillRect(x + t, y + 59, 1.5, 14)
            }
          }
      })
    )
  texture(
    'fans',
    canvas(1024, 128, (c) => {
      for (let j = 0; j < 32; j++) {
        const x = 16 + 32 * j,
          y = 35 + rnd() * 20
        const skin = ['#e9aa7d', '#b77956', '#d79666', '#ecbd9a'][j % 4]
        c.fillStyle = '#232733'
        c.fillRect(x - 11, y + 31, 9, 46)
        c.fillRect(x + 3, y + 31, 9, 46)
        c.fillStyle = skin
        c.beginPath()
        c.arc(x, y, 9, 0, tau)
        c.fill()
        c.fillStyle = ['#db2938', '#fff', '#161d2d', '#f8740c', '#05699f', '#dee6df', '#009284'][
          Math.floor(rnd() * 7)
        ]
        c.fillRect(x - 12, y + 9, 24, 36)
        c.fillRect(x - 9, y - 8, 18, 5)
        c.strokeStyle = skin
        c.lineWidth = 5
        for (const s of [-1, 1]) {
          c.beginPath()
          c.moveTo(x + s * 11, y + 14)
          c.lineTo(x + s * 16, y + (rnd() > 0.78 ? -26 : 34))
          c.stroke()
        }
      }
    }),
    true
  )
  texture(
    'foliage',
    canvas(512, 512, (c) => {
      // Irregular clusters leave light gaps around the outer canopy.
      const r = patina
      for (let i = 0; i < 145; i++) {
        const theta = r() * tau
        const k = 190 * Math.sqrt(r()) * (1 + 0.08 * Math.sin(theta * 9))
        const X = 256 + Math.cos(theta) * k,
          Y = 256 + Math.sin(theta) * k
        const size = 17 + r() * 44
        const light = 13 + 14 * r() + (370 - Y) * 0.043
        c.strokeStyle = '#47372ccc'
        c.lineWidth = 1.4
        c.beginPath()
        c.moveTo(258, 385)
        c.lineTo(X, Y)
        c.stroke()
        for (let j = 0; j < 130; j++) {
          const a = r() * tau,
            rad = size * Math.sqrt(r())
          const x = X + Math.cos(a) * rad,
            y = Y + Math.sin(a) * rad
          c.fillStyle =
            'hsl(' +
            (78 + 26 * r()) +
            ' ' +
            (21 + r() * 24) +
            '% ' +
            (light + 12 * r() + (Y - y) * 0.26) +
            '%)'
          c.beginPath()
          c.ellipse(x, y, 2 + r() * 6, 1 + r() * 4, a, 0, tau)
          c.fill()
        }
      }
    }),
    true
  )
  texture(
    'flag',
    canvas(360, 180, (c) => {
      for (let j = 0; j < 3; j++) {
        c.fillStyle = ['#00a9d7', '#eb1640', '#00ac76'][j]
        c.fillRect(0, 60 * j, 360, 60)
      }
      for (const [x, r, color] of [
        [169, 26, 'white'],
        [177, 21, '#eb1640'],
        [203, 9, 'white'],
      ] as const) {
        c.fillStyle = color
        c.beginPath()
        c.arc(x, 90, r, 0, tau)
        c.fill()
      }
    })
  )
  dictionary.set('solid', new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true }))
  return { dictionary, texture }
}
const tau = 2 * Math.PI
