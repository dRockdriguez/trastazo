#include "FakeSynth.h"
#include "MemoryCounter.h"
#include "SongPlayer.h"

#include <juce_audio_utils/juce_audio_utils.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <future>
#include <optional>
#include <thread>
#include <utility>
#include <vector>

namespace
{
using namespace trastazo;
using Call = FakeSynths::Call;

constexpr double clockStart = 1000.0;
// Lo que se baja la mezcla de las pistas. Se ajusta de oído: si cambia, solo se toca aquí.
constexpr float trackMargin = FakeSynths::trackMargin;
constexpr CountIn noCountIn {};
constexpr CountIn fourBeats { 4.0, 0.5, 4.0 };

const std::vector<int> regular { 64 };
const std::vector<int> irregular { 1, 480, 37, 512, 3, 129, 64, 1024, 7 };

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

SongTrack track (std::vector<SongNote> notes) { return { false, 1.0, std::move (notes) }; }

constexpr int clean = 27;
constexpr int distortion = 30;
constexpr int fingerBass = 33;

/** 4 compases de 4/4 a 120, con una negra en cada pulso: limpia, y con distorsión desde el
    compás 3. El tono dice el compás: 60 en el 1, 61 en el 2... */
SongTrack changingGuitar()
{
    std::vector<SongNote> notes;
    for (int beat = 0; beat < 16; ++beat)
        notes.push_back ({ beat * 0.5, 0.4, 60 + beat / 4, 100, beat < 8 ? clean : distortion });
    return track (std::move (notes));
}

SetTransport play (double startsAt, double seconds, double speed = 1.0)
{
    return { startsAt, true, seconds, noCountIn, std::nullopt, speed };
}

SetTransport playLoop (double startsAt, double seconds, Loop loop)
{
    return { startsAt, true, seconds, noCountIn, loop, 1.0 };
}

SetTransport playCounting (double startsAt, double seconds, CountIn countIn, double speed = 1.0)
{
    return { startsAt, true, seconds, countIn, std::nullopt, speed };
}

SetTransport pause (double startsAt, double seconds)
{
    return { startsAt, false, seconds, noCountIn, std::nullopt, 1.0 };
}

/** Un clic cada medio segundo, fuerte uno de cada cuatro. */
std::vector<SongClick> clicksUntil (double end)
{
    std::vector<SongClick> clicks;
    for (int i = 0; i * 0.5 < end; ++i)
        clicks.push_back ({ i * 0.5, i % 4 == 0 });
    return clicks;
}

struct Heard
{
    double time = 0.0;
    bool strong = false;
};

/** El reproductor con sintetizadores falsos. Pide bloques seguidos, como el aparato, y guarda lo
    que sale. La hora se controla a mano. */
class Rig
{
public:
    explicit Rig (std::vector<int> blockSizes = irregular, double newSampleRate = 48000.0)
        : sampleRate (newSampleRate), sizes (std::move (blockSizes))
    {
        player.setMetronomeVolume (1.0f);
    }

    /** Con el metrónomo apagado, para que solo se oigan las notas. */
    static std::unique_ptr<Rig> withNotes (std::vector<SongTrack> tracks, std::vector<int> blockSizes = irregular,
                                           double newSampleRate = 48000.0)
    {
        auto rig = std::make_unique<Rig> (std::move (blockSizes), newSampleRate);
        rig->player.setMetronomeOn (false);
        rig->open();
        rig->player.load ({ 24.0, std::move (tracks), {} });
        return rig;
    }

    static std::unique_ptr<Rig> withClicks (std::vector<SongClick> clicks, std::vector<int> blockSizes = irregular)
    {
        auto rig = std::make_unique<Rig> (std::move (blockSizes));
        rig->open();
        rig->player.load ({ 24.0, {}, std::move (clicks) });
        return rig;
    }

    void open() { player.prepare (sampleRate, *std::max_element (sizes.begin(), sizes.end())); }

    std::int64_t sampleAt (double time) const { return std::llround ((time - clockStart) * sampleRate); }

    void runBlock (int size)
    {
        juce::AudioBuffer<float> buffer (2, size);
        buffer.clear();
        {
            const CountedCallback counted;
            player.addTo (buffer, size, clockStart + static_cast<double> (samples) / sampleRate);
        }
        memory += memoryOperations;
        samples += size;
        if (! recording)
            return;

        output.insert (output.end(), buffer.getReadPointer (0), buffer.getReadPointer (0) + size);
        for (int i = 0; i < size; ++i)
            sameInBoth = sameInBoth && juce::exactlyEqual (buffer.getSample (0, i), buffer.getSample (1, i));
    }

    void runUntil (double time)
    {
        while (samples < sampleAt (time))
            runBlock (static_cast<int> (std::min<std::int64_t> (sizes[nextSize++ % sizes.size()], sampleAt (time) - samples)));
    }

    /** Un hueco sin aparato: pasa el tiempo sin que nadie pida bloques. */
    void skipUntil (double time)
    {
        samples = sampleAt (time);
        output.resize (static_cast<std::size_t> (samples), 0.0f);
    }

    float valueAt (std::int64_t sample) const
    {
        return sample >= 0 && sample < static_cast<std::int64_t> (output.size()) ? output[static_cast<std::size_t> (sample)] : 0.0f;
    }

    /** Un bit por cada tono que suena entero, desde el 60; -1 si alguno está a medio apagar. */
    int keysAt (std::int64_t sample) const
    {
        const auto level = valueAt (sample) / trackMargin / FakeSynths::levelOf (60);
        return std::abs (level - std::round (level)) < 0.001f ? static_cast<int> (std::lround (level)) : -1;
    }

    float peak (double from, double to) const
    {
        float found = 0.0f;
        for (auto i = sampleAt (from); i < sampleAt (to); ++i)
            found = std::max (found, std::abs (valueAt (i)));
        return found;
    }

    /** El mayor salto entre dos muestras seguidas. */
    float largestStep (double from, double to) const
    {
        float found = 0.0f;
        for (auto i = sampleAt (from); i < sampleAt (to); ++i)
            found = std::max (found, std::abs (valueAt (i + 1) - valueAt (i)));
        return found;
    }

    /** Los clics oídos, con su hora. Para usar sin notas. */
    std::vector<Heard> clicks() const
    {
        std::vector<Heard> found;
        const auto apart = static_cast<std::int64_t> (0.005 * sampleRate);
        auto last = -2 * apart;
        for (std::int64_t i = 0; i < static_cast<std::int64_t> (output.size()); ++i)
            if (std::abs (valueAt (i)) > 1.0e-4f)
            {
                if (i - last > apart)
                    found.push_back ({ clockStart + static_cast<double> (i) / sampleRate, frequencyAt (i) > 1250.0 });
                last = i;
            }
        return found;
    }

