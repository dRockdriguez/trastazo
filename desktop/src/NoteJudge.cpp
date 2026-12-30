#include "NoteJudge.h"

#include <algorithm>
#include <cmath>
#include <numeric>

namespace trastazo
{
namespace
{
// Lo que puede separarse el ataque del momento de la nota, en segundos reales.
constexpr double margin = 0.15;
// Un ataque con menos de esta parte de la novedad del siguiente es un roce.
constexpr float scrapeRatio = 0.5f;
// El redondeo de las horas.
constexpr double slack = 1.0e-6;
// Una nota puede empezar esto antes del punto al que se salta, por el redondeo. Como en SongPlayer.
constexpr double edgeMargin = 0.0005;
// Lo que un trozo puede adelantarse a la hora desde la que se empieza de cero, por el redondeo.
constexpr double sinceSlack = 0.001;
// Un salto en las horas de la entrada mayor que esto es audio que falta.
constexpr double maximumGap = 0.005;
// Lo que necesita el detector antes de poder ver un ataque.
constexpr double warmUp = 0.1;
// Audio que se guarda. Se deja crecer el doble antes de recortar.
constexpr double keptSeconds = 1.5;
}

void NoteJudge::setNotes (const std::vector<int>& newStrings, std::vector<ExpectedNote> newNotes, double since)
{
    // Los ajustes dependen de las cuerdas: solo si cambian se empieza a escuchar otra vez.
    if (newStrings != strings)
        tracker.reset();
    strings = newStrings;
    settings = settingsFor (strings);
    songSince = since;
    notes = std::move (newNotes);
    byStart.resize (notes.size());
    std::iota (byStart.begin(), byStart.end(), 0);
    std::stable_sort (byStart.begin(), byStart.end(), [this] (int a, int b)
    {
        return notes[static_cast<std::size_t> (a)].start < notes[static_cast<std::size_t> (b)].start;
    });
    pending.clear();
    songEnd.reset();
}

void NoteJudge::song (double time, double from, double to, double speed)
{
    if (time < songSince - sinceSlack)
        return;
    songSince = 0.0;

    const auto follows = songEnd.has_value() && std::abs (from - *songEnd) <= slack;
    const auto lower = follows ? from : from - edgeMargin;
    // Vuelta atrás: lo ya recorrido se decide igual. Una nota justo en el final del trozo es del
    // compás siguiente y no ha llegado a sonar.
    if (songEnd.has_value() && from < *songEnd - slack)
    {
        std::erase_if (pending, [end = *songEnd] (const Pending& note) { return ! note.reached && note.start >= end - edgeMargin; });
        // Su segundo ya no se compara con los trozos que vengan, que son de otra pasada.
        for (auto& note : pending)
            note.reached = true;
    }
    songEnd = to;

    const auto first = std::lower_bound (byStart.begin(), byStart.end(), lower, [this] (int index, double value)
    {
        return notes[static_cast<std::size_t> (index)].start < value;
    });
    for (auto i = first; i != byStart.end() && notes[static_cast<std::size_t> (*i)].start < to; ++i)
    {
        const auto& note = notes[static_cast<std::size_t> (*i)];
        if (! note.keys.empty())
            pending.push_back ({ time + (note.start - from) / speed, note.start, *i });
    }
}

void NoteJudge::restartAudio (double time, double sampleRate)
{
    deviceRate = sampleRate;
    audioStart = time;
    decimator = std::make_unique<Decimator> (sampleRate);
    analysisRate = decimator->outputRate();
    tracker = std::make_unique<OnsetTracker> (analysisRate, settings);
    history.clear();
    historyStart = 0;
    attacks.clear();
}

double NoteJudge::audioEnd() const
{
    return static_cast<double> (historyStart + history.size()) / analysisRate;
}

void NoteJudge::audio (double time, double sampleRate, const float* samples, int count)
{
    const auto missing = tracker != nullptr
                         && (std::abs (time - nextAudioTime) > maximumGap || ! juce::exactlyEqual (sampleRate, deviceRate));
    // Sin su audio, las pendientes no se pueden juzgar.
    if (missing)
        pending.clear();
    if (tracker == nullptr || missing)
        restartAudio (time, sampleRate);
    nextAudioTime = time + count / sampleRate;

    const auto previous = history.size();
    decimator->process (samples, count, history);
    found.clear();
    tracker->push (history.data() + previous, static_cast<int> (history.size() - previous), found);
    for (const auto& onset : found)
        attacks.push_back ({ onset, ++lastAttack });

    if (static_cast<double> (history.size()) > 2.0 * keptSeconds * analysisRate)
    {
        const auto extra = history.size() - static_cast<std::size_t> (keptSeconds * analysisRate);
        history.erase (history.begin(), history.begin() + static_cast<std::ptrdiff_t> (extra));
        historyStart += extra;
    }
    const auto oldest = audioEnd() - 1.0;
    std::erase_if (attacks, [oldest] (const Attack& attack) { return attack.onset.time < oldest; });
}

bool NoteJudge::passes (const Onset& attack, const std::vector<int>& keys)
{
    const auto onset = attack.time - static_cast<double> (historyStart) / analysisRate;
    return detector.share (history, analysisRate, onset, settings, keys) >= requiredShare;
}

void NoteJudge::spend (Attack& attack, std::vector<Verdict>& out)
{
    for (auto note = pending.begin(); note != pending.end(); ++note)
    {
        if (std::abs (attack.onset.time - (note->time - audioStart)) > margin + slack || note->failed >= attack.number)
            continue;
        // Si aún falta audio para la más antigua, el ataque no pasa a una posterior.
        const auto& keys = notes[static_cast<std::size_t> (note->index)].keys;
        const auto window = keys.size() > 1 ? settings.chordWindow : settings.window;
        const auto* stronger = strongerAfter (attack, window);
        if (audioEnd() < (stronger != nullptr ? stronger->onset.time : attack.onset.time) + window)
            return;

        if (passes (attack.onset, keys))
        {
            // Si el fuerte también la trae, este era el roce y se descarta.
            if (stronger != nullptr && passes (stronger->onset, keys))
            {
                attack.used = true;
                return;
            }
            attack.used = true;
            out.push_back ({ note->index, true });
            pending.erase (note);
            return;
        }
        note->failed = attack.number;
    }
}

const NoteJudge::Attack* NoteJudge::strongerAfter (const Attack& attack, double window) const
{
    const auto later = std::find_if (attacks.begin(), attacks.end(), [&] (const Attack& other)
    {
        const auto after = other.onset.time - attack.onset.time;
        return after > 0.0 && after < window && ! other.used && attack.onset.strength < scrapeRatio * other.onset.strength;
    });
    return later != attacks.end() ? &*later : nullptr;
}

bool NoteJudge::mayStillHit (const Pending& note) const
{
    const auto moment = note.time - audioStart;
    return std::any_of (attacks.begin(), attacks.end(), [&] (const Attack& attack)
    {
        return ! attack.used && note.failed < attack.number && std::abs (attack.onset.time - moment) <= margin + slack;
    });
}

void NoteJudge::takeVerdicts (std::vector<Verdict>& out)
{
    if (tracker == nullptr)
        return;

    // Antes de que empezara a oírse no se sabe qué se tocó.
    std::erase_if (pending, [this] (const Pending& note) { return note.time - audioStart - margin < warmUp - slack; });

    for (auto& attack : attacks)
        if (! attack.used)
            spend (attack, out);

    std::erase_if (pending, [&] (const Pending& note)
    {
        if (tracker->confirmedUntil() <= note.time - audioStart + margin || mayStillHit (note))
            return false;
        out.push_back ({ note.index, false });
        return true;
    });
}
}
