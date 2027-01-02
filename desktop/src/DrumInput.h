#pragma once

#include "DrumPieces.h"

#include <juce_core/juce_core.h>

#include <array>
#include <atomic>
#include <functional>
#include <map>
#include <optional>

namespace trastazo
{
/** Lo que llega de la batería: traduce cada número MIDI a su pad y lo reparte. `hit` se llama
    desde el hilo de MIDI, y no reserva memoria ni espera; lo demás, desde el de mensajes. */
class DrumInput
{
public:
    /** Todo se llama desde el hilo de MIDI. */
    struct Outputs
    {
        /** La hora de lo que se oye ahora. */
        std::function<double()> heardNow;
        std::function<void (int key, int velocity)> sound;
        std::function<void (double time, Piece piece)> score;
    };

    explicit DrumInput (Outputs outputsToUse);

    /** La pieza de ese número antes de cambiar nada. */
    static std::optional<Pad> initialPad (int note);

    void hit (int note, int velocity);
    /** La asignación inicial con estos cambios encima. */
    void assign (const std::map<int, Pad>& changed);
    std::optional<Pad> padFor (int note) const;
    /** El número de los golpes que han llegado, uno cada vez, para el panel y para asignar. */
    std::optional<int> takeNote();
    /** La fuerza del golpe más fuerte desde la última vez, de 0 a 127, con pieza o sin ella. */
    int takeStrongestHit() { return strongest.exchange (0); }
    /** Los que no han cabido en la cola del panel desde el principio. */
    int droppedHits() const { return dropped; }

private:
    static constexpr int capacity = 128;
    static constexpr int noPad = -1;

    const Outputs outputs;
    std::array<std::atomic<int>, 128> pads;
    juce::AbstractFifo queue { capacity };
    std::array<int, capacity> notes {};
    std::atomic<int> dropped { 0 };
    std::atomic<int> strongest { 0 };

    JUCE_DECLARE_NON_COPYABLE (DrumInput)
};
}
