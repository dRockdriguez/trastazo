#include "AudioEngine.h"
#include "DrumPieces.h"
#include "BankSynth.h"
#include "FakeAudioDevice.h"
#include "MemoryCounter.h"
#include "SoundBank.h"
#include "SoundData.h"

#include <juce_audio_utils/juce_audio_utils.h>

#include <array>
#include <cmath>
#include <optional>
#include <vector>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

constexpr double rate = 48000.0;
constexpr int block = 64;

/** Apunta lo que se le pide y suena un valor constante desde la primera nota, sin pedir memoria. */
struct Pads
{
    struct Note { int program = 0, key = 0, velocity = 0; };

    std::array<Note, 64> notes {};
    std::size_t count = 0;
    std::vector<int> programs;
    bool percussion = false;
};

class PadSynth final : public SongSynth
{
public:
    explicit PadSynth (Pads& padsToUse) : pads (padsToUse) {}

    void prepare (double, int, const std::vector<int>& programs, bool isPercussion) override
    {
        pads.programs = programs;
        pads.percussion = isPercussion;
    }

    void noteOn (int program, int key, int velocity) override
    {
        if (pads.count < pads.notes.size())
            pads.notes[pads.count++] = { program, key, velocity };
        level = 0.5f;
    }

    void noteOff (int) override {}
    void silence() override { level = 0.0f; }

    void addTo (juce::AudioBuffer<float>& stereo, int start, int numSamples) override
    {
        for (int channel = 0; channel < 2; ++channel)
            for (int i = start; i < start + numSamples; ++i)
                stereo.addSample (channel, i, level);
    }

private:
    Pads& pads;
    float level = 0.0f;
};

/** El motor con la salida abierta y sin entrada ni canción. */
struct Rig
{
    explicit Rig (SongPlayer::SynthFactory factory) : engine ([] { return 1000.0; }, std::move (factory))
    {
        engine.audioDeviceAboutToStart (&device);
    }

    /** El lado izquierdo de un bloque. */
    std::array<float, block> run()
    {
        std::array<float, block> left {}, right {};
        float* outputs[] { left.data(), right.data() };
        const CountedCallback counted;
        engine.audioDeviceIOCallbackWithContext (nullptr, 0, outputs, 2, block, {});
        operations += memoryOperations;
        return left;
    }

    /** El pico de los siguientes `blocks` bloques. */
    float peak (int blocks)
    {
        auto found = 0.0f;
        for (int i = 0; i < blocks; ++i)
            for (const auto sample : run())
                found = std::max (found, std::abs (sample));
        return found;
    }

    void hit (int key, int velocity)
    {
        const CountedCallback counted;
        engine.hitDrum (key, velocity);
        operations += memoryOperations;
    }

    fakes::FakeAudioDevice device { rate, block, 480, 96 };
    AudioEngine engine;
    int operations = 0;
};

class DrumSoundTests final : public juce::UnitTest
{
public:
    DrumSoundTests() : juce::UnitTest (utf8 ("Sonido de la batería"), "trastazo") {}

    void runTest() override
    {
        const auto padsOnly = [] (Pads& pads) { return [&pads] { return std::make_unique<PadSynth> (pads); }; };

        beginTest (utf8 ("Apagado no suena, y lo golpeado apagado no suena al encender"));
        {
            Pads pads;
            Rig rig (padsOnly (pads));
            expect (pads.percussion && pads.programs == std::vector<int> { 0 });
            rig.hit (38, 100);
            expectEquals (rig.peak (4), 0.0f);
            rig.engine.setDrumsOn (true);
            expectEquals (rig.peak (4), 0.0f);
            expectEquals (static_cast<int> (pads.count), 0);
        }

        beginTest (utf8 ("Primer bloque: encendido y con la canción parada, suena en el bloque siguiente al golpe"));
        {
            Pads pads;
            Rig rig (padsOnly (pads));
            rig.engine.setDrumsOn (true);
            rig.peak (20);
            rig.hit (38, 100);
            const auto first = rig.run();
            expectGreaterThan (first.front(), 0.0f);
            expectEquals (static_cast<int> (pads.count), 1);
            expect (pads.notes[0].program == 0 && pads.notes[0].key == 38 && pads.notes[0].velocity == 100);
        }

        beginTest (utf8 ("Redoble: 20 golpes separados 30 ms dan 20 ataques"));
        {
            Pads pads;
            Rig rig (padsOnly (pads));
            rig.engine.setDrumsOn (true);
            for (int i = 0; i < 20; ++i)
            {
                rig.hit (38, 100);
                rig.peak (static_cast<int> (0.03 * rate) / block);
            }
            expectEquals (static_cast<int> (pads.count), 20);
        }

        beginTest (utf8 ("Fuerza: el golpe de 120 suena más fuerte que el de 40"));
        {
            SoundBank bank (SoundData::default_sf3, SoundData::default_sf3Size);
            const auto peakOf = [&] (int velocity)
            {
                Rig rig ([&bank] { return std::make_unique<BankSynth> (bank); });
                rig.engine.setDrumsOn (true);
                rig.peak (20);
                rig.hit (38, velocity);
                return rig.peak (200);
            };
            const auto soft = peakOf (40);
            expectGreaterThan (soft, 0.0f);
            expectGreaterThan (peakOf (120), 2.0f * soft);
        }

        beginTest (utf8 ("Encolar y hacer sonar los golpes no reserva memoria"));
        {
            SoundBank bank (SoundData::default_sf3, SoundData::default_sf3Size);
            Rig rig ([&bank] { return std::make_unique<BankSynth> (bank); });
            rig.engine.setDrumsOn (true);
            for (const auto pad : allPads)
                rig.hit (soundKey (pad), 100);
            rig.peak (20);
            // Con la cola llena el golpe se pierde, sin esperar.
            for (int i = 0; i < 1000; ++i)
                rig.hit (38, 100);
            rig.run();
            expectEquals (rig.operations, 0);
        }

        beginTest (utf8 ("Cada pad suena con el número de su pieza"));
        {
            std::vector<int> keys;
            for (const auto pad : allPads)
                keys.push_back (soundKey (pad));
            expect (keys == std::vector<int> { 36, 38, 42, 46, 44, 48, 45, 43, 49, 51 });
        }

        beginTest (utf8 ("A la mitad y a cero: «Mi instrumento» y el principal cambian los pads, sin saltos"));
        {
            Pads pads;
            Rig rig (padsOnly (pads));
            rig.engine.setDrumsOn (true);
            rig.engine.setVolume (1.0f);
            rig.hit (38, 100);
            rig.peak (20);
            const auto full = rig.run().back();
            expectWithinAbsoluteError (full, 0.5f * 0.75f, 0.001f);

            rig.engine.setVolume (0.5f);
            const auto first = rig.run();
            expectWithinAbsoluteError (first.front(), full, 0.01f, "sin salto");
            rig.peak (20);
            expectWithinAbsoluteError (rig.run().back(), full / 2.0f, 0.001f);
            rig.engine.setVolume (0.0f);
            rig.peak (20);
            expectEquals (rig.peak (4), 0.0f);

            rig.engine.setVolume (1.0f);
            rig.engine.setMasterVolume (0.5f);
            rig.peak (20);
            expectWithinAbsoluteError (rig.run().back(), full / 2.0f, 0.001f);
            rig.engine.setMasterVolume (0.0f);
            rig.peak (20);
            expectEquals (rig.peak (4), 0.0f);
        }

        testRealBank();
    }

