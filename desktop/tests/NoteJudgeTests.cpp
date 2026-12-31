#include "NoteJudge.h"
#include "Signals.h"

#include <juce_core/juce_core.h>

#include <algorithm>
#include <cmath>
#include <functional>
#include <map>
#include <optional>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

constexpr double rate = 44100.0;
constexpr int block = 64;
constexpr double audioStart = 100.0; // hora de la primera muestra
constexpr double songStart = 101.0;  // hora a la que empieza la canción

const std::vector<int> standard { 40, 45, 50, 55, 59, 64 };

struct Pluck
{
    double second; // de la canción, a velocidad 1
    int key;
    float level = 0.25f;
    double until = 100.0; // cuando se apaga la cuerda
};

/** Empezar de cero sin cuenta atrás: en `at` se vuelven a pedir las notas, y la canción antigua
    sigue sonando hasta `startsAt`, donde vuelve a empezar desde 0, a velocidad 1. */
struct Restart
{
    double at = 0.0, startsAt = 0.0; // desde que empezó a sonar
};

struct Decision
{
    bool hit = false;
    double at = 0.0; // hora de la última muestra entregada al decidir
    int times = 0;
    juce::String sequence; // "✓" o "✗" por cada vez que se decidió
};

/** Toca la señal y la canción bloque a bloque, como el motor. */
struct Run
{
    std::vector<ExpectedNote> notes;
    std::vector<Pluck> plucks;
    double speed = 1.0;
    double seconds = 4.0;
    std::vector<int> strings = standard;

    std::vector<std::pair<double, float>> scrapes; // segundo y nivel
    // Segundo de la canción al cabo de `elapsed` de darle a reproducir. Sin valor, en pausa.
    std::function<std::optional<double> (double elapsed)> position;
    double loopEnd = 0.0;  // si no es 0, el trozo de 0 a `loopEnd` se repite, a velocidad 1
    double pauseAt = 100.0; // cuando se pausa el trozo, desde que empezó a sonar
    std::optional<Restart> restart;

    std::vector<float> signal() const
    {
        auto result = signals::silence (seconds, rate);
        for (const auto& [second, level] : scrapes)
            signals::scrape (result, rate, songStart - audioStart + second, level);
        for (const auto& pluck : plucks)
            signals::pluck (result, rate, songStart - audioStart + pluck.second, pluck.key,
                            pluck.level, songStart - audioStart + pluck.until);
        return result;
    }

    std::map<int, Decision> play() const
    {
        const auto signal = this->signal();

        NoteJudge judge;
        judge.setNotes (strings, notes);
        std::map<int, Decision> decisions;
        std::vector<Verdict> verdicts;
        bool restarted = false;
        for (std::size_t first = 0; first + block <= signal.size(); first += block)
        {
            const auto time = audioStart + static_cast<double> (first) / rate;
            const auto end = time + block / rate;
            const auto at = [this] (double elapsed)
            {
                return position ? position (elapsed) : std::optional<double> (elapsed * speed);
            };
            // Como `Transport`, el primer trozo empieza justo donde empieza la canción.
            const auto starts = std::max (time, songStart);
            if (restart)
            {
                if (! restarted && starts - songStart >= restart->at)
                {
                    judge.setNotes (strings, notes, songStart + restart->startsAt);
                    restarted = true;
                }
                // El bloque que cruza `startsAt` se parte en dos trozos.
                const auto elapsed = starts - songStart;
                const auto last = end - songStart;
                const auto cut = std::clamp (restart->startsAt, elapsed, std::max (elapsed, last));
                if (cut > elapsed)
                    judge.song (starts, elapsed, cut, 1.0);
                if (last > cut)
                    judge.song (songStart + cut,
                                cut >= restart->startsAt ? cut - restart->startsAt : cut,
                                cut >= restart->startsAt ? last - restart->startsAt : last, 1.0);
            }
            else if (loopEnd > 0.0)
            {
                // Como `Transport`, el bloque que cruza el final se parte en dos trozos.
                const auto last = std::min (end - songStart, pauseAt);
                for (auto elapsed = starts - songStart; elapsed < last;)
                {
                    const auto lap = std::floor (elapsed / loopEnd);
                    const auto next = std::min (last, (lap + 1.0) * loopEnd);
                    judge.song (songStart + elapsed, elapsed - lap * loopEnd, next - lap * loopEnd, 1.0);
                    elapsed = next;
                }
            }
            else if (end > songStart)
                if (const auto from = at (starts - songStart), to = at (end - songStart); from && to && *to > *from)
                    judge.song (starts, *from, *to, speed);
            judge.audio (time, rate, signal.data() + first, block);
            verdicts.clear();
            judge.takeVerdicts (verdicts);
            for (const auto& verdict : verdicts)
            {
                auto& decision = decisions[verdict.index];
                decision = { verdict.hit, end, decision.times + 1,
                             decision.sequence + utf8 (verdict.hit ? "✓" : "✗") };
            }
        }
        return decisions;
    }
};

