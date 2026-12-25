import {race,grid,route,mod,length,turns,lapAt,timeAt,initView} from './motion.js';
const $=id=>document.getElementById(id);
const icon=(p,size=19)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+p+'</svg>';
const path=d=>'<path d="'+d+'"/>';
const fill=d=>'<path fill="currentColor" stroke="none" d="'+d+'"/>';
const play=icon(fill('M5 3L21 12 5 21Z')),pause=icon(fill('M5 4H10V20H5ZM14 4H19V20H14Z'));
const chequer=icon(path('M4 21V4M4 4Q8 1 13 4T21 4V15Q17 17 13 15T4 15')+fill('M5 5H9V9H5ZM9 9H13V14H9ZM13 5H17V10H13ZM17 10H21V15H17Z'));
const camIcon=icon(path('M3 6H15V18H3ZM15 10L21 7V17L15 14'));
const flag=icon(path('M5 21V4M5 5C10 0 14 9 21 4V14C13 19 11 10 5 15'));
const eye=path('M2 12Q12 -3 22 12Q12 27 2 12Z')+'<circle cx="12" cy="12" r="3"/>';
const mute=icon(path('M4 9H8L13 5V19L8 15H4ZM17 10L21 14M17 14L21 10'));
const sound=icon(path('M3 9H7L12 5V19L7 15H3ZM16 8Q20 12 16 16M19 5Q26 12 19 19'));
const icons={full:icon(path('M4 10V4H10M14 4H20V10M20 14V20H14M10 20H4V14')),audio:mute,
  info:icon('<circle cx="12" cy="12" r="9"/>'+path('M12 11V16M12 7.6V7.9')),hide:icon(eye+path('M3 3L21 21')),show:icon(eye),close:icon(path('M6 6L18 18M6 18L18 6')),
  prev:icon(fill('M6 5H8V19H6ZM18 5V19L8 12Z')),next:icon(fill('M16 5H18V19H16ZM6 5L16 12L6 19Z')),
  jump:flag+'<span class="btntxt">关键时刻</span>',collapse:icon(path('M6 15L12 9L18 15'),16),
  last:chequer+'最后一圈'};
