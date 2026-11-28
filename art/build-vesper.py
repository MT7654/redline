"""Build Vesper's skinned mesh and animation clips in Blender.
Run blender --background --python art/build-vesper.py from this checkout.
"""
import bpy
import math
import sys
from pathlib import Path
from mathutils import Vector, Quaternion
from math import sin, cos, pi, tau

root=Path(sys._getframe().f_code.co_filename).resolve().parents[1]
original=bpy.context.window.scene
scene=bpy.data.scenes.new('Vesper | orbital siphon')
bpy.context.window.scene=scene
scene.render.fps=24

def B(p): return Vector((p[0],-p[2],p[1]))
def V(p): return Vector(p)
def bez(a,b,c,d,t):
    q=1-t
    return q*q*q*a+3*q*q*t*b+3*q*t*t*c+t*t*t*d

def material(name,color,rough=.48,metal=.05,emission=0,alpha=1):
    m=bpy.data.materials.new('Vesper '+name)
    m.diffuse_color=(*color,alpha);m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Roughness'].default_value=rough;p.inputs['Metallic'].default_value=metal
    p.inputs['Emission Color'].default_value=(*color,1);p.inputs['Emission Strength'].default_value=emission
    p.inputs['Alpha'].default_value=alpha
    if alpha<1:m.surface_render_method='DITHERED'
    mats.append(m)
    return len(mats)-1

mats=[]
ivory=material('weathered nacre',(.43,.42,.355),.41,.15)
ridge=material('polished shell ridge',(.605,.57,.476),.36,.16)
seam=material('mineral seam',(.166,.145,.138),.49,.1)
skin=material('dusk membrane',(.068,.058,.077),.47,.03)
vein=material('tendon',(.205,.16,.20),.42,.08)
socket=material('ink cartilage',(.019,.019,.026),.27,.03)
amber=material('amber iris',(.92,.255,.025),.25,.06,.62)
sun=material('gold limbus',(.93,.43,.045),.22,.10,.75)
glint=material('eye reflection',(.92,.81,.56),.14,.03,.55)
pupil=material('black pupil',(.006,.003,.002),.20,.03)
core=material('core flesh',(.30,.035,.74),.29,.06,1.55)
corelight=material('core filaments',(.73,.24,.96),.25,.11,1.65)
rib=material('translucent rib',(.66,.62,.68),.28,.08,0,.72)
crack=material('fracture',(.063,.037,.079),.62,.04)
lamps=[material('nerve '+str(i),(.37,.097,.61),.34,.04,.38) for i in range(5)]
verts=[];weights=[];faces=[];indices=[]
bones={}
def bone(name,head,tail,parent=None):bones[name]=(V(head),V(tail),parent);return name
body=bone('Mantle',(0,-.28,-.05),(0,.67,-.05))
head=bone('Cranium',(0,.42,.12),(0,1.53,.18),body)
eye=bone('WatchEye',(0,1.07,.77),(0,1.57,.77),head)
jaw=bone('LowerJaw',(0,.19,.60),(0,.35,1.08),head)
mouth=bone('MouthOrigin',(0,.21,1.17),(0,.37,1.17),head)
heart=bone('Heart',(0,-.65,.52),(0,-.12,.52),body)
plateBones=[bone('ValveLeft',(-1.09,.06,.32),(-1.09,.67,.32),body),bone('ValveRight',(1.09,.06,.32),(1.09,.67,.32),body),bone('ValveVentral',(0,-1.43,.30),(0,-.89,.30),body)]
ribBones=[bone('RibsLeft',(-.87,-.46,.33),(-.87,.03,.33),body),bone('RibsRight',(.87,-.46,.33),(.87,.03,.33),body)]
def vert(p,w):
    verts.append(B(p));weights.append(w if isinstance(w,dict) else {w:1});return len(verts)-1
def face(ids,m):faces.append(tuple(ids));indices.append(m)

def ball(center,size,m,w,rows=14,cols=28):
    c=V(center);sx,sy,sz=size
    top=vert(c+V((0,sy,0)),w); rings=[]
    for j in range(1,rows):
        v=j*pi/rows
        rings.append([vert(c+V((sx*sin(v)*cos(i*tau/cols),sy*cos(v),sz*sin(v)*sin(i*tau/cols))),w) for i in range(cols)])
    bot=vert(c-V((0,sy,0)),w)
    for i in range(cols):
        k=(i+1)%cols;face((top,rings[0][i],rings[0][k]),m);face((bot,rings[-1][k],rings[-1][i]),m)
    for a,b in zip(rings,rings[1:]):
        for i in range(cols):
            k=(i+1)%cols;face((a[i],b[i],b[k],a[k]),m)

