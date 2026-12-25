"""Baku race geometry, in metres. +X follows the start straight towards Turn 1."""
import bpy, bmesh, os, sys, math, random, time, struct, json, zlib, gzip
from pathlib import Path
from mathutils import Vector, Matrix, Euler
from math import sin,cos,tau,pi,sqrt,radians
from contextlib import contextmanager
import numpy as np

base=Path(__file__).resolve().parents[1]
out=base.parent/'output'/'race'
out.mkdir(exist_ok=True,parents=True)
build=base/'build'
build.mkdir(exist_ok=True)
begin=time.time()
def log(*args):print('[%5.1fs]'%(time.time()-begin),*args,flush=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.unit_settings.system='METRIC'
rng=random.Random(7143)
V=Vector
I=Matrix.Identity(4)
T=I
@contextmanager
def at(x=0,y=0,z=0,a=0,rot=None):
    global T
    before=T
    T=T @ Matrix.Translation((x,y,z)) @ (Matrix.Rotation(a,4,'Z') if rot is None else Euler(rot,'XYZ').to_matrix().to_4x4())
    yield
    T=before

snow='eff2f2'; white='fcfdff'; pearl='d5dadd'; grey='a2acb2'; alloy='859098'
steel='566370'; charcoal='363d46'; dark='202732'; carbon='171e27'; black='10151a'
tarmac='828587'; glass='344d61'; skyglass='49738c'; navy='10243c'; red='e51832'
wine='7e1939'; yellow='ffc81a'; ice='8ae4f8'; aqua='08a5b7'; orange='ff7219'; teal='00baa8'
bags={}; collections={}; mats={}
class Geo:
    def __init__(self):
        self.v=[]; self.f=[]; self.c=[]
    def add(self,pts,faces,c):
        n=len(self.v)
        if T is I:self.v.extend(pts)
        else:self.v.extend(tuple(T@V(p)) for p in pts)
        self.f.extend(tuple(n+i for i in f) for f in faces)
        self.c.extend([c]*len(pts))
def group(section,name,kind='body'):
    global G,sect,tag
    sect=section;tag=name
    G=bags.setdefault((sect,name,kind),Geo())
@contextmanager
def layer(kind):
    global G
    before=G
    G=bags.setdefault((sect,tag,kind),Geo())
    yield
    G=before
def plane(points,c):G.add(points,[tuple(range(len(points)))],c)
cube=((0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7))
def box(x,y,z,w,d,h,c):
    l=x-w/2;r=x+w/2;s=y-d/2;n=y+d/2;b=z-h/2;t=z+h/2
    G.add([(l,s,b),(r,s,b),(r,n,b),(l,n,b),(l,s,t),(r,s,t),(r,n,t),(l,n,t)],cube,c)
def rim(points,closed=True,caps=True):
    n=len(points[0]); m=len(points)
    faces=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(m-1) for j in range(n if closed else n-1)]
    if caps:faces+=[tuple(range(n-1,-1,-1)),tuple(range(n*(m-1),n*m))]
    return [p for row in points for p in row],faces
def loft(points,c,closed=True,caps=True):
    p,f=rim(points,closed,caps);G.add(p,f,c)
def beam(a,b,r,c,n=6,r2=None,cap=True):
    a=V(a);b=V(b);v=(b-a).normalized()
    if not v.length:return
    u=v.cross(V((0,0,1)) if abs(v.z)<.96 else V((0,1,0))).normalized()
    w=v.cross(u)
    circle=[u*cos(tau*i/n)+w*sin(tau*i/n) for i in range(n)]
    loft([[tuple(pt+o*rad) for o in circle] for pt,rad in ((a,r),(b,r if r2 is None else r2))],c,True,cap)
def pole(x,y,z,r,h,c,n=10,r2=None):
    beam((x,y,z-h/2),(x,y,z+h/2),r,c,n,r2)