    /** La de los primeros 10 ms desde una muestra, por sus pasos por cero. */
    double frequencyAt (std::int64_t sample) const
    {
        int crossings = 0;
        const auto count = static_cast<std::int64_t> (0.010 * sampleRate);
        for (auto i = sample; i < sample + count; ++i)
            crossings += (valueAt (i) > 0.0f) != (valueAt (i + 1) > 0.0f) ? 1 : 0;
        return crossings / 0.020;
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

    FakeSynths synths; // antes que el reproductor: tiene que durar más
    SongPlayer player { synths.factory() };
    const double sampleRate;
    std::vector<float> output;
    /** Falso para no guardar lo que sale. */
    bool recording = true;

private:
    const std::vector<int> sizes;
    std::size_t nextSize = 0;
    std::int64_t samples = 0;
    int memory = 0;
    bool sameInBoth = true;
};

class SongPlayerTests final : public juce::UnitTest
{
public:
    SongPlayerTests() : juce::UnitTest ("SongPlayer", "trastazo") {}

    void runTest() override
    {
        testNotes();
        testRepeatedKeys();
        testCuts();
        testLoops();
        testSoundChanges();
        testSpeed();
        testLateAndGaps();
        testEnd();
        testLoading();
        testBusy();
        testLostOrders();
        testSongClicks();
        testMetronomeButton();
        testCountIn();
    }

private:
    void testNotes()
    {
        beginTest (utf8 ("Primera nota y siguientes: cada una suena entera, en su muestra"));
        for (const auto rate : { 44100.0, 48000.0 })
            for (const auto& sizes : { regular, irregular, std::vector<int> { 4096 } })
            {
                const auto rig = Rig::withNotes ({ track ({ { 0.0, 0.25, 60, 90 }, { 0.5, 1.0, 61, 91 } }),
                                                   track ({ { 0.333, 0.5, 62, 92 }, { 9.0 / 7.0, 0.1, 63, 93 } }) },
                                                 sizes, rate);
                rig->player.send (play (1000.1, 0.0));
                rig->runUntil (1002.0);

                expectNote (*rig, 60, 1000.1, 1000.35);
                expectNote (*rig, 61, 1000.6, 1001.6);
                expectNote (*rig, 62, 1000.433, 1000.933);
                expectNote (*rig, 63, 1000.1 + 9.0 / 7.0, 1000.2 + 9.0 / 7.0);
                expectEquals (rig->synths.count (Call::Kind::noteOn), 4);
                for (std::size_t i = 0; i < rig->synths.size; ++i)
                    if (const auto& call = rig->synths.calls[i]; call.kind == Call::Kind::noteOn)
                    {
                        expectEquals (call.velocity, call.key + 30, "Otra intensidad");
                        expectEquals (call.synth, call.key < 62 ? 0 : 1, "Suena en otra pista");
                    }
                expectClean (*rig);
            }

        beginTest ("Una nota que empieza y acaba en el mismo bloque dura lo suyo");
        {
            const auto rig = Rig::withNotes ({ track ({ { 0.1, 0.002, 60, 100 }, { 0.103, 0.002, 61, 100 } }) }, { 4096 });
            rig->player.send (play (1000.0, 0.0));
            rig->runUntil (1000.5);
            expectNote (*rig, 60, 1000.1, 1000.102);
            expectNote (*rig, 61, 1000.103, 1000.105);
            expectClean (*rig);
        }

        beginTest (utf8 ("Una nota sin duración no se queda sonando"));
        {
            const auto rig = Rig::withNotes ({ track ({ { 0.1, 0.0, 60, 100 } }) });
            rig->player.send (play (1000.0, 0.0));
            rig->runUntil (1000.5);
            expectEquals (rig->synths.count (Call::Kind::noteOn), 1);
            expectEquals (rig->keysAt (rig->sampleAt (1000.11)), 0);
            expectClean (*rig);
        }

        beginTest ("Se suma a lo que ya hay en el buffer y no toca lo que queda fuera del bloque");
        {
            const auto rig = Rig::withNotes ({ track ({ { 0.0, 1.0, 60, 100 } }) });
            rig->player.send (play (1000.0, 0.0));
            juce::AudioBuffer<float> buffer (2, 1024);
            for (int channel = 0; channel < 2; ++channel)
                juce::FloatVectorOperations::fill (buffer.getWritePointer (channel), 0.5f, 1024);
            rig->player.addTo (buffer, 1000, 1000.0);
            for (int channel = 0; channel < 2; ++channel)
            {
                expectWithinAbsoluteError (buffer.getSample (channel, 999), 0.5f + trackMargin * FakeSynths::levelOf (60), 1.0e-6f);
                expectEquals (buffer.getSample (channel, 1000), 0.5f);
            }
        }
    }

    void testRepeatedKeys()
    {
        beginTest ("Dos notas seguidas del mismo tono: la primera se apaga antes de encender la segunda");
        // 1.1 + 0.2 da un poco más que 1.3: el redondeo no puede cambiar el orden.
        for (const auto& sizes : { regular, irregular })
        {
            const auto rig = Rig::withNotes ({ track ({ { 1.1, 0.2, 60, 100 }, { 1.3, 0.4, 60, 100 } }) }, sizes);
            rig->player.send (play (1000.0, 1.0));
            rig->runUntil (1001.0);

            std::vector<Call::Kind> order;
            for (std::size_t i = 0; i < rig->synths.size; ++i)
                if (rig->synths.calls[i].kind != Call::Kind::silence)
                    order.push_back (rig->synths.calls[i].kind);
            expect (order == std::vector { Call::Kind::noteOn, Call::Kind::noteOff, Call::Kind::noteOn, Call::Kind::noteOff },
                    "No se apaga una y se enciende la otra, en ese orden");
            expectEquals (rig->keysAt (rig->sampleAt (1000.2)), 1);
            expectEquals (rig->keysAt (rig->sampleAt (1000.4)), 1);
            expectEquals (rig->keysAt (rig->sampleAt (1000.7) - 2), 1, "La segunda no dura lo suyo");
            expectEquals (rig->keysAt (rig->sampleAt (1000.7) + 1), 0, "Se queda sonando");
            expectClean (*rig);
        }

        beginTest ("El mismo tono en dos pistas: el final de una no apaga la otra");
        {
            const auto rig = Rig::withNotes ({ track ({ { 0.0, 0.2, 60, 100 } }), track ({ { 0.0, 0.6, 60, 100 } }) });
            rig->player.send (play (1000.1, 0.0));
            rig->runUntil (1001.0);
            expectEquals (rig->keysAt (rig->sampleAt (1000.2)), 2); // 1 + 1
            expectEquals (rig->keysAt (rig->sampleAt (1000.5)), 1);
            expectEquals (rig->keysAt (rig->sampleAt (1000.8)), 0);
        }
    }

