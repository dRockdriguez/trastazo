# grabacion-video Specification Delta

## Purpose

Permite al usuario grabarse en vídeo mientras toca, con la autopista, su cámara y el sonido de la app, y verlo antes de guardarlo o descartarlo.

## ADDED Requirements

### Requirement: Botón para grabar
En la app de escritorio, el juego SHALL tener un botón «Grabar vídeo», apagado cada vez que se abre la app. Con él apagado no SHALL grabarse nada ni encenderse la cámara. SHALL apagarse, con la cámara, al volver a la preparación. No se puede apagar mientras se graba.

#### Scenario: Botón apagado
- **WHEN** el usuario abre la app, entra en el juego, reproduce 10 segundos y pausa sin tocar el botón
- **THEN** no se ha pedido la cámara, no se ha creado ningún archivo de vídeo y no se abre ningún vídeo

#### Scenario: Apagarlo
- **GIVEN** el botón encendido y la canción en pausa
- **WHEN** el usuario lo apaga
- **THEN** la cámara se apaga, el recuadro desaparece y la siguiente reproducción no se graba

#### Scenario: Volver a la preparación
- **GIVEN** el botón encendido y sin grabar
- **WHEN** el usuario vuelve a la preparación y entra otra vez en el juego
- **THEN** la cámara se ha apagado y el botón está apagado

#### Scenario: En el navegador
- **WHEN** se abre la página en el navegador, sin la app
- **THEN** en el juego no existe el botón «Grabar vídeo»

### Requirement: Elegir la cámara
Al encender el botón, la app SHALL pedir la cámara, sin su micrófono, y dejar elegir entre las conectadas. El botón SHALL quedar encendido solo cuando la grabación esté lista para empezar. Durante la grabación no se puede cambiar de cámara.

#### Scenario: Dos cámaras
- **GIVEN** dos cámaras conectadas
- **WHEN** el usuario enciende el botón y elige la segunda
- **THEN** el recuadro muestra la segunda y la primera queda apagada

#### Scenario: Sin micrófono
- **WHEN** la app pide la cámara
- **THEN** no pide el micrófono de la cámara

#### Scenario: Sin cámara
- **GIVEN** un ordenador sin ninguna cámara, o con ella ocupada por otro programa
- **WHEN** el usuario enciende el botón
- **THEN** la app dice qué pasa, el botón queda apagado y se puede reproducir la canción

### Requirement: Recuadro de la cámara
Con el botón encendido, el usuario SHALL verse en un recuadro sobre la autopista, que puede arrastrar a cualquier punto de ella sin que se salga, también con el teclado. En el vídeo SHALL salir en el mismo sitio, con un ancho del 24 % de la imagen.

#### Scenario: Moverlo a cualquier punto
- **GIVEN** el recuadro abajo a la derecha
- **WHEN** el usuario lo arrastra y lo suelta en el centro de la autopista
- **THEN** se queda ahí

#### Scenario: Arrastrarlo fuera
- **WHEN** el usuario lo arrastra más allá del borde de la autopista
- **THEN** se queda entero junto a ese borde

#### Scenario: Cambiarlo mientras graba
- **WHEN** el usuario lo lleva a otro sitio en el segundo 5 de la grabación
- **THEN** en el vídeo sale en el primer sitio hasta el segundo 5 y en el otro desde entonces

### Requirement: Cuándo empieza y termina
Con el botón encendido, la grabación SHALL empezar al pulsar «Reproducir», con la cuenta atrás incluida, y terminar al pausar, al acabar la canción o al volver a la preparación. Saltar, volver al principio, cambiar la velocidad o repetir un trozo no SHALL cortarla.

#### Scenario: Con cuenta atrás
- **GIVEN** el botón encendido y una canción en 4/4 a 120 pulsos por minuto, con la cuenta atrás activada
- **WHEN** el usuario reproduce y pausa cuando la canción va por el segundo 3,000
- **THEN** el vídeo dura 5 segundos, con una diferencia máxima de 0,2

#### Scenario: Repetir un trozo
- **GIVEN** un trozo de 4 segundos, sin cuenta atrás
- **WHEN** el usuario reproduce y pausa después de tres vueltas
- **THEN** hay un solo vídeo, de 12 segundos, con una diferencia máxima de 0,2

#### Scenario: Final de la canción
- **WHEN** la canción acaba mientras se graba
- **THEN** la grabación termina y se abre el vídeo, sin pulsar nada

#### Scenario: Volver a la preparación mientras graba
- **WHEN** el usuario vuelve a la preparación durante la grabación
- **THEN** la grabación termina, la cámara se apaga y se abre el vídeo

#### Scenario: Encenderlo con la canción en marcha
- **WHEN** el usuario enciende el botón con la canción en marcha
- **THEN** no se graba hasta que pausa y vuelve a pulsar «Reproducir»

### Requirement: Aviso de que se está grabando
Mientras graba, la app SHALL mostrar un aviso con el tiempo grabado, en minutos y segundos. El aviso no SHALL salir en el vídeo.

