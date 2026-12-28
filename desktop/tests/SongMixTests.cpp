#include "AudioEngine.h"
#include "FakeAudioDevice.h"
#include "FakeHardware.h"
#include "FakeSynth.h"
#include "MemoryCounter.h"
#include "SongPlayer.h"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <functional>
#include <limits>
#include <memory>
#include <optional>
#include <thread>
#include <vector>

// La canción, los clics y el instrumento juntos, en la salida del motor.
namespace
{
using namespace trastazo;
using fakes::utf8;
using Call = FakeSynths::Call;

constexpr double clockStart = 1000.0;
// Lo que se baja la mezcla de las pistas. Se ajusta de oído: si cambia, solo se toca aquí.
constexpr float trackMargin = FakeSynths::trackMargin;
constexpr float tolerance = 1.0e-5f;

const std::vector<int> regular { 64 };
const std::vector<int> irregular { 1, 480, 37, 512, 3, 129, 64, 7 };

/** Lo que da en la salida una nota de ese tono, con todo al 100 %. */
float levelOf (int key) { return trackMargin * FakeSynths::levelOf (key); }

SongTrack track (std::vector<SongNote> notes, double gain = 1.0) { return { 0, false, gain, std::move (notes) }; }
SongTrack longNote (int key, double gain = 1.0) { return track ({ { 0.0, 20.0, key, 100 } }, gain); }

std::vector<SongClick> clicksEveryHalfSecond()
{
    std::vector<SongClick> clicks;
    for (int i = 0; i < 40; ++i)
        clicks.push_back ({ i * 0.5, i % 4 == 0 });
    return clicks;
}

/** El motor con sintetizadores falsos. Pide bloques seguidos, como el aparato, y guarda lo que
    sale. Empieza con todos los volúmenes al 100 %. */
class Rig
{
public:
    explicit Rig (std::vector<SongTrack> tracks, std::vector<SongClick> clicks = {},
                  std::vector<int> blockSizes = regular, double newSampleRate = 48000.0)
        : sampleRate (newSampleRate), sizes (std::move (blockSizes)),
          device (sampleRate, *std::max_element (sizes.begin(), sizes.end()))
    {
        engine.setMasterVolume (1.0f);
        engine.setVolume (1.0f);
        engine.song().setMetronomeVolume (1.0f);
        engine.audioDeviceAboutToStart (&device);
        engine.song().load ({ 24.0, std::move (tracks), std::move (clicks) });
    }

    /** Desde el principio de la canción, en el segundo 1000,0. */
    void play (CountIn countIn = {}) { engine.song().send ({ clockStart, true, 0.0, countIn, std::nullopt, 1.0 }); }

    /** Enciende el instrumento, con una señal constante. */
    void playGuitar (float level)
    {
        guitar = level;
        engine.setListening (true);
    }

    std::int64_t sampleAt (double time) const { return std::llround ((time - clockStart) * sampleRate); }

    void runBlock (int size)
    {
        const std::vector<float> input (static_cast<std::size_t> (size), guitar.value_or (0.0f));
        // Con basura, para notar lo que el motor no escribe.
        std::vector<float> left (input.size(), 99.0f), right (input.size(), 99.0f);
        const float* const inputs[] { input.data() };
        float* const outputs[] { left.data(), right.data() };
        {
            const CountedCallback counted;
            engine.audioDeviceIOCallbackWithContext (inputs, guitar.has_value() ? 1 : 0, outputs, 2, size, {});
        }
        memory += memoryOperations;
        sameInBoth = sameInBoth && left == right;
        output.insert (output.end(), left.begin(), left.end());
    }

    void runUntil (double time)
    {
        for (auto left = sampleAt (time) - samples(); left > 0; left = sampleAt (time) - samples())
            runBlock (static_cast<int> (std::min<std::int64_t> (sizes[nextSize++ % sizes.size()], left)));
    }

    std::int64_t samples() const { return static_cast<std::int64_t> (output.size()); }
    float valueAt (std::int64_t sample) const { return output.at (static_cast<std::size_t> (sample)); }

