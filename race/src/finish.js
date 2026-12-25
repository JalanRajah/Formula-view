import * as T from 'three';
// A single depth-aware finish pass. All distances are in camera-space metres.
export function finish(renderer,camera){
  const target = new T.WebGLRenderTarget(1,1,{
    samples:Math.min(renderer.capabilities.maxSamples,4),
    depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),
    colorSpace:T.SRGBColorSpace
  });
  const panel=new T.Scene(),flat=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const pixel=new T.Vector2(),slope=new T.Vector2();
  const material=new T.ShaderMaterial({
    uniforms:{beauty:{value:target.texture},zBuffer:{value:target.depthTexture},
      pixel:{value:pixel},slope:{value:slope},clip:{value:new T.Vector2(camera.near,camera.far)}},
    vertexShader:`varying vec2 coords;void main(){coords=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
      uniform sampler2D beauty,zBuffer;
      uniform vec2 pixel,slope,clip;
      varying vec2 coords;
      vec3 pointAt(vec2 uv){
        float z=texture2D(zBuffer,uv).x;
        float d=clip.x/(1.-z*(1.-clip.x/clip.y));
        return vec3(slope*(uv*2.-1.),-1.)*d;
      }
      float rnd(vec2 q){return fract(52.982*(fract(dot(q,vec2(.06711056,.00583715)))));}
      void main(){
        vec3 c=texture2D(beauty,coords).rgb;
        vec3 p=pointAt(coords);
        float hash=rnd(gl_FragCoord.xy);
        float occ=0.;
        if(p.z> -53.){
          vec3 l=p-pointAt(coords-vec2(pixel.x,0.));
          vec3 r=pointAt(coords+vec2(pixel.x,0.))-p;
          vec3 b=p-pointAt(coords-vec2(0.,pixel.y));
          vec3 t=pointAt(coords+vec2(0.,pixel.y))-p;
          vec3 n=normalize(cross(dot(l,l)<dot(r,r)?l:r,dot(b,b)<dot(t,t)?b:t));
          float angle=hash*6.283;
          vec2 dir=vec2(cos(angle),sin(angle));
          float range=min(.96,-p.z*.18+.15);
          float radius=min(.104,range/(-p.z*2.*slope.y));
          for(int i=0;i<14;i++){
            float u=(float(i)+.72)/14.;
            vec2 off=(pow(u,1.65)*radius/pixel.y+1.65)*dir;
            vec3 q=pointAt(coords+pixel*floor(off+.5))-p;
            float d=max(.0001,length(q));
            occ+=max(0.,dot(n,q)/d-.085-.0028/d)*(1.-smoothstep(.002,range,d));
            dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
          }
          occ*=1.-smoothstep(16.,53.,-p.z);
        }
        c*=max(.45,1.-occ*.14);
        vec2 corner=coords*2.-1.;
        c*=1.045-.063*dot(corner,corner);
        c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.055);
        c=pow(max(vec3(0.),c),vec3(1.055));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(hash-.5)*.006;
      }`,
    depthWrite:false,depthTest:false
  });
  panel.add(new T.Mesh(new T.PlaneGeometry(2,2),material));
  return (scene)=>{
    const w=renderer.domElement.width,h=renderer.domElement.height;
    slope.set(1/camera.projectionMatrix.elements[0],1/camera.projectionMatrix.elements[5]);
    if(w!==target.width || h!==target.height){
      target.setSize(w,h);
      pixel.set(1/w,1/h);slope.set(1/camera.projectionMatrix.elements[0],1/camera.projectionMatrix.elements[5]);
    }
    renderer.setRenderTarget(target);renderer.render(scene,camera);
    renderer.setRenderTarget(null);renderer.render(panel,flat);
  };
}