def tube(points,radius,m,w,sides=9,detail=0):
    pts=[V(p) for p in points]; rings=[]
    for j,p in enumerate(pts):
        t=j/(len(pts)-1);a=(pts[min(j+1,len(pts)-1)]-pts[max(0,j-1)]).normalized()
        guide=V((0,0,1)) if abs(a.z)<.92 else V((0,1,0))
        u=a.cross(guide).normalized();v=a.cross(u).normalized()
        r=radius(t) if callable(radius) else radius
        r*=1+detail*cos(t*tau*19)
        weight=w(t) if callable(w) else w
        rings.append([vert(p+r*(u*cos(i*tau/sides)+v*sin(i*tau/sides)),weight) for i in range(sides)])
    for j,(a,b) in enumerate(zip(rings,rings[1:])):
        mat=m(j/(len(pts)-1)) if callable(m) else m
        for i in range(sides):
            k=(i+1)%sides;face((a[i],a[k],b[k],b[i]),mat)
    face(reversed(rings[0]),m(0) if callable(m) else m);face(rings[-1],m(1) if callable(m) else m)

def curve(a,b,c,d,steps=24):
    a,b,c,d=map(V,[a,b,c,d])
    return [bez(a,b,c,d,i/steps) for i in range(steps+1)]
def trace(a,b,c,d,r,m,w,steps=20,sides=7):
    tube(curve(a,b,c,d,steps),r,m,w,sides)
def ellipse(x,y,z,rx,ry,r,m,w):
    tube([(x+rx*cos(tau*i/40),y+ry*sin(tau*i/40),z) for i in range(41)],r,m,w,7)

# Deep mantle and a flared brow keep the eye legible from the three-quarter view.
ball((0,-.12,-.11),(1.18,1.55,.87),skin,body)
ball((0,.90,-.06),(1.15,.88,.86),ivory,head)
ball((0,1.00,.61),(.87,.56,.40),socket,head)
ball((0,1.07,.78),(.56,.415,.35),amber,eye,18,40)
ellipse(0,1.07,1.042,.375,.28,.021,sun,eye)
for i in range(23):
    a=i*tau/23
    pts=[(.33*cos(a),1.07+.25*sin(a),1.058),(.252*cos(a+.035),1.07+.195*sin(a+.035),1.096)]
    tube(pts,.009,sun,eye,5)
ball((0,1.07,1.106),(.098,.27,.034),pupil,eye)
ball((-.105,1.204,1.124),(.049,.048,.012),glint,eye,7,12)
for s in [-1,1]:
    trace((s*.07,1.50,.89),(s*.54,1.69,.97),(s*.85,1.35,.91),(s*1.12,1.17,.53),lambda t:.155*(1-.70*t),ridge,head)
    trace((s*.05,.71,.85),(s*.38,.56,1.04),(s*.78,.73,.85),(s*.91,1.0,.59),lambda t:.086*(1-.57*t),ivory,head)
    for i in range(3):
        y=1.36+i*.13
        trace((s*.09,y+.12,.46),(s*.53,y+.14,.45),(s*.92,y-.08,.29),(s*1.21,y-.40,-.07),lambda t:.032*(1-.71*t),seam,head,16,6)
    # Temple horns are laterally swept and recurved.
    trace((s*.79,1.29,.08),(s*1.67,1.41,.11),(s*1.91,1.86,-.64),(s*2.05,1.89,-1.21),lambda t:.23*(1-t)**.69+.009,ivory,head,28,12)
    trace((s*.92,1.34,.21),(s*1.40,1.46,.26),(s*1.82,1.68,-.46),(s*1.98,1.84,-.94),lambda t:.055*(1-t)+.006,ridge,head)

# Horizontal jaw, collar and inward fangs surround the actual launch socket.
ball((0,.26,.78),(.60,.28,.36),socket,head)
ball((0,.30,1.044),(.36,.16,.086),skin,head)
for s in [-1,1]:
    trace((s*.53,.55,.81),(s*.49,.40,1.15),(s*.41,.16,1.19),(s*.22,.08,1.08),lambda t:.13*(1-.49*t),ivory,jaw)
    trace((s*.22,.41,1.10),(s*.22,.33,1.19),(s*.24,.24,1.19),(s*.25,.22,1.16),lambda t:.04*(1-t)+.003,ridge,head,9)
trace((-.41,.18,1.05),(-.15,.08,1.22),(.20,.08,1.22),(.41,.18,1.05),.084,vein,jaw)

