import * as T from 'three';
import {finish} from './finish.js';
import {gunzipSync} from 'three/addons/libs/fflate.module.js';
const noise=(()=>{
  const data=new Uint8Array(512*512);
  let seed=79;
  for(let i=0;i<data.length;i++){seed=(1664525*seed+1013904223)>>>0;data[i]=seed>>>24}
  const map=new T.DataTexture(data,512,512,T.RedFormat);
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipMapLinearFilter;
  map.wrapS=map.wrapT=T.RepeatWrapping;map.generateMipmaps=true;map.needsUpdate=true;return map;
})();
const vert='varying vec3 vSite; varying vec2 vPath;\n';
const common=vert+`
  uniform sampler2D grain;
  float sand(vec2 p){return texture2D(grain,p).r-.5;}
  float field(vec2 p){
    vec2 f=fract(p);vec2 v=floor(p);f=f*f*(3.-2.*f);
    return texture2D(grain,(v+f+.5)/512.).r;
  }
  `;
const custom={
road:`
    vec2 p=vSite.xz;
    float pavement=sand(p*.354)*.41+sand(p*.145)*.235+sand(p*.017)*.08+sand(p*.003)*.052;
    float fade=smoothstep(2.,31.,length(vViewPosition));
    diffuseColor.rgb*=.91+pavement+(.5-field(p*1.4))*.052;
    vec2 q=vSite.xz;
    diffuseColor.rgb*=.95+.075*field(q*.27)+.052*field(q*2.);
    float band=abs(vPath.x+.16*sin(vPath.y*.071));
    float rubberLine=1.-smoothstep(.025,.31,abs(band-.86));
    float load=.45+field(p*.14)*.75;
    float marbles=smoothstep(3.8,6.3,band)*(.76+.8*sand(p*.6));
    float seam=step(.91,fract(vPath.y/17.1))*.047;
    diffuseColor.rgb*=1.-rubberLine*load*.17-.095*(1.-smoothstep(1.3,5.1,band))-marbles*.205-.42*seam;
    `,
body:`
    vec2 p=vSite.xz+vec2(.387,1.09)*vSite.y;
    float grainval = .065*sand(p*.175)+.037*sand(p*.003);
    diffuseColor.rgb*=1.+grainval;
    float isPlinth=smoothstep(.48,0.,clamp(vSite.y,0.,.48));
    diffuseColor.rgb*=1.-.21*isPlinth;`.replace('smoothstep(.48,0.,clamp(vSite.y,0.,.48))','(1.-smoothstep(.0,.48,vSite.y))'),
net:`
    vec2 xy=vec2((vSite.x+vSite.z)*7.,vSite.y*9.);
    xy.x+=xy.y*.23;
    vec2 t=abs(fract(xy)-.5);
    vec2 fw=max(vec2(.004),fwidth(xy));
    vec2 edge=smoothstep(vec2(.04)-fw*.5,vec2(.04)+fw*.5,t);
    float strength=1.-min(edge.x,edge.y);
    diffuseColor.a=mix(.71*strength,.13,smoothstep(.32,1.12,max(fw.x,fw.y)));`,
};
function material(kind){
  if(kind.startsWith('ad_')||kind.startsWith('gate_'))return signMaterial(kind);
  const net=kind==='net',windowPane=kind==='glass';
  if(kind==='light'||kind==='ink'){
    const m=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    if(kind==='light')m.color.setScalar(1.9);
    else m.color.setScalar(.91);
    return m;
  }
  const m=new T.MeshPhongMaterial({
    color:0xffffff, specular:kind==='road'?0x060607:windowPane?0x454958:0x17181b,
    shininess:windowPane?62:kind==='road'?5:26, side:T.DoubleSide,
    vertexColors:true,flatShading:true,transparent:net,depthWrite:!net
  });
  m.shadowSide=T.DoubleSide;
  m.forceSinglePass=true;
  m.customProgramCacheKey=()=>kind;
  m.onBeforeCompile=shader=>{
    shader.uniforms.grain={value:noise};
    shader.vertexShader=vert+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vSite=position;vPath=uv;');
    shader.fragmentShader=common+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+(custom[kind]||''))
    .replace('#include <opaque_fragment>',`
      vec3 worldNormal=inverseTransformDirection(normal,viewMatrix);
      vec3 eye = normalize(vSite-cameraPosition);
      vec3 skyRay=reflect(eye,worldNormal);
      float fres=pow(1.-max(0.,dot(-eye,worldNormal)),3.);
      float underground=0.*0.*(1.-smoothstep(3.3,4.2,vSite.y))*smoothstep(.0,1.4,vSite.z)*(1.-smoothstep(12.1,14.4,vSite.z));
      float rim=smoothstep(-.07,.24,skyRay.y);
      ${windowPane?`
        vec3 reflection=mix(vec3(.024,.047,.063),mix(vec3(.57,.69,.79),vec3(.087,.285,.49),smoothstep(.0,.68,skyRay.y)),rim);
        float blocks=field(floor(normalize(skyRay.xz)*19.));
        reflection*=.55+.45*smoothstep(.01,.115,skyRay.y-.29*blocks);
        outgoingLight=mix(outgoingLight*.86,reflection,.24+.39*fres);
        outgoingLight+=vec3(.14,.17,.19)*smoothstep(.25,.68,skyRay.y);
      `:`
        outgoingLight+=vec3(.069,.102,.138)*rim*fres*(1.-underground);
      `}
      outgoingLight *= 1.-.21*underground;
      outgoingLight += diffuseColor.rgb*vec3(.19,.26,.31)*underground*(.45+.55*max(0.,worldNormal.y));
      #include <opaque_fragment>
    `);
  };
  return m;
}
function loadEnvironment(world,parts){
  // The Blender export uses a flat hierarchy of indexed, vertex-painted meshes.
  const packed=atob(document.getElementById('geometry').textContent.trim());
  const file=gunzipSync(bytes(packed));
  const dv=new DataView(file.buffer,file.byteOffset,file.byteLength);
  const len=dv.getUint32(12,true),base=file.byteOffset+28+len;
  const gltf=JSON.parse(new TextDecoder().decode(file.subarray(20,20+len)));
  const mats=gltf.materials.map(m=>material(m.name));
  function attribute(id,size){
    const a=gltf.accessors[id],view=gltf.bufferViews[a.bufferView];
    const A={5126:Float32Array,5125:Uint32Array,5123:Uint16Array}[a.componentType];
    return new T.BufferAttribute(new A(file.buffer,base+view.byteOffset,a.count*size),size,a.normalized===true);
  }
  for(const mesh of gltf.meshes){
    const prim=mesh.primitives[0],a=prim.attributes,geo=new T.BufferGeometry();
    geo.setAttribute('position',attribute(a.POSITION,3));geo.setAttribute('color',attribute(a.COLOR_0,4));
    geo.setIndex(attribute(prim.indices,1));
    geo.computeVertexNormals();
    const node=new T.Mesh(geo,mats[prim.material]);
    const kind=gltf.materials[prim.material].name;
    node.castShadow=kind==='body'||kind==='glass';node.receiveShadow=true;node.name=mesh.name;
    node.matrixAutoUpdate=false;
    if(kind==='road'){
      const a=geo.attributes.position,uv=new Float32Array(a.count*2);
      for(let j=0;j<a.count;j+=4){
        let r=Math.hypot(a.getX(j+3)-a.getX(j),a.getZ(j+3)-a.getZ(j))*.5;
        let u=j*.75;if(r<6&&mesh.name.includes('Walls'))r=4;
        uv.set([-r,u,-r,u+3,r,u+3,r,u],j*2)
      }
      geo.setAttribute('uv',new T.BufferAttribute(uv,2));
    }
    if(kind.startsWith('ad_')||kind.startsWith('gate_')){
      const u=new Float32Array(geo.attributes.position.count*2);
      for(let i=0;i<u.length;i+=8)u.set([0,0,1,0,1,1,0,1],i);
      geo.setAttribute('uv',new T.BufferAttribute(u,2))
    }
    if(/^(Car_|Wheel_)/.test(node.name)){parts.push(node);continue}
    node.castShadow=kind==='body'||kind==='glass';
    world.add(node);
  }
}
function sky(world){
  const dome=new T.Mesh(new T.SphereGeometry(1170,40,22),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{grain:{value:noise}},
    vertexShader:'varying vec3 vSite; void main(){vSite=position; gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}',
    fragmentShader:common+`
      void main(){
      vec3 dir=normalize(vSite);
      float y=max(.0,dir.y);
      vec3 ray=normalize(vec3(-.39,.87,.57));
      float sun=max(dot(ray,dir),0.);
      vec3 base=mix(vec3(.762,.854,.925),vec3(.132,.435,.81),smoothstep(-.06,.58,pow(y,.76)));
      base=mix(base,vec3(.033,.213,.58),smoothstep(.36,.97,y));
      vec2 p=dir.xz/(y+.036)*vec2(2.8,5.4)+vec2(3.,16.);
      float cloud=field(p)*.51+field(p*2.35)*.29+field(p*5.53)*.139+field(p*11.2)*.061;
      base=mix(base,vec3(.975,.963,.945),smoothstep(.57,.86,cloud)*.43*smoothstep(.03,.17,y));
      base+=vec3(1.,.82,.47)*(.28*pow(sun,12.)+1.44*pow(sun,470.)+2.9*pow(sun,6900.));
      gl_FragColor=vec4(base,1.);
      #include <colorspace_fragment>
      }`}));
  dome.frustumCulled=false;dome.renderOrder=40;
  world.add(dome);
}

