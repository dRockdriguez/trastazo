#include "DrumJudge.h"

#include <juce_core/juce_core.h>

#include <vector>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

constexpr double songStart = 100.0; // hora a la que se oye el segundo 0 de la canción

/** El juez con lo que ha decidido hasta ahora, en texto: "0✓ 1✗", y los adelantos: "e0". */
struct Run
{
    DrumJudge judge;
    std::vector<Verdict> verdicts;
    std::vector<int> early;

    void publish (double from, double to, double speed = 1.0) { judge.song (songStart + from / speed, from, to, speed); }

    juce::String at (double now)
    {
        judge.takeVerdicts (now, verdicts, early);
        juce::StringArray said;
        for (const auto index : early)
            said.add ("e" + juce::String (index));
        for (const auto& verdict : verdicts)
            said.add (juce::String (verdict.index) + (verdict.hit ? "+" : "-"));
        verdicts.clear();
        early.clear();
        return said.joinIntoString (" ");
    }
};

class DrumJudgeTests final : public juce::UnitTest
{
public:
    DrumJudgeTests() : juce::UnitTest (utf8 ("Juez de batería"), "trastazo") {}

    void runTest() override
    {
        hitAndMiss();
        oneHitOneNote();
        throughTheSong();
        announced();
    }

private:
    void hitAndMiss()
    {
        beginTest (utf8 ("A tiempo: la caja golpeada 140 ms antes o 140 ms después es correcta"));
        for (const auto offset : { -0.14, 0.14 })
        {
            Run run;
            run.judge.setNotes ({ { 1.0, Piece::snare } });
            run.publish (0.0, 2.0);
            run.judge.hit (songStart + 1.0 + offset, Piece::snare);
            expectEquals (run.at (songStart + 2.0), juce::String ("0+"));
        }

        beginTest (utf8 ("A tiempo y fuera de tiempo: otra pieza, nada o 160 ms dejan la nota incorrecta, pasado el margen"));
        for (const auto& [offset, piece] : std::initializer_list<std::pair<double, Piece>> {
                 { 0.0, Piece::kick }, { -0.16, Piece::snare }, { 0.16, Piece::snare } })
        {
            Run run;
            run.judge.setNotes ({ { 1.0, Piece::snare } });
            run.publish (0.0, 2.0);
            run.judge.hit (songStart + 1.0 + offset, piece);
            expectEquals (run.at (songStart + 1.16), juce::String());
            expectEquals (run.at (songStart + 1.18), juce::String ("0-"));
            expectEquals (run.at (songStart + 2.0), juce::String());
        }
        {
            Run run;
            run.judge.setNotes ({ { 1.0, Piece::snare } });
            run.publish (0.0, 2.0);
            expectEquals (run.at (songStart + 1.18), juce::String ("0-"));
        }

        beginTest (utf8 ("Golpe adelantado: vale el que llega antes de publicarse la nota"));
        {
            Run run;
            run.judge.setNotes ({ { 1.0, Piece::snare } });
            run.judge.hit (songStart + 0.86, Piece::snare);
            expectEquals (run.at (songStart + 0.9), juce::String());
            run.publish (0.0, 2.0);
            expectEquals (run.at (songStart + 0.95), juce::String ("0+"));
        }

        beginTest (utf8 ("Golpe adelantado: el guardado que ya queda fuera del margen se olvida"));
        {
            Run run;
            run.judge.setNotes ({ { 1.0, Piece::snare } });
            run.judge.hit (songStart + 0.8, Piece::snare);
            run.at (songStart + 1.0);
            run.publish (0.0, 2.0);
            expectEquals (run.at (songStart + 1.2), juce::String ("0-"));
        }

        beginTest (utf8 ("Media velocidad: el margen sigue en 150 ms reales"));
        {
            Run run;
            run.judge.setNotes ({ { 1.0, Piece::snare }, { 2.0, Piece::snare } });
            run.publish (0.0, 3.0, 0.5);
            run.judge.hit (songStart + 2.14, Piece::snare);
            run.judge.hit (songStart + 4.16, Piece::snare);
            expectEquals (run.at (songStart + 5.0), juce::String ("0+ 1-"));
        }
    }
    void oneHitOneNote()
    {
        beginTest (utf8 ("Dos notas y un golpe: vale para una, la más antigua, aunque lleguen desordenadas"));
        {
            Run run;
            run.judge.setNotes ({ { 1.1, Piece::snare }, { 1.0, Piece::snare } });
            run.publish (0.0, 2.0);
            run.judge.hit (songStart + 1.05, Piece::snare);
            expectEquals (run.at (songStart + 2.0), juce::String ("1+ 0-"));
        }

        beginTest (utf8 ("Tres piezas a la vez: cada una cuenta por separado; sin la caja, 2 y 1"));
        {
            Run run;
            run.judge.setNotes ({ { 1.0, Piece::kick }, { 1.0, Piece::snare }, { 1.0, Piece::hiHat } });
            run.publish (0.0, 2.0);
            run.judge.hit (songStart + 1.0, Piece::kick);
            run.judge.hit (songStart + 1.0, Piece::hiHat);
            expectEquals (run.at (songStart + 2.0), juce::String ("0+ 2+ 1-"));
        }

        beginTest (utf8 ("Charles: el pisado solo con el pie, y el pie no acierta el de baqueta"));
        {
            Run run;
            run.judge.setNotes ({ { 1.0, Piece::hiHatPedal }, { 2.0, Piece::hiHat } });
            run.publish (0.0, 3.0);
            run.judge.hit (songStart + 1.0, Piece::hiHat);
            run.judge.hit (songStart + 2.0, Piece::hiHatPedal);
            expectEquals (run.at (songStart + 3.0), juce::String ("0- 1-"));
        }
    }

