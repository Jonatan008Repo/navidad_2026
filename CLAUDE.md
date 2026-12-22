# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Proyecto

Trivia Navideña: juego de preguntas en español (420 preguntas, 7 categorías de 60) para jugar en una pantalla o en varios dispositivos. Sin build step en modo servidor: las fuentes y `qrcode-generator` se sirven directamente desde `node_modules`. Textos de interfaz, errores y tests están en español.

## Arquitectura

**Un único motor de reglas, dos plataformas.** `game.js` contiene toda la lógica (clase `Room`, reparto de preguntas, historial, retos) y expone `createService()` con un solo punto de entrada `request(body)`, despachado por `body.action` (`create`, `join`, `state`, `start`, `answer`, `reveal`, `next`, `again`, `remove`, `leave`). `game.js` no importa nada de Node directamente: obtiene `bank`, `randomInt` y `secret` de `./platform.js`.

- `platform.js` (raíz) usa `node:crypto` y lee `data/preguntas.json`.
- `portable/platform.js` usa `Math.random`/`crypto.getRandomValues` y recibe las preguntas incrustadas.

Del mismo modo, el cliente (`public/app.js`) solo habla con `./connection.js`:

- `public/connection.js`: `fetch` a `POST /api` y `GET /catalog`.
- `portable/connection.js`: ejecuta `createService()` dentro del navegador y rechaza partidas en línea.

Incluso el modo "una pantalla" pasa por el mismo servicio (en el servidor o en el navegador); no hay lógica de juego duplicada en el cliente.

**Servidor (`server.js`).** `http` nativo, sin Express. Sirve solo las rutas de la lista blanca `files` (un archivo nuevo en `public/` debe añadirse ahí o dará 404). Envía CSP estricta (`script-src 'self'`; los atributos `style` en línea de las plantillas requieren `style-src 'unsafe-inline'`): no añadas scripts en línea ni recursos externos. Limita peticiones (`limits`): por sesión válida (`service.member`) para quien ya está en una sala, porque una familia entera puede compartir IP pública, y por IP para lo anónimo (`create`, `join`, tokens inventados), con un techo por IP holgado para 24 dispositivos; `TRUST_PROXY=1` toma la IP de `CLIENT_IP_HEADER` (en Render, `true-client-ip`) o de la última entrada de `X-Forwarded-For`, nunca la primera, que la inventa el visitante (`clientAddress`). Solo da las IP locales al navegador del propio equipo: nunca con `TRUST_PROXY` ni si llegan cabeceras de proxy (`X-Forwarded-For`, `Forwarded`, `X-Real-IP`), porque tras un proxy local todos los visitantes llegan desde loopback. `/api` exige `Content-Type: application/json` y cuerpos de ≤ 4096 bytes; los `GameError` se convierten en respuestas con su `status`. `buildServer()` se exporta para los tests de la API. Las salas viven en memoria y caducan tras 6 h sin actividad.

**Turnos y dificultad.** En ambos modos se juega por turnos: `start()` sortea el orden y crea `length × participantes` turnos (`deck[i].player`), pero la pregunta de cada turno se elige en `ask()` con `pick()` desde un repertorio (`pool`) del triple de tamaño: primero las no vistas, luego la dificultad más cercana al `level` del jugador (sube con dos aciertos seguidos, baja con un fallo) y otro tema; las recicladas salen de más antigua a más reciente. Los puntos dependen de `dificultad` (`points` en `game.js`; `pointsFor` en `public/progress.js` y el mapa de `reveal.js` deben coincidir, hay test). Precisión, rachas y fallos (`misses`, solo visibles en `finished`) se calculan en el servidor. En cada `round` solo responde ese participante (en línea, desde su propio dispositivo; en una pantalla, el anfitrión registra su respuesta); responder o agotar el tiempo pasa directamente a `reveal`. `advance()` salta los turnos de quien salió de la sala. Con `autoNext`, `reveal()` fija un `deadline` y `tick()` avanza solo. La vista expone `turn` (id del participante), `turnRound` (su pregunta n.º, de 1 a `length`) y `last`. `round` es el índice global del mazo, no el progreso de cada jugador.

**Sincronización.** No hay WebSockets: el cliente sondea con `action:'state'` (~1 s, más lento al reconectar) y envía su `revision`; si no cambió, el servidor responde `{unchanged:true}` solo con el reloj. Cada acción del anfitrión/jugador debe enviar `game` y `round` actuales; si no coinciden con la sala se rechaza ("La partida ha cambiado"). `Room.revision` se incrementa en cada cambio. Los relojes usan la `deadline` del servidor y `serverTime` para compensar el desfase.

**Privacidad de la vista.** `Room.view(token)` es la única salida hacia el navegador: nunca incluye el mazo, los tokens de otros ni `correct` antes de la fase `reveal`, y solo muestra la respuesta propia durante la pregunta. Cualquier campo nuevo debe respetarlo.

**Historial de preguntas.** El navegador guarda en `localStorage` los `id` vistos; al crear/unirse se envían y `mergeHistory` los combina. `deal()` agota primero las no vistas de las categorías elegidas y luego recicla las más antiguas. Por eso los `id` de `data/preguntas.json` deben ser enteros únicos y estables (no renumerar al corregir una pregunta).

**Build portátil (`portable/build.js`).** Genera un HTML autónomo sustituyendo literalmente cadenas de import como `'./game.js'` por `data:` URIs en base64, e incrustando CSS, fuentes e imágenes reemplazando sus rutas (`/style.css`, `/jersey.woff2`, `/art/noche.png`, etc.). Consecuencias:
- Los imports entre módulos deben escribirse exactamente como `'./nombre.js'` con comillas simples; si el build no encuentra la cadena, falla con "Falta el módulo".
- Un módulo nuevo del cliente o un recurso nuevo debe registrarse tanto en `files` de `server.js` como en `portable/build.js`.

`public/reveal.js` (`revealFeedback`) es lógica pura de presentación y se prueba en `test/reveal.test.js`.

## Editar preguntas y retos

Preguntas en `data/preguntas.json` (objetos `{id, pregunta, opciones[4], correcta: 0-3}` por categoría); retos en el array `dares` de `game.js`. Los emojis que pueden elegir los participantes están en `emojis` de `game.js`: el servidor rechaza cualquier otro y el cliente recibe la lista por `/catalog` (o `loadCatalog` en la versión portátil). `test/game.test.js` valida el banco (cuatro opciones distintas, solución válida, preguntas únicas), así que ejecuta `npm test` tras editar y reinicia el servidor.