    void testCuts()
    {
        beginTest ("Pausar con una nota larga: a los 20 ms hay silencio, sin chasquido, y sigue durante la pausa");
        for (const auto& sizes : { regular, irregular })
        {
            const auto rig = Rig::withNotes ({ track ({ { 0.0, 4.0, 60, 100 } }), track ({ { 1.5, 1.0, 61, 100 } }) }, sizes);
            rig->player.send (play (1000.0, 0.0));
            rig->runUntil (1000.9);
            rig->player.send (pause (1001.0, 1.0));
            rig->runUntil (1006.0);

            expectEquals (rig->keysAt (rig->sampleAt (1001.0) - 2), 1);
            expectEquals (rig->peak (1001.02, 1006.0), 0.0f, "Suena en pausa");
            expect (rig->largestStep (1000.9, 1001.1) < trackMargin * FakeSynths::levelOf (60) / 100.0f, "Se corta de golpe");
            expectClean (*rig);
        }

        beginTest ("Reanudar a mitad de una nota: no suena hasta la siguiente");
        {
            const auto rig = Rig::withNotes ({ track ({ { 0.0, 4.0, 60, 100 }, { 1.5, 0.5, 61, 100 } }) });
            rig->player.send (play (1000.1, 1.0));
            rig->runUntil (1001.5);
            expectEquals (rig->peak (1000.0, 1000.59), 0.0f, "Suena una nota empezada");
            expectNote (*rig, 61, 1000.6, 1001.1);
        }

        beginTest (utf8 ("Saltar y volver al principio: del acorde no queda nada a los 20 ms, y suenan las del punto nuevo"));
        for (const auto& sizes : { regular, irregular })
        {
            const auto rig = Rig::withNotes ({ track ({ { 0.0, 4.0, 60, 100 }, { 0.0, 4.0, 61, 100 }, { 8.0, 0.5, 62, 100 } }) }, sizes);
            rig->player.send (play (1000.0, 0.0));
            rig->runUntil (1000.9);
            rig->player.send (play (1001.0, 8.0));
            rig->runUntil (1001.9);
            rig->player.send (play (1002.0, 0.0));
            rig->runUntil (1003.0);

            expectEquals (rig->keysAt (rig->sampleAt (1000.5)), 3);
            expectEquals (rig->keysAt (rig->sampleAt (1001.02)), 4);
            expectNote (*rig, 62, 1001.02, 1001.5, false);
            expectEquals (rig->keysAt (rig->sampleAt (1002.02)), 3);
            expectClean (*rig);
        }

        beginTest (utf8 ("El final de una nota cortada no apaga la misma nota vuelta a tocar"));
        {
            const auto rig = Rig::withNotes ({ track ({ { 0.0, 2.0, 60, 100 } }) });
            rig->player.send (play (1000.0, 0.0));
            rig->runUntil (1000.9);
            rig->player.send (play (1001.0, 0.0));
            rig->runUntil (1004.0);
            expectEquals (rig->keysAt (rig->sampleAt (1002.5)), 1, "La apaga el final de la anterior");
            expectEquals (rig->keysAt (rig->sampleAt (1003.0) + 1), 0);
            expectEquals (rig->synths.count (Call::Kind::noteOn), 2);
        }
    }

    void testLoops()
    {
        beginTest (utf8 ("Cien vueltas: la primera nota suena cada 6 segundos, sin acumular error, y la del final nunca"));
        {
            // A 8000 Hz, para que diez minutos de canción se calculen enseguida. 1 ms son 8 muestras.
            const auto rig = Rig::withNotes ({ track ({ { 4.0, 0.5, 60, 100 }, { 10.0, 0.5, 61, 100 } }) }, irregular, 8000.0);
            rig->player.send (playLoop (1000.0, 4.0, { 4.0, 10.0 }));
            rig->runUntil (1599.9);

            expectEquals (rig->synths.count (Call::Kind::noteOn), 100);
            for (int i = 0; i < 100; ++i)
                expectNote (*rig, 60, 1000.0 + 6.0 * i, 1000.5 + 6.0 * i);
            expect (std::none_of (rig->synths.calls.begin(), rig->synths.calls.begin() + static_cast<std::ptrdiff_t> (rig->synths.size),
                                  [] (const Call& c) { return c.kind == Call::Kind::noteOn && c.key == 61; }),
                    "Suena la nota del segundo 10,000");
            expectClean (*rig);
        }

        beginTest ("Al dar la vuelta se apaga lo que sonaba");
        {
            const auto rig = Rig::withNotes ({ track ({ { 4.5, 8.0, 60, 100 } }) });
            rig->player.send (playLoop (1000.0, 4.0, { 4.0, 5.0 }));
            rig->runUntil (1003.0);
            for (const auto start : { 1000.0, 1001.0, 1002.0 })
            {
                expectEquals (rig->keysAt (rig->sampleAt (start + 0.75)), 1);
                expectEquals (rig->peak (start + 0.02, start + 0.499), 0.0f, "Sigue sonando en la vuelta siguiente");
            }
            expectClean (*rig);
        }

        beginTest ("El redondeo no quita la primera nota de un trozo ni suma la del siguiente");
        for (const auto& sizes : { regular, irregular })
        {
            const auto rig = Rig::withNotes ({ track ({ { 3.9996, 0.2, 60, 100 }, { 4.9996, 0.2, 61, 100 } }) }, sizes);
            rig->player.send (playLoop (1000.0, 4.0, { 4.0, 5.0 }));
            rig->runUntil (1002.9);
            for (const auto start : { 1000.0, 1001.0, 1002.0 })
                expectEquals (rig->keysAt (rig->sampleAt (start + 0.1)), 1, "Falta la primera o sobra la del final");
            expectEquals (rig->synths.count (Call::Kind::noteOn), 3);
            expectClean (*rig);
        }

        beginTest (utf8 ("Vueltas con cuenta: solo se cuenta antes de la primera, y las demás empiezan al acabar la anterior"));
        {
            const auto rig = Rig::withNotes ({ track ({ { 4.0, 0.5, 60, 100 }, { 9.5, 2.0, 61, 100 }, { 10.0, 0.5, 62, 100 } }) });
            rig->player.setMetronomeVolume (0.0f);
            rig->player.send ({ 1000.1, true, 4.0, fourBeats, Loop { 4.0, 10.0 }, 1.0 });
            rig->runUntil (1012.0);
            expectEquals (rig->peak (1000.05, 1002.099), 0.0f, "Suena algo durante la cuenta");
            expectNote (*rig, 60, 1002.1, 1002.6);
            expectEquals (rig->keysAt (rig->sampleAt (1008.0)), 2);
            // Los primeros 10 ms se mezclan con la caída de lo que se corta: se mira después.
            expectEquals (rig->keysAt (rig->sampleAt (1008.111)), 1, "No empieza al acabar la vuelta anterior");
            expectEquals (rig->keysAt (rig->sampleAt (1008.599)), 1);
            expectEquals (rig->keysAt (rig->sampleAt (1008.601)), 0);
            expectClean (*rig);
        }

        beginTest ("Quitar el trozo en marcha no corta ni repite nada, y suena lo que sigue");
        {
            const auto rig = Rig::withNotes ({ track ({ { 4.0, 3.0, 60, 100 }, { 6.0, 0.5, 61, 100 } }) });
            rig->player.send (playLoop (1000.0, 4.0, { 4.0, 6.0 }));
            rig->runUntil (1001.0);
            const auto silences = rig->synths.count (Call::Kind::silence);
            rig->player.send (play (1001.5, 5.5));
            rig->runUntil (1003.5);
            expectNote (*rig, 60, 1000.0, 1003.0);
            expectNote (*rig, 61, 1002.0, 1002.5);
            expectEquals (rig->synths.count (Call::Kind::noteOn), 2);
            expectEquals (rig->synths.count (Call::Kind::silence), silences);
        }
    }