# The exposed organ has its own emissive channels and sits behind six flared ribs.
ball((0,-.61,.57),(.55,.63,.40),core,heart,18,32)
for i in range(7):
    a=tau*i/7
    trace((.13*cos(a),-.05,.67),(.50*cos(a+.4),-.24,.95),(.55*cos(a+.8),-.75,.97),(.22*cos(a+1),-1.16,.67),.038,corelight,heart,25)
for s in [-1,1]:
    for i in range(3):
        y=-.18-i*.35
        trace((s*.91,y+.13,.16),(s*.91,y+.24,.71),(s*.74,y+.19,1.02),(s*.25,y-.08,1.045),
              lambda t:.092*(1-.54*t),rib,ribBones[0 if s<0 else 1],24,10)
# Build compound nacre shutters as convex, double-backed ridged surfaces.
def shell(start,c1,c2,end,width,bone,lower=False):
    path=curve(start,c1,c2,end,24)
    surface=[];under=[];side=V((1,0,0)); rows=12
    for j,p in enumerate(path):
        t=j/(len(path)-1);d=(path[min(len(path)-1,j+1)]-path[max(0,j-1)]).normalized()
        side=V((-d.y,d.x,0)).normalized()
        wid=width*(.14+.86*sin(pi*t)**.60)*(1-.50*t)
        row=[];back=[]
        for i in range(rows+1):
            u=2*i/rows-1
            z=(1-u*u)*(.17+.15*sin(pi*t))+.018*cos(7*pi*u+2.2*t)*sin(pi*t)
            pp=p+side*u*wid
            row.append(vert(pp+V((0,0,z)),bone));back.append(vert(pp-V((0,0,.08)),bone))
        surface.append(row);under.append(back)
    for j in range(len(path)-1):
        for i in range(rows):
            a,b=surface[j],surface[j+1];c,d=under[j],under[j+1]
            m=ridge if i in [1,9] else ivory
            face((a[i],b[i],b[i+1],a[i+1]),m);face((c[i],c[i+1],d[i+1],d[i]),seam)
        for i in [0,rows]:face((surface[j][i],under[j][i],under[j+1][i],surface[j+1][i]),seam)
    for j in [0,len(path)-1]:
        for i in range(rows):face((surface[j][i],surface[j][i+1],under[j][i+1],under[j][i]),seam)
for s in [-1,1]:
    bn=plateBones[0 if s<0 else 1]
    shell((s*1.12,.17,.40),(s*1.01,-.20,.96),(s*.49,-.48,1.13),(-s*.085,-.86,1.12+(s+1)*.039),.58,bn)
    for j in range(2):
        trace((s*(1.09-j*.05),.03+j*.04,.59),(s*(.97-j*.12),-.21+j*.03,1.08),
              (s*(.55-j*.08),-.51+j*.05,1.38),(s*.12,-.73+j*.035,1.31),lambda t:.018*(1-.55*t),seam,bn)
shell((0,-1.48,.26),(-.02,-1.19,.89),(.035,-.92,1.14),(.01,-.53,1.22),.64,plateBones[2],True)
for s in [-1,1]:
    trace((s*.36,-1.43,.21),(s*.66,-1.14,.42),(s*.92,-.98,.14),(s*1.19,-.72,-.42),lambda t:.145*(1-.86*t),ivory,body)

# One crack follows the left plate's own rigid weight; the material activates at two HP.
for a,b,c,d in [
    ((-.84,-.30,1.20),(-.72,-.31,1.34),(-.73,-.44,1.39),(-.61,-.45,1.41)),
    ((-.61,-.45,1.41),(-.59,-.54,1.41),(-.47,-.54,1.40),(-.42,-.62,1.40)),
    ((-.72,-.37,1.39),(-.79,-.39,1.37),(-.8,-.43,1.37),(-.86,-.47,1.34))]:
    trace(a,b,c,d,.018,crack,plateBones[0],8,6)

