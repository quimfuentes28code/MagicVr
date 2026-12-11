"""Prototipo (blockout) del herrero chibi, generado por script.

Uso dentro de Blender: Scripting -> Abrir -> Ejecutar.
Uso sin interfaz:  blender -b -P herrero_prototipo.py -- salida.png

Es un boceto 3D para fijar proporciones, siluetas y colores. El modelo final
(topología limpia para rig, UVs, texturas, expresiones VRM) se construye
encima de este en la fase 4.
"""
import bpy, bmesh, math, sys
from mathutils import Vector, Quaternion

# ---------------------------------------------------------------- utilidades
def limpiar():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def mat(nombre, color, rough=0.6, metal=0.0, emis=None, emis_fuerza=0.0, ss=0.0,
        bump=None):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if ss:
        p.inputs["Subsurface Weight"].default_value = ss
        p.inputs["Subsurface Radius"].default_value = (0.05, 0.02, 0.01)
    if emis:
        p.inputs["Emission Color"].default_value = (*emis, 1)
        p.inputs["Emission Strength"].default_value = emis_fuerza
    if bump == "pelo":  # mechones estilizados: ondas verticales distorsionadas
        w = nt.nodes.new("ShaderNodeTexWave")
        w.wave_type = "BANDS"; w.bands_direction = "X"
        w.inputs["Scale"].default_value = 18
        w.inputs["Distortion"].default_value = 6
        w.inputs["Detail"].default_value = 3
        b = nt.nodes.new("ShaderNodeBump"); b.inputs["Strength"].default_value = 0.35
        nt.links.new(w.outputs["Fac"], b.inputs["Height"])
        nt.links.new(b.outputs["Normal"], p.inputs["Normal"])
        r = nt.nodes.new("ShaderNodeMixRGB"); r.blend_type = "MULTIPLY"
        r.inputs["Fac"].default_value = 0.35
        r.inputs["Color1"].default_value = (*color, 1)
        nt.links.new(w.outputs["Color"], r.inputs["Color2"])
        nt.links.new(r.outputs["Color"], p.inputs["Base Color"])
    elif bump == "cuero":
        n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 60
        b = nt.nodes.new("ShaderNodeBump"); b.inputs["Strength"].default_value = 0.15
        nt.links.new(n.outputs["Fac"], b.inputs["Height"])
        nt.links.new(b.outputs["Normal"], p.inputs["Normal"])
    return m

def suave(o):
    for pol in o.data.polygons:
        pol.use_smooth = True

def esfera(nombre, pos, radio, material, escala=(1, 1, 1), seg=48):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2,
                                         radius=radio, location=pos)
    o = bpy.context.object; o.name = nombre; o.scale = escala
    suave(o); o.data.materials.append(material); return o

def cilindro(nombre, a, b, radio, material, verts=32):
    a, b = Vector(a), Vector(b)
    d = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radio, depth=d.length,
                                        location=(a + b) / 2)
    o = bpy.context.object; o.name = nombre
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    suave(o); o.data.materials.append(material); return o

