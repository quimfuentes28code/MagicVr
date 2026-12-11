"""Herrero chibi v002, construido por script siguiendo vtuber/referencias/herrero_chibi_referencia.png

Dentro de Blender: pestaña Scripting -> Abrir -> Ejecutar script.
Sin interfaz:      blender -b -P herrero_v002.py -- [opciones]
Opciones:  salida=ruta.png   samples=64   vistas=heroe,frente,tresc,perfil,espalda
           magia=1 (runas brillantes)   blend=ruta.blend (guarda la escena)

Sigue siendo un modelo de bloques (volúmenes y materiales procedurales) para cerrar
diseño y proporciones. La malla limpia para rig/VRM se hace en la fase 4 encima de él.
"""
import bpy, bmesh, math, random, sys
from mathutils import Vector, Quaternion, Matrix

ARGS = dict(a.split("=", 1) for a in sys.argv if "=" in a and not a.startswith("-"))
MAGIA = ARGS.get("magia") == "1"
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
esc = bpy.context.scene
col = bpy.context.collection

# =================================================================== materiales
def _nodo(nt, tipo, **kw):
    n = nt.nodes.new(tipo)
    for k, v in kw.items():
        n.inputs[k].default_value = v
    return n

def mat(nombre, color, rough=0.6, metal=0.0, ss=0.0, var=0.0, escala_var=8.0,
        relieve=None, fuerza=0.2, emis=None, emis_f=0.0):
    """Material PBR procedural: color base con variación (desgaste) y relieve."""
    m = bpy.data.materials.new(nombre); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes["Principled BSDF"]
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if ss:
        p.inputs["Subsurface Weight"].default_value = ss
        p.inputs["Subsurface Radius"].default_value = (0.04, 0.015, 0.008)
        p.inputs["Subsurface Scale"].default_value = 0.05
    c = (*color, 1)
    if var:
        ruido = _nodo(nt, "ShaderNodeTexNoise", Scale=escala_var, Detail=8.0, Roughness=0.65)
        rampa = nt.nodes.new("ShaderNodeValToRGB")
        rampa.color_ramp.elements[0].position = 0.35
        rampa.color_ramp.elements[1].position = 0.70
        rampa.color_ramp.elements[0].color = tuple(min(1, x * (1 - var)) for x in color) + (1,)
        rampa.color_ramp.elements[1].color = tuple(min(1, x * (1 + var * 1.2)) for x in color) + (1,)
        nt.links.new(ruido.outputs["Fac"], rampa.inputs["Fac"])
        nt.links.new(rampa.outputs["Color"], p.inputs["Base Color"])
        r2 = nt.nodes.new("ShaderNodeMapRange")
        r2.inputs["To Min"].default_value = rough - 0.15
        r2.inputs["To Max"].default_value = rough + 0.15
        nt.links.new(ruido.outputs["Fac"], r2.inputs["Value"])
        nt.links.new(r2.outputs["Result"], p.inputs["Roughness"])
    else:
        p.inputs["Base Color"].default_value = c
    altura = None
    if relieve == "pelo":
        ond = _nodo(nt, "ShaderNodeTexWave", Scale=26.0, Distortion=9.0, Detail=4.0)
        ond.wave_type = "BANDS"; ond.bands_direction = "Z"
        altura = ond.outputs["Fac"]
        mezcla = nt.nodes.new("ShaderNodeMix"); mezcla.data_type = "RGBA"
        mezcla.blend_type = "MULTIPLY"; mezcla.inputs["Factor"].default_value = 0.45
        mezcla.inputs["A"].default_value = c
        nt.links.new(ond.outputs["Color"], mezcla.inputs["B"])
        nt.links.new(mezcla.outputs["Result"], p.inputs["Base Color"])
    elif relieve == "cuero":
        vor = _nodo(nt, "ShaderNodeTexVoronoi", Scale=90.0)
        vor.feature = "DISTANCE_TO_EDGE"
        altura = vor.outputs["Distance"]
    elif relieve == "tela":
        ond = _nodo(nt, "ShaderNodeTexWave", Scale=180.0)
        altura = ond.outputs["Fac"]
    elif relieve == "metal":
        ruido = _nodo(nt, "ShaderNodeTexNoise", Scale=40.0, Detail=10.0)
        altura = ruido.outputs["Fac"]
    if altura is not None:
        b = _nodo(nt, "ShaderNodeBump", Strength=fuerza)
        nt.links.new(altura, b.inputs["Height"])
        nt.links.new(b.outputs["Normal"], p.inputs["Normal"])
    if emis:
        p.inputs["Emission Color"].default_value = (*emis, 1)
        p.inputs["Emission Strength"].default_value = emis_f
    return m

