"""v158: blanco de los ojos más blanco.
La textura de Meshy traía la esclerótica gris (RGB ~160, y ~100 arriba), por eso los ojos se veían apagados.
Usa Ojo_D/Ojo_I_color_blanco.png (iris intacto; fuera del iris: 255-(255-c)*0.22, blanco cálido, conserva la sombra suave del párpado).
Uso: python arreglar_v158.py herrero_v157.blend herrero_v158.blend herrero_v012.vrm
"""
import sys, os
import bpy, addon_utils
addon_utils.enable("io_scene_vrm", default_set=True)
ent, salida_blend, salida_vrm = sys.argv[1:4]
bpy.ops.wm.open_mainfile(filepath=ent)
if not hasattr(bpy.types.Armature, "vrm_addon_extension"):
    addon_utils.enable("io_scene_vrm", default_set=True)
tex = os.path.join(os.path.dirname(os.path.abspath(ent)), "texturas")
bpy.ops.file.find_missing_files(directory=tex)
for lado in ("D", "I"):
    m = bpy.data.materials[f"M_Ojo_{lado}"]
    for n in m.node_tree.nodes:
        if n.type == "TEX_IMAGE":
            img = bpy.data.images.load(os.path.join(tex, f"Ojo_{lado}_color_blanco.png"), check_existing=True)
            n.image = img
            print("ojo", lado, "->", img.filepath)
bpy.ops.wm.save_as_mainfile(filepath=salida_blend, compress=True)
print("export", bpy.ops.export_scene.vrm(filepath=salida_vrm), salida_vrm)
