#pragma once

#include "VideoProtocol.h"

#include <juce_core/juce_core.h>

#include <optional>
#include <vector>

namespace trastazo
{
/** Pasa el sonido de un vídeo a una sola frecuencia. Lo que ya va a ella sale tal cual. */
class SoundConverter
{
public:
    /** `from` es la hora en la que empieza el vídeo. */
    SoundConverter (double from, double sampleRate);

    /** Los trozos, en orden. Sin valor si son de antes de empezar o si aún falta sonido para convertirlos. */
    std::optional<VideoSound> convert (VideoSound sound);

private:
    /** Sonido seguido, sin huecos, que se está convirtiendo. */
    struct Stretch
    {
        double seconds; // la hora de su primera muestra
        double sampleRate;
        std::vector<float> samples; // las que aún hacen falta, en estéreo intercalado
        juce::int64 dropped = 0;    // las de antes, que ya no están

        juce::int64 end() const { return dropped + static_cast<juce::int64> (samples.size() / 2); }
    };

    /** La muestra del vídeo más cercana a esa hora. */
    juce::int64 indexAt (double seconds) const;
    bool continues (const VideoSound& sound) const;

    const double from, sampleRate;
    std::optional<Stretch> stretch;
    juce::int64 next = 0; // la muestra del vídeo que toca convertir
};
}