    void testSoundChanges()
    {
        beginTest (utf8 ("Cada pista prepara los programas distintos de sus notas, también sin notas y al volver a abrir el aparato"));
        {
            const auto rig = Rig::withNotes ({ track ({ { 0.0, 0.2, 60, 100, distortion }, { 0.5, 0.2, 60, 100, clean },
                                                        { 1.0, 0.2, 60, 100, distortion } }),
                                               track ({}),
                                               track ({ { 0.0, 0.2, 61, 100, fingerBass }, { 1.0, 0.2, 61, 100, fingerBass } }) });
            expectPrograms (*rig, { { clean, distortion }, {}, { fingerBass } });

            rig->synths.preparations.clear();
            rig->open();
            expectPrograms (*rig, { { clean, distortion }, {}, { fingerBass } });

            rig->player.send (play (1000.1, 0.0));
            rig->runUntil (1001.5);
            expect (notesOn (*rig, 0) == Notes { { 60, distortion }, { 60, clean }, { 60, distortion } }, "Guitarra");
            expect (notesOn (*rig, 1).empty(), "Suena la pista sin notas");
            expect (notesOn (*rig, 2) == Notes { { 61, fingerBass }, { 61, fingerBass } }, "Bajo");
            expectClean (*rig);
        }

        beginTest (utf8 ("Nota larga sobre el cambio: sigue hasta su final, sin cortarse ni volver a atacar"));
        for (const auto& sizes : { regular, irregular })
        {
            const auto rig = Rig::withNotes ({ track ({ { 3.0, 2.0, 60, 100, clean }, { 4.0, 0.5, 61, 100, distortion } }) }, sizes);
            rig->player.send (play (1000.0, 2.5));
            rig->runUntil (1003.0);
            expectNote (*rig, 60, 1000.5, 1002.5);
            expectNote (*rig, 61, 1001.5, 1002.0);
            expect (notesOn (*rig) == Notes { { 60, clean }, { 61, distortion } }, "Otro sonido");
            expectClean (*rig);
        }

        beginTest (utf8 ("Saltar por encima del cambio y volver al principio: cada compás suena con su sonido"));
        for (const auto& sizes : { regular, irregular })
        {
            const auto rig = Rig::withNotes ({ changingGuitar() }, sizes);
            rig->player.send (play (1000.0, 0.0));
            rig->runUntil (1000.8);
            rig->player.send (play (1000.9, 6.0));
            rig->runUntil (1001.7);
            rig->player.send (play (1001.8, 0.0));
            rig->runUntil (1002.7);
            expect (notesOn (*rig) == Notes { { 60, clean }, { 60, clean }, { 63, distortion }, { 63, distortion },
                                              { 60, clean }, { 60, clean } }, "Otro sonido");
            expectClean (*rig);
        }

        beginTest (utf8 ("Repetir un trozo con un cambio: en las 3 vueltas, el compás 2 limpio y el 3 con distorsión"));
        for (const auto& sizes : { regular, irregular })
        {
            const auto rig = Rig::withNotes ({ changingGuitar() }, sizes);
            rig->player.send (playLoop (1000.0, 2.0, { 2.0, 6.0 }));
            rig->runUntil (1011.9);
            Notes expected;
            for (int pass = 0; pass < 3; ++pass)
            {
                expected.insert (expected.end(), 4, { 61, clean });
                expected.insert (expected.end(), 4, { 62, distortion });
            }
            expect (notesOn (*rig) == expected, "Otro sonido");
            expectClean (*rig);
        }
    }

    void testSpeed()
    {
        beginTest ("Al 50 %: la nota del segundo 2,000 suena a los 4,000 y dura el doble");
        {
            const auto rig = Rig::withNotes ({ track ({ { 2.0, 1.0, 60, 100 } }) });
            rig->player.send (play (1000.0, 0.0, 0.5));
            rig->runUntil (1006.5);
            expectNote (*rig, 60, 1004.0, 1006.0);
            expectClean (*rig);
        }

        beginTest (utf8 ("Cambiar la velocidad en marcha: la nota sigue sonando sin volver a empezar, y se alarga lo que queda"));
        // La página calcula el punto por su cuenta: puede no coincidir en menos de 1 ms.
        for (const auto difference : { 0.0, 0.0009, -0.0009 })
            for (const auto& sizes : { regular, irregular })
            {
                const auto rig = Rig::withNotes ({ track ({ { 1.0, 2.0, 60, 100 }, { 2.0, 0.35, 61, 100 } }) }, sizes);
                rig->player.send (play (1000.0, 0.0));
                rig->runUntil (1001.5);
                const auto silences = rig->synths.count (Call::Kind::silence);
                // Justo en el ataque de la segunda nota.
                rig->player.send (play (1002.0, 2.0 + difference, 0.7));
                rig->runUntil (1004.0);

                expectEquals (rig->synths.count (Call::Kind::noteOn), 2, "Se repite o se pierde una nota");
                expectEquals (rig->synths.count (Call::Kind::silence), silences, "Se corta lo que sonaba");
                expectEquals (rig->keysAt (rig->sampleAt (1001.9)), 1);
                expectEquals (rig->keysAt (rig->sampleAt (1002.49)), 3);
                expectEquals (rig->keysAt (rig->sampleAt (1002.51)), 1);
                expectEquals (rig->keysAt (rig->sampleAt (1002.0 + 1.0 / 0.7 - 0.002)), 1);
                expectEquals (rig->keysAt (rig->sampleAt (1002.0 + 1.0 / 0.7 + 0.002)), 0);
                expectClean (*rig);
            }
    }