    /** Si todas las muestras de ese rato valen lo mismo. */
    bool isConstant (float level, double from, double to) const
    {
        for (auto i = sampleAt (from); i < sampleAt (to); ++i)
            if (! (std::abs (valueAt (i) - level) <= tolerance))
                return false;
        return true;
    }

    float peak (double from, double to) const
    {
        float found = 0.0f;
        for (auto i = sampleAt (from); i < sampleAt (to); ++i)
            found = std::max (found, std::abs (valueAt (i)));
        return found;
    }

    float largestStep (double from, double to) const
    {
        float found = 0.0f;
        for (auto i = sampleAt (from) + 1; i < sampleAt (to); ++i)
            found = std::max (found, std::abs (valueAt (i) - valueAt (i - 1)));
        return found;
    }

    /** Lo que ningún uso debe romper. Devuelve el primer problema, o vacío. */
    juce::String problem() const
    {
        if (memory != 0)
            return "el hilo de audio pide o libera memoria";
        if (const auto* misuse = synths.problem.load())
            return utf8 (misuse);
        return sameInBoth ? juce::String() : juce::String ("los dos canales no son iguales");
    }

    const double sampleRate;
    FakeSynths synths; // antes que el motor: tiene que durar más
    AudioEngine engine { [] { return clockStart; }, synths.factory() };
    /** Sin valor, no hay entrada. */
    std::optional<float> guitar = 0.0f;
    std::vector<float> output;

private:
    const std::vector<int> sizes;
    std::size_t nextSize = 0;
    fakes::FakeAudioDevice device;
    int memory = 0;
    bool sameInBoth = true;
};

/** Algo que se cambia con la canción en marcha. */
struct Change
{
    juce::String name;
    std::function<void (AudioEngine&)> apply;
    std::function<void (AudioEngine&)> undo;
};

Change trackVolume() { return { "volumen de la pista", [] (auto& e) { e.song().setTrackVolume (0, 0.0f); }, [] (auto& e) { e.song().setTrackVolume (0, 1.0f); } }; }
Change trackEnabled() { return { "pista desactivada", [] (auto& e) { e.song().setTrackEnabled (0, false); }, [] (auto& e) { e.song().setTrackEnabled (0, true); } }; }
Change instrumentVolume() { return { "volumen del instrumento", [] (auto& e) { e.setVolume (0.0f); }, [] (auto& e) { e.setVolume (1.0f); } }; }
Change masterVolume() { return { "volumen principal", [] (auto& e) { e.setMasterVolume (0.0f); }, [] (auto& e) { e.setMasterVolume (1.0f); } }; }
Change metronomeVolume() { return { utf8 ("volumen del metrónomo"), [] (auto& e) { e.song().setMetronomeVolume (0.0f); }, [] (auto& e) { e.song().setMetronomeVolume (1.0f); } }; }
Change metronomeOn() { return { utf8 ("metrónomo apagado"), [] (auto& e) { e.song().setMetronomeOn (false); }, [] (auto& e) { e.song().setMetronomeOn (true); } }; }

std::unique_ptr<fakes::FakePlugin> plugin (float gain)
{
    return std::make_unique<fakes::FakePlugin> (std::make_shared<fakes::PluginInstance>(),
                                                fakes::InstalledPlugin { "falso", "Falso", "VST3", gain, {}, true },
                                                std::make_shared<const juce::AudioProcessor*> (nullptr));
}

class SongMixTests final : public juce::UnitTest
{
public:
    SongMixTests() : juce::UnitTest (utf8 ("AudioEngine: mezcla de la canción"), "trastazo") {}