def orb(x,y,z,rx,ry,rz,c,n=10,m=6):
    pts=[]
    for j in range(m+1):
        a=(j/m-.5)*pi
        pts.append([(x+rx*cos(a)*cos(tau*i/n),y+ry*cos(a)*sin(tau*i/n),z+rz*sin(a)) for i in range(n)])
    loft(pts,c,True,False)
def path(points,r,c,n=6):
    for a,b in zip(points,points[1:]):beam(a,b,r,c,n)
def tint(c,f):
    return ''.join('%02x'%min(255,max(0,round(int(c[i:i+2],16)*f))) for i in (0,2,4))
def gl(x,y,z,w,d,h,c=glass):
    with layer('glass'):box(x,y,z,w,d,h,c)
def lit(x,y,z,w,d,h,c=white):
    with layer('light'):box(x,y,z,w,d,h,c)
def panel(x,y,z,w,h,c):
    plane([(x-w/2,y-h/2,z),(x+w/2,y-h/2,z),(x+w/2,y+h/2,z),(x-w/2,y+h/2,z)],c)
def rounded(x,y,z,w,d,h,c,bevel=.05):
    b=min(bevel,w*.45,h*.45,d*.45)
    def ring(z,a,t):
        u=w/2-a;v=d/2-a
        return [(x+xx,y+yy,z) for xx,yy in ((-u+t,-v),(u-t,-v),(u,-v+t),(u,v-t),(u-t,v),(-u+t,v),(-u,v-t),(-u,-v+t))]
    loft([ring(z-h/2,b*.65,b*.4),ring(z-h/2+b,0,b),ring(z+h/2-b,0,b),ring(z+h/2,b*.65,b*.4)],c)

fonts={}
words={}
def word(txt,font):
    key=(txt,font)
    if key not in words:
        cu=bpy.data.curves.new('type','FONT')
        if font not in fonts:
            path=Path('C:/Windows/Fonts')/(font+'.ttf')
            fonts[font]=bpy.data.fonts.load(str(path)) if path.exists() else bpy.data.fonts.get('Bfont Regular')
        if fonts[font]:cu.font=fonts[font]
        cu.body=txt;cu.resolution_u=3;cu.align_x='CENTER';cu.align_y='CENTER';cu.space_character=1.05
        ob=bpy.data.objects.new('mark',cu)
        sc.collection.objects.link(ob)
        dg=bpy.context.evaluated_depsgraph_get()
        ev=ob.evaluated_get(dg); m=ev.to_mesh()
        verts=[(v.co.x,v.co.y) for v in m.vertices]
        faces=[tuple(f.vertices) for f in m.loop_triangles]
        if len(verts):
            l=min(v[0] for v in verts);r=max(v[0] for v in verts)
            b=min(v[1] for v in verts);t=max(v[1] for v in verts)
            words[key]=([((u-(l+r)*.5)/(r-l),(v-(b+t)*.5)/(t-b)) for u,v in verts],faces)
        else:words[key]=([],[])
        ev.to_mesh_clear()
        bpy.data.objects.remove(ob,do_unlink=True)
        bpy.data.curves.remove(cu)
    return words[key]
def text(txt,x,y,z,w,h,c=white,side='S',font='arialbd',slant=0):
    coords,faces=word(txt,font)
    right,up={'S':((1,0,0),(0,0,1)),'N':((-1,0,0),(0,0,1)),'E':((0,1,0),(0,0,1)),'W':((0,-1,0),(0,0,1)),'Z':((1,0,0),(0,1,0)),'F':((0,1,0),(-1,0,0)),'B':((0,-1,0),(1,0,0)),'D':((-1,0,0),(0,-1,0))}[side]
    a=V(right)*w;b=V(up)*h+V(right)*slant;o=V((x,y,z))
    with layer('ink'):G.add([tuple(o+a*u+b*v) for u,v in coords],faces,c)
