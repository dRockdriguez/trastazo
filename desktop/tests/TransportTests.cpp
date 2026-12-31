#include "MemoryCounter.h"
#include "Transport.h"

#include <juce_audio_utils/juce_audio_utils.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <optional>
#include <stdexcept>
#include <thread>
#include <vector>

namespace
{
using namespace trastazo;

constexpr double clockStart = 1000.0;
constexpr CountIn noCountIn {};
constexpr CountIn fourBeats { 4.0, 0.5, 4.0 };

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

struct Event
{
    enum class Kind { cut, song, countIn, ended };

    Kind kind = Kind::cut;
    std::int64_t sample = 0; // desde el principio del test
    int count = 0;
    double from = 0.0; // segundos de la canción o pulsos que faltan
    double to = 0.0;
    double speed = 0.0;
    CountIn countIn;

    std::int64_t end() const { return sample + count; }
    bool isStretch() const { return kind == Kind::song || kind == Kind::countIn; }
};

/** Apunta lo que pide el transporte en un bloque, sin reservar memoria. Si no para de pedir, lanza
    una excepción: así un bucle sin fin es un fallo y no deja el test colgado. */
class BlockSink final : public Transport::Sink
{
public:
    void begin (std::int64_t newFirstSample) { firstSample = newFirstSample; size = 0; }

    void cut (int sample) override { add ({ Event::Kind::cut, sample, 0, 0.0, 0.0, 0.0, {} }); }
    void ended (int sample) override { add ({ Event::Kind::ended, sample, 0, 0.0, 0.0, 0.0, {} }); }

    void song (int start, int count, double from, double to, double speed) override
    {
        add ({ Event::Kind::song, start, count, from, to, speed, {} });
    }

    void countIn (int start, int count, double beatsBefore, double beatsAfter, const CountIn& whole) override
    {
        add ({ Event::Kind::countIn, start, count, beatsBefore, beatsAfter, 0.0, whole });
    }

    const Event* begin() const { return events.data(); }
    const Event* end() const { return events.data() + size; }

private:
    void add (Event event)
    {
        if (size == events.size())
            throw std::length_error ("demasiados eventos en un bloque");
        event.sample += firstSample;
        events[size++] = event;
    }

    std::array<Event, 16384> events;
    std::size_t size = 0;
    std::int64_t firstSample = 0;
};

/** Pide bloques seguidos, como el aparato, y guarda lo que sale. La hora se controla a mano. */
class Player
{
public:
    explicit Player (std::vector<int> blockSizes = { 64 }, double newSampleRate = 48000.0, double duration = 24.0)
        : sampleRate (newSampleRate), sizes (std::move (blockSizes))
    {
        transport.reset (duration);
    }

    std::int64_t sampleAt (double time) const { return std::llround ((time - clockStart) * sampleRate); }

    void runUntil (double time)
    {
        while (samples < sampleAt (time))
        {
            const auto left = sampleAt (time) - samples;
            const auto size = static_cast<int> (std::min<std::int64_t> (sizes[nextSize++ % sizes.size()], left));
            sink.begin (samples);
            {
                const CountedCallback counted;
                transport.process (clockStart + static_cast<double> (samples) / sampleRate, size, sampleRate, sink);
            }
            memory += memoryOperations;

            for (const auto& event : sink)
            {
                insideBlocks = insideBlocks && event.sample >= samples && event.count >= 0
                               && event.end() <= samples + size;
                events.push_back (event);
            }
            samples += size;
        }
    }

    /** Un hueco sin aparato: pasa el tiempo sin que nadie pida bloques. */
    void skipUntil (double time) { samples = sampleAt (time); }

    /** El tramo que cubre una muestra, o nada si no hay ninguno. */
    const Event* stretchAt (std::int64_t sample) const
    {
        auto next = std::upper_bound (events.begin(), events.end(), sample,
                                      [] (std::int64_t s, const Event& e) { return s < e.sample; });
        while (next != events.begin())
        {
            --next;
            if (next->isStretch() && next->count > 0)
                return sample < next->end() ? &*next : nullptr;
        }
        return nullptr;
    }

    static double valueAt (const Event& stretch, std::int64_t sample)
    {
        const auto part = static_cast<double> (sample - stretch.sample) / stretch.count;
        return stretch.from + part * (stretch.to - stretch.from);
    }

    std::vector<Event> all (Event::Kind kind) const
    {
        std::vector<Event> found;
        std::copy_if (events.begin(), events.end(), std::back_inserter (found),
                      [kind] (const Event& e) { return e.kind == kind; });
        return found;
    }

