# Trivia Navideña

Juego de preguntas en español para una reunión de Navidad. Incluye 420 preguntas en siete categorías y 15 retos opcionales. No necesita cuentas, una base de datos ni servicios de terceros durante la partida.

## Versión sin conexión

Si tienes el archivo HTML de Trivia Navideña, descárgalo y ábrelo en un navegador moderno con JavaScript. Incluye las imágenes, las fuentes y las preguntas. Permite jugar a solas o por turnos en una pantalla. No recargues la página durante la partida. Para regenerar este archivo después de editar las preguntas, ejecuta `npm ci` y luego `npm run portable`.

## Arranque para varios dispositivos

Instala Node.js 20 o posterior con npm. Desde la carpeta del proyecto, ejecuta en una terminal

```sh
npm ci
npm start
```

Abre en el navegador la dirección que muestra la terminal. El puerto predeterminado es 3026 y se puede cambiar con la variable `PORT`. Mantén el servidor encendido durante la partida. Para desarrollo con reinicio al editar el servidor, usa `npm run dev`. Ejecuta `npm test` para comprobar el banco de preguntas, las reglas y la API.

## Noche de juego

1. Selecciona **Crear partida**. Elige jugadores o equipos, 5, 10 o 15 preguntas por participante, categorías si quieres retos al fallar y si el juego pasa solo al siguiente turno tras 8 segundos. La pantalla muestra el total de preguntas y la duración aproximada, y avisa si la partida será larga. Las preguntas y las opciones se barajan. Puedes empezar desde una categoría en la portada.
2. Se juega **por turnos**: cada jugador o equipo recibe su propia pregunta y solo él responde. El orden de los turnos se sortea al empezar y luego se repite hasta que todos completan sus preguntas. Debajo de la pregunta se indica quién va después. Con 3 equipos y 10 preguntas se juegan 30 en total, así que las categorías elegidas deben tener preguntas suficientes para todos.
3. En **Una pantalla** registra de 1 a 12 nombres y elige un emoji navideño para cada uno. El emoji aparece en grande cada vez que ese jugador o equipo responde, y también en el marcador. El anfitrión lee la pregunta de quien tiene el turno y registra su respuesta. Con un solo jugador puedes practicar.
4. En **Varios dispositivos** se admiten hasta 24 jugadores o equipos, con un dispositivo por participante. Todos ven la pregunta, pero solo puede responder quien tiene el turno. Activa **Yo también juego** para que el anfitrión participe. Los demás escanean el QR o abren la misma web y eligen **Unirse a partida** con el código de cinco cifras, su nombre y su emoji. Espera a que todos aparezcan en la lista antes de empezar. Si alguien sale durante la partida, se saltan sus turnos.
5. Las preguntas son fáciles (100 puntos), medias (150) o difíciles (200). Cada participante empieza con fáciles: dos aciertos seguidos suben su nivel y un fallo lo baja. Una racha de dos o más aciertos se muestra con 🔥. La solución aparece en cuanto responde quien tiene el turno. En línea, el anfitrión también puede cerrar la pregunta antes de tiempo, y entonces vale cero puntos. Si hay retos, quien falla recibe uno, sin penalización si lo omite. El trofeo permite consultar el marcador.
6. El anfitrión avanza hasta el resultado final, que muestra los puntos, el porcentaje de aciertos y la mejor racha de cada uno, más un repaso de las preguntas falladas con su respuesta correcta. Los empates se comparten. En línea, vuelve a la sala para jugar la revancha con el mismo código.

## Navidad en México e historial

Las seis categorías iniciales son Canciones, Películas, Biblia, Historia, Tradiciones y Sabores. Incluyen referencias populares en México, desde los cantos de las posadas y el cine mexicano hasta las esferas de Tlalpujahua y el ponche de tejocote. Para sumar preguntas sobre otros países, activa **Navidad en el mundo** al crear la partida o elige **Mundo** en la portada.

Cada categoría contiene 60 preguntas. Como cada participante recibe las suyas, una partida usa el número de preguntas multiplicado por el de participantes. Por ejemplo, con 4 equipos y 15 preguntas una sola categoría alcanza justo para una partida, y los seis temas iniciales para seis. Primero salen las preguntas que nadie del grupo ha visto y, entre ellas, la del nivel que toca a cada jugador. Al agotarse las preguntas elegidas se recuperan las más antiguas. Dentro de la misma partida nunca se repite una pregunta.

El navegador recuerda los identificadores de las preguntas mostradas. Al crear una sala y al unirse, los dispositivos aportan su historial a la partida. Para conservarlo entre sesiones usa el mismo navegador y dirección, o el mismo archivo HTML. Si borras los datos, usas otra dirección o cambias de navegador, el historial puede empezar de cero. Si el navegador bloquea el almacenamiento local, el historial dura mientras la página siga abierta.

## Reloj y pantalla de TV

