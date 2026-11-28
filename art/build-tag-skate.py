"""Build Redline's fictional tag skate in an isolated Blender scene."""
import bpy
import math
from pathlib import Path
from mathutils import Matrix

# co_filename works for Blender --python and for MCP callers using
# exec(compile(script.read_text(), str(script), 'exec')).
import sys
root = Path(sys._getframe().f_code.co_filename).resolve().parents[1]
if not (root/'public/models').is_dir():
    raise RuntimeError('Run this file from the Redline art directory with its actual script filename.')
original = bpy.context.window.scene
scene = bpy.data.scenes.new('REDLINE | guided tag skate')
bpy.context.window.scene = scene

def finish(name, rgb, roughness, metallic, emission=0):
    mat = bpy.data.materials.new('RL Skate / ' + name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*rgb, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metallic
    shader.inputs['Emission Color'].default_value = (*rgb, 1)
    shader.inputs['Emission Strength'].default_value = emission
    return mat

def solid(name, vertices, faces, mat, bevel=.015):
    geo = bpy.data.meshes.new(name)
    geo.from_pydata(vertices, [], faces)
    geo.update()
    asset = bpy.data.objects.new(name,geo)
    scene.collection.objects.link(asset)
    asset.data.materials.append(mat)
    if bevel:
        edge = asset.modifiers.new('Rolled alloy edges','BEVEL')
        edge.width=bevel
        edge.segments=2
        edge.limit_method='ANGLE'
        shade=asset.modifiers.new('Face normals','WEIGHTED_NORMAL')
        shade.keep_sharp=True
    return asset

# X and Y define the profile of the cross-section. Blender Z is the flight axis.
def casing(name, sections, mat, bevel=.013):
    vertices=[]
    for z,x,y in sections:
        for u,v in [(-.78,-1),(.78,-1),(1,-.62),(1,.62),(.78,1),(-.78,1),(-1,.62),(-1,-.62)]:
            vertices.append((u*x,v*y,z))
    faces=[tuple(reversed(range(8)))]
    for j in range(len(sections)-1):
        for i in range(8):
            a=j*8+i;b=j*8+(i+1)%8
            faces.append((a,b,b+8,a+8))
    faces.append(tuple(range(len(vertices)-8,len(vertices))))
    return solid(name,vertices,faces,mat,bevel)

def plate(name, poly, y, thickness, mat, bevel=.009):
    n=len(poly)
    verts=[(x,y+side*thickness*.5,z) for side in [-1,1] for x,z in poly]
    faces=[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]
    for i in range(n):
        j=(i+1)%n;faces.append((i,j,j+n,i+n))
    return solid(name,verts,faces,mat,bevel)

try:
    ivory=finish('Ceramic pearl',(.53,.62,.69),.36,.35)
    graphite=finish('Graphite segmented undercase',(.026,.037,.049),.44,.64)
    alloy=finish('Machined titanium',(.21,.235,.25),.31,.83)
    livery=finish('Signal enamel',(.66,.115,.024),.43,.28)
    lamp=finish('Tunable luminous glass',(.92,.34,.04),.24,.15,1.2)
    casing('Flat scout chassis',[(-.98,.16,.125),(-.86,.23,.16),(-.36,.24,.16),(.40,.20,.14),(.83,.16,.11),(.98,.135,.095)],graphite)
    casing('Nose impact guard',[ (.66,.197,.132),(.82,.19,.13),(.96,.156,.105),(1.0,.139,.094)],ivory)
    casing('Rectangular scanner face',[(1.001,.117,.074),(1.019,.118,.074)],alloy,.006)
    casing('Optical bar',[(1.019,.090,.032),(1.024,.090,.032)],lamp,.002)
    casing('Center waist collar',[(-.43,.245,.165),(-.28,.245,.165)],alloy)
    casing('Drive collar',[(-.99,.186,.138),(-.86,.217,.16)],alloy)
    casing('Aft emissive socket',[(-1.00,.127,.087),(-.99,.127,.087)],lamp,.004)
    for hand in [-1,1]:
        for side in [-1,1]:
            def mirrored(points):return [(x*hand,z) for x,z in points]
            deck=[(.028,-.265),(.19,-.27),(.223,-.15),(.182,.49),(.143,.615),(.028,.61)]
            plate('Service access plate',mirrored(deck),side*.147,.029,ivory)
            plate('Service stripe',mirrored([(.046,-.20),(.08,-.20),(.08,.58),(.046,.58)]),side*.167,.005,livery,.002)
            for k in range(3):
                z=-.13+k*.085
                plate('Heat exchanger slot',mirrored([(.105,z),(.173,z+.015),(.17,z+.045),(.103,z+.03)]),side*.165,.004,graphite,.002)
        wing=[(.14,-.38),(.23,-.32),(.55,-.59),(.56,-.83),(.448,-.82),(.34,-.69),(.19,-.73)]
        plate('Blunt swept stabilizer',[(hand*x,z) for x,z in wing],0,.071,ivory)
        plate('Segmented fin cap',[(hand*x,z) for x,z in [(.42,-.60),(.55,-.71),(.55,-.81),(.45,-.80)]],.041,.012,livery)
        plate('Segmented ventral fin cap',[(hand*x,z) for x,z in [(.42,-.60),(.55,-.71),(.55,-.81),(.45,-.80)]],-.041,.012,livery)
        keel=plate('Dorsal split vane',[(.10,-.50),(.23,-.585),(.34,-.87),(.25,-.85),(.09,-.69)],0,.052,graphite)
        keel.rotation_euler.z=hand*math.radians(65)
    bpy.context.view_layer.update()
    # The editable .blend keeps the original panels. Only evaluated meshes are
    # joined for the small, five-material GLB.
    bpy.data.libraries.write(str(root/'art/tag-skate.blend'),{scene},fake_user=True,compress=True)
    parts=list(scene.objects)
    for obj in parts:obj.select_set(True)
    bpy.context.view_layer.objects.active=parts[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    merged=bpy.context.view_layer.objects.active
    merged.name='REDLINE / Signal Skate'
    merged.data.calc_loop_triangles()
    out=root/'public/models/tag-skate.glb'
    bpy.ops.export_scene.gltf(filepath=str(out),use_selection=True,use_active_scene=True,export_format='GLB',export_cameras=False,export_lights=False,export_animations=False)
    result={'parts':len(parts),'triangles':len(merged.data.loop_triangles),'bytes':out.stat().st_size}
finally:
    bpy.context.window.scene=original
