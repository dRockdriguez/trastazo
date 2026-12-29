#pragma once

#include <juce_audio_basics/juce_audio_basics.h>

#include <vector>

namespace trastazo
{
/**
    Da sonido a las notas de una pista. Hay uno por pista. Todo menos `prepare` se llama desde
    el hilo de audio y no puede reservar memoria ni esperar.
*/
class SongSynth
{
public:
    virtual ~SongSynth() = default;

    /** Deja los instrumentos listos y en silencio. `programs` son los de General MIDI, desde 0 y sin repetir. */
    virtual void prepare (double sampleRate, int maximumBlock, const std::vector<int>& programs, bool isPercussion) = 0;

    /** El tono y la intensidad van de 0 a 127, como en MIDI. Un programa sin preparar no suena. */
    virtual void noteOn (int program, int key, int velocity) = 0;
    /** La nota termina con su caída natural. */
    virtual void noteOff (int key) = 0;
    /** Apaga lo que suena en unos 10 ms, sin chasquido. No afecta a las notas que empiecen después. */
    virtual void silence() = 0;

    /** Suma el sonido a los dos canales, desde la muestra `start`. */
    virtual void addTo (juce::AudioBuffer<float>& stereo, int start, int numSamples) = 0;
};
}
