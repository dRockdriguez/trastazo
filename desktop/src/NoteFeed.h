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
    /** La canción irá de `from` a `to` desde la hora `time`: aún no se ha calculado. */
    virtual void ahead (double, double, double, double) {}
    /** La hora de lo que se oye ahora. Llega en cada bloque, suene o no la canción. */
    virtual void now (double) {}
    /** Pide la canción aunque la guitarra esté apagada: hay batería que comprobar. */
    virtual bool wantsSong() const { return false; }
};
}