class NoteJudgeTests final : public juce::UnitTest
{
public:
    NoteJudgeTests() : juce::UnitTest ("Juez de notas", "trastazo") {}

    /** "✓", "✗" o "-" por nota, en orden. */
    static juce::String marks (const Run& run)
    {
        const auto decisions = run.play();
        juce::String result;
        for (int i = 0; i < static_cast<int> (run.notes.size()); ++i)
        {
            const auto found = decisions.find (i);
            result += found == decisions.end() ? utf8 ("-")
                      : found->second.times > 1 ? utf8 ("!")
                      : found->second.hit ? utf8 ("✓") : utf8 ("✗");
        }
        return result;
    }

    /** Por cada nota, en orden, todo lo que se decidió de ella: "✗✓" o "-". */
    void expectSequences (const Run& run, const char* expected, const char* what)
    {
        const auto decisions = run.play();
        juce::StringArray result;
        for (int i = 0; i < static_cast<int> (run.notes.size()); ++i)
        {
            const auto found = decisions.find (i);
            result.add (found == decisions.end() ? juce::String ("-") : found->second.sequence);
        }
        expectEquals (result.joinIntoString (" "), utf8 (expected), utf8 (what));
    }

    void expectMarks (const Run& run, const char* expected, const char* what)
    {
        expectEquals (marks (run), utf8 (expected), utf8 (what));
    }

