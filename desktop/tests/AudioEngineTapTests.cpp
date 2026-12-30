#include "AudioEngine.h"
#include "FakeAudioDevice.h"
#include "MemoryCounter.h"
#include "OutputTap.h"
#include "SongPlayer.h"

#include <juce_audio_utils/juce_audio_utils.h>

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <functional>
#include <memory>
#include <optional>
#include <vector>

// Lo que el motor se lleva al vídeo, comparado con lo que sale por los altavoces.
namespace
{
using namespace trastazo;

constexpr double clockStart = 1000.0;
constexpr int outputLatency = 960;

const std::vector<int> regular { 64 };
const std::vector<int> irregular { 1, 480, 37, 512, 3, 129, 64, 7 };

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

/** Suena distinto en cada muestra y en cada lado, para notar si algo se corre o se cruza. */
class UnevenSynth final : public SongSynth
{
    void prepare (double, int, const std::vector<int>&, bool) override {}
    void noteOn (int, int key, int) override { level = static_cast<float> (key) / 500.0f; }
    void noteOff (int) override { level = 0.0f; }
    void silence() override { level = 0.0f; }
    void addTo (juce::AudioBuffer<float>& stereo, int start, int numSamples) override
    {
        for (int i = start; i < start + numSamples; ++i)
        {
            step = (step + 1) % 97;
            const auto sample = level * (0.5f + static_cast<float> (step) / 194.0f);
            stereo.addSample (0, i, sample);
            stereo.addSample (1, i, sample * -0.6f);
        }
    }

    float level = 0.0f;
    int step = 0;
};

SongTrack longNote (int key) { return { false, 1.0, { { 0.0, 20.0, key, 100 } } }; }

std::vector<SongClick> clicksEveryHalfSecond()
{
    std::vector<SongClick> clicks;
    for (int i = 0; i < 40; ++i)
        clicks.push_back ({ i * 0.5, i % 4 == 0 });
    return clicks;
}

struct Setup
{
    std::vector<int> sizes = regular;
    int numOutputs = 2;
    double sampleRate = 48000.0;
};

/** El motor con la guitarra enchufada. Guarda lo que sale por los altavoces y lo que se recoge
    para el vídeo, los dos en estéreo intercalado. */
class Rig
{
public:
    explicit Rig (std::vector<SongTrack> tracks, Setup setupToUse = {})
        : setup (std::move (setupToUse)),
          device (setup.sampleRate, *std::max_element (setup.sizes.begin(), setup.sizes.end()), outputLatency)
    {
        engine.audioDeviceAboutToStart (&device);
        engine.song().load ({ 24.0, std::move (tracks), clicksEveryHalfSecond() });
    }

    /** Desde el principio de la canción, sin esperar a la latencia. */
    void play (CountIn countIn = {})
    {
        engine.song().send ({ clockStart + outputLatency / setup.sampleRate, true, 0.0, countIn, std::nullopt, 1.0 });
    }

    void runBlock (int size)
    {
        std::vector<float> guitar;
        for (int i = 0; i < size; ++i)
            guitar.push_back (static_cast<float> ((samples() + i) % 89) / 300.0f);
        // Con basura, para notar que se copia lo que sale y no lo que había.
        std::vector<std::vector<float>> channels (static_cast<std::size_t> (setup.numOutputs), std::vector<float> (guitar.size(), 99.0f));
        std::vector<float*> outputs;
        for (auto& channel : channels)
            outputs.push_back (channel.data());
        const float* const inputs[] { guitar.data() };
        {
            const CountedCallback counted;
            engine.audioDeviceIOCallbackWithContext (inputs, 1, outputs.data(), setup.numOutputs, size, {});
        }
        memory += memoryOperations;

        // Con una sola salida, el vídeo lleva lo mismo por los dos lados.
        for (std::size_t i = 0; i < guitar.size(); ++i)
        {
            heard.push_back (channels.front()[i]);
            heard.push_back (channels[setup.numOutputs > 1 ? 1 : 0][i]);
        }
    }

