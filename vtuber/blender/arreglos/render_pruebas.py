"""Renders de prueba del herrero (VRM): cuello, guiños y alcance de brazos.
Uso: python render_pruebas.py modelo.blend carpeta_salida etiqueta
"""
import sys, math, os
import bpy, addon_utils
from mathutils import Vector, Euler
addon_utils.enable("io_scene_vrm", default_set=True)

blend, out, tag = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(out, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=blend)
if not hasattr(bpy.types.Armature, "vrm_addon_extension"):
    addon_utils.enable("io_scene_vrm", default_set=True)
bpy.ops.file.find_missing_files(directory=os.path.join(os.path.dirname(os.path.abspath(blend)), "texturas"))
esc = bpy.context.scene
arm = bpy.data.objects["Herrero_rig"]
cara = bpy.data.objects["Cara"]
sk = cara.data.shape_keys.key_blocks

esc.render.engine = "CYCLES"; esc.cycles.device = "CPU"; esc.cycles.samples = 24
esc.cycles.use_denoising = True
esc.render.resolution_x = esc.render.resolution_y = 560
esc.render.film_transparent = False
cam_d = bpy.data.cameras.new("camPrueba"); cam = bpy.data.objects.new("camPrueba", cam_d)
esc.collection.objects.link(cam); esc.camera = cam
def camara(pos, obj, lente=50):
    cam.location = pos; cam_d.lens = lente
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = (Vector(obj) - Vector(pos)).to_track_quat("-Z", "Y")

def reset():
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"; pb.rotation_euler = (0, 0, 0); pb.location = (0, 0, 0); pb.scale = (1, 1, 1)
        for c in list(pb.constraints):
            if c.name.startswith("prueba"): pb.constraints.remove(c)
    for k in sk: k.value = 0.0

def cabeza(gx=0, gy=0, gz=0):
    """Rota cuello y cabeza a medias, como hace el tracking (grados: x=asentir, y=girar, z=inclinar)."""
    for b in ("Neck", "Head"):
        arm.pose.bones[b].rotation_euler = Euler((math.radians(gx / 2), math.radians(gy / 2), math.radians(gz / 2)))

def alcanzar(lado, objetivo, polo):
    """IK del brazo: lleva la muñeca a 'objetivo'."""
    e = bpy.data.objects.get(f"ik_{lado}") or bpy.data.objects.new(f"ik_{lado}", None)
    if e.name not in esc.collection.objects: esc.collection.objects.link(e)
    e.location = objetivo
    p = bpy.data.objects.get(f"polo_{lado}") or bpy.data.objects.new(f"polo_{lado}", None)
    if p.name not in esc.collection.objects: esc.collection.objects.link(p)
    p.location = polo
    pb = arm.pose.bones[f"{lado}LowerArm"]
    c = pb.constraints.new("IK"); c.name = "prueba_ik"; c.target = e; c.chain_count = 2
    c.pole_target = p; c.pole_angle = math.radians(-90 if lado == "Left" else -90)
    c.use_stretch = False

def render(nombre):
    esc.render.filepath = os.path.join(out, f"{tag}_{nombre}.png")
    bpy.ops.render.render(write_still=True)
    print("render", esc.render.filepath)

FRENTE_CARA = ((0, -1.25, 0.86), (0, 0, 0.84))
pruebas = sys.argv[4].split(",") if len(sys.argv) > 4 else ["neutro", "girar", "inclinar", "arriba", "guinoI", "guinoD", "ojo", "coronilla"]
for p in pruebas:
    reset(); camara(*FRENTE_CARA)
    if p == "girar": cabeza(gy=40)
    elif p == "inclinar": cabeza(gz=25)
    elif p == "arriba": cabeza(gx=-30); camara((0.0, -1.2, 0.62), (0, 0, 0.84))
    elif p == "ojosCerca": camara((0, -0.7, 0.93), (0, 0, 0.92))
    elif p == "guinoI": sk["eyeBlinkLeft"].value = 1.0; camara((0, -0.7, 0.93), (0, 0, 0.92))
    elif p == "guinoD": sk["eyeBlinkRight"].value = 1.0; camara((0, -0.7, 0.93), (0, 0, 0.92))
    elif p == "cuelloGirar": cabeza(gy=45); camara((0.55, -0.75, 0.80), (0, -0.02, 0.77), 85)
    elif p == "cuelloInclinar": cabeza(gz=28); camara((0.0, -0.95, 0.78), (0, -0.02, 0.77), 85)
    elif p == "cuelloArriba": cabeza(gx=-35); camara((0.55, -0.6, 0.72), (0, -0.02, 0.78), 85)
    elif p == "ojo":
        alcanzar("Left", (0.07, -0.21, 0.88), (0.5, 0.3, 0.5)); camara((0.9, -1.0, 0.9), (0.05, 0, 0.8))
    elif p == "coronilla":
        alcanzar("Left", (0.07, -0.02, 1.12), (0.5, 0.3, 0.5)); camara((0.9, -1.0, 0.95), (0.05, 0, 0.85))
    bpy.context.view_layer.update()
    if p in ("ojo", "coronilla"):
        m = arm.matrix_world @ arm.pose.bones["LeftHand"].head
        print(f"MUNECA {p}: {tuple(round(v,3) for v in m)}")
    render(p)