    /** Lo que suena una tecla de la percusión del banco, con otra que llega a los 0,1 s. */
    static juce::AudioBuffer<float> render (SoundBank& bank, int key, double seconds, std::optional<int> then = std::nullopt)
    {
        constexpr int size = 480;
        BankSynth synth (bank);
        synth.prepare (rate, size, { 0 }, true);
        synth.noteOn (0, key, 100);
        juce::AudioBuffer<float> sound (2, static_cast<int> (seconds * rate) / size * size);
        sound.clear();
        for (int start = 0; start < sound.getNumSamples(); start += size)
        {
            if (then.has_value() && start == 10 * size)
                synth.noteOn (0, *then, 100);
            synth.addTo (sound, start, size);
        }
        return sound;
    }

    void testRealBank()
    {
        SoundBank bank (SoundData::default_sf3, SoundData::default_sf3Size);

        beginTest (utf8 ("Cerrar el charles: el cerrado y el pisado cortan el abierto"));
        const auto open = render (bank, soundKey (Pad::hiHatOpen), 0.5);
        for (const auto pad : { Pad::hiHatClosed, Pad::hiHatPedal })
        {
            auto cut = render (bank, soundKey (Pad::hiHatOpen), 0.5, soundKey (pad));
            const auto closing = render (bank, soundKey (pad), 0.5);
            // Sin lo que añade el golpe que cierra, del abierto no queda nada.
            for (int channel = 0; channel < 2; ++channel)
                cut.addFrom (channel, 4800, closing, channel, 0, closing.getNumSamples() - 4800, -1.0f);
            const auto after = 4800 + 960;
            expectGreaterThan (open.getMagnitude (after, open.getNumSamples() - after), 0.01f);
            expectLessThan (cut.getMagnitude (after, cut.getNumSamples() - after), 0.001f);
        }

        beginTest (utf8 ("Los diez pads suenan y se apagan solos, sin noteOff"));
        for (const auto pad : allPads)
        {
            const auto sound = render (bank, soundKey (pad), 30.0);
            const auto name = juce::String (soundKey (pad));
            expectGreaterThan (sound.getMagnitude (0, 4800), 0.001f, name);
            expectLessThan (sound.getMagnitude (sound.getNumSamples() - 48000, 48000), 0.0001f, name);
        }

        beginTest (utf8 ("Charles cerrado, abierto y pisado suenan distinto"));
        {
            const auto closed = render (bank, soundKey (Pad::hiHatClosed), 0.5);
            const auto pedal = render (bank, soundKey (Pad::hiHatPedal), 0.5);
            const auto differ = [] (const juce::AudioBuffer<float>& a, const juce::AudioBuffer<float>& b)
            {
                auto found = 0.0f;
                for (int i = 0; i < a.getNumSamples(); ++i)
                    found = std::max (found, std::abs (a.getSample (0, i) - b.getSample (0, i)));
                return found;
            };
            expectGreaterThan (differ (closed, open), 0.01f);
            expectGreaterThan (differ (closed, pedal), 0.01f);
            expectGreaterThan (differ (pedal, open), 0.01f);
        }
    }
};

DrumSoundTests drumSoundTests;
}
