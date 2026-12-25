// Build a self-contained, file:// safe player. Use the browser gzip decoder
// to avoid carrying a second decompression library in the release.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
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
  'data/race.json',
  'data/track.json',
  'data/telemetry.bin',
  'models/formula.glb',
  'models/field.glb',
  'models/boulevard.glb',
  'models/overrides.json',
  'audio/overrides.json',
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