def caja(nombre, pos, tam, material, bisel=0.01, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(location=pos, rotation=rot)
    o = bpy.context.object; o.name = nombre
    o.scale = (tam[0] / 2, tam[1] / 2, tam[2] / 2)
    bpy.ops.object.transform_apply(scale=True)
    m = o.modifiers.new("bisel", "BEVEL"); m.width = bisel; m.segments = 3
    o.data.materials.append(material); return o

def toro(nombre, pos, R, r, material, escala=(1, 1, 1), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(location=pos, major_radius=R, minor_radius=r,
                                     rotation=rot, major_segments=64, minor_segments=16)
    o = bpy.context.object; o.name = nombre; o.scale = escala
    suave(o); o.data.materials.append(material); return o

K = 0.67  # radio de superficie real / radio del elemento metaball

def metaball(nombre, material, resol=0.012):
    mb = bpy.data.metaballs.new(nombre)
    mb.resolution = resol; mb.render_resolution = resol * 0.6
    mb.materials.append(material)
    o = bpy.data.objects.new(nombre, mb)
    bpy.context.collection.objects.link(o)
    return mb

def bola(mb, pos, radio, escala=(1, 1, 1), rigidez=2.0):
    e = mb.elements.new(type="ELLIPSOID" if escala != (1, 1, 1) else "BALL")
    e.co = pos; e.radius = radio / K; e.stiffness = rigidez
    if escala != (1, 1, 1):
        e.size_x, e.size_y, e.size_z = escala
    return e

def capsula(mb, a, b, radio, rigidez=2.0):
    a, b = Vector(a), Vector(b); d = b - a
    e = mb.elements.new(type="CAPSULE")
    e.co = (a + b) / 2; e.radius = radio / K; e.stiffness = rigidez
    e.size_x = d.length / 2
    e.rotation = Vector((1, 0, 0)).rotation_difference(d.normalized())
    return e

# ---------------------------------------------------------------- escena
limpiar()
esc = bpy.context.scene

PIEL = mat("piel", (0.80, 0.52, 0.38), rough=0.5, ss=0.15)
NARIZ = mat("nariz", (0.85, 0.45, 0.35), rough=0.45, ss=0.2)
BARBA = mat("barba", (0.30, 0.07, 0.02), rough=0.75, bump="pelo")
CANAS = mat("canas", (0.75, 0.70, 0.64), rough=0.7, bump="pelo")
CAMISA = mat("camisa", (0.05, 0.12, 0.09), rough=0.85)
PANTALON = mat("pantalon", (0.18, 0.13, 0.10), rough=0.9)
CUERO = mat("cuero", (0.33, 0.17, 0.08), rough=0.55, bump="cuero")
CUERO_OSC = mat("cuero_osc", (0.12, 0.07, 0.04), rough=0.6, bump="cuero")
HIERRO = mat("hierro", (0.35, 0.36, 0.38), rough=0.35, metal=1.0)
LATON = mat("laton", (0.85, 0.58, 0.22), rough=0.25, metal=1.0)
MADERA = mat("madera", (0.38, 0.22, 0.10), rough=0.7)
RUNA = mat("runa", (0.1, 0.5, 1.0), emis=(0.25, 0.75, 1.0), emis_fuerza=12)
BRASA = mat("brasa", (1.0, 0.35, 0.05), emis=(1.0, 0.4, 0.08), emis_fuerza=15)
OJO_B = mat("ojo_blanco", (0.95, 0.93, 0.9), rough=0.15)
OJO_N = mat("ojo_iris", (0.08, 0.18, 0.30), rough=0.1)
BRILLO = mat("ojo_brillo", (1, 1, 1), emis=(1, 1, 1), emis_fuerza=6)
SUELO = mat("suelo", (0.02, 0.018, 0.016), rough=0.8)
PANUELO = mat("panuelo", (0.55, 0.10, 0.08), rough=0.8)

# --- cabeza (grande: ~45 % de la altura total)
HZ = 0.86
esfera("cabeza", (0, 0, HZ), 0.26, PIEL, escala=(1.0, 0.95, 0.98))
esfera("nariz", (0, -0.245, HZ - 0.03), 0.062, NARIZ, escala=(1.05, 0.9, 0.95))
for s in (-1, 1):
    esfera(f"oreja{s}", (s * 0.255, 0.0, HZ - 0.01), 0.05, PIEL, escala=(0.5, 0.8, 1.1))
    # ojos grandes y expresivos
    ex = s * 0.085
    esfera(f"ojo{s}", (ex, -0.225, HZ + 0.035), 0.05, OJO_B, escala=(0.9, 0.55, 1.15))
    esfera(f"iris{s}", (ex + s * -0.004, -0.25, HZ + 0.03), 0.03, OJO_N, escala=(1, 0.5, 1.15))
    esfera(f"brillo{s}", (ex - 0.008, -0.262, HZ + 0.045), 0.008, BRILLO, seg=16)
    # mejillas sonrosadas
    esfera(f"mejilla{s}", (s * 0.15, -0.19, HZ - 0.045), 0.05, NARIZ, escala=(1, 0.5, 0.7))

# --- barba: la seña de identidad (metaballs = volumen orgánico)
bb = metaball("barba", BARBA)
for ang in range(-80, 81, 16):  # arco de mandíbula, de patilla a patilla
    a = math.radians(ang)
    bola(bb, (math.sin(a) * 0.235, -math.cos(a) * 0.20 + 0.02,
              HZ - 0.08 - 0.06 * math.cos(a)), 0.085)
bola(bb, (0, -0.17, HZ - 0.24), 0.17, escala=(1.15, 0.75, 1.0))   # masa principal
bola(bb, (0, -0.16, HZ - 0.38), 0.13, escala=(1.0, 0.7, 1.0))
for s in (-1, 1):                                                  # dos trenzas
    for i, z in enumerate((0.46, 0.41, 0.36)):
        bola(bb, (s * 0.075, -0.17, z), 0.045 - i * 0.004)
    bola(bb, (s * 0.21, -0.07, HZ + 0.02), 0.06)                    # patillas
    capsula(bb, (s * 0.03, -0.26, HZ - 0.085), (s * 0.15, -0.21, HZ - 0.10), 0.042)  # bigote
    capsula(bb, (s * 0.15, -0.21, HZ - 0.10), (s * 0.19, -0.20, HZ - 0.06), 0.03)
    capsula(bb, (s * 0.04, -0.235, HZ + 0.105), (s * 0.135, -0.215, HZ + 0.125), 0.028)  # cejas
for s in (-1, 1):
    toro(f"anilla{s}", (s * 0.075, -0.17, 0.425), 0.034, 0.011, LATON)
    esfera(f"runa_anilla{s}", (s * 0.075, -0.205, 0.425), 0.008, RUNA, seg=12)

# --- pelo: corona de mechones canosos y pañuelo de forja
pl = metaball("pelo", BARBA)
for ang in range(-105, 106, 15):  # solo laterales y nuca
    a = math.radians(ang)
    bola(pl, (math.sin(a) * 0.24, math.cos(a) * 0.22, HZ + 0.03), 0.075)
bola(pl, (0, 0.17, HZ - 0.02), 0.11, escala=(1.3, 0.8, 1.0))
toro("panuelo", (0, 0.0, HZ + 0.13), 0.235, 0.035, PANUELO, escala=(1, 0.97, 1),
     rot=(math.radians(-8), 0, 0))
caja("nudo", (0.0, 0.25, HZ + 0.11), (0.09, 0.05, 0.07), PANUELO, bisel=0.02)
esfera("runa_frente", (0, -0.25, HZ + 0.16), 0.016, RUNA, escala=(1, 0.4, 1.4), seg=16)

# --- cuerpo: torso de barril
TZ = 0.42
esfera("torso", (0, 0, TZ), 0.20, CAMISA, escala=(1.15, 0.92, 1.05))
cilindro("cuello", (0, 0, TZ + 0.12), (0, 0, TZ + 0.25), 0.09, PIEL)

# delantal de cuero: panel curvo que sigue el barril del torso
bm = bmesh.new()
filas, cols = 14, 24
grid = []
for i in range(filas + 1):
    t = i / filas
    z = 0.16 + t * 0.40
    ancho = math.radians(80 - 42 * t)   # ancho abajo, peto estrecho arriba
    rad_x = 0.245 - 0.02 * t + 0.03 * (1 - t) ** 2
    rad_y = 0.20 - 0.01 * t + 0.03 * (1 - t) ** 2
    fila = []
    for j in range(cols + 1):
        a = -ancho + 2 * ancho * j / cols
        fila.append(bm.verts.new((math.sin(a) * rad_x, -math.cos(a) * rad_y, z)))
    grid.append(fila)
for i in range(filas):
    for j in range(cols):
        bm.faces.new((grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]))
me = bpy.data.meshes.new("delantal"); bm.to_mesh(me); bm.free()
dl = bpy.data.objects.new("delantal", me); bpy.context.collection.objects.link(dl)
dl.data.materials.append(CUERO); suave(dl)
sol = dl.modifiers.new("grosor", "SOLIDIFY"); sol.thickness = 0.012
dl.modifiers.new("sub", "SUBSURF").levels = 1
# runa central del delantal (símbolo original: yunque + chispa)
caja("runa_yunque", (0, -0.225, 0.40), (0.07, 0.006, 0.018), RUNA, bisel=0.003)
caja("runa_pie", (0, -0.225, 0.375), (0.025, 0.006, 0.03), RUNA, bisel=0.003)
for s in (-1, 1):
    caja(f"runa_chispa{s}", (s * 0.025, -0.224, 0.44), (0.006, 0.006, 0.035), RUNA,
         bisel=0.002, rot=(0, s * 0.5, 0))
    cilindro(f"tirante{s}", (s * 0.09, -0.16, 0.55), (s * 0.13, 0.05, 0.64), 0.012, CUERO_OSC)

# cinturón ancho con hebilla y bolsa
toro("cinturon", (0, 0, 0.30), 0.225, 0.028, CUERO_OSC, escala=(1, 0.85, 0.75))
caja("hebilla", (0, -0.205, 0.30), (0.075, 0.02, 0.06), LATON, bisel=0.008)
caja("bolsa", (0.17, -0.12, 0.25), (0.08, 0.06, 0.09), CUERO, bisel=0.02)
caja("bolsa_tapa", (0.17, -0.15, 0.28), (0.085, 0.02, 0.04), CUERO_OSC, bisel=0.01)

# --- piernas cortas y botas
for s in (-1, 1):
    cilindro(f"pierna{s}", (s * 0.09, 0, 0.26), (s * 0.095, 0, 0.09), 0.07, PANTALON)
    esfera(f"bota{s}", (s * 0.095, -0.03, 0.06), 0.085, CUERO_OSC, escala=(1.0, 1.45, 0.75))
    toro(f"bota_vuelta{s}", (s * 0.095, 0, 0.12), 0.075, 0.02, CUERO)

# --- brazos y manos grandes
sk = metaball("brazos", PIEL)
mangas = metaball("mangas", CAMISA)
HOMBRO = 0.53

# brazo izquierdo (del personaje, a la derecha de la imagen): saluda con la mano abierta
s = 1
h, c, m = (s * 0.23, 0, HOMBRO), (s * 0.36, -0.02, 0.60), (s * 0.42, -0.06, 0.78)
capsula(mangas, h, c, 0.072); bola(mangas, h, 0.09)
capsula(sk, c, m, 0.058)
cilindro("brazal_izq", (s * 0.375, -0.03, 0.645), (s * 0.41, -0.05, 0.74), 0.068, CUERO)
toro("brazal_izq_runa", (s * 0.40, -0.045, 0.71), 0.068, 0.006, RUNA,
     rot=(math.radians(15), math.radians(20), 0))
pal = Vector((s * 0.435, -0.07, 0.85))
bola(sk, pal, 0.075, escala=(0.95, 0.55, 1.0))
for k, ang in enumerate((-30, -10, 10, 30)):     # dedos abiertos en abanico
    a = math.radians(ang)
    base = pal + Vector((math.sin(a) * 0.05, -0.005, 0.06))
    capsula(sk, base, base + Vector((math.sin(a) * 0.04, -0.01, 0.065 - abs(ang) / 1500)), 0.021)
capsula(sk, pal + Vector((-0.05, -0.01, 0.0)), pal + Vector((-0.1, -0.03, 0.04)), 0.024)  # pulgar

# brazo derecho: sujeta el martillo
s = -1
h, c, m = (s * 0.23, 0, HOMBRO), (s * 0.33, -0.02, 0.40), (s * 0.36, -0.10, 0.29)
capsula(mangas, h, c, 0.072); bola(mangas, h, 0.09)
capsula(sk, c, m, 0.058)
cilindro("brazal_der", (s * 0.335, -0.035, 0.38), (s * 0.355, -0.085, 0.30), 0.068, CUERO)
toro("brazal_der_runa", (s * 0.345, -0.06, 0.34), 0.068, 0.006, RUNA,
     rot=(math.radians(55), math.radians(-10), 0))
puno = Vector((s * 0.37, -0.13, 0.23))
bola(sk, puno, 0.085, escala=(1.0, 0.9, 0.85))
for k in range(4):                                # nudillos del puño
    bola(sk, puno + Vector((s * 0.02, -0.07, 0.045 - k * 0.03)), 0.026)

# martillo de forja
cilindro("mango", puno + Vector((0, 0, 0.12)), puno + Vector((0, 0, -0.2)), 0.017, MADERA)
cabeza_m = puno + Vector((0, 0, -0.22))
caja("martillo", cabeza_m, (0.26, 0.11, 0.11), HIERRO, bisel=0.012)
caja("martillo_runa", cabeza_m + Vector((0, -0.056, 0)), (0.08, 0.004, 0.02), RUNA, bisel=0.002)
toro("virola", puno + Vector((0, 0, -0.17)), 0.02, 0.006, LATON)

# --- yunque con brasa (atrezo)
YX = 0.62
caja("yunque_base", (YX, 0.12, 0.09), (0.14, 0.12, 0.18), HIERRO, bisel=0.01)
caja("yunque_cuerpo", (YX, 0.12, 0.22), (0.26, 0.12, 0.08), HIERRO, bisel=0.01)
bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.04, depth=0.12,
                                location=(YX - 0.19, 0.12, 0.225), rotation=(0, math.radians(-90), 0))
