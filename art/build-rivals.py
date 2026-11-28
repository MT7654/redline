"""Build both editable Redline opponents with Blender --background --python art/build-rivals.py."""
import bpy
import bmesh
import math
import sys
from pathlib import Path
from mathutils import Vector

root=Path(sys._getframe().f_code.co_filename).resolve().parents[1]
original=bpy.context.window.scene
def mat(name,color,rough=.38,metal=.54,emit=0):
    m=bpy.data.materials.new('RL rival / '+name)
    m.diffuse_color=(*color,1)
    m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Roughness'].default_value=rough
    p.inputs['Metallic'].default_value=metal
    if emit:
        p.inputs['Emission Color'].default_value=(*color,1)
        p.inputs['Emission Strength'].default_value=emit
    return m

def coord(v):return (v[0],-v[2],v[1])
def add(name,vertices,faces,m,bevel=.025):
    geo=bpy.data.meshes.new(name)
    geo.from_pydata([coord(v) for v in vertices],[],faces)
    geo.update()
    bm=bmesh.new();bm.from_mesh(geo);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(geo);bm.free()
    o=bpy.data.objects.new(name,geo)
    scene.collection.objects.link(o)
    o.data.materials.append(m)
    if bevel:
        b=o.modifiers.new('Rolled edges','BEVEL');b.width=bevel;b.segments=2
        o.modifiers.new('Plate normals','WEIGHTED_NORMAL')
    batches[batch].append(o)
    return o

def plate(name,plan,y,depth,m,bevel=.022):
    n=len(plan)
    v=[(x,y+t*depth/2,z) for t in [-1,1] for x,z in plan]
    f=[tuple(range(n)),tuple(reversed(range(n,2*n)))]
    for i in range(n):j=(i+1)%n;f.append((i,i+n,j+n,j))
    return add(name,v,f,m,bevel)

def hull(name,x,stations,m,bevel=.03):
    shape=[(-.73,-1),(.73,-1),(1,-.52),(1,.42),(.55,1),(-.55,1),(-1,.42),(-1,-.52)]
    v=[(x+sx*w,y+sy*h,z) for z,w,h,y in stations for sx,sy in shape]
    n=8
    f=[tuple(reversed(range(n))),tuple(range(len(v)-n,len(v)))]
    for k in range(len(stations)-1):
        for j in range(n):
            a=k*n+j;b=k*n+(j+1)%n;f.append((a,b,b+n,a+n))
    return add(name,v,f,m,bevel)

def nozzle(x,y,z,r,m,lip):
    rows=[(z-.35,r*.77),(z-.16,r),(z+.1,r*.95),(z+.1,r*.67),(z-.18,r*.62)]
    v=[]
    for zz,rr in rows:
        for j in range(16):
            a=j*math.tau/16;v.append((x+rr*math.cos(a),y+rr*math.sin(a),zz))
    f=[]
    for j in range(16):
        for k in range(4):
            a=16*k+j;b=16*k+(j+1)%16;f.append((a,b,b+16,a+16))
    add('Exhaust heat shield',v,f,m,.009)
    hull('Hot exhaust socket',x,[(z-.17,r*.64,r*.64,y),(z-.15,r*.64,r*.64,y)],lip,.002)

def ellipsoid(name,pos,scale,m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=12,location=coord(pos))
    o=bpy.context.object;o.name=name;o.scale=(scale[0],scale[2],scale[1]);o.data.materials.append(m)
    for p in o.data.polygons:p.use_smooth=True
    batches[batch].append(o)

def side(points,s):return [(s*x,z) for x,z in points]

def cinder():
    global batch
    batch='Spine'
    hull('Cinder saddle',0,[(-2.0,.16,.10,.02),(-1.2,.52,.28,.04),(-.1,.70,.46,.05),(1.15,.57,.31,-.03),(1.68,.36,.18,-.04)],shell)
    ellipsoid('Amber dorsal glass',(0,.39,-.44),(.40,.24,.75),glass)
    for s in [-1,1]:
        hull('Twin cinder nacelle',s*.88,[(-2.55,.095,.09,.03),(-1.92,.27,.23,.05),(-.84,.40,.36,.03),(.28,.40,.41,.03),(1.52,.36,.39,0),(1.95,.28,.29,-.03)],shell)
        hull('Copper forward ramp',s*.88,[(-2.16,.15,.07,.14),(-1.33,.24,.12,.27),(-.32,.28,.12,.34)],paint)
        for j in range(4):
            z=.02+j*.29
            hull('Aft heat jacket',s*.88,[(z,.37,.34,.05),(z+.17,.36,.35,.05)],iron)
        nozzle(s*.88,-.01,1.94,.34,alloy,light)
        batch='Foil L' if s<0 else 'Foil R'
        wing=[(.73,-1.17),(1.40,-.84),(2.8,.43),(3.24,.58),(3.15,1.10),(2.35,.87),(1.9,.92),(1.27,1.48),(.80,1.34)]
        plate('Swept segmented ceramic foil',side(wing,s),.04,.23,paint,.04)
        plate('Graphite trailing trim',side([(1.28,1.16),(2.05,.62),(2.87,.82),(3.14,.88),(3.14,1.07),(2.30,.88),(1.31,1.45)],s),.18,.045,iron)
        plate('Wing shoulder livery',side([(1.03,-.67),(1.17,-.57),(2.42,.49),(2.15,.48)],s),.18,.035,ivory)
        for j in range(3):
            x=1.35+j*.19
            plate('Venting comb',side([(x,-.1+j*.12),(x+.10,-.02+j*.12),(x+.06,.47+j*.05),(x-.065,.46+j*.05)],s),.19,.03,iron)
        plate('Tip heat strip',side([(2.75,.51),(3.17,.64),(3.11,.72),(2.72,.62)],s),.171,.04,light)
        batch='Spine'