    void testLateAndGaps()
    {
        beginTest (utf8 ("Un estado que llega tarde no pierde la primera nota, y la canción sigue en su sitio"));
        for (const auto late : { 0.001, 0.050, 0.095 })
        {
            const auto rig = Rig::withNotes ({ track ({ { 6.0, 0.25, 60, 100 }, { 6.005, 0.01, 61, 100 }, { 6.3, 0.2, 62, 100 } }) });
            rig->runUntil (1000.0 + late);
            rig->player.send (play (1000.0, 6.0));
            rig->runUntil (1001.0);
            expectNote (*rig, 60, 1000.0 + late, 1000.25, late > 0.02);
            expectNote (*rig, 62, 1000.3, 1000.5);
            // La corta también se toca, y no se queda sonando.
            expectEquals (rig->synths.count (Call::Kind::noteOn), 3);
            expectEquals (rig->keysAt (rig->sampleAt (1000.2)), 1);
            expectClean (*rig);
        }

        beginTest ("Se pierde y vuelve la salida: tras 10 segundos no se sueltan las notas pasadas");
        {
            std::vector<SongNote> notes;
            for (int i = 0; i < 40; ++i)
                notes.push_back ({ i * 0.5, 0.25, 60, 100 });
            const auto rig = Rig::withNotes ({ track (notes), track ({ { 4.5, 1.0, 61, 100 }, { 4.75, 15.0, 62, 100 } }) });
            rig->player.send (play (1000.0, 0.0));
            rig->runUntil (1005.1);
            const auto before = rig->synths.count (Call::Kind::noteOn);
            rig->skipUntil (1015.1);
            rig->open();
            rig->runUntil (1016.0);

            expectEquals (rig->peak (1015.1, 1015.499), 0.0f, "Suena algo pasado");
            expectNote (*rig, 60, 1015.5, 1015.75);
            expectEquals (rig->synths.count (Call::Kind::noteOn) - before, 1);
            expectClean (*rig);
        }
    }

    void testEnd()
    {
        beginTest (utf8 ("Final: las notas terminan con su propia caída y a los 10 segundos no suena ninguna"));
        {
            const auto rig = Rig::withNotes ({ track ({ { 22.0, 1.0, 60, 100 }, { 23.0, 5.0, 61, 100 } }) });
            rig->synths.releaseSeconds = 60.0;
            rig->player.send (play (1000.1, 22.9));
            rig->runUntil (1000.9);
            const auto silences = rig->synths.count (Call::Kind::silence);
            rig->runUntil (1010.5);
            expectEquals (rig->synths.count (Call::Kind::noteOff), 1, "No se suelta la nota al final");
            expectEquals (rig->synths.count (Call::Kind::silence), silences, "Se corta lo que sonaba");
            const auto full = trackMargin * FakeSynths::levelOf (61);
            // El final cae en el 1001.2.
            expectWithinAbsoluteError (rig->valueAt (rig->sampleAt (1001.2)), full, full * 0.001f);
            expectWithinAbsoluteError (rig->valueAt (rig->sampleAt (1007.2)), full * 0.9f, full * 0.01f);
            rig->runUntil (1013.0);
            expect (rig->peak (1011.0, 1011.15) > 0.0f, "Se calla antes de tiempo");
            expectEquals (rig->peak (1011.23, 1013.0), 0.0f, "Sigue sonando a los 10 segundos");
            expectClean (*rig);
        }

        beginTest (utf8 ("Volver a reproducir tras el final: los 10 segundos ya no cuentan"));
        {
            const auto rig = Rig::withNotes ({ track ({ { 0.0, 15.0, 60, 100 } }) });
            rig->player.send (play (1000.0, 23.0));
            rig->runUntil (1002.0);
            rig->player.send (play (1002.1, 0.0));
            rig->runUntil (1018.0);
            expectNote (*rig, 60, 1002.1, 1017.1);
        }
    }

    void testLoading()
    {
        beginTest (utf8 ("Suena igual si la canción se carga antes o después de abrir el aparato"));
        for (const auto loadFirst : { true, false })
        {
            Rig rig;
            rig.player.setMetronomeOn (false);
            SongTrack drums { true, 1.0, { { 0.0, 0.5, 60, 100, 5 } } };
            SongTrack bass { false, 1.0, { { 0.5, 0.5, 61, 100, 33 } } };
            const LoadSong song { 24.0, { drums, bass }, {} };
            if (loadFirst)
            {
                rig.player.load (song);
                rig.runUntil (1000.05); // sin preparar no suena, pero tampoco falla
                rig.open();
            }
            else
            {
                rig.open();
                rig.runUntil (1000.05); // sin canción, tampoco
                rig.player.load (song);
            }
            rig.player.send (play (1000.1, 0.0));
            rig.runUntil (1001.5);
            expectNote (rig, 60, 1000.1, 1000.6);
            expectNote (rig, 61, 1000.6, 1001.1);

            std::vector<bool> prepared (2);
            for (const auto& p : rig.synths.preparations)
                if (juce::exactlyEqual (p.sampleRate, 48000.0) && p.maximumBlock >= 1024)
                    prepared[static_cast<std::size_t> (p.synth % 2)] = p.synth % 2 == 0 ? p.programs == std::vector { 5 } && p.percussion
                                                                                       : p.programs == std::vector { 33 } && ! p.percussion;
            expect (prepared[0] && prepared[1], "Falta preparar una pista con su instrumento");
            expectClean (rig);
        }

        beginTest ("Al abrir otro aparato se preparan los sintetizadores con su frecuencia, y nada queda sonando");
        {
            const auto rig = Rig::withNotes ({ track ({ { 0.0, 20.0, 60, 100 }, { 1.0 + 3048.0 / 44100.0, 0.5, 61, 100 } }) });
            rig->player.send (play (1000.0, 0.0));
            rig->runUntil (1001.0);
            rig->player.prepare (44100.0, 2048);
            const auto last = rig->synths.preparations.empty() ? FakeSynths::Preparation {} : rig->synths.preparations.back();
            expectEquals (last.sampleRate, 44100.0);
            expectEquals (last.maximumBlock, 2048);

            juce::AudioBuffer<float> buffer (2, 2048);
            buffer.clear();
            rig->player.addTo (buffer, 2048, 1001.0);
            expectEquals (buffer.getMagnitude (0, 2048), 0.0f, "Queda sonando la nota de antes");
            // La otra nota cae en la muestra 1000 del bloque siguiente.
            rig->player.addTo (buffer, 2048, 1001.0 + 2048.0 / 44100.0);
            expectEquals (buffer.getSample (0, 998), 0.0f);
            expectWithinAbsoluteError (buffer.getSample (0, 1001), trackMargin * FakeSynths::levelOf (61), 1.0e-6f);
        }

        beginTest (utf8 ("Otra partitura: el motor queda en pausa y en silencio, y no suena nada de la anterior"));
        {
            const auto rig = Rig::withNotes ({ track ({ { 0.0, 20.0, 60, 100 }, { 1.5, 1.0, 61, 100 } }), track ({}) });
            rig->player.send (play (1000.0, 0.0));
            rig->runUntil (1001.0);
            rig->player.send (play (1001.5, 0.0)); // aún por aplicar
            rig->player.load ({ 5.0, { track ({ { 0.0, 0.5, 62, 100 }, { 1.0, 0.5, 62, 100 } }) }, {} });
            expectEquals (rig->synths.alive.load(), 1, utf8 ("No se borra la canción anterior"));
            rig->runUntil (1003.0);
            expectEquals (rig->peak (1001.02, 1003.0), 0.0f, "Suena algo sin haber dado a reproducir");

            rig->player.send (play (1003.1, 0.0));
            rig->runUntil (1004.0);
            expectNote (*rig, 62, 1003.1, 1003.6);
            expectClean (*rig);
        }
    }

