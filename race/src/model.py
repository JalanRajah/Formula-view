"""Build the Baku circuit, race cars and animation in one Blender scene."""
from pathlib import Path
src=Path(__file__).resolve().parent
def load_part(name):
    # Blender scripts share a scene, material registry and transform stack.
    part = src / (name + '.py')
    exec(compile(part.read_text(encoding='utf8'), str(part), 'exec'), globals())
for name in ('primitives', 'export', 'landmarks', 'single_seater'):
    load_part('mesh/' + name)
R=np.load(build/'course.npy')
N=len(R)
corners=[302,632,1510,1735,2078,2128,2526,2728,2770,2806,2841,2882,3285,3491,3743,4101,4325,4534,4687,5025]
delta=np.roll(R,-2,0)-np.roll(R,2,0)
heading=np.arctan2(delta[:,1],delta[:,0])
unit=np.column_stack((-np.sin(heading),np.cos(heading),np.zeros(N)))
up=np.array([0.,0.,1.])
width=np.interp(range(N),[0,245,280,365,618,778,1420,1810,2095,2152,2504,2530,2690,2722,2825,2870,2900,3050,3440,3670,4050,4275,4650,4710,5042,5099,5750,6003],[8.8,8.8,7,6.8,7,7,7,6,5.1,4.17,4.11,5.15,5.2,3.92,3.9,4.35,5.25,5.75,6.1,5.9,6.6,6.2,6,4.08,4.2,6.8,7.7,8.8])
def pos(i,y=0,z=0):
    i%=N
    return tuple(R[i]+unit[i]*y+up*z)
def local(i,y=0,z=0,a=0):
    return at(*pos(i,y,z),a=heading[i%N]+a)
def ribbon(i,j,y,z,u,h,c,dy=0,du=0):
    plane([pos(i,y,z),pos(j,y+dy,z),pos(j,u+du,h),pos(i,u,h)],c)
def bar(i,j,side,off,size,z,c):
    y=side*(width[i%N]+off);d=side*(width[j%N]-width[i%N])
    ribbon(i,j,y,z,y+size*side,z,c,d,d)