    /** Lo que ningún uso debe romper: orden, tramos que casan sin huecos ni solapes, y nada que
        retroceda. Devuelve el primer problema, o vacío. */
    juce::String problem() const
    {
        if (! insideBlocks)
            return "un evento se sale de su bloque";
        if (memory != 0)
            return utf8 ("el hilo de audio pide o libera memoria");

        const Event* previous = nullptr; // el último tramo, si nada lo ha cortado
        std::int64_t position = 0;
        for (const auto& event : events)
        {
            const auto where = " en la muestra " + juce::String (event.sample);
            if (event.sample < position)
                return "desorden o solape" + where;
            position = event.end();

            // El sonido llega hasta donde se corta, termina o sigue.
            if (previous != nullptr && event.sample != previous->end())
                return "hueco" + where;

            if (! event.isStretch())
            {
                previous = nullptr;
                continue;
            }

            const auto isSong = event.kind == Event::Kind::song;
            if (isSong ? event.to < event.from : event.to > event.from)
                return "tramo que retrocede" + where;
            if (previous != nullptr)
            {
                if (previous->kind == event.kind && ! juce::exactlyEqual (previous->to, event.from))
                    return "tramos que no casan" + where;
                if (previous->kind == Event::Kind::countIn && isSong && ! juce::exactlyEqual (previous->to, 0.0))
                    return utf8 ("la canción empieza sin acabar la cuenta") + where;
                if (previous->kind == Event::Kind::song && ! isSong)
                    return "cuenta sin cortar lo que sonaba" + where;
            }
            previous = &event;
        }
        return {};
    }

    /** La muestra por la que va. */
    std::int64_t blocksUpTo() const { return samples; }

    Transport transport;
    std::vector<Event> events;
    const double sampleRate;

private:
    const std::vector<int> sizes;
    std::size_t nextSize = 0;
    std::int64_t samples = 0;
    BlockSink sink;
    int memory = 0;
    bool insideBlocks = true;
};

/** Solo cuenta los tramos de cuenta atrás. */
struct CountInCounter : Transport::Sink
{
    void cut (int) override {}
    void song (int, int, double, double, double) override {}
    void countIn (int, int, double, double, const CountIn&) override { ++counts; }
    void ended (int) override {}

    int counts = 0;
};

SetTransport play (double startsAt, double seconds, double speed = 1.0)
{
    return { startsAt, true, seconds, noCountIn, std::nullopt, speed };
}

SetTransport playLoop (double startsAt, double seconds, Loop loop, double speed = 1.0)
{
    return { startsAt, true, seconds, noCountIn, loop, speed };
}

SetTransport pause (double startsAt, double seconds)
{
    return { startsAt, false, seconds, noCountIn, std::nullopt, 1.0 };
}

const std::vector<int> regular { 64 };
const std::vector<int> irregular { 1, 480, 37, 512, 3, 129, 64, 1024, 7 };

class TransportTests final : public juce::UnitTest
{
public:
    TransportTests() : juce::UnitTest ("Transport", "trastazo") {}

    void runTest() override
    {
        testSharedCases();
        testExactSamples();
        testCuts();
        testLateStates();
        testQueue();
        testNewSong();
        testLoops();
        testLookAhead();
        testThreads();
    }

private:
    void testSharedCases()
    {
        const auto cases = juce::JSON::parse (juce::File (TRASTAZO_PROTOCOL_DIR).getChildFile ("transport-cases.json"));

        beginTest (utf8 ("Casos de transporte compartidos con la página"));
        expect (cases.size() > 0, "No se ha podido leer transport-cases.json");

        for (int i = 0; i < cases.size(); ++i)
        {
            beginTest ("Caso compartido: " + cases[i]["name"].toString());
            for (const auto rate : { 44100.0, 48000.0 })
                for (const auto& sizes : { regular, irregular })
                    checkCase (cases[i], sizes, rate);
        }
    }

