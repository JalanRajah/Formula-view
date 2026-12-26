"""Export the private, editable car collection. Run in a fresh background Blender instance."""
from pathlib import Path
import bpy
import subprocess
import json
import sys
from mathutils import Vector
from math import radians
ROOT=Path(__file__).resolve().parents[1]
numbers=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ['63','3','16','1','10','87','23','30','5','11','14']
entries=json.loads((ROOT/'public/models/cars/teams.json').read_text())
subprocess.run(['node', 'scripts/editor_glb.mjs', *numbers],cwd=ROOT,check=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.name='Formula View | 2026'
scene.unit_settings.system='METRIC'
scene.world=bpy.data.worlds.new('Caspian light')
scene.world.color=(.45,.57,.75)
scene.render.engine='CYCLES'
scene.cycles.samples=64
scene.cycles.use_denoising=False
for i,n in enumerate(numbers):
    info=entries[n]
    name=f"{info['team'].upper()}  #{n}"
    existing=set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(ROOT/'.cache/editor'/(n+'.glb')))
    new=set(scene.objects)-existing
    meshes=[o for o in new if o.type=='MESH']
    assert len(meshes)>20 and any(o.name.startswith('driver_helmet') for o in new)
    assert sum(o.name.startswith('wheel_'+side) for o in new for side in ('FL','FR','RL','RR'))>=4
    group=bpy.data.collections.new(name)
    scene.collection.children.link(group)
    chassis=bpy.data.objects.new(name,None)
    group.objects.link(chassis)
    chassis.empty_display_size=.18
    chassis['source']='osadavc · Vegas GP 2026 · authorized private study'
    chassis['model']=info['team']
    chassis['driver_number']=int(n)
    for o in new:
        for collection in list(o.users_collection):collection.objects.unlink(o)
        group.objects.link(o)
        if not o.parent:o.parent=chassis
        if o.type=='EMPTY':o.empty_display_size=.038
        o.name=n+'_'+o.name
    chassis.location=(3.27*(i%4),7.25*(i//4),0)
    bpy.context.view_layer.update()
    pts=[o.matrix_world@Vector(v) for o in meshes for v in o.bound_box]
    extents=[max(q[j] for q in pts)-min(q[j] for q in pts) for j in range(3)]
    assert 5.15<extents[1]<5.7 and 1.84<extents[0]<2.04,extents
    print('EDITOR',n,len(meshes),extents,flush=True)
    if not i:hero=chassis
for c in list(bpy.data.collections):
    if not c.objects and not c.children: bpy.data.collections.remove(c)
bpy.ops.object.light_add(type='SUN',location=(-5,-5,7))
sun=bpy.context.object
sun.data.energy=3.1
sun.data.angle=radians(3)
sun.rotation_euler=(.49,-.56,-.47)
bpy.ops.object.camera_add(location=(-6.4, -7.15, 2.85))
cam=bpy.context.object
cam.rotation_euler=(Vector((0,-.15,.5))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.lens=60
scene.camera=cam
bpy.ops.object.select_all(action='DESELECT')
hero.select_set(True)
bpy.context.view_layer.objects.active=hero
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type!='VIEW_3D':continue
        v=area.spaces.active
        v.overlay.show_overlays=False
        v.shading.color_type='TEXTURE'
        v.region_3d.view_distance=7.3
        v.region_3d.view_location=(0,0,.51)
        v.region_3d.view_rotation=cam.rotation_euler.to_quaternion()
        v.region_3d.view_perspective='PERSP'
bpy.ops.file.pack_all()
assert all(m.packed_file for m in bpy.data.images if m.source=='FILE')
print('PACKED IMAGES',len([m for m in bpy.data.images if m.packed_file]))
out=ROOT/'media'/'Baku-26-paddock.blend'
out.parent.mkdir(exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(out),compress=True)
