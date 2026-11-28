"""Regenerate Redline's editable pressure glove and service gantry in background Blender.
Run in a disposable Blender process; pass the project root in REDLINE_ART_ROOT.
All coordinates below are expressed in the game's Y-up, negative-Z-forward space.
"""
import bpy, math, random, os, json
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(os.environ.get("REDLINE_ART_ROOT", Path(__file__).resolve().parents[1]))
OUT = ROOT / "public" / "models"
SOURCE = ROOT / "art"
OUT.mkdir(exist_ok=True, parents=True)
scene = bpy.data.scenes.new("REDLINE | EVA engineering")
if bpy.context.window:
    bpy.context.window.scene = scene
scene.unit_settings.system = 'METRIC'
collection = None
objects = []
palette = {}

def material(key, srgb, metal, rough, glow=0):
    def linear(v):
        u = v / 255
        return u / 12.92 if u <= .04045 else ((u + .055) / 1.055) ** 2.4
    color = [linear(int(srgb[i:i+2],16)) for i in (0,2,4)]
    m = bpy.data.materials.new("RL / " + key)
    m.diffuse_color=(*color,1)
    m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*color,1)
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Roughness'].default_value=rough
    if glow:
        bs.inputs['Emission Color'].default_value=(*color,1)
        bs.inputs['Emission Strength'].default_value=glow
    palette[key]=m
    return key

titanium=material("Shot-peened titanium","6c7375",.91,.34)
edge=material("Burnished fasteners","a5a9a5",.95,.24)
armor=material("Ceramic graphite","45494a",.64,.37)
pearl=material("Weathered zirconia","a8a99d",.54,.36)
fabric=material("Aramid pressure liner","24282a",.04,.82)
gasket=material("Nitrile seals","171b1c",.12,.60)
copper=material("Copper thermal bus","9d6948",.82,.34)
vermilion=material("Rescue enamel","a93d26",.52,.36)
beacon=material("Amber cathode","ff9638",.12,.27,2.4)
core=material("Ice aperture","99e5df",.22,.22,2.3)
glass=material("Inspection glass","263f45",.68,.16)
ivory=material("Service cerakote","b4b1a1",.52,.42)
ochre=material("Crane enamel","ad7532",.56,.44)

def xyz(v):
    return (v[0],-v[2],v[1])

def geom(name, verts, faces, mat, smooth=False):
    me=bpy.data.meshes.new(name)
    me.from_pydata([xyz(v) for v in verts],[],faces)
    me.materials.append(palette[mat])
    me.update()
    # Local triplanar projection keeps photometric scratches in real scale on every module.
    uv=me.uv_layers.new(name='Surface scale')
    for poly in me.polygons:
        poly.use_smooth=smooth
        n=poly.normal
        dominant=max(range(3),key=lambda a:abs(n[a]))
        axes=((1,2),(0,2),(0,1))[dominant]
        for index in poly.loop_indices:
            co=me.vertices[me.loops[index].vertex_index].co
            uv.data[index].uv=(co[axes[0]],co[axes[1]])
    ob=bpy.data.objects.new(name,me);collection.objects.link(ob);objects.append(ob)
    return ob

def bevel(ob,width,segments=2):
    b=ob.modifiers.new('Break machined edges','BEVEL');b.width=width;b.segments=segments
    b.limit_method='ANGLE'
    w=ob.modifiers.new('Face-weighted normals','WEIGHTED_NORMAL');w.keep_sharp=True
    return ob

def loft(name, rings, mat, n=20, power=1.0, smooth=True):
    # Ring entries carry longitudinal station, centre, width and depth.
    pts=[]
    for y,x,z,w,d in rings:
        for k in range(n):
            a=2*math.pi*k/n
            c,s=math.cos(a),math.sin(a)
            pts.append((x+math.copysign(abs(c)**power,c)*w,y,z+math.copysign(abs(s)**power,s)*d))
    faces=[tuple(range(n))]
    for j in range(len(rings)-1):
        for k in range(n):
            i=j*n+k;u=j*n+(k+1)%n
            faces.append((i,i+n,u+n,u))
    faces.append(tuple(reversed(range(len(pts)-n,len(pts)))))
    return geom(name,pts,faces,mat,smooth)

