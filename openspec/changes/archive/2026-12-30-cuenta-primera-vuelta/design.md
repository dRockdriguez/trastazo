## Decisiones

- `loop` pasa a ser `{ from, to }` en la orden `setTransport`: la cuenta va solo en `countIn`, que vale para la primera vuelta. Se quita el campo en lugar de mandarlo a cero, para que no quede un camino sin uso en el motor. La interfaz y el motor van en el mismo paquete, así que no hay versiones mezcladas.
- Desactivar la cuenta a mitad de una cuenta sigue sin cortarla.
- Saltar o marcar un trozo durante la cuenta la empieza de nuevo en el punto nuevo, como hasta ahora.