    void runTest() override
    {
        testTracks();
        testMetronome();
        testMaster();
        testRamps();
        testLimit();
        testWithoutInstrument();
        testSwappingPlugins();
        testLargeBlock();
    }

private:
    void testTracks()
    {
        beginTest (utf8 ("Bajar una pista, o el instrumento, a la mitad: lo demás suena igual"));
        {
            const std::vector<std::pair<std::function<void (AudioEngine&)>, float>> cases {
                { [] (auto& e) { e.song().setTrackVolume (1, 0.5f); }, levelOf (62) * 0.5f },
                { [] (auto& e) { e.setVolume (0.5f); }, 0.1f }
            };
            for (const auto& [change, difference] : cases)
            {
                Rig same (guitarAndBass(), clicksEveryHalfSecond()), lowered (guitarAndBass(), clicksEveryHalfSecond());
                for (auto* rig : { &same, &lowered })
                {
                    rig->playGuitar (0.2f);
                    rig->play();
                    rig->runUntil (1000.4);
                }
                change (lowered.engine);
                for (auto* rig : { &same, &lowered })
                    rig->runUntil (1001.2);

                expect (same.peak (1000.5, 1000.53) > levelOf (63) + levelOf (62) + 0.2f + 0.01f, "No suena el clic");
                expectDifference (same, lowered, difference, 1000.42, 1001.2);
                expectClean (lowered);
            }
        }

        beginTest (utf8 ("El volumen de una pista se multiplica por el que trae el archivo"));
        {
            Rig rig ({ longNote (63, 0.5), longNote (62) });
            rig.play();
            rig.runUntil (1000.2);
            expect (rig.isConstant (levelOf (63) * 0.5f + levelOf (62), 1000.1, 1000.2), "No se aplica el del archivo");
            rig.engine.song().setTrackVolume (0, 0.5f);
            rig.runUntil (1000.4);
            expect (rig.isConstant (levelOf (63) * 0.25f + levelOf (62), 1000.22, 1000.4), "No se multiplican los dos");
        }

        beginTest (utf8 ("Desactivar el bajo con una nota sonando y volver a activarlo: la misma nota vuelve al 30 %, y lo demás sigue"));
        {
            Rig rig (guitarAndBass());
            rig.playGuitar (0.2f);
            rig.engine.song().setTrackVolume (1, 0.3f);
            rig.play();
            rig.runUntil (1000.5);
            rig.engine.song().setTrackEnabled (1, false);
            rig.runUntil (1001.0);
            rig.engine.song().setTrackEnabled (1, true);
            rig.runUntil (1001.5);

            const auto others = levelOf (63) + 0.2f;
            const auto bass = levelOf (62) * 0.3f;
            expect (rig.isConstant (others + bass, 1000.1, 1000.5), "No suena al 30 %");
            expect (rig.isConstant (others, 1000.52, 1001.0), "No se calla solo el bajo");
            expect (rig.isConstant (others + bass, 1001.02, 1001.5), utf8 ("La nota no vuelve como estaba"));
            expectEquals (rig.synths.count (Call::Kind::noteOn), 2, "Se vuelve a atacar la nota");
            expectClean (rig);
        }

        beginTest (utf8 ("Mover el volumen de una pista desactivada: sigue sin sonar, y al activarla suena al 60 %"));
        {
            Rig rig (guitarAndBass());
            rig.engine.song().setTrackEnabled (1, false);
            rig.play();
            rig.runUntil (1000.3);
            rig.engine.song().setTrackVolume (1, 0.6f);
            rig.runUntil (1000.6);
            rig.engine.song().setTrackEnabled (1, true);
            rig.runUntil (1000.9);
            expect (rig.isConstant (levelOf (63), 1000.02, 1000.6), "Suena desactivada");
            expect (rig.isConstant (levelOf (63) + levelOf (62) * 0.6f, 1000.62, 1000.9), "No suena al 60 %");
        }
    }

