import { architecture, loadFronts } from './fronts'
import * as T from 'three'
import { asset, json } from './data'
import { generator, canvas } from './paint'

type Block = [number, number, number, number, number, number[], number[], number[]]
interface Streets {
  bounds: number[]
  terrain: number[][]
  blocks: Block[]
  trees: number[][]
}
export async function loadDistrict() {
  const [plan, bytes, spectators, fronts, fence] = await Promise.all([
    json<Streets>('data/streets.json'),
    asset('surfaces/district.jpg'),
    asset('surfaces/spectators.webp'),
    loadFronts(),
    json<{ bays: Record<string, number[][]>; posts: [number, number][] }>('data/fence.json'),
  ])
  const img = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), {
    imageOrientation: 'flipY',
  })
  const map = new T.Texture(img)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  map.needsUpdate = true
  const audience = new T.Texture(
    await createImageBitmap(new Blob([spectators], { type: 'image/webp' }), { imageOrientation: 'flipY' })
  )
  audience.colorSpace = T.SRGBColorSpace
  audience.wrapS = T.RepeatWrapping
  audience.anisotropy = 4
  audience.needsUpdate = true
  return { plan, map, audience, fronts, fence }
}
export type District = Awaited<ReturnType<typeof loadDistrict>>
const V = T.Vector3
type P = T.Vector3

/** One atlas for the stone apartment houses and curtain walls. Metres per
 * storey and number of bays come from the individual extrusions. */
