#include "BankVoice.h"

#include <algorithm>
#include <cmath>
#include <limits>

namespace trastazo
{
namespace
{
constexpr int forever = std::numeric_limits<int>::max();
constexpr double cutSeconds = 0.01;
constexpr float silent = 0.00001f; // -100 dB
constexpr double openFilter = 13500.0;

double fromCents (double cents) { return std::exp2 (cents / 1200.0); }

// Los tiempos van en una escala logarítmica, donde 0 es un segundo. Los que dependen de la
// tecla se cuentan desde el Do central.
double toSeconds (int time, int perKey = 0, int key = 60)
{
    return fromCents (juce::jlimit (-12000, 8000, time + perKey * (60 - key)));
}
}

void Envelope::start (const Shape& newShape, double sampleRate)
{
    shape = newShape;
    rate = sampleRate;
    current = 0.0f;
    enter (Stage::delay);
}

void Envelope::release()
{
    if (stage != Stage::done)
        enter (Stage::release);
}

void Envelope::finish (int numSamples, float newLevel)
{
    current = newLevel;
    if (left == forever)
        return;
    left -= numSamples;
    if (left == 0)
        enter (static_cast<Stage> (static_cast<int> (stage) + 1));
}

void Envelope::advance (int numSamples)
{
    while (numSamples > 0)
    {
        const int count = std::min (numSamples, left);
        finish (count, current + addition * static_cast<float> (count));
        numSamples -= count;
    }
}

void Envelope::enter (Stage newStage)
{
    stage = newStage;
    left = forever;
    multiplier = 1.0f;
    addition = 0.0f;

    const auto samplesIn = [this] (double seconds) { return std::max (1, juce::roundToInt (seconds * rate)); };
    // `decay` y `release` son lo que se tarda en caer del todo: 100 dB, o de 1 a 0.
    const auto fall = [this] (double seconds)
    {
        if (shape.isInDecibels)
            multiplier = static_cast<float> (std::pow (10.0, -5.0 / (seconds * rate)));
        else
            addition = static_cast<float> (-1.0 / (seconds * rate));
    };

    switch (stage)
    {
        case Stage::delay:
            left = samplesIn (shape.delay);
            break;
        case Stage::attack:
            left = samplesIn (shape.attack);
            addition = 1.0f / static_cast<float> (left);
            break;
        case Stage::hold:
            current = 1.0f;
            left = samplesIn (shape.hold);
            break;
        case Stage::decay:
            left = samplesIn (shape.decay * shape.sustain);
            fall (shape.decay);
            break;
        case Stage::sustain:
            current = static_cast<float> (shape.isInDecibels ? std::pow (10.0, -5.0 * shape.sustain) : 1.0 - shape.sustain);
            break;
        case Stage::release:
            // En dB no llega nunca a cero: la voz termina cuando ya no se oye.
            if (! shape.isInDecibels)
                left = samplesIn (shape.release * current);
            fall (shape.release);
            break;
        case Stage::done:
            current = 0.0f;
            break;
    }
}

void LowPass::set (double frequency, double resonanceDb, double sampleRate)
{
    // Con 0 dB no hay pico. La ganancia baja la mitad de lo que sube el pico.
    const auto q = std::pow (10.0, (resonanceDb - 3.01) / 20.0);
    const auto g = std::tan (juce::MathConstants<double>::pi * std::min (frequency / sampleRate, 0.45));
    const auto k = 1.0 / q;
    const auto scale = 1.0 / (1.0 + g * (g + k));
    a1 = static_cast<float> (scale);
    a2 = static_cast<float> (g * scale);
    a3 = static_cast<float> (g * g * scale);
    gain = static_cast<float> (std::pow (10.0, -resonanceDb / 40.0));
}

void LowPass::process (float* samples, int numSamples)
{
    auto s1 = first, s2 = second;
    for (int i = 0; i < numSamples; ++i)
    {
        const auto input = samples[i] - s2;
        const auto band = a1 * s1 + a2 * input;
        const auto low = s2 + a2 * s1 + a3 * input;
        s1 = 2.0f * band - s1;
        s2 = 2.0f * low - s2;
        samples[i] = low * gain;
    }
    first = s1;
    second = s2;
}

void BankVoice::start (const SoundZone& zone, int key, int velocity, double sampleRate)
{
    const auto& values = zone.values;
    rate = sampleRate;
    sample = zone.sample;
    setLoop (values);
    active = position < end;

    const auto rootKey = values[overridingRootKey] >= 0 ? values[overridingRootKey] : sample->rootKey;
    pitch = (key - rootKey) * values[scaleTuning] + values[coarseTune] * 100 + values[fineTune] + sample->correction;
    toPitch = values[modulationToPitch];

    volume.start ({ toSeconds (values[volumeDelay]),
                    toSeconds (values[volumeAttack]),
                    toSeconds (values[volumeHold], values[keyToVolumeHold], key),
                    toSeconds (values[volumeDecay], values[keyToVolumeDecay], key),
                    toSeconds (values[volumeRelease]),
                    values[volumeSustain] / 1000.0, true }, rate);
    modulation.start ({ toSeconds (values[modulationDelay]),
                        toSeconds (values[modulationAttack]),
                        toSeconds (values[modulationHold], values[keyToModulationHold], key),
                        toSeconds (values[modulationDecay], values[keyToModulationDecay], key),
                        toSeconds (values[modulationRelease]),
                        values[modulationSustain] / 1000.0, false }, rate);

    // La intensidad quita 40·log10 (127 / intensidad) dB, que es elevarla al cuadrado.
    const auto strength = velocity / 127.0;
    const auto gain = strength * strength * std::pow (10.0, -values[attenuation] / 200.0);
    const auto angle = (values[pan] / 1000.0 + 0.5) * juce::MathConstants<double>::halfPi;
    leftGain = static_cast<float> (gain * std::cos (angle));
    rightGain = static_cast<float> (gain * std::sin (angle));
    fade = 1.0f;
    fadeStep = 0.0f;
    fadeLeft = forever;

    cutoff = values[filterCutoff];
    resonance = values[filterResonance] / 10.0;
    toFilter = values[modulationToFilter];
    isFiltered = cutoff < openFilter || resonance > 0.0 || toFilter < 0.0;
    filter.reset();
    lastModulation = -1.0f;
    untilUpdate = 0;
}

void BankVoice::setLoop (const Generators& values)
{
    const auto length = static_cast<juce::int64> (sample->data.size());
    const auto moved = [&] (juce::int64 from, Generator fine, Generator coarse)
    {
        return static_cast<int> (juce::jlimit<juce::int64> (0, length, from + values[fine] + values[coarse] * juce::int64 { 32768 }));
    };

    position = moved (0, startOffset, startCoarseOffset);
    end = moved (length, endOffset, endCoarseOffset);
    loopStart = moved (sample->loopStart, loopStartOffset, loopStartCoarseOffset);
    loopEnd = std::min (end, moved (sample->loopEnd, loopEndOffset, loopEndCoarseOffset));

    const auto mode = values[sampleModes];
    isLooping = (mode == 1 || mode == 3) && loopStart < loopEnd;
    loopsUntilRelease = mode == 3;
}

void BankVoice::release()
{
    volume.release();
    modulation.release();
    if (loopsUntilRelease)
        isLooping = false;
}

void BankVoice::cut()
{
    if (fadeLeft != forever)
        return;
    fadeLeft = juce::jmax (1, juce::roundToInt (cutSeconds * rate));
    fadeStep = -1.0f / static_cast<float> (fadeLeft);
}

void BankVoice::update()
{
    const auto level = modulation.level();
    if (juce::exactlyEqual (level, lastModulation))
        return;

    const bool isFirst = lastModulation < 0.0f;
    lastModulation = level;
    if (isFirst || ! juce::exactlyEqual (toPitch, 0.0))
        step = std::min (1000.0, sample->rate / rate * fromCents (pitch + toPitch * level));
    if (isFiltered && (isFirst || ! juce::exactlyEqual (toFilter, 0.0)))
    {
        // La escala de la frecuencia de corte empieza en 8,176 Hz, el Do de la tecla 0.
        const auto cents = juce::jlimit (1500.0, openFilter, cutoff + toFilter * level);
        filter.set (8.176 * fromCents (cents), resonance, rate);
    }
}

float BankVoice::pointAt (int index) const
{
    if (isLooping && index >= loopEnd)
        index = loopStart + (index - loopStart) % (loopEnd - loopStart);
    return index >= 0 && index < end ? sample->data[static_cast<size_t> (index)] : 0.0f;
}

// Devuelve cuántas ha leído: menos de las pedidas si la muestra se acaba.
int BankVoice::readSample (float* destination, int numSamples)
{
    const auto* data = sample->data.data();
    const int limit = isLooping ? loopEnd : end;
    for (int i = 0; i < numSamples; ++i)
    {
        if (position >= limit)
        {
            if (! isLooping)
                return i;
            position = loopStart + std::fmod (position - loopStart, loopEnd - loopStart);
        }

        const auto index = static_cast<int> (position);
        const auto t = static_cast<float> (position - index);
        const bool isInside = index >= 1 && index + 2 < limit;
        const auto before = isInside ? data[index - 1] : pointAt (index - 1);
        const auto from = isInside ? data[index] : pointAt (index);
        const auto to = isInside ? data[index + 1] : pointAt (index + 1);
        const auto after = isInside ? data[index + 2] : pointAt (index + 2);

        // Curva cúbica que pasa por los dos puntos de en medio (Catmull-Rom).
        const auto slope = 0.5f * (to - before);
        const auto bend = before - 2.5f * from + 2.0f * to - 0.5f * after;
        const auto twist = 0.5f * (after - before) + 1.5f * (from - to);
        destination[i] = ((twist * t + bend) * t + slope) * t + from;
        position += step;
    }
    return numSamples;
}

void BankVoice::addTo (float* left, float* right, int numSamples)
{
    while (active && numSamples > 0)
    {
        if (untilUpdate == 0)
        {
            update();
            untilUpdate = updateInterval;
        }

        const int count = std::min ({ numSamples, untilUpdate, fadeLeft, volume.samplesLeft() });
        auto level = volume.level();
        // La muestra empieza cuando termina la espera, para no perder el ataque.
        if (! volume.isWaiting())
        {
            float sound[updateInterval];
            const int available = readSample (sound, count);
            active = available == count;
            if (isFiltered)
                filter.process (sound, available);

            const auto factor = volume.factor(), increment = volume.increment();
            for (int i = 0; i < available; ++i)
            {
                const auto value = sound[i] * level * fade;
                left[i] += value * leftGain;
                right[i] += value * rightGain;
                level = level * factor + increment;
                fade += fadeStep;
            }
        }

        const bool isFalling = volume.factor() < 1.0f;
        volume.finish (count, level);
        modulation.advance (count);
        if (isFalling && volume.level() < silent)
            active = false;
        if (fadeLeft != forever && (fadeLeft -= count) == 0)
            active = false;

        untilUpdate -= count;
        numSamples -= count;
        left += count;
        right += count;
    }
}
}
