"""Arreglos del herrero (v156 -> v157 / VRM v011).

1. Cuello: pesos con transición suave pecho alto -> cuello -> cabeza, iguales en la piel de la cara
   (Cara) y en el tubo del cuello del cuerpo (Cuerpo), para que no se abra ni aparezca un parche.
   El cuello de la camisa sigue al cuello en parte.
2. Expresiones VRM: quita enlaces duplicados (blinkLeft cerraba al 200 %, aa sumaba jawOpen dos veces...).
3. Brazos un 15 % más largos (brazo y antebrazo, sin engordarlos ni tocar manos y dedos), aplicado
   como nueva pose de reposo.
4. Guarda herrero_v157.blend y exporta herrero_v011.vrm.

Uso: python arreglar_v157.py entrada.blend salida.blend salida.vrm
"""
import sys, os, math
import bpy, addon_utils
from mathutils import Vector

SRC_ADDON = "/home/user/saturday06/vrm-addon-for-blender/src/io_scene_vrm"
dest = bpy.utils.user_resource("SCRIPTS", path="addons", create=True)
if not os.path.exists(os.path.join(dest, "io_scene_vrm")):
    os.symlink(SRC_ADDON, os.path.join(dest, "io_scene_vrm"))
addon_utils.enable("io_scene_vrm", default_set=True)

entrada, salida_blend, salida_vrm = sys.argv[1:4]
bpy.ops.wm.open_mainfile(filepath=entrada)
if not hasattr(bpy.types.Armature, "vrm_addon_extension"):
    addon_utils.enable("io_scene_vrm", default_set=True)
bpy.ops.file.find_missing_files(directory=os.path.join(os.path.dirname(os.path.abspath(entrada)), "texturas"))
arm = bpy.data.objects["Herrero_rig"]

def suave(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)

# ------------------------------------------------------------------ 1. cuello
EJE = Vector((0.0, -0.023))          # eje del hueso Neck (x, y)

def objetivo(p):
    """Pesos ideales a lo largo del cuello. La parte de delante (barbilla) pasa antes a la cabeza
    que la nuca, como en un cuello real."""
    z = p.z - 0.35 * (p.y - EJE.y)
    n = suave(0.700, 0.755, z)       # pecho alto -> cuello
    h = suave(0.765, 0.825, z)       # cuello -> cabeza
    return {"UpperChest": 1 - n, "Neck": n * (1 - h), "Head": n * h}

def pesos(o, i):
    return {o.vertex_groups[g.group].name: g.weight for g in o.data.vertices[i].groups}

def poner(o, i, w):
    tot = sum(w.values()) or 1.0
    for g in list(o.data.vertices[i].groups):
        o.vertex_groups[g.group].remove([i])
    for n, v in w.items():
        if v / tot > 1e-4:
            vg = o.vertex_groups.get(n) or o.vertex_groups.new(name=n)
            vg.add([i], v / tot, "REPLACE")

def mezclar(a, b, f):
    out = {}
    for k in set(a) | set(b):
        out[k] = a.get(k, 0.0) * (1 - f) + b.get(k, 0.0) * f
    return out

cuerpo = bpy.data.objects["Cuerpo"]
radios = sorted((Vector(((cuerpo.matrix_world @ v.co).x, (cuerpo.matrix_world @ v.co).y)) - EJE).length
                for v in cuerpo.data.vertices if 0.77 <= (cuerpo.matrix_world @ v.co).z <= 0.80)