def shingle(name,rows,mat):
    # Formed metal surface with returned edges, a crown and compressed tip profile.
    profile=[(-1,-.24),(-1,.04),(-.93,.39),(-.68,.80),(-.31,1),(.29,1),(.68,.80),(.93,.39),(1,.04),(1,-.24),(.82,-.37),(-.82,-.37)]
    n=len(profile);pts=[]
    for y,x,z,w,h in rows:
        pts.extend((x+a*w,y,z+b*h) for a,b in profile)
    faces=[tuple(reversed(range(n)))]
    for j in range(len(rows)-1):
        for k in range(n):
            i=j*n+k;u=j*n+(k+1)%n
            faces.append((i,u,u+n,i+n))
    faces.append(tuple(range(len(pts)-n,len(pts))))
    # Profile traces the +Z crown clockwise from left; face normals are oriented out.
    return geom(name,pts,faces,mat,True)

def tube(name,points,radii,mat,n=12):
    pts=[]; mid=[Vector(p) for p in points]
    for j,p in enumerate(mid):
        tangent=(mid[min(j+1,len(mid)-1)]-mid[max(j-1,0)]).normalized()
        u=tangent.cross(Vector((0,0,1)))
        if u.length<.03:u=tangent.cross(Vector((0,1,0)))
        u.normalize();v=tangent.cross(u).normalized()
        pts.extend(tuple(p+radii[j]*(u*math.cos(2*math.pi*k/n)+v*math.sin(2*math.pi*k/n))) for k in range(n))
    faces=[tuple(reversed(range(n)))]
    for j in range(len(mid)-1):
        for k in range(n):
            i=j*n+k;u=j*n+(k+1)%n
            faces.append((i,u,u+n,i+n))
    faces.append(tuple(range(len(pts)-n,len(pts))))
    return geom(name,pts,faces,mat,True)

def beam(name,a,b,r,mat,n=12):
    return tube(name,[a,b],[r,r],mat,n)

def slab(name, center, dims, mat, chamfer=0):
    x,y,z=center;w,h,d=[a*.5 for a in dims]
    pts=[(x+sx*w,y+sy*h,z+sz*d) for sz in (-1,1) for sy in (-1,1) for sx in (-1,1)]
    ob=geom(name,pts,[(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)],mat)
    if chamfer:bevel(ob,chamfer)
    return ob

def panel(name,corners,depth,mat,bevel_size=0):
    # x/y polygon in positively facing Z; accept either 2D winding direction.
    area=sum(corners[k][0]*corners[(k+1)%len(corners)][1]-corners[(k+1)%len(corners)][0]*corners[k][1] for k in range(len(corners)))
    if area<0:corners=corners[::-1]
    n=len(corners);pts=list(corners)+[(x,y,z-depth) for x,y,z in corners]
    fs=[tuple(range(n)),tuple(reversed(range(n,2*n)))]+[(i,n+i,n+(i+1)%n,(i+1)%n) for i in range(n)]
    ob=geom(name,pts,fs,mat)
    if bevel_size:bevel(ob,bevel_size)
    return ob

def fastener(x,y,z,r=.016):
    beam("Inset Torx bezel",(x,y,z-.006),(x,y,z),r,edge,10)
    beam("Dark socket",(x,y,z),(x,y,z+.0016),r*.47,gasket,6)

