// Recover the four inputs for pack.mjs from a clean checkout of the offline replay.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const bundle = new URL('../../output/race/Baku-2026.html', import.meta.url);
const build = new URL('../build/', import.meta.url);
const html = readFileSync(bundle, 'utf8');
const inputs = { data: 'race.json', track: 'track.json', geometry: 'scene.gz', telemetry: 'telemetry.gz' };
mkdirSync(build, { recursive: true });

for (const [id, filename] of Object.entries(inputs)) {
  const target = new URL(filename, build);
  if (existsSync(target)) continue;
  const tag = 'id="' + id + '">';
  const start = html.indexOf(tag);
  const end = html.indexOf('</script>', start);
  if (start < 0 || end < 0) throw new Error('Missing embedded data for ' + filename);
  const body = html.slice(start + tag.length, end);
  const encoding = filename.endsWith('.gz') ? 'base64' : 'utf8';
  if (encoding === 'utf8') JSON.parse(body);
  writeFileSync(target, body, { encoding, flag: 'wx' });
  console.log('Restored ' + filename);
}