R = radios[len(radios) // 2]
print(f"radio del cuello: {R:.3f} m")

cambios = {}
for nombre in ("Cara", "Cuerpo", "CuelloCamisa"):
    o = bpy.data.objects[nombre]; n = 0
    for v in o.data.vertices:
        p = o.matrix_world @ v.co
        r = (Vector((p.x, p.y)) - EJE).length
        if nombre == "Cara":
            if p.z > 0.86:
                continue
            f = 1.0
        elif nombre == "Cuerpo":
            if p.z < 0.68:
                continue
            f = 1.0 - suave(R * 1.15, R * 1.9, r)
        else:  # cuello de la camisa: sigue al cuello solo en parte
            f = 0.45 * (1.0 - suave(R * 1.1, R * 1.9, r)) * suave(0.71, 0.78, p.z)
        if f <= 1e-3:
            continue
        poner(o, v.index, mezclar(pesos(o, v.index), objetivo(p), f)); n += 1
    cambios[nombre] = n
print("vértices del cuello repesados:", cambios)

# ------------------------------------------------------------------ 2. expresiones sin duplicados
ext = arm.data.vrm_addon_extension
exprs = list(ext.vrm1.expressions.preset.name_to_expression_dict().items()) + \
        [(e.custom_name, e) for e in ext.vrm1.expressions.custom]
for nombre, e in exprs:
    binds = e.morph_target_binds
    visto, quitar = set(), []
    for i in range(len(binds) - 1, -1, -1):          # se queda con la última definición de cada forma
        k = (binds[i].node.mesh_object_name, binds[i].index)
        if k in visto:
            quitar.append(i)
        visto.add(k)
    for i in sorted(quitar, reverse=True):
        binds.remove(i)
    if quitar:
        print(f"expresión {nombre}: {len(quitar)} duplicados quitados")

# ------------------------------------------------------------------ 3. brazos más largos
ESTIRA = 1.15
bpy.context.view_layer.objects.active = arm
for o in bpy.context.selected_objects:
    o.select_set(False)
arm.select_set(True)
herencia = {}
for lado in ("Left", "Right"):
    for b in (f"{lado}LowerArm", f"{lado}Hand"):
        herencia[b] = arm.data.bones[b].inherit_scale
        arm.data.bones[b].inherit_scale = "NONE"   # cada tramo se estira solo a lo largo de sí mismo
    for b in (f"{lado}UpperArm", f"{lado}LowerArm"):
        pb = arm.pose.bones[b]; pb.scale = (1.0, ESTIRA, 1.0)
bpy.context.view_layer.update()

# hornea la deformación en las mallas sin shape keys y vuelve a poner su modificador Armature
for o in bpy.data.objects:
    if o.type != "MESH" or o.parent != arm or o.data.shape_keys:
        continue
    mods = [m for m in o.modifiers if m.type == "ARMATURE"]
    if not mods:
        continue
    m = mods[0]; datos = (m.name, m.use_vertex_groups, m.use_bone_envelopes, m.use_deform_preserve_volume)
    with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]):
        bpy.ops.object.modifier_apply(modifier=m.name)
    nm = o.modifiers.new(datos[0], "ARMATURE"); nm.object = arm
    nm.use_vertex_groups, nm.use_bone_envelopes, nm.use_deform_preserve_volume = datos[1:]
    while o.modifiers[0] != nm:
        with bpy.context.temp_override(object=o, active_object=o):
            bpy.ops.object.modifier_move_up(modifier=nm.name)

bpy.ops.object.mode_set(mode="POSE")
bpy.ops.pose.armature_apply(selected=False)
bpy.ops.object.mode_set(mode="OBJECT")
for b, h in herencia.items():
    arm.data.bones[b].inherit_scale = h
for lado in ("Left", "Right"):
    up, lo, ha = (arm.data.bones[f"{lado}{n}"] for n in ("UpperArm", "LowerArm", "Hand"))
    print(lado, "brazo", round(up.length, 3), "antebrazo", round(lo.length, 3), "mano", round(ha.length, 3))

# ------------------------------------------------------------------ 4. guardar y exportar
bpy.ops.wm.save_as_mainfile(filepath=salida_blend, compress=True)
print("guardado", salida_blend)
r = bpy.ops.export_scene.vrm(filepath=salida_vrm)
print("export", r, salida_vrm)