    /** Esos segundos más. Si se recoge, cada 60 milisegundos, como hará la app. */
    void run (double seconds, bool collecting = true)
    {
        const auto end = samples() + static_cast<int> (std::lround (seconds * setup.sampleRate));
        const auto interval = static_cast<int> (0.060 * setup.sampleRate);
        for (auto nextCollection = samples() + interval; samples() < end;)
        {
            runBlock (std::min (setup.sizes[nextSize++ % setup.sizes.size()], end - samples()));
            if (collecting && samples() >= nextCollection)
            {
                collect();
                nextCollection += interval;
            }
        }
        if (collecting)
            collect();
    }

    void collect()
    {
        for (const auto& chunk : engine.outputTap().take())
        {
            const auto first = static_cast<double> (recorded.size() / 2);
            const auto expected = clockStart + (outputLatency + first) / setup.sampleRate;
            rightTimes = rightTimes && std::abs (chunk.seconds - expected) <= 1.0e-6
                                    && juce::exactlyEqual (chunk.sampleRate, setup.sampleRate);
            recorded.insert (recorded.end(), chunk.samples.begin(), chunk.samples.end());
        }
    }

    int samples() const { return static_cast<int> (heard.size() / 2); }

    static float peak (const std::vector<float>& interleaved, int fromSample)
    {
        float found = 0.0f;
        for (auto i = static_cast<std::size_t> (fromSample) * 2; i < interleaved.size(); ++i)
            found = std::max (found, std::abs (interleaved[i]));
        return found;
    }

    const Setup setup;
    AudioEngine engine { [] { return clockStart; }, [] { return std::make_unique<UnevenSynth>(); } };
    std::vector<float> heard, recorded;
    bool rightTimes = true;
    int memory = 0;

private:
    fakes::FakeAudioDevice device;
    std::size_t nextSize = 0;
};

class AudioEngineTapTests final : public juce::UnitTest
{
public:
    AudioEngineTapTests() : juce::UnitTest (utf8 ("AudioEngine: el sonido del vídeo"), "trastazo") {}

    void runTest() override
    {
        testSameAsOutput();
        testMutedTrack();
        testSilentBlocks();
        testOff();
        testFull();
        testLateBlocks();
    }

private:
    void testSameAsOutput()
    {
        beginTest (utf8 ("Igual que la salida: 10 segundos de canción, metrónomo y guitarra, silenciando una pista y bajando el principal en el 5"));
        for (const auto& setup : { Setup { regular, 2, 48000.0 }, Setup { irregular, 2, 44100.0 },
                                   Setup { regular, 1, 48000.0 }, Setup { irregular, 4, 48000.0 } })
        {
            const auto when = juce::String (setup.numOutputs) + " salidas a " + juce::String (setup.sampleRate) + " Hz: ";
            Rig rig ({ longNote (63), longNote (100) }, setup);
            rig.engine.song().setTrackVolume (0, 0.8f);
            rig.engine.song().setTrackVolume (1, 0.6f);
            rig.engine.song().setMetronomeVolume (0.4f);
            rig.engine.setVolume (0.7f);
            rig.engine.setMasterVolume (0.9f);
            rig.engine.setListening (true);
            rig.engine.outputTap().setOn (true);

            rig.play ({ 4.0, 0.5, 4.0 });
            rig.run (5.0);
            rig.engine.song().setTrackEnabled (1, false);
            rig.engine.setMasterVolume (0.5f);
            rig.run (5.0);

            expect (Rig::peak (rig.heard, 0) > 0.1f, when + "no suena nada");
            expect (rig.recorded == rig.heard, when + "lo copiado no es lo que sale");
            expect (rig.rightTimes, when + "un trozo no lleva la hora de su primera muestra o su frecuencia");
            expectEquals (rig.engine.outputTap().lostBlocks(), 0, when + "se pierde algo");
            expectEquals (rig.memory, 0, when + "el hilo de audio pide o libera memoria");
        }
    }

    void testMutedTrack()
    {
        beginTest (utf8 ("Pista silenciada, con la guitarra y el metrónomo apagados: a los 20 ms, lo copiado es silencio"));
        Rig rig ({ longNote (63) });
        rig.engine.setMasterVolume (1.0f);
        rig.engine.song().setMetronomeOn (false);
        rig.engine.outputTap().setOn (true);
        rig.play();
        rig.run (0.5);
        expect (Rig::peak (rig.recorded, 0) > 0.01f, "La pista no se copia");

        const auto muted = rig.samples();
        rig.engine.song().setTrackEnabled (0, false);
        rig.run (1.0);
        expectEquals (static_cast<int> (rig.recorded.size()), rig.samples() * 2, "El silencio no se copia");
        expectEquals (Rig::peak (rig.recorded, muted + 960), 0.0f, utf8 ("Se copia algo de una pista silenciada"));
    }