    void checkCase (const juce::var& example, const std::vector<int>& sizes, double rate)
    {
        const auto command = parseCommand (example["transport"]);
        if (! command.has_value() || ! std::holds_alternative<SetTransport> (*command))
        {
            expect (false, "No se ha podido leer el estado");
            return;
        }

        const auto& state = std::get<SetTransport> (*command);
        const auto& checks = example["checks"];
        Player player (sizes, rate, example["duration"]);
        player.transport.send (state);
        // Lo que sigue a la última comprobación dice de qué punto sale la canción tras una cuenta.
        player.runUntil (static_cast<double> (checks[checks.size() - 1]["at"]) + 5.0);
        expectSound (player);

        for (int i = 0; i < checks.size(); ++i)
        {
            const auto& check = checks[i];
            const auto sample = player.sampleAt (check["at"]);
            // Una muestra de margen: es el redondeo de una hora que no cae justo en una muestra.
            const auto matches = matchesCheck (player, sample, check, state.speed)
                                 || matchesCheck (player, sample + 1, check, state.speed)
                                 || (sample > 0 && matchesCheck (player, sample - 1, check, state.speed));
            expect (matches, "A la hora " + check["at"].toString() + ", a " + juce::String (rate) + " Hz y con bloques de "
                                 + juce::String (sizes.front()) + (sizes.size() > 1 ? "..." : ""));
        }
    }

    static bool matchesCheck (const Player& player, std::int64_t sample, const juce::var& check, double speed)
    {
        const auto* stretch = player.stretchAt (sample);
        if (! static_cast<bool> (check["playing"]))
            return stretch == nullptr;
        if (stretch == nullptr)
            return false;

        const double seconds = check["seconds"];
        const auto value = Player::valueAt (*stretch, sample);
        if (check["countIn"].isVoid())
            return stretch->kind == Event::Kind::song && juce::exactlyEqual (stretch->speed, speed)
                   && std::abs (value - seconds) <= 2.0 * speed / player.sampleRate;

        if (stretch->kind != Event::Kind::countIn || juce::roundToInt (std::ceil (value)) != static_cast<int> (check["countIn"]))
            return false;
        const auto song = std::find_if (player.events.begin(), player.events.end(), [sample] (const Event& e)
        {
            return e.kind == Event::Kind::song && e.sample >= sample;
        });
        return song != player.events.end() && juce::exactlyEqual (song->from, seconds);
    }

    void testExactSamples()
    {
        beginTest (utf8 ("Un estado se aplica en la muestra de startsAt, sea cual sea el tamaño del bloque"));
        for (const auto& sizes : { regular, irregular, std::vector<int> { 4096 } })
            for (const auto sample : { 0, 1, 63, 64, 100, 511, 1000, 4095 })
            {
                Player player (sizes);
                const auto startsAt = clockStart + sample / 48000.0;
                player.transport.send (play (startsAt, 6.0));
                player.runUntil (1000.2);

                const auto song = player.all (Event::Kind::song);
                expect (! song.empty(), "No suena nada");
                if (! song.empty())
                {
                    expectEquals (song.front().sample, static_cast<std::int64_t> (sample));
                    expectEquals (song.front().from, 6.0);
                    expectEquals (song.back().end(), player.sampleAt (1000.2));
                    expectWithinAbsoluteError (song.back().to, 6.0 + 1000.2 - startsAt, 1.0 / 48000.0);
                }
                expectSound (player);
            }

        beginTest (utf8 ("Varios estados en cola se aplican en orden, cada uno en su muestra"));
        for (const auto& sizes : { regular, irregular, std::vector<int> { 4096 } })
        {
            Player player (sizes);
            player.transport.send (play (clockStart + 100.0 / 48000.0, 0.0));
            player.transport.send (pause (clockStart + 300.0 / 48000.0, 200.0 / 48000.0));
            player.transport.send (play (clockStart + 500.0 / 48000.0, 7.0));
            // Dos a la misma hora: vale el último.
            player.transport.send (play (clockStart + 700.0 / 48000.0, 9.0));
            player.transport.send (play (clockStart + 700.0 / 48000.0, 12.0));
            player.runUntil (1000.1);

            expectPosition (player, 100, 0.0);
            expectPosition (player, 299, 199.0 / 48000.0);
            expect (player.stretchAt (99) == nullptr, "Suena antes de empezar");
            expect (player.stretchAt (300) == nullptr, "Suena en pausa");
            expect (player.stretchAt (499) == nullptr, "Suena en pausa");
            expectPosition (player, 500, 7.0);
            expectPosition (player, 699, 7.0 + 199.0 / 48000.0);
            expectPosition (player, 700, 12.0);
            expect (hasCutAt (player, 300), "La pausa no corta");
            expect (hasCutAt (player, 700), "El salto no corta");
            expectSound (player);
        }
    }