- **Tiempo de respuesta**. Elige 15, 30 o 60 segundos, o **Sin límite**. El valor inicial es 30. En **Ajustes** puedes cambiar el tiempo de las nuevas partidas, incluido **Jugar a solas**. El reloj sigue corriendo si abres el marcador.
- **Por turno**. Cada turno tiene su propio reloj, con una barra que se vacía y cambia de color en los últimos segundos. En el dispositivo que responde suena un tictac en los últimos cinco segundos, y los lectores de pantalla anuncian cuándo quedan 10 y 5 segundos. Al agotarse, quien tenía el turno recibe cero puntos y se muestra la solución. El siguiente turno empieza cuando el anfitrión avanza, o solo, si activaste el avance automático.
- **Varios dispositivos**. Todos ven la misma cuenta atrás porque comparten la hora de cierre del servidor.
- **Smart TV**. Activa la duplicación de pantalla desde el celular hacia una TV compatible. Gira el teléfono en horizontal y toca **TV** para solicitar pantalla completa. La conexión a la televisión depende del sistema del celular y la pantalla completa depende del navegador. La vista horizontal se adapta aunque el navegador no admita pantalla completa.
- **Teclado y accesibilidad**. Responde con las teclas A–D o 1–4. Al cambiar de pregunta, el foco pasa a la primera opción, y cada opción anuncia si es la correcta o la elegida. En **Ajustes** puedes desactivar el sonido y la vibración, las animaciones, y el guardado del progreso.
- **Marcador**. El panel lateral muestra los puntos mientras se responde. La flecha señala a quien tiene el turno. Toca el trofeo para consultar nombres largos y el resultado del turno después de cada pregunta.

## Conexión

- **En casa** conecta el ordenador del anfitrión y los móviles a la misma red Wi-Fi. Si aparecen varias direcciones en la sala, elige la IP local del ordenador que corresponde a esa red. También puedes abrir directamente esa dirección de red en el navegador del anfitrión. Si hay problemas, comprueba el permiso de entrada al puerto en la red privada y que el router permita comunicarse entre dispositivos. Una red de invitados puede aislarlos.
- **A distancia** se necesita una URL de un servidor Node.js accesible para todos, con HTTPS y una sola instancia. Abre esa URL antes de crear la partida. Un alojamiento de archivos estáticos no ejecuta el servidor. El código identifica la sala dentro de la misma instalación. No da acceso por sí solo a una red privada.
- Las salas funcionan en memoria. Se eliminan al salir el anfitrión, al reiniciar el servidor, tras seis horas sin actividad o tras 30 minutos si nadie consulta una sala en espera. Si se corta la conexión, un aviso fijo lo indica y las respuestas esperan hasta que vuelve. Para reconectar también puedes recargar la misma pestaña.
- **Límites contra abuso**. Cada dirección puede crear 10 salas cada 10 minutos, probar 10 códigos incorrectos por minuto y hacer 40 peticiones cada 10 segundos sin estar en una sala. Cada jugador dentro de una sala tiene su propia cuota, así que hasta 24 dispositivos pueden jugar desde la misma red de casa. Detrás de un proxy inverso (HTTPS), arranca con `TRUST_PROXY=1` para que los límites distingan a cada jugador. Sin esa variable, todos compartirían la dirección del proxy. Se usa la última entrada de `X-Forwarded-For`, la que añade el proxy, porque las anteriores las puede inventar el visitante. Si el proxy fija una cabecera propia con la IP del visitante, indícala en `CLIENT_IP_HEADER`. **En Render**, que funciona detrás de Cloudflare, usa `TRUST_PROXY=1` y `CLIENT_IP_HEADER=true-client-ip`. La sesión se guarda en esa pestaña y los diez mejores resultados, con su precisión y mejor racha, se conservan en el navegador. **Récords** también muestra tus aciertos por categoría, que puedes borrar desde ahí. Usa apodos y comparte la sala solo con invitados.

## Editar las preguntas

Modifica `data/preguntas.json`. Cada categoría contiene una lista de objetos como este

```json
{
  "id": 421,
  "pregunta": "¿En qué mes se celebra la Nochebuena?",
  "opciones": ["Noviembre", "Diciembre", "Enero", "Julio"],
  "correcta": 1,
  "dificultad": 1
}
```

Usa un número entero único para cada `id`. Mantenlo al corregir la pregunta para conservar el historial. El índice de la respuesta correcta va de 0 a 3. Conserva cuatro opciones diferentes. La `dificultad` es 1 (fácil), 2 (media) o 3 (difícil): decide el nivel en que aparece y los puntos que vale. Después de editar, ejecuta `npm test` y reinicia el servidor antes de crear nuevas partidas. Los retos se pueden editar en `game.js`.

## Recursos

Las fuentes Jersey 10 y Nunito se sirven localmente con Fontsource (OFL-1.1). Los códigos QR se generan en el navegador con qrcode-generator de Kazuhiko Arase (MIT). Los paisajes se crearon para este juego con generación de imágenes. El título, los iconos y los efectos de sonido se dibujan o sintetizan localmente.