function facades() {
  const r = generator(1611)
  const atlas = canvas(2048, 2048, (c) => {
    const rect = (ink: string, x: number, y: number, w: number, h: number) => {
      c.fillStyle = ink
      c.fillRect(x, y, w, h)
    }
    for (let k = 0; k < 8; k++) {
      c.save()
      c.translate((k % 4) * 512, Math.floor(k / 4) * 1024)
      const glass = k === 4 || k === 5,
        shop = k === 6
      const wall = [
        '#c5ad8d',
        '#ded0b9',
        '#cfa684',
        '#c8bca5',
        '#546f80',
        '#324251',
        '#938574',
        '#94877c',
      ][k]
      rect(wall, 0, 0, 512, 1024)
      if (k === 7) {
        for (let i = 0; i < 1400; i++) {
          rect(i % 2 ? '#3d312831' : '#fff9df29', r() * 512, r() * 1024, r() * 24, 2 + r() * 19)
        }
        for (let i = 0; i < 512; i += 18) {
          rect('#332d2655', i, 0, 2, 1024)
          rect('#fbebc742', i + 2, 0, 2, 1024)
        }
        for (let i = 0; i < 1024; i += 148) {
          rect('#3129223d', 0, i, 512, 8)
          rect('#f7eed740', 0, i + 8, 512, 2)
        }
        c.restore()
        continue
      }
      for (let y = 0; y < 1024; y += 256) {
        if (!glass) {
          for (let j = 0; j < 16; j++)
            for (let i = -1; i < 14; i++) {
              const x = i * 43 + (j % 2) * 21
              rect('rgba(61,43,28,' + r() * 0.078 + ')', x, y + j * 16, 43, 16)
              rect('#49362332', x, y + j * 16, 43, 1)
              rect('#fffbdb62', x, y + j * 16 + 1, 43, 1)
              rect('#785f473f', x, y + j * 16, 1, 16)
            }
          const shadow = c.createLinearGradient(0, y, 0, y + 46)
          shadow.addColorStop(0, '#271e1bd6')
          shadow.addColorStop(1, '#3e302300')
          c.fillStyle = shadow
          c.fillRect(0, y, 512, 46)
        }
        for (let x = 0; x < 512; x += 128) {
          if (glass) {
            const g = c.createLinearGradient(x, y, x + 23, y + 241)
            g.addColorStop(0, k === 4 ? '#8aafc1' : '#8296a6')
            g.addColorStop(0.7, k === 4 ? '#506674' : '#485664')
            g.addColorStop(1, '#34424e')
            c.fillStyle = g
            c.fillRect(x, y, 126, 241)
            for (let i = 0; i < 2; i++) {
              rect('rgba(12,21,30,' + r() * 0.35 + ')', x + i * 64, y, 64, 244)
              rect('#c3c6c1', x + i * 64, y, 3, 243)
              rect('#1e2935', x + i * 64 + 3, y, 3, 243)
              if (r() > 0.46) rect('#b6c7c737', x + i * 64 + 6, y + 6, 56, 123 * r())
            }
            rect('#28343e', x, y + 188, 128, 4)
            rect('#342e29', x, y + 240, 128, 8)
            rect(k === 4 ? '#c3c5bc' : '#646f79', x, y + 248, 128, 8)
            continue
          }
          c.save()
          c.translate(x, y)
          const arch = k === 0 || k === 3
          if (shop) {
            // Street level: arches, enclosed portals, glazed shops, recessed doorways.
            const type = y / 256
            rect(['#d5bc99', '#ac9782', '#a29078', '#c7b79d'][type], 0, 0, 128, 256)
            for (let i = 0; i < 12; i++) {
              rect('#5e544957', 0, 21 * i, 128, 2)
              rect('#fbebd062', 0, 21 * i + 2, 128, 1)
            }
            const base = type === 2 ? 198 : 255
            const w = type === 1 ? 105 : type === 2 ? 57 : 78
            const l = 64 - w / 2
            rect('#5a4c40', 0, 235, 128, 21)
            if (type === 0) {
              for (let i = 0; i <= 12; i++) {
                c.save()
                c.translate(64, 90)
                c.rotate(((i - 6) * Math.PI) / 13)
                rect(i % 2 ? '#eddebe' : '#bdab90', -5, -54, 10, 19)
                c.restore()
              }
            }
            c.save()
            c.beginPath()
            if (type === 0) c.arc(64, 90, w / 2, Math.PI, 2 * Math.PI)
            else {
              c.moveTo(l, 46)
              c.lineTo(l + w, 46)
            }
            c.lineTo(l + w, base)
            c.lineTo(l, base)
            c.closePath()
            c.clip()
            const shade = c.createLinearGradient(l, 55, l + w, base)
            shade.addColorStop(0, '#171b22')
            shade.addColorStop(0.49, type === 3 ? '#614933' : type === 2 ? '#374040' : '#40525e')
            shade.addColorStop(1, '#16191f')
            c.fillStyle = shade
            c.fillRect(0, 0, 128, 256)
            if (type === 1) {
              for (let j = 0; j < 16; j++) {
                rect(
                  j % 3 ? '#9e896854' : '#bcc7c839',
                  l + r() * w,
                  115 + r() * 60,
                  3 + r() * 9,
                  30 + r() * 20
                )
              }
              rect('#161e27', 4, 192, 120, 6)
              for (const j of [0, 1, 2]) rect('#23282b', l + 33 * j, 12, 4, 245)
            }
            if (type === 2) {
              for (let j = l; j < l + w; j += 9) rect('#201f1b', j, 55, 2, 152)
              for (const j of [64, 103, 147, 182]) rect('#232323', l, j, w, 4)
            }
            rect('#14191f', 61, 44, 5, 230)
            rect('#252120', 4, 103, 120, 6)
            if (type === 3) {
              for (const j of [36, 70])
                for (const y of [122, 183]) {
                  rect('#130f0a55', j, y, 24, 51)
                  rect('#965d4555', j + 2, y + 3, 20, 46)
                }
            }
            rect('#1314189e', l, 0, 9, 256)
            rect('#130f1380', 0, 15, 128, 65)
            c.restore()
            if (type === 1 || type === 3) {
              rect(type === 3 ? '#3c3027' : '#293a39', 0, 6, 128, 41)
              for (let i = 22; i < 107; i += 8) rect('#e5c9a5', i, 19, 5, 9 + r() * 5)
            } else {
              rect('#e5d1ae', 0, 10, 128, 10)
              rect('#776856', 0, 20, 128, 5)
              if (type === 2) rect('#f1dbbc', 24, 198, 80, 9)
            }
            c.restore()
            continue
          }
          if (!shop) {
            rect('#43332050', 13, 36, 108, 182)
            rect('#efdfc2', 15, 27, 98, 179)
            rect('#af977e', 18, 30, 92, 173)
            rect('#f2dfc2', 22, 36, 84, 162)
            rect('#725e48', 28, 40, 74, 153)
            rect('#5446365e', 9, 37, 116, 12)
            rect('#f3e4c9', 6, 25, 116, 9)
            rect('#fff6e3', 6, 23, 116, 3)
            rect('#8f755a', 14, 35, 100, 4)
            rect('#403c32aa', 35, 196, 69, 16)
          }
          c.save()
          c.beginPath()
          if (arch) c.arc(64, 85, 36, Math.PI, Math.PI * 2)
          else {
            c.moveTo(shop ? 7 : 28, 46)
            c.lineTo(shop ? 121 : 100, 46)
          }
          c.lineTo(shop ? 121 : 100, shop ? 254 : 190)
          c.lineTo(shop ? 7 : 28, shop ? 254 : 190)
          c.closePath()
          c.clip()
          const g = c.createLinearGradient(22, 45, 90, 198)
          g.addColorStop(0, '#12212b')
          g.addColorStop(0.61, r() < 0.5 ? '#67747b' : '#495560')
          g.addColorStop(1, '#2b3437')
          c.fillStyle = g
          c.fillRect(0, 30, 128, 226)
          if (r() < 0.41) rect('#d6d2bd9a', 27, 68, 72, 20 + r() * 95)
          rect('#fde3bd44', 28, 51, r() * 22, 144)
          rect('#29241e75', 18, 47, 22, 145)
          rect('#17141188', 28, 36, 92, 34)
          for (const u of [29, 62, 96]) rect(k === 2 ? '#4b3930' : '#ded4bd', u, 42, 4, 164)
          for (const v of [85, 173]) rect('#c5b9a7', 21, v, 96, 4)
          c.restore()
          {
            rect('#3e332681', 11, 207, 106, 14)
            rect('#ddc9ac', 10, 194, 108, 12)
            rect('#fff3da', 9, 192, 110, 4)
            if (k === 1 || k === 2) {
              for (let j = 10; j < 118; j += 6) rect('#463d34', j, 157, 2, 36)
              for (const y of [155, 165, 181]) rect('#3d3731', 9, y, 110, 4)
            }
            rect('#614b3a65', 0, 239, 128, 17)
            rect('#e7d4b6', 0, 245, 128, 8)
            rect('#fff1da', 0, 245, 128, 2)
          }
          c.restore()
        }
      }
      c.restore()
    }
  })
  const mat = new T.MeshLambertMaterial({ map: atlas, vertexColors: true, side: T.DoubleSide })
  mat.onBeforeCompile = (s) => {
    s.vertexShader =
      'attribute float tile; varying float vTile;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTile=tile;')
    s.fragmentShader =
      'varying float vTile;\n' +
      s.fragmentShader.replace(
        '#include <map_fragment>',
        `
      float id=floor(vTile+.5);
      vec2 cell=vec2(mod(id,4.),1.-floor(id/4.));
      vec2 uv=(cell+mix(vec2(.005),vec2(.995),fract(vMapUv)))*vec2(.25,.5);
      vec2 scale=vec2(.25,.5);
      diffuseColor*=textureGrad(map,uv,dFdx(vMapUv)*scale,dFdy(vMapUv)*scale);`
      )
  }
  return mat
}

