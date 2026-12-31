#pragma once

#include <optional>
#include <span>

namespace trastazo
{
/** Cuánto audio hace falta para medir: en él caben 5 periodos de un Si grave. */
inline constexpr double tunerWindowSeconds = 0.17;

/** La frecuencia, en Hz, de lo que suena en los últimos `tunerWindowSeconds` de la señal: la de su
    primer parcial, como los demás afinadores, o la del periodo si ese parcial no se puede medir.
    Sin valor si no hay señal suficiente, es casi silencio o no tiene un tono claro. */
std::optional<double> measurePitch (std::span<const float> signal, double sampleRate);
}
