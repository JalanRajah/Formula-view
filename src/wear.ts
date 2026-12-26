import { L, type Road, type Trace, wrap } from './data'

// Same aggregation principle as the Vegas renderer. Smooth across the lap
// seam and wait until after the start. Exclude coasting in the pit lane,
// stopped cars and both SC periods, including the pit diversion.
export function wear(road: Road, traces: Trace[]) {
  const n = Math.round(L / 10)
  const sum = new Float64Array(n),
    brake = new Float64Array(n),
    count = new Float64Array(n)
  for (const tr of traces) {
    for (let i = Math.ceil(tr.hz * tr.d.cross[0]); i < tr.dist.length && i < tr.d.end * tr.hz; i++) {
      const time = i / tr.hz
      if (tr.speed[i] < 43 || tr.safety.some(([a, b]) => time >= a && time <= b)) continue
      const s = wrap(tr.dist[i]),
        d = tr.side[i] * 0.01
      if (Math.abs(d) > road.line[Math.floor(s)][3] - 0.5) continue
      const j = Math.round((s * n) / L) % n
      count[j]++
      sum[j] += d
      if (tr.brake[i] > 20) brake[j]++
    }
  }
  const value = (array: Float64Array) =>
    Array.from(sum, (_, i) => {
      let w = 0,
        v = 0
      for (let k = -2; k <= 2; k++) {
        const j = (i + k + n) % n,
          m = [4, 2, 1][Math.abs(k)]
        if (count[j]) {
          w += m
          v += (m * array[j]) / count[j]
        }
      }
      return w ? v / w : 0
    })
  const mid = value(sum),
    effort = value(brake)
  return (s: number, d: number, width: number, arr: number[]) => {
    const x = (wrap(s) * n) / L,
      i = Math.floor(x),
      j = (i + 1) % n
    const at = (a: number[]) => a[i] + (x - i) * (a[j] - a[i])
    arr.push(d, at(mid), width, at(effort))
  }
}

// For the asphalt material only. Vertical UV is longitudinal distance, so
// seams, rubber and repairs keep their scale even on a narrowing street.
export const roadSurface = `
#include <map_fragment>
float dRoad=roadData.x;
float alongRoad=vMapUv.y*4.25;
float pxRoad=max(fwidth(dRoad),.002);
float toWall=abs(roadData.z)-abs(dRoad);
float laneRoad=dRoad/3.42+.16;
float cutRoad=abs(fract(laneRoad)-.5)*3.42;
float seamRoad=(1.-smoothstep(.008,.018+pxRoad,cutRoad))*min(1.,.028/pxRoad);
float section=floor(alongRoad*.0063+floor(laneRoad)*.38);
float mixLane=fract(sin(7.17*floor(laneRoad)+section*33.21)*923.61);
float patchMix=smoothstep(.48,.52,fract(alongRoad*.01627+.12*floor(laneRoad)));
float gRoad=texture2D(rubber,vec2(fract(.31+dRoad*.042),alongRoad*.00179)).g;
float offRoad=dRoad-roadData.y;
float laneStreak=texture2D(rubber,vec2(.5+offRoad*.12,alongRoad*.0134)).r;
float tyreBand=abs(abs(offRoad)-.79);
float onRubber=exp(-.21*offRoad*offRoad);
float braking=roadData.w;
float tracks=exp(-2.1*tyreBand*tyreBand);
float mark=abs(fract(offRoad*.6+alongRoad*.00091)-.5);
float skids=(1.-smoothstep(.038,.082+pxRoad,mark))*onRubber*braking;
float localWear=onRubber*(.075+.11*braking)+tracks*(.097+.12*braking)+.135*skids;
float shoulder=1.-smoothstep(.07,1.1,toWall);
float wallAO=1.-smoothstep(.0,.45,toWall);
float look=1.00+.09*(mixLane-.5)+.021*patchMix+1.18*(gRoad-.12)+.61*(laneStreak-.107);
look*=1.-.26*seamRoad-.09*shoulder-.27*wallAO;
float roadHeat=roadData.z<0.?0.:localWear;
look*=1.-roadHeat;
vec3 grainRoad=texture2D(rubber,vMapUv*.25).rgb;
diffuseColor.rgb*=mix(vec3(.94,.96,.99),vec3(1.04,1.0,.95),.65)+grainRoad*5.8;
diffuseColor.rgb*=clamp(look,.31,1.44);
`