def glove():
    loft("Pressure gauntlet / tapered forearm",[
        (-1.63,.045,-.025,.37,.31),(-1.51,.035,-.022,.39,.32),(-1.24,.02,-.016,.405,.32),
        (-.93,.014,-.025,.398,.28),(-.62,.018,-.03,.35,.25),(-.38,.03,-.04,.292,.235),
        (-.16,.025,-.04,.255,.21),(.1,.006,-.02,.25,.175)],fabric,32,.78)
    # Primary load path and overlapping dorsal lames.
    for sign in [-1,1]:
        route=[(sign*.30,-1.53,-.18),(sign*.374,-1.14,-.12),(sign*.31,-.65,-.09),(sign*.245,-.31,-.03)]
        tube("Braided return hose",route,[.045,.048,.039,.035],gasket,14)
        route2=[(x*.96,y,z+.045) for x,y,z in route];tube("Titanium guide",route2,[.023,.024,.024,.021],titanium,10)
    for i,(y0,y1,w,z) in enumerate([(-1.59,-1.08,.402,.246),(-1.15,-.72,.391,.226),(-.79,-.37,.345,.210)]):
        rows=[(y0,-.013,z-.022,.82*w,.055),(y0+.055,-.018,z,.98*w,.085),
              ((y0+y1)*.5,-.008,z+.009,w,.100),(y1-.07,.012,z-.01,w*.80,.093),(y1,.031,z-.019,w*.56,.060)]
        shingle("Dorsal scale %d / tungsten skirt"%i,[(y-.017,x,z-.028,w*1.024,h) for y,x,z,w,h in rows],titanium)
        shingle("Dorsal scale %d / lacquer"%i,rows,pearl if i==2 else armor)
        for sign in [-1,1]:
            fastener(sign*.202,(y0+y1)/2,z+.099,.018)
        # Inset channel with articulated protective vanes.
        for k in range(5 if i==0 else 3):
            y=y0+.12+k*.038
            slab("Flush exhaust slot",(0,y,z+.110),(.18,.020,.01),gasket,.004)
    for k in range(3):
        panel("Thermal index",[(.17,-.65+k*.071,.304),(.251,-.62+k*.071,.283),(.239,-.585+k*.071,.282),(.159,-.614+k*.071,.309)],.008,vermilion,.003)
    for i in range(6):
        y=-.32+i*.053;w=.258+abs(i-3)*.005
        loft("Wrist bellows %02d"%i,[(y-.015,.021,-.037,w,.211),(y-.007,.021,-.037,w+.012,.224),(y+.010,.021,-.037,w+.012,.224),(y+.017,.021,-.037,w,.212)],gasket,32,.82)
    for i,y in enumerate([-.38,-.018]):
        loft("Wrist seal retaining ring",[(y-.028,.02,-.035,.291,.239),(y-.018,.02,-.035,.303,.247),(y+.016,.02,-.035,.303,.247),(y+.028,.02,-.035,.290,.236)],titanium,32,.78)
    loft("Pressurized flexible hand",[(.002,.01,-.018,.231,.17),(.08,-.016,-.02,.29,.183),(.22,-.029,-.015,.343,.192),(.40,-.019,-.015,.362,.164),(.54,.001,-.006,.344,.133),(.59,.012,-.022,.302,.1)],fabric,32,.74)
    back=[(.056,-.004,.115,.142,.072),(.095,-.027,.127,.245,.088),(.195,-.034,.125,.302,.112),(.342,-.024,.117,.316,.125),(.45,.004,.108,.305,.114),(.51,.013,.086,.270,.077)]
    shingle("Metacarpal / magnesium subframe",[(y-.013,x,z-.018,w*1.04,h) for y,x,z,w,h in back],titanium)
    shingle("Metacarpal / zirconia shield",back,pearl)
    for k,(fx,w) in enumerate([(-.244,.079),(-.085,.084),(.082,.079),(.232,.069)]):
        dy=[.008,.05,.02,-.047][k]
        # Padded finger closes towards the palm. Taper and independent length break the fence-like silhouette.
        rows=[(.44+dy,fx,.004,w,.096),(.535+dy,fx,.030,w*1.08,.102),(.628+dy,fx,.019,w*.98,.091),
              (.711+dy,fx,-.014,w*.90,.083),(.776+dy,fx,-.075,w*.85,.080),
              (.793+dy,fx,-.15,w*.76,.070),(.755+dy,fx,-.22,w*.65,.064),(.687+dy,fx,-.255,w*.48,.044)]
        loft("Aramid digit %d"%k,rows,fabric,16,.82)
        # Three contoured phalange caps; a titanium cut line remains visible around each.
        root=[(.471+dy,fx,.101,w*.73,.030),(.503+dy,fx,.109,w*.97,.044),
              (.571+dy,fx,.117,w*.94,.054),(.603+dy,fx,.099,w*.77,.034)]
        shingle("Knuckle floating frame",[(y,x,z-.012,ww*1.09,hh) for y,x,z,ww,hh in root],edge)
        shingle("Knuckle segmented dome",root,armor)
        for y,z,ww,hh in [(.665,.084,.88,.033),(.752,.004,.72,.028)]:
            shingle("Phalanx ceramic",[(y-.042+dy,fx,z+.015,w*ww*.78,hh*.62),(y-.019+dy,fx,z+.012,w*ww,hh),(y+.025+dy,fx,z-.012,w*ww,hh),(y+.041+dy,fx,z-.027,w*ww*.70,hh*.68)],titanium if k==0 else pearl)
        for ky,kz in [(.605,.050),(.714,-.021)]:
            beam("Ceramic articulation pin",(fx-w-.006,ky+dy,kz),(fx+w+.006,ky+dy,kz),.026,titanium,14)
            beam("Recessed axle",(fx+w+.007,ky+dy,kz),(fx+w+.009,ky+dy,kz),.013,gasket,8)
        # Each extensor cable emerges from its own metacarpal pocket.
        tube("Tendon actuator",[(fx*.50,.227,.241),(fx*.71,.315,.237),(fx*.9,.405,.214),(fx,.481+dy,.149)],[.015,.018,.017,.013],gasket,8)
        tube("Tendon guide",[(fx*.55,.24,.248),(fx*.75,.324,.243),(fx*.93,.411,.219)],[.005,.007,.005],titanium,8)
    # Opposed thumb sweeps forward and curls inward.
    tube("Opposed thumb / pressure bladder",[(-.24,.14,-.025),(-.342,.19,-.036),(-.402,.305,-.072),(-.439,.411,-.132),(-.417,.50,-.194),(-.374,.535,-.23)],[.097,.102,.087,.078,.068,.042],fabric,18)
    shingle("Thumb root bell",[(.139,-.265,.003,.079,.047),(.182,-.314,.025,.096,.058),(.266,-.371,.017,.083,.048),(.313,-.392,-.002,.061,.033)],armor)
    shingle("Thumb distal guard",[(.306,-.396,-.013,.058,.037),(.353,-.416,-.035,.072,.048),(.426,-.431,-.067,.066,.035),(.477,-.418,-.109,.045,.023)],pearl)
    # Dense radial aperture, sunk inside the palm rather than carried as a flat puck.
    for z,r,m in [(-.192,.163,gasket),(-.207,.151,titanium),(-.217,.128,copper),(-.224,.109,gasket),(-.227,.089,edge),(-.232,.077,core)]:
        beam("Palm induction aperture",(-.009,.285,z+.016),(-.009,.285,z),r,m,32)
    for i in range(12):
        a=i*math.tau/12;dx,dz=math.cos(a),math.sin(a)
        beam("Aperture tooth",(-.009+dx*.13,.285+dz*.13,-.217),(-.009+dx*.13,.285+dz*.13,-.221),.009,gasket,6)
    for x in [-.12,0,.12]:
        tube("Palm flex channel",[(x,.038,-.168),(x*.98,.107,-.185),(x*.92,.139,-.175)],[.013,.015,.011],gasket,8)
    # Inlays on dorsal shield, burnished around a very small status lens.
    panel("Diagonal enamel inlay",[(-.23,.183,.218),(-.211,.210,.226),(-.062,.159,.228),(-.074,.137,.218)],.007,vermilion)
    for i in range(3):
        slab("Condition indicator",(.05+i*.041,.19,.243),(.027,.013,.006),beacon if i==0 else copper,.002)
    for x,y,z in [(-.243,.247,.218),(.221,.291,.226),(-.19,.115,.203),(.185,.146,.214)]:
        fastener(x,y,z,.014)