    void testSilentBlocks()
    {
        beginTest (utf8 ("Los bloques en silencio también cuentan, también uno mayor que el preparado, y no mueven la hora de los siguientes"));
        Rig rig ({ longNote (63) });
        rig.engine.outputTap().setOn (true);
        rig.run (0.1);
        expectEquals (Rig::peak (rig.heard, 0), 0.0f);
        expect (rig.recorded == rig.heard, "Falta el silencio de la pausa");

        rig.engine.setListening (true);
        rig.run (0.1);
        const auto before = rig.samples();
        rig.runBlock (65);
        expectEquals (Rig::peak (rig.heard, before), 0.0f, "El bloque grande no sale en silencio");
        rig.run (0.1);

        expect (Rig::peak (rig.heard, before) > 0.01f, utf8 ("Después no suena la guitarra"));
        expect (rig.recorded == rig.heard, "Falta el bloque grande o no es silencio");
        expect (rig.rightTimes, "Un trozo no lleva la hora de su primera muestra");
        expectEquals (rig.memory, 0, "El hilo de audio pide o libera memoria");
    }

    void testOff()
    {
        beginTest (utf8 ("Apagado, como al empezar, no se copia nada y la salida es la misma"));
        Rig off ({ longNote (63) }), on ({ longNote (63) });
        on.engine.outputTap().setOn (true);
        for (auto* rig : { &off, &on })
        {
            rig->engine.setListening (true);
            rig->play();
            rig->run (3.0);
        }
        expect (off.recorded.empty(), "Copia apagado");
        expectEquals (off.engine.outputTap().lostBlocks(), 0);
        expect (! on.recorded.empty(), "No copia encendido");
        expect (off.heard == on.heard, "Copiar cambia la salida");
    }

    void testFull()
    {
        beginTest (utf8 ("El hilo de audio: si nadie recoge y la cola se llena, pierde y cuenta, sin cambiar la salida ni pedir memoria"));
        Rig full ({ longNote (63) }), off ({ longNote (63) });
        full.engine.outputTap().setOn (true);
        for (auto* rig : { &full, &off })
        {
            rig->engine.setListening (true);
            rig->play();
            rig->run (5.0, false);
        }
        expect (full.heard == off.heard, "La cola llena cambia la salida");
        expectEquals (full.memory, 0, "El hilo de audio pide o libera memoria");
        const auto lost = full.engine.outputTap().lostBlocks();
        expectGreaterThan (lost, 0, "No cuenta lo perdido");

        full.collect();
        expectEquals (static_cast<int> (full.recorded.size()) / 2 + lost * 64, full.samples(), "Lo recogido y lo perdido no suman todo");
        expect (std::equal (full.recorded.begin(), full.recorded.end(), full.heard.begin()), "Lo que cabe no es lo que ha salido");
    }

    void testLateBlocks()
    {
        beginTest (utf8 ("Copiar entra en el tiempo del bloque: al mirar si ha tardado, ya está copiado"));
        const AudioEngine* running = nullptr;
        std::size_t copiedAtLastLook = 0;
        std::function<void()> look;
        AudioEngine engine ([&]
        {
            if (running != nullptr)
                look();
            return clockStart;
        });
        look = [&]
        {
            copiedAtLastLook = 0;
            for (const auto& chunk : engine.outputTap().take())
                copiedAtLastLook += chunk.samples.size() / 2;
        };

        fakes::FakeAudioDevice device (48000.0, 64);
        engine.audioDeviceAboutToStart (&device);
        engine.setListening (true);
        engine.outputTap().setOn (true);

        const std::vector<float> guitar (64, 0.5f);
        std::vector<float> left (64), right (64);
        const float* const inputs[] { guitar.data() };
        float* const outputs[] { left.data(), right.data() };
        running = &engine;
        engine.audioDeviceIOCallbackWithContext (inputs, 1, outputs, 2, 64, {});
        running = nullptr;
        expectEquals (static_cast<int> (copiedAtLastLook), 64);
    }
};

AudioEngineTapTests audioEngineTapTests;
}