    void testCuts()
    {
        beginTest ("Pausar y saltar cortan lo que sonaba en su muestra");
        for (const auto& sizes : { regular, irregular })
        {
            Player player (sizes);
            player.transport.send (play (1000.0, 2.0));
            player.runUntil (1000.5);
            player.transport.send (play (1001.0, 15.0));
            player.runUntil (1001.5);
            player.transport.send (pause (1002.0, 16.0));
            player.runUntil (1003.0);

            expect (hasCutAt (player, 48000), "El salto no corta");
            expect (hasCutAt (player, 96000), "La pausa no corta");
            expectPosition (player, 47999, 3.0);
            expectPosition (player, 48000, 15.0);
            expect (player.stretchAt (96000) == nullptr, "Suena en pausa");
            expectSound (player);
        }

        beginTest (utf8 ("Cambiar en marcha: cambiar la velocidad sigue desde el mismo punto, sin cortar ni repetir"));
        // La página calcula el punto por su cuenta: puede no coincidir en menos de 1 ms, por los dos lados.
        for (const auto difference : { 0.0, 0.0009, -0.0009 })
            for (const auto& sizes : { regular, irregular })
            {
                Player player (sizes);
                player.transport.send (play (1000.0, 2.0));
                player.runUntil (1000.5);
                const auto cutsBefore = player.all (Event::Kind::cut).size();
                player.transport.send (play (1000.75, 2.75 + difference, 0.5));
                player.runUntil (1002.75);

                expectEquals (player.all (Event::Kind::cut).size(), cutsBefore, "Se corta lo que sonaba");
                expectSound (player);
                const auto* stretch = player.stretchAt (player.sampleAt (1002.0));
                expect (stretch != nullptr && juce::exactlyEqual (stretch->speed, 0.5), "No cambia la velocidad");
                expectPosition (player, player.sampleAt (1002.0), 2.75 + difference + 0.625);
            }

        beginTest (utf8 ("Quitar el trozo en marcha no corta nada, y la canción pasa de largo"));
        {
            Player player (irregular);
            player.transport.send (playLoop (1000.0, 4.0, { 4.0, 6.0 }));
            player.runUntil (1001.0);
            const auto cutsBefore = player.all (Event::Kind::cut).size();
            player.transport.send (play (1001.5, 5.5));
            player.runUntil (1003.0);

            expectEquals (player.all (Event::Kind::cut).size(), cutsBefore, "Se corta lo que sonaba");
            expectPosition (player, player.sampleAt (1002.5), 6.5);
            expectSound (player);
        }

        beginTest (utf8 ("Cambiar la velocidad durante la cuenta sigue la cuenta donde iba, sin cortar ni repetir"));
        {
            Player player (irregular);
            player.transport.send ({ 1000.0, true, 6.0, fourBeats, std::nullopt, 1.0 });
            player.runUntil (1000.3);
            const auto cutsBefore = player.all (Event::Kind::cut).size();
            player.transport.send ({ 1000.6, true, 6.0, { 2.8, 0.5, 4.0 }, std::nullopt, 0.5 });
            player.runUntil (1005.0);

            expectEquals (player.all (Event::Kind::cut).size(), cutsBefore, "Se corta la cuenta");
            const auto counts = player.all (Event::Kind::countIn);
            expect (! counts.empty(), "No hay cuenta");
            if (! counts.empty())
            {
                expectEquals (counts.front().from, 4.0);
                expectEquals (counts.front().countIn.total, 4.0);
                expectEquals (counts.front().countIn.secondsPerBeat, 0.5);
                expectEquals (counts.back().to, 0.0);
            }
            // Quedaban 2,8 pulsos de medio segundo, al 50 %.
            expectPosition (player, player.sampleAt (1003.4), 6.0);
            expectSound (player);
        }

        beginTest (utf8 ("Final de la canción: avisa una vez, en su muestra, y no corta lo que suena"));
        for (const auto& sizes : { regular, irregular })
        {
            Player player (sizes);
            player.transport.send (play (1000.0, 23.0));
            player.runUntil (1000.5);
            const auto cutsBefore = player.all (Event::Kind::cut).size();
            player.runUntil (1003.0);

            const auto ends = player.all (Event::Kind::ended);
            expectEquals (static_cast<int> (ends.size()), 1);
            if (! ends.empty())
                expectEquals (ends.front().sample, static_cast<std::int64_t> (48000));
            expectEquals (player.all (Event::Kind::cut).size(), cutsBefore, "El final corta");
            const auto song = player.all (Event::Kind::song);
            expect (! song.empty() && juce::exactlyEqual (song.back().to, 24.0), "No llega justo al final");

            // Después se puede volver a empezar.
            player.transport.send (play (1003.5, 1.0));
            player.runUntil (1004.0);
            expectPosition (player, player.sampleAt (1003.5), 1.0);
            expectSound (player);
        }
    }