export function bytes(str){
  const a=new Uint8Array(str.length);
  for(let i=0;i<str.length;i++)a[i]=str.charCodeAt(i);
  return a;
}
const v=(x,y,z)=>new T.Vector3(x,y,z);
const canvasMap=(w,h,paint)=>{
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  paint(canvas.getContext('2d'),w,h);
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;return tex;
};
const texts={
  baku:['BAKU   CITY   CIRCUIT','#034880','#fff'],blue:['AZERBAIJAN','#1039a3','#fff'],
  wine:['QATAR  AIRWAYS','#630d37','#fff'],red:['Emirates   FLY BETTER','#cf0b23','#fff'],
  castle:['BAKU   •   2026','#0e253f','#fff'],gold:['PIRELLI','#ffca00','#c70f23'],
  teal:['aramco','#008d87','#fff'],caspian:['LAND OF FIRE','#063562','#fbfbff']
};
function signMaterial(kind){
  const [a,key]=kind.split('_'),[txt,bg,fg]=texts[key];
  const map=canvasMap(1024,160,(c,w,h)=>{
    c.fillStyle=bg;c.fillRect(0,0,w,h);
    c.textAlign='center';c.textBaseline='middle';c.fillStyle=fg;
    c.translate(512,89);c.transform(1,0,-.145,1,0,0);
    c.font='900 '+(txt.length>16?84:115)+'px Arial';
    c.fillText(txt,0,0,895);
    if(a==='gate'&&key==='baku'){
      for(const j of [-1,1]){
        c.save();c.translate(j*466,-6);
        for(let k=0;k<3;k++){c.fillStyle=['#05b3e6','#f23647','#13bd80'][k];c.fillRect(-15,(k-1)*23-10,31,21)}
        c.restore()
      }
    }
  });
  return new T.MeshPhongMaterial({map,side:T.DoubleSide,flatShading:true,specular:0x080808,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
}
const palette={
 'Mercedes':['a8c0c4','09fce1','141e26','PETRONAS'], 'Red Bull Racing':['111b45','ffcb09','de1436','ORACLE'],
 'Aston Martin':['00775d','c3f04c','052b2a','ARAMCO'],'McLaren':['ff7204','ff9800','1d2630','McLAREN'],
 'Alpine':['1864dc','ff99cf','fd94c4','BWT'], 'Ferrari':['e10e21','fff3d4','f02628','FERRARI'],
 'Williams':['053da7','10baff','152456','WILLIAMS'], 'Racing Bulls':['eaebf3','eb3442','284fda','VISA'],
 'Audi':['b7bcc1','f64615','191a1d','AUDI'],'Haas F1 Team':['f3f3f4','fc2232','191920','HAAS'],
 'Cadillac':['3b3d44','c4b799','e9ebee','CADILLAC']
};
const paint=new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true,shininess:29,specular:0x52565e});
const rubber=new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,flatShading:false,specular:0x141418,shininess:6});
const shadow=new T.MeshBasicMaterial({map:canvasMap(128,256,(c,w,h)=>{
  c.filter='blur(8px)';c.fillStyle='rgba(4,6,12,.92)';c.fillRect(27,56,74,145);c.fillRect(45,17,38,81);c.fillRect(14,180,100,45);c.fillRect(14,18,100,42)
}),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-3});
const tile=new T.PlaneGeometry(1,1);
function bodyColor(temp,key,colors){
  const col=temp.getAttribute('color'),buf=new Float32Array(col.count*3);
  const geo=new T.BufferGeometry();geo.index=temp.index;
  geo.setAttribute('position',temp.attributes.position);geo.setAttribute('normal',temp.attributes.normal);
  let cache=new Map(),cc=new T.Color();
  for(let i=0;i<col.count;i++){
    cc.fromBufferAttribute(col,i);
    const hex=cc.getHexString();
    if(colors[hex]){if(!cache.has(hex))cache.set(hex,new T.Color('#'+colors[hex]));cc.copy(cache.get(hex))}
    cc.toArray(buf,i*3)
  }
  geo.setAttribute('color',new T.BufferAttribute(buf,3));return geo
}
function fleet(parts,world,grid){
  const wheels={};
  return grid.map((d,index)=>{
    const item=new T.Group();world.add(item);
    const [body,accent,panel,name]=palette[d.team],helmet=['fed000','f53b38','ff8f00','0662dc','dfff04','f8ff24','f85073','058bea'][index%8];
    const colors={'08bb9f':body,'fff208':accent,'fb26ec':panel,'f69802':helmet};
    const rollers=[];
    for(const part of parts){
      if(part.name.startsWith('Car_')){
        const mesh=new T.Mesh(bodyColor(part.geometry,body,colors),part.name.includes('light')?part.material:paint);
        mesh.castShadow=true;mesh.receiveShadow=true;item.add(mesh)
      }else{
        const front=part.name.includes('Front');
        if(!wheels[front]){
          const w=wheels[front]={};
          for(let [tyre,col] of Object.entries({S:'ff303b',M:'ffd431',H:'e3ecff'}))w[tyre]=bodyColor(part.geometry,tyre,{'ffd431':col})
        }
        for(const s of [-1,1]){
          const mes=new T.Mesh(wheels[front].M,rubber);
          mes.position.set(s*(front?.848:.797),.363,front?-1.76:1.72);
          mes.rotation.order='YXZ';mes.castShadow=true;mes.receiveShadow=true;
          item.add(mes);rollers.push({mes,front})
        }
      }
    }
    function placard(str,w,h,pos,angle,fg,yaw=0){
      const tex=canvasMap(512,160,(c)=>{
        c.textAlign='center';c.textBaseline='middle';c.fillStyle=fg;c.font='italic 900 136px Arial';
        c.lineWidth=5;c.strokeStyle='#081226';c.strokeText(str,256,86,488);c.fillText(str,256,86,488)
      });
      const mesh=new T.Mesh(tile,new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,side:T.DoubleSide}));
      mesh.scale.set(w,h,1);mesh.position.copy(pos);mesh.rotation.set(angle,yaw,0,'YXZ');item.add(mesh)
    }
    placard(name,1.046,.148,v(0,.851,2.414),0,'#fff');
    placard(name,1.032,.124,v(0,.852,2.315),0,'#fff',Math.PI);
    placard(''+d.n,.268,.356,v(0,.544,-1.42),-1.79,'#fff');
    for(const f of [-1,1]){
      placard(name,.83,.143,v(f*.706,.509,.58),-.445,f===1?'#fff':'#fff',f*1.38);
      placard(''+d.n,.275,.175,v(f*.141,.743,1.103),-.31,'#fff',f*1.45);
      placard(d.id,.246,.102,v(f*1.003,.165,-2.31),0,'#fff',f*Math.PI*.5)
    }
    const pad=new T.Mesh(tile,shadow);pad.rotation.x=-Math.PI/2;pad.scale.set(2.93,6.42,1);pad.position.set(0,.066,0);item.add(pad)
    return {item,rollers,wheels}
  })
}
export function scene(canvas,grid){
  const renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',alpha:false});
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  const world=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.095,1400);
  const render=finish(renderer,camera);
  world.fog=new T.FogExp2(0xe0e8ec,.00242);
  const sun=new T.DirectionalLight(0xffebce,3.43);
  sun.castShadow=true;sun.shadow.mapSize.setScalar(2048);
  Object.assign(sun.shadow.camera,{left:-54,right:54,top:54,bottom:-54,near:1,far:290});
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.000128;sun.shadow.normalBias=0;
  world.add(sun,sun.target,new T.HemisphereLight(0xd8ecff,0xdcc5b6,1.57));
  const fill=new T.DirectionalLight(0xfff5ef,.455);fill.position.set(1,.6,-1);world.add(fill);
  const parts=[];loadEnvironment(world,parts);sky(world);
  const cars=fleet(parts,world,grid);
  let ratio=Math.min(1.55,devicePixelRatio*1.18);
  function resize(){
    camera.aspect=innerWidth/innerHeight;
    renderer.setPixelRatio(Math.min(ratio,Math.sqrt(2280000/(innerWidth*innerHeight))));
    renderer.setSize(innerWidth,innerHeight,false);
  }
  resize();window.addEventListener('resize',resize);
  function draw(spot){
    camera.updateProjectionMatrix();
    const x=Math.round(spot.x/8)*8,z=Math.round(spot.z/8)*8;
    sun.target.position.set(x,spot.y,z);sun.position.set(x-43,spot.y+93,z+58);
    render(world)
  }
  return {world,camera,cars,renderer,draw,reduce:()=>{if(ratio>.81){ratio=Math.max(.79,ratio*.83);resize()}}}
}

