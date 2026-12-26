// Offline bridge for Blender builds without an EXT_meshopt_compression importer.
// The browser continues to use the smaller upstream assets without modification.
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const base = path.join(root, 'public/models/cars'),
  out = path.join(root, '.cache/editor')
const read = (name) => fs.readFileSync(path.join(base, name))
const entries = JSON.parse(read('teams.json'))
fs.mkdirSync(out, { recursive: true })
const ext = 'EXT_meshopt_compression'
const pad = (b, p = 0) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, p)])
const u32 = (x) => {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(x)
  return b
}
const rgb = (hex) =>
  hex
    .substring(1)
    .match(/../g)
    .map((c) => parseInt(c, 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)))
await MeshoptDecoder.ready
for (const n of process.argv.slice(2)) {
  const e = entries[n]
  if (!e || e.numberPatch)
    throw Error('Choose an entry with original static UV maps. No. 31 is painted by the player.')
  const bytes = read(e.team + '_lod0.glb')
  const end = 20 + bytes.readUInt32LE(12),
    data = JSON.parse(bytes.subarray(20, end))
  const bin = bytes.subarray(end + 8)
  const parts = []
  let offset = 0
  function append(stream) {
    const start = offset,
      b = pad(stream)
    parts.push(b)
    offset += b.length
    return start
  }
  for (const view of data.bufferViews) {
    const encoded = view.extensions?.[ext]
    let stream
    if (encoded) {
      stream = Buffer.alloc(view.byteLength)
      if (encoded.count * encoded.byteStride !== view.byteLength) throw Error('Inconsistent mesh buffer')
      const i = encoded.byteOffset ?? 0
      MeshoptDecoder.decodeGltfBuffer(
        stream,
        encoded.count,
        encoded.byteStride,
        bin.subarray(i, i + encoded.byteLength),
        encoded.mode,
        encoded.filter
      )
      delete view.extensions[ext]
      if (!Object.keys(view.extensions).length) delete view.extensions
    } else {
      if (view.buffer !== 0) throw Error('Unrecognised source buffer')
      const i = view.byteOffset ?? 0
      stream = bin.subarray(i, i + view.byteLength)
    }
    view.buffer = 0
    view.byteOffset = append(stream)
  }
  function texture(file) {
    const b = read(file),
      bufferView = data.bufferViews.length
    data.bufferViews.push({ buffer: 0, byteOffset: append(b), byteLength: b.length })
    const source = data.images.push({ name: file, mimeType: 'image/webp', bufferView }) - 1
    const index = data.textures.push({ extensions: { EXT_texture_webp: { source } } }) - 1
    return { index }
  }
  const livery = texture(e.livery),
    helmet = texture(e.helmet),
    tyre = texture('medium.webp')
  for (const m of data.materials) {
    const p = (m.pbrMetallicRoughness ??= {})
    const tex = m.name.startsWith('M_Livery')
      ? livery
      : m.name === 'M_Helmet'
        ? helmet
        : m.name.startsWith('M_TyreWall')
          ? tyre
          : null
    if (tex) {
      p.baseColorFactor = [1, 1, 1, 1]
      p.baseColorTexture = tex
    }
    const color =
      m.name === 'M_Suit'
        ? e.suit
        : m.name === 'M_Glove'
          ? e.glove
          : m.name === 'M_TCam'
            ? e.tcam === 'yellow'
              ? '#e6f000'
              : '#0b0b0c'
            : undefined
    if (color) p.baseColorFactor = [...rgb(color), 1]
  }
  data.buffers = [{ byteLength: offset }]
  for (const name of ['extensionsRequired', 'extensionsUsed'])
    data[name] = data[name].filter((x) => x !== ext)
  const body = pad(Buffer.from(JSON.stringify(data)), 32)
  const result = Buffer.concat([
    Buffer.from('glTF'),
    u32(2),
    u32(body.length + offset + 28),
    u32(body.length),
    Buffer.from('JSON'),
    body,
    u32(offset),
    Buffer.from('BIN\0'),
    ...parts,
  ])
  fs.writeFileSync(path.join(out, n + '.glb'), result)
  console.log(n, e.team, result.length)
}
