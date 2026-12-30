#include "NoteDetector.h"
#include "Signals.h"

#include <juce_core/juce_core.h>

#include <algorithm>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

constexpr double rate = 44100.0;
constexpr double attack = 0.3;

std::vector<float> plucked (int key, double sampleRate = rate)
{
    auto signal = signals::silence (1.0, sampleRate);
    signals::pluck (signal, sampleRate, attack, key);
    return signal;
}

class NoteDetectorTests final : public juce::UnitTest
{
public:
    NoteDetectorTests() : juce::UnitTest ("Detector de notas", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Ataques: el de una cuerda pulsada, a menos de 15 ms"));
        {
            auto signal = signals::silence (1.0, rate);
            signals::pluck (signal, rate, 0.5, 45);
            const auto found = findOnsets (signal, rate, {});
            expectEquals (static_cast<int> (found.size()), 1);
            if (! found.empty())
            {
                expectWithinAbsoluteError (found.front().time, 0.5, 0.015);
                expect (found.front().strength > 0.0f);
            }
        }

        beginTest ("Ataques: ninguno en silencio");
        expect (findOnsets (signals::silence (1.0, rate), rate, {}).empty());

        NoteDetector detector;
        const DetectorSettings guitar;
        DetectorSettings bass;
        bass.lowest = 26;
        bass.window = 0.15;
        bass.floor = 0.02f;

        const auto single = [&] (int played, int asked, const DetectorSettings& settings)
        {
            return detector.hasNote (plucked (played), rate, attack, settings, asked);
        };

        beginTest (utf8 ("Nota suelta: acepta la que suena y rechaza los semitonos vecinos y las octavas"));
        for (const auto key : { 40, 52, 64, 76 })
        {
            expect (single (key, key, guitar), juce::String (key));
            for (const auto other : { key - 1, key + 1, key - 12, key + 12 })
                if (other >= guitar.lowest)
                    expect (! single (key, other, guitar), juce::String (key) + " pedida " + juce::String (other));
        }

        beginTest ("Nota suelta: con el bajo");
        for (const auto key : { 28, 43 })
        {
            expect (single (key, key, bass), juce::String (key));
            for (const auto other : { key - 1, key + 1, key + 12 })
                expect (! single (key, other, bass), juce::String (key) + " pedida " + juce::String (other));
        }

        beginTest ("Nota suelta: el silencio no es ninguna nota");
        for (const auto key : { 40, 52, 64 })
            expect (! detector.hasNote (signals::silence (1.0, rate), rate, attack, guitar, key));

        const std::vector<int> mi { 40, 47, 52, 56, 59, 64 };
        const auto strummed = [] (const std::vector<int>& keys)
        {
            auto signal = signals::silence (1.0, rate);
            for (const auto key : keys)
                signals::pluck (signal, rate, attack, key, 0.1f);
            return signal;
        };
        const auto found = [] (const std::vector<bool>& notes) { return std::count (notes.begin(), notes.end(), true); };

        beginTest ("Acordes: reconoce las notas que suenan");
        expectGreaterOrEqual (static_cast<int> (found (detector.chordNotes (strummed (mi), rate, attack, guitar, mi))), 5);

        beginTest ("Acordes: el silencio no tiene ninguna");
        expectEquals (static_cast<int> (found (detector.chordNotes (signals::silence (1.0, rate), rate, attack, guitar, mi))), 0);

        beginTest ("Acordes: un acorde de otras notas no pasa");
        expectLessThan (static_cast<int> (found (detector.chordNotes (strummed ({ 41, 48, 53, 57, 60, 65 }), rate, attack, guitar, mi))), 5);

        const auto inTuning = [&] (const std::vector<int>& strings, int key)
        {
            const auto settings = settingsFor (strings);
            const auto signal = plucked (key);
            const auto chord = detector.chordNotes (signal, rate, attack, settings, { key });
            return settings.lowest <= key && detector.hasNote (signal, rate, attack, settings, key) && chord.front();
        };

        beginTest ("Afinaciones: Re2 en Drop D, Do2 en Drop C y Si0 en un bajo de cinco cuerdas");
        expect (inTuning ({ 64, 59, 55, 50, 45, 38 }, 38));
        expect (inTuning ({ 62, 57, 53, 48, 43, 36 }, 36));
        expect (inTuning ({ 43, 38, 33, 28, 23 }, 23));

        beginTest (utf8 ("Afinaciones: en estándar, la nota más grave es dos semitonos bajo la cuerda al aire"));
        expectEquals (settingsFor ({ 64, 59, 55, 50, 45, 40 }).lowest, 38);
        expectEquals (settingsFor ({ 43, 38, 33, 28 }).lowest, 26);
        expectWithinAbsoluteError (settingsFor ({ 43, 38, 33, 28 }).window, 0.15, 1.0e-9);
        expectWithinAbsoluteError (settingsFor ({ 64, 59, 55, 50, 45, 40 }).window, 0.12, 1.0e-9);

        beginTest (utf8 ("Afinaciones: una nota por encima de la 88 no falla"));
        detector.hasNote (plucked (91), rate, attack, guitar, 91);
        expectEquals (static_cast<int> (detector.chordNotes (plucked (91), rate, attack, guitar, { 40, 91 }).size()), 2);

        beginTest ("Frecuencias de muestreo: 44,1, 48 y 96 kHz");
        for (const auto deviceRate : { 44100.0, 48000.0, 96000.0 })
        {
            const auto signal = plucked (45, deviceRate);
            Decimator decimator (deviceRate);
            std::vector<float> analysed;
            decimator.process (signal.data(), static_cast<int> (signal.size()), analysed);
            expect (decimator.outputRate() <= 48000.0, juce::String (deviceRate));
            expectWithinAbsoluteError (static_cast<double> (analysed.size()), decimator.outputRate(), 16.0); // el filtro se guarda la cola
            const auto onsets = findOnsets (analysed, decimator.outputRate(), guitar);
            expectEquals (static_cast<int> (onsets.size()), 1);
            if (! onsets.empty())
            {
                expectWithinAbsoluteError (onsets.front().time, attack, 0.015);
                expect (detector.hasNote (analysed, decimator.outputRate(), onsets.front().time, guitar, 45));
                expect (! detector.hasNote (analysed, decimator.outputRate(), onsets.front().time, guitar, 46));
            }
        }
    }
};

NoteDetectorTests noteDetectorTests;
}