    void testMetronome()
    {
        beginTest (utf8 ("Volumen del metrónomo del 50 al 25 %: los clics de la canción y de la cuenta, a la mitad, y lo demás igual"));
        {
            Rig half (guitarAndBass(), clicksEveryHalfSecond()), quarter (guitarAndBass(), clicksEveryHalfSecond()),
                none (guitarAndBass(), clicksEveryHalfSecond());
            const auto start = [] (Rig& rig, float volume)
            {
                rig.playGuitar (0.2f);
                rig.engine.song().setMetronomeVolume (0.5f);
                rig.runUntil (1000.0);
                rig.engine.song().setMetronomeVolume (volume);
                rig.runUntil (1000.05);
                rig.engine.song().send ({ 1000.1, true, 0.0, { 4.0, 0.5, 4.0 }, std::nullopt, 1.0 });
                rig.runUntil (1003.0);
            };
            start (half, 0.5f);
            start (quarter, 0.25f);
            start (none, 0.0f);

            expect (none.isConstant (0.2f, 1000.05, 1002.09), utf8 ("Suena algo más que el instrumento en la cuenta"));
            expect (none.isConstant (0.2f + levelOf (63) + levelOf (62), 1002.11, 1003.0), utf8 ("Al 0 % se oye algún clic, o falta algo"));
            for (const auto& [from, to] : { std::pair (1000.1, 1002.09), std::pair (1002.11, 1003.0) })
            {
                float loudest = 0.0f, error = 0.0f;
                for (auto i = half.sampleAt (from); i < half.sampleAt (to); ++i)
                {
                    const auto click = half.valueAt (i) - none.valueAt (i);
                    loudest = std::max (loudest, std::abs (click));
                    error = std::max (error, std::abs (quarter.valueAt (i) - none.valueAt (i) - click * 0.5f));
                }
                expect (loudest > 0.01f, "No hay clics");
                expect (error <= tolerance, "Los clics no suenan a la mitad");
            }
            expectClean (quarter);
        }

        beginTest (utf8 ("Mover el volumen con el metrónomo apagado no lo enciende"));
        {
            Rig rig ({ longNote (63) }, clicksEveryHalfSecond());
            rig.engine.song().setMetronomeOn (false);
            rig.engine.song().setMetronomeVolume (0.2f);
            rig.play();
            rig.runUntil (1000.4);
            rig.engine.song().setMetronomeVolume (0.8f);
            rig.runUntil (1001.6);
            expect (rig.isConstant (levelOf (63), 1000.02, 1001.6), "Suena un clic");
        }

        beginTest (utf8 ("Todas las pistas desactivadas y la guitarra apagada: solo suenan los clics"));
        {
            Rig muted (guitarAndBass(), clicksEveryHalfSecond()), onlyClicks ({}, clicksEveryHalfSecond());
            muted.guitar = 0.8f;
            muted.engine.song().setTrackEnabled (0, false);
            muted.engine.song().setTrackEnabled (1, false);
            for (auto* rig : { &muted, &onlyClicks })
            {
                rig->runUntil (1000.05);
                rig->engine.song().send ({ 1000.1, true, 0.0, {}, std::nullopt, 1.0 });
                rig->runUntil (1001.7);
            }
            expect (muted.peak (1000.1, 1000.15) > 0.01f, "No suenan los clics");
            expectDifference (muted, onlyClicks, 0.0f, 1000.05, 1001.7);
        }
    }

    void testMaster()
    {
        beginTest (utf8 ("Principal a la mitad, sin plugin, con el instrumento al 50 % y la canción en pausa: de 0,4 a 0,2"));
        {
            Rig rig (guitarAndBass(), clicksEveryHalfSecond());
            rig.playGuitar (0.8f);
            rig.engine.setVolume (0.5f);
            rig.runUntil (1000.2);
            rig.engine.setMasterVolume (0.5f);
            rig.runUntil (1000.4);
            expect (rig.isConstant (0.4f, 1000.1, 1000.2), "Al 100 % no sale 0,4");
            expect (rig.isConstant (0.2f, 1000.22, 1000.4), "Al 50 % no sale 0,2");
        }

        beginTest (utf8 ("Principal a cero y de vuelta: a 0 no suena nada y la canción avanza; al subirlo, todo suena como antes"));
        {
            const auto tracks = []
            {
                return std::vector { longNote (63), track ({ { 0.0, 0.7, 62, 100 }, { 0.8, 0.5, 61, 100 }, { 1.4, 0.3, 62, 100 } }) };
            };
            Rig untouched (tracks(), clicksEveryHalfSecond()), muted (tracks(), clicksEveryHalfSecond());
            for (auto* rig : { &untouched, &muted })
            {
                rig->playGuitar (0.2f);
                rig->engine.setVolume (0.8f);
                rig->engine.song().setTrackVolume (1, 0.3f);
                rig->engine.song().setMetronomeVolume (0.5f);
                rig->play();
                rig->runUntil (1000.4);
            }
            muted.engine.setMasterVolume (0.0f);
            muted.runUntil (1001.2);
            muted.engine.setMasterVolume (1.0f);
            muted.runUntil (1002.2);
            untouched.runUntil (1002.2);

            expectDifference (untouched, muted, 0.0f, 1000.0, 1000.4);
            expectEquals (muted.peak (1000.42, 1001.2), 0.0f, "Suena algo a 0");
            expectDifference (untouched, muted, 0.0f, 1001.22, 1002.2);
            expectClean (muted);
        }
    }

