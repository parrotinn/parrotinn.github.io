"""預覽：把 GLB 匯入後排成一列，用 Workbench 顯示頂點色。
    blender --background --factory-startup --python blender/preview_scenery.py -- <glb> <out.png>
"""
import bpy, sys, math
glb, out = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
x = 0
for ob in sorted([o for o in bpy.context.scene.objects if o.type == "MESH"], key=lambda o: o.name):
    ob.location = (x, 0, 0); x += max(ob.dimensions.x, 1.5) + 1.2
bpy.ops.mesh.primitive_plane_add(size=200)
s = bpy.context.scene
s.render.engine = "BLENDER_WORKBENCH"
s.display.shading.light = "STUDIO"
s.display.shading.color_type = "VERTEX"
s.display.shading.show_shadows = True
s.display.shading.show_cavity = False
s.render.resolution_x, s.render.resolution_y = 1600, 700
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
s.collection.objects.link(cam); s.camera = cam
cam.location = (x / 2 - 1, -26, 6); cam.rotation_euler = (math.radians(78), 0, 0)
cam.data.lens = 24
s.render.filepath = out
bpy.ops.render.render(write_still=True)
