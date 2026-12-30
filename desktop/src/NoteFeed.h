#pragma once

namespace trastazo
{
/** Lo que hace falta para comprobar las notas. Se llama desde el hilo de audio: no puede reservar
    memoria ni esperar. */
class NoteFeed
{
public:
    virtual ~NoteFeed() = default;

    /** La entrada limpia. `time` es la hora a la que se tocó la primera muestra, en el reloj de lo
        que se oye. */
    virtual void input (double time, double sampleRate, const float* samples, int count) = 0;
    /** La canción va de `from` a `to` desde la hora `time`. */
    virtual void song (double time, double from, double to, double speed) = 0;
};
}
