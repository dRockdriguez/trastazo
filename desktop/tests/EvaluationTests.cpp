#include "Evaluation.h"
#include "Signals.h"

#include <juce_audio_formats/juce_audio_formats.h>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

class EvaluationTests final : public juce::UnitTest
{
public:
    EvaluationTests() : juce::UnitTest ("Medida con las tomas", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Lee las ocho tomas con sus eventos, su afinación y su tempo"));
        const auto read = evaluation::readTakes (juce::File (TRASTAZO_EVALUATION_DIR).getChildFile ("takes.json"));
        expect (read.has_value());
        if (! read.has_value())
            return;

        expectEquals (static_cast<int> (read->takes.size()), 8);
        expectEquals (static_cast<int> (read->chords.size()), 11);
        juce::StringArray summary;
        for (const auto& take : read->takes)
            summary.add (take.id + " " + juce::String (static_cast<int> (take.events.size())) + " " + juce::String (static_cast<int> (take.bpm)));
        expectEquals (summary.joinIntoString (", "),
                      juce::String ("g1-notas 30 80, g2-rapida 56 100, g3-acordes 22 80, g4-tecnicas 24 100, "
                                    "g5-ruido 0 80, b1-notas 20 80, b2-rapida 64 100, b3-ruido 0 80"));
        expect (read->takes[0].strings == std::vector<int> { 40, 45, 50, 55, 59, 64 });
        expect (read->takes[5].strings == std::vector<int> { 28, 33, 38, 43 });
        expectWithinAbsoluteError (read->takes[0].secondsOf (read->takes[0].events[0].pulse), 3.0, 1.0e-9);
        expect (read->takes[2].events[0].keys == std::vector<int> { 40, 47, 52, 56, 59, 64 });

        beginTest (utf8 ("Mide una toma sintética con desfase: aciertos, aceptaciones falsas y ruidos"));
        {
            constexpr double rate = 44100.0, offset = 0.14;
            const auto folder = juce::File::createTempFile ({});
            folder.createDirectory();

            const std::vector<int> strings { 40, 45, 50, 55, 59, 64 };
            const auto take = [&] (const char* id, const char* group, std::vector<std::vector<int>> events)
            {
                evaluation::Take result { id, "guitarra", group, 120.0, 4.0, strings, {} };
                auto signal = signals::silence (6.0, rate);
                for (std::size_t i = 0; i < events.size(); ++i)
                {
                    const auto pulse = 2.0 * static_cast<double> (i);
                    result.events.push_back ({ pulse, 2.0, "", events[i] });
                    for (const auto key : events[i])
                        signals::pluck (signal, rate, result.secondsOf (pulse) + offset, key,
                                        events[i].size() > 1 ? 0.1f : 0.25f,
                                        result.secondsOf (pulse + 2.0) + offset - 0.02);
                }
                writeWav (folder.getChildFile (juce::String (id) + ".wav"), signal, rate);
                return result;
            };

            const std::vector<int> g { 43, 47, 50, 53 };
            evaluation::Takes takes;
            takes.chords = { { "G7", g }, { "otro", { 44, 48, 51, 54 } } };
            takes.takes = { take ("notas", "notas", { { 45 }, { 52 }, { 47 }, { 57 } }),
                            take ("acordes", "acordes", { g, g }),
                            take ("ruido", "ruido", {}) };
            takes.takes.push_back ({ "sin-grabar", "guitarra", "notas", 120.0, 4.0, strings, {} });

            const auto report = evaluation::measure (takes, folder);
            folder.deleteRecursively();

            expectWithinAbsoluteError (report.offsets.count ("notas") > 0 ? report.offsets.at ("notas") : 0.0, offset, 0.02);
            expectEquals (report.notes.passed, 4);
            expectEquals (report.notes.total, 4);
            expectEquals (report.wrongNotes.total, 40);
            expectEquals (report.wrongNotes.passed, 0);
            expectEquals (report.unrepeated.total, 4);
            expectEquals (report.unrepeated.passed, 0);
            expectEquals (report.chords.passed, 2);
            expectEquals (report.chords.total, 2);
            expectEquals (report.wrongChords.total, 2);
            expectEquals (report.wrongChords.passed, 0);
            expectEquals (report.noise.passed, 0);
            expect (report.missing == juce::StringArray { "sin-grabar" });
            expect (report.text().contains ("Notas sueltas reconocidas"));
            expect (! report.meetsLimits()); // sin ruidos que medir no se puede dar por cumplido
        }
    }

    static void writeWav (const juce::File& file, const std::vector<float>& signal, double rate)
    {
        juce::WavAudioFormat format;
        std::unique_ptr<juce::OutputStream> stream = file.createOutputStream();
        const auto writer = format.createWriterFor (stream, juce::AudioFormatWriterOptions {}
                                                                .withSampleRate (rate)
                                                                .withNumChannels (1)
                                                                .withBitsPerSample (16));
        const float* channels[] { signal.data() };
        writer->writeFromFloatArrays (channels, 1, static_cast<int> (signal.size()));
    }
};

EvaluationTests evaluationTests;
}
