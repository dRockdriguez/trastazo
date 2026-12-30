#include "SoundConverter.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <utility>

namespace trastazo
{
namespace
{
// Un paso bajo: seno cardinal con ventana de Blackman. Corta algo antes de la mitad de la frecuencia
// más baja, para que lo que no cabe en ella ya esté unos 70 dB por debajo. Los interpoladores de JUCE
// no filtran al bajar de frecuencia. Las distancias van en muestras de la frecuencia más baja.
constexpr int filterReach = 32;
constexpr double filterCutoff = 0.91;
constexpr int stepsPerSample = 256;

using FilterTable = std::array<float, static_cast<std::size_t> (filterReach * stepsPerSample + 2)>;

FilterTable makeFilterTable()
{
    constexpr auto pi = juce::MathConstants<double>::pi;
    FilterTable table {}; // las dos últimas se quedan a cero
    table[0] = static_cast<float> (filterCutoff);
    for (std::size_t i = 1; i < table.size() - 2; ++i)
    {
        const auto distance = static_cast<double> (i) / stepsPerSample;
        const auto angle = pi * distance / filterReach;
        const auto window = 0.42 + 0.5 * std::cos (angle) + 0.08 * std::cos (2.0 * angle);
        table[i] = static_cast<float> (window * std::sin (pi * filterCutoff * distance) / (pi * distance));
    }
    return table;
}
}

SoundConverter::SoundConverter (double fromToUse, double sampleRateToUse)
    : from (fromToUse), sampleRate (sampleRateToUse)
{
}

juce::int64 SoundConverter::indexAt (double seconds) const
{
    return std::llround ((seconds - from) * sampleRate);
}

bool SoundConverter::continues (const VideoSound& sound) const
{
    if (! stretch.has_value() || ! juce::exactlyEqual (stretch->sampleRate, sound.sampleRate))
        return false;

    const auto expected = stretch->seconds + static_cast<double> (stretch->end()) / stretch->sampleRate;
    return std::abs (sound.seconds - expected) * sound.sampleRate < 0.5;
}

std::optional<VideoSound> SoundConverter::convert (VideoSound sound)
{
    if (juce::exactlyEqual (sound.sampleRate, sampleRate))
    {
        stretch.reset();
        if (indexAt (sound.seconds) + static_cast<juce::int64> (sound.samples.size() / 2) <= 0)
            return std::nullopt;
        return sound;
    }

    if (continues (sound))
    {
        stretch->samples.insert (stretch->samples.end(), sound.samples.begin(), sound.samples.end());
    }
    else
    {
        next = std::max (indexAt (sound.seconds), juce::int64 { 0 });
        stretch = Stretch { sound.seconds, sound.sampleRate, std::move (sound.samples) };
    }

    static const auto table = makeFilterTable();
    const auto scale = std::min (1.0, sampleRate / stretch->sampleRate);
    const auto reach = filterReach / scale;
    const auto timeOf = [this] (juce::int64 index) { return from + static_cast<double> (index) / sampleRate; };
    const auto positionOf = [&] (juce::int64 index) { return (timeOf (index) - stretch->seconds) * stretch->sampleRate; };
    // Antes de la primera muestra solo hay silencio.
    const auto firstNear = [&] (double position)
    {
        return std::max (static_cast<juce::int64> (std::ceil (position - reach)), stretch->dropped);
    };

    VideoSound converted { timeOf (next), sampleRate, {} };
    for (;; ++next)
    {
        const auto position = positionOf (next);
        const auto last = static_cast<juce::int64> (std::floor (position + reach));
        if (last >= stretch->end())
            break;

        const auto first = firstNear (position);
        const auto* input = stretch->samples.data() + 2 * (first - stretch->dropped);
        double left = 0.0, right = 0.0;
        for (auto i = first; i <= last; ++i)
        {
            const auto step = std::abs (static_cast<double> (i) - position) * scale * stepsPerSample;
            const auto* entry = table.data() + static_cast<int> (step);
            const auto weight = entry[0] + (step - std::floor (step)) * (entry[1] - entry[0]);
            left += weight * *input++;
            right += weight * *input++;
        }
        converted.samples.push_back (static_cast<float> (left * scale));
        converted.samples.push_back (static_cast<float> (right * scale));
    }

    const auto unneeded = std::min (firstNear (positionOf (next)), stretch->end()) - stretch->dropped;
    stretch->samples.erase (stretch->samples.begin(), stretch->samples.begin() + static_cast<std::ptrdiff_t> (2 * unneeded));
    stretch->dropped += unneeded;

    if (converted.samples.empty())
        return std::nullopt;
    return converted;
}
}