for(const k in icons)$(k).innerHTML=icons[k];
const modes=['转播机位','尾随视角','车载视角','座舱视角','航拍视角','前方跟拍'];
const events=[
 [0,'发车 · 1 号弯',0,0],[53,'老城爬坡',0,2],[880,'斯特罗尔退赛',21,1],
 [2211,'塞恩斯首次进站',13,1],[3213,'阿尔本停在 6 号弯',11,1],[3254,'首次出动安全车',0,4],
 [3372,'领跑集团进站',0,1],[4049,'重启 · 1 号弯事故',8,4],[4129,'第二次出动安全车',0,0],[4174,'全场通过维修区',0,1],
 [4500,'第二次重启',7,1],[grid[0].laps[45],'最后五圈',0,0],[grid[0].laps[49],'最后一圈',7,2],[5871,'冲线对决',7,0]
];
const clamp=(a,l,h)=>Math.max(l,Math.min(h,a));
const finish=grid[0].end,end=Math.max(...grid.map(d=>d.end))+.35;
const fmt=t=>[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t%60)].map(x=>String(x).padStart(2,'0')).join(':');
let t=0,selected=0,mode=0,speed=1,cover=true,playing=false,clean=false,menu='',compare=false,order=grid.slice(),muted=true;
let pan={x:0,y:0},drag=null,view,dirty=true,frameTime=0,uiTime=0,low=0,ready=false;
const tyre={S:'#ff4b57',M:'#ffde4c',H:'#f2f4ff'};
const change=(el,val)=>{if(el.textContent!==String(val))el.textContent=val};
function map(id,staticMap){
  const canvas=$(id);canvas.width=800;canvas.height=310;
  const c=canvas.getContext('2d');
  const xy=([x,y])=>[30+(x+2000)*.318,153-y*.318];
  const pts=route.map(xy);
  c.lineJoin='round';c.lineCap='round';c.shadowColor='#030b19aa';c.shadowBlur=8;
  c.beginPath();pts.forEach(([x,y])=>c.lineTo(x,y));c.closePath();
  c.strokeStyle=staticMap?'#ffffffe0':'#111822';c.lineWidth=staticMap?6:20;c.stroke();
  if(!staticMap){c.strokeStyle='#f1f5ff';c.lineWidth=9;c.stroke()}
  c.shadowBlur=0;let [x,y]=pts[0];c.fillStyle='#ff3141';c.fillRect(x-4,y-15,8,30);
  if(staticMap)return;
  const image=c.getImageData(0,0,800,310);
  return d=>{
    c.putImageData(image,0,0);
    const expanded=$('map').classList.contains('expanded'),placed=[];
    for(const r of [...order.slice().reverse(),d]){
      if(r.retired)continue;
      const [x,y]=xy([r.p.x,-r.p.z]);
      c.beginPath();c.arc(x,y,r===d?17:9,0,Math.PI*2);c.fillStyle='#'+r.color;c.fill();
      c.lineWidth=r===d?6:2;c.strokeStyle=r===d?'#fff':'#0a1019';c.stroke()
    }
    if(expanded){
      c.font='bold 12px Arial';c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';
      for(const r of [d,...order.filter(x=>x!==d)]){
        if(r.retired)continue;
        const [x,y]=xy([r.p.x,-r.p.z]);let step=0,tx=clamp(x,30,770),ty;
        for(const offset of [-29,28,-51,50,-73,72]){
          ty=y+offset;
          if(ty<10||ty>300||placed.some(([a,b])=>Math.abs(a-tx)<49&&Math.abs(b-ty)<21))continue;
          placed.push([tx,ty]);step=1;break
        }
        if(!step)continue;
        c.lineWidth=1.35;c.strokeStyle='#'+r.color;c.beginPath();c.moveTo(x,y);c.lineTo(tx,ty);c.stroke();
        c.fillStyle=r===d?'#fff':'#060e19';c.fillRect(tx-22,ty-10,44,20);
        c.fillStyle=r===d?'#08111b':'#fff';c.fillText(r.id,tx,ty)
      }
    }
  }
}
map('route',true);const drawMap=map('mini',false);
function init(){
  view=initView();
  view.frame(0,0,0,true,pan);ready=true;
  $('start').innerHTML=play+'观看正赛';
  $('start').disabled=$('last').disabled=false;
  frameTime=performance.now();
  requestAnimationFrame(loop)
}
requestAnimationFrame(()=>requestAnimationFrame(init));