PIEL      = mat("piel", (0.62, 0.34, 0.22), rough=0.5, ss=0.25, var=0.12, escala_var=14)
NARIZ     = mat("piel_rubor", (0.78, 0.36, 0.26), rough=0.45, ss=0.3)
CICATRIZ  = mat("cicatriz", (0.45, 0.14, 0.10), rough=0.6)
PELO      = mat("pelo", (0.04, 0.02, 0.01), rough=0.55, relieve="pelo", fuerza=0.6)
BARBA     = mat("barba", (0.035, 0.018, 0.009), rough=0.6, relieve="pelo", fuerza=0.7)
CAMISA    = mat("camisa_lino", (0.30, 0.25, 0.18), rough=0.9, var=0.25, escala_var=6, relieve="tela", fuerza=0.05)
PANTALON  = mat("pantalon", (0.09, 0.075, 0.065), rough=0.9, var=0.2)
CUERO     = mat("cuero_delantal", (0.13, 0.055, 0.022), rough=0.55, var=0.45, escala_var=5, relieve="cuero", fuerza=0.25)
CUERO_OSC = mat("cuero_oscuro", (0.07, 0.035, 0.016), rough=0.5, var=0.35, escala_var=7, relieve="cuero", fuerza=0.2)
GUANTE    = mat("cuero_guante", (0.085, 0.04, 0.018), rough=0.55, var=0.4, escala_var=9, relieve="cuero", fuerza=0.2)
SUELA     = mat("suela", (0.04, 0.03, 0.025), rough=0.8)
LATON     = mat("laton", (0.62, 0.42, 0.16), rough=0.35, metal=1.0, var=0.35, escala_var=20, relieve="metal", fuerza=0.1)
HIERRO    = mat("hierro", (0.20, 0.19, 0.18), rough=0.45, metal=1.0, var=0.5, escala_var=12, relieve="metal", fuerza=0.35)
ACERO     = mat("acero", (0.45, 0.45, 0.46), rough=0.3, metal=1.0, var=0.2, escala_var=30)
MADERA    = mat("madera", (0.30, 0.16, 0.07), rough=0.65, var=0.3)
CERDAS    = mat("cerdas", (0.55, 0.40, 0.20), rough=0.8, relieve="pelo", fuerza=0.5)
OJO_B     = mat("ojo_blanco", (0.92, 0.88, 0.84), rough=0.12)
IRIS      = mat("iris", (0.28, 0.12, 0.04), rough=0.1)
PUPILA    = mat("pupila", (0.01, 0.01, 0.01), rough=0.05)
BRILLO    = mat("brillo", (1, 1, 1), emis=(1, 1, 1), emis_f=8)
SUELO     = mat("suelo", (0.012, 0.011, 0.01), rough=0.7)
RUNA      = mat("runa", (0.1, 0.4, 1.0), emis=(0.3, 0.75, 1.0), emis_f=10)
EMBLEMA   = RUNA if MAGIA else HIERRO

# =================================================================== primitivas
def suave(o):
    for pol in o.data.polygons:
        pol.use_smooth = True

def poner(o, nombre, material):
    o.name = nombre
    if material:
        o.data.materials.append(material)
    return o

def esfera(nombre, pos, radio, material, escala=(1, 1, 1), seg=40):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=radio, location=pos)
    o = bpy.context.object; o.scale = escala; suave(o)
    return poner(o, nombre, material)

def orientar(o, eje_local, direccion):
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector(eje_local).rotation_difference(Vector(direccion).normalized())

def cilindro(nombre, a, b, radio, material, verts=32, radio2=None):
    a, b = Vector(a), Vector(b)
    if radio2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radio, depth=(b - a).length, location=(a + b) / 2)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=radio, radius2=radio2, depth=(b - a).length, location=(a + b) / 2)
    o = bpy.context.object; orientar(o, (0, 0, 1), b - a); suave(o)
    bev = o.modifiers.new("bisel", "BEVEL"); bev.width = min(radio * 0.25, 0.006); bev.segments = 2
    return poner(o, nombre, material)