cuerno = bpy.context.object; cuerno.data.materials.append(HIERRO); suave(cuerno)
caja("lingote", (YX + 0.02, 0.10, 0.27), (0.12, 0.03, 0.02), BRASA, bisel=0.006)

# --- suelo, luces y cámara
bpy.ops.mesh.primitive_circle_add(vertices=64, radius=3, fill_type="NGON", location=(0, 0, 0))
bpy.context.object.data.materials.append(SUELO)

world = bpy.data.worlds.new("mundo"); esc.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.02, 0.018, 0.025, 1)

def luz(nombre, tipo, pos, energia, color, tam=1.0, apunta=(0, 0, 0.5)):
    d = bpy.data.lights.new(nombre, tipo); d.energy = energia; d.color = color
    if tipo == "AREA": d.size = tam
    o = bpy.data.objects.new(nombre, d); o.location = pos
    bpy.context.collection.objects.link(o)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector((0, 0, -1)).rotation_difference(
        (Vector(apunta) - Vector(pos)).normalized())

luz("principal", "AREA", (-1.2, -1.8, 1.8), 110, (1.0, 0.92, 0.82), tam=1.5)
luz("relleno", "AREA", (1.6, -1.4, 0.9), 25, (0.75, 0.85, 1.0), tam=2.0)
luz("contra_forja", "AREA", (0.9, 1.2, 1.0), 160, (1.0, 0.45, 0.15), tam=1.0)
luz("contra_magia", "AREA", (-1.0, 1.0, 1.3), 120, (0.3, 0.6, 1.0), tam=1.0)