    void testBusy()
    {
        beginTest ("Un bloque que coincide con cargar o con abrir no espera, y nada queda colgado");
        {
            const auto rig = Rig::withNotes ({ track ({ { 0.0, 20.0, 60, 100 } }), track ({ { 0.0, 20.0, 61, 100 } }) });
            rig->player.send (play (1000.0, 0.0));
            rig->runUntil (1000.5);

            std::atomic<int> waits { 0 }, blocks { 0 };
            auto asking = true;
            std::vector<std::future<void>> audio;
            rig->synths.onSlowWork = [&]
            {
                if (! asking)
                    return;
                audio.push_back (std::async (std::launch::async, [&] { rig->runBlock (64); ++blocks; }));
                if (audio.back().wait_for (std::chrono::seconds (2)) != std::future_status::ready)
                {
                    ++waits;
                    asking = false;
                }
            };
            rig->open();
            expect (blocks > 0, utf8 ("No se ha pedido ningún bloque al abrir"));
            const auto whileOpening = blocks.load();
            rig->player.load ({ 24.0, { track ({ { 0.0, 1.0, 62, 100 } }) }, {} });
            expect (blocks > whileOpening, utf8 ("No se ha pedido ningún bloque al cargar"));
            for (auto& block : audio)
                block.wait();
            asking = false;
            expectEquals (waits.load(), 0, "El hilo de audio espera");

            rig->runUntil (1000.7);
            expectEquals (rig->peak (1000.65, 1000.7), 0.0f, "Queda sonando la anterior");
            rig->player.send (play (1000.8, 0.0));
            rig->runUntil (1002.0);
            expectNote (*rig, 62, 1000.8, 1001.8);
            expectClean (*rig);
        }

        beginTest ("Cargar y abrir muchas veces con el audio en marcha en otro hilo");
        {
            const auto rig = Rig::withNotes ({ track ({ { 0.0, 20.0, 60, 100 } }) });
            rig->recording = false;
            std::atomic<bool> finished { false };
            std::atomic<int> blocks { 0 };
            std::thread audio ([&]
            {
                while (! finished)
                {
                    rig->runBlock (64);
                    rig->synths.size = 0;
                    ++blocks;
                    std::this_thread::yield();
                }
            });
            for (int i = 0; i < 300; ++i)
            {
                rig->player.load ({ 24.0, { track ({ { 0.0, 20.0, 60, 100 } }), track ({ { 0.0, 20.0, 61, 100 } }) }, {} });
                rig->player.send (play (0.0, 0.0));
                if (i % 3 == 0)
                    rig->open();
                const auto seen = blocks.load();
                while (blocks < seen + 2)
                    std::this_thread::yield();
            }
            finished = true;
            audio.join();
            expectEquals (rig->synths.alive.load(), 2);
            expectClean (*rig);
        }
    }

    void testLostOrders()
    {
        // En la cola caben 64 estados. Si nadie los lee, se pierden los primeros, también una pausa.
        beginTest ("Si la pausa se pierde en una cola llena, el salto posterior apaga igual lo que sonaba");
        {
            const auto rig = playingLongNote();
            rig->player.send (pause (1000.5, 0.5));
            for (int i = 0; i < 200; ++i)
                rig->player.send (play (1000.5, 10.0 + i * 0.01));
            rig->runUntil (1003.0);
            expectEquals (rig->peak (1000.52, 1003.0), 0.0f, "Queda una nota colgada");
            expectClean (*rig);
        }

        beginTest (utf8 ("Si se pierde la pausa y la canción sigue donde iba, la nota sigue y acaba a su hora"));
        {
            const auto rig = playingLongNote();
            rig->player.send (pause (1000.5, 0.5));
            for (int i = 0; i < 200; ++i)
                rig->player.send (play (1000.5, 0.5));
            rig->runUntil (1006.0);
            expectNote (*rig, 60, 1000.0, 1005.0);
        }

        beginTest (utf8 ("Dos canciones cargadas entre dos bloques: no queda nada de la primera"));
        {
            const auto rig = playingLongNote();
            for (int i = 0; i < 2; ++i)
                rig->player.load ({ 24.0, { track ({ { 0.0, 1.0, 61, 100 } }) }, {} });
            rig->runUntil (1002.0);
            expectEquals (rig->peak (1000.42, 1002.0), 0.0f, "Queda una nota colgada");
            expectClean (*rig);
        }
    }

