# Invoka AR · Mesa aumentada para jugar a Magic con tus cartas

Web app para móvil: abres la app, eliges modo (tutorial, 1 contra 1 o Commander) y a través de la cámara ves tu mesa con un **tapete virtual** encima. Juegas con tus **cartas físicas**: cada vez que bajas una carta la escaneas (o la buscas por nombre) y aparece en el tapete con su animación. La app lleva las vidas, las fases del turno y resuelve los combates, y te explica en cada momento qué puedes hacer.

## Cómo se juega

1. Abre la app (APK de Android o la web instalada) y **gira el móvil en horizontal**: se pone en pantalla completa.
2. Elige modo: **Aprendiz** (tutorial), **Duelo** (1 contra 1) o **Commander**, contra golems (bots) o con amigos.
3. Apunta la cámara a tu mesa. A la derecha está el **círculo de invocación**: pon una carta dentro y la cámara **la lee sola** (sin pulsar nada). Aparece en el tablero holográfico con su animación. Si se equivoca, pulsa **Deshacer**.
4. El pergamino con el ojo te dice en cada momento qué puedes hacer. Toca cualquier carta del tablero para ver qué es y aplicarle efectos.

## Qué incluye

**Web:** https://quimfuentes28code.github.io/MagicVr/ · **Android:** APK en GitHub Actions (ver abajo) · **iPhone:** la web instalada en la pantalla de inicio.

- **Cámara como interfaz**: pon una carta en el círculo de invocación y se reconoce **por la imagen** (con la edición exacta), también con la cámara en ángulo, cartas giradas o con funda.
- **Todas las cartas de Magic** (unas 35.000, con texto en español cuando existe) dentro de la app.
- **Reglas de Magic de verdad**: pila, combate completo, multijugador, Commander, planeswalkers y cientos de habilidades aplicadas solas; lo que no se aplica solo se explica en español.
- **Modos**: tutorial (Aprendiz), Duelo y Commander contra golems (bots, 3 dificultades) u online con amigos (código de sala, pantalla partida con la cámara del rival, voz de Discord), y **partidas clasificatorias** con cuenta.
- **Jugar sin cámara**: con un mazo guardado, la mano en pantalla (abajo, plegable) y tapetes.
- **Biblioteca**: colección y mazos escaneando cartas (también **en vertical**), precios de Cardmarket, filtros, estadísticas, álbum por ediciones, lo que le falta a un mazo, probar manos e **importar mazos desde un enlace** (Moxfield, Archidekt, MTGGoldfish, TappedOut, Deckstats, MTGTop8, AetherHub, Scryfall) o una lista.
- **Creador de mazos** con tus cartas: sinergias, combos conocidos y revisión con IA gratuita.
- **Realidad aumentada**: traductor de cartas sobre la cámara y **decoración viva** (plantas, bichos, fuente) que se coloca sola sobre tu mesa y reacciona a tu dedo.
- **Grimorio**: reglas, palabras clave, buscador de cartas y la guía **✨ Funciones de la app**.

## Probarlo

```bash
npm install
npm run dev      # https://<tu-ip>:5173 (HTTPS para que el móvil deje usar la cámara)
npm test         # tests del motor de reglas, bots y reconocimiento
npm run carddb   # descarga la base de datos de todas las cartas (necesario una vez)
npm run build    # genera dist/
```

En el móvil, conectado a la misma wifi, abre la URL "Network" que muestra `npm run dev` y acepta el aviso del certificado.

### APK de Android

Cada push compila un APK en GitHub Actions (workflow «APK de Android»). Descárgalo en la pestaña **Actions → última ejecución → Artifacts → InvokaAR-apk**, pásalo al móvil e instálalo (hay que permitir «instalar apps de origen desconocido»).

Para compilarlo en tu ordenador (con Android Studio instalado): `npm run build && npx cap sync android && npx cap open android`.

### iPhone / iOS

El APK es solo para Android. En iPhone se usa la versión web instalada: abre la web en **Safari → Compartir → Añadir a pantalla de inicio**. Se abre a pantalla completa y con cámara, como una app. (Una app nativa de iOS necesita un Mac con Xcode y una cuenta de desarrollador de Apple.)

### Publicarlo como web (GitHub Pages)

El workflow `.github/workflows/pages.yml` publica la app cada vez que se hace push a `main`. Hay que activarlo una vez en **Settings → Pages → Source: GitHub Actions**. La URL quedará como `https://<usuario>.github.io/MagicVr/`.

### Funciones del servidor (Supabase)

Importar mazos por enlace desde la web (`deck-import`) y la revisión de mazos con IA (`deck-review`) son funciones de Supabase. El workflow **Funciones de Supabase** las despliega solo al cambiar en `main`; sólo hay que añadir una vez el secreto **`SUPABASE_ACCESS_TOKEN`** en *Settings → Secrets and variables → Actions* (se crea en supabase.com → Account → Access Tokens). La revisión con IA además necesita las claves gratuitas de las IA como secretos de Supabase y `DECK_REVIEW_ENABLED = true` en `src/config.js`.

### Servidor de emparejamiento propio (opcional)

Por defecto las salas usan el servidor público de PeerJS. Para usar uno propio (`npx peerjs --port 9000`), compila con:

```bash
VITE_PEER_HOST=mi-servidor.com VITE_PEER_PORT=443 VITE_PEER_PATH=/ npm run build
```

## Estructura

```
src/engine/   motor de reglas (game.js), habilidades (effects.js), IA de bots (bot.js), cartas y mazos (cards.js)
src/data/cards.json  cartas oficiales de los 5 mazos (se regenera con `NODE_USE_ENV_PROXY=1 node scripts/build-cards.mjs`)
src/ui/       mesa (table.js), selector/escáner (picker.js), tutorial, textos didácticos
src/session.js  partida local / anfitrión / cliente
src/net.js      salas online con PeerJS
src/scryfall.js búsqueda de cartas con caché
src/vision.js   reconocimiento continuo de cartas con la cámara (OCR)
src/native.js   pantalla completa, orientación, vibración
android/        proyecto Android (Capacitor)
```

## Limitaciones conocidas

- Las habilidades más comunes se aplican solas; las más raras se muestran en español para aplicarlas a mano.
- Online: el anfitrión guarda la partida; si se cierra su app, la partida termina (hay reconexión automática).
- Importar por enlace en la web necesita la función `deck-import` de Supabase (se despliega sola con el secreto `SUPABASE_ACCESS_TOKEN`); en el APK funciona siempre.
- En iPhone se usa la web instalada en la pantalla de inicio (no hay app nativa de iOS).

Proyecto de fans no oficial, sin relación con Wizards of the Coast. Imágenes y datos de cartas cortesía de [Scryfall](https://scryfall.com).

## Actualizaciones

El registro de todo lo que se ha ido añadiendo está en **[CHANGELOG.md](CHANGELOG.md)** (de lo más nuevo a lo más antiguo).
