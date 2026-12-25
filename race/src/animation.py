"""Bake the same replay, with native keyframes and a chase and onboard camera per driver."""
raw=np.load(build/'qa.npz')
ss=raw['s'];ll=raw['lane']
vehicles=json.loads((build/'race.json').read_text(encoding='utf8'))['grid']
template=collections['08 Cars'];template.hide_render=True;template.hide_viewport=True
fps=25;sc.render.fps=fps;sc.render.fps_base=1;sc.frame_start=1
sc.frame_end=round(max(d['end'] for d in vehicles)*fps)+1
sc.sync_mode='FRAME_DROP'
teams={
'Mercedes':'a8c0c4 09fce1 141e26', 'Red Bull Racing':'111b45 ffcb09 de1436',
'Aston Martin':'00775d c3f04c 052b2a','McLaren':'ff7204 ff9800 1d2630',
'Alpine':'1864dc ff99cf fd94c4','Ferrari':'e10e21 fff3d4 f02628',
'Williams':'053da7 10baff 152456','Racing Bulls':'eaebf3 eb3442 284fda',
'Audi':'b7bcc1 f64615 191a1d','Haas F1 Team':'f3f3f4 fc2232 191920',
'Cadillac':'3b3d44 c4b799 e9ebee'}
def recolor(ob,cols):
    if ob.type!='MESH':return
    attr=ob.data.color_attributes['Col']
    data=np.empty(len(attr.data)*4,dtype='f')
    attr.data.foreach_get('color_srgb',data)
    data=data.reshape(-1,4)
    def rgb(c):return np.array([int(c[j:j+2],16) for j in [0,2,4]])/255.
    for a,b in cols.items():
        ix=np.all(np.abs(data[:,:3]-rgb(a))<.002,axis=1)
        data[ix,:3]=rgb(b)
    attr.data.foreach_set('color_srgb',data.ravel())
def curve(ob,prop,ix,times,vals):
    if not ob.animation_data:
        anim=ob.animation_data_create();anim.action=bpy.data.actions.new(ob.name+' | Lap timing')
    fc=ob.animation_data.action.fcurve_ensure_for_datablock(ob,data_path=prop,index=ix)
    fc.keyframe_points.add(len(times))
    fc.keyframe_points.foreach_set('co',np.column_stack([times,vals]).astype('f').ravel())
    fc.keyframe_points.foreach_set('interpolation',np.ones(len(times),dtype='i'))
    fc.update()
def addcamera(base,name,xyz,dest,lens):
    ob=bpy.data.objects.new(name,bpy.data.cameras.new(name))
    collection.objects.link(ob);ob.parent=base;ob.location=xyz
    ob.rotation_euler=(V(dest)-V(xyz)).to_track_quat('-Z','Y').to_euler()
    ob.data.clip_start=.065;ob.data.clip_end=1200;ob.data.lens=lens
    return ob
for i,d in enumerate(vehicles):
    name=d['id']+'  '+str(d['n'])+'  '+d['name']
    collection=bpy.data.collections.new('Race   /   '+name)
    sc.collection.children.link(collection)
    carrier=bpy.data.objects.new(name,None);collection.objects.link(carrier)
    carrier.empty_display_size=.28
    carrier['Number']=d['n'];carrier['Team']=d['team'];carrier['Result']=d['finish']
    stop=min(len(ss[i]),int(5*(d['end']+2.55))+1)
    s=ss[i,:stop];lane=ll[i,:stop];times=np.arange(len(s))*5+1
    pos3=np.stack([np.interp(s%N,np.arange(N+1),np.r_[x,x[0]]) for x in R.T],1)
    h=np.unwrap(heading);h=np.r_[h,h[0]+round((h[-1]-h[0])/tau)*tau]
    a=np.interp(s%N,np.arange(N+1),h)
    pos3[:,0]-=np.sin(a)*lane;pos3[:,1]+=np.cos(a)*lane;pos3[:,2]+=.026
    gradient=np.arctan2(delta[:,2],np.linalg.norm(delta[:,:2],axis=1))
    for j in range(3):curve(carrier,'location',j,times,pos3[:,j])
    curve(carrier,'rotation_euler',2,times,np.unwrap(a)-pi*.5)
    curve(carrier,'rotation_euler',0,times,np.interp(s%N,np.arange(N),gradient))
    for j in range(3):curve(carrier,'scale',j,[times[-1],times[-1]+1],[1,0])
    colors=dict(zip(['08bb9f','fff208','fb26ec'],teams[d['team']].split()))
    colors['f69802']=['fed000','f53b38','ff8f00','0662dc','dfff04','f8ff24','f85073','058bea'][i%8]
    colors['ffd431']={'M':'ffd431','S':'f7313b','H':'f2f2f2'}[d['tyres'][0][1]]
    for mesh in list(template.objects):
        wheel=mesh.name.startswith('Wheel_')
        for sign in ([-1,1] if wheel else [0]):
            ob=mesh.copy();ob.data=mesh.data.copy();ob.name=name+' / '+mesh.name
            collection.objects.link(ob);ob.parent=carrier
            recolor(ob,colors)
            if wheel:
                front=mesh.name.startswith('Wheel_Front')
                ob.location=(sign*(.848 if front else .797),1.76 if front else -1.72,.363)
                curve(ob,'rotation_euler',0,times,-s/.361)
    addcamera(carrier,d['id']+' | Onboard',(0,-.643,1.16),(0,14,-.62),16)
    trail=addcamera(carrier,d['id']+' | Chase',(0,-8.78,2.97),(0,4.7,.77),21)
    if i==0:sc.camera=trail
    if i%6==0:log('Baked',name)
for n,t in [('Lights out',0),('SC 1',3253.84),('SC 2',4128.84),('Final lap',vehicles[0]['laps'][-2]),('Flag',vehicles[0]['end'])]:
    sc.timeline_markers.new(n,frame=1+round(t*fps))
sc.frame_set(1)

