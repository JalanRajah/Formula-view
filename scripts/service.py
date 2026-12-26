"""Bake portable assets with Blender. Run from repo root with Blender 4.3 or newer."""
from pathlib import Path
import sys
import bpy
import numpy as np
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"/"vegas_kit"))
import vehicles as v

bpy.ops.wm.read_factory_settings(use_empty=True)
library={
    'loader':v.telehandler(.64,1.1,False), 'van':v.van(), 'truck':v.boxtruck(8.0),
    'cabin':v.toilet(), 'power':v.generator(), 'cart':v.cart(),
    'safety':v.waterbarrier(), 'case':v.flightcase(), 'tent':v.tent((222,221,213),3.1,1),
    'broadcast':v.tvcam(), 'red':v.bigextinguisher(), 'camera':v.jib(), 'scooter':v.scooter(),
    'cone':v.cone(), 'tyres':v.stack(4,False), 'medical':v.ambulance()
}
for label, obj in library.items():
    xyz, faces, rgb = [], [], []
    for pts, normal, c, glow, art, _, ao in obj.bake():
        if art or len(pts)<3:continue
        start=len(xyz)
        xyz.extend(pts.tolist())
        faces.append(tuple(range(start,len(xyz))))
        col=np.clip(c,0,1)*(ao*.90+.10)[:,None]
        rgb.extend(np.column_stack([col,np.ones(len(pts))]).tolist())
    geo=bpy.data.meshes.new(label)
    geo.from_pydata(xyz,[],faces)
    geo.color_attributes.new(name='COLOR_0', type='BYTE_COLOR', domain='POINT').data.foreach_set('color',np.array(rgb,'f').ravel())
    geo.update()
    o=bpy.data.objects.new(label,geo)
    bpy.context.collection.objects.link(o)
    print(label, len(faces),flush=True)

bpy.ops.export_scene.gltf(filepath=str(ROOT/'public/models/service.glb'),export_format='GLB',
    export_yup=True,export_materials='NONE',export_normals=True,export_vertex_color='ACTIVE')
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'media/Baku-service.blend'),compress=True)
