#include "AudioEngine.h"
#include "FakeAudioDevice.h"
#include "FakeSynth.h"
#include "MemoryCounter.h"

#include <juce_audio_utils/juce_audio_utils.h>

#include <vector>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

constexpr double rate = 48000.0;
constexpr int block = 64;

/** Apunta lo que le llega, sin pedir memoria. */
struct RecordingFeed final : NoteFeed
{
    struct Chunk
    {
        double time = 0.0, from = 0.0, to = 0.0, speed = 0.0;
    };

    RecordingFeed()
    {
        samples.reserve (1 << 16);
        times.reserve (1 << 10);
        chunks.reserve (1 << 10);
        coming.reserve (1 << 10);
        heard.reserve (1 << 10);
    }

    void input (double time, double sampleRate, const float* data, int count) override
    {
        times.push_back (time);
        deviceRate = sampleRate;
        samples.insert (samples.end(), data, data + count);
    }

    void song (double time, double from, double to, double speed) override { chunks.push_back ({ time, from, to, speed }); }

    void ahead (double time, double from, double to, double speed) override { coming.push_back ({ time, from, to, speed }); }

    bool wantsSong() const override { return wants; }
    void now (double time) override { heard.push_back (time); }

    bool wants = false;
    std::vector<double> heard;
    std::vector<Chunk> coming;
    std::vector<float> samples;
    std::vector<double> times;
    std::vector<Chunk> chunks;
    double deviceRate = 0.0;
};

/** Un plugin que no deja nada de la entrada. */
class Silencer final : public juce::AudioProcessor
{
public:
    Silencer() : juce::AudioProcessor (BusesProperties().withInput ("in", juce::AudioChannelSet::stereo())
                                                        .withOutput ("out", juce::AudioChannelSet::stereo())) {}
    const juce::String getName() const override { return "silencio"; }
    void prepareToPlay (double, int) override {}
    void releaseResources() override {}
    void processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) override { buffer.clear(); }
    double getTailLengthSeconds() const override { return 0.0; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    juce::AudioProcessorEditor* createEditor() override { return nullptr; }
    bool hasEditor() const override { return false; }
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}
    void getStateInformation (juce::MemoryBlock&) override {}
    void setStateInformation (const void*, int) override {}
};

struct Rig
{
    FakeSynths synths;
    RecordingFeed feed;
    AudioEngine engine { [] { return 1000.0; }, synths.factory(), &feed };
    fakes::FakeAudioDevice device { rate, block, 480, 96 };
    std::vector<float> guitar = std::vector<float> (block, 0.0f);

    Rig() { engine.audioDeviceAboutToStart (&device); }

    void run (int blocks)
    {
        std::vector<float> left (block), right (block);
        for (int i = 0; i < blocks; ++i)
        {
            for (std::size_t sample = 0; sample < guitar.size(); ++sample)
                guitar[sample] = 0.001f * static_cast<float> ((received++) % 100);
            const float* inputs[] { guitar.data() };
            float* outputs[] { left.data(), right.data() };
            const CountedCallback counted;
            engine.audioDeviceIOCallbackWithContext (inputs, 1, outputs, 2, block, {});
            operations += memoryOperations;
        }
    }

    int received = 0;
    int operations = 0;
};

