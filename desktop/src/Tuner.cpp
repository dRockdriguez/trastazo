#include "Tuner.h"

#include "TunerPitch.h"

#include <algorithm>
#include <utility>

namespace trastazo
{
Tuner::Tuner() : queue (capacity) {}

void Tuner::setOpen (bool shouldBeOpen)
{
    if (shouldBeOpen && ! open)
        forget();
    open = shouldBeOpen;
}

void Tuner::forget()
{
    // La cola se vacía leyéndola: `reset` chocaría con el hilo de audio.
    fifo.read (fifo.getNumReady());
    window.clear();
}

void Tuner::push (const float* samples, int count, double sampleRate)
{
    if (! open)
        return;

    rate = sampleRate;
    const auto scope = fifo.write (count);
    std::copy_n (samples, scope.blockSize1, queue.begin() + scope.startIndex1);
    std::copy_n (samples + scope.blockSize1, scope.blockSize2, queue.begin() + scope.startIndex2);
}

std::optional<double> Tuner::read()
{
    // Sin nada nuevo no hay nota: lo guardado ya es viejo.
    if (fifo.getNumReady() == 0)
        return std::nullopt;

    const auto added = fifo.getNumReady();
    {
        const auto scope = fifo.read (added);
        window.insert (window.end(), queue.begin() + scope.startIndex1, queue.begin() + scope.startIndex1 + scope.blockSize1);
        window.insert (window.end(), queue.begin() + scope.startIndex2, queue.begin() + scope.startIndex2 + scope.blockSize2);
    }

    const double sampleRate = rate;
    // Con otra frecuencia en el aparato, lo guardado ya no vale.
    if (! juce::exactlyEqual (std::exchange (windowRate, sampleRate), sampleRate))
        window.erase (window.begin(), window.end() - static_cast<std::ptrdiff_t> (added));

    const auto length = static_cast<std::size_t> (tunerWindowSeconds * sampleRate);
    if (window.size() > length)
        window.erase (window.begin(), window.end() - static_cast<std::ptrdiff_t> (length));

    return measurePitch (window, sampleRate);
}
}
