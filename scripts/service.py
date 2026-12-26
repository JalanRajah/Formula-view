"""Build the public Baku pit equipment library. Run with blender -b -P scripts/service.py."""
from pathlib import Path
from math import sin, cos, tau
import bpy

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
graph = bpy.context.collection
dark, rim, shell, glass, orange = '191f25', '8d999e', 'e8e7de', '263747', 'e56b16'

def section(x, y, z, w, d):
    return [(x+sx*w/2,y+sy*d/2,z) for sx,sy in ((-1,-1),(1,-1),(1,1),(-1,1))]

def prism(a,b,paint):
    k=len(coords)
    n=len(a)
    coords.extend(a+b)
    tint=tuple((int(paint[i:i+2],16)/255)**2.2 for i in (0,2,4))+(1,)
    colors.extend([tint]*(2*n))
    faces.extend([list(reversed(range(k,k+n))),list(range(k+n,k+2*n))])
    for i in range(n):
        j=(i+1)%n
        faces.append((k+i,k+j,k+n+j,k+n+i))

def box(x,y,z,w,d,h,color):
    prism(section(x,y,z,w,d),section(x,y,z+h,w,d),color)

def wheel(x,y,z,r,depth,color):
    def disc(x):
        return [(x,y+cos(i*tau/16)*r,z+sin(i*tau/16)*r) for i in range(16)]
    prism(disc(x-depth/2),disc(x+depth/2),color)

def truck(length,height,color):
    box(0,0,.36,1.91,length,.28,dark)
    box(0,-.82,.63,2.08,length-1.64,height-.63,color)
    box(0,length/2-.81,.60,2.03,1.60,.66,color)
    box(0,length/2-.95,1.26,2,1.32,.78,glass)
    box(0,length/2-.95,2.04,2.04,1.40,.10,color)
    box(0,length/2,.69,.97,.09,.41,dark)
    for side in (-1,1):
        box(side*.77,length/2,.82,.34,.08,.21,'ffe5a3')
        box(side*.77,-length/2,.78,.32,.08,.18,'bd3427')
        box(side*1.04,-.82,1, .04,length-1.66,.10,orange)
        box(side*1.07,length/2-1.23,1.45,.17,.27,.39,dark)
        for y in (-length*.31,length*.31):
            wheel(side*.94,y,.39,.39,.30,dark)
            wheel(side*1.10,y,.39,.22,.03,rim)

for name in ['van','truck','loader','medical','tent','power','safety','case','tyres',
             'cabin','red','cone','broadcast','camera','scooter','cart']:
    coords,faces,colors=[],[],[]
    if name in ('van','truck','medical','loader'):
        truck(7.6 if name=='truck' else 4.8, 3.25 if name=='truck' else 2.24,
              'e2960e' if name=='loader' else shell)
        if name=='medical':
            box(0,0,2.24,1.55,.32,.16,'196daf')
    elif name=='tent':
        for u in (-1,1):
            for v in (-1,1):box(u*1.47,v*1.47,0,.055,.055,2.44,rim)
        box(0,0,2.29,3.15,3.15,.16,shell)
        prism(section(0,0,2.45,3.18,3.18),section(0,0,3.13,.23,.23),shell)
    elif name=='cone':
        box(0,0,0,.35,.35,.06,dark)
        for i,c in enumerate([orange,shell,orange]):
            prism(section(0,0,.06+.2*i,.29-.08*i,.29-.08*i),
                  section(0,0,.26+.2*i,.21-.08*i,.21-.08*i),c)
    elif name=='tyres':
        for i in range(4):
            def ring(h):return [(.365*cos(tau*j/20),.365*sin(tau*j/20),h) for j in range(20)]
            prism(ring(.29*i),ring(.29*i+.28),dark)
    elif name in ('broadcast','camera'):
        for j in range(3):
            prism(section(.49*cos(j*tau/3),.49*sin(j*tau/3),0,.055,.055),
                  section(0,0,1.55,.07,.07),rim)
        box(0,0,1.54,.45,.72,.31,dark)
        box(0,-.42,1.55,.29,.14,.23,glass)
    else:
        w,d,h,c={'red':(.26,.26,.76,'ba2626'),'safety':(.56,1.66,.86,orange),
                 'cabin':(1.18,1.22,2.34,'3676a0'),'power':(1.23,2.1,1.39,'ecc746')}.get(name,(.6,1,.65,glass))
        box(0,0,.06,w,d,h-.06,c)
        box(0,0,0,w+.03,d+.03,.06,dark)
        box(0,0,h,w+.03,d+.03,.075,shell)
        box(0,-d/2,h*.51,w*.73,.035,h*.29,dark)
        for i in range(4):box(0,-d/2-.02,h*(.55+i*.06),w*.68,.03,.013,rim)
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(coords,[],faces)
    attr=mesh.color_attributes.new(name='COLOR_0',type='BYTE_COLOR',domain='POINT')
    for row,tint in zip(attr.data,colors):row.color=tint
    mesh.update()
    graph.objects.link(bpy.data.objects.new(name,mesh))

(root/'media').mkdir(exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(root/'public/models/service.glb'),export_format='GLB',
    export_yup=True,export_materials='NONE',export_normals=True,export_vertex_color='ACTIVE')
bpy.ops.wm.save_as_mainfile(filepath=str(root/'media/Baku-service.blend'),compress=True)