def block(i,j,side):
    w=width[i%N];start=w+.05;end=w+.36
    y=side*start;u=side*end
    d=side*(width[j%N]-w)
    ribbon(i,j,y,-.075,y,1.04,'a8a9a7',d,d)
    ribbon(i,j,y,1.04,u,1.04,pearl,d,d)
    ribbon(i,j,u,1.04,u,-.12,'b6b4ad',d,d)
    if i%6==0:
        with local(i,y+side*.17):
            box(0,0,2.52,.082,.1,3.04,steel)
            beam((0,0,4.02),(0,-.52*side,4.68),.05,steel,4)
    with layer('net'):
        ribbon(i,j,y+side*.16,1.,y+side*.16,4.1,steel,d,d)
    for h in [2.6,4.05]:
        ribbon(i,j,y+side*.125,h,y+side*.125,h+.052,alloy,d,d)
    if (i//54)%7==2: return
    zone=i//240
    k=['baku','caspian','gold','blue','baku','wine','teal','red','baku','gold','blue','castle','wine','teal','baku','gold','wine','blue','red','baku','caspian','red','blue','gold','wine','baku'][zone]
    c=adcol[k]
    with layer('ad_'+k):
        if side==1:ribbon(i,j,y-.016,.057,y-.016,1.019,c,d,d)
        else:ribbon(j,i,y+d+.016,.057,y+d+.016,1.019,c,-d,-d)
adcol={'baku':'005396','blue':'1641a5','caspian':'174064','wine':'720a36','gold':'ffcc09','red':'d51e39','teal':'007c73','castle':'132039'}
for ch in range(25):
    start=ch*240; end=start+240 if ch<24 else N
    group('02 Street circuit',f'Asphalt {ch+1:02d}','road')
    for i in range(start,end,3):
        j=min(i+3,N)
        ribbon(i,j,-width[i]-.22,0,width[i]+.22,0,'69696c',width[i]-width[j%N],width[j%N]-width[i])
    group('02 Street circuit',f'Walls {ch+1:02d}')
    for i in range(start,end,6):
        j=min(i+6,N)
        for s in (-1,1):
            entry=s==1 and (i>5760 or i<330)
            if not entry or i>5909 or i<242:
                block(i,j,s)
            if not entry or i>5910 or i<242:bar(i,j,s,-.96,.14,.024,'ebebdf')
            if not entry:bar(i,j,s,-.265,.30,.014,'525258')
            if entry: 
                with layer('road'):ribbon(i,j,width[i]+.12,-.025,width[i]+13,-.025,'898889',width[j%N]-width[i],width[j%N]-width[i])
            near=min(corners,key=lambda k:abs(k-i))
            if abs(near-i)<26 and not entry:
                for k in range(i,j,2):
                    bar(k,k+2,s,-1.57,1.02,.041,white if k%4 else red)
            if i%120==0 and not (2130<i<2514 or 4680<i<5060 or 2640<i<2910 or entry):
                with local(i,s*(width[i]+1.7)):
                    pole(0,0,4.54,.089,9.08,steel,6,.048)
                    beam((0,0,9),(0,-s*2.6,10.25),.062,steel,5)
                    box(0,-s*2.65,10.2,.43,1.07,.19,steel)
    if ch%5==0:log('ribbons',ch)
# Camera-facing hoardings above the course, clearance for vehicles and trackside cameras.
bridges=[116,535,964,1428,1860,2270,2661,3100,3620,3950,4210,4850,5330,5630,5890]
for j,i in enumerate(bridges):
    group('02 Street circuit',f'Gantry {i}')
    k=['baku','gold','wine','blue','red','teal','castle','blue','gold','wine','baku','caspian','red','wine','baku'][j]
    w=width[i]+.7
    with local(i):
        box(0,0,7.36,1.44,w*2,2.52,adcol[k])
        for s in (-1,1):
            box(0,s*w,3.7,1.17,.57,7.4,steel)
            for f in (-1,1):
                box(f*.65,s*w,4.2,.15,.65,8.44,pearl)
            box(0,0,7.4+s*1.27,1.71,2*w+.66,.087,white)
        with layer('gate_'+k):
            for f in [-1,1]:
                plane([(f*.735,-w*f,6.14),(f*.735,w*f,6.14),(f*.735,w*f,8.6),(f*.735,-w*f,8.6)],adcol[k])
        if i==116:
            box(-.7,0,5.47,.41,4.01,1.38,black)
            for x in range(-2,3):
                for h in [5.17,5.76]:beam((-.98,x*.74,h),(-.91,x*.74,h),.227,'4b1721',12)
for i in (302,632,1510,1735,2078,2526,2728,3743,4101):
    for d in (50,100,150):
        with local(i-d,-width[i-d],2.2):
            box(0,0,0,.1,1.31,.76,snow)
            text(str(d),-.062,0,0,.97,.43,black,'W')
load_part('scenery')
load_part('fleet')
mesh_scene()
save_glb()
sc.world=bpy.data.worlds.new('Baku daylight')
sc.world.color=(.46,.64,.84)
bpy.ops.object.light_add(type='SUN',location=(48,-38,65))
ob=bpy.context.object;ob.data.energy=3.5;ob.rotation_euler=V((.42,.49,-.76)).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(114,-7.4,6.4))
cam=bpy.context.object;cam.rotation_euler=(V((78,0,1.5))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.lens=38;cam.data.clip_end=3200
sc.camera=cam
load_part('animation')
for win in bpy.context.screen.areas:
    if win.type=='VIEW_3D':
        sp=win.spaces.active;sp.clip_end=4400;sp.overlay.show_overlays=False
        sp.shading.color_type='VERTEX';sp.shading.show_cavity=True
        sp.region_3d.view_perspective='CAMERA'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'Baku-2026.blend'),compress=True)
log('complete')

