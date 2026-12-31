#include "TunerPitch.h"

#include "NoteDetector.h"

#include <algorithm>
#include <cmath>

namespace trastazo
{
namespace
{
constexpr double lowestPitch = 27.0, highestPitch = 1000.0; // Hz
// Silencio y ruido. Sin prototipo: salen de las señales de los tests y los confirma David.
constexpr double minimumLevel = 0.004;      // RMS, como el del detector
constexpr double maximumAperiodicity = 0.15;
// El nivel se mira trozo a trozo: con la ventana a medio llenar, justo al atacar, saldría otra nota.
constexpr std::size_t levelParts = 16;
constexpr double weakestPart = 0.25; // respecto a toda la ventana
// Un mínimo es claro si se queda a esto del mejor: así no se toma un múltiplo del periodo.
constexpr double dipMargin = 0.02;

double level (std::span<const float> signal) // RMS
{
    auto squares = 0.0;
    for (const auto sample : signal)
        squares += static_cast<double> (sample) * static_cast<double> (sample);
    return std::sqrt (squares / static_cast<double> (signal.size()));
}
}

std::optional<double> measurePitch (std::span<const float> signal, double sampleRate)
{
    const auto length = static_cast<std::size_t> (tunerWindowSeconds * sampleRate);
    if (signal.size() < length)
        return std::nullopt;
    signal = signal.last (length);

    const auto required = std::max (minimumLevel, weakestPart * level (signal));
    for (std::size_t part = 0; part < levelParts; ++part)
        if (level (signal.subspan (part * length / levelParts, length / levelParts)) < required)
            return std::nullopt;

    Decimator decimator (sampleRate);
    std::vector<float> x;
    decimator.process (signal.data(), static_cast<int> (signal.size()), x);
    const auto rate = decimator.outputRate();

    const auto maximumLag = static_cast<int> (rate / lowestPitch);
    const auto width = static_cast<int> (x.size()) - maximumLag;
    int order = 0;
    while ((1 << order) < static_cast<int> (x.size()) + width)
        ++order;
    juce::dsp::FFT fft (order);
    const auto difference = normalisedDifference (x, maximumLag, fft);

    const auto shortest = static_cast<std::size_t> (rate / highestPitch);
    const auto best = *std::min_element (difference.begin() + static_cast<std::ptrdiff_t> (shortest), difference.end());

    if (best > maximumAperiodicity)
        return std::nullopt;

    // El primer mínimo claro es el periodo.
    auto lag = shortest;
    while (lag + 1 < difference.size() && difference[lag] > best + dipMargin)
        ++lag;
    while (lag + 1 < difference.size() && difference[lag + 1] < difference[lag])
        ++lag;
    if (lag + 1 >= difference.size())
        return std::nullopt;

    const auto before = difference[lag - 1], at = difference[lag], after = difference[lag + 1];
    const auto curve = before - 2.0 * at + after;
    const auto offset = curve > 0.0 ? 0.5 * (before - after) / curve : 0.0;
    return rate / (static_cast<double> (lag) + offset);
}
}