const leader=grid[0];
$('time').max=end;
for(const j of [0,3]){
  const marker=document.createElement('i');marker.style.left=race.sc[j][0]*100/end+'%';
  marker.style.width=(race.sc[j+2][0]-race.sc[j][0])*100/end+'%';$('marks').append(marker)
}
for(const [x] of events.slice(1)){
  const marker=document.createElement('b');marker.style.left=x*100/end+'%';$('marks').append(marker)
}
function setFollow(i){
  const d=grid[i];if(!d)return;
  if(d.out&&d.end<=t){t=Math.max(0,d.end-14)}
  selected=i;pan={x:0,y:0};dirty=true;uiTime=-Infinity;dismiss()
}
grid.forEach(d=>{
  const row=document.createElement('button');row.className='row';row.title=d.first+' '+d.name+' · '+d.team;row.style.setProperty('--team','#'+d.color);
  row.innerHTML='<b></b><i></i><strong>'+d.id+'</strong><span></span><small></small>';
  const tag=document.createElement('button');tag.className='tag';tag.style.setProperty('--team','#'+d.color);tag.textContent=d.id;tag.hidden=true;
  row.onclick=tag.onclick=()=>setFollow(d.i);
  $('tower').append(row);$('labels').append(tag);d.row=row;d.tag=tag
});
function orderCars(){
  order=grid.slice().sort((a,b)=>{
    if(t>=end-0.36)return a.finish-b.finish;
    if(a.done&&b.done)return a.end-b.end;
    if(a.done!==b.done)return a.done?-1:1;
    if(a.retired!==b.retired)return a.retired?1:-1;
    if(a.retired)return a.finish-b.finish;
    return b.s-a.s
  });
  order.forEach((d,j)=>d.rank=j+1)
}
function updateBoard(d){
  const flag=t>=finish,final=t>=end-.36;
  const sc=race.sc.findIndex((r,i)=> (i===0||i===3)&&t>=r[0]&&t<race.sc[i+2][0]);
  $('notice').style.setProperty('--flag',sc>=0?'#ffcc29':flag?'#fff':'#1bea98');
  let msg='';
  if(final)msg='最终成绩  ·  博托莱托罚时 10 秒';
  else if(flag)msg='方格旗　RUS　·　VER +0.196 秒';
  else if(sc>=0)msg=(t>=race.sc[sc+1][0]?'安全车本圈驶离':t>=4132&&t<4291?'安全车  ·  全场通过维修区':'安全车  ·  SC');
  else if(t<4.3)msg='比赛开始';else if(t>finish-107.23)msg='最后一圈';
  else if(t>=4054.7&&t<=4063||t>=4510&&t<=4518)msg='比赛重启';
  else if(d.retired)msg=d.id+'  ·  退赛';
  else if(d.pit)msg=d.id+'  ·  维修区';
  change($('notice'),msg);
  change($('lap'),lapAt(leader,t));
  for(const r of order){
    const j=r.rank-1,ref=order[compare?Math.max(0,j-1):0],row=r.row;
    row.style.transform='translateY('+100*j+'%)';
    row.classList.toggle('sel',d===r);row.classList.toggle('out',r.retired);
    row.style.setProperty('--tire',tyre[r.tyre]);
    change(row.children[0],r.rank);change(row.children[4],r.tyre);
    let gap;
    if(r.retired)gap='OUT';
    else if(r.done){
      let g=final?r.gap:r.end-finish;
      if(compare&&j>0)g-=final?ref.gap:ref.end-finish;
      gap=j?'+'+g.toFixed(3):'FIN'
    }else if(r.pit)gap='PIT';
    else if(j===0)gap='领先';
    else if(t<1.5)gap='—';
    else if(r.s<ref.s-length)gap='+'+Math.floor((ref.s-r.s)/length)+'L';
    else if(r.s<ref.dist[0])gap='—';
    else gap='+'+Math.max(0,t-timeAt(ref,r.s)).toFixed(1);
    change(row.children[3],gap)
  }
  change($('team'),d.team);change($('name'),d.name.toUpperCase());change($('num'),d.n);change($('pos'),d.rank);
  $('driver').style.setProperty('--team','#'+d.color);change($('tire'),d.tyre);$('tire').style.setProperty('--tire',tyre[d.tyre]);
  change($('kph'),d.done?'FIN':d.speed);change($('gear'),d.retired||d.done?'–':d.gear===0?'N':d.gear);
  $('gas').style.transform='scaleX('+(d.retired?0:d.gas)+')';$('brake').style.transform='scaleX('+(d.brake?1:0)+')';
  const x=mod(d.s),near=turns.findIndex(a=>Math.abs(x-a)<(a>2690&&a<2910?19:52));
  change($('zone'),d.pit?'PIT LANE':x<200||x>5410?'MAIN STRAIGHT':near>=0?'TURN '+String(near+1).padStart(2,'0'):x>=2640&&x<=2970?'OLD CITY':'SECTOR '+(x<2025?1:x<4054?2:3));
  if(!$('time').matches(':active'))$('time').value=t;
  $('progress').style.width=t*100/end+'%';
  const value=fmt(t);if($('clock').dataset.t!==value){
    $('clock').dataset.t=value;$('clock').innerHTML=value+'<span> / '+fmt(end)+'</span>'
  }
  drawMap(d)
}
function tags(camera,d){
  const busy=[],proj=d.p.clone(),w=innerWidth,h=innerHeight;
  for(const o of grid)o.tag.hidden=true;
  if(clean||mode===2||mode===3||dialog.open)return;
  const visible=grid.filter(o=>!o.retired&&t-o.end<=2.65&&Math.abs(o.s-d.s)<192);
  visible.sort((a,b)=>Math.abs(a.s-d.s)-Math.abs(b.s-d.s));
  for(const r of visible){
    if(busy.length>=6||r===d&&(mode===1||mode===5))continue;
    proj.copy(r.p);proj.y+=1.3;proj.project(camera);
    if(proj.z<0||proj.z>1)continue;
    const x=(.5+proj.x*.5)*w,y=(.5-proj.y*.5)*h-35;
    if(x<Math.min(253,Math.max(169,w*.148))+19||x>w-35||y<28||y>h-157||x>w*.78&&y<h*.27)continue;
    if(busy.some(([a,b])=>Math.abs(a-x)<58&&Math.abs(b-y)<30))continue;
    r.tag.hidden=false;r.tag.classList.toggle('main',d===r);
    r.tag.style.transform='translate3d('+Math.round(x-20)+'px,'+Math.round(y)+'px,0)';
    busy.push([x,y])
  }
}
function dismiss(){
  if(menu)$(menu).classList.remove('on');
  menu='';$('menu').hidden=true
}
function pickMode(k){
  mode=k;pan={x:0,y:0};dirty=true;
  $('cam').innerHTML=camIcon+'<span class="btntxt">'+modes[k]+'</span>';dismiss()
}
function jumpTo(s){
  t=clamp(s,0,end);dirty=true;uiTime=-Infinity;
  const d=grid[selected];
  if(d.out&&t>d.end+3)selected=0;
}
function setPlay(yes){
  if(yes&&t>=end)jumpTo(0);
  playing=yes;frameTime=performance.now();
  $('play').innerHTML=playing?pause:play;dirty=true;
  if(!yes)soundOff()
}
function toggleClean(){
  if(cover)return;
  clean=!clean;$('hud').hidden=clean;$('show').hidden=!clean;
  document.querySelector('header').hidden=clean;dirty=true;uiTime=-Infinity;dismiss()
}
function intro(){
  if(clean)toggleClean();
  cover=true;setPlay(false);selected=0;speed=1;$('rate').textContent='1×';jumpTo(0);dismiss();
  $('cover').hidden=false;$('hud').hidden=true;document.body.classList.add('cover');$('map').classList.remove('expanded')
}
function start(time=0,driver=0,camera=0){
  if(!ready)return;
  cover=false;document.body.classList.remove('cover');$('cover').hidden=true;$('hud').hidden=false;
  jumpTo(time);setFollow(driver);pickMode(camera);setPlay(true)
}
function popup(name){
  const old=menu;dismiss();if(old===name)return;
  const node=$('menu');menu=name;$(name).classList.add('on');node.innerHTML='';node.hidden=false;
  const options=name==='cam'?modes.map((m,i)=>[m,i===mode?'✓':'',()=>pickMode(i)]):
  name==='rate'?[.25,.5,1,2,4,8,16,32,64].map(r=>[r+'×',r===speed?'✓':'',()=>{speed=r;$('rate').textContent=speed+'×'}]):
  events.map(([x,str,i,cam])=>[str,fmt(x),()=>{jumpTo(x);setFollow(i);pickMode(cam);setPlay(true)}]);
  for(const [label,desc,action] of options){
    const b=document.createElement('button');b.innerHTML=label+'<small>'+desc+'</small>';
    if(desc==='✓')b.className='chosen';
    b.onclick=()=>{dismiss();action()};
    node.appendChild(b)
  }
  const box=$(name).getBoundingClientRect();
  node.style.left=clamp(box.right-node.offsetWidth,9,innerWidth-node.offsetWidth-9)+'px';node.style.right='auto';
}
let ac,amp,source,high,pass;
function toggleAudio(){
  if(!ac){
    ac=new AudioContext();amp=ac.createGain();amp.gain.value=0;pass=ac.createBiquadFilter();pass.type='lowpass';pass.Q.value=.73;pass.connect(amp);amp.connect(ac.destination);
    source=ac.createOscillator();source.type='sawtooth';source.connect(pass);source.start();
    high=ac.createOscillator();high.type='triangle';high.connect(pass);high.start()
  }
  ac.resume();muted=!muted;
  $('audio').innerHTML=muted?mute:sound;if(muted)soundOff()
}
function soundOff(){if(ac)amp.gain.setTargetAtTime(0,ac.currentTime,.033)}
function engine(d){
  if(muted||!ac||!playing)return;
  let rev=Math.max(3600,d.rev),now=ac.currentTime;
  source.frequency.setTargetAtTime(rev/40,now,.045);
  high.frequency.setTargetAtTime(rev/19.95,now,.044);
  pass.frequency.setTargetAtTime(335+d.gas*580+rev*.027,now,.055);
  amp.gain.setTargetAtTime(d.retired||speed>4||document.hidden?0:(.018+.029*d.gas)*(mode===0?.51:1),now,.07)
}
function relativeLap(k){
  let target=clamp(lapAt(leader,t)+k,1,51);jumpTo(leader.laps[target-2]||0)
}
function fullscreen(){
  if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.().catch(()=>{})
}
const dialog=$('help');let wasPlaying=false;
function expandMap(){
  $('map').classList.toggle('expanded');dirty=true;uiTime=-Infinity
}
$('map').onclick=expandMap;$('map').title='放大或缩小赛道图 (G)';
function info(){
  if(dialog.open)return dialog.close();
  wasPlaying=playing;setPlay(false);dialog.showModal()
}
dialog.onclose=()=>{if(wasPlaying)setPlay(true)};
const bind={start:()=>start(),last:()=>start(leader.laps[49],7,2),back:intro,home:intro,info,close:()=>dialog.close(),audio:toggleAudio,full:fullscreen,hide:toggleClean,show:toggleClean,
  play:()=>setPlay(!playing),prev:()=>relativeLap(-1),next:()=>relativeLap(1),interval:()=>{compare=!compare;change($('interval'),compare?'距前车':'距头车');dirty=true;uiTime=-Infinity},
  collapse:()=>$('board').classList.toggle('compact')};
