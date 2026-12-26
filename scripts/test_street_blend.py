"""Validate the final assembled city file, independent of Blender's build session.
blender -b -t 2 --factory-startup --python-exit-code 1 -P scripts/test_street_blend.py
"""
import bpy
import json
from pathlib import Path

project = Path(__file__).resolve().parents[1]
plan = json.loads((project/'public/data/streets.json').read_text())
kit = json.loads((project/'public/data/fronts.json').read_text())
bpy.ops.wm.open_mainfile(filepath=str(project/'media/Baku-Streets.blend'), load_ui=False)
scene = bpy.context.scene
assert scene.unit_settings.system == 'METRIC'
blocks = bpy.data.collections['01 • Blocks | OSM']
placed = bpy.data.collections['05 • Linked stone, timber and ironwork']
assert len(blocks.objects) == len(plan['blocks'])
assert len(placed.all_objects) == sum(map(len,kit.values()))
for name,instances in kit.items():
    objects = placed.children['Baku | '+name].objects
    assert len(objects)==len(instances)
    model = objects[0].data
    assert 'COLOR_0' in model.color_attributes
    for i, (x,north,z,angle,sx,sy,sz,tone) in enumerate(instances):
        node=objects[name+'_%05d'%i]
        assert node.data == model
        values=[*node.location,node.rotation_euler[2],*node.scale]
        assert max(abs(a-b) for a,b in zip(values,[x,north,z,angle,sx,sz,sy])) < .00025
images=[im for im in bpy.data.images if im.source=='FILE' and im.filepath]
assert images and all(im.packed_file for im in images)
print('PASS:',len(blocks.objects),'buildings,',len(placed.all_objects),'transforms,',
      len(kit),'linked meshes,',len(images),'packed textures.')