    void throughTheSong()
    {
        beginTest (utf8 ("Bucle: cada vuelta cuenta, también la nota pegada al final"));
        {
            Run run;
            run.judge.setNotes ({ { 0.0, Piece::snare }, { 1.999, Piece::kick } });
            run.judge.song (songStart, 0.0, 2.0, 1.0);
            run.judge.hit (songStart, Piece::snare);
            run.judge.song (songStart + 2.0, 0.0, 2.0, 1.0);
            run.judge.hit (songStart + 1.999, Piece::kick);
            run.judge.hit (songStart + 2.0, Piece::snare);
            expectEquals (run.at (songStart + 6.0), juce::String ("0+ 1+ 0+ 1-"));
        }

        beginTest (utf8 ("Salto atrás y adelante: lo que no se ha recorrido no cuenta"));
        {
            Run run;
            run.judge.setNotes ({ { 0.5, Piece::snare }, { 2.0, Piece::snare }, { 5.0, Piece::snare } });
            run.judge.song (songStart, 0.0, 1.0, 1.0);
            run.judge.song (songStart + 1.0, 4.0, 6.0, 1.0);
            expectEquals (run.at (songStart + 4.0), juce::String ("0- 2-"));
            run.judge.song (songStart + 4.0, 0.0, 1.0, 1.0);
            expectEquals (run.at (songStart + 8.0), juce::String ("0-"));
        }

        beginTest (utf8 ("Pausa: la nota que no ha llegado a la línea no cuenta"));
        {
            Run run;
            run.judge.setNotes ({ { 0.5, Piece::snare }, { 1.5, Piece::snare } });
            run.judge.song (songStart, 0.0, 1.0, 1.0);
            expectEquals (run.at (songStart + 9.0), juce::String ("0-"));
        }

        beginTest (utf8 ("`since`: lo que suena antes de esa hora no se comprueba"));
        {
            Run run;
            run.judge.setNotes ({ { 0.5, Piece::snare } }, songStart + 10.0);
            run.publish (0.0, 1.0);
            expectEquals (run.at (songStart + 9.0), juce::String());
            run.judge.song (songStart + 10.0, 0.0, 1.0, 1.0);
            expectEquals (run.at (songStart + 12.0), juce::String ("0-"));
        }

        beginTest (utf8 ("Notas nuevas: las pendientes de antes se descartan"));
        {
            Run run;
            run.judge.setNotes ({ { 0.5, Piece::snare } });
            run.publish (0.0, 1.0);
            run.judge.setNotes ({ { 0.5, Piece::kick } });
            expectEquals (run.at (songStart + 9.0), juce::String());
        }

        beginTest (utf8 ("Batería desconectada: las pendientes se descartan sin contar y al volver se comprueba"));
        {
            Run run;
            run.judge.setNotes ({ { 0.5, Piece::snare }, { 1.5, Piece::snare } });
            run.publish (0.0, 1.0);
            run.judge.discard();
            expectEquals (run.at (songStart + 1.0), juce::String());
            run.judge.song (songStart + 1.2, 1.2, 2.0, 1.0);
            expectEquals (run.at (songStart + 9.0), juce::String ("1-"));
        }
    }

