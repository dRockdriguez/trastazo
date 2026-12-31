#pragma once

#include "SongSynth.h"

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstddef>
#include <functional>
#include <memory>
#include <vector>

namespace trastazo
{
/** Lo que comparten los sintetizadores falsos de un test. Tiene que durar más que ellos. */
struct FakeSynths
{
    struct Call
    {
        enum class Kind { noteOn, noteOff, silence };

        int synth = 0; // por orden de creación, desde 0
        Kind kind = Kind::noteOn;
        int key = 0;
        int velocity = 0;
        int program = 0; // solo en noteOn
    };

    struct Preparation
    {
        int synth = 0;
        double sampleRate = 0.0;
        int maximumBlock = 0;
        std::vector<int> programs;
        bool percussion = false;
    };

    std::function<std::unique_ptr<SongSynth>()> factory();

    /** Lo que se baja cada pista al mezclarla. El mismo valor que en SongPlayer.cpp. */
    static constexpr float trackMargin = 0.75f;

    /** Lo que suena cada tono: potencias de 2, para saber por la suma cuáles suenan. Ya mezclado
        va de 1/64 a 1/8, para que varias pistas no lleguen al tope sea cual sea el margen. */
    static float levelOf (int key) { return std::ldexp (1.0f, key - 60) / 64.0f / trackMargin; }

    int count (Call::Kind kind) const
    {
        int found = 0;
        for (std::size_t i = 0; i < size; ++i)
            found += calls[i].kind == kind ? 1 : 0;
        return found;
    }

    void add (Call call)
    {
        if (size == calls.size())
            problem = "demasiadas llamadas a los sintetizadores";
        else
            calls[size++] = call;
    }

    /** Cuánto tarda en apagarse una nota tras noteOff. Con 0 se corta en su muestra. */
    double releaseSeconds = 0.0;
    /** Se llama al crear, preparar y borrar un sintetizador. */
    std::function<void()> onSlowWork;

    std::vector<Preparation> preparations;
    int created = 0;
    std::atomic<int> alive { 0 };

    // Los escribe el hilo de audio, sin reservar memoria.
    std::array<Call, 8192> calls;
    std::size_t size = 0;
    /** Un uso que SongSynth no permite. */
    std::atomic<const char*> problem { nullptr };
};

/** Da un valor constante por nota encendida, en los dos canales. */
class FakeSynth final : public SongSynth
{
public:
    explicit FakeSynth (FakeSynths& synthsToUse) : synths (synthsToUse), id (synths.created++)
    {
        ++synths.alive;
        slowWork();
    }

    ~FakeSynth() override
    {
        slowWork();
        --synths.alive;
    }

    void prepare (double newSampleRate, int newMaximumBlock, const std::vector<int>& newPrograms, bool isPercussion) override
    {
        slowWork();
        sampleRate = newSampleRate;
        maximumBlock = newMaximumBlock;
        programs = newPrograms;
        voices = {};
        synths.preparations.push_back ({ id, sampleRate, maximumBlock, programs, isPercussion });
    }

    void noteOn (int program, int key, int velocity) override
    {
        if (std::find (programs.begin(), programs.end(), program) == programs.end())
            synths.problem = "se enciende una nota con un programa sin preparar";
        synths.add ({ id, FakeSynths::Call::Kind::noteOn, key, velocity, program });
        for (auto& voice : voices)
            if (voice.level <= 0.0f)
            {
                voice = { key, FakeSynths::levelOf (key), 0.0f, false };
                return;
            }
        synths.problem = "demasiadas notas a la vez";
    }

    void noteOff (int key) override
    {
        synths.add ({ id, FakeSynths::Call::Kind::noteOff, key, 0, 0 });
        for (auto& voice : voices)
            if (voice.level > 0.0f && voice.key == key && ! voice.released)
                release (voice, synths.releaseSeconds);
    }

    void silence() override
    {
        synths.add ({ id, FakeSynths::Call::Kind::silence, 0, 0, 0 });
        for (auto& voice : voices)
            if (voice.level > 0.0f)
                release (voice, 0.010);
    }

    void addTo (juce::AudioBuffer<float>& stereo, int start, int numSamples) override
    {
        if (maximumBlock == 0)
            synths.problem = "suena sin preparar";
        if (start < 0 || numSamples < 0 || numSamples > maximumBlock || start + numSamples > stereo.getNumSamples())
        {
            synths.problem = "se piden muestras de fuera del bloque";
            return;
        }

        for (auto& voice : voices)
            for (int i = start; i < start + numSamples && voice.level > 0.0f; ++i)
            {
                stereo.addSample (0, i, voice.level);
                stereo.addSample (1, i, voice.level);
                voice.level -= voice.step;
            }
    }

private:
    struct Voice
    {
        int key = 0;
        float level = 0.0f; // a 0 está libre
        float step = 0.0f;  // lo que baja en cada muestra
        bool released = false;
    };

    void release (Voice& voice, double seconds) const
    {
        const auto samples = static_cast<float> (seconds * sampleRate);
        voice.released = true;
        if (samples < 1.0f)
            voice.level = 0.0f;
        else
            voice.step = std::max (voice.step, voice.level / samples);
    }

    void slowWork() const
    {
        if (synths.onSlowWork)
            synths.onSlowWork();
    }

    FakeSynths& synths;
    const int id;
    double sampleRate = 0.0;
    int maximumBlock = 0;
    std::vector<int> programs;
    std::array<Voice, 32> voices;
};

inline std::function<std::unique_ptr<SongSynth>()> FakeSynths::factory()
{
    return [this] { return std::make_unique<FakeSynth> (*this); };
}
}