def gantry():
    # A pressurised maintenance drum and skeletal transfer crane. +X is outboard.
    for x in [-1.6,1.6]:
        for y in [-1.95,-.56]:
            beam("Box truss longeron",(x,y,-4.62),(x,y,4.62),.12,titanium,8)
        for k in range(5):
            z=-4.4+k*2.2
            beam("Side lattice diagonal",(x,-1.9,z),(x,-.58,z+1.04),.072,armor,8)
            beam("Side lattice diagonal",(x,-.58,z+1.04),(x,-1.90,z+2.07),.072,armor,8)
    slab("Pressure vault",(0,.36,.2),(3.25,1.96,7.48),armor,.31)
    for i in range(4):
        z=-2.62+i*1.86
        slab("Ceramic micrometeorite tile",(0,1.38,z),(2.88,.26,1.69),ivory,.11)
        slab("Equipment bay outer face",(-1.645,.28,z),(.21,1.45,1.62),titanium,.075)
        slab("Port inset",(-1.765,.49,z),(.065,.40,1.24),gasket,.033)
        for j in range(4):
            slab("Pressure window",(-1.804,.49,z-.466+j*.307),(.026,.28,.235),glass,.018)
        slab("Inspection lamp",(-1.797,-.17,z+.365),(.04,.075,.43),beacon,.012)
        for x in [-1.52,1.52]:
            slab("Service clamp",(x,1.43,z+.73),(.19,.18,.32),ochre,.027)
    for x in [-.90,.90]:
        beam("Hot gas feed",(x,1.61,-3.92),(x,1.61,3.94),.092,titanium,16)
        for i in range(5):
            z=-3.60+i*1.75
            beam("Pipe flange",(x,1.61,z-.055),(x,1.61,z+.055),.121,gasket,16)
    # Crane rises on twin braced legs, carrying an angled outboard transfer boom.
    for z in [-1.33,1.33]:
        beam("Crane planted leg",(.90,1.47,z),(2.10,4.72,z),.17,ochre,8)
        beam("Crane return leg",(-.47,1.45,z),(1.92,4.58,z),.105,armor,8)
        beam("Hydraulic cylinder",(-.51,1.6,z),(.79,3.31,z),.15,titanium,14)
        beam("Chrome piston",(.77,3.29,z),(1.75,4.50,z),.076,edge,12)
        slab("Pivot clevis",(2.01,4.69,z),(.68,.68,.43),ochre,.12)
        beam("Pivot cap",(2.01,4.69,z-.27),(2.01,4.69,z+.27),.225,titanium,18)
        beam("Hoist top boom",(2.03,4.76,z),(-2.60,5.81,z),.14,ochre,8)
        beam("Hoist lower boom",(2.03,4.16,z),(-2.60,5.38,z),.096,titanium,8)
        for k in range(5):
            q=k/5;r=(k+1)/5
            beam("Hoist open web",(2.03-q*4.63,4.78+q*1.05,z),(2.03-r*4.63,4.16+r*1.22,z),.057,armor,8)
        beam("Boom tip return",(-2.60,5.35,z),(-2.60,5.84,z),.098,ochre,10)
    for x,y in [(2.03,4.70),(-2.53,5.62),(.26,5.01)]:
        beam("Crane transverse tie",(x,y,-1.39),(x,y,1.39),.12,titanium,10)
    slab("Hook carriage",(-2.49,5.42,0),(.68,.42,1.28),armor,.08)
    tube("Retrieval umbilical",[(-2.52,5.30,-.30),(-2.56,4.55,-.30),(-2.45,4.06,-.30),(-2.21,3.91,-.30),(-1.99,4.05,-.30)],[.074,.074,.074,.074,.060],gasket,10)
    for i in range(3):
        slab("Dock chevron",(-1.73,.02,-2.97+i*.24),(.05,.24,.12),ochre,.012)
    slab("Thermal service pack",(1.92,.64,.8),(.95,1.08,3.7),gasket,.09)
    for i in range(15):
        slab("Thermal radiator fin",(1.93,.65,-.88+i*.24),(1.1,1.31,.062),armor,.018)