def vesper():
    global batch
    batch='Spine'
    hull('Needle cockpit',0,[(-2.74,.045,.06,.03),(-1.7,.21,.18,.06),(-.53,.40,.29,.05),(.51,.44,.26,.02),(1.02,.23,.16,0)],ivory)
    ellipsoid('Vesper dorsal glass',(0,.27,-.72),(.26,.22,.86),glass)
    plate('Central split stripe',[(-.065,-2.43),(.065,-2.43),(.094,-1.21),(-.094,-1.21)],.19,.025,paint)
    for s in [-1,1]:
        hull('Independent thrust cradle',s*.53,[(-.35,.10,.15,-.10),(.4,.24,.22,-.11),(1.08,.25,.23,-.09),(1.59,.19,.16,-.08)],iron)
        nozzle(s*.53,-.08,1.56,.20,alloy,light)
        batch='Foil L' if s<0 else 'Foil R'
        crescent=[(.22,-.94),(.79,-.67),(1.68,-.90),(2.48,-1.38),(2.95,-2.05),(3.03,-1.67),(2.81,-.70),(2.24,.23),(1.48,.79),(.58,.96),(.24,.55)]
        plate('Forward crescent',side(crescent,s),.04,.18,ivory,.039)
        signal=[(.50,.70),(1.45,.51),(2.10,.04),(2.65,-.65),(2.9,-1.41),(2.74,-.58),(2.18,.20),(1.47,.68),(.59,.85)]
        plate('Violet crescent stripe',side(signal,s),.139,.027,paint)
        plate('Violet ventral stripe',side(signal,s),-.061,.021,paint)
        plate('Recessed crescent shutter',side([(.5,-.44),(1.28,-.46),(2.04,-.68),(1.60,-.24),(.95,.035),(.47,.00)],s),.146,.026,iron)
        plate('Silk light guide',side([(.83,-.25),(1.39,-.37),(1.80,-.50),(1.49,-.30),(.80,-.14)],s),.165,.021,light)
        for j in range(3):
            x=1.12+j*.29;z=.15-j*.13
            plate('Shutter gill',side([(x,z),(x+.08,z-.04),(x+.16,z+.11),(x+.08,z+.15)],s),.146,.026,alloy)
        batch='Spine'

try:
    stats={}
    for key,build in [('cinderwing',cinder),('vesper',vesper)]:
        scene=bpy.data.scenes.new('REDLINE | '+key.title())
        bpy.context.window.scene=scene
        batches={'Spine':[],'Foil L':[],'Foil R':[]}
        shell=mat(key+' painted shell',(.235,.078,.041) if key=='cinderwing' else (.14,.15,.28))
        paint=mat(key+' racing livery',(.84,.144,.022) if key=='cinderwing' else (.215,.047,.58),.34,.34)
        iron=mat(key+' graphite',(.055,.071,.083),.41,.65)
        alloy=mat(key+' brushed alloy',(.27,.31,.35),.28,.80)
        ivory=mat(key+' pale ceramic',(.69,.62,.50) if key=='cinderwing' else (.56,.66,.75),.32,.37)
        glass=mat(key+' canopy',(.12,.055,.016) if key=='cinderwing' else (.055,.043,.15),.16,.64)
        light=mat(key+' optical strip',(.99,.30,.025) if key=='cinderwing' else (.50,.13,.94),.29,.10,2)
        build()
        bpy.context.view_layer.update()
        bpy.data.libraries.write(str(root/'art'/(key+'.blend')),{scene},fake_user=True,compress=True)
        merged=[]
        for label,objects in batches.items():
            bpy.ops.object.select_all(action='DESELECT')
            for o in objects:o.select_set(True)
            bpy.context.view_layer.objects.active=objects[0]
            bpy.ops.object.convert(target='MESH')
            bpy.ops.object.join()
            o=bpy.context.view_layer.objects.active;o.name=key+' '+label;merged.append(o)
        for o in merged:o.select_set(True)
        out=root/'public/models'/(key+'.glb')
        bpy.ops.export_scene.gltf(filepath=str(out),use_selection=True,use_active_scene=True,export_format='GLB',export_cameras=False,export_lights=False,export_animations=False)
        stats[key]={'parts':sum(len(x) for x in batches.values()),'bytes':out.stat().st_size}
    result=stats
finally:
    bpy.context.window.scene=original