#### Scenario: Tiempo grabado
- **WHEN** pasan 65 segundos desde que empieza la grabación
- **THEN** el aviso dice 1:05
- **AND** al terminar desaparece

### Requirement: Qué se ve en el vídeo
El vídeo SHALL ser un MP4 con la autopista y el recuadro de la cámara. No SHALL recoger los controles, otras ventanas ni los avisos del sistema.

#### Scenario: Formato
- **WHEN** se graba con la autopista más ancha que alta
- **THEN** el vídeo es un MP4 con imagen H.264 de 1920 de ancho y sonido AAC
- **AND** cada imagen muestra las notas de la autopista y la cámara

#### Scenario: Cambiar el tamaño de la ventana
- **WHEN** el usuario cambia el tamaño de la ventana mientras graba
- **THEN** el vídeo conserva su tamaño y muestra la autopista entera, sin deformarla

#### Scenario: Otra ventana encima
- **WHEN** David graba con otra ventana encima de la app y le llega un aviso del sistema
- **THEN** ninguno de los dos aparece en el vídeo

### Requirement: El mismo sonido que se oye
El vídeo SHALL llevar todo lo que sale por la app: pistas activadas, metrónomo, cuenta atrás e instrumento del usuario, con sus volúmenes y el principal en cada momento. Lo silenciado no SHALL aparecer, ni el micrófono de la cámara o el sonido de otros programas.

#### Scenario: Igual que la salida
- **GIVEN** la canción, el metrónomo y la guitarra sonando, con volúmenes distintos
- **WHEN** se graban 10 segundos, y en el 5 se silencia una pista y se baja el principal al 50 %
- **THEN** las muestras que se llevan al vídeo son idénticas a las que salen por los altavoces, sin perder ninguna

#### Scenario: Pista silenciada
- **GIVEN** una sola pista activada, y la guitarra y el metrónomo apagados
- **WHEN** se silencia esa pista
- **THEN** pasados 20 milisegundos, el sonido que se lleva al vídeo es silencio

#### Scenario: Ventana minimizada
- **WHEN** el usuario minimiza la ventana 10 segundos mientras graba
- **THEN** en el vídeo no falta nada del sonido de esos 10 segundos

#### Scenario: Sin salida de audio
- **GIVEN** ninguna salida en uso, o una que se desenchufa mientras se graba
- **WHEN** termina la grabación
- **THEN** el vídeo dura lo mismo y tiene silencio donde la app no sonaba

### Requirement: Imagen y sonido a la vez
En el vídeo, las notas y el sonido SHALL ir a la vez, con una diferencia máxima de 25 milisegundos, y la cámara y el sonido, de 50 si el sistema dice cuándo se tomó cada imagen. SHALL cumplirse igual a los 5 minutos que al principio.

#### Scenario: Cinco minutos
- **GIVEN** un reloj de audio que se adelanta 30 milisegundos al de la página en 5 minutos
- **WHEN** se graban 300 segundos con un destello en la autopista y un clic en el mismo instante, cada 10 segundos
- **THEN** en el vídeo, el destello y el clic se separan como mucho 25 milisegundos, tanto en el primero como en el último

#### Scenario: Cámara con retraso
- **GIVEN** una cámara de 30 imágenes por segundo que entrega cada imagen 100 milisegundos después de tomarla
- **WHEN** se graba una palmada
- **THEN** en el vídeo, la imagen de la palmada y su sonido se separan como mucho 50 milisegundos

### Requirement: Vídeo fluido
La autopista SHALL grabarse a 60 imágenes por segundo como mucho y a 55 o más de media, si en la pantalla va a 59 o más.

#### Scenario: Pantallas más rápidas
- **WHEN** se graban 10 segundos en una pantalla de 60, 120 o 144 imágenes por segundo
- **THEN** el vídeo tiene entre 550 y 601 imágenes

### Requirement: Ver el vídeo al terminar
Al terminar la grabación, la app SHALL abrir el vídeo para verlo, con los botones «Guardar» y «Descartar». Hasta decidir no SHALL poder empezarse otra grabación.

#### Scenario: Pausar
- **WHEN** el usuario pausa durante la grabación
- **THEN** se abre el vídeo, que se puede reproducir, parar y adelantar hasta cualquier punto
- **AND** la app muestra «Guardar» y «Descartar»

#### Scenario: Grabar otra vez
- **GIVEN** un vídeo ya guardado o descartado, con el botón encendido
- **WHEN** el usuario pulsa «Reproducir»
- **THEN** empieza una grabación nueva

### Requirement: Guardar
«Guardar» SHALL dejar elegir nombre y carpeta, y llevar allí el vídeo. Si se cancela o no se puede guardar, el vídeo SHALL seguir abierto.

#### Scenario: Elegir nombre y carpeta
- **WHEN** el usuario pulsa «Guardar» y elige `solo.mp4` en su carpeta de vídeos
- **THEN** el vídeo queda ahí, se cierra la vista y no queda otra copia

#### Scenario: Cancelar
- **WHEN** el usuario pulsa «Guardar» y cancela la elección
- **THEN** sigue viendo el vídeo, con «Guardar» y «Descartar»