for(const k in bind)$(k).onclick=bind[k];
for(const k of ['rate','cam','jump'])$(k).onclick=()=>popup(k);
document.addEventListener('pointerdown',e=>{
  if(menu&&!e.target.closest('#menu,#rate,#cam,#jump'))dismiss()
});
$('time').oninput=e=>jumpTo(Number(e.target.value));
$('time').onchange=e=>e.target.blur();
$('scrub').onpointermove=e=>{
  const b=$('scrub').getBoundingClientRect(),u=clamp((e.clientX-b.x)/b.width,0,1);
  $('tip').style.left=clamp(u*b.width,64,b.width-64)+'px';change($('tip'),'第 '+lapAt(leader,u*end)+' 圈 · '+fmt(u*end))
};
$('view').onpointerdown=e=>{
  if(!cover&&(mode===2||mode===3)){
    drag=[e.clientX,e.clientY];$('view').setPointerCapture(e.pointerId)
  }
};
$('view').onpointermove=e=>{
  if(drag){pan={x:clamp((drag[0]-e.clientX)*.004,-1.9,1.9),y:clamp((drag[1]-e.clientY)*.004,-.5,.65)};dirty=true}
};
$('view').onlostpointercapture=()=>{drag=null;pan={x:0,y:0};dirty=true};
window.addEventListener('keydown',e=>{
  if(dialog.open||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.code==='Space'&&e.target.tagName==='BUTTON')e.target.blur();
  const keys={KeyI:info,KeyF:fullscreen,KeyM:toggleAudio,
    Space:()=>cover?start():setPlay(!playing),Escape:()=>menu?dismiss():clean?toggleClean():void 0,...(!cover&&{
      KeyH:toggleClean,KeyG:expandMap,KeyC:()=>pickMode((mode+1)%modes.length),KeyJ:()=>{if(clean)toggleClean();popup('jump')},
      ArrowUp:()=>relativeLap(-1),ArrowDown:()=>relativeLap(1),ArrowLeft:()=>jumpTo(t-10),ArrowRight:()=>jumpTo(t+10)})};
  if(keys[e.code]){e.preventDefault();keys[e.code]()}
});
window.addEventListener('resize',()=>{dirty=true});
document.addEventListener('visibilitychange',()=>{if(document.hidden)soundOff();frameTime=performance.now()});
function loop(now){
  requestAnimationFrame(loop);
  const delta=clamp(now-frameTime,0,100);frameTime=now;
  if(document.hidden||(!dirty&&!playing))return;
  if(playing){
    t=Math.min(end,t+delta*.001*speed);if(t>=end)setPlay(false);
    if(delta>35)low++;else low=Math.max(0,low-1);
    if(low>38){view.reduce();low=0}
    const d=grid[selected];
    if(d.out&&t>d.end+3.2)selected=0;
    else if(t>finish+2.1&&t<end-.36&&t>d.end+1.4){
      const next=grid.filter(q=>!q.out&&q.end>t+.45).sort((a,b)=>a.end-b.end)[0];
      if(next)selected=next.i
    }
  }
  const camera=view.frame(t,selected,mode,cover,pan),driver=grid[selected];
  if(!cover){
    if(!clean){
      if(dirty||now-uiTime>=69||t===end){orderCars();updateBoard(driver);uiTime=now}
      tags(camera,driver)
    }
    engine(driver)
  }
  dirty=false
}

