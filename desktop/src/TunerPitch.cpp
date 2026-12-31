#include "TunerPitch.h"

#include "NoteDetector.h"

#include <algorithm>
#include <cmath>
#include <complex>
#include <utility>

namespace trastazo
{
namespace
{
constexpr double lowestPitch = 27.0, highestPitch = 1000.0; // Hz
// Silencio y ruido. Sin prototipo: salen de las señales de los tests y los confirma David.
constexpr double minimumLevel = 0.004;      // RMS, como el del detector
// Una cuerda rígida tocada junto al puente no es del todo periódica; el ruido queda muy por encima.
constexpr double maximumAperiodicity = 0.25;
// El nivel se mira trozo a trozo, cada uno de más de un periodo de la nota más grave: dentro de un
// periodo una cuerda tiene ratos casi en silencio.
constexpr std::size_t levelParts = 4;
// La ventana a medio llenar, justo al atacar, da otra nota: el primer periodo que hay en ella tiene
// que traer casi la misma energía que el siguiente.
constexpr double filledShare = 0.8;
// Respecto a toda la ventana. El mínimo absoluto no se pide a cada trozo: en uno caben uno o dos
// pulsos de un Si grave, y al apagarse la nota daría huecos.
constexpr double weakestPart = 0.25;
// Un mínimo es claro si se queda a esto del mejor: así no se toma un múltiplo del periodo.
constexpr double dipMargin = 0.02;

double level (std::span<const float> signal) // RMS
{
    auto squares = 0.0;
    for (const auto sample : signal)
        squares += static_cast<double> (sample) * static_cast<double> (sample);
    return std::sqrt (squares / static_cast<double> (signal.size()));
}

// El afinado fino busca el primer parcial alrededor de la medida gruesa, en centésimas. En una cuerda
// rígida los demás van altos y tiran de la medida hacia arriba, así que se mira sobre todo por debajo.
constexpr double searchBelow = 60.0, searchAbove = 30.0;
constexpr double weakestFundamental = 0.1; // amplitud respecto al RMS; por debajo, manda la gruesa

/** El pico del espectro junto a `estimate`. Sin valor si ahí no hay un parcial que se pueda medir. */
std::optional<double> firstPartial (std::span<const float> x, double rate, double estimate)
{
    // Blackman-Harris: su lóbulo, de unos 23 Hz a cada lado, no llega al segundo parcial.
    std::vector<double> windowed (x.size());
    auto weight = 0.0;
    for (std::size_t i = 0; i < x.size(); ++i)
    {
        const auto phase = juce::MathConstants<double>::twoPi * static_cast<double> (i) / static_cast<double> (x.size() - 1);
        const auto window = 0.35875 - 0.48829 * std::cos (phase) + 0.14128 * std::cos (2.0 * phase) - 0.01168 * std::cos (3.0 * phase);
        windowed[i] = window * static_cast<double> (x[i]);
        weight += window;
    }

    const auto amplitude = [&] (double frequency)
    {
        const auto turn = std::polar (1.0, -juce::MathConstants<double>::twoPi * frequency / rate);
        std::complex<double> phasor { 1.0, 0.0 }, sum;
        for (const auto value : windowed)
        {
            sum += value * phasor;
            phasor *= turn;
        }
        return 2.0 * std::abs (sum) / weight;
    };

    // Sección áurea: dentro del lóbulo solo hay un máximo.
    const auto lowest = estimate * std::pow (2.0, -searchBelow / 1200.0);
    const auto highest = estimate * std::pow (2.0, searchAbove / 1200.0);
    constexpr double golden = 0.6180339887498949, precision = 1.0e-4; // relativa
    auto low = lowest, high = highest;
    auto left = high - golden * (high - low), right = low + golden * (high - low);
    auto atLeft = amplitude (left), atRight = amplitude (right);
    while (high - low > precision * estimate)
    {
        if (atLeft > atRight)
        {
            high = std::exchange (right, left);
            atRight = atLeft;
            left = high - golden * (high - low);
            atLeft = amplitude (left);
        }
        else
        {
            low = std::exchange (left, right);
            atLeft = atRight;
            right = low + golden * (high - low);
            atRight = amplitude (right);
        }
    }

    // Pegado a un extremo, el máximo está fuera: no es este parcial.
    const auto found = 0.5 * (low + high);
    const auto margin = 2.0 * precision * estimate;
    if (found - lowest < margin || highest - found < margin || amplitude (found) < weakestFundamental * level (x))
        return std::nullopt;
    return found;
}
}

std::optional<double> measurePitch (std::span<const float> signal, double sampleRate)
{
    const auto length = static_cast<std::size_t> (tunerWindowSeconds * sampleRate);
    if (signal.size() < length)
        return std::nullopt;
    signal = signal.last (length);

    const auto overall = level (signal);
    if (overall < minimumLevel)
        return std::nullopt;
    for (std::size_t part = 0; part < levelParts; ++part)
        if (level (signal.subspan (part * length / levelParts, length / levelParts)) < weakestPart * overall)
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

    const std::span<const float> heard (x);
    if (level (heard.first (lag)) < std::sqrt (filledShare) * level (heard.subspan (lag, lag)))
        return std::nullopt;

    const auto before = difference[lag - 1], at = difference[lag], after = difference[lag + 1];
    const auto curve = before - 2.0 * at + after;
    const auto offset = curve > 0.0 ? 0.5 * (before - after) / curve : 0.0;
    const auto coarse = rate / (static_cast<double> (lag) + offset);
    if (const auto fine = firstPartial (heard, rate, coarse))
        return fine;
    // Con los armónicos estirados puede ganar el doble del periodo: entonces no suena nada ni en la
    // frecuencia hallada ni en sus múltiplos impares (hasta siete veces), y sí en el doble.
    if (! firstPartial (heard, rate, 3.0 * coarse) && ! firstPartial (heard, rate, 5.0 * coarse)
        && ! firstPartial (heard, rate, 7.0 * coarse))
        if (const auto octaveUp = firstPartial (heard, rate, 2.0 * coarse))
            return octaveUp;
    return coarse;
}
}
