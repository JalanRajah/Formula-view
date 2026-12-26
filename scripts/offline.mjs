// Build a self-contained, file:// safe player. Use the browser gzip decoder
// to avoid carrying a second decompression library in the release.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
const read = (p) => readFileSync('dist/' + p)
let html = read('index.html').toString()
const js = read(html.match(/src="\/?(assets\/[^"]+.js)"/)[1]).toString()
const css = read(html.match(/href="\/?(assets\/[^"]+.css)"/)[1])
  .toString()
  .replace(
    /url\(\/?(assets\/[^)]+)\)/g,
    (_, file) =>
      'url(data:font/' + file.split('.').at(-1) + ';base64,' + read(file).toString('base64') + ')'
  )
const files = [
  ...(existsSync('dist/models/cars')
    ? readdirSync('dist/models/cars').map((f) => 'models/cars/' + f)
    : []),
  ...['white_sandstone_bricks', 'clean_asphalt']
    .flatMap((n) => ['', '_nor'].map((s) => 'surfaces/' + n + s + '.jpg'))
    .filter((name) => existsSync('dist/' + name)),
  'data/race.json',
  'data/track.json',
  'data/streets.json',
  'data/fronts.json',
  'data/fence.json',
  'data/surface.bin.gz',
  'models/fronts.glb',
  'models/course.glb',
  'surfaces/district.jpg',
  'surfaces/spectators.webp',
  'models/service.glb',
  'data/telemetry.bin',
  'models/formula.glb',
  'models/field.glb',
  'models/boulevard.glb',
  'models/overrides.json',
  'audio/overrides.json',
  ...['motors.bin', 'motors.json', 'engine.json', 'drive.bin', 'drive.json', 'baku.worklet.js']
    .map((name) => 'audio/' + name)
    .filter((name) => existsSync('dist/' + name)),
]
for (const folder of ['models', 'audio']) {
  for (const slot of Object.values(JSON.parse(read(folder + '/overrides.json')))) {
    if (!slot.rights?.trim()) throw new Error('Missing rights for ' + slot.file)
    for (const file of [slot.file, ...Object.values(slot.maps || {})]) {
      if (!/^[a-zA-Z0-9_./-]+$/.test(file) || file.includes('..') || file.startsWith('/'))
        throw new Error('Invalid asset path')
      files.push(folder + '/' + file)
    }
  }
}
const assets = Object.fromEntries(
  files.map((f) => [f, gzipSync(read(f), { level: 9 }).toString('base64')])
)
html = html
  .replace(/<script type="module"[^>]*><\/script>/, '')
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css + '</style>')
html = html.replace(
  '</body>',
  () =>
    '<script>window.BAKU=' +
    JSON.stringify(assets) +
    '</script>\n<script type="module">' +
    js.replaceAll('</script', '<\\/script') +
    '</script>\n<!--\n' +
    read('NOTICE.txt').toString().replaceAll('-->', '-- >') +
    '\n-->\n</body>'
)
mkdirSync('media', { recursive: true })
writeFileSync('media/Baku-26.html', html)
console.log('Saved media/Baku-26.html', Buffer.byteLength(html), 'bytes')