def evaluated_combined(name):
    bpy.context.view_layer.update()
    dg=bpy.context.evaluated_depsgraph_get()
    copies=[]
    # Keep editing objects separate in source; export a material-batched copy.
    for source in objects:
        data=bpy.data.meshes.new_from_object(source.evaluated_get(dg),depsgraph=dg,preserve_all_data_layers=True)
        obj=bpy.data.objects.new("export "+source.name,data);collection.objects.link(obj);copies.append(obj)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in copies:obj.select_set(True)
    bpy.context.view_layer.objects.active=copies[0];bpy.ops.object.join()
    merged=copies[0];merged.name=name
    # Repair inconsistent procedural winding, retaining intentional hard surface normals.
    import bmesh
    bm=bmesh.new();bm.from_mesh(merged.data)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(merged.data);bm.free()
    me=merged.data;me.update()
    points=[v.co.copy() for v in me.vertices]
    faces=[tuple(p.vertices) for p in me.polygons]
    tree=BVHTree.FromPolygons(points,faces)
    scale=.18 if name.startswith("EVA") else 1.3
    col=me.color_attributes.new(name="Cavity",type='BYTE_COLOR',domain='POINT')
    # Sixteen fixed hemisphere probes per vertex. Recesses and overlaps retain shade in browser lighting.
    dirs=[Vector((math.cos(i*2.39996)*math.sqrt(1-(i/16)**2),math.sin(i*2.39996)*math.sqrt(1-(i/16)**2),i/16+.025)).normalized() for i in range(16)]
    for v in me.vertices:
        n=v.normal.normalized()
        t=n.cross(Vector((0,0,1)))
        if t.length<.001:t=n.cross(Vector((1,0,0)))
        t.normalize();b=n.cross(t)
        accum=0
        for d in dirs:
            pos,normal,index,dist=tree.ray_cast(v.co+n*scale*.015,t*d.x+b*d.y+n*d.z,scale)
            if pos is not None:accum+=1-min(1,dist/scale)
        val=max(.32,1-.70*accum/len(dirs))
        col.data[v.index].color=(val,val,val,1)
    me.color_attributes.active_color=col
    merged.select_set(True);bpy.context.view_layer.objects.active=merged
    return merged

