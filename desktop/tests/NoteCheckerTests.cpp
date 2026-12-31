#include "FakeMessages.h"
#include "MemoryCounter.h"
#include "NoteChecker.h"
#include "Signals.h"

#include <juce_events/juce_events.h>

#include <thread>

namespace
{
using namespace trastazo;
using trastazo::fakes::Messages;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

constexpr double rate = 48000.0;
constexpr int block = 64;
constexpr double audioStart = 100.0;
const std::vector<int> standard { 40, 45, 50, 55, 59, 64 };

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

/** Entrega lo que vaya llegando hasta que se cumpla `done`, como mucho durante 5 s. */
bool deliverUntil (Messages& messages, const std::function<bool()>& done)
{
    const auto end = juce::Time::getMillisecondCounter() + 5000;
    while (! done() && juce::Time::getMillisecondCounter() < end)
    {
        messages.arrived.wait (10);
        messages.deliver();
    }
    return done();
}

/** Un comprobador con la batería conectada y lo que va entregando: "5: e0 0+". */
struct DrumRig
{
    Messages messages;
    NoteChecker checker { messages.post() };
    std::vector<juce::String> drums;
    int guitar = 0;

    DrumRig()
    {
        checker.onResults ([this] (int, const std::vector<Verdict>&) { ++guitar; });
        checker.onDrumResults ([this] (int target, const std::vector<Verdict>& verdicts, const std::vector<int>& early)
        {
            juce::StringArray said;
            for (const auto index : early)
                said.add ("e" + juce::String (index));
            for (const auto& verdict : verdicts)
                said.add (juce::String (verdict.index) + (verdict.hit ? "+" : "-"));
            drums.push_back (juce::String (target) + ": " + said.joinIntoString (" "));
        });
        checker.setDrumsConnected (true);
    }