# Four tapered, weighted nerve chains. The luminous pearls count from mantle to tip.
chains=[]
for s in [-1,1]:
    for row in range(2):
        prefix=('Port' if s<0 else 'Starboard')+('Ventral' if row else 'Dorsal')
        if row:
            path=curve((s*.76,-.87,-.19),(s*2.15,-1.61,.06),(s*2.11,-2.05,.33),(s*3.10,-1.63,.63),48)
        else:
            path=curve((s*.88,.48,-.32),(s*2.25,.84,-.54),(s*2.59,-.77,.15),(s*3.70,-.30,.39),48)
        names=[]
        for j in range(4):names.append(bone(prefix+str(j+1),path[j*12],path[(j+1)*12],body if j==0 else names[-1]))
        chains.append((s,row,names))
        def wt(t):
            u=min(3,t*4);i=int(u);k=min(3,i+1);f=u-i
            return {names[i]:1} if i==k else {names[i]:1-f,names[k]:f}
        tube(path,lambda t:(.265 if row else .315)*(1-t)**.76+.016,skin,wt,12,.068)
        for i in range(1,16):
            t=i/16;j=round(t*48);r=(.265 if row else .315)*(1-t)**.76+.016
            pos=path[j]+V((0,.2*r,.88*r))
            ball(pos,(r*.40,r*.22,r*.14),lamps[min(4,int(t*5))],wt(t),5,9)
        tracePts=[p+V((0,.03,(.16 if row else .19)*(1-j/48)+.02)) for j,p in enumerate(path)]
        tube(tracePts,lambda t:.038*(1-t)+.009,vein,wt,6)
        ball(path[46],(.043,.04,.04),lamps[4],wt(.96),6,10)
# Skin folds beneath the mantle keep the back organic in oblique views.
for i in range(6):
    y=1.05-i*.32
    trace((-1.03,y,-.18),(-.75,y+.26,-.99),(.64,y+.27,-1.01),(1.03,y,-.18),lambda t:.055+.045*sin(pi*t),ivory,body)
lids=[]
for s in [-1,1]:
    name=bone('UpperLid' if s>0 else 'LowerLid',(0,1.06+s*.26,.85),(0,1.2+s*.26,.85),head)
    lids.append(name)
    trace((-.52,1.04+s*.08,.94),(-.37,1.06+s*.39,1.115),(.36,1.06+s*.39,1.115),(.52,1.04+s*.08,.94),
          lambda t:.031+.065*sin(pi*t),ivory,name,25,9)

