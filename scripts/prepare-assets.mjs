// Resolve the fixed upstream dependency without running its build or adding it to this repository.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const local = process.env.BAKU_ASSET_SOURCE && resolve(process.env.BAKU_ASSET_SOURCE)
const origin = 'https://github.com/osadavc/vegas-gp-2026-replay.git'
process.chdir(root)
const { revision, files, outputs } = JSON.parse(readFileSync('scripts/assets.lock.json', 'utf8'))
const direct = Object.entries(files).filter(([, [src]]) => !src.startsWith('blender/env/city/') &&
  src !== 'blender/env/circuit/fence.py' && src !== 'src/engine/cars/merge.ts')
const expected = { ...Object.fromEntries(direct.map(([path, [, hash]]) => [path, hash])), ...outputs }

function verify(path, buffer, expectedHash) {
  if (createHash('sha256').update(buffer).digest('hex') !== expectedHash) {
    throw new Error(`SHA-256 mismatch for ${path}. Check the pinned source or move the modified file aside before retrying.`)
  }
  return buffer
}

function fetchFiles(cwd) {
  function git(...args) {
    execFileSync('git', ['-c', 'core.autocrlf=false', ...args], {
      cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, stdio: 'inherit',
    })
  }
  git('init', '--quiet')
  git('remote', 'add', 'origin', origin)
  git('config', 'remote.origin.promisor', 'true')
  git('config', 'remote.origin.partialclonefilter', 'blob:none')
  git('fetch', '--quiet', '--filter=blob:none', '--no-tags', '--depth=1', 'origin', revision)
  git('checkout', '--quiet', 'FETCH_HEAD', '--', ...new Set(Object.values(files).map(([src]) => src)))
}

function prepare(folder, missing) {
  const sources = new Map()
  for (const [path, hash] of Object.values(files)) {
    sources.set(path, verify(path, readFileSync(join(folder, path)), hash))
  }
  const ready = new Map(direct.map(([target, [src]]) => [target, sources.get(src)]))
  // Line ranges are 1-based, inclusive and valid only for the verified source revision above.
  function extract(file, ranges) {
    const lines = sources.get('blender/env/' + file).toString('utf8').split('\n')
    return ranges.map(([start, end]) =>
      lines.slice(start - 1, end).map(line => line.trimEnd()).join('\n')).join('\n\n')
  }
  const fence = 'scripts/vegas_kit/fence.py'
  const fronts = 'scripts/vegas_kit/fronts.py'
  ready.set(fence, readFileSync(fence + '.in', 'utf8') + extract('circuit/fence.py', [[21, 28]]) + '\n')
  ready.set(fronts, [
    readFileSync(fronts + '.in', 'utf8').trimEnd(),
    extract('city/kit.py', [
      [153, 158], [160, 169], [171, 176], [211, 215], [217, 229], [230, 233], [235, 241],
      [243, 251], [253, 263], [265, 274], [277, 281], [282, 284], [285, 288], [290, 303],
    ]),
    extract('city/parts.py', [[84, 92], [93, 94], [95, 95], [96, 96]]),
  ].join('\n\n') + '\n')
  ready.set('src/merge.ts', sources.get('src/engine/cars/merge.ts').toString('utf8')
    .replace('|^steering_wheel$', '|^(upperarm|forearm)_[LR]$|^steering_wheel$'))
  for (const [path, hash] of Object.entries(outputs)) verify(path, ready.get(path), hash)
  for (const path of missing) {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, ready.get(path), { flag: 'wx' })
  }
}

const missing = []
for (const [path, hash] of Object.entries(expected)) {
  if (existsSync(path)) verify(path, readFileSync(path), hash)
  else missing.push(path)
}
if (missing.length) {
  console.log(`Restoring ${missing.length} dependencies from ${local || revision} …`)
  mkdirSync('.cache', { recursive: true })
  const folder = local || mkdtempSync('.cache/upstream-')
  try {
    if (!local) fetchFiles(folder)
    prepare(folder, missing)
  } finally {
    if (!local) rmSync(folder, { recursive: true, force: true })
  }
}
console.log(`Verified ${Object.keys(expected).length} Baku replay dependencies.`)
