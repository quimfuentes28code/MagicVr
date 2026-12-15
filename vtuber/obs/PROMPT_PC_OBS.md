# Prompt para el chat del PC: montar OBS + Warudo

Copia lo de debajo de la línea en el chat que tiene acceso a tu ordenador.

---

Vamos a dejar listo OBS para grabar con mi VTuber. En mi repositorio `quimfuentes28code/magicvr`, rama `claude/keen-turing-j553q7`, hay archivos preparados en `vtuber/obs/`: la colección de escenas `Herrero_VTuber.json`, las imágenes `fondo_webcam.png`, `marco_webcam.png` y `fondo_presentacion.png`, y una vista previa de cómo debe quedar (`vista_previa_escena.png`). El modelo nuevo es `vtuber/modelo/herrero_v011.vrm` (está en Git LFS). Habla en español, ve paso a paso, enséñame lo que haces y no borres ni sobrescribas nada mío sin preguntar.

1. **Descarga los archivos.** En mi copia local del repositorio haz `git fetch origin claude/keen-turing-j553q7` y `git pull` de esa rama, y luego `git lfs pull`. Comprueba que `herrero_v011.vrm` pesa unos 89 MB (si pesa unos pocos bytes, es que LFS no se ha descargado).

2. **Copia los recursos.** Crea `Documentos\HerreroVTuber\06_obs` si no existe y copia ahí las tres imágenes `.png` de `vtuber/obs/`. Copia también `herrero_v011.vrm` a mi carpeta de exportación del VTuber (`04_export_vrm`) o a la carpeta de personajes de Warudo, donde tenga el modelo anterior. No borres el anterior.

3. **Instala la colección de escenas de OBS.** Antes, pregúntame si puedes cerrar OBS. Con OBS cerrado:
   - Copia `Herrero_VTuber.json` a `%APPDATA%\obs-studio\basic\scenes\Herrero_VTuber.json`. Si ya existe un archivo con ese nombre, avísame en lugar de sobrescribirlo.
   - En ese archivo copiado, sustituye el texto `__CARPETA_OBS__` por la ruta absoluta de la carpeta `06_obs` usando barras normales, por ejemplo `C:/Users/Quim/Documents/HerreroVTuber/06_obs`. Comprueba que el JSON sigue siendo válido.
   - Abre OBS y dime que vaya a **Colección de escenas → Herrero VTuber**. Si OBS no la carga o da error, revísalo con el registro de OBS (Ayuda → Archivos de registro) y corrígelo.

4. **Warudo con fondo verde.** Consulta la documentación oficial (docs.warudo.app) y guíame clic a clic, ya que Warudo se configura desde su interfaz:
   - carga el personaje `herrero_v011.vrm` en lugar del anterior;
   - pon el fondo de color sólido verde puro (#00FF00), sin entorno, suelo ni sombras que manchen el verde;
   - encuadra la cámara de cintura para arriba, centrado y con algo de espacio por encima del pelo;
   - deja la ventana principal de Warudo en 16:9 (idealmente 1920×1080) y que no esté minimizada mientras grabo;
   - recalibra el tracking: webcam centrada a la altura de los ojos, yo sentado recto mirando a la cámara, botón de calibrar.

5. **Comprueba las fuentes en OBS**, escena «Partida»:
   - «Pantalla completa (juego)»: en sus propiedades elige mi monitor principal.
   - «Herrero (Warudo)»: comprueba que captura la ventana principal de Warudo (la del personaje, no la del editor). Si sale en negro, prueba con otro método de captura en sus propiedades.
   - Filtro «Croma verde» de esa fuente: ajusta la similitud y la suavidad hasta que no quede borde verde en el pelo rizado ni desaparezcan partes del personaje.
   - El personaje tiene que quedar dentro del marco, abajo a la derecha, como en `vista_previa_escena.png`.

6. **Ajustes de grabación** (guíame en Ajustes de OBS; no edites los archivos de perfil a mano):
   - Vídeo: lienzo y salida de 1920×1080 a 60 FPS.
   - Salida → modo Avanzado → Grabación: codificador NVIDIA NVENC (AV1 si aparece, si no H.264), control de frecuencia CQP con valor 20 y formato MKV. Dime dónde se guardan los vídeos.
   - Audio: mi micrófono como Mic/Aux, con un filtro de Supresión de ruido (RNNoise); el audio del escritorio activado para el sonido del juego.

7. **Grabación de prueba de 30 segundos**: hablo, parpadeo, sonrío, saludo y señalo la pantalla. Después revisa conmigo:
   - el borde del croma en el pelo;
   - si la boca va retrasada respecto a la voz. Si es así, pon un desfase de sincronización en el micrófono (Propiedades avanzadas de audio) entre 100 y 200 ms hasta que cuadre;
   - el uso de CPU y GPU durante la grabación, y que no haya fotogramas perdidos (Ver → Estadísticas).

8. **Escena vertical para Shorts y TikTok** (1080×1920). Va en una colección y un perfil aparte, porque OBS solo tiene un tamaño de lienzo por perfil:
   - Copia también a `06_obs` las imágenes `fondo_vertical.png`, `marco_juego_vertical.png` y `guia_zonas_seguras_vertical.png`.
   - Con OBS cerrado, copia `vtuber/obs/Herrero_VTuber_Vertical.json` a `%APPDATA%\obs-studio\basic\scenes\` y sustituye `__CARPETA_OBS__` igual que en el paso 3.
   - Guíame para crear en OBS un perfil nuevo llamado «Vertical» (Perfil → Nuevo) con lienzo y salida de **1080×1920** a 60 FPS y la misma configuración de grabación que en el paso 6.
   - Para grabar en vertical: Perfil → Vertical y Colección de escenas → Herrero VTuber Vertical. Para volver al horizontal, el perfil y la colección de antes.
   - En la escena «Short vertical» el juego va arriba y se recorta por los lados para llenar el hueco. Ayúdame a ajustar el recorte (Alt + arrastrar, o clic derecho → Transformar) para que se vea la parte importante del juego. El herrero va debajo, grande: ocupa desde el borde inferior del marco del juego hasta abajo del todo de la pantalla, con la cintura tocando el borde inferior, y el pelo puede asomar un poco por encima del marco. Si en Warudo el personaje sale pequeño o con la cintura demasiado alta, acerca la cámara de Warudo hasta que en OBS quede como en `vista_previa_vertical.png`.
   - La fuente «Guia zonas seguras» está oculta: si la activas con el ojo, marca en rojo las zonas que tapan los textos y botones de TikTok y Shorts. Tiene que estar oculta al grabar.
   - Opcional: si quiero grabar horizontal y vertical a la vez, explícame el plugin gratuito «Aitum Vertical» y pregúntame antes de instalarlo.

Al final hazme un resumen de qué ha quedado configurado y de qué falta.
