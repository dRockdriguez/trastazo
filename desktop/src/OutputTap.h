#pragma once

#include "VideoProtocol.h"

#include <juce_core/juce_core.h>

#include <atomic>
#include <vector>

namespace trastazo
{
/** Copia de lo que sale por los altavoces, para el vídeo. `push` se llama desde el hilo de audio:
    no espera ni pide memoria, y si no cabe un bloque, lo pierde y lo cuenta. Lo demás, desde el
    de mensajes. */
class OutputTap
{
public:
    /** Con el audio parado. Lo que quedaba por recoger se conserva. */
    void prepare (double newSampleRate);

    void setOn (bool shouldBeOn) { on = shouldBeOn; }

    /** `seconds` es la hora en la que se oye la primera muestra. */
    void push (const float* left, const float* right, int numSamples, double seconds);

    /** Lo copiado desde la última vez, en orden. */
    std::vector<VideoSound> take();

    int lostBlocks() const { return lostBlockCount; }
    void resetLostBlocks() { lostBlockCount = 0; }

private:
    struct Block { double seconds; int numSamples; };

    std::atomic<bool> on { false };
    std::atomic<int> lostBlockCount { 0 };

    // Dos colas: las muestras, en estéreo intercalado, y los bloques en que se reparten.
    juce::AbstractFifo sampleQueue { 1 }, blockQueue { 1 };
    std::vector<float> samples;
    std::vector<Block> blocks;

    // Solo del hilo de mensajes.
    double sampleRate = 0.0;
    std::vector<VideoSound> beforePrepare;
};
}
