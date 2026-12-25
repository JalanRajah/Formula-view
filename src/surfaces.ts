import * as T from 'three'
import { asset } from './data'
const sources = ['white_sandstone_bricks', 'clean_asphalt']
const scanned = new Map<string, T.Texture>()
export async function loadSurfaces() {
  await Promise.all(
    sources.flatMap((name) =>
      ['', '_nor'].map(async (suffix) => {
        const bytes = await asset('surfaces/' + name + suffix + '.jpg')
        const img = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), {
          imageOrientation: 'flipY',
        })
        const tex = new T.Texture(img)
        tex.wrapS = tex.wrapT = T.RepeatWrapping
        tex.anisotropy = 4
        if (!suffix) tex.colorSpace = T.SRGBColorSpace
        const repeat = name === 'clean_asphalt' ? 4 : 1.8
        tex.repeat.set(repeat, repeat)
        tex.needsUpdate = true
        scanned.set(name + suffix, tex)
      })
    )
  )
}
export function useSurfaces(materials: Map<string, T.Material>) {
  if (!scanned.size) return
  const [stone, road] = sources
  const wall = new T.MeshStandardMaterial({
    color: 0xfff1e5,
    vertexColors: true,
    map: scanned.get(stone),
    normalMap: scanned.get(stone + '_nor'),
    normalScale: new T.Vector2(1.2, 1.2),
    side: T.DoubleSide,
    roughness: 0.92,
  })
  materials.set('stone', wall)
  const rubber = (materials.get('asphalt') as T.MeshLambertMaterial).map!
  const asphalt = new T.MeshStandardMaterial({
    map: scanned.get(road),
    vertexColors: true,
    normalMap: scanned.get(road + '_nor'),
    normalScale: new T.Vector2(0.38, 0.38),
    roughness: 0.81,
    side: T.DoubleSide,
  })
  asphalt.onBeforeCompile = (shader) => {
    shader.uniforms.rubber = { value: rubber }
    shader.fragmentShader =
      'uniform sampler2D rubber;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
       vec3 rubberTrack=texture2D(rubber,vMapUv*.25).rgb;
       diffuseColor.rgb *= vec3(.93,.94,.96) + 5.6 * rubberTrack;`
      )
  }
  materials.set('asphalt', asphalt)
}
