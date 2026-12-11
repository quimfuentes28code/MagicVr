# Actualizaciones de Invoka AR

Todo lo que se ha ido añadiendo a la app, de lo más nuevo a lo más antiguo.
Cada entrada resume lo que cambia para quien juega; el detalle técnico está en el historial de commits.

---

## 11 de diciembre de 2026

### Jugar sin cámara (mejorado)
- La mano va **abajo**, como en los juegos de cartas del móvil. Se **esconde y se saca** con «▾ Tu mano» para ver la mesa entera, y se aparta sola mientras eliges objetivos o combates.
- **Arrastra una carta hacia la mesa** para jugarla, o tócala para ver sus botones: **▶ Jugar**, **🔍 Ver** y **Descartar**. Las cartas que se pueden jugar en ese momento salen con **borde verde**.
- Tu **Mazo** de la mesa es tu biblioteca: muestra cuántas cartas quedan y, al tocarlo, robar, mirar las de arriba, buscar, moler o barajar.
- Sin círculo de invocación, la mesa es más ancha y tus casillas van a la derecha.
- Si tienes que robar y no te quedan cartas, pierdes, como en el juego de verdad.
- Al ver tu mano inicial, la app te avisa si tiene muy pocas o demasiadas tierras.
- El tapete se puede cambiar también en Ajustes → Pantalla.

### Guía de funciones
- Nuevo apartado **✨ Funciones de la app** en el Grimorio y botón **❓ Ayuda** en la Biblioteca: qué hace cada cosa y cómo se usa.
- La primera vez que usas algo nuevo (jugar sin cámara, escanear en vertical) sale una explicación corta.
- «¿Cómo funciona?» paso a paso al importar un mazo.
- Ajustes → General → «Volver a ver las explicaciones».
- Avisos cortos la primera vez en el creador de mazos y en la decoración viva.
- Ventana de **✨ Novedades** al abrir la app tras una actualización.

### Decoración viva
- Si mueves el móvil, la decoración se desvanece hasta volver a ver una carta, en vez de quedarse flotando en otro sitio.
- El detector de la mano (unos 20 MB) no se descarga con «ahorro de datos» ni con conexión lenta.

### Importar mazos
- Se guardan las **ediciones exactas** (las mismas ilustraciones) de Archidekt, Moxfield y de las listas con «(SET) número».
- Listas más fiables: el banquillo de MTGO/Arena se separa bien y se ignoran las cabeceras de categoría («Creatures (20)»…).
- Importar por enlace también en la web: despliegue automático del servidor intermediario y plan B con intermediarios públicos.

### Escanear cartas en vertical
- Acceso directo **📱 Escanear un sobre** en la Biblioteca.
- Botón **📱 En vertical** junto a «Escanear cartas»: el móvil en una mano y la carta en la otra, ideal al abrir sobres.

### Importar mazos desde un enlace
- Pega el enlace de **Moxfield, Archidekt, MTGGoldfish, TappedOut, Deckstats, MTGTop8, AetherHub o Scryfall** y el mazo se importa entero.

### Jugar sin cámara (primera versión)
- Juega con un mazo guardado sin cámara ni cartas físicas: la app baraja, roba 7, mulligan de Londres y las mismas reglas.
- **Tapetes** de fondo (7 dibujados o una foto tuya).

### Decoración viva en la mesa (realidad aumentada)
- Plantas, setas, mariposas, luciérnagas o una fuente sobre tu mesa de verdad, colocadas solas con el ángulo y el tamaño que dan tus cartas.
- Reaccionan a tu dedo de verdad y cambian en cada partida.

### Creador de mazos
- No usa las cartas que ya están en tus otros mazos (se puede desactivar).

### Biblioteca
- **Estadísticas** de la colección y **álbum por ediciones**.
- **Te faltan N**: lo que le falta a un mazo, con precio.
- **Probar mano**: manos de prueba, mulligan y simulación de 1.000 manos.
- **Importar listas** de texto (Arena, Moxfield, MTGO…).

## 10 de diciembre de 2026
- **Creador de mazos**: sinergias carta a carta, combos conocidos y revisión con IA gratuita (sólo con cartas de tu colección).
- **Traductor de cartas en la cámara**: el texto traducido aparece encima de la carta y se quita al retirarla.
- **Biblioteca en ordenador**: ocupa toda la pantalla, tamaño de carta ajustable y visor de carta en grande con el texto en español.
- **Reconocimiento**: huellas por ilustración y aspecto de impresión (incluidas las de la Foundations Starter Collection), regeneradas en GitHub Actions.
- Escáner sin recuadro mucho más rápido con la carta en la mano.
- Filtros y orden de la colección (con «Todos» en tipo, coste, color y precio).
- El asistente responde preguntas; enlace limpio a Cardmarket; flechas para pasar cartas en la colección.

## 9 de diciembre de 2026
- **Asistente de mazos** sin conexión en el creador, con cantidades a medida y montaje carta a carta.
- Modos de juego, informe de tu colección y estructuras de mazo reales en el creador.
- **Precios de Cardmarket** en la biblioteca y enlace directo bajo cada precio.
- Escáner **sin recuadro**: detecta la carta en cualquier parte de la imagen.

## 8 de diciembre de 2026
- **Creador de mazos** con las cartas de tu colección.

## 2 de diciembre de 2026
- La app pasa a llamarse **Invoka AR**, con icono nuevo.
- Los equipos y auras se muestran junto a su permanente.

## 30 de noviembre de 2026
- **Ajustes completos** por pestañas, en partida y desde el menú.

## 26 – 28 de noviembre de 2026
- **Cuentas de usuario**: registro, perfil y biblioteca sincronizada.
- **Partidas clasificatorias (rankeds)**: puntuación, cola para buscar partida, retos con código y resultado confirmado por los dos jugadores.
- **Online**: reconexión automática, pantalla partida con la cámara del rival y salas de voz de Discord.
- **Portada y menú nuevos**: cartas reales en 3D, holograma, nebulosa y música («Enchanted Forest» y «The Watchful Circle»).
- Ajustar mesa más cómodo, círculo adaptable a tu carta y fuentes y botones de fantasía.

## 23 – 25 de noviembre de 2026
- **Reglas de Magic de verdad**: pila, combate completo, protección, multijugador, planeswalkers y cientos de habilidades aplicadas solas (palabras clave, disparadas, activadas, equipos, auras, modos, coste X…).
- **Reconocimiento por imagen** en el círculo de invocación, rápido y con la edición exacta, también con la cámara en ángulo y cartas giradas o pequeñas.
- **Biblioteca**: mazos y colección escaneando las cartas con la cámara.
- Mesa en perspectiva sobre tu mesa real, reserva de maná girando tierras, animaciones de ataque y fichas con imagen oficial.

## 20 de noviembre de 2026
- Base de datos con **todas las cartas de Magic**.
- Rediseño: app horizontal con tema de fantasía y la cámara como interfaz.
- 5 mazos oficiales para jugar contra el golem.
