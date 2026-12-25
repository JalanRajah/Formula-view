def material(kind):
    if kind in mats:return mats[kind]
    m=bpy.data.materials.new('Baku  /  '+kind)
    m.use_nodes=True
    nt=m.node_tree
    v=nt.nodes.new('ShaderNodeVertexColor');v.layer_name='Col';v.location=(-620,300)
    bs=nt.nodes.get('Principled BSDF')
    nt.links.new(v.outputs[0],bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value={'glass':.26,'road':.89,'body':.58}.get(kind,.48)
    if kind=='glass':bs.inputs['Metallic'].default_value=.28
    if kind=='light':
        nt.links.new(v.outputs[0],bs.inputs['Emission Color'])
        bs.inputs['Emission Strength'].default_value=2
    if kind=='net':
        bs.inputs['Alpha'].default_value=.11
        m.surface_render_method='DITHERED'
    mats[kind]=m
    return m
doc={'asset':{'version':'2.0','generator':'Blender procedural environment | Baku'},'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'materials':[],'accessors':[],'bufferViews':[]}
binbuf=bytearray();matids={}
def data(arr,fmt,typ,target,normalized=False,limits=False):
    while len(binbuf)%4:binbuf.append(0)
    doc['bufferViews'].append(dict(buffer=0,byteOffset=len(binbuf),byteLength=arr.nbytes,target=target))
    binbuf.extend(arr.tobytes(order='C'))
    it=dict(bufferView=len(doc['bufferViews'])-1,componentType=fmt,count=len(arr),type=typ)
    if normalized:it['normalized']=True
    if limits:it.update({'min':arr.min(axis=0).tolist(),'max':arr.max(axis=0).tolist()})
    doc['accessors'].append(it)
    return len(doc['accessors'])-1
def glb_part(ob,kind):
    mesh=ob.data
    if kind not in matids:
        matids[kind]=len(doc['materials'])
        item=dict(name=kind,doubleSided=True,pbrMetallicRoughness=dict(metallicFactor=.05,roughnessFactor=.61))
        if kind=='net':
            item['alphaMode']='BLEND';item['pbrMetallicRoughness']['baseColorFactor']=[1,1,1,.125]
        doc['materials'].append(item)
    n=len(mesh.vertices)
    v=np.empty(n*3,'f');mesh.vertices.foreach_get('co',v)
    v=v.reshape(-1,3)[:,[0,2,1]].copy();v[:,2]*=-1
    v=np.round(v,4)
    col=np.empty(n*4,'f');mesh.color_attributes['Col'].data.foreach_get('color',col)
    col=(col.reshape(-1,4)*65535).round().astype('<u2')
    mesh.calc_loop_triangles()
    indices=np.empty(len(mesh.loop_triangles)*3,'i')
    mesh.loop_triangles.foreach_get('vertices',indices)
    if n<65535:indices=indices.astype('<u2')
    attr={'POSITION':data(v,5126,'VEC3',34962,False,True),'COLOR_0':data(col,5123,'VEC4',34962,True)}
    prim=dict(attributes=attr,indices=data(indices,5123 if n<65535 else 5125,'SCALAR',34963),material=matids[kind])
    doc['meshes'].append(dict(name=ob.name,primitives=[prim]))
    doc['scenes'][0]['nodes'].append(len(doc['nodes']))
    doc['nodes'].append(dict(mesh=len(doc['meshes'])-1,name=ob.name))
def save_glb():
    while len(binbuf)%4:binbuf.append(0)
    doc['buffers']=[{'byteLength':len(binbuf)}]
    meta=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode()
    while len(meta)%4:meta+=b' '
    block=struct.pack('<4sIII4s',b'glTF',2,28+len(binbuf)+len(meta),len(meta),b'JSON')+meta+struct.pack('<I4s',len(binbuf),b'BIN\0')+binbuf
    (build/'Baku.glb').write_bytes(block)
    (build/'scene.gz').write_bytes(gzip.compress(block,compresslevel=5,mtime=0))
def mesh_scene():
    palette={}
    for (section,name,kind),g in bags.items():
        if not g.v: continue
        if section not in collections:
            collections[section]=bpy.data.collections.new(section)
            sc.collection.children.link(collections[section])
        mesh=bpy.data.meshes.new(name+' '+kind)
        mesh.from_pydata(g.v,[],g.f)
        mesh.update()
        for col in set(g.c):
            if col in palette:continue
            s=np.array([int(col[j:j+2],16)/255 for j in (0,2,4)])
            palette[col]=tuple(np.where(s<.04045,s/12.92,((s+.055)/1.055)**2.4))+(1.,)
        attr=mesh.color_attributes.new(name='Col',type='BYTE_COLOR',domain='POINT')
        attr.data.foreach_set('color',np.array([palette[c] for c in g.c],dtype=np.float32).reshape(-1))
        mesh.color_attributes.active_color=attr
        mesh.materials.append(material(kind))
        ob=bpy.data.objects.new(name+('  /  '+kind if kind!='body' else ''),mesh)
        collections[section].objects.link(ob)
        glb_part(ob,kind)
        g.v.clear();g.c.clear();g.f.clear()
    log(len(doc['nodes']),'objects,',sum(len(o.data.loop_triangles) for o in sc.objects),'triangles')