    void testLateStates()
    {
        beginTest (utf8 ("Un estado que llega hasta 100 ms tarde no pierde lo del principio, y la canción sigue en su sitio"));
        for (const auto late : { 0.001, 0.050, 0.095 })
        {
            Player player (irregular);
            player.runUntil (1000.0 + late);
            player.transport.send (play (1000.0, 6.0));
            player.runUntil (1000.5);

            const auto song = player.all (Event::Kind::song);
            expect (! song.empty(), "No suena nada");
            if (! song.empty())
            {
                expectEquals (song.front().sample, player.sampleAt (1000.0 + late));
                expectEquals (song.front().from, 6.0);
            }
            expectPosition (player, player.sampleAt (1000.4), 6.4);
            expectSound (player);
        }

        beginTest (utf8 ("Una cuenta que llega tarde conserva su primer pulso y acaba a su hora"));
        {
            Player player (irregular);
            player.runUntil (1000.050);
            player.transport.send ({ 1000.0, true, 6.0, fourBeats, std::nullopt, 1.0 });
            player.runUntil (1003.0);

            const auto counts = player.all (Event::Kind::countIn);
            expect (! counts.empty(), "No hay cuenta");
            if (! counts.empty())
            {
                expectEquals (counts.front().sample, player.sampleAt (1000.050));
                expectEquals (counts.front().from, 4.0);
            }
            expectPosition (player, player.sampleAt (1002.0), 6.0);
            expectSound (player);
        }

        beginTest (utf8 ("Con más de 100 ms de retraso se sigue desde el punto actual, sin soltar lo pasado"));
        for (const auto late : { 0.110, 0.5, 10.0 })
        {
            Player player (irregular);
            player.runUntil (1000.0 + late);
            player.transport.send (play (1000.0, 6.0));
            player.runUntil (1000.0 + late + 0.5);

            const auto song = player.all (Event::Kind::song);
            expect (! song.empty(), "No suena nada");
            if (! song.empty())
            {
                expectEquals (song.front().sample, player.sampleAt (1000.0 + late));
                expectWithinAbsoluteError (song.front().from, 6.0 + late, 1.0 / 48000.0);
            }
            expectSound (player);
        }

        beginTest (utf8 ("Un estado que llega tarde pero continúa lo que sonaba no corta ni repite nada"));
        {
            Player player (irregular);
            player.transport.send (playLoop (1000.0, 4.0, { 4.0, 9.0 }));
            player.runUntil (1001.0);
            const auto cutsBefore = player.all (Event::Kind::cut).size();
            player.transport.send (play (1000.980, 4.980));
            player.runUntil (1002.0);

            expectEquals (player.all (Event::Kind::cut).size(), cutsBefore, "Se corta lo que sonaba");
            expectPosition (player, player.sampleAt (1001.5), 5.5);
            expectSound (player);
        }
    }

