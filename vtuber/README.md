# VTuber «Herrero chibi» · mascota de Invoka AR

Plan técnico y archivos del VTuber 3D que presentará el juego. Todo lo que se genere para el personaje (scripts de Blender, hojas de diseño, configuraciones) vive en esta carpeta del repositorio; los archivos pesados (`.blend`, `.vrm`, vídeos) van en la carpeta local del proyecto en Windows (`Documents\HerreroVTuber`), no en git.

## Arquitectura elegida

```
 Blender + VRM Add-on  ──►  herrero.vrm  ──►  WARUDO (motor VTuber)  ──Spout2──►  OBS Studio ──► Twitch / YouTube / grabación
   (modelado, rig,                             ▲   ▲        ▲                                    │
    52 expresiones ARKit)                      │   │        │                                    ▼
                                webcam (MediaPipe) │   atajos / Stream Deck            DaVinci Resolve (montaje)
                                     micro (lipsync)    blueprints (gestos)            Audacity (limpieza de voz)
                                                        ▲
                                         Fase futura: el juego envía eventos (victoria, carta legendaria…)
```

| Pieza | Elegido | Por qué | Descartado / alternativa |
|---|---|---|---|
| Modelado | **Blender** (gratis) + **VRM Add-on for Blender** | Control total: barba, proporciones chibi, manos grandes. Exporta VRM con huesos y expresiones. | **VRoid Studio**: rápido pero sus cuerpos y pelo son anime estilizado; un herrero robusto y barbudo queda genérico. Solo lo usaríamos como referencia, no como base. |
| Motor VTuber | **Warudo** (gratis en Steam) | Tracking de cara + manos + torso por webcam en el mismo programa, soporta iPhone/ARKit y Leap Motion, animaciones de presentación, sistema de *blueprints* para disparar gestos (base de la futura integración con el juego), salida Spout2 con transparencia a OBS. | **VSeeFace**: sólido para cara, pero manos solo con Leap Motion, sin cuerpo y sin desarrollo activo. VTube Studio es para Live2D (2D). |
| Directo / grabación | **OBS Studio** + plugin **Spout2** | Gratis, estándar. La RTX 4060 codifica en NVENC (también AV1) sin cargar la CPU. | — |
| Edición | **DaVinci Resolve** (gratis) + **Audacity** | Resolve gratuito sobra para vídeos promocionales y shorts; Audacity para limpiar voz. | — |
| Lipsync | El de **Warudo** (por micrófono) + visemas en el modelo | Sin software extra. | — |
| TTS / IA | Fase 2 (no ahora) | Primero un VTuber controlado por ti. | — |

### Tracking: qué puede y qué no puede una webcam

| Necesidad | Webcam (MediaPipe en Warudo) | Mejora recomendada |
|---|---|---|
| Cara, parpadeo, ojos, cejas, boca | Correcto | **iPhone con Face ID** (app iFacialMocap o similar, ~6 €): las 52 expresiones ARKit, mucho más fino. Si ya tienes uno, es la mejor mejora por euro. |
| Cabeza, torso, hombros | Correcto | — |
| Brazos y manos (saludar, señalar, aplaudir) | Aceptable con buena luz y manos de frente; falla si se cruzan o salen de cuadro | — |
| Dedos finos | Irregular | **Ultraleap Leap Motion Controller 2** (~140 €) solo si después de probar la webcam no basta. |
| Caminar, piernas | No fiable | **Animaciones** pregrabadas en Warudo (no hace falta tracking de piernas para un presentador). |
| Martillo, celebración, señalar una carta concreta | Inestable en directo | **Gestos disparados por tecla / Stream Deck**: animaciones limpias que se mezclan con el tracking. |

Decisión: **empezamos solo con webcam + micro**. Añadimos iPhone y/o Leap Motion únicamente si las pruebas de la fase 5 lo justifican. Los gestos importantes de presentación serán animaciones disparadas, no tracking.

### Tu hardware (pendiente de confirmar con la auditoría)

- **Ryzen 7 5800 (8 núcleos)**: suficiente para Blender, Warudo y OBS a la vez.
- **RTX 4060 8 GB**: Warudo + OBS NVENC a 1080p60 sin problema. En Blender, render EEVEE/Cycles con OptiX.
- **48 GB RAM (2×16 + 2×8)**: capacidad de sobra. Lo que hay que comprobar es que esté en doble canal (un módulo de 16 y uno de 8 por canal) y a qué velocidad funciona realmente: con 4 módulos de kits distintos los Ryzen a veces bajan la frecuencia. No hace falta comprar nada; como mucho, ajustar el perfil en la BIOS.

## Fases

| Fase | Contenido | Estado |
|---|---|---|
| 1. Auditoría | `scripts/auditoria.ps1` → informe | **En curso** |
| 2. Instalación | Driver NVIDIA → Blender + VRM Add-on → Steam + Warudo → OBS + Spout2 → DaVinci Resolve, Audacity. Comprobación tras cada una. | Pendiente |
| 3. Diseño | Hoja de personaje: nombre, siluetas, paleta, ropa, herramientas, runas originales | Pendiente |
| 4. Modelado | Scripts de Blender para la base chibi, barba, ropa, accesorios; rig VRM, dedos, 52 expresiones + visemas | Pendiente |
| 5. Tracking | Webcam en Warudo, calibración, pruebas de manos | Pendiente |
| 6. Integración | Micro, lipsync, gestos por tecla, OBS con escenas (presentación, carta, partida, short 9:16) | Pendiente |
| 7. Pruebas | Expresiones, voz, estabilidad, consumo de GPU/CPU en directo | Pendiente |
| 8. Final | Personaje en directo + plantillas de vídeo | Pendiente |

No se pasa a la siguiente fase sin que la anterior funcione.

## Enlaces oficiales

- Driver NVIDIA: https://www.nvidia.com/es-es/drivers/
- Blender: https://www.blender.org/download/
- VRM Add-on for Blender: https://extensions.blender.org/add-ons/vrm/ (también se instala desde Blender: Editar → Preferencias → Obtener extensiones → buscar «VRM»)
- Warudo: https://store.steampowered.com/app/2079120/Warudo/ · documentación: https://docs.warudo.app
- OBS Studio: https://obsproject.com/es/download
- Plugin Spout2 para OBS: https://github.com/Off-World-Live/obs-spout2-plugin/releases
- DaVinci Resolve: https://www.blackmagicdesign.com/es/products/davinciresolve
- Audacity: https://www.audacityteam.org/download/

## Scripts

- `scripts/auditoria.ps1`: solo lee información del PC y genera `auditoria_vtuber.txt`.
- `scripts/crear_estructura.ps1`: crea la carpeta del proyecto (`Documents\HerreroVTuber` por defecto). Solo crea carpetas, nunca borra.
