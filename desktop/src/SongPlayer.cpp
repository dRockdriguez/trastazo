#include "SongPlayer.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <utility>
#include <vector>

namespace trastazo
{
namespace
{
constexpr double rampSeconds = 0.01;
// Una nota de un trozo puede empezar esto antes de cada extremo, por el redondeo.
constexpr double edgeMargin = 0.0005;
constexpr double tailSeconds = 10.0;
// Cuánto de la canción que viene se anuncia a quien la comprueba: lo que puede adelantarse un golpe.
constexpr double lookAheadSeconds = 0.15;
// Sin notas encendidas y con este silencio, una pista deja de calcularse.
constexpr double idleSeconds = 0.1;
constexpr std::size_t keysPerTrack = 128;

constexpr double clickSeconds = 0.03;

std::vector<float> makeClick (double frequency, double amplitude, double sampleRate)
{
    constexpr double decaySeconds = 0.008;
    std::vector<float> wave (static_cast<std::size_t> (clickSeconds * sampleRate));
    for (std::size_t i = 0; i < wave.size(); ++i)
    {
        const auto time = static_cast<double> (i) / sampleRate;
        const auto level = amplitude * std::exp (-time / decaySeconds) * (1.0 - time / clickSeconds);
        wave[i] = static_cast<float> (level * std::sin (juce::MathConstants<double>::twoPi * frequency * time));
    }
    return wave;
}
}

struct SongPlayer::Track
{
    float targetGain() const { return enabled ? volume.load() * margin : 0.0f; }

    std::unique_ptr<SongSynth> synth;
    std::vector<int> programs; // los de sus notas, ordenados y sin repetir
    bool percussion = false;
    float margin = 0.0f;
    std::atomic<float> volume { 1.0f };
    std::atomic<bool> enabled { true };

    // Del hilo de audio.
    juce::SmoothedValue<float> gain;
    bool active = false; // puede estar sonando algo
    int held = 0; // notas encendidas
    int quietSamples = 0;
    int rendered = 0; // muestra del bloque hasta la que se ha calculado
};

struct SongPlayer::Song
{
    struct Note
    {
        double start;
        double end;
        std::size_t track;
        int key;
        int velocity;
        int program;
    };

    Song (const LoadSong& source, const SynthFactory& factory) : tracks (source.tracks.size()), clicks (source.clicks)
    {
        for (std::size_t i = 0; i < tracks.size(); ++i)
        {
            const auto& from = source.tracks[i];
            tracks[i].synth = factory();
            tracks[i].percussion = from.percussion;
            tracks[i].margin = static_cast<float> (from.gain) * trackMargin;
            auto& programs = tracks[i].programs;
            for (const auto& note : from.notes)
            {
                notes.push_back ({ note.start, note.start + note.duration, i, note.key, note.velocity, note.program });
                programs.push_back (note.program);
            }
            std::sort (programs.begin(), programs.end());
            programs.erase (std::unique (programs.begin(), programs.end()), programs.end());
        }

        std::stable_sort (notes.begin(), notes.end(), [] (const Note& a, const Note& b) { return a.start < b.start; });
        std::stable_sort (clicks.begin(), clicks.end(), [] (const SongClick& a, const SongClick& b) { return a.second < b.second; });
        // Una pista no tiene dos veces encendido el mismo tono, así que siempre caben.
        sounding.reserve (std::min (notes.size(), tracks.size() * keysPerTrack));
    }

    void prepare (double sampleRate, int maximumBlock)
    {
        for (auto& track : tracks)
        {
            track.synth->prepare (sampleRate, maximumBlock, track.programs, track.percussion);
            track.gain.reset (sampleRate, rampSeconds);
        }
    }

    void moveTo (double second)
    {
        nextNote = static_cast<std::size_t> (std::lower_bound (notes.begin(), notes.end(), second,
            [] (const Note& note, double value) { return note.start < value; }) - notes.begin());
        nextClick = static_cast<std::size_t> (std::lower_bound (clicks.begin(), clicks.end(), second,
            [] (const SongClick& click, double value) { return click.second < value; }) - clicks.begin());
    }

    std::vector<Track> tracks;
    std::vector<Note> notes; // de todas las pistas, por orden de inicio
    std::vector<SongClick> clicks;

    // Del hilo de audio.
    std::vector<Note> sounding;
    std::size_t nextNote = 0;
    std::size_t nextClick = 0;
};

/** Los clics que suenan. Todo menos `prepare` es del hilo de audio. */
class SongPlayer::Clicks
{
public:
    void prepare (double sampleRate)
    {
        strongWave = makeClick (1500.0, 0.6, sampleRate);
        weakWave = makeClick (1000.0, 0.35, sampleRate);
        voices = {};
        fadeStep = static_cast<float> (1.0 / (rampSeconds * sampleRate));
        volume.reset (sampleRate, rampSeconds);
        button.reset (sampleRate, rampSeconds);
    }

    void beginBlock (float newVolume, bool isOn)
    {
        rendered = 0;
        volume.setTargetValue (newVolume);
        button.setTargetValue (isOn ? 1.0f : 0.0f);
        if (! isActive())
        {
            volume.setCurrentAndTargetValue (volume.getTargetValue());
            button.setCurrentAndTargetValue (button.getTargetValue());
        }
    }

