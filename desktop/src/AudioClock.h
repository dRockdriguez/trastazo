#pragma once

#include "SoundProtocol.h"

#include <atomic>
#include <cstdint>
#include <functional>

namespace trastazo
{
/** La hora de cada muestra y la de lo que se oye, en segundos. `open` y `close` se llaman con el
    audio parado; `beginBlock`, desde el hilo de audio; `state`, desde el de mensajes. */
class AudioClock
{
public:
    /** `systemSeconds` se llama desde los dos hilos. */
    explicit AudioClock (std::function<double()> systemSeconds);

    void open (double newSampleRate, int blockSize, int outputLatencySamples);
    void close();

    /** Se llama una vez por bloque, al pedirlo. Devuelve la hora de su primera muestra. */
    double beginBlock (int numSamples);

    AudioClockState state() const;

    /** La hora de lo que se oye en el instante `systemTime`. Se puede llamar desde cualquier hilo. */
    double heardAt (double systemTime) const { return systemTime + offset.load(); }

private:
    double heardNow() const;

    const std::function<double()> systemSeconds;

    /** Lo que se oye menos la hora del sistema. Es lo único que el hilo de audio pasa al de
        mensajes: al ser un solo valor, no se pueden mezclar datos de dos bloques. */
    std::atomic<double> offset { 0.0 };
    static_assert (std::atomic<double>::is_always_lock_free);

    /** 0 sin aparato; con una salida abierta, siempre mayor. */
    std::atomic<double> lead { 0.0 };
    /** La última hora dada, para no ir nunca hacia atrás. */
    mutable std::atomic<double> lastHeard;

    // Los escribe `open`; después son del hilo de audio.
    double sampleRate = 0.0; // a 0, no hay aparato
    double outputLatency = 0.0;
    double firstSampleTime = 0.0;
    std::int64_t samplesSoFar = 0;
};
}
