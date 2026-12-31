#include "FakeHardware.h"
#include "Signals.h"

#include <juce_audio_utils/juce_audio_utils.h>

// El afinador dentro del motor de audio, con la entrada en bloques como los de la interfaz.
namespace
{
using namespace trastazo;
using namespace trastazo::fakes;

constexpr double rate = 48000.0;
constexpr int block = 64;

/** Hace pasar `signal` por el motor. Devuelve el lado izquierdo de lo que sale. */
std::vector<float> play (AudioEngine& engine, std::span<const float> signal)
{
    std::vector<float> heard;
    std::vector<float> left (block), right (block);
    for (std::size_t first = 0; first + block <= signal.size(); first += block)
    {
        const float* const inputs[] { signal.data() + first };
        float* const outputs[] { left.data(), right.data() };
        engine.audioDeviceIOCallbackWithContext (inputs, 1, outputs, 2, block, {});
        heard.insert (heard.end(), left.begin(), left.end());
    }
    return heard;
}

/** Un La2 (110 Hz) de sobra para una medida. */
std::vector<float> aString()
{
    auto signal = signals::silence (0.25, rate);
    signals::pluck (signal, rate, 0.0, 45);
    return signal;
}

std::unique_ptr<juce::AudioProcessor> halfGainPlugin()
{
    InstalledPlugin kind;
    kind.gain = 0.5f;
    return std::make_unique<FakePlugin> (std::make_shared<PluginInstance>(), kind,
                                         std::make_shared<const juce::AudioProcessor*> (nullptr));
}

class TunerTests final : public juce::UnitTest
{
public:
    TunerTests() : juce::UnitTest ("Tuner", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Con otra mezcla: sin plugin, con un plugin y con cualquier volumen, el resultado es el mismo"));
        {
            std::vector<double> results;
            for (const bool withPlugin : { false, true })
                for (const float volume : { 0.0f, 1.0f })
                    for (const bool guitarOn : { false, true })
                    {
                        AudioEngine engine;
                        engine.prepare (rate, block);
                        if (withPlugin)
                            expect (engine.setPlugin (halfGainPlugin()));
                        engine.setVolume (volume);
                        engine.setMasterVolume (volume);
                        engine.setListening (guitarOn);
                        engine.tuner().setOpen (true);
                        play (engine, aString());

                        const auto hz = engine.tuner().read();
                        expect (hz.has_value(), "sin medida");
                        results.push_back (hz.value_or (0.0));
                    }

            expectWithinAbsoluteError (results.front(), 110.0, 0.06);
            for (const auto result : results)
                expectEquals (result, results.front());
        }

        const std::vector<float> steady (4800, 0.5f);

        beginTest (utf8 ("Guitarra encendida: no se oye con el afinador abierto y vuelve a oírse al cerrarlo"));
        for (const bool withPlugin : { false, true })
        {
            AudioEngine engine;
            engine.prepare (rate, block);
            if (withPlugin)
                expect (engine.setPlugin (halfGainPlugin()));
            engine.setVolume (1.0f);
            engine.setListening (true);
            const auto before = play (engine, steady).back();
            expect (before > 0.2f);

            engine.tuner().setOpen (true);
            expectEquals (play (engine, steady).back(), 0.0f);
            expect (engine.isListening());

            engine.tuner().setOpen (false);
            expectEquals (play (engine, steady).back(), before);
        }

        beginTest (utf8 ("Guitarra apagada: reconoce la cuerda, no se oye y al cerrarlo sigue apagado"));
        {
            AudioEngine engine;
            engine.prepare (rate, block);
            engine.setVolume (1.0f);
            engine.tuner().setOpen (true);
            const auto heard = play (engine, aString());
            expect (std::all_of (heard.begin(), heard.end(), [] (float sample) { return juce::exactlyEqual (sample, 0.0f); }));
            expect (engine.tuner().read().has_value());

            engine.tuner().setOpen (false);
            expectEquals (play (engine, steady).back(), 0.0f);
            expect (! engine.isListening());
        }

        // El Si grave del bajo de 5 cuerdas, un La2 y el Mi agudo de la guitarra.
        beginTest (utf8 ("Tocar una cuerda: la aguja responde en menos de 0,3 s, también con el Si grave"));
        for (const int key : { 23, 45, 64 })
            // La cuerda no suena siempre justo después de una lectura.
            for (const double offset : { 0.0, 0.013, 0.029, 0.047, 0.059 })
            {
                AudioEngine engine;
                engine.prepare (rate, block);
                engine.tuner().setOpen (true);

                const auto at = 0.5 + offset;
                auto signal = signals::silence (at + 0.6, rate);
                signals::pluck (signal, rate, at, key);
                const auto name = "nota " + juce::String (key) + " en " + juce::String (at);

                std::optional<double> answered;
                const auto tick = static_cast<std::size_t> (0.06 * rate) / block * block;
                for (std::size_t first = 0; first + tick <= signal.size(); first += tick)
                {
                    play (engine, std::span<const float> (signal).subspan (first, tick));
                    const auto hz = engine.tuner().read();
                    if (! hz.has_value())
                        continue;
                    if (! answered.has_value())
                        answered = static_cast<double> (first + tick) / rate - at;
                    expectWithinAbsoluteError (1200.0 * std::log2 (*hz / signals::frequencyOf (key)), 0.0, 3.0, name);
                }
                expect (answered.has_value() && *answered < 0.3, name + ": " + juce::String (answered.value_or (-1.0)));
            }

        beginTest (utf8 ("Sin muestras nuevas no sale una medida vieja"));
        {
            AudioEngine engine;
            engine.prepare (rate, block);
            engine.tuner().setOpen (true);
            play (engine, aString());
            expect (engine.tuner().read().has_value());
            expect (! engine.tuner().read().has_value());
        }

        beginTest (utf8 ("Al reabrir no sale lo que sonó antes de cerrarlo"));
        for (const bool readBeforeClosing : { false, true })
        {
            AudioEngine engine;
            engine.prepare (rate, block);
            engine.tuner().setOpen (true);
            play (engine, aString());
            if (readBeforeClosing)
                expect (engine.tuner().read().has_value());

            engine.tuner().setOpen (false);
            engine.tuner().setOpen (true);
            play (engine, std::span<const float> (aString()).first (480)); // apenas ha entrado nada
            expect (! engine.tuner().read().has_value());
        }

        beginTest (utf8 ("Al cambiar la frecuencia del aparato se empieza de cero"));
        {
            AudioEngine engine;
            engine.prepare (96000.0, block);
            engine.tuner().setOpen (true);
            auto before = signals::silence (0.25, 96000.0);
            signals::pluck (before, 96000.0, 0.0, 45);
            play (engine, before);
            expect (engine.tuner().read().has_value());

            // Leído a 48 kHz, lo de antes sonaría una octava más grave.
            engine.prepare (rate, block);
            play (engine, std::span<const float> (aString()).first (block));
            expect (! engine.tuner().read().has_value());
        }

        beginTest (utf8 ("Al reiniciar el aparato no sale lo que sonó antes"));
        for (const bool readBeforeRestarting : { false, true })
        {
            AudioEngine engine;
            engine.prepare (rate, block);
            engine.tuner().setOpen (true);
            play (engine, aString());
            if (readBeforeRestarting)
                expect (engine.tuner().read().has_value());

            engine.prepare (rate, block);
            play (engine, signals::silence (static_cast<double> (block) / rate, rate));
            expect (! engine.tuner().read().has_value());
        }

        beginTest (utf8 ("Lo que quedaba sin leer no se interpreta con la frecuencia nueva"));
        {
            AudioEngine engine;
            engine.prepare (96000.0, block);
            engine.tuner().setOpen (true);
            auto before = signals::silence (0.4, 96000.0);
            signals::pluck (before, 96000.0, 0.0, 45);
            play (engine, before);

            engine.prepare (rate, block);
            play (engine, signals::silence (static_cast<double> (block) / rate, rate));
            expect (! engine.tuner().read().has_value());
        }

        beginTest (utf8 ("Tras un parón largo de las lecturas no sale la nota de antes"));
        {
            AudioEngine engine;
            engine.prepare (rate, block);
            engine.tuner().setOpen (true);
            // Más de lo que cabe en la cola: la nota del principio y después silencio.
            auto signal = signals::silence (8.0, rate);
            for (std::size_t i = 0; i < static_cast<std::size_t> (6.0 * rate); ++i)
                signal[i] = static_cast<float> (0.2 * std::sin (juce::MathConstants<double>::twoPi * 110.0 * static_cast<double> (i) / rate));
            play (engine, signal);
            expect (! engine.tuner().read().has_value());

            play (engine, signals::silence (static_cast<double> (block) / rate, rate));
            expect (! engine.tuner().read().has_value());

            // Y sigue midiendo lo que llega después.
            play (engine, aString());
            expect (engine.tuner().read().has_value());
        }
    }
};

TunerTests tunerTests;
}
