import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { asset, json, Driver } from './data'

// Opt-in licensed asset adapter. Never infer permission from a URL.
type Slot = { file: string; rights: string; maps?: Record<string, string> }
export async function replacements(drivers: Driver[]) {
  const manifest = await json<Record<string, Slot>>('models/overrides.json')
  const files = new Map<string, Promise<T.Group>>()
  const decoder = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  async function read(path: string) {
    if (!/^[A-Za-z0-9_./-]+$/.test(path) || path.includes('..') || path.startsWith('/'))
      throw Error('Invalid model path')
    return asset('models/' + path)
  }
  return Promise.all(
    drivers.map(async (d) => {
      const item = manifest[d.n] || manifest[d.team]
      if (!item) return null
      if (!item.rights?.trim()) throw Error('Missing permission note for ' + d.code)
      if (!files.has(item.file))
        files.set(
          item.file,
          read(item.file)
            .then((buf) => decoder.parseAsync(buf, './models/'))
            .then((g) => g.scene)
        )
      const g = (await files.get(item.file)!).clone()
      const maps = new Map<string, T.Texture>()
      for (const [name, path] of Object.entries(item.maps || {})) {
        const tex = new T.Texture(await createImageBitmap(new Blob([await read(path)])))
        tex.flipY = false
        tex.colorSpace = T.SRGBColorSpace
        tex.needsUpdate = true
        maps.set(name, tex)
      }
      g.traverse((o) => {
        if (o instanceof T.Mesh && maps.has(o.material.name)) {
          o.material = o.material.clone()
          o.material.map = maps.get(o.material.name)
          o.material.color.set('#fff')
        }
      })
      return g
    })
  )
}
