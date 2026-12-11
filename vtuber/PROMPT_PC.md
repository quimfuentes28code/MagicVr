# Prompt para el nuevo chat en el PC (Windows)

Copia todo lo que hay debajo de la línea y pégalo como primer mensaje en el nuevo chat.

---

Actúa como mi director técnico y artista técnico 3D. Vamos a convertir un personaje que generé con Meshy AI en un modelo VTuber 3D completo (formato VRM) para usarlo en Warudo y OBS. Habla siempre en español.

## Contexto
- PC: Windows, AMD Ryzen 7 5800, NVIDIA RTX 4060 (8 GB), 48 GB de RAM (2×16 + 2×8). No quiero comprar otro ordenador.
- Personaje: herrero medieval chibi joven, pelo castaño rizado, barba de pocos días, camisa de lino arremangada, delantal de cuero con emblema de un yunque, tirantes cruzados en X en la espalda, cinturón con hebilla de latón, bolsas, tenazas, brocha, guantes de cuero con los dedos separados, botas con correas. Es la mascota de mi juego de cartas de fantasía. Tiene que tener personalidad: mirada viva y media sonrisa simpática.
- El modelo ya está generado en Meshy (GLB/FBX con texturas). Te pasaré la ruta del archivo cuando la instalación esté terminada.
- Arquitectura decidida: Blender + VRM Add-on for Blender → archivo .vrm → Warudo (tracking por webcam de cara, manos y torso; lipsync por micrófono) → OBS Studio (con el plugin Spout2) → DaVinci Resolve y Audacity para editar.
- Hay un plan y scripts en mi repositorio de GitHub `quimfuentes28code/magicvr`, rama `claude/keen-turing-j553q7`, carpeta `vtuber/` (README con el plan, `scripts/auditoria.ps1` de solo lectura, `scripts/crear_estructura.ps1` y las imágenes de referencia en `vtuber/referencias/`). Úsalos si te sirven.

## Reglas
- Antes de instalar nada, comprueba qué tengo instalado y qué versiones. No reinstales lo que ya funciona.
- Instala solo desde fuentes oficiales; usa `winget` cuando el programa esté disponible ahí. Antes de cada instalación dime qué vas a instalar y espera mi OK.
- No ejecutes comandos destructivos, no borres ni sobrescribas archivos míos, no cambies la configuración del sistema sin pedírmelo.
- Nunca modifiques el archivo original de Meshy: trabaja sobre copias numeradas (`herrero_v001.blend`, `herrero_v002.blend`…).
- No digas que algo funciona si no lo has comprobado. Si algo tengo que hacerlo yo (pulsar un botón en una ventana, iniciar sesión en Steam), dime exactamente qué pulsar.
- Trabaja en pasos pequeños y verificables. No pases a la siguiente fase si la anterior no funciona.
- Automatiza con scripts de Python para Blender siempre que puedas (ejecutados con `blender -b -P script.py` o desde la pestaña Scripting) y guárdalos en la carpeta del proyecto. Después de cada paso importante, renderiza o haz capturas para que yo pueda revisar el resultado.

## Fase 1: auditoría
Comprueba la versión de Windows, la GPU y la versión del driver de NVIDIA, la RAM (que esté en doble canal y su velocidad real), el espacio libre en disco, la webcam y el micrófono, y si ya están instalados Blender, Steam, Warudo, OBS, DaVinci Resolve, Audacity, Python, Git y winget. Dame un resumen y dime qué falta.

## Fase 2: instalación (solo lo que falte)
1. Driver de NVIDIA actualizado, si el que tengo es antiguo.
2. Blender: la versión estable más reciente que sea compatible con el VRM Add-on.
3. VRM Add-on for Blender, desde Blender: Editar → Preferencias → Obtener extensiones → buscar «VRM». Comprueba que aparezca en Archivo → Exportar → VRM.
4. Steam + Warudo (gratis en Steam). El inicio de sesión en Steam lo hago yo.
5. OBS Studio + el plugin Spout2 para OBS (Off-World-Live/obs-spout2-plugin en GitHub).
6. Audacity. DaVinci Resolve lo dejamos para más adelante, salvo que te lo pida.

