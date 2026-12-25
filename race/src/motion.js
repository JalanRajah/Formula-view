import * as T from 'three';
import {gunzipSync} from 'three/addons/libs/fflate.module.js';
import {bytes,scene} from './graphics.js';
const $=id=>document.getElementById(id);
export const race=JSON.parse($('data').textContent),grid=race.grid,route=JSON.parse($('track').textContent);
const {count,rate}=race,buf=gunzipSync(bytes(atob($('telemetry').textContent)));
const V=T.Vector3,up=new V(0,1,0),axis=new T.Matrix4();
const fb=(x,a,b)=>Math.min(b,Math.max(a,x)),mix=(a,b,t)=>a+(b-a)*t;
export const length=6003,mod=s=>((s%length)+length)%length;
export const turns=[302,632,1510,1735,2078,2128,2526,2728,2770,2806,2841,2882,3285,3491,3743,4101,4325,4534,4687,5025];
const points=route.map(p=>new V(p[0],p[2],-p[1]));
function hermite(a,b,c,d,f){return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)))}
function center(s){
  const ix=mod(s)/3,i=Math.floor(ix),f=ix-i,l=points.length;
  const a=points[(i+l-1)%l],b=points[i],c=points[(i+1)%l],d=points[(i+2)%l];
  return new V(hermite(a.x,b.x,c.x,d.x,f),hermite(a.y,b.y,c.y,d.y,f),hermite(a.z,b.z,c.z,d.z,f))
}
function dir(s,span=2.3){return center(s+span).sub(center(s-span)).normalize()}
function at(s,l=0,h=0){
  const p=center(s);if(l)p.addScaledVector(dir(s).cross(up),-l);
  p.y+=h;return p
}
grid.forEach((d,i)=>{
  const offset=buf.byteOffset+i*count*7;
  let accum=0;
  const dx=new Int16Array(buf.buffer.slice(offset,offset+2*count));
  d.dist=new Float64Array(count);
  for(let j=0;j<count;j++)d.dist[j]=(accum+=dx[j])*.05;
  [d.lateral,d.sp,d.gears,d.accel,d.rpm]=Array.from({length:5},(_,k)=>new Uint8Array(buf.buffer,offset+count*(k+2),count));
  d.i=i;d.p=new V();d.fwd=new V()
});
export function lapAt(d,t){
  let lo=0,hi=d.laps.length;
  while(lo<hi){const m=(lo+hi)>>1;if(d.laps[m]>t)hi=m;else lo=m+1}
  return Math.min(51,lo+1)
}
export function timeAt(d,s){
  let min=0,max=count-1;
  if(d.dist[0]>=s)return 0;
  while(min+1<max){const m=(min+max)>>1;if(d.dist[m]>s)max=m;else min=m}
  return (min+(s-d.dist[min])/(d.dist[max]-d.dist[min]||1))/rate
}
function read(d,t){
  const a=fb(t*rate,0,count-2.001),k=Math.floor(a),f=a-k;
  const interp=x=>hermite(x[Math.max(k-1,0)],x[k],x[k+1],x[k+2],f);
  d.s=interp(d.dist);d.l=fb((interp(d.lateral)-30)/10,-3.7,18.6);
  d.lap=lapAt(d,t);d.retired=d.out&&t>=d.end;d.done=!d.out&&t>=d.end;
  const j=Math.round(a),g=d.gears[j];
  d.speed=d.retired||t<.2?0:Math.round(mix(d.sp[k]+((d.gears[k]&32)*8),d.sp[k+1]+((d.gears[k+1]&32)*8),f));
  d.gear=g&15;d.gas=fb(d.accel[j]/100,0,1);d.brake=(g&16)!==0;d.rev=d.rpm[j]*64;
  d.pit=d.l>8;d.tyre=d.tyres.filter(q=>q[0]<=d.lap).at(-1)[1];
  d.p.copy(at(d.s,d.l,.029));
  const lean=fb((d.lateral[k+2]-d.lateral[Math.max(0,k-2)])*.125/(d.speed/3.6+1),-.125,.125);
  d.fwd.copy(dir(d.s)).applyAxisAngle(up,lean)
}
export function initView(){
  const view=scene($('view'),grid);
  const {camera,cars}=view;
  const cm=new V(),target=new V(),aft=new V();
  function frame(t,index,mode,cover,pan){
    const d=grid[index];
    for(const o of grid){
      read(o,t);
      const car=cars[o.i],carObj=car.item;
      const age=t-o.end;
      carObj.visible=age<(o.out?6:2.65)||o===d;
      if(!carObj.visible)continue;
      carObj.position.copy(o.p);carObj.quaternion.setFromRotationMatrix(axis.lookAt(o.p,aft.copy(o.p).add(o.fwd),up));
      const bend=dir(o.s-3).cross(dir(o.s+4)).y;
      for(const {mes,front} of car.rollers){
        mes.geometry=car.wheels[front][o.tyre]||car.wheels[front].M;
        mes.rotation.x=-o.s/.361;mes.rotation.y=front?bend*.49:0
      }
    }
    const s=d.s,x=mod(s),narrow=x>2470&&x<2940;
    let fov=47;
    const aspect=camera.aspect;
    if(cover){
      cm.copy(d.p).add(new V(8.6,1.68,5.25));
      target.copy(d.p).add(new V(-.38,.77,2.06));
      fov=aspect<.88?58:Math.max(35.5,58/aspect);
      if(aspect<.88){cm.add(new V(1,1.38,-.4));target.copy(d.p).add(new V(-.52,-1.39,0))}
    }else if(mode===0){
      // Trackside cameras are fixed through each shot. Use shorter shots in the old city.
      let distance=96,where=0,side=0,height=0;
      if(d.l>5){where=s+16;side=15;height=6.8}
      else if(t<4.8&&x<231){where=236;side=-7;height=6.45}
      else if(x>202&&x<308&&d.l<7){where=314;side=-10.8;height=9.7}
      else if(x>5710&&x<5964){where=5973;side=-7.67;height=4.8}
      else if(x>=5964||x<66){where=89;side=-7.68;height=4.38}
      else{
        distance=narrow?45:143;
        let nr=Math.floor((s+12)/distance)+1;
        where=nr*distance;
        side=((nr%2)?1:-1)*(narrow?2.55:2.88);
        height=narrow?5.3:4.68;
        let near=turns.find(k=>x<k+26&&x>k-(narrow?31:65));
        if(near){
          where=near+32;side=(dir(near-12).cross(dir(near+12)).y>0?-1:1)*(narrow?2.98:3.58);
          height=8.22
        }
      }
      cm.copy(at(where,side,height));
      const dist=cm.distanceTo(d.p);
      target.copy(d.p).addScaledVector(d.fwd,Math.min(2.4,dist*.026));target.y+=.74;
      fov=fb(2*Math.atan((5.1+dist*.041)/Math.max(1,dist))*57.29578,8,50);
      if(t<4.8)fov+=2.3;
      // Where there is a bend or a gantry between the car and the fixed camera, switch to a crane shot.
      const gap=mod(where-s);
      if(gap<260){
        let blocked=false;
        for(const b of [116,535,964,1428,1860,2270,2661,3100,3620,3950,4210,4850,5330,5630,5890]){
          const f=mod(b-s)/gap;
          if(f>=0&&f<=1&&mix(target.y,cm.y,f)-center(b).y>4.55)blocked=true
        }
        if(blocked)cm.y=center(where).y+4.27;
        if((gap>34&&at(s+gap*.5).distanceTo(cm.clone().lerp(d.p,.5))>(narrow?3.8:6.2))&&d.l<7&&!(t<4.8&&x<220)){
          cm.copy(at(s+10,narrow?-3.25:-5.15,10));
          target.copy(d.p).addScaledVector(d.fwd,1.5);fov=50
        }
      }
    }else if(mode===1){
      cm.copy(at(s-8.83,d.l,2.94));target.copy(d.p).addScaledVector(d.fwd,4.35);target.y+=.75;
      fov=49+Math.min(8,d.speed*.023)
    }else if(mode===2||mode===3){
      const halo=mode===2;
      cm.copy(d.p).addScaledVector(d.fwd,halo?-.643:.219);cm.y+=halo?1.157:.843;
      target.copy(cm).addScaledVector(d.fwd,16);target.y-=halo?2.26:.61;
      fov=halo?71:76
    }else if(mode===4){
      cm.copy(at(s-7,d.l+10,57));target.copy(at(s+6,d.l,.85));fov=51
    }else{
      cm.copy(d.p).addScaledVector(d.fwd,6.63).addScaledVector(d.fwd.clone().cross(up),2.18);
      cm.y+=1.22;target.copy(d.p);target.y+=.64;fov=42
    }
    camera.position.copy(cm);camera.lookAt(target);
    if(!cover&&pan){camera.rotateY(pan.x);camera.rotateX(pan.y)}
    camera.fov=fb(fov*(aspect<1.28&&!cover?1.31:1),6,99);
    view.draw(d.p);
    return camera
  }
  return {frame,reduce:view.reduce}
}