    void announced()
    {
        beginTest (utf8 ("Notas nuevas: lo ya decidido de las anteriores no sale como de las nuevas"));
        {
            Run run;
            run.judge.setNotes ({ { 0.0, Piece::snare } });
            run.publish (0.0, 0.001);
            run.judge.hit (songStart, Piece::snare);
            run.judge.setNotes ({ { 3.0, Piece::kick } });
            expectEquals (run.at (songStart + 0.01), juce::String());
        }

        beginTest (utf8 ("Golpe adelantado y cambio de velocidad: la nota que ya ha destellado no se falla"));
        {
            Run run;
            run.judge.setNotes ({ { 1.0, Piece::snare } });
            run.judge.ahead (songStart + 0.86, 0.86, 1.01, 1.0);
            run.judge.hit (songStart + 0.86, Piece::snare);
            expectEquals (run.at (songStart + 0.861), juce::String ("e0"));
            run.judge.song (songStart + 0.87, 0.87, 1.05, 0.25);
            expectEquals (run.at (songStart + 3.0), juce::String ("0+"));
        }

        beginTest (utf8 ("Golpe adelantado: el que casa con una nota anunciada sale al momento y cuenta una vez al publicarse"));
        {
            Run run;
            run.judge.setNotes ({ { 1.0, Piece::snare } });
            run.judge.ahead (songStart + 0.9, 0.9, 1.05, 1.0);
            run.judge.ahead (songStart + 0.91, 0.91, 1.06, 1.0);
            run.judge.hit (songStart + 0.86, Piece::snare);
            expectEquals (run.at (songStart + 0.87), juce::String ("e0"));
            run.judge.song (songStart + 0.99, 0.99, 1.01, 1.0);
            expectEquals (run.at (songStart + 0.99), juce::String ("0+"));
            expectEquals (run.at (songStart + 3.0), juce::String());
        }

        beginTest (utf8 ("Golpe adelantado: también el que llega antes de que se anuncie la nota"));
        {
            Run run;
            run.judge.setNotes ({ { 1.0, Piece::snare } });
            run.judge.hit (songStart + 0.86, Piece::snare);
            run.judge.ahead (songStart + 0.9, 0.9, 1.05, 1.0);
            expectEquals (run.at (songStart + 0.9), juce::String ("e0"));
        }

        beginTest (utf8 ("Golpe adelantado y pausa: si la nota no se publica, no cuenta"));
        {
            Run run;
            run.judge.setNotes ({ { 1.0, Piece::snare } });
            run.judge.ahead (songStart + 0.9, 0.9, 1.05, 1.0);
            run.judge.hit (songStart + 0.9, Piece::snare);
            expectEquals (run.at (songStart + 9.0), juce::String ("e0"));
            // Al seguir más tarde la nota se vuelve a pedir: el golpe de antes ya no vale.
            run.judge.song (songStart + 10.0, 1.0, 1.1, 1.0);
            expectEquals (run.at (songStart + 12.0), juce::String ("0-"));
        }

        beginTest (utf8 ("Anunciada y sin golpe: al publicarse se comprueba como las demás, sin fallarse antes"));
        {
            Run run;
            run.judge.setNotes ({ { 1.0, Piece::snare } });
            run.judge.ahead (songStart + 0.9, 0.9, 1.05, 1.0);
            expectEquals (run.at (songStart + 0.95), juce::String());
            run.judge.song (songStart + 0.99, 0.99, 1.01, 1.0);
            run.judge.hit (songStart + 1.05, Piece::snare);
            expectEquals (run.at (songStart + 2.0), juce::String ("0+"));
        }

        beginTest (utf8 ("Bucle: un golpe adelantado a la primera nota de la vuelta cuenta en esa vuelta"));
        {
            Run run;
            run.judge.setNotes ({ { 0.0, Piece::snare } });
            run.judge.song (songStart, 0.0, 1.95, 1.0);
            run.judge.hit (songStart, Piece::snare);
            run.judge.ahead (songStart + 2.0, 0.0, 0.1, 1.0);
            run.judge.hit (songStart + 1.9, Piece::snare);
            expectEquals (run.at (songStart + 1.95), juce::String ("e0 0+"));
            run.judge.song (songStart + 2.0, 0.0, 0.1, 1.0);
            expectEquals (run.at (songStart + 3.0), juce::String ("0+"));
        }
    }

};

DrumJudgeTests drumJudgeTests;
}