    void testSongClicks()
    {
        const std::vector<SongClick> tempoChange { { 0.0, true }, { 0.5, false }, { 1.0, false }, { 1.5, false },
                                                   { 2.0, true }, { 2.5, false }, { 3.0, false }, { 3.5, false },
                                                   { 4.0, true }, { 4.0 + 2.0 / 3.0, false }, { 4.0 + 4.0 / 3.0, false },
                                                   { 6.0, false }, { 4.0 + 8.0 / 3.0, true } };

        beginTest ("Cambio de tempo: un clic en cada pulso, en su muestra, con los fuertes en su sitio");
        for (const auto& sizes : { regular, irregular, std::vector<int> { 4096 } })
        {
            const auto rig = Rig::withClicks (tempoChange, sizes);
            rig->player.send (play (1000.1, 0.0));
            rig->runUntil (1007.0);
            std::vector<Heard> expected;
            for (const auto& click : tempoChange)
                expected.push_back ({ 1000.1 + click.second, click.strong });
            expectClicks (*rig, expected);
            expectClean (*rig);
        }

        beginTest (utf8 ("El clic fuerte es de 1500 Hz y el flojo de 1000 Hz y menor amplitud; duran 30 ms, con caída"));
        {
            const auto rig = Rig::withClicks (tempoChange);
            rig->player.send (play (1000.1, 0.0));
            rig->runUntil (1001.0);
            expectWithinAbsoluteError (rig->frequencyAt (rig->sampleAt (1000.1)), 1500.0, 60.0);
            expectWithinAbsoluteError (rig->frequencyAt (rig->sampleAt (1000.6)), 1000.0, 60.0);
            const auto strong = rig->peak (1000.1, 1000.2), weak = rig->peak (1000.6, 1000.7);
            expect (weak > 0.0f && weak < strong && strong <= 1.0f, "El fuerte no se distingue del flojo");
            for (const auto start : { 1000.1, 1000.6 })
            {
                const auto whole = rig->peak (start, start + 0.005);
                const auto tail = rig->peak (start + 0.025, start + 0.030);
                expect (tail > 0.0f && tail < whole * 0.5f, "No dura 30 ms o no cae");
                expectEquals (rig->peak (start + 0.0301, start + 0.4), 0.0f, utf8 ("Dura más de 30 ms"));
            }
        }

        beginTest ("Al 50 %: un clic por segundo, con el mismo sonido que al 100 %");
        {
            const auto normal = Rig::withClicks (clicksUntil (24.0));
            const auto slow = Rig::withClicks (clicksUntil (24.0));
            normal->player.send (play (1000.1, 0.0));
            slow->player.send (play (1000.1, 0.0, 0.5));
            normal->runUntil (1002.0);
            slow->runUntil (1003.5);
            expectClicks (*slow, { { 1000.1, true }, { 1001.1, false }, { 1002.1, false }, { 1003.1, false } });
            auto same = true;
            for (int i = 0; i < 2400; ++i)
                same = same && std::abs (normal->valueAt (normal->sampleAt (1000.1) + i) - slow->valueAt (slow->sampleAt (1000.1) + i)) < 1.0e-5f
                       && std::abs (normal->valueAt (normal->sampleAt (1000.6) + i) - slow->valueAt (slow->sampleAt (1001.1) + i)) < 1.0e-5f;
            expect (same, "El clic cambia con la velocidad");
        }

        beginTest (utf8 ("Cambiar la velocidad en un clic, o justo después, no lo repite ni lo pierde"));
        for (const auto after : { 0.0, 0.0005, 0.010 })
            for (const auto difference : { 0.0, 0.0009, -0.0009 })
                for (const auto isLate : { false, true })
                {
                    const auto rig = Rig::withClicks (clicksUntil (24.0));
                    const auto at = 1001.0 + after;
                    rig->player.send (play (1000.0, 0.0));
                    rig->runUntil (isLate ? at + 0.02 : at - 0.02);
                    rig->player.send (play (at, 1.0 + after + difference, 0.5));
                    rig->runUntil (1002.5);
                    const auto heard = rig->clicks();
                    expectEquals (static_cast<int> (heard.size()), 4, "Se repite o se pierde un clic");
                    if (heard.size() == 4)
                    {
                        expectWithinAbsoluteError (heard[2].time, 1001.0, 0.002);
                        expectWithinAbsoluteError (heard[3].time, at + (0.5 - after) * 2.0, 0.003);
                    }
                    expectClean (*rig);
                }

        beginTest (utf8 ("En un trozo suena el clic de su principio en cada vuelta, y no el del compás siguiente"));
        {
            const auto rig = Rig::withClicks ({ { 4.0, true }, { 4.5, false }, { 5.0, true } });
            rig->player.send (playLoop (1000.1, 4.0, { 4.0, 5.0 }));
            rig->runUntil (1002.0);
            expectClicks (*rig, { { 1000.1, true }, { 1000.6, false }, { 1001.1, true }, { 1001.6, false } });
        }
    }

    void testMetronomeButton()
    {
        beginTest (utf8 ("Apagar el metrónomo en marcha: a los 20 ms no suena ningún clic y la canción sigue"));
        {
            Rig rig;
            rig.open();
            rig.player.load ({ 24.0, { track ({ { 0.0, 3.0, 60, 100 } }) }, clicksUntil (24.0) });
            rig.player.send (play (1000.0, 0.0));
            rig.runUntil (1001.005); // en mitad de un clic
            rig.player.setMetronomeOn (false);
            rig.runUntil (1002.9);
            expect (rig.peak (1001.0, 1001.005) > trackMargin * FakeSynths::levelOf (60) * 1.5f, "No sonaba el clic");
            auto onlyNote = true;
            for (auto i = rig.sampleAt (1001.025); i < rig.sampleAt (1002.9); ++i)
                onlyNote = onlyNote && rig.keysAt (i) == 1;
            expect (onlyNote, utf8 ("Suena un clic o se para la canción"));
            expectClean (rig);
        }

        beginTest (utf8 ("Volver a encenderlo en el segundo 5,200: el primer clic suena en el 5,500"));
        {
            const auto rig = Rig::withClicks (clicksUntil (24.0));
            rig->player.setMetronomeOn (false);
            rig->player.send (play (1000.1, 4.0));
            rig->runUntil (1001.3);
            rig->player.setMetronomeOn (true);
            rig->runUntil (1002.0);
            expectClicks (*rig, { { 1001.6, false } });
        }
    }