    bool waitForDrums() { return deliverUntil (messages, [this] { return ! drums.empty(); }); }
    juce::String said() const { return juce::StringArray (drums.data(), static_cast<int> (drums.size())).joinIntoString ("; "); }
    /** Lo que llegue en un rato, para comprobar que no llega nada. */
    void settle()
    {
        juce::Thread::sleep (50);
        messages.deliver();
    }
};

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
            // Antes puede llegar un resultado de las notas anteriores, que se descarta.
            expect (deliverUntil (messages, [&] { return ! delivered.empty(); }));
            expect (delivered.size() == 1 && delivered.front().target == 10 && delivered.front().hit);
        }

        beginTest (utf8 ("Las notas nuevas se aplican aunque quede audio en la cola"));
        {
            Messages messages;
            messages.stall = true; // el hilo de análisis se queda parado al dar el primer resultado
            std::vector<int> targets;
            NoteChecker checker (messages.post());
            checker.onResults ([&] (int target, const std::vector<Verdict>&) { targets.push_back (target); });
            checker.setNotes (1, standard, note);
            playNote (checker, audioStart);
            expect (messages.arrived.wait (5000));

            checker.setNotes (2, standard, note);
            playNote (checker, audioStart + 10.0);
            messages.stall = false;
            messages.resume.signal();
            expect (deliverUntil (messages, [&] { return ! targets.empty(); }), "no llega el resultado de las notas nuevas");
            expect (targets == std::vector<int> { 2 });
        }

        beginTest (utf8 ("Sin notas que comprobar no hay resultados"));
        {
            Messages messages;
            NoteChecker checker (messages.post());
            checker.setNotes (1, standard, {});
            playNote (checker, audioStart);
            expect (! messages.arrived.wait (100));
        }

        testDrums();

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

    void testDrums()
    {
        const std::vector<ExpectedHit> snare { { 1.0, Piece::snare } };

        beginTest (utf8 ("Batería: un golpe encolado desde otro hilo se juzga y sale con su target"));
        {
            DrumRig rig;
            rig.checker.setDrumNotes (5, snare);
            std::thread ([&] { rig.checker.hit (101.05, Piece::snare); }).join();
            rig.checker.song (100.0, 0.0, 2.0, 1.0);
            expect (rig.waitForDrums());
            expectEquals (rig.said(), juce::String ("5: 0+"));
        }

        beginTest (utf8 ("Batería: los fallos se deciden con el reloj, sin audio de entrada"));
        {
            DrumRig rig;
            rig.checker.setDrumNotes (6, snare);
            rig.checker.song (100.0, 0.0, 2.0, 1.0);
            rig.checker.now (101.1);
            rig.settle();
            expect (rig.drums.empty());
            rig.checker.now (101.2);
            expect (rig.waitForDrums());
            expectEquals (rig.said(), juce::String ("6: 0-"));
        }

        beginTest (utf8 ("Batería: el golpe que casa con una nota anunciada sale al momento"));
        {
            DrumRig rig;
            rig.checker.setDrumNotes (7, snare);
            rig.checker.ahead (101.0, 1.0, 1.1, 1.0);
            rig.checker.hit (100.9, Piece::snare);
            expect (rig.waitForDrums());
            expectEquals (rig.said(), juce::String ("7: e0"));
        }

        beginTest (utf8 ("Batería o guitarra según lo último pedido: nunca las dos"));
        {
            DrumRig rig;
            rig.checker.setDrumNotes (1, snare);
            rig.checker.setNotes (2, standard, { { 1.0, { 45 } } });
            expect (! rig.checker.wantsSong());
            rig.checker.hit (audioStart + 1.0, Piece::snare);
            playNote (rig.checker, audioStart);
            expect (deliverUntil (rig.messages, [&] { return rig.guitar > 0; }));
            expect (rig.drums.empty());

            rig.guitar = 0;
            rig.checker.setDrumNotes (3, snare);
            expect (rig.checker.wantsSong());
            playNote (rig.checker, audioStart + 10.0);
            rig.checker.now (audioStart + 20.0);
            expect (rig.waitForDrums());
            expectEquals (rig.said(), juce::String ("3: 0-"));
            expectEquals (rig.guitar, 0);
        }

        beginTest (utf8 ("Batería desconectada: no pide la canción y las pendientes se descartan sin contar"));
        {
            DrumRig rig;
            rig.checker.setDrumNotes (8, snare);
            rig.checker.song (100.0, 0.0, 2.0, 1.0);
            rig.settle();
            rig.checker.setDrumsConnected (false);
            expect (! rig.checker.wantsSong());
            rig.settle();
            rig.checker.now (110.0);
            rig.settle();
            expect (rig.drums.empty());
        }

        beginTest (utf8 ("Batería: una desconexión de antes de pedir notas no descarta lo primero que llega"));
        for (int i = 0; i < 20; ++i)
        {
            DrumRig rig;
            rig.checker.setDrumsConnected (false);
            rig.checker.setDrumsConnected (true);
            rig.checker.setDrumNotes (10, snare);
            rig.checker.hit (101.0, Piece::snare);
            rig.checker.song (100.0, 0.0, 2.0, 1.0);
            expect (rig.waitForDrums());
            expectEquals (rig.said(), juce::String ("10: 0+"));
            if (rig.drums.empty())
                break;
        }

        beginTest (utf8 ("Batería: encolar golpes, trozos, adelantos y la hora no reserva memoria"));
        {
            DrumRig rig;
            rig.checker.setDrumNotes (9, snare);
            auto operations = 0;
            {
                const CountedCallback counted;
                for (int i = 0; i < 20000; ++i)
                {
                    rig.checker.hit (90.0, Piece::snare);
                    rig.checker.song (90.0, 0.0, 0.1, 1.0);
                    rig.checker.ahead (90.0, 0.0, 0.1, 1.0);
                    rig.checker.now (90.0);
                }
                operations = memoryOperations;
            }
            expectEquals (operations, 0);
        }
    }
};

NoteCheckerTests noteCheckerTests;
}
