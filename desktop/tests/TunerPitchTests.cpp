#include "Signals.h"
#include "TunerPitch.h"

#include <juce_audio_utils/juce_audio_utils.h>

// Lo que el afinador mide en una señal de afinación conocida.
namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

constexpr double rates[] { 44100.0, 48000.0, 96000.0 };

/** Un tono fijo: `harmonics` son las amplitudes, desde el fundamental. */
std::vector<float> tone (double frequency, double rate, const std::vector<double>& harmonics, double seconds = 0.2)
{
    auto signal = signals::silence (seconds, rate);
    for (std::size_t i = 0; i < signal.size(); ++i)
    {
        auto sum = 0.0;
        for (std::size_t h = 0; h < harmonics.size(); ++h)
        {
            const auto number = static_cast<double> (h + 1);
            sum += harmonics[h] * std::sin (juce::MathConstants<double>::twoPi * number * frequency * static_cast<double> (i) / rate + 0.7 * number * number);
        }
        signal[i] = static_cast<float> (0.2 * sum);
    }
    return signal;
}

const std::vector<double> stringLike { 1.0, 0.5, 0.33, 0.25, 0.2, 0.17, 0.14, 0.12 };

class TunerPitchTests final : public juce::UnitTest
{
public:
    TunerPitchTests() : juce::UnitTest ("TunerPitch", "trastazo") {}

    void runTest() override
    {
        // Del La#0 (un semitono bajo el Si grave del bajo) al Fa4, pasando por las notas de la spec.
        const std::vector<double> frequencies { 29.14, 30.87, 32.70, 41.20, 55.0, 73.42, 82.41, 98.0, 110.0, 146.83,
                                                196.0, 246.94, 293.66, 329.63, 349.23 };

        beginTest (utf8 ("Señales conocidas: la frecuencia medida se aparta de la real 1 centésima como mucho"));
        for (const auto rate : rates)
            for (const auto frequency : frequencies)
                // Justo en la nota y desplazada, para que el periodo no caiga siempre igual.
                for (const auto cents : { 0.0, -17.3, 33.1 })
                    expectMeasured (frequency * std::pow (2.0, cents / 1200.0), rate, stringLike);

        beginTest (utf8 ("Con el fundamental débil tampoco se confunde la octava"));
        for (const auto rate : rates)
            for (const auto frequency : frequencies)
                // Casi todo suena en los armónicos pares, que son los de la octava.
                for (const auto weak : { 0.3, 0.15, 0.1 })
                    expectMeasured (frequency, rate, { weak, 1.0, weak, 0.5, weak, 0.25 });

        // Guitarra y bajo de 5 cuerdas, en MIDI.
        beginTest (utf8 ("Un semitono alta o baja: cada cuerda al aire de una guitarra y de un bajo de 5 cuerdas"));
        for (const auto rate : rates)
            for (const auto key : { 40, 45, 50, 55, 59, 64, 23, 28, 33, 38, 43 })
                for (const auto semitone : { -1, 1 })
                    expectMeasured (signals::frequencyOf (key + semitone), rate, stringLike);

        beginTest (utf8 ("Silencio y ruido: no se marca ninguna nota"));
        for (const auto rate : rates)
        {
            const auto name = juce::String (rate);
            expect (! measurePitch (signals::silence (0.2, rate), rate).has_value(), name + ": silencio");
            // Un zumbido periódico pero casi inaudible.
            expect (! measurePitch (tone (50.0, rate, { 0.02 }), rate).has_value(), name + ": tono muy flojo");
            juce::Random random (1);
            for (const auto level : { 0.001f, 0.05f, 0.5f })
                for (int variant = 0; variant < 10; ++variant)
                {
                    auto noise = signals::silence (0.2, rate);
                    for (auto& sample : noise)
                        sample = level * (2.0f * random.nextFloat() - 1.0f);
                    expect (! measurePitch (noise, rate).has_value(), name + ": ruido a " + juce::String (level));
                }
        }
    }

private:
    void expectMeasured (double frequency, double rate, const std::vector<double>& harmonics)
    {
        const auto measured = measurePitch (tone (frequency, rate, harmonics), rate);
        const auto name = juce::String (frequency, 3) + " Hz a " + juce::String (rate);
        expect (measured.has_value(), name + ": sin medida");
        if (measured.has_value())
            expectWithinAbsoluteError (1200.0 * std::log2 (*measured / frequency), 0.0, 1.0, name);
    }
};

TunerPitchTests tunerPitchTests;
}