    void testCountIn()
    {
        beginTest (utf8 ("Cuenta con el metrónomo apagado: 4 clics, el primero fuerte, y después la canción sin ninguno"));
        for (const auto& sizes : { regular, irregular })
        {
            const auto rig = Rig::withClicks (clicksUntil (24.0), sizes);
            rig->player.setMetronomeOn (false);
            rig->player.send (playCounting (1000.1, 0.0, fourBeats));
            rig->runUntil (1005.0);
            expectClicks (*rig, { { 1000.1, true }, { 1000.6, false }, { 1001.1, false }, { 1001.6, false } });
            expectClean (*rig);
        }

        beginTest (utf8 ("Cuenta con el metrónomo encendido: al acabar empiezan los clics de la canción"));
        {
            const auto rig = Rig::withClicks (clicksUntil (24.0));
            rig->player.send (playCounting (1000.1, 0.0, fourBeats));
            rig->runUntil (1002.8);
            expectClicks (*rig, { { 1000.1, true }, { 1000.6, false }, { 1001.1, false }, { 1001.6, false },
                                  { 1002.1, true }, { 1002.6, false } });
        }

        beginTest (utf8 ("Apagar el metrónomo durante la cuenta no la calla"));
        {
            const auto rig = Rig::withClicks (clicksUntil (24.0));
            rig->player.send (playCounting (1000.1, 0.0, fourBeats));
            rig->runUntil (1000.7);
            rig->player.setMetronomeOn (false);
            rig->runUntil (1003.0);
            expectClicks (*rig, { { 1000.1, true }, { 1000.6, false }, { 1001.1, false }, { 1001.6, false } });
        }

        beginTest (utf8 ("Vueltas de un trozo: 4 clics de cuenta antes de la primera y ninguno más"));
        {
            const auto rig = Rig::withClicks (clicksUntil (24.0));
            rig->player.setMetronomeOn (false);
            rig->player.send ({ 1000.1, true, 4.0, fourBeats, Loop { 4.0, 10.0 }, 1.0 });
            rig->runUntil (1024.0);
            expectClicks (*rig, { { 1000.1, true }, { 1000.6, false }, { 1001.1, false }, { 1001.6, false } });
            expectClean (*rig);
        }

        beginTest (utf8 ("Cien vueltas tras la cuenta, con el metrónomo encendido: cada clic de la canción, a su hora"));
        {
            // A 8000 Hz, como las cien vueltas de las notas.
            auto rig = std::make_unique<Rig> (irregular, 8000.0);
            rig->open();
            rig->player.load ({ 24.0, {}, clicksUntil (24.0) });
            rig->player.send ({ 1000.0, true, 4.0, fourBeats, Loop { 4.0, 10.0 }, 1.0 });
            rig->runUntil (1601.9);
            std::vector<Heard> expected { { 1000.0, true }, { 1000.5, false }, { 1001.0, false }, { 1001.5, false } };
            for (int beat = 0; beat < 100 * 12; ++beat)
                expected.push_back ({ 1002.0 + 0.5 * beat, (8 + beat % 12) % 4 == 0 });
            expectClicks (*rig, expected);
            expectClean (*rig);
        }

        beginTest (utf8 ("Pausar durante la cuenta: el clic que suena se apaga en 20 ms y no hay ninguno más"));
        {
            const auto rig = Rig::withClicks (clicksUntil (24.0));
            rig->player.send (playCounting (1000.1, 0.0, fourBeats));
            rig->runUntil (1001.0);
            rig->player.send (pause (1001.105, 0.0));
            rig->runUntil (1004.0);
            expectClicks (*rig, { { 1000.1, true }, { 1000.6, false }, { 1001.1, false } });
            expectEquals (rig->peak (1001.125, 1004.0), 0.0f, "Sigue sonando");
        }

        beginTest (utf8 ("Seguir una cuenta a medias: solo suenan los pulsos que faltan, y ninguno es el fuerte"));
        {
            const auto rig = Rig::withClicks ({});
            rig->player.send (playCounting (1000.1, 0.0, { 2.5, 0.5, 4.0 }));
            rig->runUntil (1003.0);
            expectClicks (*rig, { { 1000.35, false }, { 1000.85, false } });
        }

        beginTest (utf8 ("Cambiar la velocidad durante la cuenta no repite clics: los que faltan se separan"));
        for (const auto at : { 1000.6, 1000.61, 1000.85 })
        {
            const auto rig = Rig::withClicks ({});
            rig->player.send (playCounting (1000.1, 0.0, fourBeats));
            rig->runUntil (at - 0.02);
            const auto beatsLeft = 4.0 - (at - 1000.1) / 0.5;
            rig->player.send (playCounting (at, 0.0, { beatsLeft, 0.5, 4.0 }, 0.5));
            rig->runUntil (1004.0);
            expectClicks (*rig, { { 1000.1, true }, { 1000.6, false }, { at + (beatsLeft - 2.0), false }, { at + (beatsLeft - 1.0), false } });
            expectClean (*rig);
        }

        beginTest (utf8 ("Una cuenta que llega tarde no pierde su primer clic"));
        {
            const auto rig = Rig::withClicks ({});
            rig->runUntil (1000.15);
            rig->player.send (playCounting (1000.1, 0.0, fourBeats));
            rig->runUntil (1003.0);
            expectClicks (*rig, { { 1000.15, true }, { 1000.6, false }, { 1001.1, false }, { 1001.6, false } });
        }
    }

    /** Tono y programa. */
    using Notes = std::vector<std::pair<int, int>>;

    /** Las notas encendidas en una pista, en orden. */
    static Notes notesOn (const Rig& rig, int trackIndex = 0)
    {
        Notes found;
        for (std::size_t i = 0; i < rig.synths.size; ++i)
            if (const auto& call = rig.synths.calls[i]; call.kind == Call::Kind::noteOn && call.synth == trackIndex)
                found.push_back ({ call.key, call.program });
        return found;
    }

    /** Los programas con los que se ha preparado cada pista la última vez. */
    void expectPrograms (const Rig& rig, const std::vector<std::vector<int>>& expected)
    {
        std::vector<std::optional<std::vector<int>>> prepared (expected.size());
        for (const auto& p : rig.synths.preparations)
            prepared.at (static_cast<std::size_t> (p.synth)) = p.programs;
        for (std::size_t i = 0; i < expected.size(); ++i)
            expect (prepared[i] == expected[i], "Pista " + juce::String (i) + ": no se prepara con sus programas");
    }

    /** Suena una nota de 5 segundos, desde el 1000,0. Va por el 1000,4. */
    static std::unique_ptr<Rig> playingLongNote()
    {
        auto rig = Rig::withNotes ({ track ({ { 0.0, 5.0, 60, 100 } }) });
        rig->player.send (play (1000.0, 0.0));
        rig->runUntil (1000.4);
        return rig;
    }

    void expectClean (const Rig& rig)
    {
        const auto problem = rig.problem();
        expect (problem.isEmpty(), problem);
    }

    /** Suena de principio a fin y ni antes ni después, con una muestra de margen por el redondeo. */
    void expectNote (const Rig& rig, int key, double from, double to, bool checkBefore = true)
    {
        const auto bit = 1 << (key - 60);
        const auto first = rig.sampleAt (from), end = rig.sampleAt (to);
        const auto sounds = [&] (std::int64_t sample)
        {
            const auto keys = rig.keysAt (sample);
            return keys >= 0 && (keys & bit) != 0;
        };
        const auto label = "La nota " + juce::String (key) + " del " + juce::String (from, 3);
        if (checkBefore)
            expect (! sounds (first - 2), label + " suena antes de tiempo");
        auto whole = true;
        for (auto i = first + 1; i < end - 1; ++i)
            whole = whole && sounds (i);
        expect (whole, label + " no suena entera");
        expect (! sounds (end + 1), label + utf8 (" dura más de lo suyo"));
    }

    void expectClicks (const Rig& rig, const std::vector<Heard>& expected)
    {
        const auto heard = rig.clicks();
        expectEquals (heard.size(), expected.size(), utf8 ("Número de clics"));
        for (std::size_t i = 0; i < std::min (heard.size(), expected.size()); ++i)
        {
            // La primera muestra de un clic puede valer 0.
            expectWithinAbsoluteError (heard[i].time, expected[i].time, 3.0 / rig.sampleRate, "Clic " + juce::String (i));
            expect (heard[i].strong == expected[i].strong, "Clic " + juce::String (i) + (expected[i].strong ? ": no es fuerte" : ": no es flojo"));
        }
    }
};

SongPlayerTests songPlayerTests;
}
