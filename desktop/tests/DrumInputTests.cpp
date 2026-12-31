#include "DrumInput.h"
#include "MemoryCounter.h"

#include <juce_core/juce_core.h>

#include <map>
#include <optional>
#include <utility>
#include <vector>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

/** Apunta lo que reparte la entrada, sin pedir memoria. */
struct Rig
{
    Rig()
    {
        sounds.reserve (1 << 10);
        scored.reserve (1 << 10);
    }

    std::vector<std::pair<int, int>> sounds;
    std::vector<std::pair<double, Piece>> scored;
    double clock = 500.0;
    DrumInput input { { [this] { return clock; },
                        [this] (int key, int velocity) { sounds.push_back ({ key, velocity }); },
                        [this] (double time, Piece piece) { scored.push_back ({ time, piece }); } } };
};

class DrumInputTests final : public juce::UnitTest
{
public:
    DrumInputTests() : juce::UnitTest (utf8 ("Entrada de batería"), "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Asignación inicial: cada número va a su pad y los demás a ninguno"));
        {
            const std::vector<std::pair<Pad, std::vector<int>>> expected {
                { Pad::kick, { 35, 36 } }, { Pad::snare, { 37, 38, 40 } }, { Pad::hiHatClosed, { 22, 42 } },
                { Pad::hiHatOpen, { 26, 46 } }, { Pad::hiHatPedal, { 44 } }, { Pad::highTom, { 48, 50 } },
                { Pad::midTom, { 45, 47 } }, { Pad::floorTom, { 41, 43, 58 } }, { Pad::crash, { 49, 52, 55, 57 } },
                { Pad::ride, { 51, 53, 59 } } };
            std::map<int, Pad> byNote;
            for (const auto& [pad, notes] : expected)
                for (const auto note : notes)
                    byNote[note] = pad;

            const Rig rig;
            for (int note = 0; note < 128; ++note)
            {
                const auto found = byNote.find (note);
                expect (rig.input.padFor (note) == (found != byNote.end() ? std::optional (found->second) : std::nullopt),
                        juce::String (note));
            }
        }

        beginTest (utf8 ("Un golpe suena como su pieza y se puntúa a la hora del motor"));
        {
            Rig rig;
            rig.input.hit (40, 90);
            rig.clock = 501.0;
            rig.input.hit (26, 20);
            expect (rig.sounds == std::vector<std::pair<int, int>> { { 38, 90 }, { 46, 20 } });
            expect (rig.scored == std::vector<std::pair<double, Piece>> { { 500.0, Piece::snare }, { 501.0, Piece::hiHat } });
        }

        beginTest (utf8 ("Un pad sin pieza no suena ni se puntúa, pero el panel lo ve"));
        {
            Rig rig;
            rig.input.hit (25, 90);
            rig.input.hit (38, 90);
            expectEquals (static_cast<int> (rig.sounds.size()), 1);
            expectEquals (static_cast<int> (rig.scored.size()), 1);
            expect (rig.input.takeNote() == std::optional (25));
            expect (rig.input.takeNote() == std::optional (38));
            expect (! rig.input.takeNote().has_value());
        }

        beginTest (utf8 ("Cambiar la pieza de un pad y volver a la asignación inicial"));
        {
            Rig rig;
            rig.input.assign ({ { 38, Pad::crash }, { 25, Pad::kick } });
            expect (rig.input.padFor (38) == std::optional (Pad::crash) && rig.input.padFor (25) == std::optional (Pad::kick));
            rig.input.hit (38, 90);
            expect (rig.sounds == std::vector<std::pair<int, int>> { { 49, 90 } });
            rig.input.assign ({});
            expect (rig.input.padFor (38) == std::optional (Pad::snare) && ! rig.input.padFor (25).has_value());
        }

        beginTest (utf8 ("Con la cola del panel llena el golpe no espera ni pide memoria"));
        {
            Rig rig;
            auto operations = 0;
            {
                const CountedCallback counted;
                for (int i = 0; i < 1000; ++i)
                    rig.input.hit (38, 90);
                operations = memoryOperations;
            }
            expectEquals (operations, 0);
            expectGreaterThan (rig.input.droppedHits(), 0);
            expectEquals (static_cast<int> (rig.sounds.size()), 1000);
        }
    }
};

DrumInputTests drumInputTests;
}
