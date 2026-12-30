#include "NoteDetector.h"

#include <algorithm>
#include <cmath>

namespace trastazo
{
namespace
{
// Dos ataques no pueden estar más juntos que esto.
constexpr double minimumGap = 0.06;

// Del reparto del espectro entre notas.
constexpr int spectrumOrder = 14;
constexpr int firstTemplateKey = 26, lastTemplateKey = 88;
constexpr double lowestFrequency = 35.0, highestFrequency = 3500.0;
constexpr double minimumLevel = 0.004; // RMS por debajo del cual no hay nota

// Nota suelta: por aperiodicidad se acepta sin más, se duda o se rechaza.
constexpr double clearAperiodicity = 0.35, doubtfulAperiodicity = 0.6;
constexpr double octaveMargin = 0.1;
constexpr double weakNoteWeight = 0.8; // nota dudosa: peso mínimo respecto a la más fuerte
constexpr double lowestPeriodicity = 27.0; // Hz
constexpr int highestBassString = 50;      // con la cuerda más aguda hasta aquí, es un bajo
constexpr double highestAnalysisRate = 48000.0;

constexpr double chordThreshold = 0.12; // peso mínimo respecto a la nota más fuerte
constexpr double chordDominance = 0.2;  // parte del peso total que debe ser de las notas pedidas

double frequencyOf (int key) { return 440.0 * std::pow (2.0, (key - 69) / 12.0); }

/** El trozo entre `from` y `to` segundos, o vacío si la señal no llega. */
std::span<const float> slice (std::span<const float> signal, double sampleRate, double from, double to)
{
    const auto first = static_cast<std::ptrdiff_t> (from * sampleRate);
    const auto last = static_cast<std::ptrdiff_t> (to * sampleRate);
    if (first < 0 || last <= first || last > static_cast<std::ptrdiff_t> (signal.size()))
        return {};
    return signal.subspan (static_cast<std::size_t> (first), static_cast<std::size_t> (last - first));
}

/** Resuelve G z = h para las columnas `used`, por Cholesky. Falso si no se puede. */
bool solve (const std::vector<double>& gram, const std::vector<double>& h, int size,
            const std::vector<int>& used, std::vector<double>& z)
{
    const auto count = used.size();
    std::vector<double> factor (count * count, 0.0);
    for (std::size_t row = 0; row < count; ++row)
        for (std::size_t column = 0; column <= row; ++column)
        {
            auto sum = gram[static_cast<std::size_t> (used[row] * size + used[column])];
            for (std::size_t i = 0; i < column; ++i)
                sum -= factor[row * count + i] * factor[column * count + i];
            if (row == column && ! (sum > 1.0e-12))
                return false;
            factor[row * count + column] = row == column ? std::sqrt (sum) : sum / factor[column * count + column];
        }

    z.assign (count, 0.0);
    for (std::size_t row = 0; row < count; ++row)
    {
        auto sum = h[static_cast<std::size_t> (used[row])];
        for (std::size_t i = 0; i < row; ++i)
            sum -= factor[row * count + i] * z[i];
        z[row] = sum / factor[row * count + row];
    }
    for (std::size_t row = count; row-- > 0;)
    {
        auto sum = z[row];
        for (std::size_t i = row + 1; i < count; ++i)
            sum -= factor[i * count + row] * z[i];
        z[row] = sum / factor[row * count + row];
    }
    return true;
}

/** Mínimos cuadrados sin negativos (Lawson y Hanson) sobre las ecuaciones normales: minimiza
    |A x - b| sabiendo G = A'A y h = A'b. */
std::vector<double> nonNegativeLeastSquares (const std::vector<double>& gram, const std::vector<double>& h)
{
    const auto size = static_cast<int> (h.size());
    std::vector<double> x (h.size(), 0.0), z;
    std::vector<int> used;
    std::vector<bool> taken (h.size(), false);

    for (int round = 0; round < 3 * size; ++round)
    {
        int best = -1;
        auto bestSlope = 1.0e-9;
        for (int column = 0; column < size; ++column)
        {
            if (taken[static_cast<std::size_t> (column)])
                continue;
            auto slope = h[static_cast<std::size_t> (column)];
            for (const auto other : used)
                slope -= gram[static_cast<std::size_t> (column * size + other)] * x[static_cast<std::size_t> (other)];
            if (slope > bestSlope)
            {
                best = column;
                bestSlope = slope;
            }
        }
        if (best < 0)
            break;

        used.push_back (best);
        taken[static_cast<std::size_t> (best)] = true;
        while (! used.empty())
        {
            if (! solve (gram, h, size, used, z))
            {
                used.pop_back(); // columna repetida: no se vuelve a probar
                break;
            }

            auto step = 1.0;
            for (std::size_t i = 0; i < used.size(); ++i)
            {
                const auto value = x[static_cast<std::size_t> (used[i])];
                if (z[i] <= 0.0)
                    step = std::min (step, value / (value - z[i]));
            }
            for (std::size_t i = 0; i < used.size(); ++i)
            {
                auto& value = x[static_cast<std::size_t> (used[i])];
                value += step * (z[i] - value);
            }
            if (step >= 1.0)
                break;

            std::erase_if (used, [&] (int column)
            {
                if (x[static_cast<std::size_t> (column)] > 1.0e-12)
                    return false;
                x[static_cast<std::size_t> (column)] = 0.0;
                taken[static_cast<std::size_t> (column)] = false;
                return true;
            });
        }
    }
    return x;
}

/** Diferencia normalizada de YIN hasta el periodo más largo: 0 es periódica, 1 no lo es. */
std::vector<double> normalisedDifference (std::span<const float> x, int maximumLag, juce::dsp::FFT& fft)
{
    using Complex = juce::dsp::Complex<float>;
    const auto width = static_cast<int> (x.size()) - maximumLag;
    const auto size = static_cast<std::size_t> (fft.getSize());

    std::vector<Complex> head (size), whole (size), a (size), b (size);
    for (std::size_t i = 0; i < x.size(); ++i)
    {
        whole[i] = x[i];
        if (i < static_cast<std::size_t> (width))
            head[i] = x[i];
    }
    fft.perform (head.data(), a.data(), false);
    fft.perform (whole.data(), b.data(), false);
    for (std::size_t i = 0; i < size; ++i)
        a[i] = std::conj (a[i]) * b[i];
    fft.perform (a.data(), head.data(), true); // head pasa a ser la correlación

    std::vector<double> energy (x.size() + 1, 0.0);
    for (std::size_t i = 0; i < x.size(); ++i)
        energy[i + 1] = energy[i] + static_cast<double> (x[i]) * static_cast<double> (x[i]);

    std::vector<double> result (static_cast<std::size_t> (maximumLag) + 1, 1.0);
    auto sum = 0.0;
    for (std::size_t lag = 1; lag < result.size(); ++lag)
    {
        const auto difference = std::max (0.0, energy[static_cast<std::size_t> (width)]
                                                   + energy[static_cast<std::size_t> (width) + lag] - energy[lag]
                                                   - 2.0 * static_cast<double> (head[lag].real()));
        sum += difference;
        result[lag] = difference * static_cast<double> (lag) / (sum + 1.0e-12);
    }
    return result;
}

std::vector<float> hann (int size)
{
    std::vector<float> window (static_cast<std::size_t> (size));
    for (int i = 0; i < size; ++i)
        window[static_cast<std::size_t> (i)] = static_cast<float> (0.5 - 0.5 * std::cos (juce::MathConstants<double>::twoPi * i / (size - 1)));
    return window;
}
}

DetectorSettings settingsFor (const std::vector<int>& strings)
{
    DetectorSettings settings;
    if (strings.empty())
        return settings;

    const auto [low, high] = std::minmax_element (strings.begin(), strings.end());
    if (*high <= highestBassString)
    {
        settings.window = 0.15;
        settings.floor = 0.02f;
    }
    settings.lowest = *low - 2;
    return settings;
}

Decimator::Decimator (double sampleRate) : rate (sampleRate)
{
    while (rate > highestAnalysisRate)
    {
        rate /= 2.0;
        stages.emplace_back();
    }

    // Seno cardinal con ventana, que corta a un cuarto de la frecuencia de entrada.
    const auto window = hann (taps);
    auto sum = 0.0;
    for (int i = 0; i < taps; ++i)
    {
        const auto x = juce::MathConstants<double>::halfPi * (i - taps / 2);
        kernel[static_cast<std::size_t> (i)] = static_cast<float> ((i == taps / 2 ? 1.0 : std::sin (x) / x) * window[static_cast<std::size_t> (i)]);
        sum += kernel[static_cast<std::size_t> (i)];
    }
    for (auto& value : kernel)
        value /= static_cast<float> (sum);
}

void Decimator::process (const float* samples, int count, std::vector<float>& out)
{
    std::vector<float> current (samples, samples + count), next;
    for (auto& stage : stages)
    {
        next.clear();
        for (const auto sample : current)
        {
            stage.history[static_cast<std::size_t> (stage.received % taps)] = sample;
            // La salida va centrada en el filtro, para no retrasar la señal.
            const auto centre = stage.received++ - taps / 2;
            if (centre < 0 || centre % 2 != 0)
                continue;
            auto value = 0.0f;
            for (int i = 0; i < taps; ++i)
                value += kernel[static_cast<std::size_t> (i)] * stage.history[static_cast<std::size_t> ((stage.received + i) % taps)];
            next.push_back (value);
        }
        current.swap (next);
    }
    out.insert (out.end(), current.begin(), current.end());
}

OnsetTracker::OnsetTracker (double sampleRateToUse, const DetectorSettings& settings)
    : sampleRate (sampleRateToUse),
      floorLevel (settings.floor),
      minFlux (settings.minFlux),
      bins (std::min (frameSize / 2, static_cast<int> (5000.0 * frameSize / sampleRate))),
      framesBefore (static_cast<int> (0.1 * sampleRate / hop)),
      framesAfter (static_cast<int> (0.016 * sampleRate / hop)),
      decay (static_cast<float> (std::exp (-hop / sampleRate))),
      window (hann (frameSize)),
      frame (frameSize, 0.0f),
      spectrum (2 * frameSize, 0.0f)
{
    for (auto& values : previous)
        values.assign (static_cast<std::size_t> (bins), 0.0f);
}

void OnsetTracker::push (const float* samples, int count, std::vector<Onset>& found)
{
    for (int i = 0; i < count; ++i)
    {
        frame[static_cast<std::size_t> (filled++)] = samples[i];
        if (filled == frameSize)
        {
            analyseFrame (found);
            std::copy (frame.begin() + hop, frame.end(), frame.begin());
            filled -= hop;
        }
    }
}

double OnsetTracker::confirmedUntil() const
{
    return std::max (0.0, static_cast<double> (frames - 2 * framesAfter - 1) * hop / sampleRate);
}

void OnsetTracker::analyseFrame (std::vector<Onset>& found)
{
    std::fill (spectrum.begin(), spectrum.end(), 0.0f);
    for (std::size_t i = 0; i < frameSize; ++i)
        spectrum[i] = frame[i] * window[i];
    fft.performFrequencyOnlyForwardTransform (spectrum.data(), true);

    // Sin el primer bin, la continua.
    auto peak = 0.0f;
    for (int bin = 1; bin < bins; ++bin)
    {
        spectrum[static_cast<std::size_t> (bin)] /= frameSize / 4;
        peak = std::max (peak, spectrum[static_cast<std::size_t> (bin)]);
    }

    // El nivel se mide respecto a lo más fuerte del último segundo: un roce no cuenta como una nota.
    top = std::max ({ peak, top * decay, 1.0e-3f });
    const auto reference = floorLevel * top;

    auto& before = previous[static_cast<std::size_t> (frames % lag)];
    auto sum = 0.0f;
    for (int bin = 1; bin < bins; ++bin)
    {
        const auto value = spectrum[static_cast<std::size_t> (bin)];
        auto& old = before[static_cast<std::size_t> (bin)];
        sum += std::max (std::log1p (value / reference) - std::log1p (old / reference), 0.0f);
        old = value;
    }
    fluxes.push_back (frames < lag ? 0.0f : sum / static_cast<float> (bins - 1));
    ++frames;

    // Un pico solo se sabe cuando han pasado los marcos que le siguen.
    pickPeak (frames - 1 - framesAfter, found);

    const auto keep = static_cast<std::size_t> (framesBefore + 2 * framesAfter + 2);
    if (fluxes.size() > 4 * keep)
    {
        const auto extra = fluxes.size() - keep;
        fluxes.erase (fluxes.begin(), fluxes.begin() + static_cast<std::ptrdiff_t> (extra));
        firstFlux += static_cast<std::int64_t> (extra);
    }
}

void OnsetTracker::pickPeak (std::int64_t peakFrame, std::vector<Onset>& found)
{
    if (peakFrame < framesBefore)
        return;

    const auto value = flux (peakFrame);
    for (auto i = peakFrame - framesAfter; i <= peakFrame + framesAfter; ++i)
        if (flux (i) > value)
            return;

    std::vector<float> zone;
    for (auto i = peakFrame - framesBefore; i < peakFrame; ++i)
        zone.push_back (flux (i));
    std::sort (zone.begin(), zone.end());
    const auto middle = zone.size() / 2;
    const auto median = zone.size() % 2 != 0 ? zone[middle] : 0.5f * (zone[middle - 1] + zone[middle]);

    const auto time = static_cast<double> (peakFrame) * hop / sampleRate;
    if (! (value > median * 1.5f + minFlux) || ! (time - lastPeak > minimumGap))
        return;

    // El ataque empieza donde el flujo comienza a subir.
    auto start = peakFrame;
    while (start > peakFrame - framesAfter && flux (start - 1) > 0.3f * value)
        --start;
    lastPeak = time;
    found.push_back ({ std::max (0.0, static_cast<double> (start) * hop / sampleRate), value });
}

std::vector<Onset> findOnsets (const std::vector<float>& signal, double sampleRate, const DetectorSettings& settings)
{
    OnsetTracker tracker (sampleRate, settings);
    std::vector<Onset> found;
    tracker.push (signal.data(), static_cast<int> (signal.size()), found);
    return found;
}

bool NoteDetector::hasNote (std::span<const float> signal, double sampleRate, double onset,
                            const DetectorSettings& settings, int key)
{
    const auto x = slice (signal, sampleRate, onset + settings.wait, onset + settings.window);
    const auto maximumLag = static_cast<int> (sampleRate / lowestPeriodicity);
    const auto width = static_cast<int> (x.size()) - maximumLag;
    if (width < maximumLag / 2)
        return false;

    int order = 0;
    while ((1 << order) < static_cast<int> (x.size()) + width)
        ++order;
    const auto difference = normalisedDifference (x, maximumLag, fftOfOrder (order));

    const auto aperiodicity = [&] (int note)
    {
        const auto period = sampleRate / frequencyOf (note);
        const auto from = static_cast<std::size_t> (std::floor (period * std::pow (2.0, -0.45 / 12.0)));
        const auto to = static_cast<std::size_t> (std::ceil (period * std::pow (2.0, 0.45 / 12.0)));
        return to < difference.size()
                   ? *std::min_element (difference.begin() + static_cast<std::ptrdiff_t> (from),
                                        difference.begin() + static_cast<std::ptrdiff_t> (to) + 1)
                   : 1.0;
    };

    const auto own = aperiodicity (key);
    // Sin tono, o el tono está más cerca del semitono vecino.
    if (own >= doubtfulAperiodicity || own >= std::min (aperiodicity (key - 1), aperiodicity (key + 1)))
        return false;
    // También encaja la octava (o la doceava): suena esa, más aguda.
    if (std::min (aperiodicity (key + 12), aperiodicity (key + 19)) < own + octaveMargin)
        return false;
    if (own < clearAperiodicity)
        return true;

    // Otra cuerda sigue sonando: que decida el espectro.
    const auto w = weights (signal, sampleRate, onset, settings, settings.wait, settings.window,
                            std::max (lastTemplateKey, key));
    if (w.empty() || key < 0 || key >= static_cast<int> (w.size()))
        return false;
    const auto weight = w[static_cast<std::size_t> (key)];
    return weight > 0.0 && weight >= weakNoteWeight * *std::max_element (w.begin(), w.end());
}

std::vector<bool> NoteDetector::chordNotes (std::span<const float> signal, double sampleRate, double onset,
                                            const DetectorSettings& settings, const std::vector<int>& keys)
{
    std::vector<bool> present (keys.size(), false);
    if (keys.empty())
        return present;

    const auto w = weights (signal, sampleRate, onset, settings, settings.chordWait, settings.chordWindow,
                            std::max (lastTemplateKey, *std::max_element (keys.begin(), keys.end())));
    if (w.empty())
        return present;

    const auto of = [&] (int key)
    {
        return key >= 0 && key < static_cast<int> (w.size()) ? w[static_cast<std::size_t> (key)] : 0.0;
    };
    const auto top = *std::max_element (w.begin(), w.end());
    auto total = 0.0, asked = 0.0;
    for (const auto weight : w)
        total += weight;
    for (const auto key : keys)
        asked += of (key);
    if (! (top > 0.0) || asked < chordDominance * total)
        return present;

    for (std::size_t i = 0; i < keys.size(); ++i)
        present[i] = of (keys[i]) >= chordThreshold * top;
    return present;
}

double NoteDetector::share (std::span<const float> signal, double sampleRate, double onset,
                            const DetectorSettings& settings, const std::vector<int>& keys)
{
    if (keys.empty())
        return 0.0;
    if (keys.size() == 1)
        return hasNote (signal, sampleRate, onset, settings, keys.front()) ? 1.0 : 0.0;

    const auto present = chordNotes (signal, sampleRate, onset, settings, keys);
    return static_cast<double> (std::count (present.begin(), present.end(), true)) / static_cast<double> (keys.size());
}

std::vector<double> NoteDetector::weights (std::span<const float> signal, double sampleRate, double onset,
                                           const DetectorSettings& settings, double wait, double window, int highest)
{
    const auto x = slice (signal, sampleRate, onset + wait, onset + window);
    // El largo no depende de dónde caiga el ataque, para reutilizar las plantillas.
    const auto length = static_cast<int> (std::llround ((window - wait) * sampleRate));
    if (x.empty() || length > (1 << spectrumOrder))
        return {};

    const auto count = std::min (x.size(), static_cast<std::size_t> (length));
    auto squares = 0.0;
    for (std::size_t i = 0; i < count; ++i)
        squares += static_cast<double> (x[i]) * static_cast<double> (x[i]);
    if (std::sqrt (squares / static_cast<double> (count)) < minimumLevel)
        return {};

    const auto& found = templatesFor (sampleRate, length, std::min (firstTemplateKey, settings.lowest), highest);
    std::vector<float> spectrum (std::size_t { 2 } << spectrumOrder, 0.0f);
    for (std::size_t i = 0; i < count; ++i)
        spectrum[i] = x[i] * found.window[i];
    fftOfOrder (spectrumOrder).performFrequencyOnlyForwardTransform (spectrum.data(), true);

    // La raíz comprime, para que un armónico fuerte no lo tape todo.
    std::vector<double> h (static_cast<std::size_t> (found.notes), 0.0);
    for (int note = 0; note < found.notes; ++note)
    {
        const auto* column = found.columns.data() + static_cast<std::ptrdiff_t> (note) * found.bins;
        auto sum = 0.0;
        for (int bin = 0; bin < found.bins; ++bin)
            sum += column[bin] * std::sqrt (static_cast<double> (spectrum[static_cast<std::size_t> (found.firstBin + bin)]));
        h[static_cast<std::size_t> (note)] = sum;
    }
    const auto solution = nonNegativeLeastSquares (found.gram, h);

    // Las notas más graves que el instrumento recogen golpes y retumbes: se calculan y se descartan.
    std::vector<double> result (static_cast<std::size_t> (highest) + 1, 0.0);
    for (int key = std::max (settings.lowest, found.firstKey); key <= highest; ++key)
        result[static_cast<std::size_t> (key)] = solution[static_cast<std::size_t> (key - found.firstKey)];
    return result;
}

const NoteDetector::Templates& NoteDetector::templatesFor (double sampleRate, int length, int firstKey, int highest)
{
    auto& result = templates[{ juce::roundToInt (sampleRate), length, firstKey, highest }];
    if (result.notes > 0)
        return result;

    const auto binWidth = sampleRate / (1 << spectrumOrder);
    const auto resolution = sampleRate / length;
    result.firstKey = firstKey;
    result.notes = highest - firstKey + 1;
    result.firstBin = static_cast<int> (std::floor (lowestFrequency / binWidth)) + 1;
    result.bins = static_cast<int> (std::ceil (highestFrequency / binWidth)) - result.firstBin;
    result.window = hann (length);
    result.columns.assign (static_cast<std::size_t> (result.notes) * static_cast<std::size_t> (result.bins), 0.0);

    for (int note = 0; note < result.notes; ++note)
    {
        auto* column = result.columns.data() + static_cast<std::ptrdiff_t> (note) * result.bins;
        const auto fundamental = frequencyOf (firstKey + note);
        for (int harmonic = 1; harmonic <= 20; ++harmonic)
        {
            const auto frequency = harmonic * fundamental * std::sqrt (1.0 + 6.0e-5 * harmonic * harmonic);
            if (frequency > highestFrequency)
                break;
            const auto spread = std::max (resolution, 0.006 * frequency);
            for (int bin = 0; bin < result.bins; ++bin)
            {
                const auto x = std::abs ((result.firstBin + bin) * binWidth - frequency) / spread;
                if (x < 2.0)
                    column[bin] += std::pow (harmonic, -0.6) * (0.5 + 0.5 * std::cos (juce::MathConstants<double>::pi * x / 2.0));
            }
        }

        auto norm = 0.0;
        for (int bin = 0; bin < result.bins; ++bin)
            norm += column[bin] * column[bin];
        norm = std::sqrt (norm);
        for (int bin = 0; norm > 0.0 && bin < result.bins; ++bin)
            column[bin] = std::sqrt (column[bin] / norm);
    }

    result.gram.assign (static_cast<std::size_t> (result.notes) * static_cast<std::size_t> (result.notes), 0.0);
    for (int row = 0; row < result.notes; ++row)
        for (int other = 0; other <= row; ++other)
        {
            const auto* a = result.columns.data() + static_cast<std::ptrdiff_t> (row) * result.bins;
            const auto* b = result.columns.data() + static_cast<std::ptrdiff_t> (other) * result.bins;
            auto sum = 0.0;
            for (int bin = 0; bin < result.bins; ++bin)
                sum += a[bin] * b[bin];
            result.gram[static_cast<std::size_t> (row * result.notes + other)] = sum;
            result.gram[static_cast<std::size_t> (other * result.notes + row)] = sum;
        }
    return result;
}

juce::dsp::FFT& NoteDetector::fftOfOrder (int order)
{
    auto& fft = ffts[order];
    if (fft == nullptr)
        fft = std::make_unique<juce::dsp::FFT> (order);
    return *fft;
}
}
