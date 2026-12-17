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

Abre en el navegador la dirección que muestra la terminal. El puerto predeterminado es 3000 y se puede cambiar con la variable `PORT`. Mantén el servidor encendido durante la partida. Para desarrollo con reinicio al editar el servidor, usa `npm run dev`. Ejecuta `npm test` para comprobar el banco de preguntas, las reglas y la API.

## Noche de juego

1. Selecciona **Crear partida**. Elige jugadores o equipos, 5, 10 o 15 preguntas, categorías y si quieres retos al fallar. Las preguntas y las opciones se barajan. Puedes empezar desde una categoría en la portada.
2. En **Una pantalla** registra de 1 a 12 nombres. Todos deciden su letra antes de decirla y el anfitrión registra cada respuesta en el turno indicado. Con un solo jugador puedes practicar.
3. En **Varios dispositivos** se admiten hasta 24 jugadores o equipos, con un dispositivo por participante. Activa **Yo también juego** para que el anfitrión participe. Los demás escanean el QR o abren la misma web y eligen **Unirse a partida** con el código de cinco cifras. Espera a que todos aparezcan en la lista antes de empezar.
4. Cada acierto vale 100 puntos. La solución aparece cuando todos respondieron. En línea, el anfitrión también puede cerrar la pregunta antes de tiempo. Las respuestas pendientes quedan sin puntos. Si hay retos, se asigna uno al azar a quien haya fallado, sin penalización si lo omite. El trofeo permite consultar el marcador.
5. El anfitrión avanza hasta el resultado final. Los empates se comparten. En línea, vuelve a la sala para jugar la revancha con el mismo código.

## Navidad en México e historial

Las seis categorías iniciales son Canciones, Películas, Biblia, Historia, Tradiciones y Sabores. Incluyen referencias populares en México, desde los cantos de las posadas y el cine mexicano hasta las esferas de Tlalpujahua y el ponche de tejocote. Para sumar preguntas sobre otros países, activa **Navidad en el mundo** al crear la partida o elige **Mundo** en la portada.

Cada categoría contiene 60 preguntas. Si empiezas con el historial vacío, hay material para cuatro partidas de 15 por categoría, 24 partidas con los seis temas iniciales o 28 con los siete. Primero salen las preguntas que nadie del grupo ha visto. Al agotarse las preguntas elegidas se recuperan las más antiguas. Dentro de la misma partida nunca se repite una pregunta.

El navegador recuerda los identificadores de las preguntas mostradas. Al crear una sala y al unirse, los dispositivos aportan su historial a la partida. Para conservarlo entre sesiones usa el mismo navegador y dirección, o el mismo archivo HTML. Si borras los datos, usas otra dirección o cambias de navegador, el historial puede empezar de cero. Si el navegador bloquea el almacenamiento local, el historial dura mientras la página siga abierta.

## Reloj y pantalla de TV

- **Tiempo de respuesta**. Elige 15, 30 o 60 segundos, o **Sin límite**. El valor inicial es 30. En **Ajustes** puedes cambiar el tiempo de las nuevas partidas, incluido **Jugar a solas**. El reloj sigue corriendo si abres el marcador.
- **Una pantalla**. El reloj se reinicia por turno. Al agotarse, se pasa al siguiente participante y quien dejó pasar su turno recibe cero puntos. Tras el último turno se muestra la solución.
- **Varios dispositivos**. Todos comparten la hora de cierre del servidor. Al vencer el tiempo, solo cuentan las respuestas recibidas y se muestra el resultado. La siguiente pregunta empieza cuando el anfitrión avanza.
- **Smart TV**. Activa la duplicación de pantalla desde el celular hacia una TV compatible. Gira el teléfono en horizontal y toca **TV** para solicitar pantalla completa. La conexión a la televisión depende del sistema del celular y la pantalla completa depende del navegador. La vista horizontal se adapta aunque el navegador no admita pantalla completa.
- **Marcador**. El panel lateral muestra los puntos mientras se responde. Toca el trofeo para consultar nombres largos y el desglose de las respuestas después de cada pregunta. Al proyectar una sala en línea conviene dejar desactivado **Yo también juego** en el dispositivo de la TV para mantener privadas las respuestas individuales.

## Conexión

- **En casa** conecta el ordenador del anfitrión y los móviles a la misma red Wi-Fi. Si aparecen varias direcciones en la sala, elige la IP local del ordenador que corresponde a esa red. También puedes abrir directamente esa dirección de red en el navegador del anfitrión. Si hay problemas, comprueba el permiso de entrada al puerto en la red privada y que el router permita comunicarse entre dispositivos. Una red de invitados puede aislarlos.
- **A distancia** se necesita una URL de un servidor Node.js accesible para todos, con HTTPS y una sola instancia. Abre esa URL antes de crear la partida. Un alojamiento de archivos estáticos no ejecuta el servidor. El código identifica la sala dentro de la misma instalación. No da acceso por sí solo a una red privada.
- Las salas funcionan en memoria. Se eliminan al salir el anfitrión, reiniciar el servidor o estar seis horas sin actividad. Para reconectar, recarga la misma pestaña. La sesión se guarda en esa pestaña y los diez mejores resultados se conservan en el navegador. Usa apodos y comparte la sala solo con invitados.

## Editar las preguntas

Modifica `data/preguntas.json`. Cada categoría contiene una lista de objetos como este

```json
{
  "id": 421,
  "pregunta": "¿En qué mes se celebra la Nochebuena?",
  "opciones": ["Noviembre", "Diciembre", "Enero", "Julio"],
  "correcta": 1
}
```

Usa un número entero único para cada `id`. Mantenlo al corregir la pregunta para conservar el historial. El índice de la respuesta correcta va de 0 a 3. Conserva cuatro opciones diferentes. Después de editar, ejecuta `npm test` y reinicia el servidor antes de crear nuevas partidas. Los retos se pueden editar en `game.js`.

## Recursos

Las fuentes Jersey 10 y Nunito se sirven localmente con Fontsource (OFL-1.1). Los códigos QR se generan en el navegador con qrcode-generator de Kazuhiko Arase (MIT). Los paisajes se crearon para este juego con generación de imágenes. El título, los iconos y los efectos de sonido se dibujan o sintetizan localmente.