    void testQueue()
    {
        beginTest (utf8 ("Si la cola se llena, no se pierde el último estado"));
        for (const auto count : { 10, 100, 1000, 10000 })
        {
            Player player (irregular);
            // Nadie lee mientras llegan, y todos son para más tarde.
            for (int i = 0; i < count; ++i)
                player.transport.send (play (1000.5, 1.0 + i % 7));
            player.transport.send (play (1000.5, 17.0));
            player.runUntil (1001.0);
            expectPosition (player, player.sampleAt (1000.5), 17.0);

            // Y se siguen aceptando los siguientes.
            player.transport.send (pause (1001.5, 18.0));
            player.runUntil (1002.0);
            expect (player.stretchAt (player.sampleAt (1001.5)) == nullptr, "No llega la pausa");
            expectSound (player);
        }

        beginTest (utf8 ("Al abrir un aparato vale el último estado, no los que esperaban"));
        {
            Player player (irregular);
            player.transport.send (play (1000.0, 5.0));
            player.transport.send (pause (1001.0, 6.0));
            player.transport.send (play (1002.0, 12.0));
            player.skipUntil (1004.0);
            player.transport.restartQueue();
            player.runUntil (1005.0);

            const auto song = player.all (Event::Kind::song);
            expect (! song.empty(), "No suena nada");
            if (! song.empty())
            {
                expectEquals (song.front().sample, player.sampleAt (1004.0));
                expectWithinAbsoluteError (song.front().from, 14.0, 1.0 / 48000.0);
            }
            expectSound (player);
        }

        beginTest (utf8 ("Se pierde y vuelve la salida: la canción sigue por donde iría, sin soltar lo pasado"));
        {
            Player player (irregular);
            player.transport.send (play (1000.0, 0.0));
            player.runUntil (1001.0);
            expectPosition (player, player.sampleAt (1000.5), 0.5);
            player.events.clear();
            player.skipUntil (1011.0);
            player.transport.restartQueue();
            player.runUntil (1012.0);

            const auto song = player.all (Event::Kind::song);
            expect (! song.empty(), "No vuelve a sonar");
            if (! song.empty())
            {
                expectEquals (song.front().sample, player.sampleAt (1011.0));
                expectWithinAbsoluteError (song.front().from, 11.0, 1.0 / 48000.0);
            }
            expectSound (player);
        }

        beginTest (utf8 ("Al abrir un aparato con la cola llena vale el último estado"));
        {
            Player player (irregular);
            for (int i = 0; i < 1000; ++i)
                player.transport.send (play (1000.0, 1.0));
            player.transport.send (pause (1000.0, 3.0));
            player.transport.restartQueue();
            player.runUntil (1001.0);
            expect (player.all (Event::Kind::song).empty(), utf8 ("Suena, y lo último fue una pausa"));
            expectSound (player);
        }
    }

    void testNewSong()
    {
        beginTest (utf8 ("Una canción nueva corta la anterior, queda en pausa y descarta sus estados"));
        {
            Player player (irregular);
            player.transport.send (play (1000.0, 2.0));
            player.runUntil (1001.0);
            player.transport.send (play (1001.5, 8.0)); // aún por aplicar
            player.transport.reset (5.0);
            player.runUntil (1003.0);

            expect (hasCutAt (player, 48000), utf8 ("No corta la canción anterior"));
            expect (player.stretchAt (48000) == nullptr, "Sigue sonando la anterior");
            expect (player.stretchAt (player.sampleAt (1001.5)) == nullptr, "Se aplica un estado de la anterior");
            expectSound (player);

            // Abrir un aparato tampoco recupera los de la anterior.
            player.transport.restartQueue();
            player.runUntil (1004.0);
            expect (player.stretchAt (player.sampleAt (1003.5)) == nullptr, "Vuelve la anterior");

            // La duración es la de la nueva.
            player.transport.send (play (1004.5, 4.0));
            player.runUntil (1006.0);
            expectPosition (player, player.sampleAt (1005.0), 4.5);
            const auto ends = player.all (Event::Kind::ended);
            expect (ends.size() == 1 && ends.front().sample == player.sampleAt (1005.5), "No termina a su hora");
            expectSound (player);
        }

        beginTest (utf8 ("Un estado mandado justo después de la canción nueva es el suyo"));
        {
            Player player (irregular);
            player.transport.send (play (1000.0, 2.0));
            player.runUntil (1001.0);
            player.transport.reset (5.0);
            player.transport.send (play (1001.5, 1.0));
            player.runUntil (1002.0);

            expect (hasCutAt (player, 48000), utf8 ("No corta la canción anterior"));
            expect (player.stretchAt (player.sampleAt (1001.25)) == nullptr, "Suena antes de su hora");
            expectPosition (player, player.sampleAt (1001.5), 1.0);
            expectSound (player);
        }
    }