try:
    import bmesh
    geo=bpy.data.meshes.new('Vesper | sculpted anatomy')
    geo.from_pydata(verts,[],faces);geo.update()
    model=bpy.data.objects.new('Vesper Anatomy',geo);scene.collection.objects.link(model)
    for m in mats:geo.materials.append(m)
    for p,i in zip(geo.polygons,indices):p.material_index=i;p.use_smooth=True
    bm=bmesh.new();bm.from_mesh(geo);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(geo);bm.free()
    col=geo.color_attributes.new(name='Mineral grain',type='BYTE_COLOR',domain='POINT')
    for j,v in enumerate(geo.vertices):
        x,y,z=v.co
        value=.90+.035*sin(17*x+6*cos(3*z))+.035*sin(23*z+7*y+x)
        col.data[j].color=(value,value*.986+.012,value*.985+.014,1)
    geo.color_attributes.active_color=col
    arm=bpy.data.armatures.new('Vesper deformation skeleton')
    rig=bpy.data.objects.new('Vesper Skeleton',arm);scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active=rig;rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for name,(a,b,parent) in bones.items():
        eb=arm.edit_bones.new(name);eb.head=B(a);eb.tail=B(b)
        if parent:eb.parent=arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    groups={n:model.vertex_groups.new(name=n) for n in bones}
    for j,weightsAt in enumerate(weights):
        for n,w in weightsAt.items():
            if w>.00001:groups[n].add([j],w,'REPLACE')
    armMod=model.modifiers.new('Tendril and valve deformation','ARMATURE');armMod.object=rig
    model.parent=rig
    def rotate(name,axis,deg):
        pb=rig.pose.bones[name]
        local=pb.bone.matrix_local.to_quaternion().inverted()@B(axis)
        pb.rotation_quaternion=pb.rotation_quaternion@Quaternion(local,math.radians(deg))
    def move(name,offset):
        pb=rig.pose.bones[name];pb.location=pb.bone.matrix_local.to_quaternion().inverted()@B(offset)
    def poseKeys(f,unfold,openCore,charge=0,kick=0,collapse=0,breath=0,hit=0):
        for pb in rig.pose.bones:
            pb.rotation_mode='QUATERNION';pb.rotation_quaternion=(1,0,0,0);pb.scale=(1,1,1);pb.location=(0,0,0)
        rotate(body,(1,0,0),-4*(1-unfold)+breath*2.2+hit*12+collapse*42)
        rotate(body,(0,0,1),-14*(1-unfold)+hit*10-collapse*31)
        move(body,(hit*.13,breath*.048-collapse*.19,-hit*.20))
        rotate(head,(1,0,0),-28*(1-unfold)+breath*1.4+kick*6-collapse*21)
        rotate(plateBones[0],(0,0,1),-100*openCore-9*unfold+collapse*30)
        rotate(plateBones[1],(0,0,1),100*openCore+10*unfold-collapse*31)
        rotate(plateBones[2],(1,0,0),-82*openCore-7*unfold+collapse*22)
        rotate(ribBones[0],(0,0,1),-26*openCore-collapse*10)
        rotate(ribBones[1],(0,0,1),26*openCore+collapse*10)
        rotate(jaw,(1,0,0),-34*charge-7*openCore+kick*9)
        move(jaw,(0,-.17*charge,.04*charge))
        look=max(.018,unfold*(1-.50*collapse))
        rig.pose.bones[eye].scale=(1,look,1)
        move(lids[0],(0,.21*(1-look),.045*(1-look)))
        move(lids[1],(0,-.22*(1-look),.06*(1-look)))
        rig.pose.bones[heart].scale=(1+breath*.052,1+breath*.076,1+breath*.04)
        for s,row,chain in chains:
            for i,bn in enumerate(chain):
                fold=(1-unfold)*(24 if row else 28)*(1+i*.10)
                spread=charge*(9 if row else 8)*(1-i*.16)
                rotate(bn,(0,0,1),s*(fold+spread*(1 if row else -1)+breath*sin(i+.6*row)*2+collapse*(19 if row else 24)))
                rotate(bn,(0,1,0),s*(6*(1-unfold)+charge*3+collapse*9))
        for pb in rig.pose.bones:
            pb.keyframe_insert(data_path='rotation_quaternion',frame=f)
            pb.keyframe_insert(data_path='location',frame=f)
            pb.keyframe_insert(data_path='scale',frame=f)
    clips={
      'VesperEntrance':[(1,[0,0]),(13,[.03,0]),(25,[.40,0]),(36,[.83,0]),(44,[1,0])],
      'VesperArmored':[(1,[1,0,0,0,0,-.6]),(36,[1,0,0,0,0,.8]),(73,[1,0,0,0,0,-.6])],
      'VesperCharge':[(1,[1,0]),(18,[1,0,.30]),(35,[1,0,.79]),(47,[1,0,1]),(53,[1,0,1,1]),(67,[1,0,.52]),(78,[1,0,.23])],
      'VesperExpose':[(1,[1,0]),(6,[1,.45]),(13,[1,1.02]),(23,[1,1]),(40,[1,1,0,0,0,.45])],
      'VesperHit':[(1,[1,0]),(3,[1,0,0,0,0,0,1]),(7,[1,0,0,0,0,0,-.29]),(16,[1,0])],
      'VesperDefeat':[(1,[1,1]),(8,[1,1.15,0,.9]),(22,[.88,.54,0,0,.23]),(37,[.6,.09,0,0,.68]),(51,[.20,0,0,0,1])],
    }
    rig.animation_data_create()
    for title,keys in clips.items():
        rig.animation_data.action=None
        for f,params in keys:poseKeys(f,*params)
        action=rig.animation_data.action;action.name=title
        rig.animation_data.action=None
        track=rig.animation_data.nla_tracks.new();track.name=title
        track.strips.new(title,1,action)
        track.mute=True
    for pb in rig.pose.bones:
        pb.location=(0,0,0);pb.rotation_quaternion=(1,0,0,0);pb.scale=(1,1,1)
    scene.frame_set(1);bpy.context.view_layer.update()
    bpy.data.libraries.write(str(root/'art/vesper.blend'),{scene},fake_user=True,compress=True)
    model.select_set(True);rig.select_set(True);bpy.context.view_layer.objects.active=rig
    out=root/'public/models/vesper.glb'
    bpy.ops.export_scene.gltf(filepath=str(out),use_selection=True,use_active_scene=True,export_format='GLB',
        export_cameras=False,export_lights=False,export_animations=True,export_animation_mode='NLA_TRACKS',
        export_force_sampling=True,export_anim_single_armature=False,export_frame_step=2,
        export_skins=True,export_vertex_color='ACTIVE',export_morph=False)
    import json,struct
    blob=out.read_bytes();length=struct.unpack_from('<I',blob,12)[0];doc=json.loads(blob[20:20+length])
    exported=[a['name'] for a in doc.get('animations',[])]
    assert set(exported)==set(clips),'Missing/extra animation clips: '+str(exported)
    assert len(doc.get('skins',[]))==1
    result={'clips':exported,'bones':len(bones),'bytes':len(blob),'triangles':sum(doc['accessors'][p['indices']]['count']//3 for m in doc['meshes'] for p in m['primitives'])}
finally:
    if bpy.context.mode!='OBJECT':bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.window.scene=original