class Tile {
  p: number[] = []
  tint: number[] = []
  uv: number[] = []
  id: number[] = []
  ix: number[] = []
  vertex(p: P, u: number, v: number, k: number, color: T.Color) {
    this.p.push(p.x, p.y, p.z)
    this.tint.push(color.r, color.g, color.b)
    this.uv.push(u, v)
    this.id.push(k)
  }
  facade(
    a: P,
    b: P,
    low: number,
    high: number,
    u: number,
    v: number,
    k: number,
    color: T.Color,
    ao: number,
    row = 0
  ) {
    const i = this.id.length
    const shade = color.clone().multiplyScalar(ao)
    this.vertex(new V(a.x, low, a.z), 0, row, k, shade)
    this.vertex(new V(b.x, low, b.z), u, row, k, shade)
    this.vertex(new V(b.x, high, b.z), u, row + v, k, color)
    this.vertex(new V(a.x, high, a.z), 0, row + v, k, color)
    this.ix.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  mesh(mat: T.Material) {
    const g = new T.BufferGeometry()
    for (const [key, buf, n] of [
      ['position', this.p, 3],
      ['uv', this.uv, 2],
      ['color', this.tint, 3],
      ['tile', this.id, 1],
    ] as const)
      g.setAttribute(key, new T.Float32BufferAttribute(buf, n))
    g.setIndex(this.ix)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    const m = new T.Mesh(g, mat)
    m.castShadow = m.receiveShadow = true
    return m
  }
}

type Box = (p: P, a: number, w: number, h: number, l: number, col: string) => void
export function districtMeshes(
  scene: T.Scene,
  { plan, map, fronts }: District,
  detail: (sector: number) => Box,
  leaf: (x: number, y: number, z: number, h: number) => void
) {
  const [x0, yn, w, h] = plan.bounds
  const mesh = new T.PlaneGeometry(w, h, plan.terrain[0].length - 1, plan.terrain.length - 1)
  mesh.rotateX(-Math.PI / 2)
  const pos = mesh.getAttribute('position')
  let i = 0
  for (const row of plan.terrain) for (const y of row) pos.setY(i++, y * 0.1)
  mesh.computeVertexNormals()
  // Shade only the mapped sea. Derivatives filter out glints at overview scale.
  const ground = new T.MeshLambertMaterial({ map })
  ground.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
#include <map_fragment>
vec3 shoreColor=diffuseColor.rgb;
float sea=smoothstep(.038,.083,shoreColor.g-shoreColor.r)*smoothstep(.058,.142,shoreColor.b-shoreColor.r);
vec2 east=vMapUv*vec2(${w.toFixed(1)},${h.toFixed(1)});
float wave=sin(east.y*.94+sin(.28*east.x+.6*east.y)+sin(.62*east.y-.36*east.x));
float chop=sin(east.y*3.4-east.x*.58+wave*4.);
float little=1.-smoothstep(.35,2.8,fwidth(east.y));
float bright=pow(max(0.,.56*wave+.44*chop),6.)*little;
vec3 bay=shoreColor+vec3(.013)*wave*(.14+.86*little)+vec3(.28,.34,.37)*bright;
diffuseColor.rgb=mix(shoreColor,bay,sea);
`
    )
  }
  const base = new T.Mesh(mesh, ground)
  base.position.set(x0 + w / 2, 0, h / 2 - yn)
  base.receiveShadow = true
  scene.add(base)
  const details = architecture(scene, fronts)
  const atlas = facades(),
    tiles = new Map<string, Tile>()
  const roofColors = [
    '#baa991',
    '#d6cbc1',
    '#97897c',
    '#deba99',
    '#a68f7c',
    '#d3c7ae',
    '#e1daca',
    '#ba9271',
  ]
  const stone = ['#fffcec', '#faf7ee', '#eddfcf', '#ebeff0', '#fff', '#edd2b1', '#e8e2d5']
  for (const [id, k, near, top, height, ends, xy, triangles] of plan.blocks) {
    const pts: P[] = []
    for (let i = 0; i < xy.length; i += 2) pts.push(new V(xy[i] * 0.1, top, -xy[i + 1] * 0.1))
    const key = Math.floor(pts[0].x / 240) + '/' + Math.floor(pts[0].z / 240)
    if (!tiles.has(key)) tiles.set(key, new Tile())
    const t = tiles.get(key)!
    const start = t.id.length,
      roof = new T.Color(roofColors[id % 8])
    for (const p of pts) t.vertex(p, p.x / 19, p.z / 29, 7, roof)
    for (const j of triangles) t.ix.push(start + j)
    const tint = new T.Color(stone[id % 7])
    const stories = Math.max(1, Math.round(height / 3.6))
    const plinth = top - height
    let begin = 0
    for (const end of ends) {
      for (let j = begin; j < end; j++) {
        const a = pts[j],
          b = pts[j === end - 1 ? begin : j + 1],
          len = a.distanceTo(b)
        if (len < 0.15) continue
        const bays = Math.max(1, Math.round(len / (k >= 4 ? 3.75 : 3.19)))
        const shops = k < 4 && near < 110 && stories >= 3 && len > 6
        const low = shops ? plinth + 4.12 : plinth
        const frontage = (id + Math.floor(id / 7)) % 4
        if (shops) t.facade(a, b, plinth, low, bays / 4, 0.25, 6, tint, 0.56, frontage * 0.25)
        t.facade(a, b, plinth - 34, plinth, bays / 4, 2, 7, tint, 0.41)
        t.facade(
          a,
          b,
          low,
          top,
          bays / 4,
          (stories - Number(shops)) / 4,
          k,
          tint,
          near < 130 ? 0.65 : 0.76
        )
        if (near > 56 || begin > 0 || len < 3.7) continue
        // A true offset for sills, iron balconies and the shade under the cornice.
        const mid = a.clone().lerp(b, 0.5)
        const yaw = Math.atan2(b.x - a.x, b.z - a.z)
        const bx = detail(100 + Math.floor(mid.x / 170) * 30 + Math.floor(mid.z / 170) + 650)
        const along = b.clone().sub(a).normalize(),
          // Survey rings run CCW in east/north. Conversion to Three flips north.
          outward = new V(-along.z, 0, along.x)
        function ledge(y: number, d: number, w: number, h: number, l: number, col: string, x = 0) {
          bx(mid.clone().setY(y).addScaledVector(outward, d).addScaledVector(along, x), yaw, w, h, l, col)
        }
        ledge(top - 0.2, 0.12, 0.56, 0.32, len + 0.14, '#e6d7bf')
        ledge(top - 0.52, 0.12, 0.32, 0.19, len, '#8e7861')
        if (!shops) continue
        ledge(low - 0.24, 0.17, 0.54, 0.29, len, '#d5c5ac')
        // Detailed galleries and shop arches are now fitted to the outer
        // skin by the Blender kit. Retain the continuous cornice beneath.
        ledge(low - 0.36, 0.091, 0.29, 0.085, len, '#836f58')
        for (let j = 1; j < stories - 1; j += 2) {
          ledge(low + ((top - low) * j) / (stories - 1) - 0.075, 0.09, 0.31, 0.115, len, '#dcc6a6')
        }
      }
      begin = end
    }
  }
  const cells = [...tiles.values()].map((t) => t.mesh(atlas))
  scene.add(...cells)
  for (const [x, y, z, h] of plan.trees) leaf(x, z, -y, h)
  return (eye: P, map: boolean) => {
    details(eye, map)
    for (const cell of cells) {
      const s = cell.geometry.boundingSphere!
      const distance = eye.distanceTo(s.center) - s.radius
      cell.visible = map || distance < 910
      cell.castShadow = !map && distance < 260
    }
  }
}