    void testLoops()
    {
        beginTest (utf8 ("Cien vueltas: cada una empieza en su muestra, sin acumular error"));
        // Una vuelta que no mide un número entero de muestras: redondear cada una por separado se nota.
        for (const auto& countIn : { noCountIn, CountIn { 3.0, 0.1234567, 3.0 } })
            for (const auto& sizes : { regular, irregular })
            {
                constexpr double from = 4.0, to = 4.7654321, speed = 0.77;
                const auto pass = (to - from) / speed;
                Player player (sizes, 44100.0);
                player.transport.send ({ 1000.0, true, from, countIn, Loop { from, to }, speed });
                player.runUntil (1000.0 + pass * 101.5);

                std::vector<std::int64_t> starts;
                auto fits = true;
                const Event* last = nullptr;
                for (const auto& event : player.events)
                {
                    if (event.kind != Event::Kind::song)
                        continue;
                    if (last == nullptr || event.from < last->to)
                    {
                        starts.push_back (event.sample);
                        fits = fits && juce::exactlyEqual (event.from, from)
                               && (last == nullptr || juce::exactlyEqual (last->to, to));
                    }
                    last = &event;
                }

                expect (fits, "Una vuelta no va justo de principio a fin del trozo");
                expectEquals (static_cast<int> (starts.size()), 102);
                for (std::size_t i = 0; i < starts.size(); ++i)
                {
                    const auto time = 1000.0 + pass * static_cast<double> (i)
                                      + countIn.beats * countIn.secondsPerBeat / speed;
                    if (std::abs (starts[i] - player.sampleAt (time)) > 1)
                    {
                        expect (false, "La vuelta " + juce::String (i) + " no empieza a su hora");
                        break;
                    }
                }
                expectSound (player);
            }

        beginTest (utf8 ("Un estado aplicado justo en el límite de una vuelta no inventa una cuenta"));
        {
            auto counts = 0;
            for (const auto speed : { 0.5, 0.7, 0.77, 1.0, 1.3 })
                for (const auto length : { 0.7654321, 2.3376623376623376, 6.1 })
                    for (int pass = 1; pass <= 200; ++pass)
                    {
                        // La hora del límite, y las que quedan justo a sus lados.
                        auto time = 1000.0 + pass * length / speed;
                        for (int i = 0; i < 4; ++i)
                            time = std::nextafter (time, 0.0);
                        for (int i = 0; i < 9; ++i, time = std::nextafter (time, 2000.0))
                        {
                            // El primer bloque cae justo en esa hora: el estado llega tarde.
                            Transport transport;
                            CountInCounter sink;
                            transport.reset (24.0);
                            transport.send ({ 1000.0, true, 4.0, noCountIn, Loop { 4.0, 4.0 + length }, speed });
                            transport.process (time, 64, 48000.0, sink);
                            counts += sink.counts;
                        }
                    }
            expectEquals (counts, 0);
        }

        beginTest (utf8 ("La vuelta corta lo que sonaba en su muestra y sigue sin cuenta"));
        {
            Player player (irregular);
            player.transport.send ({ 1000.0, true, 9.0, noCountIn, Loop { 4.0, 10.0 }, 1.0 });
            player.runUntil (1002.0);
            expect (hasCutAt (player, 48000), "La vuelta no corta");
            const auto* stretch = player.stretchAt (48000);
            expect (stretch != nullptr && juce::exactlyEqual (stretch->from, 4.0) && stretch->kind == Event::Kind::song);
            expectSound (player);
        }

        beginTest (utf8 ("Un trozo más corto que un bloque da todas sus vueltas"));
        {
            // 24 muestras por vuelta y bloques de 512.
            Player player ({ 512 });
            player.transport.send (playLoop (1000.0, 4.0, { 4.0, 4.0005 }));
            player.runUntil (1000.1);
            const auto song = player.all (Event::Kind::song);
            expect (! song.empty() && song.back().end() == 4800, "Deja de sonar");
            expect (hasCutAt (player, 24) && hasCutAt (player, 2400), "Faltan vueltas");
            expectSound (player);
        }

        beginTest (utf8 ("Un trozo más corto que una muestra no se queda en un bucle sin fin"));
        for (const auto length : { 1.0e-5, 1.0e-9, 1.0e-13 })
        {
            Player player (irregular);
            player.transport.send (playLoop (1000.0, 4.0, { 4.0, 4.0 + length }));
            try
            {
                player.runUntil (1000.1);
                player.transport.send (play (1000.2, 8.0));
                player.runUntil (1000.5);
                expectPosition (player, player.sampleAt (1000.4), 8.2);
            }
            catch (const std::length_error&)
            {
                expect (false, "No para de dar vueltas dentro de un bloque");
            }
        }
    }

    void testThreads()
    {
        beginTest (utf8 ("Los estados que llegan con el audio en marcha en otro hilo se leen enteros"));
        {
            // Todos dicen lo mismo de la canción: que va por los segundos que pasan de 1000. Si se
            // mezclaran los datos de dos estados, habría un salto.
            Player player (regular, 48000.0, 1.0e6);
            player.transport.send (play (1000.0, 0.0));
            player.runUntil (1000.1);
            const auto cutsBefore = player.all (Event::Kind::cut).size();

            std::atomic<bool> finished { false };
            std::thread page ([&]
            {
                for (int i = 1; i <= 100000; ++i)
                    player.transport.send (play (1000.0 + i / 64.0, i / 64.0));
                finished = true;
            });
            double time = 1000.1;
            while (! finished)
                player.runUntil (time += 0.1);
            page.join();
            player.runUntil (time + 1.0);

            expectEquals (player.all (Event::Kind::cut).size(), cutsBefore, "Un estado se lee a medias");
            expectPosition (player, player.sampleAt (time + 0.5), time + 0.5 - 1000.0);
            expectSound (player);
        }
    }