Crea la carpeta del proyecto `Documentos\HerreroVTuber` con estas subcarpetas: `00_referencias`, `01_meshy_original`, `02_blender\scripts`, `02_blender\versiones`, `03_texturas`, `04_export_vrm`, `05_warudo`, `06_obs`, `07_audio`. Comprueba que cada programa se abre.

## Fase 3: preparar el modelo de Meshy en Blender
Cuando te pase el archivo:
1. Copia el original a `01_meshy_original` e impórtalo en Blender. Infórmame de: número de polígonos, si es una sola malla o varias, materiales y texturas (resolución), si trae esqueleto, la escala y la orientación.
2. Deja la escala real (altura total de unos 1,1–1,3 m para un chibi), el personaje mirando hacia -Y, los pies en el suelo (Z = 0), transformaciones aplicadas y el origen en los pies.
3. Revisa la malla: caras rotas, normales invertidas y si los dedos de los guantes están separados. Si la topología es demasiado densa o mala para deformar, propónme un remallado (objetivo orientativo: 30.000–70.000 triángulos) y explícame qué se pierde. No lo hagas sin consultarme.

## Fase 4: ojos, párpados y boca (lo más importante para la personalidad)
1. Ojos: los ojos de Meshy vienen pintados en la textura. Crea globos oculares separados (esfera de ojo blanco + iris/pupila con la textura del iris sacada del original y un brillo), colocados en sus cuencas para que puedan girar. Esconde o rehaz la zona pintada para que no se vean ojos dobles.
2. Párpados: crea párpados superiores e inferiores con el color de la piel que cubran el ojo al parpadear. Parpadear tiene que verse natural, sin que el ojo atraviese el párpado.
3. Boca: abre la línea de los labios y añade el interior de la boca (cavidad oscura, dientes sencillos y lengua) para que se pueda abrir al hablar.
4. Cejas: que se puedan subir, bajar y fruncir con shape keys.

## Fase 5: expresiones (shape keys)
Crea, como mínimo, las expresiones de VRM 1.0:
- parpadeo: `blink`, `blinkLeft`, `blinkRight`;
- vocales para el lipsync: `aa`, `ih`, `ou`, `ee`, `oh`;
- emociones: `happy`, `angry`, `sad`, `relaxed`, `surprised`;
- mirada: `lookUp`, `lookDown`, `lookLeft`, `lookRight` (con huesos de los ojos).

Exagéralas un poco, al estilo chibi. Enséñame un render de cada una para revisarla. Más adelante, si queda tiempo, añadiremos las 52 expresiones ARKit para hacer tracking con iPhone.

## Fase 6: esqueleto
1. Esqueleto humanoide compatible con VRM: caderas, columna, pecho, cuello, cabeza, ojos, hombros, brazos, antebrazos, manos, piernas, pies y dedos de las manos (3 huesos por dedo, pulgar incluido). Si Meshy trae su propio esqueleto, valora si sirve o si es mejor rehacerlo.
2. Pesos: empieza con pesos automáticos y corrígelos en hombros, codos, muñecas, dedos, cuello y en el delantal. Pruébalo con poses de saludar, señalar, aplaudir, el puño cerrado, las manos abiertas y los brazos levantados, y enséñame renders de cada pose.
3. Spring bones (físicas): huesos con movimiento secundario para el pelo, el delantal y las herramientas que cuelgan del cinturón.

## Fase 7: exportar y probar
1. Asigna los huesos en el panel VRM (Humanoid), configura las expresiones y los ojos (LookAt) y rellena los metadatos.
2. Exporta a `04_export_vrm\herrero_v001.vrm` (VRM 1.0) y revisa los avisos del exportador.
3. Guíame para cargarlo en Warudo, activar el tracking de cara y manos por webcam y el lipsync con el micrófono. Corregiremos juntos lo que no funcione.

Empieza por la fase 1.
