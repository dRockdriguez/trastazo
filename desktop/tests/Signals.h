#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>

// Señales sintéticas: ninguna grabación entra en el repositorio.
namespace trastazo::signals
{
inline double frequencyOf (int key) { return 440.0 * std::pow (2.0, (key - 69) / 12.0); }

inline std::vector<float> silence (double seconds, double rate)
{
    return std::vector<float> (static_cast<size_t> (seconds * rate), 0.0f);
}

/** Suma una cuerda pulsada: armónicos que decaen desde `at`, hasta que se apaga en `until`. */
inline void pluck (std::vector<float>& signal, double rate, double at, int key, float level = 0.25f, double until = 1.0e9)
{
    const auto first = static_cast<size_t> (std::llround (at * rate));
    const auto frequency = frequencyOf (key);
    for (auto i = first; i < signal.size(); ++i)
    {
        const auto time = static_cast<double> (i - first) / rate;
        const auto rest = until - static_cast<double> (i) / rate;
        if (rest <= 0.0)
            break;
        const auto envelope = std::exp (-time / 0.6) * std::min ({ 1.0, time / 0.003, rest / 0.003 });
        auto sum = 0.0;
        for (int harmonic = 1; harmonic <= 8 && harmonic * frequency < 0.45 * rate; ++harmonic)
            sum += std::sin (6.283185307179586 * harmonic * frequency * time) / harmonic;
        signal[i] += static_cast<float> (level * envelope * sum);
    }
}

/** El roce de la púa: un ruido corto y flojo, sin tono. */
inline void scrape (std::vector<float>& signal, double rate, double at, float level)
{
    const auto first = static_cast<size_t> (std::llround (at * rate));
    std::uint32_t seed = 1;
    for (auto i = first; i < signal.size() && i < first + static_cast<size_t> (0.006 * rate); ++i)
    {
        seed = seed * 1664525u + 1013904223u;
        signal[i] += level * (static_cast<float> (seed >> 8) / 8388608.0f - 1.0f);
    }
}
}
