"""Bake the prototypes into a small GLB. Keep the editable placements in Blender."""
from pathlib import Path
import json, math
import bpy
import numpy as np
root=Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bank=json.loads((root/'.cache/fronts.json').read_text())
layout=json.loads((root/'public/data/fronts.json').read_text())
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
templates=bpy.data.collections.new('Baku | prototypes')
scene.collection.children.link(templates)
protos={}
for name,(xyz,tri,c) in bank.items():
    geo=bpy.data.meshes.new(name)
    geo.from_pydata(xyz,[],tri)
    assert not geo.validate(verbose=True), name
    tint=geo.color_attributes.new(name='COLOR_0',type='BYTE_COLOR',domain='POINT')
    tint.data.foreach_set('color',np.column_stack((np.array(c),np.ones(len(c)))).astype('f').ravel())
    geo.update()
    obj=bpy.data.objects.new(name,geo)
    templates.objects.link(obj)
    protos[name]=obj
bpy.ops.export_scene.gltf(filepath=str(root/'public/models/fronts.glb'),export_format='GLB',
    export_yup=True,export_normals=True,export_vertex_color='ACTIVE',export_materials='NONE')
mat=bpy.data.materials.new('Architectural stone, iron and wood')
mat.use_nodes=True
tree=mat.node_tree
vertex=tree.nodes.new('ShaderNodeVertexColor')
vertex.layer_name='COLOR_0'
tree.links.new(vertex.outputs['Color'],tree.nodes.get('Principled BSDF').inputs['Base Color'])
templates.hide_render=templates.hide_viewport=True
for label,items in layout.items():
    geo=protos[label].data
    geo.materials.append(mat)
    group=bpy.data.collections.new('Baku | '+label)
    scene.collection.children.link(group)
    for j,(x,north,z,yaw,sx,sy,sz,tone) in enumerate(items):
        obj=bpy.data.objects.new(label+'_%05d'%j,geo)
        obj.location=(x,north,z)
        obj.rotation_euler[2]=yaw
        obj.scale=(sx,sz,sy)
        group.objects.link(obj)
(root/'media').mkdir(exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'media/Baku-Fronts.blend'),compress=True)
print('Blender prototypes',len(bank),'triangles', sum(len(a[1]) for a in bank.values()), flush=True)
