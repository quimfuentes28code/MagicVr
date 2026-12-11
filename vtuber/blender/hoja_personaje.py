import sys
from PIL import Image, ImageDraw, ImageFont
P = sys.argv[1]
W, H = 2000, 1400
hoja = Image.new("RGB", (W, H), (22, 19, 18))
d = ImageDraw.Draw(hoja)
def fuente(t):
    for f in ("/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        try: return ImageFont.truetype(f, t)
        except OSError: pass
    return ImageFont.load_default()
oro = (196, 160, 110)
d.rectangle((20, 20, W - 20, H - 20), outline=(90, 70, 50), width=2)
d.text((W // 2, 60), "HERRERO CHIBI · PRESENTACIÓN DEL PERSONAJE", font=fuente(40), fill=oro, anchor="mm")
d.text((W // 2, 105), "Prototipo v002 · Blender 5.3 · generado por script (herrero_v002.py)", font=fuente(22), fill=(150, 130, 110), anchor="mm")
heroe = Image.open(f"{P}/herrero_v002_heroe.png").convert("RGB").crop((120, 180, 880, 1250))
heroe = heroe.resize((int(heroe.width * 1.15), int(heroe.height * 1.15)))
hoja.paste(heroe, (40, 135))
x0, y0 = 960, 190
d.text((x0, 160), "VISTAS", font=fuente(28), fill=oro, anchor="lm")
for i, (v, n) in enumerate([("frente", "Frente"), ("tresc", "3/4"), ("perfil", "Perfil"), ("espalda", "Espalda")]):
    im = Image.open(f"{P}/herrero_v002_{v}.png").convert("RGB").crop((130, 170, 470, 660))
    im = im.resize((int(im.width * 0.7), int(im.height * 0.7)))
    x = x0 + i * 250
    hoja.paste(im, (x, y0))
    d.text((x + im.width // 2, y0 + im.height + 25), n, font=fuente(24), fill=(220, 205, 185), anchor="mm")
ref = Image.open(sys.argv[2]).convert("RGB")
ref.thumbnail((440, 560))
yr = 640
d.text((x0, yr), "REFERENCIA", font=fuente(28), fill=oro, anchor="lm")
hoja.paste(ref, (x0, yr + 30))
notas = ["Pelo con moño, cejas pobladas, cicatriz", "Barba con trenza y anilla de hierro",
         "Camisa de lino arremangada", "Delantal de cuero con borde roto",
         "Tirantes cruzados en X en la espalda", "Cinturón con hebilla de latón",
         "Bolsa, tenazas, brocha y cincel", "Guantes y botas con correas",
         "Martillo con emblema del yunque", "", "Siguiente: malla limpia, UV, rig, VRM"]
for k, t in enumerate(notas):
    d.text((x0 + 470, yr + 50 + k * 42), ("· " + t) if t else "", font=fuente(22), fill=(210, 195, 175), anchor="lm")
hoja.save(f"{P}/hoja_personaje_v002.png")
print("ok")