    void testRamps()
    {
        beginTest (utf8 ("Del 100 al 0 % y de vuelta con una señal de 1,0: listo a los 20 ms y ninguna muestra salta más de 0,01"));
        for (const auto rate : { 44100.0, 48000.0 })
            for (const auto& sizes : { regular, irregular })
                for (const auto& change : { trackVolume(), trackEnabled(), instrumentVolume(), masterVolume() })
                {
                    // La señal es la pista o el instrumento; con el principal, la pista.
                    const auto isInstrument = change.name == instrumentVolume().name;
                    Rig rig (isInstrument ? std::vector<SongTrack>() : std::vector { longNote (66) }, {}, sizes, rate);
                    if (isInstrument)
                        rig.playGuitar (1.0f);
                    rig.play();
                    rig.runUntil (1000.2);
                    change.apply (rig.engine);
                    rig.runUntil (1000.4);
                    change.undo (rig.engine);
                    rig.runUntil (1000.6);
                    // Y sin esperar a que acabe una rampa.
                    change.apply (rig.engine);
                    rig.runUntil (1000.604);
                    change.undo (rig.engine);
                    rig.runUntil (1000.8);

                    expect (rig.isConstant (1.0f, 1000.1, 1000.2), change.name + utf8 (": la señal no es de 1,0"));
                    expectEquals (rig.peak (1000.22, 1000.4), 0.0f, change.name + ": no hay silencio a los 20 ms");
                    expect (rig.isConstant (1.0f, 1000.42, 1000.6), change.name + ": no vuelve en 20 ms");
                    expect (rig.isConstant (1.0f, 1000.63, 1000.8), change.name + ": no vuelve tras una rampa a medias");
                    expectLessOrEqual (rig.largestStep (1000.1, 1000.8), 0.01f, change.name + ": salta");
                    expectClean (rig);
                }

        beginTest (utf8 ("En mitad de un clic: a los 20 ms hay silencio, y su volumen baja poco a poco"));
        for (const auto& sizes : { regular, irregular })
            for (const auto& change : { metronomeVolume(), metronomeOn(), masterVolume() })
            {
                Rig whole ({}, clicksEveryHalfSecond(), sizes), faded ({}, clicksEveryHalfSecond(), sizes);
                for (auto* rig : { &whole, &faded })
                {
                    rig->play();
                    rig->runUntil (1000.505);
                }
                change.apply (faded.engine);
                for (auto* rig : { &whole, &faded })
                    rig->runUntil (1001.2);

                expect (whole.peak (1000.525, 1000.53) > 0.0f, utf8 ("El clic dura demasiado poco para este test"));
                expectDifference (whole, faded, 0.0f, 1000.0, 1000.505);
                expectEquals (faded.peak (1000.525, 1001.2), 0.0f, change.name + ": no hay silencio a los 20 ms");
                expectLessOrEqual (largestGainStep (whole, faded, 1000.5, 1000.529), 0.01f, change.name + ": salta");
                expectClean (faded);
            }
    }

