#pragma once

#include <juce_audio_basics/juce_audio_basics.h>

#include <atomic>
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

    /** Desde el hilo de audio: no reserva memoria ni espera. */
    void push (const float* samples, int count, double sampleRate);

private:
    // De sobra para lo que entra entre una lectura y la siguiente, también a 192 kHz.
    static constexpr int capacity = 1 << 18;

    void forget();

    std::atomic<bool> open { false };
    std::atomic<double> rate { 0.0 };
    juce::AbstractFifo fifo { capacity };
    std::vector<float> queue;
    std::vector<float> window; // lo último que ha entrado, solo del hilo de mensajes
    double windowRate = 0.0;   // la frecuencia de lo que hay en `window`
};
}
