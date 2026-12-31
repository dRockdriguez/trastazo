#pragma once

#include <juce_audio_basics/juce_audio_basics.h>

#include <atomic>
#include <cstdint>
#include <optional>
#include <vector>

namespace trastazo
{
/** La escucha del afinador: el hilo de audio deja la entrada limpia en una cola y el de mensajes la
    mide cuando quiere. */
class Tuner
{
public:
    Tuner();

    // Desde el hilo de mensajes.
    /** Al abrirlo se olvida lo que sonó antes. */
    void setOpen (bool shouldBeOpen);
    bool isOpen() const { return open; }
    /** La frecuencia en Hz de lo último que ha entrado. Sin valor si no suena ninguna nota. */
    std::optional<double> read();

    /** Al arrancar el aparato, sin el callback en marcha: lo que sonó antes ya no vale. */
    void restart (double sampleRate);

    /** Desde el hilo de audio: no reserva memoria ni espera. */
    void push (const float* samples, int count);

private:
    // De sobra para lo que entra entre una lectura y la siguiente, también a 192 kHz.
    static constexpr int capacity = 1 << 18;

    void forget();

    std::atomic<bool> open { false };
    std::atomic<double> rate { 0.0 };
    // Muestras que han entrado en la cola desde el principio, y cuántas de las primeras no valen.
    std::atomic<std::uint64_t> written { 0 };
    std::atomic<std::uint64_t> staleUntil { 0 };
    juce::AbstractFifo fifo { capacity };
    std::vector<float> queue;
    std::vector<float> window; // lo último que ha entrado, solo del hilo de mensajes
    // Solo del hilo de mensajes: las muestras sacadas de la cola y el último corte visto.
    std::uint64_t consumed = 0;
    std::uint64_t seenStale = 0;
};
}
