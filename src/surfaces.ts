import { roadSurface } from './wear'
import * as T from 'three'
import { asset } from './data'
const sources = ['white_sandstone_bricks', 'clean_asphalt']
const scanned = new Map<string, T.Texture>()
// Street-space field is sampled in metres. It is raw data, not an sRGB map.
export const elapsedWear = { value: 0 }
async function surfaceField() {
  const bytes = await asset('data/surface.bin.gz')
  const view = new Uint8Array(bytes)
  const raw =
    view[0] === 31 && view[1] === 139
      ? await new Response(
          new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
        ).arrayBuffer()
      : bytes
  if (raw.byteLength !== 160 * 3072 * 4) throw new Error('Unexpected Baku road field dimensions')
  const tex = new T.DataTexture(new Uint8Array(raw), 160, 3072, T.RGBAFormat)
  tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  scanned.set('field', tex)
}
export async function loadSurfaces() {
  const field = surfaceField()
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
  await field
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
    normalScale: new T.Vector2(0.51, 0.51),
    roughness: 0.81,
    side: T.DoubleSide,
  })
  asphalt.onBeforeCompile = (shader) => {
    shader.uniforms.rubber = { value: rubber }
    shader.uniforms.trackField = { value: scanned.get('field') }
    shader.uniforms.elapsedWear = elapsedWear
    shader.vertexShader =
      'attribute vec4 aRoad;varying vec4 roadData;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nroadData=aRoad;')
    shader.fragmentShader =
      'uniform sampler2D rubber; uniform sampler2D trackField; uniform float elapsedWear; varying vec4 roadData;\n' +
      shader.fragmentShader
        // Feather the sun's moving shadow-map edge instead of a hard cut across the road.
        .replace(
          '#include <shadowmap_pars_fragment>',
          T.ShaderChunk.shadowmap_pars_fragment.replace(
            'shadowCoord.xyz /= shadowCoord.w;',
            `shadowCoord.xyz /= shadowCoord.w;
        vec2 edgeSS=abs(shadowCoord.xy-.5);
        shadowIntensity*=1.-smoothstep(.35,.49,max(edgeSS.x,edgeSS.y));`
          )
        )
        .replace('#include <map_fragment>', roadSurface)
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor-.25*roadHeat,.56,1.);'
        )
  }
  materials.set('asphalt', asphalt)
}
