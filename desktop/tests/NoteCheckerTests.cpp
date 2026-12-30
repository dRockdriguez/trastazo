#include "MemoryCounter.h"
#include "NoteChecker.h"
#include "Signals.h"

#include <juce_events/juce_events.h>

#include <mutex>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

constexpr double rate = 48000.0;
constexpr int block = 64;
constexpr double audioStart = 100.0;
const std::vector<int> standard { 40, 45, 50, 55, 59, 64 };

/** El hilo de mensajes de mentira: guarda los trabajos hasta que el test los hace. */
struct Messages
{
    NoteChecker::Post post()
    {
        return [this] (std::function<void()> work)
        {
            {
                const std::scoped_lock scoped (mutex);
                jobs.push_back (std::move (work));
            }
            arrived.signal();
            if (stall)
                resume.wait (10000);
        };
    }

    void deliver()
    {
        std::vector<std::function<void()>> pending;
        {
            const std::scoped_lock scoped (mutex);
            pending.swap (jobs);
        }
        for (auto& job : pending)
            job();
    }

    std::mutex mutex;
    std::vector<std::function<void()>> jobs;
    juce::WaitableEvent arrived, resume;
    std::atomic<bool> stall { false };
};

struct Delivered
{
    int target = 0, index = 0;
    bool hit = false;
};

/** Una nota La2 en el segundo 1 desde `from`, atacada a tiempo: 2 s de entrada y canción. */
void playNote (NoteChecker& checker, double from, double sampleRate = rate)
{
    auto signal = signals::silence (2.0, sampleRate);
    signals::pluck (signal, sampleRate, 1.0, 45);
    for (std::size_t first = 0; first + block <= signal.size(); first += block)
    {
        const auto elapsed = static_cast<double> (first) / sampleRate;
        checker.song (from + elapsed, elapsed, static_cast<double> (first + block) / sampleRate, 1.0);
        checker.input (from + elapsed, sampleRate, signal.data() + first, block);
        // Sin dejar atrás al hilo de análisis, para que no se llene la cola.
        if (first % (block * 256) == 0)
            juce::Thread::sleep (5);
    }
}

class NoteCheckerTests final : public juce::UnitTest
{
public:
    NoteCheckerTests() : juce::UnitTest ("Comprobador de notas", "trastazo") {}

    void runTest() override
    {
        const std::vector<ExpectedNote> note { { 1.0, { 45 } } };

        beginTest (utf8 ("Los resultados salen al momento, por el hilo de mensajes y con su target"));
        {
            Messages messages;
            std::vector<Delivered> delivered;
            NoteChecker checker (messages.post());
            checker.onResults ([&] (int target, const std::vector<Verdict>& verdicts)
            {
                for (const auto& verdict : verdicts)
                    delivered.push_back ({ target, verdict.index, verdict.hit });
            });
            checker.setNotes (7, standard, note);
            playNote (checker, audioStart);
            expect (messages.arrived.wait (5000));
            expect (delivered.empty(), "antes de que lo haga el hilo de mensajes");
            messages.deliver();
            expectEquals (static_cast<int> (delivered.size()), 1);
            if (delivered.size() == 1)
            {
                expectEquals (delivered[0].target, 7);
                expectEquals (delivered[0].index, 0);
                expect (delivered[0].hit);
            }

            beginTest (utf8 ("Un resultado de unas notas que ya no son las pedidas se descarta"));
            delivered.clear();
            checker.setNotes (8, standard, note);
            playNote (checker, audioStart + 10.0);
            expect (messages.arrived.wait (5000));
            checker.setNotes (9, standard, note);
            messages.deliver();
            expect (delivered.empty());

            beginTest (utf8 ("Al cambiar de aparato sigue comprobando"));
            messages.arrived.reset();
            checker.setNotes (10, standard, note);
            playNote (checker, audioStart + 20.0, 96000.0);
            expect (messages.arrived.wait (5000));
            messages.deliver();
            expect (delivered.size() == 1 && delivered.front().target == 10 && delivered.front().hit);
        }

        beginTest (utf8 ("Sin notas que comprobar no hay resultados"));
        {
            Messages messages;
            NoteChecker checker (messages.post());
            checker.setNotes (1, standard, {});
            playNote (checker, audioStart);
            expect (! messages.arrived.wait (100));
        }

        beginTest (utf8 ("Con la cola llena el hilo de audio no espera ni pide memoria, y se puede cerrar"));
        {
            Messages messages;
            messages.stall = true; // el hilo de análisis se queda parado al dar el primer resultado
            auto checker = std::make_unique<NoteChecker> (messages.post());
            checker->setNotes (1, standard, note);
            playNote (*checker, audioStart);
            expect (messages.arrived.wait (5000));

            const std::vector<float> quiet (block, 0.0f);
            auto operations = 0;
            {
                const CountedCallback counted;
                for (int i = 0; i < 20000; ++i)
                {
                    checker->input (audioStart + 2.0 + i * block / rate, rate, quiet.data(), block);
                    checker->song (audioStart, 2.0, 2.1, 1.0);
                }
                operations = memoryOperations;
            }
            expectEquals (operations, 0);
            expect (checker->droppedItems() > 0);
            messages.stall = false;
            messages.resume.signal();
            checker.reset();
            messages.deliver(); // ya sin comprobador: no hace nada
        }
    }
};

NoteCheckerTests noteCheckerTests;
}