    void runTest() override
    {
        const auto oneNote = [] (std::vector<Pluck> plucks) { return Run { { { 1.0, { 45 } } }, std::move (plucks) }; };

        beginTest (utf8 ("Nota correcta a tiempo: ✓ 140 ms antes o después"));
        expectMarks (oneNote ({ { 0.86, 45 } }), "✓", "140 ms antes");
        expectMarks (oneNote ({ { 1.14, 45 } }), "✓", "140 ms después");

        beginTest (utf8 ("Fallos: otra nota, otra octava, nada o a 160 ms"));
        expectMarks (oneNote ({ { 1.0, 46 } }), "✗", "La#2");
        expectMarks (oneNote ({ { 1.0, 57 } }), "✗", "La3");
        expectMarks (oneNote ({ { 1.0, 33 } }), "✗", "La1");
        expectMarks (oneNote ({}), "✗", "nada");
        expectMarks (oneNote ({ { 0.84, 45 } }), "✗", "160 ms antes");
        expectMarks (oneNote ({ { 1.16, 45 } }), "✗", "160 ms después");

        beginTest (utf8 ("Media velocidad: el margen son 150 ms reales"));
        // Los segundos de las púas son reales: la nota del segundo 0,5 cae 1 s después de empezar.
        expectMarks ({ { { 0.5, { 45 } }, { 1.5, { 45 } } }, { { 1.14, 45 }, { 3.16, 45 } }, 0.5, 5.0 }, "✓✗", "al 50 %");

        beginTest (utf8 ("Afinación de la pista: el Re2 de la 6.ª al aire en Drop D"));
        expectMarks ({ { { 1.0, { 38 } } }, { { 1.0, 38 } }, 1.0, 4.0, { 38, 45, 50, 55, 59, 64 } }, "✓", "Re2");

        beginTest (utf8 ("La lista de notas puede llegar desordenada: se juzgan por su momento en la canción"));
        {
            Run run;
            run.notes = { { 1.5, { 45 } }, { 0.5, { 45 } } };
            run.plucks = { { 0.5, 45 } };
            const auto decisions = run.play();
            expect (decisions.contains (1) && decisions.at (1).hit);
            expect (decisions.contains (0) && ! decisions.at (0).hit);
        }

        beginTest (utf8 ("Dos notas iguales y un solo ataque: una ✓ y la otra ✗"));
        expectMarks ({ { { 1.0, { 45 } }, { 1.15, { 45 } } }, { { 1.075, 45 } } }, "✓✗", "a 150 ms");

        // Antes suena otra cosa, como en una canción: el nivel del roce se mide respecto a ella.
        const auto scraped = [] (double scrapeAt, double pluckAt)
        {
            Run run { { { 1.0, { 45 } }, { 1.15, { 45 } } }, { { 0.3, 52, 0.25f, 0.9 }, { pluckAt, 45, 0.6f } } };
            run.scrapes = { { scrapeAt, 0.018f } };
            return run;
        };
        const auto oneHit = [this] (const juce::String& result)
        {
            expect (result == utf8 ("✓✗") || result == utf8 ("✗✓"), result);
        };

        beginTest (utf8 ("Roce 40 ms antes de la única nota: solo una ✓"));
        oneHit (marks (scraped (1.035, 1.075)));

        beginTest (utf8 ("Roce que se ve como otro ataque, 70 ms antes: solo una ✓"));
        {
            const auto run = scraped (1.01, 1.08);
            const auto signal = run.signal();
            std::vector<Onset> onsets;
            OnsetTracker (rate, settingsFor (run.strings)).push (signal.data(), static_cast<int> (signal.size()), onsets);
            // El caso que se prueba: dos ataques, y el primero con menos de la mitad de novedad.
            expectEquals (static_cast<int> (onsets.size()), 3);
            if (onsets.size() == 3)
                expect (onsets[1].strength < 0.5f * onsets[2].strength,
                        juce::String (onsets[1].strength) + " " + juce::String (onsets[2].strength));
            oneHit (marks (run));
        }

        beginTest (utf8 ("Dos ataques a 94 ms dan dos ✓"));
        // Al volver a picar, la púa apaga la cuerda un momento antes.
        expectMarks ({ { { 1.0, { 45 } }, { 1.094, { 45 } } }, { { 1.0, 45, 0.25f, 1.08 }, { 1.094, 45 } } }, "✓✓", "semicorcheas");

        const auto chord = [] (std::vector<int> played)
        {
            Run run { { { 1.0, { 43, 47, 50, 53 } } }, {} };
            for (const auto key : played)
                run.plucks.push_back ({ 1.0, key, 0.1f });
            return run;
        };

        beginTest (utf8 ("Acorde de cuatro notas: una sola marca, ✓ con tres y ✗ con dos"));
        expectMarks (chord ({ 43, 47, 50, 53 }), "✓", "las cuatro");
        expectMarks (chord ({ 43, 47, 50 }), "✓", "tres de cuatro");
        expectMarks (chord ({ 43, 47 }), "✗", "dos de cuatro");

        beginTest (utf8 ("Pausa: la nota alcanzada se decide y la no alcanzada no lleva marca"));
        {
            Run run { { { 1.0, { 45 } }, { 2.0, { 45 } } }, { { 1.0, 45 } } };
            run.position = [] (double elapsed) { return elapsed < 1.05 ? std::optional<double> (elapsed) : std::nullopt; };
            expectMarks (run, "✓-", "pausa en 1,05");
        }

        const auto jumping = [] (double at, double back)
        {
            Run run { { { 1.0, { 45 } } }, { { 1.0 + at - back, 45 } } };
            run.position = [at, back] (double elapsed) { return std::optional<double> (elapsed < at ? elapsed : elapsed - at + back); };
            return run;
        };

        beginTest (utf8 ("Saltar adelante y atrás: al saltar atrás, la nota ya alcanzada se decide y la repetida se suma"));
        {
            // La segunda vez suena en el segundo 1,55: se salta en 1,05 a 0,5.
            expectSequences (jumping (1.05, 0.5), "✗✓", "solo se toca la segunda vez");
            auto run = jumping (1.05, 0.5);
            run.plucks.push_back ({ 1.0, 45 });
            expectSequences (run, "✓✓", "se tocan las dos");
        }

        beginTest (utf8 ("Saltar adelante y atrás: dos saltos seguidos no pierden la nota ya alcanzada"));
        {
            // Salta en 1,05 a 0,5 y, 50 ms después, otra vez a 0,2.
            Run run { { { 1.0, { 45 } } }, {} };
            run.position = [] (double elapsed)
            {
                return std::optional<double> (elapsed < 1.05 ? elapsed
                                              : elapsed < 1.1 ? elapsed - 0.55
                                                              : elapsed - 0.9);
            };
            expectSequences (run, "✗✗", "el paso de antes de saltar y el de después");
        }

        beginTest (utf8 ("Saltar atrás deja las pendientes de antes de ese punto"));
        {
            auto run = jumping (1.05, 1.02);
            run.plucks = { { 1.0, 45 } };
            expectMarks (run, "✓", "salta a 1,02");
        }

        // Un trozo de 1 s que se pausa en la segunda vuelta, con solo su primera nota alcanzada.
        const auto looping = [] (std::vector<ExpectedNote> notes, std::vector<Pluck> plucks)
        {
            Run run { std::move (notes), std::move (plucks) };
            run.loopEnd = 1.0;
            run.pauseAt = 1.5;
            return run;
        };

        beginTest (utf8 ("Nota pegada al final del trozo: a 0,05 s del final cuenta aunque haya vuelto a empezar"));
        {
            const std::vector<ExpectedNote> notes { { 0.05, { 45 } }, { 0.95, { 45 } } };
            expectSequences (looping (notes, { { 0.95, 45 } }), "✗✗ ✓", "se acierta la del final");
            expectSequences (looping (notes, {}), "✗✗ ✗", "se falla la del final");
        }

        beginTest (utf8 ("Nota pegada al final del trozo: la primera de la vuelta siguiente no comparte ataque"));
        {
            const std::vector<ExpectedNote> notes { { 0.05, { 45 } }, { 0.95, { 45 } } };
            expectSequences (looping (notes, { { 0.95, 45 } }), "✗✗ ✓", "un solo ataque");
            expectSequences (looping (notes, { { 0.95, 45, 0.25f, 1.03 }, { 1.05, 45 } }), "✗✓ ✓", "un ataque para cada una");
        }

        beginTest (utf8 ("Nota pegada al final del trozo: también un acorde"));
        {
            const std::vector<ExpectedNote> notes { { 0.95, { 43, 47, 50, 53 } } };
            std::vector<Pluck> chordPlucks;
            for (const auto key : notes[0].keys)
                chordPlucks.push_back ({ 0.95, key, 0.1f });
            expectSequences (looping (notes, chordPlucks), "✓", "se acierta");
            expectSequences (looping (notes, {}), "✗", "se falla");
        }

        beginTest (utf8 ("Nota justo en el final del trozo: es del compás siguiente y no cuenta"));
        expectSequences (looping ({ { 0.9998, { 45 } }, { 1.0, { 45 } } }, { { 1.0, 45 } }), "- -", "en el final");

        const auto restarting = [] (double noteStart, Restart restart, std::vector<Pluck> plucks)
        {
            Run run { { { noteStart, { 45 } } }, std::move (plucks) };
            run.restart = restart;
            return run;
        };

        beginTest (utf8 ("Se borra: al empezar de cero, la nota pendiente de antes no se decide"));
        // La nota del segundo 1 ya ha pasado, pero en 1,05 aún no está decidida.
        expectSequences (restarting (1.0, { 1.05, 1.07 }, { { 2.07, 45 } }), "✓", "solo la nueva pasada");

        beginTest (utf8 ("Se borra: lo que suena de la canción antigua antes de `since` no cuenta"));
        expectSequences (restarting (1.06, { 1.02, 1.2 }, { { 2.26, 45 } }), "✓", "solo la nueva pasada");

        beginTest (utf8 ("Se borra: la primera nota de la nueva pasada cuenta, también sin cuenta atrás"));
        expectSequences (restarting (0.0, { 1.0, 1.02 }, { { 0.0, 45 }, { 1.02, 45 } }), "✓✓", "se toca");
        expectSequences (restarting (0.0, { 1.0, 1.02 }, { { 0.0, 45 } }), "✓✗", "no se toca");

        beginTest (utf8 ("Se borra: un trozo admite 1 ms de redondeo respecto a `since`"));
        {
            // Cuántas veces se decide una nota en el segundo 0 si `since` cae `late` s después del primer trozo.
            const auto decided = [] (double late)
            {
                NoteJudge judge;
                judge.setNotes (standard, { { 0.0, { 45 } } }, songStart + late);
                const std::vector<float> quiet (block, 0.0f);
                std::vector<Verdict> verdicts;
                for (int i = 0; audioStart + i * block / rate < songStart + 1.0; ++i)
                {
                    const auto time = audioStart + i * block / rate;
                    // Los trozos empiezan justo en `songStart`.
                    const auto elapsed = time - audioStart - std::ceil ((songStart - audioStart) * rate / block) * block / rate;
                    if (elapsed >= 0.0)
                        judge.song (songStart + elapsed, elapsed, elapsed + block / rate, 1.0);
                    judge.audio (time, rate, quiet.data(), block);
                    judge.takeVerdicts (verdicts);
                }
                return static_cast<int> (verdicts.size());
            };
            expectEquals (decided (0.0005), 1, "0,5 ms");
            expectEquals (decided (0.002), 0, "2 ms");
        }

        beginTest (utf8 ("Ataque temprano, antes de que empiece la canción tras la cuenta atrás"));
        expectMarks ({ { { 0.0, { 45 } } }, { { -0.06, 45 } } }, "✓", "60 ms antes");

        beginTest (utf8 ("Al saltar a una nota, el redondeo no la deja fuera"));
        {
            Run run { { { 1.0, { 45 } } }, { { 0.0, 45 } } };
            run.position = [] (double elapsed) { return std::optional<double> (1.0003 + elapsed); };
            expectMarks (run, "✓", "empieza en 1,0003");
        }

        const std::vector<int> fourString { 28, 33, 38, 43 };
        struct Case
        {
            const char* name;
            std::vector<int> strings, asked, wrong;
            double window;
        };
        for (const auto& [name, strings, asked, wrong, window] : { Case { "nota", standard, { 45 }, { 46 }, 0.12 },
                                                                   Case { "bajo", fourString, { 33 }, { 34 }, 0.15 },
                                                                   Case { "acorde", standard, { 43, 47, 50, 53 }, { 44, 48, 51, 54 }, 0.16 } })
        {
            const auto playing = [&, strings = strings, asked = asked] (const std::vector<int>& keys, double second)
            {
                Run run { { { 1.0, asked } }, {}, 1.0, 4.0, strings };
                for (const auto key : keys)
                    run.plucks.push_back ({ second, key, keys.size() > 1 ? 0.1f : 0.25f });
                return run.play()[0];
            };

            beginTest (utf8 ("Plazos (") + name + utf8 ("): el ✓ sale antes de ataque + ventana + 20 ms"));
            for (const auto second : { 0.86, 1.0, 1.14 })
            {
                const auto decision = playing (asked, second);
                expect (decision.hit);
                // Un ataque muy adelantado no se puede marcar hasta que la canción llega a la nota.
                expectLessThan (decision.at - (songStart + second), std::max (window, 1.0 - second) + 0.02);
            }

            beginTest (utf8 ("Plazos (") + name + utf8 ("): el ✗ sale antes de momento + 0,33 s"));
            for (const auto second : { -1.0, 1.145 })
            {
                const auto decision = playing (second < 0.0 ? std::vector<int> {} : wrong, second);
                expect (! decision.hit);
                expectEquals (decision.times, 1);
                expectLessThan (decision.at - (songStart + 1.0), 0.33);
            }
        }

        beginTest ("Sin notas, o sin nada que tocar en ellas, no hay marcas");
        expect (Run { {}, { { 1.0, 45 } } }.play().empty());
        expectMarks ({ { { 1.0, {} } }, { { 1.0, 45 } } }, "-", "grupo vacío");

        beginTest (utf8 ("Si falta audio de su margen, la nota no lleva marca"));
        {
            const auto heard = [] (double gapAt, double resumeAt)
            {
                NoteJudge judge;
                judge.setNotes (standard, { { 1.0, { 45 } } });
                const std::vector<float> quiet (block, 0.0f);
                std::vector<Verdict> verdicts;
                for (auto time = audioStart; time < songStart + 3.0; time += block / rate)
                {
                    const auto elapsed = time - songStart;
                    if (elapsed >= gapAt && elapsed < resumeAt)
                        continue;
                    if (elapsed >= 0.0)
                        judge.song (time, elapsed, elapsed + block / rate, 1.0);
                    judge.audio (time, rate, quiet.data(), block);
                    judge.takeVerdicts (verdicts);
                }
                return static_cast<int> (verdicts.size());
            };
            expectEquals (heard (9.0, 9.0), 1, "sin huecos");
            expectEquals (heard (1.02, 1.5), 0, "la entrada se corta con la nota pendiente");
            expectEquals (heard (-1.0, 0.95), 0, "la entrada empieza con la nota encima");
        }
    }
};

NoteJudgeTests noteJudgeTests;
}