    void testLimit()
    {
        beginTest (utf8 ("Muchas pistas, clics y guitarra a la vez: la salida no pasa de 1 ni baja de -1"));
        for (const auto guitar : { 1.0f, -9.0f })
        {
            Rig rig (std::vector<SongTrack> (4, longNote (66)), clicksEveryHalfSecond());
            rig.playGuitar (guitar);
            rig.play();
            rig.runUntil (1001.0);
            expectLessOrEqual (rig.peak (1000.0, 1001.0), 1.0f);
            expect (rig.isConstant (guitar > 0.0f ? 1.0f : -1.0f, 1000.6, 1001.0), "No llega al tope");
            expectClean (rig);
        }

        beginTest (utf8 ("El tope se aplica después del principal: una mezcla de 2 al 25 % da 0,5"));
        for (const auto isGuitar : { false, true })
        {
            Rig rig (isGuitar ? std::vector<SongTrack>() : std::vector<SongTrack> (2, longNote (66)));
            if (isGuitar)
                rig.playGuitar (2.0f);
            rig.engine.setMasterVolume (0.25f);
            rig.play();
            rig.runUntil (1000.3);
            expect (rig.isConstant (0.5f, 1000.1, 1000.3), isGuitar ? "Con la guitarra" : "Con las pistas");
        }
    }

    void testWithoutInstrument()
    {
        beginTest (utf8 ("Si el plugin falla, está ocupado, no hay entrada o la guitarra está apagada, la canción sigue sonando"));

        // Tiene ocupado el plugin desde otro hilo, como cuando se abre su ventana.
        struct BusyPlugin
        {
            explicit BusyPlugin (juce::AudioProcessor& processor)
                : thread ([this, &processor]
                  {
                      const juce::ScopedLock busy (processor.getCallbackLock());
                      locked = true;
                      while (! finished)
                          std::this_thread::yield();
                  })
            {
                while (! locked)
                    std::this_thread::yield();
            }
            ~BusyPlugin() { finished = true; thread.join(); }

            std::atomic<bool> locked { false }, finished { false };
            std::thread thread;
        };

        std::unique_ptr<BusyPlugin> busy;
        const std::vector<std::pair<juce::String, std::function<void (Rig&)>>> cases {
            { utf8 ("el plugin no da un sonido válido"), [] (Rig& rig) { rig.engine.setPlugin (plugin (std::numeric_limits<float>::quiet_NaN())); } },
            { "plugin suspendido", [] (Rig& rig) { rig.engine.getPlugin()->suspendProcessing (true); } },
            { "plugin ocupado", [&busy] (Rig& rig) { busy = std::make_unique<BusyPlugin> (*rig.engine.getPlugin()); } },
            { "sin entrada", [] (Rig& rig) { rig.guitar.reset(); } },
            { "guitarra apagada", [] (Rig& rig) { rig.engine.setListening (false); } }
        };

        for (const auto& [situation, breakIt] : cases)
        {
            Rig rig ({ longNote (63), track ({ { 0.8, 0.4, 62, 100 } }) });
            expect (rig.engine.setPlugin (plugin (0.5f)));
            rig.playGuitar (0.4f);
            rig.play();
            rig.runUntil (1000.4);
            breakIt (rig);
            rig.runUntil (1001.5);
            busy.reset();

            expect (rig.isConstant (levelOf (63) + 0.2f, 1000.1, 1000.4), situation + ": antes no suenan las dos cosas");
            expect (rig.isConstant (levelOf (63), 1000.42, 1000.799), situation + utf8 (": falta la canción o sobra el instrumento"));
            expect (rig.isConstant (levelOf (63) + levelOf (62), 1000.801, 1001.199), situation + ": la nota siguiente no suena en su sitio");
            expect (rig.isConstant (levelOf (63), 1001.201, 1001.5), situation + ": la nota siguiente no acaba en su sitio");
            expectClean (rig);
        }
    }

