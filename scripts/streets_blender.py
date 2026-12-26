"""Editable city layer for Baku. Run scripts/atlas.py first, then blender -b -P this_file."""
from pathlib import Path
import bpy, json, math
import numpy as np

root=Path(__file__).resolve().parents[1]
source=root/'public'
data=json.loads((source/'data/streets.json').read_text())
track=np.array(json.loads((source/'data/track.json').read_text()))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene['Attribution']=data['credit']
scene['Source']=data['source']
scene['Axis']='X east, Y north, Z height. Metres in replay coordinates.'
scene.unit_settings.system='METRIC'
def layer(name):
    obj=bpy.data.collections.new(name)
    scene.collection.children.link(obj)
    return obj
urban=layer('01 • Blocks | OSM')
plot=layer('02 • Boulevard and shoreline')
road=layer('03 • Course alignment')
tools=layer('04 • Service equipment | source objects')
tools.hide_render=True
tools.hide_viewport=True

def surface(name,path):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    bsdf=m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value=.86
    t=m.node_tree.nodes.new('ShaderNodeTexImage')
    t.image=bpy.data.images.load(str(path))
    t.image.pack()
    t.location=(-460,205)
    m.node_tree.links.new(t.outputs['Color'],bsdf.inputs['Base Color'])
    return m

walls=[surface('Facade %02d'%k,root/'.cache/baku-skins'/('wall%d.png'%k)) for k in range(8)]
mapmat=surface('Baku | © OpenStreetMap contributors',source/'surfaces/district.jpg')
asphalt=surface('Asphalt | Poly Haven CC0',source/'surfaces/clean_asphalt.jpg')
def create(name,pts,faces,uv,materials,where,mat_ix=None):
    geo=bpy.data.meshes.new(name)
    geo.from_pydata(pts,[],faces)
    for material in materials:geo.materials.append(material)
    if mat_ix is not None:geo.polygons.foreach_set('material_index',np.array(mat_ix,'i'))
    geo.uv_layers.new(name='UVMap').data.foreach_set('uv',np.asarray(uv,dtype='f').ravel())
    geo.update()
    obj=bpy.data.objects.new(name,geo)
    where.objects.link(obj)
    return obj

for uid,kind,near,top,height,ends,flat,tri in data['blocks']:
    coords=np.array(flat).reshape(-1,2)*.1
    centre=coords.mean(axis=0)
    coords-=centre
    points=[(x,y,height) for x,y in coords]
    polys=np.array(tri).reshape(-1,3).tolist()
    uv=(coords[tri]/[19,29]).tolist()
    mat=[7]*len(polys)
    start=0
    for end in ends:
        for i in range(start,end):
            a,b=coords[i],coords[i+1 if i+1<end else start]
            length=np.linalg.norm(b-a)
            if length<.15:continue
            lv=max(1,int(height/3.6+.5))
            bays=max(1,int(length/(3.75 if kind>=4 else 3.19)+.5))
            shop=kind<4 and near<110 and lv>=3 and length>6
            rise=4.12 if shop else 0.
            ranges=[(-16,0,7,2,0),(rise,height,kind,(lv-int(shop))*.25,0)]
            if shop:ranges.append((0,rise,6,.25,((uid+uid//7)%4)*.25))
            for lo,hi,k,dv,v in ranges:
                j=len(points)
                points.extend([(*a,lo),(*b,lo),(*b,hi),(*a,hi)])
                polys.append((j,j+1,j+2,j+3))
                uv.extend([[0,v],[bays*.25,v],[bays*.25,v+dv],[0,v+dv]])
                mat.append(k)
        start=end
    offset=data.get('relationOffset',100_000_000_000)
    kind='Relation' if uid>=offset else 'Way'
    osm_id=uid%offset
    o=create('%s %d'%(kind,osm_id),points,polys,uv,walls,urban,mat)
    o.location=(*centre,top-height)
    o['OSM '+kind.lower()]=str(osm_id)
    o['Height in scene m']=height

x0,yn,w,h=data['bounds']
z=np.array(data['terrain'])*.1
rows,cols=z.shape
X,Y=np.meshgrid(np.linspace(0,1,cols),np.linspace(0,1,rows))
coords=np.stack((x0+X*w,yn-Y*h,z),axis=-1).reshape(-1,3)
uv=np.stack((X,1-Y),axis=-1).reshape(-1,2)
a=np.arange(z.size).reshape(z.shape)[:-1,:-1].reshape(-1)
f=np.stack([a,a+cols,a+1,a+1,a+cols,a+cols+1],axis=-1).reshape(-1,3)
create('Terrain and park plan',coords.tolist(),f.tolist(),uv[f].reshape(-1,2),[mapmat],plot)

axis=np.roll(track[:,:2],-1,axis=0)-np.roll(track[:,:2],1,axis=0)
axis/=np.linalg.norm(axis,axis=1)[:,None]
edge=axis[:,::-1]*[-1,1]*track[:,3,None]
p=[];f=[];uv=[]
for i,(x,y,z,width) in enumerate(track):
    for sign in [-1,1]:p.append((x+sign*edge[i,0],y+sign*edge[i,1],z))
    j=(i+1)%len(track)
    f.append((i*2,j*2,2*j+1,2*i+1))
    uv.extend([(0,i/4.25),(0,(i+1)/4.25),(3.25,(i+1)/4.25),(3.25,i/4.25)])
create('Baku 6003 m | racing surface reference',p,f,uv,[asphalt],road)
# A hidden kit, with each prototype individually editable at the local origin.
with bpy.data.libraries.load(str(root/'media/Baku-service.blend')) as (src,dst):dst.objects=list(src.objects)
for item in dst.objects:tools.objects.link(item)
decoration=layer('05 • Linked stone, timber and ironwork')
with bpy.data.libraries.load(str(root/'media/Baku-Fronts.blend')) as (src,dst):
    dst.collections=[c for c in src.collections if c.startswith('Baku | ') and 'prototypes' not in c]
for group in dst.collections:decoration.children.link(group)
print('Linked architecture',len(decoration.all_objects),flush=True)
sun=bpy.data.lights.new('September sun','SUN');sun.energy=2.9
lamp=bpy.data.objects.new('September sun',sun)
scene.collection.objects.link(lamp)
lamp.rotation_euler=(.65,-.65,-.41)
world=bpy.data.worlds.new('Day')
scene.world=world;world.color=(.32,.46,.59)
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type!='VIEW_3D':continue
        v=area.spaces.active
        v.clip_end=15000
        v.region_3d.view_location=(-760,-342,0)
        v.region_3d.view_distance=2250
        v.shading.color_type='TEXTURE'
        v.shading.show_cavity=True
        v.overlay.show_overlays=False
assert all(im.packed_file for im in bpy.data.images if im.source=='FILE')
print('EDITABLE BUILDINGS',len(urban.objects),'SERVICE KIT',len(tools.objects),flush=True)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'media/Baku-Streets.blend'),compress=True)