cam_d = bpy.data.cameras.new("cam"); cam_d.lens = 55
cam = bpy.data.objects.new("cam", cam_d); bpy.context.collection.objects.link(cam)
esc.camera = cam

def encuadre(pos, objetivo):
    cam.location = pos
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = (Vector(objetivo) - Vector(pos)).to_track_quat("-Z", "Y")

# ---------------------------------------------------------------- render
esc.render.engine = "CYCLES"
esc.cycles.device = "CPU"
esc.cycles.samples = int(next((a.split("=")[1] for a in sys.argv if a.startswith("samples=")), 64))
esc.cycles.use_denoising = True
esc.view_settings.view_transform = "AgX"
esc.view_settings.look = "AgX - Punchy"
esc.render.resolution_x, esc.render.resolution_y = 900, 1100

salida = next((a for a in sys.argv if a.endswith(".png")), "herrero.png")
vistas = {
    "frente": ((0.35, -3.0, 0.95), (0.05, 0, 0.55)),
    "tresc": ((1.9, -2.3, 1.05), (0.05, 0, 0.55)),
    "perfil": ((3.0, 0.0, 0.85), (0, 0, 0.55)),
}
elegidas = [v for v in vistas if f"vista={v}" in sys.argv] or ["frente"]
for v in elegidas:
    encuadre(*vistas[v])
    esc.render.filepath = salida.replace(".png", f"_{v}.png")
    bpy.ops.render.render(write_still=True)
    print("render:", esc.render.filepath)
