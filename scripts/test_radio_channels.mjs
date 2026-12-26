// Exhaustively verify camera choices independent of WebGL, the archive UI or network.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { raceSeconds, closestTransmission, tune, schedule, radioTime, destination } from '../src/radio-channel.ts'
const read = name => JSON.parse(readFileSync(new URL('../'+name, import.meta.url), 'utf8'))
const race = read('public/data/race.json')
const {clips} = read('src/radio-data.json')
const feed = read('scripts/radio-broadcast.json')
const cameras = [...readFileSync(new URL('../src/scene.ts',import.meta.url),'utf8')
  .split('export const cameraNames = {')[1].split('}')[0].matchAll(/^\s*(\w+):/gm)].map(m=>m[1])
assert.equal(cameras.length,12)
const during = clips.filter(c => c.at>=0 && c.at<race.duration)
const tvOnly = during.filter(c => Object.hasOwn(feed, c.file))
assert.equal(during.length,23)
assert.equal(tvOnly.length,14)
let checked = 0
for(const driver of race.drivers){
  const personal = during.filter(c=>c.n===driver.n)
  for(const camera of cameras) {
    const channel = tune(camera,driver.n)
    const playlist = schedule(clips,channel,race.duration)
    assert.deepEqual(playlist,camera==='tv'?tvOnly:personal)
    for (const clip of during) {
      const at = camera === 'tv' ? clip.at : clip.recorded
      const atMid = at+clip.length/2
      const audible = playlist.filter(c=>atMid>=radioTime(c,channel)&&atMid<radioTime(c,channel)+c.length)
      const expected = camera==='tv'?!!feed[clip.file]:clip.n===driver.n
      assert.deepEqual(audible,expected?[clip]:[])
      const racer = race.drivers.find(d=>d.n===clip.n)
      const target = destination(clip,channel,racer.end)
      assert.equal(target.tv,!!clip.coverage && (camera==='tv' || clip.recorded>=racer.end))
      assert.equal(target.at, target.tv?clip.at:clip.recorded)
      if (target.stopped) assert.equal(target.tv,true)
      checked++
    }
  }
}
console.log('PASS',checked,'timed camera / driver cases including empty driver channels, TV, DNF and archive jumps')


for(const text of ['44:05','44：05','00:44:05','2645','2645.000']) assert.equal(raceSeconds(text,race.duration),2645)
assert.equal(raceSeconds('0:44:04.930',race.duration),2644.93)
assert.equal(raceSeconds('1:26:15.930',race.duration),5175.93)
for(const text of ['','40:67','00:90:12','99:00','00:00:00.0001','-1','Infinity','44:','8:5','NaN']) assert.equal(raceSeconds(text,race.duration),undefined)
assert.equal(closestTransmission([],16,2551),undefined)
for(const ch of ['tv',...race.drivers.map(d=>d.n)]){
  const pool=schedule(clips,ch,race.duration)
  for (const c of pool){
    const start=radioTime(c,ch)
    for(const t of [start,start+c.length/2,start+c.length-0.001]){
      assert.equal(closestTransmission(pool,ch,t),c)
      assert.equal(raceSeconds(t.toFixed(3),race.duration),Number(t.toFixed(3)))
    }
  }
}
const rus=schedule(clips,63,race.duration)
assert.equal(closestTransmission(rus,63,2551).recorded,2644.93)
assert.equal(closestTransmission(rus,63,5178).recorded,5175.93)
console.log('PASS replay clock parsing and transmission lookup across 23 driver and 14 TV intervals')