    void testSwappingPlugins()
    {
        beginTest (utf8 ("Mientras se cambia de plugin, la canción no se corta ni un bloque"));
        {
            Rig rig ({ track ({ { 0.0, 3600.0, 63, 100 } }) });
            rig.engine.song().load ({ 3600.0, { track ({ { 0.0, 3600.0, 63, 100 } }) }, {} });
            rig.playGuitar (0.0f);
            rig.play();
            rig.runUntil (1000.1);

            std::atomic<bool> finished { false };
            std::atomic<int> blocks { 0 }, wrongBlocks { 0 };
            std::thread audio ([&]
            {
                while (! finished)
                {
                    rig.output.clear();
                    rig.runBlock (64);
                    const auto isRight = [] (float sample) { return std::abs (sample - levelOf (63)) <= tolerance; };
                    if (! std::all_of (rig.output.begin(), rig.output.end(), isRight))
                        ++wrongBlocks;
                    ++blocks;
                }
            });
            for (int i = 0; i < 3000; ++i)
                rig.engine.setPlugin (i % 3 == 0 ? nullptr : plugin (0.5f));
            finished = true;
            audio.join();

            expect (blocks > 100, utf8 ("El audio casi no ha corrido"));
            expectEquals (wrongBlocks.load(), 0, utf8 ("Bloques sin la canción"));
            expectClean (rig);
        }
    }

    void testLargeBlock()
    {
        beginTest (utf8 ("Un bloque mayor que el preparado sale en silencio, y después la canción sigue en su sitio"));
        {
            Rig rig ({ longNote (63), track ({ { 0.5, 0.2, 62, 100 } }) });
            rig.playGuitar (0.2f);
            rig.play();
            rig.runUntil (1000.2);
            const auto before = rig.samples();
            rig.runBlock (65);
            auto silent = true;
            for (auto i = before; i < before + 65; ++i)
                silent = silent && juce::exactlyEqual (rig.valueAt (i), 0.0f);
            expect (silent, "Suena algo");

            rig.runUntil (1000.9);
            const auto others = levelOf (63) + 0.2f;
            expect (rig.isConstant (others, 1000.23, 1000.499), utf8 ("No vuelve a sonar"));
            expect (rig.isConstant (others + levelOf (62), 1000.501, 1000.699), "La nota siguiente no suena en su sitio");
            expect (rig.isConstant (others, 1000.701, 1000.9), "La nota siguiente no acaba en su sitio");
            expectClean (rig);
        }
    }

    static std::vector<SongTrack> guitarAndBass() { return { longNote (63), longNote (62) }; }

    /** `a` suena siempre lo mismo por encima de `b`, muestra a muestra. */
    void expectDifference (const Rig& a, const Rig& b, float expected, double from, double to)
    {
        float worst = 0.0f;
        for (auto i = a.sampleAt (from); i < a.sampleAt (to); ++i)
            worst = std::max (worst, std::abs (a.valueAt (i) - b.valueAt (i) - expected));
        expect (worst <= tolerance, utf8 ("Cambia algo que debía sonar igual: se separa ") + juce::String (worst, 6));
    }

    /** Lo que cambia por muestra la ganancia de `faded`. Se salta los pasos por cero del clic. */
    static float largestGainStep (const Rig& whole, const Rig& faded, double from, double to)
    {
        float largest = 0.0f;
        auto previous = std::optional<std::pair<std::int64_t, float>>();
        const auto audible = whole.peak (from, to) * 0.02f;
        for (auto i = whole.sampleAt (from); i < whole.sampleAt (to); ++i)
        {
            if (std::abs (whole.valueAt (i)) < audible)
                continue;
            const auto gain = faded.valueAt (i) / whole.valueAt (i);
            if (previous.has_value())
                largest = std::max (largest, std::abs (gain - previous->second) / static_cast<float> (i - previous->first));
            previous = { i, gain };
        }
        return largest;
    }

    void expectClean (const Rig& rig)
    {
        const auto problem = rig.problem();
        expect (problem.isEmpty(), problem);
    }
};

SongMixTests songMixTests;
}