    void testLookAhead()
    {
        beginTest (utf8 ("Lo que viene: los 150 ms siguientes dentro de una vuelta"));
        {
            Player player;
            player.transport.send (play (clockStart, 6.0));
            player.runUntil (1001.0);
            expectStretches (player, { { 1001.0, 7.0, 7.15, 1.0 } });
        }

        beginTest (utf8 ("Lo que viene a otra velocidad: 150 ms reales"));
        {
            Player player;
            player.transport.send (play (clockStart, 6.0, 0.5));
            player.runUntil (1001.0);
            expectStretches (player, { { 1001.0, 6.5, 6.575, 0.5 } });
        }

        beginTest (utf8 ("Lo que viene tras la cuenta atrás, desde que acabe"));
        {
            Player player;
            player.transport.send ({ clockStart, true, 6.0, { 2.0, 0.5, 4.0 }, std::nullopt, 1.0 });
            player.runUntil (1000.5);
            expectStretches (player, {});
            player.runUntil (1000.9);
            expectStretches (player, { { 1001.0, 6.0, 6.05, 1.0 } });
        }

        beginTest (utf8 ("Lo que viene al dar la vuelta al bucle"));
        {
            Player player;
            player.transport.send (playLoop (clockStart, 4.0, { 4.0, 6.0 }));
            player.runUntil (1001.9);
            expectStretches (player, { { 1001.9, 5.9, 6.0, 1.0 }, { 1002.0, 4.0, 4.05, 1.0 } });
        }

        beginTest (utf8 ("Lo que viene al acabar la canción llega hasta el final, y después nada"));
        {
            Player player;
            player.transport.send (play (clockStart, 23.0));
            player.runUntil (1000.9);
            expectStretches (player, { { 1000.9, 23.9, 24.0, 1.0 } });
            player.runUntil (1002.0);
            expectStretches (player, {});
        }

        beginTest (utf8 ("Parado o en pausa no viene nada"));
        {
            Player player;
            expectStretches (player, {});
            player.transport.send (play (clockStart, 6.0));
            player.transport.send (pause (1000.5, 6.5));
            player.runUntil (1001.0);
            expectStretches (player, {});
        }
    }

    void expectStretches (const Player& player, const std::vector<Transport::Stretch>& expected)
    {
        const auto time = player.events.empty() ? clockStart : clockStart + static_cast<double> (player.blocksUpTo()) / player.sampleRate;
        const auto found = player.transport.lookAhead (time, 0.15);
        expectEquals (static_cast<int> (found.size), static_cast<int> (expected.size()));
        for (std::size_t i = 0; i < std::min (found.size, expected.size()); ++i)
        {
            expectWithinAbsoluteError (found.items[i].time, expected[i].time, 1.0e-4);
            expectWithinAbsoluteError (found.items[i].from, expected[i].from, 1.0e-4);
            expectWithinAbsoluteError (found.items[i].to, expected[i].to, 1.0e-4);
            expectWithinAbsoluteError (found.items[i].speed, expected[i].speed, 1.0e-9);
        }
    }

    void expectSound (const Player& player)
    {
        const auto problem = player.problem();
        expect (problem.isEmpty(), problem);
    }

    void expectPosition (const Player& player, std::int64_t sample, double seconds)
    {
        const auto* stretch = player.stretchAt (sample);
        if (stretch == nullptr || stretch->kind != Event::Kind::song)
        {
            expect (false, utf8 ("No suena la canción en la muestra ") + juce::String (sample));
            return;
        }
        expectWithinAbsoluteError (Player::valueAt (*stretch, sample), seconds, 1.5 / player.sampleRate);
    }

    static bool hasCutAt (const Player& player, std::int64_t sample)
    {
        return std::any_of (player.events.begin(), player.events.end(), [sample] (const Event& e)
        {
            return e.kind == Event::Kind::cut && e.sample == sample;
        });
    }
};

TransportTests transportTests;
}