    void start (bool strong, bool fromCountIn)
    {
        // Una libre o, si no hay, la que más lleve sonando.
        auto& voice = *std::max_element (voices.begin(), voices.end(), [] (const Voice& a, const Voice& b)
        {
            return a.wave != nullptr && (b.wave == nullptr || a.position < b.position);
        });
        voice = { strong ? &strongWave : &weakWave, 0, fromCountIn, false, 1.0f };
    }

    void fadeOut()
    {
        for (auto& voice : voices)
            voice.fading = true;
    }

    void addTo (juce::AudioBuffer<float>& stereo, int toSample)
    {
        const auto from = std::exchange (rendered, toSample);
        if (! isActive())
            return;

        for (int i = from; i < toSample; ++i)
        {
            const auto ofSong = button.getNextValue();
            auto sum = 0.0f;
            for (auto& voice : voices)
                if (voice.wave != nullptr)
                    sum += next (voice) * (voice.fromCountIn ? 1.0f : ofSong);
            sum *= volume.getNextValue();
            stereo.addSample (0, i, sum);
            stereo.addSample (1, i, sum);
        }
    }

private:
    struct Voice
    {
        const std::vector<float>* wave = nullptr; // sin onda, está libre
        std::size_t position = 0;
        bool fromCountIn = false;
        bool fading = false;
        float level = 1.0f;
    };

    bool isActive() const
    {
        return std::any_of (voices.begin(), voices.end(), [] (const Voice& voice) { return voice.wave != nullptr; });
    }

    float next (Voice& voice) const
    {
        const auto value = (*voice.wave)[voice.position++] * voice.level;
        if (voice.fading)
            voice.level -= fadeStep;
        if (voice.position == voice.wave->size() || voice.level <= 0.0f)
            voice.wave = nullptr;
        return value;
    }

