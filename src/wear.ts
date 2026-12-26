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
// The multi-lane histogram retains shoulders on both sides of the main line.
vec4 fieldRoad=texture2D(trackField,vec2(.5+dRoad*.05,alongRoad/6003.));
float wheelMask=fieldRoad.r;
float brakeMask=fieldRoad.g;
float pxFade=1.-smoothstep(.065,.47,pxRoad);
float shoulder=1.-smoothstep(.07,1.3,toWall);
float wallAO=1.-smoothstep(.0,.44,toWall);
float dustRoad=texture2D(rubber,vec2(fract(.067*dRoad+alongRoad*.0007),alongRoad*.048)).g;
float stripeRoad=smoothstep(.035,.16,dustRoad);
float modRoad=clamp(.78+.31*stripeRoad+1.36*(laneStreak-.112),.61,1.26);
float tyreHeat=(.214*wheelMask+.11*fieldRoad.a+.191*brakeMask)*modRoad;
float roadHeat=roadData.z<0.?0.:tyreHeat*mix(.61,1.,sqrt(elapsedWear));
float look=.973+.148*(mixLane-.5)+.057*patchMix+.81*(gRoad-.12)+.62*(laneStreak-.107);
look*=1.-.39*seamRoad-.13*shoulder-.39*wallAO;
look*=1.-roadHeat;
// Close-range residue on the cold shoulder. Fade it out before it can alias.
vec2 rs=vec2(dRoad,alongRoad);
vec2 grit=rs*vec2(31.,16.);
vec2 qGrit=fract(grit)-.5;
vec3 hGrit=fract(floor(grit).xyx*.1031);
hGrit+=dot(hGrit,hGrit.yzx+33.33);
float seedGrit=fract((hGrit.x+hGrit.y)*hGrit.z);
float pickGrit=smoothstep(.957,.994,seedGrit)*smoothstep(1.48,3.85,abs(offRoad));
float marble=(1.-smoothstep(.12,.36,length(qGrit)))*pickGrit;
look*=1.-.78*marble*(1.-smoothstep(.007,.044,pxRoad));
float ripple=sin(alongRoad*.054)*.006+sin(alongRoad*3.2)*.004;
float repair=abs(fract((dRoad+ripple+sin(alongRoad*.186)*.057)*.287)-.32);
look*=1.-.14*(1.-smoothstep(.001,.006+pxRoad*.1,repair))*pxFade;
vec3 grainRoad=texture2D(rubber,vMapUv*.25+vec2(.083,.16)).rgb;
diffuseColor.rgb*=vec3(.956,.968,.99)+grainRoad*5.4;
diffuseColor.rgb*=clamp(look,.255,1.34)*(1.-fieldRoad.b*.148);
`
