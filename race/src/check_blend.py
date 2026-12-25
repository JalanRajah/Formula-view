import bpy
s=bpy.context.scene
print('scene',s.frame_start,s.frame_end,s.render.fps,s.camera.name)
cars=[o for o in s.objects if o.type=='EMPTY' and 'Number' in o]
assert len(cars)==22
rus=next(o for o in cars if o['Number']==63)
ver=next(o for o in cars if o['Number']==3)
for sec in [0,2,7,60,3389,5775,5882.143,5882.339,5923.5]:
    f=sec*25+1
    s.frame_set(int(f),subframe=f-int(f))
    print(sec,tuple(round(x,2) for x in rus.location),tuple(round(x,2) for x in ver.location),len([c for c in cars if c.scale.x>.5]))
    if sec==0:assert abs(rus.location.x-86)<2
    if sec==5882.143:assert abs(rus.location.x)<1
    if sec==5882.339:assert abs(ver.location.x)<1
print('BAKU CHECK OK')

