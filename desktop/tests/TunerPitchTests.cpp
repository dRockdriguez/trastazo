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

        beginTest (utf8 ("Sin fundamental que medir, se sigue reconociendo la nota"));
        for (const auto rate : rates)
            for (const auto frequency : { 30.87, 41.20, 82.41, 196.0 })
            {
                expectMeasured (frequency, rate, { 0.0, 1.0, 1.0, 0.5 });
                // Sin el tercer armónico: es el quinto el que dice que no es la octava.
                expectMeasured (frequency, rate, { 0.0, 1.0, 0.0, 0.5, 0.7 });
                // Flojos el fundamental, el tercero y el quinto: es el séptimo el que lo dice.
                expectMeasured (frequency, rate, { 0.05, 1.0, 0.05, 0.5, 0.05, 0.3, 0.25, 0.2 });
            }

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

        beginTest (utf8 ("Tocar una cuerda: responde en menos de 0,3 s, sin huecos, y mide el primer parcial a 1 centésima"));
        // El Si grave y el Mi grave del bajo, donde falló el filtro de nivel, y cuerdas de guitarra.
        sweep ("bajo", { 30.87, 41.20 }, { 0.05, 0.12, 0.3, 0.5 }, { 0.05, 0.08, 0.15 }, { 0.5, 1.0, 2.0 });
        sweep ("guitarra", { 82.41, 110.0, 196.0, 329.63 }, { 0.12, 0.3 }, { 0.08, 0.2 }, { 1.0 });
    }

private:
    /** Púa y pastilla van como fracción de la cuerda. Se mide cada 60 ms, como en la app. */
    void sweep (const juce::String& instrument, const std::vector<double>& frequencies, const std::vector<double>& plucks,
                const std::vector<double>& pickups, const std::vector<double>& decays)
    {
        constexpr auto rate = 48000.0;
        for (const auto inharmonicity : { 0.0, 0.0001, 0.0005 })
        {
            auto worstAnswer = 0.0, spent = 0.0;
            int failed = 0, cases = 0, reads = 0;
            juce::String example, inexact;
            std::vector<double> steady, attack; // errores con la ventana ya llena de nota, y antes
            for (const auto frequency : frequencies)
                for (const auto pluckAt : plucks)
                    for (const auto pickupAt : pickups)
                        for (const auto decay : decays)
                        {
                            const auto onset = 0.2 + 0.0017 * (cases % 35); // no siempre justo tras una medida
                            const auto signal = bassString (rate, onset, frequency, pluckAt, pickupAt, decay, inharmonicity);
                            const auto real = frequency * std::sqrt (1.0 + inharmonicity); // el primer parcial
                            const auto name = juce::String (frequency) + " Hz, púa " + juce::String (pluckAt) + ", pastilla "
                                              + juce::String (pickupAt) + ", decae " + juce::String (decay) + " s";
                            auto answer = -1.0;
                            int gaps = 0, wrong = 0;
                            for (auto end = 0.18; end * rate <= static_cast<double> (signal.size()); end += 0.06)
                            {
                                const auto heard = std::span<const float> (signal).first (static_cast<std::size_t> (end * rate));
                                const auto started = juce::Time::getMillisecondCounterHiRes();
                                const auto measured = measurePitch (heard, rate);
                                spent += juce::Time::getMillisecondCounterHiRes() - started;
                                ++reads;
                                if (measured.has_value())
                                {
                                    const auto cents = 1200.0 * std::log2 (*measured / real);
                                    auto& errors = end - onset >= tunerWindowSeconds + 0.01 ? steady : attack;
                                    if (&errors == &steady && std::abs (cents) > 1.0 && inexact.isEmpty())
                                        inexact = name + ", a " + juce::String (end - onset) + " s: " + juce::String (cents, 2);
                                    errors.push_back (std::abs (cents));
                                    wrong += std::abs (cents) < 50.0 ? 0 : 1; // otra nota
                                    if (answer < 0.0)
                                        answer = end - onset;
                                }
                                else if (answer >= 0.0 && level (heard.last (static_cast<std::size_t> (0.0425 * rate))) >= 0.004)
                                    ++gaps;
                            }
                            worstAnswer = std::max (worstAnswer, answer < 0.0 ? 99.0 : answer);
                            ++cases;
                            if (answer < 0.0 || answer >= 0.3 || gaps > 0 || wrong > 0)
                                if (++failed == 1)
                                    example = name + ": responde en " + juce::String (answer) + " s, huecos " + juce::String (gaps)
                                              + ", otra nota " + juce::String (wrong);
                        }

            const auto label = instrument + ", B = " + juce::String (inharmonicity, 4);
            logMessage (label + ": " + juce::String (cases) + " casos, peor respuesta " + juce::String (worstAnswer, 3)
                        + " s, " + juce::String (spent / reads, 2) + " ms por lectura");
            logMessage ("  error estable " + summary (steady) + "; en el ataque " + summary (attack));
            expect (failed == 0, label + ": " + juce::String (failed) + " casos. " + example);
            expect (inexact.isEmpty(), label + ": " + inexact);
        }
    }

    static juce::String summary (std::vector<double> errors)
    {
        if (errors.empty())
            return "sin medidas";
        std::sort (errors.begin(), errors.end());
        const auto at = [&] (double share)
        { return juce::String (errors[static_cast<std::size_t> (share * static_cast<double> (errors.size() - 1))], 2); };
        return "(centésimas) mediana " + at (0.5) + ", p95 " + at (0.95) + ", peor " + at (1.0);
    }

    /** Armónicos 1 a 40 de una cuerda pulsada y oída en un punto, con un ataque de 3 ms. */
    static std::vector<float> bassString (double rate, double onset, double frequency, double pluckAt,
                                          double pickupAt, double decay, double inharmonicity)
    {
        constexpr auto pi = juce::MathConstants<double>::pi;
        auto signal = signals::silence (onset + 1.5, rate);
        const auto first = static_cast<std::size_t> (std::llround (onset * rate));
        for (int n = 1; n <= 40; ++n)
        {
            const auto amplitude = 0.4 * std::sin (pi * n * pluckAt) * std::sin (pi * n * pickupAt) / n;
            const auto step = 2.0 * pi * n * frequency * std::sqrt (1.0 + inharmonicity * n * n) / rate;
            const auto fade = std::exp (-(1.0 + 0.15 * (n - 1)) / (decay * rate));
            auto envelope = 1.0;
            for (auto i = first; i < signal.size(); ++i, envelope *= fade)
            {
                const auto samples = static_cast<double> (i - first);
                signal[i] += static_cast<float> (amplitude * envelope * std::min (1.0, samples / (0.003 * rate)) * std::sin (step * samples));
            }
        }
        return signal;
    }

    static double level (std::span<const float> signal)
    {
        auto squares = 0.0;
        for (const auto sample : signal)
            squares += static_cast<double> (sample) * static_cast<double> (sample);
        return std::sqrt (squares / static_cast<double> (signal.size()));
    }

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