    std::vector<float> strongWave, weakWave;
    std::array<Voice, 8> voices;
    juce::SmoothedValue<float> volume, button;
    float fadeStep = 0.0f;
    int rendered = 0;
};

SongPlayer::SongPlayer (SynthFactory factoryToUse) : factory (std::move (factoryToUse)), clicks (std::make_unique<Clicks>()) {}
SongPlayer::~SongPlayer() = default;

void SongPlayer::prepare (double newSampleRate, int newMaximumBlock)
{
    {
        const juce::SpinLock::ScopedLockType scoped (lock);
        maximumBlock = 0;
    }

    // Desde aquí el hilo de audio no usa nada de esto: se puede preparar sin el cerrojo.
    if (current != nullptr)
        current->prepare (newSampleRate, newMaximumBlock);
    clicks->prepare (newSampleRate);
    scratch.setSize (2, newMaximumBlock);
    transport.restartQueue();

    const juce::SpinLock::ScopedLockType scoped (lock);
    sampleRate = newSampleRate;
    maximumBlock = newMaximumBlock;
}

void SongPlayer::load (const LoadSong& newSong)
{
    auto next = std::make_unique<Song> (newSong, factory);
    if (maximumBlock > 0)
        next->prepare (sampleRate, maximumBlock);

    {
        const juce::SpinLock::ScopedLockType scoped (lock);
        std::swap (current, next);
        transport.reset (newSong.duration);
    }

    // La anterior se borra al salir, ya sin el cerrojo.
}

SongPlayer::Track* SongPlayer::findTrack (int index) const
{
    return current != nullptr && juce::isPositiveAndBelow (index, static_cast<int> (current->tracks.size()))
               ? &current->tracks[static_cast<std::size_t> (index)]
               : nullptr;
}

void SongPlayer::setTrackVolume (int track, float volume)
{
    if (auto* found = findTrack (track))
        found->volume = volume;
}

void SongPlayer::setTrackEnabled (int track, bool on)
{
    if (auto* found = findTrack (track))
        found->enabled = on;
}

void SongPlayer::addTo (juce::AudioBuffer<float>& stereo, int numSamples, double blockTime, NoteFeed* feed)
{
    const juce::SpinLock::ScopedTryLockType scoped (lock);
    if (! scoped.isLocked() || current == nullptr || numSamples > maximumBlock)
        return;

    output = &stereo;
    noteFeed = feed;
    outputTime = blockTime;
    clicks->beginBlock (metronomeVolume, metronomeOn);
    transport.process (blockTime, numSamples, sampleRate, *this);
    if (feed != nullptr)
    {
        const auto coming = transport.lookAhead (blockTime + numSamples / sampleRate, lookAheadSeconds);
        for (std::size_t i = 0; i < coming.size; ++i)
        {
            const auto& stretch = coming.items[i];
            feed->ahead (stretch.time, stretch.from, stretch.to, stretch.speed);
        }
    }

    if (samplesToSilence.has_value())
    {
        if (*samplesToSilence < numSamples)
            silence (static_cast<int> (*samplesToSilence));
        else
            *samplesToSilence -= numSamples;
    }

    for (auto& track : current->tracks)
        if (track.active)
        {
            render (track, numSamples);
            track.rendered = 0;
        }
    renderClicks (numSamples);
    output = nullptr;
}

void SongPlayer::cut (int sample)
{
    startsRun = true;
    silence (sample);
    renderClicks (sample);
    clicks->fadeOut();
}

void SongPlayer::song (int start, int count, double from, double to, double speed)
{
    auto& [tracks, notes, songClicks, sounding, nextNote, nextClick] = *current;
    if (std::exchange (startsRun, false))
        current->moveTo (from - edgeMargin);

    // Lo atrasado (`count` 0) no se espera que se toque.
    if (noteFeed != nullptr && count > 0)
        noteFeed->song (outputTime + start / sampleRate, from, to, speed);

    // Se cuenta desde el final: lo que llega tarde suena al llegar y lo demás, en su sitio.
    const auto sampleOf = [&] (double second)
    {
        const auto before = std::round ((to - second) / speed * sampleRate);
        return start + count - static_cast<int> (juce::jlimit (0.0, static_cast<double> (count), before));
    };
    const auto limit = std::min (to, transport.endOfPass() - edgeMargin);

    for (;;)
    {
        const auto ending = std::min_element (sounding.begin(), sounding.end(),
                                              [] (const Song::Note& a, const Song::Note& b) { return a.end < b.end; });
        const auto starts = nextNote < notes.size() && notes[nextNote].start < limit;
        if (ending != sounding.end() && ending->end <= to && ! (starts && notes[nextNote].start < ending->end))
            stopNote (static_cast<std::size_t> (ending - sounding.begin()), sampleOf (ending->end));
        else if (starts)
            startNote (sampleOf (notes[nextNote].start));
        else
            break;
    }

    for (; nextClick < songClicks.size() && songClicks[nextClick].second < limit; ++nextClick)
    {
        renderClicks (sampleOf (songClicks[nextClick].second));
        clicks->start (songClicks[nextClick].strong, false);
    }
}

void SongPlayer::countIn (int start, int count, double beatsBefore, double beatsAfter, const CountIn& whole)
{
    // Un clic cada vez que falta un número entero de pulsos. Con 0 empieza la canción.
    for (auto beat = std::floor (beatsBefore); beat > beatsAfter && beat >= 1.0; beat -= 1.0)
    {
        const auto part = (beatsBefore - beat) / (beatsBefore - beatsAfter);
        renderClicks (start + juce::roundToInt (part * count));
        clicks->start (beat >= whole.total, true);
    }
}

void SongPlayer::ended (int sample)
{
    while (! current->sounding.empty())
        stopNote (current->sounding.size() - 1, sample);
    samplesToSilence = sample + static_cast<std::int64_t> (tailSeconds * sampleRate);
}

/** Enciende la nota siguiente. */
void SongPlayer::startNote (int sample)
{
    auto& sounding = current->sounding;
    const auto& note = current->notes[current->nextNote++];
    const auto same = std::find_if (sounding.begin(), sounding.end(), [&] (const Song::Note& other)
    {
        return other.track == note.track && other.key == note.key;
    });
    if (same != sounding.end())
        stopNote (static_cast<std::size_t> (same - sounding.begin()), sample);

    auto& track = current->tracks[note.track];
    if (track.active)
    {
        render (track, sample);
    }
    else
    {
        track.rendered = sample;
        track.gain.setCurrentAndTargetValue (track.targetGain());
    }
    track.active = true; // también si `render` la acaba de dar por callada
    track.synth->noteOn (note.program, note.key, note.velocity);
    track.quietSamples = 0;
    ++track.held;
    sounding.push_back (note);
}

void SongPlayer::stopNote (std::size_t index, int sample)
{
    auto& sounding = current->sounding;
    auto& track = current->tracks[sounding[index].track];
    render (track, sample);
    track.synth->noteOff (sounding[index].key);
    --track.held;
    sounding[index] = sounding.back();
    sounding.pop_back();
}

/** Apaga todas las notas, también las que ya estaban cayendo. */
void SongPlayer::silence (int sample)
{
    samplesToSilence.reset();
    current->sounding.clear();
    for (auto& track : current->tracks)
        if (track.active)
        {
            render (track, sample);
            track.synth->silence();
            track.held = 0;
        }
}

void SongPlayer::render (Track& track, int toSample)
{
    const auto start = std::exchange (track.rendered, toSample);
    const auto count = toSample - start;
    if (count <= 0)
        return;

    scratch.clear (0, count);
    track.synth->addTo (scratch, 0, count);
    if (track.held == 0)
    {
        track.quietSamples = scratch.getMagnitude (0, count) > 0.0f ? 0 : track.quietSamples + count;
        track.active = track.quietSamples < idleSeconds * sampleRate;
    }

    track.gain.setTargetValue (track.targetGain());
    track.gain.applyGain (scratch, count);
    for (int channel = 0; channel < 2; ++channel)
        output->addFrom (channel, start, scratch, channel, 0, count);
}

void SongPlayer::renderClicks (int toSample) { clicks->addTo (*output, toSample); }
}