def caja(nombre, pos, tam, material, bisel=0.008, segs=3, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(location=pos, rotation=rot)
    o = bpy.context.object
    o.data.transform(Matrix.Diagonal((tam[0] / 2, tam[1] / 2, tam[2] / 2, 1)))  # escala en la malla, sin mover el origen
    bev = o.modifiers.new("bisel", "BEVEL"); bev.width = bisel; bev.segments = segs
    return poner(o, nombre, material)

def anillo(nombre, pos, eje, R, r, material, escala=(1, 1, 1), segs=48):
    bpy.ops.mesh.primitive_torus_add(location=pos, major_radius=R, minor_radius=r,
                                     major_segments=segs, minor_segments=12)
    o = bpy.context.object; o.scale = escala; orientar(o, (0, 0, 1), eje); suave(o)
    return poner(o, nombre, material)

def banda(nombre, z0, z1, rx, ry, material, grosor=0.01, desde=-180, hasta=180, borde_roto=0.0,
          cy=0.0, ensanche=0.0):
    """Banda que rodea el cuerpo (cinturón, delantal...). rx/ry pueden ser funciones de t (0 abajo, 1 arriba)."""
    bm = bmesh.new(); filas, cols = 16, 64
    fx = rx if callable(rx) else (lambda t, v=rx: v)
    fy = ry if callable(ry) else (lambda t, v=ry: v)
    fd = desde if callable(desde) else (lambda t, v=desde: v)
    fh = hasta if callable(hasta) else (lambda t, v=hasta: v)
    cerrado = not callable(desde) and hasta - desde >= 360
    ncol = cols if cerrado else cols + 1
    rot_borde = [random.uniform(0, borde_roto) for _ in range(ncol)]
    g = []
    for i in range(filas + 1):
        t = i / filas
        fila = []
        for j in range(ncol):
            a = math.radians(fd(t) + (fh(t) - fd(t)) * j / cols)
            z = z0 + (z1 - z0) * t
            if i == 0:
                z += rot_borde[j] * (1 if j % 3 else 0.4)
            ex = 1 + ensanche * (1 - t) ** 2
            fila.append(bm.verts.new((math.sin(a) * fx(t) * ex, cy - math.cos(a) * fy(t) * ex, z)))
        g.append(fila)
    for i in range(filas):
        for j in range(cols):
            j2 = (j + 1) % ncol
            bm.faces.new((g[i][j], g[i][j2], g[i + 1][j2], g[i + 1][j]))
    me = bpy.data.meshes.new(nombre); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(nombre, me); col.objects.link(o)
    sol = o.modifiers.new("grosor", "SOLIDIFY"); sol.thickness = grosor; sol.offset = 1
    bev = o.modifiers.new("bisel", "BEVEL"); bev.width = grosor * 0.4; bev.segments = 2
    suave(o); o.data.materials.append(material)
    return o

def correa(nombre, puntos, ancho, material, grosor=0.008, centro=(0, 0, 0.43)):
    """Correa plana que pasa por una lista de puntos, con la cara mirando hacia fuera del cuerpo."""
    c = Vector(centro)
    for k in range(len(puntos) - 1):
        a, b = Vector(puntos[k]), Vector(puntos[k + 1])
        d = (b - a); L = d.length; d.normalize()
        fuera = ((a + b) / 2 - c); fuera = (fuera - d * fuera.dot(d)).normalized()
        lado = d.cross(-fuera)
        o = caja(f"{nombre}{k}", (a + b) / 2, (L + ancho * 0.15, grosor, ancho), material, bisel=0.002, segs=1)
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = Matrix((d, -fuera, lado)).transposed().to_quaternion()
    return

K = 0.67  # radio real de la superficie / radio del elemento metaball (rigidez 2, umbral 0.6)

def metaball(nombre, material, resol=0.008):
    mb = bpy.data.metaballs.new(nombre)
    mb.resolution = resol; mb.render_resolution = resol * 0.55
    mb.materials.append(material)
    o = bpy.data.objects.new(nombre, mb); col.objects.link(o)
    return mb

def bola(mb, pos, radio, escala=None, rig=2.0):
    e = mb.elements.new(type="ELLIPSOID" if escala else "BALL")
    e.co = pos; e.radius = radio / K; e.stiffness = rig
    if escala:
        e.size_x, e.size_y, e.size_z = escala
    return e

def capsula(mb, a, b, radio, rig=2.0):
    a, b = Vector(a), Vector(b); d = b - a
    e = mb.elements.new(type="CAPSULE")
    e.co = (a + b) / 2; e.radius = radio / K; e.stiffness = rig
    e.size_x = d.length / 2
    e.rotation = Vector((1, 0, 0)).rotation_difference(d.normalized())

def mechon(mb, puntos, r0, r1, pasos=10):
    """Mechón que adelgaza: bolas a lo largo de una polilínea suave."""
    pts = [Vector(p) for p in puntos]
    tramos = len(pts) - 1
    for k in range(tramos * pasos + 1):
        t = k / (tramos * pasos)
        i = min(int(t * tramos), tramos - 1); u = t * tramos - i
        p = pts[i].lerp(pts[i + 1], u)
        bola(mb, p, r0 + (r1 - r0) * t)

# =================================================================== cabeza
HZ = 0.765                    # centro de la cabeza
HR = (0.225, 0.20, 0.21)      # radios de la cabeza

piel_cara = metaball("cabeza", PIEL, resol=0.006)
bola(piel_cara, (0, 0, HZ), 0.205, escala=(HR[0] / 0.205, HR[1] / 0.205, HR[2] / 0.205))
bola(piel_cara, (0, -0.06, HZ - 0.10), 0.13, escala=(1.15, 1.0, 0.8))      # mandíbula ancha (bajo la barba)
bola(piel_cara, (0, -0.205, HZ - 0.03), 0.048, escala=(1.15, 1.0, 0.95))    # nariz grande y redonda
for s in (-1, 1):
    bola(piel_cara, (s * 0.115, -0.16, HZ - 0.035), 0.055, escala=(1.0, 0.8, 0.8))  # pómulos
    bola(piel_cara, (s * 0.075, -0.175, HZ + 0.068), 0.05, escala=(1.1, 0.7, 0.55))  # arco de la ceja
    bola(piel_cara, (s * 0.23, 0.0, HZ - 0.005), 0.058, escala=(0.45, 0.8, 1.15))     # orejas grandes
esfera("nariz_rubor", (0, -0.226, HZ - 0.035), 0.036, NARIZ, escala=(1.1, 0.9, 0.85))

for s in (-1, 1):
    ex, ez = s * 0.078, HZ + 0.022
    esfera(f"ojo{s}", (ex, -0.168, ez), 0.046, OJO_B, escala=(0.95, 0.7, 1.08))
    mira = 0.014                                     # mira hacia su izquierda, como la referencia
    esfera(f"iris{s}", (ex + mira, -0.196, ez - 0.003), 0.028, IRIS, escala=(1, 0.45, 1.1))
    esfera(f"pupila{s}", (ex + mira, -0.205, ez - 0.003), 0.014, PUPILA, escala=(1, 0.45, 1.1))
    esfera(f"brillo{s}", (ex + mira - 0.012, -0.212, ez + 0.012), 0.006, BRILLO, seg=12)
    # párpado superior caído hacia dentro: mirada decidida
    pp = metaball(f"parpado{s}", PIEL, resol=0.005)
    capsula(pp, (s * 0.035, -0.188, ez + 0.03), (s * 0.12, -0.165, ez + 0.042), 0.021)
    esfera(f"mejilla{s}", (s * 0.12, -0.175, HZ - 0.045), 0.035, NARIZ, escala=(1, 0.55, 0.7))

# cicatriz en su mejilla derecha (izquierda de la imagen)
cilindro("cicatriz1", (-0.155, -0.142, HZ + 0.005), (-0.118, -0.172, HZ - 0.03), 0.0045, CICATRIZ)
cilindro("cicatriz2", (-0.15, -0.145, HZ - 0.022), (-0.13, -0.163, HZ - 0.005), 0.0038, CICATRIZ)

# --- cejas: gruesas, pobladas, en ángulo
cj = metaball("cejas", PELO, resol=0.005)
for s in (-1, 1):
    mechon(cj, [(s * 0.025, -0.205, HZ + 0.072), (s * 0.075, -0.2, HZ + 0.092), (s * 0.14, -0.165, HZ + 0.105)],
           0.026, 0.017, pasos=6)
    for k in range(5):
        bola(cj, (s * (0.035 + k * 0.022), -0.2 + k * 0.006, HZ + 0.088 + k * 0.006 + random.uniform(0, 0.01)), 0.017)

# --- pelo: voluminoso, despeinado, con moño
pl = metaball("pelo", PELO, resol=0.007)
C = Vector((0, 0.012, HZ + 0.025))
for el in (-25, -8, 8, 22, 38, 56, 72, 86):
    for az in range(0, 360, 22):
        frente = abs(((az + 180) % 360) - 180) < 75
        if frente and el < 42:
            continue                                  # frente despejada
        lateral = abs(((az + 180) % 360) - 180)
        if el < 22 and lateral < 125:
            continue                                  # sienes y orejas despejadas; nuca cubierta
        a, e = math.radians(az), math.radians(el)
        R = 0.2 + random.uniform(-0.01, 0.015)
        p = C + Vector((math.sin(a) * math.cos(e) * R, -math.cos(a) * math.cos(e) * R, math.sin(e) * R))
        bola(pl, p, 0.055 + random.uniform(-0.008, 0.01))
# mechones barridos hacia atrás y hacia los lados, gruesos y pegados al cráneo
for s_ in (-1, 1):
    for k, dx in enumerate((0.03, 0.09, 0.15)):
        mechon(pl, [(s_ * dx, -0.165 + k * 0.02, HZ + 0.15 + 0.01 * k), (s_ * (dx + 0.05), -0.07, HZ + 0.23 - 0.03 * k),
                    (s_ * (dx + 0.07), 0.06, HZ + 0.21 - 0.04 * k), (s_ * (dx + 0.07), 0.15, HZ + 0.12 - 0.04 * k)], 0.05, 0.035)
    mechon(pl, [(s_ * 0.19, -0.06, HZ + 0.12), (s_ * 0.245, -0.01, HZ + 0.06), (s_ * 0.27, 0.02, HZ - 0.02)], 0.045, 0.025)
    mechon(pl, [(s_ * 0.2, 0.08, HZ + 0.1), (s_ * 0.25, 0.1, HZ + 0.0), (s_ * 0.24, 0.1, HZ - 0.08)], 0.05, 0.028)
    mechon(pl, [(s_ * 0.12, -0.17, HZ + 0.15), (s_ * 0.2, -0.14, HZ + 0.16), (s_ * 0.27, -0.1, HZ + 0.12)], 0.035, 0.02)  # flequillo lateral
mechon(pl, [(0.0, -0.16, HZ + 0.16), (-0.03, -0.1, HZ + 0.25), (-0.01, 0.0, HZ + 0.27)], 0.055, 0.04)
# moño alto
MONO = Vector((0.0, 0.13, HZ + 0.27))
bola(pl, MONO, 0.075, escala=(1.0, 0.95, 0.9))
mechon(pl, [MONO + Vector((0, -0.04, -0.05)), MONO + Vector((0, -0.1, -0.06))], 0.05, 0.05, pasos=4)
anillo("cinta_mono", MONO + Vector((0, -0.04, -0.035)), (0, -0.7, 0.7), 0.045, 0.012, CUERO_OSC)

# --- barba: masa grande, bigote ancho y trenza con anilla
bb = metaball("barba", BARBA, resol=0.006)
for ang in range(-95, 96, 10):                         # de patilla a patilla siguiendo la mandíbula
    a = math.radians(ang)
    ca = math.cos(a)
    bola(bb, (math.sin(a) * 0.205, -ca * 0.19 + 0.015, HZ - 0.05 - 0.11 * ca), 0.055 + 0.02 * ca)
for s in (-1, 1):
    mechon(bb, [(s * 0.215, -0.03, HZ + 0.06), (s * 0.215, -0.06, HZ - 0.02)], 0.035, 0.05, pasos=5)   # patillas
bola(bb, (0, -0.15, HZ - 0.18), 0.115, escala=(1.2, 0.72, 0.9))     # volumen bajo la boca
bola(bb, (0, -0.165, HZ - 0.25), 0.07, escala=(1.1, 0.7, 0.9))
for _ in range(60):                                                    # mechones sueltos: aspecto esculpido
    a = math.radians(random.uniform(-70, 70)); z = random.uniform(HZ - 0.27, HZ - 0.12)
    r = 0.15 + 0.06 * (z - (HZ - 0.30)) / 0.22
    bola(bb, (math.sin(a) * r * 0.95, -math.cos(a) * r * 0.8 - 0.05, z), random.uniform(0.02, 0.03))
for s in (-1, 1):                                                       # bigote grueso que cae a los lados
    mechon(bb, [(s * 0.008, -0.222, HZ - 0.07), (s * 0.06, -0.215, HZ - 0.085), (s * 0.12, -0.19, HZ - 0.10),
                (s * 0.165, -0.15, HZ - 0.14)], 0.034, 0.016, pasos=8)
# trenza
TR = Vector((0, -0.19, HZ - 0.32))
for k in range(4):
    bola(bb, TR + Vector(((-1) ** k * 0.008, -0.004 * k, -0.032 * k)), 0.027 - k * 0.002)
cilindro("anilla_trenza", TR + Vector((0, 0, -0.03)), TR + Vector((0, -0.002, -0.075)), 0.024, HIERRO, radio2=0.021)
mechon(bb, [TR + Vector((0, -0.01, -0.08)), TR + Vector((0, -0.02, -0.12))], 0.02, 0.012, pasos=5)

# =================================================================== cuerpo
TZ = 0.43
esfera("torso", (0, 0, TZ), 0.2, CAMISA, escala=(1.12, 0.86, 0.88))
esfera("caderas", (0, 0, 0.29), 0.19, PANTALON, escala=(1.08, 0.85, 0.6))
cilindro("cuello", (0, 0.0, TZ + 0.1), (0, 0, TZ + 0.2), 0.08, PIEL)
anillo("cuello_camisa", (0, 0.0, TZ + 0.15), (0, -0.25, 1), 0.105, 0.02, CAMISA, escala=(1.1, 1, 1))
for s in (-1, 1):
    caja(f"solapa{s}", (s * 0.06, -0.12, TZ + 0.14), (0.07, 0.012, 0.06), CAMISA, bisel=0.008,
         rot=(math.radians(-60), 0, s * math.radians(28)))

# brazos: mangas de lino arremangadas, antebrazo desnudo, guantes de cuero
mangas = metaball("mangas", CAMISA)
antebrazos = metaball("antebrazos", PIEL)
guantes = metaball("guantes", GUANTE, resol=0.006)

def brazo(s, hombro, codo, muneca, puno, abierto=False):
    hombro, codo, muneca, puno = map(Vector, (hombro, codo, muneca, puno))
    bola(mangas, hombro, 0.09)
    remango = hombro.lerp(codo, 0.82)
    capsula(mangas, hombro, remango, 0.078)
    d = (codo - hombro).normalized()
    anillo(f"remango{s}", remango, d, 0.075, 0.026, CAMISA)
    anillo(f"remango_b{s}", remango + d * 0.025, d, 0.07, 0.02, CAMISA)
    capsula(antebrazos, remango, codo, 0.065)
    capsula(antebrazos, codo, muneca, 0.06)
    dm = (muneca - codo).normalized()
    cilindro(f"puno_guante{s}", muneca - dm * 0.065, muneca + dm * 0.02, 0.074, GUANTE, radio2=0.07)
    anillo(f"correa_guante{s}", muneca - dm * 0.03, dm, 0.076, 0.01, CUERO_OSC, escala=(1, 1, 1.6))
    caja(f"hebilla_guante{s}", muneca - dm * 0.03 + Vector((s * 0.03, -0.065, 0)), (0.025, 0.008, 0.022), LATON, bisel=0.003)
    # puño cerrado y grande
    bola(guantes, puno, 0.072, escala=(0.95, 1.0, 1.0))
    for k in range(4):
        bola(guantes, puno + Vector((s * 0.012, -0.055, 0.035 - k * 0.025)), 0.025)
    capsula(guantes, puno + Vector((s * -0.03, -0.05, 0.04)), puno + Vector((s * 0.0, -0.075, 0.01)), 0.022)
    capsula(guantes, muneca, puno, 0.06)

HOM = 0.52
brazo(-1, (-0.225, 0, HOM), (-0.31, -0.03, 0.40), (-0.34, -0.08, 0.31), (-0.35, -0.10, 0.265))
brazo(1, (0.225, 0, HOM), (0.30, -0.005, 0.38), (0.315, -0.035, 0.275), (0.325, -0.05, 0.215))

# --- delantal de cuero (peto + falda con el borde roto)
def torso_rx(t):
    z = 0.13 + t * 0.44
    if z > 0.37:
        f = max(0.0, 1 - ((z - TZ) / 0.176) ** 2)
        return 0.224 * math.sqrt(f) + 0.014
    return 0.226 + (0.37 - z) * 0.12
def torso_ry(t):
    z = 0.13 + t * 0.44
    if z > 0.37:
        f = max(0.0, 1 - ((z - TZ) / 0.176) ** 2)
        return 0.172 * math.sqrt(f) + 0.016
    return 0.178 + (0.37 - z) * 0.1
banda("delantal", 0.13, 0.57, torso_rx, torso_ry, CUERO, grosor=0.01,
      desde=lambda t: -(68 - 36 * max(0, (t - 0.5) * 2)), hasta=lambda t: 68 - 36 * max(0, (t - 0.5) * 2),
      borde_roto=0.03)

def frente(z, x=0.0, extra=0.012):
    """Punto sobre la cara del delantal (para colocar emblema, herramientas, remaches)."""
    t = (z - 0.13) / 0.44
    rx, ry = torso_rx(t), torso_ry(t)
    a = math.asin(max(-1, min(1, x / rx)))
    return Vector((x, -math.cos(a) * ry - 0.01 - extra, z))

# emblema del yunque en el peto (relieve metálico)
E = frente(0.485, extra=0.004)
caja("yunque_emb_top", E + Vector((0.005, 0, 0.022)), (0.085, 0.01, 0.016), EMBLEMA, bisel=0.003)
cilindro("yunque_emb_cuerno", E + Vector((-0.037, -0.0, 0.022)), E + Vector((-0.07, 0, 0.026)), 0.008, EMBLEMA, radio2=0.001)
caja("yunque_emb_cintura", E + Vector((0.005, 0, 0.0)), (0.03, 0.01, 0.03), EMBLEMA, bisel=0.003)
caja("yunque_emb_base", E + Vector((0.005, 0, -0.022)), (0.065, 0.01, 0.014), EMBLEMA, bisel=0.003)

# tirantes: suben por el pecho, pasan los hombros y se cruzan en X en la espalda
for s in (-1, 1):
    correa(f"tirante{s}", [frente(0.555, s * 0.085, extra=0.004), (s * 0.115, -0.135, 0.605), (s * 0.13, -0.03, 0.635),
                           (s * 0.12, 0.09, 0.615), (s * 0.07, 0.165, 0.54), (-s * 0.08, 0.195, 0.40),
                           (-s * 0.12, 0.2, 0.36)], 0.042, CUERO_OSC)
    p = frente(0.545, s * 0.085, extra=0.012)
    esfera(f"remache{s}", p, 0.011, LATON, escala=(1, 0.5, 1), seg=16)
    esfera(f"remache_b{s}", frente(0.52, s * 0.09, extra=0.008), 0.008, LATON, escala=(1, 0.5, 1), seg=16)

# cinturón ancho con hebilla grande
banda("cinturon", 0.335, 0.39, 0.248, 0.198, CUERO_OSC, grosor=0.014, desde=-180, hasta=180)
banda("cinturon2", 0.30, 0.325, 0.246, 0.196, CUERO_OSC, grosor=0.01, desde=-180, hasta=180)
H = frente(0.3625, extra=0.026)
bpy.ops.mesh.primitive_torus_add(location=H, major_radius=0.045, minor_radius=0.009, major_segments=4, minor_segments=8,
                                 rotation=(math.radians(90), math.radians(45), 0))
heb = bpy.context.object; heb.scale = (1.15, 1, 1); poner(heb, "hebilla", LATON)
cilindro("hebilla_pua", H + Vector((-0.03, 0, 0)), H + Vector((0.02, -0.004, 0)), 0.005, LATON)
for k in range(3):
    esfera(f"agujero{k}", frente(0.3625, 0.06 + k * 0.03, extra=0.02), 0.006, SUELA, seg=12)
H2 = frente(0.3125, -0.02, extra=0.02)
caja("hebilla2", H2, (0.03, 0.008, 0.03), LATON, bisel=0.004)

# bolsa en la cadera (izquierda de la imagen)
caja("bolsa", (-0.205, -0.135, 0.29), (0.10, 0.055, 0.11), CUERO, bisel=0.02, rot=(0, 0, math.radians(-38)))
caja("bolsa_tapa", (-0.215, -0.16, 0.315), (0.105, 0.02, 0.06), CUERO_OSC, bisel=0.012, rot=(math.radians(8), 0, math.radians(-38)))
esfera("bolsa_boton", (-0.215, -0.175, 0.297), 0.01, LATON, seg=16)

# tenazas colgando del cinturón
T = frente(0.25, -0.04, extra=0.02)
for s in (-1, 1):
    cilindro(f"tenaza_mango{s}", T + Vector((s * 0.004, 0, 0)), T + Vector((s * 0.02, -0.004, 0.14)), 0.0065, ACERO)
    cilindro(f"tenaza_boca{s}", T + Vector((-s * 0.004, 0, 0)), T + Vector((s * 0.012, -0.006, -0.08)), 0.008, ACERO, radio2=0.004)
    anillo(f"tenaza_ojo{s}", T + Vector((s * 0.022, -0.005, 0.15)), (0, 1, 0), 0.012, 0.004, ACERO)
esfera("tenaza_eje", T + Vector((0, -0.008, 0)), 0.009, ACERO, escala=(1, 0.6, 1), seg=16)

# brocha y cincel en una funda de cuero
F = frente(0.27, 0.085, extra=0.026)
caja("funda", F, (0.06, 0.03, 0.09), CUERO, bisel=0.012, rot=(0, 0, math.radians(18)))
anillo("funda_correa", F + Vector((0, 0, 0.02)), (0, 0, 1), 0.035, 0.006, CUERO_OSC, escala=(1, 0.6, 1))
cilindro("brocha_mango", F + Vector((-0.012, 0, 0.0)), F + Vector((-0.015, -0.005, 0.11)), 0.009, MADERA)
cilindro("brocha_cerdas", F + Vector((-0.012, -0.01, -0.03)), F + Vector((-0.012, -0.012, -0.13)), 0.02, CERDAS, radio2=0.03)
anillo("brocha_virola", F + Vector((-0.012, -0.01, -0.035)), (0, 0, 1), 0.021, 0.005, LATON)
caja("cincel", F + Vector((0.016, -0.004, 0.07)), (0.016, 0.009, 0.11), ACERO, bisel=0.003)

# piernas y botas
botas = metaball("botas", CUERO, resol=0.007)
for s in (-1, 1):
    x = s * 0.095
    cilindro(f"pierna{s}", (x, 0, 0.15), (x, 0, 0.27), 0.068, PANTALON)
    capsula(botas, (x, -0.005, 0.07), (x, -0.005, 0.165), 0.074)
    bola(botas, (x, -0.06, 0.055), 0.07, escala=(1.05, 1.55, 0.75))
    caja(f"suela{s}", (x, -0.045, 0.014), (0.16, 0.27, 0.028), SUELA, bisel=0.012)
    caja(f"tacon{s}", (x, 0.04, 0.03), (0.13, 0.08, 0.03), SUELA, bisel=0.008)
    anillo(f"bota_vuelta{s}", (x, -0.005, 0.18), (0, 0, 1), 0.08, 0.022, CUERO_OSC)
    for z in (0.09, 0.135):
        anillo(f"bota_correa{s}{z}", (x, -0.005, z), (0, 0, 1), 0.077, 0.006, CUERO_OSC, escala=(1, 1, 1.4))
        caja(f"bota_hebilla{s}{z}", (x + s * 0.045, -0.065, z), (0.022, 0.008, 0.022), LATON, bisel=0.003,
             rot=(0, 0, s * math.radians(35)))
    anillo(f"rodillera{s}", (x, 0, 0.23), (0, 0, 1), 0.07, 0.008, CUERO_OSC, escala=(1, 1, 2.0))

# =================================================================== martillo de forja
PM = Vector((-0.355, -0.115, 0.0))   # bajo el puño derecho
cilindro("mango", PM + Vector((0, 0, 0.12)), PM + Vector((0, 0, 0.35)), 0.022, MADERA)
for k in range(9):                    # empuñadura forrada de cuero en espiral
    anillo(f"forro{k}", PM + Vector((0, 0, 0.14 + k * 0.012)), (0.25, 0, 1), 0.023, 0.005, CUERO_OSC)
CM = PM + Vector((0, 0, 0.066))
caja("martillo_cabeza", CM, (0.24, 0.125, 0.125), HIERRO, bisel=0.03, segs=1)       # chaflán octogonal
for s in (-1, 1):
    caja(f"martillo_cara{s}", CM + Vector((s * 0.122, 0, 0)), (0.02, 0.105, 0.105), HIERRO, bisel=0.015, segs=1)
caja("martillo_collar", CM + Vector((0, 0, 0.075)), (0.06, 0.06, 0.03), HIERRO, bisel=0.008)
Em = CM + Vector((0, -0.068, 0))
caja("m_emb_top", Em + Vector((0.004, 0, 0.02)), (0.075, 0.008, 0.014), EMBLEMA, bisel=0.003)
cilindro("m_emb_cuerno", Em + Vector((-0.033, 0, 0.02)), Em + Vector((-0.06, 0, 0.024)), 0.007, EMBLEMA, radio2=0.001)
caja("m_emb_cintura", Em + Vector((0.004, 0, 0.0)), (0.026, 0.008, 0.026), EMBLEMA, bisel=0.003)
caja("m_emb_base", Em + Vector((0.004, 0, -0.019)), (0.055, 0.008, 0.012), EMBLEMA, bisel=0.003)

# =================================================================== escena, luces, cámara
bpy.ops.mesh.primitive_circle_add(vertices=96, radius=4, fill_type="NGON")
poner(bpy.context.object, "suelo", SUELO)

mundo = bpy.data.worlds.new("mundo"); esc.world = mundo; mundo.use_nodes = True
mundo.node_tree.nodes["Background"].inputs["Color"].default_value = (0.012, 0.011, 0.013, 1)

def luz(nombre, pos, energia, color, tam=1.0, apunta=(0, 0, 0.5)):
    d = bpy.data.lights.new(nombre, "AREA"); d.energy = energia; d.color = color; d.size = tam
    o = bpy.data.objects.new(nombre, d); o.location = pos; col.objects.link(o)
    orientar(o, (0, 0, -1), Vector(apunta) - Vector(pos))

luz("clave", (-1.3, -1.9, 1.9), 75, (1.0, 0.86, 0.70), tam=1.6)
luz("relleno", (1.8, -1.6, 0.8), 12, (0.80, 0.85, 1.0), tam=2.5)
luz("contra_izq", (-1.2, 1.4, 1.2), 110, (1.0, 0.62, 0.35), tam=0.8)
luz("contra_der", (1.3, 1.3, 1.3), 100, (1.0, 0.70, 0.45), tam=0.8)
luz("cenital", (0, -0.3, 2.4), 15, (1.0, 0.92, 0.85), tam=1.0)

cam_d = bpy.data.cameras.new("cam"); cam = bpy.data.objects.new("cam", cam_d); col.objects.link(cam)
esc.camera = cam

esc.render.engine = "CYCLES"
esc.cycles.device = "CPU"
esc.cycles.samples = int(ARGS.get("samples", 64))
esc.cycles.use_denoising = True
esc.view_settings.view_transform = "AgX"
esc.view_settings.look = "AgX - Punchy"
esc.view_settings.exposure = -0.3

if "blend" in ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=ARGS["blend"])

VISTAS = {  # (posición cámara, objetivo, lente, resolución)
    "heroe":   ((-1.45, -2.55, 0.95), (-0.03, 0, 0.55), 58, (1000, 1300)),
    "frente":  ((0.0, -3.2, 0.62), (0, 0, 0.54), 50, (600, 800)),
    "tresc":   ((-2.1, -2.3, 0.70), (0, 0, 0.54), 50, (600, 800)),
    "perfil":  ((-3.2, 0.0, 0.62), (0, 0, 0.54), 50, (600, 800)),
    "espalda": ((0.0, 3.2, 0.62), (0, 0, 0.54), 50, (600, 800)),
}
salida = ARGS.get("salida", "herrero_v002.png")
for v in ARGS.get("vistas", "heroe").split(","):
    pos, obj, lente, res = VISTAS[v]
    cam.location = pos; cam_d.lens = lente
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = (Vector(obj) - Vector(pos)).to_track_quat("-Z", "Y")
    esc.render.resolution_x, esc.render.resolution_y = res
    esc.render.filepath = salida.replace(".png", f"_{v}.png")
    bpy.ops.render.render(write_still=True)
    print("render:", esc.render.filepath)