#### Scenario: No se puede guardar
- **WHEN** elige una carpeta en la que no se puede escribir o sin espacio
- **THEN** la app lo dice, el vídeo sigue abierto y puede elegir otra

### Requirement: Descartar
«Descartar» SHALL eliminar el vídeo del ordenador, sin dejar ningún archivo suyo.

#### Scenario: Descartar un vídeo
- **WHEN** el usuario pulsa «Descartar»
- **THEN** se cierra la vista y no queda ningún archivo de ese vídeo, ni en la carpeta temporal ni en la papelera

### Requirement: Cerrar la app con un vídeo sin guardar
Si se cierra la app mientras graba o con un vídeo por decidir, SHALL preguntar antes si se guarda, se descarta o se sigue en la app. Si la app se cierra sola, ese vídeo SHALL borrarse al volver a abrirla.

#### Scenario: Seguir en la app
- **GIVEN** un vídeo por decidir
- **WHEN** el usuario cierra la app y elige «Cancelar»
- **THEN** la app sigue abierta, con el vídeo a la vista

#### Scenario: Guardar al cerrar
- **GIVEN** una grabación en marcha
- **WHEN** el usuario cierra la app y elige «Guardar»
- **THEN** la grabación termina, elige nombre y carpeta, y la app se cierra con el vídeo guardado
- **AND** si cancela la elección, la app sigue abierta con el vídeo a la vista

#### Scenario: Descartar al cerrar
- **WHEN** el usuario cierra la app con un vídeo por decidir y elige «Descartar»
- **THEN** la app se cierra y no queda ningún archivo del vídeo

#### Scenario: Nada pendiente
- **WHEN** el usuario cierra la app sin grabar y sin vídeo por decidir
- **THEN** se cierra sin preguntar

#### Scenario: La app se cierra sola
- **GIVEN** un vídeo a medias de una vez en que la app se cerró sola
- **WHEN** el usuario vuelve a abrirla
- **THEN** ese archivo ya no está

### Requirement: Permiso de la cámara
Sin permiso para usar la cámara, la app SHALL explicar dónde se activa en ese sistema, y el usuario SHALL poder seguir tocando.

#### Scenario: Denegado en Mac
- **WHEN** el usuario enciende el botón en un Mac con el permiso denegado
- **THEN** la app indica Ajustes del Sistema, Privacidad y seguridad, Cámara, y el botón queda apagado
- **AND** puede reproducir la canción y oír su guitarra

#### Scenario: Denegado en Windows
- **WHEN** el usuario enciende el botón en Windows con el permiso denegado
- **THEN** la app indica Configuración, Privacidad y seguridad (en Windows 10, Privacidad), Cámara, también para las aplicaciones de escritorio, y el botón queda apagado

### Requirement: Cámara desconectada o disco lleno
Si durante la grabación se desconecta la cámara o se llena el disco, la app SHALL avisar, terminar la grabación y conservar lo grabado hasta ahí. La canción SHALL seguir, y el vídeo SHALL abrirse cuando se pare.

#### Scenario: Se desconecta la cámara
- **WHEN** la cámara se desconecta en el segundo 20 de la grabación
- **THEN** la app avisa, el botón queda apagado y la canción sigue sin cortes
- **AND** al pausar se abre un vídeo de 20 segundos, con una diferencia máxima de 0,5

#### Scenario: Se llena el disco
- **WHEN** el disco se llena en el segundo 20 de la grabación
- **THEN** la app avisa, el botón queda apagado y la canción sigue sin cortes
- **AND** al pausar se abre un vídeo que se reproduce entero, al que le faltan como mucho los 2 últimos segundos

#### Scenario: Se desconecta sin grabar
- **GIVEN** el botón encendido y la canción en pausa
- **WHEN** la cámara se desconecta
- **THEN** la app avisa y el botón queda apagado

### Requirement: Sistema que no puede grabar
Si el sistema no puede crear el vídeo, el botón no SHALL poder usarse y la app SHALL decir por qué. Lo demás SHALL funcionar igual.

#### Scenario: macOS antiguo
- **WHEN** el usuario entra en el juego en un macOS anterior al 13.3
- **THEN** «Grabar vídeo» está desactivado y se lee que hace falta macOS 13.3 o posterior

### Requirement: Grabar sin frenar la app
Al grabar 5 minutos mientras se toca con el plugin, SHALL haber 0 cortes de audio y la autopista SHALL ir a 59 imágenes por segundo o más, de media, en Mac y en Windows.

#### Scenario: Cinco minutos con ToneGrid
- **GIVEN** ToneGrid, la guitarra y «Grabar vídeo» encendidos
- **WHEN** David graba 300 segundos de canción mientras toca, en su Mac y en un PC con Windows
- **THEN** «Copiar medidas» da en los dos 59 imágenes por segundo o más y 0 cortes

#### Scenario: El hilo de audio
- **WHEN** el motor se lleva el sonido mientras se graba, también si nadie lo recoge y la cola se llena
- **THEN** el hilo de audio no reserva memoria ni espera, y lo que sale por los altavoces no cambia
