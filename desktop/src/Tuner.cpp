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
    const auto ready = fifo.getNumReady();
    fifo.read (ready);
    consumed += static_cast<std::uint64_t> (ready);
    window.clear();
}

void Tuner::restart (double sampleRate)
{
    rate = sampleRate;
    staleUntil = written.load();
}

void Tuner::push (const float* samples, int count)
{
    if (! open)
        return;

    // Si no cabe, las lecturas llevan mucho parado: todo lo que espera es viejo.
    const auto overflowed = fifo.getFreeSpace() < count;
    const auto scope = fifo.write (count);
    std::copy_n (samples, scope.blockSize1, queue.begin() + scope.startIndex1);
    std::copy_n (samples + scope.blockSize1, scope.blockSize2, queue.begin() + scope.startIndex2);

    const auto total = written += static_cast<std::uint64_t> (scope.blockSize1 + scope.blockSize2);
    if (overflowed)
        staleUntil = total;
}

std::optional<double> Tuner::read()
{
    // Se cuenta lo que hay antes de mirar el corte y la frecuencia: así, lo que se saca nunca es
    // más nuevo que ellos.
    const auto ready = fifo.getNumReady();
    const auto stale = staleUntil.load();
    if (std::exchange (seenStale, stale) != stale)
        window.clear();

    // Sin nada nuevo no hay nota: lo guardado ya es viejo.
    if (ready == 0)
        return std::nullopt;

    {
        const auto scope = fifo.read (ready);
        window.insert (window.end(), queue.begin() + scope.startIndex1, queue.begin() + scope.startIndex1 + scope.blockSize1);
        window.insert (window.end(), queue.begin() + scope.startIndex2, queue.begin() + scope.startIndex2 + scope.blockSize2);
    }
    consumed += static_cast<std::uint64_t> (ready);

    // Lo anterior al corte está al principio de lo recién sacado.
    if (const auto before = static_cast<std::int64_t> (stale - (consumed - static_cast<std::uint64_t> (ready))); before > 0)
        window.erase (window.begin(), window.begin() + static_cast<std::ptrdiff_t> (std::min<std::int64_t> (before, ready)));

    const double sampleRate = rate;
    const auto length = static_cast<std::size_t> (tunerWindowSeconds * sampleRate);
    if (window.size() > length)
        window.erase (window.begin(), window.end() - static_cast<std::ptrdiff_t> (length));

    return measurePitch (window, sampleRate);
}
}