stats={}
for asset,title,builder in [('gauntlet','EVA Mark VI / port pressure assembly',glove),('dock-gantry','Aster gantry / cargo service frame',gantry)]:
    collection=bpy.data.collections.new(title);scene.collection.children.link(collection);objects=[]
    builder()
    merged=evaluated_combined(title)
    merged.data.calc_loop_triangles()
    glb=str(OUT / (asset + '.glb'))
    bpy.ops.export_scene.gltf(filepath=glb,export_format='GLB',use_selection=True,use_active_scene=True,export_cameras=False,export_lights=False,export_animations=False,export_texcoords=True,export_normals=True,export_yup=True,export_active_vertex_color_when_no_material=True,export_vertex_color='ACTIVE')
    import struct
    blob=Path(glb).read_bytes()
    chunk=struct.unpack_from('<I',blob,12)[0]
    exported=json.loads(blob[20:20+chunk])
    assert len(exported['meshes'])==1 and len(exported['nodes'])==1, 'Unexpected scene content in '+asset
    assert all(m['name'].startswith('RL / ') for m in exported['materials']), 'Unexpected material in '+asset
    stats[asset]={"objects":len(objects),"triangles":len(merged.data.loop_triangles),"bytes":Path(glb).stat().st_size}
    bpy.data.objects.remove(merged,do_unlink=True)
    if asset=='gauntlet':
        # The second collection is staged away from the glove for convenient inspection.
        pass
    else:
        for obj in objects:obj.location.x+=5
scene.render.engine='CYCLES'
scene.world=bpy.data.worlds.new("Hardware studio");scene.world.color=(.14,.15,.17)
bpy.data.libraries.write(str(SOURCE / 'flight-hardware.blend'),{scene},fake_user=True,compress=True)
result=stats
