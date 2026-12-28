#include "AudioClock.h"

#include <algorithm>
#include <utility>

namespace trastazo
{
namespace
{
// Lo que puede tardar un mensaje de la página en llegar.
constexpr double messageSeconds = 0.030;
}

AudioClock::AudioClock (std::function<double()> systemSecondsToUse)
    : systemSeconds (std::move (systemSecondsToUse)), lastHeard (systemSeconds())
{
}

void AudioClock::open (double newSampleRate, int blockSize, int outputLatencySamples)
{
    close();
    sampleRate = newSampleRate;
    outputLatency = outputLatencySamples / sampleRate;
    samplesSoFar = 0;
    lead = outputLatency + blockSize / sampleRate + messageSeconds;
}

void AudioClock::close()
{
    // Sigue desde lo último que se oyó, también si un bloque tardío lo tenía quieto.
    const auto heard = heardNow();
    offset = heard - systemSeconds();
    lead = 0.0;
    sampleRate = 0.0;
}

double AudioClock::beginBlock (int numSamples)
{
    const auto now = systemSeconds();
    if (! (sampleRate > 0.0))
        return now + offset;

    if (samplesSoFar == 0)
        firstSampleTime = now + offset + outputLatency;

    const auto blockTime = firstSampleTime + static_cast<double> (samplesSoFar) / sampleRate;
    samplesSoFar += numSamples;
    offset = blockTime - outputLatency - now;
    return blockTime;
}

AudioClockState AudioClock::state() const
{
    const auto currentLead = lead.load();
    return { heardNow(), currentLead, currentLead > 0.0 };
}

double AudioClock::heardNow() const
{
    const auto currentOffset = offset.load();
    const auto heard = std::max (lastHeard.load(), systemSeconds() + currentOffset);
    lastHeard = heard;
    return heard;
}
}