class NoteFeedTests final : public juce::UnitTest
{
public:
    NoteFeedTests() : juce::UnitTest ("Entrada para comprobar las notas", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Entrega la entrada con la hora a la que se tocó: se descuentan las dos latencias"));
        {
            Rig rig;
            rig.engine.setListening (true);
            rig.run (3);
            expectEquals (static_cast<int> (rig.feed.times.size()), 3);
            if (rig.feed.times.size() == 3)
            {
                // Se oye 480 muestras después de pedirla, y lo que entra llegó 96 muestras antes.
                expectWithinAbsoluteError (rig.feed.times[0], 1000.0 + 480.0 / rate - (480.0 + 96.0) / rate, 1.0e-9);
                expectWithinAbsoluteError (rig.feed.times[2] - rig.feed.times[0], 2.0 * block / rate, 1.0e-9);
            }
            expectEquals (rig.feed.deviceRate, rate);
        }

        beginTest (utf8 ("La entrada entregada es la misma con plugin, volumen 0 y la canción sonando"));
        {
            const auto delivered = [] (bool withPlugin, float volume, bool playing)
            {
                Rig rig;
                if (withPlugin)
                    rig.engine.setPlugin (std::make_unique<Silencer>());
                rig.engine.setListening (true);
                rig.engine.setVolume (volume);
                rig.engine.setMasterVolume (volume);
                rig.engine.song().load ({ 4.0, { { false, 1.0, { { 0.0, 2.0, 60, 100, 27 } } } }, {} });
                if (playing)
                    rig.engine.song().send ({ 1000.0, true, 0.0, {}, std::nullopt, 1.0 });
                rig.run (40);
                return rig.feed.samples;
            };
            const auto plain = delivered (false, 0.5f, false);
            expectEquals (static_cast<int> (plain.size()), 40 * block);
            expectEquals (plain.size() > 1 ? plain[1] : 0.0f, 0.001f);
            expect (delivered (true, 0.5f, false) == plain, "con plugin");
            expect (delivered (false, 0.0f, false) == plain, "con volumen 0");
            expect (delivered (true, 1.0f, true) == plain, utf8 ("con la canción"));
        }

        beginTest (utf8 ("Entrega los trozos de canción con su hora, seguidos y a su velocidad"));
        {
            Rig rig;
            rig.engine.setListening (true);
            rig.engine.song().load ({ 4.0, {}, {} });
            rig.engine.song().send ({ 1000.01, true, 1.0, {}, std::nullopt, 0.5 });
            rig.run (10);
            expectEquals (static_cast<int> (rig.feed.chunks.size()), 10);
            if (rig.feed.chunks.size() == 10)
            {
                const auto& first = rig.feed.chunks.front();
                const auto& last = rig.feed.chunks.back();
                expectWithinAbsoluteError (first.time, 1000.01, 1.0 / rate);
                expectWithinAbsoluteError (first.from, 1.0, 1.0e-6);
                expectWithinAbsoluteError (first.speed, 0.5, 1.0e-9);
                expectWithinAbsoluteError (last.to, 1.0 + 0.5 * 10 * block / rate, 1.0e-4);
                expectWithinAbsoluteError (rig.feed.chunks[1].from, first.to, 1.0e-9);
            }
        }

        beginTest (utf8 ("Con la guitarra apagada no entrega nada"));
        {
            Rig rig;
            rig.engine.song().load ({ 4.0, {}, {} });
            rig.engine.song().send ({ 1000.01, true, 0.0, {}, std::nullopt, 1.0 });
            rig.run (10);
            expect (rig.feed.samples.empty() && rig.feed.chunks.empty());
        }

        beginTest (utf8 ("Con cada trozo anuncia los 150 ms que vienen detrás, sin cambiar los trozos"));
        {
            Rig rig;
            rig.engine.setListening (true);
            rig.engine.song().load ({ 4.0, {}, {} });
            rig.engine.song().send ({ 1000.01, true, 1.0, {}, std::nullopt, 1.0 });
            rig.run (10);
            expectEquals (static_cast<int> (rig.feed.chunks.size()), 10);
            expectEquals (static_cast<int> (rig.feed.coming.size()), 10);
            if (rig.feed.chunks.size() == 10 && rig.feed.coming.size() == 10)
            {
                const auto& chunk = rig.feed.chunks.back();
                const auto& next = rig.feed.coming.back();
                expectWithinAbsoluteError (next.from, chunk.to, 1.0e-6);
                expectWithinAbsoluteError (next.to, chunk.to + 0.15, 1.0e-6);
                expectWithinAbsoluteError (next.time, chunk.time + (chunk.to - chunk.from), 1.0e-6);
            }
            expectEquals (rig.operations, 0);
        }

        beginTest (utf8 ("Batería: con la guitarra apagada, quien pide la canción la recibe con sus adelantos, y no la entrada"));
        {
            Rig rig;
            rig.feed.wants = true;
            rig.engine.song().load ({ 4.0, {}, {} });
            rig.engine.song().send ({ 1000.01, true, 0.0, {}, std::nullopt, 1.0 });
            rig.run (10);
            expectEquals (static_cast<int> (rig.feed.chunks.size()), 10);
            expectEquals (static_cast<int> (rig.feed.coming.size()), 10);
            expect (rig.feed.samples.empty());
            expectEquals (rig.operations, 0);
        }

        beginTest (utf8 ("Batería: cada bloque dice la hora de lo que se oye, también con la canción parada"));
        {
            Rig rig;
            rig.feed.wants = true;
            rig.run (3);
            expectEquals (static_cast<int> (rig.feed.heard.size()), 3);
            if (rig.feed.heard.size() == 3)
                // El primer bloque se oye 480 muestras después de pedirlo, y el reloj del test no avanza.
                expectWithinAbsoluteError (rig.feed.heard[0], 1000.0, 1.0e-9);
        }

        beginTest (utf8 ("El callback no pide ni libera memoria al entregar"));
        {
            Rig rig;
            rig.engine.setListening (true);
            rig.engine.song().load ({ 4.0, {}, {} });
            rig.engine.song().send ({ 1000.01, true, 0.0, {}, std::nullopt, 1.0 });
            rig.run (20);
            expect (! rig.feed.chunks.empty());
            expectEquals (rig.operations, 0);
        }
    }
};

NoteFeedTests noteFeedTests;
}
