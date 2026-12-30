#include "Evaluation.h"

#include "NoteJudge.h"

#include <juce_audio_formats/juce_audio_formats.h>

#include <algorithm>
#include <chrono>
#include <cmath>

namespace trastazo::evaluation
{
namespace
{
std::vector<int> integers (const juce::var& values)
{
    std::vector<int> result;
    if (const auto* array = values.getArray())
        for (const auto& value : *array)
            result.push_back (static_cast<int> (value));
    return result;
}
}

std::optional<Takes> readTakes (const juce::File& file)
{
    const auto root = juce::JSON::parse (file);
    const auto* takes = root["takes"].getArray();
    const auto* chords = root["chords"].getArray();
    if (takes == nullptr || chords == nullptr)
        return std::nullopt;

    Takes result;
    for (const auto& chord : *chords)
        result.chords.push_back ({ chord["name"].toString(), integers (chord["keys"]) });

    for (const auto& source : *takes)
    {
        Take take { source["id"].toString(), source["instrument"].toString(), source["group"].toString(),
                    static_cast<double> (source["bpm"]), static_cast<double> (root["countIn"]),
                    integers (source["strings"]), {} };
        if (const auto* events = source["events"].getArray())
            for (const auto& event : *events)
                take.events.push_back ({ static_cast<double> (event["pulse"]), static_cast<double> (event["duration"]),
                                         event["name"].toString(), integers (event["keys"]) });
        result.takes.push_back (std::move (take));
    }
    return result;
}

namespace
{
constexpr double tolerance = 0.1;       // s, el margen de acierto
constexpr double searchTolerance = 0.25; // s, para encontrar el desfase de la grabación
constexpr int blockSize = 64;
const std::vector<int> wrongSteps { -12, -7, -5, -2, -1, 1, 2, 5, 7, 12 };

struct Limit
{
    const char* text;
    Rate Report::* rate;
    double value;
    bool atLeast;
};

const Limit limits[] {
    { "Notas sueltas reconocidas", &Report::notes, 0.95, true },
    { "Acordes de 3 o más notas reconocidos", &Report::chords, 0.85, true },
    { "Notas equivocadas dadas por buenas", &Report::wrongNotes, 0.05, false },
    { "Acordes equivocados dados por buenos", &Report::wrongChords, 0.10, false },
    { "Ruidos dados por nota o acorde", &Report::noise, 0.05, false },
};

bool isMet (const Report& report, const Limit& limit)
{
    const auto& rate = report.*limit.rate;
    return rate.total > 0 && (limit.atLeast ? rate.value() >= limit.value : rate.value() <= limit.value);
}

struct Recording
{
    std::vector<float> signal; // ya a la frecuencia de análisis
    double sampleRate = 0.0;
};

/** En mono y, si hace falta, diezmada como hace el juez. */
std::optional<Recording> load (const juce::File& file)
{
    juce::WavAudioFormat format;
    const std::unique_ptr<juce::AudioFormatReader> reader (
        file.existsAsFile() ? format.createReaderFor (file.createInputStream().release(), true) : nullptr);
    if (reader == nullptr)
        return std::nullopt;

    const auto channels = static_cast<int> (reader->numChannels);
    const auto length = static_cast<int> (reader->lengthInSamples);
    juce::AudioBuffer<float> audio (channels, length);
    reader->read (&audio, 0, length, 0, true, true);
    for (int channel = 1; channel < channels; ++channel)
        audio.addFrom (0, 0, audio, channel, 0, length);
    audio.applyGain (0, 0, length, 1.0f / static_cast<float> (channels));

    Decimator decimator (reader->sampleRate);
    Recording result;
    decimator.process (audio.getReadPointer (0), length, result.signal);
    result.sampleRate = decimator.outputRate();
    return result;
}

/** Lo que se le pide al juez: en cada momento de la grabación, unas notas. */
using Asked = std::vector<ExpectedNote>;

/** Pasa la grabación por el juez, bloque a bloque, y cuenta cada acierto o fallo en `rate`. */
void judge (const Recording& recording, const std::vector<int>& strings, const Asked& asked, Rate& rate)
{
    if (asked.empty())
        return;

    NoteJudge noteJudge;
    noteJudge.setNotes (strings, asked);
    std::vector<bool> hits (asked.size(), false);
    std::vector<Verdict> verdicts;
    // Un segundo de silencio al final, para que se decidan las últimas.
    const auto total = recording.signal.size() + static_cast<std::size_t> (recording.sampleRate);
    std::vector<float> block (blockSize);
    for (std::size_t first = 0; first < total; first += blockSize)
    {
        std::fill (block.begin(), block.end(), 0.0f);
        for (std::size_t i = 0; i < blockSize && first + i < recording.signal.size(); ++i)
            block[i] = recording.signal[first + i];

        const auto time = static_cast<double> (first) / recording.sampleRate;
        const auto end = static_cast<double> (first + blockSize) / recording.sampleRate;
        // La canción va a la par que la grabación.
        noteJudge.song (time, time, end, 1.0);
        noteJudge.audio (time, recording.sampleRate, block.data(), blockSize);
        verdicts.clear();
        noteJudge.takeVerdicts (verdicts);
        for (const auto& verdict : verdicts)
            hits[static_cast<std::size_t> (verdict.index)] = verdict.hit;
    }
    for (const auto hit : hits)
        rate.add (hit);
}

/** Desfase constante de la grabación: retardo de la interfaz y costumbre del músico. */
double align (const Recording& recording, const Take& take, const DetectorSettings& settings,
              const std::vector<Onset>& onsets, NoteDetector& detector, std::vector<double>& seconds)
{
    std::vector<double> differences;
    for (const auto& event : take.events)
    {
        const auto moment = take.secondsOf (event.pulse);
        auto best = 0.0, found = 0.0;
        std::vector<double> near;
        for (const auto& onset : onsets)
            if (std::abs (onset.time - moment) <= searchTolerance)
                near.push_back (onset.time);
        std::sort (near.begin(), near.end(), [moment] (double a, double b) { return std::abs (a - moment) < std::abs (b - moment); });
        for (const auto onset : near)
        {
            const auto start = std::chrono::steady_clock::now();
            const auto share = detector.share (recording.signal, recording.sampleRate, onset, settings, event.keys);
            seconds.push_back (std::chrono::duration<double> (std::chrono::steady_clock::now() - start).count());
            if (share > best)
            {
                best = share;
                found = onset;
            }
        }
        if (best >= requiredShare)
            differences.push_back (found - moment);
    }

    if (differences.empty())
        return 0.0;
    std::sort (differences.begin(), differences.end());
    const auto middle = differences.size() / 2;
    return differences.size() % 2 != 0 ? differences[middle] : 0.5 * (differences[middle - 1] + differences[middle]);
}

/** ¿Están casi todas las notas pedidas entre las tocadas? Entonces pedirlas no es un error. */
bool isContained (const std::vector<int>& asked, const std::vector<int>& played)
{
    const auto present = std::count_if (asked.begin(), asked.end(), [&] (int key)
    {
        return std::find (played.begin(), played.end(), key) != played.end();
    });
    return static_cast<double> (present) >= requiredShare * static_cast<double> (asked.size());
}

/** En una toma sin notas, todo lo que se dé por tocado es un error. */
void measureNoise (const Recording& recording, const Take& take, const Takes& takes,
                   const DetectorSettings& settings, const std::vector<Onset>& onsets,
                   NoteDetector& detector, Report& report)
{
    for (const auto& onset : onsets)
    {
        if (onset.time + settings.chordWindow > static_cast<double> (recording.signal.size()) / recording.sampleRate)
            continue;
        for (const auto open : take.strings)
            for (int fret = 0; fret <= 12; ++fret)
                report.noise.add (detector.hasNote (recording.signal, recording.sampleRate, onset.time, settings, open + fret));
        if (take.instrument == "guitarra")
            for (const auto& chord : takes.chords)
                report.noise.add (detector.share (recording.signal, recording.sampleRate, onset.time, settings, chord.keys) >= requiredShare);
    }
}
}

bool Report::meetsLimits() const
{
    return missing.isEmpty()
           && std::all_of (std::begin (limits), std::end (limits), [this] (const Limit& limit) { return isMet (*this, limit); });
}

juce::String Report::text() const
{
    const auto percent = [] (double value) { return juce::String (100.0 * value, 1) + " %"; };
    const auto line = [&] (const juce::String& name, const Rate& rate)
    {
        return name + ": " + percent (rate.value()) + " (" + juce::String (rate.passed) + "/" + juce::String (rate.total) + ")";
    };

    juce::StringArray lines;
    for (const auto& name : missing)
        lines.add (juce::String::fromUTF8 ("falta ") + name);
    for (const auto& limit : limits)
        lines.add (line (juce::String::fromUTF8 (limit.text), this->*limit.rate)
                   + juce::String::fromUTF8 (limit.atLeast ? ", mínimo " : ", máximo ") + percent (limit.value)
                   + (isMet (*this, limit) ? "  bien" : "  NO LLEGA"));
    lines.add (line ("Notas no repetidas dadas por tocadas", unrepeated));
    lines.add (line (juce::String::fromUTF8 ("Técnicas (sin límite)"), techniques));
    for (const auto& [name, rate] : byTake)
        lines.add (line ("  " + name, rate));
    for (const auto& [name, offset] : offsets)
        lines.add ("  desfase " + name + ": " + juce::String (offset, 3) + " s");
    if (! analysisSeconds.empty())
    {
        auto sorted = analysisSeconds;
        std::sort (sorted.begin(), sorted.end());
        const auto at = [&] (double part)
        {
            return juce::String (1000.0 * sorted[static_cast<std::size_t> (part * static_cast<double> (sorted.size() - 1))], 2);
        };
        lines.add (juce::String::fromUTF8 ("Un análisis tarda: mediana ") + at (0.5) + " ms, el 95 % menos de "
                   + at (0.95) + juce::String::fromUTF8 (" ms, máximo ") + at (1.0) + " ms");
    }
    lines.add (meetsLimits() ? juce::String::fromUTF8 ("RESULTADO: cumple los límites")
                             : juce::String::fromUTF8 ("RESULTADO: no cumple todos los límites"));
    return lines.joinIntoString ("\n");
}

Report measure (const Takes& takes, const juce::File& folder)
{
    Report report;
    NoteDetector detector;
    for (const auto& take : takes.takes)
    {
        const auto recording = load (folder.getChildFile (take.id + ".wav"));
        if (! recording.has_value())
        {
            report.missing.add (take.id);
            continue;
        }

        const auto settings = settingsFor (take.strings);
        const auto onsets = findOnsets (recording->signal, recording->sampleRate, settings);
        if (take.group == "ruido")
        {
            measureNoise (*recording, take, takes, settings, onsets, detector, report);
            continue;
        }

        const auto offset = align (*recording, take, settings, onsets, detector, report.analysisSeconds);
        report.offsets[take.id] = offset;

        Asked played, held;
        for (const auto& event : take.events)
        {
            const auto moment = take.secondsOf (event.pulse) + offset;
            played.push_back ({ moment, event.keys });
            if (event.duration >= 1.0) // a mitad de la nota no hay ningún ataque nuevo
                held.push_back ({ moment + event.duration * 30.0 / take.bpm, event.keys });
        }

        if (take.group == "acordes")
        {
            judge (*recording, take.strings, played, report.chords);
            judge (*recording, take.strings, played, report.byTake[take.id]);
            for (const auto& chord : takes.chords)
            {
                Asked other;
                for (const auto& note : played)
                    if (! isContained (chord.keys, note.keys))
                        other.push_back ({ note.start, chord.keys });
                judge (*recording, take.strings, other, report.wrongChords);
            }
        }
        else if (take.group == "tecnicas")
        {
            judge (*recording, take.strings, played, report.techniques);
        }
        else
        {
            judge (*recording, take.strings, played, report.notes);
            judge (*recording, take.strings, played, report.byTake[take.id]);
            judge (*recording, take.strings, held, report.unrepeated);
            for (const auto step : wrongSteps)
            {
                auto other = played;
                for (auto& note : other)
                    note.keys = { note.keys.front() + step };
                judge (*recording, take.strings, other, report.wrongNotes);
            }
        }
    }
    return report;
}
}
